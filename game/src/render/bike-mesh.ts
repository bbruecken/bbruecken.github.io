/** The bike's shape, bone by bone. Each piece is written in the space of the bone that carries it. */
import { Matrix4, Vector3 } from 'three';
import { onPage, SHEET, type Page } from './decals.ts';
import type { P3 } from './kit.ts';
import { ModelKit, PART, type Finish } from './model-kit.ts';
import { GRIP_AT, type BarShape, type FenderShape, type GuardShape, type PackShape, type PipeShape, type RotorShape, type SpokeSet, type Tread } from './style.ts';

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

/** Sprocket radii and the length of one inner and one outer link, m. The rear sprocket holds a whole number of pairs. */
const PAIRS = 24;
export const CHAIN = { rear: 0.1, front: 0.036, pair: (Math.PI * 2 * 0.1) / PAIRS } as const;
/** How far a chain has run on, within one pair of links: beyond that it looks the same again. */
export function chainOffset(rearSpin: number): number {
  const pairs = (rearSpin / (Math.PI * 2)) * PAIRS;
  return (pairs - Math.floor(pairs)) * CHAIN.pair;
}

/** Where each `PART` is bolted on, in the space of its bone. The first is the way the steering turns. */
export function hingesOf(l: Layout, bars: BarShape = 'stock'): Vector3[] {
  const [gx, gy, gz] = GRIP_AT[bars];
  const at = (x: number, y: number, z: number) => new Vector3(x, y, z);
  const out = Object.keys(PART).map(() => at(0, 0, 0));
  out[0]!.copy(l.axis);
  out[PART.fender]!.set(0, 0.885 - l.head.y, 0.42 - l.head.z);
  out[PART.tail]!.set(0, 0.95, -0.56);
  out[PART.plate]!.set(0, -0.08, 0.12);
  out[PART.left]!.set(0.17, 0.8, 0.42);
  out[PART.right]!.set(-0.17, 0.8, 0.42);
  out[PART.tank]!.set(0, 0.89, 0.12);
  out[PART.leverLeft]!.set(0.225 + gx, 0.158 + gy, -0.02 + gz);
  out[PART.leverRight]!.set(-0.225 - gx, 0.158 + gy, -0.02 + gz);
  out[PART.chainRear]!.set(0, 0, -l.rearAxle.distanceTo(l.pivot));
  out[PART.chainFront]!.set(0, 0, 0.03);
  return out;
}

const F = {
  plastic: { color: 0xffffff, rough: 0.24, tint: 'plastic' },
  trim: { color: 0xffffff, rough: 0.28, tint: 'trim' },
  black: { color: 0x101113, rough: 0.45 },
  matt: { color: 0x18191b, rough: 0.85 },
  rubber: { color: 0x141414, rough: 0.92 },
  alloy: { color: 0xb9bec4, rough: 0.34, metal: 0.85 },
  frame: { color: 0xffffff, rough: 0.42, metal: 0.8, tint: 'frame' },
  steel: { color: 0xd3d7db, rough: 0.18, metal: 0.95 },
  cast: { color: 0x5b5f64, rough: 0.55, metal: 0.6 },
  pipe: { color: 0xffffff, rough: 0.26, metal: 0.85, tint: 'pipe' },
  can: { color: 0xffffff, rough: 0.34, metal: 0.8, tint: 'can' },
  gold: { color: 0xc9983a, rough: 0.28, metal: 0.85 },
  orange: { color: 0xff6a10, rough: 0.4 },
  brass: { color: 0xd0a24e, rough: 0.3, metal: 0.8 },
  hose: { color: 0x0c0d0e, rough: 0.6 },
  red: { color: 0xc4201c, rough: 0.45 },
  screen: { color: 0x0a1a24, rough: 0.08 },
  disc: { color: 0xc4c8cc, rough: 0.24, metal: 0.95 },
  // Painted as the rider has chosen.
  bar: { color: 0xffffff, rough: 0.4, metal: 0.35, tint: 'bar' },
  grip: { color: 0xffffff, rough: 0.85, tint: 'grip' },
  gripRib: { color: 0xffffff, rough: 0.9, tint: 'gripRib' },
  rim: { color: 0xffffff, rough: 0.36, metal: 0.4, tint: 'rim' },
  hub: { color: 0xffffff, rough: 0.28, metal: 0.8, tint: 'hub' },
  spokes: { color: 0xffffff, rough: 0.25, metal: 0.7, tint: 'spokes' },
  seat: { color: 0xffffff, rough: 0.8, tint: 'seat' },
  guard: { color: 0xffffff, rough: 0.24, tint: 'guard' },
  chain: { color: 0xffffff, rough: 0.4, metal: 0.65, tint: 'chain' },
  cover: { color: 0xffffff, rough: 0.42, metal: 0.75, tint: 'cover' },
  fork: { color: 0xffffff, rough: 0.4, metal: 0.3, tint: 'fork' },
  shock: { color: 0xffffff, rough: 0.28, metal: 0.85, tint: 'shock' },
  accent: { color: 0xffffff, rough: 0.4, tint: 'accent' },
  edge: { color: 0xffffff, rough: 0.24, tint: 'edge' },
} as const satisfies Record<string, Finish>;

function wheel(k: ModelKit, radius: number, rear: boolean, tread: Tread, fine: boolean, rotors: RotorShape, spokeSet: SpokeSet): void {
  const t = TYRE_SECTION, w = rear ? 0.062 : 0.044, seg = fine ? 44 : 22;
  const carcass = radius - 0.014, hoop = radius - t;
  k.use(F.rubber).dirt(rear ? 'rearWheel' : 'frontWheel', 1);
  // The carcass is a touch inside the tread; the knobs reach the full radius.
  const round: [number, number][] = [];
  for (let i = 0; i <= 10; i++) {
    const a = -2.35 + (4.7 * i) / 10;
    round.push([Math.sin(a) * w, hoop - 0.006 + Math.cos(a) * (carcass - hoop + 0.006)]);
  }
  // Its edges fold in behind the rim, or one could look into it.
  k.turned([[-w * 0.56, hoop - 0.016], ...round, [w * 0.56, hoop - 0.016]], seg);
  const sets = fine ? (rear ? 38 : 42) : 20;
  const m = new Matrix4(), tilt = new Matrix4();
  const knob = (a: number, x: number, lean: number, size: P3, r: number) => {
    m.makeRotationX(a).multiply(tilt.makeRotationZ(-lean));
    // Out along the lean from the middle of the tyre's section.
    const c = new Vector3(Math.sin(lean) * r + x, hoop + Math.cos(lean) * r - size[1] / 2, 0).applyMatrix4(tilt.makeRotationX(a));
    k.add(knobShape(size), m.setPosition(c));
  };
  if (tread === 'knobs' || (!fine && tread === 'blocks'))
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
  else if (tread === 'paddle' && rear) {
    // Tall scoops right across, with bare rubber between them.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      knob(a, 0, 0, [w * 0.9, 0.034, 0.013], t - 0.0008);
      for (const s of [-1, 1]) knob(a - 0.02, 0, s * 0.62, [w * 0.62, 0.03, 0.013], t);
      for (const s of [-1, 1]) knob(a - 0.04, 0, s * 1.12, [w * 0.4, 0.024, 0.013], w - 0.003);
    }
  } else if (tread === 'paddle') {
    // Its partner in front steers with ribs that run round.
    for (const [lean, wide] of [[0, 0.5], [0.72, 0.26], [-0.72, 0.26]] as const) {
      const out = Math.cos(lean) * t + hoop, x = Math.sin(lean) * t, h = (w * wide) / 2;
      k.turned([[x - h, out - 0.02], [x - h * 0.8, out - (lean < 0 ? 0.006 : 0.0012)], [x + h * 0.8, out - (lean > 0 ? 0.006 : 0.0012)], [x + h, out - 0.02]], seg);
    }
  } else if (tread === 'spikes') {
    // Tall, widely spaced knobs that bite into mud.
    const n = fine ? (rear ? 22 : 24) : 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, half = Math.PI / n;
      if (!fine) {
        knob(a, 0, 0, [w * 1.4, 0.036, 0.018], t + 0.005);
        continue;
      }
      knob(a, 0, 0, [w * 0.42, 0.034, 0.018], t + 0.005);
      for (const s of [-1, 1]) knob(a + half, 0, s * 0.68, [w * 0.3, 0.031, 0.018], t + 0.005);
      for (const s of [-1, 1]) knob(a, 0, s * 1.15, [w * 0.24, 0.026, 0.016], w + (rear ? 0.002 : 0.006));
    }
  } else {
    // Big flat blocks, close together.
    const n = rear ? 30 : 32;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, half = Math.PI / n, long = (Math.PI * 2 * radius) / n;
      for (const s of [-1, 1]) {
        knob(a, 0, s * 0.27, [w * 0.52, 0.022, long * 0.8], t);
        knob(a + half, 0, s * 0.78, [w * 0.46, 0.022, long * 0.74], t + 0.001);
        knob(a + half, 0, s * 1.2, [w * 0.26, 0.018, long * 0.74], w + (rear ? -0.003 : 0.003));
      }
    }
  }
  // What is printed on its sides: three strips round each, a hair above the rubber. Bare ones do not show.
  const strip = fine ? 14 : 7;
  for (const s of [-1, 1])
    for (let third = 0; third < 3; third++) {
      const point = (i: number, j: number): P3 => {
        const a = ((third + i / strip) / 3) * Math.PI * 2, b = 1.5 + 0.62 * (j / 3);
        const r = hoop - 0.006 + Math.cos(b) * (carcass - hoop + 0.006);
        return [s * (Math.sin(b) * w + 0.0012), Math.cos(a) * r, Math.sin(a) * r];
      };
      // Which third a point is in cannot be told from the point where two meet, so it is counted.
      let n = 0;
      k.print(() => {
        const i = n % (strip + 1), j = Math.floor(n / (strip + 1));
        n++;
        return onPage(SHEET.strip, s > 0 ? 1 - i / strip : i / strip, 1 - j / 3);
      }).sheet(strip, 3, point, false, new Vector3(s, 0, 0));
    }
  k.print(null);
  // Rim, spokes and hub.
  const rim = radius - (rear ? 0.082 : 0.074);
  k.use(F.rim).dirt(rear ? 'rearWheel' : 'frontWheel', 0.75);
  const rally = spokeSet === 'rally';
  const rw = w * (rally ? 0.72 : 0.62), lip = rally ? 0.012 : 0.006, drop = rally ? 0.028 : 0.021;
  // All the way round, as it is seen from the hub too.
  k.turned([[-rw, rim + 0.014], [-rw * 0.4, rim + 0.014], [0, rim + 0.014], [rw * 0.4, rim + 0.014], [rw, rim + 0.014], [rw, rim - lip], [rw * 0.62, rim - drop], [-rw * 0.62, rim - drop], [-rw, rim - lip], [-rw, rim + 0.014]], seg);
  const hub = rear ? 0.045 : 0.032, wide = rear ? 0.055 : 0.05;
  k.use(F.spokes).dirt(rear ? 'rearWheel' : 'frontWheel', 0.6);
  const spokes = fine ? 32 : 12;
  const spokeR = spokeSet === 'race' ? (fine ? 0.0016 : 0.0028) : rally ? (fine ? 0.0036 : 0.0055) : (fine ? 0.0024 : 0.004);
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2, side = i % 2 ? 1 : -1, swing = (i % 4 < 2 ? 1 : -1) * 0.42;
    k.bar([side * wide * 0.75, Math.cos(a - swing) * hub, Math.sin(a - swing) * hub],
      [side * rw * 0.2, Math.cos(a) * (rim - 0.02), Math.sin(a) * (rim - 0.02)], spokeR, undefined, fine ? 4 : 3, true);
  }
  k.use(F.hub).turned([[-wide, 0.012], [-wide, hub + 0.008], [-wide * 0.72, hub + 0.008], [-wide * 0.5, hub - 0.012], [wide * 0.5, hub - 0.012],
    [wide * 0.72, hub + 0.008], [wide, hub + 0.008], [wide, 0.012]], fine ? 18 : 8);
  // Disc: on the left in front, on the right behind.
  const x = (rear ? -1 : 1) * (wide + 0.012);
  const scale = rotors === 'wave' ? 1.16 : rotors === 'big' ? 1.09 : 1;
  const r = (rear ? 0.115 : 0.132) * scale;
  k.use(F.disc);
  if (fine) {
    const ripple = rotors === 'wave' ? 0.065 : rotors === 'big' ? 0.02 : 0.012;
    const wave = (i: number) => 1 + ripple * Math.sin((i / 48) * Math.PI * 2 * 8);
    for (const s of [-1, 1])
      k.sheet(48, 1, (i, j) => {
        const a = (i / 48) * Math.PI * 2, q = j ? r * wave(i) : r * 0.93;
        return [x + s * 0.002, Math.cos(a) * q, Math.sin(a) * q];
      }, true, new Vector3(s, 0, 0)).sheet(48, 1, (i, j) => {
        const a = (i / 48) * Math.PI * 2, q = r * (j ? 0.785 : 0.715);
        return [x + s * 0.002, Math.cos(a) * q, Math.sin(a) * q];
      }, true, new Vector3(s, 0, 0));
    // Slanted slots between the two rings, one could see the spokes through them.
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2, at = (q: number, t: number): P3 => [0, Math.cos(a + t) * r * q, Math.sin(a + t) * r * q];
      const corners = [at(0.775, 0), at(0.775, 0.16), at(0.94, 0.24), at(0.94, 0.08)] as const;
      for (const s of [-1, 1]) {
        const [p0, p1, p2, p3] = corners.map(([, y, z]): P3 => [x + s * 0.0018, y, z]) as [P3, P3, P3, P3];
        if (s > 0) k.quad(p0, p1, p2, p3);
        else k.quad(p3, p2, p1, p0);
      }
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      k.bar([x, Math.cos(a) * hub, Math.sin(a) * hub], [x, Math.cos(a + 0.4) * r * 0.76, Math.sin(a + 0.4) * r * 0.76], 0.006, undefined, 4);
    }
  } else k.bar([x - 0.002, 0, 0], [x + 0.002, 0, 0], r, r, 14);
  if (rear) {
    // Sprocket on the left.
    k.use(F.hub);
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
  k.dirt('under', 0.8).part('under');
  if (engine === 'electric') {
    // Motor low at the swingarm; the battery case above it is built by `buildPack`.
    k.use(F.cover).turned([[-0.105, 0.02], [-0.105, 0.095], [-0.09, 0.108], [0.09, 0.108], [0.105, 0.095], [0.105, 0.02]], round, [0, 0.445, -0.03]);
    k.use(F.alloy);
    if (fine) for (let i = 0; i < 9; i++) k.turned([[-0.072 + i * 0.018, 0.105], [-0.072 + i * 0.018, 0.12], [-0.066 + i * 0.018, 0.12], [-0.066 + i * 0.018, 0.105]], round, [0, 0.445, -0.03]);
    k.use(F.orange).turned([[0.105, 0.02], [0.112, 0.022], [0.112, 0.05], [0.105, 0.052]], round, [0, 0.445, -0.03]);
    k.dirt('under', 0.55).use(F.orange).pipe([[0.05, 0.44, 0.06], [0.085, 0.53, 0.05], [0.07, 0.62, 0.07]], 0.011, 6, 4).pipe([[-0.05, 0.44, 0.06], [-0.085, 0.53, 0.05], [-0.07, 0.62, 0.07]], 0.011, 6, 4);
    k.use(F.black).box([0.17, 0.1, 0.16], [0, 0.72, -0.05], [0.2, 0, 0]);
    if (fine) {
      // End cap of the motor with its ribs, the inverter's fins, and the plugs of the heavy cables.
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        k.use(F.alloy).bar([-0.108, 0.445 + Math.cos(a) * 0.03, -0.03 + Math.sin(a) * 0.03], [-0.108, 0.445 + Math.cos(a) * 0.09, -0.03 + Math.sin(a) * 0.09], 0.006, undefined, 4);
      }
      k.use(F.alloy).turned([[-0.105, 0.035], [-0.12, 0.033], [-0.122, 0.001]], round, [0, 0.445, -0.03]);
      for (let i = 0; i < 6; i++) k.use(F.cast).box([0.18, 0.006, 0.15], [0, 0.685 + i * 0.016, -0.055], [0.2, 0, 0]);
      for (const s of [-1, 1]) k.use(F.black).bar([s * 0.082, 0.525, 0.05], [s * 0.087, 0.555, 0.052], 0.0165, undefined, 10);
    }
    return;
  }
  const big = engine === 'four-stroke' ? 1 : 0;
  // Cases, with a clutch cover on the right and the ignition on the left.
  k.use(F.cast).loft([
    { at: [0, 0.35, 0.02], w: 0.085, d: 0.14, square: 4 }, { at: [0, 0.39, 0.02], w: 0.115, d: 0.185, square: 4 },
    { at: [0, 0.5, 0.01], w: 0.12, d: 0.19, square: 4 }, { at: [0, 0.57, 0.04], w: 0.095, d: 0.15, square: 4 },
  ], fine ? 22 : 10);
  k.use(F.cover).turned(fine ? [[-0.11, 0.106], [-0.137, 0.103], [-0.141, 0.098], [-0.141, 0.079], [-0.137, 0.074], [-0.137, 0.066], [-0.148, 0.06], [-0.151, 0.05], [-0.151, 0.001]] : [[-0.11, 0.105], [-0.135, 0.1], [-0.145, 0.085], [-0.146, 0.001]], round, [0, 0.45, -0.05]);
  k.turned([[0.11, 0.085], [0.135, 0.08], [0.143, 0.066], [0.144, 0.001]], round, [0, 0.45, 0.06]);
  if (fine)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      k.use(F.steel).bar([-0.135, 0.45 + Math.cos(a) * 0.094, -0.05 + Math.sin(a) * 0.094], [-0.146, 0.45 + Math.cos(a) * 0.094, -0.05 + Math.sin(a) * 0.094], 0.006, undefined, 6);
    }
  if (fine) {
    // Bolts of the left cover, a starter lever on the two-stroke, an oil filter on the other.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      k.bar([0.132, 0.45 + Math.cos(a) * 0.075, 0.06 + Math.sin(a) * 0.075], [0.141, 0.45 + Math.cos(a) * 0.075, 0.06 + Math.sin(a) * 0.075], 0.005, undefined, 6);
    }
    if (big) k.use(F.gold).turned([[-0.115, 0.032], [-0.142, 0.03], [-0.146, 0.022], [-0.146, 0.001]], 14, [0, 0.415, 0.115]);
    else k.use(F.steel).pipe([[-0.14, 0.47, -0.12], [-0.158, 0.52, -0.15], [-0.158, 0.63, -0.17]], 0.008, 6, 3).box([0.045, 0.014, 0.02], [-0.172, 0.635, -0.17]);
    k.use(F.cast).turned([[-0.12, 0.028], [-0.13, 0.028], [-0.133, 0.001]], 12, [0, 0.52, 0.1]);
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
  if (fine) {
    const top = at(tall + 0.09);
    k.use(F.hose).pipe([top, [0.03, top[1] + 0.02, top[2] - 0.05], [0.06, 0.82, 0.02]], 0.0045, 5, 4);
    // Water from the head to both radiators and back.
    for (const s of [-1, 1]) {
      k.pipe([[s * 0.05, top[1] - 0.05, top[2] + 0.05], [s * 0.09, top[1], top[2] + 0.09], [s * 0.115, 0.88, 0.31]], 0.012, 7, 4);
      k.pipe([[s * 0.098, 0.71, 0.29], [s * 0.09, 0.6, 0.25], [s * 0.085, 0.52, 0.17]], 0.012, 7, 4);
      k.use(F.steel).bar([s * 0.115, 0.878, 0.305], [s * 0.115, 0.888, 0.312], 0.0145, undefined, 8).use(F.hose);
    }
    const bolt = (x: number, z: number) => k.use(F.steel).bar([x, at(tall + 0.055 + 0.015 * big)[1] + z * -0.36, at(tall + 0.055)[2] + z], [x, at(tall + 0.068 + 0.015 * big)[1] + z * -0.36, at(tall + 0.068)[2] + z], 0.007, undefined, 6);
    for (const x of [-0.055, 0.055]) for (const z of [-0.05, 0.05]) bolt(x, z);
  }
  // Carburettor and boot.
  k.part('none');
  k.use(F.matt).dirt('under', 0.5).pipe([[0, 0.66, -0.0], [0, 0.69, -0.09], [0, 0.74, -0.2]], 0.032, 8, 3);
}

/** All of it but what can be chosen: the bar, its guards and the wheels have builders of their own. */
export function buildBike(k: ModelKit, l: Layout, engine: Engine, fine: boolean): void {
  const n = fine ? 14 : 8;
  const { head } = l;
  // ---- Frame and what is bolted to it ----
  k.on(BONE.body).dirt('under', 0.55);
  engineOf(k, engine, fine);
  k.part('under').use(F.frame).dirt('under', 0.6);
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
  // Gear lever on the left, brake pedal on the right. An electric one has neither: both brakes are on the bars.
  if (engine !== 'electric') k.use(F.alloy).pipe([[0.15, 0.4, 0.0], [0.16, 0.385, 0.07], [0.165, 0.4, 0.14]], 0.008, 6, 3).bar([0.15, 0.4, 0.14], [0.2, 0.4, 0.14], 0.011, undefined, 6)
    .pipe([[-0.14, 0.38, -0.06], [-0.155, 0.37, 0.05], [-0.155, 0.39, 0.13]], 0.008, 6, 3).box([0.03, 0.01, 0.05], [-0.16, 0.398, 0.14]);

  k.part('none');
  // Airbox, radiators.
  k.use(F.matt).dirt('rear', 0.5).loft([
    { at: [0, 0.78, -0.14], w: 0.08, d: 0.09, square: 5 }, { at: [0, 0.8, -0.36], w: 0.09, d: 0.1, square: 5 }, { at: [0, 0.87, -0.56], w: 0.07, d: 0.04, square: 5 },
  ], 12, 'z');
  if (engine !== 'electric')
    for (const s of [-1, 1]) {
      k.use(F.cast).dirt('front', 0.6).box([0.066, 0.21, 0.03], [s * 0.102, 0.81, 0.3], [-0.2, s * 0.25, 0]);
      if (fine) for (let i = 0; i < 8; i++) k.use(F.black).box([0.062, 0.006, 0.034], [s * 0.102, 0.726 + i * 0.024, 0.32 - (i - 3.5) * 0.0055], [-0.2, s * 0.25, 0]);
    }
  // Tank between the knees, with its cap; the seat runs up onto it.
  k.part('tank').use(F.trim).dirt('rear', 0.25).loft([
    { at: [0, 0.875, 0.33], w: 0.055, d: 0.05, square: 3 }, { at: [0, 0.885, 0.28], w: 0.105, d: 0.075, square: 3 },
    { at: [0, 0.89, 0.16], w: 0.112, d: 0.08, square: 3 }, { at: [0, 0.875, 0], w: 0.095, d: 0.07, square: 3 }, { at: [0, 0.87, -0.12], w: 0.08, d: 0.05, square: 3 },
  ], n, 'z');
  k.part('none');
  // A filler cap and its breather, or a flap over the charging socket.
  if (engine === 'electric') k.use(F.matt).box([0.07, 0.012, 0.075], [0, 0.965, 0.25], [0.12, 0, 0]).use(F.orange).box([0.022, 0.004, 0.05], [0, 0.9735, 0.251], [0.12, 0, 0]);
  else {
    k.use(F.black).bar([0, 0.955, 0.235], [0, 0.978, 0.24], 0.028, 0.026, n);
    if (fine) k.use(F.hose).pipe([[0, 0.978, 0.24], [0, 1.02, 0.27], [0, 1.03, 0.33], [0.01, 0.98, 0.37]], 0.004, 5, 4);
  }
  // Plastics.
  // Read from outside, forward is to the left on the left side and to the right on the other.
  const page = (left: Page, right: Page, z0: number, z1: number, y0: number, y1: number) => (p: Vector3): [number, number] => {
    const t = (p.z - z0) / (z1 - z0);
    return p.x > 0 ? onPage(left, 1 - t, (p.y - y0) / (y1 - y0)) : onPage(right, t, (p.y - y0) / (y1 - y0));
  };
  const electric = engine === 'electric';
  /** The two sides are separate pieces: each has its own marks. */
  const both = (outline: readonly (readonly [number, number])[], out: number, thick?: number) => {
    for (const s of [1, -1]) k.part(s > 0 ? 'left' : 'right').panel(outline, (z, y) => flank(z, y) + out, thick, [s]);
  };
  k.use(F.plastic).dirt('front', (p) => 0.35 + 0.5 * bump(0.85, 0.6, p.y)).print(page(SHEET.shroudLeft, SHEET.shroudRight, -0.1, 0.46, 0.56, 1));
  // Swept wings round the radiators, or one smooth fairing down over the battery.
  both(electric
    ? [[0.46, 0.94], [0.44, 0.8], [0.37, 0.64], [0.3, 0.555], [0.16, 0.56], [0.06, 0.66], [-0.03, 0.8], [-0.09, 0.9], [0.06, 0.93], [0.2, 0.965], [0.36, 0.975]]
    : [[0.485, 0.945], [0.41, 0.76], [0.31, 0.6], [0.235, 0.565], [0.19, 0.64], [0.11, 0.73], [-0.02, 0.8], [-0.09, 0.9], [0.06, 0.93], [0.2, 0.965], [0.36, 0.975]], 0.012);
  k.print(null);
  if (fine) {
    if (electric) {
      // A dark inlay with a bright line in the fairing.
      k.use(F.matt);
      both([[0.35, 0.68], [0.3, 0.59], [0.18, 0.592], [0.115, 0.67], [0.2, 0.7]], 0.017, 0.005);
      k.use(F.accent);
      both([[0.335, 0.655], [0.328, 0.645], [0.17, 0.655], [0.177, 0.665]], 0.0205, 0.003);
      // And from its lower tip up along the front edge to the headstock: as the fairing, unless it is lit.
      k.use(F.edge);
      both([[0.452, 0.93], [0.43, 0.8], [0.36, 0.645], [0.293, 0.565], [0.272, 0.58], [0.334, 0.658], [0.404, 0.808], [0.424, 0.93]], 0.0165, 0.004);
    } else {
      // A second skin over the top of the wing, and slots that let the hot air out.
      k.use(F.trim);
      both([[0.475, 0.952], [0.44, 0.88], [0.27, 0.895], [0.1, 0.92], [0.2, 0.963], [0.36, 0.973]], 0.0175, 0.005);
      k.use(F.matt);
      for (let i = 0; i < 3; i++) both([[0.375 - i * 0.035, 0.79 - i * 0.05], [0.363 - i * 0.035, 0.77 - i * 0.05], [0.26 - i * 0.03, 0.775 - i * 0.05], [0.265 - i * 0.03, 0.79 - i * 0.05]], 0.0135, 0.004);
    }
  }
  k.use(F.trim).dirt('rear', (p) => 0.4 + 0.5 * bump(0.9, 0.7, p.y));
  // Number side plates.
  k.print(page(SHEET.side, SHEET.side, -0.6, -0.1, 0.55, 1.0));
  both([[-0.08, 0.89], [-0.1, 0.78], [-0.24, 0.66], [-0.42, 0.7], [-0.55, 0.86], [-0.6, 0.93], [-0.36, 0.905]], 0.008);
  k.print(null);
  if (fine) {
    // Bolts that hold it all on.
    k.use(F.steel);
    for (const s of [1, -1]) {
      k.part(s > 0 ? 'left' : 'right');
      for (const [z, y] of [[0.02, 0.895], [0.29, 0.945], [0.27, 0.62], [-0.15, 0.85], [-0.5, 0.885]] as const)
        k.bar([s * (flank(z, y) + 0.005), y, z], [s * (flank(z, y) + 0.0225), y, z], 0.0075, 0.006, 6);
    }
  }
  k.part('tail').dirt('rear', (p) => 0.5 + 0.4 * bump(-0.6, -1, p.z) + 0.3 * (p.y < 0.93 ? 1 : 0));
  k.use(F.matt).shell([{ z: -0.52, y: 0.88, half: 0.07, droop: 0.02 }, { z: -0.7, y: 0.945, half: 0.07, droop: 0.02 }, { z: -0.9, y: 0.99, half: 0.06, droop: 0.01 }], 4);
  k.part('none');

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
    k.use(F.fork).dirt('front', 0.5).bar(along(s * 0.1, -0.36), along(s * 0.1, 0.075), 0.0265, undefined, n);
    k.use(F.gold).bar(along(s * 0.1, 0.075), along(s * 0.1, 0.09), 0.024, undefined, n);
    k.use(F.alloy).dirt('front', 0.2).bar(along(s * 0.035, 0.05), [s * 0.035, 0.115, 0.018], 0.014, undefined, 8);
  }
  // Number plate.
  k.part('plate');
  k.use(F.trim).dirt('front', 0.6).print((p) => onPage(SHEET.plate, 0.04 + 0.92 * ((0.115 + p.x) / 0.23), 0.04 + 0.92 * ((p.y + 0.1) / 0.24)));
  const plate = (i: number, j: number, back: number): P3 => {
    const v = j / 4, w = 0.115 * (0.72 + 0.5 * Math.sin((0.2 + v * 0.62) * Math.PI)) * 0.86, s = i / 6 * 2 - 1;
    return [s * w, -0.1 + 0.24 * v, 0.125 - 0.05 * v - 0.028 * s * s - back];
  };
  k.sheet(6, 4, (i, j) => plate(i, j, 0), false, new Vector3(0, 0, 1)).print(null).sheet(6, 4, (i, j) => plate(i, j, 0.006), false, new Vector3(0, 0, -1));
  k.part('none');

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
  if (fine) {
    k.use(F.steel).bar([0.128, 0, 0], [0.142, 0, 0], 0.016, undefined, 6).bar([-0.124, 0, 0], [-0.137, 0, 0], 0.016, undefined, 6);
    for (const s of [-1, 1]) {
      // Pinch bolts at the axle, wiper seals on the tubes.
      for (const d of [-0.012, 0.014]) k.use(F.steel).bar(low(s * 0.1, d, 0.024), low(s * 0.1, d, 0.034), 0.0055, undefined, 6);
      k.use(F.black).bar(low(s * 0.1, 0.51), low(s * 0.1, 0.527), 0.0275, undefined, 12);
    }
    // The brake's hose up the back of the left leg, and the pins of its caliper.
    k.use(F.hose).pipe([low(0.082, 0.17, -0.09), low(0.1, 0.23, -0.055), low(0.112, 0.34, -0.035), low(0.108, 0.5, -0.03)], 0.0045, 5, 5);
    for (const d of [0.115, 0.155]) k.use(F.steel).bar(low(0.104, d, -0.075), low(0.112, d, -0.075), 0.007, undefined, 6);
  }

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
  if (fine) {
    // Blocks that set the chain's tension, the axle's nut, a hose along the arm.
    for (const s of [-1, 1]) k.use(F.steel).bar([s * 0.098, 0, -long - 0.02], [s * 0.098, 0, -long - 0.07], 0.005, undefined, 6).use(F.gold).box([0.034, 0.04, 0.012], [s * 0.098, 0, -long - 0.032]);
    k.use(F.steel).bar([0.114, 0, -long], [0.132, 0, -long], 0.019, undefined, 6);
    k.use(F.hose).pipe([[-0.08, 0.085, -long + 0.1], [-0.112, 0.055, -long * 0.6], [-0.112, 0.05, -long * 0.25], [-0.1, 0.06, 0]], 0.0045, 5, 4);
  }
  // Chain: links between the teeth of both sprockets and half way round each. The shader keeps them running.
  k.use(F.steel).dirt('under', 0.5);
  const X = 0.075, link = CHAIN.pair / 2;
  if (fine) {
    const run = Math.floor(long / CHAIN.pair), slope = (CHAIN.rear - CHAIN.front) / (long + 0.03);
    const one = (at: P3, turn: number, outer: boolean) => {
      k.use(outer ? F.chain : F.steel);
      for (const s of [-1, 1]) k.box([0.0022, 0.0125, link * (outer ? 1.32 : 1.12)], [X + s * (outer ? 0.0072 : 0.0045), at[1], at[2]], [turn, 0, 0]);
      if (outer) k.box([0.0165, 0.0062, 0.0062], at, [turn, 0, 0]);
    };
    for (const s of [1, -1]) {
      k.part(s > 0 ? 'chainTop' : 'chainLow');
      // Pairs start where the round part ends, so that no gap opens as they run.
      for (let i = 0; i < run * 2 + 3; i++) {
        const z = -long - link + (i + 0.5) * link;
        one([0, s * (CHAIN.rear + slope * Math.min(0, -long - z)), z], s * Math.atan(slope), i % 2 === 0);
      }
    }
    k.part('chainRear');
    for (let i = 0; i < PAIRS; i++) {
      const a = ((i + 0.5) / PAIRS) * Math.PI;
      one([0, Math.cos(a) * CHAIN.rear, -long - Math.sin(a) * CHAIN.rear], a, i % 2 === 0);
    }
    k.part('chainFront');
    for (let i = 0; i < 9; i++) {
      const a = ((i + 0.5) / 9) * Math.PI;
      one([0, Math.cos(a) * CHAIN.front, 0.03 + Math.sin(a) * CHAIN.front], -a, i % 2 === 0);
    }
    k.part('none').use(F.cast).turned([[X - 0.004, 0.012], [X - 0.004, CHAIN.front - 0.003], [X + 0.004, CHAIN.front - 0.003], [X + 0.004, 0.012]], 16, [0, 0, 0.03]);
  } else {
    k.use(F.chain);
    for (const s of [1, -1])
      for (let i = 0; i < 6; i++) {
        const t = (i + 0.5) / 6;
        k.box([i % 2 ? 0.014 : 0.009, 0.011, (long / 6) * 0.8], [X, s * lerp(CHAIN.front, CHAIN.rear, t), 0.03 - (long + 0.03) * t], [s * 0.115, 0, 0]);
      }
  }
  k.use(F.matt).box([0.03, 0.02, 0.2], [0.082, 0.052, -0.07], [0.12, 0, 0]).box([0.03, 0.06, 0.08], [0.075, -0.085, -long * 0.66]);

  // ---- Shock: from its lower eye along +Y, one unit long, stretched to fit ----
  k.on(BONE.shock).dirt('under', 0.55);
  const rest = l.shockTop.distanceTo(l.shockLow);
  k.use(F.steel).bar([0, 0, 0], [0, 0.7, 0], 0.011, undefined, 8).use(F.shock).bar([0, 0.55, 0], [0, 1, 0], 0.026, undefined, n);
  k.use(F.trim);
  const turns = 6.5;
  const coil: P3[] = [];
  for (let i = 0; i <= turns * 8; i++) {
    const c = (i / 8) * Math.PI * 2;
    coil.push([Math.cos(c) * 0.038, 0.14 + (0.68 * i) / (turns * 8), Math.sin(c) * 0.038]);
  }
  if (fine) k.pipe(coil, 0.0065 / Math.sqrt(rest), 5, 1);
  else k.bar([0, 0.14, 0], [0, 0.82, 0], 0.04, undefined, 8);
}

/** The seat, printed as seen from above, the front to the right, and on down its sides. */
export function buildSeat(k: ModelKit, shape: 'stock' | 'step', fine: boolean): void {
  const step = shape === 'step';
  k.on(BONE.body).part('none').use(F.seat).dirt('rear', 0.35).print((p) => {
    const down = Math.max(0, 0.962 - p.y) * 0.8, across = 0.5 + (p.x + Math.sign(p.x) * down) / 0.26;
    return onPage(SHEET.seat, (p.z + 0.66) / 0.86, across);
  }).loft([
    { at: [0, 0.95, 0.2], w: 0.035, d: 0.014, square: 2.6 }, { at: [0, 0.952, 0.14], w: 0.062, d: 0.026, square: 2.8 },
    { at: [0, 0.938, 0.0], w: 0.074, d: 0.034, square: 3 }, { at: [0, 0.926, -0.18], w: 0.085, d: 0.036, square: 3 },
    // A step to push against when it pulls.
    ...(step ? [
      { at: [0, 0.93, -0.27], w: 0.089, d: 0.037, square: 3 }, { at: [0, 0.946, -0.305], w: 0.09, d: 0.056, square: 3.4 },
      { at: [0, 0.953, -0.34], w: 0.09, d: 0.061, square: 3.4 }, { at: [0, 0.958, -0.42], w: 0.088, d: 0.056, square: 3.2 },
    ] as const : [{ at: [0, 0.932, -0.38], w: 0.092, d: 0.036, square: 3 }] as const),
    { at: [0, step ? 0.965 : 0.955, -0.58], w: 0.076, d: step ? 0.038 : 0.03, square: 3 }, { at: [0, 0.968, -0.66], w: 0.05, d: 0.016, square: 3 },
  ], fine ? 18 : 10, 'z').print(null);
}

type Fold = { z: number; y: number; half: number; droop: number; ridge?: number };
const TAILS: Readonly<Record<FenderShape, readonly Fold[]>> = {
  stock: [
    { z: -0.5, y: 0.93, half: 0.098, droop: 0.06 }, { z: -0.62, y: 0.965, half: 0.112, droop: 0.062, ridge: 0.004 }, { z: -0.78, y: 1.0, half: 0.114, droop: 0.05, ridge: 0.011 },
    { z: -0.94, y: 1.032, half: 0.104, droop: 0.036, ridge: 0.012 }, { z: -1.05, y: 1.045, half: 0.084, droop: 0.022, ridge: 0.008 }, { z: -1.09, y: 1.046, half: 0.05, droop: 0.01, ridge: 0.002 },
  ],
  sharp: [
    { z: -0.5, y: 0.93, half: 0.098, droop: 0.06 }, { z: -0.62, y: 0.966, half: 0.108, droop: 0.06, ridge: 0.01 }, { z: -0.78, y: 1.006, half: 0.098, droop: 0.05, ridge: 0.018 },
    { z: -0.94, y: 1.05, half: 0.072, droop: 0.034, ridge: 0.018 }, { z: -1.07, y: 1.088, half: 0.04, droop: 0.02, ridge: 0.01 }, { z: -1.15, y: 1.112, half: 0.008, droop: 0.004, ridge: 0.002 },
  ],
  stubby: [
    { z: -0.5, y: 0.93, half: 0.098, droop: 0.06 }, { z: -0.6, y: 0.962, half: 0.11, droop: 0.062, ridge: 0.004 }, { z: -0.7, y: 0.99, half: 0.108, droop: 0.056, ridge: 0.01 },
    { z: -0.79, y: 1.018, half: 0.092, droop: 0.044, ridge: 0.012 }, { z: -0.845, y: 1.036, half: 0.07, droop: 0.03, ridge: 0.008 }, { z: -0.865, y: 1.042, half: 0.044, droop: 0.014 },
  ],
  retro: [
    { z: -0.5, y: 0.93, half: 0.102, droop: 0.05 }, { z: -0.62, y: 0.962, half: 0.12, droop: 0.05 }, { z: -0.78, y: 0.99, half: 0.128, droop: 0.044 },
    { z: -0.94, y: 1.004, half: 0.128, droop: 0.038 }, { z: -1.06, y: 0.998, half: 0.118, droop: 0.034 }, { z: -1.13, y: 0.984, half: 0.09, droop: 0.026 }, { z: -1.15, y: 0.976, half: 0.05, droop: 0.012 },
  ],
};
const FRONTS: Readonly<Record<FenderShape, readonly Fold[]>> = {
  stock: [
    { z: 0.3, y: 0.775, half: 0.05, droop: 0.03 }, { z: 0.4, y: 0.86, half: 0.066, droop: 0.038 }, { z: 0.5, y: 0.893, half: 0.086, droop: 0.044, ridge: 0.004 }, { z: 0.62, y: 0.914, half: 0.088, droop: 0.046, ridge: 0.01 },
    { z: 0.78, y: 0.92, half: 0.082, droop: 0.042, ridge: 0.012 }, { z: 0.95, y: 0.9, half: 0.073, droop: 0.034, ridge: 0.011 }, { z: 1.1, y: 0.855, half: 0.056, droop: 0.022, ridge: 0.007 }, { z: 1.17, y: 0.825, half: 0.03, droop: 0.008, ridge: 0.002 },
  ],
  sharp: [
    { z: 0.3, y: 0.775, half: 0.05, droop: 0.03 }, { z: 0.4, y: 0.86, half: 0.066, droop: 0.038 }, { z: 0.5, y: 0.895, half: 0.084, droop: 0.044, ridge: 0.008 }, { z: 0.62, y: 0.918, half: 0.08, droop: 0.044, ridge: 0.016 },
    { z: 0.78, y: 0.928, half: 0.066, droop: 0.038, ridge: 0.018 }, { z: 0.95, y: 0.914, half: 0.048, droop: 0.028, ridge: 0.016 }, { z: 1.12, y: 0.876, half: 0.026, droop: 0.016, ridge: 0.008 }, { z: 1.24, y: 0.838, half: 0.005, droop: 0.003, ridge: 0.001 },
  ],
  stubby: [
    { z: 0.3, y: 0.775, half: 0.05, droop: 0.03 }, { z: 0.4, y: 0.86, half: 0.066, droop: 0.038 }, { z: 0.5, y: 0.893, half: 0.086, droop: 0.046, ridge: 0.004 }, { z: 0.62, y: 0.912, half: 0.09, droop: 0.05, ridge: 0.01 },
    { z: 0.76, y: 0.914, half: 0.084, droop: 0.046, ridge: 0.012 }, { z: 0.87, y: 0.898, half: 0.07, droop: 0.036, ridge: 0.008 }, { z: 0.92, y: 0.882, half: 0.045, droop: 0.016 },
  ],
  retro: [
    { z: 0.3, y: 0.775, half: 0.05, droop: 0.03 }, { z: 0.4, y: 0.862, half: 0.07, droop: 0.034 }, { z: 0.5, y: 0.897, half: 0.092, droop: 0.036 }, { z: 0.62, y: 0.915, half: 0.1, droop: 0.036 },
    { z: 0.78, y: 0.918, half: 0.1, droop: 0.036 }, { z: 0.95, y: 0.894, half: 0.097, droop: 0.036 }, { z: 1.08, y: 0.85, half: 0.086, droop: 0.032 }, { z: 1.15, y: 0.812, half: 0.06, droop: 0.018 },
  ],
};

/** Front and rear fender: the first goes under the lower clamp and clear of the wheel at full travel. Printed from root to tip. */
export function buildFenders(k: ModelKit, { head }: Layout, shape: FenderShape, fine: boolean): void {
  const back = TAILS[shape], front = FRONTS[shape], across = fine ? 12 : 6, steps = fine ? 2 : 1;
  const length = (f: readonly Fold[]) => Math.abs(f[f.length - 1]!.z - f[0]!.z);
  k.use(F.plastic).on(BONE.body).part('tail').dirt('rear', (p) => 0.5 + 0.4 * bump(-0.6, -1, p.z) + 0.3 * (p.y < 0.93 ? 1 : 0));
  k.print((p) => onPage(SHEET.fender, 0.5 + p.x / 0.26, (back[0]!.z - p.z) / length(back))).shell(back, across, 0.006, steps);
  k.on(BONE.steering).part('fender').dirt('front', (p) => 0.55 + 0.35 * bump(0.1, 0.6, p.z));
  k.print((p) => onPage(SHEET.fender, 0.5 + p.x / 0.26, (p.z + head.z - front[0]!.z) / length(front)))
    .shell(front.map((f) => ({ ...f, z: f.z - head.z, y: f.y - head.y })), across, 0.006, steps);
  k.part('none').print(null);
}

/** Where the exhaust ends, in the space of the bike: on the right, and on the left too if it has two. */
export function mouthsOf(engine: Engine, shape: PipeShape): P3[] {
  if (engine === 'electric') return [];
  const big = engine === 'four-stroke', z = shape === 'shorty' ? -0.6 : shape === 'screamer' ? -0.62 : shape === 'cone' ? -0.76 : big ? -0.79 : -0.72;
  const right: P3 = [big ? -0.142 : -0.135, big ? 0.88 : 0.872, z];
  return shape === 'dual' ? [right, [-right[0], right[1], right[2]]] : [right];
}

/** From the barrel to the silencer. An electric bike has none. */
export function buildPipe(k: ModelKit, engine: Engine, shape: PipeShape, fine: boolean, cap = false): void {
  if (engine === 'electric') return;
  const big = engine === 'four-stroke', own = shape === 'stock' || shape === 'dual' || shape === 'torque';
  const darkCap = cap && (shape === 'stock' || shape === 'torque' || shape === 'screamer');
  k.on(BONE.body).part('right');
  if (big) {
    // Slim header round the right side, and a fat silencer.
    k.dirt('under', 0.45).use(F.pipe).pipe([[0, 0.7, 0.2], [-0.03, 0.68, 0.3], [-0.1, 0.6, 0.31], [-0.135, 0.58, 0.18], [-0.125, 0.66, -0.02], [-0.12, 0.76, -0.2], [-0.13, 0.82, -0.36]], 0.021, fine ? 10 : 6, fine ? 6 : 3);
    if (fine) k.use(F.pipe).pipe([[-0.06, 0.66, 0.31], [-0.11, 0.6, 0.285], [-0.13, 0.585, 0.21]], (t) => 0.021 + 0.018 * Math.sin(t * Math.PI), 10, 5);
    if (own) {
      const canR = shape === 'torque' ? 0.064 : 0.052;
      k.dirt('rear', 0.5).use(F.can).pipe([[-0.135, 0.82, -0.36], [-0.14, 0.84, -0.42], [-0.142, 0.87, darkCap ? -0.66 : -0.7], [-0.142, 0.875, darkCap ? -0.68 : -0.74]], (t) => (t < 0.12 ? 0.026 : t > 0.94 ? (darkCap ? canR : 0.03) : canR), fine ? 14 : 8, 6);
      if (darkCap) k.use(F.matt).bar([-0.142, 0.874, -0.675], [-0.142, 0.878, -0.745], canR + 0.002, 0.036, fine ? 14 : 8);
      k.use(F.black).bar([-0.142, 0.876, -0.735], [-0.142, 0.882, -0.79], 0.036, 0.026, fine ? 12 : 8);
      if (fine) {
        // Heat shield, the clamp that holds it, rivets and the mouth.
        k.use(F.matt).bar([-0.1405, 0.848, -0.47], [-0.141, 0.853, -0.505], canR + 0.0025, undefined, 16).bar([-0.142, 0.868, -0.645], [-0.142, 0.871, -0.67], canR + 0.0025, undefined, 16);
        k.use(F.steel).turned([[-0.004, 0.019], [0.004, 0.019]], 12, [-0.142, 0.8825, -0.791]);
        k.use(F.matt).bar([-0.142, 0.882, -0.788], [-0.142, 0.8825, -0.7915], 0.019, undefined, 12);
        k.use(F.steel).bar([-0.08, 0.875, -0.49], [-0.13, 0.85, -0.49], 0.007, undefined, 6);
      }
    }
  } else {
    // The two-stroke's swollen chamber sweeps out in front and back along the right side.
    const swell = shape === 'torque' ? 0.054 : 0.046;
    k.dirt('under', 0.45).use(F.pipe).pipe([[0, 0.64, 0.17], [-0.02, 0.6, 0.27], [-0.07, 0.48, 0.32], [-0.125, 0.45, 0.22], [-0.135, 0.56, 0.08], [-0.12, 0.7, -0.06], [-0.12, 0.79, -0.24], [-0.125, 0.82, -0.38]],
      (t) => 0.02 + swell * bump(0.08, 0.36, t) * (1 - bump(0.52, 0.86, t)), fine ? 14 : 7, fine ? 6 : 3);
    if (own) {
      const canR = shape === 'torque' ? 0.046 : 0.034;
      k.dirt('rear', 0.5).use(F.can).pipe([[-0.125, 0.82, -0.36], [-0.13, 0.83, -0.41], [-0.135, 0.862, darkCap ? -0.6 : -0.64], [-0.135, 0.868, darkCap ? -0.62 : -0.67]], (t) => (t < 0.12 ? 0.018 : t > 0.94 ? (darkCap ? canR : 0.02) : canR), fine ? 12 : 7, 6);
      if (darkCap) k.use(F.matt).bar([-0.135, 0.866, -0.615], [-0.135, 0.87, -0.675], canR + 0.002, 0.021, fine ? 12 : 8);
      k.use(F.black).bar([-0.135, 0.868, -0.665], [-0.135, 0.874, -0.72], 0.017, 0.014, 8);
    }
    if (fine) {
      // Springs that hold the chamber to the barrel, brackets, and the bands of the silencer.
      for (const s of [-1, 1]) k.use(F.steel).bar([s * 0.022, 0.65, 0.17], [s * 0.022 - 0.01, 0.625, 0.235], 0.004, undefined, 5);
      k.use(F.steel).box([0.05, 0.004, 0.022], [-0.1, 0.53, 0.09], [0.3, 0, 0.5]).box([0.05, 0.02, 0.004], [-0.1, 0.8, -0.24]);
      const bandR = (shape === 'torque' ? 0.046 : 0.034) + 0.0038;
      if (own) for (const z of [-0.45, -0.59]) k.use(F.matt).bar([-0.132, 0.836 - (z + 0.45) * 0.15, z], [-0.1325, 0.838 - (z + 0.45) * 0.15, z - 0.014], bandR, undefined, 14);
    }
  }
  if (!own) {
    const x = big ? -0.137 : -0.128, y = big ? 0.82 : 0.818, end = mouthsOf(engine, shape)[0]!;
    k.dirt('rear', 0.5).use(F.can);
    if (shape === 'shorty') {
      // A stubby can, cut off at a slant.
      k.pipe([[x, y, -0.34], [x - 0.004, y + 0.012, -0.4], [end[0], end[1] - 0.012, end[2] + 0.06], [end[0], end[1] - 0.006, end[2] + 0.03]], (t) => (t < 0.14 ? 0.022 : t > 0.94 ? 0.034 : big ? 0.054 : 0.042), fine ? 16 : 8, 6);
      k.use(F.black).bar([end[0], end[1] - 0.006, end[2] + 0.034], [end[0], end[1], end[2]], 0.036, 0.024, fine ? 14 : 8);
      if (fine) k.use(F.steel).bar([x - 0.004, y + 0.014, -0.415], [x - 0.004, y + 0.017, -0.427], big ? 0.0565 : 0.0445, undefined, 16);
    } else if (shape === 'screamer') {
      // A slim, short racing can.
      const r = big ? 0.036 : 0.025, bodyEnd = darkCap ? end[2] + 0.075 : end[2] + 0.032;
      k.pipe([[x, y, -0.34], [x - 0.004, y + 0.012, -0.4], [end[0], end[1] - 0.01, bodyEnd + 0.025], [end[0], end[1] - 0.005, bodyEnd]], (t) => (t < 0.14 ? 0.018 : r), fine ? 14 : 8, 6);
      if (darkCap) k.use(F.matt).bar([end[0], end[1] - 0.006, bodyEnd + 0.005], [end[0], end[1] - 0.002, end[2] + 0.025], r + 0.002, r * 0.72, fine ? 14 : 8);
      k.use(F.black).bar([end[0], end[1] - 0.004, end[2] + 0.032], [end[0], end[1], end[2]], r * 0.72, r * 0.55, fine ? 12 : 8);
      if (fine) k.use(F.steel).bar([x - 0.004, y + 0.014, -0.415], [x - 0.004, y + 0.017, -0.427], r + 0.0025, undefined, 14);
    } else {
      // One long cone, rolled from sheet and welded in rings.
      const at = (t: number): P3 => [lerp(x, end[0], t), lerp(y, end[1], t), lerp(-0.34, end[2], t)], wide = (t: number) => 0.02 + (big ? 0.042 : 0.034) * t;
      k.pipe([at(0), at(0.33), at(0.67), at(1)], wide, fine ? 16 : 8, 3);
      k.use(F.black).bar(at(0.96), at(0.975), wide(0.9), wide(0.9), fine ? 16 : 8);
      if (fine) {
        k.use(F.matt);
        for (const t of [0.16, 0.34, 0.52, 0.7, 0.88]) k.bar(at(t), at(t + 0.012), wide(t) + 0.0016, wide(t + 0.012) + 0.0016, 16);
      }
    }
  }
  if (shape === 'dual') {
    // A branch under the seat to a second silencer on the other side.
    k.part('left').dirt('under', 0.45).use(F.pipe).pipe([[-0.12, 0.74, -0.16], [-0.04, 0.74, -0.24], [0.06, 0.76, -0.27], [0.12, 0.8, -0.32], [0.13, 0.82, -0.38]], 0.018, fine ? 10 : 6, fine ? 5 : 3);
    const s = big ? 1 : 0.7;
    k.dirt('rear', 0.5).use(F.can).pipe(big ? [[0.135, 0.82, -0.36], [0.14, 0.84, -0.42], [0.142, 0.87, -0.7], [0.142, 0.875, -0.74]] : [[0.125, 0.82, -0.36], [0.13, 0.83, -0.41], [0.135, 0.865, -0.64], [0.135, 0.868, -0.67]],
      (t) => s * (t < 0.12 ? 0.026 : t > 0.94 ? 0.03 : 0.05), fine ? 14 : 8, 6);
    k.use(F.black).bar(big ? [0.142, 0.876, -0.735] : [0.135, 0.868, -0.665], mouthsOf(engine, shape)[1]!, 0.036 * s, 0.026 * s, fine ? 12 : 8);
  }
  k.part('none');
}

/** The bar and all that is clamped to it, but for the hand guards, in the space of the steering. */
export function buildBars(k: ModelKit, shape: BarShape, electric: boolean, fine: boolean): void {
  const n = fine ? 14 : 8, [gx, gy, gz] = GRIP_AT[shape];
  /** A place near the left grip, or its mirror image: it goes where the grip goes. */
  const g = (x: number, y: number, z: number): P3 => [x + Math.sign(x) * gx, y + gy, z + gz];
  k.on(BONE.steering).dirt('front', 0.2).part('bars');
  // From the grip in to the clamp. All but the stock one run straight on past the levers, then turn down.
  const half: P3[] = [g(0.4, 0.142, -0.062), g(0.24, 0.158, -0.035)];
  const middle: P3 = shape === 'low' ? [0.12, 0.124, 0.012] : shape === 'high' ? [0.128, 0.176, 0.006] : shape === 'wide' ? [0.142, 0.158, 0.006] : [0.13, 0.15, 0.012];
  if (shape !== 'stock') half.push(g(0.168, 0.1565, -0.006));
  half.push(middle, [0.06, 0.12, 0.022]);
  const thick = shape === 'fat' ? (t: number) => 0.0135 + 0.0055 * bump(0.16, 0.4, t < 0.5 ? t : 1 - t) : 0.0135;
  k.use(F.bar).pipe([...half.map(([x, y, z]): P3 => [-x, y, z]), ...half.reverse()], thick, fine ? 10 : 6, 4);
  if (shape === 'stock') k.use(F.plastic).loft([{ at: [0, 0.128, 0.02], w: 0.055, d: 0.024, square: 4 }, { at: [0, 0.185, 0.02], w: 0.075, d: 0.022, square: 4 }], 12);
  else if (shape === 'low' || shape === 'fat') k.use(F.trim).loft([{ at: [0, 0.13, 0.02], w: 0.052, d: 0.03, square: 4 }, { at: [0, 0.152, 0.018], w: 0.05, d: 0.026, square: 4 }], 12);
  else {
    // A brace from side to side, with its pad; the rider can read what is on it, and its front is plain.
    const [x, y, z] = middle, r = shape === 'wide' ? 0.03 : 0.02, reach = shape === 'wide' ? 0.088 : 0.062;
    k.use(F.bar).bar([-x, y, z], [x, y, z], 0.0075, undefined, 8);
    for (const s of [-1, 1]) k.use(F.alloy).bar([s * (x - 0.012), y, z], [s * (x + 0.006), y, z], 0.017, undefined, n);
    k.use(F.plastic).print((p) => onPage(SHEET.pad, 0.5 - p.x / (2 * reach) * 0.98, p.z > z + 0.001 ? 0.98 : 0.5 + (p.y - y) / (2 * r) * 0.98)).bar([-reach, y, z], [reach, y, z], r, undefined, fine ? 16 : 8).print(null);
  }
  for (const s of [-1, 1]) {
    k.use(F.grip).bar(g(s * 0.265, 0.156, -0.04), g(s * 0.4, 0.142, -0.063), 0.018, 0.017, n);
    k.bar(g(s * 0.262, 0.1565, -0.039), g(s * 0.27, 0.156, -0.04), 0.027, undefined, n);
    k.part(s > 0 ? 'leverLeft' : 'leverRight').use(F.alloy).pipe([g(s * 0.225, 0.158, -0.02), g(s * 0.26, 0.152, 0.022), g(s * 0.385, 0.134, 0)], (t) => 0.0065 + 0.0035 * bump(0.94, 1, t), fine ? 7 : 6, 4);
    k.part('bars').use(F.black).box([0.035, 0.03, 0.035], g(s * 0.225, 0.16, -0.022));
    if (!fine) continue;
    k.use(F.steel).bar(g(s * 0.232, 0.146, -0.004), g(s * 0.232, 0.176, -0.004), 0.0055, undefined, 6);
    // Ribs of the grip, the brake's little tank, a clutch's cable screw, the throttle's housing and a stop button.
    for (let i = 0; i < 6; i++) k.use(F.gripRib).bar(g(s * (0.288 + i * 0.018), 0.1532 - i * 0.0018, -0.0438 - i * 0.003), g(s * (0.293 + i * 0.018), 0.1528 - i * 0.0018, -0.0446 - i * 0.003), 0.0196, undefined, 10);
    if (s < 0 || electric) k.use(F.matt).box([0.045, 0.026, 0.036], g(s * 0.19, 0.182, -0.004)).use(F.black).box([0.047, 0.006, 0.038], g(s * 0.19, 0.198, -0.004));
    else k.use(F.brass).bar(g(0.205, 0.158, 0.004), g(0.18, 0.156, 0.02), 0.006, undefined, 8);
    if (s < 0) k.use(F.black).bar(g(-0.245, 0.158, -0.036), g(-0.268, 0.1562, -0.0395), 0.024, undefined, 12);
    else k.use(F.black).box([0.022, 0.026, 0.026], g(0.165, 0.163, -0.008)).use(F.red).bar(g(0.165, 0.17, -0.02), g(0.165, 0.172, -0.026), 0.006, undefined, 8);
  }
  if (electric && fine) {
    // The display sits on whatever is in the middle.
    const up = shape === 'stock' ? 0 : shape === 'high' ? 0.008 : shape === 'wide' ? 0.002 : -0.034;
    k.use(F.black).box([0.085, 0.014, 0.05], [0, 0.205 + up, 0], [0.5, 0, 0]).use(F.screen).box([0.074, 0.004, 0.04], [0, 0.2125 + up, -0.004], [0.5, 0, 0]);
  }
  k.part('none').dirt('front', 0.2);
  k.use(F.matt).pipe([g(-0.2, 0.158, -0.01), [-0.1, 0.13, 0.09], [-0.05, 0.0, 0.1]], 0.005, 5, 4).pipe([g(0.2, 0.158, -0.01), [0.12, 0.14, 0.09], [0.06, -0.05, 0.09]], 0.005, 5, 4);
}

/** Hand guards: open shields, or closed ones braced to the ends of the bar. */
export function buildGuards(k: ModelKit, guards: GuardShape, shape: BarShape, fine: boolean): void {
  if (guards === 'none') return;
  const [gx, gy, gz] = GRIP_AT[shape], full = guards === 'full';
  const across = fine ? 10 : 6;
  k.on(BONE.steering);
  for (const s of [-1, 1]) {
    k.part(s > 0 ? 'guardLeft' : 'guardRight').use(F.guard).dirt('front', 0.6);
    for (const [back, dir] of [[0, 1], [0.004, -1]] as const)
      k.sheet(full ? across : 6, 3, (i, j) => {
        const t = i / (full ? across : 6), v = j / 3;
        if (full) {
          // Taller in the middle, and round to the end of the grip.
          const low = 0.108 - 0.012 * Math.sin(t * Math.PI), high = 0.168 + 0.034 * Math.sin((0.12 + 0.88 * t) * Math.PI);
          return [s * (0.2 + 0.232 * t + gx), lerp(low, high, v) + gy, 0.03 - back + 0.05 * Math.sin((0.2 + t * 0.66) * Math.PI) - 0.03 * bump(0.72, 1, t) - 0.012 * v + gz];
        }
        return [s * (0.21 + 0.21 * t + gx), 0.115 + 0.062 * v + 0.02 * Math.sin(t * Math.PI) + gy, 0.03 - back + 0.045 * Math.sin((0.15 + t * 0.8) * Math.PI) + gz];
      }, false, new Vector3(0, 0, dir));
    if (!full) continue;
    k.use(F.alloy).pipe([[s * (0.195 + gx), 0.156 + gy, -0.012 + gz], [s * (0.225 + gx), 0.146 + gy, 0.05 + gz], [s * (0.32 + gx), 0.138 + gy, 0.056 + gz], [s * (0.402 + gx), 0.138 + gy, 0.018 + gz], [s * (0.424 + gx), 0.1395 + gy, -0.066 + gz]], 0.0085, fine ? 8 : 5, 4);
    k.bar([s * (0.398 + gx), 0.1422 + gy, -0.0625 + gz], [s * (0.431 + gx), 0.1385 + gy, -0.068 + gz], 0.0165, undefined, 10);
  }
}

/** Both wheels with their tires. */
export function buildWheels(
  k: ModelKit, front: number, rear: number, tread: Tread, fine: boolean,
  rotors: RotorShape = 'stock', spokeSet: SpokeSet = 'stock',
): void {
  k.on(BONE.frontWheel).part('none');
  wheel(k, front, false, tread, fine, rotors, spokeSet);
  k.on(BONE.rearWheel);
  wheel(k, rear, true, tread, fine, rotors, spokeSet);
}

/** Front and rear brake calipers; gold at the top brake stage. */
export function buildCalipers(k: ModelKit, l: Layout, gold: boolean): void {
  const a = l.axis, low = (x: number, d: number, off = 0): P3 => [x, a.y * d - a.z * off, a.z * d + a.y * off];
  const long = l.rearAxle.distanceTo(l.pivot), finish = gold ? F.gold : F.black;
  k.on(BONE.fork).part('none').dirt('front', 0.75).use(finish)
    .loft([{ at: low(0.082, 0.1, -0.075), w: 0.024, d: 0.03, square: 4 }, { at: low(0.082, 0.17, -0.075), w: 0.024, d: 0.03, square: 4 }], 10);
  k.on(BONE.swingarm).dirt('under', 0.85).use(finish)
    .loft([{ at: [-0.075, 0.02, -long + 0.1], w: 0.022, d: 0.035, square: 4 }, { at: [-0.075, 0.085, -long + 0.09], w: 0.022, d: 0.035, square: 4 }], 10);
}

/** Piggyback reservoir beside the rear shock. */
export function buildReservoir(k: ModelKit, fine: boolean): void {
  if (!fine) return;
  k.on(BONE.shock).part('none').dirt('under', 0.55);
  k.use(F.shock).bar([0.05, 0.6, -0.01], [0.05, 0.94, -0.01], 0.016, undefined, 10);
  k.use(F.alloy).bar([0.016, 0.88, -0.005], [0.05, 0.88, -0.01], 0.011, undefined, 6);
  k.use(F.gold).bar([0.05, 0.56, -0.01], [0.05, 0.6, -0.01], 0.015, 0.016, 10);
}

/** Small gold steering damper on the top triple clamp. */
export function buildDamper(k: ModelKit, l: Layout): void {
  const a = l.axis;
  k.on(BONE.steering).part('none').dirt('front', 0.25).use(F.gold)
    .box([0.042, 0.022, 0.042], [0, a.y * 0.062 - 0.008, a.z * 0.062 - 0.016], [-Math.atan2(-a.z, a.y), 0, 0]);
}

/** The battery case of an electric bike: stock, slim sprint, or finned long-range. */
export function buildPack(k: ModelKit, pack: PackShape, fine: boolean): void {
  const w = pack === 'sprint' ? 0.84 : pack === 'long' ? 1.05 : 1, d = pack === 'sprint' ? 0.9 : 1;
  k.on(BONE.body).part('under').dirt('under', 0.55).use(F.matt).loft([
    { at: [0, 0.4, 0.17], w: 0.1 * w, d: 0.085 * d, square: 6 },
    { at: [0, 0.46, 0.185], w: 0.118 * w, d: 0.12 * d, square: 6 },
    { at: [0, 0.74, 0.21], w: 0.118 * w, d: 0.15 * d, square: 6 },
    { at: [0, 0.8, 0.21], w: 0.1 * w, d: 0.13 * d, square: 6 },
  ], fine ? 24 : 10);
  const side = 0.121 * w;
  k.use(F.alloy);
  if (pack === 'long') {
    const fins = fine ? 8 : 3;
    for (let i = 0; i < fins; i++)
      for (const s of [-1, 1]) k.box([0.022, 0.008, 0.23], [s * (side + 0.008), 0.48 + (i / (fins - 1)) * 0.25, 0.205], [0.06, 0, 0]);
  } else if (fine) {
    for (let i = 0; i < 7; i++)
      for (const s of [-1, 1]) k.box([0.008, 0.24, 0.014], [s * side, 0.6, 0.1 + i * 0.034 * d], [0.09, 0, 0]);
  }
  if (fine) {
    k.use(F.steel);
    for (const s of [-1, 1])
      for (const [y, z] of [[0.47, 0.1], [0.47, 0.29], [0.76, 0.1], [0.76, 0.33]] as const)
        k.bar([s * (side - 0.004), y, 0.2 + (z - 0.2) * d], [s * (side + 0.004), y, 0.2 + (z - 0.2) * d], 0.007, undefined, 6);
  }
}
