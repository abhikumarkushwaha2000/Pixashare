(() => {
    const MAX_FILE_BYTES = 25 * 1024 * 1024;
    const MAX_SELECTION_BYTES = 100 * 1024 * 1024;
    let fallbackToastTimer;

    const limitMessage = (files) => {
        const list = Array.from(files || []);
        if (list.some((file) => file.size > MAX_FILE_BYTES)) {
            return "Each file must be 25 MB or smaller. Choose a smaller file to continue.";
        }
        const total = list.reduce((sum, file) => sum + file.size, 0);
        if (total > MAX_SELECTION_BYTES) {
            return "The selected files total more than 100 MB. Choose fewer or smaller files.";
        }
        return "";
    };

    const warn = (message) => {
        if (typeof window.showToast === "function") {
            window.showToast(message);
            return;
        }
        const toast = document.getElementById("app-toast");
        if (!toast) return;
        toast.textContent = message;
        toast.classList.add("toast-visible");
        window.clearTimeout(fallbackToastTimer);
        fallbackToastTimer = window.setTimeout(() => toast.classList.remove("toast-visible"), 3200);
    };

    document.addEventListener("change", (event) => {
        const input = event.target;
        if (!(input instanceof HTMLInputElement) || input.type !== "file") return;
        const message = limitMessage(input.files);
        if (!message) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        input.value = "";
        warn(message);
    }, true);

    document.addEventListener("drop", (event) => {
        const message = limitMessage(event.dataTransfer?.files);
        if (!message) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        warn(message);
    }, true);
})();
