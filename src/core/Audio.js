/**
 * Fully synthesised audio engine (WebAudio): rotor blade slap, turbine whine, wind,
 * rain, ocean swell, thunder, winch motor, warnings, radio squelch, UI and music pad.
 * No external sound files are required.
 */
export class AudioEngine {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.ready = false;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());

    this.master = ctx.createGain();
    this.cabinFilter = ctx.createBiquadFilter();
    this.cabinFilter.type = 'lowpass';
    this.cabinFilter.frequency.value = 18000;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 3;
    this.master.connect(this.cabinFilter).connect(comp).connect(ctx.destination);

    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    this.musicBus = ctx.createGain(); this.musicBus.connect(this.master);
    this.radioBus = ctx.createGain(); this.radioBus.connect(this.master);

    this.noise = this.makeNoise('white', 4);
    this.brown = this.makeNoise('brown', 6);
    this.pink = this.makeNoise('pink', 5);

    // --- rotor blade slap (amplitude-modulated band-limited noise + low thump)
    const rotorSrc = this.loopNoise(this.pink);
    const rotorBP = ctx.createBiquadFilter(); rotorBP.type = 'lowpass'; rotorBP.frequency.value = 420; rotorBP.Q.value = 0.7;
    this.rotorAM = ctx.createGain(); this.rotorAM.gain.value = 0;
    this.rotorOut = ctx.createGain(); this.rotorOut.gain.value = 0;
    rotorSrc.connect(rotorBP).connect(this.rotorAM).connect(this.rotorOut).connect(this.sfx);
    this.rotorLFO = ctx.createOscillator(); this.rotorLFO.type = 'sawtooth'; this.rotorLFO.frequency.value = 0.01;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = i / 127.5 - 1; curve[i] = Math.pow(Math.max(0, x), 3.0); }
    shaper.curve = curve;
    this.rotorLFOGain = ctx.createGain(); this.rotorLFOGain.gain.value = 1.0;
    this.rotorLFO.connect(shaper).connect(this.rotorLFOGain).connect(this.rotorAM.gain);
    this.rotorLFO.start();
    // low thump
    this.thump = ctx.createOscillator(); this.thump.type = 'sine'; this.thump.frequency.value = 40;
    this.thumpGain = ctx.createGain(); this.thumpGain.gain.value = 0;
    this.thump.connect(this.thumpGain).connect(this.sfx); this.thump.start();

    // --- turbine
    this.turb1 = ctx.createOscillator(); this.turb1.type = 'sawtooth';
    this.turb2 = ctx.createOscillator(); this.turb2.type = 'sine';
    const turbLP = ctx.createBiquadFilter(); turbLP.type = 'lowpass'; turbLP.frequency.value = 2200;
    this.turbGain = ctx.createGain(); this.turbGain.gain.value = 0;
    this.turb1.connect(turbLP); this.turb2.connect(turbLP);
    turbLP.connect(this.turbGain).connect(this.sfx);
    this.turb1.start(); this.turb2.start();
    const hiss = this.loopNoise(this.noise);
    const hissHP = ctx.createBiquadFilter(); hissHP.type = 'bandpass'; hissHP.frequency.value = 3800; hissHP.Q.value = 0.8;
    this.hissGain = ctx.createGain(); this.hissGain.gain.value = 0;
    hiss.connect(hissHP).connect(this.hissGain).connect(this.sfx);

    // --- wind
    const wind = this.loopNoise(this.pink);
    this.windBP = ctx.createBiquadFilter(); this.windBP.type = 'bandpass'; this.windBP.frequency.value = 500; this.windBP.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    wind.connect(this.windBP).connect(this.windGain).connect(this.sfx);

    // --- rain
    const rain = this.loopNoise(this.noise);
    const rainHP = ctx.createBiquadFilter(); rainHP.type = 'highpass'; rainHP.frequency.value = 1800;
    const rainLP = ctx.createBiquadFilter(); rainLP.type = 'lowpass'; rainLP.frequency.value = 9000;
    this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0;
    rain.connect(rainHP).connect(rainLP).connect(this.rainGain).connect(this.sfx);

    // --- ocean
    const ocean = this.loopNoise(this.brown);
    const oceanLP = ctx.createBiquadFilter(); oceanLP.type = 'lowpass'; oceanLP.frequency.value = 700;
    this.oceanGain = ctx.createGain(); this.oceanGain.gain.value = 0;
    const swell = ctx.createOscillator(); swell.frequency.value = 0.11;
    const swellG = ctx.createGain(); swellG.gain.value = 0.25;
    swell.connect(swellG).connect(this.oceanGain.gain); swell.start();
    ocean.connect(oceanLP).connect(this.oceanGain).connect(this.sfx);

    // --- winch motor
    this.winchOsc = ctx.createOscillator(); this.winchOsc.type = 'sawtooth'; this.winchOsc.frequency.value = 90;
    const winchLP = ctx.createBiquadFilter(); winchLP.type = 'lowpass'; winchLP.frequency.value = 900;
    this.winchGain = ctx.createGain(); this.winchGain.gain.value = 0;
    this.winchOsc.connect(winchLP).connect(this.winchGain).connect(this.sfx); this.winchOsc.start();

    // --- music pad (cinematic drone for menus)
    this.musicGain = ctx.createGain(); this.musicGain.gain.value = 0;
    const padLP = ctx.createBiquadFilter(); padLP.type = 'lowpass'; padLP.frequency.value = 900;
    const delay = ctx.createDelay(1.5); delay.delayTime.value = 0.6;
    const fb = ctx.createGain(); fb.gain.value = 0.35;
    padLP.connect(this.musicGain); padLP.connect(delay); delay.connect(fb).connect(delay); delay.connect(this.musicGain);
    this.musicGain.connect(this.musicBus);
    this.padOscs = [];
    [110, 164.81, 220.5, 277.18, 329.63, 55].forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = i % 2 ? 'triangle' : 'sawtooth'; o.frequency.value = f;
      o.detune.value = (i - 2.5) * 4;
      const g = ctx.createGain(); g.gain.value = i === 5 ? 0.09 : 0.035;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05 + i * 0.021;
      const lg = ctx.createGain(); lg.gain.value = 0.02;
      lfo.connect(lg).connect(g.gain); lfo.start();
      o.connect(g).connect(padLP); o.start();
      this.padOscs.push(o);
    });

    this.applyVolumes();
    this.ready = true;
  }

  applyVolumes() {
    if (!this.ctx) return;
    const s = this.settings;
    this.master.gain.value = s.master;
    this.sfx.gain.value = s.sfx;
    this.musicBus.gain.value = s.music;
    this.radioBus.gain.value = 1;
  }

  makeNoise(kind, seconds) {
    const ctx = this.ctx;
    const len = ctx.sampleRate * seconds;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w;
      else if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
      else {
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
      }
    }
    return buf;
  }

  loopNoise(buf) {
    const s = this.ctx.createBufferSource();
    s.buffer = buf; s.loop = true; s.start(0, Math.random() * buf.duration);
    return s;
  }

  set(param, value, tc = 0.08) {
    param.setTargetAtTime(value, this.ctx.currentTime, tc);
  }

  /** Called every frame while flying. */
  updateFlight(h) {
    if (!this.ready) return;
    const rpm = h.rpm;
    const near = h.cameraDistanceFactor ?? 1; // 1 close .. 0 far
    const cabin = h.firstPerson ? 1 : 0;
    const bladeRate = rpm * h.blades * 4.6; // blade passes per second
    this.set(this.rotorLFO.frequency, Math.max(0.01, bladeRate), 0.05);
    this.set(this.rotorOut.gain, Math.min(1, rpm * 1.2) * (0.35 + 0.25 * h.load) * (0.5 + 0.5 * near) * (cabin ? 0.55 : 1));
    this.set(this.thump.frequency, 28 + rpm * 22);
    this.set(this.thumpGain.gain, rpm * 0.25 * (cabin ? 1.2 : 0.8));
    this.set(this.turb1.frequency, 80 + rpm * 260 * h.turbinePitch);
    this.set(this.turb2.frequency, 400 + rpm * 4600 * h.turbinePitch);
    this.set(this.turbGain.gain, Math.min(1, h.turbine) * 0.045 * (cabin ? 1.4 : 1));
    this.set(this.hissGain.gain, rpm * 0.05 * (cabin ? 0.5 : 1));
    const airspeed = h.airspeed;
    this.set(this.windBP.frequency, 300 + airspeed * 14 + h.wind * 25);
    this.set(this.windGain.gain, Math.min(0.5, (airspeed / 80) * 0.25 + h.wind / 60) * (cabin ? 0.45 : 1));
    this.set(this.rainGain.gain, h.rain * 0.22 * (cabin ? 1.3 : 1), 0.4);
    this.set(this.oceanGain.gain, Math.max(0, 1 - h.altitude / 120) * 0.25 + 0.03 + h.waves * 0.05, 0.5);
    this.set(this.winchGain.gain, h.winchRunning ? 0.06 : 0, 0.05);
    this.set(this.winchOsc.frequency, h.winchRunning ? 85 + h.winchLoad * 20 : 60, 0.1);
    this.set(this.cabinFilter.frequency, cabin ? 2600 : 18000, 0.15);
  }

  silenceFlight() {
    if (!this.ready) return;
    [this.rotorOut.gain, this.thumpGain.gain, this.turbGain.gain, this.hissGain.gain, this.windGain.gain, this.rainGain.gain, this.winchGain.gain].forEach((p) => this.set(p, 0, 0.2));
    this.set(this.cabinFilter.frequency, 18000);
  }

  ambience(wind, rain, ocean) {
    if (!this.ready) return;
    this.set(this.windGain.gain, wind, 0.5);
    this.set(this.windBP.frequency, 400, 0.5);
    this.set(this.rainGain.gain, rain, 0.5);
    this.set(this.oceanGain.gain, ocean, 0.5);
  }

  music(on) {
    if (!this.ready) return;
    this.set(this.musicGain.gain, on ? 0.55 : 0, 1.5);
  }

  thunder(distance = 1500) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const delay = Math.min(6, distance / 343);
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource(); src.buffer = this.brown;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160 + Math.max(0, 900 - distance) * 0.6;
    const g = ctx.createGain();
    const v = Math.min(1, 1600 / (distance + 400));
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + 0.08);
    g.gain.exponentialRampToValueAtTime(v * 0.4, t + 0.8);
    g.gain.exponentialRampToValueAtTime(0.001, t + 4.5);
    src.connect(lp).connect(g).connect(this.sfx);
    src.start(t, Math.random() * 2); src.stop(t + 5);
  }

  tone(freqs, dur = 0.15, type = 'sine', vol = 0.15, gap = 0.12, bus = this.sfx) {
    if (!this.ready) return;
    const ctx = this.ctx;
    freqs.forEach((f, i) => {
      const t = ctx.currentTime + i * gap;
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.05);
    });
  }

  click() { this.tone([1400], 0.05, 'square', 0.04); }
  hover() { this.tone([900], 0.03, 'sine', 0.025); }
  warning() { this.tone([880, 660], 0.18, 'square', 0.06, 0.2); }
  caution() { this.tone([1046], 0.12, 'triangle', 0.07); }
  hook() { this.tone([520, 780], 0.1, 'triangle', 0.08, 0.08); }
  success() { this.tone([523.25, 659.25, 783.99, 1046.5], 0.9, 'triangle', 0.09, 0.14); }
  failure() { this.tone([392, 311.13, 261.63, 196], 1.0, 'sawtooth', 0.05, 0.22); }
  purchase() { this.tone([659.25, 987.77, 1318.5], 0.4, 'triangle', 0.08, 0.08); }

  squelch() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2000; bp.Q.value = 1.5;
    const g = ctx.createGain(); const t = ctx.currentTime;
    g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    src.connect(bp).connect(g).connect(this.radioBus); src.start(t, Math.random()); src.stop(t + 0.2);
    this.tone([1250], 0.06, 'square', 0.03, 0, this.radioBus);
  }

  crash() {
    if (!this.ready) return;
    const ctx = this.ctx; const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.brown;
    const g = ctx.createGain(); g.gain.setValueAtTime(1.0, t); g.gain.exponentialRampToValueAtTime(0.001, t + 2.5);
    src.connect(g).connect(this.sfx); src.start(t); src.stop(t + 2.6);
    const n = ctx.createBufferSource(); n.buffer = this.noise;
    const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.5, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
    n.connect(g2).connect(this.sfx); n.start(t); n.stop(t + 0.9);
  }

  splash() {
    if (!this.ready) return;
    const ctx = this.ctx; const t = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = this.pink;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1200;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    n.connect(lp).connect(g).connect(this.sfx); n.start(t); n.stop(t + 1.3);
  }
}
