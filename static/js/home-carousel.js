(() => {
    const carousel = document.querySelector("[data-home-carousel]");
    if (!carousel) return;

    const track = carousel.querySelector("[data-hero-track]");
    const slides = [...carousel.querySelectorAll("[data-hero-slide]")];
    const controls = [...carousel.querySelectorAll("[data-hero-control]")];
    const tools = [...carousel.querySelectorAll("[data-featured-tool]")];
    const discoveryCards = [...carousel.querySelectorAll("[data-discovery-card]")];
    if (!track || slides.length < 2) return;

    let active = "brand";
    let lastTool = -1;
    let previousDiscovery = new Set();

    const shuffle = (items) => {
        const result = [...items];
        for (let index = result.length - 1; index > 0; index -= 1) {
            const swap = Math.floor(Math.random() * (index + 1));
            [result[index], result[swap]] = [result[swap], result[index]];
        }
        return result;
    };
    let toolOrder = shuffle(tools.map((_, index) => index));
    let toolCursor = 0;

    function setSlide(name) {
        const index = slides.findIndex((slide) => slide.dataset.heroSlide === name);
        if (index < 0) return;
        active = name;
        track.style.transform = `translateX(-${index * 100}%)`;
        slides.forEach((slide, slideIndex) => {
            const current = slideIndex === index;
            slide.setAttribute("aria-hidden", String(!current));
            slide.inert = !current;
        });
        controls.forEach((button) => {
            button.setAttribute("aria-current", String(button.dataset.heroControl === name));
        });
    }

    function showNextTool() {
        if (!tools.length) return false;
        if (toolCursor >= toolOrder.length) {
            toolOrder = shuffle(tools.map((_, index) => index));
            if (toolOrder.length > 1 && toolOrder[0] === lastTool) [toolOrder[0], toolOrder[1]] = [toolOrder[1], toolOrder[0]];
            toolCursor = 0;
        }
        const selected = toolOrder[toolCursor++];
        tools.forEach((tool, index) => { tool.hidden = index !== selected; });
        lastTool = selected;
        return true;
    }

    function showNextDiscovery() {
        if (!discoveryCards.length) return false;
        const nextOrder = shuffle(discoveryCards);
        if (nextOrder.length > 1 && previousDiscovery.has(nextOrder[0])) {
            const fresh = nextOrder.findIndex((card) => !previousDiscovery.has(card));
            if (fresh > 0) [nextOrder[0], nextOrder[fresh]] = [nextOrder[fresh], nextOrder[0]];
        }
        const selected = new Set(nextOrder.slice(0, 3));
        discoveryCards.forEach((card) => {
            card.hidden = !selected.has(card);
            card.style.gridRow = selected.has(card) && [...selected].indexOf(card) === 0 ? "1 / span 2" : "auto";
        });
        previousDiscovery = selected;
        return true;
    }

    function advance() {
        if (document.hidden) return;

        const currentIndex = slides.findIndex((slide) => slide.dataset.heroSlide === active);
        const nextSlide = slides[(currentIndex + 1) % slides.length]?.dataset.heroSlide;
        if (nextSlide === "tools" && tools.length) showNextTool();
        if (nextSlide === "community") showNextDiscovery();
        setSlide(nextSlide);
    }

    controls.forEach((button) => {
        button.addEventListener("click", () => {
            const name = button.dataset.heroControl;
            if (name === "tools" && tools.length) showNextTool();
            if (name === "community") showNextDiscovery();
            setSlide(name);
        });
    });

    setSlide("brand");
    showNextTool();
    showNextDiscovery();
    let timer = 0;
    const schedule = () => {
        window.clearTimeout(timer);
        if (document.hidden) return;
        timer = window.setTimeout(() => { advance(); schedule(); }, 3000);
    };
    document.addEventListener("visibilitychange", schedule);
    document.addEventListener("pixashare:pagechange", () => {
        window.clearTimeout(timer);
        document.removeEventListener("visibilitychange", schedule);
    }, { once: true });
    schedule();
})();
