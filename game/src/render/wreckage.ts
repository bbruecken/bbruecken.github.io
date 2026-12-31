/**
 * What becomes of things that are broken. Where each lies in the end is the same for
 * everyone, as `World` says; how it gets there is only for the eye. All of it is worked
 * out from the break and its age, so a replay can stand still or jump about.
 */
import {
  BoxGeometry, Color, Group, InstancedMesh, Matrix4, MeshLambertMaterial, MeshPhongMaterial, Quaternion, TorusGeometry, Vector3,
} from 'three';
import type { Break, Ground, Solid, SolidKind, Vec3 } from '../contracts/bike.ts';
import { TICK_HZ } from '../contracts/sim.ts';
import type { MapDef, Prop } from '../contracts/map.ts';
import { BOUGH, woodenFences } from '../maps/solids.ts';
import { BREAKS, flightOf, rollsOf, SHOVED, slewOf, speedOf, thingOf, twistOf, wayOf, type World } from '../sim/breaks.ts';
import { binColour, CLAY, WOOD } from './loose.ts';
import { GLASS, holeShape, splinterShape } from './glass.ts';
import type { LooseShade } from './loose-shade.ts';
import { LOOSE_SETS, lookOf, STACKS, tyreColour } from './props.ts';
import { seeded } from './rand.ts';
import { decorate, type Shared } from './shade.ts';
import type { StandIns } from './stand-ins.ts';
import { BALE_SIZE, FLAKE, flakeShape, scatterShape, STALK, strawMaterial } from './straw.ts';
import type { Look } from './theme.ts';

/** Pieces at once; past this the oldest go. */
export const PIECES = 420, TYRES = 48, FLAKES = 24, SCATTERS = 32, SPLINTERS = 480, HOLES = 40;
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
  carton: { middle: 0.22, lies: 0.1, turns: 0.1, most: 2, squash: 0.45, over: Math.PI, hop: 1.3 },
  roadsign: { middle: 1.25, lies: 0.06, hop: 0.5 },
  bush: { middle: 0.35, lies: 0.1, squash: 0.5, hop: 0.2, over: 0.6 },
  tree: { middle: 1.8, lies: 0.24, hop: 0 },
  bough: { middle: 1.28, lies: 0.12, out: BOUGH.reach / 2 + 0.1, level: true, hop: 0.3 },
};
/** Half the sides of what goes over or is shoved in one piece, for the soft shade under it. */
const HALVES: Partial<Record<Prop['kind'], readonly [number, number, number]>> = {
  cone: [0.17, 0.18, 0.17], post: [0.05, 0.65, 0.05], flag: [0.04, 1.45, 0.3], banner: [0.04, 0.45, 1.4], sign: [0.8, 1.2, 0.05], arrow: [0.6, 0.65, 0.05],
  fence: [0.06, 0.55, 1.25], bin: [0.27, 0.45, 0.27], barrel: [0.29, 0.45, 0.29], carton: [0.25, 0.22, 0.3], roadsign: [0.2, 1.25, 0.04], bush: [0.5, 0.35, 0.5],
  bough: [0.4, 0.1, 1.1], crate: [0.32, 0.3, 0.32], pallet: [0.5, 0.07, 0.6], tyres: [0.36, 0.41, 0.36], pot: [0.28, 0.3, 0.28],
};
/** Of leaves. */
const SAPLINGS: Fall = { middle: 4.5, lies: 1.1, hop: 0 };

/** What of a map's own model breaks: it does so as any other thing of that kind. */
const breaksAs = (prop: Prop): SolidKind | undefined => prop.parts?.find((p) => BREAKS[p.kind])?.kind;
/** What is shoved instead of bent. */
const shoved = (prop: Prop): boolean =>
  SHOVED.has(prop.kind === 'made' ? breaksAs(prop)! : prop.kind === 'fence' ? 'barrier' : prop.kind as 'crate');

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
  /** Spreads out where it lies instead of flying there. */
  grows = false;
  /** Seconds until it has gone, for small stuff that thins out. */
  life = Infinity;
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
  private spare: number;

  /** `shades`: a soft shade under each that is no mere splinter, given half its sides at size one. */
  constructor(mesh: InstancedMesh, most: number, private shades?: { under: LooseShade; ground: Ground; half: readonly [number, number, number] }) {
    this.mesh = mesh;
    this.spare = Math.min(SPARE, most / 6);
    this.all = Array.from({ length: most }, () => new Piece());
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    // After the soft shade.
    mesh.renderOrder = 2;
    mesh.setColorAt(0, colour.setHex(0xffffff));
  }

  /** The next free one, or the oldest. */
  take(hex: number, light = 1): Piece {
    const i = this.used % this.all.length;
    const p = this.all[i]!;
    p.order = ++this.used;
    p.live = true;
    p.still = p.sail = p.grows = false;
    p.life = Infinity;
    this.count = Math.max(this.count, i + 1);
    this.mesh.setColorAt(i, colour.setHex(hex).multiplyScalar(light));
    this.mesh.instanceColor!.needsUpdate = true;
    this.mesh.count = this.count;
    this.mesh.visible = true;
    return p;
  }

  clear(): void {
    for (const p of this.all) {
      if (p.live) this.shades?.under.remove(p);
      p.live = false;
    }
    this.used = this.count = this.mesh.count = 0;
    this.mesh.visible = false;
  }

  draw(tick: number): void {
    const { all, mesh } = this;
    let changed = false;
    for (let i = 0; i < this.count; i++) {
      const p = all[i]!;
      const leaves = this.used - p.order - (all.length - this.spare);
      const t = Math.max(0, (tick - p.at) / TICK_HZ);
      if (p.still && leaves <= 0 && t < p.life) continue;
      const s = Math.min(1, t / p.time);
      const ease = 1 - (1 - s) * (1 - s);
      const bare = (leaves > 0 ? Math.max(0, 1 - leaves / this.spare) : 1) * (p.grows ? Math.max(0.01, s) : 1) * (t < p.life ? 1 : Math.max(0, 1 - 1.5 * (t - p.life)));
      if (bare === 0) p.life = Infinity;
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
      if (this.shades) {
        const { under, ground, half } = this.shades;
        one.set(half[0], half[1], half[2]).multiply(p.size).multiplyScalar(bare);
        const longest = Math.max(one.x, one.y, one.z), least = Math.min(one.x, one.y, one.z), middle = one.x + one.y + one.z - longest - least;
        if (longest > 0.125 && middle > 0.04) under.put(p, v, q, one, ground);
        else under.remove(p);
      }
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
  /** How a bale lay before, but for the slope. */
  lay: Quaternion;
}

export interface Wreckage {
  group: Group;
  /** Call once a frame. `blend` as for the bike. */
  update(world: World, blend: number): void;
  /** For checks. */
  readonly state: { moving: number; still: number };
  dispose(): void;
}

export function createWreckage(map: MapDef, look: Look, shared: Shared, standIns: StandIns, under: LooseShade): Wreckage {
  const { ground, theme } = map;
  const group = new Group();
  const material = decorate(new MeshLambertMaterial(), shared, { key: 'bits' });
  const box = new BoxGeometry(1, 1, 1), ring = new TorusGeometry(0.25, 0.115, 7, 14);
  const bits = new Pieces(new InstancedMesh(box, material, PIECES), PIECES, { under, ground, half: [0.5, 0.5, 0.5] });
  const tyres = new Pieces(new InstancedMesh(ring, material, TYRES), TYRES, { under, ground, half: [0.365, 0.365, 0.115] });
  // These two are only drawn once a bale has been hit.
  const straw = decorate(strawMaterial(), shared, { key: 'loose straw' });
  const flake = flakeShape(), stalk = scatterShape();
  const flakes = new Pieces(new InstancedMesh(flake, straw, FLAKES), FLAKES, { under, ground, half: [FLAKE[0] / 2, FLAKE[1] / 2, FLAKE[2] / 2] });
  const scatters = new Pieces(new InstancedMesh(stalk, straw, SCATTERS), SCATTERS);
  scatters.mesh.castShadow = false;
  // And these once a shop window is broken.
  const lit = { sunlight: 'float sunlit = 1.0;' };
  const shiny = decorate(new MeshPhongMaterial({ vertexColors: true, specular: 0xffffff, shininess: 40 }), shared, { ...lit, key: 'glass' });
  const dim = decorate(new MeshLambertMaterial({ vertexColors: true }), shared, { ...lit, key: 'hole' });
  const splinter = splinterShape(), hole = holeShape();
  const splinters_ = new Pieces(new InstancedMesh(splinter, shiny, SPLINTERS), SPLINTERS);
  const holes = new Pieces(new InstancedMesh(hole, dim, HOLES), HOLES);
  splinters_.mesh.castShadow = holes.mesh.castShadow = holes.mesh.receiveShadow = false;
  const heaps = [bits, tyres, flakes, scatters, splinters_, holes];
  group.add(...heaps.map((h) => h.mesh));

  let world: World | null = null, epoch = -1, restored = -1, thudded = 0;
  const drawn = new Map<number, Break>();
  let moving: Moving[] = [];

  /** Half the sides of a map's own model, at size one. */
  const halfOf = (prop: Prop): readonly [number, number, number] | undefined => {
    const box = standIns.sizes.get(prop);
    return box ? [(box.max.x - box.min.x) / 2, box.max.y / 2, (box.max.z - box.min.z) / 2] : HALVES[prop.kind];
  };
  function fallOf(prop: Prop): Fall | undefined {
    if (prop.kind === 'tree' && theme !== 'desert') return SAPLINGS;
    const half = prop.kind === 'made' && halfOf(prop);
    if (!half) return FALLS[prop.kind];
    if (breaksAs(prop) === 'bush') return SAPLINGS;
    const [x, middle, z] = half, thin = x > 1.5 * z ? 'along' : z > 1.5 * x ? 'across' : undefined;
    return { middle, lies: thin ? Math.min(x, z) : Math.max(x, z), hop: 0.4, ...(thin ? { thin } : {}) };
  }

  /** Turns `end` so that the piece lies on the ground there. */
  const lie = (x: number, z: number, turn: number, out: Quaternion) => {
    const n = ground.normal(x, z);
    return out.setFromUnitVectors(UP, v2.set(n.x, n.y, n.z)).multiply(q2.setFromAxisAngle(UP, turn));
  };

  interface Throw { size: readonly [number, number, number]; hex: number; light?: number; /** In the prop's own axes. */ at: readonly [number, number, number]; /** Share of the way to where it comes to rest, spread round it, m. */ far?: number; wide?: number; up?: number; sail?: boolean; /** Times the whirling. */ spin?: number }
  /** Lets fly one piece of a thing. The thinnest way of a box is its height. */
  function fling(from: Pieces, b: Break, home: Matrix4, next: () => number, t: Throw): Piece {
    const p = from.take(t.hex, (t.light ?? 1) * (0.86 + 0.28 * next()));
    const speed = speedOf(b), way = wayOf(b);
    p.at = b.at;
    p.from.set(...t.at).applyMatrix4(home);
    const far = (t.far ?? 1) * Math.min(6, 0.2 * speed + 0.3) * (0.4 + 0.9 * next()), wide = (t.wide ?? 0.6) * (0.5 + 0.06 * speed);
    const x = p.from.x + way.x * far + (next() - 0.5) * 2 * wide, z = p.from.z + way.z * far + (next() - 0.5) * 2 * wide;
    p.size.set(...t.size);
    p.to.set(x, ground.height(x, z) + 0.5 * (from === tyres ? 0.23 : from === flakes ? 0.92 * FLAKE[1] * t.size[1] : t.size[1]), z);
    lie(x, z, next() * 7, p.end);
    if (from === tyres) p.end.multiply(q2.setFromAxisAngle(v2.set(1, 0, 0), Math.PI / 2));
    p.up = (t.up ?? 1) * (0.5 + 0.12 * Math.min(18, speed)) * (0.5 + next());
    p.sail = t.sail ?? false;
    p.time = p.sail ? 1.6 + 1.8 * next() : 0.7 + 0.05 * Math.min(18, speed) + 0.5 * next();
    if (p.sail) p.up = 0.6 * p.up;
    p.axis.set(next() - 0.5, (next() - 0.5) * 0.5, next() - 0.5).normalize();
    p.spin = (next() < 0.5 ? -1 : 1) * (2 + 0.5 * Math.min(18, speed) * next()) * (t.spin ?? (from === tyres ? 0.5 : 1));
    return p;
  }

  const leafColour = (next: () => number) => look.leaves[Math.floor(next() * look.leaves.length)]!;
  function leaves(b: Break, home: Matrix4, next: () => number, count: number, low: number, high: number, wide: number): void {
    for (let i = 0; i < count; i++)
      fling(bits, b, home, next, {
        size: [0.05 + 0.06 * next(), 0.006, 0.04 + 0.04 * next()], hex: leafColour(next), light: 1.3,
        at: [(next() - 0.5) * wide, low + (high - low) * next(), (next() - 0.5) * wide], far: 0.35, wide: 0.7, sail: true,
      });
  }

  /** What comes off a bale that is hit: stalks and chaff that drift down, and a flat scatter where it was. */
  function chaff(b: Break, home: Matrix4, next: () => number, count: number, mats: number, under: readonly Vector3[] = []): void {
    const wide = () => (next() - 0.5) * BALE_SIZE[0], long = () => (next() - 0.5) * BALE_SIZE[2];
    for (let i = 0; i < count; i++)
      fling(bits, b, home, next, {
        size: [0.01, 0.006, 0.08 + 0.12 * next()], hex: STALK, light: 1.15, at: [wide(), 0.1 + 0.4 * next(), long()],
        far: 0.5, wide: 0.7, up: 0.9, sail: i % 4 !== 0,
      });
    // Chaff is fine and hangs about.
    for (let i = 0; i < count * 0.8; i++)
      fling(bits, b, home, next, {
        size: [0.014 + 0.014 * next(), 0.004, 0.014 + 0.016 * next()], hex: 0xd9c491, light: 1.1, at: [wide(), 0.2 + 0.4 * next(), long()],
        far: 0.35, wide: 0.8, up: 1.1, sail: true,
      });
    const way = wayOf(b), from = new Vector3(0, 0, 0).applyMatrix4(home);
    for (let i = 0; i < mats; i++) {
      const p = scatters.take(0xffffff, 0.9 + 0.2 * next()), along = i * (0.35 + 0.02 * speedOf(b)), side = (next() - 0.5) * 0.8 * Math.min(1, i);
      const x = under[i]?.x ?? from.x + way.x * along - way.z * side, z = under[i]?.z ?? from.z + way.z * along + way.x * side, size = (mats > 1 ? 1.05 : 0.7) * (0.8 + 0.4 * next());
      p.at = b.at + (0.12 + 0.1 * i) * TICK_HZ;
      p.grows = true;
      p.to.set(x, ground.height(x, z) + 0.004, z);
      p.from.copy(p.to);
      p.size.set(size, 1, size);
      lie(x, z, next() * 7, p.end);
      p.up = p.spin = 0;
      p.axis.copy(UP);
      p.time = 0.7;
    }
  }

  /** The bits that fly off. True if nothing of the thing itself is left. */
  function shatter(b: Break, prop: Prop, home: Matrix4): boolean {
    const next = seeded(b.n * 5 + b.hard);
    const splinters = (count: number, hex: number, y: number, long = 0.16) => {
      for (let i = 0; i < count; i++)
        fling(bits, b, home, next, { size: [0.02 + 0.03 * next(), 0.014, long * (0.5 + next())], hex, at: [(next() - 0.5) * 0.2, y * (0.5 + next()), (next() - 0.5) * 0.2], up: 1.5, wide: 0.9 });
    };
    switch (prop.kind) {
      case 'made': {
        const [x, y, z] = halfOf(prop)!, as = breaksAs(prop), anywhere = () => [(next() - 0.5) * 2 * x, (0.1 + 0.8 * next()) * 2 * y, (next() - 0.5) * 2 * z] as const;
        if (as === 'bush') leaves(b, home, next, 16, 0.4, 3, 1.6);
        else if (as === 'sign' || as === 'barrier') splinters(6, 0x4a4e54, 0.3, 0.1);
        else if (as !== 'crate') splinters(7, 0xa08562, 0.5);
        else {
          for (let i = 0; i < 26; i++)
            fling(bits, b, home, next, { size: [0.14, 0.025, 0.8 * (next() < 0.3 ? 0.5 : 1)], hex: WOOD, at: anywhere(), up: 1.2, wide: 1 });
          splinters(10, WOOD, 0.5);
        }
        return as === 'crate';
      }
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
        // The strings snap and it slumps apart: a few thick flakes, one way or the other.
        const count = 2 + Math.floor(next() * 2.99), long = BALE_SIZE[2] / count;
        const under: Vector3[] = [];
        for (let i = 0; i < count; i++)
          under.push(fling(flakes, b, home, next, {
            size: [0.95 + 0.25 * next(), (0.75 * long) / FLAKE[1] / (count === 2 ? 1.5 : 1.15), 0.95 + 0.2 * next()], hex: 0xffffff, light: 1.12,
            at: [0, 0.23, -BALE_SIZE[2] / 2 + (i + 0.5) * long], far: 0.4, wide: 0.3, up: 0.45, spin: 0.35,
          }).to);
        chaff(b, home, next, 34, count + 1, under);
        return true;
      }
      case 'tyres':
        for (let i = 0; i < 4; i++)
          fling(tyres, b, home, next, { size: [1, 1, 1], hex: tyreColour(i, lookOf(prop, STACKS)), light: 0.85, at: [0, 0.11 + i * 0.205, 0], far: 1.1, wide: 0.9, up: 1.2 });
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
        fling(bits, b, home, next, { size: [0.44, 0.06, 0.44], hex: binColour(lookOf(prop, LOOSE_SETS)), light: 0.7, at: [0, 0.92, 0], up: 2 });
        for (let i = 0; i < 8; i++)
          fling(bits, b, home, next, { size: [0.08 + 0.1 * next(), 0.02 + 0.03 * next(), 0.1 + 0.1 * next()], hex: [0xe9e6dc, 0xb03a2c, 0x3f6fb0, 0x9b8a6a][i % 4]!, at: [0, 0.7, 0], up: 1.8, wide: 0.9 });
        return false;
      case 'pot':
        for (let i = 0; i < 10; i++)
          fling(bits, b, home, next, { size: [0.1 + 0.12 * next(), 0.025, 0.1 + 0.1 * next()], hex: CLAY, at: [(next() - 0.5) * 0.4, 0.35 * next(), (next() - 0.5) * 0.4] });
        for (let i = 0; i < 6; i++)
          fling(bits, b, home, next, { size: [0.16 * next() + 0.06, 0.05, 0.14], hex: 0x3b2c20, at: [0, 0.3, 0], far: 0.6, wide: 0.4, up: 0.6 });
        for (let i = 0; i < 9; i++)
          fling(bits, b, home, next, { size: [0.07, 0.01, 0.26], hex: 0x4d7a35, at: [(next() - 0.5) * 0.3, 0.55, (next() - 0.5) * 0.3], far: 0.8 });
        return true;
      case 'bench': {
        const { wide, high, long } = prop.size ?? { wide: 0.5, high: 0.45, long: 1.8 };
        const wx = wide / 2, wz = long / 2;
        for (const x of [-0.69, 0, 0.69]) {
          const cut = 0.35 + 0.3 * next();
          for (const [mid, len] of [[-wz + wz * cut, long * cut], [wz - wz * (1 - cut), long * (1 - cut)]] as const)
            fling(bits, b, home, next, { size: [wide * 0.3, 0.06, len], hex: 0xb98850, at: [x * wx, high - 0.035, mid], far: 0.85, wide: 0.4, up: 1.1 });
        }
        for (const z of [-0.75, 0.75])
          fling(bits, b, home, next, { size: [wide * 0.8, 0.08, high], hex: 0x44494e, at: [0, high / 2, z * wz], far: 0.65, wide: 0.35, up: 0.9 });
        splinters(8, 0xb98850, high, 0.2);
        return true;
      }
      case 'planter': {
        const { wide, high, long } = prop.size ?? { wide: 1.4, high: 0.6, long: 1.4 };
        const wx = wide / 2, wz = long / 2;
        for (let i = 0; i < 12; i++) {
          const side = i % 4, along = (next() - 0.5) * 1.6, coping = i % 3 === 0;
          const ax = side < 2 ? along * wx : (side === 2 ? -1 : 1) * wx;
          const az = side < 2 ? (side === 0 ? -1 : 1) * wz : along * wz;
          fling(bits, b, home, next, {
            size: [0.16 + 0.2 * next(), coping ? 0.07 : 0.1 + 0.08 * next(), 0.18 + 0.24 * next()],
            hex: coping ? 0xf3efe4 : [0xb9b4aa, 0xc4beb2, 0xaaa89f][i % 3]!,
            at: [ax, coping ? high - 0.04 : high * (0.2 + 0.65 * next()), az],
            far: 0.65, wide: 0.75, up: 0.75,
          });
        }
        for (let i = 0; i < 8; i++)
          fling(bits, b, home, next, {
            size: [0.22 + 0.2 * next(), 0.07 + 0.06 * next(), 0.2 + 0.18 * next()],
            hex: i % 2 ? 0x3b2c20 : 0x4b3828,
            at: [(next() - 0.5) * wide * 0.7, high * (0.3 + 0.55 * next()), (next() - 0.5) * long * 0.7],
            far: 0.55, wide: 0.65, up: 0.55,
          });
        for (let i = 0; i < 10; i++)
          fling(bits, b, home, next, {
            size: [0.08 + 0.06 * next(), 0.014, 0.24 + 0.18 * next()],
            hex: [0x4d7a35, 0x5f8d3c, 0x3f6a31][i % 3]!,
            at: [(next() - 0.5) * wide * 0.6, high + 0.05, (next() - 0.5) * long * 0.6],
            far: 0.7, wide: 0.6, up: 0.9,
          });
        leaves(b, home, next, 8, high, high + 0.3, wide * 0.7);
        return true;
      }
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
        if (theme === 'volcano') {
          splinters(8, 0x2e2624, 1.2, 0.22);
          return false;
        }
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

  /** A shop window falls out of its frame: `pane` is where it was. */
  function window_(b: Break, pane: Solid): void {
    const next = seeded(b.n * 5 + b.hard), high = pane.top - pane.bottom, wide = 2 * pane.radius;
    const home = new Matrix4().makeRotationY(pane.heading).setPosition(pane.x, pane.bottom, pane.z);
    const p = holes.take(0xffffff);
    p.at = b.at;
    p.from.set(0, 0, 0.02).applyMatrix4(home);
    p.to.copy(p.from);
    p.size.set(wide, high, 1);
    p.end.setFromAxisAngle(UP, pane.heading);
    p.axis.copy(UP);
    p.up = p.spin = 0;
    p.time = 0.001;
    drawn.set(b.n, b);
    for (let i = 0; i < 120; i++) {
      const size = i % 5 ? 0.035 + 0.06 * next() : 0.12 + 0.17 * next();
      const s = fling(splinters_, b, home, next, {
        size: [size, 1, size * (0.6 + 0.6 * next())], hex: GLASS, light: 1.1,
        at: [(next() - 0.5) * wide, high * (0.05 + 0.95 * next()), 0.04], far: 0.75 * next() + 0.12, wide: 0.3, up: 0.35, spin: 1.8,
      });
      s.to.y += 0.012 - 0.5;
      // Most of the small ones are soon gone.
      if (i % 4) s.life = 3.5 + 7 * next();
    }
  }

  /** What to add to the height of a box about its middle so that it stands on the ground, turned as `turned`. */
  const support = (turned: Quaternion): number => {
    let sum = 0;
    for (let i = 0; i < 3; i++) sum += Math.abs(v2.set(+(i === 0), +(i === 1), +(i === 2)).applyQuaternion(turned).y) * BALE_SIZE[i]! / 2;
    return sum;
  };
  /** How a bale lies in the end, but for the slope. */
  const lain = (b: Break, lay: Quaternion, much: number, out: Quaternion): Quaternion => {
    const way = wayOf(b);
    return out.setFromAxisAngle(UP, slewOf(b) * much).multiply(q2.setFromAxisAngle(v2.set(way.z, 0, -way.x), Math.PI * rollsOf(b) * much)).multiply(lay);
  };
  const shade = new Matrix4();
  /** A bale goes over as one, heavily. Also leaves where its soft shade lies in `shade`. */
  function tumble({ b, start, end, lay }: Moving, t: number): boolean {
    const speed = speedOf(b), way = wayOf(b), time = flightOf(b), s = Math.min(1, t / time), ease = 1 - (1 - s) * (1 - s);
    v.lerpVectors(start, end, ease);
    const foot = ground.height(v.x, v.z), lift = start.y - ground.height(start.x, start.z);
    lain(b, lay, ease, q);
    // It gives and rocks a little.
    const rock = 0.11 * Math.min(1, speed / 6) * Math.exp(-t * 6) * Math.sin(t * 17);
    q.premultiply(q2.setFromAxisAngle(v2.set(way.z, 0, -way.x), rock));
    const up = support(q) + Math.max(0, lift - 0.5 * G * t * t) + hop(Math.min(1.7, 0.085 * speed), t);
    const n = ground.normal(v.x, v.z), slope = q2.setFromUnitVectors(UP, v2.set(n.x, n.y, n.z));
    q.premultiply(slope);
    v.y = foot;
    shade.compose(v2.copy(v).setY(foot + 0.025), slope.clone().multiply(new Quaternion().setFromAxisAngle(UP, Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)))),
      one.set(0.62, 1, 0.95).multiplyScalar(Math.max(0.01, 1 - 2 * Math.max(0, up - 0.26))));
    v.set(v.x + n.x * up, foot + n.y * up, v.z + n.z * up);
    const pressed = 0.12 * Math.min(1, speed / 9) * Math.exp(-t * 9) * Math.min(1, t * 40);
    m.compose(v, q, one.set(1 + pressed * 0.5, 1 - pressed, 1 + pressed * 0.3)).multiply(m2.makeTranslation(0, -BALE_SIZE[1] / 2, 0));
    return t > time + 0.7;
  }

  /** Where a thing is at `t` s after the break; the matrix is in `m`. */
  function pose(o: Moving, t: number): boolean {
    const { b, prop, home, start, end } = o;
    if (prop.kind === 'bale') return tumble(o, t);
    const speed = speedOf(b), way = wayOf(b), size = prop.scale ?? 1;
    if (b.stage === 1 && prop.kind === 'bough') {
      // About the trunk.
      const side = Math.cos(prop.heading) * way.x - Math.sin(prop.heading) * way.z;
      const swing = Math.sign(side) * (0.15 + 0.5 * Math.exp(-t * 3.5) * Math.cos(t * 13)) * Math.min(1, t * 14);
      m.makeRotationY(prop.heading + swing).setPosition(v.setFromMatrixPosition(home));
      return t > 1.6;
    }
    if (b.stage === 1) {
      const pushed = shoved(prop);
      const s = Math.min(1, t / 0.45), ease = 1 - (1 - s) * (1 - s);
      const ring = t < 1.6 ? Math.exp(-t * 4) * Math.sin(t * 19) : 0;
      const tilt = pushed ? 0.12 * ring : Math.min(0.55, 0.1 + 0.05 * speed) * ease + 0.16 * ring;
      q.setFromAxisAngle(v2.set(way.z, 0, -way.x), tilt);
      if (pushed) q.multiply(q2.setFromAxisAngle(UP, twistOf(b) * ease));
      v.lerpVectors(start, end, ease);
      m.copy(home).setPosition(0, 0, 0).premultiply(m2.makeRotationFromQuaternion(q)).setPosition(v);
      return t > 1.6;
    }
    const f = fallOf(prop)!;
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
    v.y = ground.height(v.x, v.z) + (over < 1 ? Math.max(lies, Math.abs(Math.cos(angle)) * middle * (f.squash ? 1 - (1 - f.squash) * over : 1) + Math.abs(Math.sin(angle)) * lies) : lies) +
      hop((f.hop ?? 1) * Math.min(4, 0.16 * speed), t);
    one.setScalar(size);
    if (f.squash) one.y *= 1 - (1 - f.squash) * over;
    m.compose(v, q.multiply(q2.setFromAxisAngle(UP, h)), one).multiply(m2.makeTranslation(0, -f.middle, 0));
    return t > Math.max(time, 1.2);
  }

  /** The soft shade under what `pose` has just put into `m`. */
  function darken({ b, prop }: Moving): void {
    const half = halfOf(prop);
    if (!half || (b.stage === 1 && prop.kind === 'bough')) return;
    m.decompose(v, q, one);
    // What is only bent still stands on its foot.
    const stands = b.stage === 1 && !shoved(prop);
    if (stands) {
      under.put(prop, v, q.identity(), one.set(0.06, 0, 0.06), ground);
      return;
    }
    v2.set(0, half[1], 0).multiply(one).applyQuaternion(q);
    under.put(prop, v.add(v2), q, one.multiply(v2.set(half[0], half[1], half[2])), ground);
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

  /** How each bale that was moved lies. */
  const lying = new Map<number, Quaternion>();
  function begin(b: Break, from: World): void {
    const thing = thingOf(b), prop = map.props[thing];
    const [pane] = from.partsOf(thing);
    if (pane?.kind === 'glass') return window_(b, pane);
    const home = prop && standIns.home(prop);
    if (!prop || !home) return;
    const part = from.partsOf(thing);
    if (!part.length) return;
    const start = new Vector3().setFromMatrixPosition(home);
    // From the middle of what stands there.
    start.x += part.reduce((sum, s) => sum + s.x, 0) / part.length - prop.x;
    start.z += part.reduce((sum, s) => sum + s.z, 0) / part.length - prop.z;
    const old = moving.findIndex((o) => o.prop === prop);
    if (old >= 0) moving.splice(old, 1);
    under.remove(prop);
    const straw = prop.kind === 'bale';
    // Of a bale each move is a break of its own.
    const was = straw ? before(b) : drawn.get(b.n);
    if (was && (straw || SHOVED.has(part[0]!.kind))) {
      const at = from.rest(was);
      start.set(at.x, ground.height(at.x, at.z), at.z);
    }
    drawn.set(b.n, b);
    const at = from.rest(b);
    // What only bends stays where it stands.
    const end = b.stage === 1 && !straw && !SHOVED.has(part[0]!.kind) ? start.clone() : new Vector3(at.x, ground.height(at.x, at.z), at.z);
    const lay = (was && lying.get(thing)) || new Quaternion().setFromAxisAngle(UP, prop.heading);
    if (b.stage === 2) {
      m2.copy(home);
      if (was && straw) m2.compose(v.copy(start).setY(start.y + support(lay)), lay, one.setScalar(1)).multiply(new Matrix4().makeTranslation(0, -BALE_SIZE[1] / 2, 0));
      else if (was) m2.setPosition(start);
      if (shatter(b, prop, m2.clone()) || !fallOf(prop)) return standIns.put(prop, null);
    } else if (straw) {
      lying.set(thing, lain(b, lay, 1, new Quaternion()));
      const next = seeded(b.n * 5 + b.hard), speed = speedOf(b);
      chaff(b, new Matrix4().makeTranslation(start.x, start.y, start.z), next, Math.round(4 + Math.min(14, 1.1 * speed)), speed > 4 ? 1 : 0);
    }
    moving.push({ b, prop, home, start, end, lay });
  }
  /** The move a bale made before this one. */
  function before(b: Break): Break | undefined {
    let last: Break | undefined;
    for (const o of drawn.values()) if (thingOf(o) === thingOf(b) && o.n < b.n && (!last || o.n > last.n)) last = o;
    return last;
  }

  function clear(): void {
    for (const n of drawn.keys()) {
      const prop = map.props[thingOf({ n })];
      if (!prop) continue;
      under.remove(prop);
      standIns.restore(prop);
    }
    drawn.clear();
    moving = [];
    lying.clear();
    for (const h of heaps) h.clear();
  }

  return {
    group,
    get state() { return { moving: moving.length, still: drawn.size - moving.length }; },
    update(now, blend) {
      if (now !== world || now.restored !== restored) {
        if (drawn.size) clear();
        else for (const h of heaps) if (h.mesh.visible) h.clear();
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
          if (o.prop.kind === 'bale') standIns.put(o.prop, m, shade);
          else standIns.put(o.prop, m, null, o.prop.kind === 'banner' ? Math.min(1, Math.max(0, (tick - o.b.at) / TICK_HZ) / 0.5) : 0);
          if (o.prop.kind !== 'bale') darken(o);
          return !over;
        });
      for (const h of heaps) if (h.mesh.visible) h.draw(tick);
    },
    dispose() {
      clear();
      box.dispose();
      ring.dispose();
      flake.dispose();
      stalk.dispose();
      material.dispose();
      straw.dispose();
      splinter.dispose();
      hole.dispose();
      shiny.dispose();
      dim.dispose();
      for (const h of heaps) h.mesh.dispose();
    },
  };

  /** A trunk that holds lets go of leaves. */
  function shake(x: number, z: number, speed: number, at: number, hit: Vec3): void {
    if (theme === 'desert' || theme === 'volcano') return;
    const next = seeded(Math.round(x * 31 + z * 17 + at));
    const home = new Matrix4().makeTranslation(x, ground.height(x, z), z);
    const b: Break = { n: 0, stage: 2, dir: Math.round((Math.atan2(hit.x - x, hit.z - z) * 128) / Math.PI) & 255, hard: 4, at };
    leaves(b, home, next, Math.min(40, Math.round(8 + 2.5 * speed)), 1.8, 4.5, 3);
  }
}
