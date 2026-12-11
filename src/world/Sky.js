import * as THREE from 'three';
import { GLSL_NOISE } from '../core/Noise.js';

/**
 * Physically-inspired analytic sky with volumetric-looking cloud layers projected on a
 * curved cloud plane, sun/moon discs, stars, storm darkening and lightning illumination.
 */
export function createSkyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uGround: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color() },
      uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
      uCoverage: { value: 0.3 },
      uDarkness: { value: 0 },
      uCloudOffset: { value: new THREE.Vector2() },
      uTime: { value: 0 },
      uFlash: { value: 0 },
      uFlashPos: { value: new THREE.Vector2() },
      uNight: { value: 0 },
      uFogAmount: { value: 0 },
      uSunDisk: { value: 1 },
      uCirrus: { value: 0.5 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDir = wp.xyz - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * wp;
        gl_Position.z = gl_Position.w; // keep sky at the far plane
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith, uHorizon, uGround, uSunDir, uSunColor, uMoonDir;
      uniform float uCoverage, uDarkness, uTime, uFlash, uNight, uFogAmount, uSunDisk, uCirrus;
      uniform vec2 uCloudOffset, uFlashPos;
      varying vec3 vDir;
      ${GLSL_NOISE}

      vec3 skyGradient(vec3 dir) {
        float y = dir.y;
        float hy = max(y, 0.0);
        vec3 col = mix(uHorizon, uZenith, pow(hy, 0.34));
        // brighter haze band right at the horizon
        col += uHorizon * 0.08 * exp(-hy * 30.0);
        if (y < 0.0) col = mix(uHorizon, uGround, smoothstep(0.0, -0.12, y));
        return col;
      }

      void main() {
        vec3 dir = normalize(vDir);
        float y = dir.y;
        vec3 col = skyGradient(dir);
        float mu = dot(dir, uSunDir);
        float sunUp = smoothstep(-0.12, 0.05, uSunDir.y);
        float clear = 1.0 - uCoverage * 0.85;

        // Mie forward scattering glow around the sun, stronger low in the sky
        float glow = pow(max(mu, 0.0), 5.0) * 0.32 + pow(max(mu, 0.0), 48.0) * 0.9;
        col += uSunColor * glow * sunUp * (1.0 - uDarkness * 0.9) * (0.6 + 0.6 * (1.0 - abs(uSunDir.y)));

        // stars and moon
        if (uNight > 0.01 && y > 0.0) {
          vec3 sd = dir * 380.0;
          float st = hash13(floor(sd));
          float star = step(0.9985, st) * (0.5 + 0.5 * sin(uTime * (2.0 + st * 7.0) + st * 50.0));
          col += vec3(0.85, 0.9, 1.0) * star * uNight * clear * clear * smoothstep(0.0, 0.25, y) * 1.4;
          float md = dot(dir, uMoonDir);
          col += vec3(0.85, 0.88, 0.95) * smoothstep(0.99955, 0.9997, md) * 2.6 * uNight * clear;
          col += vec3(0.25, 0.32, 0.5) * pow(max(md, 0.0), 30.0) * 0.18 * uNight * clear;
        }

        // sun disc
        float disk = smoothstep(0.99975, 0.99992, mu);
        col += uSunColor * disk * 60.0 * uSunDisk * sunUp * clear * clear;

        // ---------- clouds ----------
        if (y > 0.0) {
          float t = 1400.0 / (y + 0.035);
          vec2 p = dir.xz * t + uCloudOffset;
          float fade = smoothstep(0.0, 0.11, y);
          // low cumulus / stratus layer
          vec2 q = p * 0.00042;
          float warp = fbm2(q * 0.7 + uTime * 0.004, 3);
          float n = fbm2(q + warp * 0.7, 6) * 1.15 - 0.05;
          float cov = uCoverage;
          float dens = smoothstep(1.0 - cov * 0.92 - 0.05, 1.0 - cov * 0.92 + 0.14, n);
          dens = mix(dens, smoothstep(0.25, 0.65, n) * 0.6 + 0.4, smoothstep(0.85, 1.0, cov));
          // light marching proxy: sample toward the sun
          float n2 = fbm2(q + warp * 0.7 + uSunDir.xz * 0.35, 4);
          float shade = clamp(0.55 + (n - n2) * 3.2, 0.0, 1.0);
          float dayLight = smoothstep(-0.15, 0.2, uSunDir.y);
          vec3 ambient = mix(uZenith * 0.9 + uHorizon * 0.3, uHorizon * 0.8, 0.4);
          vec3 lit = uSunColor * (0.55 + 0.65 * shade) * dayLight + ambient * 0.7;
          vec3 dark = ambient * 0.45 + uSunColor * 0.08 * dayLight;
          vec3 cloud = mix(dark, lit, shade);
          // storm darkening with dense undersides
          cloud *= mix(1.0, 0.32 + 0.25 * shade, uDarkness);
          // silver lining
          cloud += uSunColor * pow(max(mu, 0.0), 10.0) * (1.0 - dens) * 1.6 * dayLight * (1.0 - uDarkness);
          // lightning lights the cloud deck from within
          float fd = length(p - uFlashPos) * 0.00025;
          cloud += vec3(0.75, 0.8, 1.0) * uFlash * 3.0 * exp(-fd * fd * 2.0) * (0.4 + dens);
          // night: faint moonlit clouds
          cloud = mix(cloud, ambient * 0.6 + vec3(0.02, 0.025, 0.04), uNight * 0.6);

          float alpha = dens * fade;
          col = mix(col, cloud, alpha * 0.96);

          // high cirrus streaks
          vec2 cq = dir.xz * (9000.0 / (y + 0.05)) * 0.00006 + uCloudOffset * 0.00002;
          float ci = fbm2(vec2(cq.x * 0.5, cq.y * 3.0), 5);
          float cir = smoothstep(0.6, 0.9, ci) * uCirrus * (1.0 - cov) * fade;
          col = mix(col, uSunColor * 0.7 * dayLight + uHorizon * 0.5, cir * 0.35);
        }

        // atmospheric fog pulls the sky toward the horizon colour
        col = mix(col, uHorizon, uFogAmount * (1.0 - smoothstep(0.0, 0.5, y) * 0.5));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}
