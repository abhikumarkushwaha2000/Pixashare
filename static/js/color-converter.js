(() => {
    const root = document.querySelector("[data-color-tool]");
    if (!root) return;
    const q = (selector) => root.querySelector(selector);
    const hexPattern = /^#?(?:[\da-f]{3}|[\da-f]{6})$/i;
    const normalizeHex = (value) => {
        const text = String(value || "").trim();
        if (!hexPattern.test(text)) return null;
        let hex = text.replace(/^#/, "");
        if (hex.length === 3) hex = [...hex].map((part) => part + part).join("");
        return `#${hex.toLowerCase()}`;
    };
    const fromHex = (hex) => {
        const normalized = normalizeHex(hex);
        if (!normalized) return null;
        const value = normalized.slice(1);
        return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
    };
    const toHex = ([r, g, b]) => `#${[r, g, b].map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0")).join("")}`;
    const toHsl = ([r, g, b]) => {
        r /= 255; g /= 255; b /= 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
        let h = 0, s = 0;
        const l = (max + min) / 2;
        if (delta) {
            s = delta / (1 - Math.abs(2 * l - 1));
            if (max === r) h = ((g - b) / delta) % 6;
            else if (max === g) h = (b - r) / delta + 2;
            else h = (r - g) / delta + 4;
            h = (h * 60 + 360) % 360;
        }
        return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
    };
    const formatColor = (rgb, format = "hex") => {
        const hex = toHex(rgb);
        if (format === "rgb") return `rgb(${rgb.map(Math.round).join(", ")})`;
        if (format === "hsl") { const [h, s, l] = toHsl(rgb); return `hsl(${h}, ${s}%, ${l}%)`; }
        return hex;
    };
    const copy = async (value, button) => {
        try {
            await navigator.clipboard.writeText(value);
            if (button) { const old = button.textContent; button.textContent = "Copied"; window.setTimeout(() => { button.textContent = old; }, 1000); }
        } catch (_) {
            const field = document.createElement("textarea"); field.value = value; field.style.position = "fixed"; field.style.opacity = "0"; document.body.append(field); field.select(); document.execCommand("copy"); field.remove();
            if (button) { const old = button.textContent; button.textContent = "Copied"; window.setTimeout(() => { button.textContent = old; }, 1000); }
        }
    };

    // Image picker and picked-color history
    const imageInput = q("[data-color-image]"), canvas = q("[data-picker-canvas]"), ctx = canvas.getContext("2d", { willReadFrequently: true });
    const picked = [];
    let loadedImage = false;
    const setPicked = (hex) => {
        const rgb = fromHex(hex);
        q("[data-picked-swatch]").style.background = hex;
        q("[data-picked-hex]").textContent = hex.toUpperCase();
        q("[data-picked-rgb]").textContent = `rgb(${rgb.join(", ")})`;
        if (!picked.includes(hex)) picked.unshift(hex);
        picked.splice(12);
        q("[data-picked-list]").replaceChildren(...picked.map((color) => {
            const chip = document.createElement("button"); chip.type = "button"; chip.className = "picked-swatch"; chip.style.background = color; chip.title = `${color.toUpperCase()} · click to select`; chip.setAttribute("aria-label", `Select ${color}`); chip.addEventListener("click", () => setSharedColor(color)); return chip;
        }));
    };
    let imageLoadId = 0;
    const loadImage = async (file) => {
        if (!file) return;
        if (!file.type.startsWith("image/")) {
            q("[data-picker-error]").textContent = "Please choose a supported image file.";
            q("[data-picker-error]").hidden = false;
            return;
        }
        const loadId = ++imageLoadId;
        loadedImage = false;
        canvas.hidden = true;
        q("[data-image-dimensions]").hidden = true;
        q("[data-image-source]").hidden = true;
        q("[data-picker-error]").hidden = true;
        q("[data-picker-empty]").hidden = true;
        q("[data-picker-loading]").hidden = false;
        lastPalette = [];
        q("[data-palette-results]").textContent = "Preparing the image…";
        q("[data-export-palette]").disabled = true;
        try {
            let image;
            if (typeof createImageBitmap === "function") {
                image = await createImageBitmap(file);
            } else {
                image = await new Promise((resolve, reject) => {
                    const url = URL.createObjectURL(file), fallback = new Image();
                    fallback.onload = () => { URL.revokeObjectURL(url); resolve(fallback); };
                    fallback.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Image could not be decoded.")); };
                    fallback.src = url;
                });
            }
            if (loadId !== imageLoadId) { image.close?.(); return; }
            const originalWidth = image.width || image.naturalWidth;
            const originalHeight = image.height || image.naturalHeight;
            const scale = Math.min(1, 1400 / originalWidth, 1000 / originalHeight);
            canvas.width = Math.max(1, Math.round(originalWidth * scale));
            canvas.height = Math.max(1, Math.round(originalHeight * scale));
            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
            image.close?.();
            canvas.hidden = false;
            q("[data-picker-loading]").hidden = true;
            loadedImage = true;
            q("[data-image-dimensions]").textContent = `${originalWidth} × ${originalHeight}`;
            q("[data-image-dimensions]").hidden = false;
            q("[data-source-name]").textContent = file.name;
            q("[data-image-source]").hidden = false;
            q("[data-palette-results]").textContent = "Image ready. Extract its palette when you’re ready.";
        } catch (_) {
            if (loadId !== imageLoadId) return;
            q("[data-picker-loading]").hidden = true;
            q("[data-picker-empty]").hidden = false;
            q("[data-picker-error]").textContent = "This image could not be opened. Try another image.";
            q("[data-picker-error]").hidden = false;
        }
    };
    imageInput.addEventListener("change", () => { const file = imageInput.files?.[0]; loadImage(file); imageInput.value = ""; });
    const pickerWrap = q("[data-picker-wrap]");
    ["dragenter", "dragover"].forEach((name) => pickerWrap.addEventListener(name, (event) => { event.preventDefault(); pickerWrap.classList.add("is-dragging"); }));
    ["dragleave", "drop"].forEach((name) => pickerWrap.addEventListener(name, (event) => { event.preventDefault(); pickerWrap.classList.remove("is-dragging"); }));
    pickerWrap.addEventListener("drop", (event) => loadImage(event.dataTransfer?.files?.[0]));
    canvas.addEventListener("click", (event) => {
        if (!loadedImage) return;
        event.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const x = Math.min(canvas.width - 1, Math.max(0, Math.floor((event.clientX - rect.left) * canvas.width / rect.width)));
        const y = Math.min(canvas.height - 1, Math.max(0, Math.floor((event.clientY - rect.top) * canvas.height / rect.height)));
        const [r, g, b] = ctx.getImageData(x, y, 1, 1).data; setSharedColor(toHex([r, g, b]));
    });
    q("[data-copy-picked]").addEventListener("click", (event) => copy(q("[data-picked-hex]").textContent, event.currentTarget));
    q("[data-copy-picked-rgb]").addEventListener("click", (event) => copy(q("[data-picked-rgb]").textContent, event.currentTarget));
    q("[data-clear-picked]").addEventListener("click", () => { picked.length = 0; q("[data-picked-list]").replaceChildren(); });

    // Dominant-color palette: sample a bounded grid and group pixels into RGB bins.
    let lastPalette = [];
    const paletteCount = q("[data-palette-count]"), paletteFormat = q("[data-palette-format]");
    const renderPalette = () => {
        const format = paletteFormat.value, output = q("[data-palette-results]");
        output.replaceChildren(...lastPalette.map((hex) => {
            const rgb = fromHex(hex), item = document.createElement("div"); item.className = "palette-chip";
            const swatch = document.createElement("div"); swatch.className = "palette-chip-color"; swatch.style.background = hex;
            const button = document.createElement("button"); button.type = "button"; button.textContent = formatColor(rgb, format); button.title = "Copy color value"; button.addEventListener("click", () => copy(button.textContent, button));
            item.append(swatch, button); return item;
        }));
    };
    q("[data-extract-palette]").addEventListener("click", () => {
        if (!loadedImage) { q("[data-palette-results]").textContent = "Select or drop one image in the shared image area above."; return; }
        const bins = new Map(), step = Math.max(1, Math.floor(Math.sqrt(canvas.width * canvas.height / 10000)));
        const { data: pixels } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        for (let y = 0; y < canvas.height; y += step) for (let x = 0; x < canvas.width; x += step) {
            const index = (y * canvas.width + x) * 4, r = pixels[index], g = pixels[index + 1], b = pixels[index + 2], a = pixels[index + 3]; if (a < 120) continue;
            const key = `${r >> 3},${g >> 3},${b >> 3}`;
            const bin = bins.get(key) || { count: 0, r: 0, g: 0, b: 0 }; bin.count++; bin.r += r; bin.g += g; bin.b += b; bins.set(key, bin);
        }
        const count = Math.max(3, Math.min(16, Number(paletteCount.value) || 8)); paletteCount.value = count;
        lastPalette = [...bins.values()].sort((a, b) => b.count - a.count).slice(0, count).map((bin) => toHex([bin.r / bin.count, bin.g / bin.count, bin.b / bin.count]));
        renderPalette(); q("[data-export-palette]").disabled = lastPalette.length === 0;
    });
    paletteFormat.addEventListener("change", () => { if (lastPalette.length) renderPalette(); });
    q("[data-export-palette]").addEventListener("click", () => {
        if (!lastPalette.length) return;
        const lines = lastPalette.map((hex) => `${hex.toUpperCase()}\t${formatColor(fromHex(hex), "rgb")}\t${formatColor(fromHex(hex), "hsl")}`);
        const blob = new Blob([["HEX\tRGB\tHSL", ...lines].join("\n")], { type: "text/plain" }), link = document.createElement("a");
        link.href = URL.createObjectURL(blob); link.download = "pixashare-color-palette.txt"; link.click(); URL.revokeObjectURL(link.href);
    });

    // Bidirectional converter
    const hexInput = q("[data-hex-input]"), rgbInputs = ["r", "g", "b"].map((key) => q(`[data-rgb-input="${key}"]`)), picker = q("[data-converter-picker]");
    const renderConverter = (rgb) => {
        const hex = toHex(rgb), [h, s, l] = toHsl(rgb);
        q("[data-converter-swatch]").style.background = hex; q("[data-value-hex]").textContent = hex.toUpperCase();
        q("[data-value-rgb]").textContent = `rgb(${rgb.join(", ")})`; q("[data-value-hsl]").textContent = `hsl(${h}, ${s}%, ${l}%)`;
        q("[data-value-css]").textContent = `color: ${hex};`; picker.value = hex; q("[data-converter-error]").textContent = "";
    };
    const updateHexInput = (allowShort = false) => {
        const text = hexInput.value.trim(), digits = text.replace(/^#/, "");
        if (digits.length === 6) {
            const rgb = fromHex(text);
            if (rgb) { setSharedColor(toHex(rgb)); return; }
        }
        if (allowShort && digits.length === 3) {
            const rgb = fromHex(text);
            if (rgb) { setSharedColor(toHex(rgb)); return; }
        }
        q("[data-converter-error]").textContent = digits.length > 6 ? "Use a 3- or 6-digit HEX color." : "";
    };
    hexInput.addEventListener("input", () => updateHexInput(false));
    hexInput.addEventListener("change", () => updateHexInput(true));
    const updateRgbInput = () => {
        if (rgbInputs.some((field) => field.value === "" || Number(field.value) < 0 || Number(field.value) > 255)) { q("[data-converter-error]").textContent = "RGB values must be between 0 and 255."; return; }
        const rgb = rgbInputs.map((field) => Number(field.value)); setSharedColor(toHex(rgb));
    };
    rgbInputs.forEach((input) => { input.addEventListener("input", updateRgbInput); input.addEventListener("change", updateRgbInput); });
    picker.addEventListener("input", () => setSharedColor(picker.value));
    picker.addEventListener("change", () => setSharedColor(picker.value));
    root.querySelectorAll("[data-copy-value]").forEach((button) => button.addEventListener("click", () => copy(q(`[data-value-${button.dataset.copyValue}]`).textContent, button)));

    // WCAG contrast checker
    const contrast = { fg: "#ffffff", bg: "#7c6af5" };
    const luminance = (hex) => fromHex(hex).map((value) => { const c = value / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }).reduce((total, channel, index) => total + channel * [.2126, .7152, .0722][index], 0);
    const refreshContrast = () => {
        const l1 = luminance(contrast.fg), l2 = luminance(contrast.bg), ratio = (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05);
        q("[data-contrast-ratio]").textContent = `${ratio.toFixed(2)}:1`;
        const preview = q("[data-contrast-preview]"); preview.style.color = contrast.fg; preview.style.background = contrast.bg;
        [["aa-normal", 4.5], ["aa-large", 3], ["aaa-normal", 7], ["aaa-large", 4.5]].forEach(([key, threshold]) => {
            const badge = q(`[data-contrast-check="${key}"]`), pass = ratio >= threshold; badge.textContent = pass ? "✓ Pass" : "✕ Fail"; badge.className = pass ? "pass" : "fail";
        });
    };
    const setSharedColor = (value) => {
        const hex = normalizeHex(value); if (!hex) return;
        const rgb = fromHex(hex);
        setPicked(hex);
        hexInput.value = hex;
        rgbInputs.forEach((field, index) => { field.value = rgb[index]; });
        renderConverter(rgb);
        contrast.bg = hex;
        q('[data-contrast-picker="bg"]').value = hex;
        q('[data-contrast-hex="bg"]').value = hex;
        refreshContrast();
    };
    ["fg", "bg"].forEach((key) => {
        const colorPicker = q(`[data-contrast-picker="${key}"]`), textInput = q(`[data-contrast-hex="${key}"]`);
        const updateColorInput = () => {
            const value = colorPicker.value; textInput.value = value;
            if (key === "bg") setSharedColor(value); else { contrast.fg = value; refreshContrast(); }
        };
        colorPicker.addEventListener("input", updateColorInput);
        colorPicker.addEventListener("change", updateColorInput);
        const updateContrastHex = () => {
            const normalized = normalizeHex(textInput.value); if (!normalized) return;
            colorPicker.value = normalized;
            if (key === "bg") setSharedColor(normalized); else { contrast.fg = normalized; refreshContrast(); }
        };
        textInput.addEventListener("input", updateContrastHex);
        textInput.addEventListener("change", updateContrastHex);
    });
    root.querySelectorAll("[data-preset]").forEach((button) => button.addEventListener("click", () => {
        const [fg, bg] = button.dataset.preset.split("|"); contrast.fg = fg;
        q('[data-contrast-picker="fg"]').value = fg; q('[data-contrast-hex="fg"]').value = fg;
        setSharedColor(bg);
    }));
    refreshContrast();
})();
