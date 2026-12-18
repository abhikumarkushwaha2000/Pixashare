(() => {
    const root = document.documentElement;
    const updateButtons = () => {
        const switchTo = root.dataset.theme === "dark" ? "light" : "dark";
        document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
            button.setAttribute("aria-label", `Switch to ${switchTo} mode`);
            button.setAttribute("title", `Switch to ${switchTo} mode`);
            const icon = button.querySelector("[data-theme-icon]");
            if (icon) icon.textContent = switchTo === "dark" ? "☾" : "☀";
        });
    };

    window.toggleTheme = () => {
        root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
        try {
            localStorage.setItem("theme", root.dataset.theme);
        } catch (_) {
            // Keep the current page toggle usable when storage is unavailable.
        }
        updateButtons();
    };

    document.addEventListener("click", (event) => {
        const target = event.target;
        const button = target instanceof Element ? target.closest("[data-theme-toggle]") : null;
        if (!button) return;
        event.preventDefault();
        window.toggleTheme();
    });

    updateButtons();
})();
