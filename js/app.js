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


    /* RUNNING ORDER UPDATES */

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


    /* MESSAGE UPDATES */

    if (["admin", "presenter"].includes(this.profile.role)) {

        const messageChannel = db
            .channel("messages-live")
            .on(
                "postgres_changes",
                {
                    event: "INSERT",
                    schema: "public",
                    table: "messages"
                },
                async (payload) => {

                    const message = payload.new;

                    if (!message) return;

                    // Refresh the Messages page if open.
                    if (this.currentPage === "messages") {
                        await this.renderMessages();
                    }

                    // Notify Andre about messages from other users.
                    if (
                        this.profile.role === "presenter" &&
                        message.sender_id !== this.user.id
                    ) {
                        this.showIncomingMessageNotification(message);
                    }
                }
            )
            .subscribe();

        this.subscriptions.push(messageChannel);
    }


    /* GROUP UPDATES */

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


/* INCOMING MESSAGE NOTIFICATION */

App.showIncomingMessageNotification = function(message) {

    // Remove an older notification if one is still visible.
    const existing = document.querySelector(
        ".incoming-message-notification"
    );

    if (existing) {
        existing.remove();
    }

    const notification = document.createElement("div");

    notification.className = "incoming-message-notification";

    const title = document.createElement("strong");
    title.textContent = "New message from " + message.sender_name;

    const body = document.createElement("p");
    body.textContent = message.body;

    const hideButton = document.createElement("button");
    hideButton.textContent = "Hide";

    hideButton.addEventListener("click", () => {
        notification.remove();
    });

    notification.appendChild(title);
    notification.appendChild(body);
    notification.appendChild(hideButton);

    document.body.appendChild(notification);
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
