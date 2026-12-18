(() => {
    const slider = document.querySelector("[data-home-promo-slider]");
    if (!slider) return;
    const slides = [...slider.querySelectorAll("[data-promo-slide]")];
    const dots = [...slider.querySelectorAll("[data-promo-dot]")];
    const progress = slider.querySelector("[data-promo-progress]");
    if (slides.length < 2) return;

    let active = 0;
    let timer;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const show = (index) => {
        active = (index + slides.length) % slides.length;
        slides.forEach((slide, i) => {
            const selected = i === active;
            slide.classList.toggle("is-active", selected);
            slide.setAttribute("aria-hidden", String(!selected));
        });
        dots.forEach((dot, i) => dot.setAttribute("aria-current", String(i === active)));
        if (progress) {
            progress.classList.remove("is-running");
            void progress.offsetWidth;
            if (!reducedMotion.matches) {
                progress.style.animationDuration = `${getDuration()}ms`;
                progress.classList.add("is-running");
            }
        }
    };
    const getDuration = () => active === 0 ? 5000 : 3000;
    const stop = () => window.clearTimeout(timer);
    const start = () => {
        stop();
        if (reducedMotion.matches || document.hidden) return;
        show(active);
        timer = window.setTimeout(() => {
            show(active + 1);
            start();
        }, getDuration());
    };

    dots.forEach((dot, i) => dot.addEventListener("click", () => { show(i); start(); }));
    slider.querySelector("[data-promo-prev]")?.addEventListener("click", () => { show(active - 1); start(); });
    slider.querySelector("[data-promo-next]")?.addEventListener("click", () => { show(active + 1); start(); });
    document.addEventListener("visibilitychange", () => document.hidden ? stop() : start());
    reducedMotion.addEventListener?.("change", start);
    document.addEventListener("pixashare:pagechange", stop, { once: true });
    show(0);
    start();
})();
