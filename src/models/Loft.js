import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Lofted superellipse body: smooth Catmull-Rom interpolation of cross-section stations
 * along +Z. Produces UVs where u runs along the length (tail -> nose) and v runs around
 * the circumference (0 = top, 0.25 = +X side, 0.5 = bottom, 0.75 = -X side).
 */
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

const KEYS = ['z', 'w', 'h', 'y', 'nT', 'nB'];

export function sampleStations(stations, s) {
  const n = stations.length - 1;
  const f = Math.min(Math.max(s, 0), 1) * n;
  const i = Math.min(Math.floor(f), n - 1);
  const t = f - i;
  const g = (k) => stations[Math.max(0, Math.min(n, k))];
  const out = {};
  for (const key of KEYS) {
    const v0 = g(i - 1)[key] ?? g(i)[key], v1 = g(i)[key], v2 = g(i + 1)[key], v3 = g(i + 2)[key] ?? v2;
    out[key] = catmull(v0 ?? 2.5, v1 ?? 2.5, v2 ?? 2.5, v3 ?? 2.5, t);
  }
  out.w = Math.max(out.w, 0.001); out.h = Math.max(out.h, 0.001);
  return out;
}

export function superPoint(p, theta) {
  const s = Math.sin(theta), c = Math.cos(theta);
  const nT = p.nT ?? 2.5, nB = p.nB ?? nT;
  const n = c >= 0 ? nT : nB;
  const x = (p.w / 2) * Math.sign(s) * Math.pow(Math.abs(s), 2 / n);
  const y = p.y + (p.h / 2) * Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
  return [x, y];
}

export class LoftBody {
  constructor(stations, { segments = 120, radial = 64 } = {}) {
    // station order: tail (min z) to nose (max z)
    this.stations = [...stations].sort((a, b) => a.z - b.z);
    this.zMin = this.stations[0].z;
    this.zMax = this.stations[this.stations.length - 1].z;
    this.segments = segments;
    this.radial = radial;
    // resample to parameter by z so that u is linear in z
    this._lut = [];
    for (let i = 0; i <= 400; i++) this._lut.push(sampleStations(this.stations, i / 400));
  }

  /** Cross-section parameters at a given z. */
  at(z) {
    const lut = this._lut;
    let lo = 0, hi = lut.length - 1;
    if (z <= lut[0].z) return lut[0];
    if (z >= lut[hi].z) return lut[hi];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (lut[m].z < z) lo = m; else hi = m; }
    const a = lut[lo], b = lut[hi], t = (z - a.z) / (b.z - a.z || 1);
    const o = {};
    for (const k of KEYS) o[k] = a[k] + (b[k] - a[k]) * t;
    return o;
  }

  u(z) { return (z - this.zMin) / (this.zMax - this.zMin); }
  zOf(u) { return this.zMin + u * (this.zMax - this.zMin); }

  circumference(z) {
    const p = this.at(z);
    let c = 0, prev = superPoint(p, 0);
    for (let i = 1; i <= 64; i++) { const q = superPoint(p, (i / 64) * Math.PI * 2); c += Math.hypot(q[0] - prev[0], q[1] - prev[1]); prev = q; }
    return c;
  }

  /** Point on the surface at (z, v) with outward normal. */
  surface(z, v, offset = 0) {
    const p = this.at(z);
    const th = v * Math.PI * 2;
    const [x, y] = superPoint(p, th);
    const [x2, y2] = superPoint(p, th + 0.01);
    const tx = x2 - x, ty = y2 - y;
    let nx = ty, ny = -tx;
    const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    // ensure outward
    if (nx * x + ny * (y - p.y) < 0) { nx = -nx; ny = -ny; }
    return { pos: new THREE.Vector3(x + nx * offset, y + ny * offset, z), normal: new THREE.Vector3(nx, ny, 0) };
  }

  /** Build a patch of the surface (used for doors / panels that move). */
  patch(z0, z1, v0, v1, offset = 0.02, segU = 10, segV = 10) {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= segU; i++) {
      const z = z0 + (z1 - z0) * (i / segU);
      for (let j = 0; j <= segV; j++) {
        const v = v0 + (v1 - v0) * (j / segV);
        const s = this.surface(z, v, offset);
        pos.push(s.pos.x, s.pos.y, s.pos.z);
        uv.push(this.u(z), ((v % 1) + 1) % 1);
      }
    }
    for (let i = 0; i < segU; i++) for (let j = 0; j < segV; j++) {
      const a = i * (segV + 1) + j, b = a + segV + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    // make sure faces point outward
    const n = g.attributes.normal, p0 = this.surface((z0 + z1) / 2, (v0 + v1) / 2);
    const mid = Math.floor(n.count / 2);
    if (n.getX(mid) * p0.normal.x + n.getY(mid) * p0.normal.y < 0) {
      for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
      g.setIndex(idx); g.computeVertexNormals();
    }
    return g;
  }

  build() {
    const S = this.segments, Rr = this.radial;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= S; i++) {
      const z = this.zMin + (this.zMax - this.zMin) * (i / S);
      const p = this.at(z);
      for (let j = 0; j <= Rr; j++) {
        const th = (j / Rr) * Math.PI * 2;
        const [x, y] = superPoint(p, th);
        pos.push(x, y, z);
        uv.push(i / S, j / Rr);
      }
    }
    for (let i = 0; i < S; i++) for (let j = 0; j < Rr; j++) {
      const a = i * (Rr + 1) + j, b = a + Rr + 1;
      // winding so normals face outward (theta goes top -> +X)
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    // caps
    const capCenter = (z, ring, flip) => {
      const p = this.at(z);
      const c = pos.length / 3;
      pos.push(0, p.y, z); uv.push(z === this.zMin ? 0 : 1, 0.5);
      for (let j = 0; j < Rr; j++) {
        const a = ring * (Rr + 1) + j;
        if (flip) idx.push(c, a, a + 1); else idx.push(c, a + 1, a);
      }
    };
    capCenter(this.zMin, 0, false);
    capCenter(this.zMax, S, true);

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    // weld normals at the seam (j = 0 and j = Rr share positions)
    const n = g.attributes.normal;
    for (let i = 0; i <= S; i++) {
      const a = i * (Rr + 1), b = a + Rr;
      const nx = n.getX(a) + n.getX(b), ny = n.getY(a) + n.getY(b), nz = n.getZ(a) + n.getZ(b);
      const l = Math.hypot(nx, ny, nz) || 1;
      n.setXYZ(a, nx / l, ny / l, nz / l); n.setXYZ(b, nx / l, ny / l, nz / l);
    }
    // check orientation: normal at top of mid ring should point up
    const mid = Math.floor(S / 2) * (Rr + 1);
    if (n.getY(mid) < 0) {
      for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
      g.setIndex(idx);
      for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    }
    g.computeTangents?.();
    return g;
  }
}

/** Collects static part geometries per material and merges them to keep draw calls low. */
export class PartBuilder {
  constructor() { this.parts = new Map(); }
  add(matKey, geometry, matrix) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (matrix) g.applyMatrix4(matrix);
    if (!this.parts.has(matKey)) this.parts.set(matKey, []);
    this.parts.get(matKey).push(g);
    return g;
  }
  build(materials, { castShadow = true, receiveShadow = true } = {}) {
    const group = new THREE.Group();
    for (const [key, list] of this.parts) {
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, materials[key]);
      mesh.castShadow = castShadow; mesh.receiveShadow = receiveShadow;
      mesh.name = key;
      group.add(mesh);
    }
    return group;
  }
}

export const M4 = (pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) => {
  const m = new THREE.Matrix4();
  m.compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot, 'YXZ')), new THREE.Vector3(...scale));
  return m;
};
