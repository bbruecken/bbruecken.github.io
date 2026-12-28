/** What the garage holds for a rider, and what a bike comes to. */
import type { BikeSpec } from '../contracts/bike.ts';
import type { CosmeticItem } from '../contracts/items.ts';
import type { Fitted } from '../contracts/upgrades.ts';
import { ITEMS, MILESTONES } from '../progression/catalog.ts';
import { STARTER_BIKE, type Career, type LookSlot } from '../progression/career.ts';
import { torqueAt } from '../sim/powertrain/util.ts';
import { fittedOn, optionOpen, PATHS, settingsOf, stageOwned } from '../progression/upgrades.ts';

/** Whether an item may be used: all of them in the open garage. */
export const usable = ({ garage, owned }: Career, id: string): boolean => garage.mode === 'open' || owned.includes(id);

/** What is on a bike: in a career every stage earned and what of the settings is open, in the open garage those chosen; and its settings. */
export function fittedNow({ garage, owned }: Career, bike: string): Fitted {
  const chosen = garage.parts[bike] ?? {};
  if (garage.mode === 'open') return fittedOn(bike, chosen);
  const settings = settingsOf(bike).map((s) => {
    const option = s.options.find((o) => o.id === chosen[s.id]);
    return [s.id, option && optionOpen(owned, bike, s, option) ? option.id : undefined];
  });
  return fittedOn(bike, Object.fromEntries([...settings, ...PATHS.get(bike)!.map(({ id }) => [id, stageOwned(owned, bike, id)])]));
}

/** The bike to ride and what is on it. */
export function rideOf(c: Career): { bike: string; parts: Fitted } {
  const wanted = c.garage.bikes[c.garage.mode];
  const bike = usable(c, wanted) ? wanted : STARTER_BIKE;
  return { bike, parts: fittedNow(c, bike) };
}

/** The level that gives a bike, or null if every rider has it. */
export const levelOfBike = (id: string): number | null =>
  [...MILESTONES].find(([, item]) => item === id)?.[0] ?? null;

/** All bikes, in the order they are earned. */
export const BIKES_IN_ORDER: readonly string[] = [STARTER_BIKE, ...[...MILESTONES.values()].filter((id) => PATHS.has(id))];

/** A look's slot is the first word of its id; only paint has another name there. */
export const lookSlot = (id: string): LookSlot => {
  const word = id.split('-')[0]!;
  return word === 'livery' ? 'paint' : (word as LookSlot);
};

/** All looks of a slot, those still to be earned too. */
export const looksOf = (slot: LookSlot): CosmeticItem[] =>
  ITEMS.filter((i): i is CosmeticItem => i.type === 'cosmetic' && lookSlot(i.id) === slot);

/** The next bike to be earned; in the open garage simply the next one up. */
export const nextBike = (c: Career, bike: string): string | null =>
  BIKES_IN_ORDER.find((id, i) => i > BIKES_IN_ORDER.indexOf(bike) && (c.garage.mode === 'open' || !usable(c, id))) ?? null;

export interface Gauges {
  /** hp. */
  power: number;
  /** Mean m/s² from rest to 100 km/h at full gas. */
  launch: number;
  /** km/h the gearing allows. */
  top: number;
  /** kg. */
  weight: number;
  /** On hard dirt. */
  grip: number;
  /** Of the front brake, N·m. */
  brakes: number;
  /** How well they are taken, for its weight. */
  landings: number;
}

/** W. */
const HP = 745.7;
const FAST = 100 / 3.6;
/** Fitted to what the simulation takes from rest to 100 km/h, for all bikes in stock and upgraded, to within 5 %. */
const LAUNCH = { drag: 0.39, rolling: 0.025, chain: 0.95, /** Share of the weight on the rear tire. */ rear: 0.9, /** Of the engine's own inertia. */ spinning: 0.2, clutch: 0.75, shiftAt: 0.96, shift: 0.1 };

/** Seconds from rest to 100 km/h at full gas, near enough to compare bikes. */
export function toHundred({ powertrain: p, front, rear, mass, riderMass }: BikeSpec): number {
  const { radius } = rear.wheel, weight = (mass + riderMass) * 9.81, step = 0.25, turns = 30 / Math.PI;
  const rolling = [front.wheel, rear.wheel].reduce((sum, w) => sum + w.inertia / w.radius ** 2, mass + riderMass);
  const gears = p.kind === 'gas' ? p.gears : [p.gear];
  const most = p.kind === 'gas' ? Math.max(...p.torqueCurve.map(([, t]) => t)) : p.peakTorque;
  let time = 0, last = gears[0]!;
  for (let v = step / 2; v < FAST; v += step) {
    const gear = gears.find((g) => (v / radius) * g * turns < LAUNCH.shiftAt * p.limitRpm) ?? gears[gears.length - 1]!, rpm = (v / radius) * gear * turns;
    if (gear !== last) time += LAUNCH.shift;
    last = gear;
    const torque = p.kind === 'electric' ? Math.min(most, p.peakPower / Math.max(1, rpm / turns))
      // At low speed the clutch slips and lets the engine rev.
      : Math.max(torqueAt(p.torqueCurve, rpm), gear === gears[0] ? LAUNCH.clutch * most : 0);
    const force = Math.min((torque * gear * LAUNCH.chain) / radius, rear.wheel.grip.hardpack * LAUNCH.rear * weight);
    const pull = (force - LAUNCH.drag * v * v - LAUNCH.rolling * (rear.wheel.rolling ?? 1) * weight) / (rolling + LAUNCH.spinning * p.inertia * (gear / radius) ** 2);
    time += step / Math.max(0.1, pull);
  }
  return time;
}

/** What tells bikes apart, from the bike as the game simulates it. */
export function gaugesOf(spec: BikeSpec): Gauges {
  const p = spec.powertrain, { radius, grip } = spec.rear.wheel, turns = Math.PI / 30, { suspension: s } = spec.rear;
  return {
    power: (p.kind === 'gas' ? Math.max(...p.torqueCurve.map(([rpm, t]) => rpm * turns * t)) : p.peakPower) / HP,
    launch: FAST / toHundred(spec),
    top: ((p.limitRpm * turns) / (p.kind === 'gas' ? p.gears[p.gears.length - 1]! : p.gear)) * radius * 3.6, weight: spec.mass,
    grip: grip.hardpack, brakes: spec.front.wheel.brakeTorque, landings: (s.compression * s.travel) / (spec.mass + spec.riderMass),
  };
}
