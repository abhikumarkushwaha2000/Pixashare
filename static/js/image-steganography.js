(() => {
    const root = document.querySelector("[data-steg-tool]");
    if (!root) return;

    const encoder = new TextEncoder();
    const decoder = new TextDecoder("utf-8", {fatal: true});
    const magic = encoder.encode("PXSSTG01");
    const maxFileSize = 20 * 1024 * 1024;
    const maxPixels = 30000000;
    const bytesPerProgressYield = 240000;

    const modeButtons = [...root.querySelectorAll("[data-steg-mode]")];
    const panels = [...root.querySelectorAll("[data-steg-panel]")];
    const payloadButtons = [...root.querySelectorAll("[data-steg-payload]")];
    const coverInput = root.querySelector("[data-steg-cover]");
    const coverDropzone = root.querySelector("[data-steg-hide-dropzone]");
    const coverPrompt = root.querySelector("[data-steg-cover-prompt]");
    const coverPreview = root.querySelector("[data-steg-cover-preview]");
    const coverName = root.querySelector("[data-steg-cover-name]");
    const hideDimensions = root.querySelector("[data-steg-hide-dimensions]");
    const capacity = root.querySelector("[data-steg-capacity]");
    const capacityValue = root.querySelector("[data-steg-capacity-value]");
    const messageField = root.querySelector("[data-steg-message-field]");
    const messageLabel = root.querySelector("[data-steg-message-label]");
    const messageInput = root.querySelector("[data-steg-message]");
    const payloadFileField = root.querySelector("[data-steg-payload-file-field]");
    const payloadInput = root.querySelector("[data-steg-payload-file]");
    const payloadName = root.querySelector("[data-steg-payload-name]");
    const encryptCheckbox = root.querySelector("[data-steg-encrypt]");
    const passphraseField = root.querySelector("[data-steg-password-field]");
    const passphraseInput = root.querySelector("[data-steg-passphrase]");
    const showPasswordButton = root.querySelector("[data-steg-show-password]");
    const hideButton = root.querySelector("[data-steg-hide-button]");
    const hideStatus = root.querySelector("[data-steg-hide-status]");
    const hideProgressWrap = root.querySelector("[data-steg-hide-progress-wrap]");
    const hideProgress = root.querySelector("[data-steg-hide-progress]");
    const hideProgressLabel = root.querySelector("[data-steg-hide-progress-label]");
    const hiddenResult = root.querySelector("[data-steg-hidden-result]");
    const hiddenPreview = root.querySelector("[data-steg-hidden-preview]");
    const hiddenDownload = root.querySelector("[data-steg-download-hidden]");
    const revealInput = root.querySelector("[data-steg-reveal-file]");
    const revealDropzone = root.querySelector("[data-steg-reveal-dropzone]");
    const revealPrompt = root.querySelector("[data-steg-reveal-prompt]");
    const revealPreview = root.querySelector("[data-steg-reveal-preview]");
    const revealName = root.querySelector("[data-steg-reveal-name]");
    const revealDimensions = root.querySelector("[data-steg-reveal-dimensions]");
    const revealPassphrase = root.querySelector("[data-steg-reveal-passphrase]");
    const showRevealPasswordButton = root.querySelector("[data-steg-show-reveal-password]");
    const revealButton = root.querySelector("[data-steg-reveal-button]");
    const revealStatus = root.querySelector("[data-steg-reveal-status]");
    const revealProgressWrap = root.querySelector("[data-steg-reveal-progress-wrap]");
    const revealProgress = root.querySelector("[data-steg-reveal-progress]");
    const revealProgressLabel = root.querySelector("[data-steg-reveal-progress-label]");
    const recovered = root.querySelector("[data-steg-recovered]");
    const recoveredTitle = root.querySelector("[data-steg-recovered-title]");
    const recoveredDetails = root.querySelector("[data-steg-recovered-details]");
    const recoveredMessage = root.querySelector("[data-steg-recovered-message]");
    const recoveredMessageLabel = root.querySelector("[data-steg-recovered-message-label]");
    const copyMessageButton = root.querySelector("[data-steg-copy-message]");
    const downloadFileButton = root.querySelector("[data-steg-download-file]");

    let payloadMode = "text";
    let coverImage = null;
    let coverImageUrl = "";
    let revealImage = null;
    let revealImageUrl = "";
    let hiddenPngUrl = "";
    let recoveredFileUrl = "";
    let locked = false;

    function status(element, text, error = false) {
        element.textContent = text;
        element.dataset.state = error ? "error" : "";
    }

    function formatBytes(size) {
        if (size < 1024) return `${size} B`;
        if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
        return `${(size / (1024 * 1024)).toFixed(2)} MB`;
    }

    function setBusy(isBusy) {
        locked = isBusy;
        hideButton.disabled = isBusy || !coverImage;
        revealButton.disabled = isBusy || !revealImage;
        root.setAttribute("aria-busy", String(isBusy));
    }

    function clearHiddenResult() {
        if (hiddenPngUrl) URL.revokeObjectURL(hiddenPngUrl);
        hiddenPngUrl = "";
        hiddenResult.hidden = true;
        hiddenPreview.removeAttribute("src");
        hiddenDownload.removeAttribute("href");
    }

    function clearRecovered() {
        if (recoveredFileUrl) URL.revokeObjectURL(recoveredFileUrl);
        recoveredFileUrl = "";
        recovered.hidden = true;
        recoveredMessage.value = "";
        recoveredMessage.hidden = true;
        recoveredMessageLabel.hidden = true;
        copyMessageButton.hidden = true;
        downloadFileButton.hidden = true;
        downloadFileButton.removeAttribute("href");
    }

    function capacityFor(image) {
        return Math.floor(image.naturalWidth * image.naturalHeight * 3 / 8);
    }

    function setProgress(wrap, progress, label, value, text) {
        wrap.hidden = false;
        progress.value = Math.min(100, Math.max(0, value));
        label.textContent = text;
    }

    function endProgress(wrap) {
        wrap.hidden = true;
    }

    function imageDataFor(image) {
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext("2d", {willReadFrequently: true});
        if (!context) throw new Error("This browser cannot read image pixels.");
        context.drawImage(image, 0, 0);
        return {canvas, context, pixels: context.getImageData(0, 0, canvas.width, canvas.height)};
    }

    function loadImage(file, onLoad, onError) {
        if (!file || !file.type.startsWith("image/")) {
            onError("Choose a valid image file.");
            return;
        }
        if (file.size > maxFileSize) {
            onError("This image is over 20 MB. Choose a smaller file.");
            return;
        }
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => {
            if (image.naturalWidth * image.naturalHeight > maxPixels) {
                URL.revokeObjectURL(url);
                onError("This image has more than 30 million pixels. Choose a smaller image to keep processing responsive.");
                return;
            }
            onLoad(image, url);
        };
        image.onerror = () => {
            URL.revokeObjectURL(url);
            onError("The browser could not open this image.");
        };
        image.src = url;
    }

    async function yieldForUi() {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }

    async function putPayloadInPixels(pixels, payload, progressCallback) {
        const channels = pixels.data;
        const totalBits = payload.length * 8;
        for (let bitIndex = 0; bitIndex < totalBits; bitIndex += 1) {
            const channelIndex = bitIndex;
            const pixelIndex = Math.floor(channelIndex / 3) * 4 + channelIndex % 3;
            const bit = (payload[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1;
            channels[pixelIndex] = (channels[pixelIndex] & 0xfe) | bit;
            if ((bitIndex + 1) % bytesPerProgressYield === 0) {
                progressCallback((bitIndex + 1) / totalBits * 100);
                await yieldForUi();
            }
        }
        progressCallback(100);
    }

    async function readPayloadFromPixels(pixels, byteLength, progressCallback) {
        const capacityBits = Math.floor(pixels.data.length / 4) * 3;
        const totalBits = byteLength * 8;
        if (totalBits > capacityBits) throw new Error("The image is too small for the recorded payload.");
        const bytes = new Uint8Array(byteLength);
        for (let bitIndex = 0; bitIndex < totalBits; bitIndex += 1) {
            const channelIndex = bitIndex;
            const pixelIndex = Math.floor(channelIndex / 3) * 4 + channelIndex % 3;
            bytes[bitIndex >>> 3] |= (pixels.data[pixelIndex] & 1) << (7 - (bitIndex & 7));
            if ((bitIndex + 1) % bytesPerProgressYield === 0) {
                progressCallback((bitIndex + 1) / totalBits * 100);
                await yieldForUi();
            }
        }
        progressCallback(100);
        return bytes;
    }

    function makeFrame(header, body) {
        const headerBytes = encoder.encode(JSON.stringify(header));
        if (headerBytes.length > 8192) throw new Error("The hidden-data header is too large.");
        const frame = new Uint8Array(magic.length + 4 + headerBytes.length + body.length);
        frame.set(magic, 0);
        new DataView(frame.buffer).setUint32(magic.length, headerBytes.length, false);
        frame.set(headerBytes, magic.length + 4);
        frame.set(body, magic.length + 4 + headerBytes.length);
        return frame;
    }

    async function deriveKey(passphrase, salt) {
        const keyMaterial = await crypto.subtle.importKey("raw", encoder.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
        return crypto.subtle.deriveKey(
            {name: "PBKDF2", salt, iterations: 210000, hash: "SHA-256"},
            keyMaterial,
            {name: "AES-GCM", length: 256},
            false,
            ["encrypt", "decrypt"],
        );
    }

    async function getHideBody() {
        let body;
        let kind;
        const header = {version: 1, encrypted: false};
        if (payloadMode === "text") {
            if (!messageInput.value.trim()) throw new Error("Enter a message to hide.");
            body = encoder.encode(messageInput.value);
            kind = "text";
        } else {
            const file = payloadInput.files?.[0];
            if (!file) throw new Error("Choose a file to hide.");
            if (file.size > maxFileSize) throw new Error("The hidden file must be 20 MB or smaller.");
            const messageBytes = encoder.encode(messageInput.value);
            const fileBytes = new Uint8Array(await file.arrayBuffer());
            body = new Uint8Array(messageBytes.length + fileBytes.length);
            body.set(messageBytes);
            body.set(fileBytes, messageBytes.length);
            kind = "bundle";
            header.messageLength = messageBytes.length;
            header.fileName = file.name;
            header.mimeType = file.type || "application/octet-stream";
        }

        header.kind = kind;
        header.bodyLength = body.length;
        if (encryptCheckbox.checked) {
            const passphrase = passphraseInput.value;
            if (!passphrase || passphrase.length < 8) throw new Error("Choose a passphrase at least 8 characters long.");
            if (!crypto.subtle) throw new Error("Encryption requires a secure browser context (HTTPS or localhost).");
            const salt = crypto.getRandomValues(new Uint8Array(16));
            const iv = crypto.getRandomValues(new Uint8Array(12));
            const key = await deriveKey(passphrase, salt);
            body = new Uint8Array(await crypto.subtle.encrypt({name: "AES-GCM", iv}, key, body));
            header.encrypted = true;
            header.bodyLength = body.length;
            header.salt = Array.from(salt);
            header.iv = Array.from(iv);
        }
        return {header, body};
    }

    function updateHideAvailability() {
        const ready = Boolean(coverImage) && !locked;
        const hasPayload = payloadMode === "text" ? Boolean(messageInput.value.trim()) : Boolean(payloadInput.files?.[0]);
        hideButton.disabled = !ready || !hasPayload;
        if (encryptCheckbox.checked && passphraseInput.value.length < 8) hideButton.disabled = true;
    }

    function chooseMode(mode) {
        modeButtons.forEach((button) => {
            const selected = button.dataset.stegMode === mode;
            button.setAttribute("aria-selected", String(selected));
            button.tabIndex = selected ? 0 : -1;
        });
        panels.forEach((panel) => { panel.hidden = panel.dataset.stegPanel !== mode; });
        if (mode === "reveal") revealInput.focus({preventScroll: true});
    }

    function choosePayload(mode) {
        payloadMode = mode;
        payloadButtons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.stegPayload === mode)));
        messageField.hidden = false;
        messageLabel.textContent = mode === "text" ? "Private message" : "Private message (optional with a file)";
        payloadFileField.hidden = mode !== "file";
        updateHideAvailability();
    }

    function handleCover(file) {
        if (locked) return;
        if (coverImageUrl) URL.revokeObjectURL(coverImageUrl);
        coverImageUrl = "";
        coverImage = null;
        coverInput.value = "";
        clearHiddenResult();
        capacity.hidden = true;
        hideDimensions.hidden = true;
        coverPreview.hidden = true;
        coverPrompt.hidden = false;
        coverName.textContent = file?.name || "No image selected";
        updateHideAvailability();
        if (!file) return;
        loadImage(file, (image, url) => {
            coverImage = image;
            coverImageUrl = url;
            coverPreview.src = url;
            coverPreview.hidden = false;
            coverPrompt.hidden = true;
            hideDimensions.textContent = `${image.naturalWidth} × ${image.naturalHeight}px`;
            hideDimensions.hidden = false;
            const available = capacityFor(image);
            capacityValue.textContent = `${formatBytes(Math.max(0, available - 512))} maximum payload`;
            capacity.hidden = false;
            status(hideStatus, "Image is ready. Add a message or file, then hide it.");
            updateHideAvailability();
        }, (message) => status(hideStatus, message, true));
    }

    function handleRevealImage(file) {
        if (locked) return;
        if (revealImageUrl) URL.revokeObjectURL(revealImageUrl);
        revealImageUrl = "";
        revealImage = null;
        revealInput.value = "";
        clearRecovered();
        revealDimensions.hidden = true;
        revealPreview.hidden = true;
        revealPrompt.hidden = false;
        revealName.textContent = file?.name || "No image selected";
        revealButton.disabled = true;
        if (!file) return;
        loadImage(file, (image, url) => {
            revealImage = image;
            revealImageUrl = url;
            revealPreview.src = url;
            revealPreview.hidden = false;
            revealPrompt.hidden = true;
            revealDimensions.textContent = `${image.naturalWidth} × ${image.naturalHeight}px`;
            revealDimensions.hidden = false;
            revealButton.disabled = false;
            status(revealStatus, "Image is ready. Check it for hidden data.");
        }, (message) => status(revealStatus, message, true));
    }

    async function hideData() {
        if (!coverImage || locked) return;
        clearHiddenResult();
        setBusy(true);
        status(hideStatus, "Preparing the data…");
        try {
            const {header, body} = await getHideBody();
            const frame = makeFrame(header, body);
            const available = capacityFor(coverImage);
            if (frame.length > available) {
                throw new Error(`This payload needs ${formatBytes(frame.length)} but the image can hold about ${formatBytes(Math.max(0, available - 512))}. Choose a larger image or a smaller file.`);
            }
            const {canvas, context, pixels} = imageDataFor(coverImage);
            status(hideStatus, `Embedding ${formatBytes(body.length)} of hidden data…`);
            await putPayloadInPixels(pixels, frame, (value) => setProgress(hideProgressWrap, hideProgress, hideProgressLabel, value, `Embedding data · ${Math.round(value)}%`));
            context.putImageData(pixels, 0, 0);
            const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
            if (!blob) throw new Error("Could not create the PNG. Try another image.");
            hiddenPngUrl = URL.createObjectURL(blob);
            hiddenPreview.src = hiddenPngUrl;
            hiddenDownload.href = hiddenPngUrl;
            hiddenDownload.download = "pixashare-hidden-data.png";
            hiddenResult.hidden = false;
            status(hideStatus, `Hidden data added. The ${coverImage.naturalWidth} × ${coverImage.naturalHeight}px PNG is ready to download.`);
        } catch (error) {
            status(hideStatus, error.message || "Could not hide this data.", true);
        } finally {
            endProgress(hideProgressWrap);
            setBusy(false);
            updateHideAvailability();
        }
    }

    function bytesToHex(bytes) {
        return bytes.map((value) => value.toString(16).padStart(2, "0")).join("");
    }

    async function readHeader(pixels) {
        const prefix = await readPayloadFromPixels(pixels, magic.length + 4, () => {});
        if (!magic.every((value, index) => prefix[index] === value)) {
            throw new Error("No supported hidden data was found. Use the original, unedited PNG.");
        }
        const headerLength = new DataView(prefix.buffer).getUint32(magic.length, false);
        const capacity = capacityFor(revealImage);
        if (!headerLength || headerLength > 8192 || headerLength + magic.length + 4 > capacity) {
            throw new Error("The hidden-data header is invalid or the image was changed.");
        }
        const headerBytes = await readPayloadFromPixels(pixels, magic.length + 4 + headerLength, () => {});
        let header;
        try {
            header = JSON.parse(decoder.decode(headerBytes.slice(magic.length + 4)));
        } catch {
            throw new Error("The hidden-data header could not be read.");
        }
        if (header.version !== 1 || !Number.isSafeInteger(header.bodyLength) || header.bodyLength < 0 || header.bodyLength + magic.length + 4 + headerLength > capacity) {
            throw new Error("The hidden-data header is invalid or incomplete.");
        }
        return {header, headerLength};
    }

    async function revealData() {
        if (!revealImage || locked) return;
        clearRecovered();
        setBusy(true);
        status(revealStatus, "Reading image pixels…");
        try {
            const {pixels} = imageDataFor(revealImage);
            const {header, headerLength} = await readHeader(pixels);
            const totalSize = magic.length + 4 + headerLength + header.bodyLength;
            const fullFrame = await readPayloadFromPixels(pixels, totalSize, (value) => setProgress(revealProgressWrap, revealProgress, revealProgressLabel, value, `Reading hidden data · ${Math.round(value)}%`));
            let body = fullFrame.slice(magic.length + 4 + headerLength);
            if (header.encrypted) {
                const passphrase = revealPassphrase.value;
                if (!passphrase) throw new Error("This payload is encrypted. Enter its passphrase and try again.");
                if (!crypto.subtle) throw new Error("Decryption requires a secure browser context (HTTPS or localhost).");
                status(revealStatus, "Decrypting with AES-GCM…");
                try {
                    const salt = new Uint8Array(header.salt);
                    const iv = new Uint8Array(header.iv);
                    const key = await deriveKey(passphrase, salt);
                    body = new Uint8Array(await crypto.subtle.decrypt({name: "AES-GCM", iv}, key, body));
                } catch {
                    throw new Error("The passphrase is incorrect, or the image data is damaged.");
                }
            }
            if (header.kind === "text") {
                recoveredTitle.textContent = "Hidden message";
                recoveredMessage.value = decoder.decode(body);
                recoveredMessage.hidden = false;
                recoveredMessageLabel.hidden = false;
                copyMessageButton.hidden = false;
                recoveredDetails.textContent = `${formatBytes(body.length)} · ${header.encrypted ? "AES-GCM encrypted" : "Not encrypted"}`;
            } else if (header.kind === "file") {
                recoveredTitle.textContent = header.fileName || "Hidden file";
                recoveredMessage.hidden = true;
                recoveredMessageLabel.hidden = true;
                copyMessageButton.hidden = true;
                recoveredDetails.textContent = `${formatBytes(body.length)} · ${header.mimeType || "Unknown file type"} · ${header.encrypted ? "AES-GCM encrypted" : "Not encrypted"}`;
                const blob = new Blob([body], {type: header.mimeType || "application/octet-stream"});
                recoveredFileUrl = URL.createObjectURL(blob);
                downloadFileButton.href = recoveredFileUrl;
                downloadFileButton.download = (header.fileName || "recovered-file").replace(/[\\/:*?"<>|]/g, "_");
                downloadFileButton.hidden = false;
            } else if (header.kind === "bundle") {
                if (!Number.isSafeInteger(header.messageLength) || header.messageLength < 0 || header.messageLength > body.length) {
                    throw new Error("The message and file data could not be read completely.");
                }
                const messageBytes = body.slice(0, header.messageLength);
                const fileBytes = body.slice(header.messageLength);
                recoveredTitle.textContent = "Message and file recovered";
                recoveredMessage.value = decoder.decode(messageBytes);
                recoveredMessage.hidden = messageBytes.length === 0;
                recoveredMessageLabel.hidden = messageBytes.length === 0;
                copyMessageButton.hidden = messageBytes.length === 0;
                recoveredDetails.textContent = `${formatBytes(messageBytes.length)} message · ${formatBytes(fileBytes.length)} file · ${header.encrypted ? "AES-GCM encrypted" : "Not encrypted"}`;
                const blob = new Blob([fileBytes], {type: header.mimeType || "application/octet-stream"});
                recoveredFileUrl = URL.createObjectURL(blob);
                downloadFileButton.href = recoveredFileUrl;
                downloadFileButton.download = (header.fileName || "recovered-file").replace(/[\\/:*?"<>|]/g, "_");
                downloadFileButton.hidden = false;
            } else {
                throw new Error("This image contains an unsupported payload type.");
            }
            recovered.hidden = false;
            status(revealStatus, "Hidden data recovered successfully.");
        } catch (error) {
            status(revealStatus, error.message || "Could not recover the hidden data.", true);
        } finally {
            endProgress(revealProgressWrap);
            setBusy(false);
        }
    }

    modeButtons.forEach((button) => button.addEventListener("click", () => chooseMode(button.dataset.stegMode)));
    payloadButtons.forEach((button) => button.addEventListener("click", () => choosePayload(button.dataset.stegPayload)));
    coverInput.addEventListener("change", () => handleCover(coverInput.files?.[0]));
    revealInput.addEventListener("change", () => handleRevealImage(revealInput.files?.[0]));
    ["input", "change"].forEach((eventName) => {
        messageInput.addEventListener(eventName, updateHideAvailability);
        payloadInput.addEventListener(eventName, () => {
            payloadName.textContent = payloadInput.files?.[0]?.name || "Any file up to the image’s available capacity";
            updateHideAvailability();
        });
        passphraseInput.addEventListener(eventName, updateHideAvailability);
    });
    encryptCheckbox.addEventListener("change", () => {
        passphraseInput.disabled = !encryptCheckbox.checked;
        showPasswordButton.disabled = !encryptCheckbox.checked;
        passphraseField.hidden = !encryptCheckbox.checked;
        if (encryptCheckbox.checked) passphraseInput.focus();
        updateHideAvailability();
    });
    showPasswordButton.addEventListener("click", () => {
        const show = passphraseInput.type === "password";
        passphraseInput.type = show ? "text" : "password";
        showPasswordButton.textContent = show ? "Hide" : "Show";
        showPasswordButton.setAttribute("aria-label", `${show ? "Hide" : "Show"} passphrase`);
        showPasswordButton.setAttribute("aria-pressed", String(show));
        passphraseInput.focus();
    });
    showRevealPasswordButton.addEventListener("click", () => {
        const show = revealPassphrase.type === "password";
        revealPassphrase.type = show ? "text" : "password";
        showRevealPasswordButton.textContent = show ? "Hide" : "Show";
        showRevealPasswordButton.setAttribute("aria-label", `${show ? "Hide" : "Show"} passphrase`);
        showRevealPasswordButton.setAttribute("aria-pressed", String(show));
        revealPassphrase.focus();
    });
    hideButton.addEventListener("click", hideData);
    revealButton.addEventListener("click", revealData);
    root.querySelector("[data-steg-hide-again]").addEventListener("click", () => {
        messageInput.value = "";
        payloadInput.value = "";
        payloadName.textContent = "Any file up to the image’s available capacity";
        clearHiddenResult();
        updateHideAvailability();
        status(hideStatus, "Choose the next item to hide.");
    });
    copyMessageButton.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText(recoveredMessage.value);
            status(revealStatus, "Hidden message copied.");
        } catch {
            status(revealStatus, "Clipboard access is unavailable here. You can select and copy the message.", true);
        }
    });

    function attachDropzone(dropzone, handler) {
        ["dragenter", "dragover"].forEach((eventName) => dropzone.addEventListener(eventName, (event) => {
            event.preventDefault();
            dropzone.classList.add("is-dragging");
        }));
        ["dragleave", "drop"].forEach((eventName) => dropzone.addEventListener(eventName, (event) => {
            event.preventDefault();
            dropzone.classList.remove("is-dragging");
        }));
        dropzone.addEventListener("drop", (event) => handler(event.dataTransfer?.files?.[0]));
    }
    attachDropzone(coverDropzone, handleCover);
    attachDropzone(revealDropzone, handleRevealImage);

    window.addEventListener("pagehide", () => {
        [coverImageUrl, revealImageUrl, hiddenPngUrl, recoveredFileUrl].forEach((url) => { if (url) URL.revokeObjectURL(url); });
    });
    updateHideAvailability();
})();
