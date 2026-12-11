import * as THREE from 'three';
import { HELICOPTERS, STAT_DEFS, heliById } from '../game/HelicopterData.js';
import { CAMPAIGN, MISSION_TYPES } from '../game/Missions.js';
import { WEATHER } from '../world/Environment.js';
import { RANKS } from '../core/Save.js';

const $ = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const fmtMoney = (n) => '$' + Math.round(n).toLocaleString('en-US');
const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const hourStr = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
const stars = (n, max = 3) => '★'.repeat(n) + '☆'.repeat(max - n);

export class UI {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('ui');
    this.screen = null;
    this.hud = null;
    this.vec = new THREE.Vector3();
  }

  clear() { this.root.innerHTML = ''; this.screen = null; this.hud = null; }

  bindSounds(el) {
    el.querySelectorAll('button, .mcard, .hcard').forEach((b) => {
      b.addEventListener('mouseenter', () => this.game.audio.hover());
      b.addEventListener('click', () => { this.game.audio.init(); this.game.audio.click(); });
    });
  }

  toast(text, ms = 2200) {
    const t = $(`<div class="toast panel fade-in">${text}</div>`);
    this.root.appendChild(t);
    setTimeout(() => t.remove(), ms);
  }

  // ------------------------------------------------------------------ main menu
  showMenu() {
    this.clear();
    const save = this.game.save, rank = save.rank();
    const el = $(`
      <div class="screen menu fade-in">
        <div class="logo">RESCUE<b>HORIZON</b></div>
        <div class="tag">Search &amp; Rescue Helicopter Simulator</div>
        <div class="items">
          <button class="item" data-a="play">Play<small>${save.data.tutorialDone ? 'Rescue missions' : 'Start with flight training'}</small></button>
          <button class="item" data-a="hangar">Hangar<small>Inspect, buy &amp; select aircraft</small></button>
          <button class="item" data-a="collection">Helicopter Collection<small>${save.data.owned.length} of ${HELICOPTERS.length} owned</small></button>
          <button class="item" data-a="settings">Settings<small>Graphics, audio, controls</small></button>
          <button class="item" data-a="credits">Credits</button>
        </div>
        <div class="status">
          <div>RANK <b>${rank.name.toUpperCase()}</b></div>
          <div>FUNDS <b class="money">${fmtMoney(save.data.money)}</b></div>
          <div>LIVES SAVED <b>${save.data.totalRescued}</b></div>
          <div>AIRCRAFT <b>${heliById(save.data.selected).name}</b></div>
        </div>
      </div>`);
    el.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => this.game.menuAction(b.dataset.a)));
    this.bindSounds(el);
    this.root.appendChild(el);
    this.screen = el;
  }

  // ------------------------------------------------------------------ missions
  showMissions() {
    this.clear();
    const save = this.game.save;
    const done = save.data.completed;
    const el = $(`
      <div class="screen missions fade-in">
        <header>
          <div><div class="h-title">Operations</div><h1>Rescue Missions</h1></div>
          <div style="display:flex;gap:10px;align-items:center">
            <span class="money">${fmtMoney(save.data.money)}</span>
            <button class="btn" data-a="tutorial">Flight Training</button>
            <button class="btn" data-a="quick">Quick Rescue</button>
            <button class="btn" data-a="back">Back</button>
          </div>
        </header>
        <div class="mission-grid"></div>
      </div>`);
    const grid = el.querySelector('.mission-grid');
    CAMPAIGN.forEach((m, i) => {
      const unlocked = i === 0 ? save.data.tutorialDone || true : !!done[CAMPAIGN[i - 1].id] || !!done[m.id];
      const st = done[m.id] || 0;
      const card = $(`
        <div class="mcard panel ${unlocked ? '' : 'locked'}">
          <div class="type">${MISSION_TYPES[m.type]} · Mission ${i + 1}</div>
          <div class="stars">${st ? stars(st) : ''}</div>
          <h3>${unlocked ? m.name : '🔒 ' + m.name}</h3>
          <p>${m.desc}</p>
          <div class="meta">
            <span class="diff">${'◆'.repeat(m.tier)}${'◇'.repeat(5 - m.tier)}</span>
            <span>${WEATHER[m.weather].label}</span><span>${hourStr(m.time)}</span>
            <span>${(m.zone.dist / 1000).toFixed(1)} km</span>
            ${m.timeLimit ? `<span>⏱ ${fmtTime(m.timeLimit)}</span>` : ''}
            <span class="money">${fmtMoney(m.reward)}+</span>
          </div>
        </div>`);
      if (unlocked) card.addEventListener('click', () => this.game.openBriefing(m));
      grid.appendChild(card);
    });
    el.querySelector('[data-a=back]').addEventListener('click', () => this.game.toMenu());
    el.querySelector('[data-a=quick]').addEventListener('click', () => this.game.openQuick());
    el.querySelector('[data-a=tutorial]').addEventListener('click', () => this.game.startTutorial());
    this.bindSounds(el);
    this.root.appendChild(el);
  }

  showBriefing(m) {
    this.clear();
    const save = this.game.save;
    const heli = heliById(save.data.selected);
    const total = m.setup.reduce((s, e) => s + (e.count || e.survivors || 0), 0);
    const el = $(`
      <div class="screen briefing fade-in">
        <div class="brief-box panel">
          <div>
            <div class="h-title">${MISSION_TYPES[m.type]} briefing</div>
            <h2>${m.name}</h2>
            <p>${m.desc}</p>
            <p style="color:#8fcfff;font-style:italic">“${m.brief}”</p>
            <div class="facts">
              <div><span>Weather</span>${WEATHER[m.weather].label}</div>
              <div><span>Local time</span>${hourStr(m.time)}</div>
              <div><span>Distance</span>${(m.zone.dist / 1000).toFixed(1)} km · bearing ${Math.round(m.zone.bearing)}°</div>
              <div><span>Survivors</span>${total} (min. ${Math.min(total, m.required || total)})</div>
              <div><span>Time limit</span>${m.timeLimit ? fmtTime(m.timeLimit) : 'None'}</div>
              <div><span>Starting fuel</span>${Math.round((m.fuel ?? 1) * 100)}%</div>
              <div><span>Aircraft</span>${heli.name} · ${heli.stats.capacity} seats</div>
              <div><span>Reward</span><b class="money">${fmtMoney(m.reward)}</b> + ${fmtMoney(m.perSurvivor)}/survivor</div>
            </div>
          </div>
          <canvas width="420" height="420"></canvas>
          <div class="brief-actions">
            <button class="btn" data-a="back">Back</button>
            <div style="display:flex;gap:10px">
              <button class="btn" data-a="hangar">Change aircraft</button>
              <button class="btn primary" data-a="launch">Launch mission</button>
            </div>
          </div>
        </div>
      </div>`);
    this.drawBriefMap(el.querySelector('canvas'), m);
    el.querySelector('[data-a=back]').addEventListener('click', () => (m.quick ? this.game.openMissions() : this.game.openMissions()));
    el.querySelector('[data-a=hangar]').addEventListener('click', () => this.game.openHangar(() => this.game.openBriefing(m)));
    el.querySelector('[data-a=launch]').addEventListener('click', () => this.game.launch(m));
    this.bindSounds(el);
    this.root.appendChild(el);
  }

  drawBriefMap(c, m) {
    const g = c.getContext('2d'), W = c.width, S = W / 16000;
    g.fillStyle = '#071521'; g.fillRect(0, 0, W, W);
    g.strokeStyle = 'rgba(120,180,220,0.08)';
    for (let i = 0; i <= 16; i++) { g.beginPath(); g.moveTo(i * W / 16, 0); g.lineTo(i * W / 16, W); g.stroke(); g.beginPath(); g.moveTo(0, i * W / 16); g.lineTo(W, i * W / 16); g.stroke(); }
    const P = (x, z) => [W / 2 + x * S, W / 2 + z * S];
    // mainland
    g.fillStyle = '#25352a';
    g.beginPath(); g.moveTo(0, 0);
    for (let x = -8000; x <= 8000; x += 200) { const t = this.game.world.terrain; let z = -8000; for (let zz = -8000; zz < -3500; zz += 100) if (t.mainlandHeight(x, zz) > 0) z = zz; const [px, pz] = P(x, z); g.lineTo(px, pz); }
    g.lineTo(W, 0); g.fill();
    // base
    const [bx, bz] = P(0, 0);
    g.fillStyle = '#3c4f36'; g.beginPath(); g.arc(bx, bz, 430 * S, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#5fd39a'; g.fillRect(bx - 4, bz - 4, 8, 8);
    g.font = '12px sans-serif'; g.fillText('HORIZON STATION', bx + 8, bz + 4);
    // zone
    const b = THREE.MathUtils.degToRad(m.zone.bearing);
    const zx = Math.sin(b) * m.zone.dist, zz = -Math.cos(b) * m.zone.dist;
    const [px, pz] = P(zx, zz);
    g.strokeStyle = '#7fd3ff'; g.setLineDash([6, 6]); g.beginPath(); g.moveTo(bx, bz); g.lineTo(px, pz); g.stroke(); g.setLineDash([]);
    g.strokeStyle = '#ffb35c'; g.lineWidth = 2; g.beginPath(); g.arc(px, pz, Math.max(10, (250 + (m.zone.uncertainty || 0)) * S), 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#ffb35c'; g.fillText('SEARCH AREA', px + 12, pz - 10);
    g.fillStyle = '#93a2b1'; g.fillText('N', W / 2 - 4, 14);
    g.fillText('2 km', 10, W - 10); g.fillRect(10, W - 26, 2000 * S, 3);
  }

  // ------------------------------------------------------------------ hangar / collection
  showHangar(mode = 'hangar', onBack) {
    this.clear();
    const save = this.game.save;
    this.hangarSel = this.hangarSel || save.data.selected;
    const el = $(`
      <div class="screen hangar fade-in">
        <header>
          <div><div class="h-title">${mode === 'hangar' ? 'Horizon Station' : 'Fleet catalogue'}</div><h1>${mode === 'hangar' ? 'Hangar' : 'Helicopter Collection'}</h1></div>
          <div style="display:flex;gap:14px;align-items:center"><span class="money">${fmtMoney(save.data.money)}</span><span style="color:var(--muted);letter-spacing:2px;font-size:12px">RANK ${save.rank().name.toUpperCase()}</span><button class="btn" data-a="back">Back</button></div>
        </header>
        <div class="body">
          ${mode === 'hangar' ? '<div class="list"></div>' : '<div></div>'}
          <div class="stats panel"></div>
        </div>
        ${mode === 'collection' ? '<div class="collection-grid"></div>' : ''}
        <footer><div class="hint">Drag to rotate · Scroll to zoom</div><div></div></footer>
      </div>`);
    const list = el.querySelector(mode === 'hangar' ? '.list' : '.collection-grid');
    const render = () => {
      list.innerHTML = '';
      for (const h of HELICOPTERS) {
        const owned = save.owns(h.id);
        const lockedRank = save.rank().index < h.rank;
        const c = $(`<div class="hcard panel ${this.hangarSel === h.id ? 'active' : ''}">
          <div class="cls">${h.cls}</div><div class="nm">${h.name}</div>
          <div class="st ${owned ? 'owned' : 'locked'}">${owned ? (save.data.selected === h.id ? '● ACTIVE' : 'OWNED') : lockedRank ? '🔒 ' + RANKS[h.rank].name : fmtMoney(h.price)}</div>
        </div>`);
        c.addEventListener('click', () => { this.hangarSel = h.id; this.game.hangar.show(h); render(); this.game.audio.click(); });
        list.appendChild(c);
      }
      const h = heliById(this.hangarSel);
      const owned = save.owns(h.id);
      const lockedRank = save.rank().index < h.rank;
      const stats = el.querySelector('.stats');
      stats.innerHTML = `
        <div class="h-title">${h.cls}</div><h2>${h.name}</h2>
        <div class="desc">${h.desc}</div>
        ${STAT_DEFS.map((d) => `<div class="stat"><div class="row"><span>${d.label}</span><span>${h.stats[d.key]} ${d.unit}</span></div><div class="bar"><i style="width:${Math.min(100, (h.stats[d.key] / d.max) * 100)}%"></i></div></div>`).join('')}
        <div class="price">${owned ? '<span class="success">OWNED</span>' : h.price ? fmtMoney(h.price) : 'FREE'}</div>
        ${lockedRank && !owned ? `<div style="color:var(--muted);font-size:12px;margin-bottom:8px">Requires rank: ${RANKS[h.rank].name}</div>` : ''}
        <div style="display:flex;gap:8px">
          ${owned ? `<button class="btn primary" data-a="select" ${save.data.selected === h.id ? 'disabled' : ''}>${save.data.selected === h.id ? 'Selected' : 'Select'}</button>`
          : `<button class="btn primary" data-a="buy" ${lockedRank || save.data.money < h.price ? 'disabled' : ''}>Purchase</button>`}
        </div>`;
      stats.querySelector('[data-a=select]')?.addEventListener('click', () => { save.data.selected = h.id; save.write(); render(); this.toast(`${h.name} is now your active aircraft`); });
      stats.querySelector('[data-a=buy]')?.addEventListener('click', () => {
        if (save.data.money >= h.price && !lockedRank) {
          save.data.money -= h.price; save.data.owned.push(h.id); save.data.selected = h.id; save.write();
          this.game.audio.purchase(); this.toast(`Purchased ${h.name}!`);
          el.querySelector('.money').textContent = fmtMoney(save.data.money);
          render();
        }
      });
      this.bindSounds(stats);
    };
    render();
    el.querySelector('[data-a=back]').addEventListener('click', () => (onBack ? onBack() : this.game.toMenu()));
    this.bindSounds(el);
    this.root.appendChild(el);
    return heliById(this.hangarSel);
  }

  // ------------------------------------------------------------------ settings & credits
  showSettings() {
    this.clear();
    const s = this.game.save.settings;
    const el = $(`
      <div class="screen settings fade-in">
        <div class="settings-box panel">
          <div class="h-title">Configuration</div><h1>Settings</h1>
          <div class="setting"><label>Graphics quality</label><select data-k="quality"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="ultra">Ultra</option></select></div>
          <div class="setting"><label>Resolution scale</label><input type="range" min="0.5" max="1.25" step="0.05" data-k="resolutionScale"></div>
          <div class="setting"><label>Bloom</label><input type="checkbox" data-k="bloom"></div>
          <div class="setting"><label>Shadows</label><input type="checkbox" data-k="shadows"></div>
          <div class="setting"><label>Master volume</label><input type="range" min="0" max="1" step="0.05" data-k="master"></div>
          <div class="setting"><label>Effects volume</label><input type="range" min="0" max="1" step="0.05" data-k="sfx"></div>
          <div class="setting"><label>Music volume</label><input type="range" min="0" max="1" step="0.05" data-k="music"></div>
          <div class="setting"><label>Radio voice (speech synthesis)</label><input type="checkbox" data-k="voice"></div>
          <div class="setting"><label>Mouse sensitivity</label><input type="range" min="0.3" max="2.5" step="0.1" data-k="sensitivity"></div>
          <div class="setting"><label>Invert camera Y</label><input type="checkbox" data-k="invertY"></div>
          <div class="setting"><label>Hover assist (auto-stabilise when sticks centred)</label><input type="checkbox" data-k="hoverAssist"></div>
          <div class="setting"><label>Show FPS</label><input type="checkbox" data-k="showFps"></div>
          <div style="display:flex;justify-content:space-between;margin-top:22px;gap:10px">
            <div style="display:flex;gap:10px"><button class="btn small" data-a="tutorial">Replay tutorial</button><button class="btn small" data-a="reset">Reset progress</button></div>
            <button class="btn primary" data-a="back">Done</button>
          </div>
        </div>
      </div>`);
    el.querySelectorAll('[data-k]').forEach((inp) => {
      const k = inp.dataset.k;
      if (inp.type === 'checkbox') inp.checked = !!s[k]; else inp.value = s[k];
      inp.addEventListener('input', () => {
        s[k] = inp.type === 'checkbox' ? inp.checked : inp.tagName === 'SELECT' ? inp.value : parseFloat(inp.value);
        this.game.applySettings(k);
      });
    });
    el.querySelector('[data-a=back]').addEventListener('click', () => { this.game.save.write(); this.game.toMenu(); });
    el.querySelector('[data-a=tutorial]').addEventListener('click', () => { this.game.save.write(); this.game.startTutorial(); });
    el.querySelector('[data-a=reset]').addEventListener('click', () => { if (confirm('Reset all progress, money and aircraft?')) { this.game.save.reset(); this.toast('Progress reset'); } });
    this.bindSounds(el);
    this.root.appendChild(el);
  }

  showCredits() {
    this.clear();
    const el = $(`
      <div class="screen settings fade-in">
        <div class="settings-box panel">
          <div class="h-title">Rescue Horizon</div><h1>Credits</h1>
          <div class="credits-roll">
            <h3>Game design &amp; development</h3>Rescue Horizon team
            <h3>Engine</h3>three.js / WebGL 2 · custom Gerstner ocean, analytic sky &amp; cloud renderer, AgX filmic tone mapping and cinematic grading
            <h3>3D assets</h3>Procedurally modelled helicopters, vessels, survivors and islands<br>Blender (bpy) asset-generation scripts in <code>/blender</code>
            <h3>Audio</h3>Real-time synthesised rotor, turbine, wind, rain, thunder and radio (Web Audio)
            <h3>Dedicated to</h3>Search and rescue crews everywhere — “so that others may live”.
          </div>
          <div style="text-align:center;margin-top:20px"><button class="btn primary" data-a="back">Back</button></div>
        </div>
      </div>`);
    el.querySelector('[data-a=back]').addEventListener('click', () => this.game.toMenu());
    this.bindSounds(el);
    this.root.appendChild(el);
  }

  // ------------------------------------------------------------------ HUD
  showHUD(mission) {
    this.clear();
    const el = $(`
      <div class="hud">
        <div class="obj panel"><h4>${MISSION_TYPES[mission.type]}</h4><div class="mname">${mission.name}</div><ul></ul><div class="timer"></div></div>
        <div class="compass"><canvas width="880" height="76"></canvas></div><div class="compass-caret"></div>
        <div class="warnings"></div>
        <div class="markers"></div>
        <div class="instruments">
          <div class="gauge panel"><div class="lbl">Airspeed</div><div class="val" data-g="spd">0</div><div class="sub">km/h</div></div>
          <div class="gauge panel"><div class="lbl">Altitude</div><div class="val" data-g="alt">0</div><div class="sub" data-g="agl">AGL 0 m</div></div>
          <div class="gauge panel"><div class="lbl">Vert. speed</div><div class="val" data-g="vs">0</div><div class="sub">m/s</div></div>
          <div class="bars panel">
            <div class="b"><div class="row"><span>ROTOR</span><span data-g="rpmT">0%</span></div><div class="bar"><i data-g="rpm"></i></div></div>
            <div class="b"><div class="row"><span>TORQUE</span><span data-g="trqT">0%</span></div><div class="bar"><i data-g="trq"></i></div></div>
            <div class="b"><div class="row"><span>FUEL</span><span data-g="fuelT">0%</span></div><div class="bar"><i data-g="fuel"></i></div></div>
            <div class="b"><div class="row"><span>AIRFRAME</span><span data-g="dmgT">100%</span></div><div class="bar"><i data-g="dmg"></i></div></div>
            <div class="b"><div class="row"><span data-g="eng">ENGINE OFF</span><span data-g="light">LIGHT OFF</span></div></div>
          </div>
        </div>
        <div class="winch-ui panel"><div class="lbl" style="font-size:9px;letter-spacing:2px;color:var(--muted)">HOIST CABLE</div><div class="bar"><i data-g="cable"></i></div><div class="w-state" data-g="wstate" style="text-align:left"></div></div>
        <div class="radar"><canvas width="440" height="440"></canvas></div>
        <div class="radio panel"></div>
        <div class="tutorial panel" style="display:none"><h4>Flight training</h4><div class="tt"></div><div class="tx"></div><div class="dots"></div><div class="skip">Press <span class="key">ESC</span> for menu · tutorial can be replayed from Settings</div></div>
        <div class="help panel"><h3>Flight controls</h3><table>
          <tr><td><span class="key">I</span></td><td>Start / shut down engines</td></tr>
          <tr><td><span class="key">SPACE</span> / <span class="key">SHIFT</span> <span class="key">C</span></td><td>Collective up / down (climb / descend)</td></tr>
          <tr><td><span class="key">W</span> <span class="key">S</span></td><td>Cyclic forward / back (fly forward / backward)</td></tr>
          <tr><td><span class="key">A</span> <span class="key">D</span></td><td>Pedals: turn left / right</td></tr>
          <tr><td><span class="key">Q</span> <span class="key">E</span></td><td>Cyclic left / right (slide sideways)</td></tr>
          <tr><td><span class="key">L</span></td><td>Searchlight: off → forward search → straight down</td></tr>
          <tr><td><span class="key">F</span> / <span class="key">R</span></td><td>Lower / raise rescue winch (hold)</td></tr>
          <tr><td><span class="key">V</span></td><td>Toggle first-person cockpit / third-person view</td></tr>
          <tr><td><span class="key">B</span></td><td>Hoist camera (look down the cable)</td></tr>
          <tr><td><span class="key">Mouse drag</span> · <span class="key">Wheel</span></td><td>Look around · zoom chase camera</td></tr>
          <tr><td><span class="key">ENTER</span></td><td>Finish mission (when landed at base with enough survivors)</td></tr>
          <tr><td><span class="key">H</span> · <span class="key">ESC</span></td><td>This help · pause menu</td></tr>
          <tr><td>Gamepad</td><td>LS cyclic · RS yaw/collective · A/B winch · X light · Y view · Back engine</td></tr>
        </table></div>
        <div class="view-flash"></div>
        <div class="hint-line">H — controls · V — camera · ESC — pause</div>
      </div>`);
    this.root.appendChild(el);
    this.hud = el;
    this.q = (sel) => el.querySelector(sel);
    this.g = {};
    el.querySelectorAll('[data-g]').forEach((n) => { this.g[n.dataset.g] = n; });
    this.compass = el.querySelector('.compass canvas').getContext('2d');
    this.radar = el.querySelector('.radar canvas').getContext('2d');
    this.game.radio.attach(el.querySelector('.radio'));
    this.markerEls = new Map();
    this.markerBox = el.querySelector('.markers');
    this.warnBox = el.querySelector('.warnings');
    this.lastWarn = '';
    this.hudT = 0;
  }

  flashView(text) {
    if (!this.hud) return;
    const v = this.q('.view-flash');
    v.textContent = text; v.style.opacity = 1;
    clearTimeout(this._vf); this._vf = setTimeout(() => (v.style.opacity = 0), 900);
  }

  toggleHelp() { if (!this.hud) return; const h = this.q('.help'); h.style.display = h.style.display === 'block' ? 'none' : 'block'; }

  updateHUD(dt, world, game) {
    if (!this.hud) return;
    this.hudT -= dt;
    const h = world.heli, r = world.runner, env = world.env;
    const slow = this.hudT <= 0;
    if (slow) this.hudT = 0.1;
    if (slow) {
      const g = this.g;
      g.spd.textContent = Math.round(Math.hypot(h.vel.x, h.vel.z) * 3.6);
      g.alt.textContent = Math.round(h.position.y);
      g.agl.textContent = `AGL ${Math.max(0, Math.round(h.altitudeAGL))} m`;
      g.vs.textContent = (h.vel.y >= 0 ? '+' : '') + h.vel.y.toFixed(1);
      g.rpmT.textContent = Math.round(h.rpm * 100) + '%'; g.rpm.style.width = h.rpm * 100 + '%';
      const trq = Math.min(1.2, h.power / 1.4);
      g.trqT.textContent = Math.round(trq * 100) + '%'; g.trq.style.width = Math.min(100, trq * 100) + '%';
      g.trq.style.background = trq > 1.02 ? 'var(--bad)' : trq > 0.9 ? 'var(--warn)' : 'var(--good)';
      const f = h.fuel / h.fuelMax;
      g.fuelT.textContent = `${Math.round(f * 100)}%${r.refuelling ? ' ▲' : ''}`; g.fuel.style.width = f * 100 + '%';
      g.fuel.style.background = f < 0.12 ? 'var(--bad)' : f < 0.25 ? 'var(--warn)' : 'var(--good)';
      g.dmgT.textContent = Math.round((1 - h.damage) * 100) + '%'; g.dmg.style.width = (1 - h.damage) * 100 + '%';
      g.dmg.style.background = h.damage > 0.5 ? 'var(--bad)' : h.damage > 0.25 ? 'var(--warn)' : 'var(--good)';
      g.eng.textContent = { off: 'ENGINE OFF', starting: 'STARTING…', running: 'ENGINES ON', shutdown: 'SHUTDOWN', flameout: 'FLAMEOUT' }[h.engine];
      g.eng.style.color = h.engine === 'running' ? 'var(--good)' : h.engine === 'flameout' ? 'var(--bad)' : 'var(--warn)';
      g.light.textContent = ['LIGHT OFF', 'LIGHT SEARCH', 'LIGHT HOVER'][h.lightMode];
      // objectives
      const ul = this.q('.obj ul');
      const spotted = r.survivors.filter((s) => s.spotted || !s.active).length;
      const items = [
        [`Locate survivors`, `${spotted}/${r.total}`, spotted >= r.total],
        [`Aboard`, `${h.onboard.length}/${h.capacity}`, false],
        [`Rescued (min ${r.required})`, `${r.delivered}/${r.total}`, r.delivered >= r.required],
      ];
      if (r.lost) items.push(['Lost', `${r.lost}`, false]);
      ul.innerHTML = items.map(([a, b, d]) => `<li class="${d ? 'done' : ''}"><span>${d ? '✓ ' : ''}${a}</span><span>${b}</span></li>`).join('')
        + (r.canFinish ? '<li class="done"><span>Press ENTER to complete</span><span>⏎</span></li>' : '')
        + (r.refuelling ? '<li><span>Refuelling on pad…</span><span></span></li>' : '');
      const tm = this.q('.timer');
      if (r.timeLimit) { const left = r.timeLimit - r.elapsed; tm.textContent = '⏱ ' + fmtTime(left); tm.classList.toggle('low', left < 60); }
      else tm.textContent = fmtTime(r.elapsed) + '  ·  ' + hourStr(env.time);
      // warnings
      const warns = r.warnings();
      const key = warns.map((w) => w[0]).join('|');
      if (key !== this.lastWarn) {
        this.warnBox.innerHTML = warns.map(([t, c]) => `<div class="warn ${c}">${t}</div>`).join('');
        if (warns.some((w) => w[1] === 'r') && !this.lastWarn.includes(warns.find((w) => w[1] === 'r')[0])) game.audio.warning();
        this.lastWarn = key;
      }
      // winch
      const wu = this.q('.winch-ui');
      const showW = h.armDeploy > 0.1;
      wu.style.display = showW ? 'block' : 'none';
      if (showW) {
        g.cable.style.width = (h.winch.length / h.winchMax) * 100 + '%';
        let st = `${h.winch.length.toFixed(1)} m`;
        if (h.winch.load) st += '<br><span style="color:var(--good)">SURVIVOR ON HOOK</span>';
        else if (h.hookInWater) st += '<br><span style="color:var(--cyan)">HOOK IN WATER</span>';
        else if (h.armDeploy < 0.9) st += '<br>ARM DEPLOYING';
        wu.querySelector('.w-state').innerHTML = st;
      }
      // tutorial
      const tut = world.tutorial;
      const tp = this.q('.tutorial');
      if (tut) {
        tp.style.display = 'block';
        tp.querySelector('.tt').textContent = `${tut.i + 1}. ${tut.step.title}`;
        tp.querySelector('.tx').innerHTML = tut.step.text;
        tp.querySelector('.dots').innerHTML = tut.steps.map((_, i) => `<i class="${i <= tut.i ? 'on' : ''}"></i>`).join('');
      } else tp.style.display = 'none';
    }
    this.drawCompass(h, r, world);
    this.drawRadar(h, r, world);
    this.updateMarkers(world);
  }

  drawCompass(h, r, world) {
    const g = this.compass, W = 880, H = 76;
    g.clearRect(0, 0, W, H);
    const hd = h.heading;
    const pxPerDeg = 6;
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.fillStyle = 'rgba(255,255,255,0.85)';
    g.font = 'bold 22px sans-serif'; g.textAlign = 'center';
    for (let d = Math.floor(hd - 80); d <= hd + 80; d++) {
      if (d % 5) continue;
      const x = W / 2 + (d - hd) * pxPerDeg;
      const dd = ((d % 360) + 360) % 360;
      g.lineWidth = dd % 15 === 0 ? 2 : 1;
      g.beginPath(); g.moveTo(x, H); g.lineTo(x, dd % 15 === 0 ? H - 22 : H - 12); g.stroke();
      if (dd % 45 === 0) g.fillText({ 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[dd], x, 26);
      else if (dd % 15 === 0) { g.font = '16px sans-serif'; g.fillText(String(dd), x, 26); g.font = 'bold 22px sans-serif'; }
    }
    const mark = (pos, color) => {
      const b = (THREE.MathUtils.radToDeg(Math.atan2(pos.x - h.position.x, -(pos.z - h.position.z))) + 360) % 360;
      let d = b - hd; while (d > 180) d -= 360; while (d < -180) d += 360;
      const x = W / 2 + Math.max(-75, Math.min(75, d)) * pxPerDeg;
      g.fillStyle = color; g.beginPath(); g.moveTo(x, H - 4); g.lineTo(x - 9, H - 20); g.lineTo(x + 9, H - 20); g.fill();
    };
    mark(world.base.padPos, '#5fd39a');
    if (r.awaitingCount() > 0) mark(r.zoneMarker, '#7fd3ff');
  }

  drawRadar(h, r, world) {
    const g = this.radar, W = 440, C = W / 2;
    const range = h.altitudeAGL > 300 ? 6000 : 2500;
    const S = (C - 14) / range;
    g.clearRect(0, 0, W, W);
    g.save(); g.translate(C, C);
    g.rotate(h.yaw + Math.PI); // heading up
    // rings
    g.strokeStyle = 'rgba(127,211,255,0.18)'; g.lineWidth = 2;
    for (let i = 1; i <= 4; i++) { g.beginPath(); g.arc(0, 0, (C - 14) * i / 4, 0, Math.PI * 2); g.stroke(); }
    const P = (x, z) => [(x - h.position.x) * S, (z - h.position.z) * S];
    // islands
    for (const isl of world.terrain.islands) {
      const [x, y] = P(isl.x, isl.z);
      g.fillStyle = 'rgba(110,140,90,0.55)'; g.beginPath(); g.arc(x, y, Math.max(3, isl.radius * S * 0.85), 0, Math.PI * 2); g.fill();
    }
    // mainland hint
    g.fillStyle = 'rgba(90,110,80,0.35)';
    for (let x = h.position.x - range; x <= h.position.x + range; x += range / 12) {
      const [px, py] = P(x, -6800);
      g.fillRect(px - 20, py - 400, 40, 400);
    }
    // zone
    if (r.awaitingCount() > 0) {
      const [zx, zy] = P(r.zoneMarker.x, r.zoneMarker.z);
      g.strokeStyle = 'rgba(127,211,255,0.8)'; g.setLineDash([8, 6]); g.beginPath(); g.arc(zx, zy, Math.max(8, r.zoneRadius * S), 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
    }
    // base
    const [bx, by] = P(world.base.padPos.x, world.base.padPos.z);
    g.fillStyle = '#5fd39a'; g.fillRect(bx - 7, by - 7, 14, 14);
    // vessels
    for (const v of r.vessels) { const [x, y] = P(v.group.position.x, v.group.position.z); g.fillStyle = '#c9d3db'; g.fillRect(x - 4, y - 4, 8, 8); }
    // survivors
    for (const s of r.survivors) {
      if (!s.spotted || !s.awaiting) continue;
      const [x, y] = P(s.pos.x, s.pos.z);
      g.fillStyle = '#ffb35c'; g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill();
    }
    // tornado
    const tor = world.weather.tornado;
    if (tor.active) { const [x, y] = P(tor.pos.x, tor.pos.z); g.strokeStyle = '#ff5a4f'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, Math.max(8, tor.radius * 2 * S), 0, Math.PI * 2); g.stroke(); }
    // wind arrow
    g.restore();
    g.save(); g.translate(C, C);
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -12); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.fill();
    g.restore();
    g.save(); g.translate(W - 46, 46);
    g.rotate(world.env.windDir - h.yaw);
    g.strokeStyle = '#7fd3ff'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, -20); g.lineTo(0, 20); g.moveTo(-8, 10); g.lineTo(0, 20); g.lineTo(8, 10); g.stroke();
    g.restore();
    g.fillStyle = '#7fd3ff'; g.font = 'bold 18px sans-serif'; g.textAlign = 'center';
    g.fillText(`${Math.round(world.env.windSpeed * 1.94)} kt`, W - 46, 92);
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = '16px sans-serif';
    g.fillText(`${(range / 1000).toFixed(1)} km`, C, W - 12);
  }

  updateMarkers(world) {
    const cam = world.engine.camera, r = world.runner, h = world.heli;
    const list = [];
    list.push({ key: 'base', pos: world.base.padPos, label: 'BASE', cls: 'base', always: h.onboard.length > 0 || r.awaitingCount() === 0 || h.fuel / h.fuelMax < 0.3 });
    if (r.awaitingCount() > 0 && !r.survivors.some((s) => s.spotted && s.awaiting)) list.push({ key: 'zone', pos: r.zoneMarker, label: 'SEARCH AREA', cls: 'zone', always: true });
    for (const s of r.survivors) if (s.spotted && s.awaiting) list.push({ key: 's' + s.id, pos: s.pos, label: 'SURVIVOR', cls: 'surv', always: true, up: 2.2 });
    if (world.tutorial) for (const m of world.tutorial.markers()) list.push({ key: 'tw', ...m, always: true });
    const W = window.innerWidth, H = window.innerHeight;
    const seen = new Set();
    for (const m of list) {
      if (!m.always) continue;
      seen.add(m.key);
      let el = this.markerEls.get(m.key);
      if (!el) { el = $(`<div class="marker ${m.cls}"><div class="ic"></div><span></span></div>`); this.markerBox.appendChild(el); this.markerEls.set(m.key, el); }
      this.vec.copy(m.pos); this.vec.y += m.up || 0;
      const d = h.position.distanceTo(this.vec);
      this.vec.project(cam);
      let x = (this.vec.x * 0.5 + 0.5) * W, y = (-this.vec.y * 0.5 + 0.5) * H;
      const behind = this.vec.z > 1;
      const edge = behind || x < 30 || x > W - 30 || y < 30 || y > H - 30;
      if (behind) { x = W - x; y = H - 40; }
      x = Math.max(30, Math.min(W - 30, x)); y = Math.max(70, Math.min(H - 30, y));
      el.style.left = x + 'px'; el.style.top = y + 'px';
      el.classList.toggle('edge', edge);
      el.querySelector('span').textContent = `${m.label} ${d > 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m'}`;
    }
    for (const [k, el] of this.markerEls) if (!seen.has(k)) { el.remove(); this.markerEls.delete(k); }
  }

  // ------------------------------------------------------------------ pause & results
  showPause() {
    const el = $(`
      <div class="screen overlay-center fade-in" data-overlay>
        <div class="result-box panel">
          <div class="h-title">Paused</div><h1>Mission paused</h1>
          <div class="actions" style="margin-top:22px">
            <button class="btn primary" data-a="resume">Resume</button>
            <button class="btn" data-a="restart">Restart mission</button>
            <button class="btn" data-a="settings">Controls</button>
            <button class="btn" data-a="abort">Abort to menu</button>
          </div>
        </div>
      </div>`);
    el.querySelector('[data-a=resume]').addEventListener('click', () => this.game.resume());
    el.querySelector('[data-a=restart]').addEventListener('click', () => this.game.restart());
    el.querySelector('[data-a=settings]').addEventListener('click', () => { this.game.resume(); this.toggleHelp(); });
    el.querySelector('[data-a=abort]').addEventListener('click', () => this.game.abort());
    this.bindSounds(el);
    this.root.appendChild(el);
    this.pauseEl = el;
  }
  hidePause() { this.pauseEl?.remove(); this.pauseEl = null; }

  showResult(res, mission, extra) {
    const el = $(`
      <div class="screen overlay-center fade-in" data-overlay>
        <div class="result-box panel">
          <div class="h-title">${mission.name}</div>
          <h1 class="${res.success ? 'success' : 'fail'}">${res.success ? 'MISSION COMPLETE' : 'MISSION FAILED'}</h1>
          ${res.success ? `<div class="big-stars">${stars(res.stars)}</div>` : `<p style="color:#c3cdd6">${res.reason}</p>`}
          ${res.success ? `<table>
            <tr><td>Survivors rescued</td><td>${res.delivered} / ${res.total}</td></tr>
            <tr><td>Mission time</td><td>${fmtTime(res.time)}</td></tr>
            <tr><td>Mission reward</td><td>${fmtMoney(res.rewards.base)}</td></tr>
            <tr><td>Survivor bonus</td><td>${fmtMoney(res.rewards.per)}</td></tr>
            <tr><td>Time bonus</td><td>${fmtMoney(res.rewards.timeBonus)}</td></tr>
            <tr><td>Airframe care bonus</td><td>${fmtMoney(res.rewards.careBonus)}</td></tr>
            <tr><td><b>Total earned</b></td><td class="money">${fmtMoney(res.rewards.total)}</td></tr>
          </table>` : '<div style="height:16px"></div>'}
          ${extra || ''}
          <div class="actions">
            <button class="btn" data-a="restart">${res.success ? 'Fly again' : 'Retry'}</button>
            ${res.success && mission.id !== 'tutorial' && mission.id !== 'quick' ? '<button class="btn primary" data-a="next">Next mission</button>' : ''}
            <button class="btn ${res.success ? '' : 'primary'}" data-a="menu">Mission select</button>
          </div>
        </div>
      </div>`);
    el.querySelector('[data-a=restart]').addEventListener('click', () => this.game.restart());
    el.querySelector('[data-a=menu]').addEventListener('click', () => this.game.abort(true));
    el.querySelector('[data-a=next]')?.addEventListener('click', () => this.game.nextMission());
    this.bindSounds(el);
    this.root.appendChild(el);
  }
}
