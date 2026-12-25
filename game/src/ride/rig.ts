/**
 * One sim and the state needed to draw it, from one reset on. A new one is made
 * for every reset, so a recording replays from the same clean start. Used both
 * by the ride and by replays.
 */
import type { Push } from '../sim/bump.ts';
import './same-math.ts';
import type { BikeSpec, FallenView, Ground, Quat, RiderInput, Vec3 } from '../contracts/bike.ts';
import { TICK_HZ, type RiderPose, type SimStep } from '../contracts/sim.ts';
import type { World } from '../sim/breaks.ts';
import { createBikeSim, type MotoSim } from '../sim/index.ts';
import { clamp, rotate } from '../sim/math.ts';
import { createPowertrain } from '../sim/powertrain/index.ts';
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

/**
 * Writes `values` into the sim's tuning, keeping its objects (the sim holds on
 * to some) and ignoring anything it does not have. Returns what puts it back.
 */
export function useTuning(values: unknown): () => void {
  const before = JSON.parse(JSON.stringify(TUNING)) as unknown;
  const copy = (to: Record<string, unknown>, from: unknown) => {
    if (typeof from !== 'object' || from === null) return;
    for (const [key, value] of Object.entries(from)) {
      if (!Object.hasOwn(to, key)) continue;
      const old = to[key];
      if (typeof old === 'number' && typeof value === 'number') to[key] = value;
      else if (typeof old === 'object' && old !== null) copy(old as Record<string, unknown>, value);
    }
  };
  copy(TUNING as unknown as Record<string, unknown>, values);
  return () => copy(TUNING as unknown as Record<string, unknown>, before);
}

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
  fallen: FallenView | null;
}

export class Rig {
  readonly sim: MotoSim;

  /** `world`, if given, is what `ground` belongs to: its clock runs with the sim. */
  constructor(readonly spec: BikeSpec, ground: Ground, assist: number, start: Start, launch: Vec3 | null, readonly world: World | null = null) {
    this.sim = createBikeSim({ spec, ground, powertrain: createPowertrain(spec.powertrain), assist });
    this.sim.reset({ x: start.x, y: start.y, z: start.z }, start.heading);
    if (launch) this.sim.launch(launch);
  }

  step(input: RiderInput, push?: Push): SimStep {
    if (this.world) this.world.tick++;
    return this.sim.step(input, push);
  }

  snapshot(pose: RiderPose): Snapshot {
    const v = this.sim.view;
    const share = this.spec.riderMass / (this.spec.mass + this.spec.riderMass);
    const rider = v.rider;
    const { front, rear } = this.sim.tyres;
    const offset = rotate(v.orientation, {
      x: -rider.x * share, y: -this.spec.comHeight - rider.y * share, z: -rider.z * share,
    });
    return {
      position: v.position,
      origin: { x: v.position.x + offset.x, y: v.position.y + offset.y, z: v.position.z + offset.z },
      orientation: v.orientation,
      frontTravel: v.front.compression - front.sag,
      rearTravel: v.rear.compression - rear.sag,
      frontSpin: v.front.spin,
      rearSpin: v.rear.spin,
      steer: v.steerAngle,
      leanSide: rider.x,
      leanUp: rider.y,
      leanForward: rider.z,
      pose,
      frontGrounded: v.front.grounded,
      rearGrounded: v.rear.grounded,
      fallen: v.fallen ?? null,
    };
  }
}
