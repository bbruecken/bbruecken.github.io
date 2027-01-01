/** Palm Island: tropical island loop with harbor, boardwalk, two-line beach, dunes, palm grove, lighthouse hill, lagoon ford and shipwreck bay. */
import type { Ground, Surface } from '../../contracts/bike.ts';
import type { MapDef } from '../../contracts/map.ts';
import { smoothstep } from '../../sim/math.ts';
import {
  buildTrack, Dresser, leap, lumpsInARow, mound, profile, together, type BuiltMap, type Feature, type Region,
} from '../build.ts';
import { closedLine, type Corner } from '../line.ts';
import { lumps } from '../noise.ts';
import { withSolids } from '../solids.ts';
import { addDecks, dressIsland, ISLAND_JUMPS } from './palm-island-scenery.ts';

export const PALM_ISLAND_INFO: Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'> = {
  id: 'palm-island',
  name: 'Palm Island',
  blurb: 'Harbor road, wooden boardwalk, two-line beach, dunes, palm grove, lighthouse hill, lagoon ford and Wreck Bay.',
  theme: 'island',
};

const REGION: Region = { x0: -350, x1: 350, z0: -350, z1: 350 };

/** Lagoon basin in the island interior: shallow turquoise water (max 0.40 m deep). */
export const LAGOON = { x: -12, z: -55, rx: 42, rz: 36, level: 1.4 } as const;

const CORNERS: readonly Corner[] = [
  [-195, 100, 30], // 0 harbor end -> boardwalk, left
  [-55, 215, 32], // 1 boardwalk end -> north beach, left
  [120, 240, 44], // 2 wide beach sweeper, left
  [240, 182, 28], // 3 north-east headland -> east dunes, left
  [254, 30, 26], // 4 dunes south bend, left
  [155, 15, 20], // 5 palm grove entry, left
  [155, 122, 20], // 6 palm grove S-1, right
  [65, 134, 20], // 7 palm grove S-2, right
  [68, 32, 22], // 8 palm grove exit -> lighthouse climb, right
  [172, -45, 24], // 9 lighthouse climb bend, left
  [192, -180, 26], // 10 lighthouse summit turn, left
  [80, -210, 24], // 11 lighthouse shoulder -> big step-down, left
  [40, -90, 32], // 12 off-camber sweeper -> lagoon ford, right
  [-90, -5, 22], // 13 lagoon exit -> wreck bay, right
  [-80, -195, 24], // 14 wreck bay -> beach huts, left
  [-195, -165, 26], // 15 beach huts -> harbor straight, left
];

const broad = lumps(901, 110);
const med = lumps(902, 48);
const fine = lumps(903, 22);
const duneDrift = lumps(904, 58);

/** Natural island elevation: irregular coast with two bays, east dunes, 36 m lighthouse hill and shallow lagoon. */
function natural(x: number, z: number): number {
  const angle = Math.atan2(z, x);
  // Irregular tropical island radius: wider toward diagonals, clear open sea on all four edges.
  const reach = 308 - 30 * Math.cos(4 * angle) + 12 * Math.sin(3 * angle + 0.5) + 10 * Math.sin(2 * angle);
  const r = Math.hypot(x, z) / reach;
  // Two bays carved into the west (Harbor Bay) and south-west (Wreck Bay).
  const harborBay = 1 - smoothstep(0.55, 1.12, Math.hypot((x + 270) / 60, (z - 10) / 115));
  const wreckBay = 1 - smoothstep(0.52, 1.12, Math.hypot((x + 140) / 65, (z + 255) / 54));
  const eastCove = 1 - smoothstep(0.55, 1.1, Math.hypot((x - 325) / 40, (z - 105) / 52));
  const land = (1 - smoothstep(0.76, 1.03, r)) * (1 - 0.95 * harborBay) * (1 - 0.95 * wreckBay) * (1 - 0.65 * eastCove);

  // Shallow seabed floor (-0.36 m) so water is always <= 0.45 m deep everywhere in the region.
  const floor = -0.36 + 0.04 * fine(x, z);
  let h = floor + (3.65 - floor) * land;

  // Rolling interior undulation and coastal sand dunes on the east side.
  h += (1.1 * broad(x, z) + 0.45 * med(x, z) + 0.14 * fine(x, z)) * smoothstep(0.25, 0.85, land);
  const duneZone = (1 - smoothstep(55, 125, Math.hypot((x - 252) / 0.85, (z - 115) / 1.25))) * smoothstep(0.4, 0.9, land);
  const ridge = Math.sin((0.75 * x + 0.66 * z) * 0.095 + 1.8 * duneDrift(x, z));
  h += 2.6 * (0.5 + 0.5 * ridge) * (0.5 + 0.5 * ridge) * duneZone;

  // Lighthouse hill (~36 m summit) with a smooth northern approach shoulder.
  const dMain = (x - 140) * (x - 140) + (z + 195) * (z + 195);
  const dShoulder = (x - 170) * (x - 170) + (z + 110) * (z + 110);
  const hillMask = smoothstep(0.15, 0.65, land);
  h += (32.5 * Math.exp(-dMain / (98 * 98)) + 10 * Math.exp(-dShoulder / (68 * 68))) * hillMask;

  // Shallow inland lagoon bowl (bed at 1.04 m, water at 1.40 m -> 0.36 m deep).
  const e = Math.hypot((x - LAGOON.x) / LAGOON.rx, (z - LAGOON.z) / LAGOON.rz);
  if (e < 1.65) {
    const bowl = 1.04 + 2.3 * smoothstep(0.72, 1.38, e);
    h += (bowl - h) * (1 - smoothstep(1.15, 1.65, e));
  }
  return Math.max(-0.44, h);
}

/** Natural ground surface off the worked track. */
function wildSurface(x: number, z: number): Surface {
  const h = natural(x, z);
  const inLagoon = Math.hypot((x - LAGOON.x) / (LAGOON.rx + 2), (z - LAGOON.z) / (LAGOON.rz + 2)) < 1;
  if (h < 0.06 || (inLagoon && h < LAGOON.level + 0.08)) return 'mud';
  if (h < 0.55) return 'hardpack'; // Firm wet sand by the waves.
  if (h < 3.45 || (x > 190 && z > 10 && z < 215 && h < 7.5)) return 'sand';
  if (x > 55 && x < 175 && z > 15 && z < 155) return 'loam';
  return 'grass';
}

export function palmIsland(): BuiltMap {
  const line = closedLine(CORNERS, 150);
  const { straight, bend, length } = line;
  const from = (i: number, m: number) => straight(i).from + m;
  const outside = (i: number, height: number, ease = 12) => {
    const { from: a, to, turn } = bend(i);
    return { from: a, to, side: -turn as 1 | -1, height, ease };
  };
  const on = (surface: Surface, a: number, to: number) => ({ from: a, to, surface });
  const round = (i: number, amount: number) => ({ from: bend(i).from, to: bend(i).to, amount });

  // ---- 12 distinct named features along the lap ----
  const boardwalkLaunch = { at: from(0, 36), shape: leap({ height: 2.0, up: 17, deck: 16, slope: 0.24, out: 11, dip: 0.8, back: 16 }) };
  const tideCrest = { at: from(1, 44), shape: leap({ height: 1.8, up: 18, deck: 14, slope: 0.21, out: 12 }) };
  const beachHop = { at: from(2, 22), shape: leap({ height: 1.4, up: 13, deck: 6, slope: 0.22, out: 9 }) };
  const duneRollers = { at: from(3, 22), shape: lumpsInARow(4, 13.5, 0.85) };
  const duneStepUp = {
    at: from(4, 4),
    shape: profile([[0, 0], [5, 0.5], [11, 1.8], [11.6, 1.8], [15, 1.4], [20, 2.3], [24, 2.3], [35, 0]], 1),
  };
  const groveWhoops = { at: from(7, 12), shape: lumpsInARow(8, 4.4, 0.42) };
  const hillKicker = { at: from(8, 26), shape: leap({ height: 2.0, up: 19, deck: 11, slope: 0.24, out: 11 }) };
  const lighthouseCrest = { at: from(10, 10), shape: leap({ height: 1.5, up: 14, deck: 7, slope: 0.22, out: 9 }) };
  const lighthouseDrop = { at: from(11, 14), shape: profile([[0, 0], [8, 0.6], [16, 1.9], [17, 1.9], [25, 0.7], [42, 0]], 1) };
  const wreckDouble = {
    at: from(13, 26),
    shape: together(
      [0, mound(2.1, 15, 0.6, 11)],
      [15, profile([[0, 0], [1, 1.3], [5, 1.3], [9, 1.9], [12, 1.9], [16, 1.8], [17, 0]], 0.8)],
      [28, leap({ height: 1.8, up: 1, deck: 5, slope: 0.25, out: 11, dip: 0.6, back: 10 })],
    ),
  };
  const hutKicker = { at: from(14, 12), shape: leap({ height: 1.1, up: 12, deck: 4, slope: 0.2, out: 8 }) };
  const harborFinish = { at: from(15, 16), shape: leap({ height: 2.3, up: 19, deck: 14, slope: 0.25, out: 12, dip: 1.0, back: 18 }) };

  const checkpoints = [0, ...Array.from({ length: CORNERS.length }, (_, i) => Math.round(bend(i).to + 4))];

  // Lagoon ford span along Straight 12 (where track dips below LAGOON.level).
  const fordFrom = from(12, 18);
  const fordTo = from(12, 82);

  const track = buildTrack({
    line, region: REGION, margin: 20, natural, halfWidth: 6.5, blend: 13, smoothing: 18,
    wider: [
      { from: -35, to: bend(0).from, amount: 2.5, ease: 28 },
      { from: bend(1).from, to: bend(2).to, amount: 1.5, ease: 22 }, // Wide two-line beach!
    ],
    shapes: [
      boardwalkLaunch, tideCrest, beachHop, duneRollers, duneStepUp, groveWhoops,
      hillKicker, lighthouseCrest, lighthouseDrop, wreckDouble, hutKicker, harborFinish,
    ],
    berms: [
      outside(0, 3.4), outside(1, 3.0), outside(2, 2.2), outside(3, 3.6), outside(4, 3.8),
      outside(5, 4.0, 9), outside(6, 4.0, 9), outside(7, 4.0, 9), outside(8, 3.4),
      outside(9, 3.4), outside(10, 3.6), outside(11, 3.2),
      outside(13, 3.8), outside(14, 3.6), outside(15, 3.8),
    ],
    camber: [
      // Off-camber sweeper on the lighthouse descent (bend 12 turns right: positive camber tilts left, away from turn).
      round(12, 0.085),
      // Gentle beach camber toward the sea on the wide beach sweeper.
      round(2, 0.03),
    ],
    ruts: [round(5, 0.05), round(6, 0.05), round(7, 0.05), round(13, 0.04), round(15, 0.04)],
    surface: 'hardpack',
    surfaces: [
      on('concrete', bend(0).to - 6, bend(1).from + 4), // Boardwalk
      on('sand', bend(1).from + 4, bend(5).from - 6), // North beach & East dunes (two-line overlay below!)
      on('loam', bend(5).from - 6, bend(8).to + 6), // Palm grove S-turns
      on('grass', bend(8).to + 6, bend(12).from), // Green lighthouse hill
      on('mud', fordFrom, fordTo), // Shallow lagoon ford
      on('sand', bend(13).from, wreckDouble.at - 18), // Lagoon exit sand
      on('hardpack', wreckDouble.at - 18, bend(14).from), // Firm wet bay sand for Wreck Bay Double
      on('sand', bend(14).from, bend(15).from + 4), // Beach huts village
    ],
    offTrack: 'sand',
    wild: wildSurface,
    loose: ISLAND_JUMPS,
    checkpoints,
  });

  // Two-line beach: along Straight 1 and Bend 2, ocean-side half (off < 0) is firm wet 'hardpack', dune-side (off >= 0) is soft 'sand'.
  const beachFrom = bend(1).from + 4;
  const beachTo = bend(2).to;
  const ground: Ground = {
    height: track.ground.height,
    normal: track.ground.normal,
    surface(x, z) {
      const base = track.ground.surface(x, z);
      if (base !== 'sand') return base;
      const loc = track.route.locate(x, z);
      if (loc.s < beachFrom || loc.s > beachTo || loc.off >= track.route.halfWidth(loc.s)) return base;
      const p = track.route.at(loc.s);
      const signedOff = (x - p.x) * Math.cos(p.heading) - (z - p.z) * Math.sin(p.heading);
      return signedOff < 0 ? 'hardpack' : 'sand';
    },
  };

  // ---- Trackside dressing, rideable decks & island scenery ----
  const d = new Dresser(track);
  d.gate(0, 'START · FINISH');
  d.gate(harborFinish.at + 24, 'PALM ISLAND');
  d.row('fence', length - 52, length + 28, 2.5, 1, 1.5);
  d.row('fence', length - 52, length + 20, 2.5, -1, 1.5);
  for (const s of [-32, -16]) d.beside('stand', length + s, 1, 7, { turn: -Math.PI / 2 });
  for (const s of [16, 23, 30]) d.beside('tent', s, 1, 6, { turn: -Math.PI / 2, variant: s % 3 });
  for (const s of [36, 44, 52]) d.beside('banner', s, -1, 1, { text: 'PALM ISLAND' });

  for (let i = 0; i < CORNERS.length; i++) {
    const { from: a, to, turn } = bend(i);
    if (i !== 2) for (const back of [14, 8]) d.beside('arrow', a - back, -turn as 1 | -1, 1.4, { variant: turn > 0 ? 0 : 1 });
    if (i !== 2 && i !== 12) d.row('bale', a + 4, to - 4, 2.2, -turn as 1 | -1, 1.6, { variant: 0 });
    if (i !== 2) d.row('tyres', (a + to) / 2 - 3, (a + to) / 2 + 3, 1.5, turn as 1 | -1, 2.6);
  }

  for (const [text, s] of [
    ['BOARDWALK', boardwalkLaunch.at], ['TIDE CREST', tideCrest.at], ['BEACH HOP', beachHop.at],
    ['DUNES', duneRollers.at], ['DUNE STEP-UP', duneStepUp.at], ['PALM WHOOPS', groveWhoops.at],
    ['HILL KICKER', hillKicker.at], ['LIGHTHOUSE', lighthouseCrest.at], ['STEP-DOWN', lighthouseDrop.at],
    ['LAGOON FORD', fordFrom], ['WRECK BAY', wreckDouble.at], ['BEACH HUTS', hutKicker.at],
  ] as const) d.beside('sign', s - 3, 1, 1.3, { text });

  for (const [shape, lip] of [
    [boardwalkLaunch, 17], [tideCrest, 18], [beachHop, 13], [duneStepUp, 11], [hillKicker, 19],
    [lighthouseCrest, 14], [lighthouseDrop, 16], [wreckDouble, 15], [hutKicker, 12], [harborFinish, 19],
  ] as const) {
    for (const side of [1, -1] as const) d.beside('flag', shape.at + lip, side, 0.5, { variant: 1 });
  }
  for (let s = 12; s < length; s += 20) for (const side of [1, -1] as const) d.beside('post', s, side, 0.6, { variant: 2 });

  addDecks(track, straight(0).from, d.props);
  dressIsland(track, REGION, LAGOON, d.props);

  const jump = (shape: { at: number }, lip: number, land: number, kind: Feature['kind'] = 'table'): Feature =>
    ({ kind, from: shape.at, lip: shape.at + lip, land: shape.at + land });
  const waves = (shape: { at: number; shape: { length: number } }): Feature =>
    ({ kind: 'whoops', from: shape.at, lip: shape.at, land: shape.at + shape.shape.length });

  const features: Feature[] = [
    jump(boardwalkLaunch, 17, 35),
    jump(tideCrest, 18, 35),
    jump(beachHop, 13, 21),
    waves(duneRollers),
    jump(duneStepUp, 11.2, 20, 'gap'),
    waves(groveWhoops),
    jump(hillKicker, 19, 32),
    jump(lighthouseCrest, 14, 23),
    jump(lighthouseDrop, 16.4, 28),
    jump(wreckDouble, 15.3, 30, 'gap'),
    jump(hutKicker, 12, 18),
    jump(harborFinish, 19, 35),
  ].sort((a, b) => a.from - b.from);

  return {
    features,
    map: withSolids({
      ...PALM_ISLAND_INFO,
      region: REGION, ground, offTrack: 'sand', route: track.route,
      waters: [
        { kind: 'sea', level: 0, x0: REGION.x0, x1: REGION.x1, z0: REGION.z0, z1: REGION.z1 },
        { kind: 'lagoon', level: LAGOON.level, x0: -68, x1: 44, z0: -102, z1: -8 },
      ],
      spots: [
        { id: 'boardwalk', name: 'Boardwalk', s: Math.round(bend(0).to + 2) },
        { id: 'beach', name: 'North Beach', s: Math.round(bend(1).to + 2) },
        { id: 'dunes', name: 'East Dunes', s: Math.round(bend(3).to + 2) },
        { id: 'palm-grove', name: 'Palm Grove', s: Math.round(bend(5).to + 2) },
        { id: 'lighthouse', name: 'Lighthouse Hill', s: Math.round(bend(8).to + 2) },
        { id: 'lagoon', name: 'Lagoon Ford', s: Math.round(bend(12).to + 2) },
        { id: 'shipwreck', name: 'Wreck Bay', s: Math.round(bend(13).to + 2) },
      ],
      props: d.props, laps: 2, parTime: 142,
      grid: [3, 8].flatMap((back) => [6, 3.6, 1.2, -1.2, -3.6, -6].map((o) => track.beside(-back, o))),
    }),
  };
}
