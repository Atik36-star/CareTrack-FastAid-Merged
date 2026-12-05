
document.addEventListener("DOMContentLoaded", function () {

    console.log("CareTrack Login JavaScript Loaded Successfully!");

    // ==========================================
    // 1. GET HTML ELEMENTS
    // ==========================================

    const loginForm = document.getElementById("loginForm");
    const loginMessage = document.getElementById("loginMessage");
    const passwordInput = document.getElementById("password");
    const roleInput = document.getElementById("userRole");
    const usernameInput = document.getElementById("username");
    const rememberMe = document.getElementById("rememberMe");
    const loginButton = document.getElementById("loginButton");

    const togglePassword = document.getElementById("togglePassword");
    const showDemoAccounts = document.getElementById("showDemoAccounts");
    const demoAccountsContainer = document.getElementById("demoAccounts");

    // Check whether all required elements exist

    if (
        !loginForm ||
        !loginMessage ||
        !passwordInput ||
        !roleInput ||
        !usernameInput ||
        !rememberMe ||
        !loginButton
    ) {
        console.error("Login error: One or more HTML elements are missing.");
        return;
    }


    // ==========================================
    // 2. DEMONSTRATION STAFF ACCOUNTS
    // ==========================================

    const staffAccounts = [
        {
            id: "ADM001",
            username: "admin",
            password: "admin123",
            name: "System Administrator",
            role: "admin"
        },
        {
            id: "DOC001",
            username: "doctor",
            password: "doc123",
            name: "Dr. Rahman",
            role: "doctor"
        },
        {
            id: "DOC002",
            username: "doctor2",
            password: "doc456",
            name: "Dr. Ahmed",
            role: "doctor"
        },
        {
            id: "NUR001",
            username: "nurse",
            password: "nurse123",
            name: "Nurse Ayesha",
            role: "nurse"
        },
        {
            id: "NUR002",
            username: "nurse2",
            password: "nurse456",
            name: "Nurse Sara",
            role: "nurse"
        },
        {
            id: "REC001",
            username: "reception",
            password: "rec123",
            name: "Reception Staff",
            role: "receptionist"
        },
        {
            id: "LAB001",
            username: "lab",
            password: "lab123",
            name: "Lab Technician",
            role: "lab"
        },
        {
            id: "PHA001",
            username: "pharmacy",
            password: "pha123",
            name: "Pharmacy Staff",
            role: "pharmacist"
        }
    ];


    // ==========================================
    // 3. SHOW / HIDE PASSWORD
    // ==========================================

    if (togglePassword) {

        togglePassword.addEventListener("click", function () {

            const isHidden = passwordInput.type === "password";

            passwordInput.type = isHidden ? "text" : "password";

            togglePassword.textContent = isHidden ? "Hide" : "Show";

        });

    }


    // ==========================================
    // 4. DISPLAY DEMO ACCOUNTS
    // ==========================================

    if (showDemoAccounts && demoAccountsContainer) {

        showDemoAccounts.addEventListener("click", function () {

            demoAccountsContainer.hidden = !demoAccountsContainer.hidden;

            if (!demoAccountsContainer.hidden) {

                demoAccountsContainer.innerHTML = "";

                staffAccounts.forEach(function (account) {

                    const item = document.createElement("div");
                    item.className = "demo-account";

                    const identity = document.createElement("span");

                    identity.textContent =
                        account.role.toUpperCase() + " · " + account.id;

                    const username = document.createElement("strong");

                    username.textContent = account.username;

                    item.appendChild(identity);
                    item.appendChild(username);

                    demoAccountsContainer.appendChild(item);

                });

                showDemoAccounts.textContent = "Hide demo accounts";

            } else {

                showDemoAccounts.textContent = "View demo accounts";

            }

        });

    }


    // ==========================================
    // 5. LOGIN PROCESS
    // ==========================================

    loginForm.addEventListener("submit", function (event) {

        event.preventDefault();

        console.log("Login form submitted!");

        const selectedRole = roleInput.value;

        const enteredUsername =
            usernameInput.value.trim().toLowerCase();

        const enteredPassword = passwordInput.value;

        const shouldRemember = rememberMe.checked;

        loginMessage.textContent = "";
        loginButton.disabled = false;
        loginButton.textContent = "Checking account...";


        // Find matching staff account

        const account = staffAccounts.find(function (user) {

            const usernameMatches =
                user.username.toLowerCase() === enteredUsername ||
                user.id.toLowerCase() === enteredUsername;

            const passwordMatches =
                user.password === enteredPassword;

            const roleMatches =
                user.role === selectedRole;

            return usernameMatches && passwordMatches && roleMatches;

        });


        // ==========================================
        // 6. INVALID LOGIN
        // ==========================================

        if (!account) {

            loginMessage.textContent =
                "Invalid credentials or incorrect role. Please try again.";

            loginMessage.style.color = "#dc2626";

            loginButton.disabled = false;
            loginButton.textContent = "Sign in to CareTrack →";

            console.warn("Login failed.");

            return;

        }


        // ==========================================
        // 7. CREATE USER SESSION
        // ==========================================

        const userSession = {

            id: account.id,
            username: account.username,
            name: account.name,
            role: account.role,
            loginTime: new Date().toISOString()

        };


        // Clear previous login sessions

        try {

            sessionStorage.removeItem("caretrackUser");
            localStorage.removeItem("caretrackUser");

            // Save the new session

            if (shouldRemember) {

                localStorage.setItem(
                    "caretrackUser",
                    JSON.stringify(userSession)
                );

            } else {

                sessionStorage.setItem(
                    "caretrackUser",
                    JSON.stringify(userSession)
                );

            }

        } catch (error) {

            console.error("Session storage error:", error);

            loginMessage.textContent =
                "Unable to save your login session. Please check browser storage settings.";

            loginMessage.style.color = "#dc2626";

            loginButton.disabled = false;
            loginButton.textContent = "Sign in to CareTrack →";

            return;

        }


        // ==========================================
        // 8. LOGIN SUCCESS
        // ==========================================

        loginMessage.textContent =
            "Login successful! Opening your workspace...";

        loginMessage.style.color = "#087f78";

        loginButton.disabled = true;
        loginButton.textContent = "Opening workspace...";

        console.log("Login successful:", account.role);

        // Redirect to dashboard

        setTimeout(function () {

            window.location.replace("./index.html");

        }, 700);

    });


});
