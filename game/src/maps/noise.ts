/** Chance that falls the same way on every computer. */

/** Numbers from 0 to 1, always the same ones for a seed. */
export function random(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function corner(seed: number, i: number, j: number): number {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ seed;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2147483648 - 1;
}

/** Smooth lumps from -1 to 1, about `size` metres across. */
export function lumps(seed: number, size: number): (x: number, z: number) => number {
  return (x, z) => {
    const i = Math.floor(x / size);
    const j = Math.floor(z / size);
    const u = x / size - i;
    const w = z / size - j;
    const a = u * u * u * (u * (u * 6 - 15) + 10);
    const b = w * w * w * (w * (w * 6 - 15) + 10);
    const low = corner(seed, i, j) * (1 - a) + corner(seed, i + 1, j) * a;
    const high = corner(seed, i, j + 1) * (1 - a) + corner(seed, i + 1, j + 1) * a;
    return low * (1 - b) + high * b;
  };
}
