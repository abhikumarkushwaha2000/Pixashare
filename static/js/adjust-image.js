(() => {
    const root = document.querySelector("[data-adjust-image]");
    if (!root) return;

    const q = (selector) => root.querySelector(selector);
    const fileInput = q("[data-adjust-file]"), dropzone = q("[data-adjust-dropzone]"), preview = q("[data-adjust-preview]");
    const download = q("[data-adjust-download]"), reset = q("[data-adjust-reset]"), newButton = q("[data-adjust-new]"), message = q("[data-adjust-message]");
    const MAX_EXPORT_PIXELS = 40000000, PREVIEW_MAX_DIMENSION = 1600;
    const defaults = { brightness: 100, contrast: 100, saturation: 100, hue: 0, sepia: 0 };
    let image = null, objectUrl = "", imageName = "image", busy = false, generation = 0;
    const controls = [...root.querySelectorAll("[data-adjust-control]")];
    const say = (text, error = false) => { message.textContent = text; message.classList.toggle("is-error", error); };
    const selectedFormat = () => root.querySelector("[data-adjust-format]:checked")?.value || "image/png";
    const values = () => Object.fromEntries(controls.map((control) => [control.dataset.adjustControl, Number(control.value)]));
    const filterString = (settings = values()) => `brightness(${settings.brightness}%) contrast(${settings.contrast}%) saturate(${settings.saturation}%) hue-rotate(${settings.hue}deg) sepia(${settings.sepia}%)`;
    const setReady = (ready) => {
        controls.forEach((control) => { control.disabled = !ready || busy; });
        root.querySelectorAll("[data-adjust-format]").forEach((control) => { control.disabled = !ready || busy; });
        download.disabled = !ready || busy; reset.disabled = !ready || busy; newButton.disabled = !ready || busy;
    };
    const updatePreview = () => {
        const settings = values();
        controls.forEach((control) => {
            const output = q(`[data-adjust-output="${control.dataset.adjustControl}"]`);
            output.textContent = control.dataset.adjustControl === "hue" ? `${settings.hue}°` : `${settings[control.dataset.adjustControl]}%`;
        });
        if (image) preview.style.filter = filterString(settings);
    };
    const resetAdjustments = () => {
        controls.forEach((control) => { control.value = String(defaults[control.dataset.adjustControl]); });
        updatePreview();
    };
    const loadFile = (file) => {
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
            const scale = Math.min(1, PREVIEW_MAX_DIMENSION / Math.max(next.naturalWidth, next.naturalHeight));
            preview.width = Math.max(1, Math.round(next.naturalWidth * scale));
            preview.height = Math.max(1, Math.round(next.naturalHeight * scale));
            preview.getContext("2d").drawImage(next, 0, 0, preview.width, preview.height);
            preview.hidden = false; preview.style.filter = filterString();
            q("[data-adjust-empty]").hidden = true;
            dropzone.classList.remove("is-empty"); dropzone.removeAttribute("role"); dropzone.removeAttribute("tabindex");
            q("[data-adjust-source]").hidden = false;
            q("[data-adjust-filename]").textContent = file.name;
            q("[data-adjust-original]").textContent = `${next.naturalWidth.toLocaleString()} × ${next.naturalHeight.toLocaleString()} px · ${(file.size / 1048576).toFixed(2)} MB`;
            q("[data-adjust-dimensions]").textContent = `${next.naturalWidth.toLocaleString()} × ${next.naturalHeight.toLocaleString()} px`;
            setReady(true); updatePreview(); say("Live preview ready. Adjust any slider to see the change.");
        };
        next.onerror = () => { if (token === generation) { image = null; setReady(false); say("This image could not be opened in your browser.", true); } };
        next.src = objectUrl;
    };
    const yieldToBrowser = () => new Promise((resolve) => window.setTimeout(resolve, 0));
    const applyPixelFilters = async (imageData, settings, token) => {
        const { data, width, height } = imageData;
        const brightness = settings.brightness / 100, contrast = settings.contrast / 100, saturation = settings.saturation / 100;
        const angle = settings.hue * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle), sepia = settings.sepia / 100;
        const rowsPerChunk = 96;
        for (let firstY = 0; firstY < height; firstY += rowsPerChunk) {
            if (token !== generation) return false;
            const lastY = Math.min(height, firstY + rowsPerChunk);
            for (let y = firstY; y < lastY; y++) {
                for (let x = 0; x < width; x++) {
                    const i = (y * width + x) * 4;
                    let r = data[i] * brightness, g = data[i + 1] * brightness, b = data[i + 2] * brightness;
                    r = (r - 128) * contrast + 128; g = (g - 128) * contrast + 128; b = (b - 128) * contrast + 128;
                    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
                    r = luminance + (r - luminance) * saturation; g = luminance + (g - luminance) * saturation; b = luminance + (b - luminance) * saturation;
                    const hueR = (0.213 + 0.787 * cos - 0.213 * sin) * r + (0.715 - 0.715 * cos - 0.715 * sin) * g + (0.072 - 0.072 * cos + 0.928 * sin) * b;
                    const hueG = (0.213 - 0.213 * cos + 0.143 * sin) * r + (0.715 + 0.285 * cos + 0.140 * sin) * g + (0.072 - 0.072 * cos - 0.283 * sin) * b;
                    const hueB = (0.213 - 0.213 * cos - 0.787 * sin) * r + (0.715 - 0.715 * cos + 0.715 * sin) * g + (0.072 + 0.928 * cos + 0.072 * sin) * b;
                    const sepiaR = 0.393 * hueR + 0.769 * hueG + 0.189 * hueB;
                    const sepiaG = 0.349 * hueR + 0.686 * hueG + 0.168 * hueB;
                    const sepiaB = 0.272 * hueR + 0.534 * hueG + 0.131 * hueB;
                    data[i] = hueR + (sepiaR - hueR) * sepia;
                    data[i + 1] = hueG + (sepiaG - hueG) * sepia;
                    data[i + 2] = hueB + (sepiaB - hueB) * sepia;
                }
            }
            say(`Applying image adjustments… ${Math.round(lastY / height * 100)}%`);
            await yieldToBrowser();
        }
        return token === generation;
    };

    dropzone.addEventListener("click", (event) => { if (!image && event.target !== fileInput) fileInput.click(); });
    dropzone.addEventListener("keydown", (event) => { if (!image && ["Enter", " "].includes(event.key)) { event.preventDefault(); fileInput.click(); } });
    fileInput.addEventListener("change", () => loadFile(fileInput.files?.[0]));
    ["dragenter", "dragover"].forEach((name) => dropzone.addEventListener(name, (event) => { event.preventDefault(); dropzone.classList.add("is-dragging"); }));
    ["dragleave", "drop"].forEach((name) => dropzone.addEventListener(name, (event) => { event.preventDefault(); dropzone.classList.remove("is-dragging"); }));
    dropzone.addEventListener("drop", (event) => loadFile(event.dataTransfer.files?.[0]));
    controls.forEach((control) => control.addEventListener("input", updatePreview));
    root.querySelectorAll("[data-adjust-format]").forEach((radio) => radio.addEventListener("change", () => say(`Export format set to ${radio.value.split("/")[1].toUpperCase()}.`)));
    reset.addEventListener("click", () => { resetAdjustments(); say("All image adjustments reset."); });
    newButton.addEventListener("click", () => {
        generation++; if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = ""; image = null; fileInput.value = ""; preview.hidden = true; preview.style.filter = "none";
        q("[data-adjust-empty]").hidden = false; q("[data-adjust-source]").hidden = true; q("[data-adjust-dimensions]").textContent = "";
        dropzone.classList.add("is-empty"); dropzone.setAttribute("role", "button"); dropzone.setAttribute("tabindex", "0");
        resetAdjustments(); setReady(false); say("Upload an image to start adjusting.");
    });
    download.addEventListener("click", async () => {
        if (!image || busy) return;
        if (image.naturalWidth * image.naturalHeight > MAX_EXPORT_PIXELS) { say("This image is too large for reliable browser export (maximum 40 megapixels).", true); return; }
        const token = ++generation, settings = values(), type = selectedFormat();
        busy = true; setReady(true); say("Preparing adjusted image…");
        const output = document.createElement("canvas"); output.width = image.naturalWidth; output.height = image.naturalHeight;
        try {
            const context = output.getContext("2d", { willReadFrequently: true });
            if (type === "image/jpeg") { context.fillStyle = "#fff"; context.fillRect(0, 0, output.width, output.height); }
            if ("filter" in context) {
                context.filter = filterString(settings);
                context.drawImage(image, 0, 0);
                context.filter = "none";
            } else {
                context.drawImage(image, 0, 0);
                const pixels = context.getImageData(0, 0, output.width, output.height);
                if (!await applyPixelFilters(pixels, settings, token)) return;
                context.putImageData(pixels, 0, 0);
            }
            const blob = await new Promise((resolve, reject) => output.toBlob((value) => value ? resolve(value) : reject(new Error("Could not export this image. Try another format.")), type, 0.92));
            if (token !== generation) return;
            const extension = type === "image/jpeg" ? "jpg" : type.split("/")[1];
            const url = URL.createObjectURL(blob), link = document.createElement("a");
            link.href = url; link.download = `${imageName}-adjusted.${extension}`; document.body.append(link); link.click(); link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000); window.pixaToolAnalytics?.download();
            say("Adjusted image downloaded.");
        } catch (error) { if (token === generation) say(error.message || "Could not adjust this image in your browser.", true); }
        finally { output.width = 1; output.height = 1; if (token === generation) { busy = false; setReady(Boolean(image)); } }
    });
    window.addEventListener("beforeunload", () => { generation++; if (objectUrl) URL.revokeObjectURL(objectUrl); });
    document.addEventListener("pixashare:pagechange", () => {
        if (root.isConnected) return;
        generation++; if (objectUrl) URL.revokeObjectURL(objectUrl); objectUrl = ""; image = null;
    });
    setReady(false); updatePreview();
})();
