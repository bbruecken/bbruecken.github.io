import {
  BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
  RepeatWrapping, SRGBColorSpace,
} from 'three';
import type { Ground, Surface } from '../contracts/bike.ts';

export interface Region { x0: number; x1: number; z0: number; z1: number }
/** Plain vertex and triangle lists, so the fit to the ground can be tested without a renderer. */
export interface TerrainData {
  positions: number[];
  /** Surface of each vertex. */
  surfaces: Surface[];
  indices: number[];
}

export const TILE = 8;
/** Largest gap allowed between the drawn triangles and the true ground, m. */
const TOLERANCE = 0.005;
/** Cell sizes tried, coarsest first. */
const STEPS: readonly (readonly [number, number])[] = [[1, 1], [0.5, 0.5], [0.5, 0.25], [0.25, 0.25]];

/** Height of the triangles at a point inside a cell, split as the indices below split it. */
function onTriangles(h00: number, h10: number, h01: number, h11: number, u: number, w: number): number {
  return u + w <= 1
    ? h00 + (h10 - h00) * u + (h01 - h00) * w
    : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - w);
}

function fits(ground: Ground, x0: number, z0: number, dx: number, dz: number): boolean {
  for (let x = x0; x < x0 + TILE - 1e-6; x += dx)
    for (let z = z0; z < z0 + TILE - 1e-6; z += dz) {
      const h00 = ground.height(x, z), h10 = ground.height(x + dx, z);
      const h01 = ground.height(x, z + dz), h11 = ground.height(x + dx, z + dz);
      for (let i = 0; i <= 4; i++)
        for (let j = 0; j <= 4; j++) {
          const y = onTriangles(h00, h10, h01, h11, i / 4, j / 4);
          if (Math.abs(y - ground.height(x + (dx * i) / 4, z + (dz * j) / 4)) > TOLERANCE) return false;
        }
    }
  return true;
}

const inside = (v: number) => Math.min(TILE - 0.01, Math.max(0.01, v));

/** One height and one surface all over, so a single quad will do. */
function uniform(ground: Ground, x0: number, z0: number): boolean {
  const h = ground.height(x0, z0);
  const s = ground.surface(x0 + 0.01, z0 + 0.01);
  for (let x = 0; x <= TILE; x += 0.25)
    for (let z = 0; z <= TILE; z += 0.25)
      if (Math.abs(ground.height(x0 + x, z0 + z) - h) > 1e-4 ||
        ground.surface(x0 + inside(x), z0 + inside(z)) !== s) return false;
  return true;
}

/** Triangles for one tile: one quad where nothing changes, finer only where the ground needs it. */
export function tileData(ground: Ground, x0: number, z0: number): TerrainData {
  const [dx, dz] = uniform(ground, x0, z0) ? [TILE, TILE]
    : STEPS.find(([a, b]) => fits(ground, x0, z0, a, b)) ?? STEPS.at(-1)!;
  const nx = Math.round(TILE / dx);
  const nz = Math.round(TILE / dz);
  const out: TerrainData = { positions: [], surfaces: [], indices: [] };
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = x0 + i * dx;
      const z = z0 + j * dz;
      out.positions.push(x, ground.height(x, z), z);
      // Looked up just inside the tile, so an edge cannot borrow its neighbour's surface.
      out.surfaces.push(ground.surface(x0 + inside(i * dx), z0 + inside(j * dz)));
    }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const b = a + 1;
      const c = a + nx + 1;
      out.indices.push(a, c, b, b, c, c + 1);
    }
  return out;
}

const TONES: Record<Surface, number> = {
  hardpack: 0xb3a695, loam: 0x7a5c45, sand: 0xd8c690, mud: 0x54433a, grass: 0x6f8a58,
};

/** Ten metres square: a thin line every metre and a heavy one every ten. */
function gridTexture(): CanvasTexture {
  const size = 640;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, size, size);
  c.fillStyle = 'rgba(0,0,0,0.3)';
  for (let i = 0; i < 10; i++) {
    c.fillRect(i * 64, 0, 3, size);
    c.fillRect(0, i * 64, size, 3);
  }
  c.fillStyle = 'rgba(0,0,0,0.55)';
  c.fillRect(0, 0, 7, size);
  c.fillRect(0, 0, size, 7);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 16;
  return t;
}

/** The ground as meshes, cut into strips along Z so most can be skipped when out of view. */
export function buildTerrain(ground: Ground, region: Region): Group {
  const group = new Group();
  const material = new MeshStandardMaterial({ map: gridTexture(), vertexColors: true, roughness: 1 });
  const colour = new Color();
  const STRIP = TILE * 6;
  for (let zs = region.z0; zs < region.z1; zs += STRIP) {
    const positions: number[] = [], colours: number[] = [], uvs: number[] = [], indices: number[] = [];
    for (let z = zs; z < Math.min(region.z1, zs + STRIP); z += TILE)
      for (let x = region.x0; x < region.x1; x += TILE) {
        const tile = tileData(ground, x, z);
        const base = positions.length / 3;
        for (const i of tile.indices) indices.push(base + i);
        tile.surfaces.forEach((surface, i) => {
          const px = tile.positions[i * 3]!, py = tile.positions[i * 3 + 1]!, pz = tile.positions[i * 3 + 2]!;
          positions.push(px, py, pz);
          // Higher ground is a shade lighter, so lips and hollows stand out.
          colour.setHex(TONES[surface]).multiplyScalar(1 + 0.12 * Math.min(2.5, py));
          colours.push(colour.r, colour.g, colour.b);
          uvs.push(px / 10, pz / 10);
        });
      }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colours, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const m = new Mesh(geometry, material);
    m.receiveShadow = true;
    group.add(m);
  }
  return group;
}
