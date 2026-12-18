(() => {
    const endpoint = "/analytics/page/";
    const csrfToken = document.querySelector('meta[name="csrf-token"]')?.content || "";
    const visitStorageKey = "pixashare-owner-analytics-visit-v1";
    const makeId = () => {
        if (window.crypto?.randomUUID) return window.crypto.randomUUID();
        const bytes = window.crypto.getRandomValues(new Uint8Array(16));
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
        const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
        return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    };

    const now = Date.now();
    let storedVisit = null;
    try {
        storedVisit = JSON.parse(sessionStorage.getItem(visitStorageKey) || "null");
    } catch (_) {}
    const visitId = storedVisit?.id && now - storedVisit.lastActive < 30 * 60 * 1000 ? storedVisit.id : makeId();
    const touchVisit = () => {
        try {
            sessionStorage.setItem(visitStorageKey, JSON.stringify({ id: visitId, lastActive: Date.now() }));
        } catch (_) {}
    };

    let page = null;
    let timer = 0;
    let queue = Promise.resolve();
    const send = (action, target = page, keepalive = false) => {
        if (!target) return Promise.resolve();
        const body = JSON.stringify({
            action,
            visit_id: visitId,
            page_id: target.id,
            path: window.location.pathname.slice(0, 255),
        });
        touchVisit();
        queue = queue.catch(() => {}).then(() => fetch(endpoint, {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json", ...(csrfToken ? { "X-CSRFToken": csrfToken } : {}) },
            body,
            keepalive,
        })).catch(() => {});
        return queue;
    };

    const stopPage = (keepalive = false) => {
        if (!page) return;
        const previous = page;
        page = null;
        window.clearInterval(timer);
        timer = 0;
        if (keepalive && navigator.sendBeacon && csrfToken) {
            touchVisit();
            const body = new URLSearchParams({
                action: "leave",
                visit_id: visitId,
                page_id: previous.id,
                path: window.location.pathname.slice(0, 255),
                csrfmiddlewaretoken: csrfToken,
            });
            navigator.sendBeacon(endpoint, body);
            return;
        }
        send("leave", previous, keepalive);
    };

    const startPage = () => {
        stopPage();
        page = { id: makeId() };
        send("start");
        if (document.visibilityState === "visible") {
            timer = window.setInterval(() => send("heartbeat"), 30000);
        }
    };

    document.addEventListener("pixashare:pagechange", startPage);
    document.addEventListener("visibilitychange", () => {
        if (!page) return;
        if (document.visibilityState === "hidden") {
            window.clearInterval(timer);
            timer = 0;
            send("pause");
        } else {
            send("resume");
            timer = window.setInterval(() => send("heartbeat"), 30000);
        }
    });
    window.addEventListener("pagehide", () => stopPage(true));
    startPage();
})();
