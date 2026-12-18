(() => {
  const root = document.querySelector('[data-pdf-image]');
  if (!root) return;
  const q = (selector) => root.querySelector(selector);
  const fileInput = q('[data-pdf-file]');
  const chooseButton = q('[data-pdf-choose]');
  const emptyState = q('[data-pdf-empty]');
  const results = q('[data-pdf-results]');
  const grid = q('[data-pdf-grid]');
  const message = q('[data-pdf-message]');
  const count = q('[data-pdf-count]');
  const filename = q('[data-pdf-filename]');
  const formatInput = q('[data-pdf-format]');
  const dpiInput = q('[data-pdf-dpi]');
  const zipButton = q('[data-pdf-zip]');
  const newButton = q('[data-pdf-new]');
  const maxPages = 50;
  const maxFileSize = 25 * 1024 * 1024;
  let pages = [];
  let sourceFile = null;
  let conversionId = 0;
  let busy = false;
  let pdfjs = null;

  const say = (text, error = false) => {
    message.textContent = text;
    message.classList.toggle('is-error', error);
  };
  const encode = (text) => new TextEncoder().encode(text);
  const littleEndian = (values) => {
    const bytes = new Uint8Array(values.length * 4);
    const view = new DataView(bytes.buffer);
    values.forEach((value, index) => view.setUint32(index * 4, value >>> 0, true));
    return bytes;
  };

  function setBusy(value) {
    busy = value;
    root.classList.toggle('is-busy', value);
    formatInput.disabled = value || !sourceFile;
    dpiInput.disabled = value || !sourceFile;
    fileInput.disabled = value;
    zipButton.disabled = value || pages.length === 0;
    newButton.disabled = value;
  }

  function clearPages() {
    pages.forEach((page) => URL.revokeObjectURL(page.url));
    pages = [];
    grid.replaceChildren();
    results.hidden = true;
    zipButton.disabled = true;
  }

  function makeCard(page, index) {
    const card = document.createElement('article');
    card.className = 'pdf-image-card';
    const preview = document.createElement('div');
    preview.className = 'pdf-image-preview';
    const image = document.createElement('img');
    image.src = page.url;
    image.alt = `PDF page ${index + 1}`;
    image.loading = index < 8 ? 'eager' : 'lazy';
    image.decoding = 'async';
    preview.append(image);
    const footer = document.createElement('div');
    footer.className = 'pdf-image-card-footer';
    const label = document.createElement('span');
    label.textContent = `Page ${index + 1}`;
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'pdf-image-save';
    save.textContent = '↓ Save';
    save.setAttribute('aria-label', `Save page ${index + 1}`);
    save.addEventListener('click', () => download(page.blob, page.name));
    footer.append(label, save);
    card.append(preview, footer);
    return card;
  }

  function paintPages() {
    grid.replaceChildren(...pages.map(makeCard));
    count.textContent = `${pages.length} ${pages.length === 1 ? 'page converted' : 'pages converted'}`;
    filename.textContent = sourceFile?.name || '';
    results.hidden = pages.length === 0;
    zipButton.disabled = pages.length === 0 || busy;
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  function pageName(index) {
    const stem = (sourceFile?.name || 'document').replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').slice(0, 100) || 'document';
    const extension = formatInput.value === 'png' ? 'png' : 'jpg';
    return `${stem}-page-${String(index + 1).padStart(3, '0')}.${extension}`;
  }

  async function loadPdfJs() {
    if (pdfjs) return pdfjs;
    pdfjs = await import(root.dataset.pdfjsLibrary);
    pdfjs.GlobalWorkerOptions.workerSrc = root.dataset.pdfjsWorker;
    return pdfjs;
  }

  function canvasToBlob(canvas, mime) {
    return new Promise((resolve, reject) => canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error('The browser could not create the page image.')),
      mime,
      mime === 'image/jpeg' ? 0.94 : undefined,
    ));
  }

  async function convertPdf() {
    if (!sourceFile || busy) return;
    const current = ++conversionId;
    clearPages();
    setBusy(true);
    emptyState.hidden = true;
    say('Opening PDF locally…');
    let task;
    let documentProxy;
    try {
      const library = await loadPdfJs();
      if (current !== conversionId) return;
      const data = new Uint8Array(await sourceFile.arrayBuffer());
      task = library.getDocument({
        data,
        cMapUrl: root.dataset.cmapUrl,
        cMapPacked: true,
        standardFontDataUrl: root.dataset.fontUrl,
        wasmUrl: root.dataset.wasmUrl,
        iccUrl: root.dataset.iccUrl,
        useWasm: true,
      });
      documentProxy = await task.promise;
      if (documentProxy.numPages > maxPages) throw new Error(`This PDF has ${documentProxy.numPages} pages. The limit is ${maxPages} pages at a time.`);
      const dpi = Number(dpiInput.value);
      const scale = dpi / 72;
      const mime = formatInput.value === 'png' ? 'image/png' : 'image/jpeg';
      const completed = [];
      for (let pageNumber = 1; pageNumber <= documentProxy.numPages; pageNumber += 1) {
        if (current !== conversionId) return;
        say(`Converting page ${pageNumber} of ${documentProxy.numPages} at ${dpi} DPI…`);
        const page = await documentProxy.getPage(pageNumber);
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext('2d', { alpha: false });
        if (!context) throw new Error('This browser could not create a canvas for the PDF page.');
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: context, viewport }).promise;
        const blob = await canvasToBlob(canvas, mime);
        canvas.width = 0;
        canvas.height = 0;
        const url = URL.createObjectURL(blob);
        completed.push({ blob, url, name: pageName(pageNumber - 1) });
        page.cleanup();
      }
      if (current !== conversionId) {
        completed.forEach((page) => URL.revokeObjectURL(page.url));
        return;
      }
      pages = completed;
      paintPages();
      say(`${pages.length} ${pages.length === 1 ? 'page is' : 'pages are'} ready. Save a page or download them together.`);
    } catch (error) {
      clearPages();
      emptyState.hidden = false;
      say(error?.name === 'PasswordException' ? 'This PDF is password-protected. Choose an unlocked PDF to continue.' : (error?.message || 'This PDF could not be converted. Try another file.'), true);
    } finally {
      // PDFDocumentProxy has no destroy() method. Calling it here used to throw
      // after a successful render, which left the settings, new-file and ZIP
      // controls disabled. Re-enable the current conversion before cleaning up
      // its loading task so cleanup cannot strand the UI if it takes a moment.
      if (current === conversionId) setBusy(false);
      if (task) {
        try {
          await task.destroy();
        } catch {
          // A completed or superseded PDF task may already be torn down.
        }
      }
    }
  }

  const crcTable = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let value = n;
      for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      table[n] = value >>> 0;
    }
    return table;
  })();

  async function crc32(blob) {
    const data = new Uint8Array(await blob.arrayBuffer());
    let crc = 0xffffffff;
    for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  function zipLocalHeader(name, crc, size) {
    const filenameBytes = encode(name);
    const header = new Uint8Array(30 + filenameBytes.length);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 0x0800, true);
    view.setUint16(8, 0, true);
    view.setUint16(10, 0, true);
    view.setUint16(12, 0x21, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, size, true);
    view.setUint32(22, size, true);
    view.setUint16(26, filenameBytes.length, true);
    header.set(filenameBytes, 30);
    return header;
  }

  function zipCentralHeader(name, crc, size, offset) {
    const filenameBytes = encode(name);
    const header = new Uint8Array(46 + filenameBytes.length);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x02014b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 20, true);
    view.setUint16(8, 0x0800, true);
    view.setUint16(10, 0, true);
    view.setUint16(12, 0, true);
    view.setUint16(14, 0x21, true);
    view.setUint32(16, crc, true);
    view.setUint32(20, size, true);
    view.setUint32(24, size, true);
    view.setUint16(28, filenameBytes.length, true);
    view.setUint16(30, 0, true);
    view.setUint16(32, 0, true);
    view.setUint16(34, 0, true);
    view.setUint16(36, 0, true);
    view.setUint32(38, 0, true);
    view.setUint32(42, offset, true);
    header.set(filenameBytes, 46);
    return header;
  }

  async function downloadZip() {
    if (!pages.length || busy) return;
    const initialText = zipButton.textContent;
    zipButton.disabled = true;
    zipButton.textContent = 'Preparing ZIP…';
    try {
      const localParts = [];
      const centralParts = [];
      let localOffset = 0;
      let centralSize = 0;
      for (const page of pages) {
        const size = page.blob.size;
        if (size > 0xffffffff || localOffset + size > 0xffffffff) throw new Error('The combined ZIP is too large to create in this browser. Save the pages individually instead.');
        const crc = await crc32(page.blob);
        const header = zipLocalHeader(page.name, crc, size);
        const central = zipCentralHeader(page.name, crc, size, localOffset);
        localParts.push(header, page.blob);
        centralParts.push(central);
        localOffset += header.length + size;
        centralSize += central.length;
      }
      const end = new Uint8Array(22);
      const view = new DataView(end.buffer);
      view.setUint32(0, 0x06054b50, true);
      view.setUint16(4, 0, true);
      view.setUint16(6, 0, true);
      view.setUint16(8, pages.length, true);
      view.setUint16(10, pages.length, true);
      view.setUint32(12, centralSize, true);
      view.setUint32(16, localOffset, true);
      view.setUint16(20, 0, true);
      const stem = (sourceFile?.name || 'document').replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').slice(0, 100) || 'document';
      download(new Blob([...localParts, ...centralParts, end], { type: 'application/zip' }), `${stem}-images.zip`);
      say(`Downloaded ${pages.length} page images together as a ZIP.`);
    } catch (error) {
      say(error.message || 'Could not create the ZIP file. Save pages individually instead.', true);
    } finally {
      zipButton.disabled = pages.length === 0;
      zipButton.textContent = initialText;
    }
  }

  function resetTool() {
    conversionId += 1;
    sourceFile = null;
    clearPages();
    fileInput.value = '';
    emptyState.hidden = false;
    setBusy(false);
    formatInput.disabled = true;
    dpiInput.disabled = true;
    say('Choose a PDF to create an image for every page.');
  }

  function acceptFile(file) {
    if (!file || busy) return;
    if (!(file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
      say('Choose a PDF file to continue.', true);
      return;
    }
    if (file.size > maxFileSize) {
      say('This PDF is over 25 MB. Choose a smaller file to convert in your browser.', true);
      return;
    }
    sourceFile = file;
    void convertPdf();
  }

  chooseButton.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => acceptFile(fileInput.files?.[0]));
  formatInput.addEventListener('change', () => void convertPdf());
  dpiInput.addEventListener('change', () => void convertPdf());
  zipButton.addEventListener('click', () => void downloadZip());
  newButton.addEventListener('click', () => {
    resetTool();
    fileInput.click();
  });
  for (const eventName of ['dragenter', 'dragover']) {
    emptyState.addEventListener(eventName, (event) => {
      event.preventDefault();
      if (!busy) emptyState.classList.add('is-dragging');
    });
  }
  for (const eventName of ['dragleave', 'drop']) {
    emptyState.addEventListener(eventName, (event) => {
      event.preventDefault();
      emptyState.classList.remove('is-dragging');
    });
  }
  emptyState.addEventListener('drop', (event) => acceptFile(event.dataTransfer?.files?.[0]));
  window.addEventListener('pagehide', () => pages.forEach((page) => URL.revokeObjectURL(page.url)), { once: true });
})();
