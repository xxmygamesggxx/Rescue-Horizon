import * as THREE from 'three';
import { Engine } from './core/Engine.js';
import { Input } from './core/Input.js';
import { Save } from './core/Save.js';
import { AudioEngine } from './core/Audio.js';
import { Radio } from './core/Radio.js';
import { World } from './scenes/World.js';
import { loadAssets } from './core/Assets.js';
import { HangarScene } from './scenes/HangarScene.js';
import { UI } from './ui/UI.js';
import { heliById } from './game/HelicopterData.js';
import { CAMPAIGN, TUTORIAL_MISSION, generateMission } from './game/Missions.js';

const loadFill = document.getElementById('load-fill');
const loadText = document.getElementById('load-text');
const progress = (p, t) => { loadFill.style.width = `${Math.round(p * 100)}%`; loadText.textContent = t; };
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

/** Application state machine: menu ↔ hangar ↔ briefing ↔ flight ↔ results. */
class Game {
  async init() {
    this.save = new Save();
    const canvas = document.getElementById('gl');
    progress(0.05, 'Graphics');
    this.engine = new Engine(canvas, this.save.settings);
    this.input = new Input(canvas);
    this.audio = new AudioEngine(this.save.settings);
    this.radio = new Radio(this.audio, this.save.settings);
    progress(0.08, 'Blender assets');
    await loadAssets();
    await nextFrame();
    this.world = new World(this.engine, this.audio, this.radio, this.save.settings, progress);
    await nextFrame();
    progress(0.9, 'Hangar');
    this.hangar = new HangarScene(this.engine);
    this.ui = new UI(this);
    this.state = 'menu';
    this.paused = false;
    this.fpsEl = document.createElement('div');
    this.fpsEl.className = 'fps';
    document.body.appendChild(this.fpsEl);
    this.fps = { t: 0, n: 0 };

    // start audio on first gesture (browser autoplay policy)
    const unlock = () => { this.audio.init(); this.audio.music(this.state !== 'flight'); };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });

    this.toMenu();
    // warm up shaders before revealing
    this.engine.renderer.compile(this.world.scene, this.engine.camera);
    progress(1, 'Ready');
    await nextFrame();
    document.getElementById('loading').classList.add('hide');
    this.clock = new THREE.Timer();
    this.engine.renderer.setAnimationLoop(() => this.frame());
    window.__game = this;
    this.campaign = CAMPAIGN;
  }

  // ------------------------------------------------------------------ navigation
  toMenu() {
    this.state = 'menu';
    this.paused = false;
    this.hangar.deactivate();
    this.world.startMenu(heliById(this.save.data.selected));
    this.engine.setScene(this.world.scene, this.engine.camera);
    this.radio.clear();
    this.audio.music(true);
    this.ui.showMenu();
  }

  menuAction(a) {
    if (a === 'play') return this.save.data.tutorialDone ? this.openMissions() : this.startTutorial();
    if (a === 'hangar') return this.openHangar();
    if (a === 'collection') return this.openHangar(null, 'collection');
    if (a === 'settings') return this.ui.showSettings();
    if (a === 'credits') return this.ui.showCredits();
  }

  openMissions() {
    if (this.state !== 'menu') this.toMenu();
    this.ui.showMissions();
  }

  openQuick() {
    const m = generateMission(this.save.rank().index, Math.floor(Math.random() * 1e9));
    this.openBriefing(m);
  }

  openBriefing(m) {
    if (this.state === 'hangar') this.toMenu();
    this.ui.showBriefing(m);
  }

  openHangar(onBack, mode = 'hangar') {
    this.state = 'hangar';
    this.world.clearMission();
    this.audio.silenceFlight();
    const spec = this.ui.showHangar(mode, onBack ? () => { this.toMenu(); onBack(); } : null);
    this.hangar.activate(spec);
  }

  startTutorial() { this.launch(TUTORIAL_MISSION); }

  launch(m) {
    this.mission = m;
    this.state = 'flight';
    this.paused = false;
    this.resultShown = false;
    this.pendingResult = null;
    this.hangar.deactivate();
    this.audio.init();
    this.audio.music(false);
    this.world.startMission(m, heliById(this.save.data.selected));
    this.engine.setScene(this.world.scene, this.engine.camera);
    this.ui.showHUD(m);
    this.world.events.on('missionEnd', (res) => this.onMissionEnd(res));
    this.engine.grade.uniforms.uFade.value = 1;
  }

  restart() { this.ui.hidePause(); this.launch(this.mission); }
  resume() { this.paused = false; this.ui.hidePause(); }
  abort(toMissions = false) {
    this.ui.hidePause();
    this.world.clearMission();
    this.audio.silenceFlight();
    this.toMenu();
    if (toMissions) this.ui.showMissions();
  }

  nextMission() {
    const i = CAMPAIGN.findIndex((m) => m.id === this.mission.id);
    const next = CAMPAIGN[i + 1];
    if (next) this.openBriefingFromFlight(next); else this.abort(true);
  }

  openBriefingFromFlight(m) { this.world.clearMission(); this.audio.silenceFlight(); this.toMenu(); this.openBriefing(m); }

  onMissionEnd(res) {
    const m = this.mission, d = this.save.data;
    this.resultTimer = res.success ? 1.5 : 2.5;
    let extra = '';
    if (res.success) {
      this.audio.success();
      d.money += res.rewards.total;
      d.totalRescued += res.delivered;
      d.missionsFlown++;
      const before = this.save.rank().name;
      if (m.tutorial) {
        d.tutorialDone = true;
        extra = '<p class="success">Training complete! Your LR-1 Petrel is ready. Rescue missions are now unlocked.</p>';
      } else if (!m.quick) d.completed[m.id] = Math.max(d.completed[m.id] || 0, res.stars);
      const after = this.save.rank().name;
      if (after !== before) extra += `<p class="success">PROMOTED to ${after}!</p>`;
      this.save.write();
    } else {
      this.audio.failure();
      d.missionsFlown++;
      this.save.write();
    }
    this.pendingResult = { res, m, extra };
  }

  applySettings(key) {
    const s = this.save.settings;
    if (['quality', 'resolutionScale', 'bloom', 'shadows'].includes(key)) {
      this.engine.settings = s;
      this.engine.applyQuality();
    }
    if (['master', 'sfx', 'music'].includes(key)) this.audio.applyVolumes();
    if (key === 'hoverAssist' && this.world.heli) this.world.heli.assist = s.hoverAssist;
  }

  // ------------------------------------------------------------------ input
  flightInput() {
    const I = this.input;
    I.pollGamepad();
    const h = this.world.heli;
    const ax = (n, p) => I.axis(n, p);
    const t = {
      collective: ax(['ShiftLeft', 'ShiftRight', 'KeyC', 'ControlLeft'], ['Space']) - I.padAxis(3),
      pitch: ax(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']) - I.padAxis(1),
      roll: ax(['KeyQ'], ['KeyE']) + I.padAxis(0),
      yaw: ax(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']) - I.padAxis(2),
    };
    if (I.gamepad) {
      const b = I.gamepad.buttons;
      t.collective += (b[7]?.value || 0) - (b[6]?.value || 0);
    }
    const dt = this.dt;
    for (const k of Object.keys(t)) {
      const target = Math.max(-1, Math.min(1, t[k]));
      const rate = Math.abs(target) > Math.abs(h.inputs[k]) ? 3.5 : 6;
      h.inputs[k] += (target - h.inputs[k]) * Math.min(1, dt * rate);
    }
    if (I.anyHit('KeyI') || (I.padButton(8) && !this._padEng)) h.startEngine();
    this._padEng = I.padButton(8);
    if (I.anyHit('KeyL') || (I.padButton(2) && !this._padL)) { const m = h.cycleLight(); this.ui.flashView(['Searchlight off', 'Searchlight: search', 'Searchlight: hover'][m]); }
    this._padL = I.padButton(2);
    if (I.anyHit('KeyV') || (I.padButton(3) && !this._padV)) { const m = this.world.toggleView(); this.ui.flashView(m === 'cockpit' ? 'Cockpit view' : 'Chase view'); }
    this._padV = I.padButton(3);
    if (I.anyHit('KeyB')) { const r = this.world.rig; r.setMode(r.mode === 'hoist' ? 'chase' : 'hoist'); this.world.firstPerson = false; this.ui.flashView(r.mode === 'hoist' ? 'Hoist camera' : 'Chase view'); }
    if (I.anyHit('KeyH')) this.ui.toggleHelp();
    const winchDown = I.key('KeyF') || I.padButton(0);
    const winchUp = I.key('KeyR') || I.padButton(1);
    if (winchDown || winchUp) h.winchActive = true;
    // stow the arm once the cable is fully reeled in with nothing attached
    if (h.winch.length <= 0.02 && winchUp && !h.winch.load) h.winchActive = false;
    if (I.anyHit('KeyG')) h.winchActive = !h.winchActive;
    return { winchDown, winchUp, finish: I.anyHit('Enter', 'NumpadEnter') };
  }

  // ------------------------------------------------------------------ loop
  frame() {
    this.clock.update(); const dt = Math.min(0.05, this.clock.getDelta());
    this.dt = dt;
    const I = this.input;
    if (this.state === 'menu') {
      this.world.updateMenu(dt);
    } else if (this.state === 'hangar') {
      this.hangar.update(dt);
    } else if (this.state === 'flight') {
      if (I.anyHit('Escape', 'KeyP') && !this.pendingResult && !this.resultShown) {
        this.paused = !this.paused;
        if (this.paused) this.ui.showPause(); else this.ui.hidePause();
      }
      const fade = this.engine.grade.uniforms.uFade;
      fade.value = Math.max(0, fade.value - dt * 0.8);
      if (!this.paused) {
        const inp = this.flightInput();
        const mouse = I.mouse;
        this.world.updateFlight(dt, inp, mouse);
        this.radio.update(dt);
        this.ui.updateHUD(dt, this.world, this);
        const h = this.world.heli;
        this.engine.grade.uniforms.uDamage.value = h.damage * 0.6;
        this.engine.grade.uniforms.uWet.value = this.world.firstPerson ? this.world.env.rain : this.world.env.rain * 0.25;
        if (this.pendingResult) {
          this.resultTimer -= dt;
          if (this.resultTimer <= 0) {
            const { res, m, extra } = this.pendingResult;
            this.pendingResult = null;
            this.resultShown = true;
            this.ui.showResult(res, m, extra);
          }
        }
      }
    }
    if (this.state !== 'flight') this.resultShown = false;
    this.engine.render(dt);
    I.endFrame();
    // fps
    this.fps.t += dt; this.fps.n++;
    if (this.fps.t > 0.5) {
      this.fpsEl.textContent = this.save.settings.showFps ? `${Math.round(this.fps.n / this.fps.t)} fps` : '';
      this.fps.t = 0; this.fps.n = 0;
    }
  }
}

new Game().init().catch((e) => {
  console.error(e);
  document.getElementById('load-text').textContent = 'Failed to start: ' + e.message;
});
