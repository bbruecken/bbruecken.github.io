/** Straw: a pressed bale, the thick soft flakes it slumps into, and loose stalks on the ground. Their uv is a place on the surface in metres, stalks running along v. */
import {
  BufferAttribute, BufferGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshLambertMaterial, RepeatWrapping, SRGBColorSpace,
} from 'three';
import { BALE } from '../maps/solids.ts';
import { Kit } from './kit.ts';
import { seeded } from './rand.ts';

export const STALK = 0xcdb47a;
const STRING = 0x9a4a22;
export const BALE_SIZE = [0.52, BALE, 1.16] as const;
/** A flake at natural size: wide, thick, long. */
export const FLAKE = [0.46, 0.17, 0.42] as const;

/** The picture of the stalks covers this much, m. */
const TILE = 0.42;
let made: DataTexture | null = null;
/** Short stalks lying over each other, most of them along v. Made once, for every map. */
export function stalkTexture(): DataTexture {
  if (made) return made;
  const n = 512, data = new Uint8Array(n * n * 4), next = seeded(4);
  // The dark deep down between them.
  for (let i = 0; i < n * n; i++) data.set([92, 66, 34, 255], i * 4);
  const deep = 5200;
  for (let i = 0; i < deep; i++) {
    const x = next() * n, y = next() * n, lean = (next() + next() + next() - 1.5) * (i % 9 === 0 ? 1.3 : 0.42), long = 26 + 74 * next() * next();
    // The last ones lie on top, in the light.
    const light = (0.5 + 0.5 * (i / deep)) * (0.78 + 0.34 * next()), green = next() < 0.08 ? 0.9 : 1, wide = next() < 0.4 ? 1 : 2;
    const [r, g, b] = [250 * light * green, 209 * light, (98 + 34 * next()) * light];
    const sin = Math.sin(lean), cos = Math.cos(lean);
    for (let t = 0; t < long; t++) {
      const px = x + sin * t, py = y + cos * t;
      for (let w = -1; w <= wide; w++) {
        const at = (((Math.floor(px) + w + 2 * n) % n) + ((Math.floor(py) + 2 * n) % n) * n) * 4;
        // Round: a bright back, and a shadow on what lies under it.
        const k = w < 0 ? 0 : w === 0 ? 0.84 : 1.04;
        if (k === 0) for (let c = 0; c < 3; c++) data[at + c]! *= 0.72;
        else data.set([Math.min(255, r * k), Math.min(255, g * k), Math.min(255, b * k)], at);
      }
    }
  }
  made = new DataTexture(data, n, n);
  made.wrapS = made.wrapT = RepeatWrapping;
  made.magFilter = LinearFilter;
  made.minFilter = LinearMipmapLinearFilter;
  made.generateMipmaps = true;
  made.anisotropy = 8;
  made.colorSpace = SRGBColorSpace;
  made.repeat.set(1 / TILE, 1 / TILE);
  made.needsUpdate = true;
  return made;
}
/** The colour of straw is in its picture; corners only shade it. */
export const strawMaterial = () => new MeshLambertMaterial({ vertexColors: true, map: stalkTexture() });

/** Round the edge of a rounded rectangle, three points a corner. */
function outline(wide: number, high: number, r: number): [number, number][] {
  const out: [number, number][] = [];
  for (const [sx, sy, from] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]] as const)
    for (let i = 0; i < 3; i++) {
      const a = (from + i / 2) * Math.PI / 2;
      out.push([sx * (wide / 2 - r) + r * Math.cos(a), sy * (high / 2 - r) + r * Math.sin(a)]);
    }
  return out;
}

interface Slab {
  size: readonly [wide: number, high: number, long: number];
  round: number;
  /** Pressed layers along its length. */
  layers: number;
  /** How deep the gaps between those are, m. */
  groove: number;
  /** How far the surface wanders, m. */
  rough: number;
  strings: readonly number[];
  /** Stalks that stick out. */
  stray: number;
  long: number;
}

/** Pressed layers one behind the other along Z, about the origin. */
function slab(k: Kit, o: Slab, next: () => number): void {
  const [wide, high, long] = o.size;
  const edge = outline(wide, high, o.round), n = edge.length;
  const position: number[] = [], uv: number[] = [], colour: number[] = [], index: number[] = [];
  const around = edge.map((_, i) => edge.slice(0, i).reduce((sum, p, j) => sum + Math.hypot(edge[j + 1]![0] - p[0], edge[j + 1]![1] - p[1]), 0));
  const put = (x: number, y: number, z: number, u: number, v: number, light: number) => {
    position.push(x, y, z);
    uv.push(u, v);
    // Bleached on top, damp below.
    const c = light * (0.93 + 0.14 * (y / high + 0.5));
    colour.push(c, c, c);
  };
  const ring = (z: number, size: number, light: number) => {
    for (let i = 0; i <= n; i++) {
      const [x, y] = edge[i % n]!, w = i === n ? position.length / 3 - n : -1;
      if (w >= 0) put(position[w * 3]!, position[w * 3 + 1]!, position[w * 3 + 2]!, z, around[n - 1]! + 0.1, light);
      else {
        const out = size + ((next() - 0.5) * 2 * o.rough) / (0.5 * Math.min(wide, high));
        put(x * out, y * out, z + (next() - 0.5) * o.rough, z, around[i]!, light);
      }
    }
  };
  const rings: [number, number, number][] = [[-long / 2, o.strings.length ? 0.9 : 0.72, 0.95]];
  const deep = o.groove;
  for (let i = 0; i < o.layers; i++) {
    const z0 = (i / o.layers - 0.5) * long, light = 0.92 + 0.16 * next(), fat = 1 + (next() - 0.5) * 0.035, step = long / o.layers;
    if (i > 0) rings.push([z0, 1 - deep / (0.5 * high), 1 - 29 * deep]);
    rings.push([z0 + step * 0.25, fat, light], [z0 + step * 0.8, fat, light * 0.97]);
  }
  rings.push([long / 2, o.strings.length ? 0.9 : 0.72, 0.95]);
  for (const [z, size, light] of rings) ring(z, size * (o.strings.some((s) => Math.abs(s - z) < 0.045) ? 0.965 : 1), light);
  for (let j = 0; j + 1 < rings.length; j++)
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i, b = a + n + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  // The two ends, a little domed.
  for (const side of [-1, 1]) {
    const from = side < 0 ? 0 : (rings.length - 1) * (n + 1), base = position.length / 3;
    put(0, 0, side * (long / 2 + 0.018), 0, 0, 1);
    for (let i = 0; i < n; i++) put(position[(from + i) * 3]!, position[(from + i) * 3 + 1]!, position[(from + i) * 3 + 2]!, position[(from + i) * 3]!, position[(from + i) * 3 + 1]!, 0.86);
    for (let i = 0; i < n; i++) {
      const a = base + 1 + i, b = base + 1 + ((i + 1) % n);
      if (side > 0) index.push(base, a, b);
      else index.push(base, b, a);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  g.setAttribute('color', new BufferAttribute(new Float32Array(colour), 3));
  k.add(g);

  // Strings, sunk into the straw.
  k.color(STRING);
  for (const z of o.strings) {
    const loop = outline(wide * 0.985, high * 0.985, o.round);
    for (let i = 0; i < n; i++) {
      const [ax, ay] = loop[i]!, [bx, by] = loop[(i + 1) % n]!;
      k.quad([ax, ay, z - 0.006], [bx, by, z - 0.006], [bx, by, z + 0.006], [ax, ay, z + 0.006]);
    }
  }
  for (let i = 0; i < o.stray; i++) {
    const at = Math.floor(next() * n), t = next(), [ax, ay] = edge[at]!, [bx, by] = edge[(at + 1) % n]!;
    const end = next() < 0.35, s = next() < 0.5 ? -1 : 1;
    const x = (ax + (bx - ax) * t) * 0.97, y = (ay + (by - ay) * t) * 0.97, z = end ? s * long * 0.49 : (next() - 0.5) * long * 0.96;
    const l = Math.hypot(x, y) || 1, far = o.long * (0.3 + 0.7 * next());
    const [dx, dy, dz] = [(x / l) * far + (next() - 0.5) * o.long, (y / l) * far * (y < 0 ? 0.3 : 1) + (next() - 0.6) * 0.06, end ? s * far : (next() - 0.5) * 1.6 * o.long];
    k.color(0xffffff, 0.95 + 0.35 * next());
    const u = next(), sliver = [u, 0, u + 0.006, 0.1] as const;
    const tip = [x + dx, y + dy, z + dz] as const;
    k.quad([x, y, z - 0.005], [x, y, z + 0.005], tip, tip, sliver).quad([x, y, z + 0.005], [x, y, z - 0.005], tip, tip, sliver);
  }
}

/** One bale, standing on the origin, 0.52 wide and 1.16 along the heading. */
export function baleShape(n: number): BufferGeometry {
  const k = new Kit();
  slab(k, { size: BALE_SIZE, round: 0.075, layers: 9, groove: 0.009, rough: 0.011, strings: [-0.29, 0.3], stray: 60, long: 0.09 }, seeded(n + 3));
  const g = k.build();
  g.translate(0, BALE / 2, 0);
  return g;
}

/** A flake lying flat, about its middle. */
export function flakeShape(): BufferGeometry {
  const k = new Kit();
  slab(k, { size: [FLAKE[0], FLAKE[2], FLAKE[1]], round: 0.17, layers: 2, groove: 0.003, rough: 0.042, strings: [], stray: 300, long: 0.15 }, seeded(21));
  return k.build().rotateX(-Math.PI / 2);
}

/** Loose stalks spread flat, thinner outwards, about 1.4 m across. */
export function scatterShape(): BufferGeometry {
  const k = new Kit(), next = seeded(8);
  for (let i = 0; i < 230; i++) {
    const far = 0.75 * next() ** 0.85, way = next() * 7, x = far * Math.cos(way), z = far * Math.sin(way);
    const turn = next() * 7, l = 0.04 + 0.08 * next(), w = 0.0035 + 0.0035 * next(), y = 0.008 + 0.022 * next(), up = 0.02 * next();
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    k.color(0xffffff, 0.9 + 0.45 * next());
    // Each a sliver of the picture.
    const u = next(), piece = [u, next(), u + 0.004, next()] as const;
    k.quad([x - l * c - w * s, y, z - l * s + w * c], [x + l * c - w * s, y + up, z + l * s + w * c],
      [x + l * c + w * s, y + up, z + l * s - w * c], [x - l * c + w * s, y, z - l * s - w * c], piece);
  }
  return k.build();
}
