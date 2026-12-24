import type { Ground } from '../contracts/bike.ts';
import { createDecks } from '../sim/obstacles.ts';

const known = new WeakMap<Ground, (y: number) => Ground>();

/**
 * What a wheel at height `y` stands on: the ground, or the roof or ledge it is on.
 * The answer is one object that is used again, so ask it at once.
 */
export function under(ground: Ground, y: number): Ground {
  if (!ground.solids) return ground;
  let decks = known.get(ground);
  if (!decks) known.set(ground, decks = createDecks(ground, ground.solids));
  // Wheels sink in a little; what is lower than their middle counts, as in the sim.
  return decks(y + 0.35);
}
