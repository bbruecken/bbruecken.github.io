/** Finds the few solid things near a spot among thousands, by squares. */
import type { Solid, Solids } from '../contracts/bike.ts';

const CELL = 4;
/** A bike reaches this far from its middle, m, with what it can cover in a tick. */
const REACH = 1.9;
const NONE: readonly Solid[] = [];
// Whole numbers for every square within 32 km.
const key = (i: number, j: number) => (i + 8192) * 16384 + j + 8192;

export const cellsOf = {
  key: (x: number, z: number): number => key(Math.floor(x / CELL), Math.floor(z / CELL)),
  /** Every square a bike could be in and touch something `reach` across at a spot; `x`, `z` is a point in it. */
  round(x: number, z: number, reach: number, visit: (key: number, x: number, z: number) => void): void {
    for (let i = Math.floor((x - reach) / CELL); i <= Math.floor((x + reach) / CELL); i++)
      for (let j = Math.floor((z - reach) / CELL); j <= Math.floor((z + reach) / CELL); j++) {
        const dx = Math.max(0, i * CELL - x, x - (i + 1) * CELL);
        const dz = Math.max(0, j * CELL - z, z - (j + 1) * CELL);
        if (dx * dx + dz * dz <= reach * reach) visit(key(i, j), (i + 0.5) * CELL, (j + 0.5) * CELL);
      }
  },
  each(s: Solid, visit: (key: number, x: number, z: number) => void): void {
    this.round(s.x, s.z, (s.shape === 'box' ? Math.hypot(s.radius, s.half) : s.radius) + REACH, visit);
  },
};

export function solidsFrom(all: readonly Solid[]): Solids {
  const cells = new Map<number, Solid[]>();
  for (const s of all)
    cellsOf.each(s, (k) => {
      const list = cells.get(k);
      if (list) list.push(s);
      else cells.set(k, [s]);
    });
  return { all, near: (x, z) => cells.get(cellsOf.key(x, z)) ?? NONE };
}
