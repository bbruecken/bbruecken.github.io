import { describe, expect, test } from 'vitest';
import { ITEM_BY_ID, ITEMS, MASTERY_LOOKS, parseItems, STARTER_ITEMS } from '../src/progression/catalog.ts';
import { levelForRep, MAX_LEVEL, repForLevel } from '../src/progression/levels.ts';
import { nextStages, parsePaths, PATHS, UPGRADES } from '../src/progression/upgrades.ts';
import { awardRep, claimReward, newProfile, nextReward, picksTo, rewardsWaiting, type Profile, type Reward } from '../src/progression/profile.ts';

function random(seed: number) {
  let a = seed + 1;
  return () => (a = (a * 48271) % 2147483647) / 2147483647;
}
const FULL = repForLevel(MAX_LEVEL);

describe('levels', () => {
  test('match the plan: 350 x (L - 1)^2.3 up to level 6, then 80 more for each than for the last', () => {
    expect([1, 2, 5, 6, 18, 60, 110].map(repForLevel)).toEqual([0, 350, 8490, 14180, 88700, 440240, 1042740]);
    for (let l = 2; l < MAX_LEVEL; l++) expect(repForLevel(l + 1) - repForLevel(l)).toBeGreaterThan(repForLevel(l) - repForLevel(l - 1));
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
  /** Everything but what is earned by doing all of a track or a bike. */
  const byLevels = ITEMS.map((i) => i.id).filter((id) => !MASTERY_LOOKS.includes(id));
  /** All levels reached before tracks gave upgrades and none claimed yet; `ride` says which bike is ridden at each. */
  function career(seed: number, ride: (owned: readonly string[], level: number) => string, each: (p: Profile, r: Reward) => void = () => {}) {
    const rnd = random(seed);
    const fresh = newProfile(Math.floor(rnd() * 2 ** 32));
    let p = awardRep({ ...fresh, owned: [...fresh.owned, picksTo(MAX_LEVEL)] }, FULL);
    const bikes: Record<number, string> = {};
    for (;;) {
      p = { ...p, bike: ride(p.owned, p.claimedLevel) };
      const r = nextReward(p);
      if (!r) return { p, bikes };
      each(p, r);
      if (r.kind === 'bike') bikes[r.level] = r.bike.id;
      p = claimReward(p, r.kind === 'pick' ? r.choices[Math.floor(rnd() * r.choices.length)]?.id : undefined);
    }
  }
  const owns = (owned: readonly string[]) => owned.filter((id) => PATHS.has(id));

  test('picks from before, through all levels: next stages only, for bikes owned, the one ridden first; bikes where the plan puts them; in the end everything', () => {
    const newest = (owned: readonly string[]) => owns(owned).at(-1)!;
    const first = () => 'bike-gas-125';
    const mixed = (owned: readonly string[], level: number) => owns(owned)[level % owns(owned).length]!;
    for (const ride of [newest, first, mixed])
      for (let seed = 0; seed < 60; seed++) {
        const { p, bikes } = career(seed, ride, (now, r) => {
          expect(r.level).toBe(now.claimedLevel + 1);
          if (r.look) expect(now.owned).not.toContain(r.look.id);
          if (r.kind !== 'pick') return;
          const own = nextStages(now.owned, now.bike!), left = owns(now.owned).flatMap((id) => nextStages(now.owned, id));
          expect(r.choices).toHaveLength(Math.min(3, left.length));
          expect(new Set(r.choices).size).toBe(r.choices.length);
          for (const c of r.choices) expect(left).toContain(c);
          expect(r.choices.filter((c) => c.bike === now.bike)).toHaveLength(Math.min(3, own.length));
        });
        expect(bikes).toEqual({ 18: 'bike-electric-mx', 37: 'bike-gas-250', 60: 'bike-gas-450', 86: 'bike-electric-pro' });
        expect(new Set(p.owned).size).toBe(p.owned.length);
        expect(UPGRADES.size).toBe(180);
        // There are more upgrades than levels brought picks: the tracks give the rest.
        for (const id of byLevels) expect(p.owned, id).toContain(id);
      }
  });

  test('with picks from before a bike is well on its way when the next one comes', () => {
    const left: number[] = [];
    career(3, (owned) => owns(owned).at(-1)!, ({ owned }, r) => {
      if (r.kind === 'bike') left.push(36 - owned.filter((id) => id.startsWith(`${owns(owned).at(-1)}/`)).length);
    });
    expect(left).toHaveLength(4);
    for (const n of left) expect(n).toBeLessThanOrEqual(20);
  });

  test('levels bring bikes and looks, never upgrades, and those with nothing are passed over', () => {
    for (let seed = 0; seed < 60; seed++) {
      let p = awardRep(newProfile(seed), FULL), seen = 0;
      const waiting = rewardsWaiting(p), bikes: Record<number, string> = {};
      for (let r = nextReward(p); r; r = nextReward(p), seen++) {
        expect(r.kind).not.toBe('pick');
        if (r.kind === 'bike') bikes[r.level] = r.bike.id;
        else expect(p.owned).not.toContain(r.look!.id);
        p = claimReward(p);
        expect(p.claimedLevel).toBe(r.level);
      }
      expect(seen).toBe(waiting);
      expect(bikes).toEqual({ 18: 'bike-electric-mx', 37: 'bike-gas-250', 60: 'bike-gas-450', 86: 'bike-electric-pro' });
      expect(p.owned.toSorted()).toEqual(byLevels.toSorted());
    }
  });

  test('levels reached before the change still bring their pick, later ones do not', () => {
    const p = { ...awardRep(newProfile(5), repForLevel(8)), owned: [...STARTER_ITEMS, picksTo(4)] };
    const kinds: string[] = [];
    for (let now: Profile = p, r = nextReward(now); r; r = nextReward(now)) {
      kinds.push(`${r.level} ${r.kind}`);
      now = claimReward(now, r.kind === 'pick' ? r.choices[0]!.id : undefined);
    }
    expect(kinds).toEqual(['2 pick', '3 pick', '4 pick', '5 look', '6 look', '7 look', '8 look']);
    expect(rewardsWaiting(p)).toBe(7);
  });

  /** One level reached with its pick from before. */
  const before = (seed: number): Profile => ({ ...awardRep(newProfile(seed), 500), owned: [...STARTER_ITEMS, picksTo(2)] });

  test('an offer cannot be re-rolled by reloading, waiting or earning more', () => {
    for (let seed = 0; seed < 100; seed++) {
      const p = before(seed);
      const offer = nextReward(p);
      expect(nextReward(JSON.parse(JSON.stringify(p)) as Profile)).toEqual(offer);
      expect(nextReward(awardRep(p, 100_000))).toEqual(offer);
    }
  });

  test('a reward cannot be taken twice, early, or from outside the offer', () => {
    const p = before(7);
    const r = nextReward(p);
    if (r?.kind !== 'pick') throw new Error('expected a pick');
    const id = r.choices[0]!.id;
    const after = claimReward(p, id);
    expect(after.owned).toEqual([...STARTER_ITEMS, picksTo(2), ...(r.look ? [r.look.id] : []), id]);
    expect(rewardsWaiting(after)).toBe(0);
    expect(() => claimReward(after, id)).toThrow();
    expect(() => claimReward(awardRep(after, 5000), id)).toThrow(); // a double click on a stale card
    expect(() => claimReward(p, 'bike-gas-125/engine/3')).toThrow();
    expect(() => claimReward(p)).toThrow();
    expect(() => claimReward(newProfile(7), id)).toThrow();
    expect(p.owned).toEqual([...STARTER_ITEMS, picksTo(2)]); // inputs are not changed
  });

  test('with every upgrade taken a pick from before is a look, and with everything taken nothing waits', () => {
    const at = before(1), all = [...at.owned, ...UPGRADES.keys()];
    const r = nextReward({ ...at, owned: all });
    expect(r).toMatchObject({ level: 2, kind: 'look', look: { type: 'cosmetic' } });
    expect(claimReward({ ...at, owned: all }).owned).toContain(r!.look!.id);
    const p: Profile = { ...at, owned: [...all, ...ITEM_BY_ID.keys()] };
    expect(nextReward(p)).toBeNull();
    expect(rewardsWaiting(p)).toBe(0);
  });

  test('another bike brings other offers, a bike not owned those of the first', () => {
    const p = { ...before(4), owned: [...before(4).owned, 'bike-electric-mx'] };
    const bikes = (bike?: string) => {
      const r = nextReward({ ...p, bike })!;
      return r.kind === 'pick' ? new Set(r.choices.map((c) => c.bike)) : null;
    };
    expect([bikes(), bikes('bike-electric-mx')]).toEqual([new Set(['bike-gas-125']), new Set(['bike-electric-mx'])]);
    expect(bikes('bike-gas-450')).not.toContain('bike-gas-450');
  });

  test('bad rep awards are refused and rep cannot overflow', () => {
    for (const bad of [NaN, Infinity, -1, 0.5]) expect(() => awardRep(newProfile(1), bad)).toThrow();
    const rich = awardRep(awardRep(newProfile(1), Number.MAX_SAFE_INTEGER), 1000);
    expect(rich.rep).toBe(Number.MAX_SAFE_INTEGER);
  });
});

test('bad item data is refused', () => {
  const item = { id: 'gear-x', type: 'cosmetic', name: 'X', blurb: '', rarity: 'common', minLevel: 1 };
  expect(parseItems([item])).toHaveLength(1);
  for (const bad of [{ id: '' }, { id: 'horn-x' }, { rarity: 'legendary' }, { minLevel: 0 }, { minLevel: 1.5 }, { type: 'boat' }, { type: 'bike' }])
    expect(() => parseItems([{ ...item, ...bad }]), JSON.stringify(bad)).toThrow();
  expect(() => parseItems([item, item])).toThrow();
  expect(() => parseItems({})).toThrow();
});

test('bad upgrade data is refused: too few stages, nothing gained, or anything worse', () => {
  const data = (effects: Record<string, number>, stages = ['A', 'B', 'C']) => ({
    paths: [{ id: 'brakes', name: 'Brakes', blurb: '', stages }],
    bikes: Object.fromEntries([...PATHS.keys()].map((id) => [id, { brakes: effects }])),
  });
  expect(parsePaths(data({ brakes: 1.2 })).size).toBe(5);
  const BAD: Record<string, number>[] = [
    {}, { brakes: 1 }, { brakes: 0.9 }, { mass: 1.1 }, { brakes: 1.2, mass: 1.1 }, { springs: 1.1 }, { horn: 1.1 }, { brakes: 2 }];
  for (const bad of BAD) expect(() => parsePaths(data(bad)), JSON.stringify(bad)).toThrow();
  expect(() => parsePaths(data({ brakes: 1.2 }, ['A', 'B']))).toThrow(/stages/);
  expect(() => parsePaths({ ...data({ brakes: 1.2 }), bikes: {} })).toThrow(/none for/);
});
