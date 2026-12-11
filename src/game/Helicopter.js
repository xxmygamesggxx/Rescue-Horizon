import * as THREE from 'three';
import { buildHelicopter, drawMFD } from '../models/HelicopterModel.js';
import { clamp, damp, lerp, smoothstep, valueNoise, wrapAngle } from '../core/Noise.js';

const G = 9.81;
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Flyable helicopter: model + arcade-sim flight dynamics, engine start/spool, fuel, damage,
 * ground & water contact, rotor strike, searchlight, winch/hoist physics, lights and FX.
 */
export class Helicopter {
  constructor(spec, world) {
    this.spec = spec;
    this.world = world;
    this.built = buildHelicopter(spec);
    this.object = this.built.root;
    this.parts = this.built.parts;
    this.dims = this.built.dims;
    const s = spec.stats;
    this.vmax = s.maxSpeed / 3.6;
    this.maxTilt = THREE.MathUtils.degToRad(15 + s.handling * 1.3);
    this.attRate = 1.4 + s.handling * 0.32;
    this.maxYaw = 0.55 + s.handling * 0.06;
    this.maxClimb = 8 + s.handling * 0.5;
    this.cd = (G * Math.tan(this.maxTilt)) / (this.vmax * this.vmax);
    this.windFactor = 1 - (s.weather / 10) * 0.55;
    this.turbFactor = 1.15 - (s.weather / 10) * 0.85;
    this.winchMax = spec.body === 'light' ? 55 : 75;

    this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.roll = 0; this.yawRate = 0;
    this.rpm = 0; this.engine = 'off'; this.startTimer = 0;
    this.fuel = s.fuel; this.fuelMax = s.fuel;
    this.damage = 0;
    this.onGround = true; this.groundType = 'ground';
    this.crashed = false; this.crashReason = '';
    this.ditched = false;
    this.power = 0;
    this.inputs = { collective: 0, pitch: 0, roll: 0, yaw: 0 };
    this.assist = true;
    this.altitudeAGL = 0;
    this.thrustAcc = 0;
    this.windVel = new THREE.Vector3();
    this.airspeed = 0;
    this.turb = new THREE.Vector3();
    this.shake = 0;
    this.time = 0;
    this.lightMode = 0; // 0 off, 1 search (forward), 2 hover (down)
    this.slTilt = 0;
    this.doorOpen = 0;
    this.armDeploy = 0;
    this.winchActive = false;
    this.onboard = [];
    this.capacity = s.capacity;
    this.landingLightsOn = true;
    this.warnings = new Set();

    // hoist cable & hook
    this.winch = {
      length: 0, running: 0, load: null,
      hook: new THREE.Vector3(), hookVel: new THREE.Vector3(), anchor: new THREE.Vector3(),
    };
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x2a2c2e, metalness: 0.8, roughness: 0.4 });
    this.cable = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 6).translate(0, -0.5, 0), cableMat);
    this.cable.visible = false;
    this.cable.frustumCulled = false;
    const hook = new THREE.Group();
    const hm = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 8, 16, Math.PI * 1.5), new THREE.MeshStandardMaterial({ color: 0xd0d4d6, metalness: 1, roughness: 0.25 }));
    hm.rotation.z = Math.PI; hm.position.y = -0.2;
    const weight = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.3, 12), new THREE.MeshStandardMaterial({ color: 0xffb000, roughness: 0.5 }));
    // rescue strop (horse-collar sling)
    const strop = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.06, 8, 20), new THREE.MeshStandardMaterial({ color: 0xff6a10, roughness: 0.7 }));
    strop.position.y = -0.55; strop.rotation.x = 1.2;
    hook.add(hm, weight, strop);
    hook.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    hook.visible = false;
    this.hookMesh = hook;
    world.scene.add(this.cable, hook);

    this.mfdTimer = 0;
  }

  dispose() {
    this.world.scene.remove(this.cable, this.hookMesh, this.object);
  }

  get position() { return this.object.position; }

  placeAt(pos, yaw = 0) {
    this.object.position.copy(pos);
    this.yaw = yaw; this.pitch = 0; this.roll = 0; this.yawRate = 0;
    this.vel.set(0, 0, 0);
    this.onGround = true;
    this.applyTransform();
  }

  applyTransform() {
    this.object.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
    this.object.updateMatrixWorld(true);
  }

  forward(out = new THREE.Vector3()) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  get heading() { return (THREE.MathUtils.radToDeg(Math.atan2(Math.sin(this.yaw), -Math.cos(this.yaw))) + 360) % 360; }

  startEngine() {
    if (this.crashed || this.ditched) return;
    if (this.engine === 'off' || this.engine === 'shutdown') {
      if (this.fuel <= 0) return false;
      this.engine = 'starting'; this.startTimer = 0;
      return true;
    }
    if (this.engine === 'running' && this.onGround) { this.engine = 'shutdown'; return true; }
    return false;
  }

  cycleLight() { this.lightMode = (this.lightMode + 1) % 3; return this.lightMode; }

  // ------------------------------------------------------------------ physics
  update(dt, input) {
    this.time += dt;
    if (this.crashed) { this.updateVisuals(dt); return; }
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) this.step(h);
    this.updateWinch(dt, input);
    this.updateVisuals(dt);
    this.updateFX(dt);
  }

  step(dt) {
    const world = this.world, env = world.env, inp = this.inputs;
    const pos = this.object.position;

    // ---- engine & rotor rpm
    if (this.engine === 'starting') {
      this.startTimer += dt;
      this.rpm = Math.min(1, this.rpm + dt * (this.startTimer < 2.0 ? 0.04 : 0.2));
      if (this.rpm >= 0.995) this.engine = 'running';
    } else if (this.engine === 'running') {
      this.rpm = damp(this.rpm, 1 - Math.max(0, this.power - 1.25) * 0.06, 3, dt);
      if (this.fuel <= 0) { this.engine = 'flameout'; this.world.events?.emit('flameout'); }
    } else if (this.engine === 'shutdown') {
      this.rpm = Math.max(0, this.rpm - dt * 0.09);
      if (this.rpm <= 0.001) this.engine = 'off';
    } else if (this.engine === 'flameout') {
      // autorotation: descending air keeps the rotor turning, collective bleeds it
      const windmill = this.vel.y < -2 ? Math.min(0.12, -this.vel.y * 0.012) : 0;
      this.rpm = clamp(this.rpm + (windmill - 0.07 - Math.max(0, inp.collective) * 0.25) * dt, 0, 0.92);
    }

    // ---- wind & turbulence
    env.windAt(pos, this.windVel);
    if (world.weather?.tornado.active) {
      world.weather.tornado.windAt(pos, _w);
      this.windVel.add(_w);
    }
    this.windVel.multiplyScalar(this.windFactor);
    // terrain-induced turbulence over cliffs / islands
    const ground = world.terrain.groundAt(pos.x, pos.z);
    const terrainTurb = ground > 3 ? smoothstep(80, 5, pos.y - ground) * Math.min(1, ground / 40) : 0;
    const gust = (env.w.gust * 1.3 + terrainTurb * 1.2 + (world.weather?.tornado.hazard(pos) || 0) * 3) * this.turbFactor;
    const t = this.time;
    this.turb.set(
      (valueNoise(t * 1.3, 3.1, 1) - 0.5) * 2,
      (valueNoise(t * 1.1, 7.7, 2) - 0.5) * 2,
      (valueNoise(t * 1.7, 1.9, 3) - 0.5) * 2
    ).multiplyScalar(gust);

    // ---- attitude
    const fwd = this.forward(_v);
    const right = _t.set(-fwd.z, 0, fwd.x); // pilot's right (-X local)
    const vF = this.vel.dot(fwd), vR = this.vel.x * right.x + this.vel.z * right.z;
    let tp = inp.pitch * this.maxTilt, tr = inp.roll * this.maxTilt;
    if (this.assist) {
      if (Math.abs(inp.pitch) < 0.05) tp = clamp(-vF * 0.045, -this.maxTilt * 0.55, this.maxTilt * 0.55);
      if (Math.abs(inp.roll) < 0.05) tr = clamp(-vR * 0.045, -this.maxTilt * 0.55, this.maxTilt * 0.55);
    }
    if (this.onGround && this.rpm < 0.9) { tp = 0; tr = 0; }
    const k = 1 - Math.exp(-this.attRate * dt);
    this.pitch += (tp - this.pitch) * k + this.turb.x * 0.035 * dt * 10;
    this.roll += (tr - this.roll) * k + this.turb.z * 0.035 * dt * 10;
    // yaw: pedals, coordinated turn and weathervaning at speed
    const speedH = Math.hypot(this.vel.x, this.vel.z);
    let yawT = inp.yaw * this.maxYaw;
    if (speedH > 12) yawT += -this.roll * (G / Math.max(speedH, 12)) * 0.9;
    if (speedH > 30 && Math.abs(inp.yaw) < 0.1) {
      const velHeading = Math.atan2(this.vel.x, this.vel.z);
      yawT += wrapAngle(velHeading - this.yaw) * 0.35 * smoothstep(30, 60, speedH) * (vF > 0 ? 1 : 0);
    }
    if (this.onGround && this.rpm < 0.6) yawT = 0;
    this.yawRate = damp(this.yawRate, yawT, 2.5 + this.spec.stats.handling * 0.2, dt);
    this.yaw = wrapAngle(this.yaw + this.yawRate * dt + this.turb.y * 0.004);
    this.applyTransform();

    // ---- thrust (vertical speed hold through the collective)
    const up = _w.copy(UP).applyQuaternion(this.object.quaternion);
    const alt = pos.y;
    const ceil = this.spec.stats.ceiling;
    const altF = clamp((ceil - alt) / (ceil * 0.3), 0, 1);
    const agl = pos.y - Math.max(ground, 0);
    const groundEffect = agl < this.dims.rotorR ? 0.12 * (1 - agl / this.dims.rotorR) : 0;
    const maxAcc = G * (1 + 0.6 * altF + groundEffect) * this.rpm * this.rpm * (1 - this.damage * 0.25);
    let vyTarget = inp.collective * this.maxClimb * (inp.collective < 0 ? 1.1 : 1);
    // descent-rate protection: the flight computer flares the sink rate near the surface
    const hSurf = Math.max(0, pos.y - Math.max(ground, this.waterHeight ?? 0));
    if (vyTarget < 0) vyTarget = Math.max(vyTarget, -clamp(1.1 + hSurf * 0.2, 1.1, this.maxClimb * 1.1));
    const loadMass = this.winch.load ? 85 : 0;
    const massF = 1 + (this.onboard.length * 85 + loadMass) / this.spec.mass;
    let need = ((vyTarget - this.vel.y) * 2.2 + G * massF) / Math.max(up.y, 0.35);
    if (this.engine === 'flameout') need = G * (0.55 + Math.max(0, inp.collective) * 0.5) / Math.max(up.y, 0.35);
    if (this.onGround && inp.collective <= 0.05) need = Math.min(need, G * massF * (this.rpm < 0.97 ? 0.9 : 0.97));
    const thrust = clamp(need, 0, maxAcc);
    this.thrustAcc = thrust;
    this.power = (thrust / G) * massF;

    // ---- forces
    const acc = _t.copy(up).multiplyScalar(thrust / massF);
    acc.y -= G;
    const rx = this.vel.x - this.windVel.x, rz = this.vel.z - this.windVel.z, ry = this.vel.y - this.windVel.y * 0.5;
    const rh = Math.hypot(rx, rz);
    this.airspeed = Math.hypot(rx, ry, rz);
    acc.x -= rx * rh * this.cd + this.turb.x * 0.8;
    acc.z -= rz * rh * this.cd + this.turb.z * 0.8;
    acc.y -= ry * Math.abs(ry) * 0.012 - this.turb.y * 0.6;
    // rotor-disc drag damps vertical motion strongly when powered
    this.vel.addScaledVector(acc, dt);
    pos.addScaledVector(this.vel, dt);

    // ---- fuel
    if (this.engine === 'running' || this.engine === 'starting') {
      const burn = (this.spec.stats.burn / 60) * (0.3 + 0.7 * clamp(this.power / 1.5, 0, 1.2)) * this.rpm;
      this.fuel = Math.max(0, this.fuel - burn * dt);
    }

    // ---- contact
    this.contact(dt, ground);
  }

  contact(dt, ground) {
    const pos = this.object.position;
    const world = this.world;
    const water = world.ocean.heightAt(pos.x, pos.z);
    this.waterHeight = water;
    const surface = Math.max(ground, water);
    this.altitudeAGL = pos.y - surface;
    const overWater = water > ground;
    const tilt = Math.max(Math.abs(this.pitch), Math.abs(this.roll));
    const hs = Math.hypot(this.vel.x, this.vel.z);

    // penetrated terrain from the side
    if (ground - pos.y > 1.8 && !overWater) return this.crash('Collision with terrain');

    // rotor strike against terrain / structures
    if (!this.onGround && this.rpm > 0.3) {
      const R = this.dims.rotorR * 0.92, ry = pos.y + this.dims.rotorY * 0.95;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const gx = pos.x + Math.cos(a) * R, gz = pos.z + Math.sin(a) * R;
        if (world.terrain.groundAt(gx, gz) > ry) return this.crash('Rotor strike');
      }
    }

    if (pos.y <= surface + 0.02) {
      if (overWater) {
        const impact = -this.vel.y;
        if (impact > 5 || hs > 15) return this.crash('Crashed into the sea');
        this.ditched = true;
        this.crashReason = 'Ditched in the sea';
        this.world.events?.emit('ditched');
        pos.y = surface;
        this.vel.set(0, 0, 0);
        return;
      }
      const impact = -this.vel.y;
      if (impact > 7.5 || hs > 16 || (tilt > 0.6 && impact > 1)) return this.crash('Hard impact');
      if (impact > 3.2 && !this.onGround) {
        this.damage = Math.min(1, this.damage + (impact - 3.2) * 0.1);
        this.world.events?.emit('hardLanding', impact);
      }
      pos.y = surface;
      if (this.vel.y < 0) this.vel.y = 0;
      const fr = Math.exp(-dt * 5);
      this.vel.x *= fr; this.vel.z *= fr;
      this.pitch = damp(this.pitch, 0, 6, dt); this.roll = damp(this.roll, 0, 6, dt);
      if (!this.onGround) this.world.events?.emit('touchdown', impact);
      this.onGround = true;
    } else if (pos.y > surface + 0.15) {
      if (this.onGround) this.world.events?.emit('liftoff');
      this.onGround = false;
    }
    if (this.damage >= 1) this.crash('Airframe failure');
  }

  crash(reason) {
    if (this.crashed) return;
    this.crashed = true;
    this.crashReason = reason;
    this.engine = 'off';
    this.world.events?.emit('crash', reason);
    const p = this.object.position;
    const ps = this.world.particles;
    for (let i = 0; i < 70; i++) {
      ps.smoke.emit({ x: p.x + (Math.random() - 0.5) * 4, y: p.y + 1 + Math.random() * 3, z: p.z + (Math.random() - 0.5) * 4, vx: (Math.random() - 0.5) * 8, vy: 2 + Math.random() * 6, vz: (Math.random() - 0.5) * 8, life: 8, size: 4, sizeEnd: 22, alpha: 0.6, r: 0.07, g: 0.07, b: 0.07, drag: 0.6, buoy: 1 });
      ps.fire.emit({ x: p.x + (Math.random() - 0.5) * 3, y: p.y + 1 + Math.random() * 2, z: p.z + (Math.random() - 0.5) * 3, vx: (Math.random() - 0.5) * 10, vy: 3 + Math.random() * 8, vz: (Math.random() - 0.5) * 10, life: 1.2, size: 4, sizeEnd: 1, r: 4, g: 1.6, b: 0.4, drag: 1.5 });
    }
  }

  // ------------------------------------------------------------------ winch
  updateWinch(dt, input) {
    const w = this.winch;
    const world = this.world;
    // deploy arm & door when the hoist is used
    const wantArm = this.winchActive || w.length > 0.05;
    this.armDeploy = damp(this.armDeploy, wantArm ? 1 : 0, 3, dt);
    this.doorOpen = damp(this.doorOpen, wantArm ? 1 : 0, 2.2, dt);
    w.running = 0;
    if (this.armDeploy > 0.9 && !this.crashed) {
      const speed = this.spec.stats.winch * (w.load ? 0.85 : 1);
      if (input.down) { w.length = Math.min(this.winchMax, w.length + speed * dt); w.running = 1; }
      if (input.up) { w.length = Math.max(0, w.length - speed * dt); w.running = -1; }
    }
    this.parts.winch.point.getWorldPosition(w.anchor);
    if (w.length <= 0.02 && !w.load) {
      w.hook.copy(w.anchor); w.hookVel.copy(this.vel);
      this.cable.visible = false; this.hookMesh.visible = this.armDeploy > 0.5;
      this.hookMesh.position.copy(w.anchor);
      return;
    }
    // pendulum (position-based dynamics with an inextensible rope)
    const m = w.load ? 90 : 12;
    w.hookVel.y -= G * dt;
    // aerodynamic drag on hook / survivor only while airborne (the floor check below handles water)
    if (!this.hookOnSurface) {
      const rel = _v.copy(this.windVel).sub(w.hookVel);
      w.hookVel.addScaledVector(rel, (w.load ? 0.06 : 0.16) * dt);
    }
    // rotor downwash pushes the hook down near the aircraft
    const dwn = Math.max(0, 1 - w.anchor.distanceTo(w.hook) / 25) * this.rpm;
    w.hookVel.y -= dwn * 6 * dt;
    w.hook.addScaledVector(w.hookVel, dt);
    const d = _w.copy(w.hook).sub(w.anchor);
    const L = d.length();
    if (L > w.length) {
      d.multiplyScalar(1 / L);
      w.hook.copy(w.anchor).addScaledVector(d, w.length);
      const vr = w.hookVel.dot(d) - this.vel.dot(d);
      if (vr > 0) w.hookVel.addScaledVector(d, -vr);
    }
    w.hookVel.multiplyScalar(Math.exp(-dt * (w.load ? 0.6 : 0.25)));
    // surfaces
    const water = world.ocean.heightAt(w.hook.x, w.hook.z);
    const ground = world.terrain.groundAt(w.hook.x, w.hook.z);
    const floor = w.load ? Math.max(water + 0.8, ground + 1.85) : Math.max(water - 0.25, ground + 0.15);
    if (w.hook.y < floor) {
      w.hook.y = floor;
      if (w.hookVel.y < 0) w.hookVel.y = 0;
      const wd = Math.exp(-dt * (water > ground ? 6 : 3));
      w.hookVel.x *= wd; w.hookVel.z *= wd;
      this.hookInWater = water > ground && w.hook.y < water + 0.2;
      this.hookOnSurface = true;
    } else { this.hookInWater = false; this.hookOnSurface = false; }
    // render cable
    this.cable.visible = true;
    this.hookMesh.visible = true;
    this.cable.position.copy(w.anchor);
    const dir = _w.copy(w.hook).sub(w.anchor);
    const len = dir.length();
    this.cable.scale.set(1, Math.max(0.01, len), 1);
    this.cable.quaternion.setFromUnitVectors(_t.set(0, -1, 0), dir.normalize());
    this.hookMesh.position.copy(w.hook);
    this.hookMesh.quaternion.copy(this.cable.quaternion);
    this.hookTension = len / Math.max(0.1, w.length);
    void m;
  }

  // ------------------------------------------------------------------ visuals
  updateVisuals(dt) {
    const P = this.parts;
    const rpm = this.rpm;
    // main rotor
    const omega = rpm * 26;
    P.main.bladeGroup.rotation.y -= omega * dt;
    P.tail.bladeGroup.rotation.y += omega * 4.6 * dt;
    const blur = smoothstep(0.45, 0.92, rpm);
    const bladeOpacity = 1 - blur * 0.72;
    for (const m of [this.built.materials.blade, this.built.materials.bladeTip]) m.opacity = bladeOpacity;
    P.main.disc.material.opacity = blur * 0.42;
    P.tail.disc.material.opacity = blur * 0.5;
    const cone = -0.05 * (1 - rpm) + 0.045 * rpm * clamp(this.thrustAcc / G, 0, 1.6);
    for (const f of P.main.blades) f.rotation.z = cone;
    // door / winch arm
    const d = this.doorOpen;
    const doorLen = 2.0;
    P.doorR.position.set(-0.07 * smoothstep(0, 0.15, d), 0, -doorLen * smoothstep(0.1, 1, d));
    P.opening.visible = d > 0.05;
    P.winch.arm.rotation.y = lerp(Math.PI, -Math.PI / 2, this.armDeploy);
    // searchlight
    const sl = P.searchlight;
    const tgt = this.lightMode === 1 ? 0.5 : this.lightMode === 2 ? 1.35 : 0.1;
    this.slTilt = damp(this.slTilt, tgt, 2.5, dt);
    sl.head.rotation.x = this.slTilt;
    sl.head.rotation.y = this.lightMode === 1 ? Math.sin(this.time * 0.4) * 0.1 : 0;
    const on = this.lightMode > 0 && rpm > 0.2 && !this.crashed;
    const env = this.world.env;
    sl.light.intensity = on ? 1500 : 0;
    sl.lens.material.emissiveIntensity = on ? 30 : 0;
    const beamBase = 0.025 + env.nightFactor * 0.22 + env.rain * 0.12 + Math.min(1, env.w.fog / 0.002) * 0.15;
    sl.beamMat.uniforms.uIntensity.value = on ? beamBase * (1 - env.storminess * 0.2 * (1 - env.nightFactor)) : 0;
    sl.beam.visible = on;
    // anti-collision beacons and strobes
    const n = P.nav;
    const beat = (this.time * 1.1) % 1;
    const lightsOn = rpm > 0.05 && !this.crashed;
    n.beaconTop.material.opacity = lightsOn && beat < 0.12 ? 1 : 0;
    n.beaconBot.material.opacity = lightsOn && beat > 0.5 && beat < 0.62 ? 1 : 0;
    for (const s of [n.navL, n.navR, n.tailLight]) s.material.opacity = lightsOn ? 0.5 + env.nightFactor * 0.5 : 0;
    // cockpit controls
    const I = P.interior;
    I.cyclic.rotation.x = this.inputs.pitch * 0.25;
    I.cyclic.rotation.z = -this.inputs.roll * 0.25;
    I.collective.rotation.x = -this.inputs.collective * 0.2 - 0.15;
    this.mfdTimer -= dt;
    if (this.mfdTimer <= 0 && this.world.firstPerson) {
      this.mfdTimer = 0.1;
      drawMFD(I.mfd, { pitch: this.pitch, roll: this.roll, heading: this.yaw, speed: Math.hypot(this.vel.x, this.vel.z) * 1.944, alt: this.object.position.y, rpm, fuel: this.fuel / this.fuelMax });
    }
  }

  updateFX(dt) {
    const world = this.world, ps = world.particles;
    const pos = this.object.position;
    const agl = this.altitudeAGL;
    // rotor-wash spray over water / dust over land
    const wash = this.rpm * clamp(1 - agl / (this.dims.rotorR * 3.2), 0, 1);
    this.downwash = wash;
    if (wash > 0.05) {
      const gAt = world.terrain.groundAt(pos.x, pos.z);
      const overWater = (this.waterHeight ?? -99) > gAt;
      const deck = !overWater && gAt > world.terrain.heightAt(pos.x, pos.z) + 0.5; // helipad / roof: little loose dirt
      const rate = overWater ? 200 : deck ? 18 : 120;
      const fl = wash * rate * dt;
      const n = Math.floor(fl) + (Math.random() < fl % 1 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = this.dims.rotorR * (0.3 + Math.random() * 0.9);
        const x = pos.x + Math.cos(a) * r, z = pos.z + Math.sin(a) * r;
        const y = overWater ? world.ocean.heightAt(x, z) + 0.3 : world.terrain.groundAt(x, z) + 0.3;
        const sp = 10 + wash * 14;
        if (overWater) ps.spray.emit({ x, y, z, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: 1 + Math.random() * 3, life: 1.4 + Math.random() * 0.8, size: 2.0, sizeEnd: 10, alpha: 0.2 * wash, r: 0.85, g: 0.9, b: 0.95, drag: 1.1, buoy: 0.6 });
        else ps.spray.emit({ x, y, z, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: 1 + Math.random() * 2, life: 1.8, size: 2.5, sizeEnd: 10, alpha: (deck ? 0.08 : 0.2) * wash, r: 0.62, g: 0.55, b: 0.44, drag: 1.2, buoy: 0.4 });
      }
    }
    // engine exhaust shimmer / start-up smoke
    if (this.engine === 'starting' && Math.random() < 0.6) {
      const ex = new THREE.Vector3(this.dims.scale * 0.9, this.dims.scale * 2.9, this.dims.scale * -2.4).applyMatrix4(this.object.matrixWorld);
      ps.smoke.emit({ x: ex.x, y: ex.y, z: ex.z, vy: 1.5, life: 3, size: 0.8, sizeEnd: 5, alpha: 0.18, r: 0.2, g: 0.2, b: 0.2, drag: 0.8, buoy: 0.5 });
    }
    if (this.damage > 0.45 && !this.crashed && Math.random() < this.damage) {
      const ex = new THREE.Vector3(0, this.dims.scale * 2.9, this.dims.scale * -2.6).applyMatrix4(this.object.matrixWorld);
      ps.smoke.emit({ x: ex.x, y: ex.y, z: ex.z, vx: this.vel.x * 0.3, vz: this.vel.z * 0.3, vy: 1, life: 4, size: 1, sizeEnd: 7, alpha: 0.4 * this.damage, r: 0.1, g: 0.1, b: 0.1, drag: 0.8, buoy: 0.4 });
    }
  }

  /** Searchlight data for the ocean shader. */
  spotInfo() {
    if (this.lightMode === 0 || this.rpm < 0.2 || this.crashed) return null;
    const head = this.parts.searchlight.head;
    const pos = new THREE.Vector3(); head.getWorldPosition(pos);
    const dir = new THREE.Vector3(0, 0, 1).transformDirection(head.matrixWorld);
    return { pos, dir, intensity: 3.2, cos: Math.cos(0.24) };
  }
}
