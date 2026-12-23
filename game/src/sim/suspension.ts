import type { SuspensionSpec } from '../contracts/bike.ts';
import { TUNING } from './tuning.ts';

const T = TUNING.suspension;

export function springForce(s: SuspensionSpec, x: number): number {
  const start = s.travel * T.bottomOutStart;
  let f = s.springRate * x;
  if (x > start) f += (s.springRate * s.bottomOutRate * (x - start) ** 2) / (2 * (s.travel - start));
  if (x > s.travel) f += T.stopRate * (x - s.travel);
  return f;
}

export function springEnergy(s: SuspensionSpec, x: number): number {
  const start = s.travel * T.bottomOutStart;
  let e = 0.5 * s.springRate * x * x;
  if (x > start) e += (s.springRate * s.bottomOutRate * (x - start) ** 3) / (6 * (s.travel - start));
  if (x > s.travel) e += 0.5 * T.stopRate * (x - s.travel) ** 2;
  return e;
}

/** `rate` is compression speed, m/s; negative = rebounding. */
export function damperForce(s: SuspensionSpec, x: number, rate: number): number {
  const c = rate > 0 ? s.compression : s.rebound;
  const speed = Math.abs(rate);
  const knee = T.damperKnee;
  const effective = speed > knee ? knee + (speed - knee) * T.damperHighSpeed : speed;
  const stop = x > s.travel ? T.stopDamping * rate : 0;
  return Math.sign(rate) * c * effective + stop;
}

/** Compression at which the spring carries `load`. */
export function compressionAt(s: SuspensionSpec, load: number): number {
  let lo = 0;
  let hi = s.travel * 1.5;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (springForce(s, mid) < load) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Deepest compression when `mass` arrives at `speed`, played forward in a
 * one-wheel model. Landings are reported at first touch, before the real
 * suspension has moved, so how far it will go has to be predicted.
 */
export function predictPeak(s: SuspensionSpec, mass: number, speed: number, gravity: number): number {
  const dt = 1 / 480;
  let x = 0;
  let v = speed;
  for (let i = 0; i < 300 && v > 0; i++) {
    v += dt * (gravity - (springForce(s, x) + damperForce(s, x, v)) / mass);
    x += dt * v;
  }
  return x;
}
