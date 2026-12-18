(() => {
    const menus = [...document.querySelectorAll("[data-tool-menu]")];

    function activate(menu, slug, focus = false) {
        const tabs = [...menu.querySelectorAll("[data-tool-category]")];
        const panels = [...menu.querySelectorAll("[data-tool-panel]")];
        const selected = tabs.find((tab) => tab.dataset.toolCategory === slug) || tabs[0];
        if (!selected) return;

        tabs.forEach((tab) => {
            const active = tab === selected;
            tab.setAttribute("aria-selected", String(active));
            tab.tabIndex = active ? 0 : -1;
        });
        panels.forEach((panel) => {
            panel.hidden = panel.dataset.toolPanel !== selected.dataset.toolCategory;
        });
        if (focus) selected.focus();
    }

    menus.forEach((menu) => {
        menu.addEventListener("pointerover", (event) => {
            // Keep touch interactions click-driven; desktop hover previews the category.
            if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
            const tab = event.target.closest("[data-tool-category]");
            if (tab && menu.contains(tab)) activate(menu, tab.dataset.toolCategory);
        });

        menu.addEventListener("focusin", (event) => {
            const tab = event.target.closest("[data-tool-category]");
            if (tab && menu.contains(tab)) activate(menu, tab.dataset.toolCategory);
        });

        menu.addEventListener("click", (event) => {
            const tab = event.target.closest("[data-tool-category]");
            if (tab && menu.contains(tab)) activate(menu, tab.dataset.toolCategory);
        });

        menu.addEventListener("keydown", (event) => {
            const tabs = [...menu.querySelectorAll("[data-tool-category]")];
            const index = tabs.indexOf(document.activeElement);
            if (index < 0) return;
            let next = index;
            if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (index + 1) % tabs.length;
            else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
            else if (event.key === "Home") next = 0;
            else if (event.key === "End") next = tabs.length - 1;
            else return;
            event.preventDefault();
            activate(menu, tabs[next].dataset.toolCategory, true);
        });
    });

    function syncActiveCategory() {
        menus.forEach((menu) => {
            const current = [...menu.querySelectorAll(".nav-tool-panel a[href]")]
                .find((link) => new URL(link.href, window.location.href).pathname === window.location.pathname);
            const panel = current?.closest("[data-tool-panel]");
            if (panel) activate(menu, panel.dataset.toolPanel);
        });
    }

    syncActiveCategory();
    document.addEventListener("pixashare:pagechange", syncActiveCategory);
})();
