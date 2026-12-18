(() => {
  const root = document.querySelector('[data-collage-maker]');
  if (!root) return;

  const q = (selector) => root.querySelector(selector);
  const canvas = q('[data-collage-canvas]');
  const ctx = canvas.getContext('2d');
  const fileInput = q('[data-collage-file]');
  const dropzone = q('[data-collage-dropzone]');
  const empty = q('[data-collage-empty]');
  const layoutInput = q('[data-collage-layout]');
  const gapInput = q('[data-collage-gap]');
  const gapValue = q('[data-collage-gap-value]');
  const gapColor = q('[data-collage-color]');
  const downloadButton = q('[data-collage-download]');
  const resetButton = q('[data-collage-reset]');
  const message = q('[data-collage-message]');
  const count = q('[data-collage-count]');
  const photoList = q('[data-collage-photo-list]');
  const addButtons = [...root.querySelectorAll('[data-collage-add]')];
  const formatInputs = [...root.querySelectorAll('[data-collage-format]')];
  const maxFiles = 12;
  let photos = [];
  let nextId = 1;
  let busy = false;

  const say = (text, error = false) => { message.textContent = text; message.classList.toggle('is-error', error); };
  const selectedFormat = () => root.querySelector('[data-collage-format]:checked')?.value || 'image/jpeg';

  function enableSettings(enabled) {
    [layoutInput, gapInput, gapColor, ...formatInputs].forEach((control) => { control.disabled = !enabled; });
    downloadButton.disabled = photos.length < 2 || busy;
    resetButton.disabled = photos.length === 0 || busy;
    addButtons.forEach((button) => { button.disabled = photos.length >= maxFiles || busy; });
    count.textContent = `${photos.length} / ${maxFiles} photos`;
    canvas.hidden = photos.length === 0;
    empty.hidden = photos.length > 0;
    if (photos.length === 0) dropzone.classList.remove('has-photos');
    else dropzone.classList.add('has-photos');
  }

  function getDimensions(exporting = false) {
    if (exporting) {
      const key = layoutInput.value;
      return key === 'horizontal' ? { width: 1800, height: 960 } : key === 'vertical' ? { width: 1000, height: 1800 } : { width: 1600, height: 1200 };
    }
    const ratio = getDimensions(true);
    const maxSide = 1000;
    const factor = Math.min(1, maxSide / Math.max(ratio.width, ratio.height));
    return { width: Math.round(ratio.width * factor), height: Math.round(ratio.height * factor) };
  }

  function equalCells(items, x, y, width, height, columns, gap) {
    const rows = Math.ceil(items.length / columns);
    const cellW = (width - gap * (columns + 1)) / columns;
    const cellH = (height - gap * (rows + 1)) / rows;
    return items.map((_, index) => ({
      x: x + gap + (index % columns) * (cellW + gap),
      y: y + gap + Math.floor(index / columns) * (cellH + gap),
      width: cellW,
      height: cellH,
    }));
  }

  function makeCells(width, height, gap) {
    const total = photos.length;
    if (!total) return [];
    const layout = layoutInput.value;
    if (layout === 'horizontal') return equalCells(photos, 0, 0, width, height, total, gap);
    if (layout === 'vertical') return equalCells(photos, 0, 0, width, height, 1, gap);
    if (layout === 'feature-right' && total > 1) {
      const featureW = (width - gap * 3) * 0.64;
      const rightX = featureW + gap * 2;
      const rightW = width - rightX - gap;
      const rest = photos.slice(1).map((_, index) => ({
        x: rightX,
        y: gap + index * ((height - gap * (photos.length)) / (total - 1) + gap),
        width: rightW,
        height: (height - gap * photos.length) / (total - 1),
      }));
      return [{ x: gap, y: gap, width: featureW, height: height - gap * 2 }, ...rest];
    }
    if (layout === 'feature-bottom' && total > 2) {
      const featuredHeight = (height - gap * 3) * 0.56;
      const upperItems = photos.slice(1);
      const upperHeight = height - featuredHeight - gap * 3;
      const columns = Math.min(3, upperItems.length);
      const upperCells = equalCells(upperItems, 0, 0, width, upperHeight + gap, columns, gap);
      return [{ x: gap, y: upperHeight + gap * 2, width: width - gap * 2, height: featuredHeight }, ...upperCells];
    }
    const columns = total === 1 ? 1 : total <= 4 ? 2 : total <= 9 ? 3 : 4;
    return equalCells(photos, 0, 0, width, height, columns, gap);
  }

  function drawCover(context, image, cell) {
    const scale = Math.max(cell.width / image.naturalWidth, cell.height / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    context.save();
    context.beginPath(); context.rect(cell.x, cell.y, cell.width, cell.height); context.clip();
    context.drawImage(image, cell.x + (cell.width - width) / 2, cell.y + (cell.height - height) / 2, width, height);
    context.restore();
  }

  function render(target = canvas, exporting = false) {
    if (!photos.length) return;
    const { width, height } = getDimensions(exporting);
    target.width = width; target.height = height;
    const context = target.getContext('2d');
    context.fillStyle = gapColor.value;
    context.fillRect(0, 0, width, height);
    const gap = Number(gapInput.value) * (exporting ? 2 : 1);
    const cells = makeCells(width, height, gap);
    cells.forEach((cell, index) => drawCover(context, photos[index].image, cell));
  }

  function paintPhotoList() {
    photoList.replaceChildren();
    photos.forEach((photo, index) => {
      const chip = document.createElement('div'); chip.className = 'collage-photo-chip';
      const thumb = document.createElement('img'); thumb.src = photo.url; thumb.alt = '';
      const label = document.createElement('span'); label.textContent = photo.file.name;
      const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '×';
      remove.setAttribute('aria-label', `Remove ${photo.file.name}`); remove.title = 'Remove photo';
      remove.addEventListener('click', () => removePhoto(photo.id));
      chip.append(thumb, label, remove); photoList.append(chip);
    });
  }

  function removePhoto(id) {
    const photo = photos.find((item) => item.id === id);
    if (!photo) return;
    URL.revokeObjectURL(photo.url);
    photos = photos.filter((item) => item.id !== id);
    paintPhotoList(); enableSettings(photos.length > 0);
    if (photos.length) { render(); say(photos.length < 2 ? 'Add one more photo to download a collage.' : 'Your collage is updated.'); }
    else say('Add at least two photos to make a collage.');
  }

  function loadPhoto(file) {
    if (!file.type.startsWith('image/')) return Promise.reject(new Error(`${file.name} is not an image.`));
    const url = URL.createObjectURL(file);
    return new Promise((resolve, reject) => {
      const image = new Image(); image.decoding = 'async';
      image.onload = () => {
        if (image.naturalWidth * image.naturalHeight > 30_000_000) {
          URL.revokeObjectURL(url); reject(new Error(`${file.name} is too large (over 30 megapixels).`)); return;
        }
        resolve({ id: nextId++, file, image, url });
      };
      image.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`${file.name} could not be opened.`)); };
      image.src = url;
    });
  }

  async function addFiles(list) {
    if (busy) return;
    const candidates = [...list].filter((file) => file.type.startsWith('image/'));
    if (!candidates.length) { say('Choose image files to add to your collage.', true); return; }
    const room = maxFiles - photos.length;
    if (room <= 0) { say('You can use up to 12 photos in one collage.', true); return; }
    const selected = candidates.slice(0, room);
    busy = true; enableSettings(photos.length > 0); say('Loading your photos…');
    const results = await Promise.allSettled(selected.map(loadPhoto));
    results.forEach((result) => { if (result.status === 'fulfilled') photos.push(result.value); });
    const errors = results.filter((result) => result.status === 'rejected').map((result) => result.reason.message);
    busy = false;
    paintPhotoList(); enableSettings(photos.length > 0);
    if (photos.length) render();
    if (errors.length) say(errors.join(' '), true);
    else if (candidates.length > selected.length) say('Added the first 12 photos. You can use up to 12 at a time.');
    else say(photos.length < 2 ? 'Add one more photo to download a collage.' : 'Your collage is ready. Adjust the layout or spacing, then download it.');
  }

  addButtons.forEach((button) => button.addEventListener('click', () => fileInput.click()));
  fileInput.addEventListener('change', () => { if (fileInput.files?.length) addFiles(fileInput.files); fileInput.value = ''; });
  dropzone.addEventListener('dragover', (event) => { event.preventDefault(); dropzone.classList.add('is-dragging'); });
  dropzone.addEventListener('dragleave', (event) => { if (!dropzone.contains(event.relatedTarget)) dropzone.classList.remove('is-dragging'); });
  dropzone.addEventListener('drop', (event) => { event.preventDefault(); dropzone.classList.remove('is-dragging'); if (event.dataTransfer?.files?.length) addFiles(event.dataTransfer.files); });
  [layoutInput, gapInput, gapColor, ...formatInputs].forEach((control) => control.addEventListener('input', () => {
    gapValue.textContent = `${gapInput.value}px`;
    if (photos.length) render();
  }));
  formatInputs.forEach((control) => control.addEventListener('change', () => say(`Download format set to ${control.value.split('/')[1].toUpperCase()}.`)));
  resetButton.addEventListener('click', () => {
    photos.forEach((photo) => URL.revokeObjectURL(photo.url)); photos = [];
    layoutInput.value = 'grid'; gapInput.value = '6'; gapColor.value = '#ffffff';
    root.querySelector('[data-collage-format][value="image/jpeg"]').checked = true;
    gapValue.textContent = '6px'; paintPhotoList(); enableSettings(false); ctx.clearRect(0, 0, canvas.width, canvas.height);
    say('Add at least two photos to make a collage.');
  });
  downloadButton.addEventListener('click', () => {
    if (photos.length < 2 || busy) return;
    busy = true; enableSettings(true); say('Preparing your collage…');
    try {
      const output = document.createElement('canvas'); render(output, true);
      const format = selectedFormat();
      const quality = format === 'image/png' ? undefined : 0.92;
      output.toBlob((blob) => {
        busy = false; enableSettings(photos.length > 0);
        if (!blob) { say('Could not export the collage in this format. Try PNG.', true); return; }
        const actualType = blob.type || format;
        const extension = actualType === 'image/jpeg' ? 'jpg' : actualType.split('/')[1] || 'png';
        const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `pixashare-collage.${extension}`;
        link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        window.pixaToolAnalytics?.download?.(); say('Your collage has been downloaded.');
      }, format, quality);
    } catch (_error) { busy = false; enableSettings(photos.length > 0); say('Could not create the collage. Try fewer or smaller photos.', true); }
  });

  window.addEventListener('pixashare:pagechange', () => {
    if (!root.isConnected) photos.forEach((photo) => URL.revokeObjectURL(photo.url));
  });
  enableSettings(false);
})();
