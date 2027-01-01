/** Copper Pit: a 60 m deep stepped open-pit copper mine, haul roads, turquoise pool, switchbacks, spoil heaps and plant. */
import type { Surface } from '../../contracts/bike.ts';
import type { MapDef } from '../../contracts/map.ts';
import { clamp, smoothstep } from '../../sim/math.ts';
import {
  buildTrack, leap, lumpsInARow, mound, profile, together,
  type BuiltMap, type Feature, type Loose, type Region,
} from '../build.ts';
import { closedLine, type Corner } from '../line.ts';
import { lumps } from '../noise.ts';
import { withSolids } from '../solids.ts';
import { dressCopperPit } from './copper-pit-scenery.ts';

export const COPPER_PIT_INFO: Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'> = {
  id: 'copper-pit',
  name: 'Copper Pit',
  blurb: 'A 60 m stepped open-pit mine: giant haul trucks, terrace drops, turquoise pool, spoil heaps and conveyors.',
  theme: 'mine',
};

const REGION: Region = { x0: -352, x1: 352, z0: -352, z1: 352 };

/** Stepped open pit: ~380 m across, 60 m deep from rim to pit floor. */
const PIT = { cx: 25, cz: -35, rxEast: 210, rxWest: 240, rz: 190, floor: 1.5, rim: 60 } as const;

/** Shallow turquoise mineral pool on the pit floor (at most 0.40 m deep). */
export const POOL = { x: 24, z: 32, rx: 26, rz: 21, level: 0.05, depth: 0.38 } as const;

/** Closed 18-corner circuit (~2.28 km) around the rim, terraces, pit floor, switchback climb, spoil ridge and conveyors. */
const CORNERS: readonly Corner[] = [
  [165, 245, 36],   // 0  East rim sweeper past crusher
  [265, 150, 38],   // 1  Wide banked East rim haul turn
  [245, -20, 36],   // 2  Fast rim-edge sweeper entering pit descent
  [165, -160, 32],  // 3  Banked Bench 4 haul turn (after Step-Down 1)
  [25, -185, 28],   // 4  Banked Bench 3 haul turn (after Step-Down 2)
  [-95, -125, 20],  // 5  Bench 2 hairpin entry
  [-100, -68, 20],  // 6  Bench 2 hairpin exit into Big Pit Drop
  [70, -75, 20],    // 7  Pit floor SE corner (bottom of Step-Down 3)
  [85, 35, 18],     // 8  Pit floor NE corner (after Gravel Whoops)
  [-35, 30, 20],    // 9  Pit floor NW corner (after Turquoise Pool & Digger Arm)
  [-118, -16, 17],  // 10 West wall Switchback 1
  [-158, 34, 17],   // 11 West wall Switchback 2 into Steep Climb & Step-Up
  [-110, 134, 21],  // 12 Top of Terrace Step-Up (Bench 4)
  [-160, 196, 22],  // 13 Off-camber climb onto West Rim
  [-290, 145, 22],  // 14 Spoil Heap 2 berm (after Spoil Heap Gap)
  [-295, 295, 26],  // 15 North end of Spoil Ridge (after Spoil Ridge Rollers)
  [-145, 295, 26],  // 16 Conveyor corridor S-entry (after Under Conveyor Bridge)
  [-95, 245, 26],   // 17 Works yard S-exit into Long Tabletop & Start/Finish
];

/** Freeride jumps away from the race loop for exploring the spoil heaps, rim and pit floor. */
export const FREERIDE: readonly Loose[] = [
  { x: -260, z: -26, heading: 0.15, halfWidth: 5, sides: 4, shape: leap({ height: 2.2, up: 16, deck: 10, slope: 0.24, out: 10 }) },
  { x: -252, z: -210, heading: 1.2, halfWidth: 5, sides: 4, shape: mound(2.0, 15, 2, 14) },
  { x: 272, z: -195, heading: -0.4, halfWidth: 5, sides: 4, shape: leap({ height: 1.9, up: 15, deck: 9, slope: 0.22, out: 9 }) },
  { x: -50, z: -32, heading: 1.57, halfWidth: 4.5, sides: 3.5, shape: mound(1.6, 13, 2, 12) },
  { x: 112, z: 120, heading: 2.9, halfWidth: 5, sides: 4, shape: leap({ height: 1.8, up: 14, deck: 8, slope: 0.24, out: 10 }) },
];

const pitWarp = lumps(910, 115);
const broad = lumps(911, 96);
const small = lumps(912, 32);
const strataNoise = lumps(913, 52);
const farMesa = lumps(914, 240);

/** Smooth Gaussian mound or hollow: peak `a` at `(mx, mz)`, spread `rx`, `rz`. */
const bump = (x: number, z: number, mx: number, mz: number, a: number, rx: number, rz = rx): number => {
  const ux = (x - mx) / rx, uz = (z - mz) / rz;
  return a * Math.exp(-(ux * ux + uz * uz));
};

/** Five smooth stepped pit terraces from 0 (floor) to 1 (rim), keeping riser slopes <= 0.90. */
function pitStairs(t: number): number {
  const n = 5, amp = 0.80;
  return t - (amp / (2 * Math.PI * n)) * Math.sin(2 * Math.PI * n * t);
}

/** Bare terrain of Copper Pit: 60 m stepped pit, haul ramps, spoil heaps, works yard pad and turquoise pool basin. */
function natural(x: number, z: number): number {
  const rx = x < PIT.cx ? PIT.rxWest : PIT.rxEast;
  const u = Math.hypot((x - PIT.cx) / rx, (z - PIT.cz) / PIT.rz) + 0.032 * pitWarp(x, z);
  const t = clamp((u - 0.40) / 0.65, 0, 1);
  let h = PIT.floor + (PIT.rim - PIT.floor) * pitStairs(t);

  // Subtle rim undulation and pit floor texture.
  const onRim = smoothstep(0.95, 1.15, u);
  h += (1.6 * broad(x, z) + 0.35 * small(x, z)) * (0.25 + 0.75 * onRim);

  // Sculpted West & North-West spoil heaps (Heap 1, Heap 2, Spoil Ridge) and outer exploration mounds.
  h += bump(x, z, -205, 174, 8.2, 42, 38);
  h += bump(x, z, -286, 152, 10.6, 52, 48);
  h += bump(x, z, -296, 224, 6.8, 36, 54);
  h += bump(x, z, -276, -18, 13.5, 66, 62);
  h += bump(x, z, -264, -212, 12.5, 68, 64);
  h += bump(x, z, 266, -252, 10.5, 62, 58);

  // The edge of Bench 2 is cut back, so that the way down to the Big Pit Drop steepens slowly and nobody is thrown off it into the bend.
  h += bump(x, z, -97, -103, -1.5, 15, 14);

  // Graded West switchback climb ramp and North-East off-track service ramp into the pit.
  h += bump(x, z, -158, 34, -14.5, 76, 70);
  h += bump(x, z, -110, 128, -14.5, 62, 56);
  h += bump(x, z, 122, 92, -11.5, 58, 66);

  // Level Works Yard & Processing Plant apron on the North Rim at y = 60 m.
  const yard = Math.max(Math.abs(x - 45) - 185, Math.abs(z - 278) - 56);
  h += (PIT.rim - h) * (1 - smoothstep(-8, 34, yard));

  // Gentle basin on the pit floor for the shallow turquoise mineral pool.
  const e = Math.hypot((x - POOL.x) / POOL.rx, (z - POOL.z) / POOL.rz);
  const bed = POOL.level - POOL.depth * (1 - smoothstep(0.58, 1.0, e)) + 1.45 * smoothstep(1.0, 1.75, e);
  h += (bed - h) * (1 - smoothstep(1.25, 2.05, e));
  return h;
}

/** Past the region border: dry terraced mine mesas continuing smoothly from the rim. */
function beyond(x: number, z: number): number {
  const cx = clamp(x, REGION.x0, REGION.x1), cz = clamp(z, REGION.z0, REGION.z1);
  const away = Math.hypot(x - cx, z - cz);
  const mesa = 14 * smoothstep(-0.1, 0.35, farMesa(x, z)) + 8 * broad(x * 0.5, z * 0.5);
  return natural(cx, cz) + mesa * smoothstep(25, 260, away);
}

/** Banded geological strata across the pit walls (orange, tan, gray, rust) plus wet pool bed and concrete yard. */
function mineSurface(x: number, z: number): Surface {
  if (Math.hypot((x - POOL.x) / POOL.rx, (z - POOL.z) / POOL.rz) < 1.08) return 'mud';
  if (x > -152 && x < 248 && z > 218 && z < 336) return 'concrete';
  const h = natural(x, z);
  const band = h + 0.012 * x - 0.008 * z + 2.4 * strataNoise(x, z);
  if (band < 5.5) return 'sand';
  if (band < 15.5) return 'loam';      // rust ore stratum
  if (band < 25.5) return 'grass';     // gray bedrock stratum
  if (band < 36.5) return 'hardpack';  // orange copper clay stratum
  if (band < 46.5) return 'sand';      // tan overburden stratum
  if (band < 55.5) return 'loam';      // upper rust stratum
  if (band > 64.5) return band > 70 ? 'grass' : 'sand'; // spoil heap tailings
  return strataNoise(z, x) > 0.32 ? 'sand' : strataNoise(x, z) < -0.35 ? 'grass' : 'hardpack';
}

export function copperPit(): BuiltMap {
  const line = closedLine(CORNERS, 130);
  const { straight, bend } = line;
  const from = (i: number, m: number) => straight(i).from + m;
  const outside = (i: number, height: number, ease = 12) => {
    const { from: a, to, turn } = bend(i);
    return { from: a, to, side: -turn as 1 | -1, height, ease };
  };
  const hairpin = (i: number, height: number) => ({ ...outside(i, height, 10), to: bend(i + 1).to });
  const on = (surface: Surface, a: number, to: number) => ({ from: a, to, surface });
  const round = (i: number, amount: number) => ({ from: bend(i).from, to: bend(i).to, amount });

  // ---- 12 unique named track features along the closed lap ----
  const crusherTable = { at: from(0, 20), shape: leap({ height: 2.0, up: 16, deck: 15, slope: 0.24, out: 10, dip: 0.9, back: 14 }) };
  const haulRollers = { at: from(1, 38), shape: lumpsInARow(3, 15, 0.78) };
  // Three terrace step-downs of growing size with long forgiving landings.
  const dropOne = { at: from(2, 34), shape: profile([[0, 0], [10, 0.7], [16, 1.8], [17, 1.8], [24, 0.8], [42, 0]], 1.0) };
  const dropTwo = { at: from(3, 24), shape: profile([[0, 0], [11, 0.9], [18, 2.5], [19.2, 2.5], [27, 0.8], [48, 0]], 1.0) };
  const oreHip = { at: from(4, 24), shape: leap({ height: 1.5, up: 13, deck: 6, slope: 0.22, out: 10, dip: 0.8, back: 12 }) };
  const bigPitDrop = { at: from(6, 20), shape: profile([[0, 0], [12, 1.1], [21, 3.0], [22.4, 3.0], [32, 1.1], [45, 0.2], [62, 0]], 1.0) };
  const gravelWhoops = { at: from(7, 15), shape: lumpsInARow(9, 4.3, 0.42) };
  // Steep short climb with a step-up onto Bench 4 (forgiving shallow dip if short).
  const terraceStepUp = {
    at: from(11, 18),
    shape: profile([[0, 0], [7, 0.7], [14, 2.2], [14.8, 2.2], [19, 1.7], [25, 2.8], [30, 2.8], [46, 0]], 1.0),
  };
  // Gap from Spoil Heap 1 to Spoil Heap 2 (clearable on a 125; shallow rollable belly if cased).
  const spoilGap = {
    at: from(13, 16),
    shape: together(
      [0, mound(2.1, 14, 0.6, 11)],
      [14, profile([[0, 0], [1, 1.2], [5, 1.2], [11, 2.1], [15, 2.1], [16, 0]], 0.9)],
      [26, leap({ height: 2.1, up: 1, deck: 5, slope: 0.25, out: 10, dip: 0.9, back: 9 })],
    ),
  };
  const ridgeRollers = { at: from(14, 20), shape: lumpsInARow(4, 11.5, 0.68) };
  const plantKicker = { at: from(15, 16), shape: leap({ height: 1.4, up: 13, deck: 5, slope: 0.21, out: 9 }) };
  const yardTable = { at: from(17, 16), shape: leap({ height: 2.5, up: 20, deck: 15, slope: 0.25, out: 11, dip: 1.0, back: 14 }) };

  const diggerAt = from(8, 74);
  const bridgeAt = from(15, 76);

  // 18 checkpoints in riding order, each on a steady run-up after a corner, spaced < 220 m apart.
  const checkpoints = [
    0,
    bend(0).to + 2,
    bend(1).to + 4,
    bend(2).to + 4,
    bend(3).to + 2,
    bend(4).to + 2,
    bend(6).to + 2,
    bend(7).to + 2,
    bend(8).to + 2,
    bend(9).to + 2,
    bend(10).to,
    bend(11).to + 2,
    bend(12).to + 2,
    bend(13).to + 2,
    bend(14).to + 2,
    bend(15).to + 2,
    bend(16).to + 4,
    bend(17).to + 2,
  ];

  const track = buildTrack({
    line, region: REGION, margin: 20, natural, halfWidth: 6.5, blend: 15, smoothing: 18,
    wider: [
      { from: -24, to: bend(0).from, amount: 1.5, ease: 24 },
      { from: bend(1).from, to: bend(4).to, amount: 1.0, ease: 25 },
      { from: from(8, 12), to: from(8, 52), amount: 1.2, ease: 16 },
    ],
    shapes: [
      crusherTable, haulRollers, dropOne, dropTwo, oreHip, bigPitDrop,
      gravelWhoops, terraceStepUp, spoilGap, ridgeRollers, plantKicker, yardTable,
    ],
    berms: [
      outside(0, 3.8), outside(1, 4.4), outside(2, 3.8), outside(3, 4.6), outside(4, 4.4),
      hairpin(5, 4.2), outside(7, 3.6), outside(8, 3.8),
      hairpin(10, 4.2), outside(12, 3.4), outside(14, 4.2), outside(15, 3.8), outside(16, 3.2), outside(17, 3.8),
    ],
    // Off-camber sweep on Bench 2 approach and West Rim climb.
    camber: [round(13, -0.075), { from: oreHip.at + 42, to: bend(5).from, amount: -0.06, ease: 12 }],
    ruts: [round(3, 0.04), round(4, 0.04), round(6, 0.05), round(10, 0.05), round(11, 0.05), round(14, 0.05)],
    surface: 'hardpack',
    surfaces: [
      on('concrete', yardTable.at + 66, line.length + 55),
      on('loam', bend(3).to, bend(4).to),
      on('sand', bend(7).to, bend(8).to),
      on('mud', from(8, 16), from(8, 50)),
      on('loam', from(8, 56), bend(12).to),
      on('sand', bend(13).to, bend(15).to),
      on('concrete', from(15, 62), from(15, 92)),
    ],
    offTrack: 'hardpack',
    wild: mineSurface,
    loose: FREERIDE,
    checkpoints,
  });

  const signs: readonly (readonly [string, number])[] = [
    ['CRUSHER TABLE', crusherTable.at],
    ['HAUL ROLLERS', haulRollers.at],
    ['STEP-DOWN 1', dropOne.at],
    ['STEP-DOWN 2', dropTwo.at],
    ['ORE HIP', oreHip.at],
    ['BIG PIT DROP', bigPitDrop.at],
    ['GRAVEL WHOOPS', gravelWhoops.at],
    ['COPPER POOL', from(8, 18)],
    ['TERRACE STEP-UP', terraceStepUp.at],
    ['SPOIL GAP', spoilGap.at],
    ['SPOIL RIDGE', ridgeRollers.at],
    ['CONVEYOR BRIDGE', bridgeAt - 12],
    ['YARD TABLETOP', yardTable.at],
  ];
  const lips = [
    crusherTable.at + 16, dropOne.at + 16.5, dropTwo.at + 18.6, oreHip.at + 13,
    bigPitDrop.at + 21.7, terraceStepUp.at + 14.4, spoilGap.at + 14.3, plantKicker.at + 13, yardTable.at + 20,
  ];
  const props = dressCopperPit({
    track, line, region: REGION, pool: POOL, freeride: FREERIDE,
    signs, lips, diggerAt, bridgeAt, finishAt: yardTable.at,
  });

  const jump = (shape: { at: number }, lip: number, land: number, kind: Feature['kind'] = 'table'): Feature =>
    ({ kind, from: shape.at, lip: shape.at + lip, land: shape.at + land });
  const waves = (s: { at: number; shape: { length: number } }): Feature =>
    ({ kind: 'whoops', from: s.at, lip: s.at, land: s.at + s.shape.length });

  const features: Feature[] = [
    jump(crusherTable, 16, 33),
    waves(haulRollers),
    jump(dropOne, 16.5, 25),
    jump(dropTwo, 18.6, 29),
    jump(oreHip, 13, 21),
    jump(bigPitDrop, 21.7, 35),
    waves(gravelWhoops),
    jump(terraceStepUp, 14.4, 25, 'gap'),
    jump(spoilGap, 14.3, 29, 'gap'),
    waves(ridgeRollers),
    jump(plantKicker, 13, 20),
    jump(yardTable, 20, 37),
  ].sort((a, b) => a.from - b.from);

  return {
    features,
    map: withSolids({
      ...COPPER_PIT_INFO,
      region: REGION, ground: track.ground, offTrack: 'hardpack', beyond, route: track.route,
      waters: [{
        kind: 'lagoon', level: POOL.level,
        x0: POOL.x - POOL.rx - 8, x1: POOL.x + POOL.rx + 8,
        z0: POOL.z - POOL.rz - 8, z1: POOL.z + POOL.rz + 8,
      }],
      spots: [
        { id: 'haul-road', name: 'Haul road', s: bend(1).to + 4 },
        { id: 'step-downs', name: 'Terrace drops', s: bend(2).to + 4 },
        { id: 'pit-drop', name: 'Big pit drop', s: bend(6).to + 2 },
        { id: 'pit-floor', name: 'Pit floor', s: bend(7).to + 2 },
        { id: 'switchbacks', name: 'Switchbacks', s: bend(9).to + 2 },
        { id: 'spoil-heaps', name: 'Spoil heaps', s: bend(13).to + 2 },
        { id: 'conveyors', name: 'Conveyor run', s: bend(15).to + 2 },
      ],
      props, laps: 2, parTime: 152,
      grid: [3, 8].flatMap((back) => [6, 3.6, 1.2, -1.2, -3.6, -6].map((o) => track.beside(-back, o))),
    }),
  };
}
