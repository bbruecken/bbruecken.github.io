/** The training ground: one thing at a time, on the flat. Its ground is `createTestTrack`. */
import type { MapDef, Prop, Route, TrackPoint } from '../contracts/map.ts';
import { GATE_LEG, withSolids } from './solids.ts';
import { createTestTrack, TEST_TRACK } from '../sim/ground.ts';

const { berm: { startZ: BERM_Z, radius: R }, surfaces: SURFACES, halfWidth: HALF } = TEST_TRACK;
const ARC = Math.PI * R;
export const BACK_X = 2 * R;
/** Out, round the berm and back to level with the start. */
export const LENGTH = BERM_Z + ARC + BERM_Z;

export function pointAt(s: number): TrackPoint {
  if (s <= BERM_Z) return { x: 0, z: s, heading: 0 };
  if (s <= BERM_Z + ARC) {
    const a = (s - BERM_Z) / R;
    return { x: R - R * Math.cos(a), z: BERM_Z + R * Math.sin(a), heading: a };
  }
  return { x: BACK_X, z: BERM_Z - (s - BERM_Z - ARC), heading: Math.PI };
}

/** Distance along the track of the nearest part of it, and how far off to the side. */
export function locate(x: number, z: number): { s: number; off: number } {
  if (z > BERM_Z) {
    const a = Math.atan2(z - BERM_Z, R - x);
    return { s: BERM_Z + a * R, off: Math.abs(Math.hypot(x - R, z - BERM_Z) - R) };
  }
  return Math.abs(x) <= Math.abs(x - BACK_X)
    ? { s: z, off: Math.abs(x) }
    : { s: BERM_Z + ARC + (BERM_Z - z), off: Math.abs(x - BACK_X) };
}

/** Respawn spots, each on flat ground with a run-up to what follows. */
export const CHECKPOINTS: readonly number[] = [
  0, // start
  100, // tabletop at 150
  195, // double at 240
  285, // berm at 340
  BERM_Z + ARC / 2,
  // One where each surface starts on the way back, and one after the last.
  ...[0, 1, 2, 3, 4, 5].map((n) => BERM_Z + ARC + BERM_Z - SURFACES.startZ + n * SURFACES.length),
];

/** Places to practise one thing over and over. */
export const FEATURES = [
  { id: 'whoops', name: 'Whoops', s: 15 },
  { id: 'tabletop', name: 'Tabletop', s: 100 },
  { id: 'double', name: 'Double', s: 195 },
  { id: 'berm', name: 'Berm', s: 285 },
  { id: 'surfaces', name: 'Surfaces', s: BERM_Z + ARC + 15 },
] as const;

const route: Route = {
  length: LENGTH, closed: false, halfWidth: () => HALF, at: pointAt, locate, checkpoints: CHECKPOINTS,
};

function props(): Prop[] {
  const T = TEST_TRACK;
  const out: Prop[] = [];
  // Cones down both edges, following the berm round.
  for (let s = -20; s <= LENGTH; s += 10) {
    const p = pointAt(s);
    for (const side of [-1, 1])
      out.push({
        kind: 'cone', x: p.x + side * HALF * Math.cos(p.heading), z: p.z - side * HALF * Math.sin(p.heading), heading: p.heading,
      });
  }
  // A pair of posts where each feature starts and at each lip.
  const posts = (z: number) => {
    for (const side of [-1, 1]) out.push({ kind: 'post', x: side * (HALF - 0.6), z, heading: 0 });
  };
  posts(T.whoops.start);
  posts(T.whoops.start + T.whoops.spacing * T.whoops.count);
  for (const m of [T.tabletop, T.doubleTakeoff, T.doubleLanding]) {
    posts(m.start);
    posts(m.start + m.up);
    posts(m.start + m.up + m.top);
  }
  // Gates, with straw in front of their legs.
  for (const [x, way, text] of [[0, 1, 'START'], [BACK_X, -1, 'FINISH']] as const) {
    out.push({ kind: 'gate', x, z: 0, heading: way > 0 ? 0 : Math.PI, text });
    for (const side of [-1, 1])
      out.push({ kind: 'bale', x: x + side * (HALF + GATE_LEG), z: -0.9 * way, heading: Math.PI / 2, variant: 2 });
  }
  for (const [text, z] of [
    ['WHOOPS', T.whoops.start], ['TABLETOP', T.tabletop.start], ['DOUBLE', T.doubleTakeoff.start], ['BERM', T.berm.startZ - 20],
  ] as const) out.push({ kind: 'sign', x: HALF + 3, z, heading: 0, text });
  // On the way back the rider's left is towards -x.
  T.surfaces.order.forEach((name, i) => out.push({
    kind: 'sign', x: BACK_X - HALF - 3, z: T.surfaces.startZ - i * T.surfaces.length, heading: Math.PI, text: name.toUpperCase(),
  }));
  return out;
}

export const TEST_TRACK_INFO = {
  id: 'test-track',
  name: 'Test track',
  blurb: 'Whoops, tabletop, double, berm and every kind of dirt, one at a time.',
  theme: 'training',
} as const;

export const testTrack = (): MapDef => withSolids({
  ...TEST_TRACK_INFO,
  region: { x0: -40, x1: 88, z0: -48, z1: 400 },
  ground: createTestTrack(),
  offTrack: 'grass',
  route,
  spots: FEATURES,
  props: props(),
  laps: 1,
  parTime: 55,
  grid: [2, 6].flatMap((back) => [-4.5, -1.5, 1.5, 4.5].map((x) => ({ x, z: -back, heading: 0 }))),
});
