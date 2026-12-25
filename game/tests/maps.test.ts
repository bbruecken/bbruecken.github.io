/** What every map must offer, and choosing between them. */
import '../src/ride/same-math.ts';
import { expect, test } from 'vitest';
import { getMap, MAPS } from '../src/maps/index.ts';
import { analyse } from '../src/ride/analyse.ts';
import { compactReport } from '../src/ride/compact.ts';
import { reportText } from '../src/ride/print.ts';
import { parseSession, Recorder } from '../src/ride/record.ts';
import { groundHash, mapHash, simBuild } from '../src/ride/rerun.ts';
import { bestLap, loadSettings, noteLap, saveSettings } from '../src/ride/settings.ts';
import { DT, RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { Progress } from '../src/ride/track.ts';
import { DEFAULT_TUNING } from '../src/input/bindings.ts';
import { createTestTrack } from '../src/sim/ground.ts';
import { IDLE } from './sim-fixture.ts';

const memory = () => {
  const data = new Map<string, string>();
  return () => ({ getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) });
};

test('the terrain of the test track is the one old recordings were ridden on', () => {
  // Its gates and signs became solid later, which counts as another track.
  expect(mapHash(getMap('test-track'))).not.toBe('6a2f4c3e');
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

test('one sitting over several maps replays exactly, each attempt on its own', () => {
  const recorder = new Recorder();
  const s = new RideSession(getMap(), defaultConfig(), recorder, () => ({ preset: 'classic', tuning: DEFAULT_TUNING }));
  const ride = (seconds: number) => {
    for (let i = 0; i < seconds / DT; i++) s.tick({ ...IDLE, throttle: (s.telemetry?.speed ?? 0) < 9 ? 0.45 : 0.1 });
  };
  ride(3);
  for (const { id } of MAPS.slice(1)) {
    s.setMap(getMap(id));
    s.startAt(getMap(id).spots[1]!.id);
    ride(9); // straight on, off the track or into a crash
  }
  recorder.finalCheck(s.sim);
  const text = recorder.text({ saved: '', browser: '', pad: null, note: '', build: { page: '', sim: simBuild() } });
  const { session } = parseSession(text);
  const report = analyse(session);
  expect(report.warnings).toEqual([]);
  expect(new Set(report.attempts.map((a) => a.map))).toEqual(new Set(MAPS.map((m) => m.id)));
  for (const a of report.attempts) expect(a.match, a.map).toMatchObject({ exact: true, sameBuild: true });
  const away = report.attempts.filter((a) => a.map !== 'test-track');
  expect(away.every((a) => a.features.length === 0 && a.reached.length === 0)).toBe(true);
  expect(away.some((a) => a.jumps.some((j) => j.s > 0))).toBe(true);
  expect(reportText(report)).toMatch(/pine-ridge[\s\S]*m along/);
  expect(compactReport(report)).toContain('stadium-cross');

  // From before there were maps: no ground named means the test track.
  const old = JSON.parse(text);
  old.attempts = [old.attempts[0]];
  delete old.attempts[0].ground;
  expect(analyse(parseSession(JSON.stringify(old)).session).attempts[0]).toMatchObject({ map: 'test-track', match: { exact: true } });
}, 180_000);
