import * as THREE from 'three';

/**
 * GPU billboard particle system (single draw call per system) used for rotor-wash spray,
 * smoke plumes, flare smoke, fire embers and tornado debris dust. Soft particles with
 * per-particle colour, size, alpha and rotation.
 */
const VS = /* glsl */ `
  attribute float aSize; attribute float aAlpha; attribute vec3 aColor; attribute float aRot;
  varying float vAlpha; varying vec3 vColor; varying float vRot;
  uniform float uScale;
  #include <fog_pars_vertex>
  void main() {
    vAlpha = aAlpha; vColor = aColor; vRot = aRot;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(-mvPosition.z, 0.1);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;
const FS = /* glsl */ `
  varying float vAlpha; varying vec3 vColor; varying float vRot;
  uniform float uSoft; uniform float uAdditive;
  #include <fog_pars_fragment>
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
  float n2(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y); }
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float c = cos(vRot), s = sin(vRot);
    p = mat2(c, -s, s, c) * p;
    float r = length(p) * 2.0;
    float n = n2(p * 5.0 + vRot * 3.0) * 0.5 + n2(p * 11.0 - vRot) * 0.3;
    float a = smoothstep(1.0, uSoft, r + n * 0.35) * vAlpha;
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor * (uAdditive > 0.5 ? a : 1.0), uAdditive > 0.5 ? 1.0 : a);
    #include <fog_fragment>
  }
`;

export class ParticleSystem {
  constructor(max = 2000, { additive = false, soft = 0.2 } = {}) {
    this.max = max;
    this.count = 0;
    this.p = []; // particle objects
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.color = new Float32Array(max * 3);
    this.rot = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.color, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aRot', new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    this.geometry = g;
    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 600 }, uSoft: { value: soft }, uAdditive: { value: additive ? 1 : 0 } }]),
      vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, fog: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
  }

  setViewportHeight(h) { this.material.uniforms.uScale.value = h * 0.9; }

  emit(o) {
    if (this.p.length >= this.max) this.p.shift();
    this.p.push({
      x: o.x, y: o.y, z: o.z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0,
      life: 0, maxLife: o.life || 2, size0: o.size || 1, size1: o.sizeEnd ?? (o.size || 1) * 3,
      a0: o.alpha ?? 1, r: o.r ?? 1, g: o.g ?? 1, b: o.b ?? 1, drag: o.drag ?? 0.5, grav: o.gravity ?? 0,
      rot: Math.random() * 6.28, spin: (Math.random() - 0.5) * (o.spin ?? 1), buoy: o.buoy ?? 0, fadeIn: o.fadeIn ?? 0.1,
      floor: o.floor ?? -1e9,
    });
  }

  update(dt, wind) {
    const ps = this.p;
    let w = 0;
    for (let i = 0; i < ps.length; i++) {
      const q = ps[i];
      q.life += dt;
      if (q.life >= q.maxLife) continue;
      const k = Math.exp(-q.drag * dt);
      q.vx = (q.vx - (wind ? wind.x : 0)) * k + (wind ? wind.x : 0);
      q.vz = (q.vz - (wind ? wind.z : 0)) * k + (wind ? wind.z : 0);
      q.vy = q.vy * k + (q.buoy - q.grav) * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.y < q.floor) { q.y = q.floor; q.vy = Math.abs(q.vy) * 0.2; }
      q.rot += q.spin * dt;
      ps[w++] = q;
    }
    ps.length = w;
    const n = Math.min(ps.length, this.max);
    for (let i = 0; i < n; i++) {
      const q = ps[i];
      const t = q.life / q.maxLife;
      this.pos[i * 3] = q.x; this.pos[i * 3 + 1] = q.y; this.pos[i * 3 + 2] = q.z;
      this.size[i] = q.size0 + (q.size1 - q.size0) * Math.sqrt(t);
      const fin = Math.min(1, q.life / Math.max(0.001, q.fadeIn * q.maxLife));
      this.alpha[i] = q.a0 * fin * (1 - t) * (1 - t * 0.3);
      this.color[i * 3] = q.r; this.color[i * 3 + 1] = q.g; this.color[i * 3 + 2] = q.b;
      this.rot[i] = q.rot;
    }
    this.geometry.setDrawRange(0, n);
    const a = this.geometry.attributes;
    a.position.needsUpdate = a.aSize.needsUpdate = a.aAlpha.needsUpdate = a.aColor.needsUpdate = a.aRot.needsUpdate = true;
  }

  clear() { this.p.length = 0; this.geometry.setDrawRange(0, 0); }
}
