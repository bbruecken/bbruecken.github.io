/**
 * Tricks on one button and the left stick: hold the button in the air and push the stick. On the ground
 * the button does what it always does. Pose held on touching down means a fall, so nothing that could
 * be plain riding starts a trick: not a button held since the ground, nor one pressed while already steering.
 */
import type { RiderPose } from '../contracts/sim.ts';

export type StickWay = 'up' | 'down' | 'left' | 'right';
export type StickTricks = Partial<Record<StickWay, Exclude<RiderPose, 'seated'>>>;

/** How far the stick is pushed for a trick to begin, and to go on. */
const PUSHED = { begin: 0.5, go: 0.35 };
/** How much further over the other way it must be to change trick, so diagonals do not flicker. */
const CLEARLY = 1.3;
/** Stick over for longer than this before the button: that was steering, s. */
const STEERING = 0.25;
/** The button alone for this long in the air is meant as itself, s. */
const ALONE = 0.15;

export interface Held {
  pose: RiderPose;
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
  private steering: StickWay | null = null;
  private used = false;
  private since = 0;

  /** `x` is + to the right and `y` + towards the rider, as pads have it. */
  step(button: boolean, x: number, y: number, airborne: boolean, tricks: StickTricks, dt: number): Held {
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
      this.used = false;
      this.since = 0;
      this.steering = this.over > STEERING ? way : null;
    }
    if (!this.armed) return FREE;
    if (this.steering !== way) this.steering = null;
    if (this.steering) return FREE;
    this.since += dt;
    this.used ||= way !== null;
    return { pose: (way && tricks[way]) ?? 'seated', stick: true, button: this.used || this.since < ALONE };
  }

  private push(x: number, y: number): StickWay | null {
    if (!(Math.hypot(x, y) > (this.way ? PUSHED.go : PUSHED.begin))) return null;
    const wasSide = this.way === 'left' || this.way === 'right', wasUp = this.way === 'up' || this.way === 'down';
    const side = Math.abs(x) * (wasSide ? CLEARLY : 1) >= Math.abs(y) * (wasUp ? CLEARLY : 1);
    return side ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down';
  }
}
