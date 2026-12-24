import type { Powertrain } from './items.ts';
import type { RiderPose, SimStep } from './sim.ts';

/**
 * Axes: right-handed, +Y up, +Z forward, +X to the rider's LEFT.
 * SI units throughout: kg, m, s, N, rad.
 */
export interface Vec3 { x: number; y: number; z: number }
export interface Quat { x: number; y: number; z: number; w: number }

export type Surface = 'hardpack' | 'loam' | 'sand' | 'mud' | 'grass' | 'concrete';

/** The one source of terrain shape, read by both physics and graphics. */
export interface Ground {
  height(x: number, z: number): number;
  /** Unit normal. */
  normal(x: number, z: number): Vec3;
  surface(x: number, z: number): Surface;
  /** Trees, fences and the like. None if left out. */
  readonly solids?: Solids;
}

/** What a solid thing is, which decides how hard it is and what a crash into it is called. */
export type SolidKind = 'tree' | 'rock' | 'pole' | 'gate' | 'stand' | 'tent' | 'fence' | 'sign' | 'bale' | 'tyres'
  | 'building' | 'wall' | 'car' | 'container' | 'barrier' | 'bench' | 'planter' | 'skip' | 'plank' | 'rail';

/** Something that never moves, standing upright: a cylinder, a box, or a ball half in the ground. */
export interface Solid {
  kind: SolidKind;
  shape: 'round' | 'box' | 'ball';
  /** Middle of it, seen from above. */
  x: number;
  z: number;
  /** Way its length runs, for a box. */
  heading: number;
  /** Of a cylinder or a ball; half a box's width, across the heading. */
  radius: number;
  /** Half a box's length, along the heading. */
  half: number;
  /** World height of its foot and its top, at its middle. A foot in the air can be ridden under. */
  bottom: number;
  top: number;
  /** Of a box: how much higher the top is at the far end than at the near one, m. */
  rise?: number;
  /** Wheels can ride on top of it. */
  deck?: boolean;
}

export interface Solids {
  readonly all: readonly Solid[];
  /** Everything a bike at this point could touch within a tick. Usually nothing. */
  near(x: number, z: number): readonly Solid[];
}

export interface SuspensionSpec {
  /** Wheel travel, m. */
  travel: number;
  /** N/m at the wheel. */
  springRate: number;
  /** N·s/m. */
  compression: number;
  rebound: number;
  /** Extra stiffness near full compression, as a multiple of springRate. */
  bottomOutRate: number;
}

export interface WheelSpec {
  radius: number;
  /** kg·m². */
  inertia: number;
  /** Peak friction coefficient by surface. */
  grip: Record<Surface, number>;
  /** Largest brake torque, N·m. */
  brakeTorque: number;
}

export interface GasSpec {
  kind: 'gas';
  /** Crank torque at full throttle, [rpm, N·m], rising rpm. */
  torqueCurve: readonly (readonly [number, number])[];
  idleRpm: number;
  limitRpm: number;
  /** Below this with the clutch engaged the engine stalls. */
  stallRpm: number;
  /** Crank inertia, kg·m². */
  inertia: number;
  /** Drag torque at limitRpm with throttle closed, N·m. */
  engineBraking: number;
  clutchCapacity: number;
  /** Crank turns per rear wheel turn, first gear first. */
  gears: readonly number[];
  throttleResponse: number;
}

export interface ElectricSpec {
  kind: 'electric';
  /** Motor torque limit, N·m. */
  peakTorque: number;
  /** Above base speed torque falls to hold this, W. */
  peakPower: number;
  limitRpm: number;
  gear: number;
  inertia: number;
  /** Largest regen torque at the motor, N·m. */
  regenTorque: number;
  /** J. */
  batteryEnergy: number;
  /** Multiplier on how fast it warms up. */
  heatRate: number;
  throttleResponse: number;
}

/** A finished bike: base bike plus parts. The sim knows nothing about parts. */
export interface BikeSpec {
  id: string;
  name: string;
  /** Bike without rider, kg. */
  mass: number;
  riderMass: number;
  wheelbase: number;
  /** Centre of mass of bike + seated rider: height above ground at rest, and
   * fraction of the wheelbase forward from the rear axle. */
  comHeight: number;
  comForward: number;
  /** Multiplier on balance and high-speed steadiness; 1 = stock. */
  stability: number;
  front: { suspension: SuspensionSpec; wheel: WheelSpec };
  rear: { suspension: SuspensionSpec; wheel: WheelSpec };
  powertrain: GasSpec | ElectricSpec;
}

export interface PowertrainInput {
  dt: number;
  /** 0 to 1. */
  throttle: number;
  /** 0 = released (driving), 1 = pulled in. Electric ignores it. */
  clutch: number;
  /** True only on the tick of the press. Electric ignores both. */
  shiftUp: boolean;
  shiftDown: boolean;
  /** Rear wheel rotation, rad/s, + = rolling forward. */
  wheelSpeed: number;
}

export interface PowertrainState {
  kind: Powertrain;
  rpm: number;
  /** 1-based. Always 1 on electric. */
  gear: number;
  stalled: boolean;
  /** 0 to 1; gas is always 1. */
  charge: number;
  /** 0 cool to 1 at the limit; gas is always 0. */
  heat: number;
}

export interface PowertrainModel {
  readonly state: Readonly<PowertrainState>;
  /** Advances one tick and returns torque on the rear wheel, N·m. */
  step(input: PowertrainInput): number;
  reset(): void;
}

export interface RiderInput {
  /** 0 to 1. */
  throttle: number;
  frontBrake: number;
  rearBrake: number;
  clutch: number;
  /** -1 to 1, + = left. */
  steer: number;
  /** -1 to 1, + = towards the front wheel. */
  leanForward: number;
  /** -1 to 1, + = left. */
  leanSide: number;
  shiftUp: boolean;
  shiftDown: boolean;
  pose: RiderPose;
}

export interface WheelView {
  /** Suspension compression, m. */
  compression: number;
  /** Rotation angle, rad. */
  spin: number;
  grounded: boolean;
}

export interface BikeView {
  /** Combined centre of mass. */
  position: Vec3;
  orientation: Quat;
  velocity: Vec3;
  steerAngle: number;
  /** How far the rider's body is from the seated position, m, in bike axes. For drawing. */
  rider: Vec3;
  front: WheelView;
  rear: WheelView;
  crashed: boolean;
  powertrain: Readonly<PowertrainState>;
}

export interface BikeSim {
  readonly view: BikeView;
  /** Advances one tick of 1 / TICK_HZ. */
  step(input: RiderInput): SimStep;
  reset(position: Vec3, heading: number): void;
}
