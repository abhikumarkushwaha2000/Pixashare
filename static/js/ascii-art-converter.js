(() => {
    const root = document.querySelector("[data-ascii-tool]");
    if (!root) return;

    const input = root.querySelector("[data-ascii-input]");
    const dropzone = root.querySelector("[data-ascii-dropzone]");
    const prompt = root.querySelector("[data-ascii-prompt]");
    const sourcePreview = root.querySelector("[data-ascii-source-preview]");
    const dimensions = root.querySelector("[data-ascii-dimensions]");
    const fileName = root.querySelector("[data-ascii-file-name]");
    const newButton = root.querySelector("[data-ascii-new]");
    const widthControl = root.querySelector("[data-ascii-width]");
    const widthValue = root.querySelector("[data-ascii-width-value]");
    const charsetControl = root.querySelector("[data-ascii-set]");
    const colorControl = root.querySelector("[data-ascii-color]");
    const invertControl = root.querySelector("[data-ascii-invert]");
    const resultCard = root.querySelector("[data-ascii-result-card]");
    const output = root.querySelector("[data-ascii-output]");
    const summary = root.querySelector("[data-ascii-summary]");
    const status = root.querySelector("[data-ascii-status]");
    const copyButton = root.querySelector("[data-ascii-copy]");
    const downloadButton = root.querySelector("[data-ascii-download]");
    const characterSets = {
        classic: " .,:;irsXA253hMHGS#9B&@",
        blocks: " ░▒▓█",
        simple: " .:-=+*#%@",
    };

    let image = null;
    let objectUrl = "";
    let plainArt = "";
    let ansiArt = "";
    let colorHtml = false;
    let renderFrame = 0;

    function setStatus(message, error = false) {
        status.textContent = message;
        status.dataset.state = error ? "error" : "";
    }

    function releaseImage() {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = "";
        image = null;
    }

    function reset() {
        releaseImage();
        input.value = "";
        sourcePreview.removeAttribute("src");
        sourcePreview.hidden = true;
        prompt.hidden = false;
        dropzone.classList.remove("has-image");
        dimensions.hidden = true;
        fileName.textContent = "No image selected";
        newButton.hidden = true;
        resultCard.hidden = true;
        plainArt = "";
        ansiArt = "";
        setStatus("Choose an image to create your ASCII art.");
    }

    function renderArt() {
        if (!image) return;
        cancelAnimationFrame(renderFrame);
        renderFrame = requestAnimationFrame(() => {
            const columns = Number(widthControl.value);
            const rows = Math.max(1, Math.min(160, Math.round(columns * image.naturalHeight / image.naturalWidth * 0.54)));
            const canvas = document.createElement("canvas");
            canvas.width = columns;
            canvas.height = rows;
            const context = canvas.getContext("2d", {willReadFrequently: true});
            if (!context) {
                setStatus("This browser could not prepare the image for conversion.", true);
                return;
            }
            context.drawImage(image, 0, 0, columns, rows);
            const pixels = context.getImageData(0, 0, columns, rows).data;
            const charset = characterSets[charsetControl.value] || characterSets.classic;
            const useColor = colorControl.value === "ansi";
            const plainLines = [];
            const ansiLines = [];
            const fragment = document.createDocumentFragment();

            for (let y = 0; y < rows; y += 1) {
                let line = "";
                const htmlLine = document.createElement("span");
                for (let x = 0; x < columns; x += 1) {
                    const pixel = (y * columns + x) * 4;
                    const red = pixels[pixel];
                    const green = pixels[pixel + 1];
                    const blue = pixels[pixel + 2];
                    let luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
                    if (invertControl.checked) luminance = 1 - luminance;
                    const charIndex = Math.min(charset.length - 1, Math.floor((1 - luminance) * charset.length));
                    const character = charset[charIndex];
                    line += character;
                    if (useColor) {
                        ansiLines.push(`\u001b[38;2;${red};${green};${blue}m${character}\u001b[0m`);
                        const span = document.createElement("span");
                        span.style.color = `rgb(${red} ${green} ${blue})`;
                        span.textContent = character;
                        htmlLine.append(span);
                    }
                }
                plainLines.push(line);
                if (useColor) {
                    fragment.append(htmlLine);
                    if (y < rows - 1) fragment.append(document.createTextNode("\n"));
                    ansiLines.push("\n");
                }
            }
            plainArt = plainLines.join("\n");
            ansiArt = useColor ? ansiLines.join("") : plainArt;
            colorHtml = useColor;
            if (useColor) output.replaceChildren(fragment);
            else output.textContent = plainArt;
            widthValue.textContent = `${columns} columns`;
            summary.textContent = `${columns} columns × ${rows} rows · ${useColor ? "ANSI true colour" : "plain text"}`;
            downloadButton.textContent = useColor ? "Download .ans" : "Download .txt";
            resultCard.hidden = false;
            setStatus("Art updated. Copy it or download the text file.");
        });
    }

    function loadFile(file) {
        if (!file) return;
        if (!file.type.startsWith("image/")) {
            setStatus("Choose a valid image file.", true);
            return;
        }
        if (file.size > 20 * 1024 * 1024) {
            setStatus("This image is over 20 MB. Choose a smaller file.", true);
            return;
        }
        releaseImage();
        const url = URL.createObjectURL(file);
        const nextImage = new Image();
        nextImage.onload = () => {
            image = nextImage;
            objectUrl = url;
            sourcePreview.src = url;
            sourcePreview.hidden = false;
            prompt.hidden = true;
            dropzone.classList.add("has-image");
            dimensions.textContent = `${image.naturalWidth} × ${image.naturalHeight}px`;
            dimensions.hidden = false;
            fileName.textContent = file.name;
            newButton.hidden = true;
            setStatus("Image ready. Adjust the settings to shape your art.");
            renderArt();
        };
        nextImage.onerror = () => {
            URL.revokeObjectURL(url);
            setStatus("This image could not be opened by the browser.", true);
        };
        nextImage.src = url;
    }

    input.addEventListener("change", () => loadFile(input.files?.[0]));
    newButton.addEventListener("click", reset);
    [widthControl, charsetControl, colorControl, invertControl].forEach((control) => control.addEventListener("input", renderArt));
    widthControl.addEventListener("input", () => { widthValue.textContent = `${widthControl.value} columns`; });
    ["dragenter", "dragover"].forEach((eventName) => dropzone.addEventListener(eventName, (event) => {
        event.preventDefault();
        dropzone.classList.add("is-dragging");
    }));
    ["dragleave", "drop"].forEach((eventName) => dropzone.addEventListener(eventName, (event) => {
        event.preventDefault();
        dropzone.classList.remove("is-dragging");
    }));
    dropzone.addEventListener("drop", (event) => loadFile(event.dataTransfer?.files?.[0]));

    copyButton.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText(colorHtml ? ansiArt : plainArt);
            setStatus(colorHtml ? "ANSI colour art copied." : "ASCII art copied.");
        } catch {
            setStatus("Clipboard access is unavailable here. You can still download the art.", true);
        }
    });
    downloadButton.addEventListener("click", () => {
        const content = colorHtml ? ansiArt : plainArt;
        const blob = new Blob([content], {type: "text/plain;charset=utf-8"});
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = colorHtml ? "pixashare-ascii-art.ans" : "pixashare-ascii-art.txt";
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    window.addEventListener("pagehide", releaseImage);
})();
