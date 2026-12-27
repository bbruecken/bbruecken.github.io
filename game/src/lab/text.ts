import { STATS, type Item, type Stat } from '../contracts/items.ts';
import type { BankReason } from '../tricks/scorer.ts';

export const STAT_NAMES: Record<Stat, string> = {
  peakTorque: 'pulling power',
  topEndPower: 'top-end power',
  revLimit: 'rev limit',
  throttleResponse: 'throttle response',
  engineInertia: 'engine weight in the revs',
  stallResistance: 'stall resistance',
  launchGrip: 'launch grip',
  acceleration: 'acceleration',
  topSpeed: 'top speed',
  regen: 'braking recharge',
  batteryCapacity: 'battery size',
  heat: 'heat build-up',
  mass: 'bike weight',
  springRate: 'spring stiffness',
  damping: 'damping',
  travel: 'suspension travel',
  bumpAbsorption: 'bump soaking',
  landingSupport: 'landing support',
  gripHardpack: 'grip on hard dirt',
  gripLoam: 'grip on soft soil',
  gripSand: 'grip on sand',
  gripMud: 'grip in mud',
  gripConcrete: 'grip on concrete',
  brakePower: 'braking power',
  wheelInertia: 'wheel weight',
  stability: 'stability',
};

export interface Effect {
  /** For example "+15% pulling power". */
  text: string;
  /** `feel` means neither better nor worse. */
  verdict: 'better' | 'worse' | 'feel';
}

export function effects(item: Item): Effect[] {
  if (item.type !== 'part') return [];
  const out = (Object.entries(item.effects) as [Stat, number][]).map(([stat, value]): Effect => {
    const percent = Math.round((value - 1) * 100);
    const good = STATS[stat];
    const up = percent > 0;
    return {
      text: `${up ? '+' : '−'}${Math.abs(percent)}% ${STAT_NAMES[stat]}`,
      verdict: good === null ? 'feel' : up === (good === 'higher') ? 'better' : 'worse',
    };
  });
  const order = { better: 0, worse: 1, feel: 2 };
  return out.sort((a, b) => order[a.verdict] - order[b.verdict]);
}

export const RARITY_NAMES = { common: 'Common', rare: 'Rare', epic: 'Epic' } as const;

const SLOT_NAMES: Record<string, string> = { ecu: 'ECU', forks: 'Fork', tyres: 'Tire' };
export const slotName = (slot: string): string => SLOT_NAMES[slot] ?? slot[0]!.toUpperCase() + slot.slice(1);

/** Type and slot, for example "Part · Exhaust slot, gas bikes". */
export function kind(item: Item): string {
  if (item.type === 'bike') return `Bike · ${item.powertrain === 'gas' ? 'Gas' : 'Electric'}`;
  if (item.type === 'cosmetic') {
    const what = item.id.startsWith('gear-') ? 'Riding gear' : item.id.startsWith('plate-') ? 'Number plate' : 'Paint job';
    return `Cosmetic · ${what}`;
  }
  const slot = slotName(item.slot);
  const fits = item.powertrain ? `${item.powertrain} bikes` : 'any bike';
  return `Part · ${slot} slot, ${fits}`;
}

export const BANK_NAMES: Record<BankReason, string> = {
  combo: 'Combo banked',
  objective: 'Objective done',
  finish: 'Finished the run',
  speed: 'Speed bonus',
  'no-crash': 'No-crash bonus',
};

export function landingWord(quality: number): string {
  if (quality >= 1.375) return 'Perfect';
  if (quality >= 1.1) return 'Clean';
  if (quality >= 0.8) return 'Rough';
  return 'Barely saved';
}

export const number = (n: number) => n.toLocaleString('en-GB');
