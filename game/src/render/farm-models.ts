/** Barns, bins, machines and animals, at the sizes `maps/solids.ts` gives them. Each stands on the origin and faces +Z. */
import { BufferAttribute, BufferGeometry, Color, ConeGeometry, Matrix4, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import type { Animal, FarmKind } from '../contracts/map.ts';
import { DOCK } from '../maps/solids.ts';
import { Kit, type P3 } from './kit.ts';
import { noise2, seeded } from './rand.ts';

const WHITE = 0xeeece4, RED = 0x9e2a1c, TIN = 0xb9c0c4, DARK = 0x23262a, RUBBER = 0x1d1e20, WOOD = 0x8d7657, GLASS = 0x2c3a46, SLATE = 0x4b4f55, STRAW = 0xcbb069;

/** Upright boards from x = `a` to `b` in the plane z, up to `top`; `out` is the way they face. */
function boards(k: Kit, a: number, b: number, z: number, out: 1 | -1, hex: number, top: (x: number) => number, wide = 0.42, y0 = 0): void {
  const n = Math.max(1, Math.round((b - a) / wide));
  for (let i = 0; i < n; i++) {
    const x0 = a + ((b - a) * i) / n, x1 = a + ((b - a) * (i + 1)) / n;
    k.color(hex, 0.9 + 0.14 * noise2(i * 1.7, z, 3) - (i % 2) * 0.05);
    if (out > 0) k.quad([x0, y0, z], [x1, y0, z], [x1, top(x1), z], [x0, top(x0), z]);
    else k.quad([x1, y0, z], [x0, y0, z], [x0, top(x0), z], [x1, top(x1), z]);
  }
}
/** The same along the sides, facing x. */
function flank(k: Kit, x: number, half: number, high: number, hex: number, wide = 0.42): void {
  const side = new Kit();
  boards(side, -half, half, Math.abs(x), 1, hex, () => high, wide);
  k.add(side.build(), new Matrix4().makeRotationY((Math.sign(x) * Math.PI) / 2));
}
/** A roof over an outline from the left eave to the right one, `half` long each way. */
function roof(k: Kit, outline: readonly (readonly [x: number, y: number])[], half: number, hex: number): void {
  for (let i = 0; i + 1 < outline.length; i++) {
    const [x0, y0] = outline[i]!, [x1, y1] = outline[i + 1]!, n = Math.round(half);
    // In sheets, each a shade of its own.
    for (let j = 0; j < n; j++) {
      const z0 = -half + (2 * half * j) / n, z1 = -half + (2 * half * (j + 1)) / n;
      k.color(hex, 0.92 + 0.16 * noise2(j * 2.3, i, 8)).quad([x0, y0, z1], [x1, y1, z1], [x1, y1, z0], [x0, y0, z0]);
      k.color(hex, 0.4).quad([x1, y1 - 0.12, z1], [x0, y0 - 0.12, z1], [x0, y0 - 0.12, z0], [x1, y1 - 0.12, z0]);
    }
    for (const z of [-half, half]) k.color(WHITE, 0.9).bar([x0, y0 - 0.06, z], [x1, y1 - 0.06, z], 0.09, 0.09, 4);
  }
}
const along = (outline: readonly (readonly [number, number])[]) => (x: number): number => {
  for (let i = 0; i + 1 < outline.length; i++) {
    const [a, b] = [outline[i]!, outline[i + 1]!];
    if (x <= b[0]) return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
  }
  return outline.at(-1)![1];
};
/** A window in the plane z, or a door if it reaches the ground. */
function pane(k: Kit, x: number, y: number, z: number, w: number, h: number, out: 1 | -1, fill = GLASS): void {
  k.color(WHITE).box([w + 0.2, h + 0.2, 0.08], [x, y, z + 0.02 * out]).color(fill).box([w, h, 0.08], [x, y, z + 0.05 * out]);
  if (fill === GLASS) k.color(WHITE).box([w, 0.05, 0.09], [x, y, z + 0.055 * out]).box([0.05, h, 0.09], [x, y, z + 0.055 * out]);
}
function sidePane(k: Kit, x: number, y: number, z: number, w: number, h: number, fill = GLASS): void {
  k.color(WHITE).box([0.08, h + 0.2, w + 0.2], [x + 0.02 * Math.sign(x), y, z]).color(fill).box([0.08, h, w], [x + 0.05 * Math.sign(x), y, z]);
}
const ball = (k: Kit, at: P3, r: P3, sides = 10) => k.add(new SphereGeometry(1, sides, Math.ceil(sides * 0.6)), new Matrix4().makeScale(...r).setPosition(...at));
const cap = (k: Kit, r: number, h: number, y: number, sides: number) => k.add(new ConeGeometry(r, h, sides, 1, true), new Matrix4().makeTranslation(0, y + h / 2, 0));

function barn(): Kit {
  const k = new Kit(), half = 8.5;
  const shape = [[-5.9, 4.2], [-4, 7.3], [0, 9.3], [4, 7.3], [5.9, 4.2]] as const, top = along(shape);
  k.color(0x8b8a84).box([11.1, 0.7, 17.1], [0, 0, 0]);
  for (const s of [-1, 1] as const) {
    boards(k, -5.5, 5.5, s * half, s, RED, (x) => top(x) - 0.05);
    flank(k, s * 5.5, half, 4.8, RED);
    // Sliding doors with their white crosses, the hay loft over them, and windows in a row.
    const z = s * (half + 0.05);
    k.color(RED, 0.82).box([4.4, 3.6, 0.1], [0, 1.95, z]);
    for (const x of [-1.1, 1.1]) {
      k.color(WHITE);
      for (const dx of [-1, 1]) k.box([0.16, 3.6, 0.16], [x + dx, 1.95, z]);
      for (const y of [0.22, 3.68]) k.box([2.16, 0.16, 0.16], [x, y, z]);
      for (const d of [-1, 1]) k.box([0.13, 3.95, 0.14], [x, 1.95, z], [0, 0, d * 0.51]);
    }
    pane(k, 0, 6.2, s * half, 1.6, 1.7, s, 0x3a2019);
    for (const x of [-3.9, 3.9]) pane(k, x, 2.2, s * half, 0.8, 0.9, s);
    for (let i = -3; i <= 3; i++) sidePane(k, s * 5.5, 2.3, i * 2.3, 0.75, 0.75);
    for (const x of [-5.5, 5.5]) k.color(WHITE).box([0.24, 4.6, 0.24], [x, 2.6, s * half]);
  }
  roof(k, shape, half + 0.45, SLATE);
  // Cupolas with a vane.
  for (const z of [-3.6, 3.6]) {
    k.color(WHITE).box([1.2, 1.3, 1.2], [0, 9.6, z]).color(0x54606a).box([1.24, 0.7, 0.7], [0, 9.7, z]).box([0.7, 0.7, 1.24], [0, 9.7, z]);
    k.color(SLATE).add(new ConeGeometry(1.15, 0.9, 4, 1), new Matrix4().makeRotationY(Math.PI / 4).setPosition(0, 10.7, z));
  }
  return k.color(DARK).bar([0, 11, 3.6], [0, 12.1, 3.6], 0.03, 0.02, 4).box([0.9, 0.05, 0.05], [0, 11.6, 3.6]).box([0.03, 0.4, 0.5], [0.45, 11.7, 3.6]);
}

function house(): Kit {
  const k = new Kit(), half = 4.7, shape = [[-4.5, 5.4], [0, 8.7], [4.5, 5.4]] as const, top = along(shape);
  k.color(0x8b8a84).box([8.1, 0.8, 9.5], [0, 0, 0]);
  for (const s of [-1, 1] as const) {
    k.color(WHITE);
    k.quad(...([[-4 * s, 0, s * half], [4 * s, 0, s * half], [4 * s, 5.7, s * half], [-4 * s, 5.7, s * half]] as const));
    boards(k, -4, 4, s * half, s, WHITE, (x) => top(x) - 0.03, 1, 5.7);
    for (let i = 0; i < 14; i++) k.color(WHITE, i % 2 ? 0.92 : 1).box([0.06, 0.4, 9.4], [s * 4, 0.4 + i * 0.4, 0], [0, 0, s * 0.05]);
    for (const x of [-2.3, 2.3]) pane(k, x, 4.4, s * half, 0.95, 1.4, s);
    pane(k, 0, 6.8, s * half, 0.7, 0.8, s);
    for (const z of [-2.7, 0, 2.7]) for (const y of [1.8, 4.4]) sidePane(k, s * 4.02, y, z, 0.95, 1.35);
  }
  for (const x of [-2.4, 2.4]) pane(k, x, 1.75, half, 1.1, 1.4, 1);
  pane(k, 0, 1.45, half, 1.05, 2.1, 1, 0x7c2f22);
  roof(k, shape, half + 0.4, 0x5a5552);
  // A porch right across the front.
  k.color(0x9a978e).box([8, 0.35, 2.2], [0, 0.22, 5.8]).color(WHITE);
  for (const x of [-3.8, -1.3, 1.3, 3.8]) k.box([0.16, 2.5, 0.16], [x, 1.6, 6.75]);
  for (const x of [-2.55, 2.55]) for (const y of [0.7, 1.15]) k.box([2.5, 0.07, 0.07], [x, y, 6.75]);
  k.color(0x5a5552).box([8.5, 0.12, 2.7], [0, 3.05, 5.85], [0.17, 0, 0]);
  return k.color(0x8a4634).box([0.7, 2.6, 0.7], [1.8, 8.3, -1.8]).color(0x6a6a66).box([0.8, 0.14, 0.8], [1.8, 9.6, -1.8]);
}

function church(): Kit {
  const k = new Kit(), half = 6.5, shape = [[-3.9, 4.2], [0, 8.4], [3.9, 4.2]] as const, top = along(shape);
  for (const s of [-1, 1] as const) {
    boards(k, -3.5, 3.5, s * half, s, WHITE, (x) => top(x) - 0.03, 0.7);
    flank(k, s * 3.5, half, 4.6, WHITE, 0.7);
    for (const z of [-4, -1.3, 1.4, 4.1]) {
      sidePane(k, s * 3.5, 2.4, z, 0.8, 2, 0x35506e);
      k.color(0xb8843a).box([0.1, 0.9, 0.3], [s * 3.56, 2.6, z]);
    }
  }
  roof(k, shape, half + 0.3, 0x55595e);
  k.color(WHITE).box([3, 9.4, 3], [0, 4.7, 7.6]).color(0x3c434b);
  for (const [x, z] of [[1.52, 7.6], [-1.52, 7.6], [0, 9.12]] as const) k.box([x ? 0.06 : 1.2, 1.5, x ? 1.2 : 0.06], [x, 8, z]);
  k.color(0x55595e).add(new ConeGeometry(2.3, 5.6, 4, 1), new Matrix4().makeRotationY(Math.PI / 4).setPosition(0, 12.2, 7.6));
  k.color(0xd8b64a).box([0.09, 1.3, 0.09], [0, 15.4, 7.6]).box([0.7, 0.09, 0.09], [0, 15.6, 7.6]);
  return k.color(0x6a3020).box([1.5, 2.5, 0.1], [0, 1.3, 9.12]).color(0x9a978e).box([2.4, 0.3, 1.2], [0, 0.1, 9.6]);
}

function shed(): Kit {
  const k = new Kit(), half = 10.5, shape = [[-6.9, 4.3], [0, 6.5], [6.9, 4.3]] as const, top = along(shape), wall = 0xd9d2bf;
  for (const s of [-1, 1] as const) {
    boards(k, -6.5, 6.5, s * half, s, wall, (x) => top(x) - 0.03, 0.8);
    flank(k, s * 6.5, half, 4.5, wall, 0.8);
    k.color(0x6e3a2c).box([0.1, 1, 21], [s * 6.52, 0.5, 0]);
  }
  // One door stands open on the dark inside.
  k.color(0x14161a).box([5.4, 3.7, 0.1], [-2.6, 1.85, half + 0.02]).color(wall, 1.04).box([5.2, 3.8, 0.12], [3.1, 1.95, half + 0.12]);
  k.color(0x6e3a2c).box([12.8, 0.2, 0.2], [0, 3.95, half + 0.1]);
  roof(k, shape, half + 0.3, 0x8c9498);
  return k;
}

/** Ribbed steel under a cone. */
function grainbin(): Kit {
  const k = new Kit(), r = 3.6;
  for (let i = 0; i < 11; i++) {
    k.color(TIN, i % 2 ? 0.84 : 1).bar([0, i * 0.5, 0], [0, i * 0.5 + 0.27, 0], r, r + 0.05, 26, true).color(TIN, i % 2 ? 0.74 : 0.9).bar([0, i * 0.5 + 0.27, 0], [0, i * 0.5 + 0.5, 0], r + 0.05, r, 26, true);
  }
  cap(k.color(TIN, 1.05), r + 0.18, 1.6, 5.5, 26);
  k.color(TIN, 0.8).bar([0, 7, 0], [0, 7.45, 0], 0.45, 0.35, 10);
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * 6.283;
    k.color(TIN, 0.75).bar([Math.cos(a) * (r + 0.2), 5.52, Math.sin(a) * (r + 0.2)], [Math.cos(a) * 0.4, 7.13, Math.sin(a) * 0.4], 0.035, 0.035, 3, true);
  }
  k.color(0x767e84).box([1, 1.9, 0.12], [0, 1.1, r + 0.04]);
  for (const x of [1.35, 1.75]) k.bar([x, 0.2, r - 0.25], [x, 5.7, r - 0.25], 0.025, 0.025, 4);
  for (let i = 0; i < 14; i++) k.bar([1.35, 0.5 + i * 0.37, r - 0.25], [1.75, 0.5 + i * 0.37, r - 0.25], 0.018, 0.018, 3);
  return k;
}

function silo(n: number): Kit {
  const k = new Kit(), r = 2.7, high = 15.6, body = n ? 0xb4b1a7 : 0x587890;
  for (let i = 0; i < 12; i++) {
    const y = (i * high) / 12;
    k.color(body, 0.93 + 0.1 * noise2(i * 1.3, n, 5)).bar([0, y - (i ? 0 : 0.4), 0], [0, y + high / 12, 0], r, r, 22, true);
    k.color(body, 0.62).bar([0, y + 1.22, 0], [0, y + 1.3, 0], r + 0.035, r + 0.035, 22, true);
  }
  k.color(n ? TIN : 0xdfe3e4).add(new SphereGeometry(r + 0.04, 22, 7, 0, Math.PI * 2, 0, Math.PI / 2), new Matrix4().makeScale(1, 0.8, 1).setPosition(0, high, 0));
  // The chute up its side.
  return k.color(n ? 0x8f8d86 : 0xc4cace).box([1, high + 0.6, 0.6], [0, high / 2, r + 0.1]).color(DARK).box([0.5, 0.5, 0.1], [0, high - 0.6, r + 0.42]);
}

/** The tower and the tail of a water pump; its wheel turns, and is `windwheel`. */
export const WHEEL = { pump: { high: 10.6, out: 0.65, rate: 1.7 }, turbine: { high: 78, out: 4.3, rate: 0.95 } } as const;
function windmill(): Kit {
  const k = new Kit().color(0x8c9498), h = WHEEL.pump.high, at = (y: number) => 1.2 * (1 - y / h) + 0.1;
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) k.bar([x * at(-0.3), -0.3, z * at(-0.3)], [x * 0.1, h, z * 0.1], 0.05, 0.035, 4, true);
  for (let i = 0; i < 6; i++) {
    const y0 = i * 1.6, y1 = y0 + 1.6, a = at(y0), b = at(y1);
    for (const s of [-1, 1]) {
      k.bar([-a, y0, s * a], [b, y1, s * b], 0.018, 0.018, 3, true).bar([s * a, y0, a], [s * b, y1, -b], 0.018, 0.018, 3, true);
      k.bar([-b, y1, s * b], [b, y1, s * b], 0.022, 0.022, 3, true).bar([s * b, y1, -b], [s * b, y1, b], 0.022, 0.022, 3, true);
    }
  }
  k.color(WOOD).box([1.3, 0.08, 1.3], [0, h - 0.9, 0]).color(0x6a7176).box([0.3, 0.35, 0.9], [0, h, 0.1]).bar([0, h, -0.3], [0, h, -2.3], 0.035, 0.035, 4);
  k.color(RED).quad([0.01, h - 0.4, -1.5], [0.01, h - 0.55, -2.7], [0.01, h + 0.55, -2.7], [0.01, h + 0.35, -1.5]).quad([-0.01, h - 0.55, -2.7], [-0.01, h - 0.4, -1.5], [-0.01, h + 0.35, -1.5], [-0.01, h + 0.55, -2.7]);
  return k.color(0x6a7176).bar([0, 0, 0], [0, h, 0], 0.03, 0.03, 4, true).box([0.4, 0.9, 0.4], [0, 0.4, 0]);
}
/** Turning parts lie round the origin, in the plane across the heading. */
export function windwheel(): Kit {
  const k = new Kit();
  for (let i = 0; i < 18; i++) {
    const m = new Matrix4().makeRotationZ((i / 18) * 6.2832), blade = new Kit().color(i % 9 === 0 ? RED : 0xc7cdd0, 0.95);
    for (const s of [1, -1]) blade.quad([-0.09 * s, 0.45, 0.03], [0.09 * s, 0.45, -0.03], [0.17 * s, 1.5, -0.08], [-0.17 * s, 1.5, 0.08]);
    k.add(blade.build(), m);
  }
  for (const r of [0.55, 1.35]) k.color(0x7c8489).add(new TorusGeometry(r, 0.018, 3, 24));
  ball(k, [0, 0, 0.05], [0.16, 0.16, 0.16], 8);
  return k;
}
export function blades(): Kit {
  const k = new Kit().color(0xf2f3f2);
  for (let i = 0; i < 3; i++) {
    const m = new Matrix4().makeRotationZ((i / 3) * 6.2832), b = new Kit().color(0xf2f3f2);
    for (const s of [1, -1]) b.quad([-0.7 * s, 1, 0.3], [0.7 * s, 1, -0.3], [1.5 * s, 9, -0.2], [-0.9 * s, 9, 0.2]).quad([-0.9 * s, 9, 0.2], [1.5 * s, 9, -0.2], [0.25 * s, 42, 0], [-0.25 * s, 42, 0]);
    k.add(b.build(), m);
  }
  ball(k, [0, 0, 0.3], [1.7, 1.7, 2.2], 10);
  return k;
}
const turbine = (): Kit => new Kit().color(0xeceeed).bar([0, -6, 0], [0, 77, 0], 2.3, 1.3, 14, true).box([3, 3.2, 9], [0, 78, -0.6]);

/** A town's tank on its legs, with the name of the state round it. */
function watertower(): Kit {
  const k = new Kit().color(0xdfe6e8), y = 34;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.283, x = Math.cos(a), z = Math.sin(a), b = a + 1.047;
    k.bar([x * 8, -3, z * 8], [x * 6, y - 2, z * 6], 0.4, 0.35, 6, true);
    for (const h of [10, 21]) k.bar([x * 7.2, h, z * 7.2], [Math.cos(b) * 7.2, h, Math.sin(b) * 7.2], 0.16, 0.16, 4, true);
  }
  k.bar([0, -3, 0], [0, y, 0], 1, 1, 8, true).bar([0, y - 2, 0], [0, y + 6, 0], 7.6, 7.6, 24, true);
  ball(k, [0, y - 2, 0], [7.6, 3.2, 7.6], 24);
  k.color(0xa9bcc4);
  ball(k, [0, y + 6, 0], [7.7, 4.4, 7.7], 24);
  k.color(0x1f4e79).bar([0, y - 1.4, 0], [0, y - 0.9, 0], 7.66, 7.66, 24, true).bar([0, y + 5.3, 0], [0, y + 5.7, 0], 7.66, 7.66, 24, true);
  // Strokes of the letters: from and to, across and up.
  const strokes = [[-5.4, 0, -5.4, 4], [-3.6, 0, -1.6, 0], [-3.6, 4, -1.6, 4], [-3.6, 0, -3.6, 4], [-1.6, 0, -1.6, 4], [-0.2, 4, 0.4, 0], [0.4, 0, 1, 2.6], [1, 2.6, 1.6, 0], [1.6, 0, 2.2, 4], [3.4, 0, 4.4, 4], [4.4, 4, 5.4, 0], [3.8, 1.4, 5, 1.4]] as const;
  for (const side of [0, Math.PI]) for (const [a, b, c, d] of strokes) {
    const on = (u: number, v: number): P3 => [-Math.sin(side + u / 7.7) * 7.72, y + 0.2 + v, Math.cos(side + u / 7.7) * 7.72];
    k.bar(on(-a, b), on(-c, d), 0.32, 0.32, 5);
  }
  return k;
}

/** A tire with its rim, standing across x. */
function wheel(k: Kit, x: number, z: number, r: number, wide: number, rim: number): void {
  k.color(RUBBER).bar([x - wide / 2, r, z], [x + wide / 2, r, z], r, r, 18);
  k.color(rim).bar([x - wide / 2 - 0.02, r, z], [x + wide / 2 + 0.02, r, z], r * 0.58, r * 0.58, 12).color(rim, 0.6).bar([x - wide / 2 - 0.05, r, z], [x + wide / 2 + 0.05, r, z], r * 0.18, r * 0.18, 8);
  // Lugs, so that it reads as a tractor's.
  if (r > 0.55) for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 6.283;
    k.color(0x26282a).box([wide * 0.98, 0.07, 0.1], [x, r + Math.sin(a) * r, z + Math.cos(a) * r], [-a, 0, 0]);
  }
}

const PAINT = [0xb3261c, 0xd8641c, 0x2458a6] as const;
function tractor(n: number): Kit {
  const k = new Kit(), c = PAINT[n % 3]!, rim = 0xe4ddc8;
  for (const s of [-1, 1]) {
    wheel(k, s * 0.95, -1.05, 0.92, 0.55, rim);
    wheel(k, s * 0.85, 1.5, 0.55, 0.36, rim);
    k.color(c).box([0.6, 0.08, 1.35], [s * 0.93, 1.92, -1.05]).box([0.6, 0.08, 0.5], [s * 0.93, 1.75, -0.2], [0.75, 0, 0]);
  }
  k.color(0x34383c).box([0.5, 0.5, 3.4], [0, 0.8, 0.3]).color(c).box([0.86, 0.72, 2], [0, 1.4, 1.15]).box([0.78, 0.12, 1.9], [0, 1.8, 1.12]);
  k.color(0x2a2d30).box([0.7, 0.56, 0.05], [0, 1.38, 2.17]).color(0xf4efd8, 1.6);
  for (const x of [-0.26, 0.26]) k.box([0.16, 0.12, 0.04], [x, 1.62, 2.18]);
  k.color(WHITE).box([0.88, 0.09, 1.7], [0, 1.52, 1.2]).color(0x3b3f43).bar([0.3, 1.8, 1.55], [0.3, 2.65, 1.55], 0.045, 0.045, 7);
  // The cab: glass between thin posts under a roof.
  k.color(0x35464f).box([1.3, 1.05, 1.3], [0, 1.95, -0.65]).color(DARK);
  for (const x of [-0.66, 0.66]) for (const z of [-1.3, 0]) k.box([0.07, 1.1, 0.07], [x, 1.95, z]);
  return k.color(c).box([1.5, 0.16, 1.6], [0, 2.54, -0.65]).color(c, 0.85).box([1.32, 0.35, 1.32], [0, 1.32, -0.65]);
}

function combine(): Kit {
  const k = new Kit(), c = PAINT[0], head = 0xc9ccc8;
  for (const s of [-1, 1]) {
    wheel(k, s * 1.4, 1.35, 0.95, 0.68, 0xe4ddc8);
    wheel(k, s * 1.2, -2.7, 0.6, 0.4, 0xe4ddc8);
    k.color(0x2b2e31).box([0.05, 0.5, 3.2], [s * 1.38, 2.35, -1.7]).color(WHITE).box([0.05, 0.1, 4.2], [s * 1.38, 2.75, -1.4]);
  }
  k.color(c).box([2.7, 1.9, 5.2], [0, 2.05, -1.35]).color(c, 0.8).box([2.5, 1.2, 1.4], [0, 1.6, -4], [-0.35, 0, 0]);
  // The grain tank, heaped with corn.
  k.color(c, 0.9).box([2.8, 0.7, 2.6], [0, 3.3, -0.9]).color(0xd8a531);
  ball(k, [0, 3.6, -0.9], [1.2, 0.42, 1.1], 10);
  k.color(0x35464f).box([1.7, 1.5, 1.4], [0, 3, 1.75]).color(c).box([1.9, 0.14, 1.7], [0, 3.82, 1.8]).color(DARK);
  for (const x of [-0.86, 0.86]) for (const z of [1.05, 2.45]) k.box([0.08, 1.5, 0.08], [x, 3, z]);
  // The spout, folded back along the side.
  k.color(c).bar([1.5, 3.3, 0.3], [1.65, 3.5, -4.4], 0.17, 0.17, 8).color(0x3b3f43).box([1, 0.9, 1.8], [0, 1.4, 2.7], [0.35, 0, 0]);
  // The corn head: a trough, and snouts that part the rows.
  k.color(c).box([6.2, 0.85, 0.9], [0, 0.72, 3.65]).color(0x3b3f43).bar([-3, 0.75, 4.1], [3, 0.75, 4.1], 0.22, 0.22, 8);
  for (let i = 0; i <= 8; i++) {
    const x = -3 + i * 0.75;
    k.color(head).add(new ConeGeometry(0.26, 1.7, 7, 1), new Matrix4().makeRotationX(1.75).setPosition(x, 0.42, 4.75));
    ball(k.color(head, 0.92), [x, 0.6, 3.98], [0.26, 0.24, 0.5], 7);
  }
  return k;
}

function wagon(n: number): Kit {
  const k = new Kit(), c = n ? PAINT[0] : PAINT[2], half: P3[] = [[-1.2, 2.45, 1.9], [1.2, 2.45, 1.9], [1.2, 2.45, -1.9], [-1.2, 2.45, -1.9]], low: P3[] = [[-0.45, 0.95, 0.9], [0.45, 0.95, 0.9], [0.45, 0.95, -0.9], [-0.45, 0.95, -0.9]];
  for (const s of [-1, 1]) for (const z of [-1.35, 1.35]) wheel(k, s * 0.95, z, 0.42, 0.26, 0xe4ddc8);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, a = half[i]!, b = half[j]!, d = 0.45;
    k.color(c, 0.92).quad(low[i]!, low[j]!, [b[0], b[1] - d, b[2]], [a[0], a[1] - d, a[2]]).color(c).quad([a[0], a[1] - d, a[2]], [b[0], b[1] - d, b[2]], b, a).color(c, 0.55).quad([b[0], b[1] - d, b[2]], [a[0], a[1] - d, a[2]], a, b);
  }
  k.color(0xd8a531);
  ball(k, [0, 2.25, 0], [1.05, 0.42, 1.6], 10);
  k.color(0x34383c).box([0.16, 0.16, 3.4], [0, 0.6, 0]).box([1.8, 0.12, 0.14], [0, 0.45, 1.35]).box([1.8, 0.12, 0.14], [0, 0.45, -1.35]).box([0.1, 0.1, 1.8], [0, 0.5, 2.6]);
  return k;
}

function seeder(): Kit {
  const k = new Kit().color(0x3b3f43).box([6, 0.2, 0.2], [0, 0.72, 0]).box([0.16, 0.16, 2], [0, 0.6, 1]);
  for (const x of [-2.2, 2.2]) wheel(k, x, 0.35, 0.42, 0.2, 0xe4ddc8);
  for (let i = 0; i < 8; i++) {
    const x = -2.7 + i * 0.77;
    k.color(PAINT[1]).box([0.42, 0.55, 0.5], [x, 1.18, -0.3]).color(DARK).box([0.44, 0.07, 0.52], [x, 1.49, -0.3]).color(0x6a7176).box([0.09, 0.7, 0.4], [x, 0.6, -0.4]).bar([x - 0.03, 0.28, -0.55], [x + 0.03, 0.28, -0.55], 0.28, 0.28, 12);
  }
  return k;
}
function disk(): Kit {
  const k = new Kit().color(PAINT[2]).box([4.2, 0.12, 0.14], [0, 0.72, 0.8]).box([4.2, 0.12, 0.14], [0, 0.72, -0.9]).box([0.14, 0.12, 2.6], [0, 0.72, 0.4]);
  for (const x of [-1.9, 1.9]) k.box([0.12, 0.12, 1.8], [x, 0.72, 0]);
  for (const [z, lean] of [[0.8, 0.22], [-0.9, -0.22]] as const) for (let i = 0; i < 9; i++) {
    const x = -2.1 + i * 0.525, turn = x < 0 ? lean : -lean, dz = Math.abs(x) * lean * 0.8;
    k.color(0x55585b).add(new ConeGeometry(0.3, 0.05, 14), new Matrix4().makeRotationZ(Math.PI / 2).premultiply(new Matrix4().makeRotationY(turn)).setPosition(x, 0.3, z - dz));
  }
  return k;
}
function pickup(n: number): Kit {
  const k = new Kit(), c = [0x9aa9b4, 0x8c3626][n % 2]!;
  for (const s of [-1, 1]) for (const z of [-1.6, 1.65]) wheel(k, s * 0.82, z, 0.38, 0.26, 0xc9ccc8);
  k.color(c).box([1.86, 0.5, 5.1], [0, 0.78, 0]).box([1.8, 0.26, 1.5], [0, 1.12, 1.75]).box([1.74, 0.1, 1.7], [0, 1.76, 0.2]);
  k.color(GLASS).box([1.66, 0.62, 1.5], [0, 1.4, 0.2]).box([1.5, 0.5, 0.05], [0, 1.4, 1.05], [-0.5, 0, 0]).color(c);
  for (const x of [-0.84, 0.84]) k.box([0.08, 0.7, 0.1], [x, 1.4, 0.2]).box([0.1, 0.34, 2.1], [x * 1.05, 1.18, -1.55]);
  k.box([1.8, 0.34, 0.08], [0, 1.18, -2.55]).color(0x33363a).box([1.6, 0.04, 2], [0, 1.03, -1.55]).color(STRAW).box([0.5, 0.42, 1.1], [0.3, 1.24, -1.6]).box([0.5, 0.42, 1.1], [-0.32, 1.24, -1.45]);
  k.color(0xb4b9bd).box([1.9, 0.18, 0.12], [0, 0.58, 2.58]).box([1.9, 0.18, 0.12], [0, 0.58, -2.62]).color(DARK).box([1.1, 0.24, 0.04], [0, 0.92, 2.56]).color(0xfff6dc, 1.5);
  for (const x of [-0.72, 0.72]) k.box([0.28, 0.2, 0.04], [x, 0.92, 2.56]);
  return k.color(0xa42018);
}

function roundbale(): Kit {
  const k = new Kit(), r = 0.72;
  k.color(STRAW).bar([-0.62, r - 0.05, 0], [0.62, r - 0.05, 0], r, r, 20, true);
  for (let i = 0; i < 5; i++) k.color(STRAW, i % 2 ? 0.82 : 1.05).bar([-0.6 + i * 0.27, r - 0.05, 0], [-0.47 + i * 0.27, r - 0.05, 0], r + 0.012, r + 0.012, 20, true);
  // Rolled up like a rug: rings at each end.
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) k.color(STRAW, i % 2 ? 0.66 : 0.92).bar([s * 0.55, r - 0.05, 0], [s * (0.62 + i * 0.004), r - 0.05, 0], r * (1 - i / 6), r * (1 - i / 6), 20);
  return k;
}

export const WIRES: readonly P3[] = [[-0.95, 8.35, 0], [0.95, 8.35, 0], [0, 8.95, 0]];
function utility(n: number): Kit {
  const k = new Kit().color(0x6b5846).bar([0, -0.5, 0], [0, 8.9, 0], 0.15, 0.1, 8).box([2.2, 0.12, 0.1], [0, 8.2, 0.1]).color(0xa9c0b8);
  for (const [x, y, z] of WIRES) k.bar([x, y - 0.15, z], [x, y, z], 0.05, 0.04, 6);
  return n % 3 === 0 ? k.color(0x8f979c).bar([0.32, 6.7, 0], [0.32, 7.6, 0], 0.24, 0.24, 10) : k;
}
const mailbox = (): Kit => {
  const k = new Kit().color(WOOD).box([0.1, 1.2, 0.1], [0, 0.45, 0]).color(TIN).box([0.2, 0.16, 0.5], [0, 1.08, 0.05]);
  return k.bar([0, 1.16, -0.2], [0, 1.16, 0.3], 0.1, 0.1, 8).color(RED).box([0.02, 0.2, 0.06], [0.12, 1.26, -0.08]);
};
const trough = (): Kit => new Kit().color(TIN).bar([0, 0, 0], [0, 0.6, 0], 1.08, 1.1, 20, true).color(TIN, 0.6).bar([0, 0.6, 0], [0, 0.1, 0], 1.04, 1.04, 20, true).color(0x4d7486).bar([0, 0.4, 0], [0, 0.48, 0], 1.04, 1.04, 20);

function dock(): Kit {
  const k = new Kit(), { wide, long, high } = DOCK, n = 30;
  for (let i = 0; i < n; i++) k.color(0xa59072, 0.82 + 0.3 * noise2(i * 1.9, 0, 6)).box([wide, 0.07, long / n - 0.025], [0, high - 0.035, -long / 2 + (i + 0.5) * (long / n)]);
  for (const s of [-1, 1]) {
    k.color(0x7a6750).box([0.09, 0.16, long], [s * (wide / 2 - 0.1), high - 0.15, 0]);
    for (const z of [-4.2, -1.4, 1.4, 4.2]) k.bar([s * (wide / 2 + 0.02), -0.5, z], [s * (wide / 2 + 0.02), high + 0.24, z], 0.075, 0.07, 7);
  }
  return k;
}
function rowboat(): Kit {
  const k = new Kit(), rows = 7, at = (i: number, s: number, y: number): P3 => {
    const t = i / rows, w = 0.6 * Math.sin(Math.PI * (0.16 + 0.84 * (1 - t))) ** 0.6;
    return [s * w * (y > 0.3 ? 1 : 0.68), y + 0.2 * t * t, -1.5 + 3 * t];
  };
  for (let i = 0; i < rows; i++) for (const s of [-1, 1]) {
    const c = [at(i, s, 0.05), at(i + 1, s, 0.05), at(i + 1, s, 0.6), at(i, s, 0.6)] as const, low = [at(i, -1, 0.14), at(i, 1, 0.14), at(i + 1, 1, 0.14), at(i + 1, -1, 0.14)] as const;
    for (const [paint, flip] of [[0x3f7f78, s < 0], [0xb39a74, s > 0]] as const) k.color(paint).quad(...(flip ? c : [c[1], c[0], c[3], c[2]] as const));
    k.color(0x8f7a5a).quad(low[3], low[2], low[1], low[0]);
    k.color(WHITE).bar(at(i, s, 0.6), at(i + 1, s, 0.6), 0.035, 0.035, 4);
  }
  k.color(0x3f7f78).box([0.9, 0.56, 0.05], [0, 0.32, -1.5]).color(0xb39a74);
  for (const z of [-0.8, 0.35]) k.box([1.1, 0.05, 0.24], [0, 0.42, z]);
  return k.bar([-0.5, 0.62, -0.6], [0.42, 0.66, 1.1], 0.025, 0.025, 5).box([0.16, 0.03, 0.5], [0.48, 0.66, 1.25], [0, 0.45, 0]);
}

/** Reeds with their brown heads. */
export function cattail(): Kit {
  const k = new Kit(), next = seeded(61);
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4, r = 0.36 * Math.sqrt(i / 15), x = Math.cos(a) * r, z = Math.sin(a) * r, h = 1.1 + 0.9 * next(), lean = 0.28 * next(), tx = x + Math.cos(a) * lean, tz = z + Math.sin(a) * lean;
    for (const s of [1, -1]) k.color(i % 3 ? 0x5d7f38 : 0x7d9444).quad([x - 0.025 * s, -0.2, z], [x + 0.025 * s, -0.2, z], [tx, h, tz], [tx, h, tz]);
    if (i % 3 === 0) k.color(0x7f8a48).bar([x, 0, z], [x * 1.2, h + 0.3, z * 1.2], 0.01, 0.008, 3, true).color(0x5b3418).bar([x * 1.15, h - 0.02, z * 1.15], [x * 1.19, h + 0.2, z * 1.19], 0.033, 0.033, 6);
  }
  return k;
}
/** A bed of them along the house. */
export function sunflower(): Kit {
  const k = new Kit(), next = seeded(62);
  for (let i = 0; i < 26; i++) {
    const x = (i % 13) * 0.62 - 3.7 + 0.3 * next(), z = (i > 12 ? 0.7 : 0) + 0.3 * next(), h = 1.6 + 0.7 * next(), up = 0.3 + 0.3 * next(), turn = -0.3 + 0.6 * next();
    k.color(0x5f8436).bar([x, 0, z], [x, h, z], 0.025, 0.02, 4, true);
    for (let j = 0; j < 4; j++) k.color(0x4f7d30).box([0.34, 0.015, 0.2], [x + (j % 2 ? 0.17 : -0.17), 0.45 + j * 0.3, z], [0.3, j, j % 2 ? -0.35 : 0.35]);
    const m = new Matrix4().makeRotationY(turn).multiply(new Matrix4().makeRotationX(-up)).setPosition(x, h, z + 0.06), f = new Kit();
    for (let j = 0; j < 12; j++) f.color(j % 2 ? 0xf2b91e : 0xffd034).add(new ConeGeometry(0.055, 0.2, 3, 1), new Matrix4().makeRotationZ((j / 12) * 6.283).multiply(new Matrix4().makeTranslation(0, 0.2, 0)));
    f.color(0x4a2c12).add(new SphereGeometry(0.13, 8, 5), new Matrix4().makeScale(1, 1, 0.4));
    k.add(f.build(), m);
  }
  return k;
}

const PLAIN: Partial<Record<FarmKind, (variant: number) => Kit>> = {
  barn, farmhouse: house, church, shed, grainbin, silo, windmill, turbine, watertower, tractor, combine, wagon, seeder, disk, pickup, roundbale, utility, mailbox, trough, dock, rowboat, sunflower,
};
/** Whatever stands still; nothing for the rest. */
export const farmShape = (kind: string, variant: number): BufferGeometry | null => PLAIN[kind as FarmKind]?.(variant).build() ?? null;

// ---- Animals: smooth tubes through rings, with a number for each joint that moves ----

const NOTHING = 0, HEAD = 1, TAIL = 2, WING = 3;
/** Middle and size of a ring, all in the plane x = `at`. */
type Ring = readonly [y: number, z: number, wide: number, high: number];

class Body {
  private kit = new Kit();
  private c = new Color();

  /** `paint` gives each face its color by where it lies. */
  tube(rings: readonly Ring[], paint: number | ((x: number, y: number, z: number) => number), joint = NOTHING, at = 0, sides = 10): this {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], uv: number[] = [], index: number[] = [];
    const frame = rings.map((r, i) => {
      const a = rings[Math.max(0, i - 1)]!, b = rings[Math.min(rings.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return { r, up: [(b[1] - a[1]) / l, -(b[0] - a[0]) / l] as const, grows: (b[2] - a[2]) / l };
    });
    const spot = (i: number, k: number) => {
      const { r, up, grows } = frame[i]!, a = (k / sides) * Math.PI * 2, u = Math.cos(a), w = Math.sin(a);
      const n = new Vector3(u / Math.max(r[2], 0.01), (w * up[0]) / Math.max(r[3], 0.01), (w * up[1]) / Math.max(r[3], 0.01)).normalize();
      // Leaning over where the tube gets thinner.
      n.addScaledVector(new Vector3(0, -up[1], up[0]), -Math.max(-2, Math.min(2, grows))).normalize();
      return { p: new Vector3(at + u * r[2], r[0] + w * r[3] * up[0], r[1] + w * r[3] * up[1]), n };
    };
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < sides; k++) {
      const q = [spot(i, k), spot(i, k + 1), spot(i + 1, k + 1), spot(i + 1, k)], base = pos.length / 3;
      const m = q.reduce((s, v) => s.addScaledVector(v.p, 0.25), new Vector3());
      this.c.setHex(typeof paint === 'number' ? paint : paint(m.x, m.y, m.z));
      q.forEach((v, j) => {
        pos.push(v.p.x, v.p.y, v.p.z);
        nor.push(v.n.x, v.n.y, v.n.z);
        col.push(this.c.r, this.c.g, this.c.b);
        uv.push(joint, (i + (j > 1 ? 1 : 0)) / (rings.length - 1));
      });
      index.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
    const g = new BufferGeometry();
    for (const [name, list, n] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['uv', uv, 2]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(list), n));
    g.setIndex(index);
    this.kit.add(g);
    return this;
  }

  /** The same thing on both sides. */
  pair(x: number, rings: readonly Ring[], paint: Parameters<Body['tube']>[1], joint = NOTHING, sides = 6): this {
    return this.tube(rings, paint, joint, x, sides).tube(rings, paint, joint, -x, sides);
  }

  /** An ear, a wing: a flat leaf on both sides, `out` from x. */
  flaps(x: number, out: number, y: number, z: number, long: number, drop: number, hex: number, joint = HEAD): this {
    this.c.setHex(hex);
    for (const s of [-1, 1]) for (const f of [1, -1]) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array([s * x, y, z + long / 2, s * x, y, z - long / 2, s * (x + out), y - drop, z - long * 0.3]), 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array([0, f, 0, 0, f, 0, 0, f, 0]), 3));
      g.setAttribute('color', new BufferAttribute(new Float32Array([0, 1, 2].flatMap(() => [this.c.r, this.c.g, this.c.b])), 3));
      g.setAttribute('uv', new BufferAttribute(new Float32Array([joint, 0, joint, 0, joint, 1]), 2));
      g.setIndex(s * f > 0 ? [0, 1, 2] : [0, 2, 1]);
      this.kit.add(g);
    }
    return this;
  }

  build(): BufferGeometry { return this.kit.build(); }
}

const leg = (z: number, high: number, thick: number, foot = thick * 0.75): Ring[] =>
  [[high, z, thick * 1.5, thick * 1.9], [high * 0.55, z - 0.02, thick, thick * 1.1], [high * 0.12, z, thick * 0.8, thick * 0.8], [0, z + 0.02, foot, foot * 1.2]];

function cow(n: number): Body {
  const coat = (x: number, y: number, z: number) => (n % 2 ? 0x1f1c1b : y < 0.62 ? 0xe9e4da : noise2(z * 1.9 + 3 + (x > 0 ? 5 : 0), y * 2.1 + Math.abs(x), 12) > 0.5 ? 0x1d1b1c : 0xf0ece3);
  const legs = n % 2 ? 0x1f1c1b : 0xe6e0d5;
  return new Body()
    .tube([[1.08, -1.08, 0.02, 0.02], [1.08, -1.04, 0.24, 0.3], [1.06, -0.85, 0.34, 0.4], [1, -0.45, 0.4, 0.44], [0.97, 0, 0.42, 0.46], [1, 0.4, 0.38, 0.43], [1.06, 0.72, 0.29, 0.37], [1.12, 0.95, 0.16, 0.25], [1.14, 1.02, 0.02, 0.05]], coat, NOTHING, 0, 14)
    .pair(0.23, leg(-0.82, 0.8, 0.075), legs).pair(0.2, leg(0.66, 0.78, 0.07), legs)
    .tube([[1.12, 0.78, 0.15, 0.25], [1.26, 1.06, 0.12, 0.18], [1.38, 1.26, 0.11, 0.14]], coat, HEAD)
    .tube([[1.5, 1.2, 0.02, 0.02], [1.47, 1.24, 0.12, 0.12], [1.38, 1.38, 0.12, 0.13], [1.22, 1.58, 0.085, 0.1], [1.12, 1.7, 0.09, 0.09], [1.09, 1.74, 0.02, 0.02]], (_x, _y, z) => (z > 1.62 ? (n % 2 ? 0x35302e : 0xd9a79a) : coat(0.3, 1.4, z)), HEAD)
    .flaps(0.1, 0.2, 1.46, 1.27, 0.13, 0.05, n % 2 ? 0x1f1c1b : 0x2a2627)
    .tube([[1.3, -1.06, 0.025, 0.025], [0.95, -1.14, 0.02, 0.02], [0.62, -1.13, 0.018, 0.018], [0.56, -1.13, 0.05, 0.05], [0.4, -1.13, 0.01, 0.01]], legs, TAIL, 0, 5)
    .tube([[0.62, -0.62, 0.02, 0.02], [0.55, -0.55, 0.15, 0.1], [0.56, -0.35, 0.02, 0.02]], 0xdba89c, NOTHING, 0, 8);
}
function horse(n: number): Body {
  const coat = [0x7a4526, 0xb08a5c][n % 2]!, mane = [0x1f1713, 0xe6dcc6][n % 2]!;
  return new Body()
    .tube([[1.22, -0.98, 0.02, 0.02], [1.22, -0.92, 0.22, 0.26], [1.2, -0.6, 0.3, 0.34], [1.14, -0.1, 0.3, 0.33], [1.16, 0.4, 0.28, 0.34], [1.24, 0.7, 0.18, 0.28], [1.28, 0.82, 0.02, 0.04]], coat, NOTHING, 0, 14)
    .pair(0.17, leg(-0.75, 1.05, 0.065), (_x, y) => (y < 0.35 ? mane : coat)).pair(0.15, leg(0.55, 1.02, 0.06), (_x, y) => (y < 0.35 ? mane : coat))
    .tube([[1.28, 0.62, 0.15, 0.26], [1.55, 0.86, 0.1, 0.18], [1.84, 1.06, 0.085, 0.13]], coat, HEAD)
    .tube([[1.44, 0.6, 0.035, 0.07], [1.76, 0.82, 0.04, 0.09], [2.02, 1.02, 0.03, 0.05]], mane, HEAD, 0, 5)
    .tube([[1.98, 1.02, 0.02, 0.02], [1.95, 1.07, 0.1, 0.12], [1.8, 1.22, 0.09, 0.12], [1.6, 1.44, 0.06, 0.08], [1.52, 1.53, 0.055, 0.06], [1.5, 1.55, 0.01, 0.01]], coat, HEAD)
    .flaps(0.03, 0.05, 1.99, 1.03, 0.07, -0.16, coat)
    .tube([[1.38, -0.94, 0.05, 0.05], [1.2, -1.1, 0.08, 0.08], [0.8, -1.16, 0.08, 0.08], [0.45, -1.12, 0.02, 0.02]], mane, TAIL, 0, 6);
}
function pig(n: number): Body {
  const skin = [0xe3a99a, 0xd99c8e][n % 2]!;
  return new Body()
    .tube([[0.44, -0.6, 0.02, 0.02], [0.44, -0.56, 0.16, 0.17], [0.44, -0.3, 0.24, 0.25], [0.42, 0.05, 0.25, 0.26], [0.44, 0.35, 0.21, 0.22], [0.46, 0.5, 0.12, 0.14]], (_x, _y, z) => (n % 2 && z > 0.02 && z < 0.28 ? 0x3a302e : skin), NOTHING, 0, 12)
    .pair(0.13, leg(-0.38, 0.32, 0.045), skin).pair(0.12, leg(0.3, 0.32, 0.045), skin)
    .tube([[0.48, 0.36, 0.16, 0.17], [0.46, 0.55, 0.13, 0.13], [0.4, 0.7, 0.065, 0.06], [0.38, 0.78, 0.06, 0.055], [0.38, 0.785, 0.01, 0.01]], (_x, _y, z) => (z > 0.76 ? 0xc27d72 : skin), HEAD)
    .flaps(0.08, 0.1, 0.62, 0.53, 0.12, -0.03, skin)
    .tube([[0.52, -0.58, 0.014, 0.014], [0.6, -0.66, 0.012, 0.012], [0.53, -0.7, 0.01, 0.01], [0.56, -0.74, 0.004, 0.004]], skin, TAIL, 0, 4);
}
function sheep(): Body {
  const wool = (x: number, y: number, z: number) => (noise2(z * 9 + 20, (y + x) * 9, 4) > 0.5 ? 0xece6d8 : 0xdcd4c2), face = 0x2b2724;
  return new Body()
    .tube([[0.62, -0.52, 0.03, 0.03], [0.62, -0.48, 0.2, 0.2], [0.62, -0.25, 0.27, 0.27], [0.61, 0.1, 0.28, 0.27], [0.64, 0.36, 0.22, 0.23], [0.68, 0.48, 0.05, 0.06]], wool, NOTHING, 0, 12)
    .pair(0.13, leg(-0.3, 0.44, 0.032), face).pair(0.12, leg(0.28, 0.44, 0.032), face)
    .tube([[0.66, 0.34, 0.14, 0.18], [0.82, 0.5, 0.11, 0.12], [0.88, 0.55, 0.03, 0.03]], wool, HEAD)
    .tube([[0.92, 0.46, 0.02, 0.02], [0.9, 0.5, 0.075, 0.075], [0.82, 0.62, 0.065, 0.075], [0.72, 0.74, 0.04, 0.045], [0.71, 0.75, 0.01, 0.01]], face, HEAD).flaps(0.06, 0.12, 0.87, 0.5, 0.07, 0.04, face)
    .tube([[0.68, -0.48, 0.04, 0.04], [0.52, -0.55, 0.04, 0.04], [0.42, -0.54, 0.01, 0.01]], wool, TAIL, 0, 5);
}
function dog(): Body {
  const coat = (_x: number, y: number, z: number) => (y < 0.32 || z > 0.26 ? 0xefe8da : 0x26211f);
  return new Body()
    .tube([[0.44, -0.34, 0.02, 0.02], [0.44, -0.3, 0.09, 0.1], [0.43, -0.05, 0.1, 0.11], [0.42, 0.2, 0.12, 0.14], [0.46, 0.33, 0.07, 0.09]], coat)
    .pair(0.065, leg(-0.24, 0.36, 0.024), 0xefe8da).pair(0.065, leg(0.22, 0.36, 0.024), 0xefe8da)
    .tube([[0.46, 0.24, 0.08, 0.1], [0.62, 0.36, 0.055, 0.07]], 0xefe8da, HEAD)
    .tube([[0.72, 0.29, 0.02, 0.02], [0.7, 0.33, 0.07, 0.07], [0.67, 0.42, 0.06, 0.06], [0.63, 0.52, 0.03, 0.03], [0.62, 0.58, 0.026, 0.024], [0.62, 0.59, 0.01, 0.01]], (_x, _y, z) => (z > 0.57 ? 0x15110f : z > 0.45 ? 0xefe8da : 0x26211f), HEAD).flaps(0.04, 0.05, 0.76, 0.33, 0.06, 0.05, 0x26211f)
    .tube([[0.5, -0.3, 0.025, 0.025], [0.56, -0.44, 0.03, 0.03], [0.68, -0.52, 0.01, 0.01]], coat, TAIL, 0, 5);
}
function chicken(n: number): Body {
  const down = [0xf0eadd, 0x8a3f1e, 0x2f2a2b][n % 3]!;
  return new Body()
    .tube([[0.34, -0.2, 0.01, 0.03], [0.3, -0.14, 0.05, 0.07], [0.24, 0, 0.09, 0.1], [0.25, 0.09, 0.07, 0.08], [0.28, 0.15, 0.02, 0.03]], down, NOTHING, 0, 8)
    .pair(0.035, [[0.17, 0, 0.012, 0.012], [0.02, 0.01, 0.01, 0.01], [0, 0.04, 0.02, 0.03]], 0xd9a02c, NOTHING, 4)
    .tube([[0.27, 0.08, 0.055, 0.06], [0.38, 0.13, 0.035, 0.035], [0.43, 0.15, 0.036, 0.036], [0.45, 0.17, 0.01, 0.01]], down, HEAD, 0, 6)
    .tube([[0.42, 0.18, 0.013, 0.013], [0.41, 0.225, 0.002, 0.002]], 0xe0a02a, HEAD, 0, 4).tube([[0.44, 0.1, 0.008, 0.012], [0.485, 0.145, 0.009, 0.022], [0.45, 0.185, 0.008, 0.01]], 0xc8261c, HEAD, 0, 4)
    .tube([[0.3, -0.13, 0.03, 0.05], [0.43, -0.23, 0.02, 0.06], [0.46, -0.27, 0.004, 0.01]], down, TAIL, 0, 5);
}
/** Its water line is at the origin. */
function duck(n: number): Body {
  const drake = n % 2 === 0, side = drake ? 0xb9b3a6 : 0x8d6d48, head = drake ? 0x1f5a3a : 0x80623f;
  return new Body()
    .tube([[0.13, -0.3, 0.01, 0.01], [0.07, -0.2, 0.08, 0.06], [0.03, 0, 0.12, 0.1], [0.05, 0.15, 0.09, 0.09], [0.08, 0.22, 0.03, 0.04]], (_x, _y, z) => (z > 0.1 ? (drake ? 0x5d3520 : side) : z < -0.18 ? 0x2a2624 : side), NOTHING, 0, 8)
    .tube([[0.06, 0.15, 0.05, 0.06], [0.2, 0.2, 0.035, 0.035], [0.26, 0.22, 0.045, 0.045], [0.29, 0.25, 0.01, 0.01]], (_x, y) => (drake && y < 0.16 ? 0xf0ede4 : head), HEAD, 0, 7).tube([[0.25, 0.25, 0.022, 0.014], [0.235, 0.34, 0.022, 0.006]], 0xd8a23a, HEAD, 0, 5);
}
function finch(): Body {
  return new Body()
    .tube([[0, -0.07, 0.006, 0.006], [0, -0.03, 0.02, 0.02], [0, 0.02, 0.026, 0.026], [0.012, 0.055, 0.02, 0.02], [0.012, 0.085, 0.003, 0.003]], (_x, y, z) => (z > 0.05 && y > 0.018 ? 0x1c1a18 : 0xf5cf1f), NOTHING, 0, 6)
    .flaps(0.015, 0.12, 0.01, 0.01, 0.06, 0, 0x2a2622, WING).flaps(0, 0.02, 0, -0.08, 0.08, 0, 0x2a2622, NOTHING);
}

/** How each lives: where neck and tail turn (up, ahead), how far down the head goes, rad, how fast it all is, and whether it swims or flies in rounds. */
export interface Habits { looks: number; build(n: number): BufferGeometry; neck: readonly [number, number]; tail: readonly [number, number]; graze: number; pace: number; round?: readonly [radius: number, rate: number, high: number] }
export const ANIMALS: Record<Animal, Habits> = {
  cow: { looks: 2, build: (n) => cow(n).build(), neck: [1.1, 0.85], tail: [1.3, -1.05], graze: 1.05, pace: 0.16 },
  horse: { looks: 2, build: (n) => horse(n).build(), neck: [1.26, 0.66], tail: [1.36, -0.94], graze: 1.5, pace: 0.14 },
  pig: { looks: 2, build: (n) => pig(n).build(), neck: [0.46, 0.4], tail: [0.52, -0.58], graze: 0.55, pace: 0.35 },
  sheep: { looks: 1, build: () => sheep().build(), neck: [0.66, 0.36], tail: [0.66, -0.48], graze: 1.15, pace: 0.2 },
  dog: { looks: 1, build: () => dog().build(), neck: [0.48, 0.26], tail: [0.5, -0.3], graze: 0.25, pace: 0.5 },
  chicken: { looks: 3, build: (n) => chicken(n).build(), neck: [0.25, 0.09], tail: [0.3, -0.13], graze: 1.5, pace: 0.8 },
  duck: { looks: 2, build: (n) => duck(n).build(), neck: [0.07, 0.16], tail: [0, 0], graze: 0.35, pace: 0.3, round: [2.6, 0.11, 0] },
  finch: { looks: 1, build: () => finch().build(), neck: [0, 0], tail: [0, 0], graze: 0, pace: 1, round: [5.5, 0.95, 1.7] },
};
