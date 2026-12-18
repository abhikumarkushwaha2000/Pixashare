(() => {
    const endpoint = "/analytics/tool-rankings/";
    let refreshing = false;

    const replaceContents = (selector, markup) => {
        const target = document.querySelector(selector);
        if (!target || typeof markup !== "string") return;
        const fragment = document.createElement("template");
        fragment.innerHTML = markup;
        target.replaceChildren(fragment.content.cloneNode(true));
    };

    const refresh = async () => {
        if (refreshing || document.visibilityState !== "visible") return;
        refreshing = true;
        try {
            const response = await fetch(endpoint, { credentials: "same-origin", headers: { Accept: "application/json" } });
            if (!response.ok) return;
            const data = await response.json();
            replaceContents("[data-popular-tool-grid]", data.popular_cards);
            replaceContents("[data-editing-tool-grid]", data.editing_cards);
            replaceContents("[data-popular-tool-links]", data.popular_links);
            replaceContents("[data-editing-tool-links]", data.editing_links);
            replaceContents("[data-collage-tool-links]", data.collage_links);
            replaceContents("[data-artistic-tool-links]", data.artistic_links);
            replaceContents("[data-pdf-tool-links]", data.pdf_links);
            replaceContents("[data-metadata-tool-links]", data.metadata_links);
            document.querySelectorAll(".nav-tools-menu a[aria-current='page']").forEach((link) => link.removeAttribute("aria-current"));
            document.querySelectorAll(".nav-tools-menu a").forEach((link) => {
                if (new URL(link.href, window.location.href).pathname === window.location.pathname) {
                    link.setAttribute("aria-current", "page");
                }
            });
        } catch (_error) {
            // Keep the last successfully rendered ordering when temporarily offline.
        } finally {
            refreshing = false;
        }
    };

    document.addEventListener("pixashare:pagechange:ready", refresh);
    document.querySelectorAll(".nav-tools-dropdown").forEach((dropdown) => {
        dropdown.addEventListener("toggle", () => {
            if (dropdown.open) refresh();
        });
    });
})();
