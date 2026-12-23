import scoring from '../../data/scoring.json';
import type { Item } from '../contracts/items.ts';
import { ITEM_BY_ID, ITEMS, MILESTONES, STARTER_ITEMS } from './catalog.ts';
import { levelForRep } from './levels.ts';

/**
 * Everything saved about a player. Level is worked out from rep, and offers
 * from seed + level + owned items, so neither can disagree with the save and
 * reloading the page cannot re-roll an offer.
 */
export interface Profile {
  readonly seed: number;
  readonly rep: number;
  /** Rewards have been taken for every level up to this one. */
  readonly claimedLevel: number;
  readonly owned: readonly string[];
}

export type Reward =
  | { level: number; kind: 'milestone'; item: Item }
  | { level: number; kind: 'pick'; choices: Item[] };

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
  const milestone = MILESTONES.get(level);
  if (milestone !== undefined) return { level, kind: 'milestone', item: ITEM_BY_ID.get(milestone)! };
  return { level, kind: 'pick', choices: drawChoices(p, level) };
}

export function rewardsWaiting(p: Profile): number {
  return Math.max(0, levelForRep(p.rep) - p.claimedLevel);
}

/** Takes the next reward. For a pick, `itemId` must be one of the choices. */
export function claimReward(p: Profile, itemId?: string): Profile {
  const reward = nextReward(p);
  if (!reward) throw new Error('no reward to claim');
  let gained: string | undefined;
  if (reward.kind === 'milestone') gained = reward.item.id;
  else if (reward.choices.length > 0) {
    if (!reward.choices.some((c) => c.id === itemId)) throw new Error(`"${itemId}" was not offered`);
    gained = itemId;
  }
  const owned = gained === undefined || p.owned.includes(gained) ? p.owned : [...p.owned, gained];
  return { ...p, claimedLevel: reward.level, owned };
}

function drawChoices(p: Profile, level: number): Item[] {
  const owned = new Set(p.owned);
  const reserved = new Set([...MILESTONES.values(), ...STARTER_ITEMS]);
  const powertrains = new Set(
    p.owned.flatMap((id) => {
      const it = ITEM_BY_ID.get(id);
      return it?.type === 'bike' ? [it.powertrain] : [];
    }),
  );
  const pool = ITEMS.filter(
    (it) =>
      !owned.has(it.id) && !reserved.has(it.id) && it.minLevel <= level &&
      // Never offer a part for a kind of bike the player does not have.
      !(it.type === 'part' && it.powertrain && !powertrains.has(it.powertrain)),
  );
  const random = mulberry32(p.seed ^ Math.imul(level, 0x9e3779b1));
  const choices: Item[] = [];
  while (choices.length < 3 && pool.length > 0) {
    const weight = (it: Item) => scoring.rarityWeights[it.rarity];
    let roll = random() * pool.reduce((sum, it) => sum + weight(it), 0);
    let i = 0;
    while (i < pool.length - 1 && (roll -= weight(pool[i]!)) >= 0) i++;
    choices.push(...pool.splice(i, 1));
  }
  return choices;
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
