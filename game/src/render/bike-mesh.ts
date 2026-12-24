/** The bike's shape, bone by bone. Each piece is written in the space of the bone that carries it. */
import { Matrix4, Vector3 } from 'three';
import type { P3 } from './kit.ts';
import { ModelKit, type Finish } from './model-kit.ts';

export type Engine = 'two-stroke' | 'four-stroke' | 'electric';
export const TYRE_SECTION = 0.05;

/** Bones of the bike; the rider's follow on. */
export const BONE = {
  body: 0, steering: 1, fork: 2, frontWheel: 3, swingarm: 4, rearWheel: 5, shock: 6, rider: 7,
} as const;

/** Where things hang together, in body space at rest. */
export interface Layout {
  head: Vector3;
  axis: Vector3;
  forkLength: number;
  pivot: Vector3;
  rearAxle: Vector3;
  frontAxle: Vector3;
  shockLow: Vector3;
  shockTop: Vector3;
}

const F = {
  plastic: { color: 0xffffff, rough: 0.48, tint: 'plastic' },
  trim: { color: 0xffffff, rough: 0.5, tint: 'trim' },
  black: { color: 0x101113, rough: 0.45 },
  matt: { color: 0x18191b, rough: 0.85 },
  rubber: { color: 0x141414, rough: 0.92 },
  alloy: { color: 0xb9bec4, rough: 0.34, metal: 0.85 },
  frame: { color: 0x8f959c, rough: 0.42, metal: 0.8 },
  steel: { color: 0xd3d7db, rough: 0.18, metal: 0.95 },
  cast: { color: 0x5b5f64, rough: 0.55, metal: 0.6 },
  pipe: { color: 0xa39a8c, rough: 0.26, metal: 0.9 },
  gold: { color: 0xc9983a, rough: 0.28, metal: 0.85 },
  orange: { color: 0xff6a10, rough: 0.4 },
  disc: { color: 0xa9adb2, rough: 0.3, metal: 0.9 },
} as const satisfies Record<string, Finish>;

function wheel(k: ModelKit, radius: number, rear: boolean, fine: boolean): void {
  const t = TYRE_SECTION, w = rear ? 0.062 : 0.044, seg = fine ? 44 : 22;
  const carcass = radius - 0.014, hoop = radius - t;
  k.use(F.rubber).dirt(rear ? 'rearWheel' : 'frontWheel', 1);
  // The carcass is a touch inside the tread; the knobs reach the full radius.
  const round: [number, number][] = [];
  for (let i = 0; i <= 10; i++) {
    const a = -2.35 + (4.7 * i) / 10;
    round.push([Math.sin(a) * w, hoop - 0.006 + Math.cos(a) * (carcass - hoop + 0.006)]);
  }
  k.turned(round, seg);
  const sets = fine ? (rear ? 38 : 42) : 20;
  const m = new Matrix4(), tilt = new Matrix4();
  const knob = (a: number, x: number, lean: number, size: P3, r: number) => {
    m.makeRotationX(a).multiply(tilt.makeRotationZ(-lean));
    // Out along the lean from the middle of the tyre's section.
    const c = new Vector3(Math.sin(lean) * r + x, hoop + Math.cos(lean) * r - size[1] / 2, 0).applyMatrix4(tilt.makeRotationX(a));
    k.add(knobShape(size), m.setPosition(c));
  };
  for (let i = 0; i < sets; i++) {
    const a = (i / sets) * Math.PI * 2, half = Math.PI / sets;
    const deep = rear ? 0.03 : 0.022, long = (Math.PI * 2 * radius) / sets;
    if (!fine) {
      knob(a, 0, 0, [w * 1.7, 0.03, long * 0.5], t - 0.001);
      continue;
    }
    // Middle row in twos and threes, shoulders and side knobs set back between them.
    if (i % 2) knob(a, 0, 0, [w * 0.72, 0.022, deep], t - 0.0005);
    else for (const s of [-1, 1]) knob(a, 0, s * 0.3, [w * 0.4, 0.022, deep], t);
    for (const s of [-1, 1]) knob(a + half, 0, s * 0.72, [w * 0.34, 0.02, deep * 1.05], t + 0.002);
    for (const s of [-1, 1]) knob(a + (i % 2) * half, 0, s * 1.16, [w * 0.26, 0.018, deep * 1.1], w + (rear ? -0.003 : 0.003));
  }
  // Rim, spokes and hub.
  const rim = radius - (rear ? 0.082 : 0.074);
  k.use(rear ? F.black : F.black).dirt(rear ? 'rearWheel' : 'frontWheel', 0.75);
  const rw = w * 0.62;
  k.turned([[-rw, rim + 0.012], [-rw, rim - 0.004], [-rw * 0.6, rim - 0.014], [rw * 0.6, rim - 0.014], [rw, rim - 0.004], [rw, rim + 0.012]], seg);
  const hub = rear ? 0.045 : 0.032, wide = rear ? 0.055 : 0.05;
  k.use(F.steel).dirt(rear ? 'rearWheel' : 'frontWheel', 0.6);
  const spokes = fine ? 32 : 12;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2, side = i % 2 ? 1 : -1, swing = (i % 4 < 2 ? 1 : -1) * 0.42;
    k.bar([side * wide * 0.75, Math.cos(a - swing) * hub, Math.sin(a - swing) * hub],
      [side * rw * 0.2, Math.cos(a) * (rim - 0.012), Math.sin(a) * (rim - 0.012)], fine ? 0.0024 : 0.004, undefined, fine ? 4 : 3, true);
  }
  k.use(F.gold).turned([[-wide, 0.012], [-wide, hub + 0.008], [-wide * 0.72, hub + 0.008], [-wide * 0.5, hub - 0.012], [wide * 0.5, hub - 0.012],
    [wide * 0.72, hub + 0.008], [wide, hub + 0.008], [wide, 0.012]], fine ? 18 : 8);
  // Disc: on the left in front, on the right behind.
  const x = (rear ? -1 : 1) * (wide + 0.012), r = rear ? 0.115 : 0.132;
  k.use(F.disc);
  if (fine) {
    const wave = (i: number) => 1 + 0.035 * Math.sin((i / 48) * Math.PI * 2 * 8);
    for (const s of [-1, 1])
      k.sheet(48, 1, (i, j) => {
        const a = (i / 48) * Math.PI * 2, q = j ? r * wave(i) : r * 0.72;
        return [x + s * 0.002, Math.cos(a) * q, Math.sin(a) * q];
      }, true, new Vector3(s, 0, 0));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      k.bar([x, Math.cos(a) * hub, Math.sin(a) * hub], [x, Math.cos(a + 0.4) * r * 0.76, Math.sin(a + 0.4) * r * 0.76], 0.006, undefined, 4);
    }
  } else k.bar([x - 0.002, 0, 0], [x + 0.002, 0, 0], r, r, 14);
  if (rear) {
    // Sprocket on the left.
    k.use(F.gold);
    const teeth = fine ? 48 : 16;
    for (const s of [-1, 1])
      k.sheet(teeth, 1, (i, j) => {
        const a = (i / teeth) * Math.PI * 2, q = j ? (i % 2 ? 0.105 : 0.098) : 0.066;
        return [0.075 + s * 0.003, Math.cos(a) * q, Math.sin(a) * q];
      }, true, new Vector3(s, 0, 0));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      k.bar([0.07, Math.cos(a) * hub, Math.sin(a) * hub], [0.075, Math.cos(a) * 0.075, Math.sin(a) * 0.075], 0.007, undefined, 4);
    }
  }
}

/** Five sides of a block, narrower at the top; the bottom is never seen. */
function knobShape([w, h, d]: P3) {
  const kit = new ModelKit();
  const a = w / 2, c = d / 2, t = 0.82, y0 = -h / 2, y1 = h / 2;
  const low: P3[] = [[-a, y0, c], [a, y0, c], [a, y0, -c], [-a, y0, -c]];
  const top: P3[] = low.map(([x, , z]) => [x * t, y1, z * t]);
  kit.quad(top[0]!, top[1]!, top[2]!, top[3]!);
  for (let i = 0; i < 4; i++) kit.quad(low[i]!, low[(i + 1) % 4]!, top[(i + 1) % 4]!, top[i]!);
  const g = kit.build();
  g.deleteAttribute('color');
  return g;
}

/** Between two points as a flat bar, `w` across the bike and `h` deep. */
function beam(k: ModelKit, a: P3, b: P3, w: number, h: number, w2 = w, h2 = h): void {
  const d = new Vector3(...b).sub(new Vector3(...a));
  const side = new Vector3(1, 0, 0).addScaledVector(d, -d.x / d.lengthSq()).normalize();
  const up = d.clone().normalize().cross(side);
  const ring = (c: P3, hw: number, hh: number): P3[] => ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([s, t]) => [
    c[0] + side.x * s * hw + up.x * t * hh, c[1] + side.y * s * hw + up.y * t * hh, c[2] + side.z * s * hw + up.z * t * hh]);
  const p = ring(a, w / 2, h / 2), q = ring(b, w2 / 2, h2 / 2);
  for (let i = 0; i < 4; i++) k.quad(p[i]!, p[(i + 1) % 4]!, q[(i + 1) % 4]!, q[i]!);
  k.quad(p[3]!, p[2]!, p[1]!, p[0]!).quad(q[0]!, q[1]!, q[2]!, q[3]!);
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const bump = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Half width of the bodywork, seen from the side: wide at the shrouds, slim between the rider's knees. */
function flank(z: number, y: number): number {
  const wide = lerp(0.1, 0.185, bump(0.02, 0.3, z));
  const low = (0.09 * Math.max(0, 0.82 - y)) / 0.2;
  const tail = z < -0.12 ? 0.03 * bump(-0.12, -0.4, z) : 0;
  return wide - low * bump(0, 0.3, z) - Math.max(0, y - 0.93) * 0.35 + tail - 0.02 * bump(0.3, 0.42, z);
}

function engineOf(k: ModelKit, engine: Engine, fine: boolean): void {
  const round = fine ? 20 : 10;
  k.dirt('under', 0.8);
  if (engine === 'electric') {
    // Motor low at the swingarm, battery filling the frame above and ahead of it.
    k.use(F.cast).turned([[-0.105, 0.02], [-0.105, 0.095], [-0.09, 0.108], [0.09, 0.108], [0.105, 0.095], [0.105, 0.02]], round, [0, 0.445, -0.03]);
    k.use(F.alloy);
    if (fine) for (let i = 0; i < 9; i++) k.turned([[-0.072 + i * 0.018, 0.105], [-0.072 + i * 0.018, 0.12], [-0.066 + i * 0.018, 0.12], [-0.066 + i * 0.018, 0.105]], round, [0, 0.445, -0.03]);
    k.use(F.orange).turned([[0.105, 0.02], [0.112, 0.022], [0.112, 0.05], [0.105, 0.052]], round, [0, 0.445, -0.03]);
    k.dirt('under', 0.55).use(F.matt);
    k.loft([
      { at: [0, 0.4, 0.17], w: 0.1, d: 0.085, square: 6 }, { at: [0, 0.46, 0.185], w: 0.118, d: 0.12, square: 6 },
      { at: [0, 0.74, 0.21], w: 0.118, d: 0.15, square: 6 }, { at: [0, 0.8, 0.21], w: 0.1, d: 0.13, square: 6 },
    ], fine ? 24 : 10);
    k.use(F.alloy);
    if (fine) for (let i = 0; i < 7; i++) for (const s of [-1, 1]) k.box([0.008, 0.24, 0.014], [s * 0.121, 0.6, 0.1 + i * 0.034], [0.09, 0, 0]);
    k.use(F.orange).pipe([[0.05, 0.44, 0.06], [0.085, 0.53, 0.05], [0.07, 0.62, 0.07]], 0.011, 6, 4).pipe([[-0.05, 0.44, 0.06], [-0.085, 0.53, 0.05], [-0.07, 0.62, 0.07]], 0.011, 6, 4);
    k.use(F.black).box([0.17, 0.1, 0.16], [0, 0.72, -0.05], [0.2, 0, 0]);
    return;
  }
  const big = engine === 'four-stroke' ? 1 : 0;
  // Cases, with a clutch cover on the right and the ignition on the left.
  k.use(F.cast).loft([
    { at: [0, 0.35, 0.02], w: 0.085, d: 0.14, square: 4 }, { at: [0, 0.39, 0.02], w: 0.115, d: 0.185, square: 4 },
    { at: [0, 0.5, 0.01], w: 0.12, d: 0.19, square: 4 }, { at: [0, 0.57, 0.04], w: 0.095, d: 0.15, square: 4 },
  ], fine ? 22 : 10);
  k.use(F.alloy).turned([[-0.11, 0.105], [-0.135, 0.1], [-0.145, 0.085], [-0.146, 0.001]], round, [0, 0.45, -0.05]);
  k.turned([[0.11, 0.085], [0.135, 0.08], [0.143, 0.066], [0.144, 0.001]], round, [0, 0.45, 0.06]);
  if (fine)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      k.use(F.steel).bar([-0.135, 0.45 + Math.cos(a) * 0.094, -0.05 + Math.sin(a) * 0.094], [-0.146, 0.45 + Math.cos(a) * 0.094, -0.05 + Math.sin(a) * 0.094], 0.006, undefined, 6);
    }
  // Barrel and head, leaning forward.
  const up = new Vector3(0, 0.94, 0.34), at = (d: number): P3 => [0, 0.55 + up.y * d, 0.055 + up.z * d];
  const tall = 0.15 + 0.07 * big;
  k.dirt('under', 0.5).use(F.cast).bar(at(0), at(tall), 0.066, 0.066, 4 * (fine ? 4 : 2));
  k.use(F.alloy);
  const fins = fine ? 8 : 3;
  for (let i = 0; i < fins; i++) k.box([0.158, 0.007, 0.165], at(0.02 + (tall * i) / fins), [0.35, 0, 0]);
  k.use(big ? F.gold : F.alloy).box([0.13 + 0.03 * big, 0.055 + 0.03 * big, 0.14], at(tall + 0.03), [0.35, 0, 0]);
  k.use(F.black).bar(at(tall + 0.05), at(tall + 0.09), 0.011, 0.013, 6);
  if (big) {
    // Slim header round the right side, and a fat silencer.
    k.dirt('under', 0.45).use(F.pipe).pipe([[0, 0.7, 0.2], [-0.03, 0.68, 0.3], [-0.1, 0.6, 0.31], [-0.135, 0.58, 0.18], [-0.125, 0.66, -0.02], [-0.12, 0.76, -0.2], [-0.13, 0.82, -0.36]], 0.021, fine ? 10 : 6, fine ? 6 : 3);
    k.dirt('rear', 0.5).use(F.alloy).pipe([[-0.135, 0.82, -0.36], [-0.14, 0.84, -0.42], [-0.142, 0.87, -0.7], [-0.142, 0.875, -0.74]], (t) => (t < 0.12 ? 0.026 : t > 0.94 ? 0.03 : 0.052), fine ? 14 : 8, 6);
    k.use(F.black).bar([-0.142, 0.876, -0.735], [-0.142, 0.882, -0.79], 0.036, 0.026, fine ? 12 : 8);
  } else {
    // The two-stroke's swollen chamber sweeps out in front and back along the right side.
    k.dirt('under', 0.45).use(F.pipe).pipe([[0, 0.64, 0.17], [-0.02, 0.6, 0.27], [-0.07, 0.48, 0.32], [-0.125, 0.45, 0.22], [-0.135, 0.56, 0.08], [-0.12, 0.7, -0.06], [-0.12, 0.79, -0.24], [-0.125, 0.82, -0.38]],
      (t) => 0.02 + 0.046 * bump(0.08, 0.36, t) * (1 - bump(0.52, 0.86, t)), fine ? 14 : 7, fine ? 6 : 3);
    k.dirt('rear', 0.5).use(F.alloy).pipe([[-0.125, 0.82, -0.36], [-0.13, 0.83, -0.41], [-0.135, 0.865, -0.64], [-0.135, 0.868, -0.67]], (t) => (t < 0.12 ? 0.018 : t > 0.94 ? 0.02 : 0.034), fine ? 12 : 7, 6);
    k.use(F.black).bar([-0.135, 0.868, -0.665], [-0.135, 0.874, -0.72], 0.017, 0.014, 8);
  }
  // Carburettor and boot.
  k.use(F.matt).dirt('under', 0.5).pipe([[0, 0.66, -0.0], [0, 0.69, -0.09], [0, 0.74, -0.2]], 0.032, 8, 3);
}

/** Pages of the printed sheet, as [u0, v0, u1, v1]. */
export const SHEET = { plate: [0, 0.5, 0.5, 1], shroud: [0, 0, 0.5, 0.5], back: [0.5, 0.25, 1, 1] } as const;

export function buildBike(k: ModelKit, l: Layout, engine: Engine, fine: boolean): void {
  const n = fine ? 14 : 8;
  const { head } = l;
  // ---- Frame and what is bolted to it ----
  k.on(BONE.body).dirt('under', 0.55);
  engineOf(k, engine, fine);
  k.use(F.frame).dirt('under', 0.6);
  for (const s of [-1, 1]) {
    beam(k, [s * 0.028, head.y - 0.05, head.z - 0.03], [s * 0.112, 0.8, 0.12], 0.028, 0.085, 0.03, 0.07);
    beam(k, [s * 0.112, 0.81, 0.13], [s * 0.112, l.pivot.y + 0.1, l.pivot.z], 0.03, 0.07, 0.034, 0.08);
    beam(k, [s * 0.112, l.pivot.y + 0.13, l.pivot.z], [s * 0.1, 0.36, l.pivot.z + 0.03], 0.034, 0.08, 0.03, 0.05);
    k.pipe([[s * 0.02, head.y - 0.14, head.z - 0.01], [s * 0.035, 0.62, 0.36], [s * 0.06, 0.37, 0.27], [s * 0.075, 0.325, 0.14], [s * 0.08, 0.33, -0.1], [s * 0.09, 0.42, l.pivot.z]], 0.016, fine ? 8 : 5, 4);
    k.pipe([[s * 0.09, 0.82, 0.02], [s * 0.075, 0.86, -0.3], [s * 0.06, 0.9, -0.62]], 0.012, 6, 3).pipe([[s * 0.1, 0.6, -0.15], [s * 0.085, 0.72, -0.34], [s * 0.065, 0.88, -0.56]], 0.011, 6, 3);
    // Pegs and their brackets.
    k.use(F.cast).box([0.045, 0.03, 0.05], [s * 0.125, 0.4, -0.1]).use(F.steel).dirt('under', 0.95);
    k.box([0.095, 0.014, 0.052], [s * 0.19, 0.408, -0.085]);
    if (fine) for (let i = 0; i < 5; i++) for (const e of [-1, 1]) k.box([0.006, 0.012, 0.006], [s * (0.152 + i * 0.019), 0.42, -0.085 + e * 0.021]);
    k.use(F.frame).dirt('under', 0.6);
  }
  k.use(F.matt).box([0.21, 0.012, 0.36], [0, 0.318, 0.06]).box([0.17, 0.012, 0.14], [0, 0.352, 0.28], [-0.55, 0, 0]);
  k.use(F.frame).bar([0, head.y - 0.15, head.z + 0.004], [0, head.y + 0.03, head.z - 0.01], 0.034, undefined, n);
  // Gear lever on the left, brake pedal on the right.
  k.use(F.alloy).pipe([[0.15, 0.4, 0.0], [0.16, 0.385, 0.07], [0.165, 0.4, 0.14]], 0.008, 6, 3).bar([0.15, 0.4, 0.14], [0.2, 0.4, 0.14], 0.011, undefined, 6);
  k.pipe([[-0.14, 0.38, -0.06], [-0.155, 0.37, 0.05], [-0.155, 0.39, 0.13]], 0.008, 6, 3).box([0.03, 0.01, 0.05], [-0.16, 0.398, 0.14]);

  // Airbox, radiators.
  k.use(F.matt).dirt('rear', 0.5).loft([
    { at: [0, 0.78, -0.14], w: 0.08, d: 0.09, square: 5 }, { at: [0, 0.8, -0.36], w: 0.09, d: 0.1, square: 5 }, { at: [0, 0.87, -0.56], w: 0.07, d: 0.04, square: 5 },
  ], 12, 'z');
  if (engine !== 'electric')
    for (const s of [-1, 1]) {
      k.use(F.cast).dirt('front', 0.6).box([0.075, 0.25, 0.03], [s * 0.115, 0.79, 0.3], [-0.2, s * 0.25, 0]);
      if (fine) for (let i = 0; i < 8; i++) k.use(F.black).box([0.07, 0.006, 0.034], [s * 0.115, 0.69 + i * 0.028, 0.32 - (i - 3.5) * 0.0055], [-0.2, s * 0.25, 0]);
    }
  // Tank between the knees, with its cap; the seat runs up onto it.
  k.use(engine === 'electric' ? F.matt : F.trim).dirt('rear', 0.25).loft([
    { at: [0, 0.875, 0.33], w: 0.055, d: 0.05, square: 3 }, { at: [0, 0.885, 0.28], w: 0.105, d: 0.075, square: 3 },
    { at: [0, 0.89, 0.16], w: 0.112, d: 0.08, square: 3 }, { at: [0, 0.875, 0], w: 0.095, d: 0.07, square: 3 }, { at: [0, 0.87, -0.12], w: 0.08, d: 0.05, square: 3 },
  ], n, 'z');
  k.use(F.black).bar([0, 0.955, 0.235], [0, 0.978, 0.24], 0.028, 0.026, n);
  k.use({ color: 0x1b1c1f, rough: 0.8 }).dirt('rear', 0.35).loft([
    { at: [0, 0.95, 0.2], w: 0.035, d: 0.014, square: 2.6 }, { at: [0, 0.952, 0.14], w: 0.062, d: 0.026, square: 2.8 },
    { at: [0, 0.938, 0.0], w: 0.074, d: 0.034, square: 3 }, { at: [0, 0.926, -0.18], w: 0.085, d: 0.036, square: 3 },
    { at: [0, 0.932, -0.38], w: 0.092, d: 0.036, square: 3 }, { at: [0, 0.955, -0.58], w: 0.076, d: 0.03, square: 3 }, { at: [0, 0.968, -0.66], w: 0.05, d: 0.016, square: 3 },
  ], fine ? 18 : 10, 'z');
  if (fine) for (let i = 0; i < 7; i++) k.use(F.trim).box([0.15 + 0.004 * i, 0.004, 0.008], [0, 0.9725 - 0.0025 * i + (i > 4 ? 0.004 * (i - 4) : 0), -0.04 - i * 0.07], [0.02, 0, 0]);

  // Plastics.
  // Read from outside, forward is to the left on the left side and to the right on the other.
  const page = ([u0, v0, u1, v1]: readonly number[], z0: number, z1: number, y0: number, y1: number) => (p: Vector3): [number, number] => {
    const t = (p.z - z0) / (z1 - z0);
    return [lerp(u0! + 0.004, u1! - 0.004, Math.min(1, Math.max(0, p.x > 0 ? 1 - t : t))), lerp(v0! + 0.004, v1! - 0.004, Math.min(1, Math.max(0, (p.y - y0) / (y1 - y0))))];
  };
  k.use(F.plastic).dirt('front', (p) => 0.35 + 0.5 * bump(0.85, 0.6, p.y)).print(page(SHEET.shroud, -0.1, 0.46, 0.56, 1));
  k.panel([[0.45, 0.93], [0.4, 0.76], [0.31, 0.6], [0.24, 0.585], [0.13, 0.72], [-0.02, 0.8], [-0.09, 0.9], [0.06, 0.93], [0.2, 0.965], [0.36, 0.975]], (z, y) => flank(z, y) + 0.012);
  k.use(F.trim).dirt('rear', (p) => 0.4 + 0.5 * bump(0.9, 0.7, p.y)).print(null);
  // Number side plates.
  k.print(page(SHEET.plate, -0.6, -0.1, 0.55, 1.0));
  k.panel([[-0.08, 0.89], [-0.1, 0.78], [-0.24, 0.66], [-0.42, 0.7], [-0.55, 0.86], [-0.6, 0.93], [-0.36, 0.905]], (z, y) => flank(z, y) + 0.008);
  k.print(null);
  k.use(F.plastic).dirt('rear', (p) => 0.5 + 0.4 * bump(-0.6, -1, p.z) + 0.3 * (p.y < 0.93 ? 1 : 0));
  k.shell([
    { z: -0.5, y: 0.93, half: 0.098, droop: 0.06 }, { z: -0.62, y: 0.965, half: 0.108, droop: 0.06 }, { z: -0.78, y: 1.0, half: 0.108, droop: 0.045 },
    { z: -0.94, y: 1.032, half: 0.1, droop: 0.032 }, { z: -1.05, y: 1.045, half: 0.085, droop: 0.022 }, { z: -1.09, y: 1.046, half: 0.055, droop: 0.012 },
  ], fine ? 10 : 6);
  k.use(F.matt).shell([{ z: -0.52, y: 0.88, half: 0.07, droop: 0.02 }, { z: -0.7, y: 0.945, half: 0.07, droop: 0.02 }, { z: -0.9, y: 0.99, half: 0.06, droop: 0.01 }], 4);

  // ---- Bars and everything that turns with them, from the steering head ----
  k.on(BONE.steering).dirt('front', 0.35);
  const a = l.axis;
  const along = (x: number, d: number, off = 0): P3 => [x, a.y * d + off * 0.44, a.z * d + off * 0.9];
  for (const d of [0.035, -0.15]) {
    k.use(F.alloy);
    beam(k, along(-0.125, d), along(0.125, d), 0.05, 0.028);
    for (const s of [-1, 1]) k.bar(along(s * 0.1, d - 0.018), along(s * 0.1, d + 0.018), 0.036, undefined, n);
  }
  for (const s of [-1, 1]) {
    k.use(F.black).dirt('front', 0.5).bar(along(s * 0.1, -0.36), along(s * 0.1, 0.075), 0.0265, undefined, n);
    k.use(F.gold).bar(along(s * 0.1, 0.075), along(s * 0.1, 0.09), 0.024, undefined, n);
    k.use(F.alloy).dirt('front', 0.2).bar(along(s * 0.035, 0.05), [s * 0.035, 0.115, 0.018], 0.014, undefined, 8);
  }
  const bend: P3[] = [[-0.4, 0.142, -0.062], [-0.24, 0.158, -0.035], [-0.13, 0.15, 0.012], [-0.06, 0.12, 0.022], [0.06, 0.12, 0.022], [0.13, 0.15, 0.012], [0.24, 0.158, -0.035], [0.4, 0.142, -0.062]];
  k.use(F.black).pipe(bend, 0.0135, fine ? 10 : 6, 4);
  k.use(F.plastic).loft([{ at: [0, 0.128, 0.02], w: 0.055, d: 0.024, square: 4 }, { at: [0, 0.185, 0.02], w: 0.075, d: 0.022, square: 4 }], 12);
  for (const s of [-1, 1]) {
    k.use(F.matt).bar([s * 0.265, 0.156, -0.04], [s * 0.4, 0.142, -0.063], 0.018, 0.017, n);
    k.bar([s * 0.262, 0.1565, -0.039], [s * 0.27, 0.156, -0.04], 0.027, undefined, n);
    k.use(F.alloy).pipe([[s * 0.225, 0.158, -0.02], [s * 0.26, 0.152, 0.022], [s * 0.385, 0.134, 0.0]], 0.0065, 6, 4).box([0.035, 0.03, 0.035], [s * 0.225, 0.16, -0.022]);
    // Hand guards.
    k.use(F.plastic).dirt('front', 0.6).sheet(6, 3, (i, j) => {
      const t = i / 6;
      return [s * (0.21 + 0.21 * t), 0.115 + 0.062 * (j / 3) + 0.02 * Math.sin(t * Math.PI), 0.03 + 0.045 * Math.sin((0.15 + t * 0.8) * Math.PI)];
    }, false, new Vector3(0, 0, 1));
    k.sheet(6, 3, (i, j) => {
      const t = i / 6;
      return [s * (0.21 + 0.21 * t), 0.115 + 0.062 * (j / 3) + 0.02 * Math.sin(t * Math.PI), 0.026 + 0.045 * Math.sin((0.15 + t * 0.8) * Math.PI)];
    }, false, new Vector3(0, 0, -1));
    k.dirt('front', 0.2);
  }
  k.use(F.matt).pipe([[-0.2, 0.158, -0.01], [-0.1, 0.13, 0.09], [-0.05, 0.0, 0.1]], 0.005, 5, 4).pipe([[0.2, 0.158, -0.01], [0.12, 0.14, 0.09], [0.06, -0.05, 0.09]], 0.005, 5, 4);
  // Number plate.
  k.use(F.trim).dirt('front', 0.6).print((p) => [lerp(0.02, 0.48, (0.115 + p.x) / 0.23), lerp(0.52, 0.98, (p.y + 0.1) / 0.24)]);
  const plate = (i: number, j: number, back: number): P3 => {
    const v = j / 4, w = 0.115 * (0.72 + 0.5 * Math.sin((0.2 + v * 0.62) * Math.PI)) * 0.86, s = i / 6 * 2 - 1;
    return [s * w, -0.1 + 0.24 * v, 0.125 - 0.05 * v - 0.028 * s * s - back];
  };
  k.sheet(6, 4, (i, j) => plate(i, j, 0), false, new Vector3(0, 0, 1)).print(null).sheet(6, 4, (i, j) => plate(i, j, 0.006), false, new Vector3(0, 0, -1));
  // Front fender, under the lower clamp and clear of the wheel at full travel.
  const f = (z: number, y: number, half: number, droop: number) => ({ z: z - head.z, y: y - head.y, half, droop });
  k.use(F.plastic).dirt('front', (p) => 0.55 + 0.35 * bump(0.1, 0.6, p.z));
  k.shell([f(0.3, 0.775, 0.05, 0.03), f(0.4, 0.86, 0.062, 0.035), f(0.55, 0.905, 0.072, 0.04), f(0.75, 0.922, 0.077, 0.04), f(0.95, 0.9, 0.073, 0.032), f(1.1, 0.855, 0.06, 0.022), f(1.17, 0.825, 0.036, 0.01)], fine ? 10 : 6);

  // ---- Sliding part of the fork, from the axle ----
  k.on(BONE.fork).dirt('front', 0.75);
  const low = (x: number, d: number, off = 0): P3 => [x, a.y * d - a.z * off, a.z * d + a.y * off];
  for (const s of [-1, 1]) {
    k.use(F.steel).dirt('front', 0.35).bar(low(s * 0.1, 0.06), low(s * 0.1, 0.52), 0.0215, undefined, n);
    k.use(F.cast).dirt('front', 0.8).bar(low(s * 0.1, -0.03), low(s * 0.1, 0.085), 0.029, 0.025, n);
    k.use(F.plastic).dirt('front', 0.85);
    for (const [back, dir] of [[0, 1], [0.004, -1]] as const)
      k.sheet(6, 5, (i, j) => {
        const t = -1.35 + (2.7 * i) / 6, r = 0.035 - back;
        const [, y, z] = low(0, 0.04 + 0.3 * (j / 5), 0.004 + Math.cos(t) * r);
        return [s * 0.1 + Math.sin(t) * r, y, z];
      }, false, new Vector3(0, 0.3 * dir, dir));
  }
  k.use(F.alloy).bar([-0.125, 0, 0], [0.13, 0, 0], 0.013, undefined, 8);
  k.use(F.black).loft([{ at: low(0.082, 0.1, -0.075), w: 0.024, d: 0.03, square: 4 }, { at: low(0.082, 0.17, -0.075), w: 0.024, d: 0.03, square: 4 }], 10);

  // ---- Swingarm, from its pivot straight back to the axle ----
  k.on(BONE.swingarm).dirt('under', 0.85);
  const long = l.rearAxle.distanceTo(l.pivot);
  k.use(F.frame);
  for (const s of [-1, 1]) {
    beam(k, [s * 0.088, 0, 0.03], [s * 0.09, 0.008, -long * 0.45], 0.034, 0.075, 0.03, 0.085);
    beam(k, [s * 0.09, 0.008, -long * 0.45], [s * 0.096, 0, -long - 0.045], 0.03, 0.085, 0.026, 0.05);
    k.use(F.cast).box([0.03, 0.056, 0.05], [s * 0.098, 0, -long]).use(F.frame);
  }
  k.box([0.18, 0.065, 0.09], [0, 0.008, -0.12]).use(F.steel).bar([-0.13, 0, -long], [0.13, 0, -long], 0.014, undefined, 8);
  k.use(F.black).loft([{ at: [-0.075, 0.02, -long + 0.1], w: 0.022, d: 0.035, square: 4 }, { at: [-0.075, 0.085, -long + 0.09], w: 0.022, d: 0.035, square: 4 }], 10);
  // Chain: two runs of links between the sprockets, with a guide and slider.
  k.use(F.steel).dirt('under', 0.5);
  const links = fine ? 26 : 6;
  for (const s of [1, -1])
    for (let i = 0; i < links; i++) {
      const t = (i + 0.5) / links, y = s * lerp(0.036, 0.1, t);
      k.box([i % 2 ? 0.014 : 0.009, 0.011, (long / links) * 0.8], [0.075, y, 0.03 - (long + 0.03) * t], [s * 0.115, 0, 0]);
    }
  k.use(F.matt).box([0.03, 0.02, 0.2], [0.082, 0.052, -0.07], [0.12, 0, 0]).box([0.03, 0.06, 0.08], [0.075, -0.085, -long * 0.66]);

  // ---- Shock: from its lower eye along +Y, one unit long, stretched to fit ----
  k.on(BONE.shock).dirt('under', 0.55);
  const rest = l.shockTop.distanceTo(l.shockLow);
  k.use(F.steel).bar([0, 0, 0], [0, 0.7, 0], 0.011, undefined, 8).use(F.gold).bar([0, 0.55, 0], [0, 1, 0], 0.026, undefined, n);
  k.use(F.trim);
  const turns = 6.5;
  const coil: P3[] = [];
  for (let i = 0; i <= turns * 8; i++) {
    const c = (i / 8) * Math.PI * 2;
    coil.push([Math.cos(c) * 0.038, 0.14 + (0.68 * i) / (turns * 8), Math.sin(c) * 0.038]);
  }
  if (fine) k.pipe(coil, 0.0065 / Math.sqrt(rest), 5, 1);
  else k.bar([0, 0.14, 0], [0, 0.82, 0], 0.04, undefined, 8);

  k.on(BONE.frontWheel);
  wheel(k, l.frontAxle.y, false, fine);
  k.on(BONE.rearWheel);
  wheel(k, l.rearAxle.y, true, fine);
}
