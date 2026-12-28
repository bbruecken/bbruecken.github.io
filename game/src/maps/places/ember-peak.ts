/**
 * Ember Peak: a 100 m smoking volcano in the middle of a 704 x 704 m caldera.
 * The lap starts on a black ash plain by a research camp, climbs over lava waves,
 * burnt-forest switchbacks, a cracked ledge road and a lava stream gap to half a
 * turn round the glowing crater rim, then plunges down ash drops and off-camber turns
 * through a ribbed lava tunnel and pale hot-spring terraces to a final big tabletop.
 */
import type { Surface } from '../../contracts/bike.ts';
import type { MapDef, Volcano, Water } from '../../contracts/map.ts';
import { clamp, smoothstep } from '../../sim/math.ts';
import {
  buildTrack, Dresser, leap, lumpsInARow, mound, profile, together,
  type BuiltMap, type Feature, type Loose, type Region, type Shape,
} from '../build.ts';
import { closedLine, type Corner } from '../line.ts';
import { lumps } from '../noise.ts';
import { withSolids } from '../solids.ts';
import { dressEmberPeak, type Basin } from './ember-peak-props.ts';

export const EMBER_PEAK_INFO: Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'> = {
  id: 'ember-peak',
  name: 'Ember Peak',
  blurb: 'Climb a smoking volcano past a research camp, burnt timber and lava streams, then drop down deep ash through a lava tunnel and hot-spring terraces.',
  theme: 'volcano',
};

const REGION: Region = { x0: -340, x1: 416, z0: -288, z1: 416 };
const CRATER = { x: 65, z: 68 } as const;

/** 18 corners spiralling up the NW-N-E flanks to the crater rim, then dropping down the S-SE ash face. */
const CORNERS: readonly Corner[] = [
  [-192, 132, 34], // 0  fast banked left off the start ash plain
  [-94, 246, 28], // 1  sweeping left off the lava waves into burnt forest
  [34, 294, 20], // 2  burnt-forest switchback 1a (left)
  [68, 258, 20], // 3  burnt-forest switchback 1b (left)
  [-72, 196, 19], // 4  burnt-forest switchback 2a (right)
  [-74, 148, 19], // 5  burnt-forest switchback 2b (right, onto ledge road)
  [66, 200, 32], // 6  ledge road sweep towards the lava stream
  [184, 136, 26], // 7  past the lava gap onto the east basalt shoulder
  [172, 12, 24], // 8  east climb kink (left)
  [120, -38, 19], // 9  tight climbing switchback onto summit approach
  [120, 118, 50], // 10 crater rim NE arc (first half of 180° rim sweep)
  [10, 118, 50], // 11 crater rim NW arc (exiting south down the ash face)
  [10, -48, 32], // 12 wide off-camber ash turn 1 (right)
  [158, -76, 26], // 13 wide off-camber ash turn 2 (left)
  [196, -184, 24], // 14 bottom of ash face into the lava tunnel (left)
  [68, -216, 26], // 15 out of the lava tunnel onto hot-spring terraces (left)
  [-56, -166, 26], // 16 pale-stone terrace exit (right)
  [-192, -236, 30], // 17 final corner onto the start/finish straight (left)
];

/**
 * The second volcano, right of the last straight: the big jump that ends the lap. Up its side, off the
 * rim, over the lava lake in its crater and down the far side.
 */
const HILL = { foot: 4.5, high: 28, crater: 12.5, slope: 0.4, ease: 16, top: 17, sides: 46, deep: 4.6 } as const;
export const VOLCANO: Volcano = { x: -276, z: -125, level: HILL.foot + HILL.high - 3.3, radius: 10 };
/** From its middle to where its long sides meet the plain, m. */
export const HILL_LONG = HILL.crater + HILL.high / HILL.slope + HILL.ease / 2;

/** How much of the volcano stands at a place, m over the plain, crater and all. */
function hill(x: number, z: number): number {
  const across = Math.abs(x - VOLCANO.x), along = Math.abs(z - VOLCANO.z);
  if (across >= HILL.sides || along >= HILL_LONG) return 0;
  // A steady climb to the rim, eased in at its foot.
  const up = HILL_LONG - along, { ease, slope } = HILL;
  const height = Math.min(HILL.high, up < ease ? (slope * up * up) / (2 * ease) : slope * (up - ease / 2));
  const lake = 1 - smoothstep(0.55, 1.05, Math.hypot((x - VOLCANO.x) / 10.5, (z - VOLCANO.z) / HILL.crater));
  return height * (1 - smoothstep(HILL.top, HILL.sides, across)) - HILL.deep * lake;
}

/** The sharp edges on its rim: a kicker up to the crater, and a lip beyond it to come down on. */
export const KICKER = { up: 17, high: 2.4, gap: 2 * HILL.crater, wall: 4, land: 1.5, down: 18 } as const;
const overCrater: Shape = {
  length: KICKER.up + KICKER.gap + KICKER.down,
  height(u) {
    const { up, high, gap, wall, land, down } = KICKER;
    if (u <= up) return high * (u / up) ** 2;
    const t = u - up - gap;
    if (t <= 0) return Math.max(high * (1 - smoothstep(0, wall, u - up)), land * smoothstep(-wall, 0, t));
    return land * (1 - smoothstep(0, down, t));
  },
};

/** Shallow basins holding level sheets of lava or turquoise hot-spring water (every sheet <= 0.4 m deep). */
export const BASINS: readonly Basin[] = [
  // Summit glowing crater lake.
  { kind: 'lava', x: CRATER.x, z: CRATER.z, rx: 25, rz: 25, level: 97.05, deep: 0.38 },
  // Three stepped lava stream pools cascading down the NE flank (first sits directly under the Lava Gap).
  { kind: 'lava', x: 117, z: 173, rx: 16, rz: 16, level: 75.0, deep: 0.36 },
  { kind: 'lava', x: 142, z: 212, rx: 14, rz: 16, level: 50.5, deep: 0.36 },
  { kind: 'lava', x: 164, z: 254, rx: 16, rz: 18, level: 27.0, deep: 0.38 },
  // Two stepped turquoise hot-spring terrace pools beside the pale travertine lane.
  { kind: 'lagoon', x: 32, z: -228, rx: 16, rz: 13, level: 11.4, deep: 0.38 },
  { kind: 'lagoon', x: -28, z: -210, rx: 17, rz: 13, level: 8.0, deep: 0.38 },
];

export const CRATER_LAKE = BASINS[0]!;

/** Freeride jumps scattered around the ash plain, flanks and lava flats for exploring off the track. */
export const FREERIDE: readonly Loose[] = [
  { x: VOLCANO.x, z: VOLCANO.z - KICKER.up - KICKER.gap / 2, heading: 0, halfWidth: 9, sides: 5, shape: overCrater },
  { x: -136, z: 42, heading: 0.25, halfWidth: 4.5, sides: 4.5, shape: mound(1.9, 13, 2, 14) },
  { x: -42, z: 18, heading: -2.4, halfWidth: 5, sides: 5, shape: mound(1.8, 12, 1.5, 13) },
  { x: 268, z: 86, heading: Math.PI, halfWidth: 5, sides: 5, shape: together([0, mound(2.0, 14, 0.6, 10)], [22, mound(1.9, 9, 2, 15)]) },
  { x: 96, z: -140, heading: -1.65, halfWidth: 5, sides: 5, shape: mound(1.8, 13, 1.5, 14) },
  { x: 244, z: 238, heading: 2.2, halfWidth: 5, sides: 5, shape: leap({ height: 1.8, up: 14, deck: 6, slope: 0.22, out: 10 }) },
];

const broad = lumps(911, 92);
const small = lumps(912, 32);
const farRidge = lumps(913, 260);
const farTooth = lumps(914, 110);

/** Smooth concave stratovolcano peaking ~103 m around the crater rim, with sculpted shelves and shallow basins. */
function natural(x: number, z: number): number {
  const dx = x - CRATER.x, dz = z - CRATER.z;
  const r = Math.hypot(dx, dz);
  const u = clamp((334 - r) / 286, 0, 1);
  const cone = 99 * smoothstep(0, 1, u * (0.55 + 0.45 * u));

  // East climb shoulder and SE ridge keep downhill tunnel and terrace grades smooth.
  const eastShoulder = 11 * Math.exp(-((x - 150) * (x - 150) / 4225 + (z + 8) * (z + 8) / 4225));
  const seRidge = 17 * Math.exp(-((x - 155) * (x - 155) / 6000 + (z + 165) * (z + 165) / 5200));
  const terraceShelf = 7.5 * Math.exp(-((x - 42) * (x - 42) / 5600 + (z + 216) * (z + 216) / 3600));

  // Calm volcanic noise, damped near the research camp and crater rim.
  const rimCalm = smoothstep(32, 62, Math.abs(r - 52));
  const campFlat = 1 - smoothstep(-172, -96, x);
  const noise = (2.1 * broad(x, z) + 0.42 * small(x, z)) * (1 - 0.7 * campFlat) * (0.35 + 0.65 * rimCalm);

  let h = 4.0 + cone + eastShoulder + seRidge + terraceShelf + noise;
  // Flatten the western black ash plain and research camp pad smoothly.
  h += (4.5 - h) * campFlat + hill(x, z);

  // Crater bowl inside the summit rim (slopes at <= 0.27 so any bike climbs right out).
  if (r < 54) {
    const rim = 103.0;
    const floor = CRATER_LAKE.level - CRATER_LAKE.deep;
    const bowl = floor + (CRATER_LAKE.level - floor) * smoothstep(16, 25, r) + (rim - CRATER_LAKE.level) * smoothstep(25, 48, r);
    h += (bowl - h) * (1 - smoothstep(45, 54, r));
  }

  // Shallow stepped lava-stream and hot-spring basins, each with a low enclosing rim.
  for (let i = 1; i < BASINS.length; i++) {
    const b = BASINS[i]!;
    const e = Math.hypot((x - b.x) / b.rx, (z - b.z) / b.rz);
    if (e >= 2.65) continue;
    const bed = b.level - b.deep * (1 - smoothstep(0.55, 1.0, e)) + 0.75 * smoothstep(1.0, 1.35, e);
    h += (bed - h) * (1 - smoothstep(1.3, 2.65, e));
  }
  return h;
}

/** Past the region's edge: dark outer caldera floor rising into jagged volcanic ridges in the distance. */
function beyond(x: number, z: number): number {
  const cx = clamp(x, REGION.x0, REGION.x1), cz = clamp(z, REGION.z0, REGION.z1);
  const away = Math.hypot(x - cx, z - cz);
  const sharp = (v: number) => (1 - Math.abs(v)) * (1 - Math.abs(v));
  const ring = (24 + 88 * sharp(farRidge(x, z)) + 26 * sharp(farTooth(x, z))) * smoothstep(140, 760, away);
  const base = natural(cx, cz) * (1 - smoothstep(40, 280, away)) + 4 * smoothstep(40, 280, away);
  return base + ring;
}

/** Surface covering off the track: mud under shallow lava/water, pale travertine on terraces, ash on plains and S face. */
function wildSurface(x: number, z: number): Surface {
  for (const b of BASINS) {
    if (Math.hypot((x - b.x) / b.rx, (z - b.z) / b.rz) < 1.05) return 'mud';
  }
  if (Math.abs(x - VOLCANO.x) < HILL.sides - 4 && Math.abs(z - VOLCANO.z) < HILL_LONG - 6) return 'hardpack';
  // Research camp concrete pad.
  if (x > -174 && x < -126 && z > -124 && z < 4) return 'concrete';
  // Pale mineral travertine hot-spring terraces.
  if (x > -84 && x < 92 && z > -256 && z < -154) return 'grass';
  // West ash plain and south ash downhill face.
  if (x < -124 || (z < 20 && z > -185 && x > -55 && x < 210)) return 'sand';
  // Burnt-forest cinder dirt on the NW-N lower flanks.
  if (z > 125 && x < 100 && Math.hypot(x - CRATER.x, z - CRATER.z) > 125) return 'loam';
  return 'hardpack';
}

export function emberPeak(): BuiltMap {
  const line = closedLine(CORNERS, 255);
  const { straight, bend, length } = line;
  const from = (i: number, m: number) => straight(i).from + m;
  const outside = (i: number, height: number, ease = 12) => {
    const { from: a, to, turn } = bend(i);
    return { from: a, to, side: -turn as 1 | -1, height, ease };
  };
  const hairpin = (i: number, height: number) => ({ ...outside(i, height, 10), to: bend(i + 1).to });
  const on = (surface: Surface, a: number, to: number) => ({ from: a, to, surface });
  const round = (i: number, amount: number) => ({ from: bend(i).from, to: bend(i).to, amount });

  // ---- 13 distinct named features along the lap ----
  const lavaWaves = { at: from(0, 22), shape: lumpsInARow(4, 15, 0.85) };
  const cinderStep = {
    at: from(1, 18),
    shape: profile([[0, 0], [8, 0.7], [15, 2.2], [15.8, 2.2], [19, 1.85], [25, 2.9], [31, 2.9], [48, 0]], 1.0),
  };
  const burntWhoops = { at: from(3, 14), shape: lumpsInARow(8, 4.6, 0.42) };
  const crackKicker = { at: from(5, 24), shape: leap({ height: 1.7, up: 15, deck: 8, slope: 0.22, out: 11 }) };
  // Valley drops to 0 so landing short splashes through shallow slow lava ('mud') and rolls up the 0.25 ramp.
  const lavaGap = {
    at: from(6, 18),
    shape: together(
      [0, mound(2.3, 16, 0.6, 8)],
      [16, profile([[0, 0], [1, 1.4], [9, 1.4], [14, 1.9], [20, 1.9], [21, 0]], 0.9)],
      [33, leap({ height: 1.9, up: 1, deck: 4, slope: 0.25, out: 11 })],
    ),
  };
  const basaltTable = { at: from(7, 18), shape: leap({ height: 2.2, up: 19, deck: 10, slope: 0.25, out: 11, dip: 0.6, back: 12 }) };
  // Growing ash drops on the long downhill off the crater rim.
  const ashDrop1 = { at: from(11, 12), shape: profile([[0, 0], [10, 0.75], [15, 1.45], [16.5, 1.45], [24, 0.4], [38, 0]], 1.0) };
  const ashDrop2 = { at: from(12, 18), shape: profile([[0, 0], [11, 0.95], [18, 2.1], [19.5, 2.1], [29, 0.45], [48, 0]], 1.0) };
  const ashDrop3 = { at: from(13, 6), shape: profile([[0, 0], [9, 0.9], [16, 2.4], [17.5, 2.4], [28, 0.4], [46, 0]], 1.0) };
  // Double jump flying underneath the 10 m overhead basalt tunnel ribs.
  const tunnelDouble = {
    at: from(14, 18),
    shape: together(
      [0, mound(1.9, 14, 0.5, 10)],
      [14, profile([[0, 0], [1, 1.0], [6, 1.0], [11, 1.75], [14, 1.75], [15, 0]], 0.8)],
      [26, leap({ height: 1.75, up: 1, deck: 5, slope: 0.25, out: 10 })],
    ),
  };
  // Stepped pale-stone hot-spring travertine rhythm section.
  const terraceSteps = {
    at: from(15, 20),
    shape: profile([[0, 0], [8, 1.05], [15, 1.05], [21, 0.3], [29, 1.35], [37, 1.35], [44, 0.3], [52, 1.15], [58, 1.15], [68, 0]], 1.2),
  };
  const ashKicker = { at: from(16, 18), shape: leap({ height: 1.8, up: 15, deck: 7, slope: 0.24, out: 10 }) };
  const finishTable = { at: from(17, 24), shape: leap({ height: 2.8, up: 24, deck: 16, slope: 0.26, out: 13, dip: 1.1, back: 18 }) };

  const checkpoints = [
    0, bend(0).to + 2, bend(1).to + 2, bend(2).to + 1, bend(3).to + 2, bend(5).to + 2,
    bend(6).to + 2, bend(7).to + 2, bend(8).to + 2, bend(9).to + 4, bend(10).to + 2,
    bend(11).to + 2, bend(12).to + 2, bend(13).to + 2, bend(14).to + 2, bend(15).to + 2,
    bend(16).to + 2, bend(17).to + 2,
  ];

  const track = buildTrack({
    line, region: REGION, margin: 20, natural, halfWidth: 6, blend: 22, smoothing: 26,
    wider: [
      { from: -30, to: bend(0).from, amount: 2.5, ease: 28 },
      { from: bend(10).from, to: bend(11).to, amount: 1.0, ease: 22 },
      { from: bend(11).to, to: bend(14).from, amount: 1.2, ease: 24 },
      { from: finishTable.at - 10, to: length, amount: 2.0, ease: 25 },
    ],
    shapes: [
      lavaWaves, cinderStep, burntWhoops, crackKicker, lavaGap, basaltTable,
      ashDrop1, ashDrop2, ashDrop3, tunnelDouble, terraceSteps, ashKicker, finishTable,
    ],
    berms: [
      outside(0, 3.6), outside(1, 3.2), hairpin(2, 3.6), hairpin(4, 3.0),
      outside(6, 2.4), outside(7, 2.2), outside(8, 2.2), outside(9, 2.8),
      outside(10, 2.2), outside(11, 2.2),
      // Corners 12 and 13 are deliberately wide off-camber ash turns (no berms).
      outside(14, 3.8), outside(15, 3.0), outside(16, 3.0), outside(17, 3.8),
    ],
    camber: [
      { from: bend(12).from, to: bend(12).to, amount: -0.055 * bend(12).turn, ease: 14 },
      { from: bend(13).from, to: bend(13).to, amount: -0.055 * bend(13).turn, ease: 14 },
    ],
    ruts: [round(1, 0.045), round(2, 0.05), round(4, 0.05), round(7, 0.04), round(12, 0.05), round(13, 0.05), round(17, 0.045)],
    surface: 'hardpack',
    surfaces: [
      on('sand', -20, bend(0).from - 6),
      on('loam', bend(1).from, bend(5).to),
      on('mud', lavaGap.at + 20, lavaGap.at + 30),
      on('sand', bend(11).to, bend(14).from),
      on('grass', bend(15).from, bend(16).to),
      on('loam', bend(16).to, bend(17).to),
    ],
    offTrack: 'hardpack',
    wild: wildSurface,
    loose: FREERIDE,
    checkpoints,
  });

  const d = new Dresser(track);
  dressEmberPeak(d, {
    track, line, region: REGION, basins: BASINS, freeride: FREERIDE, crater: CRATER, volcano: VOLCANO,
    tunnelRange: { from: tunnelDouble.at - 6, to: tunnelDouble.at + 46 },
    cornerCount: CORNERS.length,
    featureMarkers: [
      ['LAVA WAVES', lavaWaves.at],
      ['CINDER STEP-UP', cinderStep.at, 15.4],
      ['BURNT WHOOPS', burntWhoops.at],
      ['CRACK KICKER', crackKicker.at, 15],
      ['LAVA GAP', lavaGap.at, 16.3],
      ['BASALT TABLE', basaltTable.at, 19],
      ['ASH DROP', ashDrop1.at, 15.8],
      ['SCORIA DROP', ashDrop2.at, 18.8],
      ['BIG ASH DROP', ashDrop3.at, 16.8],
      ['LAVA TUNNEL', tunnelDouble.at, 14.3],
      ['HOT TERRACES', terraceSteps.at],
      ['ASH KICKER', ashKicker.at, 15],
      ['EMBER TABLE', finishTable.at, 24],
    ],
  });

  const lake: Water = { kind: 'lava', level: VOLCANO.level, x0: VOLCANO.x - 11, x1: VOLCANO.x + 11, z0: VOLCANO.z - 13, z1: VOLCANO.z + 13 };
  const waters: Water[] = [lake, ...BASINS.map((b) => ({
    kind: b.kind, level: b.level,
    x0: b.x - b.rx * 1.12, x1: b.x + b.rx * 1.12,
    z0: b.z - b.rz * 1.12, z1: b.z + b.rz * 1.12,
  }))];

  const jump = (shape: { at: number }, lip: number, land: number, kind: Feature['kind'] = 'table'): Feature =>
    ({ kind, from: shape.at, lip: shape.at + lip, land: shape.at + land });
  const waves = (shape: { at: number; shape: { length: number } }): Feature =>
    ({ kind: 'whoops', from: shape.at, lip: shape.at, land: shape.at + shape.shape.length });

  const features: Feature[] = [
    waves(lavaWaves),
    jump(cinderStep, 15.4, 25),
    waves(burntWhoops),
    jump(crackKicker, 15, 24),
    jump(lavaGap, 16.3, 34, 'gap'),
    jump(basaltTable, 19, 31),
    jump(ashDrop1, 15.8, 24),
    jump(ashDrop2, 18.8, 30),
    jump(ashDrop3, 16.8, 29),
    jump(tunnelDouble, 14.3, 29, 'gap'),
    waves(terraceSteps),
    jump(ashKicker, 15, 23),
    jump(finishTable, 24, 41),
  ].sort((a, b) => a.from - b.from);

  return {
    features,
    map: withSolids({
      ...EMBER_PEAK_INFO,
      region: REGION, ground: track.ground, offTrack: 'hardpack', beyond, route: track.route,
      waters,
      volcano: VOLCANO,
      spots: [
        { id: 'lava-waves', name: 'Lava waves', s: bend(0).to + 2 },
        { id: 'burnt-forest', name: 'Burnt forest', s: bend(1).to + 2 },
        { id: 'lava-gap', name: 'Lava gap', s: bend(6).to + 2 },
        { id: 'crater-rim', name: 'Crater rim', s: bend(10).from - 18 },
        { id: 'ash-downhill', name: 'Ash downhill', s: bend(11).to + 2 },
        { id: 'lava-tunnel', name: 'Lava tunnel', s: bend(14).to + 2 },
        { id: 'hot-springs', name: 'Hot springs', s: bend(15).to + 2 },
        { id: 'volcano-jump', name: 'Volcano jump', s: bend(17).to + 4, at: { x: VOLCANO.x, z: VOLCANO.z - 112, heading: 0 } },
      ],
      props: d.props,
      laps: 2,
      parTime: 142,
      grid: [3, 8].flatMap((back) => [6, 3.6, 1.2, -1.2, -3.6, -6].map((off) => track.beside(-back, off))),
    }),
  };
}
