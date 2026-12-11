import * as THREE from 'three';
import { radialGlowTexture } from './Textures.js';

const SKIN = [0xe0ac8a, 0xc68863, 0x8d5a3b, 0xf1c7a6, 0x6b4430];
const CLOTH = [0x2d4a6b, 0x6b2d2d, 0x3b3b3b, 0x4b5b3a, 0x7a6a50, 0x1f2a44, 0x8a8f96];
let glowTex = null;

function capsule(r, len, mat) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), mat);
  m.castShadow = true;
  return m;
}

/**
 * Articulated low-poly survivor with procedural animations:
 * idle, wave, tread (in water), sit, hang (on hoist), walk, lie (stretcher).
 */
export class SurvivorModel {
  constructor(seed = 0) {
    const pick = (arr, k) => arr[Math.abs(Math.floor(seed * 7919 + k * 104729)) % arr.length];
    const skin = new THREE.MeshStandardMaterial({ color: pick(SKIN, 1), roughness: 0.7 });
    const cloth = new THREE.MeshStandardMaterial({ color: pick(CLOTH, 2), roughness: 0.85 });
    const pants = new THREE.MeshStandardMaterial({ color: pick(CLOTH, 3), roughness: 0.9 });
    const vest = new THREE.MeshStandardMaterial({ color: 0xff6a12, roughness: 0.6, emissive: 0x401000, emissiveIntensity: 0.3 });
    const hair = new THREE.MeshStandardMaterial({ color: pick([0x1a120c, 0x3a2414, 0x6b4a2a, 0x111111, 0x8a7a5a], 4), roughness: 0.9 });
    this.vestMat = vest;

    const root = (this.root = new THREE.Group());
    const hips = (this.hips = new THREE.Group());
    hips.position.y = 0.95;
    root.add(hips);
    const torso = (this.torso = new THREE.Group());
    hips.add(torso);
    const chest = capsule(0.17, 0.36, cloth); chest.position.y = 0.3; chest.scale.set(1.15, 1, 0.8);
    const vestM = capsule(0.2, 0.26, vest); vestM.position.y = 0.34; vestM.scale.set(1.15, 1, 0.9);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.06, 8, 14), vest); collar.rotation.x = Math.PI / 2; collar.position.y = 0.58;
    const head = new THREE.Group(); head.position.y = 0.74;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), skin); skull.scale.set(0.9, 1.05, 1); skull.castShadow = true;
    const hairM = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hair); hairM.position.set(0, 0.02, -0.01);
    head.add(skull, hairM);
    torso.add(chest, vestM, collar, head);
    this.head = head;
    // reflective strips + strobe
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.32), new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.6, roughness: 0.2 }));
    strip.position.y = 0.42; torso.add(strip);
    if (!glowTex) glowTex = radialGlowTexture(64);
    this.strobe = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(5, 5, 6), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.strobe.scale.setScalar(1.6);
    this.strobe.position.set(0.12, 0.62, 0.12);
    this.strobe.renderOrder = 12;
    torso.add(this.strobe);
    this.strobePhase = seed * 3.1;

    const limb = (x, y, parent, mat, upLen, loLen, r) => {
      const sh = new THREE.Group(); sh.position.set(x, y, 0);
      const up = capsule(r, upLen, mat); up.position.y = -upLen / 2 - r * 0.5;
      const el = new THREE.Group(); el.position.y = -upLen - r;
      const lo = capsule(r * 0.88, loLen, mat === cloth ? cloth : mat); lo.position.y = -loLen / 2 - r * 0.4;
      el.add(lo); sh.add(up, el); parent.add(sh);
      return { sh, el, lo };
    };
    this.armL = limb(0.25, 0.52, torso, cloth, 0.26, 0.24, 0.055);
    this.armR = limb(-0.25, 0.52, torso, cloth, 0.26, 0.24, 0.055);
    const handL = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), skin); handL.position.y = -0.3; this.armL.el.add(handL);
    const handR = handL.clone(); this.armR.el.add(handR);
    this.legL = limb(0.1, 0.0, hips, pants, 0.4, 0.4, 0.075);
    this.legR = limb(-0.1, 0.0, hips, pants, 0.4, 0.4, 0.075);

    this.anim = 'idle';
    this.t = seed * 10;
    this.blend = {};
  }

  setAnim(a) { this.anim = a; }

  update(dt, night = 0) {
    this.t += dt;
    const t = this.t;
    const { armL, armR, legL, legR, hips, torso, head } = this;
    const reset = () => {
      for (const l of [armL, armR, legL, legR]) { l.sh.rotation.set(0, 0, 0); l.el.rotation.set(0, 0, 0); }
      hips.rotation.set(0, 0, 0); torso.rotation.set(0, 0, 0); head.rotation.set(0, 0, 0);
      hips.position.y = 0.95;
    };
    reset();
    switch (this.anim) {
      case 'wave': {
        const w = Math.sin(t * 7);
        armR.sh.rotation.z = -2.6 + w * 0.35; armR.el.rotation.z = -0.3 + w * 0.3;
        armL.sh.rotation.z = Math.sin(t * 7 + 1.5) > 0.3 ? 2.6 + w * 0.3 : 0.2;
        armL.el.rotation.z = 0.2;
        torso.rotation.z = w * 0.04;
        head.rotation.x = -0.35;
        break;
      }
      case 'tread': {
        const s = Math.sin(t * 3.2);
        armL.sh.rotation.z = 1.2 + s * 0.4; armR.sh.rotation.z = -1.2 - s * 0.4;
        armL.sh.rotation.x = s * 0.6; armR.sh.rotation.x = -s * 0.6;
        legL.sh.rotation.x = Math.sin(t * 2.6) * 0.5; legR.sh.rotation.x = -Math.sin(t * 2.6) * 0.5;
        legL.el.rotation.x = 0.6; legR.el.rotation.x = 0.6;
        head.rotation.x = -0.4;
        if (Math.sin(t * 0.7) > 0.4) { armR.sh.rotation.z = -2.8 + Math.sin(t * 8) * 0.3; armR.sh.rotation.x = 0; }
        break;
      }
      case 'sit': {
        hips.position.y = 0.32;
        legL.sh.rotation.x = -1.4; legR.sh.rotation.x = -1.3; legL.el.rotation.x = 1.3; legR.el.rotation.x = 1.2;
        const w = Math.sin(t * 6);
        armR.sh.rotation.z = Math.sin(t * 0.5) > 0 ? -2.5 + w * 0.4 : -0.3;
        armL.sh.rotation.x = -0.6; armL.el.rotation.x = -0.6;
        head.rotation.x = -0.3;
        break;
      }
      case 'hang': {
        armL.sh.rotation.z = 2.9; armR.sh.rotation.z = -2.9; armL.el.rotation.z = 0.2; armR.el.rotation.z = -0.2;
        legL.sh.rotation.x = Math.sin(t * 1.7) * 0.15 - 0.1; legR.sh.rotation.x = -Math.sin(t * 1.7) * 0.15 - 0.15;
        legL.el.rotation.x = 0.25; legR.el.rotation.x = 0.3;
        head.rotation.x = -0.5;
        break;
      }
      case 'walk': {
        const s = Math.sin(t * 6.5);
        legL.sh.rotation.x = s * 0.6; legR.sh.rotation.x = -s * 0.6;
        legL.el.rotation.x = Math.max(0, -s) * 0.8; legR.el.rotation.x = Math.max(0, s) * 0.8;
        armL.sh.rotation.x = -s * 0.5; armR.sh.rotation.x = s * 0.5;
        hips.position.y = 0.95 + Math.abs(s) * 0.04;
        break;
      }
      case 'lie': {
        hips.rotation.x = -Math.PI / 2; hips.position.y = 0.2;
        break;
      }
      default: {
        const s = Math.sin(t * 1.4);
        torso.rotation.z = s * 0.02;
        armL.sh.rotation.z = 0.12; armR.sh.rotation.z = -0.12;
        head.rotation.y = Math.sin(t * 0.3) * 0.5;
      }
    }
    // personal locator strobe (only visible in low light)
    const blink = (Math.sin(t * 6 + this.strobePhase) > 0.92) ? 1 : 0;
    this.strobe.visible = night > 0.15 && this.anim !== 'lie';
    this.strobe.material.opacity = blink * Math.min(1, night * 1.5);
  }
}
