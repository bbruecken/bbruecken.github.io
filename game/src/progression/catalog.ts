import rawItems from '../../data/items.json';
import scoring from '../../data/scoring.json';
import rawTour from '../../data/tour.json';
import type { Item } from '../contracts/items.ts';

const RARITIES = ['common', 'rare', 'epic'];
const POWERTRAINS = ['gas', 'electric'];

/** First words of the ids of looks: they say what a look is for. */
const LOOKS = ['gear', 'livery', 'plate', 'stickers', 'bars', 'grips', 'guards', 'seat', 'tires', 'rims', 'chain', 'pipe',
  'num', 'fender', 'frame', 'cover', 'fork', 'helmet', 'lens', 'pants', 'boots', 'gloves', 'wear', 'fx', 'passenger'];

/** Checks item data once at start-up, so a bad entry fails loudly. */
export function parseItems(raw: unknown): Item[] {
  if (!Array.isArray(raw)) throw new Error('items: expected a list');
  const seen = new Set<string>();
  for (const it of raw as Record<string, unknown>[]) {
    const fail = (why: string): never => {
      throw new Error(`item "${String(it.id)}": ${why}`);
    };
    if (typeof it.id !== 'string' || !it.id) fail('missing id');
    if (seen.has(it.id as string)) fail('duplicate id');
    seen.add(it.id as string);
    if (typeof it.name !== 'string' || typeof it.blurb !== 'string') fail('missing name or blurb');
    if (!RARITIES.includes(it.rarity as string)) fail('unknown rarity');
    if (!Number.isInteger(it.minLevel) || (it.minLevel as number) < 1) fail('bad minLevel');
    if (it.type === 'bike') {
      if (!POWERTRAINS.includes(it.powertrain as string)) fail('unknown powertrain');
    } else if (it.type !== 'cosmetic') fail('unknown type');
    else if (!LOOKS.includes((it.id as string).split('-')[0]!)) fail('unknown kind of look');
  }
  return raw as Item[];
}

export const ITEMS: readonly Item[] = parseItems(rawItems);
export const ITEM_BY_ID: ReadonlyMap<string, Item> = new Map(ITEMS.map((i) => [i.id, i]));
export const MILESTONES: ReadonlyMap<number, string> = new Map(
  Object.entries(scoring.milestones).map(([level, id]) => [Number(level), id]),
);
export const STARTER_ITEMS: readonly string[] = scoring.starterItems;

/** Looks earned only in the Grand Tour. Kept out of level rewards alongside mastery looks. */
export const TOUR_LOOKS: readonly string[] = [
  ...Object.values(rawTour.steps).map((s) => s.prize),
  rawTour.prize,
];
/** For winning Catch That Baby!, the game in the farmhouse. */
export const FAMILY_LOOK = 'passenger-baby';
/** Looks for doing every challenge of a track with any one bike, of a bike on all tracks, or of the Grand Tour. Levels never bring these. */
export const MASTERY: { readonly tracks: ReadonlyMap<string, string>; readonly bikes: ReadonlyMap<string, string> } = {
  tracks: new Map(Object.entries(scoring.mastery.tracks)), bikes: new Map(Object.entries(scoring.mastery.bikes)),
};
export const MASTERY_LOOKS: readonly string[] = [...MASTERY.tracks.values(), ...MASTERY.bikes.values(), ...TOUR_LOOKS, FAMILY_LOOK];

for (const id of [...MILESTONES.values(), ...STARTER_ITEMS, ...MASTERY_LOOKS])
  if (!ITEM_BY_ID.has(id)) throw new Error(`scoring.json or tour.json refers to unknown item "${id}"`);
