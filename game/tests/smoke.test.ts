import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { SimStep } from '../src/contracts/sim.ts';
import { awardRep, claimReward, newProfile, nextReward, picksTo } from '../src/progression/profile.ts';
import { ITEMS, MASTERY_LOOKS, MILESTONES } from '../src/progression/catalog.ts';
import { nextStages, PATHS, UPGRADES } from '../src/progression/upgrades.ts';
import { levelForRep, MAX_LEVEL, repForLevel } from '../src/progression/levels.ts';
import { RideScript } from '../src/tricks/script.ts';
import { RunScorer } from '../src/tricks/scorer.ts';

const play = (steps: readonly SimStep[]) => {
  const s = new RunScorer();
  return { events: steps.flatMap((x) => s.step(x)), scorer: s };
};

test('a perfect one-second backflip banks exactly the expected rep', () => {
  const { events } = play(new RideScript().ride(0.1).jump(1, { flips: 1 }).ride(2).steps);
  // (60 air + 250 flip) x 1.5 landing x 1.5 for two different tricks, in fives
  expect(events.filter((e) => e.type === 'banked')).toEqual([{ type: 'banked', rep: 700, reason: 'combo' }]);
});

test('a crash loses the pot but not banked rep', () => {
  const { events, scorer } = play(
    new RideScript().jump(1).ride(2).wheelie(2).ride(0.5).jump(1, { flips: 1, crash: true }).ride(3).steps,
  );
  expect(events.filter((e) => e.type === 'lost')).toEqual([{ type: 'lost', rep: 70 }]);
  expect(scorer.banked).toBe(90);
});

test('a whole career from before tracks gave upgrades can be claimed, with three choices while there are that many', () => {
  for (let seed = 0; seed < 200; seed++) {
    const fresh = newProfile(seed);
    let p = awardRep({ ...fresh, owned: [...fresh.owned, picksTo(MAX_LEVEL)] }, repForLevel(MAX_LEVEL));
    expect(levelForRep(p.rep)).toBe(MAX_LEVEL);
    for (let r = nextReward(p); r; r = nextReward(p)) {
      if (r.kind === 'pick') expect(new Set(r.choices).size, `seed ${seed} level ${r.level}`).toBe(Math.min(3, p.owned.filter((id) => PATHS.has(id)).flatMap((id) => nextStages(p.owned, id)).length));
      p = claimReward(p, r.kind === 'pick' ? r.choices[0]!.id : undefined);
    }
    expect(p.claimedLevel).toBe(MAX_LEVEL);
    const pickLevels = MAX_LEVEL - 1 - [...MILESTONES.values()].filter((id) => PATHS.has(id)).length;
    expect(p.owned.length).toBe(ITEMS.length - MASTERY_LOOKS.length + Math.min(UPGRADES.size, pickLevels) + 1);
  }
});

test('game logic never imports graphics', () => {
  for (const dir of ['contracts', 'tricks', 'progression', 'sim', 'garage']) {
    let files: string[] = [];
    try { files = readdirSync(`src/${dir}`, { recursive: true }) as string[]; } catch { continue; }
    for (const f of files.filter((x) => x.endsWith('.ts')))
      expect(readFileSync(`src/${dir}/${f}`, 'utf8'), f).not.toMatch(/from '(three|.*\/(render|ui|lab)\/)/);
  }
});
