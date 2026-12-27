import { describe, expect, test } from 'vitest';
import { ITEM_BY_ID, ITEMS, MILESTONES, parseItems, STARTER_ITEMS } from '../src/progression/catalog.ts';
import { levelForRep, MAX_LEVEL, repForLevel } from '../src/progression/levels.ts';
import { awardRep, claimReward, newProfile, nextReward, rewardsWaiting, type Profile } from '../src/progression/profile.ts';

function random(seed: number) {
  let a = seed + 1;
  return () => (a = (a * 48271) % 2147483647) / 2147483647;
}
const FULL = repForLevel(MAX_LEVEL);

describe('levels', () => {
  test('match the plan: 350 x (L - 1)^2.3', () => {
    expect([1, 2, 5, 10, 20, 30].map(repForLevel)).toEqual([0, 350, 8490, 54810, 305630, 808320]);
  });
  test('a level starts exactly at its boundary', () => {
    for (let l = 2; l <= MAX_LEVEL; l++) {
      expect(levelForRep(repForLevel(l) - 1)).toBe(l - 1);
      expect(levelForRep(repForLevel(l))).toBe(l);
    }
    expect(levelForRep(0)).toBe(1);
    expect(levelForRep(Number.MAX_SAFE_INTEGER)).toBe(MAX_LEVEL);
  });
});

describe('rewards', () => {
  test('random careers: three usable, new, level-appropriate choices every time; milestones where the plan puts them', () => {
    for (let seed = 0; seed < 300; seed++) {
      const rnd = random(seed);
      let p = awardRep(newProfile(Math.floor(rnd() * 2 ** 32)), FULL);
      const milestones: Record<number, string> = {};
      for (let r = nextReward(p); r; r = nextReward(p)) {
        expect(r.level).toBe(p.claimedLevel + 1);
        if (r.kind === 'milestone') {
          milestones[r.level] = r.item.id;
          p = claimReward(p);
          continue;
        }
        expect(new Set(r.choices.map((c) => c.id)).size).toBe(3);
        const kinds = p.owned.map((id) => ITEM_BY_ID.get(id)!).flatMap((i) => (i.type === 'bike' ? [i.powertrain] : []));
        for (const c of r.choices) {
          expect(p.owned).not.toContain(c.id);
          expect(c.type).not.toBe('bike');
          expect(c.minLevel).toBeLessThanOrEqual(r.level);
          if (c.type === 'part' && c.powertrain) expect(kinds).toContain(c.powertrain);
        }
        p = claimReward(p, r.choices[Math.floor(rnd() * 3)]!.id);
      }
      expect(milestones).toEqual({
        5: 'bike-electric-mx', 10: 'bike-gas-250', 18: 'bike-electric-pro', 25: 'bike-gas-450', 30: 'livery-gold',
      });
      expect(new Set(p.owned).size).toBe(p.owned.length);
      expect(p.owned).toHaveLength(MAX_LEVEL - 1 + STARTER_ITEMS.length);
    }
  });

  test('an offer cannot be re-rolled by reloading, waiting or earning more', () => {
    for (let seed = 0; seed < 100; seed++) {
      const p = awardRep(newProfile(seed), 500);
      const offer = nextReward(p);
      expect(nextReward(JSON.parse(JSON.stringify(p)) as Profile)).toEqual(offer);
      expect(nextReward(awardRep(p, 100_000))).toEqual(offer);
    }
  });

  test('a reward cannot be taken twice, early, or from outside the offer', () => {
    const p = awardRep(newProfile(7), 500);
    const r = nextReward(p);
    if (r?.kind !== 'pick') throw new Error('expected a pick');
    const id = r.choices[0]!.id;
    const after = claimReward(p, id);
    expect(after.owned).toEqual([...STARTER_ITEMS, id]);
    expect(rewardsWaiting(after)).toBe(0);
    expect(() => claimReward(after, id)).toThrow();
    expect(() => claimReward(awardRep(after, 5000), id)).toThrow(); // a double click on a stale card
    expect(() => claimReward(p, 'livery-gold')).toThrow();
    expect(() => claimReward(p)).toThrow();
    expect(() => claimReward(newProfile(7), id)).toThrow();
    expect(p.owned).toEqual(STARTER_ITEMS); // inputs are not changed
  });

  test('an empty pool still lets the player move on', () => {
    const p: Profile = { ...awardRep(newProfile(1), 500), owned: ITEMS.map((i) => i.id) };
    expect(nextReward(p)).toEqual({ level: 2, kind: 'pick', choices: [] });
    expect(claimReward(p).claimedLevel).toBe(2);
  });

  test('offers follow the rarity weights: 6, 3, 1', () => {
    // At level 29 with a bike of each kind, compare how often each rarity is the first choice.
    const count = { common: 0, rare: 0, epic: 0 };
    const owned = [...STARTER_ITEMS, 'bike-electric-mx'];
    for (let seed = 0; seed < 20_000; seed++) {
      const r = nextReward({ seed, rep: FULL, claimedLevel: 28, owned });
      if (r?.kind === 'pick') count[r.choices[0]!.rarity]++;
    }
    const reserved = new Set([...MILESTONES.values(), ...STARTER_ITEMS]);
    const inPool = (rarity: string) => ITEMS.filter((i) => i.rarity === rarity && !reserved.has(i.id)).length;
    const per = (r: 'common' | 'rare' | 'epic') => count[r] / inPool(r);
    expect(per('common') / per('epic')).toBeGreaterThan(5);
    expect(per('common') / per('epic')).toBeLessThan(7);
    expect(per('rare') / per('epic')).toBeGreaterThan(2.5);
    expect(per('rare') / per('epic')).toBeLessThan(3.5);
  });

  test('bad rep awards are refused and rep cannot overflow', () => {
    for (const bad of [NaN, Infinity, -1, 0.5]) expect(() => awardRep(newProfile(1), bad)).toThrow();
    const rich = awardRep(awardRep(newProfile(1), Number.MAX_SAFE_INTEGER), 1000);
    expect(rich.rep).toBe(Number.MAX_SAFE_INTEGER);
  });
});

test('bad item data is refused', () => {
  const part = {
    id: 'x', type: 'part', name: 'X', blurb: '', rarity: 'common', minLevel: 1, slot: 'forks', effects: { springRate: 1.1 },
  };
  expect(parseItems([part])).toHaveLength(1);
  for (const bad of [
    { id: '' }, { rarity: 'legendary' }, { minLevel: 0 }, { minLevel: 1.5 }, { slot: 'horn' }, { powertrain: 'steam' },
    { effects: {} }, { effects: { toString: 1 } }, { effects: { mass: 1.3 } }, { effects: { mass: '1' } },
    { effects: { brakePower: 1.1 } }, { type: 'boat' }, { type: 'bike' },
  ]) expect(() => parseItems([{ ...part, ...bad }]), JSON.stringify(bad)).toThrow();
  expect(() => parseItems([part, part])).toThrow();
  expect(() => parseItems({})).toThrow();
});
