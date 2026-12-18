(() => {
    const root = document.querySelector("[data-text-overlay]");
    if (!root) return;

    const q = (selector) => root.querySelector(selector);
    const input = q("[data-text-file]"), dropzone = q("[data-text-dropzone]"), canvas = q("[data-text-preview]");
    const download = q("[data-text-download]"), reset = q("[data-text-reset]"), uploadNew = q("[data-text-new]"), message = q("[data-text-message]");
    const controls = [...root.querySelectorAll("[data-text-control]")];
    const defaults = { text: "Your text here", font: "Arial, sans-serif", size: 48, color: "#ffffff", opacity: 100, outline: "#111111", stroke: 3 };
    const MAX_PREVIEW = 1300, MAX_EXPORT_PIXELS = 40000000;
    let image = null, objectUrl = "", imageName = "image", generation = 0, busy = false, frameRequest = 0;
    let textStyle = "normal", textX = .5, textY = .5, dragging = null, textBounds = null;
    const say = (text, error = false) => { message.textContent = text; message.classList.toggle("is-error", error); };
    const values = () => Object.fromEntries(controls.map((control) => [control.dataset.textControl, control.type === "range" ? Number(control.value) : control.value]));
    const setReady = (ready) => {
        controls.forEach((control) => { control.disabled = !ready || busy; });
        root.querySelectorAll("[data-text-style], [data-text-format]").forEach((control) => { control.disabled = !ready || busy; });
        download.disabled = !ready || busy; reset.disabled = !ready || busy; uploadNew.disabled = !ready || busy;
    };
    const wrapLines = (context, text, maxWidth) => {
        const result = [];
        for (const paragraph of String(text).split("\n")) {
            const words = paragraph.split(/\s+/u).filter(Boolean);
            if (!words.length) { result.push(""); continue; }
            let line = "";
            for (const word of words) {
                let candidate = line ? `${line} ${word}` : word;
                if (context.measureText(candidate).width <= maxWidth) { line = candidate; continue; }
                if (line) result.push(line);
                line = "";
                for (const character of word) {
                    const partial = line + character;
                    if (line && context.measureText(partial).width > maxWidth) { result.push(line); line = character; }
                    else line = partial;
                }
            }
            result.push(line);
        }
        return result.length ? result : [""];
    };
    const fontFor = (context, settings, scale) => {
        const size = Math.max(1, settings.size * scale);
        const weight = textStyle === "bold" ? "700" : "500";
        const slant = textStyle === "italic" ? "italic" : "normal";
        context.font = `${slant} ${weight} ${size}px ${settings.font}`;
        return size;
    };
    const paint = (target, scale, settings, format = "image/png") => {
        const width = Math.max(1, Math.round(image.naturalWidth * scale)), height = Math.max(1, Math.round(image.naturalHeight * scale));
        target.width = width; target.height = height;
        const context = target.getContext("2d", { alpha: format !== "image/jpeg" });
        if (format === "image/jpeg") { context.fillStyle = "#fff"; context.fillRect(0, 0, width, height); }
        context.drawImage(image, 0, 0, width, height);
        const fontSize = fontFor(context, settings, scale), maxWidth = width * .9, lines = wrapLines(context, settings.text, maxWidth);
        const lineHeight = fontSize * 1.2, maxLine = Math.max(1, ...lines.map((line) => context.measureText(line).width));
        const x = Math.max(maxLine / 2 + 4, Math.min(width - maxLine / 2 - 4, textX * width));
        const blockHeight = lines.length * lineHeight;
        const y = Math.max(blockHeight / 2 + 4, Math.min(height - blockHeight / 2 - 4, textY * height));
        context.save(); context.textAlign = "center"; context.textBaseline = "middle"; context.lineJoin = "round";
        context.globalAlpha = settings.opacity / 100;
        context.lineWidth = settings.stroke * scale;
        context.strokeStyle = settings.outline; context.fillStyle = settings.color;
        if (target === canvas) textBounds = { x: x - maxLine / 2 - context.lineWidth, y: y - blockHeight / 2 - context.lineWidth, w: maxLine + context.lineWidth * 2, h: blockHeight + context.lineWidth * 2 };
        lines.forEach((line, index) => {
            const lineY = y + (index - (lines.length - 1) / 2) * lineHeight;
            if (settings.stroke > 0) context.strokeText(line, x, lineY, maxWidth);
            context.fillText(line, x, lineY, maxWidth);
        });
        context.restore();
    };
    const render = () => {
        const settings = values();
        q('[data-text-output="size"]').textContent = `${settings.size} px`;
        q('[data-text-output="opacity"]').textContent = `${settings.opacity}%`;
        q('[data-text-output="stroke"]').textContent = `${settings.stroke} px`;
        if (!image) return;
        if (frameRequest) cancelAnimationFrame(frameRequest);
        frameRequest = requestAnimationFrame(() => {
            frameRequest = 0;
            const scale = Math.min(1, MAX_PREVIEW / Math.max(image.naturalWidth, image.naturalHeight));
            paint(canvas, scale, settings); canvas.hidden = false;
        });
    };
    const loadImage = (file) => {
        if (!file) return;
        if (!file.type.startsWith("image/")) { say("Choose a supported image file.", true); return; }
        const token = ++generation;
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = URL.createObjectURL(file); imageName = file.name.replace(/\.[^.]+$/u, "").replace(/[^\p{L}\p{N}_-]+/gu, "-") || "image";
        image = null; setReady(false); say("Loading your image…");
        const next = new Image();
        next.onload = () => {
            if (token !== generation) return;
            image = next; textX = .5; textY = .5;
            q("[data-text-empty]").hidden = true; q("[data-text-source]").hidden = false;
            dropzone.classList.remove("is-empty"); dropzone.removeAttribute("role"); dropzone.removeAttribute("tabindex");
            q("[data-text-filename]").textContent = file.name;
            q("[data-text-original]").textContent = `${next.naturalWidth.toLocaleString()} × ${next.naturalHeight.toLocaleString()} px · ${(file.size / 1048576).toFixed(2)} MB`;
            q("[data-text-dimensions]").textContent = `${next.naturalWidth.toLocaleString()} × ${next.naturalHeight.toLocaleString()} px`;
            q("[data-text-instructions]").textContent = "CLICK TO PLACE TEXT · DRAG TO MOVE";
            setReady(true); render(); say("Text is ready. Click the image to place it or drag to move it.");
        };
        next.onerror = () => { if (token === generation) { image = null; setReady(false); say("This image could not be opened in your browser.", true); } };
        next.src = objectUrl;
    };
    const pointFrom = (event) => {
        const box = canvas.getBoundingClientRect();
        return { x: (event.clientX - box.left) * canvas.width / box.width, y: (event.clientY - box.top) * canvas.height / box.height };
    };
    const clampPosition = (point) => ({ x: Math.max(0, Math.min(canvas.width, point.x)), y: Math.max(0, Math.min(canvas.height, point.y)) });

    dropzone.addEventListener("click", (event) => { if (!image && event.target !== input) input.click(); });
    dropzone.addEventListener("keydown", (event) => { if (!image && ["Enter", " "].includes(event.key)) { event.preventDefault(); input.click(); } });
    input.addEventListener("change", () => loadImage(input.files?.[0]));
    ["dragenter", "dragover"].forEach((name) => dropzone.addEventListener(name, (event) => { event.preventDefault(); dropzone.classList.add("is-dragging"); }));
    ["dragleave", "drop"].forEach((name) => dropzone.addEventListener(name, (event) => { event.preventDefault(); dropzone.classList.remove("is-dragging"); }));
    dropzone.addEventListener("drop", (event) => loadImage(event.dataTransfer.files?.[0]));
    controls.forEach((control) => control.addEventListener("input", render));
    root.querySelectorAll("[data-text-style]").forEach((button) => button.addEventListener("click", () => {
        textStyle = button.dataset.textStyle;
        root.querySelectorAll("[data-text-style]").forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
        render();
    }));
    root.querySelectorAll("[data-text-format]").forEach((radio) => radio.addEventListener("change", () => say(`Export format set to ${radio.value.split("/")[1].toUpperCase()}.`)));
    canvas.addEventListener("pointerdown", (event) => {
        if (!image || busy) return;
        const point = pointFrom(event), withinText = textBounds && point.x >= textBounds.x && point.x <= textBounds.x + textBounds.w && point.y >= textBounds.y && point.y <= textBounds.y + textBounds.h;
        if (!withinText) { const bounded = clampPosition(point); textX = bounded.x / canvas.width; textY = bounded.y / canvas.height; render(); }
        dragging = { pointerId: event.pointerId, offsetX: withinText ? textX * canvas.width - point.x : 0, offsetY: withinText ? textY * canvas.height - point.y : 0 };
        canvas.setPointerCapture(event.pointerId); event.preventDefault();
    });
    canvas.addEventListener("pointermove", (event) => {
        if (!dragging || !image) return;
        const rawPoint = pointFrom(event), point = clampPosition({ x: rawPoint.x + dragging.offsetX, y: rawPoint.y + dragging.offsetY });
        textX = point.x / canvas.width; textY = point.y / canvas.height; render();
    });
    const endDrag = () => { dragging = null; };
    canvas.addEventListener("pointerup", endDrag); canvas.addEventListener("pointercancel", endDrag); canvas.addEventListener("lostpointercapture", endDrag);
    reset.addEventListener("click", () => {
        controls.forEach((control) => { control.value = defaults[control.dataset.textControl]; });
        textStyle = "normal"; textX = .5; textY = .5;
        root.querySelectorAll("[data-text-style]").forEach((item) => item.setAttribute("aria-pressed", String(item.dataset.textStyle === textStyle)));
        q('[data-text-format][value="image/png"]').checked = true;
        render(); say("Text settings reset.");
    });
    uploadNew.addEventListener("click", () => {
        generation++; if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = ""; image = null; input.value = ""; canvas.hidden = true; textBounds = null;
        q("[data-text-empty]").hidden = false; q("[data-text-source]").hidden = true; q("[data-text-dimensions]").textContent = "";
        q("[data-text-instructions]").textContent = "UPLOAD AN IMAGE TO START";
        dropzone.classList.add("is-empty"); dropzone.setAttribute("role", "button"); dropzone.setAttribute("tabindex", "0");
        controls.forEach((control) => { control.value = defaults[control.dataset.textControl]; });
        textStyle = "normal"; textX = .5; textY = .5; root.querySelectorAll("[data-text-style]").forEach((item) => item.setAttribute("aria-pressed", String(item.dataset.textStyle === textStyle)));
        setReady(false); say("Upload an image to start adding text.");
    });
    download.addEventListener("click", async () => {
        if (!image || busy) return;
        if (image.naturalWidth * image.naturalHeight > MAX_EXPORT_PIXELS) { say("This image is too large for reliable browser export (maximum 40 megapixels).", true); return; }
        const token = ++generation, type = root.querySelector("[data-text-format]:checked")?.value || "image/png", output = document.createElement("canvas");
        busy = true; setReady(true); say("Preparing your image…");
        try {
            paint(output, 1, values(), type);
            const blob = await new Promise((resolve, reject) => output.toBlob((result) => result ? resolve(result) : reject(new Error("Could not export this image. Try another format.")), type, .92));
            if (token !== generation) return;
            const actualType = blob.type || type, extension = actualType === "image/jpeg" ? "jpg" : actualType.split("/")[1] || "png";
            const url = URL.createObjectURL(blob), link = document.createElement("a");
            link.href = url; link.download = `${imageName}-text-overlay.${extension}`; document.body.append(link); link.click(); link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000); window.pixaToolAnalytics?.download();
            say(actualType === type ? "Image downloaded." : "This browser exported PNG instead of the selected format.");
        } catch (error) { if (token === generation) say(error.message || "Could not add text to this image.", true); }
        finally { output.width = 1; output.height = 1; if (token === generation) { busy = false; setReady(Boolean(image)); } }
    });
    window.addEventListener("beforeunload", () => { generation++; if (objectUrl) URL.revokeObjectURL(objectUrl); });
    document.addEventListener("pixashare:pagechange", () => { if (!root.isConnected) { generation++; if (objectUrl) URL.revokeObjectURL(objectUrl); objectUrl = ""; image = null; } });
    setReady(false); render();
})();
