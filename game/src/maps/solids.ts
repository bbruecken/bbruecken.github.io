/** What of the things beside a track is solid, and how big it is: the sizes they are drawn at. */
import type { Ground, Solid, SolidKind, Solids } from '../contracts/bike.ts';
import type { BuiltKind, LooseKind, MapDef, Prop, SolidPart, Theme } from '../contracts/map.ts';
import { BREAKS } from '../sim/breaks.ts';
import { panesOf, SHOPS } from '../sim/panes.ts';
import { solidsFrom } from '../sim/cells.ts';
import { furnish, gateFlags } from './loose.ts';

export { solidsFrom };

const round = (kind: SolidKind, radius: number, top: number, x = 0, z = 0): SolidPart =>
  ({ kind, shape: 'round', x, z, radius, half: 0, bottom: 0, top });
/** `wide` across the heading and `long` along it. */
const box = (kind: SolidKind, wide: number, long: number, top: number, bottom = 0, x = 0, z = 0): SolidPart =>
  ({ kind, shape: 'box', x, z, radius: wide / 2, half: long / 2, bottom, top });

/** Thickness of a trunk at the ground, from the height of the tree. */
const pine = (height: number) => height * 0.022 + 0.05;
const leafy = (height: number) => height * 0.03 + 0.04;
const palm = (height: number) => height * 0.02 + 0.06;

/** Heights of the pines on a mountain. */
export const ALPINE: readonly number[] = [11, 13.5, 9];
/** And of the broad trees of a farm; its fifth kind is a spruce. */
export const OAKS: readonly number[] = [9, 11, 7.5, 10];
/** Heights of the trees in each newer place, shared with `render/trees.ts`. */
export const PALMS: readonly number[] = [7.5, 9, 6.5, 8.5, 10];
export const BURNT: readonly number[] = [5, 7, 4, 6, 8];
export const JUNGLE_TREES: readonly number[] = [12, 14.5, 11, 16, 13];
export const MINE_PINES: readonly number[] = [8, 10, 7];
export const PARK_TREES: readonly number[] = [7, 8.5, 6.5, 9, 7.5];
/** Trunk of a tree: radius and height. Species follow the theme, as in `render/trees.ts`. */
export function trunk(theme: Theme, variant: number): { radius: number; height: number } {
  const n = variant % 5;
  const of = (heights: readonly number[], thick: (h: number) => number, i = n, share = 0.6) =>
    ({ radius: thick(heights[i]!), height: heights[i]! * share });
  if (theme === 'forest') return n === 4 ? of([8], leafy, 0) : of([11, 14, 9, 12.5], pine);
  if (theme === 'alpine') return of(ALPINE, pine, n % 3);
  if (theme === 'farm' || theme === 'missouri') return n === 4 ? of([11], pine, 0) : of(OAKS, leafy);
  if (theme === 'coast') return of([6, 7, 5, 6.5, 8], leafy);
  // Every other one is a cactus.
  if (theme === 'ridge') return of([3.4, 4, 3.7, 3.8, 3.6], leafy);
  if (theme === 'desert') return n % 2 === 0 ? { radius: 0.24, height: 3.4 } : of([3.4, 4, 3, 3.8, 3.2], leafy);
  if (theme === 'island') return of(PALMS, palm, n, 0.88);
  if (theme === 'volcano') return of(BURNT, leafy, n, 0.9);
  if (theme === 'jungle') return of(JUNGLE_TREES, leafy);
  if (theme === 'mine') return of(MINE_PINES, pine, n % 3);
  if (theme === 'funpark') return of(PARK_TREES, leafy);
  return n < 2 ? of([9, 7], pine) : of([7, 8.5, 6], leafy, n - 2);
}

/** Gate legs stand this far outside the lane, m. */
export const GATE_LEG = 0.9;
/** Height of one bale of straw. */
export const BALE = 0.46;
/** Rows of straw, one or two high. */
export const baleHeight = (variant: number) => (variant % 3 === 2 ? 2 * BALE : BALE);

/** What a built thing is to a bike. */
const BUILT: Record<BuiltKind, SolidKind> = {
  building: 'building', block: 'wall', ramp: 'wall', plank: 'plank', car: 'car', container: 'container', barrier: 'barrier',
  bench: 'bench', planter: 'planter', skip: 'skip', streetlight: 'pole', rail: 'rail',
};

function built(prop: Prop, kind: BuiltKind): SolidPart[] {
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
export function partsOf(prop: Prop, theme: Theme, laneHalf: number): readonly SolidPart[] {
  const variant = prop.variant ?? 0;
  if (prop.kind in BUILT) return built(prop, prop.kind as BuiltKind);
  switch (prop.kind) {
    case 'made':
      return prop.parts ?? [];
    case 'tree': {
      const { radius, height } = trunk(theme, variant);
      if ((prop.scale ?? 1) < SAPLING) return [round('bush', radius, height)];
      if (theme === 'desert' && variant % 2 === 0 && (prop.scale ?? 1) < SMALL_CACTUS) return [round('cactus', radius, height)];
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
      return [woodenFences(theme) ? box('fence', 0.1, 2.5, 1.15) : box('barrier', 0.1, 2.5, 1.1)];
    case 'sign':
      return [round('sign', 0.05, 2.45, -1.18), round('sign', 0.05, 2.45, 1.18), box('sign', 2.88, 0.06, 2.5, 1.71)];
    case 'arrow':
      return [round('sign', 0.05, 1.3, -0.92), round('sign', 0.05, 1.3, 0.92), box('sign', 2.28, 0.06, 1.34, 0.71)];
    case 'bale':
      return [box('bale', 0.52, 1.16, (prop.lift ?? 0) + baleHeight(variant), prop.lift ?? 0)];
    case 'tyres':
      return [round('tyres', 0.36, 0.84)];
    case 'cone':
      return [round('cone', 0.12, 0.48)];
    case 'post':
      return [round('post', 0.05, 1.38)];
    case 'flag':
      return [round('flag', 0.03, 2.9)];
    case 'banner':
      return [box('banner', 0.06, 3, 0.9)];
    case 'bough':
      return [box('branch', 0.1, BOUGH.reach - 0.2, BOUGH.heights[variant % 3]! + 0.06, BOUGH.heights[variant % 3]! - 0.06, 0, BOUGH.reach / 2 + 0.1)];
    case 'bush':
      // Its stem: leaves are no hindrance.
      return [round('bush', 0.12, 0.5)];
    case 'barn':
      return [box('building', 11, 17, 8.6)];
    case 'farmhouse':
      return [box('building', 8, 9.4, 7.4), box('building', 8, 2.2, 3, 0, 0, 5.8)];
    case 'church':
      return [box('building', 7, 13, 6.6), box('building', 3, 3, 13, 0, 0, 7.6)];
    case 'shed':
      return [box('building', 13, 21, 5.6)];
    case 'grainbin':
      return [round('building', 3.65, 7)];
    case 'silo':
      return [round('building', 2.75, 18)];
    case 'windmill':
      return [-1, 1].flatMap((x) => [-1, 1].map((z) => round('pole', 0.08, 5, x * 1.15, z * 1.15)));
    case 'tractor':
      return [box('machine', 2.5, 4.4, 2.6)];
    case 'combine':
      return [box('machine', 3.5, 7.2, 3.9, 0, 0, -0.4), box('machine', 6.2, 2.2, 1.2, 0, 0, 4.2)];
    case 'wagon':
      return [box('machine', 2.4, 4, 2.5)];
    case 'seeder':
      return [box('machine', 6.2, 1.8, 1.5)];
    case 'disk':
      return [box('machine', 4.6, 3, 1)];
    case 'pickup':
      return [box('car', 1.95, 5.3, 1.75)];
    case 'roundbale':
      return [box('roundbale', 1.3, 1.45, 1.4)];
    case 'utility':
      return [round('pole', 0.15, 9)];
    case 'mailbox':
      return [round('pole', 0.06, 1.1)];
    case 'trough':
      return [round('machine', 1.1, 0.62)];
    case 'dock':
      return [{ ...box('plank', DOCK.wide, DOCK.long, DOCK.high), deck: true }];
    case 'rowboat':
      return [box('plank', 1.2, 3.1, 0.75)];
    default: {
      const loose = LOOSE[prop.kind as LooseKind];
      return loose ? [loose] : [];
    }
  }
}

/** A landing stage: its top is ridden on. `high` above the ground at its middle. */
export const DOCK = { wide: 1.9, long: 9, high: 0.78 } as const;

/** Light things at natural size, as `render/loose.ts` draws them. */
export const LOOSE: Record<LooseKind, SolidPart> = {
  crate: box('crate', 0.62, 0.62, 0.56),
  pallet: box('pallet', 1, 1.2, 0.45),
  bin: round('bin', 0.28, 0.98),
  carton: box('carton', 0.5, 0.62, 0.44),
  barrel: round('barrel', 0.29, 0.9),
  pot: round('pot', 0.3, 0.72),
  roadsign: round('sign', 0.04, 2.5),
};
/** Low boughs: how far they reach from the middle of the trunk, and how high above its foot they are, by variant. */
export const BOUGH = { reach: 1.7, heights: [1.12, 1.28, 1.46] } as const;
/** Trees smaller than this are saplings, no harder than a bush. */
export const SAPLING = 0.4;
/** Cactuses smaller than this go over. */
export const SMALL_CACTUS = 0.8;
/** Elsewhere fences are crowd barriers of steel. */
export const woodenFences = (theme: Theme) =>
  theme === 'forest' || theme === 'coast' || theme === 'training' || theme === 'alpine' || theme === 'farm'
  || theme === 'island' || theme === 'jungle' || theme === 'missouri';

/** Feet are sunk this far, so that a slope leaves no gap under them. */
const SUNK = 0.5;
/** The solid things of a map, from its props. */
export function solidsOf(map: Pick<MapDef, 'props' | 'theme' | 'route' | 'ground'>): Solids {
  const { route, ground } = map;
  const all: Solid[] = [];
  // Panes are numbered after everything that stands.
  let panes = map.props.length;
  map.props.forEach((p, i) => {
    const lane = p.kind === 'gate' ? route.halfWidth(route.locate(p.x, p.z).s) : 0;
    const size = p.scale ?? 1;
    const c = Math.cos(p.heading);
    const s = Math.sin(p.heading);
    // Drawn on the ground at its middle, whatever the slope.
    const foot = ground.height(p.x, p.z);
    for (const part of partsOf(p, map.theme, lane)) {
      const made: Solid = {
        kind: part.kind, shape: part.shape, heading: p.heading,
        x: p.x + size * (part.x * c + part.z * s), z: p.z + size * (part.z * c - part.x * s),
        radius: part.radius * size, half: part.half * size,
        ...(part.rise ? { rise: part.rise * size } : {}), ...(part.deck ? { deck: true } : {}),
        bottom: foot + (part.bottom > 0 ? part.bottom * size : part.bottom * size - SUNK), top: foot + part.top * size,
        ...(BREAKS[part.kind] ? { thing: i } : {}),
        ...(p.kind === 'building' && (p.size?.high ?? 0) >= SHOPS.from && !p.lift ? { glass: panes } : {}),
      };
      all.push(made);
      panes += panesOf(made).length;
    }
  });
  return solidsFrom(all);
}

/** Bales stacked two high are two things, so that the upper one can come off: the lower ones keep their places in the list. */
function singly(props: readonly Prop[]): Prop[] {
  const stacked = props.filter((p) => p.kind === 'bale' && baleHeight(p.variant ?? 0) > BALE);
  return [
    ...props.map((p) => (stacked.includes(p) ? { ...p, variant: 0 } : p)),
    ...stacked.map((p, i) => ({ ...p, lift: BALE, variant: 1, heading: p.heading + ((i % 3) - 1) * 0.14 })),
  ];
}

/** The map with its props made solid, and loose things put out to ride into. */
export function withSolids(plain: MapDef, more = true): MapDef {
  const bare = more ? { ...plain, props: singly(plain.props) } : plain;
  const map = more ? { ...bare, props: [...bare.props, ...furnish(bare, solidsOf(bare)), ...gateFlags(bare)] } : bare;
  const ground: Ground = { ...map.ground, solids: solidsOf(map) };
  return { ...map, ground };
}
