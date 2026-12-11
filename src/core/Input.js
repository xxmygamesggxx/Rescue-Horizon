/** Keyboard + mouse + gamepad input with edge detection. */
export class Input {
  constructor(canvas) {
    this.down = new Set();
    this.pressed = new Set();
    this.mouse = { dx: 0, dy: 0, wheel: 0, buttons: 0 };
    this.canvas = canvas;
    this.gamepad = null;

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());
    canvas.addEventListener('mousedown', (e) => { this.mouse.buttons |= 1 << e.button; });
    window.addEventListener('mouseup', (e) => { this.mouse.buttons &= ~(1 << e.button); });
    window.addEventListener('mousemove', (e) => {
      if (this.mouse.buttons || document.pointerLockElement === canvas) {
        this.mouse.dx += e.movementX; this.mouse.dy += e.movementY;
      }
    });
    canvas.addEventListener('wheel', (e) => { this.mouse.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  key(code) { return this.down.has(code); }
  hit(code) { return this.pressed.has(code); }
  any(...codes) { return codes.some((c) => this.down.has(c)); }
  anyHit(...codes) { return codes.some((c) => this.pressed.has(c)); }

  axis(neg, pos) { return (this.any(...pos) ? 1 : 0) - (this.any(...neg) ? 1 : 0); }

  pollGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    this.gamepad = null;
    for (const p of pads) if (p && p.connected) { this.gamepad = p; break; }
  }

  padAxis(i) {
    if (!this.gamepad) return 0;
    const v = this.gamepad.axes[i] || 0;
    return Math.abs(v) < 0.12 ? 0 : v;
  }
  padButton(i) { return !!(this.gamepad && this.gamepad.buttons[i] && this.gamepad.buttons[i].pressed); }

  endFrame() {
    this.pressed.clear();
    this.mouse.dx = 0; this.mouse.dy = 0; this.mouse.wheel = 0;
  }
}
