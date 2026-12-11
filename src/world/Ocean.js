import * as THREE from 'three';
import { GLSL_NOISE, mulberry32 } from '../core/Noise.js';

const N_WAVES = 10;
const G = 9.81;
const BASE_L = [118, 84, 61, 44, 31, 22, 15, 10.5, 7, 4.6];
const BASE_A = [0.0085, 0.0095, 0.0105, 0.0105, 0.0105, 0.01, 0.0095, 0.009, 0.0085, 0.008];
const SPREAD = [0.0, 0.32, -0.28, 0.62, -0.55, 0.95, -0.85, 1.35, -1.25, 0.2];

/** Tileable detail normal map built from integer-frequency sine waves (no seams). */
function makeDetailNormalMap(size = 256, seed = 3) {
  const rnd = mulberry32(seed);
  const waves = [];
  for (let i = 0; i < 48; i++) {
    let fx, fy, f;
    do { fx = Math.round((rnd() * 2 - 1) * 22); fy = Math.round((rnd() * 2 - 1) * 22); f = Math.hypot(fx, fy); } while (f < 2);
    waves.push({ fx, fy, a: 1 / Math.pow(f, 1.25), p: rnd() * Math.PI * 2 });
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      let dx = 0, dy = 0;
      for (const w of waves) {
        const c = Math.cos(2 * Math.PI * (w.fx * u + w.fy * v) + w.p) * w.a * 2 * Math.PI;
        dx += c * w.fx; dy += c * w.fy;
      }
      dx *= 0.012; dy *= 0.012;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      data[i + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
      data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function makeRadialGrid(rings, segments) {
  // geometric ring spacing: ~0.8 m near the camera growing to reach the 26 km horizon
  const first = 0.8, R = 26000;
  let lo = 1.0001, hi = 1.2;
  for (let it = 0; it < 60; it++) {
    const g = (lo + hi) / 2;
    if (first * (Math.pow(g, rings) - 1) / (g - 1) > R) hi = g; else lo = g;
  }
  const gr = (lo + hi) / 2;
  const radii = [0];
  let r = 0, step = first;
  for (let i = 0; i < rings; i++) { r += step; radii.push(r); step *= gr; }
  const pos = [];
  const idx = [];
  pos.push(0, 0, 0);
  for (let i = 1; i < radii.length; i++) {
    for (let s = 0; s < segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      pos.push(Math.cos(a) * radii[i], 0, Math.sin(a) * radii[i]);
    }
  }
  for (let s = 0; s < segments; s++) idx.push(0, 1 + ((s + 1) % segments), 1 + s);
  for (let i = 1; i < radii.length - 1; i++) {
    const a0 = 1 + (i - 1) * segments, b0 = 1 + i * segments;
    for (let s = 0; s < segments; s++) {
      const s1 = (s + 1) % segments;
      idx.push(a0 + s, a0 + s1, b0 + s);
      idx.push(a0 + s1, b0 + s1, b0 + s);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  return g;
}

export class Ocean {
  constructor(env, quality) {
    this.env = env;
    this.time = 0;
    this.waves = [];
    for (let i = 0; i < N_WAVES; i++) this.waves.push({ dx: 1, dz: 0, k: 1, A: 0, w: 1, Q: 0, p: (i * 2.399) % (Math.PI * 2) });
    this.uWaves = Array.from({ length: N_WAVES }, () => new THREE.Vector4());
    this.uWaves2 = Array.from({ length: N_WAVES }, () => new THREE.Vector4());
    this.islands = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0));
    this.detail = makeDetailNormalMap(256);

    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 },
      uWaves: { value: this.uWaves },
      uWaves2: { value: this.uWaves2 },
      uEnv: { value: null },
      uDetail: { value: this.detail },
      uSunDir: { value: new THREE.Vector3() },
      uSunColor: { value: new THREE.Color() },
      uAmbient: { value: new THREE.Color() },
      uDeep: { value: new THREE.Color(0.004, 0.026, 0.05) },
      uScatter: { value: new THREE.Color(0.02, 0.17, 0.2) },
      uShallow: { value: new THREE.Color(0.03, 0.3, 0.3) },
      uRough: { value: 0.1 },
      uFoamAmt: { value: 0.5 },
      uRain: { value: 0 },
      uWind: { value: new THREE.Vector2(1, 0) },
      uHeli: { value: new THREE.Vector3(0, 9999, 0) },
      uDownwash: { value: 0 },
      uSpotPos: { value: new THREE.Vector4(0, 0, 0, 0) },
      uSpotDir: { value: new THREE.Vector4(0, -1, 0, 0.9) },
      uSpotColor: { value: new THREE.Color(1, 0.96, 0.9) },
      uIslands: { value: this.islands },
      uFlash: { value: 0 },
      uEnvIntensity: { value: 1 },
      uWaveAmp: { value: 1 },
    }]);
    uniforms.uWaves.value = this.uWaves;
    uniforms.uWaves2.value = this.uWaves2;
    uniforms.uIslands.value = this.islands;

    this.material = new THREE.ShaderMaterial({
      uniforms,
      fog: true,
      vertexShader: /* glsl */ `
        #define NW ${N_WAVES}
        uniform float uTime;
        uniform vec4 uWaves[NW];
        uniform vec4 uWaves2[NW];
        varying vec3 vWorld;
        varying vec3 vNormalW;
        varying float vCrest;
        varying float vHeight;
        #include <fog_pars_vertex>
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vec2 xz = wp.xz;
          float dist = length(cameraPosition.xz - xz);
          vec3 disp = vec3(0.0);
          vec3 nrm = vec3(0.0, 1.0, 0.0);
          float crest = 0.0;
          for (int i = 0; i < NW; i++) {
            vec4 a = uWaves[i]; vec4 b = uWaves2[i];
            float L = 6.2831853 / a.z;
            float fade = 1.0 - smoothstep(L * 22.0, L * 80.0, dist);
            float A = a.w * fade;
            float f = a.z * dot(a.xy, xz) - b.x * uTime + b.z;
            float s = sin(f), c = cos(f);
            disp.xz += b.y * A * a.xy * c;
            disp.y += A * s;
            float wa = a.z * A;
            nrm.x -= a.x * wa * c;
            nrm.z -= a.y * wa * c;
            nrm.y -= b.y * wa * s;
            crest += b.y * wa * s;
          }
          wp.xyz += disp;
          vWorld = wp.xyz;
          vNormalW = nrm;
          vCrest = crest;
          vHeight = disp.y;
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime, uRough, uFoamAmt, uRain, uDownwash, uFlash, uEnvIntensity, uWaveAmp;
        uniform samplerCube uEnv;
        uniform sampler2D uDetail;
        uniform vec3 uSunDir, uSunColor, uAmbient, uDeep, uScatter, uShallow, uHeli, uSpotColor;
        uniform vec2 uWind;
        uniform vec4 uSpotPos, uSpotDir;
        uniform vec4 uIslands[8];
        varying vec3 vWorld;
        varying vec3 vNormalW;
        varying float vCrest;
        varying float vHeight;
        #include <fog_pars_fragment>
        ${GLSL_NOISE}

        vec3 detailN(vec2 uv) { return texture2D(uDetail, uv).xyz * 2.0 - 1.0; }

        void main() {
          vec3 V = cameraPosition - vWorld;
          float dist = length(V);
          V /= dist;
          vec2 xz = vWorld.xz;

          // ---- normals: geometric gerstner + two scrolling detail layers + rain ripples + downwash
          vec3 N = normalize(vNormalW);
          float detailFade = 1.0 - smoothstep(60.0, 900.0, dist);
          vec2 w = uWind;
          vec3 d1 = detailN(xz / 21.0 + w * uTime * 0.018);
          vec3 d2 = detailN(xz / 7.3 - vec2(w.y, -w.x) * uTime * 0.03 + 0.37);
          vec3 d3 = detailN(xz / 63.0 + w * uTime * 0.008 + 0.71);
          vec2 dn = (d1.xy * 0.55 + d2.xy * 0.4) * detailFade + d3.xy * 0.45;
          // rain ripples
          if (uRain > 0.01) {
            vec2 rc = xz * 1.7;
            vec2 cell = floor(rc);
            vec2 f = fract(rc) - 0.5;
            float h = hash12(cell);
            float ph = fract(uTime * 1.3 + h);
            float r = length(f);
            float ring = sin((r - ph * 0.6) * 40.0) * smoothstep(0.5, 0.0, r) * (1.0 - ph);
            dn += normalize(f + 1e-4) * ring * 0.45 * uRain * (1.0 - smoothstep(10.0, 60.0, dist));
          }
          // rotor downwash ripples
          vec2 toH = xz - uHeli.xz;
          float rH = length(toH);
          float dwRad = 7.0 + max(uHeli.y, 0.0) * 0.55;
          float dw = uDownwash * exp(-pow(rH / dwRad, 2.0));
          dn += normalize(toH + 1e-4) * sin(rH * 1.4 - uTime * 16.0) * 0.3 * dw;
          N = normalize(N + vec3(dn.x, 0.0, dn.y) * (0.75 + uRough * 1.2));

          float NdV = max(dot(N, V), 0.0);
          float fres = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
          fres = mix(fres, 0.02, smoothstep(1500.0, 12000.0, dist) * 0.3);

          vec3 R = reflect(-V, N);
          R.y = abs(R.y);
          vec3 refl = textureCube(uEnv, R, uRough * 5.0).rgb * uEnvIntensity;

          // ---- water body (subsurface scattering through thin crests)
          vec3 L = uSunDir;
          float crestH = clamp(vHeight / max(uWaveAmp, 0.2) * 0.5 + 0.45, 0.0, 1.0);
          float back = pow(clamp(dot(V, -L) * 0.5 + 0.5, 0.0, 1.0), 3.0);
          float sss = crestH * crestH * (0.35 + back * 1.2);
          vec3 body = uDeep * (uAmbient * 1.6 + 0.02) + uScatter * sss * (uSunColor * 0.32 + uAmbient * 0.45);
          body += uScatter * max(dot(N, L), 0.0) * uSunColor * 0.04;

          // shallow turquoise near islands
          float shallow = 0.0;
          for (int i = 0; i < 8; i++) {
            vec4 isl = uIslands[i];
            if (isl.z <= 0.0) continue;
            float d = length(xz - isl.xy) / isl.z;
            float n = vnoise(xz * 0.02 + isl.xy) * 0.25;
            shallow = max(shallow, smoothstep(1.4 + n, 0.95, d));
          }
          body = mix(body, uShallow * (uAmbient * 1.2 + uSunColor * 0.25 * max(L.y, 0.0)), shallow * 0.75);

          vec3 col = mix(body, refl, fres);

          // ---- sun specular (sharp glint + broad sheen)
          float sp = max(dot(R, L), 0.0);
          float glint = pow(sp, mix(900.0, 140.0, uRough)) * mix(9.0, 2.5, uRough) + pow(sp, 70.0) * 0.35;
          col += uSunColor * glint * (1.0 - uFlash * 0.0);

          // ---- foam: crest whitecaps + downwash spray
          float fn = fbm2(xz * 0.28 + w * uTime * 0.25, 3);
          float fn2 = vnoise(xz * 1.6 - uTime * 0.4);
          float crestFoam = smoothstep(0.42, 0.95, vCrest + fn * 0.35 - 0.1) * uFoamAmt;
          float streak = smoothstep(0.62, 0.8, fbm2(vec2(dot(xz, w), dot(xz, vec2(-w.y, w.x)) * 0.25) * 0.15 + uTime * 0.05, 3)) * uFoamAmt * 0.25;
          float foam = clamp(crestFoam * (0.5 + fn2 * 0.8) + streak * fn2, 0.0, 1.0);
          // downwash: an expanding ring of spray with radial streaks, calmer water right underneath
          float ringW = exp(-pow((rH - dwRad * 0.75) / (dwRad * 0.45), 2.0));
          float radial = fbm2(vec2(atan(toH.y, toH.x) * 3.0 + fn * 2.0, rH * 0.18 - uTime * 1.6), 4);
          float wash = uDownwash * ringW * smoothstep(0.4, 0.85, radial * 0.7 + fn2 * 0.25 + fn * 0.25) * 0.6;
          foam = max(foam, wash);
          foam *= 1.0 - smoothstep(800.0, 4000.0, dist);
          vec3 foamCol = uSunColor * max(L.y, 0.0) * 0.55 + uAmbient * 1.3 + 0.01;
          col = mix(col, foamCol, foam * 0.85);

          // ---- searchlight
          if (uSpotPos.w > 0.0) {
            vec3 toL = uSpotPos.xyz - vWorld;
            float dl = length(toL);
            vec3 Ls = toL / dl;
            float cone = smoothstep(uSpotDir.w, uSpotDir.w + 0.035, dot(-Ls, uSpotDir.xyz));
            float att = uSpotPos.w / (1.0 + dl * dl * 0.0009);
            vec3 Hs = normalize(Ls + V);
            float spec = pow(max(dot(N, Hs), 0.0), 220.0) * 6.0;
            vec3 lightTerm = uScatter * 0.6 * (0.4 + crestH) + vec3(0.03) + foam * 0.6 + spec;
            col += uSpotColor * att * cone * lightTerm;
          }

          // lightning flash lights the sea
          col += vec3(0.5, 0.55, 0.7) * uFlash * (0.05 + fres * 0.6);

          gl_FragColor = vec4(col, 1.0);
          #include <fog_fragment>
        }
      `,
    });

    this.mesh = new THREE.Mesh(makeRadialGrid(quality.oceanRings, quality.oceanSegments), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
    this.mesh.receiveShadow = false;
    this.updateWaves();
  }

  setIslands(list) {
    for (let i = 0; i < 8; i++) {
      const isl = list[i];
      if (isl) this.islands[i].set(isl.x, isl.z, isl.radius, 1);
      else this.islands[i].set(0, 0, 0, 0);
    }
  }

  updateWaves() {
    const S = Math.max(0.2, this.env.waveScale);
    const wd = this.env.windDir;
    const qTotal = 0.55 + Math.min(0.3, S * 0.12);
    let ampSum = 0;
    for (let i = 0; i < N_WAVES; i++) {
      const wv = this.waves[i];
      const L = BASE_L[i] * (0.65 + 0.35 * S);
      const k = (2 * Math.PI) / L;
      const A = L * BASE_A[i] * S * (i < 3 ? 0.9 + 0.1 * S : 1);
      const ang = wd + SPREAD[i];
      wv.dx = Math.sin(ang); wv.dz = Math.cos(ang);
      wv.k = k; wv.A = A; wv.w = Math.sqrt(G * k);
      wv.Q = Math.min(1, qTotal / (k * A * N_WAVES + 1e-6));
      ampSum += A;
      this.uWaves[i].set(wv.dx, wv.dz, k, A);
      this.uWaves2[i].set(wv.w, wv.Q, wv.p, 0);
    }
    this.ampSum = ampSum;
    this.material.uniforms.uWaveAmp.value = ampSum;
  }

  /** Raw displacement at a grid point (x,z). */
  displacement(x, z, out) {
    const t = this.time;
    let dx = 0, dy = 0, dz = 0;
    for (const w of this.waves) {
      const f = w.k * (w.dx * x + w.dz * z) - w.w * t + w.p;
      const c = Math.cos(f);
      dx += w.Q * w.A * w.dx * c;
      dz += w.Q * w.A * w.dz * c;
      dy += w.A * Math.sin(f);
    }
    out.x = dx; out.y = dy; out.z = dz;
    return out;
  }

  /** Surface height at world (x,z): inverts the horizontal Gerstner displacement iteratively. */
  heightAt(x, z) {
    const d = this._d || (this._d = { x: 0, y: 0, z: 0 });
    let px = x, pz = z;
    for (let i = 0; i < 3; i++) {
      this.displacement(px, pz, d);
      px = x - d.x; pz = z - d.z;
    }
    this.displacement(px, pz, d);
    return d.y;
  }

  normalAt(x, z, out = new THREE.Vector3()) {
    const e = 1.2;
    const hL = this.heightAt(x - e, z), hR = this.heightAt(x + e, z);
    const hD = this.heightAt(x, z - e), hU = this.heightAt(x, z + e);
    return out.set(hL - hR, 2 * e, hD - hU).normalize();
  }

  update(dt, camera, ctx) {
    this.time += dt;
    this.updateWaves();
    const u = this.material.uniforms;
    const env = this.env;
    u.uTime.value = this.time;
    u.uEnv.value = env.cubeRT.texture;
    u.uSunDir.value.copy(env.sunDir.y > -0.04 ? env.sunDir : env.moonDir);
    const sunVis = env.sunDir.y > -0.04 ? 1 : 0.12;
    u.uSunColor.value.copy(env.sunDir.y > -0.04 ? env.sunColor : new THREE.Color(0.6, 0.7, 1.0))
      .multiplyScalar(env.sun.intensity / 3.4 * (env.sunDir.y > -0.04 ? 1 : 2.5) * sunVis);
    u.uAmbient.value.copy(env.zenith).lerp(env.horizon, 0.5).multiplyScalar(0.55);
    u.uRough.value = Math.min(1, 0.08 + env.w.wind / 30 + env.rain * 0.2);
    u.uFoamAmt.value = Math.min(1.2, 0.18 + env.waveScale * 0.38 + env.w.wind / 50);
    u.uRain.value = env.rain;
    u.uWind.value.set(Math.sin(env.windDir), Math.cos(env.windDir));
    u.uFlash.value = env.flashLight.intensity / 4;
    u.uEnvIntensity.value = 0.9;
    if (ctx) {
      u.uHeli.value.copy(ctx.heliPos);
      u.uDownwash.value = ctx.downwash;
      if (ctx.spot) {
        u.uSpotPos.value.set(ctx.spot.pos.x, ctx.spot.pos.y, ctx.spot.pos.z, ctx.spot.intensity);
        u.uSpotDir.value.set(ctx.spot.dir.x, ctx.spot.dir.y, ctx.spot.dir.z, ctx.spot.cos);
      } else u.uSpotPos.value.w = 0;
    } else { u.uDownwash.value = 0; u.uSpotPos.value.w = 0; }
    this.mesh.position.set(camera.position.x, 0, camera.position.z);
  }
}
