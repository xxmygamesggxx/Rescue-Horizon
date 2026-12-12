import * as THREE from 'three';
import { fbm, ridged, smoothstep, clamp, mulberry32, valueNoise } from '../core/Noise.js';
import { detailNoiseCanvas, canvasTex, windowsTexture } from '../models/Textures.js';
import { Assets } from '../core/Assets.js';

/** Ground level of the rescue base airfield; the helipad deck sits 1.2 m above it. */
export const BASE_LEVEL = 12.8;

const SEA_FLOOR = -45;

let detailTex = null;
function terrainMaterial(timeUniform) {
  if (!detailTex) { detailTex = canvasTex(detailNoiseCanvas(512, 5, 0.05), { srgb: false, repeat: true }); }
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = timeUniform;
    sh.uniforms.uDetail = { value: detailTex };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNrm;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed,1.0)).xyz; vWNrm = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNrm; uniform float uTime; uniform sampler2D uDetail;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 an = abs(normalize(vWNrm));
        float d1 = texture2D(uDetail, vWPos.xz * 0.045).r * an.y + texture2D(uDetail, vWPos.xy * 0.05).r * an.z + texture2D(uDetail, vWPos.zy * 0.05).r * an.x;
        float d2 = texture2D(uDetail, vWPos.xz * 0.31).r;
        diffuseColor.rgb *= 0.72 + d1 * 0.38 + (d2 - 0.5) * 0.22;
        // wet sand band + animated shore foam
        float wl = vWPos.y;
        float wet = smoothstep(1.4, 0.2, wl) * step(-3.0, wl);
        diffuseColor.rgb *= 1.0 - wet * 0.35;
        float swash = sin(uTime * 0.9 + vWPos.x * 0.05 + vWPos.z * 0.04) * 0.35;
        float foam = smoothstep(0.55, 0.0, abs(wl - 0.15 - swash)) * smoothstep(0.35, 0.75, texture2D(uDetail, vWPos.xz * 0.12 + uTime * 0.02).r + 0.2);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.88, 0.9), foam * 0.8 * an.y);
        // underwater darkening
        diffuseColor.rgb *= mix(1.0, 0.35, smoothstep(0.0, -6.0, wl));
      `)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.25, smoothstep(1.2, 0.1, vWPos.y) * step(-2.0, vWPos.y));');
  };
  return m;
}

/**
 * Islands, the rescue base, distant mainland coast and city. Provides an analytic height
 * function used both to build meshes and for helicopter / survivor collision.
 */
export class Terrain {
  constructor(scene) {
    this.scene = scene;
    this.islands = [];
    this.structures = []; // AABB colliders: {minX,maxX,minZ,maxZ,top}
    this.group = new THREE.Group();
    this.missionGroup = new THREE.Group();
    scene.add(this.group, this.missionGroup);
    this.time = { value: 0 };
    this.material = terrainMaterial(this.time);
    this.cityLights = null;
  }

  // ---------------------------------------------------------------- height
  islandHeight(isl, x, z) {
    const dx = x - isl.x, dz = z - isl.z;
    const dist = Math.hypot(dx, dz);
    if (dist > isl.radius * 1.9) return SEA_FLOOR;
    const s = isl.seed;
    const warp = 0.72 + 0.56 * fbm(x * 0.006 + s, z * 0.006 - s, 4, s);
    const d = dist / (isl.radius * warp);
    let h;
    const under = -1.5 - Math.max(0, d - 1) * 45;
    switch (isl.type) {
      case 'cliff': {
        const top = isl.height * (0.82 + 0.3 * ridged(x * 0.012, z * 0.012, 4, s));
        const wall = smoothstep(1.0, 0.9, d);
        h = d < 1.0 ? -1.5 + (top + 1.5) * wall : under;
        // talus / boulder apron
        h = Math.max(h, (1.08 - d) * 12 - 2);
        break;
      }
      case 'rocky': {
        const r = ridged(x * 0.02, z * 0.02, 5, s);
        h = d < 1.15 ? (isl.height * Math.pow(clamp(1 - d, 0, 1), 0.8) * (0.4 + r)) - 1.5 + (1.15 - d) * 4 : under;
        break;
      }
      case 'base': {
        const plateau = 8 + (fbm(x * 0.02, z * 0.02, 3, s) - 0.5) * 0.8;
        const hills = isl.height * smoothstep(0.55, 0.2, Math.hypot(dx + isl.radius * 0.35, dz - isl.radius * 0.3) / isl.radius) * fbm(x * 0.01, z * 0.01, 4, s + 3);
        const pad = smoothstep(0.62, 0.42, d);
        const beach = d < 1.0 ? 1.6 * smoothstep(1.0, 0.82, d) + (d < 0.82 ? (0.82 - d) * 6 : 0) : under;
        h = Math.max(beach, plateau * pad + hills);
        // level airfield (helipad, hangar, apron, tower, fuel farm, offices) blending into the hills
        const ax = Math.max(Math.abs(dx + 25) - 85, 0), az = Math.max(Math.abs(dz) - 75, 0);
        const flat = smoothstep(45, 0, Math.hypot(ax, az));
        h += (BASE_LEVEL - h) * flat * smoothstep(0.75, 0.55, d);
        if (d >= 1.0) h = under;
        break;
      }
      default: { // tropical beach island
        const n = fbm(x * 0.012, z * 0.012, 5, s);
        const core = isl.height * Math.pow(smoothstep(0.85, 0.05, d), 1.3) * (0.55 + 0.7 * n);
        const beach = d < 1.0 ? 1.8 * smoothstep(1.0, 0.78, d) : under;
        h = Math.max(beach, core);
        if (d >= 1.0) h = under;
      }
    }
    return h;
  }

  mainlandHeight(x, z) {
    // long coastline to the north (negative z)
    const coast = -6800 + (fbm(x * 0.0004, 3.3, 4, 91) - 0.5) * 2200;
    const inland = coast - z; // positive inland
    if (inland < -400) return SEA_FLOOR;
    const m = fbm(x * 0.0006, z * 0.0006, 6, 17);
    const ridge = ridged(x * 0.0009, z * 0.0009, 5, 23);
    const mountains = smoothstep(200, 2600, inland) * (m * 600 + ridge * 900);
    const shore = smoothstep(-80, 250, inland) * (6 + m * 30);
    return inland < 0 ? -2 + inland * 0.1 : shore + mountains;
  }

  heightAt(x, z) {
    let h = SEA_FLOOR;
    for (const isl of this.islands) {
      if (Math.abs(x - isl.x) > isl.radius * 1.9 || Math.abs(z - isl.z) > isl.radius * 1.9) continue;
      h = Math.max(h, this.islandHeight(isl, x, z));
    }
    if (z < -4000) h = Math.max(h, this.mainlandHeight(x, z));
    return h;
  }

  /** Terrain plus structures (helipads, buildings). */
  groundAt(x, z) {
    let h = this.heightAt(x, z);
    for (const s of this.structures) {
      if (x > s.minX && x < s.maxX && z > s.minZ && z < s.maxZ) h = Math.max(h, s.top);
    }
    return h;
  }

  addStructure(minX, maxX, minZ, maxZ, top, group = this.group) {
    const s = { minX, maxX, minZ, maxZ, top, group };
    this.structures.push(s);
    return s;
  }

  // ---------------------------------------------------------------- meshes
  colorFor(h, slope, x, z, type) {
    const n = valueNoise(x * 0.05, z * 0.05, 3);
    const c = new THREE.Color();
    const sand = new THREE.Color(0.5, 0.42, 0.29).multiplyScalar(0.9 + n * 0.15);
    const grass = new THREE.Color(0.075, 0.13, 0.04).lerp(new THREE.Color(0.15, 0.18, 0.065), n);
    const rock = new THREE.Color(0.21, 0.195, 0.18).lerp(new THREE.Color(0.13, 0.125, 0.12), n);
    const dirt = new THREE.Color(0.2, 0.15, 0.1);
    if (h < -0.5) return c.copy(sand).multiplyScalar(0.75);
    const beachTop = type === 'cliff' ? 0.5 : 2.4 + n * 0.8;
    if (h < beachTop && slope < 0.45) return c.copy(sand);
    if (slope > 0.62 || type === 'rocky') return c.copy(rock).lerp(grass, type === 'rocky' ? clamp(1 - slope * 1.6, 0, 0.5) : 0);
    c.copy(grass);
    if (slope > 0.4) c.lerp(rock, (slope - 0.4) * 3);
    if (n > 0.72) c.lerp(dirt, (n - 0.72) * 2.5);
    if (h > 120) c.lerp(rock, clamp((h - 120) / 80, 0, 0.7));
    return c;
  }

  buildIsland(isl, parent) {
    const size = isl.radius * 2.6;
    const segs = Math.round(clamp(isl.radius / 2.2, 70, isl.type === 'base' ? 240 : 190));
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const heights = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + isl.x, z = pos.getZ(i) + isl.z;
      heights[i] = this.islandHeight(isl, x, z);
      pos.setY(i, heights[i]);
    }
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal;
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const slope = 1 - nrm.getY(i);
      const c = this.colorFor(heights[i], slope * 2.2, pos.getX(i) + isl.x, pos.getZ(i) + isl.z, isl.type);
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.position.set(isl.x, 0, isl.z);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    parent.add(mesh);
    isl.mesh = mesh;
    this.decorate(isl, parent);
    return mesh;
  }

  decorate(isl, parent) {
    const rnd = mulberry32(isl.seed * 1000 + 7);
    // palm trees (tropical / base islands)
    if (isl.type === 'beach' || isl.type === 'base' || isl.type === 'cliff') {
      const n = Math.round(isl.radius * (isl.type === 'cliff' ? 0.25 : 0.55));
      const pts = [];
      for (let i = 0; i < n * 4 && pts.length < n; i++) {
        const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * isl.radius;
        const x = isl.x + Math.cos(a) * r, z = isl.z + Math.sin(a) * r;
        const h = this.heightAt(x, z);
        if (h < 2.2 || h > 140) continue;
        if (isl.type === 'base' && Math.hypot(x - isl.x, z - isl.z) < isl.radius * 0.55) continue;
        pts.push([x, h, z, 0.7 + rnd() * 0.6, rnd() * 6.28, (rnd() - 0.5) * 0.4]);
      }
      if (pts.length) parent.add(...makePalms(pts));
    }
    // rocks along the shoreline / cliffs
    const nr = Math.round(isl.radius * (isl.type === 'rocky' || isl.type === 'cliff' ? 0.4 : 0.15));
    const rocks = [];
    for (let i = 0; i < nr; i++) {
      const a = rnd() * Math.PI * 2;
      const r = isl.radius * (0.75 + rnd() * 0.45);
      const x = isl.x + Math.cos(a) * r, z = isl.z + Math.sin(a) * r;
      const h = this.heightAt(x, z);
      if (h < -6 || h > 40) continue;
      rocks.push([x, h, z, 0.8 + rnd() * (isl.type === 'cliff' ? 6 : 3), rnd() * 6.28]);
    }
    if (rocks.length) parent.add(makeRocks(rocks, isl.seed));
  }

  addIsland(isl, mission = false) {
    this.islands.push(isl);
    this.buildIsland(isl, mission ? this.missionGroup : this.group);
    return isl;
  }

  clearMission() {
    this.islands = this.islands.filter((i) => !i.mission);
    this.structures = this.structures.filter((s) => s.group !== this.missionGroup);
    for (const c of [...this.missionGroup.children]) {
      this.missionGroup.remove(c);
      c.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    }
  }

  buildMainland() {
    const W = 46000, D = 9000, sx = 300, sz = 70;
    const geo = new THREE.PlaneGeometry(W, D, sx, sz);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -6800 - D / 2 + 1200);
    const pos = geo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = this.mainlandHeight(x, z);
      pos.setY(i, h);
    }
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      const h = pos.getY(i), slope = 1 - nrm.getY(i);
      const c = this.colorFor(h, slope * 3, pos.getX(i), pos.getZ(i), 'beach');
      if (h > 500) c.lerp(new THREE.Color(0.5, 0.5, 0.52), clamp((h - 500) / 600, 0, 0.6));
      cols[i * 3] = c.r * 0.85; cols[i * 3 + 1] = c.g * 0.85; cols[i * 3 + 2] = c.b * 0.9;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.receiveShadow = false;
    this.group.add(mesh);
    this.buildCity();
  }

  buildCity() {
    const rnd = mulberry32(99);
    const { map, emissive } = windowsTexture(5);
    const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: emissive, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.4, metalness: 0.5 });
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    // UV scale per face so windows keep proportions is approximated via instance scale
    const N = 420;
    const inst = new THREE.InstancedMesh(geo, mat, N);
    const m4 = new THREE.Matrix4();
    let k = 0;
    for (let i = 0; i < N * 3 && k < N; i++) {
      const x = -2600 + rnd() * 7200;
      const coast = -6800 + (fbm(x * 0.0004, 3.3, 4, 91) - 0.5) * 2200;
      const z = coast - 150 - Math.pow(rnd(), 1.6) * 1400;
      const h = this.mainlandHeight(x, z);
      if (h < 2 || h > 60) continue;
      const center = Math.exp(-Math.pow((x - 900) / 1600, 2));
      const height = 18 + Math.pow(rnd(), 2.2) * 190 * (0.3 + center);
      const w = 22 + rnd() * 30, d = 22 + rnd() * 30;
      m4.compose(new THREE.Vector3(x, h - 2, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 0.3), new THREE.Vector3(w, height, d));
      inst.setMatrixAt(k++, m4);
    }
    inst.count = k;
    this.group.add(inst);
    this.cityMat = mat;
  }

  update(dt, env) {
    this.time.value += dt;
    if (this.cityMat) this.cityMat.emissiveIntensity = 0.15 + env.nightFactor * 2.2;
  }
}

/* ---------------------------------------------------------------------------- vegetation */
let palmGeo = null;
function makePalms(pts) {
  if (!palmGeo) {
    // trunk: curved tapered tube
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.6, 4, 0), new THREE.Vector3(1.6, 8.5, 0));
    const trunk = new THREE.TubeGeometry(curve, 10, 0.22, 7, false);
    const p = trunk.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); const k = 1 - y / 12; p.setX(i, p.getX(i) * 1); p.setZ(i, p.getZ(i) * k); }
    // crown: 9 drooping fronds
    const fronds = [];
    for (let i = 0; i < 9; i++) {
      const g = new THREE.PlaneGeometry(0.9, 4.2, 1, 6);
      const q = g.attributes.position;
      for (let j = 0; j < q.count; j++) {
        const y = q.getY(j) + 2.1; // 0..4.2 along frond
        const x = q.getX(j) * (1 - y / 5);
        q.setXYZ(j, x, -0.09 * y * y, y);
      }
      g.rotateY((i / 9) * Math.PI * 2 + (i % 2) * 0.2);
      g.rotateX(-0.05);
      g.translate(1.6, 8.5, 0);
      fronds.push(g);
    }
    palmGeo = { trunk, crown: mergeGeos(fronds) };
  }
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6a5642, roughness: 0.95 });
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x3d5a22, roughness: 0.8, side: THREE.DoubleSide });
  const t = new THREE.InstancedMesh(palmGeo.trunk, trunkMat, pts.length);
  const c = new THREE.InstancedMesh(palmGeo.crown, crownMat, pts.length);
  const m = new THREE.Matrix4();
  pts.forEach(([x, y, z, s, r, lean], i) => {
    m.compose(new THREE.Vector3(x, y - 0.2, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(lean * 0.3, r, lean * 0.2)), new THREE.Vector3(s, s, s));
    t.setMatrixAt(i, m); c.setMatrixAt(i, m);
  });
  t.castShadow = c.castShadow = true;
  t.receiveShadow = c.receiveShadow = true;
  return [t, c];
}

function mergeGeos(list) {
  let total = 0;
  for (const g of list) total += g.index ? g.index.count : g.attributes.position.count;
  const pos = [], nrm = [], uv = [];
  for (const g0 of list) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    g.computeVertexNormals();
    pos.push(...g.attributes.position.array); nrm.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return out;
}

const rockGeos = [];
function makeRocks(pts, seed) {
  if (!rockGeos.length) {
    for (let k = 0; k < 3; k++) {
      const g = new THREE.IcosahedronGeometry(1, 2);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
        const n = 0.65 + 0.55 * fbm(v.x * 1.3 + k * 5, v.y * 1.3 + v.z * 0.7, 3, k);
        v.multiplyScalar(n); v.y *= 0.7;
        p.setXYZ(i, v.x, v.y, v.z);
      }
      g.computeVertexNormals();
      rockGeos.push(g);
    }
  }
  // Blender-authored boulders (blender/generate_assets.py) when available, procedural otherwise
  const authored = Assets.mesh(`Rock_${seed % 4}`);
  const mat = authored ? authored.material : new THREE.MeshStandardMaterial({ color: 0x55514c, roughness: 0.95, flatShading: false });
  const inst = new THREE.InstancedMesh(authored ? authored.geometry : rockGeos[seed % 3], mat, pts.length);
  const m = new THREE.Matrix4();
  pts.forEach(([x, y, z, s, r], i) => {
    m.compose(new THREE.Vector3(x, y - s * 0.25, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(r * 0.3, r, r * 0.2)), new THREE.Vector3(s, s, s));
    inst.setMatrixAt(i, m);
  });
  inst.castShadow = true; inst.receiveShadow = true;
  return inst;
}
