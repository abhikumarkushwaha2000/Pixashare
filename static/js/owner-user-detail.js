(() => {
    const root = document.querySelector("[data-user-activity-url]");
    if (!root) return;
    const dialog = document.querySelector(".owner-list-dialog");
    const content = dialog?.querySelector("[data-user-activity-content]");
    const search = dialog?.querySelector("[data-user-activity-search]");
    const count = dialog?.querySelector("[data-user-activity-count]");
    const more = dialog?.querySelector("[data-user-activity-more]");
    const title = dialog?.querySelector("#owner-user-list-title");
    const titles = { tools: "Tool usage", pages: "Pages, posts and blogs viewed", actions: "Account actions", sessions: "Recent tool sessions" };
    let kind = "tools", page = 1, requestId = 0, debounce = 0, activityController = null;

    function addCell(row, value, heading = false) {
        const cell = document.createElement(heading ? "th" : "td");
        if (heading) cell.scope = "row";
        cell.textContent = value ?? "—";
        row.append(cell);
    }

    function makeTable(rows) {
        const columns = {
            tools: ["Image tool", "Sessions", "Downloads", "Time", "Last used"],
            pages: ["Page or content", "Type", "Time on page", "Visited"],
            actions: ["Action", "Content or account", "When"],
            sessions: ["Tool", "Started", "Time", "Downloads", "Last active"],
        }[kind];
        const table = document.createElement("table");
        const head = document.createElement("thead");
        const headRow = document.createElement("tr");
        columns.forEach((label) => addCell(headRow, label, true));
        head.append(headRow);
        const body = document.createElement("tbody");
        rows.forEach((item) => {
            const row = document.createElement("tr");
            if (kind === "tools") {
                [item.tool, item.sessions, item.downloads, item.duration, item.last_used].forEach((value, index) => addCell(row, value, index === 0));
            } else if (kind === "pages") {
                const heading = document.createElement("th"); heading.scope = "row";
                const link = document.createElement("a"); link.className = "owner-user-link";
                link.href = item.path?.startsWith("/") && !item.path.startsWith("//") ? item.path : "#";
                link.textContent = item.title || item.path;
                heading.append(link);
                const path = document.createElement("small"); path.className = "owner-subtext"; path.textContent = item.path || ""; heading.append(path);
                row.append(heading);
                [item.type, `${item.seconds} sec`, item.visited].forEach((value) => addCell(row, value));
            } else if (kind === "actions") {
                addCell(row, item.action, true);
                const target = [item.target, item.type, item.target_id ? `#${item.target_id}` : ""].filter(Boolean).join(" · ");
                [target, item.when].forEach((value) => addCell(row, value));
            } else {
                addCell(row, item.tool, true);
                [item.started, item.duration, item.downloads, item.last_active].forEach((value) => addCell(row, value));
            }
            body.append(row);
        });
        table.append(head, body);
        return table;
    }

    async function load(reset = false) {
        if (!content || !search) return;
        if (reset) { page = 1; content.textContent = "Loading activity…"; }
        const current = ++requestId;
        activityController?.abort();
        const controller = new AbortController();
        activityController = controller;
        const timeout = window.setTimeout(() => controller.abort(), 15000);
        const url = new URL(root.dataset.userActivityUrl, location.origin);
        url.searchParams.set("kind", kind);
        url.searchParams.set("q", search.value.trim());
        url.searchParams.set("page", String(page));
        try {
            const response = await fetch(url, { credentials: "same-origin", headers: { Accept: "application/json" }, signal: controller.signal });
            if (!response.ok) throw new Error("Activity could not be loaded");
            const data = await response.json();
            if (current !== requestId) return;
            const table = makeTable(data.results);
            if (page === 1) content.replaceChildren(table);
            else content.querySelector("tbody")?.append(...table.querySelectorAll("tbody tr"));
            count.textContent = `${Number(data.total).toLocaleString()} records`;
            more.hidden = !data.has_more;
            if (!data.results.length && page === 1) {
                const empty = document.createElement("p"); empty.className = "owner-list-empty";
                empty.textContent = search.value.trim() ? "No matching activity found." : "No activity has been recorded yet.";
                content.replaceChildren(empty);
            }
        } catch (_) {
            if (current !== requestId) return;
            const error = document.createElement("div"); error.className = "owner-list-error";
            const message = document.createElement("p"); message.textContent = "Could not load this activity list. Check your connection and try again.";
            const retry = document.createElement("button"); retry.type = "button"; retry.className = "owner-list-button"; retry.textContent = "Try again";
            retry.addEventListener("click", () => load(true));
            error.append(message, retry); content.replaceChildren(error);
        } finally {
            window.clearTimeout(timeout);
        }
    }

    root.querySelectorAll("[data-user-activity]").forEach((button) => button.addEventListener("click", () => {
        kind = button.dataset.userActivity;
        title.textContent = titles[kind];
        search.value = "";
        search.placeholder = kind === "pages" ? "Search page titles, paths or types" : kind === "actions" ? "Search actions, content or ID" : "Search tools";
        dialog.showModal();
        load(true);
        search.focus();
    }));
    search?.addEventListener("input", () => {
        clearTimeout(debounce);
        debounce = setTimeout(() => load(true), 250);
    });
    more?.addEventListener("click", () => { page += 1; load(); });
})();
