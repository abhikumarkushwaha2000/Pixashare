(() => {
    const root = document.querySelector("[data-blur-image]");
    if (!root) return;

    const q = (selector) => root.querySelector(selector);
    const fileInput = q("[data-blur-file]");
    const dropzone = q("[data-blur-dropzone]");
    const preview = q("[data-blur-preview]");
    const cursor = q("[data-blur-cursor]");
    const amountInput = q("[data-blur-amount]");
    const sizeInput = q("[data-blur-size]");
    const brushField = q("[data-blur-brush-field]");
    const applyButton = q("[data-blur-apply]");
    const resetButton = q("[data-blur-reset]");
    const downloadButton = q("[data-blur-download]");
    const uploadNewButton = q("[data-blur-upload-new]");
    const message = q("[data-blur-message]");
    const MAX_EXPORT_PIXELS = 24000000;
    const PREVIEW_MAX_DIMENSION = 1400;

    let image = null;
    let file = null;
    let sourceUrl = "";
    let sourceCanvas = document.createElement("canvas");
    let maskCanvas = document.createElement("canvas");
    let blurCanvas = document.createElement("canvas");
    let effectCanvas = document.createElement("canvas");
    let mode = "brush";
    let painting = false;
    let previousPoint = null;
    let frameRequest = 0;
    let applied = false;
    let generation = 0;

    const say = (text, error = false) => {
        message.textContent = text;
        message.classList.toggle("is-error", error);
    };
    const selectedFormat = () => q("[data-blur-format]:checked")?.value || "image/png";
    const amount = () => Number(amountInput.value);
    const brushSize = () => Number(sizeInput.value);
    const setReady = (ready) => {
        root.querySelectorAll("[data-blur-mode], [data-blur-format]").forEach((control) => { control.disabled = !ready; });
        amountInput.disabled = !ready;
        sizeInput.disabled = !ready;
        applyButton.disabled = !ready;
        resetButton.disabled = !ready;
        downloadButton.disabled = !ready;
        uploadNewButton.disabled = !ready;
    };
    const setMode = (nextMode) => {
        mode = nextMode;
        root.querySelectorAll("[data-blur-mode]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.blurMode === mode)));
        brushField.hidden = mode !== "brush";
        dropzone.classList.toggle("is-brushing", Boolean(image && mode === "brush"));
        cursor.hidden = true;
        drawPreview();
        if (image) say(mode === "full" ? "Full image blur preview." : "Brush blur selected. Paint over the area to blur.");
    };
    const markChanged = (text) => {
        applied = false;
        applyButton.textContent = "Apply Blur";
        if (image) say(text);
        drawPreview();
    };
    const resetCanvas = (canvas, width, height) => {
        canvas.width = width;
        canvas.height = height;
    };
    const previewBlurAmount = () => {
        const rect = preview.getBoundingClientRect();
        return amount() * (preview.width / Math.max(rect.width, 1));
    };
    const drawBlurredSource = (canvas, source, blurPx) => {
        const context = canvas.getContext("2d");
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.save();
        context.filter = `blur(${Math.max(0, blurPx)}px)`;
        context.drawImage(source, 0, 0, canvas.width, canvas.height);
        context.restore();
    };
    const drawPreview = () => {
        if (!image || !preview.width || !preview.height) return;
        const context = preview.getContext("2d");
        context.clearRect(0, 0, preview.width, preview.height);
        context.drawImage(sourceCanvas, 0, 0);
        if (amount() <= 0) return;
        drawBlurredSource(blurCanvas, sourceCanvas, previewBlurAmount());
        if (mode === "full") {
            context.drawImage(blurCanvas, 0, 0);
            return;
        }
        const effectContext = effectCanvas.getContext("2d");
        effectContext.clearRect(0, 0, effectCanvas.width, effectCanvas.height);
        effectContext.drawImage(blurCanvas, 0, 0);
        effectContext.globalCompositeOperation = "destination-in";
        effectContext.drawImage(maskCanvas, 0, 0);
        effectContext.globalCompositeOperation = "source-over";
        context.drawImage(effectCanvas, 0, 0);
    };
    const schedulePreview = () => {
        if (frameRequest) return;
        frameRequest = window.requestAnimationFrame(() => {
            frameRequest = 0;
            drawPreview();
        });
    };
    const canvasPoint = (event) => {
        const rect = preview.getBoundingClientRect();
        return {
            x: (event.clientX - rect.left) * (preview.width / rect.width),
            y: (event.clientY - rect.top) * (preview.height / rect.height),
        };
    };
    const paintTo = (point, from = point) => {
        const context = maskCanvas.getContext("2d");
        const scaledBrush = brushSize() * (preview.width / Math.max(preview.getBoundingClientRect().width, 1));
        context.save();
        context.lineCap = "round";
        context.lineJoin = "round";
        context.lineWidth = scaledBrush;
        context.strokeStyle = "rgba(255,255,255,.94)";
        context.fillStyle = "rgba(255,255,255,.94)";
        context.shadowColor = "rgba(255,255,255,.8)";
        context.shadowBlur = scaledBrush * .32;
        if (point === from) {
            context.beginPath();
            context.arc(point.x, point.y, scaledBrush / 2, 0, Math.PI * 2);
            context.fill();
        } else {
            context.beginPath();
            context.moveTo(from.x, from.y);
            context.lineTo(point.x, point.y);
            context.stroke();
        }
        context.restore();
        schedulePreview();
    };
    const updateCursor = (event) => {
        if (!image || mode !== "brush") return;
        const rect = dropzone.getBoundingClientRect();
        const canvasRect = preview.getBoundingClientRect();
        cursor.style.left = `${canvasRect.left - rect.left + (event.clientX - canvasRect.left)}px`;
        cursor.style.top = `${canvasRect.top - rect.top + (event.clientY - canvasRect.top)}px`;
        cursor.style.width = `${brushSize()}px`;
        cursor.style.height = `${brushSize()}px`;
        cursor.hidden = false;
    };
    const enableAfterLoad = () => {
        setReady(true);
        dropzone.classList.toggle("is-brushing", mode === "brush");
        brushField.hidden = mode !== "brush";
    };
    const loadFile = (selected) => {
        if (!selected) return;
        if (!selected.type.startsWith("image/")) { say("Please choose an image file.", true); return; }
        const token = ++generation;
        if (sourceUrl) URL.revokeObjectURL(sourceUrl);
        file = selected;
        image = null;
        applied = false;
        applyButton.textContent = "Apply Blur";
        preview.hidden = true;
        cursor.hidden = true;
        q("[data-blur-empty]").hidden = false;
        q("[data-blur-source]").hidden = true;
        setReady(false);
        say("Loading your image…");
        sourceUrl = URL.createObjectURL(selected);
        const nextImage = new Image();
        nextImage.onload = () => {
            if (token !== generation) return;
            image = nextImage;
            const scale = Math.min(1, PREVIEW_MAX_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight));
            const width = Math.max(1, Math.round(image.naturalWidth * scale));
            const height = Math.max(1, Math.round(image.naturalHeight * scale));
            [sourceCanvas, maskCanvas, blurCanvas, effectCanvas].forEach((canvas) => resetCanvas(canvas, width, height));
            sourceCanvas.getContext("2d").drawImage(image, 0, 0, width, height);
            preview.width = width;
            preview.height = height;
            preview.hidden = false;
            q("[data-blur-empty]").hidden = true;
            q("[data-blur-filename]").textContent = selected.name;
            q("[data-blur-original]").textContent = `${image.naturalWidth.toLocaleString()} × ${image.naturalHeight.toLocaleString()} px`;
            q("[data-blur-dimensions]").textContent = `${image.naturalWidth.toLocaleString()} × ${image.naturalHeight.toLocaleString()} px`;
            q("[data-blur-source]").hidden = false;
            amountInput.value = "24";
            sizeInput.value = "30";
            q("[data-blur-amount-output]").textContent = "24px";
            q("[data-blur-size-output]").textContent = "30px";
            enableAfterLoad();
            drawPreview();
            say(mode === "full" ? "Full image blur preview." : "Brush blur selected. Paint over the area to blur.");
        };
        nextImage.onerror = () => {
            if (token !== generation) return;
            URL.revokeObjectURL(sourceUrl);
            sourceUrl = "";
            file = null;
            setReady(false);
            say("This image could not be opened by your browser.", true);
        };
        nextImage.src = sourceUrl;
    };

    fileInput.addEventListener("change", () => loadFile(fileInput.files[0]));
    uploadNewButton.addEventListener("click", () => { fileInput.value = ""; fileInput.click(); });
    root.querySelectorAll("[data-blur-mode]").forEach((button) => button.addEventListener("click", () => setMode(button.dataset.blurMode)));
    amountInput.addEventListener("input", () => {
        q("[data-blur-amount-output]").textContent = `${amount()}px`;
        markChanged(mode === "full" ? "Full image blur updated live." : "Blur amount updated. Paint the areas you want to soften.");
    });
    sizeInput.addEventListener("input", () => {
        q("[data-blur-size-output]").textContent = `${brushSize()}px`;
        cursor.style.width = `${brushSize()}px`;
        cursor.style.height = `${brushSize()}px`;
        markChanged("Brush size updated. Paint over the areas to blur.");
    });
    root.querySelectorAll("[data-blur-format]").forEach((input) => input.addEventListener("change", () => say(`Export format set to ${input.value.split("/")[1].toUpperCase()}.`)));

    preview.addEventListener("pointerdown", (event) => {
        if (!image || mode !== "brush" || amount() <= 0) return;
        event.preventDefault();
        preview.setPointerCapture(event.pointerId);
        painting = true;
        previousPoint = canvasPoint(event);
        paintTo(previousPoint);
        say("Brushing blur onto the selected area.");
    });
    preview.addEventListener("pointermove", (event) => {
        updateCursor(event);
        if (!painting || mode !== "brush") return;
        const point = canvasPoint(event);
        paintTo(point, previousPoint);
        previousPoint = point;
    });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach((name) => preview.addEventListener(name, () => {
        painting = false;
        previousPoint = null;
    }));
    dropzone.addEventListener("pointerleave", () => { cursor.hidden = true; });
    ["dragenter", "dragover"].forEach((name) => dropzone.addEventListener(name, (event) => {
        event.preventDefault();
        dropzone.classList.add("is-dragging");
    }));
    ["dragleave", "drop"].forEach((name) => dropzone.addEventListener(name, (event) => {
        event.preventDefault();
        dropzone.classList.remove("is-dragging");
    }));
    dropzone.addEventListener("drop", (event) => loadFile(event.dataTransfer.files[0]));
    dropzone.addEventListener("click", (event) => { if (image && event.target !== fileInput) event.preventDefault(); });

    applyButton.addEventListener("click", () => {
        if (!image) return;
        applied = true;
        applyButton.textContent = "Blur Applied ✓";
        say(mode === "full" ? "Blur applied to the full image. Download when ready." : "Brush blur applied to the painted areas. Download when ready.");
    });
    resetButton.addEventListener("click", () => {
        if (!image) return;
        const context = maskCanvas.getContext("2d");
        context.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
        mode = "brush";
        amountInput.value = "24";
        sizeInput.value = "30";
        q("[data-blur-amount-output]").textContent = "24px";
        q("[data-blur-size-output]").textContent = "30px";
        applied = false;
        applyButton.textContent = "Apply Blur";
        setMode("brush");
        say("Blur settings and brush marks reset.");
    });

    downloadButton.addEventListener("click", async () => {
        if (!image || !file) return;
        if (image.naturalWidth * image.naturalHeight > MAX_EXPORT_PIXELS) {
            say("This image is too large for reliable browser export (maximum 24 megapixels).", true);
            return;
        }
        const token = ++generation;
        setReady(false);
        say("Preparing your blurred image…");
        const output = document.createElement("canvas");
        output.width = image.naturalWidth;
        output.height = image.naturalHeight;
        const outputContext = output.getContext("2d");
        try {
            const type = selectedFormat();
            if (type === "image/jpeg") {
                outputContext.fillStyle = "#fff";
                outputContext.fillRect(0, 0, output.width, output.height);
            }
            outputContext.drawImage(image, 0, 0);
            if (amount() > 0) {
                const outputBlur = document.createElement("canvas");
                outputBlur.width = output.width;
                outputBlur.height = output.height;
                const outputScale = output.width / Math.max(preview.getBoundingClientRect().width, 1);
                drawBlurredSource(outputBlur, image, amount() * outputScale);
                if (mode === "full") {
                    outputContext.drawImage(outputBlur, 0, 0);
                } else {
                    const outputEffect = document.createElement("canvas");
                    outputEffect.width = output.width;
                    outputEffect.height = output.height;
                    const effectContext = outputEffect.getContext("2d");
                    effectContext.drawImage(outputBlur, 0, 0);
                    effectContext.globalCompositeOperation = "destination-in";
                    effectContext.drawImage(maskCanvas, 0, 0, output.width, output.height);
                    effectContext.globalCompositeOperation = "source-over";
                    outputContext.drawImage(outputEffect, 0, 0);
                    outputEffect.width = 1;
                    outputEffect.height = 1;
                }
                outputBlur.width = 1;
                outputBlur.height = 1;
            }
            const blob = await new Promise((resolve, reject) => output.toBlob((value) => value ? resolve(value) : reject(new Error("Could not export this image. Try another format.")), type, .92));
            if (token !== generation) return;
            const extension = type === "image/jpeg" ? "jpg" : type.split("/")[1];
            const stem = file.name.replace(/\.[^.]+$/u, "").replace(/[^\p{L}\p{N}_-]+/gu, "-") || "image";
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `${stem}-blurred.${extension}`;
            document.body.append(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            window.pixaToolAnalytics?.download();
            say("Blurred image downloaded.");
        } catch (error) {
            if (token === generation) say(error.message || "Could not blur this image in your browser.", true);
        } finally {
            output.width = 1;
            output.height = 1;
            if (token === generation) setReady(Boolean(image));
        }
    });

    window.addEventListener("beforeunload", () => {
        if (sourceUrl) URL.revokeObjectURL(sourceUrl);
        if (frameRequest) window.cancelAnimationFrame(frameRequest);
    });
    document.addEventListener("pixashare:pagechange", () => {
        if (root.isConnected) return;
        generation++;
        if (sourceUrl) URL.revokeObjectURL(sourceUrl);
        sourceUrl = "";
        image = null;
        file = null;
        if (frameRequest) window.cancelAnimationFrame(frameRequest);
    });
    setReady(false);
})();
