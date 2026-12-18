(() => {
    const root = document.querySelector("[data-owner-live-url]");
    if (!root) return;

    const formatDuration = (seconds) => {
        seconds = Math.max(0, Math.floor(Number(seconds) || 0));
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const remainder = seconds % 60;
        if (hours) return `${hours}h ${minutes}m`;
        if (minutes) return `${minutes}m ${remainder}s`;
        return `${remainder}s`;
    };

    const dialog = document.querySelector(".owner-list-dialog");
    const listContent = dialog?.querySelector("[data-list-content]");
    const searchInput = dialog?.querySelector("[data-list-search]");
    const moreButton = dialog?.querySelector("[data-list-more]");
    const countNode = dialog?.querySelector("[data-list-count]");
    const listTitles = { users: "Registered users", sessions: "Recent tool sessions", tools: "Usage by tool" };
    let activeKind = "users";
    let listPage = 1;
    let searchTimer = 0;
    let listRequest = 0;
    let listController = null;

    const appendCell = (row, value, heading = false) => {
        const cell = document.createElement(heading ? "th" : "td");
        if (heading) cell.scope = "row";
        if (value instanceof Node) cell.append(value);
        else cell.textContent = value ?? "—";
        row.append(cell);
    };

    const tableFor = (kind, items) => {
        const columns = kind === "users"
            ? ["Account", "User ID", "Visits", "Page views", "Active time", "Tool sessions", "Downloads", "Last active"]
            : kind === "sessions"
                ? ["User", "Image tool", "Downloads", "Time spent", "Last active"]
                : ["Image tool", "Visits", "Downloads", "Time spent", "Users"];
        const table = document.createElement("table");
        const head = document.createElement("thead");
        const headRow = document.createElement("tr");
        columns.forEach((column) => appendCell(headRow, column, true));
        head.append(headRow);
        const body = document.createElement("tbody");
        items.forEach((item) => {
            const row = document.createElement("tr");
            if (kind === "users") {
                const link = document.createElement("a");
                link.className = "owner-user-link";
                link.href = root.dataset.userUrl.replace(/0\/$/, `${item.id}/`);
                link.textContent = `${item.display_name ? `${item.display_name} · ` : ""}@${item.username}`;
                appendCell(row, link, true);
                [item.id, item.visits, item.page_views, item.duration, item.sessions, item.downloads, item.last_seen].forEach((value) => appendCell(row, value));
            } else if (kind === "sessions") {
                if (item.user_id) {
                    const link = document.createElement("a");
                    link.className = "owner-user-link";
                    link.href = root.dataset.userUrl.replace(/0\/$/, `${item.user_id}/`);
                    link.textContent = `@${item.username}`;
                    appendCell(row, link, true);
                } else appendCell(row, "Guest", true);
                [item.tool, item.downloads, item.duration, item.last_seen].forEach((value) => appendCell(row, value));
            } else {
                appendCell(row, item.label, true);
                [item.visits, item.downloads, item.duration, item.users].forEach((value) => appendCell(row, value));
            }
            body.append(row);
        });
        table.append(head, body);
        return table;
    };

    const loadList = async (reset = false) => {
        if (!dialog || !listContent) return;
        if (reset) {
            listPage = 1;
            listContent.replaceChildren();
        }
        const requestId = ++listRequest;
        listController?.abort();
        const controller = new AbortController();
        listController = controller;
        const timeout = window.setTimeout(() => controller.abort(), 15000);
        const url = new URL(root.dataset.listUrl, window.location.origin);
        url.searchParams.set("kind", activeKind);
        url.searchParams.set("period", root.dataset.period || "30d");
        url.searchParams.set("page", String(listPage));
        url.searchParams.set("q", searchInput.value.trim());
        try {
            const response = await fetch(url, { credentials: "same-origin", headers: { Accept: "application/json" }, signal: controller.signal });
            if (!response.ok || requestId !== listRequest) return;
            const data = await response.json();
            const table = tableFor(activeKind, data.results);
            if (listPage === 1) listContent.replaceChildren(table);
            else listContent.querySelector("tbody")?.append(...table.querySelectorAll("tbody tr"));
            countNode.textContent = `${Number(data.total).toLocaleString()} ${activeKind === "users" ? "users" : activeKind === "tools" ? "tools" : "sessions"}`;
            moreButton.hidden = !data.has_more;
            if (!data.results.length && listPage === 1) {
                const empty = document.createElement("p");
                empty.className = "owner-list-empty";
                empty.textContent = searchInput.value.trim() ? "No matches found." : "No activity to show yet.";
                listContent.replaceChildren(empty);
            }
        } catch (_) {
            if (requestId === listRequest) {
                const error = document.createElement("div"); error.className = "owner-list-error";
                const message = document.createElement("p"); message.textContent = "Could not load this list. Check your connection and try again.";
                const retry = document.createElement("button"); retry.type = "button"; retry.className = "owner-list-button"; retry.textContent = "Try again";
                retry.addEventListener("click", () => loadList(true)); error.append(message, retry); listContent.replaceChildren(error);
            }
        } finally {
            window.clearTimeout(timeout);
        }
    };

    root.querySelectorAll("[data-open-list]").forEach((button) => button.addEventListener("click", () => {
        activeKind = button.dataset.openList;
        dialog.querySelector("#owner-list-title").textContent = listTitles[activeKind];
        searchInput.value = "";
        searchInput.placeholder = activeKind === "users" ? "Search by name, username or user ID" : activeKind === "sessions" ? "Search by username or tool" : "Search tools";
        dialog.showModal();
        loadList(true);
        searchInput.focus();
    }));
    searchInput?.addEventListener("input", () => {
        window.clearTimeout(searchTimer);
        searchTimer = window.setTimeout(() => loadList(true), 250);
    });
    moreButton?.addEventListener("click", () => { listPage += 1; loadList(); });

    const updateChart = (name, chart) => {
        const line = root.querySelector(`[data-live-chart="${name}"]`);
        const group = root.querySelector(`[data-live-chart-labels="${name}"]`);
        const labels = root.querySelector(`[data-chart-labels="${name}"]`);
        if (!line || !group || !chart) return;
        line.setAttribute("points", chart.points);
        group.replaceChildren(...chart.labels.map((point) => {
            const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
            circle.setAttribute("class", `chart-dot ${name === "visits" ? "visits-dot" : "time-dot"}`);
            circle.setAttribute("cx", point.x);
            circle.setAttribute("cy", point.y);
            circle.setAttribute("r", "3");
            const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
            title.textContent = `${point.label}: ${point.value}${name === "visits" ? " visits" : " seconds"}`;
            circle.append(title);
            return circle;
        }));
        if (labels) labels.replaceChildren(...chart.labels.map((point) => {
            const span = document.createElement("span");
            span.textContent = point.label;
            return span;
        }));
    };

    const refresh = async () => {
        try {
            const url = new URL(root.dataset.ownerLiveUrl, window.location.origin);
            url.searchParams.set("period", root.dataset.period || "30d");
            const response = await fetch(url, { credentials: "same-origin", headers: { Accept: "application/json" } });
            if (!response.ok) return;
            const data = await response.json();
            root.querySelectorAll("[data-live-value]").forEach((node) => {
                const key = node.dataset.liveValue;
                if (key in data) node.textContent = Number(data[key]).toLocaleString();
            });
            root.querySelectorAll("[data-live-duration]").forEach((node) => {
                const key = node.dataset.liveDuration;
                if (key in data) node.textContent = formatDuration(data[key]);
            });
            updateChart("visits", data.visit_chart);
            updateChart("time", data.time_chart);
        } catch (_) {}
    };

    window.setInterval(refresh, 20000);
})();
