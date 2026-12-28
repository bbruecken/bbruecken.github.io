/** The ground as triangles: exact where bikes ride, coarser off the track and far away. */
import { BufferAttribute, BufferGeometry, Group, Mesh, Sphere, Vector3, type Material } from 'three';
import type { Ground } from '../contracts/bike.ts';
import { lattice, pastEdge, sample, TILE, type GroundMaps } from './ground-maps.ts';

export { TILE } from './ground-maps.ts';
export type { Region } from './ground-maps.ts';

/** Largest gap allowed between the drawn triangles and the true ground, m. */
const TOLERANCE = 0.005;
const OFF_TRACK = 0.02;
/** Change of slope between quarter-metre points, m, that asks for finer ones. */
const SHARP = 0.04;
/** How much coarser the version for far away is. */
const FAR = 12;
/** Tiles to a side of one mesh. */
const CHUNK = 6;
/** Distance at which a chunk changes to its coarse version, m. */
const SWAP = 60;
/** Cell sizes tried, coarsest first. */
const STEPS: readonly (readonly [number, number])[] =
  [[8, 8], [4, 4], [2, 2], [1, 1], [0.5, 0.5], [0.5, 0.25], [0.25, 0.5], [0.25, 0.25],
    [0.5, 0.125], [0.125, 0.5], [0.25, 0.125], [0.125, 0.25], [0.125, 0.125]];

/** Plain vertex and triangle lists, so the fit to the ground can be tested without a renderer. */
export interface TerrainData {
  positions: number[];
  normals: number[];
  indices: number[];
}

/** Do triangles of `dx` by `dz` pass within `tolerance` of every lattice point? */
function fits(h: Float32Array, cell: number, dx: number, dz: number, tolerance: number): boolean {
  const n = Math.round(TILE / cell), row = n + 3;
  const a = Math.round(dx / cell), b = Math.round(dz / cell);
  for (let j = 0; j < n; j += b)
    for (let i = 0; i < n; i += a) {
      const k = (j + 1) * row + i + 1;
      const h00 = h[k]!, h10 = h[k + a]!, h01 = h[k + b * row]!, h11 = h[k + b * row + a]!;
      for (let q = 0; q <= b; q++)
        for (let p = 0; p <= a; p++) {
          const u = p / a, w = q / b;
          // Split as the indices below split it.
          const y = u + w <= 1
            ? h00 + (h10 - h00) * u + (h01 - h00) * w
            : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - w);
          if (Math.abs(y - h[k + q * row + p]!) > tolerance) return false;
        }
    }
  return true;
}

/** Triangles for one tile from its lattice, with a short skirt that hides cracks beside a finer neighbour. */
function mesh(h: Float32Array, cell: number, x0: number, z0: number, tolerance: number, skirt: number): TerrainData {
  const usable = STEPS.filter(([a, b]) => a >= cell && b >= cell);
  const [dx, dz] = usable.find(([a, b]) => fits(h, cell, a, b, tolerance)) ?? usable.at(-1)!;
  const row = Math.round(TILE / cell) + 3;
  const a = Math.round(dx / cell), b = Math.round(dz / cell);
  const nx = Math.round(TILE / dx), nz = Math.round(TILE / dz);
  const out: TerrainData = { positions: [], normals: [], indices: [] };
  const vertex = (i: number, j: number, drop: number) => {
    const k = (j * b + 1) * row + i * a + 1;
    out.positions.push(x0 + i * dx, h[k]! - drop, z0 + j * dz);
    const sx = (h[k - 1]! - h[k + 1]!) / (2 * cell), sz = (h[k - row]! - h[k + row]!) / (2 * cell);
    const l = Math.hypot(sx, 1, sz);
    out.normals.push(sx / l, 1 / l, sz / l);
    return out.positions.length / 3 - 1;
  };
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) vertex(i, j, 0);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const p = j * (nx + 1) + i;
      out.indices.push(p, p + nx + 1, p + 1, p + 1, p + nx + 1, p + nx + 2);
    }
  if (skirt > 0) {
    const edge = (count: number, at: (i: number) => readonly [number, number], flip: boolean) => {
      let top = -1, low = -1;
      for (let i = 0; i <= count; i++) {
        const [p, q] = at(i);
        const t = q * (nx + 1) + p, l = vertex(p, q, skirt);
        if (i > 0) {
          if (flip) out.indices.push(top, low, t, t, low, l);
          else out.indices.push(top, t, low, t, l, low);
        }
        top = t;
        low = l;
      }
    };
    edge(nx, (i) => [i, 0], false);
    edge(nx, (i) => [i, nz], true);
    edge(nz, (j) => [0, j], true);
    edge(nz, (j) => [nx, j], false);
  }
  return out;
}

/** Has the ground a kerb or a lip here that the half-metre grid cuts off? */
function lost(ground: Ground, maps: GroundMaps, x0: number, z0: number): boolean {
  const { grid, heights } = maps;
  for (let z = z0 + grid.cell / 2; z < z0 + TILE; z += grid.cell)
    for (let x = x0 + grid.cell / 2; x < x0 + TILE; x += grid.cell)
      if (Math.abs(ground.height(x, z) - sample(grid, heights, x, z)) > 0.01) return true;
  return false;
}

/** The lattice for a tile that is ridden on: twice as fine where a lip or an edge needs it. */
function ridden(ground: Ground, x0: number, z0: number): { h: Float32Array; cell: number } {
  const h = lattice(ground, x0, z0, 0.25), row = Math.round(TILE / 0.25) + 3;
  let bend = 0;
  for (let j = 1; j < row - 1; j++)
    for (let i = 1; i < row - 1; i++) {
      const k = j * row + i, twice = 2 * h[k]!;
      bend = Math.max(bend, Math.abs(h[k - 1]! + h[k + 1]! - twice), Math.abs(h[k - row]! + h[k + row]! - twice));
    }
  return bend > SHARP ? { h: lattice(ground, x0, z0, 0.125), cell: 0.125 } : { h, cell: 0.25 };
}

export function tileData(ground: Ground, x0: number, z0: number): TerrainData {
  const { h, cell } = ridden(ground, x0, z0);
  return mesh(h, cell, x0, z0, TOLERANCE, 0);
}

class Builder {
  private positions: number[] = [];
  private normals: number[] = [];
  private indices: number[] = [];

  add(t: TerrainData): void {
    const base = this.positions.length / 3;
    for (const v of t.positions) this.positions.push(v);
    for (const v of t.normals) this.normals.push(v);
    for (const i of t.indices) this.indices.push(base + i);
  }

  geometry(maps: GroundMaps): BufferGeometry {
    const count = this.positions.length / 3;
    const g = new BufferGeometry();
    const position = new Float32Array(this.positions);
    const hollow = new Float32Array(count);
    for (let i = 0; i < count; i++)
      hollow[i] = sample(maps.grid, maps.hollow, position[i * 3]!, position[i * 3 + 2]!);
    g.setAttribute('position', new BufferAttribute(position, 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.normals), 3));
    g.setAttribute('hollow', new BufferAttribute(hollow, 1));
    g.setIndex(new BufferAttribute(count > 65535 ? new Uint32Array(this.indices) : new Uint16Array(this.indices), 1));
    g.computeBoundingSphere();
    return g;
  }
}

interface Chunk { near: Mesh; far: Mesh; centre: Vector3; radius: number }

export class Terrain {
  readonly group = new Group();
  private chunks: Chunk[] = [];

  constructor(ground: Ground, maps: GroundMaps, material: Material) {
    const { region, grid } = maps;
    const size = TILE * ((region.x1 - region.x0) * (region.z1 - region.z0) > 300_000 ? 8 : CHUNK);
    for (let cz = region.z0; cz < region.z1; cz += size)
      for (let cx = region.x0; cx < region.x1; cx += size) {
        const near = new Builder(), far = new Builder();
        for (let z = cz; z < Math.min(region.z1, cz + size); z += TILE)
          for (let x = cx; x < Math.min(region.x1, cx + size); x += TILE) {
            let edge = Infinity;
            for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) edge = Math.min(edge, pastEdge(maps, x + i * 2, z + j * 2));
            // In a city people ride everywhere.
            const track = edge < 4 || (maps.paving !== null && lost(ground, maps, x, z));
            let cell = grid.cell, h: Float32Array;
            if (track) ({ h, cell } = ridden(ground, x, z));
            else {
              // Off the track the half-metre grid already read is fine enough.
              const n = Math.round(TILE / cell) + 3;
              h = new Float32Array(n * n);
              const i0 = Math.round((x - grid.x0) / cell) - 1, j0 = Math.round((z - grid.z0) / cell) - 1;
              for (let j = 0; j < n; j++)
                for (let i = 0; i < n; i++)
                  h[j * n + i] = maps.heights[Math.min(grid.depth - 1, Math.max(0, j0 + j)) * grid.width +
                    Math.min(grid.width - 1, Math.max(0, i0 + i))]!;
            }
            const tolerance = track || maps.paving ? TOLERANCE : OFF_TRACK;
            near.add(mesh(h, cell, x, z, tolerance, 0.1));
            far.add(mesh(h, cell, x, z, tolerance * FAR, 0.4));
          }
        const make = (b: Builder) => {
          const m = new Mesh(b.geometry(maps), material);
          m.receiveShadow = true;
          m.matrixAutoUpdate = false;
          this.group.add(m);
          return m;
        };
        const n = make(near), f = make(far);
        const { center, radius } = n.geometry.boundingSphere ?? new Sphere();
        this.chunks.push({ near: n, far: f, centre: center.clone(), radius });
      }
  }

  /** Picks the version of each chunk to draw from here. */
  view(eye: Vector3, detail = 1): void {
    for (const c of this.chunks) {
      const away = c.centre.distanceTo(eye) - c.radius;
      const close = away < SWAP * detail;
      // Nearest first, so that what a hill hides is never worked out. Before everything but the bikes.
      c.near.renderOrder = c.far.renderOrder = -2000 + Math.min(1000, Math.max(0, Math.round(away)));
      c.near.visible = close;
      c.far.visible = !close;
    }
  }

  dispose(): void {
    for (const c of this.chunks) {
      c.near.geometry.dispose();
      c.far.geometry.dispose();
    }
  }
}
