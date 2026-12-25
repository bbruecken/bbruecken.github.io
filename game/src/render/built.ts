/** Bodies for the built things of a city, at exactly the size bikes ride on. */
import { BufferAttribute, type BufferGeometry, type Matrix4 } from 'three';
import type { MapDef, Prop } from '../contracts/map.ts';
import { REPEAT, SKIN, type Skin } from './city-skins.ts';
import { baysOf, SHOPS } from '../sim/panes.ts';
import { Kit, type P3 } from './kit.ts';
import { hash2 } from './rand.ts';

const CONCRETE = [0xb9b4aa, 0xc4beb2, 0xaaa89f];
const BRICK = [0xb5694a, 0xc9a07a, 0x9a5a48, 0xb98a68];
const PLASTER = [0xd9cdb4, 0xc7cfd2, 0xd8b99a, 0xbfc6b4];
const CARS = [0xb23a34, 0x3d62a0, 0xd8d8d4, 0x3f474d, 0xc9a23a];
const BOXES = [0x2f6ea8, 0xb8502f, 0x4c8a58];
/** Painted along edges that wheels come near: bright on ledges, white round roofs. */
const EDGE = 0xf2b622;
const COPING = 0xf3efe4;

/** A kit whose faces know what they are made of, with pictures laid out in metres. */
export class SkinKit extends Kit {
  private skins: number[] = [];
  private of: Skin = 'paint';

  skin(of: Skin): this {
    this.of = of;
    return this;
  }

  override add(g: BufferGeometry, m?: Matrix4): this {
    const own = g.getAttribute('skin') as BufferAttribute | undefined;
    const p = g.getAttribute('position'), e = m?.elements;
    for (let i = 0; i < p.count; i++)
      if (own) this.skins.push(own.getX(i), own.getY(i));
      else this.skins.push(SKIN[this.of], e ? e[1]! * p.getX(i) + e[5]! * p.getY(i) + e[9]! * p.getZ(i) + e[13]! : p.getY(i));
    return super.add(g, m);
  }

  /** A panel, corners anticlockwise from outside. `fit` lays a whole number of repeats from the first corner to the second and up. */
  face(a: P3, b: P3, c: P3, d: P3, fit?: readonly [number, number]): this {
    const n = this.vertices;
    this.quad(a, b, c, d, fit ? [0, 0, fit[0], fit[1]] : undefined);
    if (fit) return this;
    const size = REPEAT[this.of];
    const [nx, ny, nz] = [Math.abs(this.normal[n * 3]!), Math.abs(this.normal[n * 3 + 1]!), Math.abs(this.normal[n * 3 + 2]!)];
    for (const [i, p] of [a, b, c, d].entries()) {
      this.uv[(n + i) * 2] = (ny > 0.6 ? p[0] : nx > nz ? p[2] : p[0]) / size;
      this.uv[(n + i) * 2 + 1] = (ny > 0.6 ? p[2] : p[1]) / size;
    }
    return this;
  }

  /** An upright or lying block between two corners. No bottom. */
  block([x0, y0, z0]: P3, [x1, y1, z1]: P3): this {
    return this.face([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0])
      .face([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]).face([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1])
      .face([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]).face([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
  }

  override build(): BufferGeometry {
    return super.build().setAttribute('skin', new BufferAttribute(new Float32Array(this.skins), 2));
  }
}

interface Body { x: number; z: number; base: number; a: number; b: number }
/** Height of the top of an evenly sloping block. */
const topAt = (w: Body, z: number) => w.a + ((w.b - w.a) * (z + w.z)) / (2 * w.z);

/** The top, with a painted strip `edge` wide along its sides, and at its near and far end where asked. */
function top(k: SkinKit, w: Body, skin: Skin, colour: number, edge: number, paint: number, ends: readonly [boolean, boolean]): void {
  const [x, z] = [w.x - Math.min(edge, w.x * 0.45), w.z];
  const z0 = ends[0] ? -z + Math.min(edge, z * 0.45) : -z, z1 = ends[1] ? z - Math.min(edge, z * 0.45) : z;
  const strip = (xa: number, xb: number, za: number, zb: number) =>
    k.face([xa, topAt(w, za), za], [xa, topAt(w, zb), zb], [xb, topAt(w, zb), zb], [xb, topAt(w, za), za]);
  k.skin(skin).color(colour);
  strip(-x, x, z0, z1);
  if (edge <= 0) return;
  k.skin('paint').color(paint);
  strip(-w.x, -x, -z, z);
  strip(x, w.x, -z, z);
  if (ends[0]) strip(-x, x, -z, z0);
  if (ends[1]) strip(-x, x, z1, z);
}

/** Four walls up to the top, the uppermost `edge` of them painted like it. */
function sides(k: SkinKit, w: Body, skin: Skin, colour: number, edge: number, paint: number, under = false): void {
  const { x, z, base, a, b } = w;
  const wall = (drop0: number, drop1: number | null) => {
    const lo = (h: number) => (drop1 === null ? base : Math.max(base, h - drop1)), hi = (h: number) => Math.max(lo(h), h - drop0);
    k.face([x, lo(a), -z], [-x, lo(a), -z], [-x, hi(a), -z], [x, hi(a), -z]).face([-x, lo(b), z], [x, lo(b), z], [x, hi(b), z], [-x, hi(b), z])
      .face([x, lo(b), z], [x, lo(a), -z], [x, hi(a), -z], [x, hi(b), z]).face([-x, lo(a), -z], [-x, lo(b), z], [-x, hi(b), z], [-x, hi(a), -z]);
  };
  k.skin(skin).color(colour);
  wall(edge, null);
  if (edge > 0) {
    k.skin('paint').color(paint, 0.92);
    wall(0, edge);
  }
  if (under) k.skin(skin).color(colour, 0.6).face([-x, base, z], [-x, base, -z], [x, base, -z], [x, base, z]);
}

function building(k: SkinKit, w: Body, high: number, v: number): void {
  const { x, z, base } = w;
  const low = high < SHOPS.from;
  const brick = v % 2 === 0;
  // Decks for cars, sheds, then houses and offices.
  const upper: Skin = v === 4 ? 'garageBay' : low ? 'shutterBay' : v === 2 ? 'officeBay' : brick ? 'brickBay' : 'plasterBay';
  const tint = v === 4 ? 0xc9c5bb : (brick ? BRICK : PLASTER)[(v + Math.round(Math.abs(high))) % 4]!;
  const band = low ? 0.28 : 0.5;
  // The lowest floor is a little taller. Below the ground it just carries on.
  const floors = Math.max(1, Math.round((high - band) / 3.2)), first = low ? high - band : Math.min(SHOPS.floor, high - band), above = high - band - first;
  const walls: readonly (readonly [P3, P3, number])[] = [
    [[x, 0, -z], [-x, 0, -z], 2 * x], [[-x, 0, z], [x, 0, z], 2 * x], [[x, 0, z], [x, 0, -z], 2 * z], [[-x, 0, -z], [-x, 0, z], 2 * z],
  ];
  for (const [p, q, long] of walls) {
    const strip = (y0: number, y1: number, fit?: readonly [number, number]) => k.face([p[0], y0, p[2]], [q[0], y0, q[2]], [q[0], y1, q[2]], [p[0], y1, p[2]], fit);
    k.skin('concrete').color(0x8d8a83);
    strip(base, 0);
    k.skin(low ? upper : 'shopBay').color(tint);
    strip(0, first, [low ? Math.max(1, Math.round(long / 4)) : baysOf(long), 1]);
    if (above > 0.5) {
      k.skin(upper).color(tint);
      strip(first, first + above, [Math.max(1, Math.round(long / 3)), Math.max(1, floors - 1)]);
    }
    k.skin('paint').color(COPING, low ? 1 : 0.8);
    strip(high - band, high);
  }
  top(k, w, 'roof', v === 4 ? 0xc6c3bb : 0xb4aea3, low ? 0.3 : 0.45, COPING, [true, true]);
  if (low) return;
  // Out of a bike's reach: a ledge over the shops and a cornice, a wall round the roof, and what stands up there.
  const ring = (y: number, h: number, out: number, colour: number, k2 = 1) => {
    k.skin('paint').color(colour, k2);
    k.block([-x - out, y, -z - out], [x + out, y + h, -z]).block([-x - out, y, z], [x + out, y + h, z + out]).block([-x - out, y, -z], [-x, y + h, z]).block([x, y, -z], [x + out, y + h, z]);
    // Seen from below.
    k.color(colour, 0.35 * k2).face([-x - out, y, z + out], [-x - out, y, -z - out], [x + out, y, -z - out], [x + out, y, z + out]);
  };
  ring(first - 0.08, 0.2, 0.1, COPING, 0.8);
  ring(high - 0.12, 0.3, 0.22, COPING, 0.85);
  k.skin('paint').color(0xd2cdc2);
  k.block([-x, high, -z], [x, high + 0.8, -z + 0.35]).block([-x, high, z - 0.35], [x, high + 0.8, z]).block([-x, high, -z], [-x + 0.35, high + 0.8, z]).block([x - 0.35, high, -z], [x, high + 0.8, z]);
  const h = (i: number, n: number) => hash2(i + v * 7, Math.round(x * 13 + z * 5), n);
  // The head of the stairs, machines for air, and pipes between them.
  for (let i = 0; i < 6; i++) {
    const [cx, cz] = [(h(i, 1) - 0.5) * x * 1.4, (h(i, 2) - 0.5) * z * 1.6], s = i ? 0.5 + 0.7 * h(i, 3) : 1.5, tall = i ? 0.7 + 0.8 * h(i, 4) : 2.6;
    k.skin(i ? 'ribs' : 'concrete').color(i % 2 ? 0xb9bec2 : 0xb0aba0).block([cx - s, high, cz - s * 1.3], [cx + s, high + tall, cz + s * 1.3]);
    if (i % 2) k.skin('paint').color(0x3a3f44).bar([cx, high + tall, cz], [cx, high + tall + 0.12, cz], s * 0.62, s * 0.62, 10);
    else if (i) k.skin('paint').color(0x8f959a).bar([cx, high + 0.35, cz], [cx * 0.3, high + 0.35, cz * 0.4], 0.12, 0.12, 6);
  }
  // Now and then a water tank on legs, or a mast.
  const [tx, tz] = [(h(8, 1) - 0.5) * x, (h(8, 2) - 0.5) * z];
  if (h(8, 3) < 0.45) {
    k.skin('paint').color(0x4c5156);
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) k.bar([tx + a, high, tz + b], [tx + a * 0.9, high + 2.2, tz + b * 0.9], 0.07, 0.07, 5, true);
    k.skin('planks').color(0x9c7a58).bar([tx, high + 2.2, tz], [tx, high + 4.6, tz], 1.35, 1.3, 14).skin('paint').color(0x5b5148).bar([tx, high + 4.6, tz], [tx, high + 5.4, tz], 1.42, 0.05, 14);
  } else {
    k.skin('paint').color(0x9aa0a5).bar([tx, high, tz], [tx, high + 5.5, tz], 0.06, 0.03, 5, true);
    for (const y of [3.4, 4.2, 5]) k.bar([tx - 0.7, high + y, tz], [tx + 0.7, high + y, tz], 0.02, 0.02, 4, true);
  }
}

/** A small van: its roof is as long as it is, as that is where wheels stand. */
function van(k: SkinKit, x: number, high: number, z: number, body: number): void {
  const waist = high * 0.56, sill = 0.24;
  const shape = (inset: number, y0: number, y1: number, front0: number, front1: number) => {
    const w = x - inset;
    k.face([w, y0, -z + inset], [-w, y0, -z + inset], [-w, y1, -z + inset], [w, y1, -z + inset]).face([-w, y0, front0], [w, y0, front0], [w, y1, front1], [-w, y1, front1])
      .face([w, y0, front0], [w, y0, -z + inset], [w, y1, -z + inset], [w, y1, front1]).face([-w, y0, -z + inset], [-w, y0, front0], [-w, y1, front1], [-w, y1, -z + inset]);
  };
  k.skin('paint').color(body);
  shape(0, sill, waist, z, z);
  k.face([-x, waist, z - 0.06], [-x, waist, z], [x, waist, z], [x, waist, z - 0.06]);
  k.color(0x20262b);
  shape(0.03, waist, high - 0.1, z - 0.03, z - 0.2);
  k.color(body);
  shape(0, high - 0.1, high, z - 0.17, z - 0.2);
  k.face([-x, high, -z], [-x, high, z - 0.2], [x, high, z - 0.2], [x, high, -z]);
  // Posts between the windows.
  for (const p of [-z + 0.08, -z * 0.35, z * 0.3]) for (const s of [-1, 1]) k.block([s * x - 0.03, waist, p - 0.07], [s * x + 0.03, high - 0.1, p + 0.07]);
  k.color(0x24272a).block([-x - 0.02, sill, z - 0.1], [x + 0.02, sill + 0.2, z + 0.03]).block([-x - 0.02, sill, -z - 0.03], [x + 0.02, sill + 0.2, -z + 0.1]);
  for (const s of [-1, 1]) {
    k.color(0xfff4d8).box([0.3, 0.16, 0.04], [s * (x - 0.26), waist - 0.2, z + 0.005]).color(0xb01c18).box([0.14, 0.28, 0.04], [s * (x - 0.12), waist - 0.2, -z - 0.005]);
    for (const e of [-1, 1]) k.color(0x17181a).bar([s * (x - 0.2), 0.31, e * z * 0.62], [s * (x + 0.012), 0.31, e * z * 0.62], 0.31, 0.31, 14).color(0x9aa0a5).bar([s * (x - 0.1), 0.31, e * z * 0.62], [s * (x + 0.02), 0.31, e * z * 0.62], 0.17, 0.17, 10);
  }
}

/** `joined`: another block goes on from its near and its far end, so nothing marks an edge there. */
export function builtShape(p: Prop, theme: MapDef['theme'], joined: readonly [boolean, boolean] = [false, false]): SkinKit | null {
  if (!p.size) return null;
  const { wide, high, long } = p.size;
  const k = new SkinKit();
  const v = p.variant ?? 0;
  const lift = p.lift ?? 0;
  const w: Body = { x: wide / 2, z: long / 2, base: lift > 0 ? lift : Math.min(0, high) - 0.5, a: lift + high, b: lift + high + (p.rise ?? 0) };
  const pick = (list: readonly number[]) => list[v % list.length]!;
  const concrete = pick(CONCRETE);
  const ends = [!joined[0], !joined[1]] as const;
  switch (p.kind) {
    case 'streetlight':
      return k.color(0x4d5359).bar([0, 0, 0], [0, 0.9, 0], wide * 0.75, wide * 0.6, 10).bar([0, 0.8, 0], [0, high - 0.5, 0], wide * 0.45, wide * 0.3)
        .bar([0, high - 0.5, 0], [0, high, 0.6], wide * 0.3, wide * 0.25).bar([0, high, 0.6], [0, high + 0.06, 1.5], wide * 0.25, wide * 0.25)
        .box([0.3, 0.1, 0.7], [0, high + 0.05, 1.7]).color(0xfff2cc).box([0.22, 0.03, 0.55], [0, high - 0.01, 1.7]) as SkinKit;
    case 'car':
      van(k, w.x, high, w.z, pick(CARS));
      return k;
    case 'building':
      building(k, w, high, v);
      return k;
    case 'container': {
      const c = pick(BOXES);
      sides(k, w, 'ribs', c, 0.14, c);
      top(k, w, 'ribs', c, 0.12, COPING, [true, true]);
      // Corner posts, and the bars of the doors.
      k.skin('paint').color(c, 0.8);
      for (const x of [-1, 1]) for (const z of [-1, 1]) k.box([0.16, high - 0.02, 0.16], [x * (w.x - 0.075), high / 2 - 0.01, z * (w.z - 0.075)]);
      k.color(0xc9cdd0);
      for (const x of [-0.8, -0.3, 0.3, 0.8]) k.bar([x * w.x, 0.15, -w.z - 0.02], [x * w.x, high - 0.15, -w.z - 0.02], 0.02, 0.02, 5);
      return k;
    }
    case 'skip':
      sides(k, w, 'ribs', 0xd09a24, 0.12, 0xe6b23a);
      top(k, w, 'soil', 0x9a866c, 0.1, 0xe6b23a, [true, true]);
      return k;
    case 'plank':
      sides(k, w, 'planks', 0x9a7446, 0, 0, lift > 0);
      top(k, w, 'planks', 0xd0a468, 0.04, COPING, ends);
      return k;
    case 'bench':
      k.skin('planks').color(0xb98850);
      for (const [a, b] of [[-1, -0.38], [-0.31, 0.31], [0.38, 1]] as const) k.block([a * w.x, high - 0.07, -w.z], [b * w.x, high, w.z]);
      k.skin('paint').color(0x44494e);
      for (const z of [-0.75, 0.75]) k.block([-w.x * 0.8, -0.1, z * w.z - 0.04], [w.x * 0.8, high - 0.07, z * w.z + 0.04]);
      return k;
    case 'planter':
      sides(k, w, 'concrete', concrete, 0.07, COPING);
      top(k, w, 'soil', theme === 'desert' ? 0xb08c58 : 0x66803a, 0.14, COPING, [true, true]);
      return k;
    case 'rail':
      k.color(0xa4acb3).box([wide, 0.05, long], [0, high - 0.025, 0]);
      for (let z = -long / 2 + 0.1; z < long / 2; z += 1.4) k.box([0.04, high, 0.04], [0, high / 2, z]);
      return k;
    case 'ramp': {
      sides(k, w, 'concrete', concrete, 0.08, EDGE, lift > 0);
      // Marked along both sides and at the lip, not where wheels roll on.
      const edge = Math.min(0.16, wide * 0.12);
      top(k, w, 'grooves', 0xcfc9bb, edge, EDGE, [ends[0] && w.a > w.b, ends[1] && w.b > w.a]);
      return k;
    }
    default: {
      const step = long < 0.6;
      const edge = step ? 0.07 : wide > 2 ? 0.16 : Math.max(0.06, wide * 0.12);
      sides(k, w, 'concrete', concrete, Math.min(0.08, Math.max(0.03, high * 0.3)), EDGE, lift > 0);
      top(k, w, 'concrete', 0xc9c4b8, edge, EDGE, ends);
      return k;
    }
  }
}
