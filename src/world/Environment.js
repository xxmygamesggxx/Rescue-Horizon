import * as THREE from 'three';
import { createSkyMaterial } from './Sky.js';
import { clamp, lerp, smoothstep, valueNoise } from '../core/Noise.js';

export const WEATHER = {
  clear:    { label: 'Clear',         cloud: 0.22, dark: 0.0,  rain: 0.0, fog: 0.000055, wind: 4,  gust: 0.15, waves: 0.55, lightning: 0,   tornado: 0 },
  scattered:{ label: 'Scattered clouds', cloud: 0.45, dark: 0.05, rain: 0.0, fog: 0.00008, wind: 7,  gust: 0.25, waves: 0.8,  lightning: 0,   tornado: 0 },
  overcast: { label: 'Overcast',      cloud: 0.82, dark: 0.3,  rain: 0.0, fog: 0.00018, wind: 10, gust: 0.35, waves: 1.1,  lightning: 0,   tornado: 0 },
  fog:      { label: 'Dense fog',     cloud: 0.75, dark: 0.18, rain: 0.0, fog: 0.0022,  wind: 3,  gust: 0.1,  waves: 0.5,  lightning: 0,   tornado: 0 },
  rain:     { label: 'Rain',          cloud: 0.92, dark: 0.5,  rain: 0.5, fog: 0.00042, wind: 13, gust: 0.5,  waves: 1.15, lightning: 0.1, tornado: 0 },
  storm:    { label: 'Severe storm',  cloud: 1.0,  dark: 0.74, rain: 1.0, fog: 0.00072, wind: 19, gust: 0.8,  waves: 1.75,  lightning: 0.7, tornado: 0 },
  tornado:  { label: 'Tornado warning', cloud: 1.0, dark: 0.82, rain: 0.7, fog: 0.00055, wind: 22, gust: 0.9,  waves: 1.6,  lightning: 0.85, tornado: 1 },
};

const C = (r, g, b) => new THREE.Color(r, g, b);
const PAL = {
  zenithDay: C(0.045, 0.16, 0.52), horizonDay: C(0.42, 0.58, 0.82),
  zenithSet: C(0.14, 0.2, 0.38), horizonSet: C(1.05, 0.56, 0.27),
  zenithNight: C(0.0035, 0.007, 0.02), horizonNight: C(0.018, 0.028, 0.055),
  zenithStorm: C(0.13, 0.15, 0.18), horizonStorm: C(0.3, 0.33, 0.37),
  sunHigh: C(1.0, 0.95, 0.87), sunLow: C(1.0, 0.5, 0.2),
};

const GRADES = {
  day:    { lift: [0.0, 0.004, 0.012], gamma: [1, 1.0, 1.01], gain: [1.0, 1.0, 0.99], saturation: 0.98, contrast: 1.04, vignette: 0.3, exposure: 0.95 },
  sunset: { lift: [0.012, 0.0, 0.02], gamma: [1.02, 1.0, 0.98], gain: [1.06, 0.98, 0.9], saturation: 1.0, contrast: 1.06, vignette: 0.38, exposure: 1.0 },
  night:  { lift: [0.0, 0.006, 0.02], gamma: [0.98, 1.0, 1.05], gain: [0.86, 0.93, 1.1], saturation: 0.78, contrast: 1.03, vignette: 0.45, exposure: 1.3 },
  storm:  { lift: [0.01, 0.016, 0.024], gamma: [0.98, 1.0, 1.03], gain: [0.93, 0.98, 1.05], saturation: 0.74, contrast: 1.08, vignette: 0.45, exposure: 1.05 },
};

export class Environment {
  constructor(engine) {
    this.engine = engine;
    this.renderer = engine.renderer;
    this.time = 18.2; // hours
    this.timeScale = 1 / 150; // game hours per real second
    this.cycle = true;
    this.w = { ...WEATHER.clear };
    this.target = { ...WEATHER.clear };
    this.weatherName = 'clear';
    this.windDir = 0.7; // radians, direction wind blows TOWARD
    this.windOffset = new THREE.Vector2();
    this.flash = 0;
    this.flashPos = new THREE.Vector2();
    this.nextLightning = 5;
    this.lightningCallbacks = [];
    this.simTime = 0;

    this.sunDir = new THREE.Vector3();
    this.moonDir = new THREE.Vector3();
    this.sunColor = new THREE.Color();
    this.zenith = new THREE.Color();
    this.horizon = new THREE.Color();
    this.fogColor = new THREE.Color();
    this.wind = new THREE.Vector3();

    // sky
    this.skyMat = createSkyMaterial();
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(30000, 48, 24), this.skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;

    // env-map capture scene (sky only)
    this.skyScene = new THREE.Scene();
    this.envSkyMat = createSkyMaterial();
    this.skyScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), this.envSkyMat));
    const size = engine.q.envSize;
    this.cubeRT = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.cubeCam = new THREE.CubeCamera(1, 1000, this.cubeRT);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = null;
    this.envTimer = 0;

    // lights
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(engine.q.shadowSize, engine.q.shadowSize);
    const sc = this.sun.shadow.camera;
    sc.left = -40; sc.right = 40; sc.top = 40; sc.bottom = -40; sc.near = 1; sc.far = 600;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.hemi = new THREE.HemisphereLight(0x88aaff, 0x223344, 0.4);
    this.flashLight = new THREE.DirectionalLight(0xc8d4ff, 0);

    this.grade = {
      lift: new THREE.Vector3(), gamma: new THREE.Vector3(1, 1, 1), gain: new THREE.Vector3(1, 1, 1),
      saturation: 1, contrast: 1, vignette: 0.35, exposure: 1,
    };
  }

  addTo(scene) {
    scene.add(this.sky, this.sun, this.sun.target, this.hemi, this.flashLight);
    scene.fog = new THREE.FogExp2(0xffffff, 0.0001);
    this.scene = scene;
  }

  setWeather(name, instant = false) {
    const w = WEATHER[name] || WEATHER.clear;
    this.weatherName = name;
    this.target = { ...w };
    if (instant) this.w = { ...w };
  }

  setTime(h) { this.time = ((h % 24) + 24) % 24; }

  get isNight() { return this.sunDir.y < -0.04; }
  get nightFactor() { return smoothstep(0.02, -0.12, this.sunDir.y); }
  get visibility() { return clamp(1.6 / Math.max(this.w.fog, 0.00002), 400, 30000); }
  get rain() { return this.w.rain; }
  get waveScale() { return this.w.waves; }
  get windSpeed() { return this.w.wind; }
  get storminess() { return this.w.dark; }

  /** Wind velocity at a point (m/s) including gusts and turbulence. */
  windAt(pos, out = new THREE.Vector3()) {
    const t = this.simTime;
    const g = this.w.gust;
    const n1 = valueNoise(pos.x * 0.004 + t * 0.15, pos.z * 0.004, 7) - 0.5;
    const n2 = valueNoise(pos.x * 0.01 - t * 0.31, pos.z * 0.01 + t * 0.2, 13) - 0.5;
    const gust = 1 + (n1 * 1.4 + n2 * 0.8) * g;
    const dir = this.windDir + n2 * g * 0.6;
    const s = this.w.wind * gust;
    out.set(Math.sin(dir) * s, (n1 * 2.0) * g * 2.0, Math.cos(dir) * s);
    return out;
  }

  onLightning(cb) { this.lightningCallbacks.push(cb); }

  update(dt, camera, focus) {
    this.simTime += dt;
    if (this.cycle) this.time = (this.time + dt * this.timeScale) % 24;
    // blend weather
    const k = 1 - Math.exp(-dt * 0.25);
    for (const key of ['cloud', 'dark', 'rain', 'fog', 'wind', 'gust', 'waves', 'lightning', 'tornado']) {
      this.w[key] = lerp(this.w[key], this.target[key], k);
    }

    // sun & moon
    const a = ((this.time - 6) / 24) * Math.PI * 2;
    this.sunDir.set(Math.cos(a) * 0.82, Math.sin(a) * 0.9 + 0.07, -0.35 + Math.sin(a) * 0.05).normalize();
    this.moonDir.set(-this.sunDir.x, Math.max(0.25, -this.sunDir.y), 0.45).normalize();
    const e = this.sunDir.y;
    const dayW = smoothstep(0.05, 0.35, e);
    const setW = smoothstep(-0.12, 0.05, e) * (1 - dayW);
    const nightW = smoothstep(0.02, -0.14, e);
    const dark = this.w.dark;

    // palette
    this.zenith.copy(PAL.zenithNight).lerp(PAL.zenithSet, smoothstep(-0.14, 0.04, e)).lerp(PAL.zenithDay, dayW);
    this.horizon.copy(PAL.horizonNight).lerp(PAL.horizonSet, smoothstep(-0.14, 0.03, e)).lerp(PAL.horizonDay, dayW);
    const lum = lerp(0.04, 1.0, smoothstep(-0.14, 0.2, e));
    const zs = PAL.zenithStorm.clone().multiplyScalar(lum * (1 - dark * 0.35));
    const hs = PAL.horizonStorm.clone().multiplyScalar(lum * (1 - dark * 0.3));
    this.zenith.lerp(zs, smoothstep(0.3, 0.95, this.w.cloud) * 0.85);
    this.horizon.lerp(hs, smoothstep(0.35, 0.95, this.w.cloud) * 0.8);

    this.sunColor.copy(PAL.sunLow).lerp(PAL.sunHigh, smoothstep(0.02, 0.4, e));
    const sunI = 3.4 * smoothstep(-0.04, 0.18, e) * (1 - dark * 0.85) * (1 - this.w.cloud * 0.35);
    const moonI = 0.2 * nightW * (1 - dark * 0.7);

    // fog colour slightly bluer/denser than horizon for aerial perspective
    this.fogColor.copy(this.horizon).multiplyScalar(0.92);
    this.scene.fog.color.copy(this.fogColor);
    this.scene.fog.density = this.w.fog;

    // lights
    const target = focus || camera.position;
    this.sun.target.position.copy(target);
    if (e > -0.04) {
      this.sun.position.copy(target).addScaledVector(this.sunDir, 300);
      this.sun.color.copy(this.sunColor);
      this.sun.intensity = sunI;
    } else {
      this.sun.position.copy(target).addScaledVector(this.moonDir, 300);
      this.sun.color.setRGB(0.55, 0.65, 0.95);
      this.sun.intensity = moonI;
    }
    this.hemi.color.copy(this.zenith).lerp(this.horizon, 0.4).multiplyScalar(1.0);
    this.hemi.groundColor.setRGB(0.03, 0.06, 0.08).multiplyScalar(lum);
    this.hemi.intensity = 0.35 + nightW * 0.1;

    // lightning
    this.nextLightning -= dt;
    if (this.w.lightning > 0.05 && this.nextLightning <= 0) {
      this.nextLightning = lerp(14, 3, this.w.lightning) * (0.5 + Math.random());
      const ang = Math.random() * Math.PI * 2, dist = 600 + Math.random() * 3500;
      const pos = new THREE.Vector3(target.x + Math.cos(ang) * dist, 0, target.z + Math.sin(ang) * dist);
      this.flash = 1;
      this.flashPos.set(pos.x, pos.z);
      this.lightningCallbacks.forEach((cb) => cb(pos, dist));
    }
    this.flash = Math.max(0, this.flash - dt * (2.2 + Math.random() * 3));
    const flicker = this.flash > 0 ? this.flash * (0.6 + 0.4 * Math.sin(this.simTime * 90)) : 0;
    this.flashLight.intensity = flicker * 4;
    this.flashLight.position.set(target.x + this.flashPos.x * 0.0, 800, target.z);

    // clouds drift with wind
    this.windOffset.x += Math.sin(this.windDir) * (this.w.wind * 1.8 + 6) * dt;
    this.windOffset.y += Math.cos(this.windDir) * (this.w.wind * 1.8 + 6) * dt;

    // sky uniforms (both main and env copies)
    for (const m of [this.skyMat, this.envSkyMat]) {
      const u = m.uniforms;
      u.uZenith.value.copy(this.zenith);
      u.uHorizon.value.copy(this.horizon);
      u.uGround.value.copy(this.horizon).multiplyScalar(0.25).add(new THREE.Color(0.0, 0.012, 0.02).multiplyScalar(lum));
      u.uSunDir.value.copy(this.sunDir);
      u.uMoonDir.value.copy(this.moonDir);
      u.uSunColor.value.copy(this.sunColor).multiplyScalar(smoothstep(-0.12, 0.1, e) * 1.6);
      u.uCoverage.value = this.w.cloud;
      u.uDarkness.value = dark;
      u.uCloudOffset.value.copy(this.windOffset);
      u.uTime.value = this.simTime;
      u.uFlash.value = flicker;
      u.uFlashPos.value.copy(this.flashPos).sub(new THREE.Vector2(target.x, target.z));
      u.uNight.value = nightW;
      u.uFogAmount.value = clamp(this.w.fog / 0.0025, 0, 1) * 0.9;
    }
    this.envSkyMat.uniforms.uSunDisk.value = 0;
    this.sky.position.copy(camera.position);

    // grade
    const gw = { day: dayW * (1 - nightW), sunset: setW, night: nightW };
    const sum = gw.day + gw.sunset + gw.night + 1e-5;
    const stormW = smoothstep(0.25, 0.8, dark);
    const blendVec = (key, out) => {
      out.set(0, 0, 0);
      for (const n of ['day', 'sunset', 'night']) {
        const v = GRADES[n][key];
        out.x += v[0] * gw[n] / sum; out.y += v[1] * gw[n] / sum; out.z += v[2] * gw[n] / sum;
      }
      const s = GRADES.storm[key];
      out.x = lerp(out.x, s[0], stormW); out.y = lerp(out.y, s[1], stormW); out.z = lerp(out.z, s[2], stormW);
    };
    blendVec('lift', this.grade.lift);
    blendVec('gamma', this.grade.gamma);
    blendVec('gain', this.grade.gain);
    for (const key of ['saturation', 'contrast', 'vignette', 'exposure']) {
      let v = 0;
      for (const n of ['day', 'sunset', 'night']) v += GRADES[n][key] * gw[n] / sum;
      this.grade[key] = lerp(v, GRADES.storm[key], stormW);
    }
    this.engine.setGrade(this.grade);
    this.engine.grade.uniforms.uFlash.value = flicker * 0.18;

    // refresh environment map periodically
    this.envTimer -= dt;
    if (this.envTimer <= 0) this.updateEnvMap();
  }

  updateEnvMap() {
    this.envTimer = 2.5;
    this.cubeCam.update(this.renderer, this.skyScene);
    const old = this.envRT;
    this.envRT = this.pmrem.fromCubemap(this.cubeRT.texture);
    if (this.scene) {
      this.scene.environment = this.envRT.texture;
      const lum = smoothstep(-0.16, 0.15, this.sunDir.y);
      this.scene.environmentIntensity = lerp(0.35, 1.0, lum) * (1 - this.w.dark * 0.3);
    }
    if (old) old.dispose();
  }
}
