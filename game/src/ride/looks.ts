/** What each look changes on the bike and rider, and the short text that tells the other players. */
import { raceNumber, type Career } from '../progression/career.ts';
import { usable } from '../garage/choice.ts';
import type { Livery } from '../render/decals.ts';
import { STOCK, type Style } from '../render/style.ts';

interface Look {
  /** Its name between players. Never changes, and is never given to another. */
  code: string;
  /** To show on its card. */
  colors: readonly number[];
  wear: Partial<Livery>;
}
const LOOKS: Readonly<Record<string, Look>> = {
  'gear-classic': { code: 'a1', colors: [0xf2f0ea, 0x2b3a55], wear: { jersey: 0xf2f0ea, trousers: 0x2b3a55 } },
  'gear-desert': { code: 'a2', colors: [0xd0aa70, 0x7d6240], wear: { jersey: 0xd0aa70, trousers: 0x7d6240 } },
  'gear-neon': { code: 'a3', colors: [0xc6f21a, 0x262a2e], wear: { jersey: 0xc6f21a, trousers: 0x262a2e } },
  'gear-midnight': { code: 'a4', colors: [0x17181c], wear: { jersey: 0x17181c, trousers: 0x0f1013 } },
  'livery-red': { code: 'p1', colors: [0xc81e1e, 0xf0eee8], wear: { plastic: 0xc81e1e, trim: 0xf0eee8 } },
  'livery-forest': { code: 'p2', colors: [0x1f5a33, 0xd9d2b0], wear: { plastic: 0x1f5a33, trim: 0xd9d2b0 } },
  'livery-retro': { code: 'p3', colors: [0xe0852b, 0x3a2a68], wear: { plastic: 0xe0852b, trim: 0x3a2a68 } },
  'livery-carbon': { code: 'p4', colors: [0x24272b, 0x8b9198], wear: { plastic: 0x24272b, trim: 0x8b9198 } },
  'livery-gold': { code: 'p5', colors: [0xc9992c, 0x1b1b1b], wear: { plastic: 0xc9992c, trim: 0x1b1b1b } },
  'plate-yellow': { code: 'n1', colors: [0xf2c81f], wear: { plate: 0xf2c81f } },
  'plate-holeshot': { code: 'n2', colors: [0xd8342a], wear: { plate: 0xd8342a } },
  'bars-low': { code: 'b1', colors: [0xc3c8cd], wear: { style: { bars: 'low', bar: 0xc3c8cd } } },
  'bars-high': { code: 'b2', colors: [0xb3b8be, 0x101113], wear: { style: { bars: 'high', bar: 0xb3b8be } } },
  'bars-wide': { code: 'b3', colors: [0x17181b], wear: { style: { bars: 'wide', bar: 0x17181b } } },
  'bars-fat': { code: 'b4', colors: [0xd6a02c], wear: { style: { bars: 'fat', bar: 0xd6a02c } } },
  'bars-blue': { code: 'b5', colors: [0x1f5fd0], wear: { style: { bars: 'high', bar: 0x1f5fd0 } } },
  'grips-gray': { code: 'g1', colors: [0x8b9198, 0x6c7278], wear: { style: { grip: 0x8b9198, gripRib: 0x6c7278 } } },
  'grips-red': { code: 'g2', colors: [0xd0201c, 0xa81512], wear: { style: { grip: 0xd0201c, gripRib: 0xa81512 } } },
  'grips-blue': { code: 'g3', colors: [0x1d55c4, 0xf0eee8], wear: { style: { grip: 0x1d55c4, gripRib: 0xf0eee8 } } },
  'grips-neon': { code: 'g4', colors: [0xc6f21a, 0x1a1c1f], wear: { style: { grip: 0xc6f21a, gripRib: 0x1a1c1f } } },
  'grips-candy': { code: 'g5', colors: [0xff4f9a, 0xfff4f8], wear: { style: { grip: 0xff4f9a, gripRib: 0xfff4f8 } } },
  'tires-letters': { code: 't1', colors: [0x1b1b1b, 0xf0eee6], wear: { style: { wall: 'letters', wallColor: 0xf0eee6 } } },
  'tires-line': { code: 't2', colors: [0x1b1b1b, 0xf2c81f], wear: { style: { wall: 'line', wallColor: 0xf2c81f } } },
  'tires-blocks': { code: 't3', colors: [0x1b1b1b, 0xd8231c], wear: { style: { tread: 'blocks', wall: 'line', wallColor: 0xd8231c } } },
  'tires-gum': { code: 't4', colors: [0x1b1b1b, 0xc08a4e], wear: { style: { wall: 'gum', wallColor: 0xc08a4e } } },
  'tires-paddle': { code: 't5', colors: [0x1b1b1b, 0xf2c81f], wear: { style: { tread: 'paddle', wall: 'letters', wallColor: 0xf2c81f } } },
  'tires-checks': { code: 't6', colors: [0x1b1b1b, 0xf4f2ec], wear: { style: { wall: 'checks', wallColor: 0xf4f2ec } } },
  'rims-silver': { code: 'w1', colors: [0xc9ced3, 0x1b1c1f], wear: { style: { rim: 0xc9ced3, hub: 0x1b1c1f, spokes: 0xd3d7db } } },
  'rims-blue': { code: 'w2', colors: [0x1c55c8, 0xc9ced3], wear: { style: { rim: 0x1c55c8, hub: 0xc9ced3, spokes: 0xd3d7db } } },
  'rims-red': { code: 'w3', colors: [0xcf1f1a, 0x202226], wear: { style: { rim: 0xcf1f1a, hub: 0x1b1c1f, spokes: 0x202226 } } },
  'rims-white': { code: 'w4', colors: [0xf2f1ec, 0xcf1f1a], wear: { style: { rim: 0xf2f1ec, hub: 0xcf1f1a, spokes: 0xf2f1ec } } },
  'rims-gold': { code: 'w5', colors: [0xd9a126, 0x1b1c1f], wear: { style: { rim: 0xd9a126, hub: 0x1b1c1f, spokes: 0x33363b } } },
  'rims-neon': { code: 'w6', colors: [0x101113, 0xc6f21a], wear: { style: { rim: 0x101113, hub: 0xc6f21a, spokes: 0xc6f21a } } },
  'seat-gray': { code: 's1', colors: [0x1b1c1f, 0x878d94], wear: { style: { seat: 'panel', seatColor: 0x1b1c1f, seatMark: 0x878d94 } } },
  'seat-stripe': { code: 's2', colors: [0x1d2024, 0xf0eee8], wear: { style: { seat: 'stripe', seatColor: 0x1d2024, seatMark: 0xf0eee8 } } },
  'seat-red': { code: 's3', colors: [0xb81d19, 0x57100e], wear: { style: { seat: 'pleats', seatColor: 0xb81d19, seatMark: 0x57100e } } },
  'seat-tan': { code: 's4', colors: [0x9a6236, 0xf0dcb8], wear: { style: { seat: 'stitched', seatColor: 0x9a6236, seatMark: 0xf0dcb8 } } },
  'seat-checks': { code: 's5', colors: [0xeeece4, 0x16171a], wear: { style: { seat: 'checks', seatColor: 0xeeece4, seatMark: 0x16171a } } },
  'seat-tiger': { code: 's6', colors: [0xf0861c, 0x141210], wear: { style: { seat: 'tiger', seatColor: 0xf0861c, seatMark: 0x141210 } } },
  'stickers-none': { code: 'k1', colors: [0xd9d6cc], wear: { style: { stickers: 'none' } } },
  'stickers-bolts': { code: 'k2', colors: [0xf2c81f, 0x101113], wear: { style: { stickers: 'bolts' } } },
  'stickers-retro': { code: 'k3', colors: [0x7a2b1c, 0xd9622b, 0xf2b441], wear: { style: { stickers: 'retro' } } },
  'stickers-pixels': { code: 'k4', colors: [0x101113, 0x9aa3ad, 0xf0eee8], wear: { style: { stickers: 'pixels' } } },
  'stickers-flames': { code: 'k5', colors: [0xc8181a, 0xf0661a, 0xf9c22e], wear: { style: { stickers: 'flames' } } },
  'stickers-shark': { code: 'k6', colors: [0x8f1118, 0xfbfaf4], wear: { style: { stickers: 'shark' } } },
  'guards-none': { code: 'h1', colors: [0xd9d6cc], wear: { style: { guards: 'none' } } },
  'guards-black': { code: 'h2', colors: [0x17181b], wear: { style: { guard: 0x17181b } } },
  'guards-full': { code: 'h3', colors: [0xf0eee8, 0xb9bec4], wear: { style: { guards: 'full', guard: 0xf0eee8 } } },
  'guards-neon': { code: 'h4', colors: [0xc6f21a, 0xb9bec4], wear: { style: { guards: 'full', guard: 0xc6f21a } } },
  'chain-black': { code: 'c1', colors: [0x141518], wear: { style: { chain: 0x141518 } } },
  'chain-gold': { code: 'c2', colors: [0xe0a92e], wear: { style: { chain: 0xe0a92e } } },
  'chain-red': { code: 'c3', colors: [0xd8231c], wear: { style: { chain: 0xd8231c } } },
  'pipe-black': { code: 'x1', colors: [0x1c1d20], wear: { style: { pipe: 0x1c1d20, can: 0x1c1d20 } } },
  'pipe-gold': { code: 'x2', colors: [0xb0763a, 0x2a2c30], wear: { style: { pipe: 0xb0763a, can: 0x2a2c30 } } },
  'pipe-blue': { code: 'x3', colors: [0x4a62c8, 0x8f86c4], wear: { style: { pipe: 0x4a62c8, can: 0x8f86c4 } } },
  'pipe-white': { code: 'x4', colors: [0xeeece6, 0xc4201c], wear: { style: { pipe: 0xeeece6, can: 0xc4201c } } },
};
const BY_CODE = new Map(Object.values(LOOKS).map((l) => [l.code, l]));
export const codesOf = (): string[] => Object.values(LOOKS).map((l) => l.code);

export const colorsOf = (id: string): readonly number[] => LOOKS[id]?.colors ?? [];
/** What a stock part shows on its card. */
export const stockColors = (slot: string): readonly number[] => ({
  bars: [STOCK.bar], grips: [STOCK.grip], tires: [STOCK.wallColor], rims: [STOCK.rim, STOCK.hub], seat: [STOCK.seatColor],
  chain: [STOCK.chain], plate: [0xf4f2ec], pipe: [STOCK.pipe, STOCK.can],
} as Record<string, readonly number[]>)[slot] ?? [];

function wearAll(looks: readonly (Look | undefined)[], number: number | undefined): Partial<Livery> {
  const style: Partial<Style> = {}, out: Partial<Livery> = {};
  for (const look of looks) {
    if (!look) continue;
    const { style: more, ...rest } = look.wear;
    Object.assign(out, rest);
    Object.assign(style, more);
  }
  if (Object.keys(style).length > 0) out.style = style;
  if (number !== undefined) out.number = number;
  return out;
}

const worn = (c: Career): Look[] => Object.values(c.garage.looks).flatMap((id) => (usable(c, id) && LOOKS[id] ? [LOOKS[id]] : []));

/** What the rider has chosen, over their own colors. */
export const lookOf = (c: Career): Partial<Livery> => wearAll(worn(c), c.garage.number);

/** The version of the text below, and the most characters it may have; `host.py` checks the same. */
const VERSION = '1', LONGEST = 80;
/** For the other players: the version, then a code for each look and `r` with the race number, as in "1.b2.w5.r27". */
export function lookText(c: Career): string {
  const codes = worn(c).map((l) => l.code), { number } = c.garage;
  if (number !== undefined) codes.push(`r${number}`);
  return codes.length ? [VERSION, ...codes].join('.') : '';
}

/** Reads it back. Codes that this version does not know are left out; a text that makes no sense is a stock look. */
export function readLook(text: unknown): Partial<Livery> {
  if (typeof text !== 'string' || text.length > LONGEST || !/^[0-9A-Za-z.]+$/.test(text)) return {};
  const [version, ...codes] = text.split('.');
  if (version !== VERSION) return {};
  // One of each kind, the last if there are more.
  const kinds = new Map(codes.map((c) => [c[0], c]));
  const number = raceNumber(Number(/^r(\d{1,3})$/.exec(kinds.get('r') ?? '')?.[1]));
  return wearAll([...kinds.values()].map((c) => BY_CODE.get(c)), number);
}
