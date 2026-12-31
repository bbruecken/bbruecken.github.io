import { describe, expect, test } from 'vitest';
import raw from '../data/challenges.json';
import { BIKES_IN_ORDER, rideOf } from '../src/garage/choice.ts';
import { MAPS } from '../src/maps/index.ts';
import { MASTERY } from '../src/progression/catalog.ts';
import { joinCareers, newCareer, profileOf, readCareer, writeCareer, type Career } from '../src/progression/career.ts';
import { CareerStore } from '../src/progression/career-store.ts';
import { CHALLENGES, isDone, mapOf, mastered, parseChallenges, pathOf, TRACKS, win, type Feat } from '../src/progression/challenges.ts';
import { TOUR } from '../src/progression/tour.ts';
import { repForLevel } from '../src/progression/levels.ts';
import { nextReward, rewardsWaiting } from '../src/progression/profile.ts';
import { complete, PATHS, stageOwned } from '../src/progression/upgrades.ts';
import { challengeText, earnedAt, wonText } from '../src/ride/challenges-view.ts';
import { RideScript } from '../src/tricks/script.ts';
import { RunScorer } from '../src/tricks/scorer.ts';

const BIKE = 'bike-gas-125';
const track = (map: string) => TRACKS.get(map)!;
const easy = (map: string, bike = BIKE): Feat => ({ time: track(map).times[bike]![0] - 0.01 });
const fast = (map: string, bike = BIKE): Feat => ({ time: track(map).times[bike]![1] - 0.01 });
const trick = (map: string, share = 1): Feat => ({ tricks: new Map([[track(map).trick.id, track(map).trick.least * share]]) });
const doing = (c: Career, bike: string, map: string, ...feats: Feat[]): Career =>
  feats.reduce((now, f) => ({ ...now, owned: [...now.owned, ...(win(now.owned, bike, map, f)?.ids ?? [])] }), c);

describe('the data', () => {
  test('every path of every bike is earned on one track, and every track here has challenges', () => {
    for (const bike of BIKES_IN_ORDER) {
      expect([...TRACKS.keys()].map((map) => pathOf(map, bike)!.id).toSorted()).toEqual(PATHS.get(bike)!.map((p) => p.id).toSorted());
      for (const { id } of PATHS.get(bike)!) expect(pathOf(mapOf(id)!, bike)!.id).toBe(id);
    }
    // Missouri has no upgrade path; its goals live in the Grand Tour.
    expect(MAPS.filter((m) => !TRACKS.has(m.id)).map((m) => m.id)).toEqual(['missouri', 'razorback']);
    for (const step of TOUR) for (const id of ['missouri', 'razorback']) expect(step.goals.has(id), step.id).toBe(true);
    // fun-fair shares backflip with dust-bowl.
    expect(new Set([...TRACKS.values()].map((t) => t.trick.id)).size).toBe(TRACKS.size - 1);
  });

  test('bad data is refused; a map this build lacks is not', () => {
    const good = raw['city'], bikes = Object.keys(good.times);
    expect(parseChallenges({ 'no-such-map': good }).size).toBe(1);
    const times = (t: unknown) => ({ ...good, times: Object.fromEntries(bikes.map((b) => [b, t])) });
    for (const bad of [{}, { ...good, paths: ['engine'] }, { ...good, paths: ['wings'] }, { ...good, paths: ['tires', 'brakes'] }, { ...good, trick: { id: 'moonwalk', least: 1 } },
      { ...good, trick: { id: 'wheelie', least: 0 } }, { ...good, trick: { id: 'wheelie', least: 99 } }, times([60, 60]), times([60, 70]), times([60]), { ...good, times: { ...good.times, 'bike-x': [2, 1] } }, { ...good, times: {} }])
      expect(() => parseChallenges({ city: bad }), JSON.stringify(bad)).toThrow();
    expect(() => parseChallenges({ city: good, snowline: good })).toThrow(/another/);
  });
});

describe('doing challenges', () => {
  test('in any order each brings the next stage of the path, once, and only for the bike ridden', () => {
    for (const order of [[easy, trick, fast], [trick, easy, fast], [easy, fast, trick], [trick, fast], [fast, trick]]) {
      const names: string[] = [];
      let c = newCareer(1);
      for (const f of order) {
        const won = win(c.owned, BIKE, 'snowline', f('snowline'))!;
        names.push(...won.stages.map((s) => s.name));
        c = doing(c, BIKE, 'snowline', f('snowline'));
        expect(won.stage).toBe(names.length);
        // A fast lap is one under the relaxed time too.
        if (f === fast) expect(isDone(c.owned, BIKE, 'snowline', 'easy')).toBe(true);
        expect(win(c.owned, BIKE, 'snowline', f('snowline'))).toBeNull();
      }
      expect(names).toEqual(['Race pads', 'Big rotors', 'Factory calipers']);
      expect(rideOf(c)).toEqual({ bike: BIKE, parts: { brakes: 3 } });
      for (const which of CHALLENGES) expect([isDone(c.owned, BIKE, 'snowline', which), isDone(c.owned, 'bike-gas-250', 'snowline', which)]).toEqual([true, false]);
    }
  });

  test('too slow, too little, another trick or a map without challenges earn nothing', () => {
    const [slow] = track('city').times[BIKE]!;
    for (const f of [{ time: slow }, trick('city', 0.9), trick('snowline')]) expect(win([], BIKE, 'city', f)).toBeNull();
    expect(win([], BIKE, 'nowhere', { time: 1 })).toBeNull();
  });

  test('stages owned from levels stay, and every challenge still adds one until the path is complete', () => {
    const c = { ...newCareer(1), owned: [...newCareer(1).owned, `${BIKE}/brakes/1`] };
    expect(win(c.owned, BIKE, 'snowline', easy('snowline'))).toMatchObject({ stage: 2, stages: [{ name: 'Big rotors' }] });
    const done = doing(c, BIKE, 'snowline', easy('snowline'), trick('snowline'));
    expect(stageOwned(done.owned, BIKE, 'brakes')).toBe(3);
    const last = win(done.owned, BIKE, 'snowline', fast('snowline'))!;
    expect(last).toMatchObject({ stage: 3, stages: [] });
    expect(wonText(last)).toMatch(/complete already/);
  });

  test('a whole bike comes from the tracks alone', () => {
    const c = [...TRACKS.keys()].reduce((now, map) => doing(now, 'bike-electric-mx', map, fast(map, 'bike-electric-mx'), trick(map)), newCareer(1));
    expect(rideOf({ ...c, owned: [...c.owned, 'bike-electric-mx'], garage: { ...c.garage, bikes: { ...c.garage.bikes, career: 'bike-electric-mx' } } }).parts).toEqual(complete('bike-electric-mx'));
  });
});

describe('in the career document', () => {
  test('two copies that did different challenges have both stages, in either order', () => {
    const base = newCareer(7), a = doing(base, BIKE, 'city', easy('city')), b = doing(base, BIKE, 'city', trick('city'));
    for (const both of [joinCareers(a, b), joinCareers(b, a), joinCareers(joinCareers(a, b), a)]) expect(stageOwned(both.owned, BIKE, 'chassis')).toBe(2);
  });

  test('it looks as it always did, so a page of the version before keeps all of it', () => {
    const c = doing({ ...newCareer(7), rep: { a: 5 } }, BIKE, 'city', easy('city')), text = JSON.parse(writeCareer(c)) as Record<string, unknown>;
    expect(Object.keys(text)).toEqual(['format', 'version', 'seed', 'rep', 'claimedLevel', 'owned', 'garage']);
    expect(text.version).toBe(1);
    const back = readCareer(writeCareer(c));
    expect(back).toEqual({ status: 'ok', career: { ...c, owned: c.owned.toSorted() } });
  });

  test('levels waiting in an older career still bring their picks, new ones do not; nothing owned is lost', () => {
    const old = JSON.stringify({ format: 'moto-career', version: 1, seed: 5, rep: { a: repForLevel(6) }, claimedLevel: 3, owned: [BIKE, `${BIKE}/engine/1`, `${BIKE}/tires/1`] });
    const read = (text: string) => { const r = readCareer(text); if (r.status !== 'ok') throw new Error(r.status); return r.career; };
    const c = read(old);
    expect(rideOf(c).parts).toEqual({ engine: 1, tires: 1 });
    expect(rewardsWaiting(profileOf(c))).toBe(3);
    // Ridden on and saved, the levels after that are of the new kind: 7 brings nothing, 8 a look.
    const later = read(writeCareer({ ...c, rep: { ...c.rep, b: repForLevel(8) - repForLevel(6) } }));
    expect(rewardsWaiting(profileOf(later))).toBe(5);
    expect(nextReward({ ...profileOf(later), claimedLevel: 6 })).toMatchObject({ level: 7, kind: 'look' });
    // A new career has none to pick, however often it is read.
    expect(nextReward(profileOf(read(writeCareer({ ...newCareer(1), rep: { a: repForLevel(4) } }))))!.kind).toBe('look');
  });

  test('the store notes a challenge once and says what it brought, also before the keeper has answered', async () => {
    let kept = writeCareer(doing(newCareer(3), BIKE, 'city', easy('city')));
    const keeper = { load: async () => kept, save: async (text: string) => { kept = text; return { saved: true as const }; }, setAside: async () => {} };
    const store = new CareerStore(keeper, { later: () => {} });
    expect(wonText(store.achieve(BIKE, 'city', trick('city'))!)).toBe('Unlocked: Titanium bolts (Frame 1 of 3)');
    await store.sync();
    expect(store.achieve(BIKE, 'city', trick('city'))).toBeNull();
    expect(stageOwned((JSON.parse(kept) as Career).owned, BIKE, 'chassis')).toBe(2);
  });
});

test('riders read what to do, where, and what it brought', () => {
  expect(challengeText('city', BIKE, 'trick')).toBe('Wheelie for 5 seconds');
  expect(challengeText('dust-bowl', BIKE, 'trick')).toBe('Land a backflip');
  expect(challengeText('snowline', BIKE, 'easy')).toMatch(/^Finish under \d:\d\d$/);
  const c = doing(newCareer(1), BIKE, 'city', fast('city'));
  expect(earnedAt(c.owned, 'chassis', BIKE)).toBe('Concrete City: wheelie for 5 seconds');
  expect(wonText(win(newCareer(1).owned, BIKE, 'city', fast('city'))!)).toBe('Unlocked: Titanium bolts and Light subframe (Frame 2 of 3)');
});

describe('a trick counts', () => {
  const kept = (script: RideScript, s = new RunScorer()) => script.steps.flatMap((x) => s.step(x)).flatMap((e) => (e.type === 'kept' ? [Object.fromEntries(e.tricks)] : []));
  test('once ridden away cleanly, with its largest amount, and not when it ends in a crash', () => {
    expect(kept(new RideScript().wheelie(3).ride(0.5).wheelie(5).ride(2))).toEqual([{ wheelie: expect.closeTo(5, 1) }]);
    expect(kept(new RideScript().wheelie(3).ride(0.5).jump(1, { crash: true }).ride(3))).toEqual([]);
    expect(kept(new RideScript().wheelie(3).ride(0.5).finish())).toEqual([{ wheelie: expect.closeTo(3, 1) }]);
  });
  test('also when done so often that it pays nothing', () => {
    const s = new RunScorer(new Map([['wheelie', 60]]));
    expect(kept(new RideScript().wheelie(5).ride(2), s)).toHaveLength(1);
    expect(s.banked).toBe(0);
  });
});

describe('looks for doing all of something', () => {
  const MAPS_ = [...TRACKS.keys()], done = (bike: string, map: string) => CHALLENGES.map((w) => `won/${bike}/${pathOf(map, bike)!.id}/${map}/${w}`);
  test('a track done with one bike gives its look once; parts of it with two bikes do not', () => {
    const [easy, trick, fast] = done('bike-gas-125', 'iowa') as [string, string, string];
    expect(mastered([easy, trick])).toEqual([]);
    expect(mastered([easy, trick, ...done('bike-gas-250', 'iowa').slice(2)])).toEqual([]);
    expect(mastered([easy, trick, fast])).toEqual(['gear-flannel']);
    expect(mastered([easy, trick, fast, 'gear-flannel'])).toEqual([]);
    const least = TRACKS.get('iowa')!.trick, won = win([easy, fast], 'bike-gas-125', 'iowa', { tricks: new Map([[least.id, least.least]]) })!;
    expect(won.looks).toEqual(['gear-flannel']);
    expect(won.ids).toContain('gear-flannel');
  });
  test('all tracks with one bike give its look, and every look for this can be had', () => {
    const all = MAPS_.flatMap((map) => done('bike-gas-450', map));
    expect(mastered(all).toSorted()).toEqual([...MASTERY.tracks.values(), 'fx-blue'].toSorted());
    expect([...MASTERY.tracks.keys()].toSorted()).toEqual(MAPS.map((m) => m.id).filter((id) => !['missouri', 'razorback'].includes(id)).toSorted());
    expect([...MASTERY.bikes.keys()].toSorted()).toEqual([...PATHS.keys()].toSorted());
  });
});
