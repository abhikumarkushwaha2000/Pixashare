(() => {
    const root = document.querySelector("[data-watermark-tool]");
    if (!root) return;
    const q = (selector) => root.querySelector(selector);
    const fileInput = q("[data-watermark-file]"), dropzone = q("[data-watermark-dropzone]"), preview = q("[data-watermark-preview]");
    const overlayInput = q("[data-watermark-overlay-file]"), download = q("[data-watermark-download]"), newButton = q("[data-watermark-new]"), message = q("[data-watermark-message]");
    const MAX_EXPORT_PIXELS = 40000000, PREVIEW_MAX_DIMENSION = 1400;
    let sourceImage = null, overlayImage = null, sourceUrl = "", overlayUrl = "", imageName = "image", busy = false;
    const say = (text, error = false) => { message.textContent = text; message.classList.toggle("is-error", error); };
    const selected = (name) => root.querySelector(`[name="${name}"]:checked`)?.value;
    const controls = "[data-watermark-type], [data-watermark-text], [data-watermark-font-size], [data-watermark-overlay-file], [data-watermark-image-size], [data-watermark-color], [data-watermark-opacity], [data-watermark-position], [data-watermark-format]";
    const setReady = (ready) => { root.querySelectorAll(controls).forEach((el) => { el.disabled = !ready || busy; }); download.disabled = !ready || busy; newButton.disabled = !ready || busy; };
    const positionBox = (width, height, boxWidth, boxHeight, margin, position) => {
        const x = position.endsWith("left") ? margin : position.endsWith("right") ? width - boxWidth - margin : (width - boxWidth) / 2;
        const y = position.startsWith("top") ? margin : position.startsWith("bottom") ? height - boxHeight - margin : (height - boxHeight) / 2;
        return { x, y };
    };
    const draw = (ctx, width, height) => {
        if (!sourceImage) return;
        ctx.clearRect(0, 0, width, height);
        if (selected("watermark-format") === "image/jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, width, height); }
        ctx.drawImage(sourceImage, 0, 0, width, height);
        const opacity = Number(q("[data-watermark-opacity]").value) / 100;
        const position = q("[data-watermark-position]").value;
        const margin = Math.max(8, Math.min(width, height) * 0.025);
        ctx.save();
        ctx.globalAlpha = opacity;
        if (selected("watermark-type") === "image") {
            if (!overlayImage) { ctx.restore(); return; }
            const boxWidth = Math.min(width - margin * 2, width * Number(q("[data-watermark-image-size]").value) / 100);
            const ratio = overlayImage.naturalWidth / overlayImage.naturalHeight;
            const boxHeight = Math.min(height - margin * 2, boxWidth / ratio);
            const actualWidth = boxHeight * ratio;
            const at = positionBox(width, height, actualWidth, boxHeight, margin, position);
            ctx.drawImage(overlayImage, at.x, at.y, actualWidth, boxHeight);
        } else {
            let fontSize = Number(q("[data-watermark-font-size]").value);
            ctx.font = `700 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
            ctx.textBaseline = "top";
            ctx.textAlign = "left";
            const lines = q("[data-watermark-text]").value.split(/\r?\n/u).slice(0, 4);
            const requestedWidth = Math.max(1, ...lines.map((line) => ctx.measureText(line).width));
            const fit = Math.min(1, (width - margin * 2) / requestedWidth, (height - margin * 2) / (fontSize * 1.2 * lines.length));
            fontSize *= Math.max(0.1, fit);
            ctx.font = `700 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
            const lineHeight = fontSize * 1.2;
            const boxWidth = Math.max(1, ...lines.map((line) => ctx.measureText(line).width));
            const boxHeight = lineHeight * lines.length;
            const at = positionBox(width, height, boxWidth, boxHeight, margin, position);
            ctx.fillStyle = q("[data-watermark-color]").value;
            lines.forEach((line, index) => ctx.fillText(line, at.x, at.y + index * lineHeight));
        }
        ctx.restore();
    };
    const renderPreview = () => {
        if (!sourceImage) return;
        const scale = Math.min(1, PREVIEW_MAX_DIMENSION / Math.max(sourceImage.naturalWidth, sourceImage.naturalHeight));
        const width = Math.max(1, Math.round(sourceImage.naturalWidth * scale)), height = Math.max(1, Math.round(sourceImage.naturalHeight * scale));
        if (preview.width !== width) preview.width = width;
        if (preview.height !== height) preview.height = height;
        draw(preview.getContext("2d"), width, height);
        preview.hidden = false;
        q("[data-watermark-empty]").hidden = true;
        q("[data-watermark-dimensions]").textContent = `${sourceImage.naturalWidth.toLocaleString()} × ${sourceImage.naturalHeight.toLocaleString()} px`;
    };
    const updateControls = () => {
        const type = selected("watermark-type");
        q("[data-watermark-text-controls]").hidden = type !== "text";
        q("[data-watermark-image-controls]").hidden = type !== "image";
        q("[data-watermark-color]").disabled = !sourceImage || type !== "text" || busy;
        q("[data-watermark-color]").setAttribute("aria-label", type === "text" ? "Watermark text color" : "Text color (available for text watermark)");
        renderPreview();
    };
    const loadImage = (file, onLoad, onError) => {
        if (!file || !file.type.startsWith("image/")) { onError("Choose a supported image file."); return; }
        const url = URL.createObjectURL(file), image = new Image();
        image.onload = () => onLoad(image, url);
        image.onerror = () => { URL.revokeObjectURL(url); onError("This image could not be opened in your browser."); };
        image.src = url;
    };
    const setSource = (file) => {
        if (!file) return;
        say("Loading your image…");
        loadImage(file, (image, url) => {
            if (sourceUrl) URL.revokeObjectURL(sourceUrl);
            sourceUrl = url; sourceImage = image; imageName = file.name.replace(/\.[^.]+$/u, "") || "image";
            q("[data-watermark-filename]").textContent = file.name;
            q("[data-watermark-original]").textContent = `${image.naturalWidth.toLocaleString()} × ${image.naturalHeight.toLocaleString()} px · ${(file.size / 1048576).toFixed(2)} MB`;
            q("[data-watermark-source]").hidden = false;
            root.querySelectorAll(controls).forEach((el) => { el.disabled = false; });
            setReady(true); updateControls(); say("Live preview ready. Adjust the watermark settings.");
        }, (error) => { sourceImage = null; setReady(false); say(error, true); });
    };
    const setOverlay = (file) => {
        if (!file) return;
        loadImage(file, (image, url) => {
            if (overlayUrl) URL.revokeObjectURL(overlayUrl);
            overlayUrl = url; overlayImage = image;
            q("[data-watermark-overlay-name]").textContent = `${file.name} · ${image.naturalWidth} × ${image.naturalHeight} px`;
            renderPreview(); say("Watermark image loaded. Preview updated.");
        }, (error) => say(error, true));
    };
    const updateOutputs = () => {
        q("[data-watermark-font-output]").textContent = `${q("[data-watermark-font-size]").value} px`;
        q("[data-watermark-image-size-output]").textContent = `${q("[data-watermark-image-size]").value}%`;
        q("[data-watermark-opacity-output]").textContent = `${q("[data-watermark-opacity]").value}%`;
        renderPreview();
    };
    fileInput.addEventListener("change", () => setSource(fileInput.files?.[0]));
    overlayInput.addEventListener("change", () => setOverlay(overlayInput.files?.[0]));
    ["dragenter", "dragover"].forEach((eventName) => dropzone.addEventListener(eventName, (event) => { event.preventDefault(); dropzone.classList.add("is-dragging"); }));
    ["dragleave", "drop"].forEach((eventName) => dropzone.addEventListener(eventName, (event) => { event.preventDefault(); dropzone.classList.remove("is-dragging"); }));
    dropzone.addEventListener("drop", (event) => setSource(event.dataTransfer.files?.[0]));
    ["input", "change"].forEach((eventName) => {
        root.querySelectorAll("[data-watermark-text], [data-watermark-font-size], [data-watermark-image-size], [data-watermark-color], [data-watermark-opacity], [data-watermark-position]").forEach((el) => el.addEventListener(eventName, updateOutputs));
    });
    root.querySelectorAll("[data-watermark-type]").forEach((el) => el.addEventListener("change", updateControls));
    root.querySelectorAll("[data-watermark-format]").forEach((el) => el.addEventListener("change", () => { renderPreview(); say(`Export format set to ${el.value.split("/")[1].toUpperCase()}.`); }));
    newButton.addEventListener("click", () => {
        sourceImage = null; overlayImage = null;
        if (sourceUrl) URL.revokeObjectURL(sourceUrl); if (overlayUrl) URL.revokeObjectURL(overlayUrl);
        sourceUrl = ""; overlayUrl = ""; fileInput.value = ""; overlayInput.value = "";
        q("[data-watermark-source]").hidden = true; q("[data-watermark-empty]").hidden = false; q("[data-watermark-preview]").hidden = true;
        q("[data-watermark-overlay-name]").textContent = "Choose a transparent PNG or another image.";
        setReady(false); say("Upload an image to start.");
    });
    download.addEventListener("click", async () => {
        if (!sourceImage || busy) return;
        const width = sourceImage.naturalWidth, height = sourceImage.naturalHeight;
        if (width * height > MAX_EXPORT_PIXELS) { say("This image is too large for reliable browser export (maximum 40 megapixels).", true); return; }
        if (selected("watermark-type") === "image" && !overlayImage) { say("Choose a watermark image first.", true); return; }
        busy = true; setReady(true); say("Preparing your watermarked image…");
        const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
        try {
            const ctx = canvas.getContext("2d");
            draw(ctx, width, height);
            const type = selected("watermark-format") || "image/png";
            const blob = await new Promise((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Could not export this image. Try another format.")), type, 0.92));
            const extension = type === "image/jpeg" ? "jpg" : type.split("/")[1];
            const url = URL.createObjectURL(blob), link = document.createElement("a");
            link.href = url; link.download = `${imageName}-watermarked.${extension}`; document.body.append(link); link.click(); link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000); window.pixaToolAnalytics?.download();
            say("Watermarked image downloaded.");
        } catch (error) { say(error.message || "Could not export this image in your browser.", true); }
        finally { canvas.width = 1; canvas.height = 1; busy = false; setReady(Boolean(sourceImage)); }
    });
    window.addEventListener("beforeunload", () => { if (sourceUrl) URL.revokeObjectURL(sourceUrl); if (overlayUrl) URL.revokeObjectURL(overlayUrl); });
    document.addEventListener("pixashare:pagechange", () => {
        if (root.isConnected) return;
        if (sourceUrl) URL.revokeObjectURL(sourceUrl); if (overlayUrl) URL.revokeObjectURL(overlayUrl);
        sourceUrl = ""; overlayUrl = ""; sourceImage = null; overlayImage = null;
    });
    setReady(false); updateOutputs();
})();
