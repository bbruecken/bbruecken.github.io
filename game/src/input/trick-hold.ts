/**
 * Tricks on one button and the left stick: hold the button in the air and push the stick. On the ground
 * the button does what it always does. Pose held on touching down means a fall, so nothing that could
 * be plain riding starts a trick: not a button held since the ground, nor one pressed while already steering.
 */
import type { RiderPose } from '../contracts/sim.ts';

export type StickWay = 'up' | 'down' | 'left' | 'right';
/** A pose, or a whip: that is no pose but both sticks to one side. */
export type StickTrick = Exclude<RiderPose, 'seated'> | 'whip';
export type StickTricks = Partial<Record<StickWay, StickTrick>>;

/** How far the stick is pushed for a trick to begin, and to go on. */
const PUSHED = { begin: 0.5, go: 0.35 };
/** How much further over the other way it must be to change trick, so diagonals do not flicker. */
const CLEARLY = 1.3;
/** Stick over for longer than this before the button: that was steering, s. */
const STEERING = 0.25;
/** With the other stick to a side as well it is a 360 or a scrub: also when that stick comes this much later, s. */
const BOTH = 0.3;
/** The button alone for this long in the air is meant as itself, and stays so until it is pressed again, s. */
const ALONE = 0.5;

export interface Held {
  pose: RiderPose | 'whip';
  /** The left stick and the button are taken: they do nothing else. */
  stick: boolean;
  button: boolean;
}
const FREE: Held = { pose: 'seated', stick: false, button: false };

export class TrickHold {
  private way: StickWay | null = null;
  private over = 0;
  private down = false;
  private armed = false;
  /** Pushed since before the button: no trick until the stick goes another way, or back and out again. */
  private steering: StickWay | null = null;
  private back = false;
  private used = false;
  private since = 0;

  /** After an interruption: a button still down is not a new press. */
  reset(): void {
    this.way = this.steering = null;
    this.over = 0;
    this.down = true;
    this.armed = false;
  }

  /**
   * `x` is + to the right and `y` + towards the rider, as pads have it. `other`: the right stick is over to a
   * side, which with this one over as well leaves the button to the brake.
   */
  step(button: boolean, x: number, y: number, airborne: boolean, tricks: StickTricks, dt: number, other = false): Held {
    const way = this.push(x, y);
    this.over = way === this.way ? this.over + dt : 0;
    this.way = way;
    const pressed = button && !this.down;
    this.down = button;
    if (!button || !airborne) {
      this.armed = false;
      return FREE;
    }
    if (pressed) {
      this.armed = true;
      this.used = this.back = false;
      this.since = 0;
      this.steering = this.over > STEERING ? way : null;
    }
    if (this.armed && other && (way === 'left' || way === 'right') && (!this.used || this.since < BOTH)) this.armed = false;
    if (!this.armed) return FREE;
    if (this.steering) {
      if (way === null) this.back = true;
      if (way === null || (way === this.steering && !this.back)) return FREE;
      this.steering = null;
    }
    const pose = way && tricks[way];
    this.used ||= !!pose;
    this.since += dt;
    if (!this.used && this.since > ALONE) {
      this.armed = false;
      return FREE;
    }
    return { pose: pose ?? 'seated', stick: true, button: true };
  }

  private push(x: number, y: number): StickWay | null {
    if (!(Math.hypot(x, y) > (this.way ? PUSHED.go : PUSHED.begin))) return null;
    const wasSide = this.way === 'left' || this.way === 'right', wasUp = this.way === 'up' || this.way === 'down';
    const side = Math.abs(x) * (wasSide ? CLEARLY : 1) >= Math.abs(y) * (wasUp ? CLEARLY : 1);
    return side ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down';
  }
}
