(() => {
  const root = document.querySelector('[data-grayscale-tool]');
  if (!root) return;
  const q = (selector) => root.querySelector(selector);
  const stage = q('[data-gray-stage]');
  const canvas = q('[data-gray-canvas]');
  const canvasContext = canvas.getContext('2d', { willReadFrequently: true });
  const fileInput = q('[data-gray-file]');
  const modeInput = q('[data-gray-mode]');
  const intensityInput = q('[data-gray-intensity]');
  const downloadButton = q('[data-gray-download]');
  const newButton = q('[data-gray-new]');
  const empty = q('[data-gray-empty]');
  const source = q('[data-gray-source]');
  const filename = q('[data-gray-filename]');
  const dimensions = q('[data-gray-dimensions]');
  const message = q('[data-gray-message]');
  const status = q('[data-gray-status]');
  const formatInputs = [...root.querySelectorAll('[data-gray-format]')];
  const controls = [modeInput, intensityInput, ...formatInputs];
  const maxOutputPixels = 24_000_000;
  let image = null;
  let file = null;
  let objectUrl = '';
  let generation = 0;
  let renderFrame = 0;
  let disposed = false;
  let busy = false;

  const say = (text, error = false) => { message.textContent = text; message.classList.toggle('is-error', error); };
  const clamp = (value) => Math.max(0, Math.min(255, value));

  function setReady(ready) {
    controls.forEach((control) => { control.disabled = !ready || busy; });
    downloadButton.disabled = !ready || busy;
    newButton.disabled = !ready || busy;
    empty.hidden = ready; canvas.hidden = !ready; source.hidden = !ready;
    stage.classList.toggle('is-empty', !ready);
    stage.setAttribute('aria-label', ready ? 'Live grayscale preview' : 'Choose or drop an image');
  }

  function convert(pixels, mode, intensity) {
    const data = pixels.data;
    const amount = intensity / 100;
    for (let i = 0; i < data.length; i += 4) {
      const red = data[i]; const green = data[i + 1]; const blue = data[i + 2];
      let value;
      if (mode === 'average') value = (red + green + blue) / 3;
      else if (mode === 'lightness') value = (Math.max(red, green, blue) + Math.min(red, green, blue)) / 2;
      else if (mode === 'red') value = red;
      else if (mode === 'green') value = green;
      else if (mode === 'blue') value = blue;
      else value = red * .299 + green * .587 + blue * .114;
      data[i] = clamp(Math.round(red + (value - red) * amount));
      data[i + 1] = clamp(Math.round(green + (value - green) * amount));
      data[i + 2] = clamp(Math.round(blue + (value - blue) * amount));
    }
    return pixels;
  }

  function render(target, maxDimension, outputPixelLimit = 0) {
    if (!image) return;
    const sourcePixels = image.naturalWidth * image.naturalHeight;
    const pixelScale = outputPixelLimit ? Math.sqrt(outputPixelLimit / sourcePixels) : 1;
    const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight), pixelScale);
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    target.width = width; target.height = height;
    const context = target.getContext('2d', { willReadFrequently: true });
    const selectedFormat = root.querySelector('[data-gray-format]:checked')?.value;
    if (selectedFormat === 'image/jpeg') { context.fillStyle = '#fff'; context.fillRect(0, 0, width, height); }
    context.drawImage(image, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height);
    context.putImageData(convert(pixels, modeInput.value, Number(intensityInput.value)), 0, 0);
  }

  function scheduleRender() {
    if (renderFrame) cancelAnimationFrame(renderFrame);
    renderFrame = requestAnimationFrame(() => {
      renderFrame = 0;
      if (!image || disposed) return;
      status.textContent = 'Updating preview…';
      try {
        render(canvas, 1100);
        status.textContent = modeInput.options[modeInput.selectedIndex].text;
      } catch (_error) {
        status.textContent = 'Preview unavailable';
        say('Could not render the preview. Try another image.', true);
      }
    });
  }

  function loadFile(selected) {
    if (!selected) return;
    if (!selected.type.startsWith('image/')) { say('Please choose an image file.', true); return; }
    const token = ++generation;
    const url = URL.createObjectURL(selected);
    const nextImage = new Image(); nextImage.decoding = 'async';
    nextImage.onload = () => {
      if (disposed || token !== generation) { URL.revokeObjectURL(url); return; }
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      image = nextImage; file = selected; objectUrl = url;
      filename.textContent = selected.name;
      dimensions.textContent = `${image.naturalWidth.toLocaleString()} × ${image.naturalHeight.toLocaleString()} px`;
      setReady(true); scheduleRender(); say('Image ready. Choose a mode to update the live preview.');
    };
    nextImage.onerror = () => { URL.revokeObjectURL(url); if (token === generation) say('This image could not be opened. Choose another one.', true); };
    nextImage.src = url;
  }

  fileInput.addEventListener('change', () => { if (fileInput.files?.[0]) loadFile(fileInput.files[0]); fileInput.value = ''; });
  stage.addEventListener('click', () => { if (!image) fileInput.click(); });
  stage.addEventListener('keydown', (event) => { if (!image && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); fileInput.click(); } });
  stage.addEventListener('dragover', (event) => { event.preventDefault(); stage.classList.add('is-dragging'); });
  stage.addEventListener('dragleave', () => stage.classList.remove('is-dragging'));
  stage.addEventListener('drop', (event) => { event.preventDefault(); stage.classList.remove('is-dragging'); if (event.dataTransfer?.files?.[0]) loadFile(event.dataTransfer.files[0]); });
  modeInput.addEventListener('change', () => { say('Grayscale mode updated.'); scheduleRender(); });
  intensityInput.addEventListener('input', () => {
    q('[data-gray-intensity-value]').textContent = `${intensityInput.value}%`;
    say(`Grayscale intensity set to ${intensityInput.value}%.`);
    scheduleRender();
  });
  formatInputs.forEach((input) => input.addEventListener('change', () => say(`Download format set to ${input.value.split('/')[1].toUpperCase()}.`)));
  newButton.addEventListener('click', () => fileInput.click());
  downloadButton.addEventListener('click', () => {
    if (!image || busy) return;
    busy = true; setReady(true); status.textContent = 'Preparing download…'; say('Converting your image at high resolution…');
    window.setTimeout(() => {
      if (!image || disposed) { busy = false; return; }
      try {
        const output = document.createElement('canvas');
        render(output, Math.max(image.naturalWidth, image.naturalHeight), maxOutputPixels);
        const type = root.querySelector('[data-gray-format]:checked')?.value || 'image/png';
        output.toBlob((blob) => {
          busy = false; setReady(Boolean(image));
          if (!blob) { say('Could not export this image. Try PNG instead.', true); return; }
          const actualType = blob.type || type;
          const extension = actualType === 'image/jpeg' ? 'jpg' : actualType.split('/')[1] || 'png';
          const stem = (file?.name || 'image').replace(/\.[^.]+$/u, '') || 'image';
          const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `${stem}-grayscale.${extension}`;
          link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
          window.pixaToolAnalytics?.download?.(); status.textContent = 'Ready'; say('Your black and white image has been downloaded.');
        }, type, type === 'image/png' ? undefined : .92);
      } catch (_error) {
        busy = false; setReady(Boolean(image)); status.textContent = 'Preview ready'; say('Could not process this image. Try a smaller file.', true);
      }
    }, 25);
  });

  window.addEventListener('pixashare:pagechange', () => {
    if (!root.isConnected) { disposed = true; generation++; if (objectUrl) URL.revokeObjectURL(objectUrl); }
  });
  setReady(false);
})();
