import * as THREE from 'three';
import { fbm, mulberry32 } from '../core/Noise.js';

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

/** Convert a greyscale height canvas into a tangent-space normal map. */
export function heightToNormal(canvas, strength = 2.0) {
  const w = canvas.width, h = canvas.height;
  const src = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h * 4);
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
      const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      out[i] = (-dx / l * 0.5 + 0.5) * 255;
      out[i + 1] = (dy / l * 0.5 + 0.5) * 255;
      out[i + 2] = (1 / l * 0.5 + 0.5) * 255;
      out[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export function canvasTex(canvas, { srgb = true, repeat = false, flipY = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.flipY = flipY;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Fill a canvas region with soft value noise (for grime, concrete, etc.). */
export function noiseFill(ctx, w, h, { scale = 0.01, alpha = 0.2, color = [0, 0, 0], seed = 1, octaves = 4, threshold = 0 } = {}) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let n = fbm(x * scale, y * scale, octaves, seed);
      n = Math.max(0, (n - threshold) / (1 - threshold));
      const a = n * alpha;
      const i = (y * w + x) * 4;
      d[i] = d[i] * (1 - a) + color[0] * a;
      d[i + 1] = d[i + 1] * (1 - a) + color[1] * a;
      d[i + 2] = d[i + 2] * (1 - a) + color[2] * a;
    }
  }
  ctx.putImageData(img, 0, 0);
}

export function radialGlowTexture(size = 128, inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, inner);
  grd.addColorStop(0.18, 'rgba(255,255,255,0.55)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.12)');
  grd.addColorStop(1, outer);
  g.fillStyle = grd; g.fillRect(0, 0, size, size);
  return canvasTex(c);
}

export function rotorBlurTexture(blades = 4) {
  const s = 512;
  const c = makeCanvas(s, s);
  const g = c.getContext('2d');
  const img = g.createImageData(s, s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const dx = x - s / 2, dy = y - s / 2;
    const r = Math.hypot(dx, dy) / (s / 2);
    const a = Math.atan2(dy, dx);
    let alpha = 0;
    if (r < 1 && r > 0.06) {
      const streak = 0.55 + 0.45 * Math.pow(Math.abs(Math.sin(a * blades * 0.5)), 6);
      alpha = streak * (0.35 + 0.65 * r) * (1 - Math.pow(r, 14));
      if (r > 0.93) alpha *= 0.9; // faint painted-tip trace
    }
    const i = (y * s + x) * 4;
    const tip = r > 0.93 ? 1 : 0;
    img.data[i] = tip ? 120 : 40; img.data[i + 1] = tip ? 108 : 42; img.data[i + 2] = tip ? 60 : 46;
    img.data[i + 3] = Math.min(255, alpha * 140);
  }
  g.putImageData(img, 0, 0);
  return canvasTex(c);
}

export function concreteTexture(size = 1024, seed = 4, base = [118, 120, 122]) {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  g.fillStyle = `rgb(${base.join(',')})`; g.fillRect(0, 0, size, size);
  noiseFill(g, size, size, { scale: 0.006, alpha: 0.35, color: [70, 72, 74], seed, octaves: 5 });
  noiseFill(g, size, size, { scale: 0.05, alpha: 0.18, color: [160, 160, 158], seed: seed + 5, octaves: 3 });
  noiseFill(g, size, size, { scale: 0.012, alpha: 0.5, color: [40, 38, 36], seed: seed + 9, octaves: 4, threshold: 0.58 });
  // slab joints
  g.strokeStyle = 'rgba(30,30,30,0.55)'; g.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    g.beginPath(); g.moveTo(i * size / 4, 0); g.lineTo(i * size / 4, size); g.stroke();
    g.beginPath(); g.moveTo(0, i * size / 4); g.lineTo(size, i * size / 4); g.stroke();
  }
  return c;
}

export function helipadTexture(size = 1024, label = 'H') {
  const c = concreteTexture(size, 11, [92, 96, 98]);
  const g = c.getContext('2d');
  const cx = size / 2;
  g.strokeStyle = 'rgba(240,240,235,0.92)'; g.lineWidth = size * 0.025;
  g.beginPath(); g.arc(cx, cx, size * 0.36, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(255,200,40,0.9)'; g.lineWidth = size * 0.012;
  g.strokeRect(size * 0.04, size * 0.04, size * 0.92, size * 0.92);
  g.fillStyle = 'rgba(245,245,240,0.95)';
  g.font = `bold ${size * 0.42}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(label, cx, cx + size * 0.02);
  // wear
  noiseFill(g, size, size, { scale: 0.02, alpha: 0.35, color: [80, 80, 80], seed: 77, octaves: 4, threshold: 0.45 });
  return c;
}

export function corrugatedNormal(w = 256, h = 256, waves = 16) {
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = 0.5 + 0.5 * Math.sin((x / w) * Math.PI * 2 * waves);
    const i = (y * w + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return heightToNormal(c, 3.0);
}

/** City building facade with random lit windows (emissive at night). */
export function windowsTexture(seed = 1) {
  const w = 256, h = 512;
  const c = makeCanvas(w, h), e = makeCanvas(w, h);
  const g = c.getContext('2d'), ge = e.getContext('2d');
  const rnd = mulberry32(seed);
  g.fillStyle = '#2a2f36'; g.fillRect(0, 0, w, h);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, w, h);
  const cols = 8, rows = 24;
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
    const x = q * (w / cols) + 4, y = r * (h / rows) + 4;
    const ww = w / cols - 8, hh = h / rows - 7;
    const lit = rnd() < 0.42;
    g.fillStyle = lit ? '#59606b' : '#1a1f27'; g.fillRect(x, y, ww, hh);
    if (lit) {
      const warm = rnd() < 0.75;
      ge.fillStyle = warm ? `rgba(255,${190 + rnd() * 40 | 0},${120 + rnd() * 50 | 0},1)` : 'rgba(190,220,255,1)';
      ge.globalAlpha = 0.5 + rnd() * 0.5; ge.fillRect(x, y, ww, hh); ge.globalAlpha = 1;
    }
  }
  const map = canvasTex(c, { repeat: true });
  const emissive = canvasTex(e, { repeat: true });
  return { map, emissive };
}

/** Simple tileable detail texture for terrain / rock. */
export function detailNoiseCanvas(size = 512, seed = 3, scale = 0.03) {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  // tileable by sampling a torus-mapped fbm
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const a = (x / size) * Math.PI * 2, b = (y / size) * Math.PI * 2;
    const R = size * scale / (Math.PI * 2);
    const n = fbm(Math.cos(a) * R + Math.cos(b) * R * 0.5 + 50, Math.sin(a) * R + Math.sin(b) * R * 0.5 + 50, 5, seed);
    const v = n * 255;
    const i = (y * size + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
