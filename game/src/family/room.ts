/**
 * The farmhouse room of the house game: furniture where house.ts says, messes that come and go, and what tells the
 * players something (rings, shaking furniture, stars). Everything is unlit with the light baked in. A hidden baby is
 * never given away to the grown-up: not by a ring, a shadow or furniture one can see through.
 */
import {
  BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Quaternion, SphereGeometry, Vector3,
} from 'three';
import { Kit, type P3 } from '../render/kit.ts';
import { bake } from './bake.ts';
import {
  BABY_DOES, DURATION, HALF, HIDES, hiddenUnder, inSight, MESS_LIST, MESSES, PIECES, REACH, RUSH_AT,
  type FamilyState, type Mess, type Parent, type Piece, type PieceName, type Role, type Spot,
} from './house.ts';
import { BabyFigure, ParentFigure } from './people.ts';

type Hide = (typeof HIDES)[number];

const WALL = 4;
/** The hole in the wall +z. It is tall, so that a camera up high still sees the track through it and not only grass. */
export const WINDOW = { half: 1.75, sill: 1, top: 3.5 } as const;
const CLOCK: P3 = [-3.15, 2.75, HALF.z - 0.06];
const LAMP = { x: -4.26, z: 3.26 } as const;
const WOOD = 0x9a6536, DARK = 0x7a5130, OUTSIDE = 0x46322a;

// ---- Small helpers for building ----

function ball(k: Kit, at: P3, r: P3 | number, w = 8, h = 6): void {
  const s: P3 = typeof r === 'number' ? [r, r, r] : r;
  k.add(new SphereGeometry(1, w, h), new Matrix4().makeScale(...s).setPosition(...at));
}

/** A flat blot with an uneven edge, face up; `m` may stand it against a wall. */
function blot(k: Kit, r: number, seed: number, m: Matrix4, uneven = 0.28): void {
  const n = 18, p = [0, 0, 0], index: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, s = r * (1 + uneven * (Math.sin(a * 3 + seed) * 0.5 + Math.sin(a * 5 + seed * 2.7) * 0.5));
    p.push(Math.sin(a) * s, 0, Math.cos(a) * s);
    index.push(0, i + 1, ((i + 1) % n) + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(p.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
  g.setIndex(index);
  k.add(g, m);
}
const onFloor = (x: number, y: number, z: number): Matrix4 => new Matrix4().makeTranslation(x, y, z);
/** Against the wall with the window, seen from the room. */
const onWall = (x: number, y: number, z: number): Matrix4 => new Matrix4().makeRotationX(-Math.PI / 2).setPosition(x, y, z);

/** A piece made by itself and put down turned. */
function put(k: Kit, make: (k: Kit) => void, at: P3, turn: P3 = [0, 0, 0], size = 1): void {
  const own = new Kit();
  make(own);
  const m = new Matrix4().makeRotationY(turn[1]).multiply(new Matrix4().makeRotationX(turn[0])).multiply(new Matrix4().makeRotationZ(turn[2]));
  k.add(own.build(), m.scale(new Vector3(size, size, size)).setPosition(...at));
}

// ---- Light and shade on the floor ----

const ease = (v: number): number => { const c = Math.max(0, Math.min(1, v)); return c * c * (3 - 2 * c); };

/** How light the floor is: dark under and round the furniture, sun from the window. Always the same, whoever sits there. */
function shade(x: number, z: number): number {
  let light = 1;
  for (const name of Object.keys(PIECES) as PieceName[]) {
    const p: Piece = PIECES[name];
    const dx = Math.abs(x - p.x) - p.w / 2, dz = Math.abs(z - p.z) - p.d / 2;
    const out = Math.hypot(Math.max(0, dx), Math.max(0, dz)), deep = Math.min(0.3, Math.max(0, -Math.max(dx, dz)));
    light *= 1 - 0.36 * ease(1 - out / 0.3) - (p.hide ? 0.85 * deep : 0);
  }
  light *= 1 - 0.22 * ease(1 - (HALF.x - Math.abs(x)) / 0.55);
  light *= 1 - 0.18 * ease(1 - (HALF.z - z) / 0.45);
  // The sun falls in at a slant.
  const sx = Math.abs(x - 0.25 * (HALF.z - z)), sun = ease((1.75 - sx) / 0.3) * ease((z - 0.9) / 0.3) * ease((3.1 - z) / 0.3);
  return light * (1 + 0.3 * sun);
}

/** What lies on the floor is in the same shade as the floor. */
function grounded(g: BufferGeometry): BufferGeometry {
  const p = g.getAttribute('position'), c = g.getAttribute('color');
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0.06 || p.getY(i) < -0.01) continue;
    const s = shade(p.getX(i), p.getZ(i));
    c.setXYZ(i, c.getX(i) * s, c.getY(i) * s, c.getZ(i) * s);
  }
  return g;
}

/** A flat floor panel in small squares, so that it can take the shade. */
function panel(k: Kit, x0: number, x1: number, z0: number, z1: number, y: number, nx: number, nz: number): void {
  const p: number[] = [], index: number[] = [], w = nx + 1;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) p.push(x0 + ((x1 - x0) * i) / nx, y, z0 + ((z1 - z0) * j) / nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * w + i;
    index.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(p.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
  g.setIndex(index);
  k.add(g);
}

/** One ring of a braided oval rug. */
function braid(k: Kit, x: number, z: number, rx0: number, rz0: number, rx1: number, rz1: number, y: number): void {
  const n = 48, p: number[] = [], index: number[] = [];
  for (let i = 0; i < n; i++) {
    const s = Math.sin((i / n) * Math.PI * 2), c = Math.cos((i / n) * Math.PI * 2), a = i * 2, b = ((i + 1) % n) * 2;
    p.push(x + s * rx0, y, z + c * rz0, x + s * rx1, y, z + c * rz1);
    index.push(a, a + 1, b + 1, a, b + 1, b);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(p.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
  g.setIndex(index);
  k.add(g);
}

// ---- The room itself ----

function buildShell(k: Kit): void {
  const { x: X, z: Z } = HALF;
  // Floor: planks of honey oak.
  const planks = 24, w = (X * 2) / planks;
  for (let i = 0; i < planks; i++) {
    const x = -X + i * w;
    k.color([0xc5915b, 0xb98550, 0xcb9862, 0xb48049, 0xc08c55][(i * 7) % 5]!);
    panel(k, x + 0.004, x + w - 0.004, -Z, Z, 0, 3, 56);
    // Joints between boards.
    k.color(0x8a5f37).box([w, 0.002, 0.012], [x + w / 2, 0.0015, -Z + 1 + ((i * 2.37) % 5)]);
  }
  k.color(0x6d4629).box([X * 2, 0.02, Z * 2], [0, -0.02, 0]);

  // Braided rug round the table.
  const braids = [0xa4493c, 0xecd9b4, 0x5f8a80, 0xecd9b4, 0xd99a4a, 0xa4493c, 0xecd9b4, 0x5f8a80];
  braids.forEach((hex, i) => {
    const o = 1 - i * 0.1, n = i === braids.length - 1 ? 0 : 1 - (i + 1) * 0.1;
    k.color(hex);
    braid(k, 0, 0.3, 1.95 * n, 1.4 * n, 1.95 * o, 1.4 * o, 0.008);
  });

  // Walls with broad stripes of paper over white boards. The camera looks in over the front wall, which is left out.
  const paper = [0xf6e7c4, 0xefdcb2] as const, board = 0xe9dcc2, skirt = 0.95;
  const back = Z + 0.06, sides = 8;
  for (const s of [-1, 1] as const) {
    const step = (X - WINDOW.half) / sides;
    for (let i = 0; i < sides; i++)
      k.color(paper[i % 2]!).box([step, WALL - skirt, 0.12], [s * (WINDOW.half + (i + 0.5) * step), (WALL + skirt) / 2, back]);
    for (let i = 0; i < 20; i++)
      k.color(paper[i % 2]!).box([0.12, WALL - skirt, 0.35], [s * (X + 0.06), (WALL + skirt) / 2, Z - 0.175 - i * 0.35]);
    k.color(board).box([0.12, skirt, Z * 2], [s * (X + 0.06), skirt / 2, 0]);
    k.color(DARK).box([0.04, 0.12, Z * 2], [s * (X - 0.02), 0.06, 0]).box([0.05, 0.06, Z * 2], [s * (X - 0.015), skirt, 0]);
    for (let z = -Z + 0.35; z < Z; z += 0.35) k.color(0xd3c3a4).box([0.006, skirt - 0.18, 0.012], [s * (X - 0.003), skirt / 2 + 0.04, z]);
  }
  k.color(board).box([X * 2, WINDOW.sill, 0.12], [0, WINDOW.sill / 2, back]);
  k.color(paper[0]).box([WINDOW.half * 2, WALL - WINDOW.top, 0.12], [0, (WALL + WINDOW.top) / 2, back]);
  k.color(DARK).box([X * 2, 0.12, 0.04], [0, 0.06, Z - 0.02]);
  for (const s of [-1, 1]) k.box([X - WINDOW.half, 0.06, 0.05], [s * (X + WINDOW.half) / 2, skirt, Z - 0.015]);
  for (let x = -X + 0.35; x < X; x += 0.35) k.color(0xd3c3a4).box([0.012, skirt - 0.18, 0.006], [x, skirt / 2 + 0.04, Z - 0.003]);
  // A picture rail, and darkness above the walls and before the floor, in place of house and sky.
  k.color(DARK).box([X * 2, 0.1, 0.08], [0, WALL - 0.02, Z - 0.02]);
  for (const s of [-1, 1]) k.box([0.08, 0.1, Z * 2], [s * (X - 0.02), WALL - 0.02, 0]);
  k.color(OUTSIDE).box([X * 2 + 0.6, 6, 0.3], [0, WALL + 3, Z + 0.15]);
  for (const s of [-1, 1]) k.box([0.3, 6, 13], [s * (X + 0.15), WALL + 3, Z - 6.5]).box([0.3, WALL, 6], [s * (X + 0.15), WALL / 2, -Z - 3]);
  k.box([X * 2 + 0.6, 0.04, 6], [0, -0.06, -Z - 3]);
  k.color(DARK).box([X * 2, 0.05, 0.09], [0, -0.02, -Z - 0.045]);
}

function buildWindow(k: Kit): void {
  const { half, sill, top } = WINDOW, z = HALF.z, mid = (sill + top) / 2, tall = top - sill;
  k.color(0xf7f0e0)
    .box([half * 2 + 0.3, 0.07, 0.26], [0, sill - 0.035, z - 0.01])
    .box([half * 2 + 0.3, 0.1, 0.18], [0, top + 0.05, z])
    .box([0.1, tall, 0.18], [-(half + 0.05), mid, z])
    .box([0.1, tall, 0.18], [half + 0.05, mid, z]);
  k.color(0x4a382c).bar([-half - 0.62, top + 0.2, z - 0.12], [half + 0.62, top + 0.2, z - 0.12], 0.025, 0.025, 6);
  for (const s of [-1, 1] as const) {
    ball(k, [s * (half + 0.64), top + 0.2, z - 0.12], 0.05, 6, 4);
    for (let i = 0; i < 4; i++) {
      const x = s * (half + 0.06 + i * 0.13);
      // Gathered at the middle.
      const tie = s * (half + 0.16 + i * 0.07);
      k.color(i % 2 ? 0xf6e5c8 : 0xc94f41).bar([x, top + 0.2, z - 0.12], [tie, 1.75, z - 0.12], 0.075, 0.05, 6).bar([tie, 1.75, z - 0.12], [x, 0.8, z - 0.12], 0.05, 0.08, 6);
    }
    k.color(0xe2b24a).box([0.36, 0.07, 0.16], [s * (half + 0.27), 1.75, z - 0.13]);
  }
  // A string of flags over it.
  const flags = [0xe4574c, 0xf2c14e, 0x5aa9a0, 0xef8d4b, 0x7c9fd6];
  for (let i = 0; i < 12; i++) {
    const x = -2.2 + i * 0.4, y = WALL - 0.12 - 0.11 * Math.cos(((x / 2.2) * Math.PI) / 2);
    k.color(flags[i % 5]!).quad([x + 0.13, y, z - 0.16], [x - 0.13, y, z - 0.16], [x, y - 0.24, z - 0.16], [x, y - 0.24, z - 0.16]);
  }
}

/** Pictures in frames; they face -z and are turned onto the side walls. */
function picture(k: Kit, at: P3, turn: number, sky: number, field: number, draw: (k: Kit) => void): void {
  put(k, (p) => {
    p.color(0x6f4728).box([0.66, 0.52, 0.04], [0, 0, 0]);
    p.color(0xf8f1df).box([0.58, 0.44, 0.012], [0, 0, -0.02]);
    p.color(sky).box([0.5, 0.22, 0.014], [0, 0.07, -0.024]);
    p.color(field).box([0.5, 0.15, 0.014], [0, -0.11, -0.024]);
    draw(p);
  }, at, [0, turn, 0], 1.6);
}
const tractor = (k: Kit): void => {
  k.color(0x2f8a3c).box([0.2, 0.1, 0.018], [-0.02, -0.04, -0.03]).box([0.1, 0.1, 0.018], [0.06, 0.05, -0.03]);
  k.color(0x25272b).bar([0.07, -0.08, -0.026], [0.07, -0.08, -0.044], 0.075, 0.075, 10).bar([-0.11, -0.11, -0.026], [-0.11, -0.11, -0.044], 0.042, 0.042, 8);
  k.color(0xf4cf4e).bar([0.07, -0.08, -0.034], [0.07, -0.08, -0.048], 0.036, 0.036, 8);
};
const dirtbike = (k: Kit): void => {
  k.color(0x25272b).bar([-0.11, -0.07, -0.026], [-0.11, -0.07, -0.044], 0.055, 0.055, 10).bar([0.12, -0.02, -0.026], [0.12, -0.02, -0.044], 0.055, 0.055, 10);
  k.color(0xd83b36).box([0.22, 0.06, 0.018], [0, 0.01, -0.034], [0, 0, 0.24]);
  k.color(0xf6f3ea).box([0.07, 0.06, 0.018], [0.08, 0.07, -0.036], [0, 0, 0.24]);
};

function buildCounter(k: Kit): void {
  const { x, z, w, d } = PIECES.counter, front = x - w / 2;
  k.color(0x7fa39a).box([w - 0.06, 0.8, d], [x + 0.03, 0.5, z]);
  k.color(0x54504a).box([w - 0.12, 0.1, d], [x + 0.06, 0.05, z]);
  k.color(0xc08a50).box([w + 0.02, 0.06, d + 0.04], [x, 0.93, z]);
  // Doors and drawers towards the room and the camera.
  for (const dz of [-0.82, 0.78]) {
    k.color(0x93b6ac).box([0.02, 0.44, 0.44], [front + 0.02, 0.4, z + dz]).box([0.02, 0.16, 0.44], [front + 0.02, 0.76, z + dz]);
    k.color(0xe9c46a).bar([front, 0.76, z + dz], [front - 0.02, 0.76, z + dz], 0.022, 0.022, 6).bar([front, 0.5, z + dz + 0.14], [front - 0.02, 0.5, z + dz + 0.14], 0.022, 0.022, 6);
  }
  k.color(0x93b6ac).box([w - 0.2, 0.62, 0.02], [x + 0.03, 0.5, z - d / 2 - 0.005]);
  // The stove, with a kettle on it.
  const s = z - 0.05;
  k.color(0x3a3e46).box([w, 0.92, 0.8], [x - 0.012, 0.47, s]);
  k.color(0x1d2026).box([0.02, 0.36, 0.56], [front - 0.02, 0.4, s]);
  k.color(0xf0a04a).box([0.022, 0.16, 0.4], [front - 0.022, 0.38, s]);
  k.color(0xd5d9de).box([0.04, 0.035, 0.56], [front - 0.045, 0.66, s]);
  k.color(0x2b2e36).box([w - 0.06, 0.03, 0.78], [x, 0.965, s]);
  for (const bx of [-0.22, 0.22]) for (const bz of [-0.19, 0.19])
    k.color(0x14161a).bar([x + bx, 0.98, s + bz], [x + bx, 0.992, s + bz], 0.14, 0.14, 12).color(0x8a3a2c).bar([x + bx, 0.99, s + bz], [x + bx, 0.996, s + bz], 0.08, 0.08, 10);
  const kx = x - 0.22, kz = s - 0.19;
  k.color(0xdd3f37);
  ball(k, [kx, 1.11, kz], [0.15, 0.125, 0.15], 12, 8);
  k.bar([kx - 0.1, 1.11, kz], [kx - 0.24, 1.21, kz], 0.032, 0.018, 6);
  k.color(0x23252b).bar([kx, 1.22, kz], [kx, 1.27, kz], 0.04, 0.03, 6)
    .bar([kx, 1.18, kz - 0.11], [kx, 1.35, kz - 0.06], 0.016, 0.016, 5).bar([kx, 1.35, kz - 0.06], [kx, 1.35, kz + 0.06], 0.016, 0.016, 5).bar([kx, 1.35, kz + 0.06], [kx, 1.18, kz + 0.11], 0.016, 0.016, 5);
  // A sink side: bread on a board, a jar of cookies.
  k.color(0xe2c08a).box([0.5, 0.03, 0.34], [x, 0.975, z - 0.78]);
  k.color(0xb8732f);
  ball(k, [x, 1.05, z - 0.78], [0.2, 0.09, 0.11], 10, 6);
  k.color(0x9fd0dc).bar([x + 0.1, 0.96, z + 0.72], [x + 0.1, 1.2, z + 0.72], 0.11, 0.11, 10).color(0xc77b3a).bar([x + 0.1, 0.965, z + 0.72], [x + 0.1, 1.1, z + 0.72], 0.113, 0.113, 10).color(0xdd3f37).bar([x + 0.1, 1.2, z + 0.72], [x + 0.1, 1.24, z + 0.72], 0.12, 0.1, 10);
  // Jars on a shelf.
  k.color(WOOD).box([0.26, 0.05, 1.7], [HALF.x - 0.13, 1.9, z]);
  for (const [i, hex] of [0xe7c258, 0x6fa86d, 0xd95f48, 0xf1e6cf, 0x7c9fd6].entries())
    k.color(hex).bar([HALF.x - 0.14, 1.925, z - 0.66 + i * 0.33], [HALF.x - 0.14, 2.12 + (i % 2) * 0.08, z - 0.66 + i * 0.33], 0.085, 0.085, 8)
      .color(DARK).bar([HALF.x - 0.14, 2.12 + (i % 2) * 0.08, z - 0.66 + i * 0.33], [HALF.x - 0.14, 2.16 + (i % 2) * 0.08, z - 0.66 + i * 0.33], 0.07, 0.07, 8);
}

export const SEAT = 0.62;
function buildHighchair(k: Kit): void {
  const { x, z } = PIECES.highchair;
  k.color(0xf4ead4);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) k.bar([x + sx * 0.28, 0, z + sz * 0.28], [x + sx * 0.18, SEAT, z + sz * 0.17], 0.028, 0.025, 6);
    k.box([0.04, 0.18, 0.36], [x + sx * 0.2, SEAT + 0.1, z]);
  }
  k.box([0.46, 0.035, 0.14], [x, 0.3, z - 0.22]).box([0.42, 0.05, 0.4], [x, SEAT - 0.03, z]).box([0.42, 0.46, 0.05], [x, SEAT + 0.22, z + 0.2]);
  k.color(0xef7d57).box([0.35, 0.03, 0.33], [x, SEAT - 0.005, z]).box([0.34, 0.34, 0.03], [x, SEAT + 0.22, z + 0.17]);
  k.color(0x59a7c9).box([0.56, 0.035, 0.26], [x, SEAT + 0.18, z - 0.27]);
  k.color(0xf7f2e8).bar([x + 0.13, SEAT + 0.2, z - 0.28], [x + 0.13, SEAT + 0.25, z - 0.28], 0.055, 0.075, 10);
  k.color(0xf0a132).bar([x + 0.13, SEAT + 0.24, z - 0.28], [x + 0.13, SEAT + 0.252, z - 0.28], 0.064, 0.064, 10);
}

function buildToybox(k: Kit): void {
  const { x, z, w, d } = PIECES.toybox, h = 0.42;
  k.color(0x4f93c4);
  for (const s of [-1, 1]) k.box([w, h, 0.05], [x, h / 2, z + s * (d / 2 - 0.025)]).box([0.05, h, d], [x + s * (w / 2 - 0.025), h / 2, z]);
  k.color(0xf2c14e).box([w + 0.03, 0.04, 0.07], [x, h, z - d / 2 + 0.025]).box([w + 0.03, 0.04, 0.07], [x, h, z + d / 2 - 0.025]);
  for (const s of [-1, 1]) k.box([0.07, 0.04, d], [x + s * (w / 2 - 0.025), h, z]);
  k.color(0x2f5f86).box([w - 0.1, 0.02, d - 0.1], [x, 0.12, z]);
  // A star on the side.
  const badge = starShape();
  // It is white by itself; here it takes the paint.
  badge.deleteAttribute('color');
  k.color(0xf2c14e).add(badge, new Matrix4().makeScale(0.11, 0.11, 1).setPosition(x, h / 2 - 0.01, z - d / 2 - 0.006));
}

function buildStatic(): BufferGeometry {
  const k = new Kit();
  buildShell(k);
  buildWindow(k);
  buildCounter(k);
  buildHighchair(k);
  buildToybox(k);
  picture(k, [3.25, 2.55, HALF.z - 0.03], 0, 0xa9d6f2, 0x88b959, tractor);
  picture(k, [-HALF.x + 0.03, 2.3, 0.1], -Math.PI / 2, 0xf7c98a, 0xb07c4b, dirtbike);
  picture(k, [HALF.x - 0.03, 2.3, -0.8], Math.PI / 2, 0xb8e0e8, 0xc59a5e, dirtbike);
  // The lamp in the corner; the shade glows, so it takes no shade itself.
  const { x: lx, z: lz } = LAMP;
  k.color(0x6b472b).bar([lx, 0, lz], [lx, 0.05, lz], 0.2, 0.18, 12).bar([lx, 0.05, lz], [lx, 1.9, lz], 0.03, 0.022, 8);
  k.color(0xffedb8, 1.45).bar([lx, 1.8, lz], [lx, 2.2, lz], 0.22, 0.14, 12);
  // Clock: the last quarter is bedtime.
  const [cx, cy, cz] = CLOCK;
  k.color(0x6d4526).bar([cx, cy, cz + 0.05], [cx, cy, cz - 0.03], 0.46, 0.46, 24);
  k.color(0xfdf9ee, 1.08).bar([cx, cy, cz - 0.03], [cx, cy, cz - 0.04], 0.4, 0.4, 24);
  const part = RUSH_AT / DURATION;
  for (let i = 0; i < 6; i++) {
    const a = Math.PI * 2 * (1 - part + (part * i) / 6), b = a + (Math.PI * 2 * part) / 6, r = 0.37, f = cz - 0.046;
    k.color(0xf3b0a4).quad([cx, cy, f], [cx - Math.sin(b) * r, cy + Math.cos(b) * r, f], [cx - Math.sin(a) * r, cy + Math.cos(a) * r, f], [cx, cy, f]);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, big = i % 3 === 0;
    k.color(0x3a2a1e).box([big ? 0.035 : 0.018, big ? 0.08 : 0.045, 0.01], [cx - Math.sin(a) * 0.33, cy + Math.cos(a) * 0.33, cz - 0.05], [0, 0, a]);
  }
  return grounded(bake(k.build(), true));
}

// ---- Furniture to hide under, each round its own center: it shakes, and turns see-through for the baby ----

/** Height of the underside, m, and what is above it. */
const HIDE: Record<Hide, { top: number; make: (k: Kit, p: Piece) => void }> = {
  table: {
    top: 0.95,
    make(k, { w, d }) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.color(0xf3ead6).box([0.1, 0.7, 0.1], [sx * (w / 2 - 0.08), 0.35, sz * (d / 2 - 0.08)]);
      k.color(0xe6d8ba).box([w - 0.16, 0.08, d - 0.16], [0, 0.66, 0]);
      for (let i = 0; i < 5; i++) k.color(i % 2 ? 0xa86a38 : 0xb5763f).box([w, 0.06, d / 5 - 0.006], [0, 0.73, (i - 2) * (d / 5)]);
      // Breakfast is still out.
      k.color(0xe9eef0).bar([0, 0.76, 0], [0, 0.85, 0], 0.13, 0.22, 14);
      k.color(0xe4473c);
      ball(k, [-0.07, 0.89, 0.03], 0.085);
      ball(k, [0.05, 0.89, 0.08], 0.08);
      k.color(0x8fbf4a);
      ball(k, [0.05, 0.9, -0.07], 0.085);
      k.color(0xf6c945).bar([-0.15, 0.9, -0.08], [-0.02, 0.96, -0.1], 0.03, 0.025, 6);
      for (const [x, z, c] of [[-0.68, -0.2, 0x59a7c9], [0.66, 0.18, 0xef7d57]] as const) {
        k.color(0xfaf6ec).bar([x, 0.76, z], [x, 0.778, z], 0.17, 0.19, 16).color(c).bar([x, 0.778, z], [x, 0.784, z], 0.12, 0.12, 14);
        k.color(c).bar([x + 0.3, 0.76, z + 0.12], [x + 0.3, 0.87, z + 0.12], 0.055, 0.06, 10).color(0x6b4026).bar([x + 0.3, 0.865, z + 0.12], [x + 0.3, 0.874, z + 0.12], 0.048, 0.048, 10);
      }
    },
  },
  sofa: {
    top: 1.2,
    make(k, { w, d }) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.color(0x6d482a).bar([sx * (w / 2 - 0.09), 0, sz * (d / 2 - 0.1)], [sx * (w / 2 - 0.1), 0.5, sz * (d / 2 - 0.12)], 0.035, 0.05, 8);
      k.color(0x3f7f88).box([w, 0.16, d], [0, 0.56, 0]).box([0.26, 0.6, d], [w / 2 - 0.13, 0.9, 0]);
      for (const s of [-1, 1]) {
        k.color(0x3f7f88).box([w, 0.34, 0.2], [0, 0.76, s * (d / 2 - 0.1)]).bar([-w / 2, 0.93, s * (d / 2 - 0.1)], [w / 2, 0.93, s * (d / 2 - 0.1)], 0.115, 0.115, 10);
        k.color(0x56a0a6).box([w - 0.3, 0.14, d / 2 - 0.22], [-0.13, 0.71, s * (d / 4 - 0.1)]).box([0.1, 0.42, d / 2 - 0.24], [w / 2 - 0.28, 0.98, s * (d / 4 - 0.1)], [0, 0, -0.12]);
      }
      k.color(0xf2b84b).box([0.13, 0.34, 0.36], [0.1, 0.93, -0.66], [0, 0.35, -0.3]);
      k.color(0xe4574c).box([0.13, 0.32, 0.34], [0.1, 0.92, 0.68], [0, -0.3, -0.3]);
      // A crocheted blanket over the back.
      for (let i = 0; i < 6; i++) k.color([0xf7ead0, 0xe98b5b, 0xf2c14e][i % 3]!).box([0.3, 0.02, 0.1], [w / 2 - 0.13, 1.212, -0.1 + i * 0.1]).box([0.02, 0.3, 0.1], [w / 2 - 0.285, 1.07, -0.1 + i * 0.1]);
    },
  },
  crib: {
    top: 1.2,
    make(k, { w, d }) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        k.color(0xfaf4e6).box([0.07, 1.16, 0.07], [sx * (w / 2 - 0.035), 0.58, sz * (d / 2 - 0.035)]).color(0xf2c14e);
        ball(k, [sx * (w / 2 - 0.035), 1.2, sz * (d / 2 - 0.035)], 0.055);
      }
      k.color(0xfaf4e6).box([w, 0.07, d], [0, 0.535, 0]);
      for (const s of [-1, 1]) {
        k.box([w, 0.05, 0.05], [0, 1.08, s * (d / 2 - 0.035)]).box([0.05, 0.05, d], [s * (w / 2 - 0.035), 1.08, 0]);
        for (let i = -5; i <= 5; i++) k.box([0.03, 0.5, 0.03], [i * 0.115, 0.82, s * (d / 2 - 0.035)]);
        for (let i = -3; i <= 3; i++) k.box([0.03, 0.5, 0.03], [s * (w / 2 - 0.035), 0.82, i * 0.11]);
      }
      k.color(0xfdfaf2).box([w - 0.12, 0.1, d - 0.12], [0, 0.62, 0]);
      for (let i = 0; i < 6; i++) k.color(i % 2 ? 0x8fc3e6 : 0xf6d66f).box([0.13, 0.05, d - 0.14], [-0.5 + i * 0.13, 0.69, 0]);
      k.color(0xf49a9a).box([0.26, 0.09, 0.5], [0.46, 0.7, 0]);
    },
  },
  bench: {
    top: 1,
    make(k, { w, d }) {
      for (const sz of [-1, 1]) {
        for (const sx of [-1, 1]) k.color(0x8a5a30).box([0.09, 0.5, 0.09], [sx * (w / 2 - 0.07), 0.25, sz * (d / 2 - 0.1)]);
        k.box([0.07, 0.5, 0.09], [-w / 2 + 0.05, 0.8, sz * (d / 2 - 0.1)]);
      }
      for (let i = 0; i < 4; i++) k.color(i % 2 ? 0xb4783f : 0xa56c37).box([w / 4 - 0.01, 0.06, d], [-w / 2 + (i + 0.5) * (w / 4), 0.53, 0]);
      k.color(0xa56c37).box([0.05, 0.12, d], [-w / 2 + 0.05, 0.98, 0]).box([0.05, 0.1, d - 0.1], [-w / 2 + 0.05, 0.78, 0]);
      for (let i = 0; i < 9; i++) k.color(i % 2 ? 0xf7ead0 : 0xd6584a).box([w - 0.24, 0.09, 0.17], [0.05, 0.605, (i - 4) * 0.17]);
    },
  },
};

// ---- What the baby can get into: how it is when tidy, and what becomes of it ----

function teddy(k: Kit): void {
  k.color(0xb07a45);
  ball(k, [0, 0.13, 0], [0.11, 0.13, 0.1]);
  ball(k, [0, 0.32, 0], 0.1);
  for (const s of [-1, 1]) {
    ball(k, [s * 0.075, 0.405, 0], 0.038, 6, 5);
    ball(k, [s * 0.13, 0.18, -0.04], [0.045, 0.04, 0.09], 6, 5);
    ball(k, [s * 0.08, 0.04, -0.12], [0.05, 0.045, 0.1], 6, 5);
  }
  k.color(0xecca96);
  ball(k, [0, 0.295, -0.085], [0.05, 0.04, 0.035], 6, 5);
  ball(k, [0, 0.13, -0.07], [0.07, 0.08, 0.045], 6, 5);
  k.color(0x2a1a12);
  for (const s of [-1, 1]) ball(k, [s * 0.038, 0.345, -0.09], 0.014, 5, 4);
  ball(k, [0, 0.31, -0.118], 0.014, 5, 4);
  k.color(0xe4473c).box([0.12, 0.035, 0.03], [0, 0.23, -0.095]);
}
function duck(k: Kit): void {
  k.color(0xf9cf3f);
  ball(k, [0, 0.07, 0], [0.08, 0.07, 0.11]);
  ball(k, [0, 0.17, -0.06], 0.06);
  k.color(0xf08a2c).box([0.05, 0.02, 0.06], [0, 0.16, -0.13]);
  k.color(0x2a1a12);
  for (const s of [-1, 1]) ball(k, [s * 0.045, 0.19, -0.095], 0.01, 4, 3);
}
const BLOCKS = [0xe4473c, 0x4a90d0, 0xf2c14e, 0x63ad62, 0xee8a3c, 0x9a6cc0] as const;
const block = (k: Kit, i: number, at: P3, turn: number): void => { k.color(BLOCKS[i % 6]!).box([0.14, 0.14, 0.14], at, [0, turn, 0]).color(0xfaf3e0).box([0.08, 0.005, 0.08], [at[0], at[1] + 0.071, at[2]], [0, turn, 0]); };
function beachball(k: Kit, at: P3, r: number): void {
  for (let i = 0; i < 6; i++) {
    k.color([0xe4473c, 0xfaf3e0, 0x4a90d0][i % 3]!);
    k.add(new SphereGeometry(r, 3, 8, (i / 6) * Math.PI * 2, Math.PI / 3), new Matrix4().makeRotationX(0.5).setPosition(...at));
  }
}

function shirt(k: Kit, hex: number, stripe: number): void {
  k.color(hex).box([0.3, 0.025, 0.38], [0, 0.013, 0]);
  for (const s of [-1, 1]) k.box([0.18, 0.024, 0.13], [s * 0.2, 0.012, -0.13], [0, s * -0.4, 0]);
  k.color(stripe).box([0.302, 0.006, 0.05], [0, 0.027, 0.02]).box([0.302, 0.006, 0.05], [0, 0.027, 0.12]);
}
function pants(k: Kit): void {
  k.color(0x43699a).box([0.3, 0.03, 0.14], [0, 0.015, -0.2]);
  for (const s of [-1, 1]) k.box([0.13, 0.03, 0.44], [s * 0.1, 0.015, 0.06], [0, s * 0.14, 0]);
  k.color(0x2f4c73).box([0.302, 0.01, 0.03], [0, 0.03, -0.255]);
}
function sock(k: Kit, hex: number): void {
  k.color(hex).box([0.09, 0.035, 0.24], [0, 0.018, 0]).box([0.16, 0.035, 0.09], [0.04, 0.018, 0.12]);
  k.color(0xfaf3e0).box([0.094, 0.037, 0.04], [0, 0.018, -0.1]);
}
/** Grandpa's: white with red hearts. */
function undies(k: Kit): void {
  k.color(0xfdfaf4).box([0.4, 0.03, 0.14], [0, 0.015, -0.08]);
  for (const s of [-1, 1]) k.box([0.18, 0.03, 0.18], [s * 0.1, 0.015, 0.06], [0, s * 0.1, 0]);
  k.color(0xe4574c).box([0.41, 0.034, 0.035], [0, 0.017, -0.15]);
  for (const [x, z] of [[-0.12, -0.06], [0.03, -0.05], [0.14, 0.02], [-0.1, 0.07], [0.12, 0.1]] as const) k.box([0.04, 0.006, 0.04], [x, 0.033, z], [0, Math.PI / 4, 0]);
}
function basket(k: Kit): void {
  for (let i = 0; i < 4; i++) k.color(i % 2 ? 0xd9ae6c : 0xc4944f).bar([0, i * 0.09, 0], [0, (i + 1) * 0.09, 0], 0.25 + i * 0.022, 0.272 + i * 0.022, 16, true);
  k.color(0xa9773a).bar([0, 0.35, 0], [0, 0.385, 0], 0.35, 0.35, 16, true).bar([0, 0, 0], [0, 0.03, 0], 0.25, 0.25, 16);
  // The inside, seen from above.
  const inside = new CylinderGeometry(0.33, 0.24, 0.35, 16, 1, true);
  inside.index!.array.reverse();
  k.color(0x8f6432).add(inside, new Matrix4().makeTranslation(0, 0.21, 0)).bar([0, 0.03, 0], [0, 0.04, 0], 0.24, 0.24, 16);
}
function pot(k: Kit): void {
  k.color(0xc96b43).bar([0, 0, 0], [0, 0.28, 0], 0.14, 0.2, 14).color(0xd97c51).bar([0, 0.26, 0], [0, 0.33, 0], 0.225, 0.225, 14);
  k.color(0x4c3324).bar([0, 0.325, 0], [0, 0.335, 0], 0.19, 0.19, 12);
}
function leaves(k: Kit): void {
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4, out = 0.1 + (i % 3) * 0.07, y = 0.2 + ((i * 5) % 11) * 0.028;
    k.color([0x4f9a4b, 0x62b257, 0x3f8344][i % 3]!);
    const m = new Matrix4().makeRotationY(a).multiply(new Matrix4().makeRotationX(0.75 - (i % 3) * 0.25)).multiply(new Matrix4().makeScale(0.07, 0.2, 0.025));
    k.add(new SphereGeometry(1, 7, 5), m.setPosition(Math.sin(a) * out, y, Math.cos(a) * out));
  }
  k.color(0xf58fb0);
  for (const [x, y, z] of [[0.1, 0.5, -0.1], [-0.13, 0.42, -0.08], [0.02, 0.56, 0.06]] as const) ball(k, [x, y, z], 0.055, 7, 5);
}
function sack(k: Kit): void {
  k.color(0xf1e5cb).bar([0, 0, 0], [0, 0.3, 0], 0.16, 0.15, 10).bar([0, 0.3, 0], [0, 0.36, 0], 0.15, 0.06, 10).bar([0, 0.36, 0], [0, 0.43, 0], 0.05, 0.1, 10);
  k.color(0x4a7fb5).bar([0, 0.1, 0], [0, 0.22, 0], 0.161, 0.157, 10);
  k.color(0xe9c46a);
  for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) ball(k, [Math.sin(a) * 0.155, 0.16, Math.cos(a) * 0.155], [0.035, 0.05, 0.035], 6, 4);
}
function paintpot(k: Kit, hex: number): void {
  k.color(0xe8ecee).bar([0, 0, 0], [0, 0.15, 0], 0.085, 0.09, 12).color(hex).bar([0, 0.14, 0], [0, 0.156, 0], 0.075, 0.075, 12).bar([0, 0.04, 0], [0, 0.1, 0], 0.09, 0.092, 12);
}
/** A small hand on the wall. */
function hand(k: Kit, x: number, y: number, hex: number, turn: number): void {
  const z = HALF.z - 0.012;
  k.color(hex);
  blot(k, 0.06, turn, onWall(x, y, z), 0.08);
  for (let i = -2; i <= 2; i++) k.box([0.026, 0.09, 0.004], [x + Math.sin(i * 0.42 + turn) * 0.095, y + Math.cos(i * 0.42 + turn) * 0.095, z], [0, 0, -(i * 0.42 + turn)]);
}
function ribbon(k: Kit, points: readonly Spot[], width: number): void {
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!, b = points[i + 1]!, l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = ((b.z - a.z) / l) * (width / 2), nz = (-(b.x - a.x) / l) * (width / 2);
    const y = (n: number) => 0.022 + 0.03 * Math.max(0, Math.sin(n * 1.3));
    k.color(i % 3 === 2 ? 0xd9dfe6 : 0xfffdf6);
    k.quad([a.x + nx, y(i), a.z + nz], [a.x - nx, y(i), a.z - nz], [b.x - nx, y(i + 1), b.z - nz], [b.x + nx, y(i + 1), b.z + nz]);
  }
}
/** A line through these places, rounded. */
function curl(places: readonly (readonly [number, number])[]): Spot[] {
  const out: Spot[] = [], at = (i: number) => places[Math.max(0, Math.min(places.length - 1, i))]!;
  for (let i = 0; i + 1 < places.length; i++) for (let s = 0; s < 6; s++) {
    const u = s / 6, mix = (n: 0 | 1) => {
      const [a, b, c, d] = [at(i - 1)[n], at(i)[n], at(i + 1)[n], at(i + 2)[n]];
      return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
    };
    out.push({ x: mix(0), z: mix(1) });
  }
  return out;
}

const MESS: Record<Mess, { tidy: (k: Kit, at: Spot) => void; done: (k: Kit, at: Spot) => void }> = {
  flour: {
    tidy(k, { x, z }) { put(k, sack, [x + 0.22, 0, z + 0.12], [0, 0.3, 0], 1.1); },
    done(k, { x, z }) {
      k.color(0xfffcf4);
      blot(k, 0.68, 1.3, onFloor(x - 0.08, 0.018, z), 0.34);
      for (const [dx, dz, r] of [[-0.85, 0.3, 0.16], [-0.7, -0.5, 0.2], [-0.1, -0.85, 0.15], [-0.35, 0.8, 0.18], [0.2, 0.72, 0.13], [-1.05, -0.15, 0.09]] as const) blot(k, r, dx * 9, onFloor(x + dx, 0.018, z + dz));
      k.color(0xf1ece0);
      for (const [dx, dz, r] of [[0.1, -0.2, 0.2], [-0.25, 0.15, 0.16], [0.05, 0.3, 0.13]] as const) ball(k, [x + dx, 0.02, z + dz], [r, r * 0.45, r], 9, 6);
      // Up the cupboard too.
      k.color(0xfffcf4);
      const m = (y: number, dz: number) => new Matrix4().makeRotationZ(Math.PI / 2).setPosition(3.368, y, z + dz);
      blot(k, 0.2, 2, m(0.3, 0), 0.5);
      blot(k, 0.13, 5, m(0.6, 0.2), 0.5);
      blot(k, 0.1, 3, m(0.66, -0.3), 0.5);
      put(k, sack, [x + 0.1, 0.16, z - 0.3], [1.5, 2.2, 0], 1.1);
      // Small hands and knees went this way.
      k.color(0xcaa57a);
      for (let i = 0; i < 4; i++) blot(k, 0.045, i, onFloor(x - 0.15 - i * 0.13, 0.021, z + (i % 2 ? 0.1 : -0.06)), 0.1);
    },
  },
  paint: {
    tidy(k, { x }) {
      const z = HALF.z - 0.2;
      k.color(0xfaf3e0).box([0.9, 0.012, 0.3], [x, 0.008, z]);
      for (const [i, hex] of [0xe4473c, 0xf4c430, 0x3d86d6].entries()) put(k, (p) => paintpot(p, hex), [x + (i - 1) * 0.26, 0.014, z]);
      k.color(0x9a6536).bar([x - 0.42, 0.03, z - 0.05], [x - 0.3, 0.03, z + 0.1], 0.012, 0.012, 5);
      // One neat picture on the boards.
      k.color(0xffffff, 1.05).box([0.4, 0.46, 0.008], [x, 0.6, HALF.z - 0.008]);
      k.color(0x63ad62).box([0.02, 0.17, 0.006], [x, 0.5, HALF.z - 0.014]);
      k.color(0xe4473c);
      blot(k, 0.075, 1, onWall(x, 0.66, HALF.z - 0.016), 0.5);
    },
    done(k, { x, z }) {
      for (const [dx, dz, r, hex] of [[-0.1, 0, 0.36, 0x3d86d6], [0.4, -0.22, 0.27, 0xe4473c], [-0.52, -0.25, 0.24, 0xf4c430], [0.05, -0.55, 0.2, 0x58b05a], [0.75, 0.05, 0.13, 0xf4c430], [0.5, -0.66, 0.09, 0x3d86d6], [-0.35, -0.72, 0.1, 0xe4473c]] as const) {
        k.color(hex);
        blot(k, r, dx * 11, onFloor(x + dx, 0.016 + r * 0.02, z + dz), 0.4);
      }
      put(k, (p) => paintpot(p, 0xe4473c), [x + 0.5, 0.09, z - 0.02], [Math.PI / 2, 2.6, 0]);
      put(k, (p) => paintpot(p, 0xf4c430), [x - 0.5, 0.09, z + 0.05], [Math.PI / 2, -2.2, 0]);
      put(k, (p) => paintpot(p, 0x3d86d6), [x + 0.05, 0.02, z + 0.28]);
      // The wall: a sun, somebody with a big smile, hands, and a line that had nowhere to go.
      const w = HALF.z - 0.012;
      k.color(0xf4c430);
      blot(k, 0.11, 0, onWall(x + 0.62, 0.72, w), 0.05);
      for (let i = 0; i < 9; i++) k.box([0.022, 0.09, 0.004], [x + 0.62 + Math.sin(i * 0.7) * 0.18, 0.72 + Math.cos(i * 0.7) * 0.18, w], [0, 0, -i * 0.7]);
      const line = (hex: number, pts: readonly (readonly [number, number])[], r = 0.016): void => {
        k.color(hex);
        for (let i = 0; i + 1 < pts.length; i++) k.bar([x + pts[i]![0], pts[i]![1], w], [x + pts[i + 1]![0], pts[i + 1]![1], w], r, r, 5);
      };
      const round = Array.from({ length: 13 }, (_, i) => [0.16 * Math.sin((i / 12) * Math.PI * 2), 0.6 + 0.16 * Math.cos((i / 12) * Math.PI * 2)] as const);
      line(0xe4473c, round, 0.02);
      line(0xe4473c, [[-0.08, 0.56], [-0.04, 0.51], [0.04, 0.51], [0.08, 0.56]]);
      line(0x3d86d6, [[-0.055, 0.68], [-0.055, 0.63]], 0.02);
      line(0x3d86d6, [[0.055, 0.68], [0.055, 0.63]], 0.02);
      line(0xe4473c, [[0, 0.44], [0, 0.24], [-0.1, 0.13]]);
      line(0xe4473c, [[0, 0.24], [0.1, 0.13]]);
      line(0xe4473c, [[-0.17, 0.38], [0, 0.34], [0.17, 0.4]]);
      line(0x58b05a, Array.from({ length: 13 }, (_, i) => [-0.3 - i * 0.045, 0.34 + 0.11 * Math.sin(i * 1.4)] as const), 0.02);
      hand(k, x - 0.42, 0.74, 0x3d86d6, 0.2);
      hand(k, x - 0.68, 0.66, 0xe4473c, -0.25);
      hand(k, x + 0.4, 0.34, 0x58b05a, 0.15);
      // Drips.
      for (const [dx, y, hex] of [[0.62, 0.5, 0xf4c430], [-0.42, 0.6, 0x3d86d6], [-0.68, 0.5, 0xe4473c]] as const) k.color(hex).box([0.02, 0.18, 0.004], [x + dx, y, w]);
    },
  },
  paper: {
    tidy(k, { z }) {
      const x = -HALF.x + 0.2;
      k.color(WOOD).box([0.24, 0.04, 0.34], [x, 0.02, z]).box([0.05, 0.62, 0.05], [x - 0.08, 0.32, z]).box([0.05, 0.05, 0.3], [x - 0.08, 0.6, z]);
      for (const y of [0.13, 0.3]) k.color(0xfffdf6).bar([x + 0.01, y - 0.075, z], [x + 0.01, y + 0.075, z], 0.095, 0.095, 12).color(0xa98a62).bar([x + 0.01, y + 0.07, z], [x + 0.01, y + 0.078, z], 0.035, 0.035, 8);
      k.color(0xfffdf6).bar([x + 0.05, 0.56, z - 0.1], [x + 0.05, 0.56, z + 0.1], 0.1, 0.1, 12).box([0.006, 0.2, 0.18], [x + 0.15, 0.48, z]);
    },
    done(k, { x, z }) {
      ribbon(k, curl([[-4.35, z], [-3.95, z + 0.35], [-3.3, z + 0.2], [-3.1, z - 0.35], [-3.6, z - 0.6], [-4.05, z - 0.3], [-3.7, z + 0.05], [-2.9, z + 0.1], [-2.55, z + 0.5]]), 0.17);
      ribbon(k, curl([[-4.3, z - 0.95], [-3.9, z - 1.1], [-3.5, z - 0.8], [-3.1, z - 1], [-2.75, z - 0.6], [-2.95, z - 0.2]]), 0.17);
      k.color(0xf1f1ee);
      for (const [dx, dz, r] of [[-0.12, 0.05, 0.19], [0.1, -0.1, 0.16], [-0.05, -0.2, 0.15], [0.12, 0.12, 0.13]] as const) ball(k, [x + dx, r * 0.55, z + dz], [r, r * 0.7, r], 6, 4);
      k.color(0xfffdf6).bar([-2.5, 0.1, z + 0.42], [-2.36, 0.1, z + 0.62], 0.1, 0.1, 12).color(0xa98a62).bar([-2.505, 0.1, z + 0.413], [-2.355, 0.1, z + 0.627], 0.035, 0.035, 8);
      // The stand has gone over.
      k.color(WOOD).box([0.05, 0.05, 0.62], [-4.3, 0.04, z - 0.3], [0, 0.3, 0]).box([0.3, 0.05, 0.05], [-4.2, 0.04, z - 0.58], [0, 0.3, 0]);
    },
  },
  toys: {
    tidy(k) {
      const { x, z } = PIECES.toybox;
      put(k, teddy, [x + 0.22, 0.28, z], [0, 0.2, 0], 1.1);
      beachball(k, [x - 0.2, 0.42, z + 0.04], 0.17);
      block(k, 0, [x + 0.02, 0.42, z - 0.16], 0.4);
      block(k, 2, [x - 0.02, 0.4, z + 0.17], 0.9);
    },
    done(k, { x, z }) {
      put(k, teddy, [x + 0.55, 0.1, z + 0.2], [1.2, 0.5, 0], 1.25);
      beachball(k, [x - 0.72, 0.17, z + 0.3], 0.17);
      for (const [i, [dx, dz]] of ([[-0.3, 0.2], [0.14, 0.1], [-0.05, 0.62], [0.95, -0.15], [-0.72, -0.2], [0.24, 0.42], [-0.4, 0.78]] as const).entries()) block(k, i, [x + dx, 0.07, z + dz], i * 1.1);
      block(k, 4, [x - 0.27, 0.21, z + 0.22], 0.5);
      put(k, duck, [x - 0.02, 0, z + 0.3], [0, 0.6, 0], 1.3);
      // Rings off their peg.
      for (const [dx, dz, r, hex] of [[0.85, 0.35, 0.1, 0xe4473c], [0.35, 0.72, 0.085, 0xf2c14e], [-0.95, 0, 0.07, 0x63ad62]] as const) k.color(hex).bar([x + dx, 0.01, z + dz], [x + dx, 0.05, z + dz], r, r, 12).color(0x6b472b).bar([x + dx, 0.05, z + dz], [x + dx, 0.054, z + dz], r * 0.45, r * 0.45, 8);
    },
  },
  plant: {
    tidy(k, { x, z }) { put(k, pot, [x, 0, z - 0.3]); put(k, leaves, [x, 0.33, z - 0.3]); },
    done(k, { x, z }) {
      k.color(0x4c3324);
      blot(k, 0.42, 2.1, onFloor(x - 0.05, 0.016, z + 0.05), 0.4);
      for (const [dx, dz, r] of [[-0.6, 0.15, 0.12], [-0.35, 0.5, 0.1], [0.3, 0.45, 0.13], [-0.5, -0.3, 0.1], [0.62, 0.25, 0.07]] as const) blot(k, r, dx * 7, onFloor(x + dx, 0.016, z + dz), 0.4);
      k.color(0x5d402c);
      for (const [dx, dz, r] of [[0, 0, 0.17], [-0.2, 0.12, 0.12], [0.12, 0.18, 0.1]] as const) ball(k, [x + dx, 0.015, z + dz], [r, r * 0.5, r], 8, 5);
      put(k, pot, [x + 0.5, 0.2, z - 0.15], [Math.PI / 2, -1.9, 0]);
      put(k, leaves, [x + 0.05, 0.14, z - 0.02], [Math.PI / 2 - 0.25, -1.9, 0], 0.95);
      k.color(0x62b257);
      for (const [dx, dz, a] of [[-0.45, 0.35, 0.4], [-0.15, 0.6, 1.9], [0.35, 0.3, 2.8], [-0.7, -0.05, 1.1]] as const) k.add(new SphereGeometry(1, 7, 4), new Matrix4().makeRotationY(a).multiply(new Matrix4().makeScale(0.05, 0.015, 0.13)).setPosition(x + dx, 0.03, z + dz));
      k.color(0xf58fb0);
      ball(k, [x - 0.28, 0.04, z + 0.28], [0.06, 0.04, 0.06], 7, 5);
    },
  },
  laundry: {
    tidy(k, { x, z }) {
      put(k, (p) => {
        basket(p);
        for (const [i, hex] of [0x7c9fd6, 0xfaf3e0, 0xe98b5b].entries()) p.color(hex).box([0.4, 0.08, 0.34], [0.01 * i, 0.27 + i * 0.085, 0], [0, 0.1 * i, 0]);
      }, [x + 0.45, 0, z - 0.25], [0, 0.3, 0]);
    },
    done(k, { x, z }) {
      put(k, basket, [x + 0.62, 0.33, z - 0.3], [1.45, -2.2, 0]);
      put(k, (p) => shirt(p, 0xe4574c, 0xfaf3e0), [x - 0.5, 0.012, z + 0.2], [0, 0.6, 0], 1.25);
      put(k, pants, [x + 0.1, 0.012, z + 0.45], [0, -1.1, 0], 1.2);
      put(k, undies, [x - 0.05, 0.05, z - 0.2], [0, 0.25, 0], 1.25);
      put(k, (p) => shirt(p, 0xf2c14e, 0x63ad62), [x + 0.62, 0.012, z + 0.3], [0, 2.4, 0], 1.1);
      put(k, (p) => sock(p, 0x4a90d0), [x - 0.62, 0.012, z - 0.4], [0, 1, 0], 1.1);
      put(k, (p) => sock(p, 0x9a6cc0), [x - 0.95, 0.012, z + 0.05], [0, -0.5, 0], 1.1);
      k.color(0x7c9fd6);
      ball(k, [x + 0.28, 0.07, z - 0.02], [0.2, 0.1, 0.15], 7, 5);
      k.color(0xe98b5b);
      ball(k, [x + 0.32, 0.08, z - 0.42], [0.16, 0.12, 0.18], 7, 5);
    },
  },
};

/** All six in one mesh: what is not to be seen is left out of the index, so the whole costs one draw call. */
class Messes {
  readonly mesh: Mesh;
  private readonly parts: { from: number; to: number; start: number; count: number }[] = [];
  private readonly rest: Float32Array;
  private readonly all: Uint32Array;
  private readonly shown: boolean[] = MESS_LIST.map(() => false);
  /** How far each has sprung up since it changed, 0 to 1. */
  private readonly grown: number[] = MESS_LIST.map(() => 1);

  constructor(material: MeshBasicMaterial) {
    const k = new Kit();
    let start = 0;
    for (const name of MESS_LIST) for (const make of [MESS[name].tidy, MESS[name].done]) {
      const own = new Kit(), from = k.vertices;
      make(own, MESSES[name]);
      const g = own.build(), count = g.index!.count;
      k.add(g);
      this.parts.push({ from, to: k.vertices, start, count });
      start += count;
    }
    const g = grounded(bake(k.build(), true));
    this.all = new Uint32Array(g.index!.array);
    g.setIndex(new BufferAttribute(new Uint32Array(this.all), 1));
    this.rest = new Float32Array(g.getAttribute('position').array);
    this.mesh = new Mesh(g, material);
    this.mesh.name = 'room-messes';
    this.fill();
  }

  private fill(): void {
    const index = this.mesh.geometry.index!, into = index.array as Uint32Array;
    let n = 0;
    for (let i = 0; i < this.shown.length; i++) {
      const { start, count } = this.parts[i * 2 + (this.shown[i] ? 1 : 0)]!;
      for (let j = start; j < start + count; j++) into[n++] = this.all[j]!;
    }
    this.mesh.geometry.setDrawRange(0, n);
    index.needsUpdate = true;
  }

  set(i: number, done: boolean, sudden: boolean): void {
    if (this.shown[i] === done) return;
    this.shown[i] = done;
    this.grown[i] = sudden ? 0.999 : 0;
    this.fill();
  }

  update(dt: number): void {
    for (let i = 0; i < this.grown.length; i++) {
      if (this.grown[i]! >= 1) continue;
      const g = (this.grown[i] = Math.min(1, this.grown[i]! + dt / 0.38));
      // Springs out a little too far and back.
      const s = g >= 1 ? 1 : 1 + 2.4 * (g - 1) ** 3 + 1.4 * (g - 1) ** 2;
      const at = MESSES[MESS_LIST[i]!], { from, to } = this.parts[i * 2 + (this.shown[i] ? 1 : 0)]!;
      const p = this.mesh.geometry.getAttribute('position'), a = p.array as Float32Array;
      for (let v = from * 3; v < to * 3; v += 3) {
        a[v] = at.x + (this.rest[v]! - at.x) * s;
        a[v + 1] = this.rest[v + 1]! * s;
        a[v + 2] = at.z + (this.rest[v + 2]! - at.z) * s;
      }
      p.needsUpdate = true;
    }
  }
}

// ---- Small things that fly: stars, hearts and puffs ----

const MANY = 40;
const MATRIX = new Matrix4(), TURN = new Quaternion(), AT = new Vector3(), SIZE = new Vector3(), AXIS = new Vector3(0, 0, 1);

class Sparks {
  readonly mesh: InstancedMesh;
  private readonly p = new Float32Array(MANY * 3);
  private readonly v = new Float32Array(MANY * 3);
  private readonly left = new Float32Array(MANY);
  private readonly life = new Float32Array(MANY);
  private readonly size = new Float32Array(MANY);
  private readonly tone = new Float32Array(MANY * 3);
  private readonly tint = new Color();
  private next = 0;
  private live = false;

  /** `fall`: m/s2; puffs grow and hang, stars come down. */
  constructor(name: string, g: BufferGeometry, material: MeshBasicMaterial, private readonly fall: number, private readonly grows: boolean) {
    this.mesh = new InstancedMesh(g, material, MANY);
    this.mesh.name = name;
    this.mesh.setColorAt(0, this.tint);
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
  }

  burst(x: number, y: number, z: number, count: number, hex: number, size: number, speed: number, life: number): void {
    this.tint.setHex(hex);
    for (let n = 0; n < count; n++) {
      const i = this.next, j = i * 3, a = n * 2.4 + i, out = speed * (0.55 + 0.45 * Math.abs(Math.sin(i * 7.3)));
      this.next = (i + 1) % MANY;
      this.p[j] = x; this.p[j + 1] = y; this.p[j + 2] = z;
      this.v[j] = Math.sin(a) * out; this.v[j + 1] = speed * (0.7 + 0.6 * Math.abs(Math.cos(i * 3.1))); this.v[j + 2] = Math.cos(a) * out;
      this.life[i] = this.left[i] = life * (0.75 + 0.25 * Math.abs(Math.sin(i * 1.7)));
      this.size[i] = size * (0.7 + 0.5 * Math.abs(Math.sin(i * 5.1)));
      this.tone[j] = this.tint.r; this.tone[j + 1] = this.tint.g; this.tone[j + 2] = this.tint.b;
    }
    this.live = true;
  }

  update(dt: number): void {
    if (!this.live) return;
    const tones = this.mesh.instanceColor!.array as Float32Array;
    let n = 0;
    for (let i = 0; i < MANY; i++) {
      if (this.left[i]! <= 0) continue;
      this.left[i] = this.left[i]! - dt;
      if (this.left[i]! <= 0) continue;
      const j = i * 3, u = this.left[i]! / this.life[i]!, slow = Math.exp(-2.2 * dt);
      this.v[j + 1] = this.v[j + 1]! - this.fall * dt;
      for (let c = 0; c < 3; c++) {
        this.v[j + c] = this.v[j + c]! * slow;
        this.p[j + c] = this.p[j + c]! + this.v[j + c]! * dt;
        tones[n * 3 + c] = this.tone[j + c]!;
      }
      const s = this.size[i]! * (this.grows ? Math.min(1, (1 - u) * 5 + 0.3) * Math.min(1, u * 2.2) : Math.min(1, u * 3));
      TURN.setFromAxisAngle(AXIS, this.grows ? 0 : Math.sin(i * 2.1 + u * 5) * 0.5);
      this.mesh.setMatrixAt(n++, MATRIX.compose(AT.set(this.p[j]!, Math.max(0.03, this.p[j + 1]!), this.p[j + 2]!), TURN, SIZE.set(s, s, s)));
    }
    this.mesh.count = n;
    this.mesh.visible = this.live = n > 0;
    this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor!.needsUpdate = true;
  }

  clear(): void {
    this.left.fill(0);
    this.mesh.count = 0;
    this.mesh.visible = this.live = false;
  }
}

/** A flat shape facing the camera, which looks down at it; outline in the plane of the picture, size about 1. */
function cutout(points: readonly (readonly [number, number])[]): BufferGeometry {
  const p = [0, 0, 0], index: number[] = [];
  points.forEach(([x, y], i) => {
    p.push(x, y, 0);
    const a = i + 1, b = ((i + 1) % points.length) + 1;
    index.push(0, a, b, 0, b, a);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(p.map((_, i) => (i % 3 === 2 ? -1 : 0))), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(p.length).fill(1), 3));
  g.setIndex(index);
  return g;
}
/** A puff with a light top, so that a cloud of them is not one white blot. */
function puff(): BufferGeometry {
  const g = new SphereGeometry(1, 8, 6), n = g.getAttribute('normal');
  const c = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) c.fill(0.86 + 0.2 * n.getY(i) - 0.06 * n.getZ(i), i * 3, i * 3 + 3);
  return g.setAttribute('color', new BufferAttribute(c, 3));
}
const LEAN = 0.6;
const starShape = (): BufferGeometry => cutout(Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.45 : 1;
  return [Math.sin(a) * r, Math.cos(a) * r] as const;
}));
const heart = (): BufferGeometry => cutout(Array.from({ length: 24 }, (_, i) => {
  const a = (i / 24) * Math.PI * 2;
  return [Math.sin(a) ** 3, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16] as const;
}));

// ---- Marks on the floor ----

const MARK = { baby: 0xff7eb6, clean: 0x58d68d, grab: 0xffd23f, chair: 0xff9a3d, peek: 0x37b3ff } as const;

/** Frames round the furniture one can look under, all in one geometry; which is drawn is a matter of the range. */
function buildFrames(): BufferGeometry {
  const k = new Kit();
  for (const name of HIDES) {
    const { x, z, w, d } = PIECES[name], W = w + 0.28, D = d + 0.28, b = 0.09;
    for (const s of [-1, 1]) k.box([W, 0.006, b], [x, 0.03, z + s * (D / 2)]).box([b, 0.006, D - b], [x + s * (W / 2), 0.03, z]);
  }
  return k.build();
}

function buildRattle(): BufferGeometry {
  const k = new Kit();
  k.color(0xf5f2eb).bar([0, 0.09, -0.13], [0, 0.09, 0.1], 0.022, 0.022, 6);
  k.color(0xff4f58);
  ball(k, [0, 0.1, 0.15], 0.1, 10, 8);
  k.color(0xffca3a).bar([0, 0.1, 0.13], [0, 0.1, 0.17], 0.104, 0.104, 12).add(new SphereGeometry(0.05, 8, 6), new Matrix4().makeTranslation(0, 0.09, -0.16));
  return bake(k.build(), true);
}

function buildHand(): BufferGeometry {
  const k = new Kit();
  k.color(0xc93b32).box([0.036, 0.34, 0.012], [0, 0.14, 0]);
  k.color(0x3a2a1e).bar([0, 0, -0.01], [0, 0, 0.01], 0.04, 0.04, 10);
  return bake(k.build(), true);
}

/** Close enough to the furniture to look under it. */
export function beside(p: Spot, name: PieceName): boolean {
  return gap(p, PIECES[name]) < REACH.peek;
}
/** From the edge of a piece, m. */
const gap = (p: Spot, s: Piece): number => Math.hypot(Math.max(0, Math.abs(p.x - s.x) - s.w / 2), Math.max(0, Math.abs(p.z - s.z) - s.d / 2));
const away = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);

/** The view keeps the floor above the row of buttons at the foot of the screen. */
const EYE: readonly [number, number, number] = [0, 6.3, -7.7];
/** Whether a piece stands between the camera and the baby. */
function covers(name: Hide, p: Spot): boolean {
  const s = PIECES[name], to = [p.x, 0.2, p.z] as const;
  let near = 0, far = 1;
  for (let i = 0; i < 3; i++) {
    const lo = i === 0 ? s.x - s.w / 2 : i === 1 ? 0.45 : s.z - s.d / 2, hi = i === 0 ? s.x + s.w / 2 : i === 1 ? HIDE[name].top : s.z + s.d / 2;
    const d = to[i]! - EYE[i]!;
    if (Math.abs(d) < 1e-6) { if (EYE[i]! < lo || EYE[i]! > hi) return false; continue; }
    const a = (lo - EYE[i]!) / d, b = (hi - EYE[i]!) / d;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near < far;
}

/** Wide enough for the whole floor on a screen of this shape: give this to the camera in place of `view.fov` when it is narrow. */
export const fovFor = (aspect: number, fov: number): number =>
  aspect >= 1.6 ? fov : (Math.atan((Math.tan((fov * Math.PI) / 360) * 1.6) / aspect) * 360) / Math.PI;

export class FamilyRoom {
  readonly group = new Group();
  readonly view = { eye: [...EYE] as [number, number, number], look: [0, 0, 0.1] as [number, number, number], fov: 53 };

  private readonly solid = new MeshBasicMaterial({ vertexColors: true, fog: false });
  /** For the baby's own screen only. */
  private readonly glass = new MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0.38, depthWrite: false });
  private readonly flying = new MeshBasicMaterial({ vertexColors: true, fog: false });
  private readonly marking = new MeshBasicMaterial({ fog: false, transparent: true, opacity: 0.85, depthWrite: false });
  private readonly framing = new MeshBasicMaterial({ fog: false, transparent: true, opacity: 0.7, depthWrite: false, color: MARK.peek });
  private readonly hides: Record<Hide, Mesh>;
  private readonly messes = new Messes(this.solid);
  private readonly stars = new Sparks('fx-stars', starShape().rotateX(LEAN), this.flying, 3, false);
  private readonly hearts = new Sparks('fx-hearts', heart().rotateX(LEAN), this.flying, -0.6, false);
  private readonly puffs = new Sparks('fx-puffs', puff(), this.flying, -0.15, true);
  private readonly hand: Mesh;
  private readonly rattle: Mesh;
  private readonly ring: Mesh;
  private readonly frame: Mesh;
  private readonly baby = new BabyFigure();
  private adult: ParentFigure | null = null;
  private who: Parent | null = null;

  private seen = false;
  private said = 0;
  private left = 0;
  private did = BABY_DOES[0] as FamilyState['baby']['does'];
  private since = 0;
  /** Since the rattle came down, s. */
  private lain = 0;

  constructor() {
    this.group.name = 'family-room';
    const mesh = (g: BufferGeometry, material: MeshBasicMaterial, name: string): Mesh => {
      const m = new Mesh(g, material);
      m.name = name;
      // The camera sees the whole room; nothing to sort out.
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    };
    mesh(buildStatic(), this.solid, 'room-static');
    const hides = {} as Record<Hide, Mesh>;
    for (const name of HIDES) {
      const k = new Kit();
      HIDE[name].make(k, PIECES[name]);
      hides[name] = mesh(bake(k.build(), true), this.solid, `room-${name}`);
      hides[name].position.set(PIECES[name].x, 0, PIECES[name].z);
    }
    this.hides = hides;
    this.hand = mesh(buildHand(), this.solid, 'room-clock-hand');
    this.hand.position.set(CLOCK[0], CLOCK[1], CLOCK[2] - 0.075);
    this.rattle = mesh(buildRattle(), this.solid, 'fx-rattle');
    const ring = new Kit();
    braid(ring, 0, 0, 0.36, 0.36, 0.44, 0.44, 0);
    this.ring = mesh(ring.build(), this.marking, 'fx-ring');
    this.frame = mesh(buildFrames(), this.framing, 'fx-frame');
    this.messes.mesh.frustumCulled = false;
    this.rattle.visible = this.ring.visible = this.frame.visible = false;
    this.group.add(this.messes.mesh, this.stars.mesh, this.hearts.mesh, this.puffs.mesh, this.baby.group);
  }

  /** Shows the game as `me` may see it. */
  update(state: FamilyState, me: Role, t: number, dt: number): void {
    const step = Math.max(0, Math.min(0.1, dt));
    // The first look at a game, and the start of the next one: what is there is simply there.
    const fresh = !this.seen || state.left > this.left + 5;
    this.seen = true;
    this.left = state.left;
    if (this.who !== state.parent || !this.adult) {
      if (this.adult) {
        this.adult.group.removeFromParent();
        this.adult.dispose();
      }
      this.who = state.parent;
      this.adult = new ParentFigure(state.parent);
      this.group.add(this.adult.group);
    }
    if (fresh) {
      this.said = state.said?.n ?? 0;
      this.stars.clear();
      this.hearts.clear();
      this.puffs.clear();
    }

    this.baby.update(state, t, step);
    this.adult.update(state, t, step);
    const shown = me === 'baby' || inSight(state);
    this.baby.group.visible = shown;

    for (let i = 0; i < MESS_LIST.length; i++) this.mess(i, state.messes[MESS_LIST[i]!], fresh);
    this.messes.update(step);
    this.furniture(state, me, t);
    this.marks(state, me, t);
    this.decoy(state, t, step, fresh);
    this.tell(state, shown, step);
    this.stars.update(step);
    this.hearts.update(step);
    this.puffs.update(step);

    const gone = Math.max(0, Math.min(1, 1 - state.left / DURATION));
    // In the last half minute it ticks so that one sees it.
    this.hand.rotation.z = gone * Math.PI * 2 + (state.rush && !state.winner ? Math.sin(t * 22) * 0.035 : 0);
  }

  private readonly was: boolean[] = MESS_LIST.map(() => false);
  private mess(i: number, done: boolean, fresh: boolean): void {
    if (this.was[i] === done) return;
    this.was[i] = done;
    this.messes.set(i, done, fresh);
    if (fresh) return;
    const name = MESS_LIST[i]!, { x, z } = MESSES[name];
    if (!done) {
      this.stars.burst(x, 0.3, z, 8, 0xfff3a8, 0.09, 1.7, 0.8);
      return;
    }
    switch (name) {
      case 'flour': return this.puffs.burst(x, 0.2, z, 20, 0xfffcf4, 0.2, 2.6, 1.3);
      case 'plant': return this.puffs.burst(x, 0.15, z, 10, 0x6b4a33, 0.12, 1.6, 0.7);
      case 'paint':
        this.puffs.burst(x, 0.3, z, 5, 0x3d86d6, 0.08, 2, 0.7);
        this.puffs.burst(x, 0.3, z, 5, 0xe4473c, 0.08, 2, 0.7);
        return this.puffs.burst(x, 0.3, z, 5, 0xf4c430, 0.08, 2, 0.7);
      case 'toys': return this.stars.burst(x, 0.3, z, 10, 0xf2c14e, 0.12, 2, 0.8);
      default: return this.puffs.burst(x, 0.2, z, 9, 0xfffdf6, 0.13, 1.7, 0.8);
    }
  }

  private furniture(state: FamilyState, me: Role, t: number): void {
    const under = hiddenUnder(state.baby);
    for (const name of HIDES) {
      const m = this.hides[name], at = PIECES[name];
      // A giggle is heard and seen by both, and only then does anything move.
      const shake = under === name && state.baby.does === 'giggle' ? 1 : 0;
      m.position.set(at.x + shake * Math.sin(t * 47) * 0.018, shake * Math.abs(Math.sin(t * 19)) * 0.045, at.z);
      m.rotation.set(shake * Math.sin(t * 31) * 0.014, 0, shake * Math.sin(t * 38) * 0.024);
      m.material = me === 'baby' && (under === name || covers(name, state.baby)) ? this.glass : this.solid;
    }
  }

  /** Where `me` can do something. The grown-up's marks know nothing of a baby that is out of sight. */
  private marks(state: FamilyState, me: Role, t: number): void {
    const { baby, adult, messes } = state;
    let at: Spot | null = null, color: number = MARK.baby, size = 1, frame = -1;
    if (!state.winner) {
      if (me === 'baby') {
        if (baby.does !== 'caught' && baby.does !== 'seated') at = this.nearest(baby, messes, false);
      } else if (adult.does === 'carry') {
        at = PIECES.highchair;
        color = MARK.chair;
        size = 1.25;
      } else {
        const free = hiddenUnder(baby) === null && baby.does !== 'caught' && baby.does !== 'seated';
        if (free && away(baby, adult) < REACH.grab) {
          at = baby;
          color = MARK.grab;
        } else {
          at = this.nearest(adult, messes, true);
          color = MARK.clean;
        }
        let best: number = REACH.peek;
        for (let i = 0; i < HIDES.length; i++) {
          const d = gap(adult, PIECES[HIDES[i]!]);
          if (d < best) { best = d; frame = i; }
        }
      }
    }
    this.ring.visible = at !== null;
    if (at) {
      const s = size * (1 + 0.07 * Math.sin(t * 6));
      this.ring.position.set(at.x, 0.06, at.z);
      this.ring.scale.set(s, 1, s);
      this.marking.color.setHex(color);
    }
    this.frame.visible = frame >= 0;
    // Four bars each, of 36 corners.
    if (frame >= 0) this.frame.geometry.setDrawRange(frame * 144, 144);
    this.framing.opacity = 0.78 + 0.17 * Math.sin(t * 5);
  }

  private nearest(p: Spot, messes: FamilyState['messes'], done: boolean): Spot | null {
    let best: number = REACH.mess, found: Spot | null = null;
    for (const name of MESS_LIST) {
      if (messes[name] !== done) continue;
      const d = away(p, MESSES[name]);
      if (d < best) { best = d; found = MESSES[name]; }
    }
    return found;
  }

  /** The rattle comes down from above, never from where it was thrown: that would tell where the baby is. */
  private decoy({ rattle }: FamilyState, t: number, dt: number, fresh: boolean): void {
    const m = this.rattle;
    if (!rattle) { m.visible = false; return; }
    if (!m.visible) this.lain = fresh ? 1 : 0;
    const before = this.lain;
    this.lain += dt;
    const drop = Math.max(0, 1 - this.lain / 0.32), loud = rattle.left > 0 && drop === 0;
    m.visible = true;
    m.position.set(rattle.x, 1.6 * drop * (2 - drop) + (loud ? 0.07 * Math.abs(Math.sin(t * 17)) : 0), rattle.z);
    m.rotation.set(drop * 7, 0.7 + (loud ? Math.sin(t * 41) * 0.5 : 0), loud ? Math.sin(t * 33) * 0.3 : 0);
    m.scale.setScalar(1.35);
    // Little marks for the noise, three a second.
    if (loud && Math.floor(before * 3) !== Math.floor(this.lain * 3)) this.stars.burst(rattle.x, 0.35, rattle.z, 2, 0xffe066, 0.08, 1.3, 0.55);
  }

  /** Stars and hearts for what happens. What is said of a baby out of sight is not shown where it is. */
  private tell(state: FamilyState, shown: boolean, dt: number): void {
    const { baby, adult, said } = state;
    if (said && said.n !== this.said) {
      this.said = said.n;
      switch (said.what) {
        case 'caught': case 'found':
          if (shown) this.stars.burst(baby.x, 0.7, baby.z, 12, 0xffd23f, 0.13, 2.4, 0.9);
          break;
        case 'seated': this.hearts.burst(PIECES.highchair.x, 1.2, PIECES.highchair.z, 8, 0xff6f91, 0.11, 1.5, 1.2); break;
        case 'boo': if (shown) this.hearts.burst(baby.x, 0.6, baby.z, 8, 0xff6f91, 0.11, 1.5, 1.2); break;
        case 'wriggled': if (shown) this.stars.burst(baby.x, 0.8, baby.z, 8, 0xff9ecb, 0.11, 2.2, 0.8); break;
        case 'slipped': this.stars.burst(adult.x, 0.9, adult.z, 12, 0xffe066, 0.13, 2.2, 1); break;
        case 'nobody': this.puffs.burst(adult.x, 0.2, adult.z, 6, 0xcdb89a, 0.11, 1.1, 0.7); break;
      }
    }
    if (shown && baby.does !== this.did && baby.does === 'scoot') this.puffs.burst(baby.x, 0.06, baby.z, 6, 0xe8d8bd, 0.1, 0.9, 0.5);
    this.did = baby.does;
    // Ha ha from under the furniture, or out in the open.
    this.since += dt;
    if (shown && this.since > 0.28 && (baby.does === 'giggle' || baby.does === 'laugh')) {
      this.since = 0;
      const under = hiddenUnder(baby);
      this.hearts.burst(baby.x, under ? HIDE[under as Hide].top + 0.1 : 0.65, baby.z, 1, 0xff8fb3, 0.09, 1.1, 0.9);
    }
  }

  dispose(): void {
    this.baby.dispose();
    this.adult?.dispose();
    for (const s of [this.stars, this.hearts, this.puffs]) s.mesh.dispose();
    for (const child of this.group.children) if (child instanceof Mesh) child.geometry.dispose();
    for (const m of [this.solid, this.glass, this.flying, this.marking, this.framing]) m.dispose();
  }
}
