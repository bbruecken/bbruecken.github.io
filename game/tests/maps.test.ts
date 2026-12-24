/** What every map must offer, and choosing between them. */
import '../src/ride/same-math.ts';
import { expect, test } from 'vitest';
import { getMap, MAPS } from '../src/maps/index.ts';
import { groundHash, mapHash } from '../src/ride/rerun.ts';
import { bestLap, loadSettings, noteLap, saveSettings } from '../src/ride/settings.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { Progress } from '../src/ride/track.ts';
import { DEFAULT_TUNING } from '../src/input/bindings.ts';
import { createTestTrack } from '../src/sim/ground.ts';

const memory = () => {
  const data = new Map<string, string>();
  return () => ({ getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) });
};

test('the test track is the one old recordings were ridden on', () => {
  expect(mapHash(getMap('test-track'))).toBe('6a2f4c3e');
  expect(groundHash(createTestTrack())).toBe('6a2f4c3e');
  expect(getMap('no-such-map')).toBe(getMap());
  expect(getMap().id).toBe('test-track');
});

test('the chosen map and the best laps are remembered', () => {
  const store = memory();
  const last = MAPS.at(-1)!.id;
  saveSettings(defaultConfig(), { preset: 'classic', tuning: DEFAULT_TUNING, map: last }, store);
  expect(loadSettings(store).map).toBe(last);
  saveSettings(defaultConfig(), { preset: 'classic', tuning: DEFAULT_TUNING, map: 'gone' }, store);
  expect(loadSettings(store).map).toBeUndefined();

  expect(bestLap(last, 'a', store)).toBeNull();
  expect(noteLap(last, 'a', 61.5, store)).toBe(true);
  expect(noteLap(last, 'a', 62, store)).toBe(false);
  expect(noteLap(last, 'b', 70, store)).toBe(true);
  expect(noteLap(last, 'a', 60, store)).toBe(true);
  expect([bestLap(last, 'a', store), bestLap(last, 'b', store)]).toEqual([60, 70]);
});

test('on a closed route laps follow one another, and cutting across counts for nothing', () => {
  const R = 50;
  const length = 2 * Math.PI * R;
  const progress = new Progress({
    spots: [{ id: 'far', name: 'Far', s: 200 }],
    route: {
      length, closed: true, halfWidth: () => 5, checkpoints: [0, 100, 200],
      at: (s) => ({ x: R * Math.cos(s / R), z: R * Math.sin(s / R), heading: 0 }),
      locate: (x, z) => ({ s: ((Math.atan2(z, x) * R) % length + length) % length, off: Math.abs(Math.hypot(x, z) - R) }),
    },
  });
  const ride = (from: number, to: number) => {
    let laps = 0;
    for (let s = from; s < to; s += 3) if (progress.update(R * Math.cos(s / R), R * Math.sin(s / R))) laps++;
    return laps;
  };
  expect(ride(0, 2 * length + 5)).toBe(2);
  progress.startAt(null);
  expect(ride(190, length + 5)).toBe(0);
  progress.startAt('far');
  expect(ride(200, length + 5)).toBe(1);
  expect(progress.spot.x).toBeCloseTo(R * Math.cos(200 / R), 9);
});
