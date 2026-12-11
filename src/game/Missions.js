import { mulberry32 } from '../core/Noise.js';

export const MISSION_TYPES = {
  ocean: 'Ocean Rescue',
  island: 'Island Rescue',
  storm: 'Storm Rescue',
  tornado: 'Tornado Rescue',
  emergency: 'Emergency Rescue',
  training: 'Training',
};

/**
 * Campaign missions. Positions are given as bearing (degrees, 0 = north/-Z, clockwise) and
 * distance from Horizon Station. Each `setup` entry spawns a situation.
 */
export const CAMPAIGN = [
  {
    id: 'm01', name: 'Man Overboard', type: 'ocean', tier: 1, time: 10.5, weather: 'clear', windDir: 40,
    desc: 'A deckhand has fallen from a ferry two kilometres south-east of the station. Locate the swimmer and winch them aboard.',
    brief: 'Rescue One, Horizon Control. Person in the water, south-east of the station. Ferry reports a crew member overboard with a life vest. Locate and recover.',
    zone: { bearing: 135, dist: 2000 },
    setup: [{ kind: 'water', count: 1, spread: 10 }],
    reward: 2500, perSurvivor: 500,
  },
  {
    id: 'm02', name: 'Drifting Debris', type: 'ocean', tier: 1, time: 15.5, weather: 'scattered', windDir: 210,
    desc: 'A fishing vessel broke up overnight. Three survivors are clinging to floating wreckage west of the station.',
    brief: 'Rescue One, three survivors on floating debris west of the station. Seas are moderate. Bring them home.',
    zone: { bearing: 260, dist: 2600 },
    setup: [{ kind: 'vessel', vessel: 'debris', survivors: 2 }, { kind: 'water', count: 1, spread: 30 }],
    reward: 3500, perSurvivor: 600,
  },
  {
    id: 'm03', name: 'Castaways', type: 'island', tier: 2, time: 12.0, weather: 'clear', windDir: 120,
    desc: 'Kayakers are stranded on a small island after their boats were swept away. Land on the beach or winch them out.',
    brief: 'Horizon Control. Three kayakers stranded on an islet to the north-east. You may land on the beach if the sand is firm. Over.',
    zone: { bearing: 55, dist: 3200 },
    setup: [{ kind: 'island', island: 'beach', radius: 120, height: 22, survivors: 3, where: 'beach' }],
    reward: 4200, perSurvivor: 600,
  },
  {
    id: 'm04', name: 'Sunset Sailboat', type: 'ocean', tier: 2, time: 18.6, weather: 'scattered', windDir: 300,
    desc: 'A dismasted sailboat is taking on water as the sun sets. Two sailors aboard and one in the water.',
    brief: 'Rescue One, Mayday relay: sailing yacht Wanderer, dismasted and taking on water. Two aboard, one in the water. Sun is going down, expedite.',
    zone: { bearing: 200, dist: 3400 },
    setup: [{ kind: 'vessel', vessel: 'sailboat', survivors: 2, sinking: 0.0015, heel: 0.25 }, { kind: 'water', count: 1, spread: 25 }],
    timeLimit: 600, reward: 5200, perSurvivor: 700,
  },
  {
    id: 'm05', name: 'Cliffhanger', type: 'island', tier: 2, time: 13.0, weather: 'overcast', windDir: 90,
    desc: 'Two climbers are trapped on a sea-cliff ledge. Gusty winds over the cliff top demand a precise hover.',
    brief: 'Horizon Control. Two climbers trapped on a cliff ledge, south. Expect turbulence over the cliff edge. Hoist recovery only.',
    zone: { bearing: 170, dist: 4200 },
    setup: [{ kind: 'island', island: 'cliff', radius: 150, height: 75, survivors: 2, where: 'cliff' }],
    reward: 6000, perSurvivor: 800,
  },
  {
    id: 'm06', name: 'Night Watch', type: 'ocean', tier: 3, time: 22.5, weather: 'scattered', windDir: 30,
    desc: 'A life raft was spotted by a passing airliner. Search the dark sea with your spotlight; survivors carry strobes.',
    brief: 'Rescue One, night search. An airliner reported a flashing strobe in the water roughly four kilometres east. Use your searchlight. Good luck.',
    zone: { bearing: 95, dist: 4000, uncertainty: 500 },
    setup: [{ kind: 'vessel', vessel: 'raft', survivors: 4 }],
    reward: 7500, perSurvivor: 800,
  },
  {
    id: 'm07', name: 'Sinking Trawler', type: 'emergency', tier: 3, time: 16.8, weather: 'rain', windDir: 250,
    desc: 'A trawler is on fire and sinking fast. Four crew on deck, one already in the water. The boat will be gone in minutes.',
    brief: 'Mayday, mayday! Trawler Northern Star, fire in the engine room, we are sinking! Five souls, one man overboard! Horizon Control: Rescue One, you are cleared direct.',
    zone: { bearing: 300, dist: 3600 },
    setup: [{ kind: 'vessel', vessel: 'trawler', survivors: 4, sinking: 0.0024, fire: true, heel: 0.15, trim: -0.06 }, { kind: 'water', count: 1, spread: 30 }],
    timeLimit: 540, reward: 9000, perSurvivor: 900,
  },
  {
    id: 'm08', name: 'Gale Warning', type: 'storm', tier: 3, time: 14.0, weather: 'storm', windDir: 160,
    desc: 'A yacht capsized in a gale. Three survivors in heavy seas. Fight the crosswind, watch the swell and your fuel.',
    brief: 'Rescue One, gale warning in force. Capsized yacht south-west, three in the water. Winds forty knots gusting fifty. Watch your fuel.',
    zone: { bearing: 225, dist: 4600 },
    setup: [{ kind: 'vessel', vessel: 'yacht', survivors: 0, capsized: true }, { kind: 'water', count: 3, spread: 60 }],
    fuel: 0.8, reward: 11000, perSurvivor: 1000,
  },
  {
    id: 'm09', name: 'Storm Island', type: 'storm', tier: 4, time: 17.5, weather: 'storm', windDir: 70,
    desc: 'Campers are trapped on a rocky islet as the storm surge rises. Lightning and poor visibility over the rocks.',
    brief: 'Horizon Control. Storm surge is flooding the camp on Gull Rock. Four campers need immediate evacuation. Visibility under one kilometre.',
    zone: { bearing: 20, dist: 3800 },
    setup: [{ kind: 'island', island: 'rocky', radius: 110, height: 28, survivors: 4, where: 'beach' }],
    timeLimit: 720, reward: 13000, perSurvivor: 1100,
  },
  {
    id: 'm10', name: 'Capsized', type: 'emergency', tier: 4, time: 21.0, weather: 'rain', windDir: 200,
    desc: 'A cargo ship has listed heavily at night. Crew are gathered on the bridge wing and many are in the water. Multiple trips may be required.',
    brief: 'Mayday from MV Atlantic Pioneer: cargo shifted, listing forty degrees, crew abandoning ship! Rescue One, you are first on scene. Get as many as you can.',
    zone: { bearing: 140, dist: 5400 },
    setup: [{ kind: 'vessel', vessel: 'cargo', survivors: 4, heel: 0.55, sinking: 0.0009 }, { kind: 'water', count: 4, spread: 80 }],
    required: 6, timeLimit: 1200, reward: 18000, perSurvivor: 1200,
  },
  {
    id: 'm11', name: 'Eye of the Storm', type: 'tornado', tier: 5, time: 15.5, weather: 'tornado', windDir: 120,
    desc: 'A waterspout tornado is tracking toward a fishing island. Evacuate the beach and pull survivors from the water before it arrives.',
    brief: 'Horizon Control, tornado warning! A large waterspout is moving toward Palm Key. Survivors on the beach and in the water. Keep clear of the funnel!',
    zone: { bearing: 75, dist: 5200 },
    setup: [
      { kind: 'island', island: 'beach', radius: 140, height: 18, survivors: 3, where: 'beach' },
      { kind: 'water', count: 2, spread: 120, offset: [220, 60] },
      { kind: 'tornado', offset: [-900, -500], vel: [3.4, 1.8] },
    ],
    timeLimit: 900, reward: 22000, perSurvivor: 1500,
  },
  {
    id: 'm12', name: 'Perfect Storm', type: 'tornado', tier: 5, time: 23.0, weather: 'tornado', windDir: 260,
    desc: 'The worst storm in a decade. A sinking trawler, a life raft and survivors in the water, far offshore with a tornado in the area.',
    brief: 'All stations, all stations: Horizon Control. Multiple distress calls far offshore. Rescue One, you are the only aircraft able to launch. Fuel will be critical.',
    zone: { bearing: 250, dist: 6800 },
    setup: [
      { kind: 'vessel', vessel: 'trawler', survivors: 3, sinking: 0.0018, fire: true, heel: 0.2 },
      { kind: 'vessel', vessel: 'raft', survivors: 3, offset: [260, -180] },
      { kind: 'water', count: 2, spread: 90, offset: [-150, 160] },
      { kind: 'tornado', offset: [1200, 700], vel: [-2.2, -1.5] },
    ],
    required: 6, fuel: 0.9, timeLimit: 1500, reward: 30000, perSurvivor: 1800,
  },
];

export const TUTORIAL_MISSION = {
  id: 'tutorial', name: 'First Flight', type: 'training', tier: 0, time: 19.15, weather: 'clear', windDir: 60,
  desc: 'Learn to start, fly, search with the spotlight and hoist a survivor.',
  brief: 'Welcome to Horizon Rescue, pilot. Follow the instructor\'s instructions.',
  zone: { bearing: 70, dist: 750 },
  setup: [{ kind: 'water', count: 1, spread: 5 }],
  reward: 2000, perSurvivor: 0, tutorial: true,
};

/** Procedurally generated "Quick Rescue" scenario scaled to the player's progression. */
export function generateMission(rankIndex, seed = Date.now()) {
  const rnd = mulberry32(seed);
  const tier = Math.min(5, 1 + Math.floor(rankIndex * 0.8 + rnd() * 2));
  const types = tier >= 4 ? ['ocean', 'island', 'storm', 'emergency', 'tornado'] : tier >= 3 ? ['ocean', 'island', 'storm', 'emergency'] : ['ocean', 'island', 'emergency'];
  const type = types[Math.floor(rnd() * types.length)];
  const weathers = {
    ocean: tier < 3 ? ['clear', 'scattered', 'overcast'] : ['overcast', 'rain', 'fog'],
    island: tier < 3 ? ['clear', 'scattered'] : ['overcast', 'rain', 'fog'],
    storm: ['rain', 'storm'],
    emergency: tier < 3 ? ['scattered', 'overcast'] : ['rain', 'storm'],
    tornado: ['tornado'],
  };
  const wl = weathers[type];
  const weather = wl[Math.floor(rnd() * wl.length)];
  const night = rnd() < 0.15 + tier * 0.07;
  const time = night ? 21 + rnd() * 6 : 7 + rnd() * 12;
  const dist = 1800 + tier * 700 + rnd() * 1500;
  const bearing = 80 + rnd() * 280; // avoid the mainland sector to the north
  const setup = [];
  const nS = Math.min(12, 1 + tier + Math.floor(rnd() * (tier + 1)));
  let name = '';
  if (type === 'ocean') {
    const opt = rnd();
    if (opt < 0.35) { setup.push({ kind: 'water', count: nS, spread: 30 + tier * 15 }); name = 'Swimmers in Distress'; }
    else if (opt < 0.7) { setup.push({ kind: 'vessel', vessel: 'raft', survivors: Math.min(5, nS) }); if (nS > 5) setup.push({ kind: 'water', count: nS - 5, spread: 50 }); name = 'Adrift'; }
    else { setup.push({ kind: 'vessel', vessel: 'debris', survivors: Math.min(3, nS) }); if (nS > 3) setup.push({ kind: 'water', count: nS - 3, spread: 40 }); name = 'Wreckage Field'; }
  } else if (type === 'island') {
    const isl = ['beach', 'cliff', 'rocky'][Math.floor(rnd() * 3)];
    setup.push({ kind: 'island', island: isl, radius: 100 + rnd() * 80, height: isl === 'cliff' ? 60 + rnd() * 40 : 15 + rnd() * 20, survivors: Math.min(6, nS), where: isl === 'cliff' ? 'cliff' : 'beach' });
    name = isl === 'cliff' ? 'Stranded on the Cliffs' : 'Marooned';
  } else if (type === 'storm') {
    setup.push({ kind: 'vessel', vessel: rnd() < 0.5 ? 'yacht' : 'sailboat', survivors: Math.min(3, nS), sinking: 0.0012 + tier * 0.0003, heel: 0.3 });
    if (nS > 3) setup.push({ kind: 'water', count: nS - 3, spread: 60 });
    name = 'Into the Storm';
  } else if (type === 'emergency') {
    const big = tier >= 3 && rnd() < 0.5;
    setup.push({ kind: 'vessel', vessel: big ? 'cargo' : 'trawler', survivors: Math.min(big ? 6 : 4, nS), sinking: big ? 0.0008 : 0.0018, fire: rnd() < 0.6, heel: big ? 0.45 : 0.18 });
    if (nS > 4) setup.push({ kind: 'water', count: Math.max(0, nS - (big ? 6 : 4)), spread: 60 });
    name = big ? 'Ship in Peril' : 'Vessel on Fire';
  } else {
    setup.push({ kind: 'island', island: 'beach', radius: 130, height: 18, survivors: Math.min(4, nS), where: 'beach' });
    setup.push({ kind: 'tornado', offset: [-800 + rnd() * 400, -600], vel: [3, 1.5] });
    if (nS > 4) setup.push({ kind: 'water', count: nS - 4, spread: 90, offset: [200, 40] });
    name = 'Funnel Cloud';
  }
  const total = setup.reduce((s, e) => s + (e.count || e.survivors || 0), 0);
  return {
    id: 'quick', name: `Quick Rescue: ${name}`, type, tier, time, weather, windDir: rnd() * 360,
    desc: 'Randomly generated scenario scaled to your rank.',
    brief: `Rescue One, Horizon Control. ${total} people in distress, bearing ${Math.round(bearing)}, ${(dist / 1000).toFixed(1)} kilometres. ${MISSION_TYPES[type]}. Launch when ready.`,
    zone: { bearing, dist, uncertainty: night ? 300 : 0 },
    setup, required: Math.max(1, Math.ceil(total * 0.75)),
    timeLimit: tier >= 3 && rnd() < 0.5 ? 600 + total * 90 : null,
    fuel: tier >= 4 && rnd() < 0.4 ? 0.75 : 1,
    reward: 1500 + tier * 1800, perSurvivor: 300 + tier * 150,
    quick: true,
  };
}
