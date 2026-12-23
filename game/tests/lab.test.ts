import { expect, test } from 'vitest';
import { ITEM_BY_ID } from '../src/progression/catalog.ts';
import { repForLevel } from '../src/progression/levels.ts';
import { newProfile, nextReward } from '../src/progression/profile.ts';
import { BACKUP_KEY, SAVE_KEY, serialize, type KeyValueStore } from '../src/progression/save.ts';
import { MOVES } from '../src/lab/moves.ts';
import { LabRun, MAX_CATCH_UP } from '../src/lab/run.ts';
import { ProfileStore } from '../src/lab/store.ts';
import { effects } from '../src/lab/text.ts';
import type { ScoreEvent } from '../src/tricks/scorer.ts';

const playFor = (run: LabRun, seconds: number) => {
  const events: ScoreEvent[] = [];
  let ticks = 0;
  for (let t = 0; t < seconds; t += 1 / 60)
    run.advance(1 / 60, (_step, scored) => { ticks++; events.push(...scored); });
  return { events, ticks };
};

const fakeStorage = (text: string | null = null) => {
  const data = new Map<string, string>(text === null ? [] : [[SAVE_KEY, text]]);
  const store: KeyValueStore = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
  return { data, store };
};
const open = (store: KeyValueStore) => new ProfileStore(() => store, () => 42);

test('a queued backflip banks by itself and a crash loses the pot', () => {
  const run = new LabRun();
  run.play('backflip', 0);
  expect(playFor(run, 5).events.filter((e) => e.type === 'banked')).toHaveLength(1);
  run.play('wheelie', 0);
  run.play('crash', 0);
  const { events } = playFor(run, 6);
  expect(events.some((e) => e.type === 'lost')).toBe(true);
  expect(events.some((e) => e.type === 'banked')).toBe(false);
});

test('every move does what its button says', () => {
  for (const move of MOVES) {
    const run = new LabRun();
    run.play(move.id, 0);
    const { events } = playFor(run, 16);
    const tricks = events.flatMap((e) => (e.type === 'trick' ? [e.id] : []));
    if (move.id === 'jump') expect(tricks).toEqual(['air-time']);
    else if (move.id === 'big-combo')
      expect(tricks).toEqual(expect.arrayContaining(['wheelie', 'backflip', 'no-hander', 'whip', 'spin-360', 'no-footer']));
    else if (move.id === 'objective') expect(events).toContainEqual(expect.objectContaining({ reason: 'objective' }));
    else if (move.id === 'finish') expect(run.scorer.finished).toBe(true);
    else if (move.id !== 'crash') expect(tricks, move.id).toContain(move.id);
  }
});

test('a long pause is capped and skips none of the queued move', () => {
  const run = new LabRun();
  run.play('backflip', 0);
  let ticks = 0;
  run.advance(60, () => ticks++);
  expect(ticks).toBe(Math.round(MAX_CATCH_UP * 240));
  expect(playFor(run, 5).events.map((e) => e.type)).toContain('banked');
});

test('nothing can be queued behind the finish', () => {
  const run = new LabRun();
  run.play('finish', 0);
  expect(run.play('wheelie', 0)).toBe(false);
  run.restart();
  expect(run.play('wheelie', 0)).toBe(true);
});

test('a save from a newer version is left alone', () => {
  const text = '{"version":99}';
  const { data, store } = fakeStorage(text);
  const profiles = open(store);
  profiles.award(1000);
  profiles.reset();
  expect(profiles.notices).toContain('newer');
  expect(data.get(SAVE_KEY)).toBe(text);
});

test('an unreadable save is set aside and replaced once', () => {
  const { data, store } = fakeStorage('not json');
  expect(open(store).notices).toEqual(['unreadable']);
  expect(data.get(BACKUP_KEY)).toBe('not json');
  expect(open(store).notices).toEqual([]);
});

test('storage that throws falls back to memory', () => {
  const profiles = new ProfileStore(() => { throw new Error('denied'); }, () => 1);
  profiles.award(500);
  expect(profiles.profile.rep).toBe(500);
  expect(profiles.notices).toEqual(['memory']);

  const denied = open({ getItem: () => { throw new Error('denied'); }, setItem: () => {} });
  denied.award(500);
  expect(denied.profile.rep).toBe(500);
  expect(denied.notices).toEqual(['memory']);

  const full = new ProfileStore(() => ({ getItem: () => null, setItem: () => { throw new Error('full'); } }), () => 1);
  full.award(500);
  expect(full.profile.rep).toBe(500);
  expect(full.notices).toEqual(['memory']);
});

test('another tab is never overwritten, and a reward is claimed only once', () => {
  const { data, store } = fakeStorage();
  const a = open(store);
  const b = open(store);
  a.award(repForLevel(3));
  b.award(10);
  expect(b.profile.rep).toBe(repForLevel(3) + 10);

  a.reload();
  const reward = nextReward(a.profile)!;
  const id = reward.kind === 'pick' ? reward.choices[0]!.id : reward.item.id;
  expect(b.claim(reward.level, id)).toBe(true);
  expect(a.claim(reward.level, id)).toBe(false);
  expect(a.profile.owned).toContain(id);
  expect(data.get(SAVE_KEY)).toBe(serialize(a.profile));
  expect(newProfile(42).seed).toBe(a.profile.seed);
});

test('effects say which way is better', () => {
  expect(effects(ITEM_BY_ID.get('battery-sprint')!)).toEqual([
    { text: '−6% bike weight', verdict: 'better' },
    { text: '−20% battery size', verdict: 'worse' },
  ]);
  expect(effects(ITEM_BY_ID.get('forks-plush')!).map((e) => e.verdict)).toEqual(['better', 'worse', 'feel']);
});

const repeats = (run: LabRun) =>
  playFor(run, 5).events.flatMap((e) => (e.type === 'trick' && e.id === 'backflip' ? [e.repeat] : []));

test('abandoning a run keeps repeat penalties and finishing clears them', () => {
  const run = new LabRun();
  run.play('backflip', 0);
  expect(repeats(run)).toEqual([1]);
  run.restart();
  run.play('backflip', 0);
  expect(repeats(run)).toEqual([0.7]);
  run.play('finish', 0);
  playFor(run, 2);
  run.restart();
  run.play('backflip', 0);
  expect(repeats(run)).toEqual([1]);
});

test('a save that turns out to be stale keeps both tabs\' rep', () => {
  const { data, store } = fakeStorage();
  const profiles = open(store);
  profiles.award(100);
  // The other tab writes after this one has read, before it writes.
  const theirs = serialize({ ...profiles.profile, rep: 5000 });
  let reads = 0;
  const get = store.getItem;
  store.getItem = (k) => {
    if (k === SAVE_KEY && ++reads === 2) data.set(SAVE_KEY, theirs);
    return get(k);
  };
  profiles.award(30);
  expect(profiles.profile.rep).toBe(5030);
  expect(JSON.parse(data.get(SAVE_KEY)!).rep).toBe(5030);
});

test('a newer save arriving mid-session stops saving', () => {
  const { data, store } = fakeStorage();
  const profiles = open(store);
  data.set(SAVE_KEY, '{"version":99}');
  profiles.award(100);
  expect(profiles.notices).toEqual(['newer']);
  expect(data.get(SAVE_KEY)).toBe('{"version":99}');
});

test('a reset sticks even if the new seed comes out the same', () => {
  const { data, store } = fakeStorage();
  const profiles = open(store);
  profiles.award(1000);
  profiles.reset();
  expect(profiles.profile.rep).toBe(0);
  expect(JSON.parse(data.get(SAVE_KEY)!).rep).toBe(0);
});
