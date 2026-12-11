import * as THREE from 'three';
import { GLSL_NOISE } from '../core/Noise.js';

/** GPU rain: streaks wrapped in a box around the camera, slanted by wind and motion. */
class Rain {
  constructor(count) {
    const pos = new Float32Array(count * 2 * 3);
    const seed = new Float32Array(count * 2);
    const end = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const x = Math.random(), y = Math.random(), z = Math.random();
      for (let k = 0; k < 2; k++) {
        pos.set([x, y, z], (i * 2 + k) * 3);
        seed[i * 2 + k] = Math.random();
        end[i * 2 + k] = k;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3() },
        uBox: { value: new THREE.Vector3(60, 40, 60) }, uIntensity: { value: 0 }, uColor: { value: new THREE.Color(0.6, 0.65, 0.72) },
      },
      vertexShader: /* glsl */ `
        attribute float aSeed; attribute float aEnd;
        uniform float uTime; uniform vec3 uCam; uniform vec3 uVel; uniform vec3 uBox;
        varying float vA; varying float vEnd;
        void main() {
          float speed = 18.0 + aSeed * 6.0;
          vec3 fall = vec3(uVel.x, -speed, uVel.z);
          vec3 p = position * uBox;
          p += fall * uTime;
          p = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;
          vec3 streak = normalize(fall) * (0.9 + aSeed * 0.6);
          p -= streak * aEnd;
          vA = 1.0 - aEnd * 0.8; vEnd = aEnd;
          float d = length(p - uCam);
          vA *= smoothstep(2.0, 6.0, d) * (1.0 - smoothstep(16.0, 30.0, d));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uIntensity; uniform vec3 uColor; varying float vA; varying float vEnd;
        void main() { gl_FragColor = vec4(uColor * vA * uIntensity * 0.38, 1.0); }
      `,
    });
    this.mesh = new THREE.LineSegments(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
  }
}

/** Tornado: layered twisting funnel shells, ground spray ring and orbiting debris field. */
export class Tornado {
  constructor() {
    this.group = new THREE.Group();
    this.active = false;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector2();
    this.radius = 90;
    this.time = 0;
    const H = 1350;
    this.height = H;
    const shellMat = (k) => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uK: { value: k }, uLight: { value: new THREE.Color(0.3, 0.32, 0.35) }, uFlash: { value: 0 } }]),
      vertexShader: /* glsl */ `
        uniform float uTime; uniform float uK; varying vec2 vUv; varying float vH; varying vec3 vN; varying vec3 vV;
        #include <fog_pars_vertex>
        void main() {
          vUv = uv; vH = uv.y;
          vec3 p = position;
          float sway = sin(uv.y * 3.0 + uTime * 0.4 + uK) * 40.0 * uv.y * uv.y;
          p.x += sway; p.z += cos(uv.y * 2.3 + uTime * 0.33) * 30.0 * uv.y * uv.y;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz);
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform float uK; uniform vec3 uLight; uniform float uFlash;
        varying vec2 vUv; varying float vH; varying vec3 vN; varying vec3 vV;
        #include <fog_pars_fragment>
        ${GLSL_NOISE}
        void main() {
          float ang = vUv.x * 6.2831853;
          vec2 q = vec2(vUv.x * 6.0 - uTime * (0.9 + uK * 0.3) - vH * 3.0, vH * 9.0 - uTime * 0.5);
          float n = fbm2(q * vec2(1.0, 1.0) + uK * 7.0, 5);
          float streaks = fbm2(vec2(vUv.x * 24.0 - uTime * 2.2 + vH * 10.0, vH * 3.0), 3);
          float dens = smoothstep(0.32, 0.75, n * 0.75 + streaks * 0.45);
          float edge = pow(abs(dot(normalize(vN), vV)), 0.7);
          float a = dens * edge * smoothstep(0.0, 0.06, vH) * (1.0 - smoothstep(0.82, 1.0, vH)) * (0.55 + uK * 0.12);
          vec3 col = uLight * (0.55 + n * 0.6) + vec3(0.6, 0.65, 0.8) * uFlash;
          col *= 0.75 + 0.25 * vH;
          gl_FragColor = vec4(col, a);
          #include <fog_fragment>
        }
      `,
    });
    this.shells = [];
    const prof = (y, base, top) => base + (top - base) * Math.pow(y, 2.2);
    for (let k = 0; k < 3; k++) {
      const pts = [];
      for (let i = 0; i <= 40; i++) {
        const y = i / 40;
        pts.push(new THREE.Vector2(prof(y, 14 + k * 9, 260 + k * 80) * (1 + Math.sin(y * 9 + k) * 0.06), y * H));
      }
      const geo = new THREE.LatheGeometry(pts, 48);
      const m = new THREE.Mesh(geo, shellMat(k));
      m.renderOrder = 15;
      m.frustumCulled = false;
      this.group.add(m);
      this.shells.push(m);
    }
    // wall cloud cap
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(900, 500, 160, 48, 1, true), shellMat(3));
    cap.position.y = H - 60;
    cap.renderOrder = 14;
    this.group.add(cap);
    this.shells.push(cap);
    // debris instanced (planks / sheets) orbiting
    const N = 260;
    this.debris = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, 0.12, 0.5), new THREE.MeshStandardMaterial({ color: 0x5a4a3a, roughness: 0.9 }), N);
    this.debris.frustumCulled = false;
    this.debris.castShadow = true;
    this.debrisData = [];
    for (let i = 0; i < N; i++) this.debrisData.push({ r: 12 + Math.random() * 120, a: Math.random() * 6.28, h: Math.random() * 380, s: 0.5 + Math.random() * 1.8, spin: Math.random() * 6 });
    this.group.add(this.debris);
    this.group.visible = false;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
  }

  start(x, z, vx = 2, vz = 1) {
    this.active = true; this.group.visible = true;
    this.pos.set(x, 0, z); this.vel.set(vx, vz);
  }
  stop() { this.active = false; this.group.visible = false; }

  /** Wind field contribution (m/s) at a point: swirl + inflow + updraft. */
  windAt(p, out) {
    out.set(0, 0, 0);
    if (!this.active) return out;
    const dx = p.x - this.pos.x, dz = p.z - this.pos.z;
    const r = Math.hypot(dx, dz) + 1e-3;
    const core = this.radius;
    const swirl = 75 * (r < core ? r / core : Math.pow(core / r, 1.15));
    const inflow = -18 * Math.exp(-r / (core * 3));
    out.x = (-dz / r) * swirl + (dx / r) * inflow;
    out.z = (dx / r) * swirl + (dz / r) * inflow;
    out.y = 30 * Math.exp(-Math.pow(r / (core * 1.2), 2)) * Math.max(0, 1 - p.y / 1200);
    return out;
  }

  /** returns hazard 0..1 near the funnel (debris impacts) */
  hazard(p) {
    if (!this.active) return 0;
    const r = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
    return Math.max(0, 1 - r / (this.radius * 2.2)) * (p.y < 420 ? 1 : 0.3);
  }

  update(dt, env, particles, ocean) {
    if (!this.active) return;
    this.time += dt;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.y * dt;
    this.group.position.set(this.pos.x, 0, this.pos.z);
    for (let i = 0; i < this.shells.length; i++) {
      const s = this.shells[i];
      s.rotation.y -= dt * (0.9 - i * 0.18);
      s.material.uniforms.uTime.value = this.time;
      s.material.uniforms.uLight.value.copy(env.horizon).multiplyScalar(0.7).add(new THREE.Color(0.06, 0.06, 0.065));
      s.material.uniforms.uFlash.value = env.flashLight.intensity / 4;
    }
    // debris orbit
    for (let i = 0; i < this.debrisData.length; i++) {
      const d = this.debrisData[i];
      const w = 1.6 * Math.pow(30 / (d.r + 10), 0.8);
      d.a += w * dt; d.h += dt * (12 - d.h * 0.02); if (d.h > 420) d.h = 0;
      const x = Math.cos(d.a) * d.r * (1 + d.h / 900), z = Math.sin(d.a) * d.r * (1 + d.h / 900);
      this._e.set(this.time * d.spin, d.a, this.time * d.spin * 0.7);
      this._q.setFromEuler(this._e);
      this._m.compose(new THREE.Vector3(x, d.h + 1, z), this._q, new THREE.Vector3(d.s, d.s, d.s));
      this.debris.setMatrixAt(i, this._m);
    }
    this.debris.instanceMatrix.needsUpdate = true;
    // sea spray ring at the base
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * 6.28, r = this.radius * (0.4 + Math.random() * 0.9);
      const x = this.pos.x + Math.cos(a) * r, z = this.pos.z + Math.sin(a) * r;
      particles.spray.emit({
        x, y: ocean.heightAt(x, z) + 1, z,
        vx: -Math.sin(a) * 40, vz: Math.cos(a) * 40, vy: 8 + Math.random() * 18,
        life: 4, size: 10, sizeEnd: 45, alpha: 0.35, r: 0.62, g: 0.66, b: 0.7, drag: 0.6, buoy: 2, spin: 1,
      });
    }
  }
}

export class Weather {
  constructor(scene, env, quality) {
    this.env = env;
    this.rain = new Rain(quality.rain);
    scene.add(this.rain.mesh);
    this.tornado = new Tornado();
    scene.add(this.tornado.group);
    // lightning bolt
    this.boltMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 8, 11), transparent: true, opacity: 1, fog: false });
    this.bolt = null;
    this.boltLife = 0;
    this.scene = scene;
    this.audio = null;
    env.onLightning((pos, dist) => this.strike(pos, dist));
  }

  strike(pos, dist) {
    if (this.bolt) { this.scene.remove(this.bolt); this.bolt.geometry.dispose(); }
    const pts = [];
    let p = new THREE.Vector3(pos.x, 1300, pos.z);
    pts.push(p.clone());
    while (p.y > 0) {
      p = p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 70, -40 - Math.random() * 60, (Math.random() - 0.5) * 70));
      p.y = Math.max(0, p.y);
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.1);
    this.bolt = new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 3, 1.6 + Math.random(), 4, false), this.boltMat);
    this.bolt.frustumCulled = false;
    this.scene.add(this.bolt);
    this.boltLife = 0.25;
    if (this.audio) this.audio.thunder(dist);
  }

  update(dt, camera, velocity) {
    const env = this.env;
    const r = this.rain.material.uniforms;
    r.uTime.value += dt;
    r.uCam.value.copy(camera.position);
    const w = env.windAt(camera.position, new THREE.Vector3());
    r.uVel.value.set(w.x - (velocity ? velocity.x : 0) * 0.5, 0, w.z - (velocity ? velocity.z : 0) * 0.5);
    r.uIntensity.value = env.rain;
    r.uColor.value.copy(env.horizon).multiplyScalar(0.55).addScalar(0.015 + env.flashLight.intensity * 0.15);
    this.rain.mesh.visible = env.rain > 0.02;
    if (this.bolt) {
      this.boltLife -= dt;
      this.boltMat.opacity = Math.max(0, this.boltLife / 0.25) * (Math.random() > 0.3 ? 1 : 0.3);
      if (this.boltLife <= 0) { this.scene.remove(this.bolt); this.bolt.geometry.dispose(); this.bolt = null; }
    }
  }
}
