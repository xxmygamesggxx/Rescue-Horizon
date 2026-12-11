import * as THREE from 'three';
import { Environment } from '../world/Environment.js';
import { Ocean } from '../world/Ocean.js';
import { Terrain } from '../world/Terrain.js';
import { RescueBase } from '../world/Base.js';
import { Weather } from '../world/Weather.js';
import { ParticleSystem } from '../world/Particles.js';
import { Vessel } from '../world/Vessels.js';
import { Helicopter } from '../game/Helicopter.js';
import { CameraRig } from '../game/CameraRig.js';
import { MissionRunner, Events } from '../game/MissionRunner.js';
import { Tutorial } from '../game/Tutorial.js';

/** The open-world gameplay scene: ocean, sky, weather, islands, base, helicopter, missions. */
export class World {
  constructor(engine, audio, radio, settings, onProgress = () => {}) {
    this.engine = engine; this.audio = audio; this.radio = radio; this.settings = settings;
    const scene = (this.scene = new THREE.Scene());
    onProgress(0.15, 'Atmosphere');
    this.env = new Environment(engine);
    this.env.addTo(scene);
    onProgress(0.3, 'Ocean');
    this.ocean = new Ocean(this.env, engine.q);
    scene.add(this.ocean.mesh);
    onProgress(0.45, 'Islands & coastline');
    this.terrain = new Terrain(scene);
    this.base = new RescueBase(this.terrain);
    this.terrain.buildMainland();
    this.ocean.setIslands([this.terrain.islands[0]]);
    onProgress(0.65, 'Weather systems');
    this.weather = new Weather(scene, this.env, engine.q);
    this.weather.audio = audio;
    this.particles = {
      spray: new ParticleSystem(2600, { soft: 0.15 }),
      smoke: new ParticleSystem(1600, { soft: 0.2 }),
      fire: new ParticleSystem(700, { additive: true, soft: 0.05 }),
    };
    for (const p of Object.values(this.particles)) scene.add(p.points);
    this.events = new Events();
    this.rig = new CameraRig(engine.camera);
    this.runner = new MissionRunner(this);
    this.heli = null;
    this.tutorial = null;
    this.mode = 'menu';
    this.firstPerson = false;
    this.menuT = 0;
    onProgress(0.8, 'Shipping traffic');
    this.ambient = [];
    const add = (kind, x, z, yaw, speed) => {
      const v = new Vessel(kind, Math.floor(Math.random() * 1000));
      v.group.position.set(x, 0, z); v.yaw = yaw; v.speed = speed;
      scene.add(v.group);
      this.ambient.push(v);
    };
    add('cargo', 2600, 2400, -1.2, 4.5);
    add('trawler', -900, 1400, 0.6, 2.2);
    add('yacht', 700, 900, 2.2, 3.0);
    add('sailboat', -300, -1300, 1.2, 2.0);
    this.env.update(0, engine.camera);
    this.env.updateEnvMap();
  }

  setHelicopter(spec) {
    if (this.heli) this.heli.dispose();
    this.heli = new Helicopter(spec, this);
    this.heli.assist = this.settings.hoverAssist;
    this.scene.add(this.heli.object);
    return this.heli;
  }

  // ------------------------------------------------------------------ menu cinematic
  startMenu(spec) {
    this.mode = 'menu';
    this.clearMission();
    this.setHelicopter(spec);
    this.env.setWeather('scattered', true);
    this.env.setTime(17.75);
    this.env.windDir = 0.9;
    this.env.cycle = false;
    this.heli.rpm = 1; this.heli.engine = 'running';
    this.heli.lightMode = 1;
    this.heli.onGround = false;
    this.menuT = 0;
    this.firstPerson = false;
    this.env.updateEnvMap();
  }

  updateMenu(dt) {
    const h = this.heli;
    this.menuT += dt;
    const t = this.menuT * 0.045;
    const c = new THREE.Vector3(420, 0, 620);
    const R = 260;
    const p = new THREE.Vector3(c.x + Math.cos(t) * R, 38 + Math.sin(t * 2.3) * 4, c.z + Math.sin(t) * R);
    h.object.position.copy(p);
    h.vel.set(-Math.sin(t) * R * 0.045, 0, Math.cos(t) * R * 0.045);
    h.yaw = Math.atan2(h.vel.x, h.vel.z);
    h.pitch = 0.09; h.roll = 0.16 + Math.sin(this.menuT * 0.6) * 0.03;
    h.applyTransform();
    h.altitudeAGL = p.y - this.ocean.heightAt(p.x, p.z);
    h.waterHeight = this.ocean.heightAt(p.x, p.z);
    h.thrustAcc = 9.81;
    h.updateVisuals(dt);
    h.updateFX(dt);
    // slow cinematic orbit around the aircraft
    const cam = this.engine.camera;
    // frame the aircraft against the low sun so the glitter path sits behind it
    const sun = this.env.sunDir;
    const sa = Math.atan2(-sun.z, -sun.x) + Math.sin(this.menuT * 0.05) * 0.55;
    const camPos = p.clone().add(new THREE.Vector3(Math.cos(sa) * 28, 3 + Math.sin(this.menuT * 0.07) * 2.5, Math.sin(sa) * 28));
    camPos.y = Math.max(camPos.y, this.ocean.heightAt(camPos.x, camPos.z) + 3);
    cam.position.copy(camPos);
    cam.lookAt(p.x - 6, p.y + 1, p.z);
    cam.fov = 42; cam.near = 0.2; cam.updateProjectionMatrix();
    this.updateCommon(dt, null);
    this.audio.ambience(0.08, this.env.rain * 0.2, 0.12);
    this.audio.updateFlight({ rpm: 1, blades: h.spec.blades, load: 0.6, turbine: 0.6, turbinePitch: 1, airspeed: 30, wind: 3, rain: 0, altitude: 40, waves: 0.5, winchRunning: false, winchLoad: 0, firstPerson: false, cameraDistanceFactor: 0.45 });
  }

  // ------------------------------------------------------------------ flight
  startMission(mission, spec) {
    this.clearMission();
    this.events = new Events();
    this.mode = 'flight';
    const h = this.setHelicopter(spec);
    const pad = this.base.padPos;
    h.placeAt(pad.clone(), mission.tutorial ? 1.2 : 0.5);
    this.env.cycle = true;
    this.runner.start(mission, h);
    this.tutorial = mission.tutorial ? new Tutorial(this, this.runner, h) : null;
    this.rig.setMode(this.firstPerson ? 'cockpit' : 'chase');
    this.rig.reset(h);
    this.events.on('crash', () => { this.audio.crash(); this.rig.shake = 0.06; });
    this.events.on('ditched', () => { this.audio.splash(); });
    this.events.on('debrisHit', () => { this.rig.shake = 0.03; this.audio.caution(); });
    this.events.on('touchdown', (v) => { if (v > 2) this.rig.shake = 0.01 * v; });
    this.events.on('spotted', () => this.audio.caution());
    this.env.updateEnvMap();
  }

  clearMission() {
    if (this.runner.active || this.runner.survivors) this.runner.dispose();
    this.tutorial = null;
    for (const p of Object.values(this.particles)) p.clear();
  }

  toggleView() {
    const m = this.rig.toggleView();
    this.firstPerson = m === 'cockpit';
    return m;
  }

  updateFlight(dt, input, mouse) {
    const h = this.heli;
    h.update(dt, { down: input.winchDown, up: input.winchUp });
    this.runner.update(dt, input);
    if (this.tutorial) this.tutorial.update(dt);
    this.rig.update(dt, h, mouse, this.settings, this);
    this.firstPerson = this.rig.mode === 'cockpit';
    this.updateCommon(dt, h);
    const camDist = this.engine.camera.position.distanceTo(h.position);
    this.audio.updateFlight({
      rpm: h.rpm, blades: h.spec.blades, load: Math.min(1, h.power / 1.4), turbine: h.engine === 'running' || h.engine === 'starting' ? h.rpm : h.rpm * 0.3,
      turbinePitch: h.spec.body === 'light' ? 1.25 : h.dims.scale > 1.2 ? 0.8 : 1,
      airspeed: h.airspeed, wind: this.env.windSpeed, rain: this.env.rain, altitude: h.altitudeAGL, waves: this.env.waveScale,
      winchRunning: h.winch.running !== 0, winchLoad: h.winch.load ? 1 : 0, firstPerson: this.firstPerson,
      cameraDistanceFactor: Math.max(0, 1 - camDist / 300),
    });
  }

  updateCommon(dt, heli) {
    const cam = this.engine.camera;
    const focus = heli ? heli.position : this.heli?.position;
    this.env.update(dt, cam, focus);
    const ctx = this.heli ? { heliPos: this.heli.position, downwash: this.heli.downwash || 0, spot: this.heli.spotInfo() } : null;
    this.ocean.update(dt, cam, ctx);
    this.terrain.update(dt, this.env);
    this.base.update(dt, this.env, this.env.simTime);
    this.weather.update(dt, cam, this.heli?.vel);
    this.weather.tornado.update(dt, this.env, this.particles, this.ocean);
    for (const v of this.ambient) {
      v.group.position.x += Math.sin(v.yaw) * v.speed * dt;
      v.group.position.z += Math.cos(v.yaw) * v.speed * dt;
      v.update(dt, this.ocean, this.env);
      if (Math.random() < dt * 6) {
        const bow = new THREE.Vector3(0, 0, v.length * 0.45).applyMatrix4(v.group.matrixWorld);
        this.particles.spray.emit({ x: bow.x, y: this.ocean.heightAt(bow.x, bow.z) + 0.4, z: bow.z, vx: (Math.random() - 0.5) * 3, vy: 1.5, life: 2.5, size: v.length * 0.06, sizeEnd: v.length * 0.2, alpha: 0.35, r: 0.9, g: 0.93, b: 0.95, drag: 1.2 });
      }
    }
    const wind = this.env.windAt(cam.position, new THREE.Vector3());
    const h = window.innerHeight * this.engine.renderer.getPixelRatio();
    for (const p of Object.values(this.particles)) { p.setViewportHeight(h); p.update(dt, wind); }
  }
}
