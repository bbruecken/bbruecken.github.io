import { expect, test } from 'vitest';
import { joinCareers, newCareer, profileOf, readCareer, repOf, writeCareer, type Career } from '../src/progression/career.ts';
import { CareerStore, type CareerOptions } from '../src/progression/career-store.ts';
import type { CareerKeeper } from '../src/progression/keeper.ts';
import { repForLevel } from '../src/progression/levels.ts';
import { nextReward } from '../src/progression/profile.ts';
import { ASIDE_KEY, browserKeeper, CAREER_KEY } from '../src/ride/browser-keeper.ts';

const settle = () => new Promise((done) => setTimeout(done, 2));
const memory = (data = new Map<string, string>()) => ({
  data, open: () => ({ getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }),
});
const keeper = (m: ReturnType<typeof memory>): CareerKeeper => ({ ...browserKeeper(m.open), watch: undefined } as CareerKeeper);
const start = (k: CareerKeeper, o: Partial<CareerOptions> = {}) => new CareerStore(k, { later: () => {}, ...o });
const kept = (m: ReturnType<typeof memory>): Career => {
  const read = readCareer(m.data.get(CAREER_KEY)!);
  if (read.status !== 'ok') throw new Error(read.status);
  return read.career;
};
/** A keeper that answers only when told to. */
function slow(m: ReturnType<typeof memory>) {
  const inner = keeper(m), queue: (() => void)[] = [];
  const wait = () => new Promise<void>((done) => queue.push(done));
  let down = false;
  const gate = async <T>(f: () => Promise<T>) => {
    await wait();
    if (down) throw new Error('not there');
    return f();
  };
  return {
    keeper: { load: () => gate(() => inner.load()), save: (t, w) => gate(() => inner.save(t, w)), setAside: (t) => inner.setAside(t) } as CareerKeeper,
    async answer(ok = true) {
      down = !ok;
      queue.shift()?.();
      await settle();
    },
  };
}

test('rep, items and the garage survive a reload', async () => {
  const m = memory(), a = start(keeper(m));
  a.award(repForLevel(2));
  await settle();
  const reward = nextReward(a.profile)!;
  const item = reward.kind === 'pick' ? reward.choices[1]! : reward.bike;
  expect(a.claim(2, item.id)).toBe(true);
  expect(a.claim(2, item.id)).toBe(false);
  a.choose({ ...a.career.garage, mode: 'open', bikes: { ...a.career.garage.bikes, open: 'bike-gas-450' }, parts: { 'bike-gas-450': { engine: 2, gearing: 'tall' } } });
  await settle();
  const b = start(keeper(m));
  await settle();
  expect(b.career).toEqual({ ...a.career, owned: a.career.owned.toSorted() });
  expect(b.profile).toMatchObject({ rep: repForLevel(2), claimedLevel: 2 });
  expect(b.profile.owned).toContain(item.id);
  expect(b.career.garage).toMatchObject({ mode: 'open', bikes: { open: 'bike-gas-450' } });
});

test('everyone starts in Career; for one who has played before their bike waits in the open garage', async () => {
  const a = start(keeper(memory())), b = start(keeper(memory()), { rode: 'bike-electric-pro' });
  expect(a.career.garage).toEqual({ rev: 0, mode: 'career', bikes: { career: 'bike-gas-125', open: 'bike-gas-125' }, parts: {}, looks: {} });
  expect(b.career.garage).toMatchObject({ mode: 'career', bikes: { career: 'bike-gas-125', open: 'bike-electric-pro' }, veteran: true });
  // With a career kept, that decides.
  const m = memory();
  start(keeper(m));
  await settle();
  const again = start(keeper(m), { rode: 'bike-gas-450' });
  await settle();
  expect(again.career.garage.bikes.open).toBe('bike-gas-125');
  expect(readCareer(writeCareer(b.career))).toMatchObject({ career: { ...b.career, owned: b.career.owned.toSorted() } });
});

test('rep earned before the keeper answers, or while it is away, is added once', async () => {
  const m = memory(), first = start(keeper(m));
  first.award(1000);
  await settle();
  const s = slow(m);
  const late = start(s.keeper);
  late.award(50);
  expect(late.status).toBe('loading');
  expect(late.claim(2, 'bike-gas-125/engine/1')).toBe(false);
  await s.answer();
  expect(late.status).toBe('kept');
  expect(late.profile.rep).toBe(1050);
  expect(late.career.seed).toBe(first.career.seed);
  late.award(5);
  await s.answer();
  await s.answer();
  expect(repOf(kept(m))).toBe(1055);

  // Away at the start: ridden on alone, then joined.
  let again = () => {};
  const t = slow(m), gone = start(t.keeper, { later: (f) => (again = f) });
  gone.award(30);
  await t.answer(false);
  expect(gone.status).toBe('offline');
  gone.award(7);
  await t.answer(false);
  expect(gone.profile.rep).toBe(37);
  again();
  await t.answer();
  await t.answer();
  expect(gone.profile.rep).toBe(1092);
  expect(repOf(kept(m))).toBe(1092);
  // A save that arrived although the answer got lost is not counted again.
  gone.award(8);
  const inner = keeper(m);
  await inner.save(writeCareer(gone.career), (await inner.load()));
  await t.answer(false);
  again();
  await t.answer();
  await t.answer();
  expect(repOf(kept(m))).toBe(1100);
});

test('two tabs, or two computers, add up, whichever saves first', async () => {
  const m = memory(), a = start(keeper(m));
  await settle();
  const b = start(keeper(m));
  await settle();
  a.award(100);
  b.award(20);
  b.award(3);
  a.award(7);
  await settle();
  expect(repOf(kept(m))).toBe(130);
  await a.refresh();
  await b.refresh();
  expect([a.profile.rep, b.profile.rep]).toEqual([130, 130]);
  expect(a.career).toEqual(b.career);
});

test('joining is the same in any order and any number of times', () => {
  const base = { ...newCareer(7), rep: { x: 100 } };
  const garage = (rev: number, mode: 'career' | 'open') => ({ ...base.garage, rev, mode });
  const a: Career = { ...base, rep: { x: 100, a: 40 }, claimedLevel: 3, owned: ['bike-gas-125', 'bike-gas-125/engine/1'], garage: garage(2, 'open') };
  const b: Career = { ...base, rep: { x: 90, b: 5 }, claimedLevel: 2, owned: ['bike-gas-125', 'bike-gas-125/tires/1'], garage: garage(2, 'career') };
  const ab = joinCareers(a, b), ba = joinCareers(b, a);
  expect(ab).toEqual(ba);
  expect(repOf(ab)).toBe(145);
  expect(joinCareers(ab, a)).toEqual(ab);
  expect(joinCareers(joinCareers(ab, b), ba)).toEqual(ab);
  expect(ab).toMatchObject({ claimedLevel: 3, owned: ['bike-gas-125', 'bike-gas-125/engine/1', 'bike-gas-125/tires/1'] });
  // Another career altogether: the kept one stays, and this visit's rep is added to it.
  const other = joinCareers(a, { ...newCareer(8), rep: { old: 900, me: 11 } }, 'me');
  expect(other.seed).toBe(7);
  expect(repOf(other)).toBe(151);
});

test('storage that is blocked, full, damaged or from a newer game', async () => {
  const blocked = start(browserKeeperQuiet(() => { throw new Error('blocked'); }));
  blocked.award(repForLevel(2));
  await settle();
  expect(blocked.status).toBe('offline');
  const r = nextReward(blocked.profile)!;
  expect(blocked.claim(2, r.kind === 'pick' ? r.choices[0]!.id : undefined)).toBe(true);

  for (const text of ['{"format":"moto-career","version":1,"seed":', '[]', '{}', '{"format":"moto-career","version":1,"seed":1,"rep":{"a":-4},"claimedLevel":1,"owned":[]}']) {
    const m = memory(new Map([[CAREER_KEY, text]])), s = start(keeper(m));
    s.award(9);
    await settle();
    expect(s.replaced).toBe(true);
    expect(m.data.get(ASIDE_KEY)).toBe(text);
    expect(repOf(kept(m))).toBe(9);
  }

  const newer = '{"format":"moto-career","version":2,"what":"ever"}';
  const m = memory(new Map([[CAREER_KEY, newer]])), s = start(keeper(m));
  await settle();
  s.award(9);
  await settle();
  expect(s.status).toBe('newer');
  expect(m.data.get(CAREER_KEY)).toBe(newer);
});
const browserKeeperQuiet = (open: Parameters<typeof browserKeeper>[0]): CareerKeeper => ({ ...browserKeeper(open), watch: undefined } as CareerKeeper);

test('garage choices that make no sense are dropped, the rest is kept', () => {
  const text = JSON.stringify({
    ...JSON.parse(writeCareer({ ...newCareer(3), rep: { a: 12 } })),
    garage: { rev: 4, mode: 'open', bikes: { career: 'bike-x', open: 'bike-gas-250' }, looks: { gear: 'gear-neon', paint: 7 },
      parts: { 'bike-gas-250': { engine: 2, tires: 9, brakes: '1', motor: 1, gearing: 'tall', tread: 'ice', nose: 'x' }, 'bike-y': {} } },
  });
  const read = readCareer(text);
  expect(read).toMatchObject({ status: 'ok', career: { garage: {
    rev: 4, mode: 'open', bikes: { career: 'bike-gas-125', open: 'bike-gas-250' }, parts: { 'bike-gas-250': { engine: 2 } }, looks: { gear: 'gear-neon' },
  } } });
  if (read.status === 'ok') {
    expect(Object.keys(read.career.garage.parts)).toEqual(['bike-gas-250']);
    expect(read.career.garage.parts['bike-gas-250']).toEqual({ engine: 2, tires: 3, gearing: 'tall' });
    expect(profileOf(read.career).rep).toBe(12);
  }
});

test('looks and the race number are kept; those of a version to come wait unworn', () => {
  const base = JSON.parse(writeCareer(newCareer(3))) as Record<string, unknown>;
  const read = (garage: unknown) => {
    const r = readCareer(JSON.stringify({ ...base, garage }));
    if (r.status !== 'ok') throw new Error(r.status);
    return r.career.garage;
  };
  const looks = { bars: 'bars-low', seat: 'seat-from-the-future', horn: 'horn-loud', grips: 'bike-gas-250', tires: 4 };
  const g = read({ rev: 1, looks, number: 412 });
  expect(g.looks).toEqual({ bars: 'bars-low', seat: 'seat-from-the-future', horn: 'horn-loud' });
  expect(g.number).toBe(412);
  for (const number of [0, 1000, 2.5, '7', null]) expect(read({ number }).number).toBeUndefined();
  // A career from before there was anything to customize: nothing lost, and the free looks are there.
  const old = readCareer('{"format":"moto-career","version":1,"seed":5,"rep":{"a":900},"claimedLevel":2,"owned":["bike-gas-125","gear-neon"],"garage":{"rev":3,"mode":"career","bikes":{"career":"bike-gas-125","open":"bike-gas-450"},"parts":{},"looks":{"gear":"gear-neon"}}}');
  if (old.status !== 'ok') throw new Error(old.status);
  expect(old.career).toMatchObject({ seed: 5, rep: { a: 900 }, claimedLevel: 2, garage: { rev: 3, looks: { gear: 'gear-neon' } } });
  expect(old.career.owned).toEqual(expect.arrayContaining(['gear-neon', 'bars-low', 'seat-stripe']));
});
