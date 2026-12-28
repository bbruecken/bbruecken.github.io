/** Heavy machinery, buildings, conveyors, barriers and rim scenery for Copper Pit. */
import type { Prop, SolidPart } from '../../contracts/map.ts';
import { Dresser, type BuiltTrack, type Loose, type Region } from '../build.ts';
import type { Line } from '../line.ts';
import { lumps, random } from '../noise.ts';

const box = (kind: SolidPart['kind'], wide: number, long: number, top: number, x = 0, z = 0): SolidPart =>
  ({ kind, shape: 'box', x, z, radius: wide / 2, half: long / 2, bottom: 0, top });
const round = (kind: SolidPart['kind'], radius: number, top: number, x = 0, z = 0): SolidPart =>
  ({ kind, shape: 'round', x, z, radius, half: 0, bottom: 0, top });

/** Solid footprints matching each custom model in `render/places/mine.ts`. */
export const MINE_PARTS = {
  haul_truck: [box('machine', 8.8, 13.6, 7.0)],
  haul_empty: [box('machine', 8.8, 13.6, 7.0)],
  wheel_loader: [box('machine', 5.0, 11.8, 4.8)],
  shovel: [box('machine', 7.2, 9.2, 6.2)],
  // Only the tracks and house are solid; the raised boom arches 6..11 m overhead so riders pass underneath.
  digger: [box('machine', 5.6, 7.6, 5.2)],
  bwe: [box('machine', 16.4, 18.4, 9.0)],
  bulldozer: [box('machine', 4.8, 7.6, 3.8)],
  drill_rig: [box('machine', 4.4, 7.6, 4.4)],
  conveyor: [box('machine', 2.6, 17.6, 6.6)],
  // Twin ground support towers at z = 0 and z = 24; overhead gallery clears 5.75 m above the lane.
  conveyor_bridge: [box('building', 2.8, 2.8, 8.2, 0, 0), box('building', 2.8, 2.8, 8.2, 0, 24)],
  crusher: [box('building', 14.0, 12.0, 18.0)],
  plant: [box('building', 28.0, 18.0, 17.0)],
  cabin: [box('building', 3.8, 9.2, 5.8)],
  light_mast: [box('machine', 2.4, 3.4, 2.2), round('pole', 0.45, 13.8)],
  water_tank: [round('building', 4.6, 8.6)],
  fuel_tank: [box('building', 3.6, 8.2, 3.8)],
  pipe_run: [box('wall', 2.2, 16.0, 2.2)],
  dynamite_shed: [box('building', 6.6, 7.6, 3.6)],
  giant_tires: [round('wall', 2.6, 3.2)],
  rail_wagon: [box('container', 3.2, 12.0, 3.6)],
  barrier: [box('barrier', 0.8, 4.6, 1.2)],
  orepile: [round('rock', 3.8, 3.2)],
} as const satisfies Record<string, readonly SolidPart[]>;

type SolidMake = keyof typeof MINE_PARTS;

export interface DressContext {
  track: BuiltTrack;
  line: Line;
  region: Region;
  pool: { x: number; z: number; rx: number; rz: number };
  freeride: readonly Loose[];
  signs: readonly (readonly [text: string, s: number])[];
  lips: readonly number[];
  diggerAt: number;
  bridgeAt: number;
  finishAt: number;
}

const PI = Math.PI;
const E = PI / 2;
const S = PI;
const W = -PI / 2;

/** Checks if a spot sits inside the run-up, body or landing of any off-track freeride jump. */
function inFreeride(freeride: readonly Loose[], x: number, z: number, pad: number): boolean {
  return freeride.some((l) => {
    const sin = Math.sin(l.heading), cos = Math.cos(l.heading);
    const u = (x - l.x) * sin + (z - l.z) * cos;
    const v = Math.abs((x - l.x) * cos - (z - l.z) * sin);
    return v < l.halfWidth + l.sides + pad && u > -34 && u < l.shape.length + 38;
  });
}

/** Places all custom mine models (grouped cleanly across 130 m patches to stay under 60 draw calls). */
function placeMineSite(ctx: DressContext, out: Prop[]): void {
  const { track, diggerAt, bridgeAt } = ctx;
  const made = (make: SolidMake, x: number, z: number, heading: number) =>
    out.push({ kind: 'made', make, x, z, heading, parts: MINE_PARTS[make] });
  const dust = (x: number, z: number, heading: number) =>
    out.push({ kind: 'made', make: 'dust_plume', x, z, heading });

  // ---- Start straight & works yard on the North Rim (patches (-1,1), (0,1), (-1,2), (0,2)) ----
  // Giant 9 m haul trucks flanking both sides of the start straight.
  made('haul_truck', 58, 224, E - 0.12);
  made('haul_truck', 105, 224, E + 0.08);
  made('haul_truck', -28, 224, W + 0.18);
  made('haul_truck', -75, 223, E - 0.25);
  made('haul_empty', 34, 268, E + 0.05);
  made('haul_empty', 88, 269, W - 0.06);
  made('haul_empty', 196, 178, S + 0.32);

  // Wheel loaders working the yard and pit floor.
  made('wheel_loader', -44, 267, S + 0.4);
  made('wheel_loader', -12, 223, E - 0.45);
  made('wheel_loader', 42, -45, W + 0.35);

  // Site office cabins, fuel depot, water tanks and rail siding with 6 ore wagons.
  made('cabin', -68, 278, E);
  made('cabin', -52, 278, E);
  made('cabin', -32, 278, E);
  made('cabin', -16, 278, E);
  made('fuel_tank', -72, 296, E);
  made('fuel_tank', -52, 296, E);
  made('water_tank', 26, 286, 0);
  made('water_tank', 44, 286, 0.5);
  for (let i = 0; i < 6; i++) made('rail_wagon', 12 + i * 12.6, 322, E);

  // ---- Processing plant, primary crusher & conveyors (patches (1,2), (1,1), (-2,2)) ----
  made('plant', 184, 304, S);
  made('crusher', 242, 248, S + 0.28);
  // Sloped conveyors linking crusher toward plant and beside the conveyor corridor.
  made('conveyor', 224, 254, -0.45);
  made('conveyor', 206, 256, -0.45);
  made('conveyor', -235, 314, E);
  made('conveyor', -182, 314, E);

  // Elevated 24 m conveyor bridge spanning Straight 15 -> 16 (near tower 12 m right, far tower 12 m left).
  const br = track.beside(bridgeAt, -12.0);
  made('conveyor_bridge', br.x, br.z, br.heading + E);

  // Slurry & dewatering pipelines in patches (0,2) and (1,1).
  for (const x of [66, 84, 102]) made('pipe_run', x, 288, E);
  made('pipe_run', 178, 194, 0.35);
  made('pipe_run', 192, 182, 0.35);

  // ---- Pit floor & terraces: BWE landmark, raised-arm digger, turning shovels, dozers ----
  // Colossal 25 m Bucket-Wheel Excavator standing in the heart of the pit floor (seen from the whole lap).
  made('bwe', 10, -24, -0.45);
  // Giant hydraulic digger beside Straight 8 -> 9 with its boom arching 6..11 m high over the lane.
  const dig = track.beside(diggerAt, -12.8);
  made('digger', dig.x, dig.z, dig.heading + E);

  // Turning mining shovels on lower pit benches (patches (0,-1) and (-1,-1)).
  made('shovel', 108, -32, W - 0.25);
  made('shovel', -42, -118, 0.45);

  // Track bulldozers grading the spoil heaps and pit floor (patches (-3,1) and (0,-1)).
  made('bulldozer', -270, 215, 0.2);
  made('bulldozer', -318, 178, S - 0.25);
  made('bulldozer', 24, -56, E + 0.3);

  // Blast-hole drill rigs with spinning stems (patches (1,-2) and (-2,-2)).
  made('drill_rig', 198, -246, W + 0.3);
  made('drill_rig', -208, -148, 0.6);

  // Explosives magazine bunker on the South-East blast rim (patch (1,-2)).
  made('dynamite_shed', 248, -246, W - 0.15);

  // Stacks of giant 3.5 m haul-truck tires in patches (-1,1), (0,1), (1,1).
  for (const [x, z, h] of [
    [-96, 224, 0.4], [-58, 224, 1.3], [16, 224, 0.8], [118, 266, 2.1], [166, 212, 0.6], [232, 218, 1.9],
  ] as const) made('giant_tires', x, z, h);

  // Stratified copper/malachite ore stockpiles in patches (1,1), (0,-1), (-2,1).
  for (const [x, z, h] of [
    [164, 184, 0.2], [228, 232, 1.4], [148, 208, 2.5],
    [46, -12, 0.9], [4, -52, 2.1], [54, -26, 0.3],
    [-198, 224, 1.1], [-222, 198, 2.7],
  ] as const) made('orepile', x, z, h);

  // Glowing 14 m floodlight masts across 4 patches ((-1,1), (0,1), (1,1), (0,-1)).
  for (const [x, z, h] of [
    [-64, 260, S], [-14, 260, S], [42, 226, 0], [96, 260, S], [142, 224, 0.4],
    [172, 212, W], [236, 216, W], [50, -56, 0.3], [96, -24, W], [6, 4, 0.2],
  ] as const) made('light_mast', x, z, h);

  // Yellow-and-black warning barriers along pit rim overlooks and crusher apron (4 patches: (1,0), (1,-1), (0,-2), (-2,2)).
  for (const [x, z, h] of [
    [224, 62, 0.08], [222, 46, 0.08], [220, 30, 0.08], [218, 14, 0.08],
    [214, -44, -0.45], [202, -64, -0.48], [190, -84, -0.5], [178, -104, -0.52],
    [110, -196, E + 0.18], [86, -201, E + 0.18], [62, -206, E + 0.18], [38, -210, E + 0.18],
    [-254, 278, E], [-238, 278, E], [-214, 278, E], [-172, 278, E],
  ] as const) made('barrier', x, z, h);

  // Drifting dust plumes swaying across the spoil ridge, pit floor and east rim (3 patches: (-3,1), (0,-1), (1,0)).
  for (const [x, z, h] of [
    [-316, 154, 0.2], [-318, 206, 0.35], [-312, 248, 0.1], [-274, 178, -0.15],
    [32, -28, 0.4], [64, -22, 0.15], [18, -56, -0.3],
    [220, 96, 0.2], [234, 48, 0.1], [204, 18, -0.2],
  ] as const) dust(x, z, h);
}

/** Sparse desert-mine pines, scrub bushes and scattered boulders off the track and outside the yard. */
function scatterNature(ctx: DressContext, out: Prop[]): void {
  const { track, region, pool, freeride } = ctx;
  const pick = random(9417);
  const clumps = lumps(942, 64);
  const inYard = (x: number, z: number) => x > -155 && x < 250 && z > 205 && z < 340;
  for (let x = region.x0 + 12; x < region.x1 - 12; x += 18) {
    for (let z = region.z0 + 12; z < region.z1 - 12; z += 18) {
      const px = x + pick() * 14, pz = z + pick() * 14;
      const chance = pick(), size = pick(), variant = Math.floor(pick() * 3);
      if (inYard(px, pz) || inFreeride(freeride, px, pz, 8)) continue;
      if (Math.hypot((px - pool.x) / (pool.rx + 10), (pz - pool.z) / (pool.rz + 10)) < 1) continue;
      const clear = track.clearOf(px, pz);
      if (clear < 9) continue;
      const h = track.natural(px, pz);
      const nearEdge = Math.min(px - region.x0, region.x1 - px, pz - region.z0, region.z1 - pz) < 62;
      // Scrub pines only on the dry outer rim plateau; boulders and scrub tufts across benches and rim.
      if (h > 57 && clear > 12 && (nearEdge ? chance < 0.28 + 0.22 * clumps(px, pz) : chance < 0.08)) {
        out.push({ kind: 'tree', x: px, z: pz, heading: 6.28 * chance, scale: 0.72 + 0.55 * size, variant });
      } else if (chance > 0.72 && out.every((p) => p.kind !== 'made' || Math.hypot(p.x - px, p.z - pz) > 16)) {
        out.push({ kind: 'rock', x: px, z: pz, heading: 6.28 * size, scale: 0.75 + 1.9 * size * size, variant });
      } else if (h > 52 && chance > 0.64) {
        out.push({ kind: 'bush', x: px, z: pz, heading: 6.28 * size, scale: 0.55 + 0.55 * size, variant });
      }
    }
  }
}

/** Places trackside gates, signs, arrows, bales, tires, posts, freeride flags and mine scenery. */
export function dressCopperPit(ctx: DressContext): Prop[] {
  const { track, line, freeride, signs, lips, finishAt } = ctx;
  const { bend, length } = line;
  const d = new Dresser(track);

  d.gate(0, 'START · FINISH');
  d.gate(finishAt + 24, 'COPPER PIT');
  d.row('fence', length - 32, length + 28, 2.5, 1, 1.8);
  d.row('fence', length - 32, length + 28, 2.5, -1, 1.8);
  for (const s of [12, 20, 28]) d.beside('banner', s, 1, 1.2, { text: 'COPPER PIT' });
  for (const s of [14, 22]) d.beside('tent', length - s, 1, 6.2, { turn: -E, variant: s % 3 });

  // Corner arrows, outside hay bales and inside tire markers.
  for (let i = 0; i < 18; i++) {
    const { from, to, turn } = bend(i);
    const out = -turn as 1 | -1;
    if (i !== 2 && i !== 9) {
      for (const back of [16, 9]) d.beside('arrow', from - back, out, 1.4, { variant: turn > 0 ? 0 : 1 });
    }
    if ([0, 1, 3, 4, 5, 6, 7, 8, 10, 11, 14, 15].includes(i)) {
      d.row('bale', from + 4, to - 4, 3.2, out, 1.6, { variant: 0 });
    }
    if (i !== 2 && i !== 9) {
      d.row('tyres', (from + to) / 2 - 2.5, (from + to) / 2 + 2.5, 2.5, turn as 1 | -1, 0.8);
    }
  }

  for (const [text, s] of signs) d.beside('sign', s - 3, 1, 1.3, { text });
  for (const lip of lips) {
    for (const side of [1, -1] as const) d.beside('flag', lip, side, 0.5, { variant: 2 });
  }
  for (let s = 10; s < length; s += 26) {
    for (const side of [1, -1] as const) d.beside('post', s, side, 0.6, { variant: 1 });
  }

  // Flag each off-track freeride jump so explorers can spot them from afar.
  for (const l of freeride) {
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

  placeMineSite(ctx, d.props);
  scatterNature(ctx, d.props);
  return d.props;
}
