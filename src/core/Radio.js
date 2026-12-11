/** Radio communications: queued messages with squelch, subtitles and optional synthesized voice. */
export class Radio {
  constructor(audio, settings) {
    this.audio = audio;
    this.settings = settings;
    this.queue = [];
    this.current = null;
    this.timer = 0;
    this.el = null;
    this.voices = [];
    if (window.speechSynthesis) {
      const load = () => { this.voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en')); };
      load();
      speechSynthesis.onvoiceschanged = load;
    }
  }

  attach(el) { this.el = el; }

  say(from, text, opts = {}) {
    if (opts.priority) this.queue.unshift({ from, text, ...opts });
    else this.queue.push({ from, text, ...opts });
    if (this.queue.length > 6) this.queue.splice(1, this.queue.length - 6);
  }

  clear() {
    this.queue = []; this.current = null; this.timer = 0;
    if (window.speechSynthesis) speechSynthesis.cancel();
    if (this.el) this.el.style.display = 'none';
  }

  speak(msg) {
    if (!this.settings.voice || !window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(msg.text);
      const pilot = msg.from === 'PILOT' || msg.from === 'CREW';
      const v = this.voices.length ? this.voices[(pilot ? 1 : 0) % this.voices.length] : null;
      if (v) u.voice = v;
      u.rate = 1.08; u.pitch = pilot ? 1.0 : 0.85; u.volume = Math.min(1, this.settings.master * 1.1);
      speechSynthesis.speak(u);
    } catch (e) { /* speech is optional */ }
  }

  update(dt) {
    if (this.current) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.current = null;
        if (this.el) this.el.style.display = 'none';
        this.audio.squelch();
      }
      return;
    }
    if (this.queue.length) {
      const msg = this.queue.shift();
      this.current = msg;
      this.timer = Math.max(2.8, msg.text.length * 0.062);
      this.audio.squelch();
      if (this.el) {
        this.el.innerHTML = `<span class="from">${msg.from}</span>${msg.text}`;
        this.el.style.display = 'block';
      }
      this.speak(msg);
    }
  }
}
