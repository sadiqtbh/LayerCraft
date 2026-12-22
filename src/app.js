// LayerCraft editor UI. Developer: Yeasin Arafat Sadiq — https://www.sadiqtbh.dev
// 100% offline, deterministic tools only — no AI models, no network.
import {
  adjustPixels, FILTERS, BLEND_MODES, removeBackground, applyShapeMask, SHAPES,
  retouchRegion, applyFlare, FLARES, curvedTextLayout, TEXT_CURVES,
  checkImportBounds, createLayer, serializeProject, parseProject, moveLayer,
} from './core/core.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage'), ctx = stage.getContext('2d');
let doc = null; // {width,height,layers:[{...layer, canvas?}]}
let activeId = null, tool = 'layers';
let colorSnapshot = null;

const TOOLS = [
  ['layers', 'Layers'], ['color', 'Color & Tone'], ['cutout', 'Cutout'],
  ['retouch', 'Retouch'], ['draw', 'Draw & Shapes'], ['markup', 'Markup'],
  ['text', 'Text'], ['shapecrop', 'Shape Crop'], ['flare', 'Lens Flare'],
];
const brush = { size: 36, color: '#ff4757', opacity: 1, shape: 'rect', mode: 'brush' };
const retouch = { op: 'smooth', size: 64, strength: 0.6 };
const cutout = { tolerance: 42, feather: 1, mode: 'auto' };
const flare = { type: 'classic', size: 260, hue: 45, opacity: 0.85 };
const shapeCrop = { shape: 'circle', border: 8, borderColor: '#ffffff' };
const markup = { color: '#ffd32a', size: 8, badge: '!' };

function status(msg) { $('status').textContent = msg; }
function activeLayer() { return doc?.layers.find((l) => l.id === activeId); }
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function newDocument(w, h) {
  doc = { app: 'LayerCraft', version: '1.2.2', width: w, height: h, layers: [] };
  stage.width = w; stage.height = h;
  $('home').hidden = true; stage.hidden = false;
}
function addRasterLayer(name, sourceCanvas) {
  const layer = createLayer('image', name);
  layer.canvas = sourceCanvas || makeCanvas(doc.width, doc.height);
  doc.layers.push(layer); activeId = layer.id;
  render(); renderLayers(); return layer;
}

async function openPhoto(file, asLayer = false) {
  const bmp = await createImageBitmap(file);
  const bounds = checkImportBounds(bmp.width, bmp.height);
  if (!bounds.ok) { status('Import blocked: ' + bounds.reason); return; }
  if (!doc || !asLayer) newDocument(bmp.width, bmp.height);
  const c = makeCanvas(doc.width, doc.height);
  const scale = Math.min(doc.width / bmp.width, doc.height / bmp.height);
  c.getContext('2d').drawImage(bmp, (doc.width - bmp.width * scale) / 2, (doc.height - bmp.height * scale) / 2, bmp.width * scale, bmp.height * scale);
  addRasterLayer(file.name.replace(/\.[^.]+$/, '') || 'Photo', c);
  status(`Opened ${file.name} (${bmp.width}×${bmp.height})`);
}

function drawTextLayer(g, layer) {
  g.save();
  g.globalAlpha = layer.opacity;
  g.font = `${layer.bold ? '700 ' : ''}${layer.fontSize}px ${layer.font || 'Segoe UI'}, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (layer.highlight) {
    const w = g.measureText(layer.text).width;
    g.fillStyle = layer.highlight;
    g.fillRect(layer.x - w / 2 - 10, layer.y - layer.fontSize * 0.65, w + 20, layer.fontSize * 1.3);
  }
  g.shadowColor = layer.shadow || 'transparent';
  g.shadowBlur = layer.shadow ? 8 : 0; g.shadowOffsetY = layer.shadow ? 4 : 0;
  const layout = curvedTextLayout(layer.text, layer.curve || 'none', layer.radius || 260);
  const spacing = layer.fontSize * 0.62;
  layout.forEach((item, i) => {
    const x = layer.curve === 'none' ? layer.x + (i - (layout.length - 1) / 2) * spacing : layer.x + item.x;
    const y = layer.curve === 'none' ? layer.y : layer.y + item.y;
    g.save(); g.translate(x, y); g.rotate(item.angle || 0);
    if (layer.stroke) { g.lineWidth = Math.max(2, layer.fontSize / 14); g.strokeStyle = layer.stroke; g.strokeText(item.ch, 0, 0); }
    g.fillStyle = layer.color || '#ffffff';
    g.fillText(item.ch, 0, 0);
    g.restore();
  });
  g.restore();
}
function drawShapeLayer(g, layer) {
  g.save(); g.globalAlpha = layer.opacity;
  g.fillStyle = layer.fill; g.strokeStyle = layer.stroke || layer.fill;
  g.lineWidth = layer.strokeWidth || 4;
  const { x, y, w, h } = layer;
  g.beginPath();
  if (layer.shape === 'ellipse') g.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (layer.shape === 'line' || layer.shape === 'arrow') {
    g.moveTo(x, y); g.lineTo(x + w, y + h);
    if (layer.shape === 'arrow') {
      const a = Math.atan2(h, w);
      g.moveTo(x + w, y + h);
      g.lineTo(x + w - 26 * Math.cos(a - 0.42), y + h - 26 * Math.sin(a - 0.42));
      g.moveTo(x + w, y + h);
      g.lineTo(x + w - 26 * Math.cos(a + 0.42), y + h - 26 * Math.sin(a + 0.42));
    }
    g.stroke(); g.restore(); return;
  } else if (layer.shape === 'star') {
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.45 : 1, a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const px = x + w / 2 + Math.cos(a) * (w / 2) * r, py = y + h / 2 + Math.sin(a) * (h / 2) * r;
      i ? g.lineTo(px, py) : g.moveTo(px, py);
    }
    g.closePath();
  } else g.rect(x, y, w, h);
  g.fill(); if (layer.strokeWidth) g.stroke();
  g.restore();
}

function render(target = ctx) {
  if (!doc) return;
  target.clearRect(0, 0, doc.width, doc.height);
  for (const layer of doc.layers) {
    if (!layer.visible) continue;
    target.save();
    target.globalAlpha = layer.opacity;
    target.globalCompositeOperation = layer.blend === 'normal' ? 'source-over' : layer.blend;
    if (layer.canvas) target.drawImage(layer.canvas, 0, 0);
    else if (layer.kind === 'text') { target.globalAlpha = 1; drawTextLayer(target, layer); }
    else if (layer.kind === 'shape') { target.globalAlpha = 1; drawShapeLayer(target, layer); }
    target.restore();
  }
}

function renderLayers() {
  const list = $('layerList'); list.innerHTML = '';
  [...doc.layers].reverse().forEach((layer) => {
    const row = document.createElement('div');
    row.className = 'layer' + (layer.id === activeId ? ' active' : '');
    row.innerHTML = `<button title="Visibility">${layer.visible ? '👁' : '—'}</button>
      <span class="name"></span>
      <button title="Move up">↑</button><button title="Move down">↓</button>
      <button title="Lock">${layer.locked ? '🔒' : '🔓'}</button>`;
    row.querySelector('.name').textContent = layer.name;
    const [vis, up, down, lock] = row.querySelectorAll('button');
    vis.onclick = (e) => { e.stopPropagation(); layer.visible = !layer.visible; render(); renderLayers(); };
    up.onclick = (e) => { e.stopPropagation(); moveLayer(doc, layer.id, 1); render(); renderLayers(); };
    down.onclick = (e) => { e.stopPropagation(); moveLayer(doc, layer.id, -1); render(); renderLayers(); };
    lock.onclick = (e) => { e.stopPropagation(); layer.locked = !layer.locked; renderLayers(); };
    row.onclick = () => { activeId = layer.id; colorSnapshot = null; renderLayers(); renderPanel(); };
    list.appendChild(row);
  });
}

// ---------- Panels ----------
function slider(label, min, max, value, oninput) {
  const wrap = document.createElement('div');
  wrap.innerHTML = `<label>${label}: <span>${value}</span></label>`;
  const input = document.createElement('input');
  input.type = 'range'; input.min = min; input.max = max; input.value = value;
  input.oninput = () => { wrap.querySelector('span').textContent = input.value; oninput(+input.value); };
  wrap.appendChild(input); return wrap;
}
function select(label, options, value, onchange) {
  const wrap = document.createElement('div');
  wrap.innerHTML = `<label>${label}</label>`;
  const sel = document.createElement('select');
  options.forEach((o) => { const opt = document.createElement('option'); opt.value = o; opt.textContent = o; sel.appendChild(opt); });
  sel.value = value; sel.onchange = () => onchange(sel.value);
  wrap.appendChild(sel); return wrap;
}
function button(label, onclick, primary) {
  const b = document.createElement('button'); b.textContent = label;
  if (primary) b.className = 'primary'; b.onclick = onclick; return b;
}
function ensureRaster() {
  const layer = activeLayer();
  if (!layer || !layer.canvas) { status('Select a photo/drawing layer first.'); return null; }
  if (layer.locked) { status('Layer is locked.'); return null; }
  return layer;
}
function pixelOp(fn) {
  const layer = ensureRaster(); if (!layer) return;
  const g = layer.canvas.getContext('2d');
  const img = g.getImageData(0, 0, doc.width, doc.height);
  fn(img.data); g.putImageData(img, 0, 0); render();
}

function renderPanel() {
  const panel = $('panel'); panel.innerHTML = '';
  const title = document.createElement('h3');
  title.textContent = TOOLS.find(([id]) => id === tool)[1];
  panel.appendChild(title);
  const layer = activeLayer();

  if (tool === 'layers' && layer) {
    panel.append(
      slider('Opacity %', 0, 100, Math.round(layer.opacity * 100), (v) => { layer.opacity = v / 100; render(); }),
      select('Blend mode', BLEND_MODES, layer.blend, (v) => { layer.blend = v; render(); }),
    );
  }
  if (tool === 'color') {
    const opts = {};
    const apply = () => {
      const l = ensureRaster(); if (!l) return;
      const g = l.canvas.getContext('2d');
      if (!colorSnapshot) colorSnapshot = g.getImageData(0, 0, doc.width, doc.height);
      const img = new ImageData(new Uint8ClampedArray(colorSnapshot.data), doc.width, doc.height);
      adjustPixels(img.data, opts); g.putImageData(img, 0, 0); render();
    };
    for (const [key, label, min, max] of [
      ['brightness', 'Brightness', -100, 100], ['contrast', 'Contrast', -100, 100],
      ['exposure', 'Exposure', -150, 150], ['saturation', 'Saturation', -100, 100],
      ['warmth', 'Warmth', -60, 60], ['tint', 'Tint', -60, 60],
      ['highlights', 'Highlights', -80, 80], ['shadows', 'Shadows', -80, 80],
    ]) panel.append(slider(label, min, max, 0, (v) => { opts[key] = v; apply(); }));
    const row = document.createElement('div'); row.className = 'row';
    Object.keys(FILTERS).forEach((name) => row.append(button(name, () => {
      Object.assign(opts, FILTERS[name]); apply();
    })));
    panel.append(row, button('Apply adjustments', () => { colorSnapshot = null; status('Adjustments applied.'); }, true));
  }
  if (tool === 'cutout') {
    panel.append(
      slider('Tolerance', 5, 140, cutout.tolerance, (v) => cutout.tolerance = v),
      slider('Feather', 0, 1, cutout.feather, (v) => cutout.feather = v),
      select('Refine brush', ['auto', 'erase', 'restore-note'], cutout.mode, (v) => cutout.mode = v),
      button('Remove background', () => pixelOp((d) => removeBackground(d, doc.width, doc.height, cutout.tolerance, cutout.feather)), true),
    );
    const note = document.createElement('p'); note.className = 'muted';
    note.textContent = 'Edge-aware removal runs locally. Use the erase refine brush on the canvas to clean edges; export PNG/WebP keeps transparency.';
    panel.append(note);
  }
  if (tool === 'retouch') {
    panel.append(
      select('Tool', ['smooth', 'heal', 'whiten', 'sharpen', 'redeye'], retouch.op, (v) => retouch.op = v),
      slider('Brush size', 8, 220, retouch.size, (v) => retouch.size = v),
      slider('Strength %', 5, 100, retouch.strength * 100, (v) => retouch.strength = v / 100),
    );
    const note = document.createElement('p'); note.className = 'muted';
    note.textContent = 'Paint on the canvas: smooth skin, heal blemishes, whiten, sharpen, fix red eye.';
    panel.append(note);
  }
  if (tool === 'draw' || tool === 'markup') {
    const state = tool === 'draw' ? brush : markup;
    const colorWrap = document.createElement('div');
    colorWrap.innerHTML = '<label>Color</label>';
    const color = document.createElement('input'); color.type = 'color'; color.value = state.color;
    color.oninput = () => state.color = color.value;
    colorWrap.append(color); panel.append(colorWrap);
    panel.append(slider('Brush / stroke size', 1, 120, state.size, (v) => state.size = v));
    if (tool === 'draw') panel.append(
      select('Mode', ['brush', 'eraser', 'rect', 'ellipse', 'line', 'arrow', 'star'], brush.mode, (v) => brush.mode = v),
      slider('Opacity %', 5, 100, brush.opacity * 100, (v) => brush.opacity = v / 100),
    );
    else {
      const badgeWrap = document.createElement('div');
      badgeWrap.innerHTML = '<label>Badge text (click canvas to place)</label>';
      const badge = document.createElement('input'); badge.type = 'text'; badge.value = markup.badge;
      badge.oninput = () => markup.badge = badge.value;
      badgeWrap.append(badge); panel.append(badgeWrap);
    }
  }
  if (tool === 'text') {
    const l = layer?.kind === 'text' ? layer : null;
    const note = document.createElement('p'); note.className = 'muted';
    note.textContent = l ? 'Editing the selected text layer. Drag on canvas to move it.' : 'Add a text layer with + Text below, then style it here.';
    panel.append(note);
    if (l) {
      const textWrap = document.createElement('div');
      textWrap.innerHTML = '<label>Text</label>';
      const input = document.createElement('input'); input.type = 'text'; input.value = l.text;
      input.oninput = () => { l.text = input.value; render(); };
      textWrap.append(input); panel.append(textWrap);
      const colorWrap = document.createElement('div');
      colorWrap.innerHTML = '<label>Color</label>';
      const color = document.createElement('input'); color.type = 'color'; color.value = l.color;
      color.oninput = () => { l.color = color.value; render(); };
      colorWrap.append(color); panel.append(colorWrap);
      panel.append(
        slider('Font size', 14, 220, l.fontSize, (v) => { l.fontSize = v; render(); }),
        select('Curve', TEXT_CURVES, l.curve, (v) => { l.curve = v; render(); }),
        slider('Curve radius', 90, 700, l.radius, (v) => { l.radius = v; render(); }),
        select('Font', ['Segoe UI', 'Arial', 'Georgia', 'Verdana', 'Impact', 'Comic Sans MS'], l.font, (v) => { l.font = v; render(); }),
      );
      const row = document.createElement('div'); row.className = 'row';
      row.append(
        button('Bold', () => { l.bold = !l.bold; render(); }),
        button('Stroke', () => { l.stroke = l.stroke ? null : '#111111'; render(); }),
        button('Shadow', () => { l.shadow = l.shadow ? null : 'rgba(0,0,0,.55)'; render(); }),
        button('Highlight', () => { l.highlight = l.highlight ? null : '#ffd32a'; render(); }),
      );
      panel.append(row);
    }
  }
  if (tool === 'shapecrop') {
    const colorWrap = document.createElement('div');
    colorWrap.innerHTML = '<label>Border color</label>';
    const color = document.createElement('input'); color.type = 'color'; color.value = shapeCrop.borderColor;
    color.oninput = () => shapeCrop.borderColor = color.value;
    colorWrap.append(color);
    panel.append(
      select('Shape', SHAPES, shapeCrop.shape, (v) => shapeCrop.shape = v),
      slider('Border px', 0, 60, shapeCrop.border, (v) => shapeCrop.border = v),
      colorWrap,
      button('Apply shape crop', () => pixelOp((d) => {
        const hex = shapeCrop.borderColor;
        const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
        applyShapeMask(d, doc.width, doc.height, shapeCrop.shape, shapeCrop.border, rgb);
      }), true),
    );
  }
  if (tool === 'flare') {
    panel.append(
      select('Flare type', FLARES, flare.type, (v) => flare.type = v),
      slider('Size', 60, 800, flare.size, (v) => flare.size = v),
      slider('Hue', 0, 360, flare.hue, (v) => flare.hue = v),
      slider('Opacity %', 5, 100, flare.opacity * 100, (v) => flare.opacity = v / 100),
    );
    const note = document.createElement('p'); note.className = 'muted';
    note.textContent = 'Click on the canvas to place the lens flare.';
    panel.append(note);
  }
}

// ---------- Canvas interaction ----------
let drawing = null;
function stagePoint(event) {
  const rect = stage.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (doc.width / rect.width),
    y: (event.clientY - rect.top) * (doc.height / rect.height),
  };
}
stage.addEventListener('pointerdown', (event) => {
  if (!doc) return;
  const p = stagePoint(event);
  const layer = activeLayer();
  if (tool === 'flare') {
    pixelOp((d) => applyFlare(d, doc.width, doc.height, p.x, p.y, flare.size, flare.type, flare.hue, flare.opacity));
    return;
  }
  if (tool === 'text' && layer?.kind === 'text') { drawing = { kind: 'move-text', dx: layer.x - p.x, dy: layer.y - p.y }; return; }
  if (tool === 'markup' && event.shiftKey) {
    const badge = createLayer('text', 'Badge', {
      text: markup.badge || '!', x: p.x, y: p.y, fontSize: 54, color: '#111111',
      font: 'Segoe UI', bold: true, curve: 'none', radius: 260, highlight: markup.color, stroke: null, shadow: null,
    });
    doc.layers.push(badge); activeId = badge.id; render(); renderLayers(); return;
  }
  const raster = ensureRaster(); if (!raster) return;
  drawing = { kind: tool, last: p, start: p };
  paintAt(p, p);
});
stage.addEventListener('pointermove', (event) => {
  if (!drawing || !doc) return;
  const p = stagePoint(event);
  if (drawing.kind === 'move-text') {
    const layer = activeLayer(); layer.x = p.x + drawing.dx; layer.y = p.y + drawing.dy; render(); return;
  }
  paintAt(drawing.last, p);
  drawing.last = p;
});
window.addEventListener('pointerup', () => {
  if (drawing && tool === 'draw' && ['rect', 'ellipse', 'line', 'arrow', 'star'].includes(brush.mode) && drawing.start) {
    const layer = createLayer('shape', brush.mode[0].toUpperCase() + brush.mode.slice(1), {
      shape: brush.mode,
      x: Math.min(drawing.start.x, drawing.last.x), y: Math.min(drawing.start.y, drawing.last.y),
      w: Math.abs(drawing.last.x - drawing.start.x), h: Math.abs(drawing.last.y - drawing.start.y),
      fill: brush.color, stroke: brush.color, strokeWidth: Math.max(1, brush.size / 6),
    });
    if (brush.mode === 'line' || brush.mode === 'arrow') {
      layer.x = drawing.start.x; layer.y = drawing.start.y;
      layer.w = drawing.last.x - drawing.start.x; layer.h = drawing.last.y - drawing.start.y;
    }
    doc.layers.push(layer); activeId = layer.id; render(); renderLayers();
  }
  drawing = null;
});
function paintAt(from, to) {
  const layer = activeLayer(); if (!layer?.canvas || layer.locked) return;
  if (tool === 'retouch') {
    pixelOp((d) => retouchRegion(d, doc.width, doc.height, to.x, to.y, retouch.size / 2, retouch.op, retouch.strength));
    return;
  }
  if (tool === 'cutout') {
    if (cutout.mode !== 'erase') return;
    const g = layer.canvas.getContext('2d');
    g.save(); g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.arc(to.x, to.y, brush.size / 2, 0, Math.PI * 2); g.fill(); g.restore();
    render(); return;
  }
  if (tool !== 'draw' && tool !== 'markup') return;
  if (tool === 'draw' && !['brush', 'eraser'].includes(brush.mode)) return;
  const state = tool === 'draw' ? brush : markup;
  const g = layer.canvas.getContext('2d');
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.lineWidth = state.size;
  g.globalAlpha = tool === 'draw' ? brush.opacity : 1;
  if (tool === 'draw' && brush.mode === 'eraser') g.globalCompositeOperation = 'destination-out';
  g.strokeStyle = state.color;
  g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(to.x, to.y); g.stroke();
  g.restore(); render();
}

// ---------- Header / layer actions ----------
const nav = $('tools');
TOOLS.forEach(([id, label]) => {
  const b = document.createElement('button');
  b.textContent = label; b.dataset.tool = id;
  if (id === tool) b.className = 'active';
  b.onclick = () => {
    tool = id; colorSnapshot = null;
    nav.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x.dataset.tool === id));
    renderPanel();
  };
  nav.appendChild(b);
});
let pendingLayerPhoto = false;
$('openBtn').onclick = () => { pendingLayerPhoto = false; $('fileInput').click(); };
$('homeOpen').onclick = $('openBtn').onclick;
$('addImageLayer').onclick = () => { if (!doc) return status('Open a photo first.'); pendingLayerPhoto = true; $('fileInput').click(); };
$('fileInput').onchange = (e) => { if (e.target.files[0]) openPhoto(e.target.files[0], pendingLayerPhoto); e.target.value = ''; };
function blank() {
  newDocument(1600, 1200);
  const c = makeCanvas(1600, 1200);
  const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 1600, 1200);
  addRasterLayer('Background', c);
  status('Blank canvas 1600×1200');
}
$('blankBtn').onclick = blank; $('homeBlank').onclick = blank;
$('addTextLayer').onclick = () => {
  if (!doc) return status('Open a photo first.');
  const layer = createLayer('text', 'Text', {
    text: 'Your text', x: doc.width / 2, y: doc.height / 2, fontSize: 96,
    color: '#ffffff', font: 'Segoe UI', bold: true, curve: 'none', radius: 300,
    stroke: '#111111', shadow: 'rgba(0,0,0,.55)', highlight: null,
  });
  doc.layers.push(layer); activeId = layer.id; tool = 'text';
  nav.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x.dataset.tool === 'text'));
  render(); renderLayers(); renderPanel();
};
$('addShapeLayer').onclick = () => {
  if (!doc) return status('Open a photo first.');
  const layer = createLayer('shape', 'Shape', {
    shape: 'rect', x: doc.width / 2 - 220, y: doc.height / 2 - 140, w: 440, h: 280,
    fill: '#4f8cff', stroke: '#ffffff', strokeWidth: 6,
  });
  doc.layers.push(layer); activeId = layer.id; render(); renderLayers();
};
$('duplicateLayer').onclick = () => {
  const layer = activeLayer(); if (!layer) return;
  const copy = { ...layer, id: Date.now() + Math.random(), name: layer.name + ' copy' };
  if (layer.canvas) { copy.canvas = makeCanvas(doc.width, doc.height); copy.canvas.getContext('2d').drawImage(layer.canvas, 0, 0); }
  doc.layers.push(copy); activeId = copy.id; render(); renderLayers();
};
$('deleteLayer').onclick = () => {
  if (!doc || !activeId) return;
  doc.layers = doc.layers.filter((l) => l.id !== activeId);
  activeId = doc.layers.at(-1)?.id ?? null;
  render(); renderLayers(); renderPanel();
};
$('themeBtn').onclick = () => document.body.classList.toggle('light');

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
$('exportBtn').onclick = () => {
  if (!doc) return status('Nothing to export yet.');
  const format = $('exportFormat').value;
  const out = makeCanvas(doc.width, doc.height);
  const g = out.getContext('2d');
  if (format === 'jpeg') { g.fillStyle = '#ffffff'; g.fillRect(0, 0, doc.width, doc.height); }
  render(g);
  out.toBlob((blob) => { download(blob, `layercraft-export.${format === 'jpeg' ? 'jpg' : format}`); status('Exported ' + format.toUpperCase()); },
    'image/' + format, format === 'webp' ? 1 : 0.92);
};
function saveProject() {
  if (!doc) return status('Nothing to save yet.');
  const layers = doc.layers.map(({ canvas, ...rest }) => ({
    ...rest, image: canvas ? canvas.toDataURL('image/png') : undefined,
  }));
  download(new Blob([serializeProject({ ...doc, layers })], { type: 'application/json' }), 'project.layercraft');
  status('Project saved (editable layers preserved).');
}
$('saveProjectBtn').onclick = saveProject;
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveProject(); }
});
$('openProjectBtn').onclick = () => $('projectInput').click();
$('projectInput').onchange = async (e) => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    const parsed = parseProject(await file.text());
    newDocument(parsed.width, parsed.height);
    for (const saved of parsed.layers) {
      const { image, ...layer } = saved;
      if (image) {
        const img = new Image();
        await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = image; });
        layer.canvas = makeCanvas(doc.width, doc.height);
        layer.canvas.getContext('2d').drawImage(img, 0, 0);
      }
      doc.layers.push(layer);
    }
    activeId = doc.layers.at(-1)?.id ?? null;
    render(); renderLayers(); renderPanel();
    status('Project opened: ' + file.name);
  } catch (err) { status('Could not open project: ' + err.message); }
};
stage.addEventListener('dragover', (e) => e.preventDefault());
stage.addEventListener('drop', (e) => {
  e.preventDefault();
  const file = e.dataTransfer.files[0];
  if (file) openPhoto(file, !!doc);
});
renderPanel();
