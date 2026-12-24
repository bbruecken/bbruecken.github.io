import { clamp, lerp, smoothstep } from './math.ts';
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
  /** 0 holding, 1 broken loose. It outlasts the slip that caused it. */
  loose: number;
}

/** How a surface behaves under a tyre; TUNING.tyre.surfaces explains each number. */
export interface SurfaceFeel { sharp: number; slideLoss: number; rolling: number; sink: number; plough: number; dig: number }

/** Share of the peak grip there is with the tyre this loose. */
export const holding = (loose: number, s: SurfaceFeel): number =>
  1 - Math.min(0.9, s.slideLoss * TUNING.tyre.looseLoss) * loose;

export interface TyreInput {
  dt: number;
  load: number;
  /** Load when standing still, N. */
  restLoad: number;
  /** Extra rolling resistance, share of the load: dug in by a landing on one wheel. */
  dug: number;
  grip: number;
  /** Sideways grip against that: more on the side knobs, see `tyre.edge`. */
  edge: number;
  surface: SurfaceFeel;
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
  /** Share of the grip in use, 0 to 1. */
  used: number;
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
  const side = T.sideGrip * i.edge;
  const { dt, radius: r, inertia } = i;
  const speed = Math.max(Math.abs(i.velLong), Math.abs(w.omega * r));
  const S = i.surface;
  const relax = 1 / (1 + (dt * speed) / T.relaxation);

  const digging = smoothstep(T.digging[0], T.digging[1], (w.omega * r - i.velLong) / Math.max(1, Math.abs(i.velLong)));
  const heavy = i.load / i.restLoad;
  /** Share of the load that still adds grip: in a slam the dirt shears first. */
  const shear = heavy > T.slam.from ? (T.slam.from + T.slam.share * (heavy - T.slam.from)) / heavy : 1;
  const limit = shear * i.load * i.grip * holding(w.loose, S) * (1 - S.dig * digging);

  const kLong = (T.longStiffness * S.sharp * i.load) / T.relaxation;
  const kLat = (T.latStiffness * S.sharp * i.load) / T.relaxation;
  const gLong = kLong * (dt + CARCASS_DAMPING);
  const gLat = kLat * (dt + CARCASS_DAMPING);

  const rawLat =
    (kLat * w.stretchLat * relax - gLat * i.velLat) / (1 + (gLat * dt) / SIDE_MASS);
  /**
   * Grip rises in proportion at first, then bends over and peaks when stretched
   * twice as far as a straight line would need. That bend is the warning a rider
   * feels before a slide. `kept` is how much of the stretch the patch can hold.
   */
  const limited = (rawLong: number) => {
    const raw = Math.hypot(rawLong, rawLat / side);
    if (raw < 1e-9 || limit < 1e-9) return { long: 0, lat: 0, kept: limit < 1e-9 ? 0 : 1 };
    const kept = Math.min(1, (2 * limit) / raw);
    const x = (raw * kept) / limit;
    const s = kept * (1 - x / 4);
    return { long: rawLong * s, lat: rawLat * s, kept };
  };

  const sinking = 1 + S.sink * clamp(heavy - 1, 0, T.slam.sink);
  const brake = i.brakeTorque + (S.rolling * sinking + i.dug) * i.load * r;
  const patch = kLong * w.stretchLong * relax;

  // First suppose the brake holds the wheel; if that needs too much torque, it slips.
  let slipLong = r * i.frameOmega - i.velLong;
  let rawLong = patch + gLong * slipLong;
  let force = limited(rawLong);
  const toHold = (inertia * (i.frameOmega - w.omega)) / dt - i.driveTorque + r * force.long;
  let torque = i.driveTorque + clamp(toHold, -brake, brake);
  if (Math.abs(toHold) <= brake) {
    w.omega = i.frameOmega;
  } else {
    const freeSlip = r * (w.omega + (dt * torque) / inertia) - i.velLong;
    rawLong = (patch + gLong * freeSlip) / (1 + (gLong * r * r * dt) / inertia);
    slipLong = freeSlip - (r * r * dt * rawLong) / inertia;
    force = limited(rawLong);
    w.omega += (dt * (torque - r * force.long)) / inertia;
  }
  // Only the travel of the patch is remembered; the damping part of the force is not.
  w.stretchLong = force.kept * (w.stretchLong * relax + dt * slipLong);
  w.stretchLat = force.kept * (w.stretchLat * relax - dt * (i.velLat + (rawLat * dt) / SIDE_MASS));
  const used = limit > 1 ? Math.min(1, Math.hypot(force.long, force.lat / side) / limit) : 0;
  const ploughed = (S.plough * shear * i.load * i.velLat) / Math.max(3, Math.hypot(i.velLong, i.velLat));

  // Breaking loose and catching again. Slip is counted in units of the slip that gives
  // the most grip; a loose tyre has to come well below that, or lose the torque that
  // keeps it slipping, before it bites.
  const L = T.loosen;
  const speedOver = Math.max(L.crawl, Math.abs(i.velLong));
  const best = 2 * i.grip;
  const spin = w.omega * r - i.velLong;
  const over = Math.hypot((spin * T.longStiffness) / (best * speedOver),
    (i.velLat * T.latStiffness) / (best * side * speedOver)) * S.sharp;
  const slipping = smoothstep(lerp(L.go[0], L.stay[0], w.loose), lerp(L.go[1], L.stay[1], w.loose), over);
  const wrench = spin > 0 ? i.driveTorque : i.brakeTorque;
  const kept = smoothstep(L.torque[0], L.torque[1], wrench / Math.max(1, limit * r));
  const wanted = i.load > 1 ? slipping * lerp(L.coasting, 1, kept) : 0;
  const rate = i.load > 1 ? (wanted > w.loose ? L.lets : L.bites) : L.air;
  w.loose += (wanted - w.loose) * (1 - Math.exp(-rate * dt));
  return { long: force.long, lat: force.lat - ploughed, torque, used };
}
