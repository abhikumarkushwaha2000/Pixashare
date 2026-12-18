(() => {
    const header = document.querySelector(".navbar");
    const nav = header?.querySelector("#primary-navigation");
    const menuToggle = header?.querySelector("[data-mobile-nav-toggle]");
    const dropdowns = [...(nav?.querySelectorAll(".nav-category-dropdown") || [])];
    if (!header || !nav || !menuToggle) return;

    const isMobile = () => window.matchMedia("(max-width: 760px)").matches;
    const closeDropdowns = (active = null) => {
        dropdowns.forEach((dropdown) => {
            if (dropdown !== active) dropdown.open = false;
        });
    };
    const setMenuOpen = (open, restoreFocus = false) => {
        header.classList.toggle("menu-open", open);
        menuToggle.setAttribute("aria-expanded", String(open));
        menuToggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
        const label = menuToggle.querySelector(".visually-hidden");
        if (label) label.textContent = open ? "Close navigation" : "Open navigation";
        if (!open) closeDropdowns();
        if (restoreFocus) menuToggle.focus();
    };

    menuToggle.addEventListener("click", () => {
        setMenuOpen(menuToggle.getAttribute("aria-expanded") !== "true");
    });

    dropdowns.forEach((dropdown) => {
        dropdown.addEventListener("toggle", () => {
            if (dropdown.open) closeDropdowns(dropdown);
        });
        dropdown.addEventListener("pointerenter", (event) => {
            if (event.pointerType === "mouse" && !isMobile()) closeDropdowns(dropdown);
        });
    });

    nav.addEventListener("click", (event) => {
        const target = event.target;
        if (isMobile() && target instanceof Element && target.closest("a")) setMenuOpen(false);
    });

    document.addEventListener("click", (event) => {
        const target = event.target;
        if (!(target instanceof Node)) return;
        dropdowns.forEach((dropdown) => {
            if (!dropdown.contains(target)) dropdown.open = false;
        });
        if (isMobile() && !header.contains(target) && menuToggle.getAttribute("aria-expanded") === "true") {
            setMenuOpen(false);
        }
    });

    document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        const activeDropdown = dropdowns.find((dropdown) => dropdown.open);
        if (activeDropdown) {
            activeDropdown.open = false;
            activeDropdown.querySelector("summary")?.focus();
            return;
        }
        if (isMobile() && menuToggle.getAttribute("aria-expanded") === "true") setMenuOpen(false, true);
    });

    window.addEventListener("resize", () => {
        if (!isMobile()) setMenuOpen(false);
    }, { passive: true });
})();
