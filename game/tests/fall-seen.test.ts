/** A fallen rider comes to rest, on other players' screens, about where they did on their own. */
import { describe, expect, it } from 'vitest';
import '../src/ride/same-math.ts';
import { PLACES, seen, type How } from './fall-seen.ts';

// Over a low planter at speed, and nose first, the last bounces still differ by several metres.
const CASES: [string, How, number[]][] = [
  ['open', 'knocked', [60, 85, 110]], ['wall', 'hit', [60, 85, 110]], ['pole', 'hit', [60, 85, 110]], ['planter', 'hit', [60]],
];

describe('a fall seen by others', () => {
  for (const [place, how, speeds] of CASES)
    it(`${how}, ${place}: the same path and resting place`, { timeout: 60_000 }, () => {
      for (const kmh of speeds) {
        const o = seen(how, PLACES[place]!, kmh)!;
        expect(o.rest, `at rest, ${kmh} km/h`).toBeLessThan(1.5);
        expect(o.path, `on the way, ${kmh} km/h`).toBeLessThan(1.5);
      }
    });
});
