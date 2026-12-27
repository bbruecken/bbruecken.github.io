/** The colors of earned kits, paint jobs and number plates, worn over the rider's own. */
import type { Career } from '../progression/career.ts';
import type { Livery } from '../render/decals.ts';
import { usable } from '../garage/choice.ts';

const LOOKS: Readonly<Record<string, Partial<Livery>>> = {
  'gear-classic': { jersey: 0xf2f0ea, trousers: 0x2b3a55 },
  'gear-desert': { jersey: 0xd0aa70, trousers: 0x7d6240 },
  'gear-neon': { jersey: 0xc6f21a, trousers: 0x262a2e },
  'gear-midnight': { jersey: 0x17181c, trousers: 0x0f1013 },
  'livery-red': { plastic: 0xc81e1e, trim: 0xf0eee8 },
  'livery-forest': { plastic: 0x1f5a33, trim: 0xd9d2b0 },
  'livery-retro': { plastic: 0xe0852b, trim: 0x3a2a68 },
  'livery-carbon': { plastic: 0x24272b, trim: 0x8b9198 },
  'livery-gold': { plastic: 0xc9992c, trim: 0x1b1b1b },
  'plate-yellow': { plate: 0xf2c81f },
  'plate-holeshot': { plate: 0xd8342a },
};
/** One color to show for an item. */
export const swatchOf = (id: string): number | null => {
  const l = LOOKS[id];
  return l ? l.jersey ?? l.plastic ?? l.plate ?? null : null;
};

export function lookOf(c: Career): Partial<Livery> {
  return Object.assign({}, ...Object.values(c.garage.looks).map((id) => (usable(c, id) ? LOOKS[id] : {}))) as Partial<Livery>;
}
