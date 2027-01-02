import type { Powertrain } from './items.ts';

/**
 * What upgrades and settings can change, each as a multiplier on the bike as it comes.
 * The value says which direction is an improvement; `null` is a matter of taste.
 */
export const STATS = {
  pull: 'higher',
  topPower: 'higher',
  revLimit: 'higher',
  throttleResponse: 'higher',
  spinning: 'lower',
  clutchBite: 'higher',
  /** How much an electric motor slows the bike when you let off the gas. */
  regen: 'higher',
  mass: 'lower',
  travel: 'higher',
  landings: 'higher',
  grip: 'higher',
  brakes: 'higher',
  wheelInertia: 'lower',
  springs: null,
  damping: null,
  gearing: null,
  gripHardpack: 'higher',
  gripSand: 'higher',
  gripMud: 'higher',
  gripConcrete: 'higher',
  gripLoam: 'higher',
  gripGrass: 'higher',
  frontBrake: 'higher',
  rearBrake: 'higher',
  bottomOut: 'higher',
  engineBraking: null,
  stall: 'lower',
  /** How far apart the gears are; the middle one stays. */
  gearSpread: null,
  wheelbase: null,
  comHeight: null,
  comForward: null,
  stability: null,
  sharpDamping: null,
  rolling: 'lower',
  /** Below 1 the throttle bites early, above 1 it comes on gently. */
  throttleCurve: null,
} as const satisfies Record<string, 'higher' | 'lower' | null>;

export type Stat = keyof typeof STATS;
export type Effects = Partial<Record<Stat, number>>;

/** One step of a path on one bike. `effects` are those of the whole path up to and with this step. */
export interface Upgrade {
  /** For example `bike-gas-125/engine/2`. */
  id: string;
  type: 'upgrade';
  bike: string;
  path: string;
  /** 1 is the first. */
  stage: number;
  name: string;
  effects: Effects;
}

export interface Path {
  id: string;
  name: string;
  /** What it does for the ride. */
  blurb: string;
  /** Absent = on every bike. */
  powertrain?: Powertrain;
  stages: readonly Upgrade[];
}

export interface Choice {
  id: string;
  name: string;
  blurb: string;
  effects: Effects;
  /** The stage of the setting's path that opens it; absent = free. */
  stage?: number;
  /** Absent = on every bike that has the setting. */
  powertrain?: Powertrain;
}

/** A choice without better or worse: what one option gives, it takes elsewhere. */
export interface Setting {
  id: string;
  name: string;
  /** The path it belongs to: only bikes with that path have it, and its stages open options. Absent = every bike, all free. */
  path?: string;
  /** The first is how the bike comes, always free and without effects. */
  options: readonly Choice[];
}

/** What is on a bike: the stage of each path above stock, and each setting away from its first option. */
export type Fitted = Readonly<Record<string, number | string>>;
