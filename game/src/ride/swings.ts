/**
 * Big things that swing over the lane on a rhythm all riders share: a tongue, a tail, hammers. No DOM.
 * As with lava, a hit reaches the sim as pushes, which recordings keep: a replay needs no clock for it.
 */
import type { BikeView, Quat, Vec3 } from '../contracts/bike.ts';
import type { Ground } from '../contracts/bike.ts';
import type { Swing } from '../contracts/map.ts';
import { UNIT, type Push } from '../sim/bump.ts';
import { add, addScaled, clamp, dot, length, rotate, scale, sub, unit, vec } from '../sim/math.ts';

const TAU = 2 * Math.PI;
/** Shares of a lick: in the mouth, out at one side, across, and back in. */
export const LICK = { out: 0.42, across: 0.56, back: 0.86, least: 0.12 } as const;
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
/** Where it is: its middle line from what it hangs on to its tip. */
export function armAt(s: Swing, ground: Pick<Ground, 'height'>, clock: number): Arm {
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
  // Every other time from the other side.
  const turn = Math.floor(clock / s.every + (s.offset ?? 0)) % 2 ? -1 : 1;
  const side = s.kind === 'tail' ? Math.sin(TAU * b) : turn * (1 - 2 * smooth((b - LICK.across) / (LICK.back - LICK.across)));
  const out = s.kind === 'tail' ? 1
    : LICK.least + (1 - LICK.least) * smooth((b - LICK.out) / (LICK.across - LICK.out)) * (1 - smooth((b - LICK.back) / (1 - LICK.back)));
  const p = tip(s.mid + s.arc * side, s.reach * out);
  const over = s.kind === 'tail' ? 0.95 : s.thick * 0.7;
  return { from, to: { x: p.x, y: ground.height(p.x, p.z) * Math.min(1, out * 1.6) + from.y * Math.max(0, 1 - out * 1.6) + over, z: p.z } };
}
const at2 = (p: { x: number; z: number }): [number, number] => [p.x, p.z];

/** The nearest point of the arm, as a share of its length. */
const nearest = ({ from, to }: Arm, p: Vec3): number => {
  const d = sub(to, from);
  return clamp(dot(sub(p, from), d) / Math.max(1e-6, dot(d, d)), 0, 1);
};
const along = (a: Arm, t: number): Vec3 => addScaled(a.from, sub(a.to, a.from), t);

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

  reset(): void {
    this.left = null;
    this.rest = 0.5;
  }

  step(swings: readonly Swing[] | undefined, ground: Pick<Ground, 'height'>, view: Pick<BikeView, 'position' | 'velocity' | 'orientation' | 'crashed'>, clock: number, assist: number, dt: number): Push | null {
    if (!swings) return null;
    this.rest -= dt;
    let down = false;
    if (view.crashed) this.left = null;
    else if (this.rest <= 0) for (const s of swings) {
      if (Math.hypot(view.position.x - s.x, view.position.z - s.z) > s.reach + 2) continue;
      const met = meets(s, ground, view.position, view.orientation, clock);
      if (!met) continue;
      const h = HIT[s.kind], push = clamp(met.speed * h.share, h.least, h.most);
      // Along with the arm where it moves, else out of its way; a lick also slows.
      const way = met.speed > 1 ? unit(add(scale(met.way, 2), met.out), met.out) : met.out, flat = unit(vec(way.x, 0, way.z), vec(1, 0, 0));
      let change = add(scale(flat, push), vec(0, h.up, 0));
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
export function meets(s: Swing, ground: Pick<Ground, 'height'>, position: Vec3, q: Quat, clock: number): { speed: number; way: Vec3; out: Vec3 } | null {
  const now = armAt(s, ground, clock);
  for (const b of BODY) {
    const p = add(position, rotate(q, b.at)), t = nearest(now, p), touch = along(now, t), gap = sub(p, touch);
    // The head of a hammer is thick, its handle is not.
    const thick = s.kind === 'hammer' ? (t > 0.86 ? s.thick : 0.12) : s.thick * (s.kind === 'tail' ? 1.15 - 0.5 * t : 1);
    if (length(gap) > thick + b.r) continue;
    const moved = scale(sub(touch, along(armAt(s, ground, clock - FINE), t)), 1 / FINE), speed = length(moved);
    return { speed, way: speed > 0.01 ? scale(moved, 1 / speed) : vec(0, 0, 0), out: unit(gap, vec(0, 1, 0)) };
  }
  return null;
}
