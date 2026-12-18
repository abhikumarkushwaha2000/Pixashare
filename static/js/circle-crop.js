(() => {
  const root = document.querySelector("[data-circle-crop]");
  if (!root) return;
  const fileInput = root.querySelector("[data-circle-file]");
  const dropzone = root.querySelector("[data-circle-dropzone]");
  const stage = root.querySelector("[data-circle-stage]");
  const stageCtx = stage.getContext("2d");
  const preview = root.querySelector("[data-circle-preview]");
  const previewCtx = preview.getContext("2d");
  const sizeInput = root.querySelector("[data-circle-size]");
  const zoomInput = root.querySelector("[data-circle-zoom]");
  const outputInput = root.querySelector("[data-circle-output]");
  const exportButton = root.querySelector("[data-circle-export]");
  const newButton = root.querySelector("[data-circle-new]");
  const message = root.querySelector("[data-circle-message]");
  const SIZE = 1000, HEIGHT = 700;
  let image = null, objectUrl = "", imageName = "image", baseScale = 1;
  let zoom = 1, offsetX = 0, offsetY = 0, radius = 220, dragging = false, resizing = false, pointer = null;

  stage.width = SIZE; stage.height = HEIGHT;
  const center = () => ({ x: SIZE / 2, y: HEIGHT / 2 });
  const selected = (name) => root.querySelector(`[name="${name}"]:checked`)?.value;
  const outputSize = () => Number(outputInput.value);
  const bgColor = () => selected("circle-background") || "transparent";
  const canvasPoint = (event) => {
    const rect = stage.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * stage.width / rect.width, y: (event.clientY - rect.top) * stage.height / rect.height };
  };
  const imageBox = () => {
    if (!image) return null;
    const s = baseScale * zoom;
    const c = center();
    return { x: c.x + offsetX - image.naturalWidth * s / 2, y: c.y + offsetY - image.naturalHeight * s / 2, w: image.naturalWidth * s, h: image.naturalHeight * s, scale: s };
  };
  function paintBackground(ctx, size, mode) {
    if (mode === "transparent") return;
    if (mode === "gradient") {
      const gradient = ctx.createLinearGradient(0, 0, size, size);
      gradient.addColorStop(0, "#b4f75e"); gradient.addColorStop(.5, "#7468f4"); gradient.addColorStop(1, "#f19bb1");
      ctx.fillStyle = gradient;
    } else ctx.fillStyle = mode;
    ctx.fillRect(0, 0, size, size);
  }
  function drawCrop(ctx, size, mode) {
    paintBackground(ctx, size, mode);
    if (!image) return;
    const c = center(), b = imageBox(), scale = b.scale;
    const cropLeft = (c.x - radius - b.x) / scale;
    const cropTop = (c.y - radius - b.y) / scale;
    const cropSize = 2 * radius / scale;
    const srcL = Math.max(0, cropLeft), srcT = Math.max(0, cropTop);
    const srcR = Math.min(image.naturalWidth, cropLeft + cropSize), srcB = Math.min(image.naturalHeight, cropTop + cropSize);
    if (srcR <= srcL || srcB <= srcT) return;
    const factor = size / cropSize;
    const dx = (srcL - cropLeft) * factor, dy = (srcT - cropTop) * factor;
    ctx.save(); ctx.beginPath(); ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(image, srcL, srcT, srcR - srcL, srcB - srcT, dx, dy, (srcR - srcL) * factor, (srcB - srcT) * factor);
    ctx.restore();
  }
  function draw() {
    if (!image) return;
    const c = center(), b = imageBox();
    stageCtx.clearRect(0, 0, SIZE, HEIGHT);
    stageCtx.fillStyle = "#08090d"; stageCtx.fillRect(0, 0, SIZE, HEIGHT);
    stageCtx.drawImage(image, b.x, b.y, b.w, b.h);
    stageCtx.fillStyle = "rgba(4,6,12,.58)"; stageCtx.fillRect(0, 0, SIZE, HEIGHT);
    stageCtx.save(); stageCtx.beginPath(); stageCtx.arc(c.x, c.y, radius, 0, Math.PI * 2); stageCtx.clip();
    stageCtx.clearRect(c.x - radius - 1, c.y - radius - 1, radius * 2 + 2, radius * 2 + 2);
    stageCtx.drawImage(image, b.x, b.y, b.w, b.h); stageCtx.restore();
    stageCtx.beginPath(); stageCtx.arc(c.x, c.y, radius, 0, Math.PI * 2); stageCtx.setLineDash([10, 8]);
    stageCtx.lineWidth = 3; stageCtx.strokeStyle = "#c4f45b"; stageCtx.stroke(); stageCtx.setLineDash([]);
    [[c.x, c.y - radius], [c.x + radius, c.y], [c.x, c.y + radius], [c.x - radius, c.y]].forEach(([x, y]) => {
      stageCtx.beginPath(); stageCtx.arc(x, y, 10, 0, Math.PI * 2); stageCtx.fillStyle = "#c4f45b"; stageCtx.fill(); stageCtx.lineWidth = 3; stageCtx.strokeStyle = "#15161d"; stageCtx.stroke();
    });
    drawCrop(previewCtx, preview.width, bgColor());
  }
  function setImage(file) {
    if (!file || !file.type.startsWith("image/")) { message.textContent = "Choose a supported image file."; return; }
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file); imageName = file.name.replace(/\.[^.]+$/, "") || "image";
    const next = new Image();
    next.onload = () => {
      image = next; baseScale = Math.min((SIZE - 100) / image.naturalWidth, (HEIGHT - 100) / image.naturalHeight);
      zoom = 1; offsetX = 0; offsetY = 0; radius = Math.min(SIZE, HEIGHT) * .31;
      stage.hidden = false; root.querySelector("[data-circle-empty]").hidden = true;
      root.querySelector("[data-circle-instructions]").hidden = false;
      root.querySelector("[data-circle-source]").hidden = false;
      root.querySelector("[data-circle-filename]").textContent = file.name;
      root.querySelector("[data-circle-dimensions]").textContent = `${image.naturalWidth} × ${image.naturalHeight} px`;
      root.querySelector("[data-circle-source-meta]").textContent = `${(file.size / 1024 / 1024).toFixed(2)} MB`;
      root.querySelectorAll("[data-circle-size], [data-circle-zoom], [data-circle-output], [data-circle-background], [data-circle-format]").forEach(el => el.disabled = false);
      exportButton.disabled = false; newButton.disabled = false; message.textContent = "Drag inside the circle to pan the image, or drag a handle to resize.";
      draw();
    };
    next.onerror = () => { message.textContent = "This image could not be opened in your browser."; };
    next.src = objectUrl;
  }
  fileInput.addEventListener("change", () => setImage(fileInput.files?.[0]));
  dropzone.addEventListener("dragover", event => { event.preventDefault(); dropzone.classList.add("is-dragging"); });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("is-dragging"));
  dropzone.addEventListener("drop", event => { event.preventDefault(); dropzone.classList.remove("is-dragging"); setImage(event.dataTransfer.files?.[0]); });
  stage.addEventListener("pointerdown", event => {
    if (!image) return;
    event.preventDefault();
    const p = canvasPoint(event), c = center(), d = Math.hypot(p.x - c.x, p.y - c.y);
    resizing = Math.abs(d - radius) < 25; dragging = !resizing && d < radius + 10; pointer = p;
    if (dragging || resizing) { stage.setPointerCapture(event.pointerId); event.preventDefault(); }
  });
  stage.addEventListener("pointermove", event => {
    if (!pointer || (!dragging && !resizing)) return;
    const p = canvasPoint(event), c = center();
    if (dragging) { offsetX += p.x - pointer.x; offsetY += p.y - pointer.y; }
    if (resizing) radius = Math.max(65, Math.min(Math.min(SIZE, HEIGHT) * .47, Math.hypot(p.x - c.x, p.y - c.y)));
    pointer = p; sizeInput.value = Math.round(radius / (Math.min(SIZE, HEIGHT) * .47) * 100);
    root.querySelector("[data-circle-size-output]").textContent = `${sizeInput.value}%`; draw();
  });
  const endDrag = () => { dragging = false; resizing = false; pointer = null; };
  stage.addEventListener("pointerup", endDrag); stage.addEventListener("pointercancel", endDrag);
  stage.addEventListener("wheel", event => { if (!image) return; event.preventDefault(); zoom = Math.max(1, Math.min(3, zoom * (event.deltaY < 0 ? 1.06 : .94))); zoomInput.value = Math.round(zoom * 100); root.querySelector("[data-circle-zoom-output]").textContent = `${zoom.toFixed(1)}×`; draw(); }, { passive: false });
  sizeInput.addEventListener("input", () => { radius = Math.min(SIZE, HEIGHT) * .47 * Number(sizeInput.value) / 100; root.querySelector("[data-circle-size-output]").textContent = `${sizeInput.value}%`; draw(); });
  zoomInput.addEventListener("input", () => { zoom = Number(zoomInput.value) / 100; root.querySelector("[data-circle-zoom-output]").textContent = `${zoom.toFixed(1)}×`; draw(); });
  outputInput.addEventListener("input", () => { root.querySelector("[data-circle-output-value]").textContent = `${outputInput.value} px`; });
  root.querySelectorAll("[data-circle-background], [data-circle-format]").forEach(el => el.addEventListener("change", draw));
  newButton.addEventListener("click", () => { image = null; if (objectUrl) URL.revokeObjectURL(objectUrl); objectUrl = ""; fileInput.value = ""; stage.hidden = true; root.querySelector("[data-circle-empty]").hidden = false; root.querySelector("[data-circle-instructions]").hidden = true; root.querySelector("[data-circle-source]").hidden = true; root.querySelector("[data-circle-source-meta]").textContent = "Upload an image to begin"; root.querySelectorAll("[data-circle-size], [data-circle-zoom], [data-circle-output], [data-circle-background], [data-circle-format]").forEach(el => el.disabled = true); exportButton.disabled = true; newButton.disabled = true; message.textContent = "Upload an image to start."; previewCtx.clearRect(0, 0, preview.width, preview.height); });
  exportButton.addEventListener("click", () => {
    if (!image) return;
    const size = outputSize(), canvas = document.createElement("canvas"); canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d"); drawCrop(ctx, size, bgColor());
    const type = selected("circle-format") || "image/png";
    if (type === "image/jpeg" && bgColor() === "transparent") {
      const jpegCtx = ctx; jpegCtx.save(); jpegCtx.globalCompositeOperation = "destination-over"; jpegCtx.fillStyle = "#fff"; jpegCtx.fillRect(0, 0, size, size); jpegCtx.restore();
    }
    canvas.toBlob(blob => {
      if (!blob) { message.textContent = "Could not export this image. Try a smaller output size."; return; }
      const ext = type === "image/jpeg" ? "jpg" : type === "image/webp" ? "webp" : "png";
      const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = `${imageName}-circle.${ext}`; link.click(); window.pixaToolAnalytics?.download(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      message.textContent = `Circular image downloaded at ${size} × ${size} px.`;
    }, type, type === "image/jpeg" ? .92 : undefined);
  });
})();
