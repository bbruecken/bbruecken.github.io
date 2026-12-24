/**
 * A few blocks of a city to ride about in, with a race loop through its streets.
 * The ground holds what slopes or curves: kerbs, quarter pipes, the canal, dirt.
 * Everything with upright sides (ledges, roofs, docks, stairs) is a prop whose top
 * wheels can ride on. Shapes run along the axes with corners on whole or half
 * metres, so that what is drawn is what is ridden.
 */
import type { Surface } from '../contracts/bike.ts';
import type { BuiltKind, Prop, StartSpot, TrackPoint } from '../contracts/map.ts';
import { groundFromHeight } from '../sim/ground.ts';
import { clamp, smoothstep } from '../sim/math.ts';
import { buildTrack, Dresser, leap, lumpsInARow, mound, together, type BuiltMap, type Feature, type Region, type Shape } from './build.ts';
import { closedLine } from './line.ts';
import { withSolids } from './solids.ts';

export const CITY_INFO = {
  id: 'city', name: 'Concrete City', theme: 'city',
  blurb: 'Streets, roofs and ledges to roam: ramps, stairs, a skate plaza and a dry canal, with a race loop through it all.',
} as const;

const REGION: Region = { x0: -150, x1: 150, z0: -150, z1: 150 };
/** Kerb: height, and width of its slope, m. */
const KERB = 0.12;
const KERB_RUN = 0.5;
const HALF = 4.5;
const PI = Math.PI;
/** Headings along the axes. */
const N = 0;
const E = PI / 2;
const S = PI;
const W = -PI / 2;

type Rect = readonly [x0: number, x1: number, z0: number, z1: number];
/** How far inside a rectangle, negative outside. */
const inside = ([x0, x1, z0, z1]: Rect, x: number, z: number) => Math.min(x - x0, x1 - x, z - z0, z1 - z);

// ---- Blocks between the streets ---------------------------------------------

const SQUARE: Rect = [-92, -38, 38, 92];
const PLAZA: Rect = [-92, -34, -102, -30];
const PARK: Rect = [-92, -34, -22, 22];
const PARKING: Rect = [-22, 32, -102, 22];
const ALLEY: Rect = [-22, 32, 38, 92];
const ROOFS: Rect = [48, 106, -102, 40];
const SITE: Rect = [48, 106, 46, 102];
const DOCKS: Rect = [-150, -108, -102, 108];
const TERRACE: Rect = [-92, -38, 126, 146];
const PAVED: readonly Rect[] = [
  SQUARE, PLAZA, PARK, PARKING, ALLEY, ROOFS, DOCKS, [-150, 150, -150, -120], [-150, -108, 108, 150], [-108, 150, 118, 150],
];
/** Middle of the canal, half its floor, and the width of its walls, m. */
const CANAL = { x: 128, floor: 7, wall: 4, depth: 2.5, from: -98, to: 98, slope: 20 };

// ---- Shapes on the ground ---------------------------------------------------

/** A shape that starts at a point and runs along an axis, with sloping sides. */
interface Laid { x: number; z: number; heading: number; shape: Shape; half: number; sides: number }

/** A quarter of a round pipe, its flat top, and a slope down behind it. */
function quarter(radius: number, height: number, top: number, down: number): Shape {
  const run = Math.sqrt(radius * radius - (radius - height) * (radius - height));
  return {
    length: run + top + down,
    height: (u) => (u < run ? radius - Math.sqrt(radius * radius - u * u)
      : u < run + top ? height : height * Math.max(0, 1 - (u - run - top) / down)),
  };
}
/** Two of them back to back. */
function spine(radius: number, height: number, top: number): Shape {
  const run = Math.sqrt(radius * radius - (radius - height) * (radius - height));
  const length = 2 * run + top;
  const half = quarter(radius, height, top, 1);
  return { length, height: (u) => half.height(Math.min(u, length - u)) };
}
/** Straight up, flat, straight down. */
const box = (height: number, up: number, top: number, down: number): Shape => ({
  length: up + top + down,
  height: (u) => height * clamp(Math.min(u / up, (up + top + down - u) / down), 0, 1),
});

const STREET_TABLE = leap({ height: 1.4, up: 12, deck: 12, slope: 0.22, out: 8 });
const DIRT_TABLE = leap({ height: 1.7, up: 14, deck: 11, slope: 0.22, out: 9 });
const RIPPLES = lumpsInARow(6, 4.5, 0.4);
const DOUBLE = together([0, mound(1.3, 9, 0.8, 11)], [9, leap({ height: 1.3, up: 10, deck: 6, slope: 0.22, out: 8 })]);
const SITE_DOUBLE = together([0, mound(1.6, 10, 0.8, 11)], [10, leap({ height: 1.6, up: 10, deck: 5, slope: 0.26, out: 8 })]);

const LAID: readonly Laid[] = [
  // The race loop.
  { x: -100, z: -10, heading: N, shape: STREET_TABLE, half: 5, sides: 1.5 },
  { x: 58, z: 110, heading: E, shape: DIRT_TABLE, half: 5, sides: 2 },
  { x: 84, z: -110, heading: W, shape: RIPPLES, half: 5, sides: 1.5 },
  { x: 26, z: -110, heading: W, shape: DOUBLE, half: 5, sides: 1.5 },
  // Skate plaza: a run between two quarter pipes with a spine, then a funbox and its bank.
  { x: -82, z: -91, heading: S, shape: quarter(4.5, 2, 2.5, 4), half: 7, sides: 2 },
  { x: -82, z: -41, heading: N, shape: quarter(4.5, 2, 2.5, 4), half: 7, sides: 2 },
  { x: -82, z: -68.5, heading: N, shape: spine(4.5, 1.5, 0.5), half: 6, sides: 2 },
  { x: -62, z: -75, heading: N, shape: box(1.2, 3.5, 7, 3.5), half: 3, sides: 3 },
  { x: -62, z: -41, heading: N, shape: box(1.6, 4, 2, 4), half: 5, sides: 3 },
  { x: -62, z: -91, heading: S, shape: box(1.6, 4, 2, 4), half: 5, sides: 3 },
  // Building site.
  { x: 58, z: 92, heading: E, shape: SITE_DOUBLE, half: 3, sides: 2.5 },
  // Up the side of the terrace.
  { x: -30, z: 136, heading: W, shape: box(1.8, 8, 4, 0.5), half: 5, sides: 2 },
];
/** Heaps of dirt: middle, reach and height. */
const HEAPS = [[61, 58, 8, 2.4], [75, 63, 7, 1.8], [90, 56, 9, 2.6]] as const;

const TILE = 8;
const laidAt = new Map<number, Laid[]>();
const tile = (x: number, z: number) => (Math.floor(x / TILE) + 64) * 128 + Math.floor(z / TILE) + 64;
for (const l of LAID) {
  const [sin, cos] = [Math.round(Math.sin(l.heading)), Math.round(Math.cos(l.heading))];
  const reach = l.half + l.sides;
  const xs = [l.x - Math.abs(cos) * reach + Math.min(0, sin * l.shape.length), l.x + Math.abs(cos) * reach + Math.max(0, sin * l.shape.length)];
  const zs = [l.z - Math.abs(sin) * reach + Math.min(0, cos * l.shape.length), l.z + Math.abs(sin) * reach + Math.max(0, cos * l.shape.length)];
  for (let x = Math.floor(xs[0]! / TILE) * TILE; x <= xs[1]!; x += TILE)
    for (let z = Math.floor(zs[0]! / TILE) * TILE; z <= zs[1]!; z += TILE) {
      const list = laidAt.get(tile(x, z));
      if (list) list.push(l);
      else laidAt.set(tile(x, z), [l]);
    }
}

function laidHeight(l: Laid, x: number, z: number): number {
  const sin = Math.round(Math.sin(l.heading));
  const cos = Math.round(Math.cos(l.heading));
  const u = (x - l.x) * sin + (z - l.z) * cos;
  if (u <= 0 || u >= l.shape.length) return 0;
  const off = Math.abs((x - l.x) * cos - (z - l.z) * sin);
  if (off >= l.half + l.sides) return 0;
  return l.shape.height(u) * Math.min(1, (l.half + l.sides - off) / l.sides);
}

/** How deep the canal is, 0 to 1, by the way along it and across. */
function canal(x: number, z: number): number {
  const across = clamp((CANAL.floor + CANAL.wall - Math.abs(x - CANAL.x)) / CANAL.wall, 0, 1);
  if (across === 0) return 0;
  return across * smoothstep(0, CANAL.slope, Math.min(z - CANAL.from, CANAL.to - z));
}

function height(x: number, z: number): number {
  let paved = 0;
  for (const r of PAVED) paved = Math.max(paved, Math.min(1, inside(r, x, z) / KERB_RUN));
  let h = 0;
  for (const l of laidAt.get(tile(x, z)) ?? []) h = Math.max(h, laidHeight(l, x, z));
  if (z > 118) h = Math.max(h, 1.8 * clamp((inside(TERRACE, x, z) + 4) / 4, 0, 1));
  const site = inside(SITE, x, z);
  if (site > 0)
    for (const [hx, hz, reach, high] of HEAPS) {
      const d = 1 - ((x - hx) * (x - hx) + (z - hz) * (z - hz)) / (reach * reach);
      if (d > 0) h = Math.max(h, high * d * d);
    }
  const park = inside(PARK, x, z);
  if (park > 0)
    h += smoothstep(1, 8, park) * (0.55 + 0.35 * Math.sin(x * 0.31 + 1) * Math.sin(z * 0.27) + 0.3 * Math.sin(x * 0.13 - z * 0.17));
  return KERB * Math.max(0, paved) + h - CANAL.depth * canal(x, z);
}

/** The canal and the building site are not road either. */
const NO_ROAD: readonly Rect[] = [
  ...PAVED, SITE, [CANAL.x - CANAL.floor - CANAL.wall, CANAL.x + CANAL.floor + CANAL.wall, CANAL.from, CANAL.to],
];
function kerb(x: number, z: number): number {
  let on = -Infinity;
  for (const r of NO_ROAD) on = Math.max(on, inside(r, x, z));
  return -on;
}

function surface(x: number, z: number): Surface {
  if (inside(PARK, x, z) > 1) return Math.abs(z - 0.25 * (x + 63) * 0.4) < 1.5 ? 'loam' : 'grass';
  if (inside(SITE, x, z) > 0) return Math.sin(x * 0.4) + Math.sin(z * 0.33) > 1.2 ? 'sand' : 'loam';
  if (z > 102.5 && z < 117.5 && x > 54 && x < 104) return 'loam';
  return 'concrete';
}

// ---- Things to ride on --------------------------------------------------------

type Point3 = readonly [x: number, z: number, top: number];

/** Where the freeride lines leave the ground and land, for tests. Speeds in m/s. */
export interface CityGap { name: string; from: TrackPoint; run: number; lip: number; land: number; speed: number }
/** A ledge from end to end, with its ramps. */
export interface CityLedge { name: string; width: number; points: readonly Point3[]; speed: number }

class Builder {
  readonly props: Prop[] = [];

  /** A block whose near end has its top `high` above the ground at `x`, `z`, its middle. */
  put(kind: BuiltKind, x: number, z: number, heading: number, wide: number, long: number, high: number,
    extra: Partial<Pick<Prop, 'rise' | 'lift' | 'variant'>> = {}): void {
    this.props.push({ kind, x, z, heading, size: { wide, high, long }, ...extra });
  }

  /** A building that fills a rectangle. */
  building([x0, x1, z0, z1]: Rect, high: number, variant = 0): void {
    this.put('building', (x0 + x1) / 2, (z0 + z1) / 2, 0, x1 - x0, z1 - z0, high, { variant });
  }

  /** A wedge from `low` to `high` over `long` metres, starting at a point. */
  ramp(x: number, z: number, heading: number, wide: number, long: number, low: number, high: number, kind: BuiltKind = 'ramp'): void {
    const [mx, mz] = [x + (Math.sin(heading) * long) / 2, z + (Math.cos(heading) * long) / 2];
    // The foot is a little under the ground, so there is no lip to ride into.
    this.put(kind, mx, mz, heading, wide, long, Math.max(0.01, low), { rise: high - Math.max(0.01, low) });
  }

  /** On top of something `on` metres high: a wedge with nothing solid below. */
  kicker(x: number, z: number, heading: number, wide: number, long: number, on: number, rise: number): void {
    const [mx, mz] = [x + (Math.sin(heading) * long) / 2, z + (Math.cos(heading) * long) / 2];
    this.put('ramp', mx, mz, heading, wide, long, 0.01, { lift: on - 0.01, rise });
  }

  /** A wall to ride along: blocks end to end, a little into one another. */
  ledge(points: readonly Point3[], width: number, kind: BuiltKind = 'block'): void {
    for (let i = 1; i < points.length; i++) {
      const [ax, az, a] = points[i - 1]!;
      const [bx, bz, b] = points[i]!;
      const length = Math.hypot(bx - ax, bz - az);
      const over = 0.04;
      const slope = (b - a) / length;
      this.put(kind, (ax + bx) / 2, (az + bz) / 2, Math.atan2(bx - ax, bz - az), width, length + 2 * over,
        Math.max(0.01, a - slope * over), Math.abs(b - a) > 1e-6 ? { rise: b - a + 2 * slope * over } : {});
    }
  }
}

/** Points round part of a circle; angles as headings from its middle. */
function arc(x: number, z: number, radius: number, from: number, to: number, top: number, steps: number): Point3[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps;
    return [x + radius * Math.sin(a), z + radius * Math.cos(a), top] as const;
  });
}

/** From wide and low to narrow and high. Each has a ramp up at both ends. */
export const CITY_LEDGES: readonly CityLedge[] = [
  { name: 'wide', width: 1, speed: 4, points: [[-87, 43, 0], [-87, 46, 0.3], [-87, 80, 0.3], [-87, 83, 0]] },
  { name: 'medium', width: 0.8, speed: 3.5, points: [[-81, 43, 0], [-81, 47, 0.5], [-81, 78, 0.5], [-81, 82, 0]] },
  { name: 'sloping', width: 0.6, speed: 3.5, points: [[-75, 43, 0], [-75, 47, 0.5], [-75, 60, 1], [-75, 66, 1], [-75, 78, 0.5], [-75, 82, 0]] },
  {
    name: 'curved', width: 0.5, speed: 3,
    points: [[-69, 43, 0], [-69, 48, 0.7],
      ...Array.from({ length: 28 }, (_, i): Point3 => [-69 + 1.6 * (1 - Math.cos((2 * PI * (i + 1)) / 28)), 48 + i + 1, 0.7]), [-69, 81, 0]],
  },
  { name: 'narrow', width: 0.38, speed: 3, points: [[-60, 43, 0], [-60, 49, 1], [-60, 75, 1], [-60, 81, 0]] },
  { name: 'canal side', width: 0.6, speed: 4, points: [[114, 60, 0], [114, 55, 0.6], [114, -40, 0.6], [114, -45, 0]] },
  {
    name: 'link', width: 0.8, speed: 3,
    points: [[-54, 43, 0], [-54, 47, 0.5], ...arc(-47, 80, 7, -PI / 2, PI / 2, 0.5, 20), [-40, 47, 0.5], [-40, 43, 0]],
  },
];

export const CITY_GAPS: readonly CityGap[] = [
  { name: 'parking to roof', from: { x: 25, z: -101, heading: N }, run: 57, lip: 57, land: 64, speed: 12.5 },
  { name: 'first roof', from: { x: 60, z: 45, heading: S }, run: 51, lip: 51, land: 57, speed: 11.5 },
  { name: 'second roof', from: { x: 60, z: -13, heading: S }, run: 27, lip: 27, land: 35, speed: 12.5 },
  { name: 'docks', from: { x: -114, z: -66, heading: N }, run: 46, lip: 46, land: 52, speed: 11.5 },
  { name: 'dirt double', from: { x: 44, z: 92, heading: E }, run: 24.5, lip: 24.5, land: 34, speed: 12.5 },
];

function dress(b: Builder): void {
  for (const l of CITY_LEDGES) {
    const n = l.points.length - 1;
    // The ramps are never narrower than a metre: getting on is not the hard part.
    b.ledge(l.points.slice(0, 2), Math.max(1, l.width), 'ramp');
    b.ledge(l.points.slice(1, n), l.width);
    b.ledge(l.points.slice(n - 1), Math.max(1, l.width), 'ramp');
  }
  // Square: steps round a dry fountain, inside the linking ledge.
  b.put('block', -47, 62, 0, 9, 9, 0.16);
  b.put('block', -47, 62, 0, 6, 6, 0.32);
  b.put('planter', -47, 62, 0, 2, 2, 1.1);

  // Skate plaza: a long manual pad, a low one, and two ledges beside them.
  b.put('block', -45, -66, 0, 3, 18, 0.2);
  b.put('block', -45, -41, 0, 3, 8, 0.2);
  b.ledge([[-39, -92, 0], [-39, -89, 0.35], [-39, -70, 0.35]], 0.7);
  b.ledge([[-39, -62, 0], [-39, -59, 0.35], [-39, -42, 0.35], [-39, -39, 0]], 0.7);

  // Parking deck with a ramp from the street, an upper level, and a ramp down to the open lot.
  b.building([-16, 30, -84, -44], 3, 4);
  b.ramp(25, -100, N, 10, 16, 0, 3);
  b.building([-16, 0, -84, -64], 5, 4);
  b.put('ramp', 7, -78, W, 8, 14, 0.01, { lift: 2.99, rise: 2 });
  b.ramp(-12, -28, S, 8, 16, 0, 3);
  // Off the deck, over the gap, onto the next roof, down, and onto a ledge.
  b.kicker(25, -48, N, 8, 4, 3, 0.8);
  b.building([19, 31, -37, -13], 2.6, 1);
  b.ramp(25, -1, S, 10, 12, 0, 2.6);
  b.ledge([[25, 3, 0], [25, 6, 0.5], [25, 19, 0.5]], 0.8);
  for (const [i, x] of [-18, -14.5, -11, 0, 3.5, 10.5].entries()) if (i !== 3) b.put('car', x, 14, i % 2 ? N : S, 1.85, 4.4, 1.45, { variant: i });
  for (const [i, x] of [2, 5.5, 9].entries()) b.put('car', x, -20, N, 1.85, 4.4, 1.45, { variant: i + 2 });
  b.ramp(-4, -4, N, 3, 4, 0, 1);
  b.ramp(-4, 12, S, 3, 6, 0, 1);

  // Alley between two tall houses.
  b.building([-20, 1, 41, 91], 11, 0);
  b.building([9, 30, 41, 91], 15, 2);
  b.put('skip', 2.2, 58, N, 1.8, 3.6, 1.3);
  b.put('container', 7.7, 74, N, 2.4, 6, 2.4, { variant: 1 });
  b.ramp(4.4, 46, N, 1.6, 3.5, 0, 0.8);

  // A row of roofs: ramp up, two gaps, ramp down, with side ramps as ways out.
  b.ramp(60, 42, S, 10, 16, 0, 3.2);
  b.building([55, 65, -6, 26], 3.2, 3);
  b.kicker(60, -2, S, 8, 4, 3.2, 0.7);
  b.building([55, 65, -40, -12], 2.9, 1);
  b.kicker(60, -36, S, 8, 4, 2.9, 0.8);
  b.building([55, 65, -74, -48], 2.4, 3);
  b.ramp(60, -87, N, 10, 13, 0, 2.4);
  b.ramp(78, 12, W, 6, 13, 0, 3.2);
  b.ramp(78, -20, W, 6, 13, 0, 2.9);
  b.building([84, 105, -2, 39], 13, 2);
  b.building([84, 105, -50, -10], 9, 0);
  b.building([84, 105, -101, -58], 17, 1);
  b.building([70, 80, -72, -34], 7, 3);

  // Building site: planks from block to block, and containers.
  b.ramp(68, 74, E, 0.8, 5, 0, 1.2, 'plank');
  b.put('block', 74, 74, 0, 2, 2, 1.2);
  b.put('plank', 78, 74, E, 0.6, 6.1, 0.1, { lift: 1.1 });
  b.put('block', 82, 74, 0, 2, 2, 1.2);
  b.ramp(88, 74, W, 0.8, 5, 0, 1.2, 'plank');
  b.put('container', 101, 72, N, 2.4, 6, 2.4, { variant: 0 });
  b.put('container', 101, 80, N, 2.4, 6, 2.4, { variant: 2 });
  b.put('skip', 98, 64, E, 1.8, 3.6, 1.3);

  // Loading docks along the west side.
  b.ramp(-114, -64, N, 6, 10, 0, 1.1);
  b.put('block', -114, -37, 0, 6, 34, 1.1);
  b.kicker(-114, -24, N, 5, 4, 1.1, 0.6);
  b.put('block', -114, 1, 0, 6, 30, 0.9);
  b.ramp(-114, 24, S, 6, 8, 0, 0.9);
  for (const [z0, z1, high, v] of [[-101, -70, 12, 0], [-68, -18, 8, 1], [-15, 30, 10, 2], [33, 70, 16, 0], [73, 106, 9, 3]] as const)
    b.building([-148, -119, z0, z1], high, v);
  b.put('container', -114.5, 48, N, 2.4, 6, 2.4, { variant: 1 });
  b.put('skip', -114.5, 58, N, 1.8, 3.6, 1.3);

  // Terrace: two flights of steps down its front, with a sloping wall beside each.
  for (const [x, wide] of [[-78, 6], [-58, 9]] as const) {
    const steps = 10;
    for (let i = 0; i < steps; i++) {
      const z = 122.2 + 0.4 * i;
      b.put('block', x, z, 0, wide, 0.4, Math.max(0.05, 1.8 * ((i + 1) / steps) - 1.8 * clamp((z - 122) / 4, 0, 1)));
    }
    for (const side of [-1, 1]) {
      const at = x + side * (wide / 2 + 0.6);
      b.put('block', at, 124, N, 0.6, 5, -0.625, { rise: 2.25, variant: 1 });
    }
  }
  b.building([-107, -96, 121, 148], 9, 1);
  b.building([-20, 30, 124, 148], 12, 0);
  b.building([34, 84, 124, 148], 8, 3);
  b.building([88, 148, 126, 148], 14, 2);
  for (const [x0, x1, high, v] of [[-146, -100, 10, 2], [-96, -60, 14, 0], [-57, -20, 8, 3], [-17, 24, 18, 1], [27, 70, 11, 0], [73, 146, 9, 2]] as const)
    b.building([x0, x1, -148, -126], high, v);
}

// ---- The map ------------------------------------------------------------------

export function city(): BuiltMap {
  const line = closedLine([
    [-100, 100, 14], [-30, 100, 14], [-30, 30, 14], [40, 30, 14], [40, 110, 14], [128, 110, 14], [128, -110, 14], [-100, -110, 14],
  ], 36);
  const bend = (i: number) => line.bend(i);
  /** Distance along the loop of a point on it. */
  let route = null as ReturnType<typeof buildTrack>['route'] | null;
  const lane = {
    line, region: REGION, natural: () => 0, halfWidth: HALF, blend: 2, smoothing: 1, shapes: [], berms: [],
    surface: 'concrete', surfaces: [], offTrack: 'concrete',
  } as const;
  const start = bend(0);
  const checkpoints = [0, start.from - 22, bend(1).to + 6, bend(3).to + 4, bend(4).to + 1, bend(5).to + 4, bend(5).to + 110,
    bend(6).to + 1, bend(6).to + 125].map((s) => Math.round(s));
  const track = buildTrack({ ...lane, checkpoints });
  route = track.route;
  const sOf = (x: number, z: number) => route!.locate(x, z).s;
  const jump = (l: Laid, lip: number, land: number, kind: Feature['kind'] = 'table'): Feature => {
    const from = sOf(l.x, l.z);
    return { kind, from, lip: from + lip, land: from + land };
  };

  const b = new Builder();
  dress(b);
  const d = new Dresser(track);
  d.gate(0, 'START · FINISH');
  // Arrows and straw outside the bends, where riders run wide.
  for (let i = 0; i < 8; i++) {
    const { from, to, turn } = bend(i);
    for (const s of [from - 12, from - 5]) d.beside('arrow', s, -turn as 1 | -1, 0.8, { text: turn > 0 ? '<' : '>' });
    if (i !== 5) d.row('bale', from + 3, to - 3, 2.4, -turn as 1 | -1, 1.4, { variant: 0 });
    d.beside('tyres', (from + to) / 2, turn as 1 | -1, 0.8);
  }
  for (const [x, z, heading] of [[-109, -90, E], [-109, 30, E], [-91, -26, W], [-22.6, -10, E], [33, -60, W], [47, 0, E], [-38.7, 39.5, W],
    [31.3, 60, W], [-91, 108.8, S], [0, 118.9, S], [70, 118.9, S], [0, -119, N], [-60, -119, N], [60, -119, N], [48.7, 80, E]] as const)
    b.put('streetlight', x, z, heading, 0.2, 0.2, 7);
  for (const [i, [x, z]] of ([[-35, -80], [-35, -20], [-35, 0], [33.4, -30], [33.4, -72], [46.4, -40]] as const).entries())
    b.put('car', x + (x < 0 ? 2.2 : x < 40 ? 0.6 : -0.6), z, i % 2 ? N : S, 1.85, 4.4, 1.45, { variant: i });
  for (const [x, z, h] of [[-80, 12, N], [-60, -12, E], [-44, 14, N], [-88, 88, E], [-66, 88, E]] as const) b.put('bench', x, z, h, 0.5, 1.8, 0.45);
  for (const [x, z] of [[-90, 40.5], [-64, 40.5], [-90, 87.5], [-72, 89]] as const) b.put('planter', x, z, 0, 1.4, 1.4, 0.6);
  // Between the canal and the far edge of the map, and along the building site.
  for (let z = -92; z <= 92; z += 2.5) b.props.push({ kind: 'fence', x: 143, z, heading: 0 });
  // With an opening for whoever flies too far off the double.
  for (let z = 50; z <= 85; z += 2.5) b.props.push({ kind: 'fence', x: 105.4, z, heading: 0 });
  for (const [i, [x, z]] of ([[-86, 6], [-76, -14], [-70, 16], [-52, 6], [-40, -14], [-39, 8], [-58, 18], [-86, -16]] as const).entries())
    b.props.push({ kind: 'tree', x, z, heading: i, variant: 2 + (i % 3), scale: 0.8 + 0.05 * i });
  for (const [x, z, heading, text] of [[-63, 24, N, 'PARK'], [-63, -28, S, 'SKATE PLAZA'], [12, 24.5, S, 'PARKING'], [48.5, 43.5, E, 'BUILDING SITE']] as const)
    b.props.push({ kind: 'sign', x, z, heading, text });

  const spot = (id: string, name: string, x: number, z: number, heading: number): StartSpot => ({ id, name, s: Math.round(sOf(x, z)), at: { x, z, heading } });
  return {
    features: [
      jump(LAID[0]!, 12, 25), jump(LAID[1]!, 14, 26),
      { ...jump(LAID[2]!, 0, RIPPLES.length), kind: 'whoops' }, jump(LAID[3]!, 9.5, 25, 'gap'),
    ],
    map: withSolids({
      ...CITY_INFO,
      region: REGION, ground: groundFromHeight(height, surface), kerb, offTrack: 'concrete', route,
      spots: [
        spot('ledges', 'Ledge garden', -84, 40.5, N),
        spot('plaza', 'Skate plaza', -72, -66, N),
        spot('parking', 'Parking deck', 25, -104, N),
        spot('rooftops', 'Rooftops', 60, 46, S),
        spot('docks', 'Loading docks', -114, -72, N),
        spot('stairs', 'Stairs', -58, 143, S),
        spot('site', 'Building site', 52, 92, E),
        spot('alley', 'Alley', 5, 36, N),
        spot('park', 'Park', -63, -20, N),
        spot('canal', 'Canal', 128, 60, S),
        spot('canal-ledge', 'Canal ledge', 114, 64, S),
      ],
      props: [...b.props, ...d.props], laps: 3, parTime: 84,
      grid: [2.5, 6.5].flatMap((back) => [3.6, 1.2, -1.2, -3.6].map((off) => track.beside(-back, off))),
    }),
  };
}
