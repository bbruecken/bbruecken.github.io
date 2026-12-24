/** An indoor supercross track: flat floor, tight lanes, bowls at both ends. */
import type { MapDef } from '../contracts/map.ts';
import {
  buildTrack, Dresser, lumpsInARow, mound, together, type BuiltMap, type Feature, type Region, type Shape,
} from './build.ts';
import { closedLine, type Corner } from './line.ts';

export const SUPERCROSS_INFO: Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'> = {
  id: 'stadium-cross',
  name: 'Stadium Cross',
  blurb: 'Indoor supercross. Rhythm lanes, a triple, whoops and bowl turns, with no room to rest.',
  theme: 'stadium',
};

const REGION: Region = { x0: -24, x1: 88, z0: -88, z1: 96 };

const R = 10;
/** Lanes side by side, each joined to the next by a bowl of two quarter turns. */
const CORNERS: readonly Corner[] = [
  [0, 75, R], [20, 75, R], // 0, 1 into the rhythm lane
  [20, -43, R], [40, -43, R], // 2, 3 into the whoops
  [40, 75, R], [60, 75, R], // 4, 5 into the triple
  [60, -65, R + 1], // 6 bottom lane
  [0, -65, R + 1], // 7 back to the finish jump
];

export function supercross(): BuiltMap {
  const line = closedLine(CORNERS, 65);
  const { straight, bend } = line;
  const from = (i: number, m: number) => straight(i).from + m;
  /** Doubles in a row: lips and landings one after the other, each `gap` apart. */
  const rhythm: Shape = together(
    [0, mound(1.4, 7.5, 0.6, 5)], [11.5, mound(1.4, 5, 0.6, 7)],
    [25, mound(1.5, 7.5, 0.6, 5)], [37, mound(1.5, 5, 0.6, 7)],
    [50.5, mound(1.6, 8, 6, 10)],
  );
  const table = { at: from(1, 17), shape: rhythm };
  const whoops = { at: from(3, 16), shape: lumpsInARow(10, 3.8, 0.45) };
  const single = { at: from(3, 66), shape: mound(1.3, 8, 4, 10) };
  const triple = {
    at: from(5, 19),
    shape: together([0, mound(2.4, 10.5, 0.5, 6)], [14, lumpsInARow(1, 7, 1.2)], [21, mound(2.3, 6, 1, 16)]),
  };
  const after = { at: from(5, 71), shape: together([0, mound(1.4, 7.5, 0.6, 5)], [11, mound(1.4, 5, 0.6, 8)]) };
  const rollers = { at: from(6, 9), shape: lumpsInARow(3, 7, 0.7) };
  const finish = { at: from(7, 11), shape: mound(1.7, 9, 5, 13) };

  const bowl = (a: number, b: number) => ({
    from: bend(a).from, to: bend(b).to, side: -bend(a).turn as 1 | -1, height: 3.4, ease: 7,
  });
  const bowls = [[0, 1], [2, 3], [4, 5], [6, 6], [7, 7]] as const;
  const checkpoints = [0, 1, 3, 5, 6, 7].map((i) => (i === 0 ? 0 : bend(i).to + 1));
  const track = buildTrack({
    line, region: REGION, natural: () => 0, halfWidth: 4.5, blend: 4, smoothing: 4,
    wider: [{ from: -10, to: 34, amount: 1.5, ease: 12 }],
    shapes: [table, whoops, single, triple, after, rollers, finish],
    berms: bowls.map(([a, b]) => bowl(a, b)),
    // The floor of a bowl leans too, so that the line round its middle is banked as well.
    camber: bowls.map(([a, b]) => ({ from: bend(a).from + 3, to: bend(b).to - 3, amount: -0.2 * bend(a).turn, ease: 9 })),
    ruts: bowls.map(([a, b]) => ({ from: bend(a).from, to: bend(b).to, amount: 0.035 })),
    surface: 'hardpack',
    surfaces: bowls.map(([a, b]) => ({ from: bend(a).from + 2, to: bend(b).to - 2, surface: 'loam' as const })),
    offTrack: 'hardpack', checkpoints,
  });

  const d = new Dresser(track);
  d.over('gate', 0, 0, { text: 'START · FINISH' });
  d.over('gate', finish.at + 11, 0, { text: 'STADIUM CROSS' });
  for (const s of [10, 17, 24, 31, 38]) d.beside('banner', s, -1, 1, { text: 'STADIUM CROSS' });
  for (const [a, b] of bowls) {
    const { from: start, turn } = bend(a);
    const { to } = bend(b);
    for (const back of [9, 5]) d.beside('arrow', start - back, -turn as 1 | -1, 0.8, { variant: turn > 0 ? 0 : 1 });
    d.row('bale', start + 1, to - 1, 1.8, -turn as 1 | -1, 1.2);
    d.row('tyres', (start + to) / 2 - 2, (start + to) / 2 + 2, 2, turn as 1 | -1, 0.2);
  }
  for (const [text, s] of [
    ['RHYTHM', table.at], ['WHOOPS', whoops.at], ['TRIPLE', triple.at],
  ] as const) {
    d.beside('sign', s - 3, 1, 0.8, { text });
    for (const side of [1, -1] as const) d.beside('flag', s, side, 0.3, { variant: 1 });
  }
  // Soft blocks along the lanes, as indoors.
  for (const i of [1, 3, 5, 6, 7]) {
    const { from: a, to } = straight(i);
    for (const side of [1, -1] as const) d.row('bale', a + 9, to - 9, 4.5, side, 0.4, { variant: 1 });
  }
  for (const [x, z] of [[-18, -78], [-18, 90], [80, -78], [80, 90]] as const)
    d.props.push({ kind: 'light', x, z, heading: Math.atan2(30 - x, 4 - z) });

  const jump = (shape: { at: number }, lip: number, land: number, kind: Feature['kind'] = 'gap'): Feature =>
    ({ kind, from: shape.at, lip: shape.at + lip, land: shape.at + land });
  const waves = (shape: { at: number; shape: Shape }): Feature =>
    ({ kind: 'whoops', from: shape.at, lip: shape.at, land: shape.at + shape.shape.length });
  return {
    features: [
      jump(table, 7.8, 17), { ...jump(table, 32.8, 42.5), from: table.at + 25 }, { ...jump(table, 58.5, 64.5, 'table'), from: table.at + 50.5 },
      waves(whoops), jump(single, 8, 12, 'table'), jump(triple, 10.9, 28), jump(after, 7.8, 16.5), waves(rollers),
      jump(finish, 9, 14, 'table'),
    ],
    map: {
      ...SUPERCROSS_INFO,
      region: REGION, ground: track.ground, offTrack: 'hardpack', route: track.route,
      spots: [
        { id: 'rhythm', name: 'Rhythm', s: bend(1).to + 1 },
        { id: 'whoops', name: 'Whoops', s: bend(3).to + 1 },
        { id: 'triple', name: 'Triple', s: bend(5).to + 1 },
        { id: 'finish', name: 'Finish jump', s: bend(7).to },
      ],
      props: d.props, laps: 5, parTime: 55,
      grid: [2.5, 6.5].flatMap((back) => [4, 2, 0, -2, -4].map((off) => track.beside(-back, off))),
    },
  };
}
