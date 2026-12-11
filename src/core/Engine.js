import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';

/**
 * Cinematic colour grade, applied in display space after filmic (AgX) tone mapping.
 * Lift / gamma / gain, saturation, contrast, white balance tint, vignette, soft film grain
 * and a subtle lens-wetness / lightning flash term.
 */
export const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uLift: { value: new THREE.Vector3(0.0, 0.0, 0.0) },
    uGamma: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
    uGain: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
    uSaturation: { value: 1.0 },
    uContrast: { value: 1.0 },
    uVignette: { value: 0.35 },
    uGrain: { value: 0.025 },
    uFlash: { value: 0.0 },
    uDamage: { value: 0.0 },
    uWet: { value: 0.0 },
    uFade: { value: 0.0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uSaturation, uContrast, uVignette, uGrain, uFlash, uDamage, uWet, uFade;
    uniform vec3 uLift, uGamma, uGain;
    uniform vec2 uResolution;
    varying vec2 vUv;

    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

    void main() {
      vec2 uv = vUv;
      // lens wetness: small refractive wobble when flying through rain
      if (uWet > 0.001) {
        vec2 cell = floor(uv * vec2(38.0, 22.0));
        float h = hash(cell + floor(uTime * 0.6));
        float drop = step(0.965, h);
        vec2 f = fract(uv * vec2(38.0, 22.0)) - 0.5;
        float d = smoothstep(0.45, 0.0, length(f));
        uv += f * d * drop * 0.012 * uWet;
      }
      vec3 col = texture2D(tDiffuse, uv).rgb;

      // lift / gamma / gain (ASC-CDL style)
      col = col * uGain + uLift * (1.0 - col);
      col = pow(max(col, 0.0), 1.0 / uGamma);

      // contrast around mid-grey, preserving highlights softly
      col = (col - 0.5) * uContrast + 0.5;

      // saturation (luma-preserving)
      float l = luma(col);
      col = mix(vec3(l), col, uSaturation);

      // lightning flash
      col += uFlash * vec3(0.55, 0.6, 0.75) * (0.4 + 0.6 * l);

      // vignette
      vec2 q = vUv - 0.5;
      float vig = smoothstep(0.95, 0.25, length(q * vec2(1.0, 0.85)));
      col *= mix(1.0, vig, uVignette);

      // damage tint at screen edges
      col = mix(col, col * vec3(1.25, 0.6, 0.55), uDamage * smoothstep(0.25, 0.75, length(q)));

      // film grain (very subtle, luminance weighted)
      float g = hash(vUv * uResolution + fract(uTime * 13.7) * 100.0) - 0.5;
      col += g * uGrain * (1.0 - l * 0.6);

      col = mix(col, vec3(0.0), uFade);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

export const QUALITY = {
  low: { pixelRatio: 0.75, shadows: false, shadowSize: 1024, bloom: false, smaa: false, oceanSegments: 192, oceanRings: 150, rain: 4000, envSize: 128 },
  medium: { pixelRatio: 1.0, shadows: true, shadowSize: 1024, bloom: true, smaa: false, oceanSegments: 256, oceanRings: 170, rain: 7000, envSize: 128 },
  high: { pixelRatio: 1.0, shadows: true, shadowSize: 2048, bloom: true, smaa: true, oceanSegments: 320, oceanRings: 185, rain: 11000, envSize: 256 },
  ultra: { pixelRatio: 1.5, shadows: true, shadowSize: 4096, bloom: true, smaa: true, oceanSegments: 400, oceanRings: 200, rain: 16000, envSize: 256 },
};

export class Engine {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.settings = settings;
    this.q = QUALITY[settings.quality] || QUALITY.high;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = this.q.shadows;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = renderer;

    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 60000);
    this.scene = null;

    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
    this.renderPass = new RenderPass(new THREE.Scene(), this.camera);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.55, 0.92);
    this.output = new OutputPass();
    this.grade = new ShaderPass(GradeShader);
    this.smaa = new SMAAPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.output);
    this.composer.addPass(this.grade);
    this.composer.addPass(this.smaa);

    this.applyQuality();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  applyQuality() {
    this.q = QUALITY[this.settings.quality] || QUALITY.high;
    this.renderer.shadowMap.enabled = this.q.shadows && this.settings.shadows !== false;
    this.bloom.enabled = this.q.bloom && this.settings.bloom !== false;
    this.smaa.enabled = this.q.smaa;
    this.resize();
  }

  setScene(scene, camera) {
    this.scene = scene;
    if (camera) this.camera = camera;
    this.renderPass.scene = scene;
    this.renderPass.camera = this.camera;
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, 2) * this.q.pixelRatio * (this.settings.resolutionScale || 1);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.grade.uniforms.uResolution.value.set(w * pr, h * pr);
  }

  /** Weather/time driven grade parameters, blended smoothly by the environment. */
  setGrade(g) {
    const u = this.grade.uniforms;
    u.uLift.value.copy(g.lift);
    u.uGamma.value.copy(g.gamma);
    u.uGain.value.copy(g.gain);
    u.uSaturation.value = g.saturation;
    u.uContrast.value = g.contrast;
    u.uVignette.value = g.vignette;
    this.renderer.toneMappingExposure = g.exposure;
  }

  render(dt) {
    this.grade.uniforms.uTime.value += dt;
    this.composer.render(dt);
  }
}
