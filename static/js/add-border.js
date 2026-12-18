(() => {
    const root = document.querySelector("[data-add-border]");
    if (!root) return;
    const q = (selector) => root.querySelector(selector);
    const dropzone = q("[data-border-dropzone]"), input = q("[data-border-file]"), canvas = q("[data-border-preview]"), ctx = canvas.getContext("2d");
    const empty = q("[data-border-empty]"), instructions = q("[data-border-instructions]"), dimensions = q("[data-border-dimensions]"), source = q("[data-border-source]"), filename = q("[data-border-filename]"), original = q("[data-border-original]"), message = q("[data-border-message]");
    const widthInput = q('[data-border-control="width"]'), colorInput = q('[data-border-control="color"]'), color2Input = q('[data-border-control="color2"]'), gradientWrap = q("[data-border-gradient-wrap]"), download = q("[data-border-download]"), resetButton = q("[data-border-reset]"), uploadNew = q("[data-border-new]");
    const controls = [...root.querySelectorAll("button, input[type=color], input[type=range], input[type=radio]")];
    const defaults = { width: 24, color: "#ffffff", color2: "#c8f45b", style: "solid", shape: "square", format: "image/png" };
    let image = null, objectUrl = "", imageName = "image", busy = false, frame = 0;
    const state = { ...defaults };
    const say = (text, error = false) => { message.textContent = text; message.classList.toggle("is-error", error); };
    const setReady = (ready) => {
        controls.forEach((control) => { control.disabled = !ready || busy; });
        download.disabled = !ready || busy;
        resetButton.disabled = !ready || busy;
        uploadNew.disabled = !ready || busy;
        dropzone.classList.toggle("is-empty", !ready);
        dropzone.setAttribute("aria-label", ready ? "Image preview with border" : "Choose an image to add a border");
        if (ready) { dropzone.removeAttribute("role"); dropzone.removeAttribute("tabindex"); }
        else { dropzone.setAttribute("role", "button"); dropzone.setAttribute("tabindex", "0"); }
    };
    const roundRect = (context, x, y, w, h, radius) => {
        const r = Math.max(0, Math.min(radius, Math.min(w, h) / 2));
        context.beginPath(); context.moveTo(x + r, y); context.arcTo(x + w, y, x + w, y + h, r); context.arcTo(x + w, y + h, x, y + h, r); context.arcTo(x, y + h, x, y, r); context.arcTo(x, y, x + w, y, r); context.closePath();
    };
    const dimensionsFor = (border) => {
        if (state.shape === "circle") { const side = Math.max(image.naturalWidth, image.naturalHeight) + border * 2; return { width: side, height: side }; }
        return { width: image.naturalWidth + border * 2, height: image.naturalHeight + border * 2 };
    };
    const paint = (target, scale, border, background = "") => {
        const context = target.getContext("2d"), { width, height } = dimensionsFor(border), b = border * scale;
        target.width = Math.max(1, Math.round(width * scale)); target.height = Math.max(1, Math.round(height * scale));
        context.clearRect(0, 0, target.width, target.height);
        if (background) { context.fillStyle = background; context.fillRect(0, 0, target.width, target.height); }
        if (state.shape === "circle") {
            const side = target.width, inset = b, radius = side / 2;
            if (state.style !== "dashed") {
                if (state.style === "gradient") { const gradient = context.createLinearGradient(0, 0, side, side); gradient.addColorStop(0, state.color); gradient.addColorStop(1, state.color2); context.fillStyle = gradient; }
                else context.fillStyle = state.color;
                context.beginPath(); context.arc(radius, radius, radius, 0, Math.PI * 2); context.fill();
            }
            context.save(); context.beginPath(); context.arc(radius, radius, Math.max(0, radius - inset), 0, Math.PI * 2); context.clip();
            const size = side - inset * 2, cropSize = Math.min(image.naturalWidth, image.naturalHeight), sx = (image.naturalWidth - cropSize) / 2, sy = (image.naturalHeight - cropSize) / 2;
            context.drawImage(image, sx, sy, cropSize, cropSize, inset, inset, size, size); context.restore();
            if (state.style === "dashed") { context.save(); context.setLineDash([Math.max(5, b * .8), Math.max(4, b * .42)]); context.lineWidth = Math.max(1, b * 1.55); context.strokeStyle = state.color; context.beginPath(); context.arc(radius, radius, Math.max(0, radius - context.lineWidth / 2), 0, Math.PI * 2); context.stroke(); context.restore(); }
            if (state.style === "double" && b > 1) { context.save(); context.lineWidth = Math.max(1, b * .12); context.strokeStyle = state.color; context.beginPath(); context.arc(radius, radius, radius - context.lineWidth / 2, 0, Math.PI * 2); context.stroke(); context.beginPath(); context.arc(radius, radius, Math.max(0, radius - b * .7), 0, Math.PI * 2); context.stroke(); context.restore(); }
            return;
        }
        const radius = state.shape === "rounded" ? Math.min(30 * scale, Math.min(target.width, target.height) * .12) : 0;
        if (b > 0 && state.style !== "dashed") {
            if (state.style === "gradient") { const gradient = context.createLinearGradient(0, 0, target.width, target.height); gradient.addColorStop(0, state.color); gradient.addColorStop(1, state.color2); context.fillStyle = gradient; }
            else context.fillStyle = state.color;
            if (radius) roundRect(context, 0, 0, target.width, target.height, radius); else context.beginPath(), context.rect(0, 0, target.width, target.height);
            context.fill();
        }
        const innerW = Math.max(1, target.width - b * 2), innerH = Math.max(1, target.height - b * 2), innerRadius = Math.max(0, radius - b * .45);
        if (radius) { roundRect(context, b, b, innerW, innerH, innerRadius); context.save(); context.clip(); context.drawImage(image, b, b, innerW, innerH); context.restore(); }
        else context.drawImage(image, b, b, innerW, innerH);
        if (b > 0 && state.style === "dashed") { context.save(); context.setLineDash([Math.max(5, b * .8), Math.max(4, b * .42)]); context.lineWidth = Math.max(1, b * 1.5); context.strokeStyle = state.color; if (radius) roundRect(context, context.lineWidth / 2, context.lineWidth / 2, target.width - context.lineWidth, target.height - context.lineWidth, radius); else context.strokeRect(context.lineWidth / 2, context.lineWidth / 2, target.width - context.lineWidth, target.height - context.lineWidth); context.stroke(); context.restore(); }
        if (b > 1 && state.style === "double") { context.save(); context.lineWidth = Math.max(1, b * .12); context.strokeStyle = state.color; context.strokeRect(context.lineWidth / 2, context.lineWidth / 2, target.width - context.lineWidth, target.height - context.lineWidth); const offset = b * .72; context.strokeRect(offset, offset, Math.max(0, target.width - offset * 2), Math.max(0, target.height - offset * 2)); context.restore(); }
    };
    const render = () => {
        frame = 0; if (!image) return;
        const { width, height } = dimensionsFor(Number(state.width));
        const scale = Math.min(1, 1500 / Math.max(width, height));
        paint(canvas, scale, Number(state.width));
        dimensions.textContent = `${width.toLocaleString()} × ${height.toLocaleString()} px`;
        instructions.textContent = `${state.style.toUpperCase()} · ${state.shape.toUpperCase()} BORDER`;
    };
    const scheduleRender = () => { if (!frame) frame = requestAnimationFrame(render); };
    const loadFile = (file) => {
        if (!file || !file.type.startsWith("image/")) { say("Choose a valid image file.", true); return; }
    if (file.size > 25 * 1024 * 1024) { say("This image is larger than 25 MB. Choose a smaller file.", true); return; }
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = URL.createObjectURL(file); const next = new Image(); next.decoding = "async";
        next.onload = () => {
            if (next.naturalWidth * next.naturalHeight > 40_000_000) { URL.revokeObjectURL(objectUrl); objectUrl = ""; say("This image is larger than 40 megapixels. Choose a smaller image.", true); return; }
            image = next; imageName = file.name.replace(/\.[^.]+$/, "") || "image"; empty.hidden = true; canvas.hidden = false; source.hidden = false; filename.textContent = file.name; original.textContent = `${image.naturalWidth.toLocaleString()} × ${image.naturalHeight.toLocaleString()} px`; setReady(true); say("Adjust the border; preview updates live."); render();
        };
        next.onerror = () => { URL.revokeObjectURL(objectUrl); objectUrl = ""; say("This image could not be opened. Try another file.", true); };
        next.src = objectUrl;
    };
    dropzone.addEventListener("click", (event) => { if (!image && event.target !== input) input.click(); });
    dropzone.addEventListener("keydown", (event) => { if (!image && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); input.click(); } });
    input.addEventListener("change", () => { loadFile(input.files && input.files[0]); input.value = ""; });
    ["dragenter", "dragover"].forEach((type) => dropzone.addEventListener(type, (event) => { event.preventDefault(); dropzone.classList.add("is-dragging"); }));
    ["dragleave", "drop"].forEach((type) => dropzone.addEventListener(type, (event) => { event.preventDefault(); dropzone.classList.remove("is-dragging"); }));
    dropzone.addEventListener("drop", (event) => loadFile(event.dataTransfer.files && event.dataTransfer.files[0]));
    widthInput.addEventListener("input", () => { state.width = Number(widthInput.value); q('[data-border-output="width"]').textContent = `${state.width} px`; scheduleRender(); });
    root.querySelectorAll("[data-border-style]").forEach((button) => button.addEventListener("click", () => { state.style = button.dataset.borderStyle; root.querySelectorAll("[data-border-style]").forEach((item) => item.setAttribute("aria-pressed", String(item === button))); gradientWrap.hidden = state.style !== "gradient"; scheduleRender(); }));
    root.querySelectorAll("[data-border-shape]").forEach((button) => button.addEventListener("click", () => { state.shape = button.dataset.borderShape; root.querySelectorAll("[data-border-shape]").forEach((item) => item.setAttribute("aria-pressed", String(item === button))); scheduleRender(); }));
    root.querySelectorAll("[data-border-swatch]").forEach((button) => button.addEventListener("click", () => { state.color = button.dataset.borderSwatch; colorInput.value = state.color; root.querySelectorAll("[data-border-swatch]").forEach((item) => item.classList.toggle("is-selected", item === button)); scheduleRender(); }));
    colorInput.addEventListener("input", () => { state.color = colorInput.value; root.querySelectorAll("[data-border-swatch]").forEach((item) => item.classList.remove("is-selected")); scheduleRender(); });
    color2Input.addEventListener("input", () => { state.color2 = color2Input.value; q('[data-border-output="color2"]').textContent = state.color2.toUpperCase(); scheduleRender(); });
    root.querySelectorAll("[data-border-format]").forEach((radio) => radio.addEventListener("change", () => { if (radio.checked) state.format = radio.value; }));
    resetButton.addEventListener("click", () => {
        Object.assign(state, defaults); widthInput.value = state.width; colorInput.value = state.color; color2Input.value = state.color2; q('[data-border-output="width"]').textContent = `${state.width} px`; q('[data-border-output="color2"]').textContent = state.color2.toUpperCase();
        root.querySelectorAll("[data-border-style]").forEach((item) => item.setAttribute("aria-pressed", String(item.dataset.borderStyle === state.style)));
        root.querySelectorAll("[data-border-shape]").forEach((item) => item.setAttribute("aria-pressed", String(item.dataset.borderShape === state.shape)));
        root.querySelectorAll("[data-border-swatch]").forEach((item) => item.classList.toggle("is-selected", item.dataset.borderSwatch === state.color));
        root.querySelector('[data-border-format][value="image/png"]').checked = true; gradientWrap.hidden = true; say("Border settings reset."); scheduleRender();
    });
    uploadNew.addEventListener("click", () => { if (objectUrl) URL.revokeObjectURL(objectUrl); objectUrl = ""; image = null; canvas.hidden = true; source.hidden = true; empty.hidden = false; dimensions.textContent = ""; input.value = ""; setReady(false); say("Choose another image to get started."); });
    download.addEventListener("click", async () => {
        if (!image || busy) return;
        busy = true; setReady(true); say("Preparing your image…");
        try {
            const border = Number(state.width), { width, height } = dimensionsFor(border);
            if (width * height > 40_000_000) throw new Error("The bordered image would be too large to export. Reduce the border width or choose a smaller image.");
            const output = document.createElement("canvas");
            paint(output, 1, border, state.format === "image/jpeg" ? "#fff" : "");
            const blob = await new Promise((resolve, reject) => output.toBlob((result) => result ? resolve(result) : reject(new Error("This browser could not export the image. Try PNG instead.")), state.format, .94));
            const actualType = blob.type || state.format, extension = actualType === "image/jpeg" ? "jpg" : actualType === "image/webp" ? "webp" : "png", url = URL.createObjectURL(blob), link = document.createElement("a");
            link.href = url; link.download = `${imageName}-border.${extension}`; document.body.append(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1200); window.pixaToolAnalytics?.download();
            say(actualType === state.format ? "Image downloaded." : "This browser exported PNG instead of the selected format.");
        } catch (error) { say(error.message || "Could not export this image. Try again.", true); }
        finally { busy = false; setReady(true); }
    });
    setReady(false);
    window.addEventListener("pagehide", () => { if (objectUrl) URL.revokeObjectURL(objectUrl); });
})();
