(() => {
    const fileKey = "pixashare-pending-tool-file";
    const toolKey = "pixashare-pending-tool-name";
    const raw = sessionStorage.getItem(fileKey);
    if (!raw) return;

    const pendingTool = sessionStorage.getItem(toolKey);
    const currentTool = window.location.pathname;
    sessionStorage.removeItem(fileKey);
    sessionStorage.removeItem(toolKey);
    let pending;
    try { pending = JSON.parse(raw); } catch { return; }
    if (!pending.url || !pending.name) return;
    if (pendingTool !== currentTool) {
        URL.revokeObjectURL(pending.url);
        return;
    }

    const picker = document.querySelector("main input[type=file]");
    const valid = picker && picker.accept.split(",").some((rawType) => {
        const type = rawType.trim().toLowerCase();
        return type === "image/*" ? pending.type.startsWith("image/") : type === pending.type.toLowerCase() || (type.startsWith(".") && pending.name.toLowerCase().endsWith(type));
    });
    if (!valid) {
        URL.revokeObjectURL(pending.url);
        return;
    }

    fetch(pending.url).then((response) => response.blob()).then((blob) => {
        if (!document.contains(picker)) return;
        const transfer = new DataTransfer();
        transfer.items.add(new File([blob], pending.name, { type: pending.type }));
        picker.files = transfer.files;
        picker.dispatchEvent(new Event("change", { bubbles: true }));
        URL.revokeObjectURL(pending.url);
    }).catch(() => URL.revokeObjectURL(pending.url));
})();
