// LayerCraft core engine — pure, dependency-free, testable.
// Developer: Yeasin Arafat Sadiq — https://www.sadiqtbh.dev
// 100% offline: no telemetry, no accounts, no network requests, no AI models.
// Every tool is deterministic image processing on RGBA pixel buffers.

export const VERSION = '1.2.2';
export const MAX_PIXELS = 64_000_000; // import bound (hardened in 1.2.2)
export const MAX_DIMENSION = 16384;

export function checkImportBounds(width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0)
    return { ok: false, reason: 'invalid dimensions' };
  if (width > MAX_DIMENSION || height > MAX_DIMENSION)
    return { ok: false, reason: 'dimension too large' };
  if (width * height > MAX_PIXELS) return { ok: false, reason: 'image too large' };
  return { ok: true };
}

const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

// ---- Color & tone adjustments (brightness/contrast/exposure/saturation/
// warmth/tint/highlights/shadows), applied in place to an RGBA buffer.
export function adjustPixels(data, opts = {}) {
  const {
    brightness = 0, contrast = 0, exposure = 0, saturation = 0,
    warmth = 0, tint = 0, highlights = 0, shadows = 0,
  } = opts;
  const expMul = Math.pow(2, exposure / 100);
  const conMul = (259 * (contrast + 255)) / (255 * (259 - contrast)) || 1;
  const satMul = 1 + saturation / 100;
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i], g = data[i + 1], b = data[i + 2];
    r *= expMul; g *= expMul; b *= expMul;
    r = conMul * (r - 128) + 128 + brightness;
    g = conMul * (g - 128) + 128 + brightness;
    b = conMul * (b - 128) + 128 + brightness;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = lum + (r - lum) * satMul;
    g = lum + (g - lum) * satMul;
    b = lum + (b - lum) * satMul;
    r += warmth; b -= warmth; g += tint;
    const t = lum / 255;
    const hi = highlights * t * t;
    const sh = shadows * (1 - t) * (1 - t);
    r += hi + sh; g += hi + sh; b += hi + sh;
    data[i] = clamp255(r); data[i + 1] = clamp255(g); data[i + 2] = clamp255(b);
  }
  return data;
}

export const FILTERS = {
  none: {},
  vivid: { saturation: 35, contrast: 18 },
  mono: { saturation: -100, contrast: 12 },
  warm: { warmth: 22, saturation: 10 },
  cool: { warmth: -22, tint: 6 },
  fade: { contrast: -28, brightness: 14, saturation: -18 },
  noir: { saturation: -100, contrast: 42, shadows: -18 },
};

// ---- Blend modes for the layer stack.
export function blendPixel(mode, base, top) {
  const [br, bg, bb] = base, [tr, tg, tb] = top;
  const f = {
    normal: (b, t) => t,
    multiply: (b, t) => (b * t) / 255,
    screen: (b, t) => 255 - ((255 - b) * (255 - t)) / 255,
    overlay: (b, t) => (b < 128 ? (2 * b * t) / 255 : 255 - (2 * (255 - b) * (255 - t)) / 255),
    darken: (b, t) => Math.min(b, t),
    lighten: (b, t) => Math.max(b, t),
    difference: (b, t) => Math.abs(b - t),
    softlight: (b, t) => {
      const bt = b / 255, tt = t / 255;
      return 255 * ((1 - 2 * tt) * bt * bt + 2 * tt * bt);
    },
  }[mode] || ((b, t) => t);
  return [clamp255(f(br, tr)), clamp255(f(bg, tg)), clamp255(f(bb, tb))];
}
export const BLEND_MODES = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'difference', 'softlight'];

// Composite one RGBA layer over another with opacity + blend mode.
export function compositeOver(base, top, opacity = 1, mode = 'normal') {
  for (let i = 0; i < base.length; i += 4) {
    const ta = (top[i + 3] / 255) * opacity;
    if (ta <= 0) continue;
    const blended = blendPixel(mode, [base[i], base[i + 1], base[i + 2]], [top[i], top[i + 1], top[i + 2]]);
    base[i] = clamp255(blended[0] * ta + base[i] * (1 - ta));
    base[i + 1] = clamp255(blended[1] * ta + base[i + 1] * (1 - ta));
    base[i + 2] = clamp255(blended[2] * ta + base[i + 2] * (1 - ta));
    base[i + 3] = clamp255(255 * (ta + (base[i + 3] / 255) * (1 - ta)));
  }
  return base;
}

// ---- Edge-aware background removal: flood fill from the borders through
// pixels close to the border color, then feather the alpha edge.
export function removeBackground(data, width, height, tolerance = 42, feather = 1) {
  const total = width * height;
  const visited = new Uint8Array(total);
  const queue = [];
  const border = [0, 0, 0, 0];
  let samples = 0;
  const sample = (x, y) => {
    const i = (y * width + x) * 4;
    border[0] += data[i]; border[1] += data[i + 1]; border[2] += data[i + 2]; samples++;
  };
  for (let x = 0; x < width; x += Math.max(1, width >> 4)) { sample(x, 0); sample(x, height - 1); }
  for (let y = 0; y < height; y += Math.max(1, height >> 4)) { sample(0, y); sample(width - 1, y); }
  border[0] /= samples; border[1] /= samples; border[2] /= samples;
  const close = (idx) => {
    const i = idx * 4;
    const dr = data[i] - border[0], dg = data[i + 1] - border[1], db = data[i + 2] - border[2];
    return Math.sqrt(dr * dr + dg * dg + db * db) <= tolerance;
  };
  for (let x = 0; x < width; x++) { queue.push(x, (height - 1) * width + x); }
  for (let y = 0; y < height; y++) { queue.push(y * width, y * width + width - 1); }
  while (queue.length) {
    const idx = queue.pop();
    if (visited[idx] || !close(idx)) continue;
    visited[idx] = 1;
    const x = idx % width, y = (idx / width) | 0;
    if (x > 0) queue.push(idx - 1);
    if (x < width - 1) queue.push(idx + 1);
    if (y > 0) queue.push(idx - width);
    if (y < height - 1) queue.push(idx + width);
  }
  for (let idx = 0; idx < total; idx++) if (visited[idx]) data[idx * 4 + 3] = 0;
  if (feather > 0) {
    const alpha = new Uint8Array(total);
    for (let idx = 0; idx < total; idx++) alpha[idx] = data[idx * 4 + 3];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (!alpha[idx]) continue;
      const nearRemoved =
        (x > 0 && !alpha[idx - 1]) || (x < width - 1 && !alpha[idx + 1]) ||
        (y > 0 && !alpha[idx - width]) || (y < height - 1 && !alpha[idx + width]);
      if (nearRemoved) data[idx * 4 + 3] = Math.round(alpha[idx] * 0.55);
    }
  }
  return data;
}

// ---- Shape crop masks (circle, rounded, star, heart, hexagon) with border.
export function shapeContains(shape, nx, ny) {
  // nx, ny in [-1, 1]
  switch (shape) {
    case 'circle': return nx * nx + ny * ny <= 1;
    case 'rounded': {
      const r = 0.28, ax = Math.abs(nx), ay = Math.abs(ny);
      if (ax <= 1 - r || ay <= 1 - r) return ax <= 1 && ay <= 1;
      const dx = ax - (1 - r), dy = ay - (1 - r);
      return dx * dx + dy * dy <= r * r;
    }
    case 'hexagon': return Math.abs(ny) <= 0.866 && Math.abs(nx) * 0.866 + Math.abs(ny) * 0.5 <= 0.866;
    case 'star': {
      const ang = Math.atan2(ny, nx);
      const rad = Math.sqrt(nx * nx + ny * ny);
      const edge = 0.62 + 0.38 * Math.abs(Math.cos(2.5 * ang));
      return rad <= edge;
    }
    case 'heart': {
      const x = nx * 1.15, y = -ny * 1.15 + 0.25;
      const a = x * x + y * y - 1;
      return a * a * a - x * x * y * y * y <= 0;
    }
    default: return true;
  }
}
export const SHAPES = ['circle', 'rounded', 'hexagon', 'star', 'heart'];

export function applyShapeMask(data, width, height, shape, borderPx = 0, borderColor = [255, 255, 255]) {
  const cx = width / 2, cy = height / 2;
  const scale = Math.min(cx, cy);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    const nx = (x - cx) / scale, ny = (y - cy) / scale;
    if (!shapeContains(shape, nx, ny)) { data[i + 3] = 0; continue; }
    if (borderPx > 0) {
      const inner = borderPx / scale;
      const shrink = 1 - inner;
      if (!shapeContains(shape, nx / shrink, ny / shrink)) {
        data[i] = borderColor[0]; data[i + 1] = borderColor[1]; data[i + 2] = borderColor[2]; data[i + 3] = 255;
      }
    }
  }
  return data;
}

// ---- Retouch operations on a circular brush region.
export function retouchRegion(data, width, height, cx, cy, radius, op, strength = 0.6) {
  const x0 = Math.max(0, Math.floor(cx - radius)), x1 = Math.min(width - 1, Math.ceil(cx + radius));
  const y0 = Math.max(0, Math.floor(cy - radius)), y1 = Math.min(height - 1, Math.ceil(cy + radius));
  const src = new Uint8ClampedArray(data);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const d = Math.hypot(x - cx, y - cy);
    if (d > radius) continue;
    const fall = (1 - d / radius) * strength;
    const i = (y * width + x) * 4;
    if (op === 'smooth' || op === 'heal') {
      // local average (skin smooth / blemish heal approximation)
      let r = 0, g = 0, b = 0, n = 0;
      const rad = op === 'heal' ? 6 : 3;
      for (let yy = Math.max(0, y - rad); yy <= Math.min(height - 1, y + rad); yy++)
        for (let xx = Math.max(0, x - rad); xx <= Math.min(width - 1, x + rad); xx++) {
          const j = (yy * width + xx) * 4;
          r += src[j]; g += src[j + 1]; b += src[j + 2]; n++;
        }
      data[i] = clamp255(src[i] + (r / n - src[i]) * fall);
      data[i + 1] = clamp255(src[i + 1] + (g / n - src[i + 1]) * fall);
      data[i + 2] = clamp255(src[i + 2] + (b / n - src[i + 2]) * fall);
    } else if (op === 'whiten') {
      data[i] = clamp255(src[i] + (255 - src[i]) * fall * 0.5);
      data[i + 1] = clamp255(src[i + 1] + (255 - src[i + 1]) * fall * 0.5);
      data[i + 2] = clamp255(src[i + 2] + (255 - src[i + 2]) * fall * 0.5);
    } else if (op === 'sharpen') {
      const j = (y * width + Math.min(width - 1, x + 1)) * 4;
      for (let c = 0; c < 3; c++)
        data[i + c] = clamp255(src[i + c] + (src[i + c] - src[j + c]) * fall * 1.6);
    } else if (op === 'redeye') {
      if (src[i] > src[i + 1] * 1.4 && src[i] > src[i + 2] * 1.4) {
        const avg = (src[i + 1] + src[i + 2]) / 2;
        data[i] = clamp255(src[i] + (avg - src[i]) * Math.min(1, fall * 1.6));
      }
    }
  }
  return data;
}

// ---- Lens flares (Classic, Sun, Streak, Halo, Spark, Orbs).
export const FLARES = ['classic', 'sun', 'streak', 'halo', 'spark', 'orbs'];
export function flareIntensity(type, dx, dy, size) {
  const d = Math.hypot(dx, dy) / Math.max(1, size);
  switch (type) {
    case 'sun': return Math.max(0, 1 - d) ** 2;
    case 'streak': return Math.max(0, 1 - Math.abs(dy) / (size * 0.08)) * Math.max(0, 1 - Math.abs(dx) / size);
    case 'halo': return Math.exp(-((d - 0.55) ** 2) / 0.01);
    case 'spark': {
      const cross = Math.max(Math.max(0, 1 - Math.abs(dx) / (size * 0.05)), Math.max(0, 1 - Math.abs(dy) / (size * 0.05)));
      return cross * Math.max(0, 1 - d);
    }
    case 'orbs': {
      let v = 0;
      for (const [ox, oy, s] of [[0.4, 0.3, 0.18], [-0.5, -0.4, 0.12], [0.15, -0.6, 0.09]]) {
        const dd = Math.hypot(dx / size - ox, dy / size - oy);
        v += Math.exp(-(dd * dd) / (s * s)) * 0.7;
      }
      return Math.min(1, v);
    }
    default: return Math.max(0, 1 - d) ** 3 + Math.exp(-((d - 0.35) ** 2) / 0.008) * 0.6;
  }
}
export function applyFlare(data, width, height, cx, cy, size, type = 'classic', hue = 45, opacity = 0.85) {
  const [fr, fg, fb] = hslToRgb(hue, 90, 72);
  const x0 = Math.max(0, Math.floor(cx - size)), x1 = Math.min(width - 1, Math.ceil(cx + size));
  const y0 = Math.max(0, Math.floor(cy - size)), y1 = Math.min(height - 1, Math.ceil(cy + size));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const v = flareIntensity(type, x - cx, y - cy, size) * opacity;
    if (v <= 0.003) continue;
    const i = (y * width + x) * 4;
    data[i] = clamp255(data[i] + fr * v);
    data[i + 1] = clamp255(data[i + 1] + fg * v);
    data[i + 2] = clamp255(data[i + 2] + fb * v);
  }
  return data;
}
export function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360; s /= 100; l /= 100;
  const f = (p, q, t) => {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255];
}

// ---- Curved text path math (Arch, Smile, Half Circle).
export const TEXT_CURVES = ['none', 'arch', 'smile', 'halfcircle'];
export function curvedTextLayout(text, curve, radius = 220) {
  const chars = [...text];
  if (curve === 'none' || chars.length === 0)
    return chars.map((ch, i) => ({ ch, x: i, y: 0, angle: 0 }));
  const sweep = curve === 'halfcircle' ? Math.PI : Math.PI * 0.7;
  const dir = curve === 'smile' ? 1 : -1;
  return chars.map((ch, i) => {
    const t = chars.length === 1 ? 0.5 : i / (chars.length - 1);
    const ang = dir * (t - 0.5) * sweep;
    return {
      ch,
      x: Math.sin(ang) * radius,
      y: (curve === 'smile' ? -1 : 1) * (1 - Math.cos(ang)) * radius,
      angle: ang,
    };
  });
}

// ---- Document / layer model + project serialization.
let nextId = 1;
export function createLayer(kind, name, props = {}) {
  return {
    id: nextId++, kind, name,
    visible: true, locked: false, opacity: 1, blend: 'normal',
    x: 0, y: 0, scale: 1, rotation: 0,
    ...props,
  };
}
export function createDocument(width, height) {
  const bounds = checkImportBounds(width, height);
  if (!bounds.ok) throw new Error(bounds.reason);
  return { app: 'LayerCraft', version: VERSION, width, height, layers: [] };
}
export function serializeProject(doc) {
  return JSON.stringify({ ...doc, savedBy: 'LayerCraft ' + VERSION, developer: 'Yeasin Arafat Sadiq' });
}
export function parseProject(json) {
  const doc = JSON.parse(json);
  if (doc.app !== 'LayerCraft' || !Array.isArray(doc.layers)) throw new Error('not a LayerCraft project');
  const bounds = checkImportBounds(doc.width, doc.height);
  if (!bounds.ok) throw new Error(bounds.reason);
  if (doc.layers.length > 512) throw new Error('too many layers');
  return doc;
}
export function moveLayer(doc, id, dir) {
  const i = doc.layers.findIndex((l) => l.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= doc.layers.length) return false;
  [doc.layers[i], doc.layers[j]] = [doc.layers[j], doc.layers[i]];
  return true;
}
