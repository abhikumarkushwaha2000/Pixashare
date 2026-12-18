(() => {
    const form = document.querySelector("[data-register-form]");
    if (!form) return;
    const input = form.querySelector('input[type="email"]');
    const status = form.querySelector("[data-email-availability]");
    const csrf = form.querySelector('input[name="csrfmiddlewaretoken"]')?.value;
    if (!input || !status || !csrf) return;

    let timer = 0;
    let requestNumber = 0;
    const show = (state, message) => {
        status.dataset.state = state;
        status.textContent = message;
    };

    input.addEventListener("input", () => {
        window.clearTimeout(timer);
        requestNumber += 1;
        const current = requestNumber;
        const email = input.value.trim();
        status.textContent = "";
        status.removeAttribute("data-state");
        if (!email) return;

        timer = window.setTimeout(async () => {
            show("checking", "Checking email…");
            const body = new URLSearchParams({email});
            try {
                const response = await fetch(form.dataset.emailCheckUrl, {
                    method: "POST",
                    credentials: "same-origin",
                    headers: {
                        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
                        "X-CSRFToken": csrf,
                        "X-Requested-With": "XMLHttpRequest",
                    },
                    body,
                });
                const result = await response.json();
                if (current !== requestNumber) return;
                show(result.state || "invalid", result.message || "Could not check this email right now.");
            } catch {
                if (current === requestNumber) show("invalid", "Could not check this email right now. The form will check it when submitted.");
            }
        }, 500);
    });
})();
