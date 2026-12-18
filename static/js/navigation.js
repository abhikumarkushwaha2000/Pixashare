(() => {
    let pendingRequest;
    let renderedUrl = window.location.href;
    const toolDropdowns = [...document.querySelectorAll(".nav-tools-dropdown")];

    function alignToolMenus() {
        toolDropdowns.forEach((dropdown) => {
            const menu = dropdown.querySelector(".nav-tools-menu");
            if (!menu) return;
            if (!dropdown.open) { menu.style.transform = ""; return; }
            menu.style.transform = "translateX(0)";
            const bounds = menu.getBoundingClientRect();
            const gutter = 14;
            const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
            let shift = Math.min(0, viewportWidth - gutter - bounds.right);
            if (bounds.left + shift < gutter) shift += gutter - (bounds.left + shift);
            menu.style.transform = `translateX(${Math.round(shift)}px)`;
        });
    }

    toolDropdowns.forEach((dropdown) => dropdown.addEventListener("toggle", alignToolMenus));
    window.addEventListener("resize", alignToolMenus);
    window.addEventListener("scroll", alignToolMenus, true);
    document.addEventListener("pixashare:pagechange", () => {
        toolDropdowns.forEach((dropdown) => { dropdown.open = false; });
        alignToolMenus();
    });

    function canNavigate(url) {
        return url.origin === window.location.origin && !url.pathname.includes("/download/");
    }

    function reportProgress(progress) {
        document.dispatchEvent(new CustomEvent("pixa:navigation-progress", { detail: { progress } }));
    }

    async function readPage(response) {
        if (!response.body?.getReader) return response.text();
        const reader = response.body.getReader();
        const total = Number(response.headers.get("Content-Length")) || 0;
        const decoder = new TextDecoder();
        let loaded = 0, html = "";
        if (!total) reportProgress(null);
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            loaded += value.byteLength;
            html += decoder.decode(value, { stream: true });
            if (total) reportProgress(.08 + .84 * Math.min(loaded / total, 1));
        }
        html += decoder.decode();
        if (total) reportProgress(.94);
        return html;
    }

    function showNavigationError(retry) {
        document.querySelector("#pixa-navigation-error")?.remove();
        const dialog = document.createElement("dialog");
        dialog.id = "pixa-navigation-error";
        dialog.className = "pixa-navigation-error";
        const heading = document.createElement("h2"); heading.textContent = "This page could not load";
        const message = document.createElement("p"); message.textContent = "There may be a temporary network problem. Your current page is still here; try again when your connection is ready.";
        const actions = document.createElement("div"); actions.className = "pixa-navigation-error-actions";
        const retryButton = document.createElement("button"); retryButton.type = "button"; retryButton.className = "primary"; retryButton.textContent = "Try again";
        const reloadButton = document.createElement("button"); reloadButton.type = "button"; reloadButton.className = "secondary"; reloadButton.textContent = "Reload page";
        retryButton.addEventListener("click", () => { dialog.close(); dialog.remove(); retry(); });
        reloadButton.addEventListener("click", () => window.location.reload());
        actions.append(retryButton, reloadButton);
        dialog.append(heading, message, actions);
        document.body.append(dialog);
        dialog.showModal();
    }

    async function navigate(destination, { addHistory = true, scroll = true } = {}) {
        const url = new URL(destination, window.location.href);
        if (url.href === renderedUrl) return;
        if (!canNavigate(url)) {
            window.location.assign(url.href);
            return;
        }

        pendingRequest?.abort();
        const controller = new AbortController();
        pendingRequest = controller;
        document.body.dataset.navigating = "true";
        let timedOut = false;
        const timeout = window.setTimeout(() => { timedOut = true; controller.abort(); }, 25000);

        try {
            const response = await fetch(url.href, {
                credentials: "same-origin",
                headers: { Accept: "text/html" },
                signal: controller.signal,
            });
            if (!response.ok && response.status >= 500) throw new Error("Page request failed");

            reportProgress(.08);
            const html = await readPage(response);
            reportProgress(.96);
            const nextDocument = new DOMParser().parseFromString(html, "text/html");
            const currentMain = document.querySelector("main");
            const nextMain = nextDocument.querySelector("main");
            if (!currentMain || !nextMain) throw new Error("Page content is unavailable");

            const commit = () => {
                currentMain.replaceWith(document.importNode(nextMain, true));
                document.querySelectorAll("script[data-page-script]").forEach((script) => script.remove());

                const currentMessages = document.querySelector("#page-messages");
                const nextMessages = nextDocument.querySelector("#page-messages");
                if (currentMessages && nextMessages) currentMessages.innerHTML = nextMessages.innerHTML;

                document.title = nextDocument.title;
                document.head.querySelectorAll("link[data-page-style]").forEach((style) => style.remove());
                nextDocument.head.querySelectorAll("link[data-page-style]").forEach((style) => {
                    const copy = document.createElement("link");
                    copy.rel = "stylesheet";
                    copy.href = style.href;
                    copy.dataset.pageStyle = "";
                    document.head.append(copy);
                });

                renderedUrl = response.url || url.href;
                if (addHistory) {
                    window.history.replaceState({ ...(window.history.state || {}), pixaShare: true, scrollY: window.scrollY }, "", window.location.href);
                    window.history.pushState({ pixaShare: true, scrollY: 0 }, "", renderedUrl);
                }
                document.dispatchEvent(new CustomEvent("pixashare:pagechange"));
                if (scroll) window.scrollTo({ top: 0, behavior: "smooth" });
                else requestAnimationFrame(() => window.scrollTo(0, window.history.state?.scrollY || 0));
            };

            document.documentElement.classList.add("spa-entering");
            if (document.startViewTransition) {
                await document.startViewTransition(commit).finished;
                document.documentElement.classList.remove("spa-entering");
            } else {
                commit();
                requestAnimationFrame(() => document.documentElement.classList.remove("spa-entering"));
            }

            document.body.dataset.navigating = "false";
            document.dispatchEvent(new CustomEvent("pixashare:pagechange:ready"));

            const pageScripts = [...nextDocument.querySelectorAll("script[data-page-script]")];
            for (const source of pageScripts) {
                await new Promise((resolve, reject) => {
                    const script = document.createElement("script");
                    script.src = source.src;
                    script.dataset.pageScript = "";
                    script.onload = resolve;
                    script.onerror = reject;
                    document.body.append(script);
                }).catch(() => {});
            }
        } catch (error) {
            if ((error.name !== "AbortError" || timedOut) && pendingRequest === controller) {
                showNavigationError(() => navigate(url.href, { addHistory, scroll }));
            }
        } finally {
            window.clearTimeout(timeout);
            if (pendingRequest === controller) document.body.dataset.navigating = "false";
        }
    }

    window.pixaShareNavigate = navigate;

    document.addEventListener("click", (event) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
        if (!link || link.target || link.hasAttribute("download") || link.dataset.noSpa !== undefined) return;
        const menuDropdown = link.closest(".nav-tools-dropdown");
        if (menuDropdown) menuDropdown.open = false;
        const url = new URL(link.href, window.location.href);
        if (!canNavigate(url) || (url.pathname === window.location.pathname && url.hash && url.search === window.location.search)) return;
        event.preventDefault();
        navigate(url.href);
    });

    document.addEventListener("submit", (event) => {
        const form = event.target;
        if (!(form instanceof HTMLFormElement) || (form.method || "get").toLowerCase() !== "get") return;
        const url = new URL(form.action || window.location.href, window.location.href);
        if (!canNavigate(url)) return;
        event.preventDefault();
        const data = new FormData(form);
        for (const [key, value] of data) {
            if (typeof value === "string" && value) url.searchParams.set(key, value);
        }
        navigate(url.href);
    });

    window.addEventListener("popstate", () => navigate(window.location.href, { addHistory: false, scroll: false }));
    window.history.replaceState({ pixaShare: true }, "", window.location.href);
})();
