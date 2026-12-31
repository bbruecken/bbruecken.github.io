/** What a lap remembers: nothing from before it began, and the most help there was on the way. */
import { expect, test } from 'vitest';
import { getMap } from '../src/maps/index.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { RideSession } from '../src/ride/session.ts';
import { Recorder } from '../src/ride/record.ts';
import { DEFAULT_TUNING } from '../src/input/bindings.ts';

const ride = (assist: number) => new RideSession(getMap('test-track'), { ...defaultConfig(), assist }, new Recorder(), () => ({ autoGearbox: true, tuning: DEFAULT_TUNING, preset: 'classic' }) as never);

test('falling before the first checkpoint and starting again is a clean start', () => {
  const r = ride(0.5);
  r.scorer.crashes = 1;
  r.respawn();
  expect(r.scorer.crashes).toBe(0);
  expect(r.lapTime).toBe(0);
});

test('help taken anywhere in the lap counts for all of it', () => {
  const r = ride(1), helped = () => (r as unknown as { helped: number }).helped;
  const riding = () => { r.lapTime = 30; r.progress.index = 3; };
  riding();
  r.configure({ ...r.config, assist: 0 });
  expect(helped()).toBe(1);
  r.startAt(null);
  expect(helped()).toBe(0);
  riding();
  r.configure({ ...r.config, assist: 0.5 });
  expect(helped()).toBe(0.5);
});
