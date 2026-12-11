/**
 * Helicopter catalogue. Performance figures drive the flight model directly:
 *  maxSpeed (km/h), ceiling (m), handling (0-10), fuel (kg), burn (kg/min at full power),
 *  capacity (survivors), winch (m/s), weather (0-10 resistance to wind / turbulence).
 */
export const HELICOPTERS = [
  {
    id: 'petrel', name: 'LR-1 Petrel', cls: 'Light Rescue', price: 0, rank: 0,
    desc: 'Nimble twin-engine light helicopter. Forgiving handling and a quick winch make it ideal for training and close-in rescues, but it struggles in heavy weather.',
    body: 'light', scale: 1.0, blades: 4, tailBlades: 2, mass: 2900,
    stats: { maxSpeed: 250, ceiling: 3000, handling: 9, fuel: 420, burn: 22, capacity: 3, winch: 2.2, weather: 3 },
    livery: {
      base: '#ece9e3', belly: '#d75a24', nose: '#17191b', noseZ: 2.55, tail: null,
      stripes: [{ z0: -2.2, z1: 2.6, v0: 0.28, v1: 0.33, color: '#d75a24' }],
      band: { z0: -6.2, z1: -3.2, color: '#d75a24' },
      text: { str: 'RESCUE', z: -1.0, color: '#d75a24', height: 0.28, v: 0.305, size: 110 },
      reg: 'RH-101', regZ: -4.7, regColor: '#f2f2f2',
      panelZ: [-6.2, -3.2, -1.9, -0.4, 0.7, 1.8],
      finColor: '#d75a24',
    },
  },
  {
    id: 'guardian', name: 'HR-60 Guardian', cls: 'Medium Rescue', price: 25000, rank: 0,
    desc: 'The workhorse of Horizon Rescue. Twin turboshafts, a searchlight turret and a 75 m hoist. Balanced speed, range and storm handling with room for eight survivors.',
    body: 'medium', scale: 1.0, blades: 4, tailBlades: 4, mass: 7600,
    stats: { maxSpeed: 295, ceiling: 4500, handling: 7, fuel: 980, burn: 42, capacity: 8, winch: 2.8, weather: 6 },
    livery: {
      base: '#c9501f', belly: '#cfd3d5', nose: '#141618', noseZ: 4.55,
      band: { z0: -4.9, z1: -2.75, color: '#e7e8e5', edge: '#141618' },
      text: { str: 'RESCUE', z: -3.82, color: '#121314', height: 0.5, v: 0.25, size: 120, stretch: 0.62 },
      emblem: { z: -2.2, v: 0.26, r: 0.24, color: '#1f3b6a' },
      reg: 'RH-6012', regZ: -7.2, regColor: '#f0f0ee',
      panelZ: [-8.4, -6.4, -4.9, -2.75, -1.6, 0.6, 1.7, 2.7, 3.5],
    },
  },
  {
    id: 'albatross', name: 'LR-92 Albatross', cls: 'Long-Range Rescue', price: 60000, rank: 2,
    desc: 'Long-range variant with external auxiliary tanks and an in-flight refuelling probe. Huge endurance for far offshore searches and multi-survivor evacuations.',
    body: 'medium', scale: 1.06, blades: 4, tailBlades: 4, mass: 8400, extras: { tanks: true, probe: true },
    stats: { maxSpeed: 305, ceiling: 5000, handling: 6, fuel: 2300, burn: 48, capacity: 10, winch: 2.9, weather: 7 },
    livery: {
      base: '#c8ccd0', belly: '#a9aeb3', nose: '#16181a', noseZ: 4.55,
      band: { z0: -5.2, z1: -2.6, color: '#d4561f' },
      stripes: [{ z0: -2.6, z1: 4.4, v0: 0.33, v1: 0.36, color: '#d4561f' }],
      text: { str: 'SEARCH & RESCUE', z: -3.9, color: '#f4f4f2', height: 0.34, v: 0.25, size: 90, stretch: 0.36 },
      emblem: { z: -2.0, v: 0.26, r: 0.24, color: '#c4471c' },
      reg: 'RH-9204', regZ: -7.2,
      panelZ: [-8.4, -6.4, -5.2, -2.6, -1.6, 0.6, 1.7, 2.7, 3.5],
      finColor: '#d4561f',
    },
  },
  {
    id: 'atlas', name: 'HX-90 Atlas', cls: 'Heavy Rescue', price: 90000, rank: 3,
    desc: 'Heavy-lift five-blade transport converted for mass evacuation. Carries sixteen survivors and shrugs off gusts, at the cost of agility and fuel burn.',
    body: 'medium', scale: 1.32, blades: 5, tailBlades: 4, mass: 15500, extras: { sponsons: true },
    stats: { maxSpeed: 275, ceiling: 4200, handling: 4.5, fuel: 2600, burn: 85, capacity: 16, winch: 3.2, weather: 8.5 },
    livery: {
      base: '#a8231f', belly: '#d8d9d6', nose: '#151618', noseZ: 4.55,
      band: { z0: -5.0, z1: -2.6, color: '#ecece8' },
      text: { str: 'RESCUE', z: -3.8, color: '#a8231f', height: 0.5, v: 0.25, size: 120, stretch: 0.6 },
      emblem: { z: -2.0, v: 0.27, r: 0.24, color: '#a8231f' },
      reg: 'RH-9001', regZ: -7.2, regColor: '#f0f0ee',
      panelZ: [-8.4, -6.4, -5.0, -2.6, -1.6, 0.6, 1.7, 2.7, 3.5],
    },
  },
  {
    id: 'tempest', name: 'SX-7 Tempest', cls: 'Storm Rescue', price: 140000, rank: 4,
    desc: 'Purpose-built storm rescue platform: five-blade rotor, ruggedised airframe, wire cutters and gust-alleviation flight control. Built to fly when nothing else can.',
    body: 'medium', scale: 1.08, blades: 5, tailBlades: 4, mass: 9200, extras: { wireCutters: true, sponsons: true },
    stats: { maxSpeed: 320, ceiling: 5500, handling: 7.5, fuel: 1500, burn: 50, capacity: 9, winch: 3.6, weather: 10 },
    livery: {
      base: '#2d3237', belly: '#24282c', nose: '#111315', noseZ: 4.55,
      band: { z0: -5.0, z1: -2.6, color: '#f0a020' },
      stripes: [{ z0: -2.6, z1: 4.4, v0: 0.3, v1: 0.335, color: '#f0a020' }],
      text: { str: 'STORM RESCUE', z: -3.8, color: '#141618', height: 0.36, v: 0.25, size: 90, stretch: 0.45 },
      emblem: { z: -2.0, v: 0.25, r: 0.24, color: '#f0a020' },
      reg: 'RH-7007', regZ: -7.2, regColor: '#f0a020',
      panelZ: [-8.4, -6.4, -5.0, -2.6, -1.6, 0.6, 1.7, 2.7, 3.5],
      finColor: '#f0a020', tail: '#f0a020', tailZ: -9.0,
    },
  },
];

export const heliById = (id) => HELICOPTERS.find((h) => h.id === id) || HELICOPTERS[0];

/** Normalised stat bars for the hangar UI. */
export const STAT_DEFS = [
  { key: 'maxSpeed', label: 'Max speed', unit: 'km/h', max: 330 },
  { key: 'ceiling', label: 'Max altitude', unit: 'm', max: 6000 },
  { key: 'handling', label: 'Handling', unit: '/10', max: 10 },
  { key: 'fuel', label: 'Fuel capacity', unit: 'kg', max: 2600 },
  { key: 'capacity', label: 'Rescue capacity', unit: 'pax', max: 16 },
  { key: 'winch', label: 'Winch speed', unit: 'm/s', max: 4 },
  { key: 'weather', label: 'Weather resistance', unit: '/10', max: 10 },
];
