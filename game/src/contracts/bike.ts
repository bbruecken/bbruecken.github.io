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
  | 'building' | 'wall' | 'car' | 'container' | 'barrier' | 'bench' | 'planter' | 'skip' | 'plank' | 'rail'
  | 'cone' | 'post' | 'flag' | 'banner' | 'cactus' | 'bush' | 'branch' | 'crate' | 'pallet' | 'bin' | 'carton' | 'barrel' | 'pot'
  /** On a farm: tractors and what they pull, and hay in rolls of half a ton. */
  | 'machine' | 'roundbale'
  /** Only a pane in a wall: it breaks, but stands in nobody's way. */
  | 'glass';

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
  /** Can be broken: the number of the thing this is a part of, the same on every computer. */
  thing?: number;
  /** A house with shop windows: the number of its first pane, a thing like any other. */
  glass?: number;
}

/**
 * One thing broken, in whole numbers, so that it means the same in a recording and on
 * every computer: which, how far gone (1 bent or shoved, 2 gone), which way it was
 * hit in 1/256 of a turn (0 = +Z, 64 = +X), and how fast in 1/4 m/s.
 */
export interface Break {
  readonly n: number;
  readonly stage: 1 | 2;
  readonly dir: number;
  readonly hard: number;
  /** The world's tick it happened on. */
  readonly at: number;
}

/** A piece on the ground big enough for a wheel to feel. */
export interface Litter { x: number; y: number; z: number; radius: number; height: number; /** Straw: drags instead of kicking. */ soft?: boolean }

/** What can break in a world, and what has. Kept through restarts, unlike the bike. */
export interface Breakage {
  /** 0 whole, 1, 2 gone, or just now on its way through the air. */
  stage(thing: number): 0 | 1 | 2;
  /** Breaks a thing further; false if it is that far gone already. `way` is where it is knocked, seen from above, `at` where it was met. */
  hit(thing: number, stage: 1 | 2, way: { x: number; z: number }, speed: number, at?: Vec3): boolean;
  /** For what stays whole when hit: the energy that bursts it, J. */
  holds?(thing: number): number;
  /** Something was hit and stood. Only to see and hear. */
  thud(solid: Solid, speed: number, at: Vec3): void;
  litter(x: number, z: number): readonly Litter[];
  /** A house was hit at a point, so fast into the wall: the window there may break. Changes nothing for whoever hit it. */
  shatter?(house: Solid, at: Vec3, speed: number): void;
}

export interface Solids {
  readonly all: readonly Solid[];
  /** Everything a bike at this point could touch within a tick. Usually nothing. */
  near(x: number, z: number): readonly Solid[];
  /** Missing where nothing ever breaks. */
  readonly breakage?: Breakage;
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
  /** Multiplier on damping of sharp hits; 1 if left out. Lower swallows rocks, higher holds up on steep faces. */
  sharpDamping?: number;
}

export interface WheelSpec {
  radius: number;
  /** kg·m². */
  inertia: number;
  /** Peak friction coefficient by surface. */
  grip: Record<Surface, number>;
  /** Largest brake torque, N·m. */
  brakeTorque: number;
  /** Multiplier on rolling drag; 1 if left out. */
  rolling?: number;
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
  /** Power the throttle is raised to; 1 if left out. Below 1 bites early, above 1 comes on gently. */
  throttleCurve?: number;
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
  /** Only after a crash: the rider, off the bike. Everything above is then the bike's alone. */
  fallen?: FallenView | null;
}

/** How rider and bike came apart. */
export type FallKind = 'over the bars' | 'high side' | 'low side' | 'off the back' | 'hit something';
export const FALL_KINDS: readonly FallKind[] = ['over the bars', 'high side', 'low side', 'off the back', 'hit something'];

/**
 * Joints of a fallen rider, in this order; left before right. Middle of the head, the spine
 * where the chest begins, then shoulders, hips, elbows, wrists, knees and ankles.
 */
export const JOINT = {
  head: 0, waist: 1, shoulder: 2, hip: 4, elbow: 6, hand: 8, knee: 10, foot: 12, count: 14,
} as const;

export interface FallenView {
  kind: FallKind;
  /** World positions, indexed by `JOINT`. New objects every tick, so a reader may keep them. */
  joints: readonly Vec3[];
  /** Of the rider's body as a whole, m/s. */
  velocity: Vec3;
  /** Seconds since they came apart. */
  time: number;
  /** Rider and bike have both come to rest, for so many seconds. */
  still: number;
  /** Seconds since the rider, at rest, came to and began to move by themselves; 0 before. */
  awake: number;
  /** Counts hard knocks of rider or bike, and how fast the last one was, m/s. */
  hits: number;
  impact: number;
}

export interface BikeSim {
  readonly view: BikeView;
  /** Advances one tick of 1 / TICK_HZ. */
  step(input: RiderInput): SimStep;
  reset(position: Vec3, heading: number): void;
}
