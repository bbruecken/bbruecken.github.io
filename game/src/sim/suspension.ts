import type { SuspensionSpec } from '../contracts/bike.ts';
import { clamp } from './math.ts';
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
  const high = clamp(T.damperHighSpeed * (s.sharpDamping ?? 1), 0.3, 0.95);
  const effective = speed > knee ? knee + (speed - knee) * high : speed;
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
 * How hard a landing at `speed` will bottom out, played forward in a small
 * up-and-down model of both wheels, the bike and the rider's legs. Landings are
 * reported at first touch, before anything has moved, so it has to be predicted.
 * 0 = some travel left, 1 = hitting the stops at `limit`, the speed that crashes.
 */
export function predictBottomOut(
  wheels: readonly SuspensionSpec[], bikeMass: number, riderMass: number, speed: number, limit: number,
): number {
  const dt = 1 / 480;
  const legs = TUNING.rider.limbs.y;
  const drop = -legs.reach[0];
  const travel = Math.min(...wheels.map((w) => w.travel));
  let bike = 0;
  let rider = 0;
  let bikeSpeed = speed;
  let riderSpeed = speed;
  for (let i = 0; i < 300 && bikeSpeed > 0; i++) {
    let up = 0;
    for (const w of wheels) up += springForce(w, bike) + damperForce(w, bike, bikeSpeed);
    const closing = riderSpeed - bikeSpeed;
    const bend = rider - bike;
    const hold = Math.min(legs.strength[1], riderMass * TUNING.gravity + legs.stiffness * bend + legs.damping * closing) +
      (bend > drop ? TUNING.rider.stopStiffness * (bend - drop) : 0);
    bikeSpeed += dt * (TUNING.gravity + (hold - up) / bikeMass);
    riderSpeed += dt * (TUNING.gravity - hold / riderMass);
    const before = bike;
    bike += dt * bikeSpeed;
    rider += dt * riderSpeed;
    if (before <= travel && bike > travel)
      return Math.min(1, NEARLY_BOTTOMED + (1 - NEARLY_BOTTOMED) * (bikeSpeed / limit));
  }
  return NEARLY_BOTTOMED * Math.max(0, (bike / travel - 0.8) / 0.2);
}
/** Grade of a landing that uses exactly all the travel. */
const NEARLY_BOTTOMED = 0.25;
