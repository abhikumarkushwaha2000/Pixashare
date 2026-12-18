(() => {
    const root = document.querySelector("[data-exif-remover]");
    if (!root) return;
    const q = (selector) => root.querySelector(selector);
    const input = q("[data-er-input]"), dropzone = q("[data-er-dropzone]"), preview = q("[data-er-preview]");
    const format = q("[data-er-format]"), removeButton = q("[data-er-remove]"), downloadButton = q("[data-er-download]");
    let sourceFile = null, sourceUrl = "", cleanBlob = null, cleanName = "", operation = 0;

    const sizeText = (bytes) => {
        if (bytes < 1024) return `${bytes} B`;
        const units = ["KB", "MB", "GB"]; let size = bytes / 1024, unit = 0;
        while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit++; }
        return `${size.toFixed(size >= 10 ? 0 : 1)} ${units[unit]}`;
    };
    const setStatus = (message, kind = "") => {
        const status = q("[data-er-status]"); status.textContent = message;
        status.classList.toggle("is-error", kind === "error"); status.classList.toggle("is-success", kind === "success");
    };
    const ascii = (bytes, start, count) => String.fromCharCode(...bytes.subarray(start, start + count));
    function scanMetadata(bytes, mime) {
        const found = new Set();
        if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
            let at = 2;
            while (at + 4 <= bytes.length) {
                if (bytes[at] !== 0xff) { at++; continue; }
                while (bytes[at] === 0xff) at++;
                const marker = bytes[at++];
                if (marker === 0xda || marker === 0xd9) break;
                if (marker >= 0xd0 && marker <= 0xd7) continue;
                if (at + 2 > bytes.length) break;
                const length = (bytes[at] << 8) | bytes[at + 1];
                if (length < 2 || at + length > bytes.length) break;
                const data = at + 2;
                if (marker === 0xe1) {
                    if (ascii(bytes, data, 6) === "Exif\0\0") found.add("EXIF");
                    else if (ascii(bytes, data, 29).startsWith("http://ns.adobe.com/xap/1.0/")) found.add("XMP");
                } else if (marker === 0xed) found.add("IPTC");
                else if (marker === 0xfe) found.add("comment");
                at += length;
            }
        } else if (bytes.length >= 8 && ascii(bytes, 1, 3) === "PNG") {
            let at = 8;
            while (at + 12 <= bytes.length) {
                const length = new DataView(bytes.buffer, bytes.byteOffset + at, 4).getUint32(0, false);
                const type = ascii(bytes, at + 4, 4);
                if (length + 12 > bytes.length - at) break;
                if (type === "eXIf") found.add("EXIF");
                else if (["tEXt", "zTXt", "iTXt"].includes(type)) found.add("text metadata");
                else if (type === "tIME") found.add("timestamp");
                at += length + 12;
            }
        } else if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
            let at = 12;
            while (at + 8 <= bytes.length) {
                const type = ascii(bytes, at, 4);
                const length = new DataView(bytes.buffer, bytes.byteOffset + at + 4, 4).getUint32(0, true);
                if (length > bytes.length - at - 8) break;
                if (type === "EXIF") found.add("EXIF");
                else if (type === "XMP ") found.add("XMP");
                at += 8 + length + (length & 1);
            }
        } else if (mime === "image/tiff" || ascii(bytes, 0, 2) === "II" || ascii(bytes, 0, 2) === "MM") {
            found.add("TIFF metadata");
        }
        return [...found];
    }
    function updateFormatWarning() {
        const selected = format.value === "same" ? sourceFile?.type : format.value;
        const warning = q("[data-er-format-warning]");
        const transparentSource = sourceFile?.type === "image/png" || sourceFile?.type === "image/webp";
        if (selected === "image/jpeg" && transparentSource) {
            warning.textContent = "JPG cannot keep transparency. Transparent areas will be filled with white.";
            warning.hidden = false;
        } else warning.hidden = true;
    }
    function renderDetails(file, width, height, markers) {
        const rows = [
            ["File", file.name], ["Format", file.type.replace("image/", "").toUpperCase()],
            ["Dimensions", `${width} × ${height} px`], ["Size", sizeText(file.size)],
            ["Embedded metadata", markers.length ? `${markers.length} type${markers.length === 1 ? "" : "s"}: ${markers.join(", ")}` : "No common privacy metadata markers found"],
        ];
        q("[data-er-details]").replaceChildren(...rows.map(([label, value]) => {
            const row = document.createElement("div"), term = document.createElement("dt"), detail = document.createElement("dd");
            term.textContent = label; detail.textContent = value; row.append(term, detail); return row;
        }));
        q("[data-er-details]").hidden = false;
    }
    function resetCleanState() {
        cleanBlob = null; cleanName = ""; downloadButton.hidden = true;
        q("[data-er-new]").hidden = true; removeButton.hidden = false; removeButton.disabled = !sourceFile;
    }
    async function loadPhoto(file) {
        if (!file) return;
        const id = ++operation;
        const supported = ["image/jpeg", "image/png", "image/webp"].includes(file.type);
        if (!supported) { setStatus("Choose a JPG, PNG or WebP image that your browser can open.", "error"); return; }
    if (file.size > 25 * 1024 * 1024) { setStatus("This photo is larger than 25 MB. Choose a smaller image.", "error"); return; }
        sourceFile = file; resetCleanState();
        if (sourceUrl) URL.revokeObjectURL(sourceUrl);
        sourceUrl = URL.createObjectURL(file);
        preview.hidden = true; q("[data-er-prompt]").hidden = true;
        q("[data-er-loading]").hidden = false; q("[data-er-caption]").hidden = true;
        q("[data-er-size]").hidden = true; q("[data-er-details]").hidden = true;
        format.disabled = true; removeButton.disabled = true;
        setStatus("Checking embedded metadata locally…");
        try {
            const [bytes, dimensions] = await Promise.all([
                file.slice(0, Math.min(file.size, 8 * 1024 * 1024)).arrayBuffer(),
                new Promise((resolve, reject) => {
                    const image = new Image();
                    image.onload = () => resolve([image.naturalWidth, image.naturalHeight]);
                    image.onerror = () => reject(new Error("This image could not be previewed by the browser."));
                    image.src = sourceUrl;
                }),
            ]);
            if (id !== operation) return;
            const [width, height] = dimensions, markers = scanMetadata(new Uint8Array(bytes), file.type);
            preview.src = sourceUrl; preview.alt = `Preview of ${file.name}`; preview.hidden = false;
            q("[data-er-loading]").hidden = true;
            q("[data-er-size]").textContent = sizeText(file.size); q("[data-er-size]").hidden = false;
            q("[data-er-name]").textContent = file.name; q("[data-er-dimensions]").textContent = `${width} × ${height} px`;
            q("[data-er-caption]").hidden = false;
            renderDetails(file, width, height, markers);
            format.disabled = false; removeButton.disabled = false; updateFormatWarning();
            setStatus(markers.length ? `Found embedded ${markers.join(", ")} data. Remove it before sharing if you want a cleaner copy.` : "No common EXIF, XMP or IPTC markers were detected. You can still export a fresh metadata-clean copy.");
        } catch (error) {
            if (id !== operation) return;
            q("[data-er-loading]").hidden = true; q("[data-er-prompt]").hidden = false;
            setStatus(error?.message || "Could not read this image. Try a JPG, PNG or WebP file.", "error");
            sourceFile = null; removeButton.disabled = true; format.disabled = true;
        }
    }
    async function removeMetadata() {
        if (!sourceFile || removeButton.disabled) return;
        const id = ++operation;
        removeButton.disabled = true; format.disabled = true; q("[data-er-new]").hidden = true;
        const oldText = removeButton.textContent; removeButton.textContent = "Cleaning photo…";
        setStatus("Rebuilding the image without embedded privacy metadata. Large photos may take a moment…");
        try {
            const image = new Image(); image.src = sourceUrl;
            if (image.decode) await image.decode();
            else await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; });
            if (id !== operation) return;
            const width = image.naturalWidth, height = image.naturalHeight;
            if (!width || !height) throw new Error("Could not read this image's dimensions.");
            const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
            const context = canvas.getContext("2d", { alpha: true });
            if (!context) throw new Error("This browser could not prepare the clean image.");
            const outputType = format.value === "same" ? sourceFile.type : format.value;
            if (outputType === "image/jpeg") { context.fillStyle = "#ffffff"; context.fillRect(0, 0, width, height); }
            context.drawImage(image, 0, 0, width, height);
            const quality = outputType === "image/png" ? undefined : 0.94;
            cleanBlob = await new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The browser could not export this format.")), outputType, quality));
            canvas.width = 0; canvas.height = 0;
            if (cleanBlob.type !== outputType) throw new Error("This browser cannot export that format. Choose another output format.");
            const check = new Uint8Array(await cleanBlob.slice(0, Math.min(cleanBlob.size, 8 * 1024 * 1024)).arrayBuffer());
            if (scanMetadata(check, cleanBlob.type).length) throw new Error("Could not verify that embedded metadata was removed. Your original photo is unchanged.");
            const base = sourceFile.name.replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]+/g, "-") || "photo";
            const extension = outputType === "image/png" ? ".png" : outputType === "image/webp" ? ".webp" : ".jpg";
            cleanName = `${base}-clean${extension}`;
            const cleanUrl = URL.createObjectURL(cleanBlob), oldUrl = sourceUrl;
            sourceUrl = cleanUrl; preview.src = cleanUrl; preview.hidden = false; URL.revokeObjectURL(oldUrl);
            q("[data-er-name]").textContent = cleanName;
            q("[data-er-size]").textContent = sizeText(cleanBlob.size);
            q("[data-er-dimensions]").textContent = `${width} × ${height} px`;
            q("[data-er-details]").replaceChildren(...[["File", cleanName], ["Format", outputType.replace("image/", "").toUpperCase()], ["Dimensions", `${width} × ${height} px`], ["Size", sizeText(cleanBlob.size)], ["Embedded metadata", "Removed and checked"]].map(([label, value]) => {
                const row = document.createElement("div"), term = document.createElement("dt"), detail = document.createElement("dd");
                term.textContent = label; detail.textContent = value; row.append(term, detail); return row;
            }));
            downloadButton.hidden = false; q("[data-er-new]").hidden = false; removeButton.hidden = true;
            setStatus("Metadata removed from the clean copy. Download it below when ready; your original file was not changed.", "success");
        } catch (error) {
            cleanBlob = null;
            setStatus(error?.message || "Could not remove metadata from this image.", "error");
        } finally {
            removeButton.textContent = oldText;
            if (sourceFile && !cleanBlob) { removeButton.disabled = false; format.disabled = false; updateFormatWarning(); }
        }
    }
    function downloadCleanPhoto() {
        if (!cleanBlob || !cleanName) return;
        const href = URL.createObjectURL(cleanBlob), link = document.createElement("a");
        link.href = href; link.download = cleanName; link.click();
        window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    }
    input.addEventListener("change", () => { const file = input.files?.[0]; loadPhoto(file); input.value = ""; });
    format.addEventListener("change", updateFormatWarning);
    removeButton.addEventListener("click", removeMetadata);
    downloadButton.addEventListener("click", downloadCleanPhoto);
    q("[data-er-new]").addEventListener("click", () => input.click());
    ["dragenter", "dragover"].forEach((type) => dropzone.addEventListener(type, (event) => { event.preventDefault(); dropzone.classList.add("is-dragging"); }));
    ["dragleave", "drop"].forEach((type) => dropzone.addEventListener(type, (event) => { event.preventDefault(); dropzone.classList.remove("is-dragging"); }));
    dropzone.addEventListener("drop", (event) => loadPhoto(event.dataTransfer?.files?.[0]));
    window.addEventListener("beforeunload", () => { if (sourceUrl) URL.revokeObjectURL(sourceUrl); });
})();
