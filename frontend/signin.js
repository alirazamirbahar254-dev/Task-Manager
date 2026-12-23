import api_base_url from "./config.js";

const signin = document.querySelector("#signin");
const form = document.querySelector("form");
const signup = document.querySelector("#signup");
const forgotpassword = document.querySelector("#forgotpassword");

signup.addEventListener("click", () => {
    window.location = "signup.html";
});

form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const email = document.querySelector("#email").value;
    const password = document.querySelector("#password").value;

    try {
        const params = new URLSearchParams(window.location.search);
        const oauthReturn = params.get("oauth_return");

        const userdata = { email, password };

        const response = await fetch(`${api_base_url}/auth/login`, {
            method: "POST",
            credentials: "include",
            headers: {
                "content-type": "application/json"
            },
            body: JSON.stringify(userdata)
        });

        const data = await response.json();

        if (!response.ok) {
            alert(data.message || "Incorrect email or password");
            return;
        }

        localStorage.setItem("token", data.token);
        localStorage.setItem("name", data.name);
        localStorage.setItem("email", data.email);

       if (oauthReturn === "true") {
        
    const returnTo = params.get("return_to");
    

    if (!returnTo) {
        
        return;
    }
      
    const sessionResponse = await fetch(`${api_base_url}/oauth/session`, {
        method: "POST",
        credentials: "include",
        headers: {
            Authorization: `Bearer ${data.token}`,
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ return_to: returnTo })
    });

    if (!sessionResponse.ok) {
        console.log("OAUTH SESSION STATUS:", sessionResponse.status);
        alert("OAuth session creation failed");
        return;
    }

    const sessionData = await sessionResponse.json();
    window.location.href = sessionData.redirect_url || returnTo;
    return;
    }
        

        window.location.href = "index.html";

    } catch (error) {
        console.log(error);
    }
});

forgotpassword.addEventListener("click", () => {
    window.location = "forgot-password/forgot-password.html";
});