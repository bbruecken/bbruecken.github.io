/** Open desert: a loose loop over dunes and a mesa, with jumps to find all round it. */
import type { Surface } from '../contracts/bike.ts';
import type { MapDef } from '../contracts/map.ts';
import { smoothstep } from '../sim/math.ts';
import {
  buildTrack, Dresser, lumpsInARow, mound, profile, together, type BuiltMap, type Feature, type Loose, type Region, leap,
} from './build.ts';
import { withSolids } from './solids.ts';
import { closedLine, type Corner } from './line.ts';
import { lumps, random } from './noise.ts';

export const DESERT_INFO: Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'> = {
  id: 'dust-bowl',
  name: 'Dust Bowl',
  blurb: 'Desert freeride. A fast, wide loop over dunes and off a mesa, and plenty to find away from it.',
  theme: 'desert',
};

const REGION: Region = { x0: -96, x1: 384, z0: -192, z1: 288 };

const CORNERS: readonly Corner[] = [
  [0, 160, 45], // 0 left
  [112, 214, 42], // 1 left
  [150, 112, 38], // 2 right, up the mesa
  [250, 122, 40], // 3 left, on top
  [286, -20, 48], // 4 bend left
  [226, -118, 45], // 5 left
  [120, -62, 38], // 6 right
  [58, -146, 36], // 7 left
  [0, -134, 30], // 8 left, home
];

/** Jumps away from the loop. The hip's landing faces 35 degrees left of its take-off. */
export const PLAYGROUND: readonly Loose[] = [
  { x: 72, z: -12, heading: 0, halfWidth: 4, sides: 4, shape: mound(2.5, 12, 0.5, 6) },
  { x: 73, z: 12, heading: 0.61, halfWidth: 9, sides: 6, shape: mound(2.5, 7, 2, 18) },
  // A long double, ridden towards -Z.
  { x: 330, z: 230, heading: Math.PI, halfWidth: 5, sides: 5, shape: together([0, mound(3, 14, 0.5, 8)], [23, mound(2.8, 8, 2, 22)]) },
  // A table and a step-up in one line, west of the start.
  { x: -52, z: -110, heading: 0, halfWidth: 5, sides: 5, shape: mound(2.4, 12, 8, 17) },
  { x: -52, z: -40, heading: 0, halfWidth: 6, sides: 6, shape: profile([[0, 0], [5, 0.7], [10, 2.4], [10.6, 2.4], [14, 1.6], [19, 3.2], [24, 3.2], [50, 0]], 1) },
];

/** On a jump away from the loop, its run-up or its run-out: worked dirt, since sand would eat the speed. */
const packed = (x: number, z: number) => PLAYGROUND.some((l) => {
  const u = (x - l.x) * Math.sin(l.heading) + (z - l.z) * Math.cos(l.heading);
  const v = Math.abs((x - l.x) * Math.cos(l.heading) - (z - l.z) * Math.sin(l.heading));
  return v < l.halfWidth + 1.5 && u > -30 && u < l.shape.length + 12;
});

export function desert(): BuiltMap {
  const line = closedLine(CORNERS, 118);
  const { straight, bend } = line;
  const broad = lumps(31, 90);
  const drift = lumps(32, 70);
  const sandy = lumps(33, 75);
  const ripple = lumps(34, 24);
  /** 0 on the hard pans, 1 deep in the dunes. */
  const dunes = (x: number, z: number) => smoothstep(-0.3, 0.3, sandy(x + 26 * drift(z, x), z + 26 * drift(x, z)) + 0.3 * ripple(z, x));
  const natural = (x: number, z: number) => {
    // Long ridges that wander, with a flat top to none of them.
    const wave = Math.sin((0.82 * x + 0.57 * z) * 0.118 + 2.4 * drift(x, z));
    const ridge = (0.5 + 0.5 * wave) * (0.5 + 0.5 * wave);
    const mesa = 14 * (1 - smoothstep(56, 98, Math.hypot(x - 252, (z - 144) * 0.95)));
    const crater = Math.hypot(x - 178, z - 14) / 34;
    const bowl = crater < 1 ? -5.5 * (1 - crater * crater) * (1 - crater * crater) : 0;
    // No dunes on the mesa, nor where a fast bend would cross one.
    const calm = smoothstep(75, 115, Math.hypot(x - 252, z - 144)) * smoothstep(40, 90, Math.hypot(x - 276, z + 28));
    return 2.2 * broad(x, z) + 0.35 * ripple(x, z) + mesa + bowl + 4.2 * ridge * dunes(x, z) * calm;
  };

  const from = (i: number, m: number) => straight(i).from + m;
  const table = { at: from(0, 2), shape: leap({ height: 2.4, up: 19, deck: 9, slope: 0.27, out: 12, dip: 0.8, back: 14 }) };
  const kicker = { at: straight(3).from + 4, shape: leap({ height: 0.8, up: 11, deck: 0.5, slope: 0.12, out: 5 }) };
  const bigDouble = {
    at: from(4, 6),
    // Shallow between the tops: coming up short costs speed, not the ride.
    shape: together([0, mound(2.4, 17, 0.6, 14)], [17, profile([[0, 0], [1, 1.4], [5, 1.4], [10, 2.3], [12, 2.3], [19, 2.2], [20, 0]], 0.8)],
      [33, leap({ height: 2.2, up: 1, deck: 5, slope: 0.27, out: 12, dip: 0.9, back: 16 })]),
  };
  const rollers = { at: from(5, 14), shape: lumpsInARow(3, 14, 0.9) };
  const whoops = { at: from(6, 10), shape: lumpsInARow(8, 5, 0.5) };
  const finish = { at: from(8, 18), shape: leap({ height: 2.1, up: 21, deck: 13, slope: 0.24, out: 13, dip: 1, back: 20 }) };

  const outside = (i: number, height: number) =>
    ({ from: bend(i).from, to: bend(i).to, side: -bend(i).turn as 1 | -1, height, ease: 14 });
  const checkpoints = [
    0, bend(0).to + 1, bend(1).to + 1, bend(2).from, bend(3).to - 14,
    ...[4, 5, 6, 7, 8].map((i) => bend(i).to + 1),
  ];
  const on = (surface: Surface, a: number, to: number) => ({ from: a, to, surface });
  const track = buildTrack({
    line, region: REGION, natural, halfWidth: 7.5, blend: 9, smoothing: 16,
    shapes: [table, kicker, bigDouble, rollers, whoops, finish],
    berms: [outside(0, 3.4), outside(1, 4), outside(2, 3.4), outside(3, 3), outside(4, 2.6), outside(5, 4), outside(7, 4.2), outside(8, 4)],
    camber: [6, 4].map((i) => ({ from: bend(i).from, to: bend(i).to, amount: -0.06 * bend(i).turn })),
    surface: 'hardpack',
    surfaces: [
      on('loam', bend(1).from, bend(1).to), on('loam', bend(4).from, bend(4).to),
      on('loam', rollers.at - 6, straight(5).to), on('sand', bend(6).from, whoops.at + 24), on('loam', bend(7).from, bend(8).to),
    ],
    offTrack: 'sand', wild: (x, z) => (packed(x, z) ? 'loam' : dunes(x, z) > 0.35 ? 'sand' : 'hardpack'),
    loose: PLAYGROUND, checkpoints,
  });

  const d = new Dresser(track);
  d.gate(0, 'START · FINISH');
  d.gate(finish.at + 23, 'DUST BOWL');
  for (const s of [-24, -18, -12]) d.beside('tent', line.length + s, 1, 5, { turn: -Math.PI / 2, variant: -s % 3 });
  for (let i = 0; i < CORNERS.length; i++) {
    const { from: a, to, turn } = bend(i);
    for (const back of [16, 9]) d.beside('arrow', a - back, -turn as 1 | -1, 1.5, { variant: turn > 0 ? 0 : 1 });
    for (let s = a + 6; s < to - 4; s += 9) d.beside('flag', s, -turn as 1 | -1, 1.5, { variant: i % 3 });
    d.row('tyres', (a + to) / 2 - 3, (a + to) / 2 + 3, 1.5, turn as 1 | -1, 0.8);
  }
  for (const [text, s] of [
    ['TABLETOP', table.at], ['LEAP', kicker.at], ['BIG DOUBLE', bigDouble.at], ['ROLLERS', rollers.at], ['WHOOPS', whoops.at],
  ] as const) d.beside('sign', s - 3, 1, 1.5, { text });
  for (const [shape, lip] of [[table, 19], [kicker, 11], [bigDouble, 17], [finish, 21]] as const)
    for (const side of [1, -1] as const) d.beside('flag', shape.at + lip, side, 0.4, { variant: 1 });
  for (let s = 0; s < line.length; s += 15) for (const side of [1, -1] as const) d.beside('post', s, side, 0.6, { variant: 1 });
  // Flags at the lips of the jumps away from the loop.
  for (const l of PLAYGROUND) {
    const lip = l.halfWidth > 8 ? 7 : 11;
    for (const side of [1, -1]) {
      const v = side * (l.halfWidth + l.sides + 0.5);
      d.props.push({
        kind: 'flag', heading: l.heading, variant: 2,
        x: l.x + lip * Math.sin(l.heading) + v * Math.cos(l.heading), z: l.z + lip * Math.cos(l.heading) - v * Math.sin(l.heading),
      });
    }
  }
  // Rocks and scrub, thinly, and clear of every jump and its run-up.
  const pick = random(907);
  const open = (x: number, z: number) => PLAYGROUND.every((l) => {
    const u = (x - l.x) * Math.sin(l.heading) + (z - l.z) * Math.cos(l.heading);
    const v = Math.abs((x - l.x) * Math.cos(l.heading) - (z - l.z) * Math.sin(l.heading));
    return v > l.halfWidth + l.sides + 4 || u < -50 || u > l.shape.length + 45;
  });
  for (let x = REGION.x0 + 5; x < REGION.x1 - 5; x += 13)
    for (let z = REGION.z0 + 5; z < REGION.z1 - 5; z += 13) {
      const [px, pz, chance, size] = [x + pick() * 11, z + pick() * 11, pick(), pick()];
      if (chance > 0.42 || track.clearOf(px, pz) < 8 || !open(px, pz) || Math.hypot(px - 178, pz - 14) < 40) continue;
      const kind = chance < 0.1 ? 'rock' : chance < 0.14 ? 'tree' : 'bush';
      d.props.push({ kind, x: px, z: pz, heading: 6.28 * size, scale: 0.6 + 1.1 * size, variant: Math.floor(chance * 1000) % 5 });
    }

  const jump = (shape: { at: number }, lip: number, land: number, kind: Feature['kind'] = 'gap'): Feature =>
    ({ kind, from: shape.at, lip: shape.at + lip, land: shape.at + land });
  const waves = (s: typeof rollers): Feature => ({ kind: 'whoops', from: s.at, lip: s.at, land: s.at + s.shape.length });
  return {
    features: [
      jump(table, 19, 30, 'table'), jump(kicker, 11.3, 26), jump(bigDouble, 17.4, 37), waves(rollers), waves(whoops),
      jump(finish, 21, 36, 'table'),
    ],
    map: withSolids({
      ...DESERT_INFO,
      region: REGION, ground: track.ground, offTrack: 'sand', route: track.route,
      spots: [
        { id: 'tabletop', name: 'Tabletop', s: bend(0).to - 8 },
        { id: 'mesa', name: 'Mesa', s: bend(2).from },
        { id: 'leap', name: 'Leap', s: bend(3).to - 14 },
        { id: 'double', name: 'Big double', s: bend(4).to - 10 },
        { id: 'whoops', name: 'Sand whoops', s: bend(6).to - 4 },
      ],
      props: d.props, laps: 2, parTime: 78,
      grid: [3, 8].flatMap((back) => [6, 3, 0, -3, -6].map((off) => track.beside(-back, off))),
    }),
  };
}
