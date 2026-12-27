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
  recharge: 'higher',
  charge: 'higher',
  heat: 'lower',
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

/** A choice without better or worse, free on every bike. */
export interface Setting {
  id: string;
  name: string;
  /** The first is how the bike comes. */
  options: readonly { id: string; name: string; blurb: string; effects: Effects }[];
}

/** What is on a bike: the stage of each path above stock, and each setting away from its first option. */
export type Fitted = Readonly<Record<string, number | string>>;
