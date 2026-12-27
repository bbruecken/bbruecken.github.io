/** How fast levels come, from the scripted riders of the map tests on the real tracks. */
import '../src/ride/same-math.ts';
import { expect, test } from 'vitest';
import { city } from '../src/maps/city.ts';
import { desert } from '../src/maps/desert.ts';
import { national } from '../src/maps/national.ts';
import { supercross } from '../src/maps/supercross.ts';
import { levelForRep, repForLevel } from '../src/progression/levels.ts';
import { BRISK, EASY, type Manner } from './maps-rider.ts';
import { earn } from './rep-rider.ts';

const MINUTES = 20;
/** Rep a minute over a lap of each track, falling every so many seconds. */
const perMinute = (how: Manner, falls: number) => {
  const laps = [city, desert, national, supercross].map((build) => {
    const { laps: [lap], crash } = earn(build(), 'bike-gas-125', how, 1, falls);
    expect(crash).toBeNull();
    return lap!;
  });
  return (60 * laps.reduce((sum, l) => sum + l.rep, 0)) / laps.reduce((sum, l) => sum + l.time, 0);
};

test('twenty minutes of ordinary riding reach about level 5 or 6, a careful first go level 3, a clean one little more', () => {
  const level = (rep: number) => levelForRep(rep * MINUTES);
  // Laps of the length real riders take, with a crash every 25 s.
  const ordinary = perMinute(BRISK, 25), careful = perMinute(EASY, 25), clean = perMinute({ ...BRISK, body: true, sideways: 6.5 }, Infinity);
  console.log([careful, ordinary, clean].map((r) => `${Math.round(r)} rep a minute: level ${level(r)}; level 10, 20, 30 after ${
    [10, 20, 30].map((l) => (repForLevel(l) / r / 60).toFixed(1)).join(', ')} h`).join('\n'));
  expect(level(ordinary)).toBeGreaterThanOrEqual(5);
  expect(level(ordinary)).toBeLessThanOrEqual(6);
  expect(level(careful)).toBeGreaterThanOrEqual(3);
  expect(level(clean)).toBeLessThanOrEqual(8);
  for (let l = 2; l < 30; l++)
    expect(repForLevel(l + 1) - repForLevel(l)).toBeGreaterThan(repForLevel(l) - repForLevel(l - 1));
});
