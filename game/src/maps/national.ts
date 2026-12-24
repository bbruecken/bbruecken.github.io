/** An outdoor motocross track over forest hills. */
import type { Surface } from '../contracts/bike.ts';
import type { Prop } from '../contracts/map.ts';
import {
  buildTrack, Dresser, lumpsInARow, mound, profile, together, type BuiltMap, type BuiltTrack, type Feature, type Region,
} from './build.ts';
import { closedLine, type Corner } from './line.ts';
import { lumps, random } from './noise.ts';

export const NATIONAL_INFO = {
  id: 'pine-ridge',
  name: 'Pine Ridge',
  blurb: 'Outdoor national. Big hills, deep berms, a mud hole and a flat-out downhill.',
  theme: 'forest',
} as const;

const REGION: Region = { x0: -72, x1: 368, z0: -176, z1: 272 };

const CORNERS: readonly Corner[] = [
  [0, 172, 32], // 0 first corner, wide and banked
  [92, 190, 20], // 1 hairpin, left
  [70, 42, 18], // 2 flat right
  [134, 10, 19], // 3 bermed left, out of the mud
  [146, 132, 45], // 4 kink left, up the hill
  [184, 214, 23], // 5 flat left, sand on the ridge
  [250, 196, 22], // 6 bermed left
  [226, 84, 40], // 7 off-camber sweeper on the way down
  [296, 36, 20], // 8 bermed left
  [276, -84, 23], // 9 bermed left
  [172, -58, 26], // 10 flat right
  [126, -112, 20], // 11 bermed left
  [0, -108, 25], // 12 bermed left, back to the start straight
];

/** Pines everywhere but where bikes go, thicker in clumps, and never in front of the start. */
function wood(track: BuiltTrack, out: Prop[]): void {
  const pick = random(4021);
  const thick = lumps(77, 55);
  for (let x = REGION.x0 + 4; x < REGION.x1 - 4; x += 9)
    for (let z = REGION.z0 + 4; z < REGION.z1 - 4; z += 9) {
      const px = x + pick() * 7;
      const pz = z + pick() * 7;
      const chance = pick();
      const size = pick();
      const variant = Math.floor(pick() * 5);
      const clear = track.clearOf(px, pz);
      const rim = Math.min(px - REGION.x0, REGION.x1 - px, pz - REGION.z0, REGION.z1 - pz) < 40 ? 0.3 : 0;
      if (clear > 9 && chance < 0.36 + rim + 0.4 * thick(px, pz))
        out.push({ kind: 'tree', x: px, z: pz, heading: 6.28 * chance, scale: 0.8 + 0.7 * size, variant });
      else if (clear > 5 && chance > 0.9)
        out.push({ kind: chance > 0.965 ? 'rock' : 'bush', x: px, z: pz, heading: 6.28 * size, scale: 0.6 + 0.8 * size, variant });
    }
}

export function national(): BuiltMap {
  const line = closedLine(CORNERS, 108);
  const { straight, bend } = line;
  const rolling = lumps(11, 62);
  const small = lumps(12, 27);
  const hill = (x: number, z: number, height: number, size: number) => (px: number, pz: number) =>
    height * Math.exp(-((px - x) * (px - x) + (pz - z) * (pz - z)) / (size * size));
  const hills = [
    hill(218, 226, 21, 88), hill(330, 20, 9, 70), hill(96, 14, -5, 48), hill(60, 215, 6, 60), hill(180, -20, 5, 40),
    hill(-60, 60, 7, 60), hill(360, 150, 14, 70), hill(250, -170, 10, 70),
  ];
  const natural = (x: number, z: number) =>
    hills.reduce((h, f) => h + f(x, z), 0) + 2 * rolling(x, z) + 0.5 * small(x, z);

  const from = (i: number, m: number) => straight(i).from + m;
  const outside = (i: number, height: number) => {
    const { from: a, to, turn } = bend(i);
    return { from: a, to, side: -turn as 1 | -1, height };
  };
  const on = (surface: Surface, a: number, to: number) => ({ from: a, to, surface });
  const round = (i: number, amount: number) => ({ from: bend(i).from, to: bend(i).to, amount });
  // Lips are where a shape stops climbing.
  const tabletop = { at: from(1, 30), shape: mound(2.4, 12, 9, 18) };
  const whoops = { at: from(3, 18), shape: lumpsInARow(11, 4, 0.45) };
  const stepUp = { at: from(4, 20), shape: profile([[0, 0], [5, 0.7], [10, 2.5], [10.6, 2.5], [14, 1.7], [18, 3.4], [22, 3.4], [62, 0]], 1) };
  const stepDown = { at: from(6, 6), shape: profile([[0, 0], [16, 1.4], [21, 2.5], [22, 2.5], [28, 0.9], [44, 0]], 1) };
  const triple = {
    at: from(8, 24),
    shape: together([0, mound(2.6, 12, 0.5, 7)], [15.5, lumpsInARow(1, 9, 1.1)], [24, mound(2.6, 7, 1, 18)]),
  };
  const double = { at: from(9, 17), shape: together([0, mound(2.1, 10.5, 0.5, 6)], [15, mound(2, 6, 1, 15)]) };
  const rollers = { at: from(10, 6), shape: lumpsInARow(4, 8.5, 0.9) };
  const bigTable = { at: from(11, 26), shape: mound(3, 14, 12, 21) };
  const finish = { at: from(12, 22), shape: mound(2.2, 12, 8, 17) };

  const checkpoints = [
    0, bend(0).to + 2, bend(1).to + 2, bend(2).to, bend(3).to + 2, bend(4).to, bend(5).to, bend(6).to - 4, bend(7).to,
    bend(8).to + 2, bend(9).to + 2, bend(10).to - 2, bend(11).to + 2, bend(12).to + 2,
  ];
  const track = buildTrack({
    line, region: REGION, natural, halfWidth: 6, blend: 9, smoothing: 18,
    wider: [{ from: -20, to: bend(0).from, amount: 3, ease: 30 }],
    shapes: [tabletop, whoops, stepUp, stepDown, triple, double, rollers, bigTable, finish],
    berms: [
      outside(0, 3.6), outside(1, 4.4), outside(3, 4.4), outside(6, 4.4), outside(8, 4), outside(9, 4.4),
      outside(11, 3), outside(12, 4),
    ],
    camber: [round(7, -0.1), round(5, -0.04)],
    ruts: [round(1, 0.05), round(2, 0.06), round(3, 0.05), round(6, 0.04), round(9, 0.05), round(10, 0.04), round(12, 0.05)],
    surface: 'loam',
    surfaces: [
      on('hardpack', bend(12).to + 14, line.length + bend(0).from - 25),
      on('mud', bend(2).from + 8, straight(2).to - 4),
      on('hardpack', whoops.at - 8, bend(4).from),
      on('sand', bend(5).from - 10, straight(5).to),
      on('hardpack', straight(6).from + 8, bend(7).to),
      on('sand', rollers.at, straight(10).to - 4),
    ],
    offTrack: 'grass', checkpoints,
  });

  // ---- Beside the track ----
  const d = new Dresser(track);
  const { length } = line;
  d.over('gate', 0, 0, { text: 'START · FINISH' });
  d.over('gate', finish.at + 16, 0, { text: 'PINE RIDGE' });
  d.row('fence', length - 60, length + 30, 2.5, 1, 1.5);
  d.row('fence', length - 60, length + 30, 2.5, -1, 1.5);
  for (const s of [22, 38, 54]) d.beside('stand', s, -1, 7, { turn: Math.PI / 2 });
  for (const s of [-50, -44, -38, -32, -20, -14]) d.beside('tent', length + s, -1, 6, { turn: Math.PI / 2, variant: -s % 3 });
  for (const s of [40, 46, 52, 58]) d.beside('banner', s, 1, 1, { text: 'MOTO' });
  for (let i = 0; i < CORNERS.length; i++) {
    const { from: a, to, turn } = bend(i);
    if (i !== 4) for (const back of [14, 8]) d.beside('arrow', a - back, -turn as 1 | -1, 1.5, { variant: turn > 0 ? 0 : 1 });
    d.row('bale', a + 4, to - 4, 2, -turn as 1 | -1, 1.6);
    d.row('tyres', (a + to) / 2 - 3, (a + to) / 2 + 3, 1.5, turn as 1 | -1, 0.6);
  }
  for (const [text, shape] of [
    ['TABLETOP', tabletop], ['WHOOPS', whoops], ['STEP-UP', stepUp], ['STEP-DOWN', stepDown], ['TRIPLE', triple],
    ['DOUBLE', double], ['ROLLERS', rollers], ['BIG TABLE', bigTable],
  ] as const) {
    d.beside('sign', shape.at - 3, 1, 1.2, { text });
    for (const side of [1, -1] as const) d.beside('flag', shape.at + 1, side, 0.6, { variant: 1 });
  }
  for (const [shape, lip] of [[tabletop, 12], [stepUp, 10], [stepDown, 21], [triple, 12], [double, 10.5], [bigTable, 14], [finish, 12]] as const)
    for (const side of [1, -1] as const) d.beside('post', shape.at + lip, side, 0.3);
  d.beside('sign', bend(2).from, -1, 1.2, { text: 'MUD' });
  for (let s = 0; s < length; s += 12)
    for (const side of [1, -1] as const) d.beside('post', s, side, 0.5, { variant: 1 });
  wood(track, d.props);

  const jump = (shape: { at: number }, lip: number, land: number, kind: Feature['kind'] = 'gap'): Feature =>
    ({ kind, from: shape.at, lip: shape.at + lip, land: shape.at + land });
  return {
    features: [
      jump(tabletop, 12, 22, 'table'), { kind: 'whoops', from: whoops.at, lip: whoops.at, land: whoops.at + whoops.shape.length },
      jump(stepUp, 10.3, 19.5), jump(stepDown, 21.6, 30, 'table'), jump(triple, 12.4, 33), jump(double, 10.9, 23),
      { kind: 'whoops', from: rollers.at, lip: rollers.at, land: rollers.at + rollers.shape.length },
      jump(bigTable, 14, 27, 'table'), jump(finish, 12, 21, 'table'),
    ],
    map: {
      ...NATIONAL_INFO,
      region: REGION, ground: track.ground, offTrack: 'grass', route: track.route,
      spots: [
        { id: 'hairpin', name: 'Hairpin', s: bend(0).to },
        { id: 'tabletop', name: 'Tabletop', s: bend(1).to + 2 },
        { id: 'mud', name: 'Mud hole', s: bend(2).from - 14 },
        { id: 'whoops', name: 'Whoops', s: bend(3).to + 2 },
        { id: 'step-up', name: 'Step-up', s: bend(4).from - 4 },
        { id: 'downhill', name: 'Downhill', s: bend(6).to - 6 },
        { id: 'triple', name: 'Triple', s: bend(8).to - 6 },
        { id: 'double', name: 'Double', s: bend(9).to - 6 },
        { id: 'big-table', name: 'Big table', s: bend(11).to },
      ],
      props: d.props, laps: 3, parTime: 108,
      grid: [3, 8].flatMap((back) => [6, 3.6, 1.2, -1.2, -3.6, -6].map((off) => track.beside(-back, off))),
    },
  };
}
