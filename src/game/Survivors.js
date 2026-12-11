import * as THREE from 'three';
import { SurvivorModel } from '../models/Survivor.js';

const _v = new THREE.Vector3();
let idCounter = 0;

/**
 * A person in distress. Anchored to the water surface, a vessel deck, or the ground.
 * States: water | vessel | ground | walking | hooked | boarded | delivered | lost
 */
export class Survivor {
  constructor(world, anchor) {
    this.id = ++idCounter;
    this.world = world;
    this.model = new SurvivorModel(Math.random());
    this.root = this.model.root;
    world.scene.add(this.root);
    this.anchor = anchor;
    this.state = anchor.type;
    this.spotted = false;
    this.pos = new THREE.Vector3();
    this.facing = Math.random() * 6.28;
    this.drift = new THREE.Vector2((Math.random() - 0.5) * 0.15, (Math.random() - 0.5) * 0.15);
    this.walkTarget = null;
    this.exposure = 0; // seconds in water
    if (anchor.type === 'water') this.pos.set(anchor.x, 0, anchor.z);
    if (anchor.type === 'ground') this.pos.copy(anchor.pos);
    this.dye = null;
    if (anchor.type === 'water') this.addDyeMarker();
  }

  addDyeMarker() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grd.addColorStop(0, 'rgba(40,255,140,0.55)'); grd.addColorStop(0.6, 'rgba(30,220,120,0.25)'); grd.addColorStop(1, 'rgba(30,200,120,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.dye = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.8, color: 0x99bbaa, fog: true }));
    this.dye.renderOrder = 2;
    this.world.scene.add(this.dye);
  }

  dispose() {
    this.world.scene.remove(this.root);
    if (this.dye) this.world.scene.remove(this.dye);
  }

  get active() { return this.state !== 'boarded' && this.state !== 'delivered' && this.state !== 'lost'; }
  get awaiting() { return ['water', 'vessel', 'ground', 'walking'].includes(this.state); }

  toWater() {
    this.state = 'water';
    this.anchor = { type: 'water', x: this.pos.x, z: this.pos.z };
    this.world.audio?.splash();
    if (!this.dye) this.addDyeMarker();
  }

  update(dt, heli) {
    const world = this.world, ocean = world.ocean, env = world.env;
    const m = this.model;
    switch (this.state) {
      case 'water': {
        this.exposure += dt;
        this.pos.x += (this.drift.x + Math.sin(env.windDir) * 0.12) * dt;
        this.pos.z += (this.drift.y + Math.cos(env.windDir) * 0.12) * dt;
        this.pos.y = ocean.heightAt(this.pos.x, this.pos.z) - 1.12;
        // swim toward a hook that has been lowered into the water nearby
        const hook = heli && heli.winch.length > 2 && !heli.winch.load ? heli.winch.hook : null;
        let swimming = false;
        if (hook && hook.y < this.pos.y + 3.5) {
          const dx = hook.x - this.pos.x, dz = hook.z - this.pos.z, d = Math.hypot(dx, dz);
          if (d < 16 && d > 0.6) {
            const sp = Math.min(1.1, d) * dt;
            this.pos.x += (dx / d) * sp; this.pos.z += (dz / d) * sp;
            this.facing = Math.atan2(dx, dz);
            swimming = true;
          }
        }
        m.setAnim(swimming ? 'tread' : this.spotted && heli && heli.position.distanceTo(this.pos) < 200 ? 'wave' : 'tread');
        if (this.dye) {
          this.dye.position.set(this.pos.x, this.pos.y + 1.2, this.pos.z);
          this.dye.visible = true;
        }
        break;
      }
      case 'vessel': {
        const v = this.anchor.vessel;
        v.model.updateMatrixWorld(true);
        v.spotWorld(this.anchor.spot, this.pos);
        const water = ocean.heightAt(this.pos.x, this.pos.z);
        if (v.capsized || v.sink > 0.82 || this.pos.y < water - 1.6) { this.toWater(); break; }
        m.setAnim(v.small ? 'sit' : 'wave');
        break;
      }
      case 'ground': {
        m.setAnim('wave');
        // walk over to a hook that has been set down close by (never off a ledge or into the sea)
        if (heli && heli.hookOnSurface && !heli.winch.load && heli.winch.length > 2) {
          const hk = heli.winch.hook;
          const dx = hk.x - this.pos.x, dz = hk.z - this.pos.z, d = Math.hypot(dx, dz);
          if (d < 14 && d > 0.8) {
            const st = Math.min(1.3, d) * dt;
            const nx = this.pos.x + (dx / d) * st, nz = this.pos.z + (dz / d) * st;
            const ny = world.terrain.groundAt(nx, nz);
            if (Math.abs(ny - this.pos.y) < 0.6 && ny > ocean.heightAt(nx, nz) + 0.3) {
              this.pos.set(nx, ny, nz); this.facing = Math.atan2(dx, dz); m.setAnim('walk');
            }
          }
        }
        // walk to a landed helicopter nearby
        if (heli && heli.onGround && !heli.crashed && heli.onboard.length < heli.capacity) {
          const d = Math.hypot(heli.position.x - this.pos.x, heli.position.z - this.pos.z);
          if (d < 55) { this.state = 'walking'; }
        }
        break;
      }
      case 'walking': {
        m.setAnim('walk');
        if (!heli || !heli.onGround) { this.state = 'ground'; break; }
        const door = _v.set(-1.6 * heli.dims.scale, 0, -0.5 * heli.dims.scale).applyMatrix4(heli.object.matrixWorld);
        const dx = door.x - this.pos.x, dz = door.z - this.pos.z;
        const d = Math.hypot(dx, dz);
        this.facing = Math.atan2(dx, dz);
        if (d < 1.2) {
          if (heli.onboard.length < heli.capacity) { this.board(heli); }
          else this.state = 'ground';
        } else {
          const sp = 2.6 * dt;
          this.pos.x += (dx / d) * sp; this.pos.z += (dz / d) * sp;
          this.pos.y = world.terrain.groundAt(this.pos.x, this.pos.z);
        }
        break;
      }
      case 'hooked': {
        const w = heli.winch;
        this.pos.copy(w.hook);
        this.pos.y -= 1.65;
        m.setAnim('hang');
        if (this.dye) this.dye.visible = false;
        break;
      }
      case 'delivering': {
        m.setAnim('walk');
        const t = this.walkTarget;
        const dx = t.x - this.pos.x, dz = t.z - this.pos.z, d = Math.hypot(dx, dz);
        this.facing = Math.atan2(dx, dz);
        if (d < 1.5) { this.state = 'delivered'; this.root.visible = false; break; }
        this.pos.x += (dx / d) * 2.4 * dt; this.pos.z += (dz / d) * 2.4 * dt;
        this.pos.y = world.terrain.groundAt(this.pos.x, this.pos.z);
        break;
      }
      default: break;
    }
    if (this.state === 'water' || this.state === 'vessel' || this.state === 'ground') {
      // turn to face the helicopter when it's nearby
      if (heli && heli.position.distanceTo(this.pos) < 300) {
        const target = Math.atan2(heli.position.x - this.pos.x, heli.position.z - this.pos.z);
        let d = target - this.facing; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
        this.facing += d * Math.min(1, dt * 1.5);
      }
    }
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.facing;
    m.update(dt, Math.max(env.nightFactor, env.storminess * 0.6));
    if (this.dye && this.state !== 'water') this.dye.visible = false;
  }

  board(heli) {
    this.state = 'boarded';
    this.root.visible = false;
    heli.onboard.push(this);
    if (this.dye) this.dye.visible = false;
    this.world.events?.emit('boarded', this);
  }

  /** Disembark at the base and walk to the ambulance. */
  deliver(heli, target) {
    this.state = 'delivering';
    this.root.visible = true;
    _v.set(-1.8 * heli.dims.scale, 0, -0.4 * heli.dims.scale).applyMatrix4(heli.object.matrixWorld);
    this.pos.copy(_v);
    this.pos.y = this.world.terrain.groundAt(this.pos.x, this.pos.z);
    this.walkTarget = target.clone();
  }
}
