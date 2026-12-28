/** Fun Fair: a huge dusk amusement park made for tricks, big round jumps, a giant funnel bowl, splash ride and freestyle playgrounds. */
import type { Surface } from '../../contracts/bike.ts';
import type { MapDef, Water } from '../../contracts/map.ts';
import { clamp, smoothstep } from '../../sim/math.ts';
import {
  buildTrack, leap, lumpsInARow, mound, profile, together, type BuiltMap, type Feature, type Loose, type Region,
} from '../build.ts';
import { closedLine, type Corner } from '../line.ts';
import { lumps } from '../noise.ts';
import { withSolids } from '../solids.ts';
import { dressFunFair } from './fun-fair-props.ts';

export const FUN_FAIR_INFO: Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'> = {
  id: 'fun-fair',
  name: 'Fun Fair',
  blurb: 'Huge dusk amusement park packed with warm lights, big round jumps, a giant funnel bowl and freestyle ramps.',
  theme: 'funpark',
};

const REGION: Region = { x0: -340, x1: 340, z0: -340, z1: 340 };

/** 16 corners forming a ~2.3 km closed fairground lap, every non-adjacent stretch >= 70 m apart. */
const CORNERS: readonly Corner[] = [
  [-230, 175, 34], // 0 end of Main Street, sweeping left round the Carousel
  [-140, 242, 34], // 1 onto the Mega-Ramp straight past the Ferris wheel
  [135, 242, 30], // 2 wide left toward the Roller Coaster
  [245, 175, 28], // 3 turn south up Coaster Hill under the loops
  [245, 5, 28], // 4 entry to The Funnel (giant 180-deg bathtub bowl)
  [175, 5, 28], // 5 exit of The Funnel, heading north
  [175, 95, 24], // 6 right onto the Log Flume crest
  [105, 95, 24], // 7 right, dropping down the Log Flume into the Splash Channel
  [105, -135, 26], // 8 right out of the water, climbing Haunted House Hill
  [240, -140, 22], // 9 left over Haunted Ridge past the Haunted House
  [218, -242, 24], // 10 left into the Stunt Arena
  [-15, -242, 24], // 11 left out of the arena past the Pirate Ship
  [-15, -115, 24], // 12 right onto the Color Whoops straight
  [-140, -115, 22], // 13 right into the Carnival Chicane
  [-140, -205, 22], // 14 left out of the chicane
  [-230, -205, 28], // 15 left back onto Main Street for the Finish Table
];

/** Shallow splash channel along the Water Ride (max 0.36 m deep, gentle banks on every side). */
export const SPLASH_WATER: Water = { kind: 'lagoon', level: 1.85, x0: 87, x1: 123, z0: -109, z1: 1 };
/** Upper catch basin beside the Log Flume crest (max 0.35 m deep, gentle banks). */
export const FLUME_WATER: Water = { kind: 'lagoon', level: 12.2, x0: 126, x1: 154, z0: 54, z1: 82 };

/** Giant off-track freestyle half-pipe between Main Street and the Spiral Hill. */
export const HALF_PIPE = { x: -120, z: -20, halfLength: 27, flatHalf: 5, wall: 7.5, outer: 8, height: 3.1 } as const;
/** Centerpiece Spiral Hill crowned by the 36 m glowing Rocket landmark. */
export const SPIRAL_HILL = { x: -28, z: 72, top: 13, radius: 68, height: 18 } as const;

/** Extra freestyle ramps & trick jumps scattered off the race lane. */
export const PLAYGROUND: readonly Loose[] = [
  // Midway freestyle big air table heading north toward the Big Top.
  { x: -112, z: 72, heading: 0, halfWidth: 5.5, sides: 5, shape: leap({ height: 2.6, up: 18, deck: 10, slope: 0.25, out: 10, dip: 0.5, back: 10 }) },
  // Ferris overlook hip pair: take-off heading east + wide angled landing.
  { x: -72, z: 174, heading: Math.PI / 2, halfWidth: 4.5, sides: 4.5, shape: mound(2.3, 13, 0.6, 8) },
  { x: -48, z: 178, heading: Math.PI / 2 - 0.52, halfWidth: 8.5, sides: 5.5, shape: mound(2.2, 7, 2.5, 16) },
  // Carnival southern pocket freestyle double (between Whoops and Arena).
  { x: -96, z: -165, heading: Math.PI / 2, halfWidth: 5, sides: 5, shape: together([0, mound(2.2, 13, 0.5, 9)], [21, mound(2.1, 7, 2, 16)]) },
  // Outer west meadow trick tabletop.
  { x: -292, z: -30, heading: 0, halfWidth: 5.5, sides: 5, shape: leap({ height: 2.5, up: 17, deck: 10, slope: 0.25, out: 10, dip: 0.4, back: 10 }) },
  // Outer east hill freestyle kicker.
  { x: 294, z: 120, heading: Math.PI, halfWidth: 5, sides: 5, shape: mound(2.3, 14, 4, 15) },
];

const broad = lumps(9411, 135);
const medium = lumps(9412, 62);
const fine = lumps(9413, 28);
const outerSwell = lumps(9414, 240);

const gauss = (x: number, z: number, cx: number, cz: number, rx: number, rz = rx) => {
  const dx = (x - cx) / rx, dz = (z - cz) / rz;
  return Math.exp(-(dx * dx + dz * dz));
};

/** Distance metric to the Splash Channel centerline segment (0..1 inside the water). */
const splashMetric = (x: number, z: number) => Math.hypot((x - 105) / 14, (z - clamp(z, -94, -14)) / 12);
/** Distance metric to the upper Flume Pool (0..1 inside the water). */
const flumeMetric = (x: number, z: number) => Math.hypot((x - 140) / 11, (z - 68) / 11);

const inWater = (x: number, z: number) => splashMetric(x, z) < 1.15 || flumeMetric(x, z) < 1.15;

const onHalfPipe = (x: number, z: number, pad = 0) =>
  Math.abs(x - HALF_PIPE.x) < HALF_PIPE.flatHalf + HALF_PIPE.wall + HALF_PIPE.outer + pad
  && Math.abs(z - HALF_PIPE.z) < HALF_PIPE.halfLength + 12 + pad;

/** Returns spiral road phase delta in [-0.5, 0.5] and distance `r` from the Spiral Hill center. */
function spiralInfo(x: number, z: number): { r: number; delta: number } {
  const dx = x - SPIRAL_HILL.x, dz = z - SPIRAL_HILL.z;
  const r = Math.hypot(dx, dz);
  const angle = Math.atan2(dz, dx);
  const phase = (SPIRAL_HILL.radius - r) / 28 - angle / (2 * Math.PI);
  return { r, delta: phase - Math.round(phase) };
}

/** Smooth park heightfield: fairground flats, Coaster Hill, Haunted Hill, Spiral Hill, Half-Pipe and shallow water basins. */
function natural(x: number, z: number): number {
  const coaster = 14.5 * gauss(x, z, 224, 30, 92, 130) + 6.8 * gauss(x, z, 118, 90, 56, 54);
  const haunted = 11.2 * gauss(x, z, 194, -186, 76, 72);
  // Gentle rolling lawn plus dramatic themed hills.
  let h = 2.4 + 1.1 * broad(x, z) + 0.45 * medium(x, z) + 0.14 * fine(x, z) + coaster + haunted;

  // Level Main Street & Stunt Arena floors so stalls and stands sit cleanly.
  const mainDist = Math.max(Math.abs(x + 230) - 24, Math.abs(z - 10) - 185);
  h += (2.4 - h) * (1 - smoothstep(0, 32, mainDist));
  const arenaDist = Math.max(Math.abs(x - 100) - 115, Math.abs(z + 242) - 26);
  h += (2.4 - h) * (1 - smoothstep(0, 30, arenaDist));

  // Centerpiece Spiral Hill with a gently terraced spiral road winding up to the Rocket summit!
  const { r, delta } = spiralInfo(x, z);
  if (r < SPIRAL_HILL.radius + 12) {
    const base = SPIRAL_HILL.height * (1 - smoothstep(SPIRAL_HILL.top, SPIRAL_HILL.radius, r));
    const terrace = -0.95 * Math.sin(2 * Math.PI * delta) * smoothstep(15, 24, r) * (1 - smoothstep(56, 67, r));
    h += base + terrace;
  }

  // Off-track freestyle Half-Pipe (flat bottom, parabolic curved walls, open both ends).
  const hpAlong = Math.abs(z - HALF_PIPE.z);
  const hpAcross = Math.abs(x - HALF_PIPE.x);
  const hpReach = HALF_PIPE.flatHalf + HALF_PIPE.wall + HALF_PIPE.outer;
  if (hpAlong < HALF_PIPE.halfLength + 12 && hpAcross < hpReach + 6) {
    const endMask = 1 - smoothstep(HALF_PIPE.halfLength - 5, HALF_PIPE.halfLength + 9, hpAlong);
    const sideMask = 1 - smoothstep(hpReach - 2, hpReach + 6, hpAcross);
    const blend = endMask * sideMask;
    let pipe = 0;
    if (hpAcross > HALF_PIPE.flatHalf) {
      const up = (hpAcross - HALF_PIPE.flatHalf) / HALF_PIPE.wall;
      if (up <= 1) pipe = HALF_PIPE.height * up * up;
      else pipe = HALF_PIPE.height * (1 - smoothstep(0, HALF_PIPE.outer, hpAcross - HALF_PIPE.flatHalf - HALF_PIPE.wall));
    }
    const floor = 2.3 + pipe;
    h += (floor - h) * blend;
  }

  // Shallow Splash Channel basin (0.36 m deep, raised dry shore hiding every corner of the water sheet).
  const sm = splashMetric(x, z);
  if (sm < 2.65) {
    const bed = SPLASH_WATER.level - 0.36 * (1 - smoothstep(0.55, 1, sm)) + 1.15 * smoothstep(1, 1.7, sm);
    h += (bed - h) * (1 - smoothstep(1.85, 2.65, sm));
  }

  // Shallow Upper Log Flume Pool (0.35 m deep, gentle banks).
  const fm = flumeMetric(x, z);
  if (fm < 2.65) {
    const bed = FLUME_WATER.level - 0.35 * (1 - smoothstep(0.5, 1, fm)) + 1.05 * smoothstep(1, 1.7, fm);
    h += (bed - h) * (1 - smoothstep(1.85, 2.65, fm));
  }

  return h;
}

/** Gentle dusk parkland hills continuing past the playable boundary. */
function beyond(x: number, z: number): number {
  const cx = clamp(x, REGION.x0, REGION.x1), cz = clamp(z, REGION.z0, REGION.z1);
  const away = Math.hypot(x - cx, z - cz);
  return natural(cx, cz) + (10 + 16 * outerSwell(x, z)) * smoothstep(30, 380, away);
}

const onPlayground = (x: number, z: number) => PLAYGROUND.some((l) => {
  const u = (x - l.x) * Math.sin(l.heading) + (z - l.z) * Math.cos(l.heading);
  const v = Math.abs((x - l.x) * Math.cos(l.heading) - (z - l.z) * Math.sin(l.heading));
  return v < l.halfWidth + 2 && u > -28 && u < l.shape.length + 14;
});

function wildSurface(x: number, z: number): Surface {
  if (inWater(x, z)) return 'mud';
  if (onHalfPipe(x, z, -2)) return 'concrete';
  const { r, delta } = spiralInfo(x, z);
  if (r < SPIRAL_HILL.top + 3 || (r < SPIRAL_HILL.radius && Math.abs(delta) < 0.16)) return 'hardpack';
  if (onPlayground(x, z)) return 'loam';
  // Concrete midway plazas around Main Street, Carousel, Ferris Wheel and Bumper Hall.
  if (Math.hypot(x + 168, z - 178) < 22 || Math.hypot(x - 10, z - 198) < 22 || Math.hypot(x + 178, z + 58) < 18) return 'concrete';
  return 'grass';
}

export function funFair(): BuiltMap {
  const line = closedLine(CORNERS, 245);
  const { straight, bend, length } = line;
  const from = (i: number, m: number) => straight(i).from + m;
  const outside = (i: number, height: number, ease = 11) => {
    const { from: a, to, turn } = bend(i);
    return { from: a, to, side: -turn as 1 | -1, height, ease };
  };
  const on = (surface: Surface, a: number, to: number) => ({ from: a, to, surface });

  // ---- 14 varied, flowing trick features along the 2.3 km lap ----
  const carouselHop = { at: from(0, 12), shape: leap({ height: 1.6, up: 15, deck: 8, slope: 0.22, out: 10, dip: 0.5, back: 12 }) };
  // Dirt Mega-Ramp Line: three growing tabletops in a row past the 45 m Ferris wheel!
  const mega1 = { at: from(1, 10), shape: leap({ height: 1.9, up: 17, deck: 10, slope: 0.23, out: 10, dip: 0.6, back: 12 }) };
  const mega2 = { at: from(1, 70), shape: leap({ height: 2.5, up: 21, deck: 13, slope: 0.25, out: 12, dip: 1.0, back: 14 }) };
  const mega3 = { at: from(1, 144), shape: leap({ height: 3.1, up: 24, deck: 14, slope: 0.27, out: 13, dip: 1.4, back: 18 }) };
  // Roller Coaster Loop Launch & Coaster Hill Step-Up.
  const loopLaunch = { at: from(2, 16), shape: leap({ height: 2.0, up: 18, deck: 10, slope: 0.24, out: 11, dip: 0.7, back: 12 }) };
  const coasterStep = {
    at: from(3, 22),
    shape: profile([[0, 0], [8, 0.9], [16, 2.7], [16.8, 2.7], [21, 2.2], [27, 3.3], [32, 3.3], [48, 0.2], [58, 0]], 1.2),
  };
  // Log Flume downhill Step-Down into the shallow Splash Channel.
  const flumeStep = {
    at: from(7, 10),
    shape: profile([[0, 0], [10, 0.9], [18, 2.3], [19.2, 2.3], [28, 0.8], [46, 0]], 1.2),
  };
  // Haunted House Hill crooked hip jumps (base round jump + diagonal skewed side extension clear of off=0).
  const hipLeft = { at: from(8, 10), shape: leap({ height: 2.0, up: 17, deck: 8, slope: 0.24, out: 10, dip: 0.6, back: 10 }) };
  const hipLeftSkew = { at: from(8, 14), shape: leap({ height: 0.65, up: 14, deck: 7, slope: 0.2, out: 7 }) };
  const hipRight = { at: from(9, 6), shape: leap({ height: 1.5, up: 12, deck: 5, slope: 0.22, out: 8, dip: 0.3, back: 7 }) };
  const hipRightSkew = { at: from(9, 9), shape: leap({ height: 0.55, up: 10, deck: 5, slope: 0.2, out: 6 }) };
  // Stunt Arena split choice: Big Triple on the left/center, Easy Long Table on the right!
  const arenaSplitAt = from(10, 20);
  const arenaTriple = together(
    [0, mound(2.2, 17, 0.6, 14)],
    [17, profile([[0, 0], [1, 1.6], [6, 1.6], [10, 1.9], [13, 1.9], [21, 1.9], [22, 0]], 0.9)],
    [35, leap({ height: 1.9, up: 1, deck: 5, slope: 0.26, out: 11, dip: 0.8, back: 12 })],
  );
  const arenaEasy = leap({ height: 1.7, up: 17, deck: 22, slope: 0.22, out: 11, dip: 0.6, back: 12 });
  const arenaTable = { at: from(10, 102), shape: leap({ height: 2.3, up: 19, deck: 17, slope: 0.25, out: 11, dip: 0.9, back: 12 }) };
  // Pirate Ship Double, Color Whoops, and Main Street Finish Table.
  const pirateJump = {
    at: from(11, 8),
    shape: together(
      [0, mound(1.9, 14, 0.5, 11)],
      [14, profile([[0, 0], [1, 1.1], [5, 1.1], [10, 1.8], [13, 1.8], [14, 0]], 0.8)],
      [25, leap({ height: 1.8, up: 1, deck: 5, slope: 0.25, out: 9, dip: 0.6, back: 8 })],
    ),
  };
  const whoops = { at: from(12, 14), shape: lumpsInARow(10, 4.8, 0.48) };
  const finish = { at: from(15, 72), shape: leap({ height: 2.4, up: 22, deck: 22, slope: 0.25, out: 12, dip: 1.2, back: 18 }) };

  // Checkpoints right after every corner (plus mid-Mega-Ramp, before Funnel, before Splash, mid-Arena, after Finish), every gap <= 165 m.
  const checkpoints = [
    0, bend(0).to + 2, bend(1).to + 2, mega2.at - 2, mega3.at - 2, bend(2).to + 2, bend(3).to + 2,
    bend(4).from - 24, bend(5).to + 2, bend(6).to + 2, bend(7).to + 2, from(7, 61), bend(8).to + 2, bend(9).to + 2,
    bend(10).to + 2, arenaTable.at - 6, bend(11).to + 2, bend(12).to + 2, bend(13).to + 2, bend(14).to + 2,
    bend(15).to + 2, finish.at + 82,
  ];

  // The Funnel: one continuous giant bathtub wall across bends 4 and 5 (high berm + inward floor camber).
  const funnelBerm = { from: bend(4).from, to: bend(5).to, side: -1 as const, height: 5.8, ease: 14 };

  const track = buildTrack({
    line, region: REGION, margin: 20, natural, halfWidth: 6.5, blend: 10, smoothing: 20,
    wider: [
      { from: -35, to: bend(0).from - 15, amount: 1.5, ease: 25 },
      { from: bend(4).from - 12, to: bend(5).to + 12, amount: 1.0, ease: 20 },
      { from: bend(10).from, to: bend(11).from, amount: 1.5, ease: 22 },
    ],
    shapes: [carouselHop, mega1, mega2, mega3, loopLaunch, coasterStep, flumeStep, hipLeft, hipRight, arenaTable, pirateJump, whoops, finish],
    partly: [
      { ...hipLeftSkew, from: 2.5, to: 10, ease: 2.2 },
      { ...hipRightSkew, from: -10, to: -2.5, ease: 2.2 },
      { at: arenaSplitAt, shape: arenaTriple, from: -2.0, to: 12, ease: 2.6 },
      { at: arenaSplitAt, shape: arenaEasy, from: -12, to: -3.8, ease: 2.2 },
    ],
    berms: [
      outside(0, 3.8, 12), outside(1, 3.4, 12), outside(2, 3.6, 12), outside(3, 4.0, 12),
      funnelBerm,
      outside(6, 3.8, 10), outside(7, 3.6, 10), outside(8, 3.8, 12),
      // Bend 9 on Haunted Ridge is intentionally off-camber; bends 10..15 vary between deep berms and flat chicane.
      outside(10, 4.0, 12), outside(11, 4.2, 12), outside(12, 3.6, 10), outside(14, 3.8, 10), outside(15, 4.2, 12),
    ],
    camber: [
      // Giant bathtub floor tilt inside The Funnel.
      { from: bend(4).from + 6, to: bend(5).to - 6, amount: -0.15, ease: 12 },
      // Mild off-camber tilt over Haunted Ridge!
      { from: bend(9).from, to: bend(9).to, amount: 0.08, ease: 10 },
      // Gentle hip-pocket catch on the Haunted hips.
      { from: hipLeft.at + 18, to: hipLeft.at + 42, amount: -0.05, ease: 8 },
      { from: hipRight.at + 12, to: hipRight.at + 30, amount: 0.05, ease: 8 },
    ],
    ruts: [
      { from: bend(0).from, to: bend(0).to, amount: 0.04 },
      { from: bend(10).from, to: bend(10).to, amount: 0.04 },
      { from: bend(15).from, to: bend(15).to, amount: 0.04 },
    ],
    surface: 'hardpack',
    surfaces: [
      on('concrete', finish.at + 78, length + bend(0).from - 24),
      on('loam', bend(0).from, bend(2).to),
      on('mud', from(7, 68), from(7, 174)),
      on('loam', bend(8).from, bend(10).to),
      on('sand', whoops.at - 6, whoops.at + 54),
    ],
    offTrack: 'grass',
    wild: wildSurface,
    loose: PLAYGROUND,
    checkpoints,
  });

  const props = dressFunFair(track, {
    line, region: REGION, playground: PLAYGROUND, inWater, onHalfPipe,
    onSpiral: (x, z) => spiralInfo(x, z).r < SPIRAL_HILL.radius + 4,
    marks: {
      carouselHop: carouselHop.at, mega1: mega1.at, mega2: mega2.at, mega3: mega3.at,
      loopLaunch: loopLaunch.at, coasterStep: coasterStep.at, flumeStep: flumeStep.at,
      hipLeft: hipLeft.at, hipRight: hipRight.at, arenaSplit: arenaSplitAt,
      arenaTable: arenaTable.at, pirateJump: pirateJump.at, whoops: whoops.at, finish: finish.at,
    },
  });

  const jump = (at: number, lip: number, land: number, kind: Feature['kind'] = 'table'): Feature =>
    ({ kind, from: at, lip: at + lip, land: at + land });

  const features: Feature[] = [
    jump(carouselHop.at, 15, 25),
    jump(mega1.at, 17, 29),
    jump(mega2.at, 21, 36),
    jump(mega3.at, 24, 40),
    jump(loopLaunch.at, 18, 30),
    jump(coasterStep.at, 16.4, 28, 'gap'),
    jump(flumeStep.at, 18.4, 29),
    jump(hipLeft.at, 17, 29),
    jump(hipRight.at, 12, 20),
    jump(arenaSplitAt, 17.4, 39, 'gap'),
    jump(arenaTable.at, 19, 38),
    jump(pirateJump.at, 14.4, 29, 'gap'),
    { kind: 'whoops' as const, from: whoops.at, lip: whoops.at, land: whoops.at + whoops.shape.length },
    jump(finish.at, 22, 46),
  ].sort((a, b) => a.from - b.from);

  return {
    features,
    map: withSolids({
      ...FUN_FAIR_INFO,
      region: REGION,
      ground: track.ground,
      beyond,
      waters: [SPLASH_WATER, FLUME_WATER],
      offTrack: 'grass',
      route: track.route,
      spots: [
        { id: 'mega-ramps', name: 'Mega-ramps', s: bend(1).to },
        { id: 'coaster', name: 'Coaster hill', s: bend(2).to },
        { id: 'funnel', name: 'The funnel', s: bend(4).from - 24 },
        { id: 'water-ride', name: 'Water ride', s: bend(7).to },
        { id: 'haunted', name: 'Haunted hill', s: bend(8).to },
        { id: 'arena', name: 'Stunt arena', s: bend(10).to },
        { id: 'whoops', name: 'Color whoops', s: bend(12).to },
        { id: 'half-pipe', name: 'Half-pipe', s: Math.round(track.route.locate(-120, -48).s), at: { x: -120, z: -48, heading: 0 } },
      ],
      props,
      laps: 2,
      parTime: 150,
      grid: [3, 8].flatMap((back) => [5.5, 3.3, 1.1, -1.1, -3.3, -5.5].map((off) => track.beside(-back, off))),
    }),
  };
}
