import * as THREE from 'three';
import { LoftBody, PartBuilder, M4 } from '../models/Loft.js';
import { makeCanvas, canvasTex, noiseFill, radialGlowTexture } from '../models/Textures.js';
import { mulberry32 } from '../core/Noise.js';
import { Assets } from '../core/Assets.js';

function hullTexture(body, { top, bottom, stripe, name, waterV = 0.31 }) {
  const W = 1024, H = 512;
  const c = makeCanvas(W, H), g = c.getContext('2d');
  g.fillStyle = top; g.fillRect(0, 0, W, H);
  // bottom paint (antifouling) region around v = 0.5
  g.fillStyle = bottom; g.fillRect(0, H * waterV, W, H * (1 - 2 * waterV));
  if (stripe) { g.fillStyle = stripe; g.fillRect(0, H * (waterV - 0.035), W, H * 0.025); g.fillRect(0, H * (1 - waterV + 0.01), W, H * 0.025); }
  // deck (top) colour
  g.fillStyle = 'rgba(90,85,78,1)'; g.fillRect(0, 0, W, H * 0.06); g.fillRect(0, H * 0.94, W, H * 0.06);
  noiseFill(g, W, H, { scale: 0.02, alpha: 0.35, color: [60, 45, 30], seed: 3, octaves: 4, threshold: 0.45 });
  // rust streaks
  g.globalAlpha = 0.18; g.fillStyle = '#5a3418';
  for (let i = 0; i < 80; i++) { const x = Math.random() * W; g.fillRect(x, H * 0.08 + Math.random() * 30, 2 + Math.random() * 3, 20 + Math.random() * 60); g.fillRect(x, H * 0.92 - Math.random() * 90, 2 + Math.random() * 3, 20 + Math.random() * 60); }
  g.globalAlpha = 1;
  if (name) {
    g.fillStyle = '#ddd'; g.font = 'bold 34px Arial'; g.textAlign = 'center';
    g.save(); g.translate(W * 0.85, H * 0.2); g.scale(-1, 1.6); g.fillText(name, 0, 0); g.restore();
    g.save(); g.translate(W * 0.85, H * 0.8); g.scale(1, -1.6); g.fillText(name, 0, 0); g.restore();
  }
  return canvasTex(c, { flipY: false });
}

function windowStrip(color = '#e8e6e0') {
  const c = makeCanvas(256, 64), g = c.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#10161c';
  for (let i = 0; i < 8; i++) g.fillRect(8 + i * 31, 18, 24, 22);
  const t = canvasTex(c, { repeat: true });
  return t;
}

const MATS = {};
function mats() {
  if (MATS.ok) return MATS;
  MATS.ok = true;
  MATS.white = new THREE.MeshStandardMaterial({ color: 0xe6e4df, roughness: 0.55 });
  MATS.cabin = new THREE.MeshStandardMaterial({ map: windowStrip(), roughness: 0.4 });
  MATS.dark = new THREE.MeshStandardMaterial({ color: 0x24282c, roughness: 0.6, metalness: 0.3 });
  MATS.metal = new THREE.MeshStandardMaterial({ color: 0x6f757a, roughness: 0.45, metalness: 0.7 });
  MATS.rust = new THREE.MeshStandardMaterial({ color: 0x6a3a22, roughness: 0.85 });
  MATS.wood = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.9 });
  MATS.raft = new THREE.MeshStandardMaterial({ color: 0xff5a10, roughness: 0.65, emissive: 0x220800 });
  MATS.raftDark = new THREE.MeshStandardMaterial({ color: 0x2c2c2c, roughness: 0.8 });
  MATS.deck = new THREE.MeshStandardMaterial({ color: 0x5c5a55, roughness: 0.85 });
  MATS.containers = [0xa33b2a, 0x2a5f8f, 0x2f7a46, 0xc58a1f, 0x6c6f72, 0x8a2f5a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, metalness: 0.3 }));
  MATS.glow = radialGlowTexture(64);
  return MATS;
}

/** A floating vessel: sits on the Gerstner surface, can list / sink / capsize. */
export class Vessel {
  constructor(kind, seed = 1) {
    this.kind = kind;
    this.group = new THREE.Group();
    this.model = new THREE.Group();
    this.group.add(this.model);
    this.spots = []; // local survivor positions on deck
    this.sink = 0; // 0..1 sinking progress
    this.sinkRate = 0;
    this.capsized = false;
    this.heel = 0; this.trim = 0;
    this.yaw = 0;
    this.bob = { pitch: 0, roll: 0, y: 0 };
    this.fire = null;
    const m = mats();
    const rnd = mulberry32(seed);

    if (kind === 'trawler') this.buildTrawler(m, rnd);
    else if (kind === 'yacht') this.buildYacht(m, rnd);
    else if (kind === 'sailboat') this.buildSailboat(m, rnd);
    else if (kind === 'cargo') this.buildCargo(m, rnd);
    else if (kind === 'raft') this.buildRaft(m);
    else if (kind === 'debris') this.buildDebris(m, rnd);
    this.model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }

  hull(stations, tex, segments = 60) {
    const body = new LoftBody(stations, { segments, radial: 40 });
    const mesh = new THREE.Mesh(body.build(), new THREE.MeshStandardMaterial({ map: tex(body), roughness: 0.6, metalness: 0.1 }));
    return { body, mesh };
  }

  buildTrawler(m, rnd) {
    const L = 18;
    const st = [
      { z: -9, w: 4.6, h: 3.4, y: 0.9, nT: 10, nB: 1.7 }, { z: -6, w: 5.4, h: 3.8, y: 0.8, nT: 10, nB: 1.6 },
      { z: 0, w: 5.8, h: 4.0, y: 0.8, nT: 10, nB: 1.5 }, { z: 5, w: 5.0, h: 4.2, y: 1.0, nT: 10, nB: 1.4 },
      { z: 8, w: 2.6, h: 4.4, y: 1.4, nT: 8, nB: 1.3 }, { z: 9.2, w: 0.3, h: 4.0, y: 1.7, nT: 4, nB: 1.3 },
    ];
    const names = ['NORTHERN STAR', 'SEA ROVER', 'MARINA II', 'GULL', 'ORCA BAY'];
    const { body, mesh } = this.hull(st, (b) => hullTexture(b, { top: '#2b4f78', bottom: '#8b2a1e', stripe: '#e8e8e8', name: names[Math.floor(rnd() * names.length)] }));
    this.model.add(mesh);
    this.deckY = 2.75;
    const pb = new PartBuilder();
    pb.add('cabin', new THREE.BoxGeometry(3.8, 2.4, 4.2), M4([0, this.deckY + 1.2, 1.5]));
    pb.add('white', new THREE.BoxGeometry(4.0, 0.25, 4.6), M4([0, this.deckY + 2.5, 1.5]));
    pb.add('dark', new THREE.BoxGeometry(3.6, 0.9, 0.1), M4([0, this.deckY + 1.8, 3.62], [-0.2, 0, 0]));
    pb.add('metal', new THREE.CylinderGeometry(0.12, 0.15, 7, 8), M4([0, this.deckY + 4.5, -2.5]));
    pb.add('metal', new THREE.CylinderGeometry(0.08, 0.08, 6, 8).rotateZ(Math.PI / 2), M4([0, this.deckY + 6.2, -2.5]));
    pb.add('metal', new THREE.CylinderGeometry(0.1, 0.1, 6.5, 8), M4([0, this.deckY + 2.6, -5.5], [0.7, 0, 0]));
    pb.add('rust', new THREE.CylinderGeometry(0.9, 0.9, 1.6, 16).rotateZ(Math.PI / 2), M4([0, this.deckY + 0.9, -6.2])); // net drum
    pb.add('white', new THREE.BoxGeometry(5.0, 0.9, 0.12), M4([0, this.deckY + 0.45, -8.6]));
    for (const sx of [1, -1]) pb.add('white', new THREE.BoxGeometry(0.1, 0.9, 13), M4([sx * 2.6, this.deckY + 0.45, -1.8]));
    pb.add('deck', new THREE.BoxGeometry(5.2, 0.1, 17), M4([0, this.deckY - 0.04, 0]));
    this.model.add(pb.build(m));
    this.length = L; this.beam = 5.8;
    this.spots = [new THREE.Vector3(1.2, this.deckY, -4), new THREE.Vector3(-1.4, this.deckY, -5.5), new THREE.Vector3(0.6, this.deckY, -7.2), new THREE.Vector3(-1.0, this.deckY, 5.6), new THREE.Vector3(1.6, this.deckY, -2.2), new THREE.Vector3(-0.2, this.deckY + 2.6, 1.5)];
    this.draft = 0.5;
  }

  buildYacht(m, rnd) {
    const st = [
      { z: -7, w: 3.6, h: 2.4, y: 0.7, nT: 10, nB: 2.2 }, { z: -2, w: 4.2, h: 2.6, y: 0.7, nT: 10, nB: 1.8 },
      { z: 3, w: 3.8, h: 2.7, y: 0.8, nT: 10, nB: 1.5 }, { z: 6.2, w: 1.6, h: 2.6, y: 1.2, nT: 8, nB: 1.3 }, { z: 7.4, w: 0.2, h: 2.2, y: 1.5, nT: 4, nB: 1.3 },
    ];
    const { mesh } = this.hull(st, (b) => hullTexture(b, { top: '#efefea', bottom: '#1c2a3a', stripe: '#1e5f9a', name: 'SEA BREEZE', waterV: 0.33 }));
    this.model.add(mesh);
    this.deckY = 1.95;
    const pb = new PartBuilder();
    pb.add('deck', new THREE.BoxGeometry(3.7, 0.08, 13), M4([0, this.deckY - 0.03, -0.2]));
    pb.add('cabin', new THREE.BoxGeometry(2.8, 1.3, 5.2), M4([0, this.deckY + 0.65, 0.5]));
    pb.add('white', new THREE.BoxGeometry(3.0, 0.15, 3.6), M4([0, this.deckY + 1.4, -0.2]));
    pb.add('dark', new THREE.BoxGeometry(2.5, 0.8, 0.08), M4([0, this.deckY + 1.0, 3.1], [-0.5, 0, 0]));
    pb.add('metal', new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6), M4([0, this.deckY + 2.4, -1.4]));
    this.model.add(pb.build(m));
    this.length = 14.4; this.beam = 4.2; this.draft = 0.35;
    this.spots = [new THREE.Vector3(0.9, this.deckY, -4.8), new THREE.Vector3(-0.8, this.deckY, -5.6), new THREE.Vector3(0.2, this.deckY + 1.5, -0.8), new THREE.Vector3(-0.5, this.deckY, 5.0)];
  }

  buildSailboat(m, rnd) {
    const st = [
      { z: -5, w: 2.8, h: 1.9, y: 0.6, nT: 10, nB: 2.2 }, { z: -1, w: 3.2, h: 2.0, y: 0.6, nT: 10, nB: 1.7 },
      { z: 3, w: 2.4, h: 2.1, y: 0.75, nT: 9, nB: 1.4 }, { z: 5.3, w: 0.2, h: 1.9, y: 1.1, nT: 4, nB: 1.3 },
    ];
    const { mesh } = this.hull(st, (b) => hullTexture(b, { top: '#f2f1ec', bottom: '#7a1f1f', stripe: '#0f2b4a', name: 'WANDERER', waterV: 0.34 }));
    this.model.add(mesh);
    this.deckY = 1.6;
    const pb = new PartBuilder();
    pb.add('deck', new THREE.BoxGeometry(2.7, 0.06, 9.5), M4([0, this.deckY - 0.02, -0.1]));
    pb.add('cabin', new THREE.BoxGeometry(1.8, 0.7, 3.0), M4([0, this.deckY + 0.35, 0.6]));
    // broken mast lying across the deck
    pb.add('metal', new THREE.CylinderGeometry(0.09, 0.11, 6.5, 8), M4([0, this.deckY + 3.2, 1.2]));
    pb.add('metal', new THREE.CylinderGeometry(0.08, 0.09, 6.0, 8), M4([1.6, this.deckY + 0.6, -1.5], [0.2, 0.4, 1.35]));
    pb.add('white', new THREE.PlaneGeometry(4.5, 3.0), M4([2.4, this.deckY + 0.3, -1.0], [-1.4, 0.3, 0]));
    this.model.add(pb.build({ ...m, white: new THREE.MeshStandardMaterial({ color: 0xdedcd4, side: THREE.DoubleSide, roughness: 0.9 }) }));
    this.length = 10.3; this.beam = 3.2; this.draft = 0.3;
    this.spots = [new THREE.Vector3(0.6, this.deckY, -3.4), new THREE.Vector3(-0.6, this.deckY, -3.9), new THREE.Vector3(0.0, this.deckY + 0.7, 0.4)];
  }

  buildCargo(m, rnd) {
    const st = [
      { z: -52, w: 15, h: 12, y: 3.5, nT: 10, nB: 4 }, { z: -40, w: 18, h: 13, y: 3.5, nT: 10, nB: 6 },
      { z: 30, w: 18, h: 13, y: 3.5, nT: 10, nB: 6 }, { z: 46, w: 12, h: 13.5, y: 3.8, nT: 9, nB: 3 }, { z: 54, w: 1, h: 13, y: 4.5, nT: 5, nB: 2.5 },
    ];
    const { mesh } = this.hull(st, (b) => hullTexture(b, { top: '#1f2a33', bottom: '#7e2b22', stripe: '#d9d9d9', name: 'ATLANTIC PIONEER', waterV: 0.3 }), 80);
    this.model.add(mesh);
    this.deckY = 10.0;
    const pb = new PartBuilder();
    pb.add('deck', new THREE.BoxGeometry(17.4, 0.2, 100), M4([0, this.deckY - 0.1, 0]));
    // bridge tower at stern
    pb.add('white', new THREE.BoxGeometry(15, 12, 8), M4([0, this.deckY + 6, -42]));
    pb.add('cabin', new THREE.BoxGeometry(18, 2.2, 6), M4([0, this.deckY + 13, -41]));
    pb.add('rust', new THREE.BoxGeometry(3, 7, 4), M4([0, this.deckY + 15, -47]));
    // containers
    const cm = {};
    MATS.containers.forEach((mm, i) => { cm['c' + i] = mm; });
    for (let z = -30; z < 38; z += 6.4) for (let x = -6; x <= 6; x += 2.5) {
      const stack = 1 + Math.floor(rnd() * 3);
      for (let s = 0; s < stack; s++) {
        if (rnd() < 0.1) continue;
        pb.add('c' + Math.floor(rnd() * 6), new THREE.BoxGeometry(2.4, 2.5, 6.0), M4([x, this.deckY + 1.25 + s * 2.6, z], [0, 0, (rnd() - 0.5) * 0.04]));
      }
    }
    this.model.add(pb.build({ ...m, ...cm }));
    this.length = 106; this.beam = 18; this.draft = 2.5;
    this.spots = [];
    for (let i = 0; i < 10; i++) this.spots.push(new THREE.Vector3((rnd() - 0.5) * 12, this.deckY + 12.3, -38 - rnd() * 6));
    for (let i = 0; i < 6; i++) this.spots.push(new THREE.Vector3((rnd() - 0.5) * 14, this.deckY, 40 + rnd() * 4));
  }

  buildRaft(m) {
    const tube = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.28, 12, 28), m.raft);
    tube.rotation.x = Math.PI / 2; tube.position.y = 0.25;
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.06, 24), m.raftDark);
    floor.position.y = 0.05;
    const arch = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.09, 8, 20, Math.PI), m.raft);
    arch.position.y = 0.4;
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.15, 20, 10, 0, Math.PI, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xff7a20, side: THREE.DoubleSide, roughness: 0.8 }));
    canopy.position.y = 0.38; canopy.rotation.y = Math.PI / 2;
    const ladder = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.05), m.raftDark);
    ladder.position.set(0, 0.1, 1.45);
    this.model.add(tube, floor, arch, canopy, ladder);
    this.deckY = 0.12; this.length = 3; this.beam = 3; this.draft = 0.05;
    this.spots = [new THREE.Vector3(0.6, 0.1, 0.5), new THREE.Vector3(-0.6, 0.1, 0.4), new THREE.Vector3(0.0, 0.1, -0.6), new THREE.Vector3(0.6, 0.1, -0.4), new THREE.Vector3(-0.5, 0.1, -0.5)];
    this.small = true;
  }

  buildDebris(m, rnd) {
    const pb = new PartBuilder();
    for (let i = 0; i < 14; i++) {
      const r = rnd();
      const x = (rnd() - 0.5) * 9, z = (rnd() - 0.5) * 9;
      if (r < 0.5) pb.add('wood', new THREE.BoxGeometry(0.3 + rnd() * 0.3, 0.12, 1.5 + rnd() * 2.5), M4([x, 0.05, z], [0, rnd() * 3, 0]));
      else if (r < 0.75) pb.add('rust', new THREE.CylinderGeometry(0.32, 0.32, 0.9, 12).rotateZ(Math.PI / 2), M4([x, 0.1, z], [0, rnd() * 3, 0]));
      else pb.add('wood', new THREE.BoxGeometry(0.9, 0.6, 0.9), M4([x, 0.1, z], [0, rnd() * 3, 0.1]));
    }
    // a larger floating hatch / door survivors cling to
    pb.add('white', new THREE.BoxGeometry(2.4, 0.18, 1.6), M4([0, 0.05, 0]));
    this.model.add(pb.build(m));
    // Blender-authored flotsam: life ring, barrels, buoy, crate, jerrycan
    const kinds = [['LifeRing', 0.02, 0], ['Barrel', 0.05, Math.PI / 2], ['Barrel', 0.05, Math.PI / 2], ['Buoy', -0.15, 0], ['Crate', -0.1, 0.12], ['Jerrycan', -0.05, Math.PI / 2]];
    for (const [name, y, tilt] of kinds) {
      const o = Assets.clone(name);
      if (!o) continue;
      const a = rnd() * Math.PI * 2, r = 2.5 + rnd() * 5;
      o.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      o.rotation.set(tilt, rnd() * Math.PI * 2, 0, 'YXZ');
      this.model.add(o);
    }
    this.deckY = 0.15; this.length = 3; this.beam = 2; this.draft = 0.0;
    this.spots = [new THREE.Vector3(0.5, 0.15, 0.2), new THREE.Vector3(-0.6, 0.15, -0.2), new THREE.Vector3(2.5, -0.6, 1.5), new THREE.Vector3(-2.2, -0.6, -2.0)];
    this.small = true;
  }

  addFire(particles) {
    this.fire = { particles, t: 0 };
    const light = new THREE.PointLight(0xff7a2a, 0, 60, 1.6);
    light.position.set(0, this.deckY + 3, this.kind === 'cargo' ? -30 : -1);
    this.model.add(light);
    this.fire.light = light;
  }

  /** World-space position of a deck spot. */
  spotWorld(i, out = new THREE.Vector3()) {
    return out.copy(this.spots[i % this.spots.length]).applyMatrix4(this.model.matrixWorld);
  }

  update(dt, ocean, wind) {
    const g = this.group;
    this.sink = Math.min(1, this.sink + this.sinkRate * dt);
    const L = this.length * 0.4, B = this.beam * 0.4;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const px = g.position.x, pz = g.position.z;
    const hF = ocean.heightAt(px + sy * L, pz + cy * L);
    const hA = ocean.heightAt(px - sy * L, pz - cy * L);
    const hP = ocean.heightAt(px + cy * B, pz - sy * B);
    const hS = ocean.heightAt(px - cy * B, pz + sy * B);
    const avg = (hF + hA + hP + hS) / 4;
    const inertia = this.small ? 6 : this.kind === 'cargo' ? 0.5 : 2;
    const k = 1 - Math.exp(-dt * inertia);
    const damp = this.kind === 'cargo' ? 0.25 : 1;
    this.bob.y += (avg - this.bob.y) * k;
    this.bob.pitch += (Math.atan2(hA - hF, 2 * L) * damp - this.bob.pitch) * k;
    this.bob.roll += (Math.atan2(hP - hS, 2 * B) * damp - this.bob.roll) * k;
    const sinkDepth = this.sink * (this.deckY + 1.0);
    g.position.y = this.bob.y - this.draft - sinkDepth + (this.capsized ? this.deckY * 0.55 : 0);
    g.rotation.set(0, this.yaw, 0);
    this.model.rotation.set(this.bob.pitch + this.trim * (0.3 + this.sink), 0, this.bob.roll + this.heel * (0.5 + this.sink * 0.8) + (this.capsized ? Math.PI : 0), 'YXZ');
    if (this.fire) {
      const f = this.fire;
      f.t += dt;
      f.light.intensity = (30 + Math.random() * 25) * (1 - this.sink * 0.8);
      const wp = new THREE.Vector3().copy(f.light.position).applyMatrix4(this.model.matrixWorld);
      if (Math.random() < dt * 30) {
        f.particles.smoke.emit({ x: wp.x + (Math.random() - 0.5) * 2, y: wp.y - 1, z: wp.z + (Math.random() - 0.5) * 2, vy: 3 + Math.random() * 2, life: 9, size: 3, sizeEnd: 24, alpha: 0.55, r: 0.06, g: 0.06, b: 0.065, drag: 0.4, buoy: 0.6, spin: 0.4 });
      }
      if (Math.random() < dt * 40) {
        f.particles.fire.emit({ x: wp.x + (Math.random() - 0.5) * 1.6, y: wp.y - 2, z: wp.z + (Math.random() - 0.5) * 1.6, vy: 2 + Math.random() * 3, life: 0.7, size: 2.2, sizeEnd: 0.4, alpha: 1, r: 3.5, g: 1.4, b: 0.35, drag: 1.0, spin: 2 });
      }
    }
  }
}
