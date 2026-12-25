/**
 * What breaks, how hard it must be hit for that, and what lies on the ground afterwards.
 * `World` keeps what is broken on one map. It outlives the bike: every restart puts a
 * new sim into the same mess. All of it follows from the short list of `Break`s, so a
 * recording or another computer that has the list has the same world.
 */
import type { Break, Breakage, Ground, Litter, Solid, SolidKind, Solids, Vec3 } from '../contracts/bike.ts';
import { cellsOf, solidsFrom } from './cells.ts';
import { clamp } from './math.ts';

export interface Strength {
  /** What it takes to break it, J, and to only bend or shove it, if that comes first. */
  energy: number;
  first?: number;
  /** What the bike has to set in motion, kg. */
  mass: number;
  /** The pieces come to rest this far away for each m/s of the hit, and no further than `most`, m. */
  slide: number;
  most: number;
  /** Size of what is left to ride over: radius and height, m. Missing if it is too small to feel. */
  litter?: readonly [radius: number, height: number];
}

export const BREAKS: Partial<Record<SolidKind, Strength>> = {
  cone: { energy: 4, mass: 2, slide: 0.45, most: 9 },
  flag: { energy: 30, mass: 1.5, slide: 0.18, most: 3 },
  post: { energy: 130, mass: 5, slide: 0.35, most: 7 },
  banner: { energy: 160, mass: 7, slide: 0.16, most: 3.5 },
  sign: { energy: 550, first: 110, mass: 14, slide: 0.22, most: 5, litter: [0.7, 0.06] },
  // Of wood, and crowd barriers of steel.
  fence: { energy: 900, mass: 15, slide: 0.18, most: 4, litter: [0.6, 0.08] },
  barrier: { energy: 1100, first: 220, mass: 28, slide: 0.16, most: 3.5, litter: [0.7, 0.07] },
  bale: { energy: 2300, first: 70, mass: 16, slide: 0.13, most: 2.4, litter: [0.7, 0.1] },
  tyres: { energy: 420, mass: 24, slide: 0.24, most: 5, litter: [0.5, 0.13] },
  bench: { energy: 900, mass: 24, slide: 0.12, most: 2.5, litter: [0.6, 0.1] },
  cactus: { energy: 800, mass: 30, slide: 0.1, most: 1.8, litter: [0.5, 0.15] },
  bush: { energy: 260, mass: 4, slide: 0.05, most: 0.6 },
  branch: { energy: 45, first: 6, mass: 1.5, slide: 0.1, most: 1.6 },
  crate: { energy: 160, first: 20, mass: 9, slide: 0.25, most: 5, litter: [0.4, 0.07] },
  pallet: { energy: 200, first: 30, mass: 12, slide: 0.18, most: 4, litter: [0.5, 0.09] },
  bin: { energy: 40, mass: 7, slide: 0.4, most: 8, litter: [0.3, 0.12] },
  carton: { energy: 3, mass: 1, slide: 0.35, most: 6 },
  barrel: { energy: 60, mass: 11, slide: 0.45, most: 9, litter: [0.35, 0.16] },
  pot: { energy: 120, mass: 10, slide: 0.12, most: 2.5, litter: [0.4, 0.08] },
};

/** How a hit goes in Pro, from the default assist, and with all of it. */
export const BREAKING = {
  /** Times the strengths above. */
  strength: [1.15, 1, 0.65],
  /** Share of the lost speed that is really lost. */
  loss: [1, 0.9, 0.6],
  /** Share of the turning and pitching a hit away from the middle gives. */
  upset: [0.8, 0.45, 0.2],
  /** What already hangs by a thread needs only this much of it. */
  bent: 0.7,
  /** Speed that throws a rider who meets it with head or chest, for a thing of 10 kg, m/s; and what each kg more or less does. */
  rider: { speed: 15, mass: 0.25 },
  /** Riding over what is left: upward kick for each m/s, the most of it, m/s, and the most a height of 0.1 m counts. */
  over: { kick: 0.03, most: 0.45, from: 1.5 },
};

/** Did not exist for bikes in recordings from before things broke. */
const NEW: ReadonlySet<SolidKind> = new Set<SolidKind>(
  ['cone', 'post', 'flag', 'banner', 'bush', 'branch', 'crate', 'pallet', 'bin', 'carton', 'barrel', 'pot']);

const TURN = 2 * Math.PI / 256;
export const wayOf = (b: Pick<Break, 'dir'>): { x: number; z: number } => ({ x: Math.sin(b.dir * TURN), z: Math.cos(b.dir * TURN) });
/** m/s. */
export const speedOf = (b: Pick<Break, 'hard'>): number => b.hard / 4;
/** How far from its place a broken thing comes to rest, m. */
export function slideOf(kind: SolidKind, b: Pick<Break, 'hard'>): number {
  const s = BREAKS[kind];
  return s ? Math.min(s.most, s.slide * speedOf(b)) : 0;
}
/** A bale that was shoved also turns a little, rad. */
export const twistOf = (b: Pick<Break, 'n' | 'hard'>): number => ((b.n * 37) % 21 - 10) * 0.004 * Math.min(12, speedOf(b));

/** Numbers for each broken thing in a recording or a message. */
export const PACKED = 4;
export const pack = (list: readonly Break[]): number[] => list.flatMap((b) => [b.n, b.stage, b.dir, b.hard]);

/**
 * Something loose, a fallen bike or rider of `mass`, meets a solid. If that breaks,
 * the answer is how much slower along `normal` it goes on, m/s; else nothing.
 */
export function smash(breakage: Breakage, s: Solid, v: Vec3, normal: Vec3, mass: number): number {
  const b = BREAKS[s.kind];
  const into = -(v.x * normal.x + v.y * normal.y + v.z * normal.z);
  if (!b || s.thing === undefined || normal.y > 0.6 || into < 0.5) return 0;
  const need = b.energy * (breakage.stage(s.thing) === 1 ? BREAKING.bent : 1);
  if (0.5 * mass * into * into < need) return 0;
  const left = Math.sqrt(into * into - (2 * need) / mass);
  breakage.hit(s.thing, 2, Math.hypot(v.x, v.z) > 0.5 ? v : { x: -normal.x, z: -normal.z }, into);
  return into - (left * mass) / (mass + b.mass);
}

export interface Thud { solid: Solid; speed: number; at: Vec3; tick: number }

export class World implements Breakage {
  /** The map's ground with only what still stands on it. */
  readonly ground: Ground;
  /** Ticks since the page or the replay began. */
  tick = 0;
  /** Latest state of everything broken, in the order it last changed. */
  list: Break[] = [];
  /** Counts up when everything is whole again, and with every break. */
  epoch = 0;
  /** Hits that broke nothing, newest last; only the last few. */
  thuds: Thud[] = [];
  thudded = 0;
  /** What this world's own bike has broken since someone last emptied this. */
  readonly fresh: Break[] = [];
  private stages = new Map<number, Break>();
  private parts = new Map<number, Solid[]>();
  private changed = new Map<number, Solid[]>();
  private rubble = new Map<number, Litter[]>();

  /** Without `breaks` nothing gives, and only what was solid before things broke is there. */
  constructor(readonly whole: Ground, readonly breaks = true) {
    const all = whole.solids;
    if (!all) {
      this.ground = whole;
      return;
    }
    const base: Solids = breaks || !all.all.some((s) => NEW.has(s.kind)) ? all : solidsFrom(all.all.filter((s) => !NEW.has(s.kind)));
    for (const s of base.all) {
      if (s.thing === undefined) continue;
      const list = this.parts.get(s.thing);
      if (list) list.push(s);
      else this.parts.set(s.thing, [s]);
    }
    const { changed } = this;
    const solids: Solids = {
      all: base.all,
      near: (x, z) => (changed.size === 0 ? base.near(x, z) : changed.get(cellsOf.key(x, z)) ?? base.near(x, z)),
      ...(breaks ? { breakage: this } : {}),
    };
    this.base = base;
    this.ground = { ...whole, solids };
  }
  private base: Solids | null = null;

  /** The solid parts of a thing as they stood at first. */
  partsOf(thing: number): readonly Solid[] {
    return this.parts.get(thing) ?? [];
  }

  stage(thing: number): 0 | 1 | 2 {
    return this.stages.get(thing)?.stage ?? 0;
  }

  /** Is anything about here not as it was? */
  touched(x: number, z: number): boolean {
    return this.changed.size > 0 && this.changed.has(cellsOf.key(x, z));
  }

  hit(thing: number, stage: 1 | 2, way: { x: number; z: number }, speed: number): boolean {
    const dir = Math.round(Math.atan2(way.x, way.z) / TURN) & 255;
    const b = { n: thing, stage, dir, hard: clamp(Math.round(speed * 4), 0, 255), at: this.tick };
    if (!this.set(b)) return false;
    this.fresh.push(b);
    return true;
  }

  thud(solid: Solid, speed: number, at: Vec3): void {
    this.thuds.push({ solid, speed, at, tick: this.tick });
    if (this.thuds.length > 16) this.thuds.shift();
    this.thudded++;
  }

  litter(x: number, z: number): readonly Litter[] {
    return this.rubble.size === 0 ? NOTHING : this.rubble.get(cellsOf.key(x, z)) ?? NOTHING;
  }

  /** From elsewhere: another computer or a recording. False if there is nothing new in it. */
  set(b: Break, replace = false): boolean {
    const parts = this.parts.get(b.n);
    const old = this.stages.get(b.n);
    if (!parts || !this.base || (old && (replace ? old.stage > b.stage || (old.stage === b.stage && old.dir === b.dir && old.hard === b.hard) : old.stage >= b.stage)))
      return false;
    // Seen from where it first stood, however often it is hit.
    const kind = parts[0]!.kind;
    if (old) {
      this.swap(this.standing(parts, old), []);
      this.sweep(parts[0]!, old);
      this.list = this.list.filter((o) => o !== old);
    }
    this.stages.set(b.n, b);
    this.list.push(b);
    this.epoch++;
    this.swap(old ? [] : parts, this.standing(parts, b));
    const left = b.stage === 2 ? BREAKS[kind]?.litter : undefined;
    if (left) {
      const at = this.rest(b);
      const piece = { x: at.x, y: this.whole.height(at.x, at.z), z: at.z, radius: left[0], height: left[1] };
      this.eachCell(at, left[0] + 1.6, (key) => this.rubble.set(key, [...(this.rubble.get(key) ?? []), piece]));
    }
    return true;
  }

  /** Where its pieces come to rest. */
  rest(b: Break): { x: number; z: number } {
    const parts = this.parts.get(b.n)!;
    let x = 0, z = 0;
    for (const p of parts) {
      x += p.x / parts.length;
      z += p.z / parts.length;
    }
    const way = wayOf(b), far = slideOf(parts[0]!.kind, b);
    return { x: x + way.x * far, z: z + way.z * far };
  }

  private standing(parts: readonly Solid[], b: Break): readonly Solid[] {
    if (b.stage === 2) return [];
    if (!SHOVED.has(parts[0]!.kind)) return parts;
    const way = wayOf(b), far = slideOf(parts[0]!.kind, b), turn = twistOf(b);
    return parts.map((s) => {
      const x = s.x + way.x * far, z = s.z + way.z * far;
      const lift = this.whole.height(x, z) - this.whole.height(s.x, s.z);
      return { ...s, x, z, heading: s.heading + turn, bottom: s.bottom + lift, top: s.top + lift };
    });
  }

  private eachCell(at: { x: number; z: number }, reach: number, visit: (key: number) => void): void {
    cellsOf.round(at.x, at.z, reach, visit);
  }

  private swap(out: readonly Solid[], into: readonly Solid[]): void {
    if (out === into) return;
    const list = (key: number, x: number, z: number) => this.changed.get(key) ?? this.base!.near(x, z);
    for (const s of out) {
      cellsOf.each(s, (key, x, z) => this.changed.set(key, list(key, x, z).filter((o) => o.thing !== s.thing)));
    }
    for (const s of into)
      cellsOf.each(s, (key, x, z) => {
        const had = list(key, x, z);
        if (!had.includes(s)) this.changed.set(key, [...had, s]);
      });
  }

  /** Takes the litter of a break away again. */
  private sweep(part: Solid, b: Break): void {
    const size = b.stage === 2 ? BREAKS[part.kind]?.litter : undefined;
    if (!size) return;
    const at = this.rest(b);
    this.eachCell(at, size[0] + 1.6, (key) => {
      const rest = (this.rubble.get(key) ?? []).filter((l) => l.x !== at.x || l.z !== at.z);
      this.rubble.set(key, rest);
    });
  }

  /** Everything stands again. */
  restore(): void {
    if (this.list.length === 0) return;
    this.list = [];
    this.stages.clear();
    this.changed.clear();
    this.rubble.clear();
    this.epoch++;
    this.restored++;
  }
  restored = 0;

  /** The world as a recording or another computer has it. */
  load(packed: readonly number[] | undefined, at = this.tick): void {
    this.restore();
    if (packed) for (let i = 0; i + PACKED <= packed.length; i += PACKED) this.set(unpack(packed, i, at));
  }
}

export const unpack = (p: readonly number[], i: number, at: number): Break =>
  ({ n: p[i]!, stage: p[i + 1] === 1 ? 1 : 2, dir: p[i + 2]!, hard: p[i + 3]!, at });

/** Moved, rather than bent where they stand, by a hit that does not break them. */
export const SHOVED: ReadonlySet<SolidKind> = new Set<SolidKind>(['bale', 'crate', 'pallet', 'barrier']);
const NOTHING: readonly Litter[] = [];
