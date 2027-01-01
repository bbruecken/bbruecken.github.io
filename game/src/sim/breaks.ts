/**
 * What breaks, how hard it must be hit for that, and what lies on the ground afterwards.
 * `World` keeps what is broken on one map. It outlives the bike: every restart puts a
 * new sim into the same mess. All of it follows from the short list of `Break`s, so a
 * recording or another computer that has the list has the same world.
 */
import type { Break, Breakage, Ground, Litter, Solid, SolidKind, Solids, Vec3 } from '../contracts/bike.ts';
import { TICK_HZ } from '../contracts/sim.ts';
import { cellsOf, solidsFrom } from './cells.ts';
import { clamp } from './math.ts';
import { panesOf } from './panes.ts';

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
  /** Dense and soft: it stays whole and can be hit again and again. `takes` is what it swallows of a hit that bursts it, J. */
  whole?: { takes: number };
  /** Too heavy to ride through unshaken: a shock past the material's crash speed still brings the rider down. */
  heavy?: boolean;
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
  // Straw pressed hard, 18 kg: shoved, tipped or rolled as one. Only a very hard hit snaps its strings.
  bale: { energy: 16_000, first: 50, mass: 18, slide: 0.4, most: 9, litter: [0.95, 0.12], whole: { takes: 450 } },
  tyres: { energy: 420, mass: 24, slide: 0.24, most: 5, litter: [0.5, 0.13] },
  bench: { energy: 900, mass: 24, slide: 0.12, most: 2.5, litter: [0.6, 0.1] },
  // Heavy concrete or wood: stays put at town speed, cracks apart on a hard hit.
  planter: { energy: 13_000, mass: 75, slide: 0.06, most: 1.5, litter: [0.85, 0.14], heavy: true },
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
  /** Loose straw gives no kick: each wheel in it is slowed by so much, m/s². */
  straw: 2.2,
  /** Pressed in this deep, m, a bale slides on as if hit at `by`, m/s; the first force it holds, N. */
  lean: { deep: 0.07, by: 2.2, hold: 300 },
  /** A soft thing takes the speed over this long, s. */
  shove: 0.12,
  /** Each time a bale was moved leaves it so much weaker, and not all are pressed alike: least and most of the strength above. */
  tired: 0.93,
  pressed: [0.8, 1.9],
};

/** Into a shop window from about 25 km/h, m/s. */
const GLASS_FROM = 6.5;

/** Did not exist for bikes in recordings from before things broke. */
const NEW: ReadonlySet<SolidKind> = new Set<SolidKind>(
  ['cone', 'post', 'flag', 'banner', 'bush', 'branch', 'crate', 'pallet', 'bin', 'carton', 'barrel', 'pot']);

const TURN = 2 * Math.PI / 256;
export const wayOf = (b: Pick<Break, 'dir'>): { x: number; z: number } => ({ x: Math.sin(b.dir * TURN), z: Math.cos(b.dir * TURN) });
/** m/s. */
export const speedOf = (b: Pick<Break, 'hard'>): number => b.hard / 4;
/** How far from its place a broken thing comes to rest, m. */
export function slideOf(kind: SolidKind, b: Pick<Break, 'hard'>): number {
  const s = BREAKS[kind], speed = speedOf(b);
  // A bale rubs to a stop; faster ones also roll.
  return s ? Math.min(s.most, s.slide * speed, s.whole ? (speed * speed) / 12 : Infinity) : 0;
}

/**
 * What stays whole can be moved many times. Each move is a `Break` of its own, for the
 * number of the thing plus so much for every move before it: to a recording, or a host,
 * one more thing. No map has as many things as this.
 */
export const MOVE = 4096;
/** After so many it stays where it is, and only gives. */
export const MOVES = 65536 / MOVE;
export const thingOf = (b: Pick<Break, 'n'>): number => b.n % MOVE;
/** Seconds until a bale that was hit lies again. Until then it is in nobody's way. */
export const flightOf = (b: Pick<Break, 'hard'>): number => 0.25 + 0.035 * Math.min(22, speedOf(b));
/** Half turns it goes over the way it was hit. */
export const rollsOf = (b: Pick<Break, 'hard'>): number => (speedOf(b) < 4.5 ? 0 : speedOf(b) < 11 ? 1 : speedOf(b) < 17 ? 2 : 3);
/** Always the same for a move, 0 to 1. */
const luck = (n: number): number => ((Math.imul(n + 77, 2654435761) >>> 8) & 1023) / 1023;
/** Which way it lies after a move, if it lay along `heading` before. */
export function lies(heading: number, b: Pick<Break, 'n' | 'dir' | 'hard'>): number {
  // Turned over about a line across the way it went, its length points the other way round.
  const over = rollsOf(b) % 2 ? 2 * b.dir * TURN - heading : heading;
  return over + slewOf(b);
}
export const slewOf = (b: Pick<Break, 'n' | 'hard'>): number => (2 * luck(b.n) - 1) * Math.min(0.9, 0.11 * speedOf(b));
/** The way a bale goes when met at `at`: along with the hit, and out from under it to the side it stands on. */
function aside(s: Solid, at: Vec3, way: { x: number; z: number }): { x: number; z: number } {
  const l = Math.hypot(way.x, way.z) || 1, x = way.x / l, z = way.z / l;
  let off = ((s.x - at.x) * z - (s.z - at.z) * x) * 1.4;
  if (Math.abs(off) < 0.25) off = s.thing! & 1 ? 0.25 : -0.25;
  off = clamp(off, -0.7, 0.7);
  return { x: x + z * off, z: z - x * off };
}

/** Anything else that was shoved also turns a little, rad. */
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
  if (b.whole) {
    const energy = 0.5 * mass * into * into;
    if (energy < b.first! || breakage.stage(s.thing) === 2) return 0;
    const burst = energy >= breakage.holds!(s.thing);
    if (!breakage.hit(s.thing, burst ? 2 : 1, Math.hypot(v.x, v.z) > 0.5 ? v : { x: -normal.x, z: -normal.z }, into)) return 0;
    return (into * b.mass) / (mass + b.mass);
  }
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
  get tick(): number { return this.clock; }
  set tick(now: number) {
    this.clock = now;
    if (this.flying.size > 0) this.land(now);
  }
  private clock = 0;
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
  /** What there is of each thing that is not as it was: what stands, and what lies about. */
  private left = new Map<number, { stands: readonly Solid[]; litter: Litter | null }>();
  /** Bales on their way, and the tick they come to rest. */
  private flying = new Map<number, number>();
  /** Which bale lies on top of which. */
  private above = new Map<number, number>();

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
    if (breaks) for (const s of base.all) for (const pane of panesOf(s)) this.parts.set(pane.thing!, [pane]);
    for (const [thing, [s]] of this.parts) {
      if (!BREAKS[s!.kind]?.whole || s!.bottom < whole.height(s!.x, s!.z) + 0.2) continue;
      const under = base.near(s!.x, s!.z).find((o) => o.kind === s!.kind && o.bottom < s!.bottom - 0.2 && Math.hypot(o.x - s!.x, o.z - s!.z) < 0.4);
      if (under) this.above.set(under.thing!, thing);
    }
  }
  private base: Solids | null = null;

  /** The solid parts of a thing as they stood at first. */
  partsOf(thing: number): readonly Solid[] {
    return this.parts.get(thing % MOVE) ?? [];
  }

  stage(thing: number): 0 | 1 | 2 {
    if (!this.moves(thing)) return this.stages.get(thing)?.stage ?? 0;
    if (this.flying.has(thing)) return 2;
    const last = this.lastMove(thing);
    return last?.stage ?? 0;
  }

  /** J, that a thing which stays whole takes before it bursts. */
  holds(thing: number): number {
    const [least, most] = BREAKING.pressed;
    let moved = 0;
    for (let k = 0; k < MOVES; k++) if (this.stages.has(thing + k * MOVE)) moved++;
    return BREAKS[this.partsOf(thing)[0]!.kind]!.energy * (least! + (most! - least!) * luck(thing)) * BREAKING.tired ** moved;
  }

  private moves(thing: number): boolean {
    const s = this.parts.get(thing)?.[0];
    return s !== undefined && BREAKS[s.kind]?.whole !== undefined;
  }

  private lastMove(thing: number): Break | undefined {
    for (let k = MOVES - 1; k >= 0; k--) {
      const b = this.stages.get(thing + k * MOVE);
      if (b) return b;
    }
    return undefined;
  }

  /** Lays down what has come to rest by now. */
  private land(now: number): void {
    for (const [thing, at] of this.flying) {
      if (now < at) continue;
      this.flying.delete(thing);
      const { stands } = this.left.get(thing)!;
      this.swap([], stands);
    }
  }

  /** Everything on its way lies where it will: for the start of an attempt, which a recording begins the same way. */
  settle(): void {
    this.land(Infinity);
  }

  /** Is anything about here not as it was? */
  touched(x: number, z: number): boolean {
    return this.changed.size > 0 && this.changed.has(cellsOf.key(x, z));
  }

  hit(thing: number, stage: 1 | 2, way: { x: number; z: number }, speed: number, at?: Vec3): boolean {
    let n = thing;
    if (this.moves(thing)) {
      const last = this.lastMove(thing);
      if (this.stage(thing) === 2) return false;
      if (last) n = last.n + MOVE;
      if (n >= MOVES * MOVE) return false;
      const s = this.left.get(thing)?.stands[0] ?? this.parts.get(thing)![0]!;
      way = aside(s, at ?? { x: s.x - way.x, y: 0, z: s.z - way.z }, way);
    }
    const dir = Math.round(Math.atan2(way.x, way.z) / TURN) & 255;
    const b: Break = { n, stage, dir, hard: clamp(Math.round(speed * 4), 0, 255), at: this.tick };
    if (!this.set(b)) return false;
    this.fresh.push(b);
    // What lay on top comes down too, off to one side.
    const top = this.above.get(thing);
    if (top !== undefined && !this.lastMove(top)) {
      const turn = (luck(top) < 0.5 ? -1 : 1) * 26;
      const falls: Break = { n: top, stage: 1, dir: (dir + turn) & 255, hard: clamp(Math.round(speed * 2.8), 14, 255), at: this.tick };
      if (this.set(falls)) this.fresh.push(falls);
    }
    return true;
  }

  shatter(house: Solid, at: Vec3, speed: number): void {
    if (speed < GLASS_FROM || house.glass === undefined) return;
    for (let n = house.glass; ; n++) {
      const p = this.parts.get(n)?.[0];
      if (p?.kind !== 'glass') return;
      const dx = at.x - p.x, dz = at.z - p.z, out = { x: Math.sin(p.heading), z: Math.cos(p.heading) };
      // A wheel meets the wall under the glass, and what leans over it does the rest.
      if (at.y > p.top || Math.abs(dx * out.x + dz * out.z) > 0.4 || Math.abs(dx * out.z - dz * out.x) > p.radius) continue;
      this.hit(n, 2, out, speed);
      return;
    }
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
    const thing = thingOf(b), parts = this.parts.get(thing), moves = this.moves(thing);
    const old = this.stages.get(b.n);
    if (!parts || !this.base || (b.n !== thing && !moves)) return false;
    if (old && (replace ? old.stage > b.stage || (old.stage === b.stage && old.dir === b.dir && old.hard === b.hard) : old.stage >= b.stage)) return false;
    if (parts[0]!.kind === 'glass') {
      if (b.stage !== 2) return false;
      // Only to see and hear: nothing that stands is any different.
      this.list = this.list.filter((o) => o !== old);
      this.stages.set(b.n, b);
      this.list.push(b);
      this.epoch++;
      return true;
    }
    const had = this.left.get(thing);
    const flew = this.flying.delete(thing);
    this.swap(flew ? [] : had ? had.stands : parts, []);
    if (had?.litter) this.sweep(had.litter);
    if (old) this.list = this.list.filter((o) => o !== old);
    this.stages.set(b.n, b);
    this.list.push(b);
    this.epoch++;
    // Seen from where it first stood, however often it is hit.
    const kind = parts[0]!.kind, last = moves ? this.lastMove(thing)! : b;
    const stands = this.standing(parts, last);
    const size = last.stage === 2 ? BREAKS[kind]!.litter : undefined;
    let litter: Litter | null = null;
    if (size) {
      const at = this.rest(last);
      const piece = litter = { x: at.x, y: this.whole.height(at.x, at.z), z: at.z, radius: size[0], height: size[1], ...(moves ? { soft: true } : {}) };
      this.eachCell(at, size[0] + 1.6, (key) => this.rubble.set(key, [...(this.rubble.get(key) ?? []), piece]));
    }
    this.left.set(thing, { stands, litter });
    this.swap([], stands);
    if (moves && stands.length > 0) {
      const lands = last.at + Math.ceil(flightOf(last) * TICK_HZ);
      if (lands > this.tick) {
        this.swap(stands, []);
        this.flying.set(thing, lands);
      }
    }
    return true;
  }

  /** Where its pieces come to rest, or the whole of it after that move, and which way it lies. */
  rest(b: Break): { x: number; z: number; heading: number } {
    const thing = thingOf(b), parts = this.parts.get(thing)!, { kind } = parts[0]!;
    let x = 0, z = 0, { heading } = parts[0]!;
    for (const p of parts) {
      x += p.x / parts.length;
      z += p.z / parts.length;
    }
    if (!this.moves(thing)) {
      const way = wayOf(b), far = slideOf(kind, b);
      return { x: x + way.x * far, z: z + way.z * far, heading };
    }
    for (let n = thing; n <= b.n; n += MOVE) {
      const m = this.stages.get(n);
      if (!m) continue;
      // From on top of another it falls clear of that.
      const drops = n === thing && parts[0]!.bottom > this.whole.height(x, z) + 0.2;
      const way = wayOf(m), far = this.room(x, z, way, m.stage === 2 ? Math.min(2.5, 0.12 * speedOf(m)) : Math.max(drops ? 1.3 : 0, slideOf(kind, m)));
      x += way.x * far;
      z += way.z * far;
      heading = lies(heading, m);
    }
    return { x, z, heading };
  }

  /** How far of `far` something can slide before it meets what does not give. */
  private room(x: number, z: number, way: { x: number; z: number }, far: number): number {
    const STEP = 0.25, WIDE = 0.5;
    for (let d = STEP; d < far; d += STEP) {
      const px = x + way.x * d, pz = z + way.z * d;
      for (const s of this.base!.near(px, pz)) {
        if (s.thing !== undefined || s.bottom > this.whole.height(px, pz) + 0.6) continue;
        const rx = px - s.x, rz = pz - s.z, sin = Math.sin(s.heading), cos = Math.cos(s.heading);
        const out = s.shape === 'box'
          ? Math.hypot(Math.max(0, Math.abs(rx * cos - rz * sin) - s.radius), Math.max(0, Math.abs(rx * sin + rz * cos) - s.half))
          : Math.hypot(rx, rz) - s.radius;
        // One that began right beside it may still slide along or away.
        if (out < WIDE && rx * way.x + rz * way.z < 0) return d - STEP;
      }
    }
    return far;
  }

  private standing(parts: readonly Solid[], b: Break): readonly Solid[] {
    const [first] = parts, { kind } = first!;
    if (b.stage === 2) return [];
    if (BREAKS[kind]!.whole) {
      const { x, z, heading } = this.rest(b), foot = this.whole.height(x, z);
      return [{ ...first!, x, z, heading, bottom: foot - 0.5, top: foot + 0.46 }];
    }
    if (!SHOVED.has(kind)) return parts;
    const way = wayOf(b), far = slideOf(kind, b), turn = twistOf(b);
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
        if (had.includes(s)) return;
        // Always in the order of the map, whatever order things came to rest in: the sim goes through them one by one.
        const i = had.findIndex((o) => o.thing !== undefined && o.thing > s.thing!);
        this.changed.set(key, i < 0 ? [...had, s] : [...had.slice(0, i), s, ...had.slice(i)]);
      });
  }

  /** Takes the litter of a break away again. */
  private sweep(l: Litter): void {
    this.eachCell(l, l.radius + 1.6, (key) => this.rubble.set(key, (this.rubble.get(key) ?? []).filter((o) => o !== l)));
  }

  /** Everything stands again. */
  restore(): void {
    if (this.list.length === 0) return;
    this.list = [];
    this.stages.clear();
    this.changed.clear();
    this.rubble.clear();
    this.left.clear();
    this.flying.clear();
    this.epoch++;
    this.restored++;
  }
  restored = 0;

  /** Puts back what was shoved to where `inWay` says it must not lie; all else stays as it is. */
  clear(inWay: (x: number, z: number) => boolean): void {
    const back = new Set<number>();
    for (const [thing, { stands, litter }] of this.left) {
      const [first] = this.parts.get(thing)!, lies = this.moves(thing) ? [...stands, ...(litter ? [litter] : [])] : SHOVED.has(first!.kind) ? stands : [];
      if (lies.some((o) => inWay(o.x, o.z)) && !inWay(first!.x, first!.z)) back.add(thing);
    }
    if (back.size === 0) return;
    const keep = this.list.filter((b) => !back.has(thingOf(b)));
    this.restore();
    for (const b of keep) this.set(b);
  }

  /** The world as a recording or another computer has it. */
  load(packed: readonly number[] | undefined, at = this.tick): void {
    this.restore();
    if (packed) for (let i = 0; i + PACKED <= packed.length; i += PACKED) this.set(unpack(packed, i, at));
  }
}

export const unpack = (p: readonly number[], i: number, at: number): Break =>
  ({ n: p[i]!, stage: p[i + 1] === 1 ? 1 : 2, dir: p[i + 2]!, hard: p[i + 3]!, at });

/** Moved, rather than bent where they stand, by a hit that does not break them. */
export const SHOVED: ReadonlySet<SolidKind> = new Set<SolidKind>(['crate', 'pallet', 'barrier']);
const NOTHING: readonly Litter[] = [];
