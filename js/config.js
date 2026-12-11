const SUPABASE_URL = "https://cwcnzueqyidbswxpjawe.supabase.co";

const SUPABASE_KEY = "sb_publishable_zzpKJ-Cb46ReOn6NzLcL2A_7Vtwzspt";

const db = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);

window.db = db;

window.App = {
    db,
    user: null,
    profile: null,
    groups: [],
    students: [],
    runningOrder: [],
    currentPage: null,
    subscriptions: [],

    usernames: {
        usernames: {
    paulo: "paulo@poliglotaangola.com",
    andre: "andre@poliglotaangola.com",
    garcia: "garcia@poliglotaangola.com",
    fernando: "fernando@poliglotaangola.com",
    agostinho: "agostinho@poliglotaangola.com"
},
    },

    groupCriteria: [
        "Teamwork and Participation",
        "Organization and Preparation",
        "Use of English",
        "Content Quality",
        "Audience Engagement"
    ],

    individualCriteria: [
        "Pronunciation",
        "Grammar and Vocabulary",
        "Fluency",
        "Confidence",
        "Clarity of Ideas",
        "Response to Questions",
        "Group Contribution"
    ],

    escape(value) {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[char]);
    },

    toast(message) {
        const container = document.getElementById("toast-container");
        if (!container) return;

        const element = document.createElement("div");
        element.className = "toast";
        element.textContent = message;

        container.appendChild(element);

        setTimeout(() => element.remove(), 3500);
    },

    error(message) {
        console.error(message);
        this.toast(message);
    },

    async loadData() {
        const [groupsResult, studentsResult, orderResult] = await Promise.all([
            db.from("groups")
                .select("*")
                .order("sort_order"),

            db.from("students")
                .select("*")
                .eq("active", true)
                .order("name"),

            db.from("running_order")
                .select("*")
                .order("position")
        ]);

        if (groupsResult.error) throw groupsResult.error;
        if (studentsResult.error) throw studentsResult.error;
        if (orderResult.error) throw orderResult.error;

        this.groups = groupsResult.data || [];
        this.students = studentsResult.data || [];
        this.runningOrder = orderResult.data || [];
    },

    async refreshData() {
        await this.loadData();

        if (this.currentPage) {
            await this.showPage(this.currentPage);
        }
    },

    async showPage(page) {
        this.currentPage = page;

        document.querySelectorAll(".nav-btn").forEach(button => {
            button.classList.toggle(
                "active",
                button.dataset.page === page
            );
        });

        const content = document.getElementById("page-content");

        const pages = {
            overview: ["Dashboard", "Event overview", this.renderOverview],
            assessment: ["Assessments", "Evaluate groups and students", this.renderAssessment],
            groups: ["Groups", "Manage event groups and participants", this.renderGroups],
            results: ["Results", "Assessment results and averages", this.renderResults],
            running: ["Running Order", "Manage the event programme", this.renderRunningOrder],
            presenter: ["Presenter", "Live event presentation controls", this.renderPresenter],
            messages: ["Messages", "Communication between administrator and presenter", this.renderMessages]
        };

        const selected = pages[page];

        if (!selected || !content) return;

        document.getElementById("page-title").textContent = selected[0];
        document.getElementById("page-subtitle").textContent = selected[1];

        content.innerHTML = `<div class="empty-state">Loading...</div>`;

        try {
            await selected[2].call(this);
        } catch (error) {
            console.error(error);
            content.innerHTML = `<div class="card error-message">${this.escape(error.message)}</div>`;
        }
    }
};
