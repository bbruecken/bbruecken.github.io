/** Every texture the ground and the mud are made of, worked out once in code. */
import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType,
} from 'three';
import { fbm2, hash2, noise2 } from './rand.ts';

const SIZE = 512;

/** Distance to the nearest and second nearest of one random point per cell; repeats every `cells`. */
function worley(u: number, v: number, cells: number, seed: number, out: [number, number, number]): void {
  const x = u * cells, y = v * cells;
  const xi = Math.floor(x), yi = Math.floor(y);
  let f1 = 9, f2 = 9, id = 0;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const cx = (((xi + i) % cells) + cells) % cells, cy = (((yi + j) % cells) + cells) % cells;
      const h = hash2(cx, cy, seed);
      const dx = xi + i + 0.15 + 0.7 * h - x, dy = yi + j + 0.15 + 0.7 * hash2(cx, cy, seed + 1) - y;
      const d = dx * dx + dy * dy;
      if (d < f1) {
        f2 = f1;
        f1 = d;
        id = h;
      } else if (d < f2) f2 = d;
    }
  out[0] = Math.sqrt(f1);
  out[1] = Math.sqrt(f2);
  out[2] = id;
}

function finish(data: Uint8Array, size: number): DataTexture {
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
/** Spreads noise that bunches round a half over the whole range. */
const spread = (v: number, k = 1.9) => (v - 0.5) * k + 0.5;

export interface DirtTextures {
  /** R fine grain, G clods and pebbles, B soft clouds, A cracks (1 = in a crack). */
  detail: DataTexture;
  /** Slopes, 0.5 = flat: RG of loose, cloddy dirt; BA of packed, cracked dirt. */
  normal: DataTexture;
  /** Across 8 m of track and along 64 m: R tyre ruts, G their slope across, A smear. B has nothing to do with them: blades of grass lying over each other, for the floor of a meadow. */
  ruts: DataTexture;
}

/** Short bent blades every which way, dark at the root and pale at the tip, each lying over those before it. */
function meadow(n: number): Float32Array {
  const out = new Float32Array(n * n).fill(0.2);
  for (let k = 0; k < 4200; k++) {
    const h = (s: number) => hash2(k, s, 91);
    const long = 26 + 34 * h(1), bend = (h(2) - 0.5) * 1.5, bright = 0.45 + 0.5 * h(3) + 0.1 * (k / 4200);
    let x = h(4) * n, y = h(5) * n, a = h(6) * Math.PI * 2;
    for (let i = 0; i < long; i++) {
      const t = i / long, wide = 2.1 * (1 - t) ** 0.6, sx = -Math.sin(a), sy = Math.cos(a);
      for (let s = -wide; s <= wide; s += 0.7) {
        const px = ((Math.round(x + sx * s) % n) + n) % n, py = ((Math.round(y + sy * s) % n) + n) % n;
        // One half of a blade lies in its own shade.
        out[py * n + px] = bright * (0.3 + 0.75 * t) * (s > 0 ? 1 : 0.78);
      }
      x += Math.cos(a);
      y += Math.sin(a);
      a += bend / long;
    }
  }
  return out;
}

let made: DirtTextures | null = null;

/** Made on first use and kept for the life of the page. */
export function dirtTextures(): DirtTextures {
  if (made) return made;
  const n = SIZE;
  const detail = new Uint8Array(n * n * 4);
  const loose = new Float32Array(n * n), packed = new Float32Array(n * n);
  const w: [number, number, number] = [0, 0, 0];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = x / n, v = y / n, i = y * n + x;
      const grain = fbm2(u * 32, v * 32, 4, 3, 32);
      const cloud = fbm2(u * 4, v * 4, 5, 9, 4);
      let clod = 0;
      // Three sizes of lump, each only where its own noise lets it.
      for (const [cells, size, amount, seed] of [[14, 0.42, 1, 21], [31, 0.44, 0.7, 31], [63, 0.46, 0.45, 41]] as const) {
        worley(u + (grain - 0.5) * 0.012, v + (cloud - 0.5) * 0.02, cells, seed, w);
        if (w[2] > 0.42) clod = Math.max(clod, amount * Math.sqrt(Math.max(0, 1 - (w[0] / size) ** 2)));
      }
      worley(u + (cloud - 0.5) * 0.06, v + (grain - 0.5) * 0.03, 9, 51, w);
      const crack = Math.max(0, 1 - (w[1] - w[0]) / (0.05 + 0.05 * cloud)) * Math.min(1, Math.max(0, spread(cloud, 4)));
      loose[i] = clod * 1.2 + grain * 0.7 + cloud * 0.5;
      packed[i] = grain * 0.55 + cloud * 0.4 - crack * 0.5 + (clod > 0.62 ? clod * 0.3 : 0);
      detail.set([byte(spread(grain, 2.2)), byte(clod), byte(spread(cloud, 2.4)), byte(crack)], i * 4);
    }
  const normal = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const at = (f: Float32Array, dx: number, dy: number) => f[((y + dy + n) % n) * n + ((x + dx + n) % n)]!;
      const slope = (f: Float32Array, dx: number, dy: number) => at(f, -dx, -dy) - at(f, dx, dy);
      normal.set([
        byte(0.5 + slope(loose, 1, 0) * 1.1), byte(0.5 + slope(loose, 0, 1) * 1.1),
        byte(0.5 + slope(packed, 1, 0) * 1.6), byte(0.5 + slope(packed, 0, 1) * 1.6),
      ], (y * n + x) * 4);
    }

  // Ruts: a dozen deep ones a tyre wide, crumbling at the sides, among many shallow passes.
  const rut = new Float32Array(n * n);
  for (let k = 0; k < 30; k++) {
    const h = (s: number) => hash2(k, s, 77);
    const main = k < 11, spreadOut = main ? 0.15 : 0.36;
    const base = 0.5 + (h(1) + h(2) + h(3) - 1.5) * 0.667 * 2 * spreadOut;
    const deep = main ? 0.6 + 0.4 * h(4) : 0.2 + 0.28 * h(4), wide = main ? 4.6 + 3.2 * h(5) : 3 + 2 * h(5);
    const from = h(6), length = k < 4 ? 1 : (main ? 0.35 : 0.2) + 0.45 * h(7);
    for (let y = 0; y < n; y++) {
      const v = y / n;
      const along = (((v - from) % 1) + 1) % 1;
      if (along > length) continue;
      const fade = length === 1 ? 1 : Math.min(1, Math.min(along, length - along) * 9);
      const cx = (base + 0.035 * Math.sin(Math.PI * 2 * (v * (1 + Math.floor(h(8) * 3)) + h(9)))
        + 0.012 * Math.sin(Math.PI * 2 * (v * (4 + Math.floor(h(10) * 4)) + h(11)))) * n;
      // Deeper and shallower as it goes, never twice the same width.
      const worn = 0.62 + 0.55 * noise2(v * 26, k, 13, 26), broad = wide * (0.8 + 0.45 * noise2(v * 40, k, 14, 40));
      for (let x = Math.floor(cx - broad * 3); x <= cx + broad * 3; x++) {
        const xx = ((x % n) + n) % n, i = y * n + xx;
        const rough = loose[y * n + ((xx * 3) % n)]! - 0.8;
        const d = (x + rough * 1.6 - cx) / broad;
        // A flat floor, a steep wall, and what was pushed out lying in crumbs on either side.
        const depth = fade * deep * worn * (Math.exp(-((d * d) ** 1.5) * 1.3) - (0.34 + 0.3 * rough) * Math.exp(-((Math.abs(d) - 1.75) ** 2) * 3));
        if (Math.abs(depth) > Math.abs(rut[i]!)) rut[i] = depth;
      }
    }
  }
  const grass = meadow(n), ruts = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const l = rut[y * n + ((x - 1 + n) % n)]!, r = rut[y * n + ((x + 1) % n)]!;
      const smear = 0.6 * noise2((x / n) * 48, (y / n) * 8, 5, 0) + 0.4 * noise2((x / n) * 110, (y / n) * 8, 6, 0);
      ruts.set([byte(0.3 + 0.7 * rut[i]!), byte(0.5 + (r - l) * 0.6), byte(grass[i]!), byte(spread(smear, 1.7))], i * 4);
    }
  return (made = { detail: finish(detail, n), normal: finish(normal, n), ruts: finish(ruts, n) });
}

/** Whether the ground is looked up with care where it is seen at a flat angle. Off only to find out what that costs. */
export function fineAtSlants(on: boolean): void {
  for (const t of Object.values(dirtTextures())) {
    t.anisotropy = on ? 8 : 2;
    t.needsUpdate = true;
  }
}
