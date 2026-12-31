/**
 * Missouri: warm late summer hills, limestone bluffs, oak woods, a slow brown river
 * with a paddle-wheel riverboat and wooden dock, a county fairground, covered bridge,
 * and a giant adorable golden puppy in the middle of it all.
 */
import type { Surface } from '../../contracts/bike.ts';
import type { MapDef, Swing, Watcher, Water } from '../../contracts/map.ts';
import { clamp, smoothstep } from '../../sim/math.ts';
import {
  buildTrack, Dresser, leap, lumpsInARow, mound, profile, together,
  type BuiltMap, type Feature, type Region,
} from '../build.ts';
import { closedLine, type Corner } from '../line.ts';
import { lumps } from '../noise.ts';
import { withSolids } from '../solids.ts';
import { addRiverDock, ARCH_AT, dressMissouri, MISSOURI_JUMPS, PUPPY_AT, RIVERBOAT_AT } from './missouri-scenery.ts';

export { ARCH_AT, MISSOURI_JUMPS, PUPPY_AT, RIVERBOAT_AT };

export const MISSOURI_INFO: Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'> = {
  id: 'missouri',
  name: 'Missouri',
  blurb: 'Rolling oak hills, limestone bluffs and a slow river wrapped round a giant golden puppy.',
  theme: 'missouri',
};

const REGION: Region = { x0: -340, x1: 340, z0: -340, z1: 340 };

/** Level of the slow brown river; bed sits at 2.62 m so depth is at most 0.40 m everywhere. */
export const RIVER_LEVEL = 3.0;
const RIVER_BED = 2.62;

/** 18 corners (~2600 m closed loop), every non-adjacent stretch >= 63 m apart. */
const CORNERS: readonly Corner[] = [
  [-258, 130, 28],  // 0  Fairground Start Straight -> NE into Oak Woods
  [-135, 205, 22],  // 1  Oak Woods Turn 1 (right into woods S-bend)
  [-115, 125, 20],  // 2  Oak Woods S-bend 1 (left)
  [-25, 135, 20],   // 3  Oak Woods S-bend 2 (left, climbing out of woods)
  [15, 210, 26],    // 4  Oak Woods exit -> East along Brown River gravel bank
  [195, 205, 28],   // 5  NE river bend -> SE across Shallow River Ford
  [230, 75, 28],    // 6  Out of River Ford -> South along Riverboat Landing & Wooden Dock
  [220, -145, 26],  // 7  Top of Limestone Step-Up -> West across Limestone Bluffs
  [115, -222, 28],  // 8  High Off-Camber Limestone Bluff Sweeper -> NW down Bluff Drop
  [55, -125, 20],   // 9  Bottom of Bluff Drop -> SW into Hayfield Rollers
  [-15, -226, 24],  // 10 Hayfield Turn -> West across Hayfield Big Table
  [-132, -226, 24], // 11 Turn North onto Hammer Straight (8 m half-width)
  [-132, -44, 24],  // 12 Turn East onto Puppy Tail Straight (8 m half-width)
  [102, -44, 24],   // 13 Turn North along Puppy East Flank
  [102, 44, 24],    // 14 Turn West onto Puppy Tongue Straight (8 m half-width)
  [-195, 44, 24],   // 15 Turn South through Covered Bridge & Railway Caboose
  [-195, -150, 24], // 16 Fairground Hairpin 1 -> West
  [-258, -150, 24], // 17 Fairground Hairpin 2 -> North onto Start/Finish Straight
];

/** Moving hazards: puppy's licking tongue, wagging tail, and two out-of-step cartoon workers' hammers. */
export const SWINGS: readonly Swing[] = [
  { kind: 'tongue', x: 0, z: 9, high: 10.5, reach: 27.0, thick: 1.2, mid: 0, arc: 1.1, every: 4.4, neck: 11.5 },
  { kind: 'tail', x: 0, z: -26.0, high: 3.4, reach: 24.0, thick: 1.1, mid: Math.PI, arc: 0.68, every: 4.6, offset: 0.35 },
  { kind: 'hammer', x: -142.4, z: -128, high: 3.74, reach: 12.0, thick: 2.1, mid: Math.PI / 2, arc: 0, every: 4.0, offset: 0.1 },
  { kind: 'hammer', x: -121.6, z: -88, high: 3.74, reach: 12.0, thick: 2.1, mid: -Math.PI / 2, arc: 0, every: 4.6, offset: 0.6 },
];

/** Glaring miniature schnauzer sitting on a porch step beside Hammer Alley. */
export const WATCHERS: readonly Watcher[] = [
  { x: -118.2, z: -168, heading: -Math.PI / 2, high: 1.28, growls: 9 },
];

/** Brown Missouri river water sheet covering the carved eastern channel. */
export const RIVER_WATER: Water = { kind: 'river', level: RIVER_LEVEL, x0: 70, x1: 340, z0: -200, z1: 340 };

const broad = lumps(961, 118);
const med = lumps(962, 54);
const fine = lumps(963, 24);
const farHills = lumps(964, 240);

function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(x - (ax + t * dx), z - (az + t * dz));
}

/** Distance from `(x, z)` to the meandering brown Missouri river channel. */
export function riverDist(x: number, z: number): number {
  return Math.min(
    segDist(x, z, 110, 330, 240, 260),
    segDist(x, z, 240, 260, 214, 140),
    segDist(x, z, 214, 140, 264, 115),
    segDist(x, z, 264, 115, 274, 10),
    segDist(x, z, 274, 10, 276, -80),
    segDist(x, z, 276, -80, 328, -165),
  );
}

const gauss = (x: number, z: number, cx: number, cz: number, rx: number, rz = rx) => {
  const ux = (x - cx) / rx, uz = (z - cz) / rz;
  return Math.exp(-(ux * ux + uz * uz));
};

/** Bare Missouri terrain: flat puppy meadow & fairgrounds, oak hills, limestone bluffs, and shallow brown river. */
function natural(x: number, z: number): number {
  // Warm green rolling hills & oak-wood swells on the north-west.
  const oakHills = 7.8 * gauss(x, z, -85, 215, 115, 76) + 5.2 * gauss(x, z, -205, 245, 85, 70);
  // Pale limestone bluff plateau on the south-east and outer headland crag.
  const bluffPlateau = 15.8 * gauss(x, z, 148, -218, 92, 68);
  const bluffHeadland = 17.5 * gauss(x, z, 286, -268, 62, 58);
  // Gentle rise for the 60 m Silver Arch on the far NE horizon.
  const archHill = 6.5 * gauss(x, z, ARCH_AT.x, ARCH_AT.z, 68, 68);

  // Calm flat zones: central puppy meadow, fairgrounds, covered bridge and hammer alley.
  const puppyDist = Math.max(Math.abs(x) - 108, Math.abs(z) - 56);
  const puppyCalm = smoothstep(-6, 30, puppyDist);
  const westDist = Math.max(Math.abs(x + 210) - 96, Math.abs(z + 45) - 178);
  const westCalm = smoothstep(-6, 28, westDist);
  const hayDist = Math.max(Math.abs(x + 65) - 70, Math.abs(z + 255) - 42);
  const hayCalm = smoothstep(-6, 26, hayDist);
  const rd = riverDist(x, z);
  const riverCalm = smoothstep(16, 34, rd);

  const relief = (2.2 * broad(x, z) + 0.75 * med(x, z) + 0.18 * fine(x, z)) * puppyCalm * westCalm * hayCalm * riverCalm;
  let h = 6.0 + oakHills + bluffPlateau + bluffHeadland + archHill + relief;

  // Level the puppy meadow and western fairgrounds/hammer corridor at 6.0 m so swings & buildings stand flush.
  h += (6.0 - h) * (1 - puppyCalm);
  h += (6.0 - h) * (1 - westCalm) * 0.92;

  // Carve the slow brown river channel smoothly to 2.62 m (0.38 m beneath water level 3.0 m).
  const inRiver = 1 - smoothstep(17.5, 31.0, rd);
  h += (RIVER_BED - h) * inRiver;

  // Guarantee shallow depth (<= 0.40 m) everywhere inside the water sheet bounding box.
  if (x >= RIVER_WATER.x0 - 8 && z >= RIVER_WATER.z0 - 8) h = Math.max(RIVER_BED, h);
  return h;
}

/** Rolling Ozark green hills continuing beyond the 680 x 680 m playable region. */
function beyond(x: number, z: number): number {
  const cx = clamp(x, REGION.x0, REGION.x1), cz = clamp(z, REGION.z0, REGION.z1);
  const away = Math.hypot(x - cx, z - cz);
  return natural(cx, cz) + (11 + 18 * farHills(x, z) + 6 * broad(x * 0.5, z * 0.5)) * smoothstep(35, 420, away);
}

const inWater = (x: number, z: number) =>
  x >= RIVER_WATER.x0 && x <= RIVER_WATER.x1 && z >= RIVER_WATER.z0 && z <= RIVER_WATER.z1 && natural(x, z) < RIVER_LEVEL + 0.08;

/** Natural surface off the worked track: mud in river, gravel sand banks, loam in Paw Alley, limestone hardpack on bluffs, green grass elsewhere. */
function wildSurface(x: number, z: number): Surface {
  if (inWater(x, z)) return 'mud';
  if (riverDist(x, z) < 28) return 'sand';
  if (Math.abs(x) < 8.5 && z > 15 && z < 38) return 'loam'; // Paw Alley between the puppy's front paws!
  if (x < -262 && z > -145 && z < 120) return 'hardpack'; // Fairground yard
  if (x > 95 && x < 310 && z < -150) return 'hardpack'; // Limestone bluffs
  return 'grass';
}

export function missouri(): BuiltMap {
  const line = closedLine(CORNERS, 135);
  const { straight, bend, length } = line;
  const from = (i: number, m: number) => straight(i).from + m;
  const outside = (i: number, height: number, ease = 11) => {
    const { from: a, to, turn } = bend(i);
    return { from: a, to, side: -turn as 1 | -1, height, ease };
  };
  const on = (surface: Surface, a: number, to: number) => ({ from: a, to, surface });
  const round = (i: number, amount: number) => ({ from: bend(i).from, to: bend(i).to, amount });

  // ---- 12 unique named track features along the 2.6 km closed lap (all >= 70 m clear of every swing) ----
  const fairKicker = { at: 56, shape: leap({ height: 1.5, up: 14, deck: 6, slope: 0.22, out: 9 }) };
  const oakRollers = { at: from(0, 12), shape: lumpsInARow(4, 11.5, 0.72) };
  const dogwoodStepUp = {
    at: from(2, 8),
    shape: profile([[0, 0], [7, 0.65], [13, 1.85], [13.8, 1.85], [17, 1.45], [22, 2.35], [26, 2.35], [37, 0]], 1.0),
  };
  const boneDouble = {
    at: from(4, 18),
    // Forgiving bridged belly between crests: coming up short rolls through smoothly, never into a wall.
    shape: together(
      [0, mound(2.0, 14, 0.6, 11)],
      [14, profile([[0, 0], [1, 1.15], [5, 1.15], [9, 1.75], [12, 1.75], [15, 1.65], [16, 0]], 0.8)],
      [27, leap({ height: 1.65, up: 1, deck: 5, slope: 0.24, out: 9, dip: 0.5, back: 9 })],
    ),
  };
  const gravelWhoops = { at: from(4, 80), shape: lumpsInARow(8, 4.6, 0.40) };
  const limestoneStepUp = {
    at: from(6, 114),
    shape: profile([[0, 0], [8, 0.8], [15, 2.2], [15.8, 2.2], [20, 1.7], [26, 2.7], [31, 2.7], [46, 0]], 1.0),
  };
  const bluffCrest = { at: from(7, 18), shape: leap({ height: 1.7, up: 15, deck: 8, slope: 0.23, out: 10 }) };
  const bluffDrop = {
    at: from(8, 2),
    shape: profile([[0, 0], [8, 0.55], [15, 1.85], [16.2, 1.85], [24, 0.65], [36, 0]], 1.0),
  };
  const hayRollers = { at: from(9, 10), shape: lumpsInARow(3, 14.0, 0.82) };
  const hayTable = { at: from(10, 4), shape: leap({ height: 2.2, up: 18, deck: 9, slope: 0.25, out: 8, dip: 0.4, back: 8 }) };
  const railKicker = { at: from(15, 86), shape: leap({ height: 1.4, up: 13, deck: 5, slope: 0.22, out: 8 }) };
  const finishTable = { at: from(17, 14), shape: leap({ height: 2.3, up: 19, deck: 14, slope: 0.25, out: 11, dip: 0.9, back: 14 }) };

  const fordFrom = from(5, 28);
  const fordTo = from(5, 72);
  const dockStart = from(6, 32);
  const bridgeAt = from(15, 36);

  // Checkpoints in riding order after each corner, every gap <= 185 m, all upright & clear of swings.
  const checkpoints = [
    0,
    bend(0).to + 2, bend(1).to + 2, bend(2).to + 2, bend(3).to + 2,
    bend(4).to + 2, bend(5).to + 2, bend(6).to + 2, from(6, 98),
    bend(7).to + 2, bend(8).from - 16, bend(9).to + 2, bend(10).to + 2,
    bend(11).to + 2, bend(12).to + 2, from(12, 138), bend(13).to + 2,
    bend(14).to + 2, from(14, 150), bend(15).to + 2, bend(16).to + 2, bend(17).to + 2,
  ];

  const track = buildTrack({
    line, region: REGION, margin: 20, natural, halfWidth: 6.0, blend: 12, smoothing: 18,
    wider: [
      { from: -30, to: bend(0).from - 10, amount: 2.2, ease: 26 },
      // Full 8.0 m half-width along Hammer Alley, Puppy Tail Straight and Puppy Tongue Straight!
      { from: bend(11).to - 6, to: bend(15).from + 6, amount: 2.0, ease: 14 },
    ],
    shapes: [
      fairKicker, oakRollers, dogwoodStepUp, boneDouble, gravelWhoops, limestoneStepUp,
      bluffCrest, bluffDrop, hayRollers, hayTable, railKicker, finishTable,
    ],
    berms: [
      outside(0, 3.6), outside(1, 3.8, 9), outside(2, 4.0, 9), outside(3, 3.6, 9),
      outside(4, 3.2), outside(5, 3.4), outside(6, 2.4), outside(7, 3.8),
      // Corner 8 is intentionally unbanked off-camber on the high Limestone Bluff overlook!
      outside(9, 4.0, 9), outside(10, 3.6), outside(11, 3.8), outside(12, 3.4),
      outside(13, 3.6), outside(14, 3.4), outside(15, 3.8), outside(16, 4.0), outside(17, 4.2),
    ],
    camber: [
      // Off-camber limestone bluff sweeper (bend 8 turns left +1; negative camber tilts right, away from turn).
      { from: bend(8).from, to: bend(8).to, amount: -0.075, ease: 12 },
    ],
    ruts: [round(1, 0.05), round(2, 0.05), round(3, 0.045), round(9, 0.05), round(16, 0.045), round(17, 0.045)],
    surface: 'hardpack',
    surfaces: [
      on('loam', bend(0).from, bend(4).from),
      on('sand', bend(4).from, fordFrom),
      on('mud', fordFrom, fordTo),
      on('sand', fordTo, bend(6).to + 42),
      on('loam', bend(9).from, bend(15).from),
      on('concrete', from(15, 16), from(15, 56)),
    ],
    offTrack: 'grass',
    wild: wildSurface,
    loose: MISSOURI_JUMPS,
    checkpoints,
  });

  // ---- Trackside dressing, rideable riverboat wooden dock and Missouri scenery ----
  const d = new Dresser(track);
  d.gate(0, 'START · FINISH');
  d.gate(finishTable.at + 24, 'MISSOURI');
  d.row('fence', length - 48, length + 28, 2.5, 1, 2.0);
  d.row('fence', length - 48, length + 28, 2.5, -1, 2.0);
  for (const s of [-34, -18]) d.beside('stand', length + s, -1, 9.0, { turn: Math.PI / 2 });
  for (const s of [16, 24, 32]) d.beside('tent', s, -1, 6.5, { turn: Math.PI / 2, variant: s % 3 });
  for (const s of [20, 28, 36]) d.beside('banner', s, 1, 1.6, { text: 'MISSOURI' });

  for (let i = 0; i < CORNERS.length; i++) {
    const { from: a, to, turn } = bend(i);
    if (i !== 6) {
      for (const back of [14, 8]) d.beside('arrow', a - back, -turn as 1 | -1, 1.6, { variant: turn > 0 ? 0 : 1 });
    }
    if (i !== 6 && i !== 8) d.row('bale', a + 4, to - 4, 2.4, -turn as 1 | -1, 1.5, { variant: 0 });
    if (i !== 6 && i !== 8) d.row('tyres', (a + to) / 2 - 2.5, (a + to) / 2 + 2.5, 1.6, turn as 1 | -1, 0.8);
  }

  for (const [text, s] of [
    ['OAK WOODS', oakRollers.at],
    ['DOGWOOD STEP-UP', dogwoodStepUp.at],
    ['BONE DOUBLE', boneDouble.at],
    ['GRAVEL WHOOPS', gravelWhoops.at],
    ['RIVER FORD', fordFrom],
    ['RIVERBOAT DOCK', dockStart],
    ['BLUFF STEP-UP', limestoneStepUp.at],
    ['BLUFF CREST', bluffCrest.at],
    ['OFF-CAMBER', bend(8).from - 14],
    ['BLUFF DROP', bluffDrop.at],
    ['HAY ROLLERS', hayRollers.at],
    ['HAY TABLE', hayTable.at],
    ['WATCH HAMMERS', bend(11).to + 16],
    ['WATCH TAIL', bend(12).to + 16],
    ['WATCH TONGUE', bend(14).to + 16],
    ['COVERED BRIDGE', bridgeAt - 18],
    ['RAIL CROSSING', railKicker.at],
  ] as const) d.beside('sign', s - 3, 1, 1.6, { text });

  for (const [shape, lip] of [
    [fairKicker, 14], [dogwoodStepUp, 13.4], [boneDouble, 14.3], [limestoneStepUp, 15.4],
    [bluffCrest, 15], [bluffDrop, 15.6], [hayTable, 18], [railKicker, 13], [finishTable, 19],
  ] as const) {
    for (const side of [1, -1] as const) d.beside('flag', shape.at + lip, side, 0.5, { variant: 1 });
  }

  for (let s = 12; s < length; s += 20) {
    // Keep guide posts out of the covered bridge and riverboat dock entry.
    if (Math.abs(s - bridgeAt) < 18) continue;
    for (const side of [1, -1] as const) {
      if (side < 0 && s > dockStart - 10 && s < dockStart + 62) continue;
      d.beside('post', s, side, 0.6, { variant: 1 });
    }
  }

  addRiverDock(track, dockStart, d.props);
  dressMissouri({ track, region: REGION, bridgeAt, riverDist, inWater, out: d.props });

  const jump = (shape: { at: number }, lip: number, land: number, kind: Feature['kind'] = 'table'): Feature =>
    ({ kind, from: shape.at, lip: shape.at + lip, land: shape.at + land });
  const waves = (shape: { at: number; shape: { length: number } }): Feature =>
    ({ kind: 'whoops', from: shape.at, lip: shape.at, land: shape.at + shape.shape.length });

  const features: Feature[] = [
    jump(fairKicker, 14, 22),
    waves(oakRollers),
    jump(dogwoodStepUp, 13.4, 23, 'gap'),
    jump(boneDouble, 14.3, 30, 'gap'),
    waves(gravelWhoops),
    jump(limestoneStepUp, 15.4, 27, 'gap'),
    jump(bluffCrest, 15, 25),
    jump(bluffDrop, 15.6, 26),
    waves(hayRollers),
    jump(hayTable, 18, 30),
    jump(railKicker, 13, 21),
    jump(finishTable, 19, 36),
  ].sort((a, b) => a.from - b.from);

  return {
    features,
    map: withSolids({
      ...MISSOURI_INFO,
      region: REGION, ground: track.ground, offTrack: 'grass', beyond, route: track.route,
      waters: [RIVER_WATER],
      swings: SWINGS,
      watchers: WATCHERS,
      spots: [
        { id: 'oak-woods', name: 'Oak woods', s: Math.round(bend(0).to + 2) },
        { id: 'river-ford', name: 'River ford', s: Math.round(bend(4).to + 2) },
        { id: 'riverboat', name: 'Riverboat landing', s: Math.round(bend(6).to + 2) },
        { id: 'bluffs', name: 'Limestone bluffs', s: Math.round(bend(7).to + 2) },
        { id: 'hammers', name: 'Hammer alley', s: Math.round(bend(11).to + 2) },
        { id: 'puppy-tail', name: 'Puppy tail', s: Math.round(bend(12).to + 2) },
        { id: 'puppy-tongue', name: 'Puppy tongue', s: Math.round(bend(14).to + 2) },
      ],
      props: d.props,
      laps: 2,
      parTime: 158,
      grid: [3, 8].flatMap((back) => [6, 3.6, 1.2, -1.2, -3.6, -6].map((o) => track.beside(-back, o))),
    }),
  };
}
