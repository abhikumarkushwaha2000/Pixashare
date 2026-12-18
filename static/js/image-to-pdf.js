(() => {
  const root = document.querySelector('[data-image-pdf]');
  if (!root) return;
  const q = (selector) => root.querySelector(selector);
  const fileInput = q('[data-pdf-file]');
  const pageList = q('[data-pdf-page-list]');
  const pagesPanel = q('.image-pdf-pages-panel');
  const pageCount = q('[data-pdf-page-count]');
  const generateButton = q('[data-pdf-generate]');
  const newButton = q('[data-pdf-new]');
  const message = q('[data-pdf-message]');
  const pageSizeInput = q('[data-pdf-size]');
  const orientationInput = q('[data-pdf-orientation]');
  const marginInput = q('[data-pdf-margin]');
  const fitInput = q('[data-pdf-fit]');
  const qualityInput = q('[data-pdf-quality]');
  const settings = [pageSizeInput, orientationInput, marginInput, fitInput, qualityInput];
  const addButton = q('[data-pdf-add]');
  const maxPages = 25;
  const MM_TO_PT = 72 / 25.4;
  const PAGE_SIZES = {
    a4: [595.28, 841.89],
    letter: [612, 792],
    legal: [612, 1008],
    a3: [841.89, 1190.55],
  };
  let photos = [];
  let nextId = 1;
  let busy = false;
  let replaceOnNext = false;
  let disposed = false;

  const say = (text, error = false) => { message.textContent = text; message.classList.toggle('is-error', error); };
  const encode = (text) => new TextEncoder().encode(text);
  const concat = (parts) => {
    const total = parts.reduce((sum, part) => sum + part.length, 0);
    const result = new Uint8Array(total);
    let offset = 0;
    parts.forEach((part) => { result.set(part, offset); offset += part.length; });
    return result;
  };
  const number = (value) => Number(value.toFixed(2)).toString();

  function setEnabled() {
    const hasPages = photos.length > 0;
    settings.forEach((control) => { control.disabled = !hasPages || busy; });
    generateButton.disabled = !hasPages || busy;
    newButton.disabled = !hasPages || busy;
    addButton.disabled = photos.length >= maxPages || busy;
    pageCount.textContent = `${photos.length} ${photos.length === 1 ? 'image' : 'images'}`;
  }

  function loadImage(file) {
    if (!file.type.startsWith('image/')) return Promise.reject(new Error(`${file.name} is not a supported image.`));
    const url = URL.createObjectURL(file);
    return new Promise((resolve, reject) => {
      const image = new Image(); image.decoding = 'async';
      image.onload = () => {
        if (image.naturalWidth * image.naturalHeight > 60_000_000) {
          URL.revokeObjectURL(url); reject(new Error(`${file.name} is over 60 megapixels.`)); return;
        }
        resolve({ id: nextId++, file, image, url });
      };
      image.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`${file.name} could not be opened.`)); };
      image.src = url;
    });
  }

  function makeCard(photo, index) {
    const card = document.createElement('article'); card.className = 'image-pdf-page-card';
    const imageWrap = document.createElement('div'); imageWrap.className = 'image-pdf-thumb-wrap';
    const thumb = document.createElement('img'); thumb.className = 'image-pdf-thumb'; thumb.src = photo.url; thumb.alt = `PDF page ${index + 1}: ${photo.file.name}`;
    const badge = document.createElement('span'); badge.className = 'image-pdf-page-number'; badge.textContent = `${index + 1}`;
    const remove = document.createElement('button'); remove.className = 'image-pdf-remove'; remove.type = 'button'; remove.textContent = '×'; remove.title = 'Remove page'; remove.setAttribute('aria-label', `Remove ${photo.file.name}`);
    remove.addEventListener('click', () => removePage(photo.id));
    imageWrap.append(thumb, badge, remove);
    const name = document.createElement('div'); name.className = 'image-pdf-file-name'; name.textContent = photo.file.name; name.title = photo.file.name;
    const reorder = document.createElement('div'); reorder.className = 'image-pdf-reorder'; reorder.setAttribute('aria-label', `Reorder page ${index + 1}`);
    const up = document.createElement('button'); up.type = 'button'; up.textContent = '↑'; up.title = 'Move page up'; up.setAttribute('aria-label', 'Move page up'); up.disabled = index === 0;
    const down = document.createElement('button'); down.type = 'button'; down.textContent = '↓'; down.title = 'Move page down'; down.setAttribute('aria-label', 'Move page down'); down.disabled = index === photos.length - 1;
    up.addEventListener('click', () => movePage(index, -1)); down.addEventListener('click', () => movePage(index, 1));
    reorder.append(up, down); card.append(imageWrap, name, reorder);
    return card;
  }

  function paintPages() {
    pageList.replaceChildren(...photos.map(makeCard));
    pageList.append(addButton);
    setEnabled();
  }

  function removePage(id) {
    const photo = photos.find((item) => item.id === id);
    if (photo) URL.revokeObjectURL(photo.url);
    photos = photos.filter((item) => item.id !== id);
    paintPages(); say(photos.length ? `${photos.length} ${photos.length === 1 ? 'image' : 'images'} ready to become PDF pages.` : 'Add one or more images. Each image becomes a PDF page.');
  }

  function movePage(index, direction) {
    const target = index + direction;
    if (target < 0 || target >= photos.length) return;
    [photos[index], photos[target]] = [photos[target], photos[index]];
    paintPages(); say(`Page order updated. ${photos.length} pages in this PDF.`);
  }

  async function addFiles(files) {
    if (busy) return;
    const candidates = [...files].filter((file) => file.type.startsWith('image/'));
    if (!candidates.length) { say('Choose one or more image files.', true); return; }
    const room = replaceOnNext ? maxPages : maxPages - photos.length;
    if (room <= 0) { say(`You can add up to ${maxPages} images to one PDF.`, true); return; }
    const selected = candidates.slice(0, room);
    const replace = replaceOnNext;
    replaceOnNext = false;
    busy = true; setEnabled(); say('Loading images into PDF pages…');
    const results = await Promise.allSettled(selected.map(loadImage));
    if (disposed) {
      results.forEach((result) => { if (result.status === 'fulfilled') URL.revokeObjectURL(result.value.url); });
      return;
    }
    const loaded = results.filter((result) => result.status === 'fulfilled').map((result) => result.value);
    if (replace && loaded.length) {
      photos.forEach((photo) => URL.revokeObjectURL(photo.url));
      photos = [];
    }
    photos.push(...loaded);
    const errors = results.filter((result) => result.status === 'rejected').map((result) => result.reason.message);
    busy = false; paintPages();
    if (errors.length) say(errors.join(' '), true);
    else if (candidates.length > selected.length) say(`Added ${selected.length} images. A PDF can contain up to ${maxPages} pages.`);
    else say(`${photos.length} ${photos.length === 1 ? 'image is' : 'images are'} ready. Arrange page order or adjust PDF settings.`);
  }

  function pageDimensions(photo) {
    const size = pageSizeInput.value;
    const photoRatio = photo.image.naturalWidth / photo.image.naturalHeight;
    if (size === 'auto') {
      const longest = 842;
      return photoRatio >= 1 ? { width: longest, height: longest / photoRatio } : { width: longest * photoRatio, height: longest };
    }
    let [width, height] = PAGE_SIZES[size] || PAGE_SIZES.a4;
    const orientation = orientationInput.value;
    const wantLandscape = orientation === 'landscape' || (orientation === 'auto' && photoRatio > 1);
    if ((wantLandscape && width < height) || (!wantLandscape && width > height)) [width, height] = [height, width];
    return { width, height };
  }

  function margins() {
    return marginInput.value === 'large' ? 20 * MM_TO_PT : marginInput.value === 'small' ? 10 * MM_TO_PT : 0;
  }

  async function makeJpeg(photo, maxSide, quality) {
    const image = photo.image;
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve, reject) => canvas.toBlob((result) => result ? resolve(result) : reject(new Error(`Could not prepare ${photo.file.name}.`)), 'image/jpeg', quality));
    return { bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
  }

  function makePageContent(photo, imageWidth, imageHeight, pageWidth, pageHeight) {
    const margin = margins();
    const areaWidth = Math.max(1, pageWidth - 2 * margin);
    const areaHeight = Math.max(1, pageHeight - 2 * margin);
    const ratio = imageWidth / imageHeight;
    const scale = fitInput.value === 'fill'
      ? Math.max(areaWidth / imageWidth, areaHeight / imageHeight)
      : Math.min(areaWidth / imageWidth, areaHeight / imageHeight);
    const drawWidth = imageWidth * scale;
    const drawHeight = imageHeight * scale;
    const x = (pageWidth - drawWidth) / 2;
    const y = (pageHeight - drawHeight) / 2;
    const content = [
      'q',
      `${number(margin)} ${number(margin)} ${number(areaWidth)} ${number(areaHeight)} re W n`,
      `${number(drawWidth)} 0 0 ${number(drawHeight)} ${number(x)} ${number(y)} cm`,
      '/Im0 Do',
      'Q',
    ].join('\n');
    return { content, ratio };
  }

  function buildPdf(preparedPages) {
    const count = preparedPages.length;
    const objectBodies = new Array(3 + count * 3);
    objectBodies[1] = encode('<< /Type /Catalog /Pages 2 0 R >>');
    const pageRefs = preparedPages.map((_, index) => `${3 + index * 3} 0 R`).join(' ');
    objectBodies[2] = encode(`<< /Type /Pages /Count ${count} /Kids [${pageRefs}] >>`);

    preparedPages.forEach((prepared, index) => {
      const pageId = 3 + index * 3;
      const contentId = pageId + 1;
      const imageId = pageId + 2;
      const dimensions = pageDimensions(prepared.photo);
      const { content } = makePageContent(prepared.photo, prepared.image.width, prepared.image.height, dimensions.width, dimensions.height);
      const contentBytes = encode(content);
      objectBodies[pageId] = encode(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${number(dimensions.width)} ${number(dimensions.height)}] /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`);
      objectBodies[contentId] = concat([encode(`<< /Length ${contentBytes.length} >>\nstream\n`), contentBytes, encode('\nendstream')]);
      objectBodies[imageId] = concat([encode(`<< /Type /XObject /Subtype /Image /Width ${prepared.image.width} /Height ${prepared.image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${prepared.image.bytes.length} >>\nstream\n`), prepared.image.bytes, encode('\nendstream')]);
    });

    const chunks = [new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52, 10, 37, 226, 227, 207, 211, 10])];
    const offsets = new Array(objectBodies.length).fill(0);
    let cursor = chunks[0].length;
    for (let id = 1; id < objectBodies.length; id++) {
      const object = concat([encode(`${id} 0 obj\n`), objectBodies[id], encode('\nendobj\n')]);
      offsets[id] = cursor;
      chunks.push(object); cursor += object.length;
    }
    const xrefOffset = cursor;
    let xref = `xref\n0 ${objectBodies.length}\n0000000000 65535 f \n`;
    for (let id = 1; id < objectBodies.length; id++) xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
    chunks.push(encode(`${xref}trailer\n<< /Size ${objectBodies.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`));
    return concat(chunks);
  }

  async function generatePdf() {
    if (!photos.length || busy) return;
    busy = true; setEnabled();
    say(`Preparing page 1 of ${photos.length}…`);
    try {
      const quality = qualityInput.value === 'high' ? { maxSide: 3200, quality: .95 }
        : qualityInput.value === 'compact' ? { maxSide: 1800, quality: .65 }
          : { maxSide: 2500, quality: .85 };
      const prepared = [];
      for (let i = 0; i < photos.length; i++) {
        say(`Preparing page ${i + 1} of ${photos.length}…`);
        prepared.push({ photo: photos[i], image: await makeJpeg(photos[i], quality.maxSide, quality.quality) });
      }
      say('Building your PDF…');
      const pdf = buildPdf(prepared);
      const blob = new Blob([pdf], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a'); link.href = url; link.download = 'pixashare-images.pdf';
      document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      window.pixaToolAnalytics?.download?.(); say(`Your PDF with ${photos.length} ${photos.length === 1 ? 'page is' : 'pages is'} ready and has been downloaded.`);
    } catch (error) {
      say(error?.message || 'Could not generate the PDF. Try fewer or smaller images.', true);
    } finally {
      busy = false; setEnabled();
    }
  }

  addButton.addEventListener('click', () => { replaceOnNext = false; fileInput.click(); });
  newButton.addEventListener('click', () => { replaceOnNext = true; fileInput.click(); });
  fileInput.addEventListener('change', () => { if (fileInput.files?.length) addFiles(fileInput.files); fileInput.value = ''; });
  generateButton.addEventListener('click', generatePdf);
  settings.forEach((control) => control.addEventListener('change', () => say('PDF settings updated.')));
  pagesPanel.addEventListener('dragover', (event) => { event.preventDefault(); pagesPanel.classList.add('is-dragging'); });
  pagesPanel.addEventListener('dragleave', (event) => { if (!pagesPanel.contains(event.relatedTarget)) pagesPanel.classList.remove('is-dragging'); });
  pagesPanel.addEventListener('drop', (event) => { event.preventDefault(); pagesPanel.classList.remove('is-dragging'); if (event.dataTransfer?.files?.length) { replaceOnNext = false; addFiles(event.dataTransfer.files); } });
  window.addEventListener('pixashare:pagechange', () => {
    if (!root.isConnected) { disposed = true; photos.forEach((photo) => URL.revokeObjectURL(photo.url)); }
  });
  paintPages();
})();
