import scoring from '../../data/scoring.json';
import type { BikeItem, CosmeticItem } from '../contracts/items.ts';
import type { Upgrade } from '../contracts/upgrades.ts';
import { ITEM_BY_ID, ITEMS, MILESTONES, STARTER_ITEMS } from './catalog.ts';
import { levelForRep } from './levels.ts';
import { nextStages } from './upgrades.ts';

/**
 * Everything rewards depend on. Level is worked out from rep, and offers from
 * seed + level + owned items + bike, so neither can disagree with the save and
 * reloading the page cannot re-roll an offer.
 */
export interface Profile {
  readonly seed: number;
  readonly rep: number;
  /** Rewards have been taken for every level up to this one. */
  readonly claimedLevel: number;
  /** Bikes, looks and upgrades. */
  readonly owned: readonly string[];
  /** The bike being ridden, which upgrades are offered for. By default the first one. */
  readonly bike?: string;
}

export type Reward = {
  level: number;
  /** An extra that comes along now and then. */
  look: CosmeticItem | null;
} & ({ kind: 'bike'; bike: BikeItem } | { kind: 'pick'; choices: Upgrade[] });

export const newProfile = (seed: number): Profile => ({
  seed: seed >>> 0, rep: 0, claimedLevel: 1, owned: [...STARTER_ITEMS],
});

export function awardRep(p: Profile, rep: number): Profile {
  if (!Number.isSafeInteger(rep) || rep < 0) throw new Error(`bad rep award: ${rep}`);
  return { ...p, rep: Math.min(Number.MAX_SAFE_INTEGER, p.rep + rep) };
}

/** The oldest reward not yet taken, or null when there is none. */
export function nextReward(p: Profile): Reward | null {
  const level = p.claimedLevel + 1;
  if (level > levelForRep(p.rep)) return null;
  const fixed = ITEM_BY_ID.get(MILESTONES.get(level) ?? '');
  if (fixed?.type === 'bike') return { level, look: null, kind: 'bike', bike: fixed };
  const random = mulberry32(p.seed ^ Math.imul(level, 0x9e3779b1));
  const choices = drawUpgrades(p, random);
  const look = fixed ?? (level % scoring.lookEvery === 0 || choices.length === 0 ? drawLook(p.owned, level, random) : null);
  return { level, look, kind: 'pick', choices };
}

export function rewardsWaiting(p: Profile): number {
  return Math.max(0, levelForRep(p.rep) - p.claimedLevel);
}

/** Takes the next reward. For a pick, `id` must be one of the choices. */
export function claimReward(p: Profile, id?: string): Profile {
  const reward = nextReward(p);
  if (!reward) throw new Error('no reward to claim');
  const gained: string[] = reward.look ? [reward.look.id] : [];
  if (reward.kind === 'bike') gained.push(reward.bike.id);
  else if (reward.choices.length > 0) {
    if (id === undefined || !reward.choices.some((c) => c.id === id)) throw new Error(`"${id}" was not offered`);
    gained.push(id);
  }
  return { ...p, claimedLevel: reward.level, owned: [...new Set([...p.owned, ...gained])] };
}

/** Up to three next stages for the bike being ridden, filled up from the other bikes owned when it is nearly complete. */
function drawUpgrades({ owned, bike = STARTER_ITEMS[0]! }: Profile, random: () => number): Upgrade[] {
  const others = owned.filter((id) => id !== bike).flatMap((id) => nextStages(owned, id));
  const choices: Upgrade[] = [];
  for (const pool of [owned.includes(bike) ? nextStages(owned, bike) : [], others])
    while (choices.length < 3 && pool.length > 0) choices.push(...pool.splice(Math.floor(random() * pool.length), 1));
  return choices;
}

function drawLook(owned: readonly string[], level: number, random: () => number): CosmeticItem | null {
  const reserved = [...MILESTONES.values()];
  const pool = ITEMS.filter((i): i is CosmeticItem =>
    i.type === 'cosmetic' && !owned.includes(i.id) && !reserved.includes(i.id) && i.minLevel <= level);
  const weight = (i: CosmeticItem) => scoring.rarityWeights[i.rarity];
  let roll = random() * pool.reduce((sum, i) => sum + weight(i), 0);
  return pool.find((i) => (roll -= weight(i)) < 0) ?? pool[pool.length - 1] ?? null;
}

function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
