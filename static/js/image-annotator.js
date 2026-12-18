(() => {
  const root = document.querySelector('[data-image-annotator]');
  if (!root) return;

  const stage = root.querySelector('[data-annotator-stage]');
  const canvas = root.querySelector('[data-annotator-canvas]');
  const ctx = canvas.getContext('2d');
  const fileInput = root.querySelector('[data-annotator-file]');
  const emptyState = root.querySelector('[data-annotator-empty]');
  const colorInput = root.querySelector('[data-annotator-color]');
  const sizeInput = root.querySelector('[data-annotator-size]');
  const textInput = root.querySelector('[data-annotator-text]');
  const undoButton = root.querySelector('[data-annotator-undo]');
  const clearButton = root.querySelector('[data-annotator-clear]');
  const downloadButton = root.querySelector('[data-annotator-download]');
  const newButton = root.querySelector('[data-annotator-new]');
  const sourceInfo = root.querySelector('[data-annotator-source]');
  const filename = root.querySelector('[data-annotator-filename]');
  const dimensions = root.querySelector('[data-annotator-dimensions]');
  const message = root.querySelector('[data-annotator-message]');
  const toolButtons = [...root.querySelectorAll('[data-annotator-tool]')];
  const maxPixels = 24_000_000;
  const sizeScale = { small: 0.006, medium: 0.012, large: 0.022 };
  let source = null;
  let sourceUrl = null;
  let activeTool = 'highlight';
  let marks = [];
  let drawing = null;
  let disposed = false;

  const setMessage = (text) => { message.textContent = text; };
  const markWidth = (mark, scale) => Math.max(2, Math.min(34, Math.min(canvas.width, canvas.height) * sizeScale[mark.size] * scale));
  const rgba = (hex, alpha) => {
    const value = hex.slice(1);
    const number = Number.parseInt(value, 16);
    return `rgba(${(number >> 16) & 255}, ${(number >> 8) & 255}, ${number & 255}, ${alpha})`;
  };

  function drawMark(context, mark, scale = 1) {
    const lineWidth = markWidth(mark, scale);
    context.save();
    context.lineWidth = lineWidth;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.strokeStyle = mark.color;
    context.fillStyle = mark.color;
    if (mark.kind === 'rect' || mark.kind === 'highlight') {
      const x = Math.min(mark.x1, mark.x2) * scale;
      const y = Math.min(mark.y1, mark.y2) * scale;
      const w = Math.abs(mark.x2 - mark.x1) * scale;
      const h = Math.abs(mark.y2 - mark.y1) * scale;
      if (mark.kind === 'highlight') {
        context.fillStyle = rgba(mark.color, 0.28);
        context.fillRect(x, y, w, h);
        context.strokeStyle = rgba(mark.color, 0.72);
        context.lineWidth = Math.max(1, lineWidth * 0.45);
      }
      context.strokeRect(x, y, w, h);
    } else if (mark.kind === 'arrow') {
      const x1 = mark.x1 * scale;
      const y1 = mark.y1 * scale;
      const x2 = mark.x2 * scale;
      const y2 = mark.y2 * scale;
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const head = Math.max(10 * scale, lineWidth * 3.4);
      context.beginPath(); context.moveTo(x1, y1); context.lineTo(x2, y2); context.stroke();
      context.beginPath(); context.moveTo(x2, y2);
      context.lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6));
      context.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6));
      context.closePath(); context.fill();
    } else if (mark.kind === 'text') {
      const fontSize = Math.max(12 * scale, Math.min(120 * scale, lineWidth * 4.5));
      context.font = `700 ${fontSize}px system-ui, sans-serif`;
      context.textBaseline = 'top';
      context.lineWidth = Math.max(2 * scale, fontSize * 0.11);
      context.strokeStyle = 'rgba(0,0,0,.72)';
      context.strokeText(mark.text, mark.x1 * scale, mark.y1 * scale, canvas.width * scale * 0.85);
      context.fillStyle = mark.color;
      context.fillText(mark.text, mark.x1 * scale, mark.y1 * scale, canvas.width * scale * 0.85);
    }
    context.restore();
  }

  function render() {
    if (!source || disposed) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    marks.forEach((mark) => drawMark(ctx, mark));
    if (drawing) drawMark(ctx, drawing);
    undoButton.disabled = marks.length === 0;
    clearButton.disabled = marks.length === 0;
  }

  function setLoaded(enabled) {
    [...toolButtons, colorInput, sizeInput, textInput, undoButton, clearButton, downloadButton, newButton].forEach((control) => {
      control.disabled = !enabled || ((control === undoButton || control === clearButton) && marks.length === 0);
    });
    emptyState.hidden = enabled;
    canvas.hidden = !enabled;
    stage.classList.toggle('is-empty', !enabled);
    stage.setAttribute('aria-label', enabled ? 'Image annotation canvas. Drag to draw, click to add text.' : 'Choose or drop an image to annotate');
    sourceInfo.hidden = !enabled;
  }

  function openImage(file) {
    if (!file || !file.type.startsWith('image/')) { setMessage('Choose a supported image file.'); return; }
    const nextUrl = URL.createObjectURL(file);
    const nextImage = new Image();
    nextImage.onload = () => {
      if (disposed) { URL.revokeObjectURL(nextUrl); return; }
      if (nextImage.naturalWidth * nextImage.naturalHeight > maxPixels) {
        URL.revokeObjectURL(nextUrl);
        setMessage('This image is very large. Please choose an image up to 24 megapixels.');
        return;
      }
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      source = nextImage;
      sourceUrl = nextUrl;
      marks = [];
      drawing = null;
      canvas.width = source.naturalWidth;
      canvas.height = source.naturalHeight;
      filename.textContent = file.name;
      dimensions.textContent = `${source.naturalWidth} × ${source.naturalHeight} px`;
      setLoaded(true);
      render();
      setMessage('Image ready. Choose a mark, then draw or click to place it.');
    };
    nextImage.onerror = () => { URL.revokeObjectURL(nextUrl); setMessage('This image could not be opened. Try a different file.'); };
    nextImage.src = nextUrl;
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) openImage(file);
    fileInput.value = '';
  });
  stage.addEventListener('click', (event) => {
    if (!source) fileInput.click();
  });
  stage.addEventListener('keydown', (event) => {
    if (!source && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); fileInput.click(); }
  });
  stage.addEventListener('dragover', (event) => { event.preventDefault(); stage.classList.add('is-dragging'); });
  stage.addEventListener('dragleave', () => stage.classList.remove('is-dragging'));
  stage.addEventListener('drop', (event) => {
    event.preventDefault(); stage.classList.remove('is-dragging');
    const file = event.dataTransfer?.files?.[0]; if (file) openImage(file);
  });

  toolButtons.forEach((button) => button.addEventListener('click', () => {
    activeTool = button.dataset.annotatorTool;
    toolButtons.forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
    canvas.dataset.activeTool = activeTool;
    canvas.style.cursor = activeTool === 'text' ? 'text' : 'crosshair';
    setMessage(activeTool === 'text' ? 'Click on the image to place your text.' : `Drag on the image to draw a ${activeTool === 'rect' ? 'rectangle' : activeTool}.`);
  }));

  function pointFromEvent(event) {
    const bounds = canvas.getBoundingClientRect();
    return { x: Math.max(0, Math.min(canvas.width, (event.clientX - bounds.left) * canvas.width / bounds.width)),
      y: Math.max(0, Math.min(canvas.height, (event.clientY - bounds.top) * canvas.height / bounds.height)) };
  }
  canvas.addEventListener('pointerdown', (event) => {
    if (!source) return;
    event.preventDefault();
    const point = pointFromEvent(event);
    if (activeTool === 'text') {
      const text = textInput.value.trim();
      if (!text) { setMessage('Enter annotation text in the toolbar first.'); textInput.focus(); return; }
      marks.push({ kind: 'text', x1: point.x, y1: point.y, text, color: colorInput.value, size: sizeInput.value });
      render(); setMessage('Text added. Use Undo or Clear to edit your annotations.'); return;
    }
    drawing = { kind: activeTool, x1: point.x, y1: point.y, x2: point.x, y2: point.y, color: colorInput.value, size: sizeInput.value };
    canvas.setPointerCapture(event.pointerId);
    render();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!drawing) return;
    const point = pointFromEvent(event); drawing.x2 = point.x; drawing.y2 = point.y; render();
  });
  const finishDrawing = (event) => {
    if (!drawing) return;
    const point = pointFromEvent(event); drawing.x2 = point.x; drawing.y2 = point.y;
    const minSize = Math.min(canvas.width, canvas.height) * 0.004;
    if (Math.hypot(drawing.x2 - drawing.x1, drawing.y2 - drawing.y1) < minSize) {
      if (drawing.kind === 'arrow') { drawing.x2 = Math.min(canvas.width, drawing.x1 + minSize * 8); drawing.y2 = drawing.y1; }
      else { drawing.x2 = Math.min(canvas.width, drawing.x1 + minSize * 5); drawing.y2 = Math.min(canvas.height, drawing.y1 + minSize * 5); }
    }
    marks.push(drawing); drawing = null; render(); setMessage('Annotation added. Keep drawing or download the result.');
  };
  canvas.addEventListener('pointerup', finishDrawing);
  canvas.addEventListener('pointercancel', finishDrawing);
  undoButton.addEventListener('click', () => { marks.pop(); render(); setMessage('Last annotation undone.'); });
  clearButton.addEventListener('click', () => { marks = []; drawing = null; render(); setMessage('All annotations cleared.'); });
  newButton.addEventListener('click', () => fileInput.click());
  downloadButton.addEventListener('click', () => {
    if (!source) return;
    const output = document.createElement('canvas'); output.width = source.naturalWidth; output.height = source.naturalHeight;
    const outputContext = output.getContext('2d');
    outputContext.drawImage(source, 0, 0);
    const ratio = output.width / canvas.width;
    marks.forEach((mark) => drawMark(outputContext, mark, ratio));
    output.toBlob((blob) => {
      if (!blob) { setMessage('The image could not be exported. Try again.'); return; }
      const link = document.createElement('a'); link.href = URL.createObjectURL(blob);
      const base = (filename.textContent || 'image').replace(/\.[^.]+$/, '') || 'image';
      link.download = `${base}-annotated.png`; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      window.pixaToolAnalytics?.download?.(); setMessage('Your annotated image has been downloaded.');
    }, 'image/png');
  });

  setLoaded(false);
  window.addEventListener('pixashare:pagechange', () => {
    if (!root.isConnected) { disposed = true; if (sourceUrl) URL.revokeObjectURL(sourceUrl); }
  });
})();
