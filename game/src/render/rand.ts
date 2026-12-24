/** Repeatable random numbers, so scenery is the same on every load. Never shared with the sim. */
export function seeded(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 0 to 1 from whole-number coordinates. */
export function hash2(x: number, y: number, seed = 0): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Smooth noise, 0 to 1, that repeats every `period` whole numbers (0 = never). */
export function noise2(x: number, y: number, seed = 0, period = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const u = ease(x - xi), v = ease(y - yi);
  const w = (n: number) => (period ? ((n % period) + period) % period : n);
  const x0 = w(xi), x1 = w(xi + 1), y0 = w(yi), y1 = w(yi + 1);
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
}

/** Several octaves of `noise2`, 0 to 1 and mostly near a half. */
export function fbm2(x: number, y: number, octaves: number, seed = 0, period = 0): number {
  let sum = 0, amp = 0.5, total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x, y, seed + i * 17, period);
    total += amp;
    amp *= 0.5;
    x *= 2;
    y *= 2;
    period *= 2;
  }
  return sum / total;
}
