/** Down a mountain: from a snowy summit along the ridge, over rock and through the pines to the valley. */
import type { Surface } from '../contracts/bike.ts';
import type { MapDef, Prop } from '../contracts/map.ts';
import { clamp, smoothstep } from '../sim/math.ts';
import {
  buildTrack, Dresser, leap, lumpsInARow, mound, profile, together, type BuiltMap, type BuiltTrack, type Feature, type Loose, type Region,
} from './build.ts';
import { withSolids } from './solids.ts';
import { openLine, type Corner } from './line.ts';
import { lumps, random } from './noise.ts';

export const MOUNTAIN_INFO: Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'> = {
  id: 'snowline',
  name: 'Snowline',
  blurb: 'One long ride down a mountain. Snow, rock, pines and a big drop into the valley.',
  theme: 'alpine',
};

const REGION: Region = { x0: -24, x1: 408, z0: 0, z1: 544 };

/** From the summit in one corner: +X is east, along the ridge, and +Z the way down. */
const POINTS: readonly Corner[] = [
  [6, 66, 0],
  [180, 48, 110], // 1 kink right on the ridge
  [366, 70, 28], // 2 right, off the ridge
  [366, 186, 22], // 3 right
  [258, 196, 17], // 4 and 5, a hairpin left
  [258, 232, 17],
  [366, 238, 17], // 6 and 7, a hairpin right
  [366, 274, 17],
  [258, 280, 17], // 8 and 9, a hairpin left
  [258, 316, 17],
  [368, 322, 17], // 10 and 11, a hairpin right, to the shelf
  [368, 357, 17],
  [200, 362, 90], // 12 along the shelf
  [40, 378, 18], // 13 and 14, a hairpin left into the trees
  [40, 416, 18],
  [120, 408, 44], // 15 to 18, from side to side between the pines
  [186, 431, 40],
  [256, 420, 40],
  [318, 444, 34],
  [374, 438, 19], // 19 and 20, a hairpin right, out of the trees
  [374, 478, 19],
  [150, 502, 120], // 21 over the meadow
  [-12, 506, 0],
];

/** Heights between points, eased into one another without a kink. */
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

/** The mountain from north to south, at its west end and at its east end. */
const WEST = slope([[-420, 6], [-200, 58], [-60, 124], [0, 151], [38, 173], [60, 181], [84, 175], [160, 141], [250, 103], [310, 78], [378, 50], [416, 37], [450, 23], [480, 10], [506, 4], [560, 1], [700, 0]]);
const EAST = slope([[-420, 4], [-200, 44], [-60, 104], [0, 130], [40, 154], [60, 160], [76, 156.5], [96, 148.5], [182, 108], [228, 100], [275, 90], [318, 77], [358, 63], [400, 46], [438, 33], [478, 25], [510, 20], [560, 13], [700, 6]]);

/** Where the creek runs, how deep and how wide. */
const creek = (z: number) => 176 + 13 * Math.sin(z / 34);

const broad = lumps(71, 88);
const small = lumps(72, 29);
const crags = lumps(73, 380);
const teeth = lumps(74, 130);

/** The bare mountain, on the map. */
function natural(x: number, z: number): number {
  const across = clamp((x - 40) / 330, 0, 1);
  // Low down the ground falls to the west in one step, off a terrace.
  const low = smoothstep(448, 484, z);
  const east = across + (0.3 * across + 0.7 * smoothstep(244, 318, x) - across) * low;
  const calm = 1 - 0.75 * smoothstep(455, 490, z);
  const away = (x - creek(z)) / 8;
  const dip = Math.exp(-away * away) * (1.2 * smoothstep(255, 300, z) + 4.3 * smoothstep(384, 408, z)) * (1 - smoothstep(438, 476, z));
  return WEST(z) * (1 - east) + EAST(z) * east + (3.4 * broad(x, z) + 0.8 * small(x, z)) * calm - dip;
}

/** Past its edges: down on all sides, then up again to other peaks, a good kilometre away. */
function beyond(x: number, z: number): number {
  const cx = clamp(x, REGION.x0, REGION.x1), cz = clamp(z, REGION.z0, REGION.z1);
  const away = Math.hypot(x - cx, z - cz);
  const foot = 1 - smoothstep(60, 470, away);
  const [a, b, c] = [sharp(crags(x, z)), sharp(teeth(x, z)), sharp(teeth(z * 2.3, x * 2.3))];
  const height = (18 + 150 * a * (0.3 + 0.7 * b) + 34 * b * c) * (1 + 0.45 * smoothstep(650, 1250, away));
  return natural(cx, z) * foot + height * smoothstep(230, 980, away);
}
/** Ridge lines where the noise crosses nought. */
const sharp = (n: number) => (1 - Math.abs(n)) * (1 - Math.abs(n));

/** Snow lies above this, give or take; under it bare rock, then grass. */
export const SNOWLINE = 98;
/** What the bare mountain is made of. Its heights are read off a coarse net, as this is asked for every spot of the map. */
function covering(): (x: number, z: number) => Surface {
  const step = 4, x0 = REGION.x0 - 24, z0 = REGION.z0 - 24;
  const wide = Math.ceil((REGION.x1 + 24 - x0) / step) + 1, deep = Math.ceil((REGION.z1 + 24 - z0) / step) + 1;
  const net = Float64Array.from({ length: wide * deep }, (_, k) => {
    const x = x0 + (k % wide) * step, z = z0 + Math.floor(k / wide) * step;
    return natural(x, z) + 6 * small(z, x);
  });
  return (x, z) => {
    const u = clamp((x - x0) / step, 0, wide - 1.001), w = clamp((z - z0) / step, 0, deep - 1.001);
    const i = Math.floor(u), j = Math.floor(w), a = u - i, k = j * wide + i;
    const near = net[k]! + (net[k + 1]! - net[k]!) * a, far = net[k + wide]! + (net[k + wide + 1]! - net[k + wide]!) * a;
    const h = near + (far - near) * (w - j);
    if (h > SNOWLINE) return 'loam';
    // Wet stones in the bed of the creek.
    if (z > 356 && Math.abs(x - creek(z)) < 1.6) return 'mud';
    return h > 80 ? 'hardpack' : 'grass';
  };
}

/** Kickers down the open snow under the ridge, each landing on the slope. */
export const BOWL: readonly Loose[] = [
  { x: 96, z: 112, heading: 0.15, halfWidth: 4, sides: 4, shape: mound(1.5, 11, 1, 9) },
  { x: 160, z: 150, heading: -0.1, halfWidth: 5, sides: 4, shape: mound(1.9, 13, 1, 11) },
  { x: 74, z: 196, heading: 0.2, halfWidth: 5, sides: 4, shape: mound(1.7, 12, 1, 10) },
  { x: 128, z: 246, heading: 0, halfWidth: 5, sides: 5, shape: mound(2, 13, 2, 12) },
];
const inBowl = (x: number, z: number, side: number) => BOWL.some((l) => {
  const u = (x - l.x) * Math.sin(l.heading) + (z - l.z) * Math.cos(l.heading);
  const v = Math.abs((x - l.x) * Math.cos(l.heading) - (z - l.z) * Math.sin(l.heading));
  return v < l.halfWidth + l.sides + side && u > -40 && u < l.shape.length + 45;
});

/** Three kinds of pine are enough, as each is a draw of its own. Pines below, thinning out upwards; boulders where there are none. */
function dress(track: BuiltTrack, out: Prop[]): void {
  const pick = random(6203);
  const thick = lumps(75, 48);
  for (let x = REGION.x0 + 4; x < REGION.x1 - 4; x += 9)
    for (let z = REGION.z0 + 4; z < REGION.z1 - 4; z += 9) {
      const px = x + pick() * 7, pz = z + pick() * 7;
      const chance = pick(), size = pick(), variant = Math.floor(pick() * 3);
      const clear = track.clearOf(px, pz), h = track.natural(px, pz);
      if (clear < 5 || inBowl(px, pz, 4)) continue;
      // Dense round the lower track, open on the meadow, single trees up to the snow.
      const woods = smoothstep(92, 58, h) * (0.32 + 0.5 * smoothstep(372, 392, pz) + 0.45 * thick(px, pz)) * (1 - smoothstep(462, 476, pz)) + 0.22 * smoothstep(505, 520, pz);
      if (clear > (h < 60 ? 6 : 9) && chance < woods && Math.abs(px - creek(pz)) > 5)
        out.push({ kind: 'tree', x: px, z: pz, heading: 6.28 * chance, scale: (0.8 + 0.6 * size) * (h > 66 ? 0.75 : 1), variant });
      else if (chance > 1 - 0.09 * smoothstep(60, 84, h) - 0.02)
        out.push({ kind: 'rock', x: px, z: pz, heading: 6.28 * size, scale: 0.7 + 2.1 * size * size, variant: (h > 90 ? 2 : 0) + variant % 2 });
      else if (h < 72 && chance > 0.93) out.push({ kind: 'bush', x: px, z: pz, heading: 6.28 * size, scale: 0.5 + 0.6 * size, variant });
    }
}

/** Big rocks close along both sides of a stretch, well clear of the lane. */
function boulders(track: BuiltTrack, from: number, to: number, out: Prop[]): void {
  const pick = random(88);
  for (let s = from; s < to; s += 2.6)
    for (const side of [1, -1]) {
      const size = 0.9 + 2 * pick() * pick(), more = pick() * 7;
      const p = track.beside(s + pick() * 2, side * (track.route.halfWidth(s) + 4.3 + 0.7 * size + more));
      out.push({ kind: 'rock', x: p.x, z: p.z, heading: 6.28 * pick(), scale: size, variant: Math.floor(pick() * 2) });
    }
}

export function mountain(): BuiltMap {
  const line = openLine(POINTS, 34, 92);
  const { straight, bend, length } = line;
  const outside = (i: number, height: number) => {
    const { from, to, turn } = bend(i);
    return { from, to, side: -turn as 1 | -1, height };
  };
  /** The two halves of a hairpin and the bit between them are one berm. */
  const hairpin = (i: number, height: number) => ({ ...outside(i, height), to: bend(i + 1).to });
  const on = (surface: Surface, from: number, to: number) => ({ from, to, surface });

  const ridgeTable = { at: 62, shape: leap({ height: 1.9, up: 20, deck: 12, slope: 0.25, out: 14, dip: 0.4, back: 10 }) };
  const rollers = { at: bend(1).to + 12, shape: lumpsInARow(3, 14, 0.8) };
  const drop = { at: bend(2).to + 4, shape: profile([[0, 0], [8, 0.45], [16, 1.6], [24, 1.7], [36, 1.2], [58, 0]], 1) };
  const garden = { at: bend(11).to + 26, shape: together([0, lumpsInARow(3, 5.2, 0.34)], [17, lumpsInARow(4, 4.1, 0.28)], [36, lumpsInARow(3, 6, 0.4)]) };
  const ravine = { at: bend(12).to - 12, shape: profile([[0, 0], [5, 0.25], [10, 1], [15, 2.2], [15.6, 2.2], [18.4, 0.9], [24, 0.8], [33, 1.4], [38, 1.3], [60, 0]], 0.8) };
  const hop = { at: bend(16).to + 4, shape: leap({ height: 1.1, up: 13, deck: 4, slope: 0.2, out: 8 }) };
  const big = { at: straight(20).from + 14, shape: profile([[0, 0], [11, 0.9], [22, 2.9], [23, 2.9], [33, 1.1], [46, 0.25], [62, 0]], 1) };
  const finish = { at: length - 78, shape: leap({ height: 2.3, up: 20, deck: 14, slope: 0.2, out: 12, dip: 1.1, back: 14 }) };

  const checkpoints = [
    0, bend(1).to, bend(2).from + 6, bend(3).to, bend(5).to, bend(7).to, bend(9).to, bend(11).to, ravine.at - 45, bend(13).from - 40, bend(14).to, bend(16).to - 14, bend(18).to, bend(20).to, bend(21).from,
  ];
  const track = buildTrack({
    line, region: REGION, margin: 20, natural, halfWidth: 5.5, blend: 22, smoothing: 30,
    wider: [
      { from: -30, to: 40, amount: 2.5, ease: 30 }, { from: drop.at, to: bend(3).from, amount: 1.5, ease: 20 },
      { from: ravine.at, to: ravine.at + 54, amount: 4.5, ease: 20 }, { from: big.at, to: length, amount: 2, ease: 25 },
    ],
    shapes: [ridgeTable, rollers, drop, garden, hop, big, finish],
    partly: [{ ...ravine, from: -3, to: 20, ease: 3.5 }],
    berms: [
      outside(2, 3), outside(3, 3.6), hairpin(4, 4), hairpin(6, 4), hairpin(8, 3.4), hairpin(10, 3), hairpin(13, 3.2),
      outside(15, 2), outside(16, 2.4), outside(17, 2.4), outside(18, 2.4), hairpin(19, 3.8),
    ],
    surface: 'hardpack',
    // Loam is snow here.
    surfaces: [on('loam', line.from, bend(6).from + 10), on('mud', ravine.at + 19, ravine.at + 25)],
    offTrack: 'grass', wild: covering(), loose: BOWL, checkpoints,
  });

  const d = new Dresser(track);
  d.gate(0, 'START');
  d.gate(length, 'FINISH');
  for (const s of [-24, -17, 14]) d.beside('tent', s, -1, 5.6, { turn: Math.PI / 2, variant: Math.abs(s) % 3 });
  for (const side of [1, -1] as const) {
    d.row('fence', -20, 6, 2.5, side, 1);
    d.row('fence', length - 40, length + 40, 2.5, side, 1.5);
    for (const s of [6, 12, 18]) d.beside('banner', length + s, side, 0.6, { text: 'MOTO' });
  }
  for (const s of [length - 26, length - 8, length + 26]) d.beside('stand', s, 1, 6.6, { turn: -Math.PI / 2 });
  // Where a mistake would end over the edge.
  d.row('fence', 118, 150, 2.5, 1, 1.5);
  d.row('fence', bend(12).to + 60, bend(12).to + 95, 2.5, 1, 1.5);
  for (const i of [2, 3, 4, 6, 8, 10, 13, 15, 16, 17, 18, 19]) {
    const { from, turn } = bend(i);
    const two = [4, 6, 8, 10, 13, 19].includes(i), out = -turn as 1 | -1, to = bend(two ? i + 1 : i).to;
    for (const back of two ? [15, 9] : [9]) d.beside('arrow', from - back, out, 1.3, { variant: turn > 0 ? 0 : 1 });
    if (two) d.row('bale', from + 6, to - 4, 2, out, 1.4, { variant: 0 });
    else for (const s of [from + 4, (from + to) / 2, to - 4]) d.beside('flag', s, out, 1, { variant: i % 3 });
  }
  for (const [text, s] of [
    ['RIDGE', ridgeTable.at], ['THE DROP', drop.at], ['ROCK GARDEN', garden.at], ['CREEK GAP', ravine.at], ['LONG WAY DOWN', big.at],
  ] as const) d.beside('sign', s - 3, 1, 1.2, { text });
  d.beside('sign', ravine.at - 3, -1, 1.2, { text: 'EASY LINE' });
  for (const [shape, lip] of [[ridgeTable, 20], [drop, 17], [ravine, 15], [hop, 13], [big, 23], [finish, 20]] as const)
    for (const side of [1, -1] as const) d.beside('flag', shape.at + lip, side, 0.4, { variant: 1 });
  // Poles that show the way in snow and mist.
  for (let s = 10; s < length; s += 15) for (const side of [1, -1] as const) d.beside('post', s, side, 0.5, { variant: 1 });
  for (const l of BOWL)
    for (const side of [1, -1]) {
      const u = l.shape.length / 2, v = side * (l.halfWidth + l.sides + 0.5);
      d.props.push({
        kind: 'flag', heading: l.heading, variant: 2,
        x: l.x + u * Math.sin(l.heading) + v * Math.cos(l.heading), z: l.z + u * Math.cos(l.heading) - v * Math.sin(l.heading),
      });
    }
  // The edge of the wood, close to the lane.
  const pick = random(415);
  for (let s = bend(13).to; s < bend(19).from; s += 5 + 4 * pick())
    for (const side of [1, -1] as const)
      if (pick() < 0.75) d.beside('tree', s, side, 5.4 + 3 * pick(), { variant: Math.floor(pick() * 3), scale: 0.85 + 0.5 * pick(), turn: 6 * pick() });
  boulders(track, garden.at - 8, garden.at + 66, d.props);
  dress(track, d.props);

  const jump = (shape: { at: number }, lip: number, land: number, kind: Feature['kind'] = 'gap'): Feature =>
    ({ kind, from: shape.at, lip: shape.at + lip, land: shape.at + land });
  const waves = (s: typeof rollers): Feature => ({ kind: 'whoops', from: s.at, lip: s.at, land: s.at + s.shape.length });
  return {
    features: [
      jump(ridgeTable, 20, 33, 'table'), waves(rollers), jump(drop, 17, 28, 'table'), waves(garden), jump(ravine, 15.4, 34),
      jump(hop, 13, 19, 'table'), jump(big, 23, 38, 'table'), jump(finish, 20, 35, 'table'),
    ],
    map: withSolids({
      ...MOUNTAIN_INFO,
      region: REGION, ground: track.ground, offTrack: 'grass', beyond, route: track.route,
      spots: [
        { id: 'drop', name: 'The drop', s: bend(2).from + 6 },
        { id: 'switchbacks', name: 'Switchbacks', s: bend(3).to },
        { id: 'rocks', name: 'Rock garden', s: bend(11).to },
        { id: 'creek', name: 'Creek gap', s: ravine.at - 45 },
        { id: 'pines', name: 'Pines', s: bend(14).to },
        { id: 'long-drop', name: 'Long way down', s: bend(20).to - 6 },
        { id: 'meadow', name: 'Meadow', s: bend(21).from },
      ],
      props: d.props, laps: 1, parTime: 130,
      grid: [3, 8].flatMap((back) => [6, 3.6, 1.2, -1.2, -3.6, -6].map((off) => track.beside(-back, off))),
    }),
  };
}
