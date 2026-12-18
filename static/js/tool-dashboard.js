(() => {
    const tabs = [...document.querySelectorAll("[data-home-category]")];
    const panels = [...document.querySelectorAll("[data-home-panel]")];

    function activate(slug, focus = false) {
        const selected = tabs.find((tab) => tab.dataset.homeCategory === slug && tab.matches("[role=tab]"));
        if (!selected) return;
        tabs.filter((tab) => tab.matches("[role=tab]")).forEach((tab) => {
            const active = tab === selected;
            tab.setAttribute("aria-selected", String(active));
            tab.tabIndex = active ? 0 : -1;
        });
        panels.forEach((panel) => { panel.hidden = panel.dataset.homePanel !== slug; });
        if (focus) selected.focus();
    }

    document.querySelector(".tool-category-rail")?.addEventListener("click", (event) => {
        const tab = event.target.closest("[data-home-category]");
        if (tab) activate(tab.dataset.homeCategory);
    });
    document.querySelector(".tool-home-categories")?.addEventListener("click", (event) => {
        const tab = event.target.closest("[data-home-category]");
        if (tab) activate(tab.dataset.homeCategory);
    });
    document.addEventListener("keydown", (event) => {
        const current = document.activeElement.closest?.("[role=tab][data-home-category]");
        if (!current) return;
        const railTabs = tabs.filter((tab) => tab.matches("[role=tab]"));
        const index = railTabs.indexOf(current);
        let next = index;
        if (["ArrowDown", "ArrowRight"].includes(event.key)) next = (index + 1) % railTabs.length;
        else if (["ArrowUp", "ArrowLeft"].includes(event.key)) next = (index - 1 + railTabs.length) % railTabs.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = railTabs.length - 1;
        else return;
        event.preventDefault();
        activate(railTabs[next].dataset.homeCategory, true);
    });

    document.querySelectorAll("[data-tool-drop-card]").forEach((card) => {
        const input = card.querySelector("input[type=file]");
        const prompt = card.querySelector(".tool-drop-prompt");
        const openTool = (file) => {
            if (!file) return;
            const expected = input.accept.split(",").map((type) => type.trim().toLowerCase());
            const extension = `.${file.name.split(".").pop().toLowerCase()}`;
            const allowed = expected.some((type) => type === "image/*" ? file.type.startsWith("image/") : type === extension || type === file.type.toLowerCase());
            if (!allowed) {
                prompt.textContent = "That file type is not supported by this tool.";
                return;
            }
            const maxBytes = 40 * 1024 * 1024;
            if (file.size > maxBytes) {
                prompt.textContent = "Choose a file smaller than 40 MB.";
                return;
            }
            const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
            const payload = { token, name: file.name, type: file.type, url: URL.createObjectURL(file) };
            try {
                sessionStorage.setItem("pixashare-pending-tool-file", JSON.stringify(payload));
                sessionStorage.setItem("pixashare-pending-tool-name", card.dataset.toolUrl);
            } catch {
                URL.revokeObjectURL(payload.url);
                prompt.textContent = "The browser could not prepare this file. Please try again.";
                return;
            }
            prompt.textContent = `${file.name} selected · opening tool…`;
            card.classList.add("is-ready");
            window.location.assign(card.dataset.toolUrl);
        };
        input.addEventListener("change", () => openTool(input.files?.[0]));
        card.addEventListener("dragover", (event) => { event.preventDefault(); card.classList.add("is-dragging"); });
        card.addEventListener("dragleave", (event) => { if (!card.contains(event.relatedTarget)) card.classList.remove("is-dragging"); });
        card.addEventListener("drop", (event) => {
            event.preventDefault();
            card.classList.remove("is-dragging");
            openTool(event.dataTransfer?.files?.[0]);
        });
    });
})();
