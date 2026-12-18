(() => {
  const root = document.querySelector('[data-photo-sketch]');
  if (!root) return;
  const q = (selector) => root.querySelector(selector);
  const stage = q('[data-sketch-stage]');
  const preview = q('[data-sketch-canvas]');
  const previewCtx = preview.getContext('2d', { willReadFrequently: true });
  const fileInput = q('[data-sketch-file]');
  const effectInput = q('[data-sketch-effect]');
  const strengthInput = q('[data-sketch-strength]');
  const detailInput = q('[data-sketch-detail]');
  const downloadButton = q('[data-sketch-download]');
  const newButton = q('[data-sketch-new]');
  const empty = q('[data-sketch-empty]');
  const sourceInfo = q('[data-sketch-source]');
  const filename = q('[data-sketch-filename]');
  const dimensions = q('[data-sketch-dimensions]');
  const message = q('[data-sketch-message]');
  const status = q('[data-sketch-status]');
  const formatInputs = [...root.querySelectorAll('[data-sketch-format]')];
  const controls = [effectInput, strengthInput, detailInput, ...formatInputs];
  const maxOutputPixels = 14_000_000;
  const maxInputPixels = 60_000_000;
  let image = null;
  let objectUrl = '';
  let file = null;
  let generation = 0;
  let renderRequest = 0;
  let disposed = false;
  let busy = false;

  const say = (text, error = false) => { message.textContent = text; message.classList.toggle('is-error', error); };
  const clamp = (value) => Math.max(0, Math.min(255, value));
  const mix = (original, filtered, amount) => original + (filtered - original) * amount;

  function setReady(ready) {
    controls.forEach((control) => { control.disabled = !ready || busy; });
    downloadButton.disabled = !ready || busy;
    newButton.disabled = !ready || busy;
    empty.hidden = ready;
    preview.hidden = !ready;
    sourceInfo.hidden = !ready;
    stage.classList.toggle('is-empty', !ready);
    stage.setAttribute('aria-label', ready ? 'Photo effect preview' : 'Choose or drop a photo');
  }

  function grayscale(data, width, height) {
    const gray = new Uint8Array(width * height);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      gray[p] = Math.round(data[i] * .299 + data[i + 1] * .587 + data[i + 2] * .114);
    }
    return gray;
  }

  function sobel(gray, x, y, width, height) {
    const left = Math.max(0, x - 1); const right = Math.min(width - 1, x + 1);
    const top = Math.max(0, y - 1); const bottom = Math.min(height - 1, y + 1);
    const tl = gray[top * width + left]; const tc = gray[top * width + x]; const tr = gray[top * width + right];
    const ml = gray[y * width + left]; const mr = gray[y * width + right];
    const bl = gray[bottom * width + left]; const bc = gray[bottom * width + x]; const br = gray[bottom * width + right];
    const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
    const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
    return Math.min(255, Math.hypot(gx, gy) * .25);
  }

  function processPixels(imageData, effect, strength, detail) {
    const { data, width, height } = imageData;
    const amount = strength / 100;
    const threshold = 165 - detail * 1.35;
    const gray = grayscale(data, width, height);
    const original = new Uint8ClampedArray(data);
    const levels = Math.max(3, Math.round(10 - amount * 7));
    const quantize = (value) => Math.round(value / 255 * (levels - 1)) * (255 / (levels - 1));

    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        const p = (row + x) * 4;
        const r = original[p]; const g = original[p + 1]; const b = original[p + 2];
        const lum = gray[row + x];
        let nr = r; let ng = g; let nb = b;

        if (effect === 'grayscale') { nr = ng = nb = lum; }
        else if (effect === 'negative') { nr = 255 - r; ng = 255 - g; nb = 255 - b; }
        else if (effect === 'sepia') {
          nr = Math.min(255, r * .393 + g * .769 + b * .189);
          ng = Math.min(255, r * .349 + g * .686 + b * .168);
          nb = Math.min(255, r * .272 + g * .534 + b * .131);
        } else if (effect === 'emboss') {
          const x0 = Math.max(0, x - 1); const y0 = Math.max(0, y - 1);
          const x1 = Math.min(width - 1, x + 1); const y1 = Math.min(height - 1, y + 1);
          const delta = gray[y1 * width + x1] - gray[y0 * width + x0];
          const embossed = clamp(128 + delta * (1 + amount * 2.2)); nr = ng = nb = embossed;
        } else {
          const edge = sobel(gray, x, y, width, height);
          if (effect === 'edge') {
            const line = edge > threshold ? edge * (0.55 + amount * 1.1) : 0;
            nr = ng = nb = 255 - clamp(line);
          } else if (effect === 'cartoon') {
            const outline = edge > threshold * .62 ? Math.max(0, 1 - amount * .94) : 1;
            nr = quantize(r) * outline; ng = quantize(g) * outline; nb = quantize(b) * outline;
          } else {
            const line = edge > threshold * .48 ? edge * (0.48 + amount * 1.5) : 0;
            const shading = Math.max(0, 220 - lum) * amount * (effect === 'dark-pencil' ? .82 : .26);
            const grain = ((x * 13 + y * 7) % 11 === 0) ? detail * .09 : 0;
            let sketch = clamp(251 - line - shading - grain);
            if (effect === 'dark-pencil') sketch = clamp(sketch * (1 - amount * .36));
            nr = ng = nb = sketch;
          }
        }
        data[p] = mix(r, nr, amount);
        data[p + 1] = mix(g, ng, amount);
        data[p + 2] = mix(b, nb, amount);
      }
    }
    return imageData;
  }

  function draw(target, maxDimension, pixelLimit = 0) {
    if (!image) return;
    const sourcePixels = image.naturalWidth * image.naturalHeight;
    const pixelScale = pixelLimit ? Math.sqrt(pixelLimit / sourcePixels) : 1;
    const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight), pixelScale);
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    target.width = width; target.height = height;
    const context = target.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height);
    const result = processPixels(pixels, effectInput.value, Number(strengthInput.value), Number(detailInput.value));
    context.putImageData(result, 0, 0);
  }

  function renderPreview() {
    if (!image || disposed) return;
    status.textContent = `Rendering ${effectInput.options[effectInput.selectedIndex].text}…`;
    try {
      draw(preview, 960);
      q('[data-sketch-strength-value]').textContent = `${strengthInput.value}%`;
      q('[data-sketch-detail-value]').textContent = `${detailInput.value}%`;
      status.textContent = effectInput.options[effectInput.selectedIndex].text;
    } catch (_error) {
      status.textContent = 'Preview unavailable';
      say('Could not preview this photo. Try another image.', true);
    }
  }

  function scheduleRender() {
    if (renderRequest) cancelAnimationFrame(renderRequest);
    renderRequest = requestAnimationFrame(() => { renderRequest = 0; renderPreview(); });
  }

  function loadFile(selected) {
    if (!selected) return;
    if (!selected.type.startsWith('image/')) { say('Please choose an image file.', true); return; }
    const token = ++generation;
    const nextUrl = URL.createObjectURL(selected);
    const nextImage = new Image(); nextImage.decoding = 'async';
    nextImage.onload = () => {
      if (disposed || token !== generation) { URL.revokeObjectURL(nextUrl); return; }
      if (nextImage.naturalWidth * nextImage.naturalHeight > maxInputPixels) {
        URL.revokeObjectURL(nextUrl);
        say('This photo is larger than 60 megapixels. Choose a smaller image to continue.', true);
        return;
      }
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      image = nextImage; file = selected; objectUrl = nextUrl;
      const scaled = Math.min(1, Math.sqrt(maxOutputPixels / (image.naturalWidth * image.naturalHeight)));
      filename.textContent = selected.name;
      dimensions.textContent = `${Math.round(image.naturalWidth * scaled).toLocaleString()} × ${Math.round(image.naturalHeight * scaled).toLocaleString()} px`;
      sourceInfo.hidden = false; setReady(true); scheduleRender();
      say('Photo ready. Adjust the effect and download your result.');
    };
    nextImage.onerror = () => { URL.revokeObjectURL(nextUrl); if (token === generation) say('This photo could not be opened. Choose another image.', true); };
    nextImage.src = nextUrl;
  }

  fileInput.addEventListener('change', () => { if (fileInput.files?.[0]) loadFile(fileInput.files[0]); fileInput.value = ''; });
  stage.addEventListener('click', () => { if (!image) fileInput.click(); });
  stage.addEventListener('keydown', (event) => { if (!image && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); fileInput.click(); } });
  stage.addEventListener('dragover', (event) => { event.preventDefault(); stage.classList.add('is-dragging'); });
  stage.addEventListener('dragleave', () => stage.classList.remove('is-dragging'));
  stage.addEventListener('drop', (event) => { event.preventDefault(); stage.classList.remove('is-dragging'); if (event.dataTransfer?.files?.[0]) loadFile(event.dataTransfer.files[0]); });
  [effectInput, strengthInput, detailInput].forEach((control) => control.addEventListener('input', scheduleRender));
  formatInputs.forEach((input) => input.addEventListener('change', () => say(`Download format set to ${input.value.split('/')[1].toUpperCase()}.`)));
  newButton.addEventListener('click', () => fileInput.click());
  downloadButton.addEventListener('click', () => {
    if (!image || busy) return;
    busy = true; setReady(true); status.textContent = 'Preparing download…'; say('Applying the effect at full image resolution…');
    window.setTimeout(() => {
      if (!image || disposed) { busy = false; return; }
      try {
        const output = document.createElement('canvas');
        draw(output, Math.max(image.naturalWidth, image.naturalHeight), maxOutputPixels);
        const format = root.querySelector('[data-sketch-format]:checked')?.value || 'image/png';
        output.toBlob((blob) => {
          busy = false; setReady(Boolean(image));
          if (!blob) { say('Could not export this photo. Try another format.', true); return; }
          const actualType = blob.type || format;
          const extension = actualType === 'image/jpeg' ? 'jpg' : actualType.split('/')[1] || 'png';
          const stem = (file?.name || 'photo').replace(/\.[^.]+$/u, '') || 'photo';
          const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `${stem}-sketch.${extension}`;
          link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
          window.pixaToolAnalytics?.download?.(); status.textContent = 'Ready to edit'; say('Your photo effect has been downloaded.');
        }, format, format === 'image/png' ? undefined : .92);
      } catch (_error) {
        busy = false; setReady(Boolean(image)); status.textContent = 'Preview ready'; say('Could not process the full-size photo. Try a smaller image.', true);
      }
    }, 30);
  });

  window.addEventListener('pixashare:pagechange', () => {
    if (!root.isConnected) { disposed = true; generation++; if (objectUrl) URL.revokeObjectURL(objectUrl); }
  });
  setReady(false);
})();
