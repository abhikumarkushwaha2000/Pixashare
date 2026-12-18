(() => {
    const root = document.querySelector("[data-base64-tool]");
    if (!root) return;
    const q = (selector) => root.querySelector(selector);
    const input = q("[data-b64-input]"), dropzone = q("[data-b64-dropzone]"), result = q("[data-b64-result]");
    const uploadCard = q("[data-b64-upload-card]"), outputCard = q("[data-b64-output-card]"), previewCard = q("[data-b64-preview-card]");
    const maxBytes = 20 * 1024 * 1024;
    let previewUrl = "", dataUrl = "", rawBase64 = "", filename = "", fileDetails = "", mode = "data", generation = 0;

    const formatBytes = (bytes) => {
        if (bytes < 1024) return `${bytes} B`;
        const units = ["KB", "MB", "GB"]; let size = bytes / 1024, unit = 0;
        while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit++; }
        return `${size.toFixed(size >= 10 ? 0 : 1)} ${units[unit]}`;
    };
    const activeValue = () => mode === "data" ? dataUrl : rawBase64;
    function setStatus(message, kind = "") {
        const status = q("[data-b64-status]"); status.textContent = message;
        status.classList.toggle("is-error", kind === "error"); status.classList.toggle("is-success", kind === "success");
    }
    function updateMode(nextMode) {
        mode = nextMode;
        root.querySelectorAll("[data-b64-mode]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.b64Mode === mode)));
        q("[data-b64-output-title]").textContent = mode === "data" ? "Data URL" : "Raw Base64";
        q("[data-b64-copy]").textContent = mode === "data" ? "Copy Data URL" : "Copy Base64";
        result.value = activeValue();
        result.scrollTop = 0; result.scrollLeft = 0;
    }
    function readDimensions(file, url) {
        return new Promise((resolve) => {
            const image = new Image();
            image.onload = () => resolve({ label: `${image.naturalWidth} × ${image.naturalHeight} px`, available: image.naturalWidth > 0 && image.naturalHeight > 0 });
            image.onerror = () => resolve({ label: "Preview not available in this browser", available: false });
            image.src = url;
        });
    }
    function fileReader(file, id) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onprogress = (event) => {
                if (id !== generation || !event.lengthComputable) return;
                const percent = Math.round((event.loaded / event.total) * 100);
                q("[data-b64-progress-bar]").value = percent;
                q("[data-b64-progress-label]").textContent = `Encoding image… ${percent}%`;
            };
            reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("The image could not be encoded."));
            reader.onerror = () => reject(reader.error || new Error("The image could not be read."));
            reader.onabort = () => reject(new Error("Image encoding was cancelled."));
            reader.readAsDataURL(file);
        });
    }
    async function loadImage(file) {
        if (!file) return;
        const id = ++generation;
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = ""; filename = file.name;
        dataUrl = ""; rawBase64 = ""; mode = "data";
        result.value = ""; uploadCard.hidden = false; outputCard.hidden = true; previewCard.hidden = true;
        q("[data-b64-new]").hidden = true;
        q("[data-b64-progress]").hidden = true; q("[data-b64-prompt]").hidden = false;
        if (!file.type.startsWith("image/")) { setStatus("Choose an image file, such as JPG, PNG, WebP, GIF or SVG.", "error"); return; }
        if (file.size > maxBytes) { setStatus("This image is over 20 MB. Choose a smaller image to keep encoding and copying responsive.", "error"); return; }
        if (!file.size) { setStatus("This image file is empty. Choose another image.", "error"); return; }
        previewUrl = URL.createObjectURL(file);
        q("[data-b64-prompt]").hidden = true; q("[data-b64-progress]").hidden = false;
        q("[data-b64-progress-bar]").value = 0; q("[data-b64-progress-label]").textContent = "Encoding image…";
        q("[data-b64-new]").hidden = true;
        setStatus("Encoding locally. The image will not leave this device.");
        try {
            const [encoded, imageInfo] = await Promise.all([fileReader(file, id), readDimensions(file, previewUrl)]);
            if (id !== generation) return;
            const dimensions = imageInfo.label;
            const separator = encoded.indexOf(",");
            if (separator < 0) throw new Error("The browser returned an invalid image Data URL.");
            dataUrl = encoded; rawBase64 = encoded.slice(separator + 1);
            result.value = dataUrl;
            q("[data-b64-output-title]").textContent = "Data URL";
            q("[data-b64-copy]").textContent = "Copy Data URL";
            root.querySelectorAll("[data-b64-mode]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.b64Mode === "data")));
            const mime = file.type || "application/octet-stream";
            fileDetails = `File: ${filename}\nMIME type: ${mime}\nFile size: ${formatBytes(file.size)} (${file.size.toLocaleString()} bytes)\nDimensions: ${dimensions}\nRaw Base64 length: ${rawBase64.length.toLocaleString()} characters\nRaw Base64 size: ${formatBytes(rawBase64.length)}`;
            q("[data-b64-file-line]").textContent = fileDetails.replaceAll("\n", "  |  ");
            q("[data-b64-preview]").src = previewUrl;
            q("[data-b64-preview]").alt = `Preview of ${filename}`;
            q("[data-b64-preview-type]").textContent = `${mime} · ${dimensions}`;
            q("[data-b64-preview]").hidden = !imageInfo.available;
            uploadCard.hidden = true; outputCard.hidden = false; previewCard.hidden = !imageInfo.available;
            q("[data-b64-new]").hidden = false;
            setStatus("Image encoded successfully. Choose either format, then copy or download the text.", "success");
        } catch (error) {
            if (id !== generation) return;
            q("[data-b64-progress]").hidden = true; q("[data-b64-prompt]").hidden = false;
            setStatus(error?.message || "Could not encode this image in the browser.", "error");
        }
    }
    async function copyOutput() {
        const value = activeValue();
        if (!value) return;
        const button = q("[data-b64-copy]"), oldText = button.textContent;
        try {
            await copyText(value);
        } catch (_) {
            result.focus(); result.select(); result.setSelectionRange(0, value.length);
            const copied = document.execCommand("copy"); result.setSelectionRange(0, 0); result.blur();
            if (!copied) { setStatus("Clipboard access was blocked. Select the text or download it as a .txt file.", "error"); return; }
        }
        button.textContent = "Copied";
        setStatus(`${mode === "data" ? "Data URL" : "Raw Base64"} copied to clipboard.`, "success");
        window.setTimeout(() => { button.textContent = oldText; }, 1300);
    }
    async function copyText(value) {
        try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(value); return; } } catch (_) { /* Try the browser's local copy fallback below. */ }
        const field = document.createElement("textarea"); field.value = value;
        field.style.position = "fixed"; field.style.opacity = "0"; field.style.pointerEvents = "none";
        document.body.append(field); field.select();
        const copied = document.execCommand("copy"); field.remove();
        if (!copied) throw new Error("Clipboard access was blocked.");
    }
    async function copyFileDetails() {
        if (!fileDetails) return;
        try {
            await copyText(fileDetails);
            setStatus("Image file details copied to clipboard.", "success");
        } catch (_) { setStatus("Clipboard access was blocked. Select the details shown below the output.", "error"); }
    }
    function downloadOutput() {
        const value = activeValue();
        if (!value) return;
        const blob = new Blob([value], { type: "text/plain;charset=utf-8" });
        const href = URL.createObjectURL(blob), link = document.createElement("a");
        const base = filename.replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]+/g, "-") || "image";
        link.href = href; link.download = `${base}-${mode === "data" ? "data-url" : "base64"}.txt`; link.click();
        window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    }
    input.addEventListener("change", () => { const file = input.files?.[0]; loadImage(file); input.value = ""; });
    root.querySelectorAll("[data-b64-mode]").forEach((button) => button.addEventListener("click", () => updateMode(button.dataset.b64Mode)));
    q("[data-b64-copy]").addEventListener("click", copyOutput);
    q("[data-b64-copy-details]").addEventListener("click", copyFileDetails);
    q("[data-b64-download]").addEventListener("click", downloadOutput);
    q("[data-b64-new]").addEventListener("click", () => input.click());
    ["dragenter", "dragover"].forEach((type) => dropzone.addEventListener(type, (event) => { event.preventDefault(); dropzone.classList.add("is-dragging"); }));
    ["dragleave", "drop"].forEach((type) => dropzone.addEventListener(type, (event) => { event.preventDefault(); dropzone.classList.remove("is-dragging"); }));
    dropzone.addEventListener("drop", (event) => loadImage(event.dataTransfer?.files?.[0]));
    window.addEventListener("beforeunload", () => { if (previewUrl) URL.revokeObjectURL(previewUrl); });
})();
