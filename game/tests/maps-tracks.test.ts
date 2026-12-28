/** The built tracks: smooth ground, a route that knows where it is, and laps that can be ridden. */
import '../src/ride/same-math.ts';
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { BuiltMap } from '../src/maps/build.ts';
import { city } from '../src/maps/city.ts';
import { desert, PLAYGROUND } from '../src/maps/desert.ts';
import { MAPS } from '../src/maps/index.ts';
import { iowa } from '../src/maps/iowa.ts';
import { mountain } from '../src/maps/mountain.ts';
import { national } from '../src/maps/national.ts';
import { supercross } from '../src/maps/supercross.ts';
import { jumpSuite, trackSuite, type Want } from './map-suite.ts';
import { straightOver } from './maps-rider.ts';

const BUILDERS: readonly (readonly [string, () => BuiltMap, Want])[] = [
  ['pine-ridge', national, { length: [1200, 1600], rise: [10, 25], steep: 1.3 }],
  ['stadium-cross', supercross, { length: [450, 620], rise: [0, 3.5], steep: 1.9 }],
  ['dust-bowl', desert, { length: [1000, 1300], rise: [10, 25], steep: 1.3 }],
  ['city', city, { length: [900, 1000], rise: [3, 5], steep: 1.9 }],
  ['snowline', mountain, { length: [1800, 2100], rise: [160, 190], steep: 1.45 }],
  ['iowa', iowa, { length: [1100, 1300], rise: [7, 16], steep: 1.3 }],
];

test('every map on the list is tested here', () => {
  // The big ones have a file each, so that they can run side by side.
  const own = readdirSync('tests').flatMap((f) => /^track-(.+)\.test\.ts$/.exec(f)?.[1] ?? []);
  expect(['test-track', ...BUILDERS.map(([id]) => id), ...own].toSorted()).toEqual(MAPS.map((m) => m.id).toSorted());
});

test('maps use only arithmetic that is the same everywhere', () => {
  for (const file of readdirSync('src/maps', { recursive: true }) as string[]) {
    if (!file.endsWith('.ts')) continue;
    const code = readFileSync(`src/maps/${file}`, 'utf8');
    expect(code.match(/Math\.(log\w*|pow|cbrt|random|sinh|cosh|tanh|expm1)|Date|\w \*\* (?!2\b)/g), file).toBeNull();
  }
});

for (const [id, build, want] of BUILDERS) trackSuite(id, build, want);

test('the desert jumps away from the loop can be rolled and jumped', () => {
  const { map } = desert();
  for (const [i, l] of PLAYGROUND.entries()) {
    if (i === 1) continue; // the landing of the first
    const from = { x: l.x - 48 * Math.sin(l.heading), z: l.z - 48 * Math.cos(l.heading), heading: l.heading };
    for (const pace of [5, 10, 15]) {
      const ride = straightOver(map, 'bike-gas-250', from, 48 + l.shape.length + 35, pace);
      expect(ride, `jump ${i} at ${pace} m/s`).toMatchObject({ crash: null, along: Math.round(48 + l.shape.length + 35) });
    }
  }
}, 180_000);

for (const [id, build] of BUILDERS) jumpSuite(id, build);
