(() => {
    const grids = [...document.querySelectorAll(".home-tools-grid")];
    if (!grids.length || !("IntersectionObserver" in window)) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reducedMotion.matches) return;

    const observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
        }
    }, {rootMargin: "0px 0px -6% 0px", threshold: 0.08});
    document.addEventListener("pixashare:pagechange", () => observer.disconnect(), { once: true });

    for (const grid of grids) {
        const cards = [...grid.querySelectorAll(".home-tool-card")];
        if (!cards.length) continue;
        grid.classList.add("grid-motion-enabled");
        cards.forEach((card, index) => {
            card.style.setProperty("--grid-delay", `${(index % 4) * 55}ms`);
            observer.observe(card);
        });
    }
})();
