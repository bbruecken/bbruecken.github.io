/**
 * Big things that swing over the lane on a rhythm all riders share: a tongue, a tail, hammers. No DOM.
 * Where the tongue goes is up to who is near: every player's game sees that for itself.
 * As with lava, a hit reaches the sim as pushes, which recordings keep: a replay needs no clock for it.
 */
import type { BikeView, Quat, Vec3 } from '../contracts/bike.ts';
import type { Ground } from '../contracts/bike.ts';
import type { DogPose, Swing } from '../contracts/map.ts';
import { UNIT, type Push } from '../sim/bump.ts';
import { add, addScaled, clamp, dot, length, rotate, scale, sub, unit, vec } from '../sim/math.ts';

const TAU = 2 * Math.PI;
/** Shares of a lick: from `aim` on it no longer follows anybody, out, there, across, and back in. */
export const LICK = { gather: 0.34, aim: 0.5, out: 0.52, across: 0.62, back: 0.76, home: 0.88, least: 0.12 } as const;
/** How it goes for a rider: seen this much further off than it reaches, m; heads turn, 1/s; the sweep at the end, rad. */
const SEES = { more: 10, rate: 5, sweep: 0.16, least: 5 };
/** The mouth goes back and down when gathering, ahead and down with the lick, m. */
export const HEAD = { back: 2.5, sinks: 1.5, ahead: 5, down: 4 } as const;
/** Shares of a tail: on the ground, on its way up, up, and down again. */
export const WAG = { up: 0.14, high: 0.4, down: 0.72, lies: 0.94 } as const;
/** Shares of a blow: held high, wound up further, down, lying there, and up again. Angles over level, rad. */
export const BLOW = { wind: 0.5, down: 0.66, lies: 0.77, up: 0.87, high: 1.35, back: 2.05 } as const;
/** How a hit goes: what share of the arm's speed it gives, the least and the most, m/s, upwards, s it takes, and how long until the next. */
const HIT = {
  tongue: { share: 0.7, least: 2, most: 5, up: 0.6, down: Infinity },
  tail: { share: 0.75, least: 3, most: 7, up: 1.6, down: 4.5 },
  hammer: { share: 0.35, least: 3.5, most: 7, up: 1.2, down: 3 },
} as const;
const TAKES = 24, REST = 0.9;
/** Bike and rider, as two balls in bike axes. */
const BODY = [{ at: vec(0, -0.15, 0), r: 0.55 }, { at: vec(0, 0.5, -0.05), r: 0.35 }] as const;

const smooth = (t: number) => { const s = clamp(t, 0, 1); return s * s * (3 - 2 * s); };
/** How far it is through its beat, 0 to 1. */
export const beat = (s: Swing, clock: number): number => {
  const b = clock / s.every + (s.offset ?? 0);
  return b - Math.floor(b);
};

export interface Arm { from: Vec3; to: Vec3 }
/** Where a tongue goes: heading, and how far from the neck, m. */
export interface Aim { heading: number; far: number }

const ramp = (b: number, from: number, to: number) => smooth((b - from) / (to - from));
/** 0 on the ground, 1 all the way up. It comes down faster and faster, as a slap. */
const lifted = (b: number) => ramp(b, WAG.up, WAG.high) * (1 - clamp((b - WAG.down) / (WAG.lies - WAG.down), 0, 1) ** 2);
const gathered = (b: number) => ramp(b, LICK.gather, LICK.aim) * (1 - ramp(b, LICK.out, LICK.across));
const thrown = (b: number) => ramp(b, LICK.out, LICK.across) * (1 - ramp(b, LICK.back, 1));

/** Where it is: its middle line from what it hangs on to its tip. `aim`: where a tongue is going, else straight ahead. */
export function armAt(s: Swing, ground: Pick<Ground, 'height'>, clock: number, aim?: Aim | null): Arm {
  const b = beat(s, clock), from = { x: s.x, y: ground.height(s.x, s.z) + s.high, z: s.z };
  const tip = (heading: number, far: number) => ({ x: s.x + Math.sin(heading) * far, z: s.z + Math.cos(heading) * far });
  if (s.kind === 'hammer') {
    const B = BLOW;
    const flat = Math.asin(clamp((ground.height(...at2(tip(s.mid, s.reach))) + s.thick * 0.8 - from.y) / s.reach, -0.95, 0.5));
    const angle = b < B.wind ? B.high + (B.back - B.high) * smooth((b - B.wind + 0.16) / 0.16)
      : b < B.down ? B.back + 0.06 * Math.sin((b - B.wind) * 90)
      : b < B.lies ? B.back + (flat - B.back) * ((b - B.down) / (B.lies - B.down)) ** 2
      : b < B.up ? flat : flat + (B.high - flat) * smooth((b - B.up) / (1 - B.up));
    const p = tip(s.mid, s.reach * Math.cos(angle));
    return { from, to: { x: p.x, y: from.y + s.reach * Math.sin(angle), z: p.z } };
  }
  if (s.kind === 'tail') {
    const flat = Math.asin(clamp((ground.height(...at2(tip(s.mid, s.reach))) + s.thick - from.y) / s.reach, -0.9, 0.5));
    const angle = flat + (s.arc - flat) * lifted(b), p = tip(s.mid + 0.1 * Math.sin(TAU * b), s.reach * Math.cos(angle));
    return { from, to: { x: p.x, y: from.y + s.reach * Math.sin(angle), z: p.z } };
  }
  // Every other time from the other side.
  const turn = Math.floor(clock / s.every + (s.offset ?? 0)) % 2 ? -1 : 1, neck = s.neck ?? 0;
  const heading = aim?.heading ?? s.mid, far = aim?.far ?? neck + s.reach * 0.85;
  const crouch = gathered(b), lunge = thrown(b), head = neck && neck - HEAD.back * crouch + HEAD.ahead * lunge;
  if (neck) {
    const m = tip(heading, head);
    from.x = m.x;
    from.z = m.z;
    from.y -= HEAD.sinks * crouch + HEAD.down * lunge;
  }
  const out = LICK.least + (1 - LICK.least) * ramp(b, LICK.out, LICK.across) * (1 - ramp(b, LICK.back, LICK.home));
  const long = clamp(far - neck - HEAD.ahead * (neck ? 1 : 0) + 1.5, SEES.least, s.reach) * out;
  const side = turn * (1 - 2 * ramp(b, LICK.across, LICK.back)) * SEES.sweep, over = s.thick * 0.7;
  const p = { x: from.x + Math.sin(heading + side) * long, z: from.z + Math.cos(heading + side) * long };
  return { from, to: { x: p.x, y: ground.height(p.x, p.z) * Math.min(1, out * 1.6) + (from.y - 0.5) * Math.max(0, 1 - out * 1.6) + over, z: p.z } };
}
const at2 = (p: { x: number; z: number }): [number, number] => [p.x, p.z];

/** The nearest point of the arm, as a share of its length. */
const nearest = ({ from, to }: Arm, p: Vec3): number => {
  const d = sub(to, from);
  return clamp(dot(sub(p, from), d) / Math.max(1e-6, dot(d, d)), 0, 1);
};
const along = (a: Arm, t: number): Vec3 => addScaled(a.from, sub(a.to, a.from), t);

/** Somebody to lick. */
export interface Lickable { position: Vec3; velocity: Vec3 }

/** The mind of whoever a tongue belongs to: it goes for the nearest rider, and ahead of one who moves. */
export class Dog {
  readonly aim: Aim;
  eager = 0;

  constructor(private s: Swing) {
    this.aim = { heading: s.mid, far: (s.neck ?? 0) + s.reach * 0.85 };
  }

  step(clock: number, riders: readonly Lickable[], dt: number): void {
    const { s, aim } = this, b = beat(s, clock), range = (s.neck ?? 0) + s.reach + SEES.more;
    let best = range, to: { heading: number; far: number } | null = null;
    // From letting go until it is there, and half of the sweep.
    const ahead = s.every * (LICK.across - LICK.aim + 0.03);
    for (const { position: p, velocity: v } of riders) {
      const x = p.x + v.x * ahead - s.x, z = p.z + v.z * ahead - s.z, far = Math.hypot(x, z), near = Math.hypot(p.x - s.x, p.z - s.z);
      const off = around(Math.atan2(x, z) - s.mid);
      if (near < best && Math.abs(off) < s.arc + 0.35) {
        best = near;
        to = { heading: clamp(off, -s.arc, s.arc), far };
      }
    }
    this.eager += ((to ? 1 : 0) - this.eager) * (1 - Math.exp(-3 * dt));
    if (b >= LICK.aim && b < LICK.home) return;
    const share = 1 - Math.exp(-SEES.rate * dt), at = around(aim.heading - s.mid);
    aim.heading = s.mid + at + ((to?.heading ?? 0) - at) * share;
    aim.far += ((to?.far ?? (s.neck ?? 0) + s.reach * 0.85) - aim.far) * share;
  }

  /** `tail`: the one it wags. */
  pose(clock: number, tail?: Swing): DogPose {
    const b = beat(this.s, clock), lunge = thrown(b);
    return {
      turn: around(this.aim.heading - this.s.mid), eager: this.eager, crouch: gathered(b), lunge,
      mouth: Math.max(0.25, ramp(b, LICK.gather, LICK.out) * (1 - ramp(b, LICK.home, 1))), tail: tail ? lifted(beat(tail, clock)) : 0,
    };
  }
}
/** An angle the short way round. */
const around = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Speed at which it puts a rider down: never in Training. */
const downAt = (assist: number): number => (assist >= 0.75 ? Infinity : assist > 0.1 ? 1.5 : 1);

/** What the swings of a map do to one bike. */
export class Swings {
  private left: { change: Vec3; ticks: number } | null = null;
  private rest = 0;
  /** Hits so far, how hard the last was, 0 to 1, and what it came from. */
  hits = 0;
  strength = 0;
  by: Swing['kind'] = 'tongue';
  /** Those the tongues belong to. */
  readonly dogs = new Map<Swing, Dog>();

  dog(s: Swing): Dog {
    let dog = this.dogs.get(s);
    if (!dog) this.dogs.set(s, dog = new Dog(s));
    return dog;
  }

  reset(): void {
    this.left = null;
    this.rest = 0.5;
  }

  step(swings: readonly Swing[] | undefined, ground: Pick<Ground, 'height'>, view: Pick<BikeView, 'position' | 'velocity' | 'orientation' | 'crashed'>, clock: number, assist: number, dt: number, others: readonly Lickable[] = []): Push | null {
    if (!swings) return null;
    for (const s of swings) if (s.kind === 'tongue') this.dog(s).step(clock, [view, ...others], dt);
    this.rest -= dt;
    let down = false;
    if (view.crashed) this.left = null;
    else if (this.rest <= 0) for (const s of swings) {
      if (Math.hypot(view.position.x - s.x, view.position.z - s.z) > s.reach + (s.neck ?? 0) + HEAD.ahead + 2) continue;
      const met = meets(s, ground, view.position, view.orientation, clock, this.dogs.get(s)?.aim);
      if (!met) continue;
      const h = HIT[s.kind], push = clamp(met.speed * h.share, h.least, h.most);
      // Along with the arm where it moves, else out of its way; a lick also slows.
      const way = met.speed > 1 ? unit(add(scale(met.way, 2), met.out), met.out) : met.out;
      // What comes from straight above or below knocks back the way one came.
      const v = view.velocity, back = unit(vec(-v.x, 0, -v.z), vec(1, 0, 0)), level = Math.hypot(way.x, way.z);
      const flat = level > 0.4 ? vec(way.x / level, 0, way.z / level) : back;
      let change = add(scale(flat, push), vec(0, h.up + 2 * Math.max(0, met.way.y) * Math.min(1, met.speed / 6), 0));
      if (s.kind === 'tongue') change = addScaled(change, view.velocity, -0.25);
      this.left = { change: scale(change, 1 / TAKES), ticks: TAKES };
      this.rest = REST;
      this.hits++;
      this.strength = clamp(met.speed / 12, 0.25, 1);
      this.by = s.kind;
      down = met.speed > h.down * downAt(assist);
      break;
    }
    if (!this.left) return null;
    // Who goes down gets all of it at once: from then on nothing more is given.
    if (down) this.left = { change: scale(this.left.change, TAKES), ticks: 1 };
    const { change } = this.left, whole = (v: number) => Math.round(v / UNIT) || 0;
    if (--this.left.ticks <= 0) this.left = null;
    return [whole(change.x), whole(change.y), whole(change.z), 0, 0, 0, down ? 4 : 0];
  }
}

const FINE = 1 / 120;
/** Whether it touches a bike there, how fast it moves where it does and which way, and the way out. */
export function meets(s: Swing, ground: Pick<Ground, 'height'>, position: Vec3, q: Quat, clock: number, aim?: Aim | null): { speed: number; way: Vec3; out: Vec3 } | null {
  const now = armAt(s, ground, clock, aim);
  for (const b of BODY) {
    const p = add(position, rotate(q, b.at)), t = nearest(now, p), touch = along(now, t), gap = sub(p, touch);
    // The head of a hammer is thick, its handle is not.
    const thick = s.kind === 'hammer' ? (t > 0.86 ? s.thick : 0.12) : s.thick * (s.kind === 'tail' ? 1.15 - 0.5 * t : 1);
    if (length(gap) > thick + b.r) continue;
    const moved = scale(sub(touch, along(armAt(s, ground, clock - FINE, aim), t)), 1 / FINE), speed = length(moved);
    return { speed, way: speed > 0.01 ? scale(moved, 1 / speed) : vec(0, 0, 0), out: unit(gap, vec(0, 1, 0)) };
  }
  return null;
}
