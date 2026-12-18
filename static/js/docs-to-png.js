(() => {
  const root = document.querySelector('[data-docxpng-png]');
  if (!root) return;
  const q = (selector) => root.querySelector(selector);
  const fileInput = q('[data-docxpng-file]');
  const chooseButton = q('[data-docxpng-choose]');
  const emptyState = q('[data-docxpng-empty]');
  const toolbar = q('[data-docxpng-toolbar]');
  const results = q('[data-docxpng-results]');
  const grid = q('[data-docxpng-grid]');
  const message = q('[data-docxpng-message]');
  const summary = q('[data-docxpng-summary]');
  const quality = q('[data-docxpng-quality]');
  const qualityValue = q('[data-docxpng-quality-value]');
  const zipButton = q('[data-docxpng-zip]');
  const newButton = q('[data-docxpng-new]');
  const wordNamespace = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const maxFileSize = 25 * 1024 * 1024;
  const maxPages = 100;
  let sourceFile = null;
  let pages = [];
  let blocks = [];
  let pageBox = { width: 816, height: 1056, left: 72, right: 72, top: 72, bottom: 72 };
  let busy = false;
  let renderId = 0;

  const say = (text, error = false) => {
    message.textContent = text;
    message.classList.toggle('is-error', error);
  };
  const safeStem = () => (sourceFile?.name || 'document').replace(/\.docx$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').slice(0, 100) || 'document';
  const pageName = (index) => `${safeStem()}-page-${String(index + 1).padStart(3, '0')}.png`;

  function setBusy(value) {
    busy = value;
    root.classList.toggle('is-busy', value);
    fileInput.disabled = value;
    quality.disabled = value || !sourceFile;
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

  function makeCard(page, index) {
    const card = document.createElement('article');
    card.className = 'docx-png-card';
    const preview = document.createElement('div');
    preview.className = 'docx-png-preview';
    const image = document.createElement('img');
    image.src = page.url;
    image.alt = `Converted document page ${index + 1}`;
    image.loading = index < 8 ? 'eager' : 'lazy';
    image.decoding = 'async';
    preview.append(image);
    const footer = document.createElement('div');
    footer.className = 'docx-png-card-footer';
    const label = document.createElement('span');
    label.textContent = `Page ${index + 1}`;
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'docx-png-save';
    save.textContent = '↓ PNG';
    save.setAttribute('aria-label', `Download page ${index + 1} as PNG`);
    save.addEventListener('click', () => download(page.blob, page.name));
    footer.append(label, save);
    card.append(preview, footer);
    return card;
  }

  function paintPages() {
    grid.replaceChildren(...pages.map(makeCard));
    summary.textContent = `${pages.length} ${pages.length === 1 ? 'page converted' : 'pages converted'} from “${sourceFile?.name || ''}”`;
    results.hidden = pages.length === 0;
    toolbar.hidden = pages.length === 0;
    zipButton.disabled = pages.length === 0 || busy;
  }

  async function unzipDocx(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let endOffset = -1;
    const searchStart = Math.max(0, bytes.length - 65557);
    for (let offset = bytes.length - 22; offset >= searchStart; offset -= 1) {
      if (view.getUint32(offset, true) === 0x06054b50) { endOffset = offset; break; }
    }
    if (endOffset < 0) throw new Error('This file is not a valid DOCX document.');
    const entryCount = view.getUint16(endOffset + 10, true);
    const directoryOffset = view.getUint32(endOffset + 16, true);
    const wanted = new Set(['word/document.xml', 'word/styles.xml']);
    const files = new Map();
    let offset = directoryOffset;
    let uncompressedTotal = 0;
    for (let index = 0; index < entryCount; index += 1) {
      if (view.getUint32(offset, true) !== 0x02014b50) throw new Error('The Word document archive could not be read.');
      const method = view.getUint16(offset + 10, true);
      const compressedSize = view.getUint32(offset + 20, true);
      const uncompressedSize = view.getUint32(offset + 24, true);
      const nameLength = view.getUint16(offset + 28, true);
      const extraLength = view.getUint16(offset + 30, true);
      const commentLength = view.getUint16(offset + 32, true);
      const localOffset = view.getUint32(offset + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
      if (wanted.has(name)) {
        uncompressedTotal += uncompressedSize;
        if (uncompressedSize > 80 * 1024 * 1024 || uncompressedTotal > 100 * 1024 * 1024) throw new Error('This DOCX expands to too much data to process safely in the browser. Choose a smaller document.');
        const localNameLength = view.getUint16(localOffset + 26, true);
        const localExtraLength = view.getUint16(localOffset + 28, true);
        const dataStart = localOffset + 30 + localNameLength + localExtraLength;
        const compressed = bytes.subarray(dataStart, dataStart + compressedSize);
        let data;
        if (method === 0) data = compressed;
        else if (method === 8 && typeof DecompressionStream !== 'undefined') {
          const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
          data = new Uint8Array(await new Response(stream).arrayBuffer());
        } else throw new Error('This browser cannot open this DOCX compression format. Try a current version of Chrome, Edge, or Firefox.');
        if (data.byteLength !== uncompressedSize) throw new Error('This Word document archive is incomplete or damaged.');
        files.set(name, new TextDecoder().decode(data));
      }
      offset += 46 + nameLength + extraLength + commentLength;
    }
    if (!files.has('word/document.xml')) throw new Error('This file does not contain a readable Word document.');
    return files;
  }

  function attr(node, name) {
    return node?.getAttributeNS(wordNamespace, name) || node?.getAttribute(`w:${name}`) || '';
  }

  function readRun(run) {
    const properties = run.getElementsByTagNameNS(wordNamespace, 'rPr')[0];
    const colorNode = properties?.getElementsByTagNameNS(wordNamespace, 'color')[0];
    const sizeNode = properties?.getElementsByTagNameNS(wordNamespace, 'sz')[0];
    const style = {
      bold: !!properties?.getElementsByTagNameNS(wordNamespace, 'b').length,
      italic: !!properties?.getElementsByTagNameNS(wordNamespace, 'i').length,
      underline: !!properties?.getElementsByTagNameNS(wordNamespace, 'u').length && attr(properties.getElementsByTagNameNS(wordNamespace, 'u')[0], 'val') !== 'none',
      size: sizeNode ? Math.max(8, Math.min(48, Number(attr(sizeNode, 'val')) / 2 * 96 / 72)) : 16,
      color: colorNode && attr(colorNode, 'val') && attr(colorNode, 'val') !== 'auto' ? `#${attr(colorNode, 'val')}` : '#202027',
    };
    let text = '';
    const collect = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType !== 1) continue;
        if (child.namespaceURI === wordNamespace && child.localName === 't') text += child.textContent;
        else if (child.namespaceURI === wordNamespace && child.localName === 'tab') text += '    ';
        else if (child.namespaceURI === wordNamespace && child.localName === 'br') text += child.getAttributeNS(wordNamespace, 'type') === 'page' ? '\f' : '\n';
        else collect(child);
      }
    };
    collect(run);
    return { text, style };
  }

  function paragraphBlock(paragraph) {
    const pPr = Array.from(paragraph.children).find((child) => child.localName === 'pPr');
    const spacing = pPr?.getElementsByTagNameNS(wordNamespace, 'spacing')[0];
    const indent = pPr?.getElementsByTagNameNS(wordNamespace, 'ind')[0];
    const justification = pPr?.getElementsByTagNameNS(wordNamespace, 'jc')[0];
    const pageBreak = pPr?.getElementsByTagNameNS(wordNamespace, 'pageBreakBefore').length > 0;
    const styleId = pPr?.getElementsByTagNameNS(wordNamespace, 'pStyle')[0];
    const headingLevel = /^heading([1-6])$/i.exec(attr(styleId, 'val'));
    const runs = Array.from(paragraph.getElementsByTagNameNS(wordNamespace, 'r')).map(readRun).filter((run) => run.text);
    if (!runs.length) {
      const text = Array.from(paragraph.getElementsByTagNameNS(wordNamespace, 't')).map((node) => node.textContent).join('');
      if (text) runs.push({ text, style: { bold: false, italic: false, underline: false, size: 16, color: '#202027' } });
    }
    const numPr = pPr?.getElementsByTagNameNS(wordNamespace, 'numPr').length > 0;
    const indentTwips = Number(attr(indent, 'left') || attr(indent, 'firstLine') || 0);
    return {
      runs,
      heading: headingLevel ? Number(headingLevel[1]) : 0,
      before: Math.min(72, Number(attr(spacing, 'before') || 0) * 96 / 1440),
      after: attr(spacing, 'after') ? Math.min(64, Number(attr(spacing, 'after')) * 96 / 1440) : 7,
      lineMultiplier: attr(spacing, 'line') ? Math.max(1, Math.min(2, Number(attr(spacing, 'line')) / 240)) : 1.25,
      indent: Math.max(0, Math.min(180, indentTwips * 96 / 1440)),
      align: ({ center: 'center', right: 'right', both: 'justify' })[attr(justification, 'val')] || 'left',
      bullet: numPr,
      pageBreak,
    };
  }

  function parseDocument(xml, stylesXml) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('This Word document could not be read. It may be damaged.');
    const body = doc.getElementsByTagNameNS(wordNamespace, 'body')[0];
    if (!body) throw new Error('This Word document has no readable pages.');
    let nextBox = { ...pageBox };
    const section = body.getElementsByTagNameNS(wordNamespace, 'sectPr');
    const pageProperties = section.length ? section[section.length - 1] : null;
    const size = pageProperties?.getElementsByTagNameNS(wordNamespace, 'pgSz')[0];
    const margins = pageProperties?.getElementsByTagNameNS(wordNamespace, 'pgMar')[0];
    const twips = (node, field, fallback) => Number(attr(node, field) || fallback) * 96 / 1440;
    nextBox.width = Math.max(480, Math.min(1600, twips(size, 'w', 12240)));
    nextBox.height = Math.max(600, Math.min(2000, twips(size, 'h', 15840)));
    nextBox.left = twips(margins, 'left', 1080);
    nextBox.right = twips(margins, 'right', 1080);
    nextBox.top = twips(margins, 'top', 1080);
    nextBox.bottom = twips(margins, 'bottom', 1080);
    pageBox = nextBox;
    const parsed = [];
    for (const child of body.children) {
      if (child.localName === 'p') parsed.push(paragraphBlock(child));
      else if (child.localName === 'tbl') {
        for (const row of Array.from(child.children).filter((node) => node.localName === 'tr')) {
          const cells = Array.from(row.children).filter((node) => node.localName === 'tc');
          const paragraphs = cells.map((cell) => Array.from(cell.getElementsByTagNameNS(wordNamespace, 'p')).map(paragraphBlock));
          const maxRows = Math.max(1, ...paragraphs.map((cell) => cell.length));
          for (let line = 0; line < maxRows; line += 1) {
            const runs = [];
            paragraphs.forEach((cell, cellIndex) => {
              if (cellIndex) runs.push({ text: '   |   ', style: { bold: false, italic: false, underline: false, size: 14, color: '#202027' } });
              const paragraph = cell[line];
              if (paragraph) runs.push(...paragraph.runs);
            });
            parsed.push({ runs, heading: 0, before: 1, after: 5, lineMultiplier: 1.2, indent: 0, align: 'left', bullet: false, pageBreak: false });
          }
        }
      }
    }
    return parsed.filter((block) => block.runs.length || block.pageBreak);
  }

  function newPage() {
    if (pages.length >= maxPages) throw new Error(`This document has more than ${maxPages} pages. Convert a smaller document at a time.`);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(pageBox.width);
    canvas.height = Math.round(pageBox.height);
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('This browser could not create a canvas for the page image.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    return { canvas, context, y: pageBox.top };
  }

  function fontFor(style) {
    return `${style.italic ? 'italic ' : ''}${style.bold ? '700 ' : '400 '}${style.size}px Arial, "Noto Sans", sans-serif`;
  }

  function renderBlocks(sourceBlocks) {
    const rendered = [];
    let page = newPage();
    const contentWidth = pageBox.width - pageBox.left - pageBox.right;
    const bottom = pageBox.height - pageBox.bottom;
    const beginPage = () => { rendered.push(page); page = newPage(); };
    const drawLine = (segments, lineHeight, align, indent) => {
      if (page.y + lineHeight > bottom && page.y > pageBox.top) beginPage();
      const width = segments.reduce((sum, segment) => { page.context.font = fontFor(segment.style); return sum + page.context.measureText(segment.text).width; }, 0);
      let x = pageBox.left + indent;
      if (align === 'center') x += Math.max(0, (contentWidth - indent - width) / 2);
      else if (align === 'right') x += Math.max(0, contentWidth - indent - width);
      const baseline = page.y + lineHeight * 0.82;
      for (const segment of segments) {
        page.context.font = fontFor(segment.style);
        page.context.fillStyle = segment.style.color || '#202027';
        page.context.fillText(segment.text, x, baseline, Math.max(20, contentWidth - (x - pageBox.left)));
        const segmentWidth = page.context.measureText(segment.text).width;
        if (segment.style.underline) {
          page.context.fillRect(x, baseline + 1.5, segmentWidth, Math.max(0.7, segment.style.size / 18));
        }
        x += segmentWidth;
      }
      page.y += lineHeight;
    };

    for (const block of sourceBlocks) {
      if (block.pageBreak && page.y > pageBox.top) beginPage();
      const paragraphSize = block.heading ? Math.max(17, 30 - block.heading * 2) : 16;
      if (page.y + block.before + paragraphSize * 1.3 > bottom && page.y > pageBox.top) beginPage();
      page.y += block.before;
      const indent = block.indent + (block.bullet ? 20 : 0);
      const maxWidth = Math.max(100, contentWidth - indent);
      const lines = [];
      let line = [];
      let lineWidth = 0;
      let currentLineHeight = paragraphSize * 1.25;
      const pushLine = () => { lines.push({ segments: line, height: currentLineHeight }); line = []; lineWidth = 0; currentLineHeight = paragraphSize * 1.25; };
      for (const originalRun of block.runs) {
        const style = { ...originalRun.style };
        if (block.heading) { style.bold = true; style.size = paragraphSize; }
        const parts = originalRun.text.split(/(\s+|\n|\f)/);
        for (const part of parts) {
          if (!part) continue;
          if (part === '\f') { if (line.length) pushLine(); lines.push({ pageBreak: true }); continue; }
          if (part === '\n') { pushLine(); continue; }
          page.context.font = fontFor(style);
          const partWidth = page.context.measureText(part).width;
          if (/^\s+$/.test(part) && !line.length) continue;
          if (lineWidth + partWidth > maxWidth && line.length) pushLine();
          if (block.bullet && !lines.length && !line.length) {
            const marker = { text: '• ', style: { ...style, size: Math.min(style.size, 16) } };
            page.context.font = fontFor(marker.style);
            line.push(marker);
            lineWidth += page.context.measureText(marker.text).width;
          }
          line.push({ text: part, style });
          lineWidth += partWidth;
          currentLineHeight = Math.max(currentLineHeight, style.size * 1.25 * block.lineMultiplier);
        }
      }
      if (line.length || !lines.length) pushLine();
      for (const wrapped of lines) {
        if (wrapped.pageBreak) { if (page.y > pageBox.top) beginPage(); continue; }
        drawLine(wrapped.segments, wrapped.height, block.align, indent);
      }
      page.y += block.after;
    }
    rendered.push(page);
    return rendered;
  }

  function canvasToBlob(canvas, pngQuality) {
    return new Promise((resolve, reject) => canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error('The browser could not create the PNG page image.')),
      'image/png',
      pngQuality,
    ));
  }

  async function renderDocument(current) {
    if (!blocks.length || !sourceFile || busy) return;
    setBusy(true);
    clearPages();
    say('Creating PNG page previews…');
    try {
      const canvases = renderBlocks(blocks);
      if (canvases.length > maxPages) throw new Error(`This document has more than ${maxPages} pages. Convert a smaller document at a time.`);
      const qualityValueNumber = Number(quality.value) / 100;
      const completed = [];
      for (let index = 0; index < canvases.length; index += 1) {
        if (current !== renderId) return;
        say(`Converting page ${index + 1} of ${canvases.length}…`);
        const blob = await canvasToBlob(canvases[index].canvas, qualityValueNumber);
        canvases[index].canvas.width = 0;
        canvases[index].canvas.height = 0;
        const url = URL.createObjectURL(blob);
        completed.push({ blob, url, name: pageName(index) });
      }
      if (current !== renderId) { completed.forEach((item) => URL.revokeObjectURL(item.url)); return; }
      pages = completed;
      paintPages();
      say(`${pages.length} ${pages.length === 1 ? 'page is' : 'pages are'} ready. Save a page or download all PNGs together.`);
    } catch (error) {
      if (current === renderId) { clearPages(); toolbar.hidden = true; say(error?.message || 'This document could not be converted. Try another DOCX file.', true); }
    } finally {
      if (current === renderId) setBusy(false);
    }
  }

  async function convertFile(file) {
    if (!file || busy) return;
    if (!(file.name.toLowerCase().endsWith('.docx') || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')) {
      say('Choose a DOCX Word document to continue.', true);
      return;
    }
    if (file.size > maxFileSize) { say('This document is over 25 MB. Choose a smaller file to convert in your browser.', true); return; }
    sourceFile = file;
    blocks = [];
    clearPages();
    toolbar.hidden = false;
    emptyState.hidden = true;
    quality.disabled = false;
    const current = ++renderId;
    setBusy(true);
    say('Reading the Word document locally…');
    try {
      const files = await unzipDocx(file);
      if (current !== renderId) return;
      blocks = parseDocument(files.get('word/document.xml'), files.get('word/styles.xml'));
      if (!blocks.length) throw new Error('This document does not contain readable text to convert.');
      const canvases = renderBlocks(blocks);
      if (canvases.length > maxPages) throw new Error(`This document has more than ${maxPages} pages. Convert a smaller document at a time.`);
      const completed = [];
      for (let index = 0; index < canvases.length; index += 1) {
        if (current !== renderId) return;
        say(`Converting page ${index + 1} of ${canvases.length}…`);
        const blob = await canvasToBlob(canvases[index].canvas, Number(quality.value) / 100);
        canvases[index].canvas.width = 0;
        canvases[index].canvas.height = 0;
        completed.push({ blob, url: URL.createObjectURL(blob), name: pageName(index) });
      }
      if (current !== renderId) { completed.forEach((item) => URL.revokeObjectURL(item.url)); return; }
      pages = completed;
      paintPages();
      say(`${pages.length} ${pages.length === 1 ? 'page is' : 'pages are'} ready. Save a page or download all PNGs together.`);
    } catch (error) {
      if (current === renderId) { clearPages(); toolbar.hidden = true; emptyState.hidden = false; say(error?.message || 'This document could not be converted. Try another DOCX file.', true); }
    } finally {
      if (current === renderId) setBusy(false);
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
  const encode = (text) => new TextEncoder().encode(text);
  function zipHeader(name, crc, size, central = false, localOffset = 0) {
    const filename = encode(name);
    const header = new Uint8Array((central ? 46 : 30) + filename.length);
    const view = new DataView(header.buffer);
    if (central) {
      view.setUint32(0, 0x02014b50, true); view.setUint16(4, 20, true); view.setUint16(6, 20, true); view.setUint16(8, 0x0800, true);
      view.setUint32(16, crc, true); view.setUint32(20, size, true); view.setUint32(24, size, true); view.setUint16(28, filename.length, true); view.setUint32(42, localOffset, true); header.set(filename, 46);
    } else {
      view.setUint32(0, 0x04034b50, true); view.setUint16(4, 20, true); view.setUint16(6, 0x0800, true); view.setUint32(14, crc, true);
      view.setUint32(18, size, true); view.setUint32(22, size, true); view.setUint16(26, filename.length, true); header.set(filename, 30);
    }
    return header;
  }
  async function downloadZip() {
    if (!pages.length || busy) return;
    zipButton.disabled = true;
    const initialText = zipButton.textContent;
    zipButton.textContent = 'Preparing ZIP…';
    try {
      const localParts = [];
      const centralParts = [];
      let localOffset = 0;
      let centralSize = 0;
      for (const page of pages) {
        const size = page.blob.size;
        if (size > 0xffffffff || localOffset + size > 0xffffffff) throw new Error('The combined ZIP is too large for this browser. Save the PNG pages individually instead.');
        const crc = await crc32(page.blob);
        const local = zipHeader(page.name, crc, size);
        const central = zipHeader(page.name, crc, size, true, localOffset);
        localParts.push(local, page.blob); centralParts.push(central); localOffset += local.length + size; centralSize += central.length;
      }
      const end = new Uint8Array(22);
      const view = new DataView(end.buffer);
      view.setUint32(0, 0x06054b50, true); view.setUint16(8, pages.length, true); view.setUint16(10, pages.length, true); view.setUint32(12, centralSize, true); view.setUint32(16, localOffset, true);
      download(new Blob([...localParts, ...centralParts, end], { type: 'application/zip' }), `${safeStem()}-png-pages.zip`);
      say(`Downloaded ${pages.length} PNG page images together as a ZIP.`);
    } catch (error) { say(error.message || 'Could not create the ZIP file. Save pages individually instead.', true); }
    finally { zipButton.disabled = pages.length === 0; zipButton.textContent = initialText; }
  }

  function resetTool() {
    renderId += 1;
    sourceFile = null;
    blocks = [];
    clearPages();
    toolbar.hidden = true;
    fileInput.value = '';
    emptyState.hidden = false;
    quality.value = '87';
    qualityValue.value = '87%';
    qualityValue.textContent = '87%';
    setBusy(false);
    quality.disabled = true;
    say('Choose a Word document to create a PNG for every page.');
  }

  chooseButton.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => void convertFile(fileInput.files?.[0]));
  quality.addEventListener('input', () => {
    qualityValue.value = `${quality.value}%`;
    qualityValue.textContent = `${quality.value}%`;
    if (!blocks.length || busy) return;
    renderId += 1;
    void renderDocument(renderId);
  });
  zipButton.addEventListener('click', () => void downloadZip());
  newButton.addEventListener('click', () => { resetTool(); fileInput.click(); });
  for (const eventName of ['dragenter', 'dragover']) emptyState.addEventListener(eventName, (event) => { event.preventDefault(); if (!busy) emptyState.classList.add('is-dragging'); });
  for (const eventName of ['dragleave', 'drop']) emptyState.addEventListener(eventName, (event) => { event.preventDefault(); emptyState.classList.remove('is-dragging'); });
  emptyState.addEventListener('drop', (event) => void convertFile(event.dataTransfer?.files?.[0]));
  window.addEventListener('pagehide', () => pages.forEach((page) => URL.revokeObjectURL(page.url)), { once: true });
})();
