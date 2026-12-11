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

    // Create the sidebar hide/show button.
    this.setupSidebarToggle();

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


/* SIDEBAR TOGGLE */

App.setupSidebarToggle = function() {
    const application = document.getElementById("application");

    if (!application) return;

    const sidebar = application.querySelector(".sidebar");

    if (!sidebar) return;

    // Avoid creating duplicate buttons.
    let toggle = document.getElementById("sidebar-toggle");

    if (toggle) {
        toggle.remove();
    }

    toggle = document.createElement("button");

    toggle.id = "sidebar-toggle";
    toggle.className = "sidebar-toggle";
    toggle.type = "button";
    toggle.innerHTML = "☰";

    toggle.setAttribute("aria-label", "Hide navigation");
    toggle.setAttribute("aria-expanded", "true");

    document.body.appendChild(toggle);

    const updateToggle = () => {
        const hidden = application.classList.contains("sidebar-collapsed");

        toggle.innerHTML = hidden ? "☰" : "✕";

        toggle.setAttribute(
            "aria-expanded",
            String(!hidden)
        );

        toggle.setAttribute(
            "aria-label",
            hidden ? "Show navigation" : "Hide navigation"
        );
    };

    toggle.addEventListener("click", () => {
        application.classList.toggle("sidebar-collapsed");
        updateToggle();
    });

    updateToggle();
};


/* REALTIME UPDATES */

App.startRealtime = function() {

    // Remove previous subscriptions.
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
        .subscribe(status => {
            console.log("Running order realtime:", status);
        });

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

                    console.log("New message received:", message);

                    // Refresh the Messages page if it is open.
                    if (this.currentPage === "messages") {
                        await this.renderMessages();
                    }

                    // Show notification to the presenter
                    // when another user sends a message.
                    if (
                        this.profile.role === "presenter" &&
                        message.sender_id !== this.user.id
                    ) {
                        this.showIncomingMessageNotification(message);
                    }
                }
            )
            .subscribe(status => {
                console.log("Messages realtime:", status);
            });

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
        .subscribe(status => {
            console.log("Groups realtime:", status);
        });

    this.subscriptions.push(groupChannel);
};


/* INCOMING MESSAGE NOTIFICATION */

App.showIncomingMessageNotification = function(message) {

    // Remove an older notification if one is visible.
    const existing = document.querySelector(
        ".incoming-message-notification"
    );

    if (existing) {
        existing.remove();
    }

    const notification = document.createElement("div");

    notification.className = "incoming-message-notification";

    const title = document.createElement("strong");

    title.textContent =
        "New message from " + (message.sender_name || "Paulo");

    const body = document.createElement("p");

    body.textContent = message.body || "";

    const hideButton = document.createElement("button");

    hideButton.type = "button";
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

document.getElementById("login-form").addEventListener(
    "submit",
    async event => {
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

            errorElement.textContent =
                error.message || "Unable to sign in.";
        }
    }
);


/* RESTORE LOGIN SESSION */

document.addEventListener("DOMContentLoaded", async () => {
    try {
        await App.restoreSession();

    } catch (error) {
        console.error("Session restoration failed:", error);
    }
});
