/**
 * Interactive first-flight tutorial. Each step shows instructions and advances when the
 * pilot actually performs the action in the simulation.
 */
export class Tutorial {
  constructor(world, runner, heli) {
    this.world = world; this.runner = runner; this.heli = heli;
    this.i = 0; this.t = 0; this.done = false;
    const pad = world.base.padPos;
    const k = (c) => `<span class="key">${c}</span>`;
    this.steps = [
      { title: 'Engine start', text: `Welcome aboard, pilot. First, bring the turbines online. Press ${k('I')} to start the engines and wait for the rotor to reach 100%.`,
        radio: 'Let\'s get her started. Press I for ignition and watch the rotor speed.',
        check: (h) => h.rpm > 0.98 },
      { title: 'Lift off', text: `Hold ${k('SPACE')} to raise the collective and climb. Climb to <b>40 m</b> above the pad.`,
        radio: 'Rotor is green. Pull collective, Space bar, and climb to forty metres.',
        check: (h) => h.position.y - pad.y > 38 },
      { title: 'Descend', text: `Hold ${k('SHIFT')} (or ${k('C')}) to lower the collective. Descend to <b>25 m</b>. Release both keys to hold altitude.`,
        radio: 'Nice. Now lower the collective with Shift and settle at twenty-five metres.',
        check: (h) => h.position.y - pad.y < 27 && h.position.y - pad.y > 12 },
      { title: 'Turning', text: `Use ${k('A')} and ${k('D')} (tail rotor pedals) to turn on the spot. Turn to face the green <b>WAYPOINT</b> marker.`,
        radio: 'Use the pedals, A and D, to turn and face the waypoint.',
        check: (h) => this.facingWaypoint(h) },
      { title: 'Forward flight', text: `Push ${k('W')} to tilt the nose down and fly forward, ${k('S')} to slow down or fly backwards. ${k('Q')} / ${k('E')} slide sideways. Fly to the waypoint.`,
        radio: 'Nose down with W and fly to the waypoint. S brings you back to a hover.',
        check: (h) => h.position.distanceTo(this.waypoint) < 70 },
      { title: 'Searchlight', text: `Night is falling and survivors are hard to see. Press ${k('L')} to switch on the searchlight. Press it again to point it straight down for hovering.`,
        radio: 'It\'s getting dark. Searchlight on, L key.',
        check: (h) => h.lightMode > 0 },
      { title: 'Locate the survivor', text: 'A swimmer was reported nearby. Fly low and sweep the water with your light. Look for the <b>green dye marker</b> and flashing strobe. Survivors appear on your radar once spotted.',
        radio: 'Swimmer reported east of your position. Sweep the area.',
        check: () => this.runner.survivors.some((s) => s.spotted) },
      { title: 'Lower the winch', text: `Fly over the survivor and hover low (under 30 m). Hold ${k('F')} to deploy the hoist arm and lower the cable. Hold your hover steady — the hook will swing!`,
        radio: 'Come to a steady hover over the swimmer. Hold F to lower the hook.',
        check: (h) => !!h.winch.load || h.onboard.length > 0 },
      { title: 'Raise the winch', text: `Survivor hooked! Hold ${k('R')} to winch them up into the cabin. Keep your speed low while they are on the cable.`,
        radio: 'Survivor on the hook. Hold R to bring them up.',
        check: (h) => h.onboard.length > 0 },
      { title: 'Return to base', text: `Fly back to <b>Horizon Station</b> and land gently on the helipad (the orange <b>BASE</b> marker). Descend slowly with ${k('SHIFT')} for a soft touchdown.`,
        radio: 'Survivor secure in the cabin. Return to base and land on the pad.',
        check: () => this.runner.delivered > 0 },
      { title: 'Rescue complete', text: `Outstanding flying! The survivor is with the medics. You can switch between cockpit and chase cameras anytime with ${k('V')}, and press ${k('H')} for all controls.`,
        radio: 'Great job, Rescue One. Welcome to the team.', check: () => false, final: true },
    ];
    // waypoint 350 m toward the swimmer
    const z = runner.zone.clone();
    const dir = z.clone().sub(pad); dir.y = 0; dir.normalize();
    this.waypoint = pad.clone().addScaledVector(dir, 380); this.waypoint.y = pad.y + 25;
    this.enter();
  }

  facingWaypoint(h) {
    const to = this.waypoint.clone().sub(h.position); to.y = 0; to.normalize();
    const f = h.forward();
    return f.dot(to) > 0.94;
  }

  get step() { return this.steps[this.i]; }

  enter() {
    this.t = 0;
    const s = this.step;
    this.world.radio.say('INSTRUCTOR', s.radio);
    this.world.audio?.caution();
  }

  update(dt) {
    if (this.done) return;
    this.t += dt;
    const s = this.step;
    if (s.final) {
      if (this.t > 6) { this.done = true; this.runner.complete(); }
      return;
    }
    if (this.t > 1.0 && s.check(this.heli)) {
      this.i++;
      this.enter();
    }
  }

  markers() {
    return this.i >= 3 && this.i <= 4 ? [{ pos: this.waypoint, label: 'WAYPOINT', cls: 'base' }] : [];
  }
}
