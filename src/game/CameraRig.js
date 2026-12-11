import * as THREE from 'three';
import { clamp, damp } from '../core/Noise.js';

const _v = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

/** Chase (third person), cockpit (first person) and hoist cameras with smooth transitions. */
export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'chase';
    this.orbitYaw = 0; this.orbitPitch = 0.22; this.dist = 26;
    this.headYaw = 0; this.headPitch = -0.08;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.smoothYaw = 0;
    this.shake = 0;
    this.time = 0;
    this.fov = 60;
  }

  setMode(m) { this.mode = m; this.headYaw = 0; this.headPitch = -0.08; }
  toggleView() { this.setMode(this.mode === 'cockpit' ? 'chase' : 'cockpit'); return this.mode; }

  reset(heli) {
    this.smoothYaw = heli.yaw;
    this.orbitYaw = 0;
    this.update(0, heli, { dx: 0, dy: 0, wheel: 0, buttons: 0 }, { sensitivity: 1 }, null, true);
  }

  update(dt, heli, mouse, settings, world, snap = false) {
    this.time += dt;
    const cam = this.camera;
    const sens = 0.0035 * (settings.sensitivity || 1);
    const s = heli.dims.scale;
    if (this.mode === 'cockpit') {
      if (mouse.buttons) {
        this.headYaw = clamp(this.headYaw - mouse.dx * sens, -2.3, 2.3);
        this.headPitch = clamp(this.headPitch - mouse.dy * sens * (settings.invertY ? -1 : 1), -1.1, 0.8);
      } else {
        this.headYaw = damp(this.headYaw, 0, 0.6, dt);
      }
      // look into turns a little
      const eye = _v.copy(heli.dims.eye).divideScalar(s);
      heli.parts.interior.group.localToWorld(eye);
      cam.position.copy(eye);
      _e.set(this.headPitch, this.headYaw + Math.PI, 0, 'YXZ');
      _q.setFromEuler(_e);
      cam.quaternion.copy(heli.object.quaternion).multiply(_q);
      // flip: model forward is +Z, camera looks down -Z
      cam.near = 0.05;
      this.fov = damp(this.fov, 68, 4, dt || 1);
    } else if (this.mode === 'hoist') {
      const a = heli.winch.anchor;
      const out = _t.set(-1, 0, 0).transformDirection(heli.object.matrixWorld);
      cam.position.copy(a).addScaledVector(out, 0.6).add(_v.set(0, 0.8, 0));
      const target = heli.winch.length > 0.5 ? heli.winch.hook : _v.copy(a).add(new THREE.Vector3(0, -20, 0)).addScaledVector(out, 3);
      cam.near = 0.1;
      cam.lookAt(target);
      this.fov = damp(this.fov, 62, 4, dt || 1);
    } else {
      if (mouse.buttons) {
        this.orbitYaw -= mouse.dx * sens;
        this.orbitPitch = clamp(this.orbitPitch + mouse.dy * sens * (settings.invertY ? -1 : 1), -0.35, 1.35);
      } else if (!snap) {
        this.orbitYaw = damp(this.orbitYaw, 0, 0.35, dt);
      }
      this.dist = clamp(this.dist + mouse.wheel * 2.5, 10, 90);
      // follow heading with lag
      let dy = heli.yaw - this.smoothYaw;
      while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      this.smoothYaw += snap ? dy : dy * (1 - Math.exp(-dt * 2.2));
      const yaw = this.smoothYaw + this.orbitYaw;
      const d = this.dist * s * (heli.winch.length > 2 ? 1.25 : 1);
      const pitch = this.orbitPitch + (heli.winch.length > 2 ? 0.25 : 0);
      const target = _t.copy(heli.object.position);
      target.y += 2.2 * s;
      const want = _v.set(-Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d, -Math.cos(yaw) * Math.cos(pitch) * d).add(target);
      // keep above water / terrain
      if (world) {
        const floor = Math.max(world.ocean.heightAt(want.x, want.z) + 1.5, world.terrain.groundAt(want.x, want.z) + 1.5);
        if (want.y < floor) want.y = floor;
      }
      if (snap) { this.pos.copy(want); this.look.copy(target); }
      else {
        const k = 1 - Math.exp(-dt * 6);
        this.pos.lerp(want, k);
        this.look.lerp(target, 1 - Math.exp(-dt * 12));
      }
      cam.position.copy(this.pos);
      cam.near = 0.2;
      cam.lookAt(this.look);
      const speed = Math.hypot(heli.vel.x, heli.vel.z);
      this.fov = damp(this.fov, 58 + Math.min(10, speed / 8), 2, dt || 1);
    }
    // shake from turbulence, rotor vibration and damage
    const shake = (heli.turb.length() * 0.02 + heli.rpm * 0.002 + (heli.onGround ? 0 : 0.002)) * (this.mode === 'cockpit' ? 1.4 : 1) + this.shake;
    this.shake = Math.max(0, this.shake - dt * 2);
    if (shake > 0) {
      const t = this.time;
      cam.rotateX(Math.sin(t * 37) * shake * 0.5 + Math.sin(t * 13.3) * shake);
      cam.rotateY(Math.sin(t * 29) * shake * 0.5);
      cam.rotateZ(Math.sin(t * 17) * shake * 0.6);
    }
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    else cam.updateProjectionMatrix();
  }
}
