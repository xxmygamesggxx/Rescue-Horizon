const KEY = 'rescue-horizon-save-v1';

const DEFAULTS = {
  money: 5000,
  owned: ['petrel'],
  selected: 'petrel',
  completed: {}, // missionId -> stars
  tutorialDone: false,
  totalRescued: 0,
  missionsFlown: 0,
  flightTime: 0,
  settings: {
    quality: 'high',
    resolutionScale: 1,
    bloom: true,
    shadows: true,
    master: 0.8,
    music: 0.5,
    sfx: 0.9,
    voice: true,
    sensitivity: 1,
    invertY: false,
    hoverAssist: true,
    showFps: false,
  },
};

export const RANKS = [
  { name: 'Cadet', at: 0 },
  { name: 'Rescue Pilot', at: 5 },
  { name: 'Senior Pilot', at: 15 },
  { name: 'Flight Captain', at: 30 },
  { name: 'Rescue Commander', at: 55 },
  { name: 'Legend of the Horizon', at: 90 },
];

export class Save {
  constructor() {
    this.data = structuredClone(DEFAULTS);
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        this.data = { ...this.data, ...parsed, settings: { ...DEFAULTS.settings, ...(parsed.settings || {}) } };
      }
    } catch (e) { console.warn('Save load failed', e); }
    if (!this.data.owned.includes('petrel')) this.data.owned.push('petrel');
  }

  get settings() { return this.data.settings; }

  write() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { console.warn('Save failed', e); }
  }

  reset() {
    const settings = this.data.settings;
    this.data = structuredClone(DEFAULTS);
    this.data.settings = settings;
    this.write();
  }

  rank() {
    let r = RANKS[0], idx = 0;
    RANKS.forEach((k, i) => { if (this.data.totalRescued >= k.at) { r = k; idx = i; } });
    return { ...r, index: idx, next: RANKS[idx + 1] || null };
  }

  owns(id) { return this.data.owned.includes(id); }
}
