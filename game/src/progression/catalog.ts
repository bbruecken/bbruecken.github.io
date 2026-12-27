import rawItems from '../../data/items.json';
import scoring from '../../data/scoring.json';
import { STATS, type Item, type Stat } from '../contracts/items.ts';

/** Largest gain allowed for a part that has no drawback. */
const MAX_FREE_GAIN = 0.05;
const RARITIES = ['common', 'rare', 'epic'];
const POWERTRAINS = ['gas', 'electric'];
const SLOTS = [
  'exhaust', 'intake', 'ecu', 'clutch', 'flywheel', 'motor', 'controller', 'battery',
  'sprockets', 'forks', 'shock', 'tyres', 'brakes', 'wheels', 'frame',
];

/** First words of the ids of looks: they say what a look is for. */
const LOOKS = ['gear', 'livery', 'plate', 'stickers', 'bars', 'grips', 'guards', 'seat', 'tires', 'rims', 'chain', 'pipe'];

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
    } else if (it.type === 'part') {
      if (!SLOTS.includes(it.slot as string)) fail('unknown slot');
      if (it.powertrain !== undefined && !POWERTRAINS.includes(it.powertrain as string))
        fail('unknown powertrain');
      const effects = Object.entries((it.effects ?? {}) as Record<string, unknown>);
      if (effects.length === 0) fail('a part needs effects');
      let best = 0;
      let drawback = false;
      for (const [stat, v] of effects) {
        if (!Object.hasOwn(STATS, stat)) fail(`unknown stat ${stat}`);
        if (typeof v !== 'number' || !(v >= 0.75 && v <= 1.25)) fail(`${stat} outside 0.75 to 1.25`);
        const good = STATS[stat as Stat];
        const gain = good === 'higher' ? (v as number) - 1 : good === 'lower' ? 1 - (v as number) : 0;
        best = Math.max(best, gain);
        if (gain < 0) drawback = true;
      }
      if (!drawback && best > MAX_FREE_GAIN + 1e-9) fail('a gain above 5% needs a drawback');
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

for (const id of [...MILESTONES.values(), ...STARTER_ITEMS])
  if (!ITEM_BY_ID.has(id)) throw new Error(`scoring.json refers to unknown item "${id}"`);
