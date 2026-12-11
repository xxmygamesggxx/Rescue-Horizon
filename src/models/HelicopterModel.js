import * as THREE from 'three';
import { LoftBody, PartBuilder, M4 } from './Loft.js';
import { makeCanvas, heightToNormal, canvasTex, noiseFill, radialGlowTexture, rotorBlurTexture } from './Textures.js';

/* ------------------------------------------------------------------------------------------
 * Fuselage station tables (metres). +Z forward, +Y up, +X = left (port) side.
 * ---------------------------------------------------------------------------------------- */
const BODIES = {
  medium: {
    stations: [
      { z: -10.35, w: 0.34, h: 0.46, y: 2.74, nT: 2.2, nB: 2.2 },
      { z: -9.7, w: 0.42, h: 0.54, y: 2.62, nT: 2.3, nB: 2.3 },
      { z: -8.4, w: 0.5, h: 0.6, y: 2.48, nT: 2.4, nB: 2.4 },
      { z: -6.4, w: 0.66, h: 0.74, y: 2.35, nT: 2.5, nB: 2.6 },
      { z: -4.7, w: 0.92, h: 1.0, y: 2.22, nT: 2.6, nB: 2.8 },
      { z: -3.8, w: 1.38, h: 1.42, y: 2.0, nT: 2.8, nB: 3.0 },
      { z: -2.9, w: 1.98, h: 1.88, y: 1.76, nT: 3.2, nB: 3.6 },
      { z: -1.9, w: 2.26, h: 2.08, y: 1.64, nT: 3.6, nB: 4.2 },
      { z: 0.0, w: 2.32, h: 2.12, y: 1.62, nT: 3.8, nB: 4.4 },
      { z: 1.6, w: 2.3, h: 2.1, y: 1.62, nT: 3.6, nB: 4.2 },
      { z: 2.7, w: 2.16, h: 1.98, y: 1.56, nT: 3.0, nB: 3.6 },
      { z: 3.5, w: 1.95, h: 1.72, y: 1.45, nT: 2.6, nB: 3.0 },
      { z: 4.3, w: 1.55, h: 1.28, y: 1.3, nT: 2.3, nB: 2.6 },
      { z: 4.85, w: 1.05, h: 0.86, y: 1.2, nT: 2.1, nB: 2.3 },
      { z: 5.15, w: 0.5, h: 0.42, y: 1.14, nT: 2, nB: 2 },
      { z: 5.28, w: 0.05, h: 0.05, y: 1.12, nT: 2, nB: 2 },
    ],
    rotorR: 8.2, rotorY: 3.72, mastZ: 0.25, chord: 0.53,
    tailR: 1.65, tailPos: [-0.42, 4.05, -10.05],
    finZ: [-9.25, -10.75], finTop: 4.95,
    stab: { z: -9.85, y: 2.78, span: 4.3, chord: 1.0 },
    door: { z0: -1.55, z1: 0.45, v0: 0.585, v1: 0.865 },
    cockpitZ: 3.05, eye: [-0.5, 2.18, 3.0],
    gear: 'wheels', mainGearZ: 2.85, mainGearX: 1.28, tailWheelZ: -8.55,
    searchlight: [-0.32, 0.5, 4.15], flir: [0.0, 0.62, 4.62],
    winch: [-1.02, 2.62, -0.35],
    engines: { x: 0.74, z0: -2.0, z1: 0.95, y: 2.86, r: 0.34 },
    hump: { z0: -2.7, z1: 2.0, w: 1.45, h: 0.72, y: 2.68 },
    windows: 'medium',
  },
  light: {
    stations: [
      { z: -7.35, w: 0.22, h: 0.3, y: 1.98, nT: 2.2, nB: 2.2 },
      { z: -6.6, w: 0.28, h: 0.36, y: 1.92, nT: 2.2, nB: 2.2 },
      { z: -4.5, w: 0.36, h: 0.44, y: 1.82, nT: 2.3, nB: 2.3 },
      { z: -2.7, w: 0.5, h: 0.58, y: 1.72, nT: 2.4, nB: 2.4 },
      { z: -1.95, w: 0.98, h: 1.02, y: 1.56, nT: 2.6, nB: 3.0 },
      { z: -1.3, w: 1.46, h: 1.46, y: 1.36, nT: 3.0, nB: 3.4 },
      { z: -0.2, w: 1.62, h: 1.56, y: 1.31, nT: 3.2, nB: 3.8 },
      { z: 1.0, w: 1.6, h: 1.52, y: 1.3, nT: 3.0, nB: 3.6 },
      { z: 1.85, w: 1.46, h: 1.36, y: 1.22, nT: 2.5, nB: 3.0 },
      { z: 2.55, w: 1.12, h: 1.0, y: 1.1, nT: 2.2, nB: 2.5 },
      { z: 2.98, w: 0.58, h: 0.52, y: 1.0, nT: 2, nB: 2 },
      { z: 3.12, w: 0.05, h: 0.05, y: 0.98, nT: 2, nB: 2 },
    ],
    rotorR: 5.3, rotorY: 2.72, mastZ: 0.05, chord: 0.32,
    tailR: 0.92, tailPos: [-0.26, 2.3, -6.95],
    finZ: [-6.35, -7.4], finTop: 2.95,
    stab: { z: -5.6, y: 1.85, span: 2.4, chord: 0.55 },
    door: { z0: -1.0, z1: 0.55, v0: 0.58, v1: 0.86 },
    cockpitZ: 1.6, eye: [-0.38, 1.78, 1.45],
    gear: 'skids',
    searchlight: [-0.25, 0.55, 1.95], flir: [0.0, 0.62, 2.45],
    winch: [-0.78, 2.04, -0.25],
    engines: { x: 0.36, z0: -1.65, z1: 0.35, y: 2.15, r: 0.24 },
    hump: { z0: -2.0, z1: 0.9, w: 1.05, h: 0.5, y: 2.02 },
    windows: 'light',
  },
};

/* ------------------------------------------------------------------------------------------ */
const mat = {
  metal: () => new THREE.MeshStandardMaterial({ color: 0x3b4045, metalness: 0.85, roughness: 0.38 }),
  darkMetal: () => new THREE.MeshStandardMaterial({ color: 0x1d2024, metalness: 0.7, roughness: 0.45 }),
  chrome: () => new THREE.MeshStandardMaterial({ color: 0xd9dde0, metalness: 1.0, roughness: 0.16 }),
  rubber: () => new THREE.MeshStandardMaterial({ color: 0x121212, metalness: 0.0, roughness: 0.92 }),
  blade: () => new THREE.MeshStandardMaterial({ color: 0x24272a, metalness: 0.35, roughness: 0.5, transparent: true, opacity: 1 }),
  bladeTip: () => new THREE.MeshStandardMaterial({ color: 0xe2b52a, metalness: 0.2, roughness: 0.45, transparent: true, opacity: 1 }),
  interior: () => new THREE.MeshStandardMaterial({ color: 0x2b3035, metalness: 0.2, roughness: 0.8 }),
  interiorLight: () => new THREE.MeshStandardMaterial({ color: 0x5b636b, metalness: 0.15, roughness: 0.7 }),
  seat: () => new THREE.MeshStandardMaterial({ color: 0x1b1e22, metalness: 0.05, roughness: 0.85 }),
  glass: () => new THREE.MeshPhysicalMaterial({ color: 0x0b1014, metalness: 0.0, roughness: 0.04, transparent: true, opacity: 0.35, clearcoat: 1, depthWrite: false, envMapIntensity: 1.6 }),
  lens: () => new THREE.MeshStandardMaterial({ color: 0xfff4dd, emissive: 0xfff1d6, emissiveIntensity: 0, roughness: 0.1 }),
  intake: () => new THREE.MeshStandardMaterial({ color: 0x0c0d0e, metalness: 0.4, roughness: 0.7 }),
};

/* ------------------------------------------------------------------------------------------
 * Livery painter: paints colour, roughness/metalness and panel-line height maps in (u,v)
 * space of the lofted fuselage. Text and emblems are scaled per-station so they read
 * correctly on both sides of the aircraft.
 * ---------------------------------------------------------------------------------------- */
function paintLivery(body, def, livery) {
  const W = 2048, H = 1024;
  const col = makeCanvas(W, H), orm = makeCanvas(W, H), hgt = makeCanvas(W, H);
  const c = col.getContext('2d'), o = orm.getContext('2d'), h = hgt.getContext('2d');
  const X = (z) => body.u(z) * W;
  const Y = (v) => v * H;
  const len = body.zMax - body.zMin;
  const pxPerMz = W / len;

  // base
  c.fillStyle = livery.base; c.fillRect(0, 0, W, H);
  o.fillStyle = `rgb(0,${livery.baseRough ?? 92},0)`; o.fillRect(0, 0, W, H);
  h.fillStyle = 'rgb(128,128,128)'; h.fillRect(0, 0, W, H);

  // mirrored rect helper (v given for +X side, mirrored to -X side as 1 - v)
  const both = (fn) => { fn(false); fn(true); };
  const rectZV = (ctx, z0, z1, v0, v1, mirror) => {
    const a = mirror ? 1 - v1 : v0, b = mirror ? 1 - v0 : v1;
    ctx.fillRect(X(z0), Y(a), X(z1) - X(z0), Y(b) - Y(a));
  };
  const polyZV = (ctx, pts, mirror) => {
    ctx.beginPath();
    pts.forEach(([z, v], i) => { const vv = mirror ? 1 - v : v; i ? ctx.lineTo(X(z), Y(vv)) : ctx.moveTo(X(z), Y(vv)); });
    ctx.closePath(); ctx.fill();
  };

  // belly
  if (livery.belly) {
    const g = c.createLinearGradient(0, Y(0.36), 0, Y(0.64));
    g.addColorStop(0, livery.base); g.addColorStop(0.12, livery.belly); g.addColorStop(0.88, livery.belly); g.addColorStop(1, livery.base);
    c.fillStyle = g; c.fillRect(X(body.zMin + len * 0.28), Y(0.36), W, Y(0.28));
  }
  // upper colour (two-tone schemes)
  if (livery.upper) {
    c.fillStyle = livery.upper;
    c.fillRect(0, 0, W, Y(livery.upperV ?? 0.17));
    c.fillRect(0, Y(1 - (livery.upperV ?? 0.17)), W, H);
  }
  // stripes
  for (const s of livery.stripes || []) {
    c.fillStyle = s.color;
    both((m) => rectZV(c, s.z0, s.z1, s.v0, s.v1, m));
  }
  // tail band
  if (livery.band) {
    c.fillStyle = livery.band.color;
    c.fillRect(X(livery.band.z0), 0, X(livery.band.z1) - X(livery.band.z0), H);
    if (livery.band.edge) {
      c.fillStyle = livery.band.edge;
      c.fillRect(X(livery.band.z1) - 10, 0, 10, H);
      c.fillRect(X(livery.band.z0), 0, 10, H);
    }
  }
  // tail tip colour
  if (livery.tail) { c.fillStyle = livery.tail; c.fillRect(0, 0, X(livery.tailZ ?? body.zMin + 1.6), H); }
  // nose
  if (livery.nose) {
    c.fillStyle = livery.nose;
    c.fillRect(X(livery.noseZ), 0, W, H);
    o.fillStyle = 'rgb(0,120,0)'; o.fillRect(X(livery.noseZ), 0, W, H);
    // anti-glare panel running back over the windscreen frame
    c.beginPath();
    both((m) => polyZV(c, [[livery.noseZ - 1.4, 0.0], [livery.noseZ - 1.4, 0.06], [livery.noseZ, 0.2], [livery.noseZ, 0.0]], m));
  }

  // --- windows (dark glass, very smooth)
  const glass = (pts, mirror) => {
    c.fillStyle = '#0a0f13'; polyZV(c, pts, mirror);
    o.fillStyle = 'rgb(0,12,0)'; polyZV(o, pts, mirror);
    h.fillStyle = 'rgb(118,118,118)'; polyZV(h, pts, mirror);
  };
  const W_ = def.windows === 'light' ? {
    screen: [[1.55, -0.02], [2.72, -0.02], [2.72, 0.2], [1.55, 0.14]],
    side: [[0.3, 0.13], [1.6, 0.13], [2.6, 0.21], [2.2, 0.35], [0.3, 0.33]],
    chin: [[1.9, 0.33], [2.55, 0.28], [2.75, 0.36], [2.1, 0.4]],
    cabin: [[-1.2, 0.14], [0.1, 0.14], [0.1, 0.3], [-1.05, 0.3]],
  } : {
    screen: [[3.42, -0.02], [4.58, -0.02], [4.58, 0.17], [3.42, 0.12]],
    side: [[2.55, 0.12], [3.45, 0.12], [4.3, 0.2], [3.9, 0.3], [2.55, 0.27]],
    chin: [[4.1, 0.3], [4.72, 0.26], [4.95, 0.34], [4.3, 0.39]],
    cabin: [[0.95, 0.15], [2.1, 0.15], [2.1, 0.25], [0.95, 0.25]],
    cabin2: [[-1.3, 0.155], [-0.1, 0.155], [-0.1, 0.25], [-1.3, 0.25]],
    cabin3: [[-2.55, 0.165], [-1.75, 0.165], [-1.75, 0.245], [-2.4, 0.245]],
  };
  // windscreen: drawn across the v=0 seam (both halves)
  both((m) => glass(W_.screen, m));
  for (const key of ['side', 'chin', 'cabin', 'cabin2', 'cabin3']) if (W_[key]) both((m) => glass(W_[key], m));
  // centre windscreen post
  c.fillStyle = livery.nose || '#111'; c.fillRect(X(W_.screen[0][0]), 0, X(W_.screen[1][0]) - X(W_.screen[0][0]), 6);
  c.fillRect(X(W_.screen[0][0]), H - 6, X(W_.screen[1][0]) - X(W_.screen[0][0]), 6);

  // --- text on both sides
  if (livery.text) {
    const t = livery.text;
    const circ = body.circumference(t.z);
    const pxPerMv = H / circ;
    c.save();
    c.font = `900 ${t.size ?? 100}px "Arial Black", Arial, sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const meters = t.height ?? 0.42; // letter height in metres
    const sy = (meters * pxPerMv) / (t.size ?? 100);
    const sx = (meters * pxPerMz) / (t.size ?? 100) * (t.stretch ?? 0.92);
    // +X side: reads nose -> tail, upright
    c.fillStyle = t.color;
    c.save(); c.translate(X(t.z), Y(t.v ?? 0.255)); c.scale(-sx, sy); c.fillText(t.str, 0, 0); c.restore();
    // -X side: reads tail -> nose
    c.save(); c.translate(X(t.z), Y(1 - (t.v ?? 0.255))); c.scale(sx, -sy); c.fillText(t.str, 0, 0); c.restore();
    c.restore();
  }
  // --- emblem roundel
  if (livery.emblem) {
    const e = livery.emblem;
    const circ = body.circumference(e.z);
    const ry = (e.r * H) / circ, rx = e.r * pxPerMz;
    both((m) => {
      const cx = X(e.z), cy = Y(m ? 1 - e.v : e.v);
      c.save(); c.translate(cx, cy); c.scale(1, ry / rx);
      c.fillStyle = '#f1f1ee'; c.beginPath(); c.arc(0, 0, rx, 0, Math.PI * 2); c.fill();
      c.fillStyle = e.color; c.beginPath(); c.arc(0, 0, rx * 0.8, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#f1f1ee'; c.fillRect(-rx * 0.5, -rx * 0.14, rx, rx * 0.28); c.fillRect(-rx * 0.14, -rx * 0.5, rx * 0.28, rx);
      c.restore();
    });
  }
  // --- small stencils: registration
  if (livery.reg) {
    c.save(); c.fillStyle = livery.regColor || '#1a1a1a'; c.font = 'bold 40px Arial';
    const z = livery.regZ, circ = body.circumference(z), sy = (0.16 * H / circ) / 40, sx = (0.16 * pxPerMz) / 40;
    c.save(); c.translate(X(z), Y(0.3)); c.scale(-sx, sy); c.textAlign = 'center'; c.fillText(livery.reg, 0, 0); c.restore();
    c.save(); c.translate(X(z), Y(0.7)); c.scale(sx, -sy); c.textAlign = 'center'; c.fillText(livery.reg, 0, 0); c.restore();
    c.restore();
  }

  // --- panel lines, door outlines, rivets (height map + subtle colour)
  h.strokeStyle = 'rgb(60,60,60)'; h.lineWidth = 2.2;
  c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = 1.4;
  const line = (x0, y0, x1, y1) => {
    for (const ctx of [h, c]) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
  };
  for (const z of livery.panelZ || []) line(X(z), 0, X(z), H);
  for (const v of [0.07, 0.42, 0.58, 0.93]) line(X(livery.panelZ?.[0] ?? body.zMin), Y(v), X(livery.noseZ ?? body.zMax), Y(v));
  const d = def.door;
  both((m) => {
    const a = m ? 1 - d.v1 : d.v0, b = m ? 1 - d.v0 : d.v1;
    for (const ctx of [h, c]) { ctx.strokeRect(X(d.z0), Y(a), X(d.z1) - X(d.z0), Y(b) - Y(a)); }
  });
  // rivets
  h.fillStyle = 'rgb(165,165,165)';
  for (const z of livery.panelZ || []) for (let y = 0; y < H; y += 9) h.fillRect(X(z) + 4, y, 2, 2);
  for (const v of [0.07, 0.42, 0.58, 0.93]) for (let x = X(body.zMin + 1); x < X(livery.noseZ ?? body.zMax); x += 10) h.fillRect(x, Y(v) + 4, 2, 2);
  // access panels on tail boom
  for (let z = body.zMin + 1.5; z < body.zMin + len * 0.35; z += 1.3) {
    both((m) => { for (const ctx of [h]) { const a = m ? 1 - 0.3 : 0.2; ctx.strokeRect(X(z), Y(a), X(z + 0.6) - X(z), Y(0.1)); } });
  }

  // --- weathering: grime, exhaust soot, rain streaks
  noiseFill(c, W, H, { scale: 0.012, alpha: 0.14, color: [30, 26, 22], seed: 9, octaves: 5, threshold: 0.35 });
  noiseFill(o, W, H, { scale: 0.02, alpha: 0.25, color: [0, 170, 0], seed: 21, octaves: 4, threshold: 0.4 });
  const soot = c.createLinearGradient(X(def.engines.z0 - 2.2), 0, X(def.engines.z0 + 0.6), 0);
  soot.addColorStop(0, 'rgba(20,18,16,0)'); soot.addColorStop(0.7, 'rgba(20,18,16,0.35)'); soot.addColorStop(1, 'rgba(20,18,16,0)');
  c.fillStyle = soot; c.fillRect(X(def.engines.z0 - 2.2), 0, X(def.engines.z0 + 0.6) - X(def.engines.z0 - 2.2), Y(0.12));
  c.fillRect(X(def.engines.z0 - 2.2), Y(0.88), X(def.engines.z0 + 0.6) - X(def.engines.z0 - 2.2), Y(0.12));
  c.globalAlpha = 0.05; c.fillStyle = '#000';
  for (let i = 0; i < 160; i++) { const x = Math.random() * W, y = Math.random() * H; c.fillRect(x, y, 2 + Math.random() * 3, 20 + Math.random() * 60); }
  c.globalAlpha = 1;

  const map = canvasTex(col, { flipY: false });
  const ormTex = canvasTex(orm, { srgb: false, flipY: false });
  const normal = heightToNormal(hgt, 1.6);
  normal.flipY = false;
  return { map, orm: ormTex, normal };
}

/* ------------------------------------------------------------------------------------------ */
function bladeGeometry(len, chord, thick) {
  // simple cambered airfoil extruded along +X (span)
  const shape = new THREE.Shape();
  const pts = 14;
  for (let i = 0; i <= pts; i++) {
    const t = i / pts, x = (t - 0.3) * chord;
    const y = thick * 5 * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1015 * t ** 4) * chord;
    i ? shape.lineTo(x, y + thick * chord * 0.3) : shape.moveTo(x, y + thick * chord * 0.3);
  }
  for (let i = pts; i >= 0; i--) {
    const t = i / pts, x = (t - 0.3) * chord;
    const y = thick * 5 * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1015 * t ** 4) * chord;
    shape.lineTo(x, -y * 0.6 + thick * chord * 0.3);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false, steps: 1 });
  // extrude goes along +Z; rotate so span is +X and chord along Z (leading edge toward -Z rotates with CCW spin)
  g.rotateY(Math.PI / 2);
  return g;
}

function makeRotor(R, blades, chord, hubR, materials, tip = 0.35, dir = 1) {
  const rotor = new THREE.Group();
  const bladeGroup = new THREE.Group();
  const bladesArr = [];
  const len = R - hubR;
  const geo = bladeGeometry(len - tip, chord, 0.12);
  const tipGeo = bladeGeometry(tip, chord, 0.12);
  for (let i = 0; i < blades; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.y = (i / blades) * Math.PI * 2;
    const flap = new THREE.Group();
    flap.position.x = hubR;
    const b = new THREE.Mesh(geo, materials.blade);
    b.castShadow = true;
    const t = new THREE.Mesh(tipGeo, materials.bladeTip);
    t.position.x = len - tip;
    t.castShadow = true;
    // blade grip / cuff
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.6, chord * 0.22, chord * 0.7), materials.metal);
    cuff.position.set(0.25, chord * 0.04, 0);
    flap.add(b, t, cuff);
    pivot.add(flap);
    bladeGroup.add(pivot);
    bladesArr.push(flap);
  }
  rotor.add(bladeGroup);
  // hub
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(hubR * 0.9, hubR, 0.28, 20), materials.metal);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(hubR * 0.55, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), materials.darkMetal);
  cap.position.y = 0.14;
  rotor.add(hub, cap);
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + 0.4;
    const link = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 6), materials.chrome);
    link.position.set(Math.cos(a) * hubR * 0.7, -0.3, -Math.sin(a) * hubR * 0.7);
    rotor.add(link);
  }
  // motion blur disc
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(R, 64).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: rotorBlurTexture(blades), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: true })
  );
  disc.renderOrder = 5;
  rotor.add(disc);
  return { rotor, bladeGroup, blades: bladesArr, disc, dir };
}

/* ------------------------------------------------------------------------------------------ */
function makeMFD() {
  const c = makeCanvas(512, 256);
  const tex = canvasTex(c);
  return { canvas: c, ctx: c.getContext('2d'), tex };
}

export function drawMFD(mfd, s) {
  const g = mfd.ctx, W = 512, H = 256;
  g.fillStyle = '#020507'; g.fillRect(0, 0, W, H);
  // PFD (left half)
  g.save();
  g.beginPath(); g.rect(8, 8, 240, 240); g.clip();
  g.translate(128, 128);
  g.rotate(-s.roll);
  const p = s.pitch * 300;
  g.fillStyle = '#1d6fb8'; g.fillRect(-300, -400 + p, 600, 400);
  g.fillStyle = '#7a4a22'; g.fillRect(-300, p, 600, 400);
  g.strokeStyle = '#fff'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(-300, p); g.lineTo(300, p); g.stroke();
  g.font = '12px monospace'; g.fillStyle = '#fff';
  for (let i = -3; i <= 3; i++) {
    if (!i) continue;
    const y = p - i * 30;
    g.beginPath(); g.moveTo(-25, y); g.lineTo(25, y); g.stroke();
    g.fillText(String(Math.abs(i * 10)), 30, y + 4);
  }
  g.restore();
  g.strokeStyle = '#ffd23a'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(78, 128); g.lineTo(110, 128); g.lineTo(118, 138); g.moveTo(178, 128); g.lineTo(146, 128); g.lineTo(138, 138); g.stroke();
  g.fillStyle = '#00ff88'; g.font = 'bold 18px monospace';
  g.fillText(`${Math.round(s.speed)}`, 14, 30);
  g.fillText(`${Math.round(s.alt)}`, 190, 30);
  // nav/engine (right half)
  g.fillStyle = '#0a1a10'; g.fillRect(264, 8, 240, 240);
  g.strokeStyle = '#00d27a'; g.lineWidth = 2;
  g.beginPath(); g.arc(384, 128, 90, 0, Math.PI * 2); g.stroke();
  g.save(); g.translate(384, 128); g.rotate(-s.heading);
  g.fillStyle = '#00ff88'; g.font = '14px monospace'; g.textAlign = 'center';
  ['N', 'E', 'S', 'W'].forEach((l, i) => { g.save(); g.rotate(i * Math.PI / 2); g.fillText(l, 0, -72); g.restore(); });
  g.restore();
  g.fillStyle = '#ffd23a'; g.beginPath(); g.moveTo(384, 110); g.lineTo(376, 140); g.lineTo(392, 140); g.fill();
  g.fillStyle = '#00ff88'; g.font = 'bold 14px monospace'; g.textAlign = 'left';
  g.fillText(`NR ${Math.round(s.rpm * 100)}%`, 272, 30);
  g.fillText(`FUEL ${Math.round(s.fuel * 100)}%`, 272, 240);
  g.fillStyle = s.fuel < 0.2 ? '#ff4040' : '#00ff88';
  g.fillRect(420, 228, 76 * s.fuel, 10);
  mfd.tex.needsUpdate = true;
}

/* ------------------------------------------------------------------------------------------
 * Main builder
 * ---------------------------------------------------------------------------------------- */
export function buildHelicopter(spec) {
  const def = BODIES[spec.body] || BODIES.medium;
  const root = new THREE.Group();
  root.name = `heli-${spec.id}`;
  const model = new THREE.Group();
  root.add(model);
  const M = {};
  for (const k of Object.keys(mat)) M[k] = mat[k]();

  // ---------------- fuselage
  const body = new LoftBody(def.stations, { segments: 150, radial: 72 });
  const tex = paintLivery(body, def, spec.livery);
  M.paint = new THREE.MeshPhysicalMaterial({
    map: tex.map, normalMap: tex.normal, normalScale: new THREE.Vector2(0.6, 0.6),
    roughnessMap: tex.orm, metalnessMap: tex.orm, roughness: 1.0, metalness: 0.0,
    clearcoat: 0.4, clearcoatRoughness: 0.28,
  });
  const fuselage = new THREE.Mesh(body.build(), M.paint);
  fuselage.castShadow = true; fuselage.receiveShadow = true;
  fuselage.name = 'Fuselage';
  model.add(fuselage);

  // secondary paint (solid colour, for fins / nacelles)
  M.paint2 = new THREE.MeshPhysicalMaterial({ color: spec.livery.base, roughness: 0.36, metalness: 0.0, clearcoat: 0.4, clearcoatRoughness: 0.3 });
  M.paintTail = new THREE.MeshPhysicalMaterial({ color: spec.livery.finColor || spec.livery.base, roughness: 0.36, clearcoat: 0.4, clearcoatRoughness: 0.3 });
  M.white = new THREE.MeshPhysicalMaterial({ color: 0xe4e5e2, roughness: 0.4, clearcoat: 0.3 });
  M.black = new THREE.MeshStandardMaterial({ color: 0x151719, roughness: 0.55, metalness: 0.2 });

  const pb = new PartBuilder();

  // ---------------- roof fairing / transmission hump
  const hp = def.hump;
  const hump = new LoftBody([
    { z: hp.z0, w: hp.w * 0.3, h: hp.h * 0.4, y: hp.y - hp.h * 0.1, nT: 2.4, nB: 4 },
    { z: hp.z0 + 0.6, w: hp.w * 0.85, h: hp.h * 0.85, y: hp.y, nT: 2.8, nB: 5 },
    { z: (hp.z0 + hp.z1) / 2, w: hp.w, h: hp.h, y: hp.y + 0.04, nT: 3, nB: 5 },
    { z: hp.z1 - 0.5, w: hp.w * 0.9, h: hp.h * 0.85, y: hp.y, nT: 2.8, nB: 5 },
    { z: hp.z1, w: hp.w * 0.3, h: hp.h * 0.3, y: hp.y - hp.h * 0.15, nT: 2.2, nB: 4 },
  ], { segments: 30, radial: 32 });
  pb.add('paint2', hump.build());

  // ---------------- engine nacelles
  const en = def.engines;
  for (const sx of [1, -1]) {
    const nac = new LoftBody([
      { z: en.z0 - 0.35, w: en.r * 1.1, h: en.r * 1.1, y: en.y, nT: 2, nB: 2 },
      { z: en.z0, w: en.r * 2, h: en.r * 2, y: en.y, nT: 2.2, nB: 2.4 },
      { z: (en.z0 + en.z1) / 2, w: en.r * 2.2, h: en.r * 2.15, y: en.y + 0.02, nT: 2.4, nB: 2.6 },
      { z: en.z1, w: en.r * 2.0, h: en.r * 2.0, y: en.y, nT: 2.2, nB: 2.4 },
      { z: en.z1 + 0.06, w: en.r * 1.7, h: en.r * 1.7, y: en.y, nT: 2, nB: 2 },
    ], { segments: 20, radial: 28 });
    pb.add('paint2', nac.build(), M4([sx * en.x, 0, 0]));
    // intake
    pb.add('intake', new THREE.CylinderGeometry(en.r * 0.78, en.r * 0.78, 0.08, 24).rotateX(Math.PI / 2), M4([sx * en.x, en.y, en.z1 + 0.06]));
    pb.add('metal', new THREE.TorusGeometry(en.r * 0.82, 0.04, 8, 28), M4([sx * en.x, en.y, en.z1 + 0.1]));
    // exhaust (angled outward)
    pb.add('darkMetal', new THREE.CylinderGeometry(en.r * 0.55, en.r * 0.7, 0.7, 18, 1, true).rotateX(Math.PI / 2), M4([sx * (en.x + 0.12), en.y + 0.05, en.z0 - 0.55], [0, sx * 0.5, 0]));
    // grille lines
    for (let i = 0; i < 5; i++) pb.add('black', new THREE.BoxGeometry(0.02, en.r * 0.9, 0.04), M4([sx * (en.x + en.r * 1.02), en.y, en.z0 + 0.4 + i * 0.12]));
  }

  // ---------------- mast and rotor
  const mastH = def.rotorY - (hp.y + hp.h / 2) + 0.1;
  pb.add('metal', new THREE.CylinderGeometry(0.13, 0.2, mastH, 16), M4([0, def.rotorY - mastH / 2 - 0.1, def.mastZ]));
  pb.add('darkMetal', new THREE.CylinderGeometry(0.4, 0.45, 0.16, 20), M4([0, def.rotorY - mastH + 0.15, def.mastZ])); // swashplate
  const R = def.rotorR;
  const main = makeRotor(R, spec.blades, def.chord, spec.body === 'light' ? 0.32 : 0.5, M, R * 0.04, 1);
  main.rotor.position.set(0, def.rotorY, def.mastZ);
  main.rotor.name = 'MainRotor';
  model.add(main.rotor);

  // ---------------- tail fin, stabiliser, tail rotor
  const [fz0, fz1] = def.finZ;
  const bTail = body.at(fz0);
  const finShape = new THREE.Shape();
  const baseY = bTail.y;
  finShape.moveTo(fz0 + 0.3, baseY);
  finShape.lineTo(fz1 - 0.05, baseY - 0.1);
  finShape.lineTo(fz1 - 0.65, def.finTop);
  finShape.lineTo(fz1 - 0.15, def.finTop + 0.06);
  finShape.lineTo(fz0 - 0.55, baseY + (def.finTop - baseY) * 0.65);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3 });
  finGeo.rotateY(-Math.PI / 2); // shape x -> z
  finGeo.translate(0.08, 0, 0);
  // after rotateY(-90deg) a point (x,y,0) maps to (0,y,x)... fix orientation: we want shape.x = world z
  pb.add('paintTail', finGeo);
  // horizontal stabiliser
  const st = def.stab;
  const stabShape = new THREE.Shape();
  stabShape.moveTo(-st.span / 2, -st.chord * 0.3);
  stabShape.lineTo(st.span / 2, -st.chord * 0.15);
  stabShape.lineTo(st.span / 2, st.chord * 0.45);
  stabShape.lineTo(-st.span / 2, st.chord * 0.7);
  stabShape.closePath();
  const stabGeo = new THREE.ExtrudeGeometry(stabShape, { depth: 0.08, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
  stabGeo.rotateX(Math.PI / 2);
  pb.add('paintTail', stabGeo, M4([0, st.y, st.z]));
  // stabiliser end plates
  for (const sx of [1, -1]) pb.add('paintTail', new THREE.BoxGeometry(0.05, 0.5, st.chord * 0.7), M4([sx * st.span / 2, st.y + 0.1, st.z]));

  const tail = makeRotor(def.tailR, spec.tailBlades || 4, def.chord * 0.45, 0.14, { ...M, blade: M.white, bladeTip: M.bladeTip }, def.tailR * 0.18, 1);
  tail.rotor.rotation.z = Math.PI / 2; // spin axis along X
  tail.rotor.position.set(...def.tailPos);
  tail.rotor.name = 'TailRotor';
  tail.disc.scale.setScalar(1);
  model.add(tail.rotor);
  pb.add('darkMetal', new THREE.CylinderGeometry(0.1, 0.12, 0.35, 12).rotateZ(Math.PI / 2), M4([def.tailPos[0] + 0.16, def.tailPos[1], def.tailPos[2]]));

  // ---------------- landing gear
  const gearParts = [];
  if (def.gear === 'wheels') {
    const wr = 0.38;
    const wheelGeo = new THREE.CylinderGeometry(wr, wr, 0.24, 24).rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(wr * 0.55, wr * 0.55, 0.26, 16).rotateZ(Math.PI / 2);
    for (const sx of [1, -1]) {
      const g = new THREE.Group();
      g.position.set(sx * def.mainGearX, 0, def.mainGearZ);
      const w = new THREE.Mesh(wheelGeo, M.rubber); w.position.y = wr; w.castShadow = true;
      const hb = new THREE.Mesh(hubGeo, M.metal); hb.position.y = wr;
      g.add(w, hb);
      model.add(g);
      gearParts.push(g);
      // strut to fuselage
      const top = new THREE.Vector3(sx * 0.95, 0.95, def.mainGearZ - 0.15);
      const bot = new THREE.Vector3(sx * def.mainGearX, wr, def.mainGearZ);
      const mid = top.clone().add(bot).multiplyScalar(0.5);
      const strut = new THREE.CylinderGeometry(0.07, 0.09, top.distanceTo(bot), 10);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(bot).normalize());
      pb.add('metal', strut, new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
      // drag beam
      const top2 = new THREE.Vector3(sx * 0.7, 0.62, def.mainGearZ + 0.6);
      const mid2 = top2.clone().add(bot).multiplyScalar(0.5);
      const q2 = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), top2.clone().sub(bot).normalize());
      pb.add('paint2', new THREE.CylinderGeometry(0.06, 0.08, top2.distanceTo(bot), 10), new THREE.Matrix4().compose(mid2, q2, new THREE.Vector3(1, 1, 1)));
    }
    // tail wheel
    const tw = new THREE.Group();
    tw.position.set(0, 0, def.tailWheelZ);
    const tr = 0.22;
    const twm = new THREE.Mesh(new THREE.CylinderGeometry(tr, tr, 0.14, 18).rotateZ(Math.PI / 2), M.rubber); twm.position.y = tr; twm.castShadow = true;
    tw.add(twm);
    model.add(tw);
    gearParts.push(tw);
    const bt = body.at(def.tailWheelZ);
    const sh = bt.y - bt.h / 2 - tr;
    pb.add('metal', new THREE.CylinderGeometry(0.06, 0.07, sh + 0.1, 10), M4([0, tr + sh / 2, def.tailWheelZ + 0.1], [0.15, 0, 0]));
    pb.add('darkMetal', new THREE.BoxGeometry(0.2, 0.18, 0.35), M4([0, tr + 0.12, def.tailWheelZ]));
  } else {
    // skids
    for (const sx of [1, -1]) {
      const path = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.98, 0.06, -1.7), new THREE.Vector3(sx * 0.98, 0.06, 0.8),
        new THREE.Vector3(sx * 0.98, 0.08, 1.75), new THREE.Vector3(sx * 0.98, 0.3, 2.15), new THREE.Vector3(sx * 0.98, 0.42, 2.2),
      ]);
      pb.add('metal', new THREE.TubeGeometry(path, 30, 0.05, 8, false));
    }
    for (const z of [-0.95, 1.05]) {
      const path = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.98, 0.06, z), new THREE.Vector3(-0.9, 0.42, z), new THREE.Vector3(-0.55, 0.62, z),
        new THREE.Vector3(0.55, 0.62, z), new THREE.Vector3(0.9, 0.42, z), new THREE.Vector3(0.98, 0.06, z),
      ]);
      pb.add('metal', new THREE.TubeGeometry(path, 30, 0.045, 8, false));
    }
  }

  // ---------------- external stores (long range tanks / sponsons)
  if (spec.extras?.tanks) {
    for (const sx of [1, -1]) {
      pb.add('paint2', new THREE.BoxGeometry(1.6, 0.08, 0.8), M4([sx * 1.7, 1.75, -0.2], [0, 0, sx * -0.12]));
      const tank = new LoftBody([
        { z: -1.7, w: 0.05, h: 0.05, y: 0, nT: 2, nB: 2 }, { z: -1.3, w: 0.42, h: 0.42, y: 0, nT: 2, nB: 2 },
        { z: 0.6, w: 0.55, h: 0.55, y: 0, nT: 2, nB: 2 }, { z: 1.3, w: 0.3, h: 0.3, y: 0, nT: 2, nB: 2 }, { z: 1.5, w: 0.04, h: 0.04, y: 0, nT: 2, nB: 2 },
      ], { segments: 24, radial: 20 });
      pb.add('white', tank.build(), M4([sx * 2.35, 1.45, -0.2]));
      pb.add('metal', new THREE.BoxGeometry(0.06, 0.25, 0.5), M4([sx * 2.35, 1.66, -0.2]));
    }
  }
  if (spec.extras?.probe) {
    pb.add('metal', new THREE.CylinderGeometry(0.05, 0.06, 4.2, 10).rotateX(Math.PI / 2), M4([0.75, 1.45, 6.4], [0, 0, 0]));
    pb.add('metal', new THREE.CylinderGeometry(0.12, 0.05, 0.25, 12).rotateX(Math.PI / 2), M4([0.75, 1.45, 8.5]));
  }
  if (spec.extras?.sponsons) {
    for (const sx of [1, -1]) {
      const sp = new LoftBody([
        { z: -1.8, w: 0.1, h: 0.2, y: 0, nT: 2, nB: 3 }, { z: -1.2, w: 0.7, h: 0.6, y: 0, nT: 2.4, nB: 3 },
        { z: 1.0, w: 0.75, h: 0.62, y: 0, nT: 2.4, nB: 3 }, { z: 1.7, w: 0.1, h: 0.2, y: 0, nT: 2, nB: 2 },
      ], { segments: 20, radial: 24 });
      pb.add('paint2', sp.build(), M4([sx * 1.35, 0.85, 0.3]));
    }
  }
  if (spec.extras?.wireCutters) {
    pb.add('chrome', new THREE.BoxGeometry(0.05, 0.6, 0.1), M4([0, 2.55, 2.8], [0.6, 0, 0]));
    pb.add('chrome', new THREE.BoxGeometry(0.05, 0.5, 0.1), M4([0, 0.45, 4.4], [-0.5, 0, 0]));
  }

  // ---------------- antennas, steps, handles, pitot
  pb.add('black', new THREE.BoxGeometry(0.04, 0.5, 0.2), M4([0, (body.at(-1.5).y + body.at(-1.5).h / 2) + 0.2, -3.2], [0.3, 0, 0]));
  pb.add('black', new THREE.BoxGeometry(0.04, 0.35, 0.16), M4([0, body.at(0.5).y - body.at(0.5).h / 2 - 0.15, 0.5], [-0.3, 0, 0]));
  const nz = def.stations[def.stations.length - 3].z;
  for (const sx of [1, -1]) {
    pb.add('chrome', new THREE.CylinderGeometry(0.018, 0.018, 0.9, 6).rotateX(Math.PI / 2), M4([sx * 0.35, body.at(nz).y + 0.25, nz + 0.4]));
    const s1 = body.surface(-0.6, sx > 0 ? 0.36 : 0.64, 0.05);
    pb.add('metal', new THREE.BoxGeometry(0.06, 0.04, 0.5), M4([s1.pos.x + sx * 0.06, s1.pos.y - 0.25, -0.6]));
    const s2 = body.surface(2.0, sx > 0 ? 0.32 : 0.68, 0.0);
    pb.add('metal', new THREE.BoxGeometry(0.05, 0.03, 0.35), M4([s2.pos.x, s2.pos.y, 2.0]));
  }

  // ---------------- FLIR turret & searchlight
  const flir = new THREE.Mesh(new THREE.SphereGeometry(0.21, 20, 16), M.darkMetal);
  flir.position.set(...def.flir);
  const flirLens = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), M.glass);
  flirLens.position.set(def.flir[0], def.flir[1], def.flir[2] + 0.211);
  model.add(flir, flirLens);

  const slPivot = new THREE.Group();
  slPivot.position.set(...def.searchlight);
  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.32, 20, 1, true).rotateX(Math.PI / 2), M.metal);
  const back = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2), M.metal);
  back.position.z = -0.16;
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.155, 20), M.lens);
  lens.position.z = 0.16;
  const slHead = new THREE.Group();
  slHead.add(housing, back, lens);
  slPivot.add(slHead);
  const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.25, 0.06), M.darkMetal);
  yoke.position.y = 0.12;
  slPivot.add(yoke);
  model.add(slPivot);
  const spot = new THREE.SpotLight(0xfff2dc, 0, 450, 0.24, 0.45, 1.5);
  spot.position.set(0, 0, 0.2);
  const spotTarget = new THREE.Object3D(); spotTarget.position.set(0, 0, 10);
  slHead.add(spot, spotTarget);
  spot.target = spotTarget;
  spot.castShadow = false;
  // volumetric beam
  const beamLen = 140;
  const beamGeo = new THREE.CylinderGeometry(0.15, Math.tan(0.24) * beamLen, beamLen, 40, 24, true);
  beamGeo.translate(0, -beamLen / 2, 0);
  beamGeo.rotateX(-Math.PI / 2);
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uIntensity: { value: 0 }, uLen: { value: beamLen }, uColor: { value: new THREE.Color(1.0, 0.95, 0.85) } },
    vertexShader: `varying float vD; varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main(){ vD = position.z; vec4 wp = modelMatrix*vec4(position,1.); vW = wp.xyz; vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition-wp.xyz); gl_Position = projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: `uniform float uIntensity, uLen; uniform vec3 uColor; varying float vD; varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main(){ float t = clamp(vD/uLen,0.,1.); float edge = pow(abs(dot(normalize(vN), vV)), 1.6);
        float a = uIntensity * edge * pow(1.0 - t, 1.6) * smoothstep(0.0, 0.04, t);
        a *= smoothstep(-0.5, 1.5, vW.y);
        gl_FragColor = vec4(uColor * a, 1.0); }`,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.z = 0.15;
  beam.renderOrder = 10;
  beam.frustumCulled = false;
  slHead.add(beam);

  // ---------------- winch / hoist
  const winch = new THREE.Group();
  winch.position.set(...def.winch);
  const winchArm = new THREE.Group();
  const armLen = spec.body === 'light' ? 0.85 : 1.15;
  const armMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, armLen), M.white);
  armMesh.position.z = armLen / 2;
  const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.42, 16).rotateZ(Math.PI / 2), M.darkMetal);
  motor.position.set(0, 0.08, armLen - 0.05);
  const pulley = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.03, 8, 16), M.metal);
  pulley.position.set(0, -0.08, armLen);
  const winchPoint = new THREE.Object3D();
  winchPoint.position.set(0, -0.15, armLen);
  winchArm.add(armMesh, motor, pulley, winchPoint);
  winch.add(winchArm);
  winchArm.rotation.y = Math.PI; // stowed: arm pointing aft
  model.add(winch);
  const winchBase = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.3, 12), M.metal);
  winchBase.position.set(def.winch[0] + 0.05, def.winch[1] - 0.12, def.winch[2]);
  model.add(winchBase);

  // ---------------- doors (sliding cabin doors on both sides; right side opens)
  const d = def.door;
  const doorR = new THREE.Mesh(body.patch(d.z0, d.z1, d.v0, d.v1, 0.012, 12, 14), M.paint);
  doorR.castShadow = true;
  model.add(doorR);
  const doorL = new THREE.Mesh(body.patch(d.z0, d.z1, 1 - d.v1, 1 - d.v0, 0.012, 12, 14), M.paint);
  model.add(doorL);
  // dark cabin opening behind the right door (visible when slid open)
  const opening = new THREE.Mesh(body.patch(d.z0 + 0.03, d.z1 - 0.03, d.v0 + 0.01, d.v1 - 0.01, 0.006, 8, 8), new THREE.MeshStandardMaterial({ color: 0x0b0d0f, roughness: 0.9 }));
  opening.visible = false;
  model.add(opening);
  // door rail
  const railS = body.surface(d.z0, d.v1 + 0.005, 0.04);
  pb.add('metal', new THREE.BoxGeometry(0.04, 0.04, (d.z1 - d.z0) * 2.0), M4([railS.pos.x, railS.pos.y, d.z0 - (d.z1 - d.z0) * 0.5 + 0.2]));

  // ---------------- cabin interior (seen through open door) and cockpit (first-person)
  const interior = buildInterior(def, body, M, spec);
  model.add(interior.group);

  // ---------------- lights: nav, anti-collision, strobes
  const glowTex = radialGlowTexture(64);
  const mkGlow = (color, size) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    s.scale.setScalar(size);
    return s;
  };
  const navL = mkGlow(new THREE.Color(4, 0.2, 0.15), 0.7);
  const navR = mkGlow(new THREE.Color(0.2, 4, 0.6), 0.7);
  const cabinMax = body.at(0);
  navL.position.set(cabinMax.w / 2 + 0.12, cabinMax.y + 0.2, 1.2);
  navR.position.set(-cabinMax.w / 2 - 0.12, cabinMax.y + 0.2, 1.2);
  const tailLight = mkGlow(new THREE.Color(3, 3, 3), 0.6);
  tailLight.position.set(0, def.finTop - 0.2, def.finZ[1] - 0.6);
  const beaconTop = mkGlow(new THREE.Color(6, 0.3, 0.2), 1.6);
  beaconTop.position.set(0, hp.y + hp.h / 2 + 0.12, hp.z0 + 0.3);
  const beaconBot = mkGlow(new THREE.Color(6, 0.3, 0.2), 1.6);
  beaconBot.position.set(0, cabinMax.y - cabinMax.h / 2 - 0.1, -1.0);
  model.add(navL, navR, tailLight, beaconTop, beaconBot);
  for (const s of [navL, navR, tailLight, beaconTop, beaconBot]) s.renderOrder = 11;

  const static_ = pb.build({
    paint2: M.paint2, paintTail: M.paintTail, white: M.white, black: M.black, metal: M.metal, darkMetal: M.darkMetal,
    chrome: M.chrome, intake: M.intake, rubber: M.rubber,
  });
  model.add(static_);

  model.scale.setScalar(spec.scale || 1);

  const dims = {
    scale: spec.scale || 1,
    rotorR: R * (spec.scale || 1),
    rotorY: def.rotorY * (spec.scale || 1),
    length: (body.zMax - body.zMin) * (spec.scale || 1),
    gearHeight: 0,
    eye: new THREE.Vector3(...interior.eye).multiplyScalar(spec.scale || 1),
    cabinY: def.stations[8]?.y ?? 1.6,
    winchLocal: new THREE.Vector3(...def.winch),
  };

  return {
    root, model, materials: M, dims,
    parts: {
      main, tail, gear: gearParts, searchlight: { pivot: slPivot, head: slHead, light: spot, beam, beamMat, lens },
      winch: { arm: winchArm, point: winchPoint }, doorR, doorRBase: doorR.position.clone(), opening,
      nav: { navL, navR, tailLight, beaconTop, beaconBot }, interior,
    },
  };
}

/* ------------------------------------------------------------------------------------------ */
function buildInterior(def, body, M, spec) {
  const group = new THREE.Group();
  const cockpit = new THREE.Group();
  const cabin = new THREE.Group();
  group.add(cockpit, cabin);
  const pb = new PartBuilder();
  const light = spec.body === 'light';

  const cz = def.cockpitZ;
  const ci = body.at(cz);
  const floorY = ci.y - ci.h / 2 + 0.18;
  const roofY = ci.y + ci.h / 2 - 0.12;
  const halfW = ci.w / 2 - 0.1;

  // seated eye point derived from the tub so every airframe frames the windscreen properly
  const eyeY = Math.min(floorY + (light ? 1.0 : 1.08), roofY - 0.2);
  const eyeZ = cz - 0.2;
  const eye = [def.eye[0], eyeY, eyeZ];

  // cockpit tub: floor, lower side walls, rear bulkhead
  pb.add('interior', new THREE.BoxGeometry(halfW * 2, 0.05, 2.0), M4([0, floorY, cz]));
  for (const sx of [1, -1]) {
    pb.add('interior', new THREE.BoxGeometry(0.05, 0.45, 2.0), M4([sx * halfW, floorY + 0.22, cz]));
  }
  pb.add('interiorLight', new THREE.BoxGeometry(halfW * 2, roofY - floorY, 0.06), M4([0, (roofY + floorY) / 2, cz - 1.15]));
  // roof structure only behind the pilot's head: the canopy above and ahead is glazed
  pb.add('interior', new THREE.BoxGeometry(halfW * 1.6, 0.06, 0.7), M4([0, roofY, eyeZ - 0.55]));
  pb.add('interior', new THREE.BoxGeometry(0.36, 0.1, 0.55), M4([0, roofY - 0.06, eyeZ - 0.45]));

  // instrument panel + glare shield, kept well below the eye line
  const panelZ = eyeZ + (light ? 0.78 : 0.88);
  const panelTop = eyeY - (light ? 0.36 : 0.4);
  const panelY = panelTop - 0.24;
  pb.add('interior', new THREE.BoxGeometry(halfW * 1.9, 0.48, 0.1), M4([0, panelY, panelZ], [-0.25, 0, 0]));
  pb.add('black', new THREE.BoxGeometry(halfW * 1.9, 0.04, 0.3), M4([0, panelTop, panelZ + 0.06], [0.05, 0, 0]));
  // panel pedestal down to the floor + centre console
  pb.add('interior', new THREE.BoxGeometry(0.26, panelY - 0.26 - floorY, 0.2), M4([0, (panelY - 0.26 + floorY) / 2, panelZ + 0.04]));
  pb.add('interior', new THREE.BoxGeometry(0.3, 0.22, 0.8), M4([0, floorY + 0.11, cz]));

  // seats
  for (const sx of [1, -1]) {
    const x = sx * (light ? 0.38 : 0.5);
    pb.add('seat', new THREE.BoxGeometry(0.5, 0.12, 0.5), M4([x, floorY + 0.4, eyeZ - 0.05]));
    pb.add('seat', new THREE.BoxGeometry(0.5, 0.7, 0.12), M4([x, floorY + 0.78, eyeZ - 0.38], [-0.12, 0, 0]));
    pb.add('seat', new THREE.BoxGeometry(0.3, 0.2, 0.1), M4([x, eyeY + 0.02, eyeZ - 0.48], [-0.12, 0, 0]));
    pb.add('metal', new THREE.BoxGeometry(0.42, 0.34, 0.42), M4([x, floorY + 0.17, eyeZ - 0.08]));
    // pedals
    pb.add('metal', new THREE.BoxGeometry(0.08, 0.14, 0.03), M4([x - 0.12, floorY + 0.12, panelZ - 0.15], [0.5, 0, 0]));
    pb.add('metal', new THREE.BoxGeometry(0.08, 0.14, 0.03), M4([x + 0.12, floorY + 0.12, panelZ - 0.15], [0.5, 0, 0]));
  }

  // window frames / pillars around the windscreen
  const pillar = (a, b, r = 0.035) => {
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    pb.add('black', new THREE.CylinderGeometry(r, r, a.distanceTo(b), 6), new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
  };
  const zs = light ? [1.55, 2.72] : [3.42, 4.58];
  const top = body.surface(zs[0], 0.0, -0.06).pos, front = body.surface(zs[1], 0.0, -0.06).pos;
  pillar(top, front, 0.018);
  for (const v of [0.12, 0.88]) {
    const a = body.surface(zs[0], v, -0.06).pos, b = body.surface(zs[1] - 0.1, v + (v < 0.5 ? 0.06 : -0.06), -0.06).pos;
    pillar(a, b, 0.026);
  }
  for (const v of [0.27, 0.73]) {
    const a = body.surface(zs[0] - 0.85, v, -0.06).pos, b = body.surface(zs[0] - 0.85, v < 0.5 ? 0.12 : 0.88, -0.06).pos;
    pillar(a, b, 0.03);
  }

  // cabin: troop seats along walls, floor, ceiling lights
  const c0 = def.door.z0 - (light ? 0.3 : 1.2), c1 = def.door.z1 + (light ? 0.2 : 0.7);
  const cb = body.at((c0 + c1) / 2);
  const cFloor = cb.y - cb.h / 2 + 0.16;
  pb.add('interiorLight', new THREE.BoxGeometry(cb.w - 0.25, 0.04, c1 - c0), M4([0, cFloor, (c0 + c1) / 2]));
  pb.add('interior', new THREE.BoxGeometry(cb.w - 0.3, 0.04, c1 - c0), M4([0, cb.y + cb.h / 2 - 0.15, (c0 + c1) / 2]));
  for (let z = c0 + 0.3; z < c1 - 0.2; z += 0.55) {
    pb.add('seat', new THREE.BoxGeometry(0.45, 0.07, 0.42), M4([cb.w / 2 - 0.42, cFloor + 0.45, z]));
    pb.add('seat', new THREE.BoxGeometry(0.06, 0.55, 0.42), M4([cb.w / 2 - 0.2, cFloor + 0.75, z]));
  }
  if (!light) {
    pb.add('white', new THREE.BoxGeometry(0.6, 0.12, 1.9), M4([0.25, cFloor + 0.35, c0 + 0.6])); // stretcher
    pb.add('metal', new THREE.BoxGeometry(0.06, 1.2, 0.06), M4([0.55, cFloor + 0.6, c0 + 1.6]));
  }
  const cabinLight = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.02, 1.2), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2dd, emissiveIntensity: 1.5 }));
  cabinLight.position.set(0, cb.y + cb.h / 2 - 0.18, (c0 + c1) / 2);
  cabin.add(cabinLight);

  // MFD displays (live-updated canvas)
  const mfd = makeMFD();
  const screens = new THREE.Group();
  const scrMat = new THREE.MeshBasicMaterial({ map: mfd.tex, toneMapped: false });
  scrMat.color.setScalar(0.85);
  const sw = halfW * 0.85;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(sw, sw * 0.5), scrMat);
  scr.position.set(-sw / 2 - 0.03, panelY + 0.02, panelZ - 0.07);
  scr.rotation.x = 0.25;
  scr.rotation.y = Math.PI; // face the pilot (looking +Z)
  const scr2 = scr.clone();
  scr2.position.x = sw / 2 + 0.03;
  screens.add(scr, scr2);
  cockpit.add(screens);

  // controls: cyclic and collective (animated)
  const cyclic = new THREE.Group();
  cyclic.position.set(def.eye[0], floorY + 0.05, eyeZ + 0.16);
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.5, 8), M.black);
  stick.position.y = 0.25;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.11, 8), M.rubber);
  grip.position.y = 0.53;
  cyclic.add(stick, grip);
  cockpit.add(cyclic);
  const collective = new THREE.Group();
  collective.position.set(def.eye[0] + 0.3, floorY + 0.3, eyeZ - 0.2);
  const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.6, 8).rotateX(Math.PI / 2), M.black);
  lever.position.z = 0.3;
  collective.add(lever);
  cockpit.add(collective);

  const built = pb.build({ interior: M.interior, interiorLight: M.interiorLight, seat: M.seat, metal: M.metal, black: M.black, white: M.white }, { castShadow: false });
  cockpit.add(built);
  return { group, cockpit, cabin, mfd, cyclic, collective, eye };
}
