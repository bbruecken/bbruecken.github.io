/** The ground read once into grids: heights, what it is made of, and where the track runs. No GPU work. */
import type { Ground, Solid, Surface } from '../contracts/bike.ts';
import type { MapDef, Route } from '../contracts/map.ts';

export interface Region { x0: number; x1: number; z0: number; z1: number }

export const TILE = 8;
/** Spacing of the height and surface grids, m. */
export const CELL = 0.5;
/** Spacing of the route grid: distances along and across change evenly, so coarse is enough. */
const ROUTE_CELL = 1;
/** Maps larger than this, m², step both grids up one size to keep load time and texture memory bounded. */
const BIG_AREA = 300_000;
/** The route is known this far past its edge, m. */
export const VERGE = 8;

/** Numbers on a regular grid over the region, `width` to a row, rows along +Z. */
export interface Grid { x0: number; z0: number; cell: number; width: number; depth: number }

export interface GroundMaps {
  region: Region;
  grid: Grid;
  heights: Float32Array;
  /** How far each point lies below what is around it, m: + in a hollow, - on a crest. */
  hollow: Float32Array;
  /** Shares of hardpack, loam, sand and mud, 0 to 255. What is left is grass. */
  surfaces: Uint8Array;
  /** In a city, pairs of 0 to 255: metres from the kerb, 0 at -`KERB_SPAN` to 255 at +`KERB_SPAN`; and how much of the sky walls keep out. */
  paving: Uint8Array | null;
  routeGrid: Grid;
  /** Metres across (+ = left) and along the route, then its direction times `half / 16`. */
  route: Float32Array;
}

export const KERB_SPAN = 6;

/** The region grown to whole tiles. */
export function tiled(r: Region): Region {
  return {
    x0: r.x0, z0: r.z0,
    x1: r.x0 + Math.ceil((r.x1 - r.x0) / TILE - 1e-6) * TILE,
    z1: r.z0 + Math.ceil((r.z1 - r.z0) / TILE - 1e-6) * TILE,
  };
}

const gridOver = (r: Region, cell: number): Grid => ({
  x0: r.x0, z0: r.z0, cell,
  width: Math.round((r.x1 - r.x0) / cell) + 1, depth: Math.round((r.z1 - r.z0) / cell) + 1,
});

export function sample(grid: Grid, values: Float32Array, x: number, z: number): number {
  const u = Math.min(grid.width - 1.001, Math.max(0, (x - grid.x0) / grid.cell));
  const v = Math.min(grid.depth - 1.001, Math.max(0, (z - grid.z0) / grid.cell));
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * grid.width + i;
  return (values[k]! * (1 - a) + values[k + 1]! * a) * (1 - b) +
    (values[k + grid.width]! * (1 - a) + values[k + grid.width + 1]! * a) * b;
}

function blurred(from: Float32Array, g: Grid, reach: number): Float32Array {
  const pass = (src: Float32Array, step: number, count: number, lines: number, jump: number) => {
    const out = new Float32Array(src.length);
    for (let l = 0; l < lines; l++) {
      const at = (i: number) => src[l * jump + Math.min(count - 1, Math.max(0, i)) * step]!;
      let sum = 0;
      for (let i = -reach; i <= reach; i++) sum += at(i);
      for (let i = 0; i < count; i++) {
        out[l * jump + i * step] = sum / (2 * reach + 1);
        sum += at(i + reach + 1) - at(i - reach);
      }
    }
    return out;
  };
  return pass(pass(from, 1, g.width, g.depth, g.width), g.width, g.depth, g.width, 1);
}

/** Writes the route's own coordinates into every cell near it; nearest piece wins. */
export function routeField(route: Route, grid: Grid): Float32Array {
  const out = new Float32Array(grid.width * grid.depth * 4);
  const best = new Float32Array(grid.width * grid.depth).fill(Infinity);
  const step = 0.5;
  const count = Math.max(1, Math.round(route.length / step));
  // A little past both ends, or once round and joined up.
  const extra = route.closed ? 0 : Math.round(12 / step);
  for (let k = -extra; k <= count + extra; k++) {
    const s = (k * route.length) / count;
    const on = Math.min(route.length, Math.max(0, s));
    const p = route.at(on);
    const sin = Math.sin(p.heading), cos = Math.cos(p.heading);
    const px = p.x + sin * (s - on), pz = p.z + cos * (s - on);
    const half = route.halfWidth(on);
    const reach = half + VERGE;
    const i0 = Math.max(0, Math.floor((px - reach - grid.x0) / grid.cell));
    const i1 = Math.min(grid.width - 1, Math.ceil((px + reach - grid.x0) / grid.cell));
    const j0 = Math.max(0, Math.floor((pz - reach - grid.z0) / grid.cell));
    const j1 = Math.min(grid.depth - 1, Math.ceil((pz + reach - grid.z0) / grid.cell));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = grid.x0 + i * grid.cell - px, dz = grid.z0 + j * grid.cell - pz;
        const d = dx * dx + dz * dz;
        const n = j * grid.width + i;
        if (d >= best[n]! || d > reach * reach) continue;
        best[n] = d;
        out[n * 4] = dx * cos - dz * sin;
        out[n * 4 + 1] = s + dx * sin + dz * cos;
        out[n * 4 + 2] = (cos * half) / 16;
        out[n * 4 + 3] = (-sin * half) / 16;
      }
  }
  return out;
}

const ORDER: readonly Surface[] = ['hardpack', 'loam', 'sand', 'mud'];

/** Soft dark at the foot of whatever stands about, wider the higher it is. */
function footShade(grid: Grid, heights: Float32Array, solids: readonly Solid[], out: Uint8Array): void {
  for (const s of solids) {
    if (s.shape !== 'box' || s.kind === 'sign' || s.kind === 'fence') continue;
    const sin = Math.sin(s.heading), cos = Math.cos(s.heading);
    const high = s.top + Math.abs(s.rise ?? 0) / 2 - heights[nearest(grid, s.x, s.z)]!;
    const wide = Math.min(3, 0.35 + 0.45 * high), much = Math.min(0.6, 0.2 + 0.3 * high);
    const reach = Math.hypot(s.radius, s.half) + wide;
    for (let j = Math.max(0, Math.ceil((s.z - reach - grid.z0) / grid.cell)); j <= Math.min(grid.depth - 1, (s.z + reach - grid.z0) / grid.cell); j++)
      for (let i = Math.max(0, Math.ceil((s.x - reach - grid.x0) / grid.cell)); i <= Math.min(grid.width - 1, (s.x + reach - grid.x0) / grid.cell); i++) {
        const dx = grid.x0 + i * grid.cell - s.x, dz = grid.z0 + j * grid.cell - s.z;
        const a = Math.max(0, Math.abs(dx * cos - dz * sin) - s.radius), along = dx * sin + dz * cos, b = Math.max(0, Math.abs(along) - s.half);
        const d = Math.hypot(a, b);
        if (d >= wide) continue;
        // Only as high as it is just there: a ramp's foot shades nothing.
        const k = j * grid.width + i, here = s.top + ((s.rise ?? 0) * Math.max(-1, Math.min(1, along / s.half))) / 2 - heights[k]!;
        const dark = 255 * much * (1 - d / wide) ** 2 * Math.max(0, Math.min(1, here / 0.4));
        out[k * 2 + 1] = Math.max(out[k * 2 + 1]!, dark);
      }
  }
}
const nearest = (g: Grid, x: number, z: number) =>
  Math.min(g.depth - 1, Math.max(0, Math.round((z - g.z0) / g.cell))) * g.width + Math.min(g.width - 1, Math.max(0, Math.round((x - g.x0) / g.cell)));

export function readGround(map: Pick<MapDef, 'ground' | 'region' | 'route' | 'kerb'>): GroundMaps {
  const region = tiled(map.region);
  const { ground } = map;
  const big = (region.x1 - region.x0) * (region.z1 - region.z0) > BIG_AREA;
  const cell = big ? 1 : CELL;
  const routeCell = big ? 2 : ROUTE_CELL;
  const grid = gridOver(region, cell);
  const n = grid.width * grid.depth;
  const heights = new Float32Array(n);
  const surfaces = new Uint8Array(n * 4);
  for (let j = 0, k = 0; j < grid.depth; j++)
    for (let i = 0; i < grid.width; i++, k++) {
      const x = region.x0 + i * cell, z = region.z0 + j * cell;
      heights[k] = ground.height(x, z);
      // Concrete shares the place of hardpack, which a city gives concrete colours.
      const on = ground.surface(x, z);
      const s = ORDER.indexOf(on === 'concrete' ? 'hardpack' : on);
      if (s >= 0) surfaces[k * 4 + s] = 255;
    }
  let paving: Uint8Array | null = null;
  if (map.kerb) {
    paving = new Uint8Array(n * 2);
    for (let k = 0; k < n; k++) {
      const d = map.kerb(region.x0 + (k % grid.width) * cell, region.z0 + Math.floor(k / grid.width) * cell);
      paving[k * 2] = Math.round(255 * Math.min(1, Math.max(0, 0.5 + d / (2 * KERB_SPAN))));
    }
    footShade(grid, heights, ground.solids?.all ?? [], paving);
  }
  const near = blurred(heights, grid, Math.max(1, Math.round(1 / cell)));
  const wide = blurred(heights, grid, Math.max(2, Math.round(3.5 / cell)));
  const hollow = near;
  for (let k = 0; k < n; k++) hollow[k] = (near[k]! - heights[k]!) * 1.5 + (wide[k]! - heights[k]!) * 0.5;
  const routeGrid = gridOver(region, routeCell);
  return { region, grid, heights, hollow, surfaces, paving, routeGrid, route: routeField(map.route, routeGrid) };
}

/** How far a point is past the edge of the track, m; big when nowhere near. */
export function pastEdge(m: GroundMaps, x: number, z: number): number {
  const g = m.routeGrid;
  const i = Math.min(g.width - 1, Math.max(0, Math.round((x - g.x0) / g.cell)));
  const j = Math.min(g.depth - 1, Math.max(0, Math.round((z - g.z0) / g.cell)));
  const k = (j * g.width + i) * 4;
  const half = Math.hypot(m.route[k + 2]!, m.route[k + 3]!) * 16;
  return half > 0 ? Math.abs(m.route[k]!) - half : 1e3;
}

/** Exact heights on a tile's own fine lattice, plus one row all round for the slopes. */
export function lattice(ground: Ground, x0: number, z0: number, cell: number): Float32Array {
  const n = Math.round(TILE / cell) + 3;
  const out = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) out[j * n + i] = ground.height(x0 + (i - 1) * cell, z0 + (j - 1) * cell);
  return out;
}
