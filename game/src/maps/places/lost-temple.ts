/** Lost Temple: hot green jungle round an ancient stepped temple, muddy trail, river ford, waterfall, causeways, hanging valley and log bridge. */
import type { Surface } from '../../contracts/bike.ts';
import type { MapDef, TrackPoint, Water } from '../../contracts/map.ts';
import { clamp, smoothstep } from '../../sim/math.ts';
import {
  buildTrack, Dresser, leap, lumpsInARow, mound, profile, together,
  type BuiltMap, type BuiltTrack, type Feature, type Loose, type Region,
} from '../build.ts';
import { closedLine, type Corner } from '../line.ts';
import { lumps } from '../noise.ts';
import { withSolids } from '../solids.ts';
import { populateJungle } from './lost-temple-props.ts';

export const LOST_TEMPLE_INFO: Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'> = {
  id: 'lost-temple',
  name: 'Lost Temple',
  blurb: 'Hot green jungle round a stepped stone temple. Muddy roots, a river ford, a waterfall cliff and a log bridge.',
  theme: 'jungle',
};

const REGION: Region = { x0: -340, x1: 340, z0: -340, z1: 340 };

/** 18 corners (~2100 m closed lap): camp start, muddy trail, river ford, waterfall, stone causeways, temple square, fallen columns, hanging valley, log bridge and earth mounds. */
const CORNERS: readonly Corner[] = [
  [-90, -240, 22],  // 0 end of start straight, right into twisting trail
  [-90, -145, 18],  // 1 left, muddy chicane
  [-15, -145, 18],  // 2 left, drop toward river
  [-15, -238, 22],  // 3 right, along north riverbank
  [125, -246, 26],  // 4 fast right sweeper toward river ford
  [245, -190, 26],  // 5 right out of the ford toward waterfall cliff
  [255, -55, 28],   // 6 fast kink past waterfall onto lower causeway
  [225, 95, 26],    // 7 climbing sweeper onto upper causeway
  [150, 205, 24],   // 8 right into Temple Square
  [10, 175, 24],    // 9 left out of Temple Square toward fallen columns
  [-95, 240, 24],   // 10 right onto Hanging Valley climb
  [-215, 240, 26],  // 11 off-camber right ridge corner
  [-255, 145, 26],  // 12 big natural bowl berm in Hanging Valley
  [-150, 95, 22],   // 13 left natural canyon berm
  [-140, 10, 22],   // 14 left onto Log Bridge straight
  [-265, 5, 22],    // 15 right after Log Bridge toward jungle tabletop
  [-235, -95, 32],  // 16 fast left sweeper into Earth Mounds Rhythm
  [-265, -240, 26], // 17 right camp corner back onto start straight
];

const START_AT = 44;
const LINE = closedLine(CORNERS, START_AT);

/** Exact midpoint and heading of the log bridge straight (C14 -> C15). */
const BRIDGE_S = (LINE.straight(14).from + LINE.straight(14).to) / 2;
export const BRIDGE_POINT: TrackPoint = LINE.at(BRIDGE_S);
const BRIDGE_Y = 24.0;
const GULLY_DEEP = 2.6;

/** Stepped temple site overlooking Temple Square (C8 -> C9). */
export const TEMPLE_POINT: TrackPoint = { x: 88, z: 152, heading: -0.21 };
/** Waterfall cliff face on the east side of C5 -> C6. */
export const WATERFALL_POINT: TrackPoint = { x: 278, z: -125, heading: -Math.PI / 2 };
/** Center of the shallow river ford on C4 -> C5. */
export const FORD_POINT: TrackPoint = { x: 185, z: -218, heading: 1.13 };

/** Level water sheets: lower brown river + ford, waterfall plunge pool, and upper cliff feed stream. */
export const JUNGLE_WATERS: readonly Water[] = [
  { kind: 'river', level: 2.6, x0: 35, x1: 244, z0: -310, z1: -156 },
  { kind: 'river', level: 4.0, x0: 264, x1: 284, z0: -154, z1: -96 },
  { kind: 'river', level: 21.0, x0: 310, x1: 338, z0: -158, z1: -92 },
];

const broad = lumps(931, 118);
const middling = lumps(932, 54);
const fine = lumps(933, 24);
const farPeaks = lumps(934, 290);

function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const t = clamp(((x - ax) * dx + (z - az) * dz) / len2, 0, 1);
  return Math.hypot(x - (ax + t * dx), z - (az + t * dz));
}

/** Distance to the meandering brown river channel (spring -> ford -> southern bank). */
function riverDist(x: number, z: number): number {
  const d1 = segDist(x, z, 152, -172, 185, -218);
  const d2 = segDist(x, z, 185, -218, 184, -278);
  const d3 = segDist(x, z, 184, -278, 110, -286);
  const d4 = segDist(x, z, 110, -286, 48, -286);
  return Math.min(d1, d2, d3, d4);
}

const plungeDist = (x: number, z: number) => Math.hypot((x - 274) / 7.5, (z + 125) / 20);
const upperStreamDist = (x: number, z: number) => Math.hypot((x - 324) / 7.0, (z + 125) / 22);

function gullyDip(du: number): number {
  return -GULLY_DEEP * (1 - smoothstep(3.0, 10.5, Math.abs(du)));
}

/** Bare jungle terrain: ~45 m elevation range, shallow river & pools, smooth waterfall cliff, and log-bridge gully. */
function natural(x: number, z: number): number {
  const nwHigh = 24.5 * smoothstep(-20, -180, x) * smoothstep(25, 175, z);
  const nwPeak = 6.8 * Math.exp(-((x + 305) * (x + 305) + (z - 305) * (z - 305)) / 3600);
  const neRidge = 13.5 * smoothstep(-10, 140, z) * smoothstep(-120, 45, x);
  const nePeak = 8.0 * Math.exp(-((x - 285) * (x - 285) + (z - 285) * (z - 285)) / 4200);
  const lowland = 9.9 * smoothstep(-45, 75, x) * smoothstep(40, -135, z);
  const eastCliff = 16.8 * smoothstep(280, 308, x) * smoothstep(-215, -165, z) * smoothstep(-35, -85, z);

  // Rolling jungle relief, calmed inside flat engineered zones and near water sheets.
  const campDist = Math.max(Math.abs(x + 180) - 90, Math.abs(z + 240) - 24);
  const campCalm = smoothstep(-4, 26, campDist);
  const templeDist = Math.max(Math.abs(x - 82) - 70, Math.abs(z - 172) - 44);
  const templeCalm = smoothstep(-4, 28, templeDist);
  const rd = riverDist(x, z);
  const riverCalm = smoothstep(10, 28, rd);
  const pd = plungeDist(x, z);
  const ud = upperStreamDist(x, z);

  const du = (x - BRIDGE_POINT.x) * Math.sin(BRIDGE_POINT.heading) + (z - BRIDGE_POINT.z) * Math.cos(BRIDGE_POINT.heading);
  const dv = (x - BRIDGE_POINT.x) * Math.cos(BRIDGE_POINT.heading) - (z - BRIDGE_POINT.z) * Math.sin(BRIDGE_POINT.heading);
  const bridgeZone = 1 - smoothstep(0.62, 1.05, Math.hypot(du / 46, dv / 56));
  const lowCalm = 1 - 0.65 * (lowland / 9.9);

  const relief = (2.1 * broad(x, z) + 0.65 * middling(x, z) + 0.18 * fine(x, z))
    * campCalm * templeCalm * riverCalm * lowCalm * smoothstep(0.9, 1.8, pd) * smoothstep(0.9, 2.5, ud) * (1 - bridgeZone);

  let h = 15.5 + nwHigh + nwPeak + neRidge + nePeak - lowland + eastCliff + relief;

  // Flat camp clearing and temple acropolis terrace.
  h += (16.0 - h) * (1 - campCalm);
  h += (28.0 - h) * (1 - templeCalm);

  // Riverbed carved smoothly to 2.25 m (0.35 m beneath water level 2.6 m).
  const inRiver = 1 - smoothstep(12.5, 26, rd);
  h += (2.25 - h) * inRiver;

  // Waterfall plunge pool carved smoothly to 3.65 m (0.35 m beneath level 4.0 m).
  const inPlunge = 1 - smoothstep(0.55, 1.15, pd);
  h += (3.65 - h) * inPlunge;

  // Upper highland feed stream carved smoothly to 20.65 m (0.35 m beneath level 21.0 m).
  const inUpper = 1 - smoothstep(0.55, 1.15, ud);
  h += (20.65 - h) * inUpper;

  // Log bridge plateau (exact 24.0 m) + gully carved outside the B-spline centerline knots so `smooth(centre)` stays exact 24.0 m.
  h += (BRIDGE_Y - h) * bridgeZone;
  const gullyAlong = 1 - smoothstep(32, 52, Math.abs(dv));
  const offCentre = smoothstep(5.5, 9.0, Math.abs(dv));
  h += gullyDip(du) * gullyAlong * offCentre;

  return h;
}

/** Distant jungle mountain ranges rising past the map edges. */
function beyond(x: number, z: number): number {
  const cx = clamp(x, REGION.x0, REGION.x1);
  const cz = clamp(z, REGION.z0, REGION.z1);
  const away = Math.hypot(x - cx, z - cz);
  const ridge = (1 - Math.abs(farPeaks(x, z))) * (1 - Math.abs(farPeaks(x, z)));
  return natural(cx, cz) + (14 + 54 * ridge + 14 * broad(x * 0.5, z * 0.5)) * smoothstep(30, 520, away);
}

/** Extra freeride jumps off the racing loop for open exploration. */
export const EXPLORE_JUMPS: readonly Loose[] = [
  { x: 42, z: 10, heading: 0.05, halfWidth: 4.5, sides: 4, shape: leap({ height: 1.8, up: 13, deck: 6, slope: 0.24, out: 9 }) },
  { x: -18, z: 54, heading: 1.15, halfWidth: 4.5, sides: 4, shape: mound(1.6, 11, 2, 11) },
  { x: 96, z: -314, heading: 1.57, halfWidth: 4.5, sides: 4, shape: leap({ height: 1.6, up: 12, deck: 5, slope: 0.24, out: 8 }) },
  { x: -232, z: 296, heading: -1.5, halfWidth: 4.5, sides: 4, shape: mound(1.7, 12, 2, 11) },
  { x: -296, z: -158, heading: 0.1, halfWidth: 4.5, sides: 4, shape: leap({ height: 1.5, up: 12, deck: 5, slope: 0.22, out: 8 }) },
];

function inLoose(x: number, z: number, pad: number): boolean {
  return EXPLORE_JUMPS.some((l) => {
    const u = (x - l.x) * Math.sin(l.heading) + (z - l.z) * Math.cos(l.heading);
    const v = Math.abs((x - l.x) * Math.cos(l.heading) - (z - l.z) * Math.sin(l.heading));
    return v < l.halfWidth + l.sides + pad && u > -28 && u < l.shape.length + 28;
  });
}

function inWater(x: number, z: number): boolean {
  return JUNGLE_WATERS.some((w) => x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1 && natural(x, z) < w.level + 0.25);
}

/** Off-track surface: wet mud in river & pools, sandy banks, ancient hardpack side paths, and lush grass elsewhere. */
function wildSurface(x: number, z: number): Surface {
  if (inWater(x, z)) return 'mud';
  if (riverDist(x, z) < 22 || plungeDist(x, z) < 1.35) return 'sand';
  if (Math.abs(x - (44 + 14 * Math.sin(z * 0.03))) < 4.5 && z > -55 && z < 130) return 'hardpack';
  if (x > -245 && x < -125 && z > -265 && z < -210) return 'loam';
  return 'grass';
}

export function lostTemple(): BuiltMap {
  const { straight, bend, length } = LINE;
  const from = (i: number, m: number) => straight(i).from + m;
  const outside = (i: number, height: number, ease = 10) => {
    const { from: a, to, turn } = bend(i);
    return { from: a, to, side: -turn as 1 | -1, height, ease };
  };
  const on = (surface: Surface, a: number, to: number) => ({ from: a, to, surface });
  const round = (i: number, amount: number) => ({ from: bend(i).from, to: bend(i).to, amount });

  // ---- Track features (each fits cleanly on its straight with run-in and braking room) ----
  const campTable = { at: 48, shape: leap({ height: 1.6, up: 14, deck: 7, slope: 0.22, out: 9, dip: 0.3, back: 9 }) };
  const rootWash = { at: from(0, 8), shape: together([0, lumpsInARow(3, 6.8, 0.34)], [21, lumpsInARow(3, 5.2, 0.28)]) };
  const mudStep = { at: from(2, 7), shape: profile([[0, 0], [10, 1.25], [13, 1.35], [19, 0.45], [29, 0]], 1.2) };
  const riverDouble = {
    at: from(3, 20),
    // Bridged shallow trough between the two crests so coming up short rolls out safely.
    shape: together(
      [0, mound(1.8, 14, 0.6, 12)],
      [14, profile([[0, 0], [2, 1.0], [10, 1.0], [14, 1.5], [16, 1.5], [24, 0]], 0.9)],
      [28, leap({ height: 1.5, up: 2, deck: 4, slope: 0.24, out: 10, dip: 0.5, back: 12 })],
    ),
  };
  const creekHop = { at: from(5, 50), shape: leap({ height: 1.8, up: 15, deck: 9, slope: 0.24, out: 10, dip: 0.5, back: 10 }) };
  const lowerStepUp = { at: from(6, 38), shape: profile([[0, 0], [8, 0.45], [16, 2.0], [16.8, 2.0], [22, 1.4], [32, 1.4], [46, 0.4], [58, 0]], 1.0) };
  const upperStepUp = { at: from(7, 22), shape: leap({ height: 2.0, up: 17, deck: 8, slope: 0.22, out: 11, dip: 0.4, back: 10 }) };
  const templeStairs = { at: from(8, 20), shape: profile([[0, 0], [6, 0.5], [15, 2.3], [16, 2.3], [28, 2.2], [35, 2.2], [44, 0.6], [55, 0]], 1.0) };
  const fallenColumns = { at: from(9, 22), shape: lumpsInARow(9, 4.8, 0.44) };
  const valleyDrop = { at: from(12, 12), shape: profile([[0, 0], [9, 0.65], [16, 1.9], [17, 1.9], [26, 0.65], [40, 0]], 1.0) };
  const bridgeGully = { at: BRIDGE_S - 11.5, shape: { length: 23, height: (u: number) => gullyDip(u - 11.5) } };
  const jungleTable = { at: from(15, 10), shape: leap({ height: 1.6, up: 14, deck: 7, slope: 0.24, out: 9, dip: 0.3, back: 9 }) };
  const earthRollers = { at: from(16, 10), shape: lumpsInARow(3, 11.5, 0.85) };
  const earthFinale = { at: from(16, 46), shape: leap({ height: 1.6, up: 12, deck: 6, slope: 0.24, out: 8 }) };

  const checkpoints = [
    0,
    bend(0).to + 2, bend(1).to + 2, bend(2).to + 2, bend(3).to + 2, bend(4).to + 2,
    bend(5).to + 2, bend(6).to + 2, bend(7).to + 2, bend(8).to + 2, bend(9).to + 2,
    bend(10).to + 2, bend(11).to + 2, bend(12).to + 2, bend(13).to + 2, bend(14).to + 2,
    bend(15).to + 2, bend(16).to + 2,
  ];

  const track: BuiltTrack = buildTrack({
    line: LINE, region: REGION, margin: 20, natural, halfWidth: 6, blend: 10, smoothing: 18,
    wider: [
      { from: -18, to: bend(0).from - 6, amount: 2.0, ease: 24 },
      { from: bend(8).to, to: bend(9).from, amount: 1.5, ease: 20 },
    ],
    shapes: [
      campTable, rootWash, mudStep, riverDouble, creekHop, lowerStepUp, upperStepUp,
      templeStairs, fallenColumns, valleyDrop, bridgeGully, jungleTable, earthRollers, earthFinale,
    ],
    berms: [
      outside(0, 3.4), outside(1, 3.6), outside(2, 3.6), outside(3, 3.4), outside(4, 2.8),
      outside(5, 3.4), outside(6, 2.4), outside(7, 2.6), outside(8, 3.6), outside(9, 3.2),
      outside(10, 2.6),
      // Corner 11 is intentionally unbanked off-camber; 12-14 are big natural Hanging Valley berms.
      outside(12, 4.6, 14), outside(13, 4.4, 14), outside(14, 4.2, 12),
      outside(15, 3.6), outside(16, 2.6), outside(17, 4.0),
    ],
    camber: [
      // Off-camber ridge sweep entering and exiting Corner 11 (right turn, negative camber slopes down toward outside).
      { from: straight(10).from + 40, to: bend(11).to + 22, amount: -0.075, ease: 16 },
    ],
    ruts: [
      { from: bend(0).from, to: bend(3).to, amount: 0.055, ease: 10 },
      round(5, 0.045), round(12, 0.045), round(15, 0.045), round(17, 0.045),
    ],
    surface: 'loam',
    surfaces: [
      on('mud', bend(0).from + 6, bend(3).to - 6),
      on('sand', straight(3).from + 70, bend(4).to + 22),
      on('mud', bend(4).to + 22, bend(5).from - 18),
      on('sand', bend(5).from - 18, bend(5).to + 42),
      on('hardpack', bend(6).from + 6, straight(7).from + 20),
      on('concrete', straight(7).from + 20, bend(9).to + 8),
      on('hardpack', bend(9).to + 8, bend(10).to + 12),
    ],
    offTrack: 'grass',
    wild: wildSurface,
    loose: EXPLORE_JUMPS,
    checkpoints,
  });

  // ---- Trackside dressing ----
  const d = new Dresser(track);
  d.gate(0, 'START · FINISH');
  d.gate(from(8, 10), 'LOST TEMPLE');

  for (const s of [26, 34, 42]) d.beside('banner', s, -1, 1.2, { text: 'EXPEDITION' });
  d.row('fence', length - 12, length + 20, 2.5, 1, 2.0);
  d.row('fence', length - 12, length + 20, 2.5, -1, 2.0);

  for (let i = 0; i < CORNERS.length; i++) {
    const { from: a, to, turn } = bend(i);
    if (i !== 6 && i !== 7 && i !== 16) {
      for (const back of [15, 8]) d.beside('arrow', a - back, -turn as 1 | -1, 1.4, { variant: turn > 0 ? 0 : 1 });
    }
    if (![4, 6, 7, 11, 16].includes(i)) d.row('bale', a + 4, to - 4, 2.6, -turn as 1 | -1, 1.4, { variant: 0 });
    if (![6, 7, 11, 16].includes(i)) d.row('tyres', (a + to) / 2 - 2.5, (a + to) / 2 + 2.5, 1.8, turn as 1 | -1, 0.7);
  }

  for (const [text, s] of [
    ['ROOT WASH', rootWash.at],
    ['RIVER DOUBLE', riverDouble.at],
    ['RIVER FORD', straight(4).from + 18],
    ['WATERFALL', straight(5).from + 8],
    ['CAUSEWAY', lowerStepUp.at],
    ['TEMPLE STAIRS', templeStairs.at],
    ['FALLEN COLUMNS', fallenColumns.at],
    ['OFF-CAMBER', bend(11).from - 14],
    ['VALLEY DROP', valleyDrop.at],
    ['LOG BRIDGE', BRIDGE_S - 20],
    ['EARTH MOUNDS', earthRollers.at],
  ] as const) d.beside('sign', s - 3, 1, 1.6, { text });

  for (const [shape, lip] of [
    [campTable, 14], [mudStep, 11.5], [riverDouble, 14.3], [creekHop, 15],
    [lowerStepUp, 16.4], [upperStepUp, 17], [templeStairs, 15.5], [valleyDrop, 16.5],
    [jungleTable, 14], [earthFinale, 12],
  ] as const) {
    for (const side of [1, -1] as const) d.beside('flag', shape.at + lip, side, 0.5, { variant: 2 });
  }

  for (let s = 12; s < length; s += 20) {
    if (Math.abs(s - BRIDGE_S) < 16) continue;
    for (const side of [1, -1] as const) d.beside('post', s, side, 0.6, { variant: 1 });
  }

  for (const l of EXPLORE_JUMPS) {
    const u = l.shape.length * 0.4;
    for (const side of [1, -1]) {
      const v = side * (l.halfWidth + l.sides + 0.6);
      d.props.push({
        kind: 'flag', heading: l.heading, variant: 1,
        x: l.x + u * Math.sin(l.heading) + v * Math.cos(l.heading),
        z: l.z + u * Math.cos(l.heading) - v * Math.sin(l.heading),
      });
    }
  }

  populateJungle({
    region: REGION, track, line: LINE, templeAt: TEMPLE_POINT, waterfallAt: WATERFALL_POINT,
    bridgeAt: BRIDGE_POINT, inWater, inLoose, out: d.props,
  });

  const jump = (shape: { at: number }, lip: number, land: number, kind: Feature['kind'] = 'table'): Feature =>
    ({ kind, from: shape.at, lip: shape.at + lip, land: shape.at + land });
  const waves = (s: { at: number; shape: { length: number } }): Feature =>
    ({ kind: 'whoops', from: s.at, lip: s.at, land: s.at + s.shape.length });

  const features: Feature[] = [
    jump(campTable, 14, 24),
    waves(rootWash),
    jump(mudStep, 11.5, 20),
    jump(riverDouble, 14.3, 31, 'gap'),
    jump(creekHop, 15, 27),
    jump(lowerStepUp, 16.4, 25),
    jump(upperStepUp, 17, 28),
    jump(templeStairs, 15.5, 28),
    waves(fallenColumns),
    jump(valleyDrop, 16.5, 27),
    jump(jungleTable, 14, 24),
    waves(earthRollers),
    jump(earthFinale, 12, 21),
  ].sort((a, b) => a.from - b.from);

  return {
    features,
    map: withSolids({
      ...LOST_TEMPLE_INFO,
      region: REGION, ground: track.ground, offTrack: 'grass', beyond, route: track.route,
      waters: JUNGLE_WATERS,
      spots: [
        { id: 'jungle-trail', name: 'Jungle trail', s: bend(0).to + 2 },
        { id: 'river-ford', name: 'River ford', s: bend(4).to + 2 },
        { id: 'waterfall', name: 'Waterfall cliff', s: bend(5).to + 2 },
        { id: 'causeway', name: 'Stone causeway', s: bend(6).to + 2 },
        { id: 'temple-square', name: 'Temple square', s: bend(8).to + 2 },
        { id: 'hanging-valley', name: 'Hanging valley', s: bend(11).to + 2 },
        { id: 'log-bridge', name: 'Log bridge', s: bend(14).to + 2 },
      ],
      props: d.props,
      laps: 2,
      parTime: 142,
      grid: [3, 8].flatMap((back) => [6, 3.6, 1.2, -1.2, -3.6, -6].map((o) => track.beside(-back, o))),
    }),
  };
}
