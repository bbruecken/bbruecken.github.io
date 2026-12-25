/**
 * What knocks have done to a bike, for the eye only: nothing here reaches the ride.
 * It is worked out from how the bike's speed changes. A sudden change is a blow, and
 * the way it pushes tells which side was struck. No Three, no DOM and no chance in
 * it, so the same ride always leaves the same marks.
 */
import type { BikeView, Quat, Vec3 } from '../contracts/bike.ts';

/** What gets hurt, by place in `values`. The first eight are wear, 0 new to 1 wrecked. */
export const HURT = {
  fender: 0, tail: 1, plate: 2, left: 3, right: 4, bars: 5, under: 6, tank: 7,
  /** Bends: rad, + = to the left, or down for the drops. */
  fenderTwist: 8, fenderDrop: 9, tailTwist: 10, tailDrop: 11, plateTurn: 12, plateDrop: 13, barTurn: 14,
  /** 0 to 1. */
  leverLeft: 15, leverRight: 16,
  /** How much it smokes, 0 to 1; fades by itself. */
  smoke: 17,
  /** Which of `LOOSENS` are gone: a bit for each, in 64ths. */
  lost: 18,
} as const;
/** What a hard enough blow knocks off, by its name in `PART`. */
export const LOOSENS = ['fender', 'plate', 'leverLeft', 'leverRight', 'guardLeft', 'guardRight'] as const;
export type Hurt = keyof typeof HURT;
export const HURTS = Object.keys(HURT).length;
/** Most that a part ever bends. */
const MOST: Partial<Record<Hurt, number>> = {
  fenderTwist: 0.42, fenderDrop: 0.22, tailTwist: 0.35, tailDrop: 0.42, plateTurn: 0.55, plateDrop: 0.7, barTurn: 0.1,
};

/** Seconds over which a change of speed counts as sudden. */
const SUDDEN = 0.05;
/** Blows softer than this leave nothing, and this much harder ones wreck things, m/s. Wheels take more than bodywork. */
const SOFTEST = 1.5, HARD = 7;
/** What springs and tyres take out of a landing on both wheels, m/s. */
const SPRUNG = 2.4;
/** Seconds of smoke. */
const SMOKES = 9;

export class Damage {
  readonly values = new Float32Array(HURTS);
  private slow = { x: 0, y: 0, z: 0 };
  private fresh = true;
  /** The hardest moment of the blow going on, and which way it pushed the bike, in the bike's own axes. */
  private peak = 0;
  private sprung = false;
  private push = { x: 0, y: 0, z: 0 };
  private over = true;

  get(what: Hurt): number {
    return this.values[HURT[what]]!;
  }

  /** A bit for each of `LOOSENS` that has come off. */
  get lost(): number {
    return Math.round(this.values[HURT.lost]! * 64) & 63;
  }

  /** Comes off if this blow and the wear it already has are too much for it. */
  private loosen(what: (typeof LOOSENS)[number], blow: number, worn: number): void {
    if (blow > 0.3 && blow + 0.35 * worn > 0.95) this.values[HURT.lost] = (this.lost | (1 << LOOSENS.indexOf(what))) / 64;
  }

  /** As new. */
  mend(): void {
    this.values.fill(0);
    this.jump();
  }

  /** The bike has been put somewhere else: that is no blow. */
  jump(): void {
    this.fresh = this.over = true;
    this.peak = 0;
  }

  /** To the thousandth, as a recording keeps it, so that a replay goes on from the very same. */
  save(): number[] {
    return Array.from(this.values, (v, i) => {
      const kept = Math.round(v * 1000) / 1000;
      this.values[i] = kept;
      return kept;
    });
  }

  load(from: readonly number[] | undefined): void {
    this.mend();
    for (let i = 0; i < HURTS; i++) {
      const v = from?.[i];
      this.values[i] = Number.isFinite(v) ? Math.max(-1, Math.min(1, v!)) : 0;
    }
  }

  copy(): Damage {
    const d = new Damage();
    d.values.set(this.values);
    return d;
  }

  same(other: Damage): boolean {
    for (let i = 0; i < HURTS; i++) if (this.values[i] !== other.values[i]) return false;
    return true;
  }

  private wear(what: Hurt, much: number): void {
    if (!(much > 0)) return;
    const i = HURT[what];
    this.values[i] = this.values[i]! + (1 - this.values[i]!) * (1 - Math.exp(-much));
  }

  private bend(what: Hurt, much: number): void {
    const i = HURT[what], most = MOST[what] ?? 1, had = this.values[i]!;
    // Harder to bend the further it is bent already, easier to bend back.
    this.values[i] = Math.max(-most, Math.min(most, had + much * most * (had * much > 0 ? 1 - Math.abs(had) / most : 1)));
  }

  /** `size` is the change of speed, m/s; `push` which way the bike was knocked, in its own axes, of length 1. */
  strike(size: number, push: Vec3, sprung = false): void {
    // Springs only help against a blow from below.
    const e = Math.min(1.2, (size - SOFTEST - (sprung ? SPRUNG * Math.max(0, push.y) : 0)) / HARD);
    if (!(e > 0)) return;
    const front = Math.max(0, -push.z), back = Math.max(0, push.z), below = Math.max(0, push.y), above = Math.max(0, -push.y);
    const left = Math.max(0, -push.x), right = Math.max(0, push.x), side = left + right;
    /** Which side gives: + when struck from the right, as things bend away from it. */
    const way = right - left;
    this.wear('fender', e * (1.5 * front + 0.4 * side + 0.25 * below + 0.6 * above));
    this.wear('plate', e * (1.2 * front + 0.5 * side + 0.8 * above));
    this.wear('tail', e * (1.6 * back + 0.5 * side + 0.7 * above + 0.2 * below));
    this.wear('left', e * (1.7 * left + 0.3 * above + 0.2 * front));
    this.wear('right', e * (1.7 * right + 0.3 * above + 0.2 * front));
    this.wear('bars', e * (1.2 * side + 1.3 * above + 0.5 * front));
    this.wear('under', e * (1.4 * below + 0.4 * side + 0.3 * front));
    this.wear('tank', e * (0.8 * side + 0.9 * above + 0.3 * front));
    // Only a proper knock bends anything.
    const b = e - 0.12;
    if (b > 0) {
      this.bend('fenderTwist', b * (1.6 * way + 0.5 * front * Math.sign(way || 1)));
      this.bend('fenderDrop', b * (1.1 * front + 0.7 * below + 0.8 * above));
      this.bend('tailTwist', b * (1.3 * way + 0.4 * back * Math.sign(way || 1)));
      this.bend('tailDrop', b * (1.4 * back + 0.5 * below + 0.8 * above));
      this.bend('plateTurn', b * (1.7 * way + 0.6 * front * Math.sign(way || 1)));
      this.bend('plateDrop', b * (0.9 * front + 0.6 * above));
      this.bend('barTurn', b * (1.6 * way + 0.5 * front * Math.sign(way || 1)));
      this.bend('leverLeft', b * (1.8 * left + 0.9 * above));
      this.bend('leverRight', b * (1.8 * right + 0.9 * above));
    }
    const { values: v } = this;
    this.loosen('fender', e * (front + 0.35 * above + 0.25 * side), v[HURT.fender]!);
    this.loosen('plate', e * (0.95 * front + 0.6 * above + 0.2 * side), v[HURT.plate]!);
    this.loosen('guardLeft', e * (1.3 * left + 0.35 * front + 0.4 * above), v[HURT.bars]!);
    this.loosen('guardRight', e * (1.3 * right + 0.35 * front + 0.4 * above), v[HURT.bars]!);
    this.loosen('leverLeft', e * (1.1 * left + 0.4 * above), v[HURT.leverLeft]!);
    this.loosen('leverRight', e * (1.1 * right + 0.4 * above), v[HURT.leverRight]!);
    const heavy = e - 0.55;
    if (heavy > 0) this.values[HURT.smoke] = Math.min(1, this.values[HURT.smoke]! + 0.45 + heavy * 1.3);
  }

  look(v: BikeView, dt: number): void {
    this.step(v.orientation, v.velocity, v.front.grounded || v.rear.grounded, dt);
  }

  /** `dt` after the last call. `grounded`: a wheel is on the ground. */
  step(q: Quat, v: Vec3, grounded: boolean, dt: number): void {
    if (!(dt > 0)) return;
    const s = this.slow;
    if (this.fresh) {
      s.x = v.x;
      s.y = v.y;
      s.z = v.z;
      this.fresh = false;
      return;
    }
    const k = 1 - Math.exp(-dt / SUDDEN);
    s.x += (v.x - s.x) * k;
    s.y += (v.y - s.y) * k;
    s.z += (v.z - s.z) * k;
    this.values[HURT.smoke] = this.values[HURT.smoke]! < 0.02 ? 0 : this.values[HURT.smoke]! * Math.exp(-dt / SMOKES);
    const dx = v.x - s.x, dy = v.y - s.y, dz = v.z - s.z;
    const size = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (size > this.peak && (size > SOFTEST || !this.over)) {
      if (this.over) this.sprung = false;
      this.over = false;
      this.peak = size;
      // Into the bike's own axes.
      const { x, y, z, w } = q, by = 1 / size;
      const tx = 2 * (z * dy - y * dz), ty = 2 * (x * dz - z * dx), tz = 2 * (y * dx - x * dy);
      this.push.x = (dx + w * tx + z * ty - y * tz) * by;
      this.push.y = (dy + w * ty + x * tz - z * tx) * by;
      this.push.z = (dz + w * tz + y * tx - x * ty) * by;
      this.sprung = grounded && 1 - 2 * (x * x + z * z) > 0.5;
    } else if (!this.over && size < this.peak * 0.7) {
      this.strike(this.peak, this.push, this.sprung);
      this.over = true;
    } else if (this.over) this.peak = Math.max(SOFTEST, size);

    // Sliding along on its side or its bars; in the air it would be falling faster and faster.
    const up = 1 - 2 * (q.x * q.x + q.z * q.z);
    if (up > (grounded ? 0.2 : 0.5) || dy < -0.3) return;
    const speed = Math.sqrt(v.x * v.x + v.z * v.z);
    if (speed < 0.8) return;
    const rub = Math.min(12, speed) * dt * 0.045;
    // The bike's left is this far down.
    const low = -2 * (q.x * q.y + q.w * q.z);
    this.wear('left', rub * Math.max(0, low));
    this.wear('right', rub * Math.max(0, -low));
    this.wear('bars', rub * (0.6 * Math.abs(low) + Math.max(0, -up)));
    this.wear('tail', rub * 0.35);
    this.wear('under', rub * 0.4 * Math.abs(low));
    this.wear('tank', rub * 0.5 * Math.max(0, -up));
    this.wear('plate', rub * 0.6 * Math.max(0, -up));
  }
}
