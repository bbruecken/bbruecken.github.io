/** Light things that stand about to be ridden into, at the sizes of `LOOSE` in `maps/solids.ts`. */
import type { BufferGeometry } from 'three';
import type { LooseKind } from '../contracts/map.ts';
import { Kit, type P3 } from './kit.ts';
import { seeded } from './rand.ts';

export const LOOSE_LOOKS: readonly LooseKind[] = ['crate', 'pallet', 'bin', 'carton', 'barrel', 'pot', 'roadsign'];
export const WOOD = 0xb08d5a;
const BINS = [0x2f6b46, 0x3d4a57, 0x2f5f9a] as const;
const BARRELS = [0x2a62b8, 0xd8d3c6, 0xd8622a] as const;
export const binColour = (n: number) => BINS[n % 3]!;
export const barrelColour = (n: number) => BARRELS[n % 3]!;
export const CLAY = 0xb5603c;

function crate(n: number): BufferGeometry {
  const k = new Kit(), next = seeded(n + 40);
  k.color(0x4a3a26).box([0.56, 0.5, 0.56], [0, 0.28, 0]);
  for (const side of [-1, 1])
    for (let i = 0; i < 3; i++) {
      const y = 0.1 + i * 0.18;
      k.color(WOOD, 0.85 + 0.25 * next()).box([0.62, 0.15, 0.03], [0, y, side * 0.295]);
      k.color(WOOD, 0.85 + 0.25 * next()).box([0.03, 0.15, 0.56], [side * 0.295, y, 0]);
    }
  for (let i = 0; i < 4; i++) k.color(WOOD, 0.8 + 0.25 * next()).box([0.62, 0.03, 0.14], [0, 0.545, -0.235 + i * 0.157]);
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.color(WOOD, 0.7).box([0.07, 0.54, 0.07], [x * 0.285, 0.275, z * 0.285]);
  return k.build();
}

function pallet(n: number): BufferGeometry {
  const k = new Kit(), next = seeded(n + 50);
  // Three on top of each other, not quite square.
  for (let p = 0; p < 3; p++) {
    const y = p * 0.15, turn = (next() - 0.5) * 0.12;
    for (const x of [-0.42, 0, 0.42]) k.color(WOOD, 0.62).box([0.1, 0.09, 1.18], [x, y + 0.065, 0], [0, turn, 0]);
    for (let i = 0; i < 6; i++) k.color(WOOD, 0.8 + 0.3 * next()).box([1, 0.022, 0.13], [0, y + 0.122, -0.52 + i * 0.208], [0, turn, 0]);
  }
  return k.build();
}

function bin(n: number): BufferGeometry {
  const k = new Kit().color(binColour(n)).bar([0, 0, 0], [0, 0.82, 0], 0.22, 0.27, 12);
  k.color(binColour(n), 0.7).bar([0, 0.8, 0], [0, 0.88, 0], 0.29, 0.29, 12).bar([0, 0.88, 0], [0, 0.98, 0], 0.27, 0.12, 12);
  return k.color(0xe8e6de).box([0.18, 0.16, 0.01], [0, 0.5, 0.25]).build();
}

function carton(n: number): BufferGeometry {
  const k = new Kit().color(0xb98f5e, 0.94 + 0.06 * n).box([0.5, 0.44, 0.62], [0, 0.22, 0]);
  k.color(0xd9c9a4).box([0.07, 0.445, 0.625], [0, 0.222, 0]);
  if (n !== 1) k.color(0x9c7748).box([0.24, 0.012, 0.6], [0.33, 0.47, 0], [0, 0, 0.5]);
  return k.color(0x4b3b2a).box([0.505, 0.09, 0.14], [0, 0.12, 0.17]).build();
}

function barrel(n: number): BufferGeometry {
  const c = barrelColour(n);
  const k = new Kit().color(c).bar([0, 0, 0], [0, 0.9, 0], 0.275, 0.275, 14);
  for (const y of [0.02, 0.3, 0.6, 0.88]) k.color(c, 0.75).bar([0, y - 0.018, 0], [0, y + 0.018, 0], 0.292, 0.292, 14);
  return k.color(0x2a2d31).bar([0.13, 0.9, 0], [0.13, 0.925, 0], 0.035, 0.035, 7).build();
}

function pot(n: number): BufferGeometry {
  const k = new Kit(), next = seeded(n + 60);
  k.color(CLAY).bar([0, 0, 0], [0, 0.36, 0], 0.2, 0.28, 12).color(CLAY, 0.85).bar([0, 0.33, 0], [0, 0.4, 0], 0.3, 0.3, 12);
  k.color(0x3b2c20).bar([0, 0.4, 0], [0, 0.405, 0], 0.26, 0.26, 10);
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4, lean = 0.12 + 0.16 * next(), high = 0.62 + 0.14 * next();
    k.color([0x4d7a35, 0x5f8d3c, 0x3f6a31][i % 3]!);
    const x = Math.cos(a) * lean, z = Math.sin(a) * lean, w = 0.05;
    const l = [-Math.sin(a) * w, Math.cos(a) * w] as const;
    k.quad([x * 0.4, 0.4, z * 0.4], [x + l[0], high - 0.12, z + l[1]], [x * 1.3, high, z * 1.3], [x - l[0], high - 0.12, z - l[1]]);
    k.quad([x * 0.4, 0.4, z * 0.4], [x - l[0], high - 0.12, z - l[1]], [x * 1.3, high, z * 1.3], [x + l[0], high - 0.12, z + l[1]]);
  }
  return k.build();
}

/** A street sign on a pole: a round one, a triangle or a plate, facing -Z and back. */
function roadsign(n: number): BufferGeometry {
  const k = new Kit().color(0x9aa1a8).bar([0, -0.2, 0], [0, 2.5, 0], 0.03, 0.03, 7);
  const disc = (hex: number, r: number, z: number, sides: number, turn = 0) => {
    const y = 2.15, p = (i: number): P3 => [r * Math.sin(turn + (i / sides) * 2 * Math.PI), y + r * Math.cos(turn + (i / sides) * 2 * Math.PI), z];
    k.color(hex);
    for (let i = 0; i < sides; i += 1) k.quad(p(z < 0 ? i : i + 1), p(z < 0 ? i + 1 : i), [0, y, z], [0, y, z]);
  };
  if (n === 0) {
    disc(0xb3281e, 0.33, -0.036, 18);
    disc(0xf1efe8, 0.25, -0.038, 18);
    k.color(0x17191c).box([0.05, 0.22, 0.004], [-0.07, 2.15, -0.041]).box([0.05, 0.22, 0.004], [0.07, 2.15, -0.041]);
    disc(0x7f868d, 0.33, 0.036, 18);
  } else if (n === 1) {
    disc(0xb3281e, 0.42, -0.036, 3, 0);
    disc(0xf1efe8, 0.28, -0.038, 3, 0);
    disc(0x7f868d, 0.42, 0.036, 3, 0);
  } else {
    k.color(0x1f5fa8).box([0.56, 0.56, 0.02], [0, 2.15, -0.045]).color(0xf1efe8).box([0.09, 0.34, 0.004], [-0.08, 2.15, -0.057])
      .box([0.2, 0.08, 0.004], [0.04, 2.28, -0.057]).box([0.2, 0.08, 0.004], [0.04, 2.13, -0.057]).box([0.08, 0.2, 0.004], [0.11, 2.2, -0.057]);
  }
  return k.build();
}

export const looseShape = (kind: LooseKind, n: number): BufferGeometry => ({ crate, pallet, bin, carton, barrel, pot, roadsign })[kind](n);
