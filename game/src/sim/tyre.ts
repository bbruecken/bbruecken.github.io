import type { Surface } from '../contracts/bike.ts';
import { clamp, smoothstep } from './math.ts';
import { TUNING } from './tuning.ts';

/** Effective mass seen by a tyre pushed sideways, kg. Only steadies the solver. */
const SIDE_MASS = 45;
/** Damping of the tyre's own springiness, s. */
const CARCASS_DAMPING = 0.008;

export interface WheelState {
  /** Absolute rotation speed about the axle, rad/s, + = rolling forward. */
  omega: number;
  /** Stretch of the contact patch, m: along the wheel and to its left. */
  stretchLong: number;
  stretchLat: number;
}

export interface TyreInput {
  dt: number;
  load: number;
  grip: number;
  surface: Surface;
  radius: number;
  inertia: number;
  /** Velocity of the axle along the ground, and of the contact patch to the left, m/s. */
  velLong: number;
  velLat: number;
  driveTorque: number;
  brakeTorque: number;
  /** Rotation of the bike itself about the axle: a locked wheel turns with it. */
  frameOmega: number;
}

export interface TyreOutput {
  /** Force on the bike, N, along the wheel and to its left. */
  long: number;
  lat: number;
  /** Total drive plus brake torque that acted on the wheel, N·m. */
  torque: number;
}

/**
 * Tyre force from the stretch of a springy contact patch. While rolling, the
 * patch relaxes, so force follows slip; at a standstill it is a spring, so the
 * bike stands still on a slope without the divide-by-speed trouble of plain
 * slip formulas. Both directions share one friction circle. Spin and brake are
 * solved implicitly, so a light wheel under a heavy landing stays stable.
 */
export function stepTyre(w: WheelState, i: TyreInput): TyreOutput {
  const T = TUNING.tyre;
  const { dt, radius: r, inertia } = i;
  const speed = Math.max(Math.abs(i.velLong), Math.abs(w.omega * r));
  const relax = 1 / (1 + (dt * speed) / T.relaxation);

  const slideSpeed = Math.hypot(w.omega * r - i.velLong, i.velLat);
  const sliding = smoothstep(0.15, 0.9, slideSpeed / Math.max(3, Math.abs(i.velLong)));
  const limit = i.load * i.grip * (1 - T.slideLoss * sliding);

  const kLong = (T.longStiffness * i.load) / T.relaxation;
  const kLat = (T.latStiffness * i.load) / T.relaxation;
  const gLong = kLong * (dt + CARCASS_DAMPING);
  const gLat = kLat * (dt + CARCASS_DAMPING);

  const rawLat =
    (kLat * w.stretchLat * relax - gLat * i.velLat) / (1 + (gLat * dt) / SIDE_MASS);
  const limited = (rawLong: number) => {
    const s = Math.min(1, limit / Math.max(1e-9, Math.hypot(rawLong, rawLat)));
    return { long: rawLong * s, lat: rawLat * s };
  };

  const brake = i.brakeTorque + T.rollingResistance[i.surface] * i.load * r;
  const patch = kLong * w.stretchLong * relax;

  // First suppose the brake holds the wheel; if that needs too much torque, it slips.
  let force = limited(patch + gLong * (r * i.frameOmega - i.velLong));
  const toHold = (inertia * (i.frameOmega - w.omega)) / dt - i.driveTorque + r * force.long;
  let torque = i.driveTorque + clamp(toHold, -brake, brake);
  if (Math.abs(toHold) <= brake) {
    w.omega = i.frameOmega;
  } else {
    const freeSlip = r * (w.omega + (dt * torque) / inertia) - i.velLong;
    force = limited((patch + gLong * freeSlip) / (1 + (gLong * r * r * dt) / inertia));
    w.omega += (dt * (torque - r * force.long)) / inertia;
  }
  w.stretchLong = kLong > 0 ? force.long / kLong : 0;
  w.stretchLat = kLat > 0 ? force.lat / kLat : 0;
  return { ...force, torque };
}
