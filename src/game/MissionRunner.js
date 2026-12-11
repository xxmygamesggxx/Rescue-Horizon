import * as THREE from 'three';
import { Vessel } from '../world/Vessels.js';
import { Survivor } from './Survivors.js';
import { mulberry32 } from '../core/Noise.js';

export class Events {
  constructor() { this.h = {}; }
  on(n, f) { (this.h[n] ||= []).push(f); }
  emit(n, ...a) { (this.h[n] || []).forEach((f) => f(...a)); }
  clear() { this.h = {}; }
}

const CALL = 'HORIZON CONTROL';

/** Runs a mission: spawns the scenario, tracks objectives, rewards, warnings and radio. */
export class MissionRunner {
  constructor(world) {
    this.world = world;
    this.active = false;
  }

  start(mission, heli) {
    const w = this.world;
    this.mission = mission;
    this.heli = heli;
    this.survivors = [];
    this.vessels = [];
    this.islands = [];
    this.elapsed = 0;
    this.result = null;
    this.delivered = 0;
    this.lost = 0;
    this.unloadTimer = 0;
    this.flags = {};
    this.active = true;
    this.lastWarn = 0;
    const rnd = mulberry32(Math.floor(Math.random() * 1e9));

    // environment
    w.env.setWeather(mission.weather, true);
    w.env.setTime(mission.time);
    w.env.windDir = THREE.MathUtils.degToRad(mission.windDir ?? 45);
    w.env.updateEnvMap();

    // zone
    const b = THREE.MathUtils.degToRad(mission.zone.bearing);
    this.zone = new THREE.Vector3(Math.sin(b) * mission.zone.dist, 0, -Math.cos(b) * mission.zone.dist);
    this.zoneRadius = 250 + (mission.zone.uncertainty || 0);
    const markerOffset = mission.zone.uncertainty ? new THREE.Vector3((rnd() - 0.5) * mission.zone.uncertainty, 0, (rnd() - 0.5) * mission.zone.uncertainty) : new THREE.Vector3();
    this.zoneMarker = this.zone.clone().add(markerOffset);

    // scenario
    for (const e of mission.setup) this.spawn(e, rnd);
    w.ocean.setIslands(w.terrain.islands.filter((i) => i.type !== 'base').concat([w.terrain.islands[0]]));
    this.total = this.survivors.length;
    this.required = Math.min(this.total, mission.required || this.total);
    heli.fuel = heli.fuelMax * (mission.fuel ?? 1);
    this.timeLimit = mission.timeLimit || null;

    w.radio.clear();
    w.radio.say(CALL, mission.brief);
    if (!mission.tutorial) w.radio.say(CALL, 'Engines are cold. Press I to start the turbines when ready.');

    // events
    const ev = w.events;
    ev.on('boarded', (s) => {
      const n = heli.onboard.length;
      w.audio.hook();
      w.radio.say('CREW', n >= heli.capacity ? `Survivor aboard. Cabin is full, ${n} on board. Return to base!` : `Survivor is in the cabin. ${n} on board.`);
      if (this.awaitingCount() === 0) w.radio.say(CALL, 'All survivors recovered. Return to Horizon Station and land on the helipad.');
    });
    ev.on('crash', (reason) => this.fail(reason));
    ev.on('ditched', () => this.fail('Ditched in the sea'));
    ev.on('flameout', () => w.radio.say('CREW', 'Flameout! Both engines out! Lower the collective and autorotate!', { priority: true }));
    ev.on('hardLanding', () => w.radio.say('CREW', 'Hard landing! Checking for damage…'));
    ev.on('liftoff', () => { if (!this.flags.airborne) { this.flags.airborne = true; w.radio.say('PILOT', 'Horizon Control, Rescue One airborne, proceeding to search area.'); } });
  }

  spawn(e, rnd) {
    const w = this.world;
    const base = this.zone.clone();
    if (e.offset) { base.x += e.offset[0]; base.z += e.offset[1]; }
    if (e.kind === 'water') {
      for (let i = 0; i < e.count; i++) {
        const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * (e.spread || 20);
        this.survivors.push(new Survivor(w, { type: 'water', x: base.x + Math.cos(a) * r, z: base.z + Math.sin(a) * r }));
      }
    } else if (e.kind === 'vessel') {
      const v = new Vessel(e.vessel, Math.floor(rnd() * 1000));
      v.group.position.copy(base);
      v.yaw = rnd() * Math.PI * 2;
      v.sinkRate = e.sinking || 0;
      v.heel = e.heel || 0; v.trim = e.trim || 0;
      v.capsized = !!e.capsized;
      if (e.fire) v.addFire(w.particles);
      w.scene.add(v.group);
      v.update(0, w.ocean);
      v.group.updateMatrixWorld(true);
      this.vessels.push(v);
      for (let i = 0; i < (e.survivors || 0); i++) {
        this.survivors.push(new Survivor(w, { type: 'vessel', vessel: v, spot: i }));
      }
    } else if (e.kind === 'island') {
      const isl = { x: base.x, z: base.z, radius: e.radius, height: e.height, type: e.island, seed: Math.floor(rnd() * 900) + 10, mission: true };
      w.terrain.addIsland(isl, true);
      this.islands.push(isl);
      // place survivors
      for (let i = 0; i < e.survivors; i++) {
        let p = null;
        for (let k = 0; k < 400 && !p; k++) {
          const a = rnd() * Math.PI * 2;
          const r = isl.radius * (e.where === 'cliff' ? 0.75 + rnd() * 0.2 : 0.65 + rnd() * 0.35);
          const x = isl.x + Math.cos(a) * r, z = isl.z + Math.sin(a) * r;
          const h = w.terrain.heightAt(x, z);
          if (e.where === 'cliff') {
            // a ledge: high, and with room (not too steep locally)
            const s = Math.abs(w.terrain.heightAt(x + 2, z) - h) + Math.abs(w.terrain.heightAt(x, z + 2) - h);
            if (h > e.height * 0.5 && s < 2.5) p = new THREE.Vector3(x, h, z);
          } else if (h > 0.8 && h < 4.5) p = new THREE.Vector3(x, h, z);
        }
        if (!p) p = new THREE.Vector3(isl.x, w.terrain.heightAt(isl.x, isl.z), isl.z);
        this.survivors.push(new Survivor(w, { type: 'ground', pos: p }));
      }
    } else if (e.kind === 'tornado') {
      w.weather.tornado.start(base.x, base.z, e.vel[0], e.vel[1]);
    }
  }

  awaitingCount() { return this.survivors.filter((s) => s.awaiting || s.state === 'hooked').length; }

  dispose() {
    const w = this.world;
    for (const s of this.survivors || []) s.dispose();
    for (const v of this.vessels || []) w.scene.remove(v.group);
    w.terrain.clearMission();
    w.ocean.setIslands([w.terrain.islands[0]]);
    w.weather.tornado.stop();
    this.active = false;
    w.events.clear();
  }

  fail(reason) {
    if (this.result) return;
    this.result = { success: false, reason };
    this.world.events.emit('missionEnd', this.result);
  }

  complete() {
    if (this.result) return;
    const m = this.mission, h = this.heli;
    const allSaved = this.delivered >= this.total;
    let stars = 1;
    if (allSaved) stars++;
    if (h.damage < 0.15 && (!this.timeLimit || this.elapsed < this.timeLimit * 0.75)) stars++;
    if (!allSaved && this.delivered > this.required) stars = Math.min(3, stars + 0);
    const base = m.reward;
    const per = this.delivered * m.perSurvivor;
    const timeBonus = this.timeLimit ? Math.round(Math.max(0, this.timeLimit - this.elapsed) * 8) : Math.round(Math.max(0, 600 - this.elapsed) * 3);
    const careBonus = Math.round((1 - h.damage) * 800 * (m.tier || 1));
    const total = base + per + timeBonus + careBonus;
    this.result = { success: true, stars, delivered: this.delivered, total: this.total, time: this.elapsed, rewards: { base, per, timeBonus, careBonus, total }, damage: h.damage };
    this.world.events.emit('missionEnd', this.result);
  }

  /** Called every frame. */
  update(dt, input) {
    if (!this.active || this.result) return;
    const w = this.world, h = this.heli, env = w.env;
    this.elapsed += dt;
    for (const v of this.vessels) v.update(dt, w.ocean, env);
    for (const s of this.survivors) if (s.state !== 'boarded' && s.state !== 'delivered') s.update(dt, h);

    // spotting
    const night = env.nightFactor;
    const vis = Math.min(env.visibility * 0.55, 1400) * (1 - night * 0.8) * (1 - env.rain * 0.3);
    const spot = h.spotInfo();
    for (const s of this.survivors) {
      if (s.spotted || !s.active) continue;
      const d = h.position.distanceTo(s.pos);
      // a head in the water is tiny; boats and people ashore are far easier to see
      const base = s.state === 'vessel' ? 900 : s.state === 'water' ? 240 : 450;
      let seen = d < Math.max(70, Math.min(base * (s.dye ? 1.35 : 1), vis));
      if (night > 0.3 && d < 480 && env.w.fog < 0.0015) seen = true; // strobes
      if (spot && d < 420) {
        const to = s.pos.clone().sub(spot.pos).normalize();
        if (to.dot(spot.dir) > spot.cos - 0.04) seen = true;
      }
      if (seen) {
        s.spotted = true;
        const n = this.survivors.filter((x) => x.spotted).length;
        w.radio.say('CREW', n === 1 ? `Contact! Survivor in sight, ${Math.round(d)} metres.` : `Another survivor spotted. ${n} of ${this.total} located.`);
        w.events.emit('spotted', s);
      }
    }

    // zone entry
    if (!this.flags.zone && h.position.distanceTo(this.zoneMarker) < this.zoneRadius + 400) {
      this.flags.zone = true;
      w.radio.say(CALL, env.nightFactor > 0.5 ? 'Entering the search area. Use your searchlight, look for strobes and dye markers.' : 'You are entering the search area. Look for dye markers and wreckage.');
    }

    // winch hook attach
    const wn = h.winch;
    if (!wn.load && wn.length > 1.5) {
      for (const s of this.survivors) {
        if (!(s.state === 'water' || s.state === 'vessel' || s.state === 'ground')) continue;
        const dx = wn.hook.x - s.pos.x, dz = wn.hook.z - s.pos.z;
        const dy = wn.hook.y - (s.pos.y + 1.3);
        if (Math.hypot(dx, dz) < 3.2 && Math.abs(dy) < 3) {
          if (h.onboard.length >= h.capacity) {
            if (!this.flags.fullWarn) { this.flags.fullWarn = true; w.radio.say('CREW', 'Cabin is full! We have to drop these people off first.'); }
            continue;
          }
          s.state = 'hooked';
          wn.load = s;
          s.spotted = true;
          w.audio.hook();
          w.radio.say('CREW', 'Survivor hooked on! Winch up, winch up!');
          w.events.emit('hooked', s);
          break;
        }
      }
    }
    if (wn.load && wn.length < 1.3) {
      const s = wn.load;
      wn.load = null;
      s.board(h);
      this.flags.fullWarn = false;
    }

    // delivery and refuelling at the base helipad
    const pad = w.base.padPos;
    const onPad = h.onGround && Math.hypot(h.position.x - pad.x, h.position.z - pad.z) < w.base.padRadius && Math.abs(h.position.y - pad.y) < 1.5;
    this.onPad = onPad;
    if (onPad) {
      if (h.onboard.length) {
        this.unloadTimer -= dt;
        if (this.unloadTimer <= 0) {
          this.unloadTimer = 1.1;
          const s = h.onboard.shift();
          s.deliver(h, w.base.ambulancePos);
          this.delivered++;
          w.events.emit('delivered', s);
          if (!h.onboard.length) w.radio.say(CALL, `Survivors handed over to medical teams. ${this.delivered} of ${this.total} rescued.`);
        }
      }
      if (h.fuel < h.fuelMax) { h.fuel = Math.min(h.fuelMax, h.fuel + h.fuelMax * 0.06 * dt); this.refuelling = true; } else this.refuelling = false;
      h.damage = Math.max(0, h.damage - dt * 0.01);
    } else this.refuelling = false;
    // delivering survivors walk off
    for (const s of this.survivors) if (s.state === 'delivering') s.update(dt, h);

    // exposure & lost survivors
    const expLimit = this.mission.exposure || (env.storminess > 0.6 ? 1100 : 1800);
    for (const s of this.survivors) {
      if (s.state === 'water' && s.exposure > expLimit) { s.state = 'lost'; s.root.visible = false; this.lost++; w.radio.say(CALL, 'We have lost contact with one of the survivors in the water…'); }
      if (s.state === 'water' && s.exposure > expLimit * 0.7 && !s.warned) { s.warned = true; w.radio.say(CALL, 'Survivors in the water are showing signs of hypothermia. Hurry!'); }
    }
    // vessel sinking reports
    for (const v of this.vessels) {
      if (v.sinkRate > 0 && v.sink > 0.5 && !v.warned) { v.warned = true; w.radio.say('MAYDAY', 'She\'s going down! Water over the deck!'); }
    }
    // tornado proximity
    const tor = w.weather.tornado;
    if (tor.active) {
      const dT = Math.hypot(h.position.x - tor.pos.x, h.position.z - tor.pos.z);
      this.tornadoDist = dT;
      if (dT < 600 && !this.flags.torWarn) { this.flags.torWarn = true; w.radio.say(CALL, 'Rescue One, you are too close to the funnel! Break away!', { priority: true }); }
      if (dT > 900) this.flags.torWarn = false;
      if (tor.hazard(h.position) > 0.3 && Math.random() < dt * 2 * tor.hazard(h.position)) {
        h.damage = Math.min(1, h.damage + 0.05 + Math.random() * 0.06);
        w.events.emit('debrisHit');
      }
      // survivors close to the funnel are swept away
      for (const s of this.survivors) {
        if ((s.state === 'water' || s.state === 'ground') && tor.hazard(s.pos) > 0.65) { s.state = 'lost'; s.root.visible = false; this.lost++; w.radio.say(CALL, 'The funnel went right over them… we\'ve lost survivors.'); }
      }
    }
    // fuel callouts
    const f = h.fuel / h.fuelMax;
    if (f < 0.25 && !this.flags.fuel25) { this.flags.fuel25 = true; w.radio.say('CREW', 'Fuel is at twenty-five percent. Bingo fuel, we need to think about heading home.'); }
    if (f < 0.1 && !this.flags.fuel10) { this.flags.fuel10 = true; w.radio.say('CREW', 'Fuel critical! Ten percent remaining!', { priority: true }); }

    // outcome
    if (this.total - this.lost < this.required) return this.fail('Too many survivors lost');
    // time limit: anyone still waiting for pickup is lost; people already aboard can still be flown home
    if (this.timeLimit && this.elapsed > this.timeLimit && !this.flags.timeUp) {
      this.flags.timeUp = true;
      let n = 0;
      for (const s of this.survivors) if (s.awaiting) { s.state = 'lost'; s.root.visible = false; if (s.dye) s.dye.visible = false; this.lost++; n++; }
      if (n) w.radio.say(CALL, n === 1 ? 'Time is up. We have lost the last survivor out there…' : `Time is up. ${n} survivors could not be reached…`, { priority: true });
      else if (h.onboard.length || (wn.load)) w.radio.say(CALL, 'Time is up for the search. Bring the people you have aboard home.');
      if (this.total - this.lost < this.required) return this.fail('Out of time');
    }
    if (h.engine === 'off' && h.fuel <= 0 && h.onGround && !onPad) return this.fail('Out of fuel');
    const remaining = this.survivors.filter((s) => s.awaiting || s.state === 'hooked' || s.state === 'boarded').length;
    if (!this.mission.tutorial && this.delivered >= this.required && remaining === 0 && !h.onboard.length && onPad) this.complete();
    this.canFinish = !this.mission.tutorial && this.delivered >= this.required && onPad && !h.onboard.length;
    if (this.canFinish && input.finish) this.complete();
  }

  /** Active warnings for the HUD. */
  warnings() {
    const h = this.heli, out = [];
    if (!h) return out;
    if (h.engine === 'flameout') out.push(['ENGINE OUT', 'r']);
    if (h.fuel / h.fuelMax < 0.12) out.push(['LOW FUEL', 'r']);
    else if (h.fuel / h.fuelMax < 0.25) out.push(['FUEL LOW', 'y']);
    if (!h.onGround && h.vel.y < -7 && h.altitudeAGL < 45) out.push(['PULL UP', 'r']);
    if (!h.onGround && h.altitudeAGL < 12 && Math.hypot(h.vel.x, h.vel.z) > 25) out.push(['TERRAIN', 'r']);
    if (h.power > 1.45) out.push(['OVER-TORQUE', 'y']);
    if (h.damage > 0.5) out.push(['AIRFRAME DAMAGE', 'r']);
    if (h.onboard.length >= h.capacity) out.push(['CABIN FULL', 'y']);
    if (this.world.env.w.gust > 0.6 && h.altitudeAGL < 60 && !h.onGround) out.push(['WIND SHEAR', 'y']);
    if (this.tornadoDist !== undefined && this.world.weather.tornado.active && this.tornadoDist < 700) out.push(['TORNADO PROXIMITY', 'r']);
    if (h.winch.load && Math.hypot(h.vel.x, h.vel.z) > 14) out.push(['SLOW DOWN — LOAD ON HOIST', 'y']);
    return out;
  }
}
