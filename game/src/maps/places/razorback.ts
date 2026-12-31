/** Razorback: a freeride mountain in a red sandstone desert, from a knife-edge summit down 170 m to a dry wash. */
import type { Surface } from '../../contracts/bike.ts';
import type { MapDef } from '../../contracts/map.ts';
import { clamp, smoothstep } from '../../sim/math.ts';
import {
  buildTrack, Dresser, leap, profile, together, type BuiltMap, type Feature, type PartLane, type Region, type Shape,
} from '../build.ts';
import { openLine, type Corner } from '../line.ts';
import { lumps, random } from '../noise.ts';
import { withSolids } from '../solids.ts';
import { dressRazorback, FREERIDE } from './razorback-scenery.ts';

export { FREERIDE };

export const RAZORBACK_INFO: Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'> = {
  id: 'razorback',
  name: 'Razorback',
  blurb: 'Down the red cliffs: ledges, rock garden, steep chute, big drop, loose scree and canyon wash.',
  theme: 'ridge',
};

const REGION: Region = { x0: 0, x1: 460, z0: 0, z1: 620 };

/**
 * Open route from NW knife-edge summit (176 m) down to SW dry riverbed (6 m), ~1,850 m long.
 * All steep features plunge south (+Z); calm benches, rock garden, switchbacks and dry wash run across contours.
 */
const POINTS: readonly Corner[] = [
  [36, 54, 0],     // 0  Summit start hut run-in (s = 0 at x = 68)
  [194, 46, 72],   // 1  Ridge gentle right bend
  [308, 66, 64],   // 2  Ridge gentle left bend
  [416, 54, 24],   // 3  East ridge corner turning south onto First Ledges
  [416, 198, 22],  // 4  Bottom of First Ledges turning west onto Rock Garden bench
  [220, 198, 22],  // 5  West end of Rock Garden turning south into Steep Chute
  [220, 334, 22],  // 6  Bottom of Steep Chute turning west onto calm Mid Bench
  [76, 334, 22],   // 7  West spur turning south into The Big Drop
  [76, 464, 20],   // 8  Bottom of Big Drop turning east toward Scree Switchbacks
  [158, 464, 18],  // 9  Switchback 1 (R = 18)
  [196, 514, 17],  // 10 Switchback 2 (R = 17)
  [264, 444, 17],  // 11 Switchback 3 (R = 17)
  [306, 514, 17],  // 12 Switchback 4 (R = 17)
  [376, 448, 18],  // 13 Switchback 5 (R = 18)
  [416, 576, 20],  // 14 SE dry-wash turn heading west into Canyon Gap
  [232, 576, 64],  // 15 Gentle left sweep into Cottonwood Dry Wash
  [132, 590, 64],  // 16 Gentle right sweep onto Finish Tables
  [16, 582, 0],    // 17 Run-out past Finish Arch (finish at x = 66)
];

/** Smooth C1 Hermite spline through height anchor points, matching `mountain.ts`. */
function slope(points: readonly (readonly [at: number, h: number])[]): (t: number) => number {
  const n = points.length;
  const lean = points.map((_, i) => {
    const [a, b] = [points[Math.max(0, i - 1)]!, points[Math.min(n - 1, i + 1)]!];
    return (b[1] - a[1]) / (b[0] - a[0]);
  });
  return (t) => {
    if (t <= points[0]![0]) return points[0]![1];
    if (t >= points[n - 1]![0]) return points[n - 1]![1];
    let i = 0;
    while (t > points[i + 1]![0]) i++;
    const [a, b] = [points[i]!, points[i + 1]!];
    const wide = b[0] - a[0], u = (t - a[0]) / wide, v = 1 - u;
    return a[1] * v * v * (1 + 2 * u) + b[1] * u * u * (3 - 2 * u) + wide * (lean[i]! * u * v * v - lean[i + 1]! * u * u * v);
  };
}

/** Three north-south mountain profiles: West spur (Big Drop), Mid face (Steep Chute), East face (First Ledges). */
const WEST = slope([
  [-260, 20], [-80, 108], [0, 152], [38, 173], [54, 176], [74, 171],
  [198, 120], [318, 75], [334, 72.0], [368, 66.5], [384, 59.5],
  [436, 28.0], [456, 25.5], [464, 25.0], [520, 17.0], [582, 6.0], [680, 4.0],
]);
const MID = slope([
  [-260, 18], [-80, 102], [0, 144], [38, 165], [54, 167], [74, 162],
  [198, 118], [228, 114.5], [242, 107.5], [286, 81.5], [314, 74.5],
  [334, 73.5], [444, 27.0], [514, 24.5], [576, 10.5], [680, 7.0],
]);
const EAST = slope([
  [-260, 14], [-80, 94], [0, 134], [38, 154], [54, 156], [78, 153],
  [176, 125], [198, 122], [334, 68], [448, 22.0], [514, 19.5], [576, 18.0], [680, 12.0],
]);

/** Meandering north-south dry cross-canyon cut across the lower wash at x ≈ 328 (rideable bed, open both ends). */
const canyonX = (z: number) => 328 + 5 * Math.sin((z - 566) / 28);

const broad = lumps(971, 86);
const small = lumps(972, 28);
const mesas = lumps(973, 320);
const strata = lumps(974, 52);

function natural(x: number, z: number): number {
  const wm = smoothstep(76, 220, x);
  const me = smoothstep(220, 416, x);
  const base = x < 220 ? WEST(z) * (1 - wm) + MID(z) * wm : MID(z) * (1 - me) + EAST(z) * me;

  // Keep the First Ledges, Steep Chute, Big Drop landing and Finish Wash calm of broad noise so slopes stay true.
  let calm = 1 - 0.78 * smoothstep(535, 575, z);
  if (x > 310 && z > 10 && z < 260) calm *= 1 - 0.85 * Math.exp(-(((x - 416) / 36) ** 2 + ((z - 130) / 56) ** 2));
  if (x > 110 && x < 330 && z > 120 && z < 410) calm *= 1 - 0.85 * Math.exp(-(((x - 220) / 36) ** 2 + ((z - 266) / 62) ** 2));
  if (x < 190 && z > 250 && z < 560) calm *= 1 - 0.85 * Math.exp(-(((x - 76) / 36) ** 2 + ((z - 404) / 64) ** 2));
  const relief = (2.2 * broad(x, z) + 0.55 * small(x, z)) * calm;

  // Carve the dry cross-canyon wash cleanly at x ≈ 328 for z > 520, staying open past z = 620.
  let canyonDip = 0;
  if (z > 512 && x > 292 && x < 364) {
    const dx = (x - canyonX(z)) / 8.8;
    canyonDip = 2.05 * Math.exp(-dx * dx) * smoothstep(512, 548, z);
  }

  return base + relief - canyonDip;
}

/** Past the playable region: red desert canyons falling away, then rising to distant flat-topped mesas. */
function beyond(x: number, z: number): number {
  const cx = clamp(x, REGION.x0, REGION.x1), cz = clamp(z, REGION.z0, REGION.z1);
  const away = Math.hypot(x - cx, z - cz);
  const drop = 1 - 0.78 * smoothstep(40, 440, away);
  const m = smoothstep(-0.15, 0.35, mesas(x, z));
  const plateau = (26 + 92 * m + 18 * broad(x * 0.4, z * 0.4)) * smoothstep(220, 920, away);
  return natural(cx, cz) * drop + plateau;
}

/** Off-track desert covering: banded red sandstone rock, sandy scree faces, loam wash floor and sparse scrub. */
function wildSurface(x: number, z: number): Surface {
  if (z > 544 && x < 290) return 'loam';
  if (z > 425 && z < 548 && x > 125) return 'sand';
  if (z > 520 && Math.abs(x - canyonX(z)) < 11) return 'sand';
  const band = natural(x, z) + 4.5 * strata(x, z);
  if (band > 142) return 'hardpack';
  if (band < 48 && strata(z, x) > 0.22) return 'grass';
  return band % 28 < 10 ? 'sand' : 'hardpack';
}

/** Natural uneven rolls (never a perfect washboard): each lump has its own length, height and trailing gap. */
function unevenRolls(lumpsList: readonly (readonly [len: number, height: number, gap: number])[]): Shape {
  const placed: { from: number; len: number; height: number }[] = [];
  let cursor = 0;
  for (const [len, height, gap] of lumpsList) {
    placed.push({ from: cursor, len, height });
    cursor += len + gap;
  }
  return {
    length: cursor,
    height(u) {
      for (const b of placed) {
        if (u > b.from && u < b.from + b.len) {
          return 0.5 * b.height * (1 - Math.cos((2 * Math.PI * (u - b.from)) / b.len));
        }
      }
      return 0;
    },
  };
}

/** Scattered rounded embedded rocks for the rock garden: smooth cosine crowns with bounded curvature. */
function rockStrip(
  seed: number, totalLength: number, minH: number, maxH: number, minL: number, maxL: number, maxCurv: number,
): Shape {
  const pick = random(seed);
  const rocks: { from: number; len: number; height: number }[] = [];
  let cursor = 1.2 + pick() * 1.4;
  while (cursor + maxL + 1.0 < totalLength) {
    const len = minL + pick() * (maxL - minL);
    const rawH = minH + pick() * (maxH - minH);
    // Keep 0.3 m finite-difference curvature strictly within `maxCurv` so rocks feel plush, never nervous.
    const capH = (maxCurv * 0.3) / Math.max(0.05, 1 - Math.cos((0.6 * Math.PI) / len));
    const height = Math.min(rawH, capH);
    rocks.push({ from: cursor, len, height });
    cursor += len + 0.9 + pick() * 1.8;
  }
  return {
    length: totalLength,
    height(u) {
      for (const r of rocks) {
        if (u > r.from && u < r.from + r.len) {
          return 0.5 * r.height * (1 - Math.cos((2 * Math.PI * (u - r.from)) / r.len));
        }
      }
      return 0;
    },
  };
}

/** Exported feature distances for verification tests. */
export interface RazorbackZones {
  rockGarden: { from: number; to: number };
  chute: { from: number; to: number };
  bigDrop: { from: number; lip: number; land: number };
  canyonGap: { from: number; lip: number; land: number };
  firstLedges: readonly { from: number; lip: number; land: number }[];
}

export function razorback(): BuiltMap & { zones: RazorbackZones } {
  const line = openLine(POINTS, 32, 50);
  const { straight, bend, length } = line;
  const outside = (i: number, height: number, ease = 10) => {
    const { from, to, turn } = bend(i);
    return { from, to, side: -turn as 1 | -1, height, ease };
  };
  const on = (surface: Surface, from: number, to: number) => ({ from, to, surface });

  // ---- 1. Summit Roll-in & First Small Drop (1.2 m drop onto sloping landing) ----
  const firstDrop = {
    at: 44,
    shape: profile([[0, 0], [8, 0.45], [14, 1.25], [15.5, 1.25], [22, 0.5], [34, 0]], 1.2),
  };

  // ---- 2. Ridge Line: uneven natural rolls (0.26 to 0.48 m high, mixed wavelengths) ----
  const ridgeRolls = {
    at: bend(1).to + 8,
    shape: unevenRolls([
      [11.5, 0.32, 4.5], [15.0, 0.46, 3.0], [9.8, 0.28, 5.5], [13.2, 0.42, 4.0],
      [16.0, 0.48, 3.5], [10.4, 0.30, 5.0], [12.8, 0.38, 4.0], [14.4, 0.44, 3.0],
    ]),
  };

  // ---- 3. First Ledges (0.4, 0.7, 1.0 m steps on ~20° downslope; Easy left / Normal / Big Line right) ----
  const ledgesStart = straight(3).from + 2;
  const ledge1 = { at: ledgesStart, shape: profile([[0, 0], [8.5, 0.42], [9.4, 0.42], [14.0, 0]], 1.2) };
  const ledge2 = { at: ledgesStart + 24, shape: profile([[0, 0], [10.0, 0.7], [10.9, 0.7], [16.5, 0]], 1.3) };
  const ledge3 = { at: ledgesStart + 50, shape: profile([[0, 0], [11.5, 1.0], [12.5, 1.0], [19.0, 0]], 1.4) };
  const ledgesBig = {
    at: ledgesStart,
    shape: profile([
      [0, 0], [9.0, 0.25], [13.0, 0],
      [24, 0], [34.5, 0.35], [40.0, 0],
      [50, 0], [62.0, 0.45], [68.5, 0],
    ], 1.4),
  };

  // ---- 4. Rock Garden (76 m rounded embedded rocks, left 1/3 smooth, differing wheel lines, Big Line right) ----
  const gardenAt = straight(4).from + 38;
  const gardenLen = 76;
  const gardenLeftCenter = rockStrip(401, gardenLen, 0.11, 0.20, 1.7, 2.2, 0.19);
  const gardenCenter = rockStrip(402, gardenLen, 0.14, 0.22, 1.85, 2.2, 0.21);
  const gardenRight = rockStrip(403, gardenLen, 0.13, 0.21, 1.8, 2.2, 0.19);
  const gardenBig = rockStrip(404, gardenLen, 0.17, 0.28, 1.15, 2.1, 0.45);
  const gardenBigKicker = { at: gardenAt + 42, shape: profile([[0, 0], [5.5, 0.85], [6.5, 0.85], [12.0, 0]], 1.0) };

  // ---- 5. Steep Chute (30.5°, 44 m long between layered sandstone walls, ruts & compressive run-out) ----
  const chuteFrom = straight(5).from + 8;
  const chuteTo = straight(5).to - 6;

  // ---- 6. The Big Drop (4.5 m drop onto long 30° landing, Easy ramp left, Big Line kicker right) ----
  const bigDropAt = straight(7).from + 12;
  const bigDropMain = {
    at: bigDropAt,
    shape: profile([[0, 0], [8, 0.5], [14, 1.35], [17.5, 1.5], [23.6, 0.0]], 1.1),
  };
  const bigDropExtra = {
    at: bigDropAt,
    shape: profile([[0, 0], [10, 0.2], [17.8, 0.45], [24.0, 0]], 1.4),
  };

  // ---- 8. Canyon Gap (11 m step-down gap over rideable dry canyon bed, Easy bypass left + Plank Bridge) ----
  const canyonCenter = routeAtX(line, straight(14).from, straight(14).to, 328);
  const canyonAt = canyonCenter - 21;
  const canyonMain = {
    at: canyonAt,
    shape: profile([
      [0, 0], [5, 0.3], [10, 1.05], [14.5, 2.05], [15.2, 2.05],
      [18.5, 0.95], [23.5, 0.85], [26.8, 1.05], [29.0, 0.95], [48.0, 0],
    ], 0.9),
  };
  const canyonBig = {
    at: canyonAt,
    shape: profile([[0, 0], [8, 0.15], [14.5, 0.45], [18.5, 0]], 0.9),
  };

  // ---- 9. Dry Wash: Roots & Rollers under cottonwoods, then Two Flowing Finish Tables ----
  const washFrom = bend(15).from - 54;
  const washRollers = {
    at: canyonAt + 62,
    shape: unevenRolls([
      [4.4, 0.26, 2.2], [5.8, 0.34, 1.8], [3.9, 0.22, 2.6], [5.2, 0.32, 2.0],
      [6.2, 0.36, 1.9], [4.2, 0.24, 2.4], [5.5, 0.30, 2.0],
    ]),
  };
  const tableOne = {
    at: canyonAt + 132,
    shape: leap({ height: 1.7, up: 15, deck: 8, slope: 0.23, out: 10 }),
  };
  const tableTwo = {
    at: length - 74,
    shape: leap({ height: 2.0, up: 19, deck: 13, slope: 0.21, out: 12, dip: 1.0, back: 12 }),
  };

  // Partly-lane shapes implementing multi-lines (Easy left / Normal middle / Big Line right).
  const ledgesAll = together([0, ledge1.shape], [24, ledge2.shape], [50, ledge3.shape]);
  const gardenBigAll = together([0, gardenBig], [42, gardenBigKicker.shape]);
  const partly: PartLane[] = [
    // First Ledges: Normal & Big Line on center/right; Easy left (off > +3) stays smooth!
    { at: ledgesStart, shape: ledgesAll, from: -12, to: 2.2, ease: 1.8 },
    { ...ledgesBig, from: -12, to: -3.8, ease: 1.6 },
    // Rock Garden: Left third (+3..+8.5) smooth Easy path; staggered wheel bands center/right; Big Line far right!
    { at: gardenAt, shape: gardenLeftCenter, from: 0.6, to: 2.4, ease: 0.5 },
    { at: gardenAt, shape: gardenCenter, from: -1.4, to: 0.4, ease: 0.5 },
    { at: gardenAt, shape: gardenRight, from: -4.2, to: -1.6, ease: 0.5 },
    { at: gardenAt, shape: gardenBigAll, from: -11.0, to: -4.8, ease: 1.5 },
    // The Big Drop: Center/right drop off 4.6 m shelf; Easy left (+3.5..+8.5) rolls down the natural ramp!
    { ...bigDropMain, from: -10.5, to: 2.0, ease: 2.6 },
    { ...bigDropExtra, from: -9.0, to: -4.0, ease: 2.2 },
    // Canyon Gap: Center/right jump the 11 m canyon; Easy left (+3.5..+8.5) rolls cleanly across the dry wash!
    { ...canyonMain, from: -12, to: 2.0, ease: 2.2 },
    { ...canyonBig, from: -12, to: -3.8, ease: 1.6 },
  ];

  // Checkpoints on gentle run-up benches after every hard feature, all < 210 m apart.
  const checkpoints = [
    0,
    bend(1).to,
    bend(2).to,
    bend(3).from - 24,
    bend(4).to + 6,
    bend(5).from - 24,
    bend(6).to + 8,
    bend(7).from - 20,
    bend(8).to + 6,
    bend(10).to + 4,
    bend(12).to + 4,
    bend(14).to + 6,
    bend(15).from - 14,
    bend(16).from - 14,
  ];

  const track = buildTrack({
    line, region: REGION, margin: 20, natural, halfWidth: 6.5, blend: 16, smoothing: 14,
    wider: [
      { from: -32, to: 42, amount: 1.8, ease: 20 },                            // Wide start grid (8.3 m)
      { from: ledgesStart - 12, to: bend(4).from - 4, amount: 2.0, ease: 16 }, // First Ledges multi-line (8.5 m)
      { from: gardenAt - 14, to: gardenAt + gardenLen + 14, amount: 2.0, ease: 16 }, // Rock Garden multi-line (8.5 m)
      { from: chuteFrom - 8, to: chuteTo + 8, amount: -0.5, ease: 12 },        // Tight Steep Chute (6.0 m)
      { from: bigDropAt - 12, to: bigDropAt + 56, amount: 2.0, ease: 16 },     // Big Drop multi-line (8.5 m)
      { from: canyonAt - 14, to: canyonAt + 54, amount: 2.0, ease: 16 },       // Canyon Gap multi-line (8.5 m)
      { from: tableOne.at - 10, to: length + 40, amount: 1.5, ease: 18 },      // Wide Finish Wash (8.0 m)
    ],
    shapes: [firstDrop, ridgeRolls, washRollers, tableOne, tableTwo],
    partly,
    berms: [
      outside(3, 3.2), outside(4, 3.4), outside(5, 3.0), outside(6, 3.4), outside(7, 3.0), outside(8, 3.4),
      outside(9, 3.8, 9), outside(10, 4.0, 9), outside(11, 4.0, 9), outside(12, 4.0, 9), outside(13, 3.8, 9),
      outside(14, 3.4),
    ],
    ruts: [
      { from: chuteFrom, to: chuteTo, amount: 0.055, ease: 8 },
      { from: bend(9).from, to: bend(13).to, amount: 0.038, ease: 10 },
      { from: washRollers.at - 4, to: washRollers.at + washRollers.shape.length + 4, amount: 0.048, ease: 8 },
    ],
    surface: 'hardpack',
    surfaces: [
      on('sand', bend(8).to + 10, bend(14).from - 6),        // Loose scree switchbacks
      on('sand', canyonAt + 14, canyonAt + 28),              // Dry sandy canyon floor
      on('loam', washFrom, length + 50),                     // Dry cottonwood wash silt
      on('mud', washRollers.at + 18, washRollers.at + 32),   // Damp wash streak
    ],
    offTrack: 'hardpack',
    wild: wildSurface,
    loose: FREERIDE,
    checkpoints,
  });

  // ---- Trackside dressing, multi-line signs, flags, gates and custom models ----
  const d = new Dresser(track);
  d.gate(0, 'START');
  d.gate(length, 'FINISH');

  for (const side of [-1, 1] as const) {
    d.row('fence', -22, 8, 2.5, side, 1.5);
    d.row('fence', length - 32, length + 32, 2.5, side, 1.6);
  }
  // Turn arrows and safety bales on sharper bends & switchbacks.
  for (const i of [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]) {
    const { from, to, turn } = bend(i);
    const out = -turn as 1 | -1;
    for (const back of [14, 8]) d.beside('arrow', from - back, out, 1.5, { variant: turn > 0 ? 0 : 1 });
    if (i >= 9 && i <= 13) d.row('bale', from + 4, to - 4, 2.4, out, 1.5, { variant: 0 });
    else for (const s of [from + 4, (from + to) / 2, to - 4]) d.beside('flag', s, out, 1.0, { variant: i % 3 });
  }

  // Feature signs & multi-line ('EASY', 'BIG LINE') signs at features 3, 4, 6 and 8!
  for (const [text, s] of [
    ['FIRST DROP', firstDrop.at],
    ['RIDGE LINE', ridgeRolls.at],
    ['STEEP CHUTE', chuteFrom],
    ['SCREE SWITCHBACKS', bend(9).from - 14],
    ['DRY WASH', washRollers.at],
  ] as const) d.beside('sign', s - 4, 1, 1.6, { text });

  for (const [s, bigLabel] of [
    [ledgesStart, 'BIG LINE'],
    [gardenAt, 'BIG LINE'],
    [bigDropAt, 'BIG LINE'],
    [canyonAt, 'BIG LINE'],
  ] as const) {
    d.beside('sign', s - 5, 1, 1.6, { text: 'EASY' });
    d.beside('sign', s - 5, -1, 1.6, { text: bigLabel });
    for (const ds of [-2, 10, 22]) {
      d.beside('flag', s + ds, 1, 0.5, { variant: 0 });
      d.beside('flag', s + ds, -1, 0.5, { variant: 1 });
    }
  }

  // Lip marker flags on every jump and drop.
  for (const lip of [
    firstDrop.at + 14.8, ledge1.at + 9.0, ledge2.at + 10.5, ledge3.at + 12.0,
    bigDropAt + 16.5, canyonAt + 14.2, tableOne.at + 15, tableTwo.at + 19,
  ]) {
    for (const side of [-1, 1] as const) d.beside('flag', lip, side, 0.5, { variant: 1 });
  }

  // Desert trail marker posts along the mountain route.
  for (let s = 14; s < length; s += 20) {
    for (const side of [-1, 1] as const) d.beside('post', s, side, 0.6, { variant: 1 });
  }

  // Pale stone on the humps of the rock garden, so that a rider sees where they are.
  const pick = random(977);
  const high = (s: number, off: number) => {
    const p = track.beside(s, off);
    return track.ground.height(p.x, p.z);
  };
  const stones: { s: number; off: number }[] = [];
  for (let s = gardenAt + 0.5; s < gardenAt + gardenLen; s += 0.3)
    for (let off = -7.5; off < 3; off += 0.75) {
      const o = off + 0.5 * pick(), hump = high(s, o) - (high(s - 0.7, o) + high(s + 0.7, o)) / 2;
      if (hump < 0.04 || pick() < 0.35 || stones.some((q) => Math.hypot(q.s - s, q.off - o) < 0.95)) continue;
      stones.push({ s, off: o });
      const p = track.beside(s, o);
      d.props.push({ kind: 'made', make: 'garden_stone', x: p.x, z: p.z, heading: 6 * pick(), variant: Math.floor(3 * pick()) });
    }
  dressRazorback({
    track, region: REGION, chuteFrom, chuteTo, canyonAt, washFrom, finishAt: length, out: d.props,
  });

  /** Room to run wide past anything with a trunk. */
  const props = d.props.filter((p) => {
    if (p.kind !== 'tree' && p.make !== 'juniper') return true;
    const { s, off } = track.route.locate(p.x, p.z);
    return off > track.route.halfWidth(s) + 4.8;
  });

  const jump = (from: number, lip: number, land: number, kind: Feature['kind'] = 'table'): Feature => ({ kind, from, lip, land });
  const whoops = (from: number, land: number): Feature => ({ kind: 'whoops', from, lip: from, land });
  const features: Feature[] = [
    jump(firstDrop.at, firstDrop.at + 14.8, firstDrop.at + 24),
    jump(ledge1.at, ledge1.at + 9.0, ledge1.at + 16),
    jump(ledge2.at, ledge2.at + 10.5, ledge2.at + 19),
    jump(ledge3.at, ledge3.at + 12.0, ledge3.at + 22),
    whoops(gardenAt, gardenAt + gardenLen),
    jump(bigDropAt, bigDropAt + 16.5, bigDropAt + 26.5),
    jump(canyonAt, canyonAt + 14.2, canyonAt + 26.8, 'gap'),
    whoops(washRollers.at, washRollers.at + washRollers.shape.length),
    jump(tableOne.at, tableOne.at + 15, tableOne.at + 26),
    jump(tableTwo.at, tableTwo.at + 19, tableTwo.at + 35),
  ].sort((a, b) => a.from - b.from);

  const zones: RazorbackZones = {
    rockGarden: { from: gardenAt, to: gardenAt + gardenLen },
    chute: { from: chuteFrom, to: chuteTo },
    bigDrop: { from: bigDropAt, lip: bigDropAt + 16.5, land: bigDropAt + 26.5 },
    canyonGap: { from: canyonAt, lip: canyonAt + 14.2, land: canyonAt + 26.8 },
    firstLedges: [
      { from: ledge1.at, lip: ledge1.at + 9.0, land: ledge1.at + 16 },
      { from: ledge2.at, lip: ledge2.at + 10.5, land: ledge2.at + 19 },
      { from: ledge3.at, lip: ledge3.at + 12.0, land: ledge3.at + 22 },
    ],
  };

  return {
    features,
    zones,
    map: withSolids({
      ...RAZORBACK_INFO,
      region: REGION, ground: track.ground, offTrack: 'hardpack', beyond, route: track.route,
      spots: [
        { id: 'ridge', name: 'Ridge line', s: Math.round(bend(1).to) },
        { id: 'ledges', name: 'First ledges', s: Math.round(bend(3).from - 24) },
        { id: 'rock-garden', name: 'Rock garden', s: Math.round(bend(4).to + 6) },
        { id: 'chute', name: 'Steep chute', s: Math.round(bend(5).from - 24) },
        { id: 'big-drop', name: 'The big drop', s: Math.round(bend(7).from - 20) },
        { id: 'switchbacks', name: 'Scree switchbacks', s: Math.round(bend(8).to + 6) },
        { id: 'canyon-gap', name: 'Canyon gap', s: Math.round(bend(14).to + 6) },
        { id: 'dry-wash', name: 'Dry wash', s: Math.round(bend(15).from - 14) },
      ],
      props,
      laps: 1,
      parTime: 132,
      grid: [3, 8].flatMap((back) => [6, 3.6, 1.2, -1.2, -3.6, -6].map((off) => track.beside(-back, off))),
    }),
  };
}

/** Finds distance `s` along a westward straight `[from, to]` where `x` crosses `targetX`. */
function routeAtX(line: ReturnType<typeof openLine>, from: number, to: number, targetX: number): number {
  let lo = from, hi = to;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (line.at(mid).x > targetX) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
