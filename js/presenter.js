
/* RUNNING ORDER ADMINISTRATION */

App.renderRunningOrder = async function() {
    if (this.profile.role !== "admin") {
        return this.error("Access denied.");
    }

    await this.loadData();

    const content = document.getElementById("page-content");

    content.innerHTML = `
        <div class="card">
            <div class="card-header">
                <h2>Running Order</h2>
                <button class="primary-btn" id="add-activity">
                    Add Activity
                </button>
            </div>

            <div id="activity-form-area"></div>

            <div id="running-order-list">
                ${this.runningOrder.map((activity, index) => `
                    <div class="activity-item ${activity.is_current ? "current" : ""}">
                        <div>
                            <h3>
                                ${index + 1}. ${this.escape(activity.title)}
                                ${activity.is_current
                                    ? '<span class="badge badge-current">CURRENT</span>'
                                    : ""}
                            </h3>

                            <p>${this.escape(activity.description || "")}</p>
                            <p>
                                ${this.escape(activity.responsible || "No speaker assigned")}
                                | ${activity.duration || 0} minutes
                            </p>
                        </div>

                        <div class="activity-actions">
                            <button class="small-btn edit-activity"
                                data-id="${activity.id}">Edit</button>

                            <button class="small-btn set-current"
                                data-id="${activity.id}">Set Current</button>

                            <button class="small-btn move-up"
                                data-id="${activity.id}">↑</button>

                            <button class="small-btn move-down"
                                data-id="${activity.id}">↓</button>

                            <button class="danger-btn delete-activity"
                                data-id="${activity.id}">Delete</button>
                        </div>
                    </div>
                `).join("")}
            </div>
        </div>
    `;

    document.getElementById("add-activity").onclick = () => {
        this.activityForm();
    };

    content.querySelectorAll(".edit-activity").forEach(button => {
        button.onclick = () => this.activityForm(button.dataset.id);
    });

    content.querySelectorAll(".set-current").forEach(button => {
        button.onclick = () => this.setCurrentActivity(button.dataset.id);
    });

    content.querySelectorAll(".delete-activity").forEach(button => {
        button.onclick = () => this.deleteActivity(button.dataset.id);
    });

    content.querySelectorAll(".move-up").forEach(button => {
        button.onclick = () => this.moveActivity(button.dataset.id, -1);
    });

    content.querySelectorAll(".move-down").forEach(button => {
        button.onclick = () => this.moveActivity(button.dataset.id, 1);
    });
};


App.activityForm = function(activityId = null) {
    const activity = this.runningOrder.find(item => item.id === activityId);

    const area = document.getElementById("activity-form-area");

    area.innerHTML = `
        <div class="card">
            <h3>${activity ? "Edit Activity" : "New Activity"}</h3>

            <form id="activity-form">
                <div class="form-grid">
                    <div class="form-field">
                        <label>Activity Title</label>
                        <input name="title" required
                            value="${this.escape(activity?.title || "")}">
                    </div>

                    <div class="form-field">
                        <label>Responsible / Speaker</label>
                        <input name="responsible"
                            value="${this.escape(activity?.responsible || "")}">
                    </div>

                    <div class="form-field">
                        <label>Duration (minutes)</label>
                        <input type="number" name="duration" min="0"
                            value="${activity?.duration || 0}">
                    </div>
                </div>

                <div class="form-field">
                    <label>Description</label>
                    <textarea name="description">${this.escape(activity?.description || "")}</textarea>
                </div>

                <button class="primary-btn">Save Activity</button>
                <button type="button" class="secondary-btn" id="cancel-activity">
                    Cancel
                </button>
            </form>
        </div>
    `;

    document.getElementById("cancel-activity").onclick = () => {
        area.innerHTML = "";
    };

    document.getElementById("activity-form").onsubmit = async event => {
        event.preventDefault();

        const form = new FormData(event.target);

        const data = {
            title: form.get("title").trim(),
            responsible: form.get("responsible").trim(),
            duration: Number(form.get("duration")),
            description: form.get("description").trim()
        };

        let result;

        if (activity) {
            result = await db.from("running_order")
                .update(data)
                .eq("id", activity.id);
        } else {
            result = await db.from("running_order")
                .insert({
                    ...data,
                    position: this.runningOrder.length + 1,
                    is_current: this.runningOrder.length === 0
                });
        }

        if (result.error) return this.error(result.error.message);

        this.toast("Running order updated.");
        await this.refreshData();
    };
};


App.setCurrentActivity = async function(activityId) {
    const { error } = await db.rpc("set_current_activity", {
        activity_id: activityId
    });

    if (error) return this.error(error.message);

    this.toast("Current activity updated.");

    await this.refreshData();
};


App.deleteActivity = async function(activityId) {
    if (!confirm("Delete this activity?")) return;

    const { error } = await db
        .from("running_order")
        .delete()
        .eq("id", activityId);

    if (error) return this.error(error.message);

    this.toast("Activity deleted.");

    await this.refreshData();
};


App.moveActivity = async function(activityId, direction) {
    const index = this.runningOrder.findIndex(
        item => item.id === activityId
    );

    const targetIndex = index + direction;

    if (index < 0 || targetIndex < 0 || targetIndex >= this.runningOrder.length) {
        return;
    }

    const first = this.runningOrder[index];
    const second = this.runningOrder[targetIndex];

    /*
     * Use temporary positions to avoid a unique-position collision
     * if the database has a unique constraint on position.
     */

    const temporaryPosition = -999999;

    const updates = [
        db.from("running_order")
            .update({ position: temporaryPosition })
            .eq("id", first.id),

        db.from("running_order")
            .update({ position: first.position })
            .eq("id", second.id)
    ];

    const results = await Promise.all(updates);

    if (results.some(result => result.error)) {
        return this.error("Could not reorder activities.");
    }

    const { error } = await db
        .from("running_order")
        .update({ position: second.position })
        .eq("id", first.id);

    if (error) return this.error(error.message);

    await this.refreshData();
};


/* PRESENTER VIEW */

App.renderPresenter = async function() {
    await this.loadData();

    const currentIndex = this.runningOrder.findIndex(
        activity => activity.is_current
    );

    const current = currentIndex >= 0
        ? this.runningOrder[currentIndex]
        : null;

    const previous = currentIndex > 0
        ? this.runningOrder[currentIndex - 1]
        : null;

    const next = currentIndex >= 0
        ? this.runningOrder[currentIndex + 1]
        : this.runningOrder[0];

    document.getElementById("page-content").innerHTML = `
        <div class="presenter-current">
            <span class="badge badge-current">CURRENT ACTIVITY</span>

            <h2>${this.escape(current?.title || "No activity selected")}</h2>

            <p>${this.escape(current?.description || "Waiting for the event to begin.")}</p>

            <p>
                ${this.escape(current?.responsible || "")}
                ${current ? `| ${current.duration} minutes` : ""}
            </p>
        </div>

        <div class="card">
            <div class="presenter-navigation">
                <div>
                    <strong>Previous</strong>
                    <p>${this.escape(previous?.title || "No previous activity")}</p>
                    <button class="secondary-btn" id="previous-activity"
                        ${!previous ? "disabled" : ""}>
                        Previous
                    </button>
                </div>

                <div>
                    <strong>Next</strong>
                    <p>${this.escape(next?.title || "End of programme")}</p>
                    <button class="primary-btn" id="next-activity"
                        ${!next ? "disabled" : ""}>
                        Next
                    </button>
                </div>
            </div>
        </div>

        <div class="card">
            <h2>Full Running Order</h2>

            ${this.runningOrder.map((activity, index) => `
                <div class="activity-item ${activity.is_current ? "current" : ""}">
                    <div>
                        <h3>${index + 1}. ${this.escape(activity.title)}</h3>
                        <p>${this.escape(activity.responsible || "")}</p>
                    </div>

                    ${activity.is_current
                        ? '<span class="badge badge-current">CURRENT</span>'
                        : ""}
                </div>
            `).join("")}
        </div>
    `;

    document.getElementById("previous-activity").onclick = () => {
        if (previous) this.setCurrentActivity(previous.id);
    };

    document.getElementById("next-activity").onclick = () => {
        if (next) this.setCurrentActivity(next.id);
    };
};


/* MESSAGES */

App.renderMessages = async function() {
    if (!["admin", "presenter"].includes(this.profile.role)) {
        return this.error("Access denied.");
    }

    const { data, error } = await db
        .from("messages")
        .select("*")
        .order("created_at");

    if (error) throw error;

    document.getElementById("page-content").innerHTML = `
        <div class="card">
            <h2>Administrator / Presenter Messages</h2>

            <div class="message-list" id="message-list">
                ${(data || []).map(message => `
                    <div class="message">
                        <strong>${this.escape(message.sender_name)}</strong>
                        <p>${this.escape(message.body)}</p>
                        <time>${new Date(message.created_at).toLocaleString()}</time>
                    </div>
                `).join("")}
            </div>

            <form id="message-form">
                <div class="form-field">
                    <textarea name="body" placeholder="Write a message..." required></textarea>
                </div>

                <button class="primary-btn">Send Message</button>
            </form>
        </div>
    `;

    const messageList = document.getElementById("message-list");
    messageList.scrollTop = messageList.scrollHeight;

    document.getElementById("message-form").onsubmit = async event => {
        event.preventDefault();

        const body = new FormData(event.target).get("body").trim();

        if (!body) return;

        const { error } = await db.from("messages").insert({
            sender_id: this.user.id,
            sender_name: this.profile.display_name,
            body
        });

        if (error) return this.error(error.message);

        event.target.reset();
        await this.renderMessages();
    };
};
