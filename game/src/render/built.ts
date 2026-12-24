/** Plain bodies for the built things of a city, at exactly the size bikes ride on. */
import type { MapDef, Prop } from '../contracts/map.ts';
import { Kit, type P3 } from './kit.ts';

const CONCRETE = [0x8f8b83, 0x99958c, 0x84827d];
const WALLS = [0xb08468, 0xa8a294, 0x7f8c98, 0xc2b49a, 0x8d8b86];
const CARS = [0xb23a34, 0x3d62a0, 0xd8d8d4, 0x2f3438, 0xc9a23a];
const BOXES = [0x2f6ea8, 0xb8502f, 0x4c8a58];

/** A block with an even slope on top: near corners at `a`, far ones at `b`, above `base`. */
function wedge(k: Kit, wide: number, long: number, base: number, a: number, b: number, sides: number, top: number): void {
  const [x, z] = [wide / 2, long / 2];
  const p = (sx: number, y: number, sz: number): P3 => [sx * x, y, sz * z];
  k.color(top).quad(p(-1, a, -1), p(-1, b, 1), p(1, b, 1), p(1, a, -1));
  k.color(sides);
  if (a > base) k.quad(p(1, base, -1), p(-1, base, -1), p(-1, a, -1), p(1, a, -1));
  if (b > base) k.quad(p(-1, base, 1), p(1, base, 1), p(1, b, 1), p(-1, b, 1));
  k.quad(p(1, base, 1), p(1, base, -1), p(1, a, -1), p(1, b, 1));
  k.quad(p(-1, base, -1), p(-1, base, 1), p(-1, b, 1), p(-1, a, -1));
  k.quad(p(-1, base, 1), p(-1, base, -1), p(1, base, -1), p(1, base, 1));
}

function windows(k: Kit, wide: number, long: number, high: number): void {
  for (let y = 1; y + 1.6 < high; y += 3.2)
    for (const [side, along, turned] of [[wide / 2, long, true], [long / 2, wide, false]] as const) {
      const n = Math.floor((along - 1) / 3);
      for (let i = 0; i < n; i++) {
        const t = (i - (n - 1) / 2) * 3;
        for (const s of [-1, 1])
          k.color((i * 7 + Math.round(y) * 3) % 5 ? 0x39444f : 0x5d6b75)
            .box(turned ? [0.06, 1.5, 1.5] : [1.5, 1.5, 0.06], turned ? [s * side, y + 0.8, t] : [t, y + 0.8, s * side]);
      }
    }
}

export function builtShape(p: Prop, theme: MapDef['theme']): Kit | null {
  if (!p.size) return null;
  const { wide, high, long } = p.size;
  const k = new Kit();
  const v = p.variant ?? 0;
  const lift = p.lift ?? 0;
  const base = lift > 0 ? lift : Math.min(0, high) - 0.5;
  const [a, b] = [lift + high, lift + high + (p.rise ?? 0)];
  const pick = (list: readonly number[]) => list[v % list.length]!;
  const concrete = pick(CONCRETE);
  switch (p.kind) {
    case 'streetlight':
      return k.color(0x5b6066).bar([0, 0, 0], [0, high, 0], wide / 2, wide / 3).box([0.12, 0.1, 1.4], [0, high, 0.6]).color(0xfff2cc).box([0.25, 0.08, 0.5], [0, high - 0.08, 1.1]);
    case 'car': {
      const body = pick(CARS);
      k.color(body).box([wide, high * 0.42, long], [0, high * 0.38, 0]);
      k.color(0x2b3238).box([wide * 0.86, high * 0.4, long * 0.52], [0, high * 0.78, -long * 0.04]);
      k.color(body).box([wide * 0.84, 0.05, long * 0.5], [0, high - 0.025, -long * 0.04]);
      for (const x of [-1, 1]) for (const z of [-1, 1]) k.color(0x1c1d1f).bar([x * wide * 0.36, 0.32, z * long * 0.31], [x * wide * 0.5, 0.32, z * long * 0.31], 0.32, 0.32, 12);
      return k;
    }
    case 'building':
      wedge(k, wide, long, base, a, b, pick(WALLS), 0x9a978f);
      if (high > 3.6) windows(k, wide, long, high);
      return k;
    case 'container': case 'skip':
      wedge(k, wide, long, base, a, b, p.kind === 'skip' ? 0xc79a2e : pick(BOXES), p.kind === 'skip' ? 0x8c7a5a : pick(BOXES));
      return k;
    case 'plank':
      wedge(k, wide, long, base, a, b, 0x8a6a42, 0xb08a58);
      return k;
    case 'bench':
      return k.color(0x9a7348).box([wide, 0.08, long], [0, high - 0.04, 0]).color(0x55595e).box([wide * 0.8, high, 0.1], [0, high / 2 - 0.05, -long * 0.38]).box([wide * 0.8, high, 0.1], [0, high / 2 - 0.05, long * 0.38]);
    case 'planter':
      wedge(k, wide, long, base, a, b, concrete, theme === 'desert' ? 0xb08c58 : 0x5b7034);
      return k;
    case 'rail':
      k.color(0x8d959c).box([wide, 0.05, long], [0, high - 0.025, 0]);
      for (let z = -long / 2 + 0.1; z < long / 2; z += 1.4) k.box([0.04, high, 0.04], [0, high / 2, z]);
      return k;
    default:
      wedge(k, wide, long, base, a, b, concrete, p.kind === 'ramp' ? 0xa19c92 : 0xa8a398);
      return k;
  }
}
