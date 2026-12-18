(() => {
    const root = document.querySelector("[data-explore-spotlight]");
    if (!root) return;
    const slides = [...root.querySelectorAll("[data-explore-slide]")];
    if (slides.length < 2) return;
    let current = 0;

    const show = (index) => {
        current = (index + slides.length) % slides.length;
        slides.forEach((slide, slideIndex) => {
            const active = slideIndex === current;
            slide.hidden = !active;
            slide.setAttribute("aria-hidden", String(!active));
            slide.inert = !active;
        });
    };
    root.querySelector("[data-explore-previous]")?.addEventListener("click", () => show(current - 1));
    root.querySelector("[data-explore-next]")?.addEventListener("click", () => show(current + 1));
    show(0);
    let timer = 0;
    const schedule = () => {
        window.clearTimeout(timer);
        if (document.hidden) return;
        timer = window.setTimeout(() => { show(current + 1); schedule(); }, 4000);
    };
    document.addEventListener("visibilitychange", schedule);
    document.addEventListener("pixashare:pagechange", () => {
        window.clearTimeout(timer);
        document.removeEventListener("visibilitychange", schedule);
    }, { once: true });
    schedule();
})();
