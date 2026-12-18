(() => {
    const root = document.querySelector("[data-sharpen-image]");
    if (!root) return;

    const q = (selector) => root.querySelector(selector);
    const fileInput = q("[data-sharpen-file]");
    const dropzone = q("[data-sharpen-dropzone]");
    const preview = q("[data-sharpen-preview]");
    const amountInput = q("[data-sharpen-amount]");
    const download = q("[data-sharpen-download]");
    const compare = q("[data-sharpen-compare]");
    const uploadNew = q("[data-sharpen-upload-new]");
    const message = q("[data-sharpen-message]");
    const MAX_EXPORT_PIXELS = 24000000;
    const PREVIEW_MAX_DIMENSION = 1200;
    let image = null;
    let file = null;
    let sourceUrl = "";
    let previewTimer = 0;
    let generation = 0;
    let busy = false;
    let showingOriginal = false;
    let previewSize = null;
    let gpuPreview = null;

    const say = (text, error = false) => {
        message.textContent = text;
        message.classList.toggle("is-error", error);
    };
    const selectedFormat = () => q("[data-sharpen-format]:checked").value;
    const strengthForAmount = () => {
        const amount = Number(amountInput.value);
        return amount <= 10 ? amount * 0.8 : 8 + (amount - 10) * (22 / 90);
    };
    const thresholdForStrength = (strength) => Math.max(0.1, 1.2 - Math.min(strength, 8) * 0.14);
    const setReady = (ready) => {
        amountInput.disabled = !ready || busy;
        root.querySelectorAll("[data-sharpen-format]").forEach((input) => { input.disabled = !ready || busy; });
        compare.disabled = !ready || busy;
        uploadNew.disabled = !ready || busy;
        download.disabled = !ready || busy;
    };
    const yieldToBrowser = () => new Promise((resolve) => window.setTimeout(resolve, 0));

    const createGpuPreview = (sourceCanvas) => {
        const canvas = document.createElement("canvas");
        canvas.width = sourceCanvas.width;
        canvas.height = sourceCanvas.height;
        const gl = canvas.getContext("webgl", { alpha: true, antialias: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
        if (!gl) return null;
        const vertexSource = `attribute vec2 a_position; varying vec2 v_uv; void main(){ gl_Position=vec4(a_position,0.0,1.0); v_uv=a_position*0.5+0.5; }`;
        const fragmentSource = `
            precision highp float;
            uniform sampler2D u_image;
            uniform vec2 u_texel;
            uniform float u_strength;
            uniform float u_threshold;
            varying vec2 v_uv;
            float lum(vec2 offset){ return dot(texture2D(u_image,v_uv+offset).rgb,vec3(0.2126,0.7152,0.0722)); }
            void main(){
                vec4 center=texture2D(u_image,v_uv);
                vec2 x=vec2(u_texel.x,0.0), y=vec2(0.0,u_texel.y);
                float blurred=(lum(-x-y)+2.0*lum(-y)+lum(x-y)+2.0*lum(-x)+4.0*lum(vec2(0.0))+2.0*lum(x)+lum(-x+y)+2.0*lum(y)+lum(x+y))/16.0;
                float detail=dot(center.rgb,vec3(0.2126,0.7152,0.0722))-blurred;
                if(abs(detail)<u_threshold) detail=0.0;
                gl_FragColor=vec4(clamp(center.rgb+vec3(detail*u_strength),0.0,1.0),center.a);
            }`;
        const compile = (type, source) => {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { gl.deleteShader(shader); return null; }
            return shader;
        };
        const vertex = compile(gl.VERTEX_SHADER, vertexSource);
        const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
        if (!vertex || !fragment) return null;
        const program = gl.createProgram();
        gl.attachShader(program, vertex);
        gl.attachShader(program, fragment);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
        gl.useProgram(program);
        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
        const position = gl.getAttribLocation(program, "a_position");
        gl.enableVertexAttribArray(position);
        gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
        gl.uniform1i(gl.getUniformLocation(program, "u_image"), 0);
        gl.uniform2f(gl.getUniformLocation(program, "u_texel"), 1 / sourceCanvas.width, 1 / sourceCanvas.height);
        const strengthLocation = gl.getUniformLocation(program, "u_strength");
        const thresholdLocation = gl.getUniformLocation(program, "u_threshold");
        gl.viewport(0, 0, canvas.width, canvas.height);
        return {
            canvas,
            render(strength, threshold) {
                gl.uniform1f(strengthLocation, strength);
                gl.uniform1f(thresholdLocation, threshold / 255);
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
                gl.flush();
            },
        };
    };

    // A luminance-only unsharp mask keeps colours natural and strengthens real edges.
    // Separable 3x3 Gaussian blur is used as the soft reference for the edge detail.
    const sharpenPixels = async (imageData, strength, threshold, token, onProgress) => {
        const { data, width, height } = imageData;
        const pixels = width * height;
        const luminance = new Uint16Array(pixels);
        const horizontal = new Uint16Array(pixels);
        const rowsPerChunk = 48;
        const readLuminance = (index) => Math.round(data[index] * 0.2126 + data[index + 1] * 0.7152 + data[index + 2] * 0.0722);
        const processRows = async (start, end, progressStart, progressSize, callback) => {
            for (let firstY = start; firstY < end; firstY += rowsPerChunk) {
                if (token !== generation) return false;
                const lastY = Math.min(end, firstY + rowsPerChunk);
                callback(firstY, lastY);
                if (onProgress) onProgress(Math.min(100, Math.round(progressStart + progressSize * lastY / height)));
                await yieldToBrowser();
            }
            return token === generation;
        };

        if (!await processRows(0, height, 0, 20, (firstY, lastY) => {
            for (let y = firstY; y < lastY; y++) {
                let pixel = y * width;
                for (let x = 0; x < width; x++, pixel++) luminance[pixel] = readLuminance(pixel * 4);
            }
        })) return false;

        if (!await processRows(0, height, 20, 25, (firstY, lastY) => {
            for (let y = firstY; y < lastY; y++) {
                const row = y * width;
                for (let x = 0; x < width; x++) {
                    const left = row + Math.max(0, x - 1);
                    const center = row + x;
                    const right = row + Math.min(width - 1, x + 1);
                    horizontal[center] = luminance[left] + 2 * luminance[center] + luminance[right];
                }
            }
        })) return false;

        return processRows(0, height, 45, 55, (firstY, lastY) => {
            for (let y = firstY; y < lastY; y++) {
                const upperRow = Math.max(0, y - 1) * width;
                const row = y * width;
                const lowerRow = Math.min(height - 1, y + 1) * width;
                let pixel = row;
                for (let x = 0; x < width; x++, pixel++) {
                    const blurred = (horizontal[upperRow + x] + 2 * horizontal[pixel] + horizontal[lowerRow + x]) / 16;
                    const edge = luminance[pixel] - blurred;
                    if (Math.abs(edge) < threshold) continue;
                    const boost = edge * strength;
                    const index = pixel * 4;
                    data[index] = data[index] + boost;
                    data[index + 1] = data[index + 1] + boost;
                    data[index + 2] = data[index + 2] + boost;
                }
            }
        });
    };

    const paintOriginal = () => {
        if (!image || !previewSize) return;
        preview.width = previewSize.width;
        preview.height = previewSize.height;
        preview.getContext("2d").drawImage(image, 0, 0, previewSize.width, previewSize.height);
        preview.hidden = false;
        q("[data-sharpen-empty]").hidden = true;
    };

    const renderPreview = async (token) => {
        if (!image || token !== generation) return;
        const scale = Math.min(1, PREVIEW_MAX_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight));
        const width = Math.max(1, Math.round(image.naturalWidth * scale));
        const height = Math.max(1, Math.round(image.naturalHeight * scale));
        previewSize = { width, height };
        if (gpuPreview) {
            const strength = strengthForAmount();
            gpuPreview.render(strength, thresholdForStrength(strength));
            if (preview.width !== width) preview.width = width;
            if (preview.height !== height) preview.height = height;
            preview.getContext("2d").drawImage(gpuPreview.canvas, 0, 0);
            preview.hidden = false;
            q("[data-sharpen-empty]").hidden = true;
            showingOriginal = false;
            compare.textContent = "Show original";
            compare.setAttribute("aria-pressed", "false");
            say(Number(amountInput.value) === 0 ? "Live preview · original image, no sharpening." : `Live sharpened preview · amount ${Number(amountInput.value).toFixed(1)}.`);
            return;
        }
        const workCanvas = document.createElement("canvas");
        workCanvas.width = width;
        workCanvas.height = height;
        const context = workCanvas.getContext("2d", { willReadFrequently: true });
        context.drawImage(image, 0, 0, width, height);
        try {
            const imageData = context.getImageData(0, 0, width, height);
            const strength = strengthForAmount();
            const threshold = thresholdForStrength(strength);
            const completed = await sharpenPixels(imageData, strength, threshold, token);
            if (!completed || token !== generation) return;
            context.putImageData(imageData, 0, 0);
            previewSize = { width, height };
            preview.width = width;
            preview.height = height;
            preview.getContext("2d").drawImage(workCanvas, 0, 0);
            preview.hidden = false;
            q("[data-sharpen-empty]").hidden = true;
            showingOriginal = false;
            compare.textContent = "Show original";
            compare.setAttribute("aria-pressed", "false");
            const amount = Number(amountInput.value).toFixed(1);
            say(Number(amountInput.value) === 0 ? "Live preview · original image, no sharpening." : `Live sharpened preview · amount ${amount}.`);
        } catch (_) {
            if (token === generation) say("Could not process the preview in this browser.", true);
        } finally {
            workCanvas.width = 1;
            workCanvas.height = 1;
        }
    };

    const schedulePreview = () => {
        if (!image || busy) return;
        showingOriginal = false;
        compare.textContent = "Show original";
        compare.setAttribute("aria-pressed", "false");
        const token = ++generation;
        window.clearTimeout(previewTimer);
        q("[data-sharpen-output]").textContent = Number(amountInput.value).toFixed(1);
        if (gpuPreview) {
            renderPreview(token);
            return;
        }
        say("Updating live preview…");
        previewTimer = window.setTimeout(() => renderPreview(token), 45);
    };

    const loadFile = (selected) => {
        if (!selected) return;
        if (!selected.type.startsWith("image/")) { say("Please choose an image file.", true); return; }
        window.clearTimeout(previewTimer);
        generation++;
        if (sourceUrl) URL.revokeObjectURL(sourceUrl);
        file = selected;
        image = null;
        previewSize = null;
        gpuPreview = null;
        showingOriginal = false;
        sourceUrl = URL.createObjectURL(selected);
        preview.hidden = true;
        q("[data-sharpen-empty]").hidden = false;
        q("[data-sharpen-source]").hidden = true;
        setReady(false);
        say("Loading your image…");
        const token = generation;
        const nextImage = new Image();
        nextImage.onload = () => {
            if (token !== generation) return;
            image = nextImage;
            q("[data-sharpen-filename]").textContent = selected.name;
            q("[data-sharpen-original]").textContent = `${image.naturalWidth.toLocaleString()} × ${image.naturalHeight.toLocaleString()} px`;
            q("[data-sharpen-source]").hidden = false;
            q("[data-sharpen-dimensions]").textContent = `${image.naturalWidth.toLocaleString()} × ${image.naturalHeight.toLocaleString()} px`;
            const scale = Math.min(1, PREVIEW_MAX_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight));
            const sourceCanvas = document.createElement("canvas");
            sourceCanvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
            sourceCanvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
            sourceCanvas.getContext("2d").drawImage(image, 0, 0, sourceCanvas.width, sourceCanvas.height);
            previewSize = { width: sourceCanvas.width, height: sourceCanvas.height };
            try { gpuPreview = createGpuPreview(sourceCanvas); } catch (_) { gpuPreview = null; }
            sourceCanvas.width = 1;
            sourceCanvas.height = 1;
            amountInput.value = "1.3";
            q("[data-sharpen-output]").textContent = "1.3";
            setReady(true);
            renderPreview(token);
        };
        nextImage.onerror = () => {
            if (token !== generation) return;
            URL.revokeObjectURL(sourceUrl);
            sourceUrl = "";
            file = null;
            image = null;
            setReady(false);
            say("This image could not be opened by your browser.", true);
        };
        nextImage.src = sourceUrl;
    };

    fileInput.addEventListener("change", () => loadFile(fileInput.files[0]));
    uploadNew.addEventListener("click", () => { fileInput.value = ""; fileInput.click(); });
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
    amountInput.addEventListener("input", schedulePreview);
    compare.addEventListener("click", () => {
        if (!image || !previewSize || busy) return;
        showingOriginal = !showingOriginal;
        compare.textContent = showingOriginal ? "Show sharpened" : "Show original";
        compare.setAttribute("aria-pressed", String(showingOriginal));
        if (showingOriginal) {
            paintOriginal();
            say("Showing original image for comparison.");
        } else {
            schedulePreview();
        }
    });
    root.querySelectorAll("[data-sharpen-format]").forEach((input) => input.addEventListener("change", () => {
        say(`Export format set to ${input.value.split("/")[1].toUpperCase()}.`);
    }));

    download.addEventListener("click", async () => {
        if (!image || !file || busy) return;
        if (image.naturalWidth * image.naturalHeight > MAX_EXPORT_PIXELS) {
            say("This image is too large for reliable browser export (maximum 24 megapixels).", true);
            return;
        }
        window.clearTimeout(previewTimer);
        const token = ++generation;
        busy = true;
        setReady(true);
        say("Sharpening full-size image…");
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        try {
            const context = canvas.getContext("2d", { willReadFrequently: true });
            if (selectedFormat() === "image/jpeg") {
                context.fillStyle = "#fff";
                context.fillRect(0, 0, canvas.width, canvas.height);
            }
            context.drawImage(image, 0, 0);
            const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
            const strength = strengthForAmount();
            const threshold = thresholdForStrength(strength);
            const completed = await sharpenPixels(imageData, strength, threshold, token, (progress) => say(`Sharpening full-size image… ${progress}%`));
            if (!completed || token !== generation) return;
            context.putImageData(imageData, 0, 0);
            const type = selectedFormat();
            const blob = await new Promise((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Could not export this image. Try another format.")), type, 0.92));
            if (token !== generation) return;
            const extension = type === "image/jpeg" ? "jpg" : type.split("/")[1];
            const stem = file.name.replace(/\.[^.]+$/u, "").replace(/[^\p{L}\p{N}_-]+/gu, "-") || "image";
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `${stem}-sharpened.${extension}`;
            document.body.append(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            window.pixaToolAnalytics?.download();
            say(`Downloaded with sharpen amount ${Number(amountInput.value).toFixed(1)}.`);
        } catch (error) {
            if (token === generation) say(error.message || "Could not sharpen this image in your browser.", true);
        } finally {
            canvas.width = 1;
            canvas.height = 1;
            if (token === generation) {
                busy = false;
                setReady(Boolean(image));
            }
        }
    });

    window.addEventListener("beforeunload", () => {
        window.clearTimeout(previewTimer);
        generation++;
        if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    });
    document.addEventListener("pixashare:pagechange", () => {
        if (root.isConnected) return;
        window.clearTimeout(previewTimer);
        generation++;
        if (sourceUrl) URL.revokeObjectURL(sourceUrl);
        sourceUrl = "";
        image = null;
        file = null;
    });
    setReady(false);
})();
