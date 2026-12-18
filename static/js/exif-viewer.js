(() => {
    const root = document.querySelector("[data-exif-tool]");
    if (!root) return;
    const q = (selector) => root.querySelector(selector);
    const input = q("[data-exif-file]"), dropzone = q("[data-exif-dropzone]"), preview = q("[data-exif-preview]");
    let previewUrl = "", loadId = 0, currentMetadata = null, currentFile = null, cleanBlob = null, cleanName = "";

    const formatBytes = (bytes) => {
        if (bytes < 1024) return `${bytes} B`;
        const units = ["KB", "MB", "GB"]; let size = bytes / 1024, unit = 0;
        while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit++; }
        return `${size.toFixed(size >= 10 ? 0 : 1)} ${units[unit]}`;
    };
    const textValue = (value) => {
        if (Array.isArray(value)) return value.map((part) => typeof part === "number" ? Number(part.toFixed(4)) : part).join(", ");
        if (typeof value === "number") return Number(value.toFixed(4)).toString();
        return String(value ?? "").trim();
    };
    const ratio = (view, at) => {
        const numerator = view.getUint32(at, littleEndian), denominator = view.getUint32(at + 4, littleEndian);
        return denominator ? numerator / denominator : 0;
    };
    let littleEndian = true;
    const TIFF_TAGS = {
        0x0100: ["Image width", "Image"], 0x0101: ["Image height", "Image"], 0x010e: ["Image description", "Image"],
        0x010f: ["Camera make", "Camera"], 0x0110: ["Camera model", "Camera"], 0x0112: ["Orientation", "Image"],
        0x0131: ["Software", "Image"], 0x0132: ["Date modified", "Capture"], 0x013b: ["Artist", "Image"],
        0x8298: ["Copyright", "Image"], 0x9000: ["EXIF version", "Image"], 0x9003: ["Date taken", "Capture"],
        0x9004: ["Date digitized", "Capture"], 0x9290: ["Date subsecond", "Capture"], 0x9291: ["Capture subsecond", "Capture"],
        0x829a: ["Exposure time", "Capture"], 0x829d: ["Aperture (f-number)", "Capture"], 0x8827: ["ISO speed", "Capture"],
        0x9201: ["Shutter speed (APEX)", "Capture"], 0x9202: ["Aperture (APEX)", "Capture"], 0x9204: ["Exposure bias", "Capture"],
        0x9203: ["Brightness", "Capture"], 0x9205: ["Maximum aperture", "Capture"], 0x9206: ["Subject distance", "Capture"],
        0x9207: ["Metering mode", "Capture"], 0x9208: ["Light source", "Capture"], 0x9209: ["Flash", "Capture"], 0x920a: ["Focal length", "Capture"],
        0x9101: ["Components configuration", "Image"], 0x9102: ["Compressed bits per pixel", "Image"], 0x927c: ["Maker note", "Other EXIF"],
        0x9286: ["User comment", "Other EXIF"], 0x9292: ["Subsecond digitized", "Capture"], 0xa20b: ["Flash energy", "Capture"],
        0xa20c: ["Spatial frequency response", "Other EXIF"], 0xa20e: ["Focal plane X resolution", "Image"],
        0xa20f: ["Focal plane Y resolution", "Image"], 0xa210: ["Focal plane resolution unit", "Image"],
        0xa214: ["Subject location", "Image"], 0xa215: ["Exposure index", "Capture"], 0xa217: ["Sensing method", "Image"],
        0xa301: ["Scene type", "Image"], 0xa302: ["Exposure mode", "Capture"], 0xa401: ["Custom rendered", "Image"],
        0xa402: ["Exposure program", "Capture"], 0xa403: ["White balance", "Capture"], 0xa404: ["Digital zoom ratio", "Capture"],
        0xa406: ["Scene capture type", "Capture"], 0xa407: ["Gain control", "Capture"], 0xa408: ["Contrast", "Capture"],
        0xa409: ["Saturation", "Capture"], 0xa40a: ["Sharpness", "Capture"], 0xa40c: ["Subject distance range", "Capture"],
        0xa420: ["Image identifier", "Image"], 0xa430: ["Owner name", "Camera"], 0xa431: ["Camera serial number", "Camera"],
        0xa432: ["Lens specification", "Camera"], 0xa433: ["Lens make", "Camera"],
        0xa000: ["FlashPix version", "Image"], 0xa001: ["Color space", "Image"], 0xa002: ["Image width", "Image"],
        0xa003: ["Image height", "Image"], 0xa405: ["35mm focal length", "Capture"], 0xa420: ["Image identifier", "Image"],
        0xa434: ["Lens model", "Camera"],
    };

    function readTiff(bytes, start) {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        if (start + 8 > view.byteLength) return null;
        const order = String.fromCharCode(view.getUint8(start), view.getUint8(start + 1));
        if (order !== "II" && order !== "MM") return null;
        littleEndian = order === "II";
        if (view.getUint16(start + 2, littleEndian) !== 42) return null;
        const decoder = new TextDecoder("utf-8", { fatal: false });
        const readIfd = (offset) => {
            const result = new Map(), at = start + offset;
            if (at < start || at + 2 > view.byteLength) return result;
            const count = Math.min(view.getUint16(at, littleEndian), 1024);
            for (let i = 0; i < count; i++) {
                const entry = at + 2 + i * 12;
                if (entry + 12 > view.byteLength) break;
                const tag = view.getUint16(entry, littleEndian), type = view.getUint16(entry + 2, littleEndian), amount = view.getUint32(entry + 4, littleEndian);
        const sizes = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
                const size = sizes[type];
                if (!size || amount > 100000) continue;
                const byteCount = size * amount, dataAt = byteCount <= 4 ? entry + 8 : start + view.getUint32(entry + 8, littleEndian);
                if (dataAt < start || dataAt + byteCount > view.byteLength) continue;
                let value;
                if (type === 2) {
                    const raw = new Uint8Array(view.buffer, view.byteOffset + dataAt, byteCount);
                    value = decoder.decode(raw).replace(/\0+$/g, "").trim();
                } else {
                    const values = [];
                    for (let n = 0; n < amount; n++) {
                        const position = dataAt + n * size;
                        if (type === 1 || type === 7) values.push(view.getUint8(position));
                        else if (type === 3) values.push(view.getUint16(position, littleEndian));
                        else if (type === 4) values.push(view.getUint32(position, littleEndian));
                        else if (type === 5) values.push(ratio(view, position));
                        else if (type === 8) values.push(view.getInt16(position, littleEndian));
                        else if (type === 9) values.push(view.getInt32(position, littleEndian));
                        else if (type === 10) { const den = view.getInt32(position + 4, littleEndian); values.push(den ? view.getInt32(position, littleEndian) / den : 0); }
                        else if (type === 11) values.push(view.getFloat32(position, littleEndian));
                        else if (type === 12) values.push(view.getFloat64(position, littleEndian));
                    }
                    value = values.length === 1 ? values[0] : values;
                }
                result.set(tag, value);
            }
            return result;
        };
        try {
            const firstOffset = view.getUint32(start + 4, littleEndian), imageIfd = readIfd(firstOffset);
            const exifOffset = imageIfd.get(0x8769), gpsOffset = imageIfd.get(0x8825);
            const exif = typeof exifOffset === "number" ? readIfd(exifOffset) : new Map();
            const interopOffset = exif.get(0xa005), firstCount = Math.min(view.getUint16(start + firstOffset, littleEndian), 1024);
            const nextIfdAt = start + firstOffset + 2 + firstCount * 12;
            const thumbnailOffset = nextIfdAt + 4 <= view.byteLength ? view.getUint32(nextIfdAt, littleEndian) : 0;
            return {
                image: imageIfd, exif, gps: typeof gpsOffset === "number" ? readIfd(gpsOffset) : new Map(),
                interop: typeof interopOffset === "number" ? readIfd(interopOffset) : new Map(),
                thumbnail: thumbnailOffset ? readIfd(thumbnailOffset) : new Map(),
            };
        } catch (_) { return null; }
    }

    function locateExif(bytes, fileType) {
        if (bytes.length >= 8 && bytes[0] === 0xff && bytes[1] === 0xd8) {
            let at = 2;
            while (at + 4 < bytes.length) {
                if (bytes[at] !== 0xff) { at++; continue; }
                while (bytes[at] === 0xff) at++;
                const marker = bytes[at++];
                if (marker === 0xd9 || marker === 0xda) break;
                if (marker >= 0xd0 && marker <= 0xd7) continue;
                const length = (bytes[at] << 8) | bytes[at + 1];
                if (length < 2 || at + length > bytes.length) break;
                const dataAt = at + 2;
                if (marker === 0xe1 && bytes[dataAt] === 0x45 && bytes[dataAt + 1] === 0x78 && bytes[dataAt + 2] === 0x69 && bytes[dataAt + 3] === 0x66) return readTiff(bytes, dataAt + 6);
                at += length;
            }
            return null;
        }
        if (bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP") {
            let at = 12;
            while (at + 8 <= bytes.length) {
                const name = String.fromCharCode(...bytes.subarray(at, at + 4));
                const size = bytes[at + 4] | (bytes[at + 5] << 8) | (bytes[at + 6] << 16) | (bytes[at + 7] << 24);
                if (size < 0 || at + 8 + size > bytes.length) break;
                if (name === "EXIF") { let start = at + 8; if (String.fromCharCode(...bytes.subarray(start, start + 6)) === "Exif\0\0") start += 6; return readTiff(bytes, start); }
                at += 8 + size + (size & 1);
            }
            return null;
        }
        if (bytes.length >= 8 && bytes[0] === 0x89 && String.fromCharCode(...bytes.subarray(1, 4)) === "PNG") {
            let at = 8;
            while (at + 12 <= bytes.length) {
                const size = new DataView(bytes.buffer, bytes.byteOffset + at, 4).getUint32(0, false);
                const name = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
                if (size > bytes.length || at + 12 + size > bytes.length) break;
                if (name === "eXIf") return readTiff(bytes, at + 8);
                at += 12 + size;
            }
            return null;
        }
        if (fileType === "image/tiff" || (bytes[0] === 0x49 && bytes[1] === 0x49) || (bytes[0] === 0x4d && bytes[1] === 0x4d)) return readTiff(bytes, 0);
        return null;
    }

    const gpsCoordinate = (parts, ref) => {
        if (!Array.isArray(parts) || parts.length < 3) return "";
        const decimal = Number(parts[0]) + Number(parts[1]) / 60 + Number(parts[2]) / 3600;
        return `${(ref === "S" || ref === "W" ? -decimal : decimal).toFixed(6)}° ${ref || ""}`.trim();
    };
    function makeGroups(file, dimensions, parsed) {
        const groups = [{ title: "File", rows: [
            ["File name", file.name], ["Format", file.type || "Unknown"], ["File size", formatBytes(file.size)], ["Image dimensions", dimensions],
            ...(file.lastModified ? [["Last modified", new Date(file.lastModified).toLocaleString()]] : []),
        ] }];
        const camera = [], image = [], capture = [], location = [], otherExif = [];
        if (parsed) {
            for (const [tag, [label, group]] of Object.entries(TIFF_TAGS)) {
                const id = Number(tag), source = parsed.exif.has(id) ? parsed.exif : parsed.image;
                if (!source.has(id)) continue;
                let value = source.get(id);
                if (id === 0x0112) value = ({ 1: "Normal", 3: "Rotated 180°", 6: "Rotated 90° clockwise", 8: "Rotated 90° counter-clockwise" })[value] || value;
                if (id === 0x829a) value = `${textValue(value)} sec`;
                if (id === 0x829d) value = `f/${textValue(value)}`;
                if (id === 0x920a) value = `${textValue(value)} mm`;
                if ((id === 0x9000 || id === 0xa000) && Array.isArray(value)) value = String.fromCharCode(...value);
                if (id === 0x9207) value = ({ 0: "Unknown", 1: "Average", 2: "Center-weighted average", 3: "Spot", 4: "Multi-spot", 5: "Pattern", 6: "Partial", 255: "Other" })[value] || value;
                if (id === 0x9209 && typeof value === "number") value = (value & 1) ? "Flash fired" : "Flash did not fire";
                if (id === 0xa434 && typeof value === "string") value = value.trim();
                ({ Camera: camera, Image: image, Capture: capture, "Other EXIF": otherExif })[group].push([label, textValue(value)]);
            }
            const gpsLabels = { 0: "GPS version", 1: "Latitude reference", 2: "Latitude coordinates", 3: "Longitude reference", 4: "Longitude coordinates", 5: "Altitude reference", 6: "Altitude", 7: "GPS time", 8: "Satellite", 9: "GPS status", 10: "Measurement mode", 11: "Dilution of precision", 12: "Speed unit", 13: "Speed", 14: "Direction reference", 15: "Direction", 16: "Map datum", 17: "Destination latitude reference", 18: "Destination latitude", 19: "Destination longitude reference", 20: "Destination longitude", 21: "Destination bearing reference", 22: "Destination bearing", 23: "Destination distance reference", 24: "Destination distance", 27: "GPS processing method", 28: "GPS area information", 29: "GPS date", 30: "Differential correction" };
            const sources = [["Image IFD", parsed.image], ["EXIF IFD", parsed.exif], ["GPS IFD", parsed.gps], ["Interoperability IFD", parsed.interop], ["Thumbnail IFD", parsed.thumbnail]];
            for (const [ifdName, source] of sources) {
                for (const [id, raw] of source) {
                    if ([0x8769, 0x8825, 0xa005].includes(id) || Object.prototype.hasOwnProperty.call(TIFF_TAGS, id)) continue;
                    const label = ifdName === "GPS IFD" ? (gpsLabels[id] || `GPS tag 0x${id.toString(16).toUpperCase().padStart(4, "0")}`) : `${ifdName} tag 0x${id.toString(16).toUpperCase().padStart(4, "0")}`;
                    const value = textValue(Array.isArray(raw) && raw.length > 64 ? [...raw.slice(0, 64), `… (${raw.length} values)`] : raw);
                    otherExif.push([label, value.length > 1200 ? `${value.slice(0, 1200)}…` : value]);
                }
            }
            if (parsed.gps.size) {
                const gps = parsed.gps;
                const lat = gpsCoordinate(gps.get(2), gps.get(1)), lon = gpsCoordinate(gps.get(4), gps.get(3));
                if (lat) location.push(["Latitude", lat]);
                if (lon) location.push(["Longitude", lon]);
                if (gps.has(6)) location.push(["Altitude", `${textValue(gps.get(6))} m${gps.get(5) === 1 ? " below sea level" : ""}`]);
                if (gps.has(29)) location.push(["GPS date", textValue(gps.get(29))]);
            }
        }
        for (const [title, rows] of [["Camera", camera], ["Capture", capture], ["Image details", image], ["Location", location], ["Other EXIF", otherExif]]) if (rows.length) groups.push({ title, rows });
        return groups;
    }
    function renderGroups(groups) {
        const output = q("[data-summary]");
        output.replaceChildren(...groups.map(({ title, rows }) => {
            const section = document.createElement("section"); section.className = "exif-group";
            const heading = document.createElement("h3"); heading.textContent = title;
            const list = document.createElement("dl");
            for (const [label, value] of rows) {
                const row = document.createElement("div"), term = document.createElement("dt"), detail = document.createElement("dd");
                term.textContent = label; detail.textContent = value; row.append(term, detail); list.append(row);
            }
            section.append(heading, list); return section;
        }));
        q("[data-summary-empty]").hidden = true;
        output.hidden = false;
        filterMetadata();
    }
    function filterMetadata() {
        const term = q("[data-metadata-filter]").value.trim().toLowerCase();
        const groups = [...q("[data-summary]").querySelectorAll(".exif-group")];
        const rows = groups.flatMap((group) => [...group.querySelectorAll("dl>div")]);
        rows.forEach((row) => { row.hidden = !!term && !row.textContent.toLowerCase().includes(term); });
        groups.forEach((group) => { group.hidden = !!term && !group.querySelector("dl>div:not([hidden])"); });
        q("[data-no-matches]").hidden = !term || rows.some((row) => !row.hidden);
    }
    async function copyMetadata() {
        if (!currentMetadata) return;
        const button = q("[data-copy-metadata]"), previous = button.textContent;
        try {
            await navigator.clipboard.writeText(JSON.stringify(currentMetadata, null, 2));
        } catch (_) {
            const field = document.createElement("textarea"); field.value = JSON.stringify(currentMetadata, null, 2);
            field.style.position = "fixed"; field.style.opacity = "0"; document.body.append(field); field.select();
            const copied = document.execCommand("copy"); field.remove();
            if (!copied) { q("[data-exif-message]").textContent = "Clipboard access was blocked. Use Download JSON instead."; return; }
        }
        button.textContent = "Copied"; window.setTimeout(() => { button.textContent = previous; }, 1200);
    }
    function downloadMetadata() {
        if (!currentMetadata) return;
        const blob = new Blob([JSON.stringify(currentMetadata, null, 2)], { type: "application/json" });
        const href = URL.createObjectURL(blob), link = document.createElement("a");
        const baseName = currentMetadata.file.name.replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "-") || "photo";
        link.href = href; link.download = `${baseName}-metadata.json`; link.click();
        window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    }
    async function stripMetadata() {
        if (!currentFile || cleanBlob) return;
        const button = q("[data-strip-metadata]"), originalText = button.textContent;
        button.disabled = true;
        button.textContent = "Removing…";
        q("[data-exif-message]").classList.remove("is-error");
        q("[data-exif-message]").textContent = "Creating a clean copy on this device…";
        try {
            const image = new Image();
            image.src = previewUrl;
            if (image.decode) await image.decode();
            else await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; });
            const width = image.naturalWidth, height = image.naturalHeight;
            if (!width || !height) throw new Error("Image dimensions could not be read.");
            const canvas = document.createElement("canvas");
            canvas.width = width; canvas.height = height;
            const context = canvas.getContext("2d", { alpha: currentFile.type === "image/png" || currentFile.type === "image/webp" });
            if (!context) throw new Error("This browser could not prepare a clean image.");
            context.drawImage(image, 0, 0, width, height);
            const outputType = ["image/png", "image/webp", "image/jpeg"].includes(currentFile.type) ? currentFile.type : "image/jpeg";
            cleanBlob = await new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The clean image could not be created.")), outputType, 0.96));
            canvas.width = 0; canvas.height = 0;
            if (cleanBlob.type !== outputType) throw new Error("This browser cannot export the selected image format. Try a JPG, PNG or WebP photo.");
            const outputBytes = new Uint8Array(await cleanBlob.slice(0, Math.min(cleanBlob.size, 8 * 1024 * 1024)).arrayBuffer());
            if (locateExif(outputBytes, cleanBlob.type)) throw new Error("The browser could not confirm metadata removal. The original photo is unchanged.");
            const baseName = currentFile.name.replace(/\.[^.]+$/, "") || "photo";
            const extension = cleanBlob.type === "image/png" ? ".png" : cleanBlob.type === "image/webp" ? ".webp" : ".jpg";
            cleanName = `${baseName}-clean${extension}`;
            const oldUrl = previewUrl;
            previewUrl = URL.createObjectURL(cleanBlob);
            preview.src = previewUrl;
            URL.revokeObjectURL(oldUrl);
            const dimensions = `${width} × ${height} px`;
            const fileInfo = { name: cleanName, format: cleanBlob.type, sizeBytes: cleanBlob.size, dimensions, lastModified: null };
            const groups = makeGroups({ name: cleanName, type: cleanBlob.type, size: cleanBlob.size, lastModified: 0 }, dimensions, null);
            renderGroups(groups);
            currentMetadata = { file: fileInfo, metadata: Object.fromEntries(groups.map((group) => [group.title, Object.fromEntries(group.rows)])) };
            q("[data-photo-name]").textContent = cleanName;
            q("[data-file-size]").textContent = formatBytes(cleanBlob.size);
            q("[data-exif-tag]").hidden = true;
            q("[data-strip-metadata]").hidden = true;
            q("[data-download-clean]").hidden = false;
            q("[data-exif-message]").textContent = "Metadata removed. Download the clean photo below; the original file was not changed.";
        } catch (error) {
            cleanBlob = null;
            q("[data-exif-message]").textContent = error?.message || "Could not remove metadata from this photo.";
            q("[data-exif-message]").classList.add("is-error");
        } finally {
            button.disabled = false;
            button.textContent = originalText;
        }
    }
    function downloadCleanPhoto() {
        if (!cleanBlob || !cleanName) return;
        const href = URL.createObjectURL(cleanBlob), link = document.createElement("a");
        link.href = href; link.download = cleanName; link.click();
        window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    }
    function showError(message) {
        q("[data-exif-loading]").hidden = true;
        if (preview.hidden) q("[data-exif-empty]").hidden = false;
        q("[data-exif-message]").textContent = message;
        q("[data-exif-message]").classList.add("is-error");
    }
    async function loadFile(file) {
        if (!file) return;
        const id = ++loadId;
        if (!file.type.startsWith("image/")) { showError("Choose a supported image file."); return; }
    if (file.size > 25 * 1024 * 1024) { showError("This photo is over 25 MB. Choose a smaller file."); return; }
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = URL.createObjectURL(file);
        preview.hidden = true;
        q("[data-exif-empty]").hidden = true;
        q("[data-exif-loading]").hidden = false;
        q("[data-file-size]").hidden = true;
        q("[data-photo-caption]").hidden = true;
        q("[data-exif-tag]").hidden = true;
        q("[data-summary]").hidden = true;
        q("[data-summary-empty]").hidden = false;
        q("[data-exif-actions]").hidden = true;
        currentMetadata = null;
        currentFile = file; cleanBlob = null; cleanName = "";
        q("[data-strip-metadata]").hidden = false;
        q("[data-download-clean]").hidden = true;
        q("[data-no-matches]").hidden = true;
        q("[data-metadata-filter]").value = "";
        q("[data-exif-message]").classList.remove("is-error");
        q("[data-exif-message]").textContent = "Reading photo details locally…";
        try {
            const [buffer, dimensions] = await Promise.all([
                file.slice(0, Math.min(file.size, 8 * 1024 * 1024)).arrayBuffer(),
                new Promise((resolve, reject) => {
                    const image = new Image(); image.onload = () => resolve(`${image.naturalWidth} × ${image.naturalHeight} px`);
                    image.onerror = () => reject(new Error("This browser cannot preview this image format.")); image.src = previewUrl;
                }),
            ]);
            if (id !== loadId) return;
            preview.src = previewUrl; preview.alt = `Preview of ${file.name}`; preview.hidden = false;
            q("[data-exif-loading]").hidden = true;
            q("[data-file-size]").textContent = formatBytes(file.size); q("[data-file-size]").hidden = false;
            q("[data-photo-name]").textContent = file.name; q("[data-photo-dimensions]").textContent = dimensions;
            q("[data-photo-caption]").hidden = false;
            const parsed = locateExif(new Uint8Array(buffer), file.type);
            const groups = makeGroups(file, dimensions, parsed);
            renderGroups(groups);
            currentMetadata = {
                file: { name: file.name, format: file.type || "Unknown", sizeBytes: file.size, dimensions, lastModified: file.lastModified ? new Date(file.lastModified).toISOString() : null },
                metadata: Object.fromEntries(groups.map((group) => [group.title, Object.fromEntries(group.rows)])),
            };
            q("[data-exif-actions]").hidden = false;
            const exifCount = groups.slice(1).reduce((count, group) => count + group.rows.length, 0);
            q("[data-exif-tag]").hidden = !parsed;
            q("[data-exif-message]").textContent = parsed
                ? `${exifCount} metadata field${exifCount === 1 ? "" : "s"} found. All details stay on this device.`
                : "No standard EXIF data found. Basic file details are shown above.";
        } catch (_) {
            if (id === loadId) showError("Could not read this photo. Try a browser-supported JPG, PNG or WebP image.");
        }
    }
    input.addEventListener("change", () => { const file = input.files?.[0]; loadFile(file); input.value = ""; });
    q("[data-metadata-filter]").addEventListener("input", filterMetadata);
    q("[data-copy-metadata]").addEventListener("click", copyMetadata);
    q("[data-download-metadata]").addEventListener("click", downloadMetadata);
    q("[data-strip-metadata]").addEventListener("click", stripMetadata);
    q("[data-download-clean]").addEventListener("click", downloadCleanPhoto);
    q("[data-choose-another]").addEventListener("click", () => input.click());
    ["dragenter", "dragover"].forEach((type) => dropzone.addEventListener(type, (event) => { event.preventDefault(); dropzone.classList.add("is-dragging"); }));
    ["dragleave", "drop"].forEach((type) => dropzone.addEventListener(type, (event) => { event.preventDefault(); dropzone.classList.remove("is-dragging"); }));
    dropzone.addEventListener("drop", (event) => loadFile(event.dataTransfer?.files?.[0]));
    window.addEventListener("beforeunload", () => { if (previewUrl) URL.revokeObjectURL(previewUrl); });
})();
