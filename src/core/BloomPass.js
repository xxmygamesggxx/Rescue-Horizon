import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/**
 * Compact dual-filter (Kawase) bloom. Bright-pass, progressive down/up-sampling and a
 * non-blended composite into the write buffer (robust on every WebGL2 implementation).
 */
const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export class BloomPass extends Pass {
  constructor(strength = 0.25, threshold = 0.9, levels = 5) {
    super();
    this.strength = strength; this.threshold = threshold; this.levels = levels;
    this.needsSwap = true;
    const opts = { type: THREE.HalfFloatType, depthBuffer: false };
    this.down = []; this.up = [];
    for (let i = 0; i < levels; i++) { this.down.push(new THREE.WebGLRenderTarget(1, 1, opts)); this.up.push(new THREE.WebGLRenderTarget(1, 1, opts)); }
    this.bright = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uThreshold: { value: threshold } }, vertexShader: VS,
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uThreshold; varying vec2 vUv;
        void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; c = min(c, vec3(64.0)); float l = max(c.r, max(c.g, c.b));
          float k = max(l - uThreshold, 0.0) / max(l, 1e-4); gl_FragColor = vec4(c * k, 1.0); }`,
    });
    this.downMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2() } }, vertexShader: VS,
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uTexel; varying vec2 vUv;
        void main(){ vec2 o = uTexel; vec3 s = texture2D(tDiffuse, vUv).rgb * 4.0;
          s += texture2D(tDiffuse, vUv + vec2(-o.x, -o.y)).rgb + texture2D(tDiffuse, vUv + vec2(o.x, -o.y)).rgb
             + texture2D(tDiffuse, vUv + vec2(-o.x, o.y)).rgb + texture2D(tDiffuse, vUv + vec2(o.x, o.y)).rgb;
          gl_FragColor = vec4(s / 8.0, 1.0); }`,
    });
    this.upMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, tPrev: { value: null }, uTexel: { value: new THREE.Vector2() } }, vertexShader: VS,
      fragmentShader: `uniform sampler2D tDiffuse; uniform sampler2D tPrev; uniform vec2 uTexel; varying vec2 vUv;
        void main(){ vec2 o = uTexel; vec3 s = vec3(0.0);
          s += texture2D(tDiffuse, vUv + vec2(-o.x * 2.0, 0.0)).rgb + texture2D(tDiffuse, vUv + vec2(o.x * 2.0, 0.0)).rgb;
          s += texture2D(tDiffuse, vUv + vec2(0.0, -o.y * 2.0)).rgb + texture2D(tDiffuse, vUv + vec2(0.0, o.y * 2.0)).rgb;
          s += (texture2D(tDiffuse, vUv + vec2(-o.x, o.y)).rgb + texture2D(tDiffuse, vUv + vec2(o.x, o.y)).rgb
             + texture2D(tDiffuse, vUv + vec2(-o.x, -o.y)).rgb + texture2D(tDiffuse, vUv + vec2(o.x, -o.y)).rgb) * 2.0;
          gl_FragColor = vec4(s / 12.0 + texture2D(tPrev, vUv).rgb, 1.0); }`,
    });
    this.compMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, tBloom: { value: null }, uStrength: { value: strength } }, vertexShader: VS,
      fragmentShader: `uniform sampler2D tDiffuse; uniform sampler2D tBloom; uniform float uStrength; varying vec2 vUv;
        void main(){ vec4 c = texture2D(tDiffuse, vUv); gl_FragColor = vec4(c.rgb + texture2D(tBloom, vUv).rgb * uStrength, 1.0); }`,
    });
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    this.quad = new FullScreenQuad();
  }

  setSize(w, h) {
    let cw = Math.max(1, w >> 1), ch = Math.max(1, h >> 1);
    for (let i = 0; i < this.levels; i++) {
      this.down[i].setSize(cw, ch); this.up[i].setSize(cw, ch);
      cw = Math.max(1, cw >> 1); ch = Math.max(1, ch >> 1);
    }
  }

  render(renderer, writeBuffer, readBuffer) {
    const q = this.quad;
    // bright pass into level 0
    this.bright.uniforms.tDiffuse.value = readBuffer.texture;
    this.bright.uniforms.uThreshold.value = this.threshold;
    q.material = this.bright; renderer.setRenderTarget(this.down[0]); q.render(renderer);
    // downsample
    q.material = this.downMat;
    for (let i = 1; i < this.levels; i++) {
      const src = this.down[i - 1];
      this.downMat.uniforms.tDiffuse.value = src.texture;
      this.downMat.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      renderer.setRenderTarget(this.down[i]); q.render(renderer);
    }
    // upsample, accumulating
    q.material = this.upMat;
    let prev = this.down[this.levels - 1];
    for (let i = this.levels - 2; i >= 0; i--) {
      this.upMat.uniforms.tDiffuse.value = prev.texture;
      this.upMat.uniforms.tPrev.value = this.down[i].texture;
      this.upMat.uniforms.uTexel.value.set(1 / prev.width, 1 / prev.height);
      renderer.setRenderTarget(this.up[i]); q.render(renderer);
      prev = this.up[i];
    }
    // composite
    this.compMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.compMat.uniforms.tBloom.value = prev.texture;
    this.compMat.uniforms.uStrength.value = this.strength / this.levels * 1.5;
    q.material = this.compMat;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    q.render(renderer);
  }
}
