/**
 * One other rider, shown a little in the past: between two samples where there
 * are two, a short way on along their velocity where the next one is late.
 */
import type { RiderState } from '../contracts/map.ts';
import type { Quat, Vec3 } from '../contracts/bike.ts';
import { SEND_HZ, type Sample } from './protocol.ts';

export const MIN_DELAY = 100;
export const MAX_DELAY = 500;
export const MAX_EXTRAPOLATE = 250;
/** Silent this long, a rider is not drawn. */
export const GONE_AFTER = 3000;
const INTERVAL = 1000 / SEND_HZ;
const TAU = Math.PI * 2;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixVec = (a: Vec3, b: Vec3, t: number): Vec3 => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z: mix(a.z, b.z, t) });

function mixQuat(a: Quat, b: Quat, t: number): Quat {
  const sign = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -1 : 1;
  const x = mix(a.x, b.x * sign, t), y = mix(a.y, b.y * sign, t), z = mix(a.z, b.z * sign, t),
    w = mix(a.w, b.w * sign, t);
  const n = Math.hypot(x, y, z, w) || 1;
  return { x: x / n, y: y / n, z: z / n, w: w / n };
}

/**
 * Wheels may turn more than half way between samples, so the turn taken is the
 * one nearest what the ground speed says.
 */
function mixAngle(a: number, b: number, expected: number, t: number): number {
  const turned = b - a + TAU * Math.round((expected - (b - a)) / TAU);
  return (((a + turned * t) % TAU) + TAU) % TAU;
}

/** Cubic through both positions with both velocities: follows arcs and jumps. */
function hermite(a: Vec3, va: Vec3, b: Vec3, vb: Vec3, seconds: number, t: number): Vec3 {
  const t2 = t * t, t3 = t2 * t;
  const p = 2 * t3 - 3 * t2 + 1, q = (t3 - 2 * t2 + t) * seconds, r = 3 * t2 - 2 * t3, s = (t3 - t2) * seconds;
  const at = (k: 'x' | 'y' | 'z') => p * a[k] + q * va[k] + r * b[k] + s * vb[k];
  return { x: at('x'), y: at('y'), z: at('z') };
}

export interface Shown {
  state: RiderState;
  respawns: number;
  distance: number;
  lap: number;
  /** The moment this shows, ms on the host's clock. */
  time: number;
}

/** What to show at `time`, from `a` to `b`. */
export function between(a: Sample, b: Sample, time: number): Shown {
  // A respawn is a jump: stay until its time comes, then be there.
  if (b.respawns !== a.respawns) return { state: a.state, respawns: a.respawns, distance: a.distance, lap: a.lap, time };
  const span = b.time - a.time;
  const t = (time - a.time) / span;
  const from = a.state, to = b.state;
  const near = t < 0.5 ? from : to;
  const speed = Math.hypot(from.velocity.x, from.velocity.z);
  // Wheels are about a third of a metre in radius.
  const turn = (speed / 0.33) * (span / 1000);
  return {
    time, respawns: a.respawns, lap: near === from ? a.lap : b.lap, distance: mix(a.distance, b.distance, t),
    state: {
      position: span < 500 ? hermite(from.position, from.velocity, to.position, to.velocity, span / 1000, t)
        : mixVec(from.position, to.position, t),
      orientation: mixQuat(from.orientation, to.orientation, t),
      velocity: mixVec(from.velocity, to.velocity, t),
      rider: mixVec(from.rider, to.rider, t),
      steer: mix(from.steer, to.steer, t),
      front: mix(from.front, to.front, t),
      rear: mix(from.rear, to.rear, t),
      frontAngle: mixAngle(from.frontAngle, to.frontAngle, turn, t),
      rearAngle: mixAngle(from.rearAngle, to.rearAngle, turn + (from.rearSpin / 0.33) * (span / 1000), t),
      rearSpin: mix(from.rearSpin, to.rearSpin, t),
      rpm: mix(from.rpm, to.rpm, t),
      throttle: mix(from.throttle, to.throttle, t),
      frontGrounded: near.frontGrounded,
      rearGrounded: near.rearGrounded,
      crashed: near.crashed,
      pose: near.pose,
      ...(near.fall ? { fall: near.fall } : {}),
      ...(from.body && to.body ? { body: mixVec(from.body, to.body, t) } : near.body ? { body: near.body } : {}),
      ...(near.home ? { home: near.home } : {}),
    },
  };
}

export class RemoteTrack {
  private samples: Sample[] = [];
  private transits: number[] = [];
  private target = MIN_DELAY;
  delay = MIN_DELAY;
  private heard = -Infinity;

  /** `arrived` is the host's time as it is here when the sample came in. */
  push(sample: Sample, arrived: number): void {
    const last = this.samples[this.samples.length - 1];
    // Older than what we have, or from a clock that is far out.
    if (sample.time > arrived + 1000 || (last && sample.time <= last.time && last.time - sample.time < 2000)) return;
    if (last && sample.time < last.time) this.samples = [];
    this.heard = arrived;
    this.samples.push(sample);
    while (this.samples.length > 2 && this.samples[0]!.time < sample.time - 1500) this.samples.shift();
    if (this.samples.length > 90) this.samples.shift();
    this.transits.push(Math.max(0, arrived - sample.time));
    if (this.transits.length > 90) this.transits.shift();
    // Late enough that nine in ten arrive in time; the rest are bridged by extrapolating.
    const sorted = [...this.transits].sort((a, b) => a - b);
    const late = sorted[Math.floor((sorted.length - 1) * 0.9)]!;
    this.target = Math.min(MAX_DELAY, Math.max(MIN_DELAY, late + INTERVAL + 15));
  }

  /** `now` is the host's time here; `dt` the ms since the last call. */
  show(now: number, dt: number): Shown | null {
    const s = this.samples;
    if (s.length === 0 || now - this.heard > GONE_AFTER) return null;
    // Back off quickly when the network worsens, close in more gently when it settles.
    const step = this.target - this.delay;
    this.delay += Math.max(-0.1 * dt, Math.min(0.25 * dt, step));
    const time = now - this.delay;
    let i = s.length - 1;
    while (i > 0 && s[i]!.time > time) i--;
    const a = s[i]!;
    const b = s[i + 1];
    const out = (state: RiderState, from: Sample): Shown =>
      ({ state, respawns: from.respawns, distance: from.distance, lap: from.lap, time });
    if (time <= a.time) return out(a.state, a);
    if (!b) {
      const ahead = Math.min(MAX_EXTRAPOLATE, time - a.time) / 1000;
      const { position: p, velocity: v } = a.state;
      const position = a.state.crashed ? p : { x: p.x + v.x * ahead, y: p.y + (a.state.rearGrounded ? v.y * ahead : v.y * ahead - 4.9 * ahead * ahead), z: p.z + v.z * ahead };
      return out({ ...a.state, position }, a);
    }
    // A respawn is a jump: stay until its time comes, then be there.
    if (b.respawns !== a.respawns) return out(a.state, a);
    const span = b.time - a.time;
    // Into a crash nothing is blended: a fall is worked out from the last moment still riding,
    // and halfway between that and a stopped bike is neither. On as it was going until then.
    if (b.state.crashed && !a.state.crashed && span < 500) {
      const ahead = (time - a.time) / 1000;
      const { position: p, velocity: v, orientation } = a.state;
      const before = s[i - 1];
      return out({
        ...a.state,
        position: { x: p.x + v.x * ahead, y: p.y + v.y * ahead, z: p.z + v.z * ahead },
        orientation: before && a.time > before.time
          ? mixQuat(before.state.orientation, orientation, 1 + (time - a.time) / (a.time - before.time)) : orientation,
      }, a);
    }
    return between(a, b, time);
  }
}
