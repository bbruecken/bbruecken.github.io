/**
 * All that is kept of a rider: rep, items, and what is chosen in the garage. One plain
 * versioned document, the same wherever it is stored.
 */
import { BIKES } from '../garage/bikes.ts';
import type { Fitted } from '../contracts/upgrades.ts';
import { ITEM_BY_ID, STARTER_ITEMS } from './catalog.ts';
import { levelForRep, MAX_LEVEL } from './levels.ts';
import { knowsPicks, picksTo, type Profile } from './profile.ts';
import { fittedOn } from './upgrades.ts';

export const CAREER_FORMAT = 'moto-career';
export const CAREER_VERSION = 1;

export const LOOK_SLOTS = [
  'paint', 'stickers', 'plate', 'bars', 'grips', 'guards', 'seat', 'tires', 'rims', 'chain', 'pipe', 'gear',
  'num', 'fender', 'frame', 'cover', 'fork', 'helmet', 'lens', 'pants', 'boots', 'gloves', 'wear', 'fx', 'passenger',
] as const;
export type LookSlot = (typeof LOOK_SLOTS)[number];
/** `career`: only what is earned. `open`: everything. Rep counts in both. */
export type GarageMode = 'career' | 'open';

export interface GarageChoice {
  /** Counts the changes: the copy changed most often is taken to be the latest. */
  rev: number;
  mode: GarageMode;
  /** The bike ridden in each mode. */
  bikes: Record<GarageMode, string>;
  /** Settings of each bike, and the stages chosen for it in the open garage. */
  parts: Record<string, Fitted>;
  looks: Partial<Record<LookSlot, string>>;
  /** The race number, 1 to 999, if the rider has picked one. */
  number?: number;
  /** Played before there were careers, when every bike was free. */
  veteran?: boolean;
}

export const raceNumber = (n: unknown): number | undefined => (Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 999 ? (n as number) : undefined);

export interface Career {
  readonly seed: number;
  /**
   * Rep earned, by the visit that earned it. A visit only ever adds to its own number, so
   * copies are joined by taking the larger of each: nothing is lost or counted twice.
   */
  readonly rep: Readonly<Record<string, number>>;
  readonly claimedLevel: number;
  /**
   * Bikes, looks and upgrades, but also challenges done (`won/`) and the last level that brings a pick
   * (`picks/`): an older page open in another tab keeps ids it does not know, and nothing else.
   */
  readonly owned: readonly string[];
  readonly garage: GarageChoice;
}

export const STARTER_BIKE = STARTER_ITEMS[0]!;

/** `rode` is the bike of someone who played before there were careers: it waits for them in the open garage. */
export const newCareer = (seed: number, rode: string | null = null): Career => ({
  seed: seed >>> 0, rep: {}, claimedLevel: 1, owned: [...STARTER_ITEMS, picksTo(1)],
  garage: {
    rev: 0, mode: 'career', bikes: { career: STARTER_BIKE, open: rode ?? STARTER_BIKE }, parts: {}, looks: {},
    ...(rode === null ? {} : { veteran: true }),
  },
});

export const repOf = (c: Career): number => Object.values(c.rep).reduce((a, b) => a + b, 0);
/** The bike ridden now if it is earned, or else the one of the career. */
const earnedBike = ({ garage: { mode, bikes }, owned }: Career): string =>
  [bikes[mode], bikes.career].find((id) => owned.includes(id)) ?? STARTER_BIKE;
export const profileOf = (c: Career): Profile =>
  ({ seed: c.seed, rep: repOf(c), claimedLevel: c.claimedLevel, owned: c.owned, bike: earnedBike(c) });

export const writeCareer = (c: Career): string => JSON.stringify({ format: CAREER_FORMAT, version: CAREER_VERSION, ...c });

/**
 * Two copies of one career, in either order. Rep: the larger number of each visit. Items: those
 * of both. Garage: the one changed most often. Of two different careers the first is kept, with
 * the rep that `visit` earned and the items added to it.
 */
export function joinCareers(kept: Career, mine: Career, visit?: string): Career {
  const same = kept.seed === mine.seed;
  const rep: Record<string, number> = { ...kept.rep };
  for (const [who, n] of Object.entries(mine.rep)) if (same || who === visit) rep[who] = Math.max(rep[who] ?? 0, n);
  const [a, b] = [kept.garage, mine.garage];
  // Changed equally often: either will do, if only every copy picks the same.
  const later = b.rev > a.rev || (b.rev === a.rev && same && JSON.stringify(b) > JSON.stringify(a)) ? b : a;
  return {
    seed: kept.seed, rep,
    claimedLevel: same ? Math.max(kept.claimedLevel, mine.claimedLevel) : kept.claimedLevel,
    owned: [...new Set([...kept.owned, ...mine.owned])].sort(),
    garage: later,
  };
}

export type ReadCareer = { status: 'ok'; career: Career } | { status: 'newer' } | { status: 'unreadable' };

type Json = Record<string, unknown>;
const object = (x: unknown): x is Json => typeof x === 'object' && x !== null && !Array.isArray(x);
const whole = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0;

export function readCareer(text: string): ReadCareer {
  try {
    const d = JSON.parse(text) as unknown;
    if (!object(d) || d.format !== CAREER_FORMAT || !whole(d.version)) return { status: 'unreadable' };
    if (d.version > CAREER_VERSION) return { status: 'newer' };
    const { seed, rep, claimedLevel, owned } = d;
    if (!whole(seed) || !whole(claimedLevel) || !object(rep) || !Object.values(rep).every(whole)) return { status: 'unreadable' };
    if (!Array.isArray(owned) || !owned.every((id) => typeof id === 'string')) return { status: 'unreadable' };
    const reached = levelForRep(Object.values(rep as Record<string, number>).reduce((a, b) => a + b, 0));
    return {
      status: 'ok',
      career: {
        seed: seed >>> 0, rep: rep as Record<string, number>,
        claimedLevel: Math.max(1, Math.min(claimedLevel, MAX_LEVEL)),
        // Unknown ids are kept: they may belong to an item that comes back.
        owned: [...new Set([...STARTER_ITEMS, ...(owned as string[]), ...(knowsPicks(owned as string[]) ? [] : [picksTo(reached)])])].sort(),
        garage: readGarage(d.garage),
      },
    };
  } catch {
    return { status: 'unreadable' };
  }
}

/** Choices that make no sense are dropped, one by one: they are quickly made again. */
function readGarage(d: unknown): GarageChoice {
  const out = newCareer(0).garage;
  if (!object(d)) return out;
  if (whole(d.rev)) out.rev = d.rev;
  if (d.mode === 'open') out.mode = 'open';
  if (d.veteran === true) out.veteran = true;
  for (const mode of ['career', 'open'] as const) {
    const id = object(d.bikes) ? d.bikes[mode] : null;
    if (typeof id === 'string' && BIKES.has(id)) out.bikes[mode] = id;
  }
  for (const [bike, parts] of Object.entries(object(d.parts) ? d.parts : {})) {
    if (!BIKES.has(bike) || !object(parts)) continue;
    out.parts[bike] = fittedOn(bike, parts);
  }
  for (const [slot, id] of Object.entries(object(d.looks) ? d.looks : {})) {
    // Unknown ones are kept here too, and simply not worn.
    const known = ITEM_BY_ID.get(id as string);
    if (typeof id === 'string' && (known ? known.type === 'cosmetic' : id.length <= 40)) out.looks[slot as LookSlot] = id;
  }
  const number = raceNumber(d.number);
  if (number !== undefined) out.number = number;
  return out;
}
