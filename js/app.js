/* APPLICATION INITIALISATION */

App.startApplication = async function() {
    document.getElementById("login-screen").classList.add("hidden");
    document.getElementById("application").classList.remove("hidden");

    document.getElementById("user-name").textContent =
        this.profile.display_name;

    document.getElementById("user-role").textContent =
        this.profile.role;

    document.getElementById("logout-btn").onclick = () => this.signOut();

    this.buildNavigation();

    await this.loadData();

    this.startRealtime();

    if (this.profile.role === "admin") {
        await this.showPage("overview");

    } else if (this.profile.role === "presenter") {
        await this.showPage("presenter");

    } else {
        await this.showPage("assessment");
    }
};


/* ROLE-BASED NAVIGATION */

App.buildNavigation = function() {
    const navigation = document.getElementById("main-navigation");

    let items = [];

    if (this.profile.role === "admin") {
        items = [
            ["overview", "Dashboard"],
            ["groups", "Manage Groups"],
            ["results", "Assessment Results"],
            ["running", "Running Order"],
            ["messages", "Messages"]
        ];
    }

    if (this.profile.role === "presenter") {
        items = [
            ["presenter", "Presenter"],
            ["messages", "Messages"]
        ];
    }

    if (this.profile.role === "teacher") {
        items = [
            ["assessment", "Assessments"]
        ];
    }

    navigation.innerHTML = items.map(([page, label]) => `
        <button class="nav-btn" data-page="${page}">
            ${label}
        </button>
    `).join("");

    navigation.querySelectorAll(".nav-btn").forEach(button => {
        button.onclick = () => this.showPage(button.dataset.page);
    });
};


/* REALTIME UPDATES */

App.startRealtime = function() {
    this.subscriptions.forEach(subscription => {
        db.removeChannel(subscription);
    });

    this.subscriptions = [];

    const orderChannel = db
        .channel("running-order-live")
        .on(
            "postgres_changes",
            {
                event: "*",
                schema: "public",
                table: "running_order"
            },
            async () => {
                await this.loadData();

                if (["presenter", "running"].includes(this.currentPage)) {
                    await this.showPage(this.currentPage);
                }
            }
        )
        .subscribe();

    this.subscriptions.push(orderChannel);

    if (["admin", "presenter"].includes(this.profile.role)) {
        const messageChannel = db
            .channel("messages-live")
            .on(
                "postgres_changes",
                {
                    event: "*",
                    schema: "public",
                    table: "messages"
                },
                async () => {
                    if (this.currentPage === "messages") {
                        await this.renderMessages();
                    }
                }
            )
            .subscribe();

        this.subscriptions.push(messageChannel);
    }

    const groupChannel = db
        .channel("groups-live")
        .on(
            "postgres_changes",
            {
                event: "*",
                schema: "public",
                table: "groups"
            },
            async () => {
                await this.loadData();

                if (this.currentPage === "groups") {
                    await this.renderGroups();
                }
            }
        )
        .subscribe();

    this.subscriptions.push(groupChannel);
};


/* LOGIN FORM */

document.getElementById("login-form").addEventListener("submit", async event => {
    event.preventDefault();

    const username = document.getElementById("username").value.trim();
    const password = document.getElementById("password").value;

    const errorElement = document.getElementById("login-error");

    errorElement.textContent = "Signing in...";

    try {
        await App.signIn(username, password);
        errorElement.textContent = "";

    } catch (error) {
        console.error(error);
        errorElement.textContent = error.message || "Unable to sign in.";
    }
});


/* RESTORE LOGIN SESSION */

document.addEventListener("DOMContentLoaded", async () => {
    try {
        await App.restoreSession();
    } catch (error) {
        console.error("Session restoration failed:", error);
    }
});
