/** What of the things beside a track is solid, and how big it is: the sizes they are drawn at. */
import type { Ground, Solid, SolidKind, Solids } from '../contracts/bike.ts';
import type { BuiltKind, MapDef, Prop, Theme } from '../contracts/map.ts';

/** One solid part of a prop of natural size, `x` to its left and `z` ahead of it. */
interface Part {
  kind: SolidKind;
  shape: Solid['shape'];
  x: number;
  z: number;
  radius: number;
  half: number;
  bottom: number;
  top: number;
  rise?: number;
  deck?: boolean;
}

const round = (kind: SolidKind, radius: number, top: number, x = 0, z = 0): Part =>
  ({ kind, shape: 'round', x, z, radius, half: 0, bottom: 0, top });
/** `wide` across the heading and `long` along it. */
const box = (kind: SolidKind, wide: number, long: number, top: number, bottom = 0, x = 0, z = 0): Part =>
  ({ kind, shape: 'box', x, z, radius: wide / 2, half: long / 2, bottom, top });

/** Thickness of a trunk at the ground, from the height of the tree. */
const pine = (height: number) => height * 0.022 + 0.05;
const leafy = (height: number) => height * 0.03 + 0.04;

/** Trunk of a tree: radius and height. Species follow the theme, as in `render/trees.ts`. */
export function trunk(theme: Theme, variant: number): { radius: number; height: number } {
  const n = variant % 5;
  const of = (heights: readonly number[], thick: (h: number) => number, i = n) =>
    ({ radius: thick(heights[i]!), height: heights[i]! * 0.6 });
  if (theme === 'forest') return n === 4 ? of([8], leafy, 0) : of([11, 14, 9, 12.5], pine);
  if (theme === 'coast') return of([6, 7, 5, 6.5, 8], leafy);
  // Every other one is a cactus.
  if (theme === 'desert') return n % 2 === 0 ? { radius: 0.24, height: 3.4 } : of([3.4, 4, 3, 3.8, 3.2], leafy);
  return n < 2 ? of([9, 7], pine) : of([7, 8.5, 6], leafy, n - 2);
}

/** Gate legs stand this far outside the lane, m. */
export const GATE_LEG = 0.9;
/** Rows of straw, one or two high. */
export const baleHeight = (variant: number) => (variant % 3 === 2 ? 0.92 : 0.46);

/** What a built thing is to a bike. */
const BUILT: Record<BuiltKind, SolidKind> = {
  building: 'building', block: 'wall', ramp: 'wall', plank: 'plank', car: 'car', container: 'container', barrier: 'barrier',
  bench: 'bench', planter: 'planter', skip: 'skip', streetlight: 'pole', rail: 'rail',
};

function built(prop: Prop, kind: BuiltKind): Part[] {
  const { wide, high, long } = prop.size ?? { wide: 1, high: 1, long: 1 };
  const lift = prop.lift ?? 0;
  if (kind === 'streetlight') return [round('pole', wide / 2, high)];
  const rise = prop.rise ?? 0;
  return [{
    kind: BUILT[kind], shape: 'box', x: 0, z: 0, radius: wide / 2, half: long / 2, bottom: lift || Math.min(0, high), top: lift + high + rise / 2,
    rise, deck: kind !== 'rail' && kind !== 'barrier',
  }];
}

/** Nothing for the kinds that are only to look at. */
export function partsOf(prop: Prop, theme: Theme, laneHalf: number): Part[] {
  const variant = prop.variant ?? 0;
  if (prop.kind in BUILT) return built(prop, prop.kind as BuiltKind);
  switch (prop.kind) {
    case 'tree': {
      const { radius, height } = trunk(theme, variant);
      return [round('tree', radius, height)];
    }
    case 'rock':
      return [{ kind: 'rock', shape: 'ball', x: 0, z: 0, radius: 0.55, half: 0, bottom: 0, top: 0.55 }];
    case 'light':
      return [round('pole', 0.6, 13)];
    case 'gate':
      return [-1, 1].map((side) => box('gate', 0.6, 0.6, 5.6, 0, side * (laneHalf + GATE_LEG)));
    case 'stand':
      return [box('stand', 12, 6, 6)];
    case 'tent':
      return [...[-1.45, 1.45].flatMap((x) => [-1.45, 1.45].map((z) => round('tent', 0.05, 2.15, x, z))),
        box('tent', 2.3, 0.7, 0.8, 0, 0, -0.9)];
    case 'fence':
      return [box('fence', 0.1, 2.5, theme === 'desert' || theme === 'stadium' ? 1.1 : 1.15)];
    case 'sign':
      return [round('sign', 0.05, 2.45, -1.18), round('sign', 0.05, 2.45, 1.18), box('sign', 2.88, 0.06, 2.5, 1.71)];
    case 'arrow':
      return [round('sign', 0.05, 1.3, -0.92), round('sign', 0.05, 1.3, 0.92), box('sign', 2.28, 0.06, 1.34, 0.71)];
    case 'bale':
      return [box('bale', 0.52, 1.16, baleHeight(variant))];
    case 'tyres':
      return [round('tyres', 0.36, 0.84)];
    default:
      return [];
  }
}

const CELL = 4;
/** A bike reaches this far from its middle, m, with what it can cover in a tick. */
const REACH = 1.9;
/** Feet are sunk this far, so that a slope leaves no gap under them. */
const SUNK = 0.5;
const NONE: readonly Solid[] = [];

export function solidsFrom(all: readonly Solid[]): Solids {
  const cells = new Map<number, Solid[]>();
  // Whole numbers for every cell within 32 km.
  const key = (i: number, j: number) => (i + 8192) * 16384 + j + 8192;
  for (const s of all) {
    const reach = (s.shape === 'box' ? Math.hypot(s.radius, s.half) : s.radius) + REACH;
    for (let i = Math.floor((s.x - reach) / CELL); i <= Math.floor((s.x + reach) / CELL); i++)
      for (let j = Math.floor((s.z - reach) / CELL); j <= Math.floor((s.z + reach) / CELL); j++) {
        const dx = Math.max(0, i * CELL - s.x, s.x - (i + 1) * CELL);
        const dz = Math.max(0, j * CELL - s.z, s.z - (j + 1) * CELL);
        if (dx * dx + dz * dz > reach * reach) continue;
        const list = cells.get(key(i, j));
        if (list) list.push(s);
        else cells.set(key(i, j), [s]);
      }
  }
  return { all, near: (x, z) => cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? NONE };
}

/** The solid things of a map, from its props. */
export function solidsOf(map: Pick<MapDef, 'props' | 'theme' | 'route' | 'ground'>): Solids {
  const { route, ground } = map;
  const all: Solid[] = [];
  for (const p of map.props) {
    const lane = p.kind === 'gate' ? route.halfWidth(route.locate(p.x, p.z).s) : 0;
    const size = p.scale ?? 1;
    const c = Math.cos(p.heading);
    const s = Math.sin(p.heading);
    // Drawn on the ground at its middle, whatever the slope.
    const foot = ground.height(p.x, p.z);
    for (const part of partsOf(p, map.theme, lane))
      all.push({
        kind: part.kind, shape: part.shape, heading: p.heading,
        x: p.x + size * (part.x * c + part.z * s), z: p.z + size * (part.z * c - part.x * s),
        radius: part.radius * size, half: part.half * size,
        ...(part.rise ? { rise: part.rise * size } : {}), ...(part.deck ? { deck: true } : {}),
        bottom: foot + (part.bottom > 0 ? part.bottom * size : part.bottom * size - SUNK), top: foot + part.top * size,
      });
  }
  return solidsFrom(all);
}

/** The map with its props made solid. */
export function withSolids(map: MapDef): MapDef {
  const ground: Ground = { ...map.ground, solids: solidsOf(map) };
  return { ...map, ground };
}
