import type { Item } from '../contracts/items.ts';
import type { Stat, Upgrade } from '../contracts/upgrades.ts';
import { gains, PATHS } from '../progression/upgrades.ts';
import type { BankReason } from '../tricks/scorer.ts';

export const STAT_NAMES: Record<Stat, string> = {
  pull: 'pull',
  topPower: 'power at speed',
  revLimit: 'revs',
  throttleResponse: 'throttle response',
  spinning: 'weight to spin up',
  clutchBite: 'clutch bite',
  recharge: 'recharge when slowing',
  charge: 'battery life',
  heat: 'heat',
  mass: 'bike weight',
  travel: 'suspension travel',
  landings: 'landing support',
  grip: 'grip',
  brakes: 'braking power',
  wheelInertia: 'wheel weight',
  springs: 'spring stiffness',
  damping: 'damping',
  gearing: 'acceleration',
  gripHardpack: 'grip on hard dirt',
  gripSand: 'grip on sand',
  gripMud: 'grip in mud',
  gripConcrete: 'grip on concrete',
  gripLoam: 'grip on soft dirt',
  gripGrass: 'grip on grass',
  frontBrake: 'front brake',
  rearBrake: 'rear brake',
  bottomOut: 'support on big landings',
  engineBraking: 'engine braking',
  stall: 'risk of stalling',
  gearSpread: 'space between gears',
  wheelbase: 'bike length',
  comHeight: 'ride height',
  comForward: 'weight on the front wheel',
  stability: 'steadiness',
  sharpDamping: 'firmness on sharp bumps',
  rolling: 'rolling drag',
  throttleCurve: 'smoothness on the throttle',
};

/** For example "5% more pull". */
export const change = (stat: Stat, percent: number): string => `${Math.abs(percent)}% ${percent > 0 ? 'more' : 'less'} ${STAT_NAMES[stat]}`;
/** What an upgrade adds to the stage before it. */
export const effects = (u: Upgrade): string[] => gains(u).map((g) => change(g.stat, g.percent));

export const RARITY_NAMES = { common: 'Common', rare: 'Rare', epic: 'Epic' } as const;

const LOOK_NAMES: Record<string, string> = {
  paint: 'Paint', livery: 'Paint', stickers: 'Stickers', plate: 'Number', bars: 'Handlebars', grips: 'Grips', guards: 'Hand guards', seat: 'Seat',
  tires: 'Tires', rims: 'Wheels', chain: 'Chain', pipe: 'Exhaust', gear: 'Riding gear',
  num: 'Number style', fender: 'Fenders', frame: 'Frame', cover: 'Engine covers', fork: 'Forks', helmet: 'Helmet', lens: 'Goggles', pants: 'Pants', boots: 'Boots',
  gloves: 'Gloves', wear: 'Finish', fx: 'Fire and light', passenger: 'On the back',
};
/** Of a look's slot, or the first word of its id. */
export const lookName = (what: string): string => LOOK_NAMES[what] ?? what;

/** For example "Upgrade · Engine, stage 2 of 3". */
export function kind(item: Item | Upgrade): string {
  if (item.type === 'bike') return `Bike · ${item.powertrain === 'gas' ? 'Gas' : 'Electric'}`;
  if (item.type === 'cosmetic') {
    return `Look · ${lookName(item.id.split('-')[0]!)}`;
  }
  const path = PATHS.get(item.bike)!.find((p) => p.id === item.path)!;
  return `Upgrade · ${path.name}, stage ${item.stage} of ${path.stages.length}`;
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

export const lapText = (t: number): string => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
export const number = (n: number) => n.toLocaleString('en-GB');
