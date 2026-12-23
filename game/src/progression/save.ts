import { STARTER_ITEMS } from './catalog.ts';
import { levelForRep } from './levels.ts';
import { newProfile, type Profile } from './profile.ts';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const SAVE_KEY = 'moto.profile';
export const BACKUP_KEY = 'moto.profile.unreadable';
export const SAVE_VERSION = 1;

type Json = Record<string, unknown>;
/** migrations[n] turns a version n save into version n + 1. */
export type Migrations = Record<number, (old: Json) => Json>;
const MIGRATIONS: Migrations = {};

export type LoadResult =
  | { status: 'ok' | 'new'; profile: Profile }
  /** The old text was copied to BACKUP_KEY before starting fresh. */
  | { status: 'unreadable'; profile: Profile }
  /** Written by a later version of the game. Do not save over it. */
  | { status: 'newer'; profile: null };

export function serialize(p: Profile, version = SAVE_VERSION): string {
  return JSON.stringify({ version, ...p });
}

export function saveProfile(store: KeyValueStore, p: Profile): void {
  store.setItem(SAVE_KEY, serialize(p));
}

export function loadProfile(
  store: KeyValueStore,
  freshSeed: number,
  migrations: Migrations = MIGRATIONS,
  version = SAVE_VERSION,
): LoadResult {
  const text = store.getItem(SAVE_KEY);
  if (text === null) return { status: 'new', profile: newProfile(freshSeed) };
  try {
    let data = asObject(JSON.parse(text));
    if (!Number.isInteger(data.version)) throw new Error('no version');
    if ((data.version as number) > version) return { status: 'newer', profile: null };
    for (let v = data.version as number; v < version; v++) {
      const migrate = migrations[v];
      if (!migrate) throw new Error(`no migration from version ${v}`);
      data = migrate(data);
    }
    return { status: 'ok', profile: validate(data) };
  } catch {
    store.setItem(BACKUP_KEY, text);
    return { status: 'unreadable', profile: newProfile(freshSeed) };
  }
}

function asObject(x: unknown): Json {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) throw new Error('not an object');
  return x as Json;
}

function validate(d: Json): Profile {
  const { seed, rep, claimedLevel, owned } = d;
  const whole = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0;
  if (!whole(seed) || !whole(rep) || !whole(claimedLevel)) throw new Error('bad numbers');
  if (!Array.isArray(owned) || !owned.every((id) => typeof id === 'string')) throw new Error('bad items');
  return {
    seed: seed >>> 0,
    rep,
    // Levels may cost more after a balance change; never go back below 1.
    claimedLevel: Math.max(1, Math.min(claimedLevel, levelForRep(Number.MAX_SAFE_INTEGER))),
    // Unknown ids are kept: they may belong to an item that comes back.
    owned: [...new Set([...STARTER_ITEMS, ...(owned as string[])])],
  };
}
