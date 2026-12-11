
App.signIn = async function(username, password) {
    const email = this.usernames[username.trim().toLowerCase()];

    if (!email) {
        throw new Error("Invalid username or password.");
    }

    const { data, error } = await db.auth.signInWithPassword({
        email,
        password
    });

    if (error) throw error;

    this.user = data.user;

    await this.loadProfile();

    if (window.ADMIN_ENTRY && this.profile.role !== "admin") {
        await this.signOut();
        throw new Error("This portal is restricted to administrators.");
    }

    await this.startApplication();
};

App.loadProfile = async function() {
    const { data, error } = await db
        .from("profiles")
        .select("*")
        .eq("id", this.user.id)
        .single();

    if (error) throw error;

    this.profile = data;
};

App.signOut = async function() {
    await db.auth.signOut();

    this.user = null;
    this.profile = null;

    location.reload();
};

App.restoreSession = async function() {
    const { data } = await db.auth.getSession();

    if (!data.session) return false;

    this.user = data.session.user;

    try {
        await this.loadProfile();

        if (window.ADMIN_ENTRY && this.profile.role !== "admin") {
            await this.signOut();
            return false;
        }

        await this.startApplication();
        return true;

    } catch (error) {
        console.error(error);
        await db.auth.signOut();
        return false;
    }
};
// ==========================================
// PASSWORD RECOVERY
// ==========================================

db.auth.onAuthStateChange(async (event, session) => {

    if (event === "PASSWORD_RECOVERY" && session) {

        const newPassword = prompt(
            "Enter your new password (minimum 8 characters):"
        );

        if (!newPassword) {
            alert("Password change cancelled.");
            return;
        }

        if (newPassword.length < 8) {
            alert("Password must contain at least 8 characters.");
            return;
        }

        const { data, error } = await db.auth.updateUser({
            password: newPassword
        });

        if (error) {
            alert("Password update failed: " + error.message);
            return;
        }

        alert("Password updated successfully! You can now log in.");

        await db.auth.signOut();

        window.location.href = "/";
    }

});
