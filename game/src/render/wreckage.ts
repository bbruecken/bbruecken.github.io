/**
 * What becomes of things that are broken. Where each lies in the end is the same for
 * everyone, as `World` says; how it gets there is only for the eye. All of it is worked
 * out from the break and its age, so a replay can stand still or jump about.
 */
import {
  BoxGeometry, Color, Group, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, TorusGeometry, Vector3,
} from 'three';
import type { Break, Vec3 } from '../contracts/bike.ts';
import { TICK_HZ } from '../contracts/sim.ts';
import type { MapDef, Prop } from '../contracts/map.ts';
import { BOUGH, woodenFences } from '../maps/solids.ts';
import { SHOVED, speedOf, twistOf, wayOf, type World } from '../sim/breaks.ts';
import { barrelColour, binColour, CLAY, WOOD } from './loose.ts';
import { TEAM } from './props.ts';
import { seeded } from './rand.ts';
import { decorate, type Shared } from './shade.ts';
import type { StandIns } from './stand-ins.ts';
import type { Look } from './theme.ts';

/** Pieces at once; past this the oldest go. */
export const PIECES = 420, TYRES = 48;
/** The last of them shrink away over so many seconds before their place is needed. */
const SPARE = 40;
const G = 9.81;
const UP = new Vector3(0, 1, 0);

/** How a thing goes over in one piece: height of its middle, and of its middle once it lies. */
interface Fall { middle: number; /** How far ahead of its foot the middle is. */ out?: number; /** It lay level to begin with, and drops. */ level?: boolean; lies: number; /** Which way it is thin: it lands on that. */ thin?: 'along' | 'across'; /** Extra turns for each m/s, and the most. */ turns?: number; most?: number; rolls?: number; squash?: number; /** Angle it ends at, if it does not go all the way over. */ over?: number; hop?: number }
const FALLS: Partial<Record<Prop['kind'], Fall>> = {
  cone: { middle: 0.18, lies: 0.13, turns: 0.12, most: 3, hop: 1.5 },
  post: { middle: 0.65, lies: 0.05, turns: 0.05, most: 1 },
  flag: { middle: 1.45, lies: 0.05, thin: 'across', hop: 0.4 },
  banner: { middle: 0.45, lies: 0.05, thin: 'across', hop: 0.5 },
  sign: { middle: 1.2, lies: 0.06, thin: 'along', hop: 0.4 },
  arrow: { middle: 0.65, lies: 0.06, thin: 'along', hop: 0.6 },
  fence: { middle: 0.55, lies: 0.12, thin: 'across', hop: 0.4 },
  bin: { middle: 0.45, lies: 0.26, turns: 0, rolls: 0.27 },
  barrel: { middle: 0.45, lies: 0.28, turns: 0, rolls: 0.28, hop: 0.7 },
  carton: { middle: 0.22, lies: 0.1, turns: 0.1, most: 2, squash: 0.45, hop: 1.3 },
  roadsign: { middle: 1.25, lies: 0.06, hop: 0.5 },
  bush: { middle: 0.35, lies: 0.1, squash: 0.5, hop: 0.2, over: 0.6 },
  tree: { middle: 1.8, lies: 0.24, hop: 0 },
  bough: { middle: 1.28, lies: 0.12, out: BOUGH.reach / 2 + 0.1, level: true, hop: 0.3 },
};
/** Of leaves. */
const SAPLINGS: Fall = { middle: 4.5, lies: 1.1, hop: 0 };

class Piece {
  live = false;
  order = 0;
  /** World.tick at which it began to fly. */
  at = 0;
  from = new Vector3();
  to = new Vector3();
  /** Seconds until it lies. */
  time = 1;
  /** Speed upwards at first, m/s. */
  up = 0;
  /** Leaves and paper sail down. */
  sail = false;
  size = new Vector3();
  end = new Quaternion();
  axis = new Vector3();
  spin = 0;
  /** Lies still and need not be looked at again. */
  still = false;
}

const q = new Quaternion(), q2 = new Quaternion(), v = new Vector3(), v2 = new Vector3(), one = new Vector3(), m = new Matrix4(), m2 = new Matrix4();
const colour = new Color();

/** Height over the ground of something thrown up with `up`, `t` s ago, that bounces twice. */
function hop(up: number, t: number): number {
  for (let i = 0; i < 3; i++) {
    const lasts = (2 * up) / G;
    if (t < lasts) return up * t - 0.5 * G * t * t;
    t -= lasts;
    up *= 0.36;
  }
  return 0;
}

/** Height of something `t` s after it flew off with `up`: it falls to `to`, and bounces there. */
export function heightAt(from: number, to: number, up: number, t: number): number {
  const down = (up + Math.sqrt(up * up + 2 * G * Math.max(0, from - to))) / G;
  return t < down ? Math.max(to, from + up * t - 0.5 * G * t * t) : to + hop(0.3 * (G * down - up), t - down);
}

class Pieces {
  readonly mesh: InstancedMesh;
  private all: Piece[];
  private used = 0;
  private count = 0;

  constructor(mesh: InstancedMesh, most: number) {
    this.mesh = mesh;
    this.all = Array.from({ length: most }, () => new Piece());
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.setColorAt(0, colour.setHex(0xffffff));
  }

  /** The next free one, or the oldest. */
  take(hex: number, light = 1): Piece {
    const i = this.used % this.all.length;
    const p = this.all[i]!;
    p.order = ++this.used;
    p.live = true;
    p.still = p.sail = false;
    this.count = Math.max(this.count, i + 1);
    this.mesh.setColorAt(i, colour.setHex(hex).multiplyScalar(light));
    this.mesh.instanceColor!.needsUpdate = true;
    this.mesh.count = this.count;
    this.mesh.visible = true;
    return p;
  }

  clear(): void {
    for (const p of this.all) p.live = false;
    this.used = this.count = this.mesh.count = 0;
    this.mesh.visible = false;
  }

  draw(tick: number): void {
    const { all, mesh } = this;
    let changed = false;
    for (let i = 0; i < this.count; i++) {
      const p = all[i]!;
      const leaves = this.used - p.order - (all.length - SPARE);
      if (p.still && leaves <= 0) continue;
      const t = Math.max(0, (tick - p.at) / TICK_HZ);
      const s = Math.min(1, t / p.time);
      const ease = 1 - (1 - s) * (1 - s);
      const bare = leaves > 0 ? Math.max(0, 1 - leaves / SPARE) : 1;
      v.lerpVectors(p.from, p.to, p.sail ? s : ease);
      if (p.sail) {
        v.y = p.from.y + (p.to.y - p.from.y) * s + hop(p.up, t);
        v.x += 0.18 * Math.sin(t * 3 + p.order) * (1 - s);
        v.z += 0.18 * Math.cos(t * 2.3 + p.order) * (1 - s);
      } else {
        // Falls from where it was, then bounces along the ground.
        v.y = s < 1 ? heightAt(p.from.y, p.to.y, p.up, t) : p.to.y;
      }
      q.setFromAxisAngle(p.axis, p.spin * (1 - ease)).multiply(p.end);
      mesh.setMatrixAt(i, m.compose(v, q, one.copy(p.size).multiplyScalar(bare)));
      if (s >= 1) p.still = true;
      changed = true;
    }
    if (changed) {
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, this.count * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

interface Moving {
  b: Break;
  prop: Prop;
  home: Matrix4;
  /** Where its foot was when hit. */
  start: Vector3;
  end: Vector3;
  shown: boolean;
}

export interface Wreckage {
  group: Group;
  /** Call once a frame. `blend` as for the bike. */
  update(world: World, blend: number): void;
  /** For checks. */
  readonly state: { moving: number; still: number };
  dispose(): void;
}

export function createWreckage(map: MapDef, look: Look, shared: Shared, standIns: StandIns): Wreckage {
  const { ground, theme } = map;
  const group = new Group();
  const material = decorate(new MeshLambertMaterial(), shared, { key: 'bits' });
  const box = new BoxGeometry(1, 1, 1), ring = new TorusGeometry(0.25, 0.115, 7, 14);
  const bits = new Pieces(new InstancedMesh(box, material, PIECES), PIECES);
  const tyres = new Pieces(new InstancedMesh(ring, material, TYRES), TYRES);
  group.add(bits.mesh, tyres.mesh);

  let world: World | null = null, epoch = -1, restored = -1, thudded = 0;
  const drawn = new Map<number, Break>();
  let moving: Moving[] = [];

  /** Turns `end` so that the piece lies on the ground there. */
  const lie = (x: number, z: number, turn: number, out: Quaternion) => {
    const n = ground.normal(x, z);
    return out.setFromUnitVectors(UP, v2.set(n.x, n.y, n.z)).multiply(q2.setFromAxisAngle(UP, turn));
  };

  interface Throw { size: readonly [number, number, number]; hex: number; light?: number; /** In the prop's own axes. */ at: readonly [number, number, number]; /** Share of the way to where it comes to rest, spread round it, m. */ far?: number; wide?: number; up?: number; sail?: boolean }
  /** Lets fly one piece of a thing. The thinnest way of a box is its height. */
  function fling(from: Pieces, b: Break, home: Matrix4, next: () => number, t: Throw): void {
    const p = from.take(t.hex, (t.light ?? 1) * (0.86 + 0.28 * next()));
    const speed = speedOf(b), way = wayOf(b);
    p.at = b.at;
    p.from.set(...t.at).applyMatrix4(home);
    const far = (t.far ?? 1) * Math.min(6, 0.2 * speed + 0.3) * (0.4 + 0.9 * next()), wide = (t.wide ?? 0.6) * (0.5 + 0.06 * speed);
    const x = p.from.x + way.x * far + (next() - 0.5) * 2 * wide, z = p.from.z + way.z * far + (next() - 0.5) * 2 * wide;
    p.size.set(...t.size);
    p.to.set(x, ground.height(x, z) + 0.5 * (from === tyres ? 0.23 : t.size[1]), z);
    lie(x, z, next() * 7, p.end);
    if (from === tyres) p.end.multiply(q2.setFromAxisAngle(v2.set(1, 0, 0), Math.PI / 2));
    p.up = (t.up ?? 1) * (0.5 + 0.12 * Math.min(18, speed)) * (0.5 + next());
    p.sail = t.sail ?? false;
    p.time = p.sail ? 1.6 + 1.8 * next() : 0.7 + 0.05 * Math.min(18, speed) + 0.5 * next();
    if (p.sail) p.up = 0.6 * p.up;
    p.axis.set(next() - 0.5, (next() - 0.5) * 0.5, next() - 0.5).normalize();
    p.spin = (next() < 0.5 ? -1 : 1) * (2 + 0.5 * Math.min(18, speed) * next()) * (from === tyres ? 0.5 : 1);
  }

  const leafColour = (next: () => number) => look.leaves[Math.floor(next() * look.leaves.length)]!;
  function leaves(b: Break, home: Matrix4, next: () => number, count: number, low: number, high: number, wide: number): void {
    for (let i = 0; i < count; i++)
      fling(bits, b, home, next, {
        size: [0.05 + 0.06 * next(), 0.006, 0.04 + 0.04 * next()], hex: leafColour(next), light: 1.3,
        at: [(next() - 0.5) * wide, low + (high - low) * next(), (next() - 0.5) * wide], far: 0.35, wide: 0.7, sail: true,
      });
  }

  /** The bits that fly off. True if nothing of the thing itself is left. */
  function shatter(b: Break, prop: Prop, home: Matrix4): boolean {
    const next = seeded(b.n * 5 + b.hard);
    const splinters = (count: number, hex: number, y: number, long = 0.16) => {
      for (let i = 0; i < count; i++)
        fling(bits, b, home, next, { size: [0.02 + 0.03 * next(), 0.014, long * (0.5 + next())], hex, at: [(next() - 0.5) * 0.2, y * (0.5 + next()), (next() - 0.5) * 0.2], up: 1.5, wide: 0.9 });
    };
    switch (prop.kind) {
      case 'post':
        splinters(4, 0xe7e3d6, 0.3);
        return false;
      case 'sign': case 'arrow': case 'roadsign':
        splinters(4, 0x4a4e54, 0.3, 0.1);
        return false;
      case 'fence': {
        if (!woodenFences(theme)) return false;
        fling(bits, b, home, next, { size: [0.1, 0.1, 1.1], hex: 0x8a6d4b, at: [0, 0.55, -1.25], far: 0.5 });
        for (const y of [0.42, 0.92]) {
          // Each rail breaks somewhere, not in the middle.
          const cut = 0.35 + 0.3 * next();
          for (const [mid, long] of [[-1.26 + 1.26 * cut, 2.52 * cut], [1.26 - 1.26 * (1 - cut), 2.52 * (1 - cut)]] as const)
            fling(bits, b, home, next, { size: [0.13, 0.045, long], hex: 0xa08562, at: [0.06, y, mid], far: 0.9, wide: 0.35, up: 1.1 });
        }
        splinters(9, 0xc9a877, 0.9, 0.22);
        return true;
      }
      case 'bale': {
        const high = (prop.variant ?? 0) % 3 === 2 ? 2 : 1;
        for (let h = 0; h < high; h++)
          for (let i = 0; i < 6; i++)
            fling(bits, b, home, next, { size: [0.46, 0.12 + 0.05 * next(), 0.3 + 0.1 * next()], hex: 0xb5975a, at: [0, 0.23 + 0.46 * h, -0.5 + i * 0.2], far: 0.6, wide: 0.5, up: 0.6 });
        for (let i = 0; i < 24 * high; i++)
          fling(bits, b, home, next, { size: [0.03 + 0.05 * next(), 0.012, 0.16 + 0.16 * next()], hex: 0xcdb47a, at: [(next() - 0.5) * 0.5, 0.46 * high * next(), (next() - 0.5) * 1.1], wide: 1.1, up: 1.6 });
        return true;
      }
      case 'tyres':
        for (let i = 0; i < 4; i++) {
          const plain = (i + (prop.variant ?? 0)) % 2 !== 0;
          fling(tyres, b, home, next, { size: [1, 1, 1], hex: plain ? 0x1c1d1f : (prop.variant ?? 0) % 2 ? TEAM[(prop.variant ?? 0) % TEAM.length]! : 0xc9c6be, at: [0, 0.11 + i * 0.205, 0], far: 1.1, wide: 0.9, up: 1.2 });
        }
        return true;
      case 'crate':
        for (let i = 0; i < 9; i++)
          fling(bits, b, home, next, { size: [0.14, 0.025, 0.6 * (next() < 0.3 ? 0.5 : 1)], hex: WOOD, at: [(next() - 0.5) * 0.5, 0.1 + 0.4 * next(), (next() - 0.5) * 0.5], up: 1.2, wide: 0.7 });
        splinters(8, WOOD, 0.3);
        return true;
      case 'pallet':
        for (let i = 0; i < 12; i++)
          fling(bits, b, home, next, { size: [0.12, 0.025, i % 4 === 3 ? 1.1 : 0.95 * (next() < 0.3 ? 0.5 : 1)], hex: WOOD, at: [(next() - 0.5) * 0.6, 0.08 + 0.35 * next(), (next() - 0.5)], far: 0.8, up: 0.8 });
        splinters(8, WOOD, 0.3);
        return true;
      case 'bin':
        fling(bits, b, home, next, { size: [0.44, 0.06, 0.44], hex: binColour(prop.variant ?? 0), light: 0.7, at: [0, 0.92, 0], up: 2 });
        for (let i = 0; i < 8; i++)
          fling(bits, b, home, next, { size: [0.08 + 0.1 * next(), 0.02 + 0.03 * next(), 0.1 + 0.1 * next()], hex: [0xe9e6dc, 0xb03a2c, 0x3f6fb0, 0x9b8a6a][i % 4]!, at: [0, 0.7, 0], up: 1.8, wide: 0.9 });
        return false;
      case 'barrel':
        splinters(3, barrelColour(prop.variant ?? 0), 0.3, 0.08);
        return false;
      case 'pot':
        for (let i = 0; i < 10; i++)
          fling(bits, b, home, next, { size: [0.1 + 0.12 * next(), 0.025, 0.1 + 0.1 * next()], hex: CLAY, at: [(next() - 0.5) * 0.4, 0.35 * next(), (next() - 0.5) * 0.4] });
        for (let i = 0; i < 6; i++)
          fling(bits, b, home, next, { size: [0.16 * next() + 0.06, 0.05, 0.14], hex: 0x3b2c20, at: [0, 0.3, 0], far: 0.6, wide: 0.4, up: 0.6 });
        for (let i = 0; i < 9; i++)
          fling(bits, b, home, next, { size: [0.07, 0.01, 0.26], hex: 0x4d7a35, at: [(next() - 0.5) * 0.3, 0.55, (next() - 0.5) * 0.3], far: 0.8 });
        return true;
      case 'bough': {
        const y = BOUGH.heights[(prop.variant ?? 0) % 3]!;
        for (let i = 0; i < 9; i++)
          fling(bits, b, home, next, { size: [0.05 + 0.06 * next(), 0.006, 0.04 + 0.04 * next()], hex: leafColour(next), light: 1.3, at: [(next() - 0.5) * 0.5, y, 0.6 + next()], far: 0.4, wide: 0.6, sail: true });
        for (let i = 0; i < 3; i++) fling(bits, b, home, next, { size: [0.02, 0.014, 0.1 + 0.12 * next()], hex: 0x8a6a48, at: [0, y, 0.25], up: 1.2 });
        return false;
      }
      case 'bush':
        leaves(b, home, next, 14, 0.2, 0.9, 1);
        return false;
      case 'tree':
        if (theme !== 'desert') {
          leaves(b, home, next, 12, 0.3 / (prop.scale ?? 1), 1.8 / (prop.scale ?? 1), 1 / (prop.scale ?? 1));
          return false;
        }
        for (let i = 0; i < 8; i++)
          fling(bits, b, home, next, { size: [0.12, 0.06 + 0.06 * next(), 0.14], hex: 0x5d7440, at: [0, 0.3 + 0.8 * next(), 0] });
        return false;
      default:
        return false;
    }
  }

  /** Where a thing is at `t` s after the break; the matrix is in `m`. */
  function pose(o: Moving, t: number): boolean {
    const { b, prop, home, start, end } = o;
    const speed = speedOf(b), way = wayOf(b), size = prop.scale ?? 1;
    if (b.stage === 1 && prop.kind === 'bough') {
      // About the trunk.
      const side = Math.cos(prop.heading) * way.x - Math.sin(prop.heading) * way.z;
      const swing = Math.sign(side) * (0.15 + 0.5 * Math.exp(-t * 3.5) * Math.cos(t * 13)) * Math.min(1, t * 14);
      m.makeRotationY(prop.heading + swing).setPosition(v.setFromMatrixPosition(home));
      return t > 1.6;
    }
    if (b.stage === 1) {
      const pushed = SHOVED.has(prop.kind === 'fence' ? 'barrier' : prop.kind as 'bale');
      const s = Math.min(1, t / 0.45), ease = 1 - (1 - s) * (1 - s);
      const ring = t < 1.6 ? Math.exp(-t * 4) * Math.sin(t * 19) : 0;
      const tilt = pushed ? 0.12 * ring : Math.min(0.55, 0.1 + 0.05 * speed) * ease + 0.16 * ring;
      q.setFromAxisAngle(v2.set(way.z, 0, -way.x), tilt);
      if (pushed) q.multiply(q2.setFromAxisAngle(UP, twistOf(b) * ease));
      v.lerpVectors(start, end, ease);
      m.copy(home).setPosition(0, 0, 0).premultiply(m2.makeRotationFromQuaternion(q)).setPosition(v);
      return t > 1.6;
    }
    const f = prop.kind === 'tree' && theme !== 'desert' ? SAPLINGS : FALLS[prop.kind]!;
    if (f.level) return drops(o, t, f);
    const far = Math.hypot(end.x - start.x, end.z - start.z);
    const time = Math.min(1.8, Math.max(0.55, far > 0.1 ? (2.4 * far) / Math.max(1, speed) : 0.55) + 0.25);
    const s = Math.min(1, t / time), ease = 1 - (1 - s) * (1 - s);
    // Which way it goes over: the way it was hit, or flat on its face.
    let fx = way.x, fz = way.z;
    const h = prop.heading;
    if (f.thin) {
      const [nx, nz] = f.thin === 'along' ? [Math.sin(h), Math.cos(h)] : [Math.cos(h), -Math.sin(h)];
      const sign = nx * way.x + nz * way.z < 0 ? -1 : 1;
      fx = nx * sign;
      fz = nz * sign;
    } else if (f.rolls) [fx, fz] = [way.z, -way.x];
    const turns = Math.min(f.most ?? 0, Math.round((f.turns ?? 0) * speed));
    const over = Math.min(1, t / Math.min(time, 0.5 + 0.25 * turns));
    const angle = ((f.over ?? Math.PI / 2) + 2 * Math.PI * turns) * (1 - (1 - over) * (1 - over));
    const n = ground.normal(end.x, end.z);
    // Along the slope only once it lies.
    q.setFromUnitVectors(UP, v2.set(n.x, n.y, n.z)).slerp(q2.identity(), 1 - over);
    if (f.rolls) q.multiply(q2.setFromAxisAngle(v2.set(way.z, 0, -way.x), (far / f.rolls) * ease));
    else if (!f.thin) q.multiply(q2.setFromAxisAngle(UP, ((b.n % 7) - 3) * 0.25 * ease));
    q.multiply(q2.setFromAxisAngle(v2.set(fz, 0, -fx), angle));
    const middle = f.middle * size, lies = f.lies * size;
    v.lerpVectors(start, end, ease);
    v.y = ground.height(v.x, v.z) + (over < 1 ? Math.max(lies, Math.abs(Math.cos(angle)) * middle + Math.abs(Math.sin(angle)) * lies) : lies) +
      hop((f.hop ?? 1) * Math.min(4, 0.16 * speed), t);
    one.setScalar(size);
    if (f.squash) one.y *= 1 - (1 - f.squash) * over;
    m.compose(v, q.multiply(q2.setFromAxisAngle(UP, h)), one).multiply(m2.makeTranslation(0, -f.middle, 0));
    return t > Math.max(time, 1.2);
  }

  /** A bough: yields and swings back, or comes off and falls. */
  function drops({ b, prop, start, end }: Moving, t: number, f: Fall): boolean {
    const way = wayOf(b), h = prop.heading, high = BOUGH.heights[(prop.variant ?? 0) % 3]!, out = f.out!;
    const drop = Math.sqrt((2 * (high - f.lies)) / G), s = Math.min(1, t / (drop * 1.3)), ease = 1 - (1 - s) * (1 - s);
    v.lerpVectors(start, end, ease);
    const low = ground.height(end.x, end.z), from = ground.height(prop.x, prop.z);
    v.y = Math.max(low + f.lies, from + high - 0.5 * G * t * t) + (t > drop ? hop(0.8, t - drop) : 0);
    const n = ground.normal(end.x, end.z);
    q.identity().slerp(q2.setFromUnitVectors(UP, v2.set(n.x, n.y, n.z)), s);
    q.multiply(q2.setFromAxisAngle(UP, h + (Math.cos(h) * way.x - Math.sin(h) * way.z) * 1.1 * ease)).multiply(q2.setFromAxisAngle(v2.set(0, 0, 1), ((b.n % 5) - 2) * 0.5 * ease));
    m.compose(v, q, one.setScalar(1)).multiply(m2.makeTranslation(0, -high, -out));
    return t > 1.4;
  }

  function begin(b: Break, from: World): void {
    const prop = map.props[b.n];
    const home = prop && standIns.home(prop);
    if (!prop || !home) return;
    const part = from.partsOf(b.n);
    if (!part.length) return;
    const start = new Vector3().setFromMatrixPosition(home);
    // From the middle of what stands there.
    start.x += part.reduce((sum, s) => sum + s.x, 0) / part.length - prop.x;
    start.z += part.reduce((sum, s) => sum + s.z, 0) / part.length - prop.z;
    const old = moving.findIndex((o) => o.b.n === b.n);
    if (old >= 0) moving.splice(old, 1);
    const was = drawn.get(b.n);
    if (was && SHOVED.has(part[0]!.kind)) {
      const at = from.rest(was);
      start.set(at.x, ground.height(at.x, at.z), at.z);
    }
    drawn.set(b.n, b);
    const at = from.rest(b);
    // What only bends stays where it stands.
    const end = b.stage === 1 && !SHOVED.has(part[0]!.kind) ? start.clone() : new Vector3(at.x, ground.height(at.x, at.z), at.z);
    if (b.stage === 2) {
      m2.copy(home);
      if (was) m2.setPosition(start);
      if (shatter(b, prop, m2.clone()) || !FALLS[prop.kind]) return standIns.put(prop, null);
    }
    moving.push({ b, prop, home, start, end, shown: false });
  }

  function clear(): void {
    for (const n of drawn.keys()) {
      const prop = map.props[n];
      if (prop) standIns.restore(prop);
    }
    drawn.clear();
    moving = [];
    bits.clear();
    tyres.clear();
  }

  return {
    group,
    get state() { return { moving: moving.length, still: drawn.size - moving.length }; },
    update(now, blend) {
      if (now !== world || now.restored !== restored) {
        if (drawn.size) clear();
        else if (bits.mesh.visible) bits.clear();
        world = now;
        restored = now.restored;
        epoch = -1;
        thudded = now.thudded;
      }
      if (now.epoch !== epoch) {
        epoch = now.epoch;
        for (const b of now.list) if (drawn.get(b.n) !== b) begin(b, now);
      }
      if (now.thudded !== thudded) {
        for (const t of now.thuds.slice(thudded - now.thudded)) if (t.solid.kind === 'tree') shake(t.solid.x, t.solid.z, t.speed, t.tick, t.at);
        thudded = now.thudded;
      }
      if (!drawn.size && !bits.mesh.visible) return;
      const tick = now.tick - 1 + blend;
      if (moving.length)
        moving = moving.filter((o) => {
          const over = pose(o, Math.max(0, (tick - o.b.at) / TICK_HZ));
          standIns.put(o.prop, m);
          return !over;
        });
      if (bits.mesh.visible) bits.draw(tick);
      if (tyres.mesh.visible) tyres.draw(tick);
    },
    dispose() {
      box.dispose();
      ring.dispose();
      material.dispose();
      bits.mesh.dispose();
      tyres.mesh.dispose();
    },
  };

  /** A trunk that holds lets go of leaves. */
  function shake(x: number, z: number, speed: number, at: number, hit: Vec3): void {
    if (theme === 'desert') return;
    const next = seeded(Math.round(x * 31 + z * 17 + at));
    const home = new Matrix4().makeTranslation(x, ground.height(x, z), z);
    const b: Break = { n: 0, stage: 2, dir: Math.round((Math.atan2(hit.x - x, hit.z - z) * 128) / Math.PI) & 255, hard: 4, at };
    leaves(b, home, next, Math.min(40, Math.round(8 + 2.5 * speed)), 1.8, 4.5, 3);
  }
}
