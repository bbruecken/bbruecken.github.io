import { describe, expect, test } from 'vitest';
import { MAX_LEVEL, repForLevel } from '../src/progression/levels.ts';
import { awardRep, claimReward, newProfile, nextReward, type Profile } from '../src/progression/profile.ts';
import { BACKUP_KEY, loadProfile, SAVE_KEY, saveProfile, serialize, type Migrations } from '../src/progression/save.ts';
import { STARTER_ITEMS } from '../src/progression/catalog.ts';

function memory(text?: string) {
  const data = new Map<string, string>(text === undefined ? [] : [[SAVE_KEY, text]]);
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}
const save = (o: Record<string, unknown> = {}) =>
  JSON.stringify({ version: 1, seed: 9, rep: 5000, claimedLevel: 3, owned: ['bike-gas-125', 'forks-firm'], ...o });
const played = (): Profile => {
  let p = awardRep(newProfile(42), 20_000);
  for (let r = nextReward(p); r && r.level < 8; r = nextReward(p))
    p = claimReward(p, r.kind === 'pick' ? r.choices[1]!.id : undefined);
  return p;
};

describe('round trip', () => {
  test('a played profile comes back identical, with the same offer', () => {
    const store = memory();
    saveProfile(store, played());
    const r = loadProfile(store, 1);
    expect(r).toEqual({ status: 'ok', profile: played() });
    expect(nextReward(r.profile!)).toEqual(nextReward(played()));
    expect(store.data.has(BACKUP_KEY)).toBe(false);
  });
  test('no save gives a new profile and writes nothing', () => {
    const store = memory();
    expect(loadProfile(store, 5)).toEqual({ status: 'new', profile: newProfile(5) });
    expect(store.data.size).toBe(0);
  });
});

describe('unreadable saves', () => {
  const good = save();
  test.each([
    '', ' ', 'null', '[]', '7', '"x"', 'undefined', '{}', '\0', '<html>', good.slice(0, -1), good.slice(10), `${good}x`,
    save({ version: undefined }), save({ version: '1' }), save({ version: 1.5 }), save({ version: 0 }), save({ version: -1 }),
    save({ rep: '5000' }), save({ rep: -1 }), save({ rep: 1.5 }), save({ rep: null }), save({ rep: 1e300 }), save({ rep: undefined }),
    save({ seed: null }), save({ seed: -1 }), save({ claimedLevel: 'x' }), save({ claimedLevel: [] }),
    save({ owned: null }), save({ owned: {} }), save({ owned: 'forks-firm' }), save({ owned: [1] }), save({ owned: [null] }),
  ])('%j is backed up word for word and the original is left alone', (text) => {
    const store = memory(text);
    expect(loadProfile(store, 5)).toEqual({ status: 'unreadable', profile: newProfile(5) });
    expect(store.data.get(BACKUP_KEY)).toBe(text);
    expect(store.data.get(SAVE_KEY)).toBe(text);
  });

  test('if the backup cannot be written, storage is reported as blocked and the save survives', () => {
    const store = { ...memory('broken'), setItem: () => { throw new Error('quota'); } };
    expect(loadProfile(store, 5).status).toBe('blocked');
    expect(store.data.get(SAVE_KEY)).toBe('broken');
  });

  test('fixed: a second unreadable save overwrites the backup of the first', () => {
    const career = `${save({ rep: 100_000 })}?`;
    const store = memory(career);
    saveProfile(store, loadProfile(store, 5).profile!); // carries on with a fresh profile
    store.data.set(SAVE_KEY, 'broken again');
    loadProfile(store, 5);
    expect([...store.data.values()]).toContain(career);
  });
});

describe('versions', () => {
  // v1 { points } -> v2 { rep } -> v3 { owned }
  const table: Migrations = {
    1: ({ points, ...d }) => ({ ...d, rep: points }),
    2: (d) => ({ ...d, owned: ['forks-firm'] }),
  };
  const v1 = JSON.stringify({ version: 1, seed: 9, points: 600, claimedLevel: 1 });

  test('a newer save is refused and left alone', () => {
    const text = save({ version: 2 });
    const store = memory(text);
    expect(loadProfile(store, 5)).toEqual({ status: 'newer', profile: null });
    expect([...store.data]).toEqual([[SAVE_KEY, text]]);
  });
  test('migrations run in order, starting at the save\'s version', () => {
    const profile = { seed: 9, rep: 600, claimedLevel: 1, owned: [...STARTER_ITEMS, 'forks-firm'] };
    expect(loadProfile(memory(v1), 5, table, 3)).toEqual({ status: 'ok', profile });
    const v2 = JSON.stringify({ version: 2, seed: 9, rep: 600, claimedLevel: 1 });
    expect(loadProfile(memory(v2), 5, table, 3)).toEqual({ status: 'ok', profile });
    expect(loadProfile(memory(serialize(profile, 3)), 5, table, 3)).toEqual({ status: 'ok', profile });
  });
  test.each<[string, Migrations]>([
    ['throws', { ...table, 2: () => { throw new Error('bug'); } }],
    ['is missing', { 1: table[1]! }],
    ['returns nothing', { ...table, 2: () => undefined as never }],
    ['returns nonsense', { ...table, 2: () => ({ rep: 'x' }) }],
  ])('a migration that %s keeps the old save as a backup', (_n, migrations) => {
    const store = memory(v1);
    expect(loadProfile(store, 5, migrations, 3).status).toBe('unreadable');
    expect(store.data.get(BACKUP_KEY)).toBe(v1);
  });
});

describe('odd but valid saves', () => {
  test('unknown items are kept and do not break offers; repeats are dropped; the starter bike comes back', () => {
    const r = loadProfile(memory(save({ claimedLevel: 1, owned: ['from-the-future', '__proto__', 'forks-firm', 'forks-firm'] })), 5);
    expect(r.profile!.owned).toEqual([...STARTER_ITEMS, 'from-the-future', '__proto__', 'forks-firm']);
    const offer = nextReward(r.profile!);
    expect(offer?.kind === 'pick' && offer.choices.length).toBe(3);
  });
  test('absurd values stay within the rules', () => {
    const huge = loadProfile(memory(save({ rep: Number.MAX_SAFE_INTEGER, seed: Number.MAX_SAFE_INTEGER, claimedLevel: 0 })), 5).profile!;
    expect(huge.claimedLevel).toBe(1);
    let p = huge;
    for (let r = nextReward(p); r; r = nextReward(p)) p = claimReward(p, r.kind === 'pick' ? r.choices[0]!.id : undefined);
    expect(p.claimedLevel).toBe(MAX_LEVEL);
    const ahead = loadProfile(memory(save({ rep: 0, claimedLevel: 1e9 })), 5).profile!;
    expect(ahead.claimedLevel).toBe(MAX_LEVEL);
    expect(nextReward(awardRep(ahead, repForLevel(MAX_LEVEL)))).toBeNull();
  });
});

describe('storage that fails', () => {
  test('a full store makes saving throw, and the previous save survives', () => {
    const store = memory(save());
    const full = { ...store, setItem: () => { throw new Error('quota'); } };
    expect(() => saveProfile(full, played())).toThrow('quota');
    expect(store.data.get(SAVE_KEY)).toBe(save());
  });
  // Browsers throw on reading when site data is blocked; the read is outside the try block.
  test('fixed: loading throws when storage is blocked, instead of reporting it as a LoadResult', () => {
    const blocked = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('SecurityError'); } };
    expect(() => loadProfile(blocked, 5)).not.toThrow();
  });
  test('fixed: a second tab with an old profile silently overwrites newer progress', () => {
    const store = memory();
    saveProfile(store, newProfile(5));
    const tabA = loadProfile(store, 5).profile!;
    const tabB = loadProfile(store, 5).profile!;
    saveProfile(store, awardRep(tabA, 50_000));
    try { saveProfile(store, awardRep(tabB, 300)); } catch { /* refusing would be fine */ }
    expect(loadProfile(store, 5).profile!.rep).toBeGreaterThanOrEqual(50_000);
  });
  test('a stale tab is told so, and starting over with a new seed is allowed', () => {
    const store = memory(save({ seed: 5, rep: 900 }));
    expect(saveProfile(store, newProfile(5))).toBe('stale');
    expect(saveProfile(store, newProfile(6))).toBe('saved');
  });
  test('fixed: a tab still running the old version overwrites a newer save', () => {
    const store = memory(save({ version: 2, rep: 90_000 }));
    try { saveProfile(store, played()); } catch { /* refusing would be fine */ }
    expect(store.data.get(SAVE_KEY)).toBe(save({ version: 2, rep: 90_000 }));
  });
});
