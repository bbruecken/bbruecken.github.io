/**
 * One sim and the state needed to draw it, from one reset on. A new one is made
 * for every reset, so a recording replays from the same clean start. Used both
 * by the ride and by replays.
 */
import './same-math.ts';
import type { BikeSpec, Ground, Quat, RiderInput, Vec3 } from '../contracts/bike.ts';
import { TICK_HZ, type RiderPose, type SimStep } from '../contracts/sim.ts';
import { createBikeSim, type MotoSim } from '../sim/index.ts';
import { clamp, rotate } from '../sim/math.ts';
import { createPowertrain } from '../sim/powertrain/index.ts';
import { compressionAt } from '../sim/suspension.ts';
import { TUNING } from '../sim/tuning.ts';

export const DT = 1 / TICK_HZ;

/** Analog controls reach the sim in steps of 1/1000, so a recording holds them exactly. */
export const STEPS = 1000;
export const ANALOG = [
  'throttle', 'frontBrake', 'rearBrake', 'clutch', 'steer', 'leanForward', 'leanSide',
] as const;

/** Never gives -0 or a non-number, either of which would not survive a file. */
const step = (v: number) => (Number.isFinite(v) ? Math.round(clamp(v, -1, 1) * STEPS) / STEPS + 0 : 0);

export function quantise(input: RiderInput): RiderInput {
  const out = { ...input };
  for (const key of ANALOG) out[key] = step(input[key]);
  return out;
}

/** The sim's run-time tuning, stored with a recording and not looked into. */
export const simTuning = (): unknown => TUNING;

export interface Start { x: number; y: number; z: number; heading: number }

/** One moment to draw. `origin` is the model's origin: on the ground under a resting bike. */
export interface Snapshot {
  position: Vec3;
  origin: Vec3;
  orientation: Quat;
  frontTravel: number;
  rearTravel: number;
  frontSpin: number;
  rearSpin: number;
  steer: number;
  leanSide: number;
  leanUp: number;
  leanForward: number;
  pose: RiderPose;
  frontGrounded: boolean;
  rearGrounded: boolean;
}

/**
 * How far the rider's body is from seated, in bike axes, m. The one place that
 * knows where this comes from: the sim's `view.rider` once it has one, and until
 * then the copy of its movement kept here.
 */
export function riderOffset(view: object, mirrored: { x: number; z: number }): Vec3 {
  return (view as { rider?: Vec3 }).rider ?? { x: mirrored.x, y: 0, z: mirrored.z };
}

export class Rig {
  readonly sim: MotoSim;
  private sag: { front: number; rear: number };
  /** The sim does not expose where the rider is, so this repeats its movement. */
  private shift = { x: 0, z: 0, vx: 0, vz: 0 };

  constructor(readonly spec: BikeSpec, ground: Ground, assist: number, start: Start, launch: Vec3 | null) {
    const mass = spec.mass + spec.riderMass;
    const g = TUNING.gravity;
    this.sag = {
      front: compressionAt(spec.front.suspension, mass * spec.comForward * g * Math.cos(TUNING.chassis.rake)),
      rear: compressionAt(spec.rear.suspension, mass * (1 - spec.comForward) * g),
    };
    this.sim = createBikeSim({ spec, ground, powertrain: createPowertrain(spec.powertrain), assist });
    this.sim.reset({ x: start.x, y: start.y, z: start.z }, start.heading);
    if (launch) this.sim.launch(launch);
  }

  private moveRider(input: RiderInput): void {
    const T = TUNING.rider;
    const axis = (v: number) => (Number.isFinite(v) ? clamp(v, -1, 1) : 0);
    const down = this.sim.view.crashed;
    const s = this.shift;
    const wantX = down ? 0 : axis(input.leanSide) * T.reachSide;
    const wantZ = down ? 0 : axis(input.leanForward) * T.reachForward;
    s.vx += ((wantX - s.x) * T.quickness ** 2 - 2 * T.quickness * s.vx) * DT;
    s.vz += ((wantZ - s.z) * T.quickness ** 2 - 2 * T.quickness * s.vz) * DT;
    s.x += s.vx * DT;
    s.z += s.vz * DT;
  }

  step(input: RiderInput): SimStep {
    this.moveRider(input);
    return this.sim.step(input);
  }

  snapshot(pose: RiderPose): Snapshot {
    const v = this.sim.view;
    const share = this.spec.riderMass / (this.spec.mass + this.spec.riderMass);
    const rider = riderOffset(v, this.shift);
    const offset = rotate(v.orientation, {
      x: -rider.x * share, y: -this.spec.comHeight - rider.y * share, z: -rider.z * share,
    });
    return {
      position: v.position,
      origin: { x: v.position.x + offset.x, y: v.position.y + offset.y, z: v.position.z + offset.z },
      orientation: v.orientation,
      frontTravel: v.front.compression - this.sag.front,
      rearTravel: v.rear.compression - this.sag.rear,
      frontSpin: v.front.spin,
      rearSpin: v.rear.spin,
      steer: v.steerAngle,
      leanSide: rider.x,
      leanUp: rider.y,
      leanForward: rider.z,
      pose,
      frontGrounded: v.front.grounded,
      rearGrounded: v.rear.grounded,
    };
  }
}
