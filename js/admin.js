/* =========================================
   ADMIN DASHBOARD
========================================= */

App.renderOverview = async function() {
    if (this.profile.role !== "admin") {
        return this.showPage("assessment");
    }

    const [
        groupAssessments,
        individualAssessments,
        profiles
    ] = await Promise.all([

        db.from("group_assessments").select("id"),

        db.from("individual_assessments").select("id"),

        db.from("profiles")
            .select("id")
            .in("role", ["teacher"])

    ]);

    if (groupAssessments.error) throw groupAssessments.error;
    if (individualAssessments.error) throw individualAssessments.error;
    if (profiles.error) throw profiles.error;

    document.getElementById("page-content").innerHTML = `
        <div class="stats-grid">

            <div class="stat-card">
                <span>Total Groups</span>
                <strong>
                    ${this.groups.filter(g => !g.archived).length}
                </strong>
            </div>

            <div class="stat-card">
                <span>Total Students</span>
                <strong>${this.students.length}</strong>
            </div>

            <div class="stat-card">
                <span>Group Assessments</span>
                <strong>${groupAssessments.data.length}</strong>
            </div>

            <div class="stat-card">
                <span>Individual Assessments</span>
                <strong>${individualAssessments.data.length}</strong>
            </div>

        </div>

        <div class="card">

            <h2>Event Overview</h2>

            <p>
                Monitor assessments, participants and the event programme.
            </p>

            <button
                class="primary-btn"
                onclick="App.showPage('results')">

                View Assessment Results

            </button>

        </div>
    `;
};


/* =========================================
   GROUP MANAGEMENT
========================================= */

App.renderGroups = async function() {

    if (this.profile.role !== "admin") {
        return this.error("Access denied.");
    }

    const content = document.getElementById("page-content");

    content.innerHTML = `
        <div class="card">

            <div class="card-header">

                <h2>Manage Groups</h2>

                <button class="primary-btn" id="add-group-btn">
                    Add Group
                </button>

            </div>

            <div id="group-form-area"></div>

            <div class="table-wrapper">

                <table>

                    <thead>
                        <tr>
                            <th>Group</th>
                            <th>Company</th>
                            <th>Level</th>
                            <th>Students</th>
                            <th>Status</th>
                            <th>Actions</th>
                        </tr>
                    </thead>

                    <tbody>

                        ${this.groups.map(group => {

                            const students = this.students.filter(
                                student => student.group_id === group.id
                            );

                            return `
                                <tr>

                                    <td>${this.escape(group.name)}</td>

                                    <td>${this.escape(group.company)}</td>

                                    <td>${this.escape(group.level)}</td>

                                    <td>${students.length}</td>

                                    <td>
                                        ${group.archived
                                            ? '<span class="badge badge-pending">Archived</span>'
                                            : '<span class="badge badge-complete">Active</span>'}
                                    </td>

                                    <td>

                                        <button
                                            class="small-btn edit-group"
                                            data-id="${group.id}">

                                            Edit

                                        </button>

                                        <button
                                            class="small-btn archive-group"
                                            data-id="${group.id}">

                                            ${group.archived ? "Restore" : "Archive"}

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

    document.getElementById("add-group-btn")
        .addEventListener("click", () => this.groupForm());

    content.querySelectorAll(".edit-group").forEach(button => {

        button.addEventListener("click", () => {
            this.groupForm(button.dataset.id);
        });

    });

    content.querySelectorAll(".archive-group").forEach(button => {

        button.addEventListener("click", () => {
            this.toggleArchive(button.dataset.id);
        });

    });
};


/* =========================================
   GROUP FORM
========================================= */

App.groupForm = function(groupId = null) {

    const group = this.groups.find(item => item.id === groupId);

    const students = group
        ? this.students.filter(student => student.group_id === group.id)
        : [];

    const area = document.getElementById("group-form-area");

    area.innerHTML = `
        <div class="card">

            <h3>${group ? "Edit Group" : "Create Group"}</h3>

            <form id="group-form">

                <div class="form-grid">

                    <div class="form-field">

                        <label>Group Name</label>

                        <input
                            name="name"
                            required
                            value="${this.escape(group?.name || "")}">

                    </div>

                    <div class="form-field">

                        <label>Company</label>

                        <input
                            name="company"
                            required
                            value="${this.escape(group?.company || "")}">

                    </div>

                    <div class="form-field">

                        <label>Level</label>

                        <select name="level" required>

                            ${[
                                "Beginner",
                                "Elementary",
                                "Pre-Intermediate",
                                "Intermediate",
                                "Upper-Intermediate",
                                "Advanced"
                            ].map(level => `

                                <option
                                    value="${level}"
                                    ${group?.level === level ? "selected" : ""}>

                                    ${level}

                                </option>

                            `).join("")}

                        </select>

                    </div>

                </div>

                <div class="form-field">

                    <label>Students (one name per line)</label>

                    <textarea
                        name="students"
                        placeholder="Enter one student per line">${students.map(student => this.escape(student.name)).join("\n")}</textarea>

                </div>

                <button class="primary-btn" type="submit">
                    Save Group
                </button>

                <button
                    class="secondary-btn"
                    type="button"
                    id="cancel-group">

                    Cancel

                </button>

            </form>

        </div>
    `;

    document.getElementById("cancel-group").onclick = () => {
        area.innerHTML = "";
    };

    document.getElementById("group-form").onsubmit = async event => {

        event.preventDefault();

        const form = new FormData(event.target);

        const groupData = {
            name: form.get("name").trim(),
            company: form.get("company").trim(),
            level: form.get("level")
        };

        const names = [...new Set(
            String(form.get("students"))
                .split("\n")
                .map(name => name.trim())
                .filter(Boolean)
        )];

        try {

            let savedGroup;

            if (group) {

                const { data, error } = await db
                    .from("groups")
                    .update(groupData)
                    .eq("id", group.id)
                    .select()
                    .single();

                if (error) throw error;

                savedGroup = data;

            } else {

                const { data, error } = await db
                    .from("groups")
                    .insert({
                        ...groupData,
                        sort_order: this.groups.length + 1,
                        archived: false
                    })
                    .select()
                    .single();

                if (error) throw error;

                savedGroup = data;

            }

            await this.syncGroupStudents(savedGroup.id, names);

            this.toast("Group saved successfully.");

            await this.refreshData();

        } catch (error) {

            console.error("Group save error:", error);

            this.error(error.message);

        }
    };
};


/* =========================================
   SYNCHRONISE GROUP STUDENTS
========================================= */

App.syncGroupStudents = async function(groupId, names) {

    const { data: existing, error } = await db
        .from("students")
        .select("*")
        .eq("group_id", groupId);

    if (error) throw error;

    const records = existing || [];

    for (const name of names) {

        const match = records.find(
            student =>
                student.name.toLowerCase() === name.toLowerCase()
        );

        if (match) {

            if (!match.active) {

                const { error } = await db
                    .from("students")
                    .update({ active: true })
                    .eq("id", match.id);

                if (error) throw error;

            }

        } else {

            const { error } = await db
                .from("students")
                .insert({
                    group_id: groupId,
                    name,
                    active: true
                });

            if (error) throw error;

        }
    }

    const removed = records.filter(student =>
        student.active &&
        !names.some(
            name => name.toLowerCase() === student.name.toLowerCase()
        )
    );

    for (const student of removed) {

        const { error } = await db
            .from("students")
            .update({ active: false })
            .eq("id", student.id);

        if (error) throw error;

    }
};


/* =========================================
   ARCHIVE / RESTORE GROUP
========================================= */

App.toggleArchive = async function(groupId) {

    const group = this.groups.find(item => item.id === groupId);

    if (!group) return;

    const { error } = await db
        .from("groups")
        .update({ archived: !group.archived })
        .eq("id", groupId);

    if (error) return this.error(error.message);

    this.toast(
        group.archived ? "Group restored." : "Group archived."
    );

    await this.refreshData();
};


/* =========================================
   ASSESSMENT RESULTS
========================================= */

App.renderResults = async function() {

    if (this.profile.role !== "admin") {
        return this.error("Access denied.");
    }

    const content = document.getElementById("page-content");

    content.innerHTML = `
        <div class="card">
            <h2>Assessment Results</h2>
            <p>Review teacher assessments and compare student performance.</p>
            <p>Loading assessment records...</p>
        </div>
    `;

    try {

        const [
            groupResult,
            individualResult,
            teacherResult
        ] = await Promise.all([

            db.from("group_assessments")
                .select("*, profiles(display_name), groups(name)")
                .order("updated_at", { ascending: false }),

            db.from("individual_assessments")
                .select("*, profiles(display_name), students(name, group_id)")
                .order("updated_at", { ascending: false }),

            db.from("profiles")
                .select("id, display_name")
                .eq("role", "teacher")
                .order("display_name", { ascending: true })

        ]);

        if (groupResult.error) throw groupResult.error;
        if (individualResult.error) throw individualResult.error;
        if (teacherResult.error) throw teacherResult.error;

        this.groupResults = groupResult.data || [];
        this.individualResults = individualResult.data || [];
        this.resultTeachers = teacherResult.data || [];

        content.innerHTML = `

            <div class="card results-filter-card">

                <h2>Choose Results View</h2>

                <div class="form-field">

                    <label for="results-mode">Results view</label>

                    <select id="results-mode">
                        <option value="teacher">Teacher Results</option>
                        <option value="student">Student Results</option>
                    </select>

                </div>

                <div id="teacher-results-filters">

                    <div class="form-grid">

                        <div class="form-field">

                            <label for="results-teacher">
                                Select Teacher
                            </label>

                            <select id="results-teacher">

                                <option value="">
                                    All Teachers
                                </option>

                                ${this.resultTeachers.map(teacher => `
                                    <option value="${teacher.id}">
                                        ${this.escape(
                                            teacher.display_name || "Unnamed Teacher"
                                        )}
                                    </option>
                                `).join("")}

                            </select>

                        </div>

                        <div class="form-field">

                            <label for="results-group">
                                Filter by Group
                            </label>

                            <select id="results-group">

                                <option value="">All Groups</option>

                                ${this.groups.map(group => `
                                    <option value="${group.id}">
                                        ${this.escape(group.name)}
                                    </option>
                                `).join("")}

                            </select>

                        </div>

                    </div>

                </div>

                <div id="student-results-filters" class="hidden">

                    <div class="form-field">

                        <label for="results-student">
                            Select Student
                        </label>

                        <select id="results-student">

                            <option value="">
                                Choose a student
                            </option>

                            ${this.students.map(student => `
                                <option value="${student.id}">
                                    ${this.escape(student.name)}
                                </option>
                            `).join("")}

                        </select>

                    </div>

                </div>

            </div>

            <div id="results-content"></div>

        `;

        document.getElementById("results-mode").addEventListener(
            "change",
            () => this.updateResultFilters()
        );

        document.getElementById("results-teacher").addEventListener(
            "change",
            () => this.updateResultFilters()
        );

        document.getElementById("results-group").addEventListener(
            "change",
            () => this.updateResultFilters()
        );

        document.getElementById("results-student").addEventListener(
            "change",
            () => this.updateResultFilters()
        );

        this.updateResultFilters();

    } catch (error) {

        console.error("Results loading error:", error);

        content.innerHTML = `
            <div class="card">
                <h2>Unable to load results</h2>
                <p>${this.escape(error.message || "An unexpected error occurred.")}</p>
            </div>
        `;

        this.error(
            error.message || "Unable to load assessment results."
        );

    }
};


/* =========================================
   FILTER AND DISPLAY RESULTS
========================================= */

App.updateResultFilters = function() {

    const mode = document.getElementById("results-mode")?.value || "teacher";

    const teacherFilters = document.getElementById(
        "teacher-results-filters"
    );

    const studentFilters = document.getElementById(
        "student-results-filters"
    );

    const content = document.getElementById("results-content");

    if (!content) return;

    teacherFilters.classList.toggle("hidden", mode !== "teacher");
    studentFilters.classList.toggle("hidden", mode !== "student");

    if (mode === "student") {

        const studentId = document.getElementById("results-student").value;

        if (!studentId) {
            content.innerHTML = `
                <div class="card results-empty">
                    <h3>Select a Student</h3>
                    <p>
                        Choose a student above to compare the individual
                        assessment scores submitted by each teacher.
                    </p>
                </div>
            `;
            return;
        }

        const rows = this.individualResults.filter(
            row => row.student_id === studentId
        );

        const student = this.students.find(
            item => item.id === studentId
        );

        content.innerHTML = this.renderStudentComparison(
            student,
            rows
        );

        return;
    }

    const teacherId = document.getElementById("results-teacher").value;
    const groupId = document.getElementById("results-group").value;

    const groupRows = this.groupResults.filter(row =>
        (!teacherId || row.teacher_id === teacherId) &&
        (!groupId || row.group_id === groupId)
    );

    const individualRows = this.individualResults.filter(row =>
        (!teacherId || row.teacher_id === teacherId) &&
        (!groupId || row.students?.group_id === groupId)
    );

    const selectedTeacher = this.resultTeachers.find(
        teacher => teacher.id === teacherId
    );

    const teacherHeading = selectedTeacher
        ? this.escape(selectedTeacher.display_name)
        : "All Teachers";

    content.innerHTML = `

        <div class="results-heading">

            <h2>${teacherHeading}</h2>

            <p>
                ${groupRows.length} group assessments |
                ${individualRows.length} individual assessments
            </p>

        </div>

        <div class="card">

            <h2>Group Assessments</h2>

            ${this.renderAssessmentResultsTable(
                groupRows,
                this.groupCriteria,
                25,
                "groups"
            )}

            <h3>Group Criterion Averages</h3>

            ${this.renderAverageTable(
                groupRows,
                this.groupCriteria
            )}

        </div>

        <div class="card">

            <h2>Individual Assessments</h2>

            ${this.renderAssessmentResultsTable(
                individualRows,
                this.individualCriteria,
                35,
                "students"
            )}

            <h3>Individual Criterion Averages</h3>

            ${this.renderAverageTable(
                individualRows,
                this.individualCriteria
            )}

        </div>

    `;
};


/* =========================================
   STUDENT RESULTS COMPARISON
========================================= */

App.renderStudentComparison = function(student, rows) {

    if (!student) {
        return `
            <div class="card">
                <p>Student not found.</p>
            </div>
        `;
    }

    if (!rows.length) {
        return `
            <div class="card results-empty">

                <h2>${this.escape(student.name)}</h2>

                <p>
                    No individual assessments have been submitted
                    for this student yet.
                </p>

            </div>
        `;
    }

    const criteria = this.individualCriteria;

    /*
       Calculate each teacher's result.

       Missing criterion values are excluded.
       Partial assessments are normalized to a score out of 35.
    */

    const teacherScores = rows.map(row => {

        const scores = row.scores || [];

        const validScores = scores
            .slice(0, criteria.length)
            .map(value => value === null || value === undefined || value === ""
                ? null
                : Number(value)
            )
            .map(value =>
                Number.isFinite(value) && value >= 0 && value <= 5
                    ? value
                    : null
            );

        const submittedScores = validScores.filter(
            value => value !== null
        );

        const total = submittedScores.reduce(
            (sum, value) => sum + value,
            0
        );

        const answered = submittedScores.length;

        const percentage = answered
            ? (total / (answered * 5)) * 100
            : null;

        const normalizedTotal = percentage === null
            ? null
            : (percentage / 100) * 35;

        return {
            row,
            scores: validScores,
            total,
            answered,
            percentage,
            normalizedTotal,
            teacherName: row.profiles?.display_name || "Unknown Teacher"
        };

    });

    /*
       Overall average:
       Average of available teacher percentages.
       Missing assessments are not counted as zero.
    */

    const validTeacherScores = teacherScores.filter(
        item => item.percentage !== null
    );

    const overallPercentage = validTeacherScores.length
        ? validTeacherScores.reduce(
            (sum, item) => sum + item.percentage,
            0
        ) / validTeacherScores.length
        : null;

    const overallScore = overallPercentage === null
        ? null
        : (overallPercentage / 100) * 35;

    /*
       Average for each individual criterion.
    */

    const criterionAverages = criteria.map((criterion, index) => {

        const values = teacherScores
            .map(item => item.scores[index])
            .filter(value => value !== null && value !== undefined);

        const average = values.length
            ? values.reduce((sum, value) => sum + value, 0) / values.length
            : null;

        return {
            criterion,
            average,
            count: values.length
        };

    });

    const group = this.groups.find(
        item => item.id === student.group_id
    );

    return `

        <div class="card student-results-header">

            <h2>${this.escape(student.name)}</h2>

            <p>
                ${group ? this.escape(group.name) : "Group not assigned"}
            </p>

        </div>


        <!-- FINAL OVERALL AVERAGE -->

        <div class="student-average-card">

            <div class="student-average-info">

                <span>FINAL OVERALL AVERAGE</span>

                <h2>
                    ${overallPercentage === null
                        ? "-"
                        : `${overallPercentage.toFixed(2)}%`}
                </h2>

                <p>
                    ${overallScore === null
                        ? "No scores available"
                        : `${overallScore.toFixed(2)} / 35`}
                </p>

            </div>

            <div class="student-average-details">

                <div>
                    <strong>${validTeacherScores.length}</strong>
                    <span>Teachers assessed</span>
                </div>

                <div>
                    <strong>${this.resultTeachers.length}</strong>
                    <span>Total teachers</span>
                </div>

            </div>

            <p class="average-explanation">
                The final average is calculated from submitted teacher
                assessments only. Missing assessments are excluded.
            </p>

        </div>


        <!-- TEACHER-BY-TEACHER RESULTS -->

        <div class="card">

            <h2>Individual Teacher Assessments</h2>

            <p class="muted-text">
                Compare the scores each teacher awarded this student.
                Each criterion is marked out of 5.
            </p>

            <div class="table-wrapper">

                <table class="student-comparison-table">

                    <thead>

                        <tr>
                            <th>Teacher</th>

                            ${criteria.map(criterion => `
                                <th>${this.escape(criterion)}</th>
                            `).join("")}

                            <th>Total</th>
                            <th>Average</th>
                            <th>Date</th>
                        </tr>

                    </thead>

                    <tbody>

                        ${teacherScores.map(item => `

                            <tr>

                                <td>
                                    <strong>
                                        ${this.escape(item.teacherName)}
                                    </strong>
                                </td>

                                ${criteria.map((criterion, index) => {

                                    const score = item.scores[index];

                                    return `
                                        <td>
                                            ${score === null || score === undefined
                                                ? '<span class="missing-score">-</span>'
                                                : `<strong>${score}</strong>`}
                                        </td>
                                    `;

                                }).join("")}

                                <td>
                                    ${item.answered
                                        ? `${item.total} / ${item.answered * 5}`
                                        : "-"}
                                </td>

                                <td>
                                    ${item.percentage === null
                                        ? "-"
                                        : `${item.percentage.toFixed(2)}%`}
                                </td>

                                <td>
                                    ${item.row.updated_at
                                        ? new Date(item.row.updated_at).toLocaleDateString()
                                        : "-"}
                                </td>

                            </tr>

                        `).join("")}

                    </tbody>

                </table>

            </div>

        </div>


        <!-- CRITERION AVERAGES -->

        <div class="card">

            <h2>Average by Assessment Criterion</h2>

            <p class="muted-text">
                Each average is calculated independently using only
                the teachers who submitted a score for that criterion.
            </p>

            <div class="table-wrapper">

                <table>

                    <thead>

                        <tr>
                            <th>Assessment Criterion</th>
                            <th>Average Score</th>
                            <th>Teachers Included</th>
                        </tr>

                    </thead>

                    <tbody>

                        ${criterionAverages.map(item => `

                            <tr>

                                <td>
                                    ${this.escape(item.criterion)}
                                </td>

                                <td>
                                    <strong>
                                        ${item.average === null
                                            ? "-"
                                            : `${item.average.toFixed(2)} / 5`}
                                    </strong>
                                </td>

                                <td>${item.count}</td>

                            </tr>

                        `).join("")}

                    </tbody>

                </table>

            </div>

        </div>

    `;
};


/* =========================================
   ASSESSMENT RESULTS TABLE
========================================= */

App.renderAssessmentResultsTable = function(
    rows,
    criteria,
    maximum,
    type
) {

    if (!rows.length) {
        return `
            <p class="empty-state">
                No assessments submitted yet.
            </p>
        `;
    }

    return `

        <div class="table-wrapper">

            <table>

                <thead>

                    <tr>
                        <th>${type === "groups" ? "Group" : "Student"}</th>
                        <th>Teacher</th>
                        <th>Total</th>
                        <th>Date Updated</th>
                        <th>Criteria Scores</th>
                    </tr>

                </thead>

                <tbody>

                    ${rows.map(row => {

                        const scores = row.scores || [];

                        const total = this.calculateTotal(
                            scores,
                            criteria.length
                        );

                        const name = type === "groups"
                            ? row.groups?.name
                            : row.students?.name;

                        return `

                            <tr>

                                <td>
                                    ${this.escape(name || "Unknown")}
                                </td>

                                <td>
                                    ${this.escape(
                                        row.profiles?.display_name || "Unknown"
                                    )}
                                </td>

                                <td>
                                    <strong>${total} / ${maximum}</strong>
                                </td>

                                <td>
                                    ${row.updated_at
                                        ? new Date(row.updated_at).toLocaleDateString()
                                        : "-"}
                                </td>

                                <td>
                                    ${criteria.map((criterion, index) => `
                                        ${this.escape(criterion)}:
                                        ${scores[index] ?? "-"}
                                        <br>
                                    `).join("")}
                                </td>

                            </tr>

                        `;

                    }).join("")}

                </tbody>

            </table>

        </div>

    `;
};


/* =========================================
   CRITERION AVERAGES
========================================= */

App.renderAverageTable = function(rows, criteria) {

    if (!rows.length) {
        return `
            <p>
                No submitted assessments available for calculating averages.
            </p>
        `;
    }

    const averages = criteria.map((criterion, index) => {

        const values = rows
            .map(row => row.scores?.[index])
            .filter(value =>
                value !== undefined &&
                value !== null &&
                value !== "" &&
                Number.isFinite(Number(value))
            )
            .map(Number);

        const average = values.length
            ? values.reduce((sum, value) => sum + value, 0) / values.length
            : null;

        return {
            criterion,
            average,
            count: values.length
        };

    });

    return `

        <p class="muted-text">
            Averages are calculated using submitted scores only.
        </p>

        <div class="table-wrapper">

            <table>

                <thead>

                    <tr>
                        <th>Criterion</th>
                        <th>Average Score</th>
                        <th>Assessments</th>
                    </tr>

                </thead>

                <tbody>

                    ${averages.map(item => `

                        <tr>

                            <td>${this.escape(item.criterion)}</td>

                            <td>
                                ${item.average === null
                                    ? "-"
                                    : item.average.toFixed(2)}
                            </td>

                            <td>${item.count}</td>

                        </tr>

                    `).join("")}

                </tbody>

            </table>

        </div>

    `;
};



/* =========================================
   CRITERION AVERAGES
========================================= */

App.renderAverageTable = function(rows, criteria) {

    if (!rows.length) {
        return `
            <p>
                No submitted assessments available for calculating averages.
            </p>
        `;
    }

    const averages = criteria.map((criterion, index) => {

        const values = rows

            .filter(row =>
                row.scores?.[index] !== undefined &&
                row.scores?.[index] !== null
            )

            .map(row => Number(row.scores[index]));

        const average = values.length

            ? values.reduce((sum, value) => sum + value, 0) / values.length

            : null;

        return {
            criterion,
            average,
            count: values.length
        };

    });

    return `

        <p class="muted-text">
            Averages are calculated using submitted assessments only.
        </p>

        <div class="table-wrapper">

            <table>

                <thead>

                    <tr>
                        <th>Criterion</th>
                        <th>Average Score</th>
                        <th>Assessments</th>
                    </tr>

                </thead>

                <tbody>

                    ${averages.map(item => `

                        <tr>

                            <td>${this.escape(item.criterion)}</td>

                            <td>
                                ${item.average === null
                                    ? "-"
                                    : item.average.toFixed(2)}
                            </td>

                            <td>${item.count}</td>

                        </tr>

                    `).join("")}

                </tbody>

            </table>

        </div>

    `;
};
