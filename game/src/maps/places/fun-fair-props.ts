/** Fairground rides, landmarks, stalls, lighting, track safety and trees for Fun Fair. */
import type { Prop, SolidPart } from '../../contracts/map.ts';
import type { BuiltTrack, Loose, Region } from '../build.ts';
import { Dresser } from '../build.ts';
import type { Line } from '../line.ts';
import { lumps, random } from '../noise.ts';

const box = (wide: number, long: number, top: number, x = 0, z = 0, kind: SolidPart['kind'] = 'building'): SolidPart =>
  ({ kind, shape: 'box', x, z, radius: wide / 2, half: long / 2, bottom: 0, top });
const round = (radius: number, top: number, x = 0, z = 0, kind: SolidPart['kind'] = 'building'): SolidPart =>
  ({ kind, shape: 'round', x, z, radius, half: 0, bottom: 0, top });

/** Solid footprints matching every solid `'made'` model in `render/places/funpark.ts`. */
export const PARTS: Record<string, readonly SolidPart[]> = {
  wheel: [box(16, 10, 44)],
  carousel: [round(8.5, 11)],
  coaster_loop: [box(3.6, 3.6, 14, 0, 0, 'wall'), box(3.6, 3.6, 14, -28, 0, 'wall')],
  coaster_rail: [box(5.2, 4.0, 13, 0, -11, 'wall'), box(5.2, 4.0, 13, 0, 11, 'wall')],
  droptower: [box(6.6, 6.6, 48)],
  pirate: [box(3.6, 8.6, 19, -7.2, 0), box(3.6, 8.6, 19, 7.2, 0)],
  flume: [box(8.0, 28, 14, 0, -1)],
  teacups: [round(7.6, 5.5)],
  rocket: [round(5.0, 36)],
  slide: [box(10.2, 25, 13, 0, 0.5)],
  bigtop: [round(11, 14)],
  haunted: [box(14, 12.6, 15, 0, 0.6)],
  bumper: [box(16.2, 12.2, 6.5)],
  stall: [box(5.2, 3.4, 4.2)],
  ticket: [round(1.55, 4.0)],
  popcorn: [box(1.4, 2.2, 2.6)],
  arch: [box(3.0, 3.0, 13.5, 0, 0, 'wall'), box(3.0, 3.0, 13.5, -24, 0, 'wall')],
  stringlights: [round(0.18, 7.6, 0, 0, 'pole'), round(0.18, 7.6, -21, 0, 'pole')],
  benchcan: [box(3.2, 1.0, 1.0, 0, 0, 'bench')],
  lamp: [round(0.2, 6.0, 0, 0, 'pole')],
};

export interface DressRefs {
  line: Line;
  region: Region;
  playground: readonly Loose[];
  inWater(x: number, z: number): boolean;
  onHalfPipe(x: number, z: number, pad: number): boolean;
  onSpiral(x: number, z: number): boolean;
  marks: {
    carouselHop: number;
    mega1: number;
    mega2: number;
    mega3: number;
    loopLaunch: number;
    coasterStep: number;
    flumeStep: number;
    hipLeft: number;
    hipRight: number;
    arenaSplit: number;
    arenaTable: number;
    pirateJump: number;
    whoops: number;
    finish: number;
  };
}

function made(make: string, x: number, z: number, heading = 0, variant = 0): Prop {
  const parts = PARTS[make];
  return parts ? { kind: 'made', make, x, z, heading, variant, parts } : { kind: 'made', make, x, z, heading, variant };
}

/** Places all rides, landmarks, stalls, overhead arches, string lights, track safety and perimeter park trees. */
export function dressFunFair(track: BuiltTrack, refs: DressRefs): Prop[] {
  const { line, region, marks } = refs;
  const { bend, straight, length } = line;
  const d = new Dresser(track);
  const put = (make: string, x: number, z: number, heading = 0, variant = 0) => d.props.push(made(make, x, z, heading, variant));

  // ---- Start/finish gates & grand Main Street entrance ----
  d.gate(0, 'START · FINISH');
  d.gate(marks.finish + 21, 'FUN FAIR');
  const archAt = track.beside(12, 12);
  put('arch', archAt.x, archAt.z, archAt.heading);

  // Overhead strings of warm lights along Main Street (clear of the Finish Table airspace, in patches (-2,-1) and (-2,0)).
  for (const z of [-24, -4, 18, 56, 74, 92, 110, 126]) {
    put('stringlights', -219.5, z, 0);
  }

  // All 4 kinds of game stalls lining both sides of Main Street inside patch (-2, 0).
  const stallZs = [22, 34, 62, 76, 90, 104, 118] as const;
  stallZs.forEach((z, i) => {
    put('stall', -215.5, z, -Math.PI / 2, i % 4);
    put('stall', -244.5, z, Math.PI / 2, (i + 2) % 4);
  });
  // Ticket booths & popcorn carts along Main Street, Carousel, Ferris Plaza and Stunt Arena walkway.
  put('ticket', -215.5, 10, -Math.PI / 2);
  put('ticket', -244.5, 10, Math.PI / 2);
  put('ticket', -188, 174, -0.6);
  for (const [x, z, h] of [[-216, 48, -Math.PI / 2], [-244, 48, Math.PI / 2], [22, 218, 0], [82, -217, Math.PI], [122, -217, Math.PI]] as const)
    put('popcorn', x, z, h);

  // ---- Major fairground rides & skyline landmarks ----
  put('wheel', 10, 198, 0);
  put('carousel', -168, 178, 0.4);
  put('droptower', 118, 174, 0);
  put('teacups', 52, 152, 0.2);
  put('bigtop', -148, 122, -0.8, 0);
  put('bigtop', 148, -78, 2.4, 1);
  put('slide', -172, 62, Math.PI / 2);
  put('bumper', -178, -58, Math.PI / 2);
  put('flume', 132, 34, Math.PI);
  put('haunted', 182, -192, 0.35);
  put('pirate', 32, -180, Math.PI / 2);
  put('rocket', -28, 72, 0);

  // Two towering Roller Coaster Loops straddling the Coaster straight & climb!
  for (const s of [marks.loopLaunch + 24, marks.coasterStep + 18]) {
    const p = track.beside(s, 14);
    put('coaster_loop', p.x, p.z, p.heading);
  }
  // Parallel Roller Coaster trestle rails along the inside of Coaster Hill (with standing train on the high section).
  put('coaster_rail', 218, 148, 0, 1);
  for (const z of [116, 86, 56]) put('coaster_rail', 218, z, 0, 0);

  // Swaying balloon clusters (confined to 4 patches) & park bench + trash can pairs (confined to 3 patches).
  for (const [x, z] of [
    [-216, 16], [-244, 16], [-216, 126], [-244, 126],
    [-190, 166], [-148, 196],
    [-6, 214], [28, 214], [64, 172],
    [40, -217], [140, -217], [90, -217],
  ] as const) put('balloons', x, z, 0);

  for (const [x, z, h] of [
    [-216, 54, -Math.PI / 2], [-216, 110, -Math.PI / 2], [-244, 54, Math.PI / 2], [-244, 110, Math.PI / 2],
    [-2, 222, 0], [24, 222, 0], [48, 182, -Math.PI / 2],
    [54, -217, Math.PI], [102, -217, Math.PI], [150, -217, Math.PI],
  ] as const) put('benchcan', x, z, h);

  // ---- Stunt Arena grandstands, stadium floodlights & fences ----
  const arenaFrom = straight(10).from;
  for (const m of [32, 62, 108, 142]) {
    d.beside('stand', arenaFrom + m, 1, 7.5, { turn: -Math.PI / 2 });
    d.beside('stand', arenaFrom + m, -1, 7.5, { turn: Math.PI / 2 });
  }
  for (const side of [1, -1] as const) {
    d.row('fence', arenaFrom + 16, arenaFrom + 164, 2.5, side, 2.0);
    for (const m of [20, 90, 158]) d.beside('light', arenaFrom + m, side, 12, { turn: side > 0 ? -Math.PI / 2 : Math.PI / 2 });
  }
  // Main Street crowd stands along the Finish Table landing.
  for (const s of [length - 62, length - 44]) d.beside('stand', s, -1, 8.5, { turn: Math.PI / 2 });
  d.row('fence', length - 56, length + 8, 2.5, -1, 1.8);
  d.row('fence', length - 56, length + 8, 2.5, 1, 1.8);

  // ---- Corner arrows, bales, tyres & feature signs/flags ----
  for (let i = 0; i < 16; i++) {
    const { from: a, to, turn } = bend(i);
    const out = -turn as 1 | -1;
    if (i !== 1 && i !== 5) for (const back of [14, 8]) d.beside('arrow', a - back, out, 1.4, { variant: turn > 0 ? 0 : 1 });
    if (i === 4 || i === 5 || i === 15 || i === 0 || i === 10 || i === 11)
      d.row('bale', a + 4, to - 4, 2.4, out, 1.5, { variant: 0 });
    else for (let s = a + 5; s < to - 4; s += 8) d.beside('flag', s, out, 1.2, { variant: i % 3 });
    d.row('tyres', (a + to) / 2 - 3, (a + to) / 2 + 3, 1.6, turn as 1 | -1, 2.6);
  }

  for (const [text, s] of [
    ['CAROUSEL HOP', marks.carouselHop], ['MEGA RAMPS', marks.mega1], ['COASTER LOOP', marks.loopLaunch],
    ['STEP-UP', marks.coasterStep], ['THE FUNNEL', bend(4).from - 6], ['LOG FLUME', marks.flumeStep],
    ['LEFT HIP', marks.hipLeft], ['RIGHT HIP', marks.hipRight], ['BIG TRIPLE', marks.arenaSplit],
    ['PIRATE SHIP', marks.pirateJump], ['COLOR WHOOPS', marks.whoops],
  ] as const) d.beside('sign', s - 3, 1, 1.3, { text });
  d.beside('sign', marks.arenaSplit - 3, -1, 1.3, { text: 'EASY LINE' });

  for (const [s, lip] of [
    [marks.carouselHop, 15], [marks.mega1, 17], [marks.mega2, 21], [marks.mega3, 24],
    [marks.loopLaunch, 18], [marks.coasterStep, 16], [marks.flumeStep, 18], [marks.hipLeft, 17],
    [marks.hipRight, 12], [marks.arenaSplit, 17], [marks.arenaTable, 19], [marks.pirateJump, 14], [marks.finish, 21],
  ] as const) for (const side of [1, -1] as const) d.beside('flag', s + lip, side, 0.45, { variant: 2 });

  // Bright carnival color markers along every bump of Color Whoops!
  for (let i = 0; i < 10; i++) {
    const s = marks.whoops + (i + 0.5) * 4.8;
    for (const side of [1, -1] as const) {
      d.beside('flag', s, side, 0.55, { variant: i % 3 });
      d.beside('cone', s, side, 0.35);
    }
  }
  // Guide posts along the entire lap so dusk sightlines stay sharp.
  for (let s = 14; s < length; s += 20) for (const side of [1, -1] as const) d.beside('post', s, side, 0.5, { variant: 1 });

  // Warm dusk lamps lighting the whole lap (kept inside [-256, 256] so patch count stays <= 15!).
  for (let s = 26; s < length; s += 38) {
    const side = (Math.floor(s / 38) % 2 ? 1 : -1) as 1 | -1;
    let off = 0;
    let p = track.beside(s, 0);
    do {
      off += 0.5;
      p = track.beside(s, side * off);
    } while (off < 24 && track.clearOf(p.x, p.z) < 4.3);
    if (off < 24 && Math.abs(p.x) < 256 && Math.abs(p.z) < 256 && !refs.inWater(p.x, p.z)) {
      put('lamp', p.x, p.z, p.heading + (side > 0 ? Math.PI : 0));
    }
  }
  // Lamps framing the off-track Half-Pipe decks & Spiral Hill entry!
  for (const [x, z, h] of [
    [-136, -42, Math.PI / 2], [-136, 2, Math.PI / 2], [-104, -42, -Math.PI / 2], [-104, 2, -Math.PI / 2],
    [-84, 58, Math.PI / 2], [-14, 10, 0], [30, 86, -Math.PI / 2],
  ] as const) put('lamp', x, z, h);

  // Flags marking the off-track freestyle ramps.
  for (const l of refs.playground) {
    const lip = Math.min(12, l.shape.length * 0.35);
    for (const side of [1, -1]) {
      const v = side * (l.halfWidth + l.sides + 0.6);
      d.props.push({
        kind: 'flag', heading: l.heading, variant: 1,
        x: l.x + lip * Math.sin(l.heading) + v * Math.cos(l.heading),
        z: l.z + lip * Math.cos(l.heading) - v * Math.sin(l.heading),
      });
    }
  }

  // ---- Park trees & ornamental bushes around the perimeter and quiet lawns ----
  const pick = random(9417);
  const clumps = lumps(9418, 52);
  const clearOfAll = (x: number, z: number, pad: number) => {
    if (track.clearOf(x, z) < pad || refs.inWater(x, z) || refs.onHalfPipe(x, z, pad) || refs.onSpiral(x, z)) return false;
    for (const l of refs.playground) {
      const u = (x - l.x) * Math.sin(l.heading) + (z - l.z) * Math.cos(l.heading);
      const v = Math.abs((x - l.x) * Math.cos(l.heading) - (z - l.z) * Math.sin(l.heading));
      if (v < l.halfWidth + l.sides + pad && u > -36 && u < l.shape.length + 34) return false;
    }
    return d.props.every((p) => p.kind === 'fence' || p.kind === 'post' || p.kind === 'flag' || p.kind === 'cone' || Math.hypot(p.x - x, p.z - z) > (p.kind === 'made' ? 16 : 4.5));
  };
  for (let x = region.x0 + 10; x < region.x1 - 10; x += 18) {
    for (let z = region.z0 + 10; z < region.z1 - 10; z += 18) {
      const px = x + pick() * 14, pz = z + pick() * 14;
      const chance = pick(), size = pick(), variant = Math.floor(pick() * 5);
      const outer = Math.min(px - region.x0, region.x1 - px, pz - region.z0, region.z1 - pz) < 62;
      const density = outer ? 0.52 + 0.3 * clumps(px, pz) : 0.14 + 0.18 * clumps(px, pz);
      if (chance < density && clearOfAll(px, pz, 9)) {
        d.props.push({ kind: 'tree', x: px, z: pz, heading: 6.28 * size, scale: 0.8 + 0.55 * size, variant });
      } else if (chance > 0.9 && clearOfAll(px, pz, 6)) {
        d.props.push({ kind: 'bush', x: px, z: pz, heading: 6.28 * size, scale: 0.7 + 0.6 * size, variant: variant % 3 });
      }
    }
  }

  return d.props;
}
