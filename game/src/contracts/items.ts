export type Powertrain = 'gas' | 'electric';
export type Rarity = 'common' | 'rare' | 'epic';

/**
 * Stats that parts can change. Each effect is a multiplier on the base bike.
 * The value says which direction is an improvement; `null` stats are taste.
 */
export const STATS = {
  peakTorque: 'higher',
  topEndPower: 'higher',
  revLimit: 'higher',
  throttleResponse: 'higher',
  engineInertia: null,
  stallResistance: 'higher',
  launchGrip: 'higher',
  acceleration: 'higher',
  topSpeed: 'higher',
  regen: 'higher',
  batteryCapacity: 'higher',
  heat: 'lower',
  mass: 'lower',
  springRate: null,
  damping: null,
  travel: 'higher',
  bumpAbsorption: 'higher',
  landingSupport: 'higher',
  gripHardpack: 'higher',
  gripLoam: 'higher',
  gripSand: 'higher',
  gripMud: 'higher',
  gripConcrete: 'higher',
  brakePower: 'higher',
  wheelInertia: 'lower',
  stability: 'higher',
} as const satisfies Record<string, 'higher' | 'lower' | null>;

export type Stat = keyof typeof STATS;

export type PartSlot =
  | 'exhaust' | 'intake' | 'ecu' | 'clutch' | 'flywheel'
  | 'motor' | 'controller' | 'battery'
  | 'sprockets' | 'forks' | 'shock' | 'tyres' | 'brakes' | 'wheels' | 'frame';

interface ItemBase {
  id: string;
  name: string;
  blurb: string;
  rarity: Rarity;
  /** Lowest rider level at which this can be offered. */
  minLevel: number;
}

export interface PartItem extends ItemBase {
  type: 'part';
  slot: PartSlot;
  /** Absent = fits both kinds of bike. */
  powertrain?: Powertrain;
  effects: Partial<Record<Stat, number>>;
}
export interface BikeItem extends ItemBase {
  type: 'bike';
  powertrain: Powertrain;
}
export interface CosmeticItem extends ItemBase {
  type: 'cosmetic';
}
export type Item = PartItem | BikeItem | CosmeticItem;
