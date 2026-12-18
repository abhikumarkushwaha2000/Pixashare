(() => {
    const root = document.querySelector("[data-border-frame]");
    if (!root) return;

    const q = (selector) => root.querySelector(selector);
    const input = q("[data-frame-file]"), dropzone = q("[data-frame-dropzone]"), preview = q("[data-frame-preview]");
    const download = q("[data-frame-download]"), reset = q("[data-frame-reset]"), uploadNew = q("[data-frame-new]"), message = q("[data-frame-message]");
    const controls = [...root.querySelectorAll("[data-frame-control]")];
    const defaults = { size: 24, color: "#f2f2f2", style: "solid", color2: "#a8ed67", radius: 20 };
    const PREVIEW_MAX_DIMENSION = 1300, MAX_EXPORT_PIXELS = 40000000;
    let image = null, objectUrl = "", imageName = "image", renderFrame = 0, busy = false, generation = 0;
    const say = (text, error = false) => { message.textContent = text; message.classList.toggle("is-error", error); };
    const getValues = () => Object.fromEntries(controls.map((control) => [control.dataset.frameControl, control.type === "range" ? Number(control.value) : control.value]));
    const setReady = (ready) => {
        controls.forEach((control) => { control.disabled = !ready || busy; });
        root.querySelectorAll("[data-frame-format]").forEach((control) => { control.disabled = !ready || busy; });
        download.disabled = !ready || busy; reset.disabled = !ready || busy; uploadNew.disabled = !ready || busy;
    };
    const drawRoundRect = (context, x, y, width, height, radius) => {
        const r = Math.max(0, Math.min(radius, width / 2, height / 2));
        context.beginPath();
        if (typeof context.roundRect === "function") context.roundRect(x, y, width, height, r);
        else {
            context.moveTo(x + r, y); context.lineTo(x + width - r, y); context.quadraticCurveTo(x + width, y, x + width, y + r);
            context.lineTo(x + width, y + height - r); context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
            context.lineTo(x + r, y + height); context.quadraticCurveTo(x, y + height, x, y + height - r);
            context.lineTo(x, y + r); context.quadraticCurveTo(x, y, x + r, y); context.closePath();
        }
    };
    const paint = (canvas, scale, values, format = "image/png") => {
        const width = Math.max(1, Math.round(image.naturalWidth * scale));
        const height = Math.max(1, Math.round(image.naturalHeight * scale));
        const border = Math.max(0, Math.round(values.size * scale));
        const radius = Math.max(0, values.radius * scale);
        canvas.width = width + border * 2; canvas.height = height + border * 2;
        const context = canvas.getContext("2d", { alpha: format !== "image/jpeg" });
        context.clearRect(0, 0, canvas.width, canvas.height);
        if (format === "image/jpeg") { context.fillStyle = "#fff"; context.fillRect(0, 0, canvas.width, canvas.height); }

        const gradient = context.createLinearGradient(0, 0, canvas.width || 1, canvas.height || 1);
        gradient.addColorStop(0, values.color); gradient.addColorStop(1, values.style === "gradient" ? values.color2 : values.color);
        if (["solid", "gradient", "double"].includes(values.style) && border > 0) {
            context.fillStyle = values.style === "gradient" ? gradient : values.color;
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.globalCompositeOperation = "destination-out";
            drawRoundRect(context, border, border, width, height, radius);
            context.fill(); context.globalCompositeOperation = "source-over";
        }

        context.save();
        drawRoundRect(context, border, border, width, height, radius);
        context.clip(); context.drawImage(image, border, border, width, height); context.restore();

        if (border > 0 && ["dashed", "dotted", "double"].includes(values.style)) {
            const inset = values.style === "double" ? border * .22 : border / 2;
            const lineWidth = values.style === "double" ? Math.max(1, border * .13) : border;
            drawRoundRect(context, inset, inset, width + border - inset * 2, height + border - inset * 2, radius + border / 2);
            context.strokeStyle = values.color; context.lineWidth = lineWidth;
            context.setLineDash(values.style === "dotted" ? [Math.max(1, border * .12), Math.max(2, border * .38)] : values.style === "dashed" ? [Math.max(2, border * .75), Math.max(2, border * .38)] : []);
            context.stroke(); context.setLineDash([]);
        }
        if (values.style === "double" && border > 8) {
            drawRoundRect(context, border * .38, border * .38, width + border * 1.24, height + border * 1.24, radius + border * .5);
            context.strokeStyle = values.color; context.lineWidth = Math.max(1, border * .1); context.stroke();
        }
    };
    const updatePreview = () => {
        const values = getValues();
        q('[data-frame-output="size"]').textContent = `${values.size} px`;
        q('[data-frame-output="radius"]').textContent = `${values.radius} px`;
        q("[data-frame-gradient-field]").hidden = values.style !== "gradient";
        if (!image) return;
        if (renderFrame) cancelAnimationFrame(renderFrame);
        renderFrame = requestAnimationFrame(() => {
            renderFrame = 0;
            const scale = Math.min(1, PREVIEW_MAX_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight));
            paint(preview, scale, values);
            preview.hidden = false;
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
            image = next;
            q("[data-frame-empty]").hidden = true; q("[data-frame-source]").hidden = false;
            dropzone.classList.remove("is-empty"); dropzone.removeAttribute("role"); dropzone.removeAttribute("tabindex");
            q("[data-frame-filename]").textContent = file.name;
            q("[data-frame-original]").textContent = `${next.naturalWidth.toLocaleString()} × ${next.naturalHeight.toLocaleString()} px · ${(file.size / 1048576).toFixed(2)} MB`;
            q("[data-frame-dimensions]").textContent = `${next.naturalWidth.toLocaleString()} × ${next.naturalHeight.toLocaleString()} px`;
            preview.hidden = false; setReady(true); updatePreview(); say("Live frame preview ready.");
        };
        next.onerror = () => { if (token === generation) { image = null; setReady(false); say("This image could not be opened in your browser.", true); } };
        next.src = objectUrl;
    };
    const resetFrame = () => { controls.forEach((control) => { control.value = defaults[control.dataset.frameControl]; }); updatePreview(); };

    dropzone.addEventListener("click", (event) => { if (!image && event.target !== input) input.click(); });
    dropzone.addEventListener("keydown", (event) => { if (!image && ["Enter", " "].includes(event.key)) { event.preventDefault(); input.click(); } });
    input.addEventListener("change", () => loadImage(input.files?.[0]));
    ["dragenter", "dragover"].forEach((name) => dropzone.addEventListener(name, (event) => { event.preventDefault(); dropzone.classList.add("is-dragging"); }));
    ["dragleave", "drop"].forEach((name) => dropzone.addEventListener(name, (event) => { event.preventDefault(); dropzone.classList.remove("is-dragging"); }));
    dropzone.addEventListener("drop", (event) => loadImage(event.dataTransfer.files?.[0]));
    controls.forEach((control) => control.addEventListener("input", updatePreview));
    root.querySelectorAll("[data-frame-format]").forEach((radio) => radio.addEventListener("change", () => say(`Export format set to ${radio.value.split("/")[1].toUpperCase()}.`)));
    reset.addEventListener("click", () => { resetFrame(); say("Frame settings reset."); });
    uploadNew.addEventListener("click", () => {
        generation++; if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = ""; image = null; input.value = ""; preview.hidden = true;
        q("[data-frame-empty]").hidden = false; q("[data-frame-source]").hidden = true; q("[data-frame-dimensions]").textContent = "";
        dropzone.classList.add("is-empty"); dropzone.setAttribute("role", "button"); dropzone.setAttribute("tabindex", "0");
        resetFrame(); setReady(false); say("Upload an image to start framing.");
    });
    download.addEventListener("click", async () => {
        if (!image || busy) return;
        const values = getValues(), type = root.querySelector("[data-frame-format]:checked")?.value || "image/png";
        const width = image.naturalWidth + values.size * 2, height = image.naturalHeight + values.size * 2;
        if (image.naturalWidth * image.naturalHeight > MAX_EXPORT_PIXELS || width * height > MAX_EXPORT_PIXELS + 1000000) { say("This image is too large for reliable browser export (maximum 40 megapixels).", true); return; }
        const token = ++generation, output = document.createElement("canvas");
        busy = true; setReady(true); say("Preparing framed image…");
        try {
            paint(output, 1, values, type);
            const blob = await new Promise((resolve, reject) => output.toBlob((result) => result ? resolve(result) : reject(new Error("Could not export this image. Try another format.")), type, .92));
            if (token !== generation) return;
            const actualType = blob.type || type, extension = actualType === "image/jpeg" ? "jpg" : actualType.split("/")[1] || "png";
            const url = URL.createObjectURL(blob), link = document.createElement("a");
            link.href = url; link.download = `${imageName}-framed.${extension}`; document.body.append(link); link.click(); link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000); window.pixaToolAnalytics?.download();
            say(actualType === type ? "Framed image downloaded." : "This browser exported PNG instead of the selected format.");
        } catch (error) { if (token === generation) say(error.message || "Could not frame this image in your browser.", true); }
        finally { output.width = 1; output.height = 1; if (token === generation) { busy = false; setReady(Boolean(image)); } }
    });
    window.addEventListener("beforeunload", () => { generation++; if (objectUrl) URL.revokeObjectURL(objectUrl); });
    document.addEventListener("pixashare:pagechange", () => { if (!root.isConnected) { generation++; if (objectUrl) URL.revokeObjectURL(objectUrl); objectUrl = ""; image = null; } });
    updatePreview(); setReady(false);
})();
