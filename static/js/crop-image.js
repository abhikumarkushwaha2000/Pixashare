(() => {
    const root = document.querySelector("[data-crop-image]");
    if (!root) return;

    const q = (selector) => root.querySelector(selector);
    const fileInput = q("[data-crop-file]"), dropzone = q("[data-crop-dropzone]"), stage = q("[data-crop-stage]");
    const ctx = stage.getContext("2d"), download = q("[data-crop-download]"), reset = q("[data-crop-reset]"), newButton = q("[data-crop-new]"), message = q("[data-crop-message]");
    const MAX_STAGE_WIDTH = 1600, MAX_STAGE_HEIGHT = 1100, MAX_EXPORT_PIXELS = 40000000, MIN_CROP_SIZE = 18;
    let image = null, objectUrl = "", imageName = "image", crop = null, aspect = null, drag = null, generation = 0, busy = false;

    const say = (text, error = false) => { message.textContent = text; message.classList.toggle("is-error", error); };
    const setReady = (ready) => {
        root.querySelectorAll("[data-crop-aspect], [data-crop-format]").forEach((control) => { control.disabled = !ready || busy; });
        download.disabled = !ready || busy;
        reset.disabled = !ready || busy;
        newButton.disabled = !ready || busy;
    };
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    const makeFittedCrop = () => {
        if (!image) return null;
        if (aspect === null) return { x: 0, y: 0, w: stage.width, h: stage.height };
        let w = stage.width * 0.86, h = stage.height * 0.86;
        if (w / h > aspect) w = h * aspect;
        else h = w / aspect;
        return { x: (stage.width - w) / 2, y: (stage.height - h) / 2, w, h };
    };
    const makeInitialCrop = () => {
        if (aspect !== null) return makeFittedCrop();
        const w = stage.width * 0.86, h = stage.height * 0.86;
        return { x: (stage.width - w) / 2, y: (stage.height - h) / 2, w, h };
    };
    const canvasPoint = (event) => {
        const bounds = stage.getBoundingClientRect();
        return {
            x: clamp((event.clientX - bounds.left) * stage.width / bounds.width, 0, stage.width),
            y: clamp((event.clientY - bounds.top) * stage.height / bounds.height, 0, stage.height),
        };
    };
    const handlePoints = (rect) => ({
        nw: { x: rect.x, y: rect.y }, n: { x: rect.x + rect.w / 2, y: rect.y }, ne: { x: rect.x + rect.w, y: rect.y },
        e: { x: rect.x + rect.w, y: rect.y + rect.h / 2 }, se: { x: rect.x + rect.w, y: rect.y + rect.h }, s: { x: rect.x + rect.w / 2, y: rect.y + rect.h },
        sw: { x: rect.x, y: rect.y + rect.h }, w: { x: rect.x, y: rect.y + rect.h / 2 },
    });
    const updateCropInfo = () => {
        if (!image || !crop) return;
        const x1 = Math.floor(crop.x * image.naturalWidth / stage.width);
        const y1 = Math.floor(crop.y * image.naturalHeight / stage.height);
        const x2 = Math.min(image.naturalWidth, Math.round((crop.x + crop.w) * image.naturalWidth / stage.width));
        const y2 = Math.min(image.naturalHeight, Math.round((crop.y + crop.h) * image.naturalHeight / stage.height));
        const w = Math.max(1, x2 - x1), h = Math.max(1, y2 - y1);
        q("[data-crop-area-size]").textContent = `W ${w.toLocaleString()} × H ${h.toLocaleString()} px`;
        q("[data-crop-area-ratio]").textContent = `${(w / h).toFixed(2)} : 1`;
    };
    const draw = () => {
        if (!image || !crop) return;
        ctx.clearRect(0, 0, stage.width, stage.height);
        ctx.drawImage(image, 0, 0, stage.width, stage.height);
        ctx.fillStyle = "rgba(5, 7, 12, .48)";
        ctx.fillRect(0, 0, stage.width, stage.height);
        ctx.save();
        ctx.beginPath();
        ctx.rect(crop.x, crop.y, crop.w, crop.h);
        ctx.clip();
        ctx.drawImage(image, 0, 0, stage.width, stage.height);
        ctx.restore();

        ctx.save();
        ctx.strokeStyle = "#c5f45b";
        ctx.lineWidth = Math.max(2, stage.width / 650);
        ctx.strokeRect(crop.x, crop.y, crop.w, crop.h);
        ctx.strokeStyle = "rgba(255,255,255,.38)";
        ctx.lineWidth = Math.max(1, stage.width / 1200);
        [1, 2].forEach((part) => {
            const x = crop.x + crop.w * part / 3, y = crop.y + crop.h * part / 3;
            ctx.beginPath(); ctx.moveTo(x, crop.y); ctx.lineTo(x, crop.y + crop.h); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(crop.x, y); ctx.lineTo(crop.x + crop.w, y); ctx.stroke();
        });
        const radius = Math.max(9, stage.width / 105);
        Object.values(handlePoints(crop)).forEach(({ x, y }) => {
            ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.fillStyle = "#c5f45b"; ctx.fill();
            ctx.lineWidth = Math.max(2, stage.width / 700); ctx.strokeStyle = "#fff"; ctx.stroke();
        });
        ctx.restore();
        updateCropInfo();
    };
    const beginFile = (file) => {
        if (!file) return;
        if (!file.type.startsWith("image/")) { say("Choose a supported image file.", true); return; }
        const token = ++generation;
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = URL.createObjectURL(file);
        imageName = file.name.replace(/\.[^.]+$/u, "").replace(/[^\p{L}\p{N}_-]+/gu, "-") || "image";
        image = null; crop = null; setReady(false); say("Loading your image…");
        const next = new Image();
        next.onload = () => {
            if (token !== generation) return;
            image = next;
            const scale = Math.min(1, MAX_STAGE_WIDTH / next.naturalWidth, MAX_STAGE_HEIGHT / next.naturalHeight);
            stage.width = Math.max(1, Math.round(next.naturalWidth * scale));
            stage.height = Math.max(1, Math.round(next.naturalHeight * scale));
            crop = makeInitialCrop();
            q("[data-crop-empty]").hidden = true;
            dropzone.classList.remove("is-empty"); dropzone.removeAttribute("role"); dropzone.removeAttribute("tabindex");
            stage.hidden = false;
            q("[data-crop-source]").hidden = false;
            q("[data-crop-filename]").textContent = file.name;
            q("[data-crop-source-dimensions]").textContent = `${next.naturalWidth.toLocaleString()} × ${next.naturalHeight.toLocaleString()} px · ${(file.size / 1048576).toFixed(2)} MB`;
            q("[data-crop-file-dimensions]").textContent = `${next.naturalWidth.toLocaleString()} × ${next.naturalHeight.toLocaleString()} px`;
            setReady(true); draw(); say("Crop frame ready. Drag to draw, move or resize it.");
        };
        next.onerror = () => { if (token === generation) { image = null; setReady(false); say("This image could not be opened in your browser.", true); } };
        next.src = objectUrl;
    };
    const resizeFree = (point, start) => {
        const base = start.rect, handle = start.mode;
        let left = base.x, top = base.y, right = base.x + base.w, bottom = base.y + base.h;
        if (handle.includes("w")) left = Math.min(point.x, right - MIN_CROP_SIZE);
        if (handle.includes("e")) right = Math.max(point.x, left + MIN_CROP_SIZE);
        if (handle.includes("n")) top = Math.min(point.y, bottom - MIN_CROP_SIZE);
        if (handle.includes("s")) bottom = Math.max(point.y, top + MIN_CROP_SIZE);
        left = clamp(left, 0, stage.width - MIN_CROP_SIZE); right = clamp(right, left + MIN_CROP_SIZE, stage.width);
        top = clamp(top, 0, stage.height - MIN_CROP_SIZE); bottom = clamp(bottom, top + MIN_CROP_SIZE, stage.height);
        return { x: left, y: top, w: right - left, h: bottom - top };
    };
    const resizeLocked = (point, start) => {
        const base = start.rect, handle = start.mode, ratio = aspect;
        const hasWest = handle.includes("w"), hasEast = handle.includes("e"), hasNorth = handle.includes("n"), hasSouth = handle.includes("s");
        let w, h, x, y, fit;
        if ((hasWest || hasEast) && (hasNorth || hasSouth)) {
            const anchorX = hasWest ? base.x + base.w : base.x;
            const anchorY = hasNorth ? base.y + base.h : base.y;
            w = Math.max(MIN_CROP_SIZE, Math.abs(point.x - anchorX));
            h = Math.max(MIN_CROP_SIZE, Math.abs(point.y - anchorY));
            w = Math.max(w, h * ratio); h = w / ratio;
            const roomX = hasEast ? stage.width - anchorX : anchorX;
            const roomY = hasSouth ? stage.height - anchorY : anchorY;
            fit = Math.min(1, roomX / w, roomY / h); w *= fit; h *= fit;
            x = hasEast ? anchorX : anchorX - w; y = hasSouth ? anchorY : anchorY - h;
        } else if (hasWest || hasEast) {
            const anchorX = hasWest ? base.x + base.w : base.x;
            w = Math.max(MIN_CROP_SIZE, Math.abs(point.x - anchorX)); h = w / ratio;
            const centerY = base.y + base.h / 2;
            fit = Math.min(1, (hasEast ? stage.width - anchorX : anchorX) / w, (2 * Math.min(centerY, stage.height - centerY)) / h);
            w *= fit; h *= fit; x = hasEast ? anchorX : anchorX - w; y = centerY - h / 2;
        } else {
            const anchorY = hasNorth ? base.y + base.h : base.y;
            h = Math.max(MIN_CROP_SIZE, Math.abs(point.y - anchorY)); w = h * ratio;
            const centerX = base.x + base.w / 2;
            fit = Math.min(1, (hasSouth ? stage.height - anchorY : anchorY) / h, (2 * Math.min(centerX, stage.width - centerX)) / w);
            w *= fit; h *= fit; x = centerX - w / 2; y = hasSouth ? anchorY : anchorY - h;
        }
        return { x: clamp(x, 0, stage.width - w), y: clamp(y, 0, stage.height - h), w, h };
    };
    const drawNewRect = (point, start) => {
        const dx = point.x - start.x, dy = point.y - start.y, sx = Math.sign(dx) || 1, sy = Math.sign(dy) || 1;
        let w = Math.max(MIN_CROP_SIZE, Math.abs(dx)), h = Math.max(MIN_CROP_SIZE, Math.abs(dy));
        if (aspect !== null) {
            w = Math.max(w, h * aspect); h = w / aspect;
            const roomX = sx > 0 ? stage.width - start.x : start.x, roomY = sy > 0 ? stage.height - start.y : start.y;
            const fit = Math.min(1, roomX / w, roomY / h); w *= fit; h *= fit;
        } else {
            w = Math.min(w, sx > 0 ? stage.width - start.x : start.x);
            h = Math.min(h, sy > 0 ? stage.height - start.y : start.y);
        }
        return { x: sx > 0 ? start.x : start.x - w, y: sy > 0 ? start.y : start.y - h, w, h };
    };
    const findHandle = (point) => {
        if (!crop) return null;
        const entries = Object.entries(handlePoints(crop));
        for (const [name, location] of entries) {
            if (Math.hypot(point.x - location.x, point.y - location.y) <= Math.max(22, stage.width / 55)) return name;
        }
        return null;
    };

    dropzone.addEventListener("click", (event) => { if (!image && event.target !== fileInput) fileInput.click(); });
    dropzone.addEventListener("keydown", (event) => { if (!image && ["Enter", " "].includes(event.key)) { event.preventDefault(); fileInput.click(); } });
    fileInput.addEventListener("change", () => beginFile(fileInput.files?.[0]));
    ["dragenter", "dragover"].forEach((name) => dropzone.addEventListener(name, (event) => { event.preventDefault(); dropzone.classList.add("is-dragging"); }));
    ["dragleave", "drop"].forEach((name) => dropzone.addEventListener(name, (event) => { event.preventDefault(); dropzone.classList.remove("is-dragging"); }));
    dropzone.addEventListener("drop", (event) => beginFile(event.dataTransfer.files?.[0]));
    stage.addEventListener("pointerdown", (event) => {
        if (!image || busy) return;
        const point = canvasPoint(event), handle = findHandle(point);
        const inside = point.x >= crop.x && point.x <= crop.x + crop.w && point.y >= crop.y && point.y <= crop.y + crop.h;
        const mode = handle || (inside ? "move" : "draw");
        drag = { mode, point, rect: { ...crop }, anchor: point };
        if (mode === "draw") crop = { x: point.x, y: point.y, w: 1, h: 1 };
        stage.setPointerCapture(event.pointerId); event.preventDefault(); stage.classList.toggle("is-moving", mode === "move"); draw();
    });
    stage.addEventListener("pointermove", (event) => {
        if (!drag || !image) return;
        const point = canvasPoint(event);
        if (drag.mode === "move") {
            crop = { ...drag.rect, x: clamp(drag.rect.x + point.x - drag.point.x, 0, stage.width - drag.rect.w), y: clamp(drag.rect.y + point.y - drag.point.y, 0, stage.height - drag.rect.h) };
        } else if (drag.mode === "draw") crop = drawNewRect(point, drag.anchor);
        else crop = aspect === null ? resizeFree(point, drag) : resizeLocked(point, drag);
        draw();
    });
    const endDrag = () => { drag = null; stage.classList.remove("is-moving"); };
    stage.addEventListener("pointerup", endDrag); stage.addEventListener("pointercancel", endDrag); stage.addEventListener("lostpointercapture", endDrag);
    stage.addEventListener("keydown", (event) => {
        if (!crop || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        crop.x = clamp(crop.x + (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0), 0, stage.width - crop.w);
        crop.y = clamp(crop.y + (event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0), 0, stage.height - crop.h);
        draw();
    });

    root.querySelectorAll("[data-crop-aspect]").forEach((button) => button.addEventListener("click", () => {
        const value = button.dataset.cropAspect;
        aspect = value === "free" ? null : Number(value.split(":")[0]) / Number(value.split(":")[1]);
        root.querySelectorAll("[data-crop-aspect]").forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
        if (image) { crop = makeFittedCrop(); draw(); say(value === "free" ? "Freeform crop selected." : `${value} aspect ratio selected.`); }
    }));
    reset.addEventListener("click", () => { if (!image) return; crop = makeFittedCrop(); draw(); say("Crop area reset."); });
    newButton.addEventListener("click", () => {
        generation++; if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = ""; image = null; crop = null; drag = null; fileInput.value = "";
        stage.hidden = true; q("[data-crop-empty]").hidden = false; q("[data-crop-source]").hidden = true;
        dropzone.classList.add("is-empty"); dropzone.setAttribute("role", "button"); dropzone.setAttribute("tabindex", "0");
        q("[data-crop-file-dimensions]").textContent = ""; q("[data-crop-area-size]").textContent = "Upload an image"; q("[data-crop-area-ratio]").textContent = "";
        setReady(false); say("Upload an image to begin cropping.");
    });
    root.querySelectorAll("[data-crop-format]").forEach((radio) => radio.addEventListener("change", () => say(`Export format set to ${radio.value.split("/")[1].toUpperCase()}.`)));
    download.addEventListener("click", async () => {
        if (!image || !crop || busy) return;
        const x1 = clamp(Math.floor(crop.x * image.naturalWidth / stage.width), 0, image.naturalWidth - 1);
        const y1 = clamp(Math.floor(crop.y * image.naturalHeight / stage.height), 0, image.naturalHeight - 1);
        const x2 = clamp(Math.round((crop.x + crop.w) * image.naturalWidth / stage.width), x1 + 1, image.naturalWidth);
        const y2 = clamp(Math.round((crop.y + crop.h) * image.naturalHeight / stage.height), y1 + 1, image.naturalHeight);
        const width = x2 - x1, height = y2 - y1;
        if (width * height > MAX_EXPORT_PIXELS) { say("This crop is too large for reliable browser export (maximum 40 megapixels). Use a smaller crop area.", true); return; }
        const type = root.querySelector("[data-crop-format]:checked")?.value || "image/jpeg";
        busy = true; setReady(true); say("Preparing your cropped image…");
        const output = document.createElement("canvas"); output.width = width; output.height = height;
        try {
            const outputContext = output.getContext("2d");
            if (type === "image/jpeg") { outputContext.fillStyle = "#fff"; outputContext.fillRect(0, 0, width, height); }
            outputContext.drawImage(image, x1, y1, width, height, 0, 0, width, height);
            const blob = await new Promise((resolve, reject) => output.toBlob((result) => result ? resolve(result) : reject(new Error("Could not export this image. Try a smaller crop area.")), type, 0.92));
            const extension = type === "image/jpeg" ? "jpg" : type.split("/")[1];
            const url = URL.createObjectURL(blob), link = document.createElement("a");
            link.href = url; link.download = `${imageName}-cropped.${extension}`; document.body.append(link); link.click(); link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000); window.pixaToolAnalytics?.download();
            say(`Cropped image downloaded · ${width.toLocaleString()} × ${height.toLocaleString()} px.`);
        } catch (error) { say(error.message || "Could not export this image in your browser.", true); }
        finally { output.width = 1; output.height = 1; busy = false; setReady(Boolean(image)); }
    });
    window.addEventListener("beforeunload", () => { generation++; if (objectUrl) URL.revokeObjectURL(objectUrl); });
    document.addEventListener("pixashare:pagechange", () => {
        if (root.isConnected) return;
        generation++; if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = ""; image = null; crop = null;
    });
    setReady(false);
})();
