import scoring from '../../data/scoring.json';
import type { BikeItem, CosmeticItem } from '../contracts/items.ts';
import type { Upgrade } from '../contracts/upgrades.ts';
import { ITEM_BY_ID, ITEMS, MASTERY_LOOKS, MILESTONES, STARTER_ITEMS } from './catalog.ts';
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
  /** Bikes, looks, upgrades, challenges done, and how far levels still bring upgrades. */
  readonly owned: readonly string[];
  /** The bike being ridden, which upgrades from before are offered for. By default the first one. */
  readonly bike?: string;
}

export type Reward = {
  level: number;
  /** On its own, or along with a pick. */
  look: CosmeticItem | null;
} & ({ kind: 'bike'; bike: BikeItem } | { kind: 'look'; look: CosmeticItem } | { kind: 'pick'; choices: Upgrade[] });

const PICKS = 'picks/';
/**
 * Levels once brought upgrades; now tracks do. Those reached before that and not yet claimed still do: this
 * says up to which level. Kept among what is owned, as an older version of the game hands on every id there.
 */
export const picksTo = (level: number): string => `${PICKS}${level}`;
const picksEnd = (owned: readonly string[]): number =>
  Math.max(0, ...owned.filter((id) => id.startsWith(PICKS)).map((id) => Number(id.slice(PICKS.length)) || 0));
export const knowsPicks = (owned: readonly string[]): boolean => owned.some((id) => id.startsWith(PICKS));

export const newProfile = (seed: number): Profile => ({
  seed: seed >>> 0, rep: 0, claimedLevel: 1, owned: [...STARTER_ITEMS],
});

export function awardRep(p: Profile, rep: number): Profile {
  if (!Number.isSafeInteger(rep) || rep < 0) throw new Error(`bad rep award: ${rep}`);
  return { ...p, rep: Math.min(Number.MAX_SAFE_INTEGER, p.rep + rep) };
}

/** The oldest reward not yet taken, or null when there is none. Levels that bring nothing are passed over. */
export function nextReward(p: Profile): Reward | null {
  const reached = levelForRep(p.rep);
  for (let level = p.claimedLevel + 1; level <= reached; level++) {
    const reward = rewardAt(p, level);
    if (reward) return reward;
  }
  return null;
}

function rewardAt(p: Profile, level: number): Reward | null {
  const fixed = ITEM_BY_ID.get(MILESTONES.get(level) ?? '');
  if (fixed?.type === 'bike') return { level, look: null, kind: 'bike', bike: fixed };
  const random = mulberry32(p.seed ^ Math.imul(level, 0x9e3779b1));
  const choices = level <= picksEnd(p.owned) ? drawUpgrades(p, random) : [];
  const look = fixed ?? (level % scoring.lookEvery === 0 ? drawLook(p.owned, level, random) : null);
  if (choices.length > 0) return { level, look, kind: 'pick', choices };
  return look && { level, look, kind: 'look' };
}

export function rewardsWaiting(p: Profile): number {
  let count = 0;
  for (let r = nextReward(p); r; r = nextReward(p)) {
    p = claimReward(p, r.kind === 'pick' ? r.choices[0]!.id : undefined);
    count++;
  }
  return count;
}

/** Takes the next reward. For a pick, `id` must be one of the choices; otherwise it may be left out. */
export function claimReward(p: Profile, id?: string): Profile {
  const reward = nextReward(p);
  if (!reward) throw new Error('no reward to claim');
  const offered = reward.kind === 'pick' ? reward.choices : [reward.kind === 'bike' ? reward.bike : reward.look];
  const taken = id === undefined && reward.kind !== 'pick' ? offered[0] : offered.find((o) => o.id === id);
  if (!taken) throw new Error(`"${id}" was not offered`);
  return { ...p, claimedLevel: reward.level, owned: [...new Set([...p.owned, ...(reward.look ? [reward.look.id] : []), taken.id])] };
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
  const reserved = [...MILESTONES.values(), ...MASTERY_LOOKS];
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
