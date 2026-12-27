/** How fast levels come, from the scripted riders of the map tests on the real tracks. */
import '../src/ride/same-math.ts';
import { expect, test } from 'vitest';
import { city } from '../src/maps/city.ts';
import { desert } from '../src/maps/desert.ts';
import { national } from '../src/maps/national.ts';
import { supercross } from '../src/maps/supercross.ts';
import { MILESTONES } from '../src/progression/catalog.ts';
import { levelForRep, MAX_LEVEL, repForLevel } from '../src/progression/levels.ts';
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

test('twenty minutes of ordinary riding reach about level 5 or 6, a careful first go level 3, a clean one little more; bikes come slowly', () => {
  const level = (rep: number) => levelForRep(rep * MINUTES);
  // Laps of the length real riders take, with a crash every 25 s.
  const ordinary = perMinute(BRISK, 25), careful = perMinute(EASY, 25), clean = perMinute({ ...BRISK, body: true, sideways: 6.5 }, Infinity);
  const hours = (l: number, rep: number) => repForLevel(l) / rep / 60;
  const bikes = [...MILESTONES.keys()].filter((l) => l < MAX_LEVEL);
  console.log([careful, ordinary, clean].map((r) => `${Math.round(r)} rep a minute: level ${level(r)}; the bikes after ${
    bikes.map((l) => hours(l, r).toFixed(1)).join(', ')} h, everything after ${hours(MAX_LEVEL, r).toFixed(1)}`).join('\n'));
  expect(level(ordinary)).toBeGreaterThanOrEqual(5);
  expect(level(ordinary)).toBeLessThanOrEqual(6);
  expect(level(careful)).toBeGreaterThanOrEqual(3);
  expect(level(clean)).toBeLessThanOrEqual(8);
  // The first new bike after an hour and a half to two, the last after twelve to sixteen, each a longer way off than the one before.
  const at = bikes.map((l) => hours(l, ordinary));
  expect(at[0]).toBeGreaterThan(1.5);
  expect(at[0]).toBeLessThan(2);
  expect(at.at(-1)).toBeGreaterThan(12);
  expect(at.at(-1)).toBeLessThan(16);
  at.forEach((h, i) => expect(h - (at[i - 1] ?? 0)).toBeGreaterThan(i ? at[i - 1]! - (at[i - 2] ?? 0) : 0));
  // Rewards keep coming, and at the end still every quarter of an hour.
  for (let l = 2; l < MAX_LEVEL; l++) expect(hours(l + 1, ordinary) - hours(l, ordinary), `level ${l + 1}`).toBeLessThan(0.3);
});
