/**
 * Rep for riding well rather than for stunts: fast corners, most of all with the
 * body where it belongs, and clean landings. Each pays once at each place in a lap.
 */
import type { SimEvent, Telemetry } from '../contracts/sim.ts';
import type { DetectedTrick } from './detector.ts';
import { Places } from './places.ts';
import { landingQuality } from './scorer.ts';

/** What the telemetry does not tell. */
export interface Riding {
  x: number;
  z: number;
  /** Horizontal, m/s. */
  vx: number;
  vz: number;
  /** How right the body is for this corner, 0 to 1, as the rider feels it in the hands. */
  body: number;
  /** How far the rider moves the body, 0 to 1. */
  moving: number;
}

export interface Styled {
  tricks: DetectedTrick[];
  /** On new ground: tricks done elsewhere are worth more again. */
  ease: boolean;
}

const DEG = Math.PI / 180;
/** Sideways pull, m/s²: a corner begins above the first and is over below the second. */
const PULL = [3.5, 2.5] as const;
/** Time to be sure that it is over, and to smooth the pull, s. */
const OVER = 0.2, SMOOTH = 0.12;
/** Turning on past `most` is no longer a corner but a circle, and pays no more. */
const CORNER = { time: 0.5, turned: 25 * DEG, most: 200 * DEG, least: 0.1 };
/** m/s: nothing is paid at the first, one unit for each radian turned at the second, and never more than `most`. */
const PACE = { none: 6, full: 20, most: 1.6 };
/** Share paid with the body anywhere: the rest is for having it right. */
const ANYWHERE = 0.35;
const LANDING = { air: 0.5, quality: 1.2, most: 2, moved: 0.4, bonus: 1.5 };

interface Corner { side: number; time: number; turned: number; units: number; slack: number }

export class RidingStyle {
  private corners = new Places(12, 24);
  private landings = new Places(12, 24);
  private ground = new Places(120, 4);
  private corner: Corner | null = null;
  private pull = 0;
  private last: { vx: number; vz: number } | null = null;
  private air = 0;
  private moved = false;

  /** The bike was put somewhere: what was going on is off, and getting there was no riding. */
  placed(x: number, z: number): void {
    this.stop();
    this.ground.add(x, z);
  }

  /** A whole lap is done: every corner and jump pays again. */
  lap(): void {
    this.corners.clear();
    this.landings.clear();
  }

  private stop(): void {
    this.corner = this.last = null;
    this.pull = this.air = 0;
    this.moved = false;
  }

  step(t: Telemetry, r: Riding, events: readonly SimEvent[]): Styled {
    const out: Styled = { tricks: [], ease: false };
    if (events.some((e) => e.type === 'crash') || ![r.x, r.z, r.vx, r.vz].every(Number.isFinite)) {
      this.stop();
      return out;
    }
    this.turn(t, r, out.tricks);
    this.fly(t, r, events, out.tricks);
    out.ease = t.rearGrounded && t.speed > 5 && this.ground.fresh(r.x, r.z);
    return out;
  }

  private turn(t: Telemetry, r: Riding, out: DetectedTrick[]): void {
    const { last } = this;
    this.last = { vx: r.vx, vz: r.vz };
    const speed = Math.hypot(r.vx, r.vz);
    if (!last || speed < 1) return;
    const now = (last.vz * r.vx - last.vx * r.vz) / speed / t.dt;
    this.pull += (now - this.pull) * Math.min(1, t.dt / SMOOTH);
    const on = t.rearGrounded && speed > PACE.none;
    let c = this.corner;
    if (c && (Math.sign(this.pull) !== c.side || Math.abs(this.pull) < PULL[1] || !on)) c.slack += t.dt;
    else if (c) c.slack = 0;
    if (c && c.slack > OVER) {
      this.corner = null;
      if (c.time >= CORNER.time && c.turned >= CORNER.turned && c.units >= CORNER.least && this.corners.fresh(r.x, r.z))
        out.push({ id: 'corner', amount: c.units, air: false });
      c = null;
    }
    if (!c && on && Math.abs(this.pull) > PULL[0])
      c = this.corner = { side: Math.sign(this.pull), time: 0, turned: 0, units: 0, slack: 0 };
    if (!c || c.slack > 0) return;
    const pace = Math.min(PACE.most, (speed - PACE.none) / (PACE.full - PACE.none));
    c.time += t.dt;
    const turned = (Math.abs(this.pull) / speed) * t.dt;
    c.turned += turned;
    if (c.turned > CORNER.most) return;
    // By the angle, not the time: taking the same corner faster must never pay less.
    c.units += turned * pace * (ANYWHERE + (1 - ANYWHERE) * Math.min(1, Math.max(0, r.body)));
  }

  private fly(t: Telemetry, r: Riding, events: readonly SimEvent[], out: DetectedTrick[]): void {
    if (!t.frontGrounded && !t.rearGrounded) {
      this.air += t.dt;
      this.moved ||= r.moving > LANDING.moved;
      return;
    }
    const { air, moved } = this;
    this.air = 0;
    this.moved = false;
    const landing = events.find((e) => e.type === 'landing');
    if (!landing || air < LANDING.air || landingQuality(landing) < LANDING.quality || !this.landings.fresh(r.x, r.z)) return;
    out.push({ id: 'clean-landing', amount: Math.min(LANDING.most, air) * (moved ? LANDING.bonus : 1), air: false });
  }
}
