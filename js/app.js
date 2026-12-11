const db = window.supabase.createClient(
    APP_CONFIG.SUPABASE_URL,
    APP_CONFIG.SUPABASE_KEY
);

let currentUser = null;
let currentProfile = null;
let groups = [];
let students = [];
let runningOrder = [];
let currentGroup = null;
let currentStudent = null;
let groupScores = [null, null, null, null, null];
let individualScores = [null, null, null, null, null, null, null];
let activeAssessmentTab = "group";
let realtimeChannels = [];

const GROUP_CRITERIA = [
    "Teamwork and Participation",
    "Organization and Preparation",
    "Use of English",
    "Content Quality",
    "Audience Engagement"
];

const INDIVIDUAL_CRITERIA = [
    "Pronunciation",
    "Grammar and Vocabulary",
    "Fluency",
    "Confidence",
    "Clarity of Ideas",
    "Response to Questions",
    "Group Contribution"
];

const $ = id => document.getElementById(id);

function notify(message) {
    const toast = $("toast");
    toast.textContent = message;
    toast.classList.add("show");

    setTimeout(() => toast.classList.remove("show"), 3000);
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function total(scores) {
    return scores.reduce((sum, score) => sum + (Number(score) || 0), 0);
}

function formatDate(value) {
    return new Date(value).toLocaleString();
}


/* ======================================
   AUTHENTICATION
====================================== */

$("login-form").addEventListener("submit", async event => {
    event.preventDefault();

    const username = $("username").value.trim().toLowerCase();
    const password = $("password").value;

    const email = APP_CONFIG.ACCOUNTS[username];

    if (!email) {
        $("login-error").textContent = "Username not recognised.";
        return;
    }

    $("login-error").textContent = "Signing in...";

    const { data, error } = await db.auth.signInWithPassword({
        email,
        password
    });

    if (error) {
        $("login-error").textContent = error.message;
        return;
    }

    currentUser = data.user;
    await loadProfile();
});

async function loadProfile() {
    const { data, error } = await db
        .from("profiles")
        .select("*")
        .eq("id", currentUser.id)
        .single();

    if (error || !data) {
        await db.auth.signOut();
        $("login-error").textContent =
            "Your profile is not configured. Contact the administrator.";
        return;
    }

    currentProfile = data;

    $("login-screen").classList.add("hidden");
    $("app").classList.remove("hidden");

    $("user-name").textContent = currentProfile.display_name;
    $("user-role").textContent = currentProfile.role;
    $("user-avatar").textContent =
        currentProfile.display_name.charAt(0).toUpperCase();

    buildNavigation();
    await refreshData();
    setupRealtime();

    if (currentProfile.role === "admin") {
        showPage("overview");
    } else if (currentProfile.role === "presenter") {
        showPage("presenter");
    } else {
        showPage("assessment");
    }
}

$("logout-btn").addEventListener("click", async () => {
    realtimeChannels.forEach(channel => db.removeChannel(channel));
    realtimeChannels = [];

    await db.auth.signOut();

    currentUser = null;
    currentProfile = null;

    $("app").classList.add("hidden");
    $("login-screen").classList.remove("hidden");
    $("login-form").reset();
});


/* ======================================
   NAVIGATION
====================================== */

function buildNavigation() {
    const role = currentProfile.role;
    let items = [];

    if (role === "admin") {
        items = [
            ["overview", "Dashboard"],
            ["groups", "Manage Groups"],
            ["results", "Assessment Results"],
            ["running", "Running Order"],
            ["messages", "Messages"]
        ];
    }

    if (role === "presenter") {
        items = [
            ["presenter", "Current Activity"],
            ["running", "Full Running Order"],
            ["messages", "Messages"]
        ];
    }

    if (role === "teacher") {
        items = [
            ["assessment", "Assess Students"]
        ];
    }

    $("navigation").innerHTML = items.map(item => `
        <button class="nav-btn" data-page="${item[0]}">
            ${item[1]}
        </button>
    `).join("");

    document.querySelectorAll(".nav-btn").forEach(button => {
        button.addEventListener("click", () => {
            showPage(button.dataset.page);
        });
    });
}

function showPage(page) {
    const allowed = {
        admin: ["overview", "groups", "results", "running", "messages"],
        presenter: ["presenter", "running", "messages"],
        teacher: ["assessment"]
    };

    if (!allowed[currentProfile.role]?.includes(page)) {
        notify("You do not have permission to access this section.");
        return;
    }

    document.querySelectorAll(".nav-btn").forEach(button => {
        button.classList.toggle("active", button.dataset.page === page);
    });

    const titles = {
        overview: ["Administrator Dashboard", "Event overview"],
        groups: ["Manage Groups", "Manage presentation groups and students"],
        results: ["Assessment Results", "Teacher scores and averages"],
        running: ["Running Order", "Event programme"],
        presenter: ["Current Activity", "Live event control"],
        messages: ["Messages", "Communication with the event presenter"],
        assessment: ["Teacher Assessment", "Assess your assigned presentation groups"]
    };

    $("page-title").textContent = titles[page][0];
    $("page-subtitle").textContent = titles[page][1];

    const pages = {
        overview: renderOverview,
        groups: renderGroups,
        results: renderResults,
        running: renderRunningOrder,
        presenter: renderPresenter,
        messages: renderMessages,
        assessment: renderAssessment
    };

    pages[page]();
}


/* ======================================
   LOAD DATA
====================================== */

async function refreshData() {
    const results = await Promise.all([
        db.from("groups").select("*").order("sort_order"),
        db.from("students").select("*").eq("active", true).order("name"),
        db.from("running_order").select("*").order("position")
    ]);

    if (results.some(result => result.error)) {
        console.error(results.map(result => result.error));
        notify("Some information could not be loaded.");
        return;
    }

    groups = results[0].data || [];
    students = results[1].data || [];
    runningOrder = results[2].data || [];
}


/* ======================================
   REALTIME
====================================== */

function setupRealtime() {
    const tables = [
        "groups",
        "students",
        "group_assessments",
        "individual_assessments",
        "running_order",
        "messages"
    ];

    tables.forEach(table => {
        const channel = db
            .channel("live-" + table)
            .on(
                "postgres_changes",
                {
                    event: "*",
                    schema: "public",
                    table
                },
                async () => {
                    await refreshData();

                    const activePage = document.querySelector(".nav-btn.active")
                        ?.dataset.page;

                    if (activePage === "presenter") renderPresenter();
                    if (activePage === "running") renderRunningOrder();
                    if (activePage === "groups") renderGroups();
                    if (activePage === "overview") renderOverview();
                    if (activePage === "results") renderResults();
                    if (activePage === "messages") renderMessages();
                    if (activePage === "assessment") renderAssessment();
                }
            )
            .subscribe();

        realtimeChannels.push(channel);
    });
}


/* ======================================
   ADMIN DASHBOARD
====================================== */

async function renderOverview() {
    const [
        groupResult,
        studentResult,
        groupAssessmentResult,
        individualAssessmentResult
    ] = await Promise.all([
        db.from("groups").select("id", { count: "exact", head: true }).eq("archived", false),
        db.from("students").select("id", { count: "exact", head: true }).eq("active", true),
        db.from("group_assessments").select("id", { count: "exact", head: true }),
        db.from("individual_assessments").select("id", { count: "exact", head: true })
    ]);

    $("content").innerHTML = `
        <div class="grid">
            <div class="stat-card">
                <span>Active Groups</span>
                <strong>${groupResult.count || 0}</strong>
            </div>

            <div class="stat-card">
                <span>Students</span>
                <strong>${studentResult.count || 0}</strong>
            </div>

            <div class="stat-card">
                <span>Group Assessments</span>
                <strong>${groupAssessmentResult.count || 0}</strong>
            </div>

            <div class="stat-card">
                <span>Individual Assessments</span>
                <strong>${individualAssessmentResult.count || 0}</strong>
            </div>
        </div>

        <div class="card">
            <div class="section-heading">
                <h3>Administrator Controls</h3>
            </div>

            <p class="muted">
                Manage participants, monitor teacher assessments and control
                the event programme.
            </p>

            <br>

            <button class="action-btn" onclick="showPage('groups')">
                Manage Groups
            </button>

            <button class="action-btn" onclick="showPage('results')">
                View Results
            </button>

            <button class="action-btn" onclick="showPage('running')">
                Edit Running Order
            </button>
        </div>
    `;
}


/* ======================================
   GROUP MANAGEMENT
====================================== */

async function renderGroups() {
    await refreshData();

    $("content").innerHTML = `
        <div class="section-heading">
            <h3>Presentation Groups</h3>
            <button class="primary-btn" onclick="groupForm()">
                + Add Group
            </button>
        </div>

        <div class="card" id="group-form-container" hidden></div>

        <div class="card">
            <div class="table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>Group</th>
                            <th>Company</th>
                            <th>Level</th>
                            <th>Students</th>
                            <th>Actions</th>
                        </tr>
                    </thead>

                    <tbody>
                        ${groups.filter(g => !g.archived).map(group => {
                            const groupStudents = students.filter(
                                s => s.group_id === group.id
                            );

                            return `
                                <tr>
                                    <td><strong>${escapeHTML(group.name)}</strong></td>
                                    <td>${escapeHTML(group.company)}</td>
                                    <td>${escapeHTML(group.level)}</td>
                                    <td>${groupStudents.map(s =>
                                        escapeHTML(s.name)
                                    ).join(", ")}</td>
                                    <td>
                                        <button class="secondary-btn"
                                            onclick="groupForm('${group.id}')">
                                            Edit
                                        </button>

                                        <button class="danger-btn"
                                            onclick="archiveGroup('${group.id}')">
                                            Archive
                                        </button>
                                    </td>
                                </tr>
                            `;
                        }).join("")}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

async function groupForm(groupId = null) {
    const group = groups.find(g => g.id === groupId);
    const existingStudents = group
        ? students.filter(s => s.group_id === group.id)
        : [];

    const container = $("group-form-container");
    container.hidden = false;

    container.innerHTML = `
        <h3>${group ? "Edit Group" : "Create Group"}</h3>

        <form id="group-edit-form">
            <div class="form-row">
                <div>
                    <label>Group Name</label>
                    <input id="group-name"
                        value="${escapeHTML(group?.name || "")}" required>
                </div>

                <div>
                    <label>Company</label>
                    <input id="group-company"
                        value="${escapeHTML(group?.company || "")}">
                </div>

                <div>
                    <label>English Level</label>
                    <select id="group-level">
                        ${[
                            "Beginner",
                            "Elementary",
                            "Pre-Intermediate",
                            "Intermediate",
                            "Upper-Intermediate",
                            "Advanced"
                        ].map(level => `
                            <option ${group?.level === level ? "selected" : ""}>
                                ${level}
                            </option>
                        `).join("")}
                    </select>
                </div>
            </div>

            <label>Students (one name per line)</label>
            <textarea id="group-students">${existingStudents.map(s =>
                escapeHTML(s.name)
            ).join("\n")}</textarea>

            <br><br>

            <button class="primary-btn" type="submit">Save Group</button>
            <button type="button" class="secondary-btn"
                onclick="renderGroups()">Cancel</button>
        </form>
    `;

    $("group-edit-form").addEventListener("submit", async event => {
        event.preventDefault();

        const name = $("group-name").value.trim();
        const company = $("group-company").value.trim();
        const level = $("group-level").value;

        const names = $("group-students").value
            .split("\n")
            .map(s => s.trim())
            .filter(Boolean);

        if (!name) return;

        let savedGroup;

        if (groupId) {
            const { data, error } = await db
                .from("groups")
                .update({ name, company, level })
                .eq("id", groupId)
                .select()
                .single();

            if (error) return notify(error.message);
            savedGroup = data;
        } else {
            const { data, error } = await db
                .from("groups")
                .insert({
                    name,
                    company,
                    level,
                    sort_order: groups.length + 1
                })
                .select()
                .single();

            if (error) return notify(error.message);
            savedGroup = data;
        }

        if (groupId) {
            const { error: deactivateError } = await db
                .from("students")
                .update({ active: false })
                .eq("group_id", groupId);

            if (deactivateError) return notify(deactivateError.message);
        }

        if (names.length) {
            const { error } = await db
                .from("students")
                .insert(names.map(studentName => ({
                    group_id: savedGroup.id,
                    name: studentName,
                    active: true
                })));

            if (error) return notify(error.message);
        }

        notify("Group saved successfully.");
        await refreshData();
        renderGroups();
    });
}

async function archiveGroup(id) {
    if (!confirm("Archive this group? Its assessment history will be preserved.")) {
        return;
    }

    const { error } = await db
        .from("groups")
        .update({ archived: true })
        .eq("id", id);

    if (error) return notify(error.message);

    notify("Group archived.");
    await refreshData();
    renderGroups();
}


/* ======================================
   TEACHER ASSESSMENT
====================================== */

async function renderAssessment() {
    await refreshData();

    const activeGroups = groups.filter(g => !g.archived);

    $("content").innerHTML = `
        <div class="card">
            <h3>Select Presentation Group</h3>

            <select id="assessment-group">
                <option value="">Choose a group</option>

                ${activeGroups.map(g => `
                    <option value="${g.id}"
                        ${currentGroup === g.id ? "selected" : ""}>
                        ${escapeHTML(g.name)} — ${escapeHTML(g.company)}
                    </option>
                `).join("")}
            </select>
        </div>

        <div id="assessment-area"></div>
    `;

    $("assessment-group").addEventListener("change", async event => {
        currentGroup = event.target.value;
        await loadGroupAssessment();
    });

    if (currentGroup) await loadGroupAssessment();
}

async function loadGroupAssessment() {
    if (!currentGroup) return;

    const { data: groupData } = await db
        .from("group_assessments")
        .select("*")
        .eq("group_id", currentGroup)
        .eq("teacher_id", currentUser.id)
        .maybeSingle();

    groupScores = groupData?.scores || Array(5).fill(null);

    const groupStudents = students.filter(
        s => s.group_id === currentGroup
    );

    const { data: individualData } = await db
        .from("individual_assessments")
        .select("*")
        .eq("teacher_id", currentUser.id)
        .in("student_id", groupStudents.map(s => s.id));

    $("assessment-area").innerHTML = `
        <div class="card">
            <div class="section-heading">
                <h3>Part A — Group Assessment</h3>
                <span class="badge">Maximum 25 points</span>
            </div>

            <div id="group-score-rows">
                ${GROUP_CRITERIA.map((criterion, index) =>
                    scoreRow(criterion, index, groupScores[index], "group")
                ).join("")}
            </div>

            <div class="total-box">
                <span>Group Total</span>
                <span id="group-total">${total(groupScores)} / 25</span>
            </div>

            <br>

            <button class="primary-btn" onclick="saveGroupAssessment()">
                Save Group Assessment
            </button>
        </div>

        <div class="card">
            <div class="section-heading">
                <h3>Part B — Individual Assessment</h3>
                <span class="badge">Maximum 35 points</span>
            </div>

            <div class="student-list">
                ${groupStudents.map(student => {
                    const completed = individualData?.some(
                        a => a.student_id === student.id
                    );

                    return `
                        <button class="student-tab"
                            onclick="selectStudent('${student.id}')">
                            ${escapeHTML(student.name)}
                            ${completed ? " ✓" : ""}
                        </button>
                    `;
                }).join("")}
            </div>

            <div id="individual-area">
                <p class="empty-state">Select a student to begin their assessment.</p>
            </div>
        </div>
    `;

    attachScoreButtons("group");
}

function scoreRow(criterion, index, selected, type) {
    return `
        <div class="score-row">
            <strong>${escapeHTML(criterion)}</strong>

            <div class="score-buttons">
                ${[0, 1, 2, 3, 4, 5].map(value => `
                    <button class="score-btn
                        ${Number(selected) === value && selected !== null ? "selected" : ""}"
                        data-type="${type}"
                        data-index="${index}"
                        data-score="${value}">
                        ${value}
                    </button>
                `).join("")}
            </div>
        </div>
    `;
}

function attachScoreButtons(type) {
    document.querySelectorAll(`.score-btn[data-type="${type}"]`)
        .forEach(button => {
            button.addEventListener("click", () => {
                const index = Number(button.dataset.index);
                const score = Number(button.dataset.score);

                if (type === "group") groupScores[index] = score;
                else individualScores[index] = score;

                button.parentElement.querySelectorAll(".score-btn")
                    .forEach(btn => btn.classList.remove("selected"));

                button.classList.add("selected");

                const sum = type === "group"
                    ? total(groupScores)
                    : total(individualScores);

                const totalElement = $(type + "-total");
                if (totalElement) {
                    totalElement.textContent =
                        type === "group" ? `${sum} / 25` : `${sum} / 35`;
                }
            });
        });
}

async function saveGroupAssessment() {
    if (groupScores.some(score => score === null)) {
        return notify("Please score all five group criteria.");
    }

    const { error } = await db
        .from("group_assessments")
        .upsert({
            group_id: currentGroup,
            teacher_id: currentUser.id,
            scores: groupScores
        }, {
            onConflict: "group_id,teacher_id"
        });

    if (error) return notify(error.message);

    notify("Group assessment saved.");
}

async function selectStudent(studentId) {
    currentStudent = studentId;

    const student = students.find(s => s.id === studentId);

    const { data } = await db
        .from("individual_assessments")
        .select("*")
        .eq("student_id", studentId)
        .eq("teacher_id", currentUser.id)
        .maybeSingle();

    individualScores = data?.scores || Array(7).fill(null);

    $("individual-area").innerHTML = `
        <h4>${escapeHTML(student.name)}</h4>

        ${INDIVIDUAL_CRITERIA.map((criterion, index) =>
            scoreRow(criterion, index, individualScores[index], "individual")
        ).join("")}

        <div class="total-box">
            <span>Individual Total</span>
            <span id="individual-total">${total(individualScores)} / 35</span>
        </div>

        <br>

        <button class="primary-btn" onclick="saveIndividualAssessment()">
            Save Student Assessment
        </button>
    `;

    attachScoreButtons("individual");

    document.querySelectorAll(".student-tab").forEach(button => {
        button.classList.toggle(
            "active",
            button.textContent.includes(student.name)
        );
    });
}

async function saveIndividualAssessment() {
    if (!currentStudent) return;

    if (individualScores.some(score => score === null)) {
        return notify("Please score all seven individual criteria.");
    }

    const { error } = await db
        .from("individual_assessments")
        .upsert({
            student_id: currentStudent,
            teacher_id: currentUser.id,
            scores: individualScores
        }, {
            onConflict: "student_id,teacher_id"
        });

    if (error) return notify(error.message);

    notify("Individual assessment saved.");

    await loadGroupAssessment();
    await selectStudent(currentStudent);
}


/* ======================================
   ADMIN RESULTS AND AVERAGES
====================================== */

async function renderResults() {
    await refreshData();

    const [groupResult, individualResult] = await Promise.all([
        db.from("group_assessments")
            .select("*, profiles(display_name), groups(name)"),

        db.from("individual_assessments")
            .select("*, profiles(display_name), students(name, group_id)")
    ]);

    if (groupResult.error || individualResult.error) {
        $("content").innerHTML =
            `<div class="card">${escapeHTML(
                groupResult.error?.message || individualResult.error?.message
            )}</div>`;
        return;
    }

    const groupAssessments = groupResult.data || [];
    const individualAssessments = individualResult.data || [];

    $("content").innerHTML = `
        <div class="card">
            <h3>Group Assessment Results</h3>

            <label>Select Group</label>
            <select id="results-group">
                <option value="">All groups</option>
                ${groups.map(g => `
                    <option value="${g.id}">${escapeHTML(g.name)}</option>
                `).join("")}
            </select>

            <div id="group-results-table"></div>
        </div>

        <div class="card">
            <h3>Individual Assessment Results</h3>

            <label>Select Group</label>
            <select id="individual-results-group">
                <option value="">All groups</option>
                ${groups.map(g => `
                    <option value="${g.id}">${escapeHTML(g.name)}</option>
                `).join("")}
            </select>

            <div id="individual-results-table"></div>
        </div>
    `;

    const drawGroupResults = () => {
        const selected = $("results-group").value;

        const rows = groupAssessments.filter(a =>
            !selected || a.group_id === selected
        );

        $("group-results-table").innerHTML = `
            <div class="table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>Group</th>
                            <th>Teacher</th>
                            ${GROUP_CRITERIA.map(c => `<th>${escapeHTML(c)}</th>`).join("")}
                            <th>Total</th>
                        </tr>
                    </thead>

                    <tbody>
                        ${rows.map(a => `
                            <tr>
                                <td>${escapeHTML(a.groups?.name)}</td>
                                <td>${escapeHTML(a.profiles?.display_name)}</td>
                                ${a.scores.map(s => `<td>${s}</td>`).join("")}
                                <td><strong>${total(a.scores)} / 25</strong></td>
                            </tr>
                        `).join("")}

                        ${rows.length ? "" : `
                            <tr><td colspan="8">No group assessments yet.</td></tr>
                        `}
                    </tbody>
                </table>
            </div>

            ${renderAverageTable(rows, GROUP_CRITERIA, 25)}
        `;
    };

    const drawIndividualResults = () => {
        const selected = $("individual-results-group").value;

        const rows = individualAssessments.filter(a =>
            !selected || a.students?.group_id === selected
        );

        $("individual-results-table").innerHTML = `
            <div class="table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>Student</th>
                            <th>Teacher</th>
                            ${INDIVIDUAL_CRITERIA.map(c => `<th>${escapeHTML(c)}</th>`).join("")}
                            <th>Total</th>
                        </tr>
                    </thead>

                    <tbody>
                        ${rows.map(a => `
                            <tr>
                                <td>${escapeHTML(a.students?.name)}</td>
                                <td>${escapeHTML(a.profiles?.display_name)}</td>
                                ${a.scores.map(s => `<td>${s}</td>`).join("")}
                                <td><strong>${total(a.scores)} / 35</strong></td>
                            </tr>
                        `).join("")}

                        ${rows.length ? "" : `
                            <tr><td colspan="10">No individual assessments yet.</td></tr>
                        `}
                    </tbody>
                </table>
            </div>

            ${renderAverageTable(rows, INDIVIDUAL_CRITERIA, 35)}
        `;
    };

    $("results-group").addEventListener("change", drawGroupResults);
    $("individual-results-group").addEventListener("change", drawIndividualResults);

    drawGroupResults();
    drawIndividualResults();
}

function renderAverageTable(rows, criteria, maximum) {
    if (!rows.length) return "";

    const averages = criteria.map((criterion, index) => {
        const values = rows.map(row => row.scores[index]);
        return values.reduce((a, b) => a + b, 0) / values.length;
    });

    const totals = rows.map(row => total(row.scores));
    const averageTotal = totals.reduce((a, b) => a + b, 0) / totals.length;

    return `
        <h4 style="margin-top:25px;">Average Scores Across Submitted Assessments</h4>

        <div class="table-wrap">
            <table>
                <thead>
                    <tr>
                        ${criteria.map(c => `<th>${escapeHTML(c)}</th>`).join("")}
                        <th>Average Total</th>
                    </tr>
                </thead>

                <tbody>
                    <tr>
                        ${averages.map(a => `<td><strong>${a.toFixed(2)}</strong></td>`).join("")}
                        <td><strong>${averageTotal.toFixed(2)} / ${maximum}</strong></td>
                    </tr>
                </tbody>
            </table>
        </div>
    `;
}


/* ======================================
   RUNNING ORDER
====================================== */

async function renderRunningOrder() {
    await refreshData();

    const editable = currentProfile.role === "admin";

    $("content").innerHTML = `
        <div class="section-heading">
            <h3>Event Programme</h3>

            ${editable ? `
                <button class="primary-btn" onclick="activityForm()">
                    + Add Activity
                </button>
            ` : ""}
        </div>

        <div class="card" id="activity-form-container" hidden></div>

        <div class="card">
            <div class="table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>Order</th>
                            <th>Activity</th>
                            <th>Responsible</th>
                            <th>Duration</th>
                            <th>Status</th>
                            ${editable ? "<th>Actions</th>" : ""}
                        </tr>
                    </thead>

                    <tbody>
                        ${runningOrder.map((activity, index) => `
                            <tr>
                                <td>${index + 1}</td>
                                <td>
                                    <strong>${escapeHTML(activity.title)}</strong>
                                    <br>
                                    <small class="muted">
                                        ${escapeHTML(activity.description)}
                                    </small>
                                </td>
                                <td>${escapeHTML(activity.responsible)}</td>
                                <td>${activity.duration || 0} min</td>
                                <td>
                                    ${activity.is_current
                                        ? '<span class="badge">CURRENT</span>'
                                        : "Upcoming"}
                                </td>

                                ${editable ? `
                                    <td>
                                        <button class="secondary-btn"
                                            onclick="setCurrentActivity('${activity.id}')">
                                            Set Current
                                        </button>

                                        <button class="secondary-btn"
                                            onclick="activityForm('${activity.id}')">
                                            Edit
                                        </button>

                                        <button class="danger-btn"
                                            onclick="deleteActivity('${activity.id}')">
                                            Delete
                                        </button>
                                    </td>
                                ` : ""}
                            </tr>
                        `).join("")}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

async function activityForm(id = null) {
    const activity = runningOrder.find(a => a.id === id);

    const container = $("activity-form-container");
    container.hidden = false;

    container.innerHTML = `
        <h3>${activity ? "Edit Activity" : "New Activity"}</h3>

        <form id="activity-form">
            <label>Activity Title</label>
            <input id="activity-title"
                value="${escapeHTML(activity?.title || "")}" required>

            <label>Description</label>
            <textarea id="activity-description">${escapeHTML(activity?.description || "")}</textarea>

            <div class="form-row">
                <div>
                    <label>Responsible / Speaker</label>
                    <input id="activity-responsible"
                        value="${escapeHTML(activity?.responsible || "")}">
                </div>

                <div>
                    <label>Duration (minutes)</label>
                    <input id="activity-duration" type="number" min="0"
                        value="${activity?.duration || 0}">
                </div>
            </div>

            <br>

            <button class="primary-btn">Save Activity</button>
            <button type="button" class="secondary-btn"
                onclick="renderRunningOrder()">Cancel</button>
        </form>
    `;

    $("activity-form").addEventListener("submit", async event => {
        event.preventDefault();

        const payload = {
            title: $("activity-title").value.trim(),
            description: $("activity-description").value.trim(),
            responsible: $("activity-responsible").value.trim(),
            duration: Number($("activity-duration").value) || 0
        };

        if (!payload.title) return;

        let result;

        if (id) {
            result = await db.from("running_order")
                .update(payload)
                .eq("id", id);
        } else {
            payload.position = runningOrder.length + 1;
            payload.is_current = runningOrder.length === 0;

            result = await db.from("running_order").insert(payload);
        }

        if (result.error) return notify(result.error.message);

        notify("Running order updated.");
        await refreshData();
        renderRunningOrder();
    });
}

async function setCurrentActivity(id) {
    const { error } = await db.rpc("set_current_activity", {
        activity_id: id
    });

    if (error) return notify(error.message);

    notify("Current activity updated.");
    await refreshData();
    renderRunningOrder();
}

async function deleteActivity(id) {
    if (!confirm("Delete this activity?")) return;

    const { error } = await db
        .from("running_order")
        .delete()
        .eq("id", id);

    if (error) return notify(error.message);

    notify("Activity deleted.");
    await refreshData();
    renderRunningOrder();
}


/* ======================================
   PRESENTER SCREEN
====================================== */

async function renderPresenter() {
    await refreshData();

    const index = runningOrder.findIndex(a => a.is_current);
    const current = index >= 0 ? runningOrder[index] : null;
    const previous = index > 0 ? runningOrder[index - 1] : null;
    const next = index >= 0 ? runningOrder[index + 1] : runningOrder[0];

    $("content").innerHTML = `
        <div class="activity-display">
            <span class="label">NOW / CURRENT ACTIVITY</span>

            <h2>${escapeHTML(current?.title || "No current activity")}</h2>

            <p>${escapeHTML(current?.description || "")}</p>
            <br>
            <strong>${escapeHTML(current?.responsible || "")}</strong>
        </div>

        <div class="card">
            <span class="badge">NEXT</span>
            <h2 style="margin:15px 0;">
                ${escapeHTML(next?.title || "End of programme")}
            </h2>
            <p class="muted">
                ${escapeHTML(next?.responsible || "")}
            </p>

            <div class="presenter-navigation">
                <button class="secondary-btn"
                    onclick="navigateActivity(-1)"
                    ${index <= 0 ? "disabled" : ""}>
                    ← Previous
                </button>

                <button class="primary-btn"
                    onclick="navigateActivity(1)"
                    ${index < 0 || index >= runningOrder.length - 1 ? "disabled" : ""}>
                    Next →
                </button>
            </div>
        </div>

        <div class="card">
            <h3>Previous Activity</h3>
            <p>${escapeHTML(previous?.title || "No previous activity")}</p>
        </div>

        <div class="card">
            <h3>Programme Overview</h3>
            <button class="action-btn" onclick="showPage('running')">
                View Full Running Order
            </button>
        </div>
    `;
}

async function navigateActivity(direction) {
    const index = runningOrder.findIndex(a => a.is_current);
    const target = runningOrder[index + direction];

    if (!target) return;

    await setCurrentActivity(target.id);
    renderPresenter();
}


/* ======================================
   MESSAGES
====================================== */

async function renderMessages() {
    const { data, error } = await db
        .from("messages")
        .select("*")
        .order("created_at", { ascending: false });

    if (error) {
        $("content").innerHTML =
            `<div class="card">${escapeHTML(error.message)}</div>`;
        return;
    }

    $("content").innerHTML = `
        <div class="card">
            <h3>Send a Message</h3>

            <form id="message-form">
                <textarea id="message-body"
                    placeholder="Write your message to the presenter..."
                    required></textarea>

                <br><br>

                <button class="primary-btn">Send Message</button>
            </form>
        </div>

        <div class="card">
            <h3>Message History</h3>

            <div id="message-list">
                ${(data || []).map(message => `
                    <div class="message">
                        <strong>${escapeHTML(message.sender_name)}</strong>
                        <p>${escapeHTML(message.body)}</p>
                        <small>${formatDate(message.created_at)}</small>
                    </div>
                `).join("") || '<p class="empty-state">No messages yet.</p>'}
            </div>
        </div>
    `;

    $("message-form").addEventListener("submit", async event => {
        event.preventDefault();

        const body = $("message-body").value.trim();
        if (!body) return;

        const { error } = await db.from("messages").insert({
            sender_id: currentUser.id,
            sender_name: currentProfile.display_name,
            body
        });

        if (error) return notify(error.message);

        notify("Message sent.");
        renderMessages();
    });

    // Mark received messages as read.
    await db.from("messages")
        .update({ read_at: new Date().toISOString() })
        .is("read_at", null)
        .neq("sender_id", currentUser.id);
}


/* ======================================
   AUTOMATIC SESSION RESTORE
====================================== */

(async function restoreSession() {
    const { data } = await db.auth.getSession();

    if (data.session) {
        currentUser = data.session.user;
        await loadProfile();
    }
})();
