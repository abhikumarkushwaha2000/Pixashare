(() => {
    const root = document.querySelector("[data-favicon-tool]");
    if (!root) return;

    const sizes = [16, 32, 48, 64, 96, 128, 180, 192, 256, 512];
    const input = root.querySelector("[data-fg-input]");
    const dropzone = root.querySelector("[data-fg-dropzone]");
    const prompt = root.querySelector("[data-fg-prompt]");
    const loading = root.querySelector("[data-fg-loading]");
    const sourcePreview = root.querySelector("[data-fg-source-preview]");
    const dimensions = root.querySelector("[data-fg-dimensions]");
    const caption = root.querySelector("[data-fg-caption]");
    const background = root.querySelector("[data-fg-background]");
    const customRow = root.querySelector("[data-fg-custom-row]");
    const customColor = root.querySelector("[data-fg-custom-color]");
    const rounded = root.querySelector("[data-fg-rounded]");
    const generateButton = root.querySelector("[data-fg-generate]");
    const resetButton = root.querySelector("[data-fg-reset]");
    const status = root.querySelector("[data-fg-status]");
    const results = root.querySelector("[data-fg-results]");
    const sizeGrid = root.querySelector("[data-fg-size-grid]");
    const snippet = root.querySelector("[data-fg-snippet]");
    const copyButton = root.querySelector("[data-fg-copy]");
    let image = null;
    let imageUrl = "";
    let generated = [];
    let generatedUrls = [];
    let htmlSnippet = "";
    let loadSequence = 0;

    const setStatus = (message, isError = false) => {
        status.textContent = message;
        status.dataset.state = isError ? "error" : "";
    };

    function clearGenerated() {
        generatedUrls.forEach((url) => URL.revokeObjectURL(url));
        generatedUrls = [];
        generated = [];
        sizeGrid.replaceChildren();
        results.hidden = true;
        htmlSnippet = "";
    }

    function releaseImage() {
        if (imageUrl) URL.revokeObjectURL(imageUrl);
        imageUrl = "";
        image = null;
    }

    async function loadImage(file) {
        const requestSequence = ++loadSequence;
        clearGenerated();
        if (!file || !file.type.startsWith("image/")) {
            loading.hidden = true;
            prompt.hidden = !!image;
            sourcePreview.hidden = !image;
            generateButton.disabled = !image;
            resetButton.disabled = !image;
            setStatus("Choose a supported image file.", true);
            return;
        }
    if (file.size > 25 * 1024 * 1024) {
            loading.hidden = true;
            prompt.hidden = !!image;
            sourcePreview.hidden = !image;
            generateButton.disabled = !image;
            resetButton.disabled = !image;
            setStatus("This image is over 25 MB. Choose a smaller file.", true);
            return;
        }
        releaseImage();
        prompt.hidden = true;
        sourcePreview.hidden = true;
        caption.hidden = true;
        dimensions.hidden = true;
        loading.hidden = false;
        generateButton.disabled = true;
        resetButton.disabled = true;
        setStatus("Loading your image…");
        imageUrl = URL.createObjectURL(file);
        try {
            const decodedImage = await new Promise((resolve, reject) => {
                const img = new Image();
                let timeoutId;
                const finish = (callback, value) => {
                    clearTimeout(timeoutId);
                    img.onload = null;
                    img.onerror = null;
                    callback(value);
                };
                img.decoding = "async";
                img.onload = () => finish(resolve, img);
                img.onerror = () => finish(reject, new Error("This image could not be opened. Try a JPG, PNG or WebP image."));
                timeoutId = setTimeout(() => {
                    img.src = "";
                    finish(reject, new Error("This image is taking too long to open. Try a smaller JPG, PNG or WebP file."));
                }, 15000);
                img.src = imageUrl;
            });
            if (requestSequence !== loadSequence) return;
            image = decodedImage;
            sourcePreview.src = imageUrl;
            sourcePreview.hidden = false;
            dimensions.textContent = `${image.naturalWidth} × ${image.naturalHeight} px`;
            dimensions.hidden = false;
            caption.textContent = `${file.name} · ${(file.size / 1024).toFixed(file.size > 1024 * 1024 ? 0 : 1)} KB`;
            caption.hidden = false;
            generateButton.disabled = false;
            resetButton.disabled = false;
            setStatus("Image ready. Choose your style, then generate the favicon set.");
        } catch (error) {
            if (requestSequence !== loadSequence) return;
            releaseImage();
            prompt.hidden = false;
            caption.hidden = true;
            dimensions.hidden = true;
            setStatus(error.message || "Could not open this image. Try another format.", true);
        } finally {
            if (requestSequence === loadSequence) loading.hidden = true;
        }
    }

    function selectedBackground() {
        if (background.value === "transparent") return null;
        if (background.value === "custom") return customColor.value;
        return background.value;
    }

    function renderIcon(size) {
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext("2d", { alpha: true });
        const fill = selectedBackground();
        context.save();
        if (rounded.checked) {
            const radius = size * 0.2;
            context.beginPath();
            if (typeof context.roundRect === "function") {
                context.roundRect(0, 0, size, size, radius);
            } else {
                context.moveTo(radius, 0); context.lineTo(size - radius, 0); context.quadraticCurveTo(size, 0, size, radius);
                context.lineTo(size, size - radius); context.quadraticCurveTo(size, size, size - radius, size);
                context.lineTo(radius, size); context.quadraticCurveTo(0, size, 0, size - radius);
                context.lineTo(0, radius); context.quadraticCurveTo(0, 0, radius, 0);
            }
            context.clip();
        }
        if (fill) {
            context.fillStyle = fill;
            context.fillRect(0, 0, size, size);
        }
        const sourceWidth = image.naturalWidth || image.width;
        const sourceHeight = image.naturalHeight || image.height;
        const side = Math.min(sourceWidth, sourceHeight);
        const sx = (sourceWidth - side) / 2;
        const sy = (sourceHeight - side) / 2;
        context.drawImage(image, sx, sy, side, side, 0, 0, size, size);
        context.restore();
        return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The browser could not create a PNG.")), "image/png"));
    }

    function bytesOf(blob) {
        return blob.arrayBuffer().then((buffer) => new Uint8Array(buffer));
    }

    function concatenate(chunks) {
        const result = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
        let offset = 0;
        chunks.forEach((chunk) => { result.set(chunk, offset); offset += chunk.length; });
        return result;
    }

    function makeIco(entries) {
        const header = new Uint8Array(6 + entries.length * 16);
        const view = new DataView(header.buffer);
        view.setUint16(0, 0, true);
        view.setUint16(2, 1, true);
        view.setUint16(4, entries.length, true);
        let offset = header.length;
        const imageChunks = [];
        entries.forEach((entry, index) => {
            const at = 6 + index * 16;
            const dimension = entry.size === 256 ? 0 : entry.size;
            header[at] = dimension;
            header[at + 1] = dimension;
            header[at + 2] = 0;
            header[at + 3] = 0;
            view.setUint16(at + 4, 1, true);
            view.setUint16(at + 6, 32, true);
            view.setUint32(at + 8, entry.bytes.length, true);
            view.setUint32(at + 12, offset, true);
            offset += entry.bytes.length;
            imageChunks.push(entry.bytes);
        });
        return concatenate([header, ...imageChunks]);
    }

    const crcTable = (() => {
        const table = new Uint32Array(256);
        for (let n = 0; n < 256; n += 1) {
            let c = n;
            for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
            table[n] = c >>> 0;
        }
        return table;
    })();

    function crc32(bytes) {
        let crc = 0xffffffff;
        for (let index = 0; index < bytes.length; index += 1) crc = crcTable[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
        return (crc ^ 0xffffffff) >>> 0;
    }

    function makeZip(files) {
        const encoder = new TextEncoder();
        const localParts = [];
        const centralParts = [];
        let localOffset = 0;
        files.forEach(({ name, bytes }) => {
            const nameBytes = encoder.encode(name);
            const crc = crc32(bytes);
            const local = new Uint8Array(30 + nameBytes.length);
            const lv = new DataView(local.buffer);
            lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
            lv.setUint16(8, 0, true); lv.setUint32(14, crc, true); lv.setUint32(18, bytes.length, true); lv.setUint32(22, bytes.length, true);
            lv.setUint16(26, nameBytes.length, true); lv.setUint16(28, 0, true); local.set(nameBytes, 30);
            localParts.push(local, bytes);

            const central = new Uint8Array(46 + nameBytes.length);
            const cv = new DataView(central.buffer);
            cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
            cv.setUint16(10, 0, true); cv.setUint32(16, crc, true); cv.setUint32(20, bytes.length, true); cv.setUint32(24, bytes.length, true);
            cv.setUint16(28, nameBytes.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true);
            cv.setUint32(38, 0, true); cv.setUint32(42, localOffset, true); central.set(nameBytes, 46);
            centralParts.push(central);
            localOffset += local.length + bytes.length;
        });
        const centralDirectory = concatenate(centralParts);
        const end = new Uint8Array(22);
        const ev = new DataView(end.buffer);
        ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
        ev.setUint32(12, centralDirectory.length, true); ev.setUint32(16, localOffset, true); ev.setUint16(20, 0, true);
        return new Blob([...localParts, centralDirectory, end], { type: "application/zip" });
    }

    function buildSnippet() {
        return [
            '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">',
            '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">',
            '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">',
            '<link rel="icon" href="/favicon.ico">',
            '<link rel="manifest" href="/site.webmanifest">',
        ].join("\n");
    }

    function addSizePreview(entry) {
        const item = document.createElement("div");
        item.className = "fg-size-item";
        const frame = document.createElement("span");
        frame.className = "fg-size-preview";
        const preview = document.createElement("img");
        preview.alt = `${entry.size} pixel icon preview`;
        preview.width = Math.min(64, entry.size);
        preview.height = Math.min(64, entry.size);
        const url = URL.createObjectURL(entry.blob);
        generatedUrls.push(url);
        preview.src = url;
        frame.append(preview);
        const label = document.createElement("span");
        label.className = "fg-size-label";
        label.textContent = `${entry.size} px`;
        item.append(frame, label);
        sizeGrid.append(item);
    }

    async function generate() {
        if (!image) return;
        generateButton.disabled = true;
        resetButton.disabled = true;
        clearGenerated();
        setStatus("Optimizing artwork and rendering icon sizes…");
        try {
            const originalWidth = image.naturalWidth || image.width;
            const originalHeight = image.naturalHeight || image.height;
            const longestSide = Math.max(originalWidth, originalHeight);
            if (longestSide > 1024) {
                const scale = 1024 / longestSide;
                const optimized = document.createElement("canvas");
                optimized.width = Math.max(1, Math.round(originalWidth * scale));
                optimized.height = Math.max(1, Math.round(originalHeight * scale));
                optimized.getContext("2d").drawImage(image, 0, 0, optimized.width, optimized.height);
                image = optimized;
            }
            for (const size of sizes) {
                const blob = await renderIcon(size);
                const entry = { size, blob, name: size === 180 ? "apple-touch-icon.png" : `favicon-${size}x${size}.png` };
                generated.push(entry);
                addSizePreview(entry);
            }
            const icoEntries = await Promise.all([16, 32, 48].map(async (size) => {
                const entry = generated.find((item) => item.size === size);
                return { size, bytes: await bytesOf(entry.blob) };
            }));
            const icoBytes = makeIco(icoEntries);
            const manifest = {
                name: "Website", short_name: "Website", icons: [192, 512].map((size) => ({
                    src: `/favicon-${size}x${size}.png`, sizes: `${size}x${size}`, type: "image/png",
                })), theme_color: selectedBackground() || "#ffffff", background_color: selectedBackground() || "#ffffff", display: "standalone",
            };
            htmlSnippet = buildSnippet();
            snippet.textContent = htmlSnippet;
            results.hidden = false;
            results.scrollIntoView({ behavior: "smooth", block: "nearest" });
            const files = await Promise.all(generated.map(async (entry) => ({ name: entry.name, bytes: await bytesOf(entry.blob) })));
            files.push({ name: "apple-touch-icon.png", bytes: await bytesOf(generated.find((entry) => entry.size === 180).blob) });
            files.push({ name: "favicon.ico", bytes: icoBytes });
            files.push({ name: "site.webmanifest", bytes: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) });
            files.push({ name: "favicon-snippet.html", bytes: new TextEncoder().encode(htmlSnippet) });
            const zip = makeZip(files);
            const downloadUrl = URL.createObjectURL(zip);
            const anchor = document.createElement("a");
            anchor.href = downloadUrl;
            anchor.download = "pixashare-favicon-set.zip";
            document.body.append(anchor);
            anchor.click();
            anchor.remove();
            setTimeout(() => URL.revokeObjectURL(downloadUrl), 30000);
            setStatus("Your icon set is ready and the ZIP download has started.");
        } catch (error) {
            clearGenerated();
            setStatus(error.message || "Could not generate this icon set. Try another image.", true);
        } finally {
            generateButton.disabled = !image;
            resetButton.disabled = !image;
        }
    }

    input.addEventListener("change", () => loadImage(input.files && input.files[0]));
    ["dragenter", "dragover"].forEach((eventName) => dropzone.addEventListener(eventName, (event) => {
        event.preventDefault(); dropzone.classList.add("is-dragging");
    }));
    ["dragleave", "drop"].forEach((eventName) => dropzone.addEventListener(eventName, (event) => {
        event.preventDefault(); dropzone.classList.remove("is-dragging");
    }));
    dropzone.addEventListener("drop", (event) => {
        const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
        if (file) loadImage(file);
    });
    const settingsChanged = () => {
        if (!image || !generated.length) return;
        clearGenerated();
        setStatus("Options changed. Generate the ZIP again to apply them.");
    };
    background.addEventListener("change", () => { customRow.hidden = background.value !== "custom"; settingsChanged(); });
    customColor.addEventListener("input", settingsChanged);
    rounded.addEventListener("change", settingsChanged);
    generateButton.addEventListener("click", generate);
    resetButton.addEventListener("click", () => {
        clearGenerated(); releaseImage(); input.value = ""; sourcePreview.removeAttribute("src"); sourcePreview.hidden = true;
        prompt.hidden = false; caption.hidden = true; dimensions.hidden = true; generateButton.disabled = true; resetButton.disabled = true;
        setStatus("Choose an image to prepare your favicon set.");
    });
    copyButton.addEventListener("click", async () => {
        if (!htmlSnippet) return;
        try {
            await navigator.clipboard.writeText(htmlSnippet);
            copyButton.textContent = "Copied";
            setTimeout(() => { copyButton.textContent = "Copy HTML snippet"; }, 1500);
        } catch {
            const temp = document.createElement("textarea");
            temp.value = htmlSnippet; temp.style.position = "fixed"; temp.style.opacity = "0";
            document.body.append(temp); temp.select();
            const copied = document.execCommand("copy"); temp.remove();
            copyButton.textContent = copied ? "Copied" : "Select snippet below";
            setTimeout(() => { copyButton.textContent = "Copy HTML snippet"; }, 1700);
        }
    });
})();
