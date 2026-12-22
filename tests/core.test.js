import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkImportBounds, adjustPixels, FILTERS, blendPixel, compositeOver,
  removeBackground, shapeContains, applyShapeMask, retouchRegion,
  flareIntensity, applyFlare, hslToRgb, curvedTextLayout,
  createDocument, createLayer, serializeProject, parseProject, moveLayer,
} from '../src/core/core.js';

const px = (r, g, b, a = 255) => new Uint8ClampedArray([r, g, b, a]);

test('import bounds reject oversized and invalid images', () => {
  assert.equal(checkImportBounds(4000, 3000).ok, true);
  assert.equal(checkImportBounds(20000, 10).ok, false);
  assert.equal(checkImportBounds(10000, 10000).ok, false);
  assert.equal(checkImportBounds(0, 10).ok, false);
});

test('brightness and exposure raise pixel values', () => {
  const d = adjustPixels(px(100, 100, 100), { brightness: 30 });
  assert.ok(d[0] > 125);
  const e = adjustPixels(px(60, 60, 60), { exposure: 100 });
  assert.ok(e[0] >= 118);
});

test('saturation -100 makes gray, filters exist', () => {
  const d = adjustPixels(px(200, 40, 40), { saturation: -100 });
  assert.ok(Math.abs(d[0] - d[1]) <= 1 && Math.abs(d[1] - d[2]) <= 1);
  assert.ok(FILTERS.mono && FILTERS.vivid && FILTERS.noir);
});

test('warmth shifts red up and blue down', () => {
  const d = adjustPixels(px(120, 120, 120), { warmth: 25 });
  assert.ok(d[0] > 120 && d[2] < 120);
});

test('blend modes multiply/screen/overlay', () => {
  assert.deepEqual(blendPixel('multiply', [255, 128, 0], [255, 255, 255]), [255, 128, 0]);
  assert.deepEqual(blendPixel('screen', [0, 0, 0], [10, 20, 30]), [10, 20, 30]);
  assert.deepEqual(blendPixel('darken', [90, 200, 5], [100, 100, 100]), [90, 100, 5]);
});

test('composite respects opacity and alpha', () => {
  const base = px(0, 0, 0);
  compositeOver(base, px(255, 255, 255), 0.5, 'normal');
  assert.ok(base[0] >= 126 && base[0] <= 129);
  const base2 = px(10, 10, 10);
  compositeOver(base2, px(255, 0, 0, 0), 1, 'normal');
  assert.equal(base2[0], 10);
});

test('background removal clears border color, keeps subject', () => {
  const w = 20, h = 20;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const subject = x >= 7 && x < 13 && y >= 7 && y < 13;
    data[i] = subject ? 220 : 30; data[i + 1] = subject ? 40 : 30;
    data[i + 2] = subject ? 40 : 200; data[i + 3] = 255;
  }
  removeBackground(data, w, h, 42, 0);
  assert.equal(data[3], 0); // corner removed
  const center = (10 * w + 10) * 4;
  assert.equal(data[center + 3], 255); // subject kept
});

test('shape masks contain center, reject corners', () => {
  for (const s of ['circle', 'rounded', 'hexagon', 'star', 'heart']) {
    assert.equal(shapeContains(s, 0, 0), true, s);
    assert.equal(shapeContains(s, 0.99, 0.99), false, s);
  }
});

test('shape mask makes corners transparent and draws border', () => {
  const w = 40, h = 40;
  const data = new Uint8ClampedArray(w * h * 4).fill(200);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  applyShapeMask(data, w, h, 'circle', 3, [255, 0, 0]);
  assert.equal(data[3], 0);
  const center = (20 * w + 20) * 4;
  assert.equal(data[center + 3], 255);
});

test('retouch whiten brightens, redeye reduces red', () => {
  const w = 10, h = 10;
  const d1 = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < d1.length; i += 4) { d1[i] = 120; d1[i + 1] = 110; d1[i + 2] = 100; d1[i + 3] = 255; }
  retouchRegion(d1, w, h, 5, 5, 4, 'whiten', 0.9);
  assert.ok(d1[(5 * w + 5) * 4] > 140);
  const d2 = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < d2.length; i += 4) { d2[i] = 220; d2[i + 1] = 60; d2[i + 2] = 60; d2[i + 3] = 255; }
  retouchRegion(d2, w, h, 5, 5, 4, 'redeye', 0.9);
  assert.ok(d2[(5 * w + 5) * 4] < 180);
});

test('retouch smooth reduces local variance', () => {
  const w = 12, h = 12;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const v = (x + y) % 2 ? 60 : 200;
    data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
  }
  retouchRegion(data, w, h, 6, 6, 5, 'smooth', 1);
  const center = data[(6 * w + 6) * 4];
  assert.ok(center > 90 && center < 175);
});

test('lens flare adds light at center, types differ', () => {
  assert.ok(flareIntensity('sun', 0, 0, 100) > 0.9);
  assert.ok(flareIntensity('halo', 55, 0, 100) > flareIntensity('halo', 0, 0, 100));
  const w = 30, h = 30;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  applyFlare(data, w, h, 15, 15, 12, 'classic', 45, 0.9);
  assert.ok(data[(15 * w + 15) * 4] > 60);
});

test('hsl conversion primaries', () => {
  const [r, g, b] = hslToRgb(0, 100, 50);
  assert.ok(r > 250 && g < 5 && b < 5);
});

test('curved text layout bends arch and smile opposite ways', () => {
  const arch = curvedTextLayout('HELLO', 'arch', 200);
  const smile = curvedTextLayout('HELLO', 'smile', 200);
  assert.equal(arch.length, 5);
  assert.notEqual(Math.sign(arch[0].y - arch[2].y), Math.sign(smile[0].y - smile[2].y));
  const half = curvedTextLayout('ABC', 'halfcircle', 200);
  assert.ok(Math.abs(half[0].angle) > 1.2);
});

test('project serialize/parse round-trip and layer reorder', () => {
  const doc = createDocument(800, 600);
  const a = createLayer('image', 'Photo');
  const b = createLayer('text', 'Title', { text: 'Hi', curve: 'arch' });
  doc.layers.push(a, b);
  const back = parseProject(serializeProject(doc));
  assert.equal(back.layers.length, 2);
  assert.equal(back.layers[1].text, 'Hi');
  assert.equal(moveLayer(doc, a.id, 1), true);
  assert.equal(doc.layers[0].id, b.id);
  assert.equal(moveLayer(doc, b.id, -1), false);
  assert.throws(() => parseProject('{"app":"Other","layers":[]}'));
});
