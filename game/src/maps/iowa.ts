/** A farm in Iowa: a lap over low hills, between cornfields, past the farmyard, the cows and a pond. */
import type { Surface } from '../contracts/bike.ts';
import type { FarmKind, MapDef, Prop } from '../contracts/map.ts';
import { clamp, smoothstep } from '../sim/math.ts';
import {
  buildTrack, Dresser, leap, lumpsInARow, mound, profile, together, type BuiltMap, type BuiltTrack, type Feature, type Region,
} from './build.ts';
import { withSolids } from './solids.ts';
import { closedLine, type Corner } from './line.ts';
import { lumps, random } from './noise.ts';

export const IOWA_INFO: Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'> = {
  id: 'iowa',
  name: 'Iowa',
  blurb: 'Summer on the farm. Black dirt, rolling hills and a flat-out lane through the corn.',
  theme: 'farm',
};

const REGION: Region = { x0: -152, x1: 328, z0: -176, z1: 232 };

const CORNERS: readonly Corner[] = [
  [0, 150, 34], // 0 first corner, wide and banked, left
  [104, 172, 24], // 1 left, down beside the beans
  [92, 60, 19], // 2 right
  [168, 48, 21], // 3 right, up to the pond
  [176, 150, 22], // 4 left
  [262, 164, 26], // 5 left, into the corn
  [252, 22, 130], // 6 kink in the middle of the corn
  [264, -86, 24], // 7 right-angled out of it, left again
  [172, -70, 20], // 8 right
  [164, -126, 19], // 9 left, onto the long way home
  [0, -118, 27], // 10 left
];

export const POND = { x: 214, z: 100, rx: 17, rz: 23, level: -1.6 } as const;
/** How deep it is in the middle, m: over the axles, not over the engine. */
const DEEP = 0.5;

/** The gravel roads lie on a square grid, and each square is four fields. */
export const ROADS = { x: -128, z: -158, every: 480, half: 3.4 } as const;
const off = (v: number, from: number) => Math.abs(v - from - ROADS.every * Math.round((v - from) / ROADS.every));
const roadside = (x: number, z: number) => Math.min(off(x, ROADS.x), off(z, ROADS.z));

type Plot = readonly [x0: number, x1: number, z0: number, z1: number, crop: 1 | 2];
/** What is planted on the map itself. */
const PLOTS: readonly Plot[] = [
  [11, 88, 26, 142, 1], // inside the first two corners
  [174, 245, -60, 38, 1], // both sides of the fast lane
  [237, 250, 38, 146, 1],
  [258, 330, -150, 232, 1],
  [22, 128, 184, 232, 1], // north
  [132, 256, 182, 232, 2],
  [108, 162, 72, 140, 2], // beans in the middle
  [20, 256, -150, -140, 2], // along the south road
];
const inside = (x: number, z: number, [x0, x1, z0, z1]: readonly [number, number, number, number, ...unknown[]]) => x > x0 && x < x1 && z > z0 && z < z1;

/** Fields past the edge of the map. `render/terrain-material.ts` colors the far land by the same rule. */
function fieldBeyond(x: number, z: number): 0 | 1 | 2 {
  if (roadside(x, z) < 9) return 0;
  const n = Math.floor((x - ROADS.x) / (ROADS.every / 2)) + 2 * Math.floor((z - ROADS.z) / (ROADS.every / 2));
  const kind = n - 5 * Math.floor(n / 5);
  return kind === 0 ? 0 : kind === 4 ? 2 : 1;
}
const planted = (x: number, z: number): 0 | 1 | 2 =>
  (inside(x, z, [REGION.x0, REGION.x1, REGION.z0, REGION.z1]) ? PLOTS.find((p) => inside(x, z, p))?.[4] ?? 0 : fieldBeyond(x, z));

const YARD = { x: -72, z: 62, wide: 50, long: 62, level: 0.6 } as const;
/** Gravel in the farmyard, and the drive to the road. */
const graveled = (x: number, z: number) => roadside(x, z) < ROADS.half || (x > ROADS.x && x < -58 && Math.abs(z - 46) < 2.4) || inside(x, z, [-88, -52, 34, 60]);

const broad = lumps(501, 120);
const middling = lumps(502, 58);
const small = lumps(503, 24);

/** Low swells, one after another as far as one can see; level where the farm stands and round the pond. */
function natural(x: number, z: number): number {
  const rise = 6.5 * Math.exp(-((x - 128) * (x - 128) + (z - 176) * (z - 176)) / 4900) + 5.5 * Math.exp(-((x - 290) * (x - 290) + (z + 30) * (z + 30)) / 8100)
    + 4 * Math.exp(-((x - 70) * (x - 70) + (z + 60) * (z + 60)) / 3600);
  let h = 3.4 * broad(x, z) + 1.5 * middling(x, z) + 0.25 * small(x, z) + rise;
  const yard = Math.max(Math.abs(x - YARD.x) - YARD.wide, Math.abs(z - YARD.z) - YARD.long);
  h += (YARD.level - h) * (1 - smoothstep(-6, 30, yard));
  const e = Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz);
  const bed = POND.level - DEEP * (1 - smoothstep(0.5, 1, e)) + 1.3 * smoothstep(1, 1.75, e);
  h += (bed - h) * (1 - smoothstep(1.25, 2.3, e));
  // The roads are graded: a little above their ditches.
  const road = roadside(x, z);
  return h + 0.35 * (1 - smoothstep(3, 5.5, road)) - 0.35 * Math.exp(-(road - 7.5) * (road - 7.5) / 3);
}
/** Far off the swells are longer and higher, or nothing would be seen of the fields on them. */
const swell = lumps(504, 310);
const beyond = (x: number, z: number) => {
  const away = Math.hypot(x - clamp(x, REGION.x0, REGION.x1), z - clamp(z, REGION.z0, REGION.z1));
  return natural(x, z) + (9 + 13 * swell(x, z)) * smoothstep(40, 420, away);
};

const COWS: readonly number[] = [102, 164, -48, 30];
const PADDOCK: readonly number[] = [-64, -20, 90, 122];

/** A square of board fence, with nothing standing on a corner. */
function pen([x0, x1, z0, z1]: readonly number[], out: Prop[]): void {
  const side = (ax: number, az: number, bx: number, bz: number) => {
    const long = Math.hypot(bx - ax, bz - az), n = Math.round(long / 2.5);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      out.push({ kind: 'fence', x: ax + (bx - ax) * t, z: az + (bz - az) * t, heading: Math.atan2(bx - ax, bz - az), variant: 0 });
    }
  };
  side(x0!, z0!, x0!, z1!);
  side(x0!, z1!, x1!, z1!);
  side(x1!, z1!, x1!, z0!);
  side(x1!, z0!, x0!, z0!);
}

/** So many of a kind over a rectangle, no two closer than `apart`. */
function herd(kind: FarmKind, count: number, [x0, x1, z0, z1]: readonly number[], apart: number, seed: number, out: Prop[], variants = 1): void {
  const pick = random(seed), mine: Prop[] = [];
  for (let tries = 0; mine.length < count && tries < count * 30; tries++) {
    const x = x0! + (x1! - x0!) * pick(), z = z0! + (z1! - z0!) * pick(), heading = 6.28 * pick(), size = 0.9 + 0.2 * pick();
    if (mine.every((p) => Math.hypot(p.x - x, p.z - z) > apart)) mine.push({ kind, x, z, heading, scale: size, variant: mine.length % variants });
  }
  out.push(...mine);
}

/** Everything that makes it a farm, but for the crops. Places are far from the lane on purpose: animals most of all. */
function homestead(out: Prop[]): void {
  const put = (kind: Prop['kind'], x: number, z: number, heading = 0, variant = 0, scale = 1) => out.push({ kind, x, z, heading, variant, scale });
  const [E, S, W] = [Math.PI / 2, Math.PI, -Math.PI / 2];
  put('farmhouse', -42, 26, E);
  put('barn', -62, 74, S + 0.5);
  put('silo', -76, 82);
  put('silo', -82.5, 79, 0, 1, 0.82);
  for (const [i, z] of [22, 31.5, 41].entries()) put('grainbin', -98, z, E, i, i === 1 ? 1.12 : 1);
  put('shed', -100, 76, E);
  put('windmill', -40, 48, 0.4);
  put('tractor', -26, 54, 2.2, 0);
  put('wagon', -82, 56, E, 0);
  put('tractor', -77.4, 56, E, 1);
  put('seeder', -30, 66, E);
  put('disk', -30, 76, E);
  put('pickup', -56, 40, 0.4, 0);
  put('mailbox', ROADS.x + 4.6, 41.5, W);
  put('sunflower', -31, 15);
  // Out in the fields.
  put('combine', 98, 30, W + 0.15);
  put('wagon', 40, 18, 0.3, 1);
  put('tractor', 41.4, 22.4, 0.3, 2);
  put('pickup', -112, -108, 0.1, 1);
  put('church', -98, -132, 0.05);
  // Hay, rolled up and left where it fell.
  const pick = random(5108);
  for (let x = 26; x < 90; x += 16) for (let z = -88; z < 4; z += 15)
    if (pick() < 0.75) put('roundbale', x + 7 * pick(), z + 7 * pick(), 0.2 + 0.5 * pick(), 0, 0.95 + 0.1 * pick());

  pen(COWS, out);
  herd('cow', 13, [COWS[0]! + 5, COWS[1]! - 5, COWS[2]! + 5, COWS[3]! - 5], 7, 71, out, 2);
  put('trough', 106, 24);
  pen(PADDOCK, out);
  herd('horse', 2, [-60, -44, 95, 117], 7, 72, out, 2);
  herd('sheep', 6, [-42, -24, 104, 118], 3, 73, out);
  pen([-60, -42, -2, 10], out);
  herd('pig', 6, [-57, -45, 1, 7], 2.2, 74, out, 2);
  herd('chicken', 11, [-55, -44, 40, 56], 1.3, 75, out, 3);
  put('dog', -33.5, 33, 1.9);

  // Down at the pond.
  const { x, z, rx, rz } = POND;
  put('dock', x - rx + 1.6, z + 4, E);
  put('rowboat', x - rx + 6.2, z + 7.4, E + 0.35);
  herd('duck', 6, [x - 6, x + 9, z - 13, z + 12], 4.5, 76, out, 2);
  for (let a = 0; a < 6.28; a += 0.085) {
    const r = 0.95 + 0.13 * pick();
    if (Math.abs(a - 3.0) < 0.42 || pick() < 0.3) continue;
    put('cattail', x + rx * r * Math.cos(a), z + rz * r * Math.sin(a), 6 * pick(), 0, 0.8 + 0.4 * pick());
  }
  for (const [px, pz] of [[-30, 18], [150, 20], [204, 126], [70, -20], [120, 156]] as const) put('finch', px, pz, 0);

  // Power lines along both roads.
  for (let v = REGION.z0 + 6; v < REGION.z1; v += 42) put('utility', ROADS.x + 7.5, v, 0);
  for (let v = ROADS.x + 49; v < REGION.x1; v += 42) put('utility', v, ROADS.z + 7.5, E);
}

/** Oaks where nobody plows, a row of spruce and maple against the north-west wind, and a few by the water. */
function trees(track: BuiltTrack, out: Prop[]): void {
  const pick = random(6331);
  const add = (x: number, z: number, variant: number, scale: number) => {
    if (track.clearOf(x, z) > 7 && !planted(x, z) && out.every((p) => p.kind === 'fence' || Math.hypot(p.x - x, p.z - z) > 3))
      out.push({ kind: 'tree', x, z, heading: 6.28 * pick(), scale, variant });
  };
  for (let z = -8; z < 146; z += 6) for (const x of [-118, -112.5]) if (Math.abs(z - 46) > 6) add(x + 2 * pick(), z + 2 * pick(), x < -115 ? 4 : 2, 0.8 + 0.3 * pick());
  for (let x = -108; x < -24; x += 6.4) for (const z of [131, 137]) add(x + 2 * pick(), z + 2 * pick(), z > 134 ? 4 : 2, 0.8 + 0.3 * pick());
  for (const [x, z, size] of [[-30, 38, 1.2], [-52, 14, 1.25], [-24, 8, 1], [112, -38, 1.3], [154, 22, 1.2], [128, -8, 1.25], [198, 134, 1.2], [234, 122, 1.1], [193, 76, 1.05], [228, 72, 1.2],
    [-84, -128, 1.2], [-112, -122, 1.1], [-86, -144, 1], [60, -34, 1.35], [134, 44, 1]] as const) add(x, z, Math.floor(4 * pick()), size);
  // Along the creek bottom in the south-west, and thinly wherever there is grass.
  const thick = lumps(505, 46);
  for (let x = REGION.x0 + 4; x < REGION.x1 - 4; x += 11)
    for (let z = REGION.z0 + 4; z < REGION.z1 - 4; z += 11) {
      const px = x + 8 * pick(), pz = z + 8 * pick(), chance = pick(), size = pick();
      const west = px < -14 && pz < -14 && pz > -118, north = px < 16 && pz > 146;
      const open = Math.min(px + 14, 96 - px, pz + 110, 12 - pz) > 0 || inside(px, pz, [-64, -14, -14, 128]) || inside(px, pz, [-112, -14, -14, 128]);
      if (roadside(px, pz) < 9 || inside(px, pz, COWS as [number, number, number, number]) || open) continue;
      if (chance < (west || north ? 0.3 + 0.45 * thick(px, pz) : 0.05)) add(px, pz, Math.floor(4 * pick()), 0.75 + 0.5 * size);
      else if (chance > 0.95 && track.clearOf(px, pz) > 5 && !planted(px, pz)) out.push({ kind: 'bush', x: px, z: pz, heading: 6 * size, scale: 0.6 + 0.6 * size, variant: 0 });
    }
}

/** Other people's farms, wind turbines on the rise to the north, and the town's water tower. */
function distance(): Prop[] {
  const out: Prop[] = [], pick = random(887);
  for (const [i, [x, z]] of ([[-190, 640], [30, 560], [240, 690], [420, 540], [560, 720], [700, 480], [760, 120], [-420, 560]] as const).entries())
    out.push({ kind: 'turbine', x, z, heading: Math.PI + 0.25, variant: i });
  out.push({ kind: 'watertower', x: 60, z: 430, heading: Math.PI });
  for (const [x, z, turn] of [[-250, 230, 1.2], [390, 300, 0.3], [470, -60, 1.6], [120, -300, 0.1], [-300, -210, 2], [-20, 370, 1.4], [330, -420, 0.8]] as const) {
    const side = (a: number, b: number) => ({ x: x + a * Math.cos(turn) + b * Math.sin(turn), z: z - a * Math.sin(turn) + b * Math.cos(turn) });
    out.push({ kind: 'barn', ...side(0, 0), heading: turn }, { kind: 'silo', ...side(9, 4), heading: 0 }, { kind: 'grainbin', ...side(16, -6), heading: 0 },
      { kind: 'grainbin', ...side(24, -6), heading: 0 }, { kind: 'farmhouse', ...side(-26, 6), heading: turn + 1.57 });
    for (let i = 0; i < 16; i++) out.push({ kind: 'tree', ...side(-40 + 5 * i + 3 * pick(), -22 - 7 * pick()), heading: 6 * pick(), scale: 0.9 + 0.4 * pick(), variant: i % 4 });
  }
  return out;
}

export function iowa(): BuiltMap {
  const line = closedLine(CORNERS, 118);
  const { straight, bend, length } = line;
  const from = (i: number, m: number) => straight(i).from + m;
  const outside = (i: number, height: number) => {
    const { from: a, to, turn } = bend(i);
    return { from: a, to, side: -turn as 1 | -1, height };
  };
  const on = (surface: Surface, a: number, to: number) => ({ from: a, to, surface });
  const round = (i: number, amount: number) => ({ from: bend(i).from, to: bend(i).to, amount });

  const finish = { at: from(10, 8), shape: leap({ height: 2.2, up: 18, deck: 13, slope: 0.25, out: 11, dip: 1.2, back: 20 }) };
  const hop = { at: from(0, 6), shape: leap({ height: 1.3, up: 13, deck: 5, slope: 0.2, out: 9 }) };
  const rollers = { at: from(1, 14), shape: lumpsInARow(3, 12, 0.7) };
  const whoops = { at: from(3, 10), shape: lumpsInARow(9, 4.4, 0.42) };
  const pondJump = { at: from(4, 4), shape: leap({ height: 1.2, up: 12, deck: 4, slope: 0.2, out: 8 }) };
  const cornTable = { at: from(5, 26), shape: leap({ height: 2.7, up: 23, deck: 14, slope: 0.26, out: 12, dip: 1.4, back: 20 }) };
  const step = { at: from(7, 5), shape: profile([[0, 0], [12, 1.2], [15, 1.7], [16, 1.7], [22, 0.6], [32, 0]], 1) };
  const triple = {
    at: from(9, 12),
    // Shallow between the tops: coming up short costs speed, not the ride.
    shape: together([0, mound(2.4, 16, 0.6, 14)], [16, profile([[0, 0], [1, 1.4], [6, 1.4], [10, 2], [13, 2], [22, 1.8], [23, 0]], 0.8)],
      [35, leap({ height: 1.8, up: 1, deck: 5, slope: 0.29, out: 10, dip: 0.8, back: 9 })]),
  };

  const checkpoints = [0, bend(0).to, bend(1).to + 1, bend(2).to, bend(3).to + 1, bend(4).to - 2, bend(5).to + 2, bend(6).to, bend(7).to - 2, bend(8).to - 4, bend(9).to + 1, bend(10).to];
  const near = 1.2;
  const track: BuiltTrack = buildTrack({
    line, region: REGION, margin: 20, natural, halfWidth: 6, blend: 9, smoothing: 20,
    wider: [{ from: -20, to: bend(0).from, amount: 3, ease: 30 }, { from: bend(5).to, to: bend(7).from, amount: 0.8, ease: 25 }],
    shapes: [finish, hop, rollers, whoops, pondJump, cornTable, step, triple],
    berms: [outside(0, 3.6), outside(1, 4.2), outside(2, 3), outside(3, 3.6), outside(4, 3.8), outside(5, 3.8), outside(7, 4.2), outside(8, 3), outside(9, 3.8), outside(10, 4)],
    ruts: [round(1, 0.05), round(2, 0.05), round(3, 0.05), round(7, 0.05), round(9, 0.05), round(10, 0.05)],
    surface: 'loam',
    surfaces: [on('mud', bend(2).from + 12, straight(2).to - 14)],
    offTrack: 'grass',
    // Tilled earth between the rows: soft, and slower than grass.
    wild: (x, z) => (Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz) < 1.03 ? 'mud'
      : graveled(x, z) ? 'hardpack' : planted(x, z) && track.clearOf(x, z) > near ? 'sand' : 'grass'),
    checkpoints,
  });

  const d = new Dresser(track);
  d.gate(0, 'START · FINISH');
  d.gate(finish.at + 22, 'IOWA');
  for (const s of [-36, -22]) d.beside('stand', length + s, 1, 7, { turn: -Math.PI / 2 });
  for (const s of [-58, -52, -46]) d.beside('tent', length + s, 1, 6, { turn: -Math.PI / 2, variant: -s % 3 });
  d.row('fence', length - 60, length + 14, 2.5, 1, 1.5);
  for (const s of [8, 14, 20]) d.beside('banner', s, -1, 1, { text: 'MOTO' });
  for (let i = 0; i < CORNERS.length; i++) {
    const { from: a, to, turn } = bend(i);
    if (i !== 6) for (const back of [14, 8]) d.beside('arrow', a - back, -turn as 1 | -1, 1.3, { variant: turn > 0 ? 0 : 1 });
    // Straw where the corn does not do it already.
    if (![5, 6].includes(i)) d.row('bale', a + 4, to - 4, 2, -turn as 1 | -1, 1.5, { variant: 0 });
    // Far enough in that a rider leaning over them from the lane's edge does not touch them.
    if (i !== 6) d.row('tyres', (a + to) / 2 - 3, (a + to) / 2 + 3, 1.5, turn as 1 | -1, 2.6);
  }
  for (const [text, s] of [
    ['ROLLERS', rollers.at], ['WHOOPS', whoops.at], ['POND', pondJump.at], ['CORN TABLE', cornTable.at], ['STEP-DOWN', step.at], ['TRIPLE', triple.at],
  ] as const) d.beside('sign', s - 3, 1, 1.1, { text });
  for (const [shape, lip] of [[finish, 18], [hop, 13], [pondJump, 12], [cornTable, 23], [step, 16], [triple, 16]] as const)
    for (const side of [1, -1] as const) d.beside('flag', shape.at + lip, side, 0.4, { variant: 2 });
  for (let s = 6; s < length; s += 13) for (const side of [1, -1] as const) d.beside('post', s, side, 0.5, { variant: 1 });
  homestead(d.props);
  trees(track, d.props);

  const jump = (shape: { at: number }, lip: number, land: number, kind: Feature['kind'] = 'table'): Feature =>
    ({ kind, from: shape.at, lip: shape.at + lip, land: shape.at + land });
  const waves = (s: typeof rollers): Feature => ({ kind: 'whoops', from: s.at, lip: s.at, land: s.at + s.shape.length });
  return {
    features: [
      jump(hop, 13, 20), waves(rollers), waves(whoops), jump(pondJump, 12, 18), jump(cornTable, 23, 38), jump(step, 16, 23),
      jump(triple, 16.4, 39, 'gap'), jump(finish, 18, 32),
    ].sort((a, b) => a.from - b.from),
    map: withSolids({
      ...IOWA_INFO,
      region: REGION, ground: track.ground, offTrack: 'grass', beyond, route: track.route,
      farm: {
        crop(x, z) {
          const kind = planted(x, z);
          return kind && track.clearOf(x, z) > near + 0.5 && !graveled(x, z) ? kind : 0;
        },
        pond: POND, far: distance(),
      },
      // Before the porch of the farmhouse, which looks at the first straight.
      door: { x: -32.6, z: 26, heading: Math.PI / 2 },
      spots: [
        { id: 'rollers', name: 'Rollers', s: bend(1).to },
        { id: 'whoops', name: 'Whoops', s: bend(3).to },
        { id: 'pond', name: 'Pond', s: bend(4).to - 4 },
        { id: 'corn', name: 'Corn lane', s: bend(5).to - 2 },
        { id: 'triple', name: 'Triple', s: bend(9).to },
        { id: 'finish', name: 'Finish jump', s: bend(10).to - 2 },
      ],
      props: d.props, laps: 3, parTime: 85,
      grid: [3, 8].flatMap((back) => [6, 3.6, 1.2, -1.2, -3.6, -6].map((o) => track.beside(-back, o))),
    }),
  };
}
