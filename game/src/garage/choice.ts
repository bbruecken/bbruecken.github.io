/** What the garage holds for a rider, and how one part compares with another. */
import type { BikeSpec } from '../contracts/bike.ts';
import { STATS, type CosmeticItem, type PartItem, type PartSlot, type Stat } from '../contracts/items.ts';
import { ITEM_BY_ID, ITEMS, MILESTONES } from '../progression/catalog.ts';
import { STARTER_BIKE, type Career, type Fitted, type LookSlot } from '../progression/career.ts';
import { BIKES } from './bikes.ts';

/** Whether an item may be used: all of them in the open garage. */
export const usable = ({ garage, owned }: Career, id: string): boolean => garage.mode === 'open' || owned.includes(id);

/** The bike to ride and the parts that are really on it. */
export function rideOf(c: Career): { bike: string; parts: Fitted } {
  const wanted = c.garage.bikes[c.garage.mode];
  const bike = usable(c, wanted) ? wanted : STARTER_BIKE;
  const { kind } = BIKES.get(bike)!.powertrain;
  const parts = Object.fromEntries(Object.entries(c.garage.parts[bike] ?? {}).filter(([slot, id]) => {
    const item = ITEM_BY_ID.get(id);
    return item?.type === 'part' && item.slot === slot && (!item.powertrain || item.powertrain === kind) && usable(c, id);
  }));
  return { bike, parts };
}

/** The level that gives a bike, or null if every rider has it. */
export const levelOfBike = (id: string): number | null =>
  [...MILESTONES].find(([, item]) => item === id)?.[0] ?? null;

/** Parts for a bike that may be used, by slot. */
export function partsInGarage(c: Career, bike: string): Map<PartSlot, PartItem[]> {
  const { kind } = BIKES.get(bike)!.powertrain;
  const out = new Map<PartSlot, PartItem[]>();
  for (const item of ITEMS)
    if (item.type === 'part' && (!item.powertrain || item.powertrain === kind) && usable(c, item.id))
      out.set(item.slot, [...(out.get(item.slot) ?? []), item]);
  return out;
}

/** A look's slot is the first word of its id; only paint has another name there. */
export const lookSlot = (id: string): LookSlot => {
  const word = id.split('-')[0]!;
  return word === 'livery' ? 'paint' : (word as LookSlot);
};

/** All looks of a slot, those still to be earned too. */
export const looksOf = (slot: LookSlot): CosmeticItem[] =>
  ITEMS.filter((i): i is CosmeticItem => i.type === 'cosmetic' && lookSlot(i.id) === slot);

export interface Difference { stat: Stat; /** Of what it is now, + = more. */ percent: number; verdict: 'better' | 'worse' | 'feel' }

/** What changes when `part` takes the place of `now`; null is the stock one. */
export function compare(part: PartItem | null, now: PartItem | null): Difference[] {
  const stats = new Set([...Object.keys(part?.effects ?? {}), ...Object.keys(now?.effects ?? {})] as Stat[]);
  const out: Difference[] = [];
  for (const stat of stats) {
    const percent = Math.round(((part?.effects[stat] ?? 1) / (now?.effects[stat] ?? 1) - 1) * 100);
    if (percent === 0) continue;
    const good = STATS[stat];
    out.push({ stat, percent, verdict: good === null ? 'feel' : (percent > 0) === (good === 'higher') ? 'better' : 'worse' });
  }
  const order = { better: 0, worse: 1, feel: 2 };
  return out.sort((a, b) => order[a.verdict] - order[b.verdict]);
}

export interface Gauges { /** hp. */ power: number; /** Hardest shove from the engine in the lowest gear, m/s². */ pull: number; /** km/h the gearing allows. */ top: number; /** kg. */ weight: number }

/** W. */
const HP = 745.7;
/** What tells bikes apart, from the bike as the game simulates it. */
export function gaugesOf(spec: BikeSpec): Gauges {
  const p = spec.powertrain, { radius } = spec.rear.wheel, mass = spec.mass + spec.riderMass;
  const turns = Math.PI / 30;
  if (p.kind === 'electric')
    return { power: p.peakPower / HP, pull: (p.peakTorque * p.gear) / radius / mass, top: ((p.limitRpm * turns) / p.gear) * radius * 3.6, weight: spec.mass };
  return {
    power: Math.max(...p.torqueCurve.map(([rpm, torque]) => rpm * turns * torque)) / HP,
    pull: (Math.max(...p.torqueCurve.map(([, t]) => t)) * p.gears[0]!) / radius / mass,
    top: ((p.limitRpm * turns) / p.gears[p.gears.length - 1]!) * radius * 3.6, weight: spec.mass,
  };
}
