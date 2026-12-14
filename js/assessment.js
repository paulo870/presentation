/* =========================================
   ASSESSMENT PAGE
========================================= */

App.renderAssessment = async function() {
    const content = document.getElementById("page-content");

    const activeGroups = this.groups.filter(group => !group.archived);

    content.innerHTML = `
        <div class="card">
            <h2>Group Assessment</h2>
            <p>Select a group to assess its presentation and individual participants.</p>

            <div class="form-field">
                <label>Select Group</label>
                <select id="assessment-group">
                    <option value="">Choose a group</option>
                    ${activeGroups.map(group => `
                        <option value="${group.id}">
                            ${this.escape(group.name)} — ${this.escape(group.company)}
                        </option>
                    `).join("")}
                </select>
            </div>

            <div id="assessment-area"></div>
        </div>
    `;

    document.getElementById("assessment-group")
        .addEventListener("change", async event => {
            const groupId = event.target.value;

            if (groupId) {
                try {
                    await this.loadGroupAssessment(groupId);
                } catch (error) {
                    console.error("Assessment loading error:", error);
                    this.error(error.message || "Unable to load assessments.");
                }
            } else {
                document.getElementById("assessment-area").innerHTML = "";
            }
        });
};


/* =========================================
   LOAD GROUP AND INDIVIDUAL ASSESSMENTS
========================================= */

App.loadGroupAssessment = async function(groupId) {

    const group = this.groups.find(item => item.id === groupId);

    if (!group) {
        return this.error("Group not found.");
    }

    const students = this.students.filter(
        student => student.group_id === groupId
    );

    const studentIds = students.length
        ? students.map(student => student.id)
        : ["00000000-0000-0000-0000-000000000000"];

    const [groupResult, individualResult] = await Promise.all([

        db.from("group_assessments")
            .select("*")
            .eq("group_id", groupId)
            .eq("teacher_id", this.user.id)
            .maybeSingle(),

        db.from("individual_assessments")
            .select("*")
            .eq("teacher_id", this.user.id)
            .in("student_id", studentIds)

    ]);

    if (groupResult.error) throw groupResult.error;

    if (individualResult.error) throw individualResult.error;

    const groupScores = groupResult.data?.scores || [];

    const individualScores = individualResult.data || [];

    const area = document.getElementById("assessment-area");

    area.innerHTML = `
        <hr>

        <h3>${this.escape(group.name)}</h3>

        <p>
            ${this.escape(group.company)} |
            ${this.escape(group.level)}
        </p>

        <!-- GROUP ASSESSMENT -->

        <div class="student-assessment">

            <h3>Group Performance</h3>

            <div class="assessment-criteria">

                ${this.groupCriteria.map((criterion, index) => `
                    <div class="criterion-row">

                        <label>
                            ${index + 1}. ${this.escape(criterion)}
                        </label>

                        <select
                            class="score-select group-score"
                            data-criterion="${index}">

                            ${this.scoreOptions(groupScores[index])}

                        </select>

                    </div>
                `).join("")}

            </div>

            <div class="total-box">
                <span>Group Total</span>
                <span id="group-total">0 / 25</span>
            </div>

            <button
                class="primary-btn"
                id="save-group-assessment">

                Save Group Assessment

            </button>

        </div>


        <!-- INDIVIDUAL ASSESSMENTS -->

        <h2>Individual Assessments</h2>

        ${students.length === 0 ? `
            <p>No students are registered in this group.</p>
        ` : students.map(student => {

            const existing = individualScores.find(
                item => item.student_id === student.id
            );

            // Individual scores are stored as an integer array.
            const scores = existing?.scores || [];

            return `
                <div class="student-assessment">

                    <h3>${this.escape(student.name)}</h3>

                    <div class="assessment-criteria">

                        ${this.individualCriteria.map((criterion, index) => `
                            <div class="criterion-row">

                                <label>
                                    ${index + 1}. ${this.escape(criterion)}
                                </label>

                                <select
                                    class="score-select individual-score"
                                    data-student="${student.id}"
                                    data-criterion="${index}">

                                    ${this.scoreOptions(scores[index])}

                                </select>

                            </div>
                        `).join("")}

                    </div>

                    <div class="total-box">

                        <span>Individual Total</span>

                        <span id="total-${student.id}">
                            ${this.calculateTotal(scores, 7)} / 35
                        </span>

                    </div>

                    <button
                        class="primary-btn save-individual"
                        data-student="${student.id}">

                        Save ${this.escape(student.name)}

                    </button>

                </div>
            `;

        }).join("")}

        <p class="muted-text">
            Your assessments are saved privately under your teacher account.
        </p>
    `;


    /* GROUP SCORE EVENTS */

    area.querySelectorAll(".group-score").forEach(select => {

        select.addEventListener("change", () => {
            this.updateGroupTotal();
        });

    });


    /* INDIVIDUAL SCORE EVENTS */

    area.querySelectorAll(".individual-score").forEach(select => {

        select.addEventListener("change", () => {
            this.updateIndividualTotal(select.dataset.student);
        });

    });


    /* SAVE GROUP ASSESSMENT */

    document.getElementById("save-group-assessment")
        .addEventListener("click", () => {
            this.saveGroupAssessment(groupId);
        });


    /* SAVE INDIVIDUAL ASSESSMENTS */

    area.querySelectorAll(".save-individual").forEach(button => {

        button.addEventListener("click", () => {
            this.saveIndividualAssessment(button.dataset.student);
        });

    });

    this.updateGroupTotal();
};


/* =========================================
   SCORE OPTIONS
========================================= */

App.scoreOptions = function(selectedValue) {

    return `
        <option value="">-</option>

        ${[0, 1, 2, 3, 4, 5].map(number => `
            <option
                value="${number}"
                ${String(selectedValue) === String(number) ? "selected" : ""}>

                ${number}

            </option>
        `).join("")}
    `;
};


/* =========================================
   GET SCORES FROM FORM
========================================= */

App.getScores = function(selector, criterionCount, studentId = null) {

    const scores = {};

    const elements = document.querySelectorAll(selector);

    elements.forEach(element => {

        if (studentId && element.dataset.student !== studentId) {
            return;
        }

        const value = element.value;

        if (value !== "") {
            scores[element.dataset.criterion] = Number(value);
        }

    });

    return scores;
};


/* =========================================
   CALCULATE TOTAL
========================================= */

App.calculateTotal = function(scores, count) {

    let total = 0;

    for (let i = 0; i < count; i++) {

        if (scores[i] !== undefined && scores[i] !== null) {
            total += Number(scores[i]);
        }

    }

    return total;
};


/* =========================================
   UPDATE GROUP TOTAL
========================================= */

App.updateGroupTotal = function() {

    const scores = this.getScores(".group-score", 5);

    const total = this.calculateTotal(scores, 5);

    const totalElement = document.getElementById("group-total");

    if (totalElement) {
        totalElement.textContent = `${total} / 25`;
    }
};


/* =========================================
   UPDATE INDIVIDUAL TOTAL
========================================= */

App.updateIndividualTotal = function(studentId) {

    const scores = this.getScores(
        ".individual-score",
        7,
        studentId
    );

    const total = this.calculateTotal(scores, 7);

    const totalElement = document.getElementById(`total-${studentId}`);

    if (totalElement) {
        totalElement.textContent = `${total} / 35`;
    }
};


/* =========================================
   SAVE GROUP ASSESSMENT
========================================= */

App.saveGroupAssessment = async function(groupId) {

    try {

        const scoreObject = this.getScores(".group-score", 5);

        if (Object.keys(scoreObject).length !== 5) {
            return this.error(
                "Please complete all five group criteria."
            );
        }

        // Convert scores into an integer array.
        const scores = Array.from(
            { length: 5 },
            (_, index) => Number(scoreObject[index])
        );

        // Validate scores.
        if (
            scores.length !== 5 ||
            scores.some(score =>
                !Number.isInteger(score) ||
                score < 0 ||
                score > 5
            )
        ) {
            return this.error("Invalid group assessment scores.");
        }

        const { error } = await db
            .from("group_assessments")
            .upsert({
                group_id: groupId,
                teacher_id: this.user.id,
                scores: scores,
                updated_at: new Date().toISOString()
            }, {
                onConflict: "group_id,teacher_id"
            });

        if (error) {
            console.error("Group assessment save error:", error);
            return this.error(error.message);
        }

        this.toast("Group assessment saved successfully.");

    } catch (error) {

        console.error("Group assessment error:", error);

        this.error(
            error.message || "Unable to save group assessment."
        );

    }
};


/* =========================================
   SAVE INDIVIDUAL ASSESSMENT
========================================= */

App.saveIndividualAssessment = async function(studentId) {

    try {

        const scoreObject = this.getScores(
            ".individual-score",
            7,
            studentId
        );

        // Ensure all seven criteria have been completed.
        if (Object.keys(scoreObject).length !== 7) {

            return this.error(
                "Please complete all seven criteria."
            );

        }

        // Convert the score object into an integer array.
        // Example: [5, 4, 5, 3, 4, 5, 4]
        const scores = Array.from(
            { length: 7 },
            (_, index) => Number(scoreObject[index])
        );

        // Validate the array before sending it to Supabase.
        if (
            scores.length !== 7 ||
            scores.some(score =>
                !Number.isInteger(score) ||
                score < 0 ||
                score > 5
            )
        ) {

            return this.error("Invalid assessment scores.");

        }

        const { error } = await db
            .from("individual_assessments")
            .upsert({

                student_id: studentId,

                teacher_id: this.user.id,

                scores: scores,

                updated_at: new Date().toISOString()

            }, {
                onConflict: "student_id,teacher_id"
            });

        if (error) {

            console.error(
                "Individual assessment save error:",
                error
            );

            return this.error(error.message);

        }

        this.toast("Individual assessment saved successfully.");

    } catch (error) {

        console.error("Individual assessment error:", error);

        this.error(
            error.message || "Unable to save individual assessment."
        );

    }

};
