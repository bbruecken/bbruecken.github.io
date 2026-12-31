/** The tongue, the tail and the hammers: where they are, what they do to a rider, and that a replay knows. */
import '../src/ride/same-math.ts';
import { expect, test } from 'vitest';
import type { MapDef, Swing } from '../src/contracts/map.ts';
import { DEFAULT_TUNING } from '../src/input/bindings.ts';
import { getMap } from '../src/maps/index.ts';
import { parseSession, Recorder } from '../src/ride/record.ts';
import { rerun, simBuild } from '../src/ride/rerun.ts';
import { DT, RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { armAt, BLOW, LICK, meets } from '../src/ride/swings.ts';
import { IDLE } from './sim-fixture.ts';

const flat = { height: () => 0 };
const base = { x: 0, z: 0, mid: 0, arc: 0.6, every: 4 };
const tongue: Swing = { ...base, kind: 'tongue', high: 3, reach: 14, thick: 0.6 };
const tail: Swing = { ...base, kind: 'tail', high: 2.5, reach: 14, thick: 0.5 };
const hammer: Swing = { ...base, kind: 'hammer', high: 2.4, reach: 8, thick: 0.9, arc: 0 };
const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 };

test('nothing jumps: between two ticks every arm moves no faster than it can be seen', () => {
  for (const s of [tongue, tail, hammer]) {
    let last = armAt(s, flat, 0).to;
    for (let t = DT; t < 9; t += DT) {
      const { to } = armAt(s, flat, t);
      expect(Math.hypot(to.x - last.x, to.y - last.y, to.z - last.z) / DT, `${s.kind} at ${t}`).toBeLessThan(s.kind === 'hammer' ? 130 : 60);
      expect(to.y, s.kind).toBeGreaterThan(0);
      last = to;
    }
  }
});

test('each leaves a way through: the lane is free for at least half the time', () => {
  for (const s of [tongue, tail, hammer]) {
    const at = { x: 0, y: 0.7, z: s.kind === 'hammer' ? 7.2 : 10 };
    let free = 0, n = 0;
    for (let t = 0; t < 8; t += 0.01) {
      n++;
      if (!meets(s, flat, at, UPRIGHT, t)) free++;
    }
    expect(free / n, s.kind).toBeGreaterThan(0.5);
    expect(free / n, s.kind).toBeLessThan(1);
  }
});

test('the tongue is in the mouth before it licks, and the hammer waits high', () => {
  const length = (s: Swing, b: number) => { const { from, to } = armAt(s, flat, b * s.every); return Math.hypot(to.x - from.x, to.z - from.z); };
  expect(length(tongue, LICK.out / 2)).toBeLessThan(2.5);
  expect(length(tongue, (LICK.across + LICK.back) / 2)).toBeGreaterThan(12);
  expect(armAt(hammer, flat, 0.2 * 4).to.y).toBeGreaterThan(9);
  expect(armAt(hammer, flat, ((BLOW.lies + BLOW.up) / 2) * 4).to.y).toBeLessThan(1.2);
});

/** Stands still where one swing reaches, and says what became of the rider. */
function stand(kind: Swing['kind'], assist: number) {
  const plain = getMap('test-track');
  const p = plain.route.at(30);
  const swing = { ...{ tongue, tail, hammer }[kind], x: p.x, z: p.z - (kind === 'hammer' ? 7.2 : 9), mid: 0 };
  const map: MapDef = { ...plain, swings: [swing] };
  const config = { ...defaultConfig(), assist }, recorder = new Recorder();
  const ride = new RideSession(map, config, recorder, () => ({ autoGearbox: true, tuning: DEFAULT_TUNING, preset: 'classic' }) as never);
  ride.placeAt(p.x, p.z, Math.PI / 2);
  const seen: string[] = [];
  let shoved = 0;
  for (let i = 0; i < 240 * 6; i++) {
    for (const e of ride.tick(IDLE)) if (e.type === 'swat' || e.type === 'crash') seen.push(e.type === 'crash' ? `crash ${e.reason}` : e.by);
    shoved = Math.max(shoved, Math.hypot(ride.sim.view.velocity.x, ride.sim.view.velocity.z));
  }
  return { seen, shoved, recorder, ride };
}

test('a lick only shoves; tail and hammer put you down, but never in Training', () => {
  for (const assist of [0, 0.5]) {
    const lick = stand('tongue', assist);
    expect(lick.seen).toContain('tongue');
    expect(lick.seen).not.toContain('crash swatted');
    expect(lick.shoved).toBeGreaterThan(1);
    for (const kind of ['tail', 'hammer'] as const) {
      const hit = stand(kind, assist);
      expect(hit.seen, kind).toContain('crash swatted');
      // Knocked away, not dropped on the spot.
      expect(hit.shoved, kind).toBeGreaterThan(2);
    }
  }
  for (const kind of ['tongue', 'tail', 'hammer'] as const) {
    const { seen, shoved } = stand(kind, 1);
    expect(seen).toContain(kind);
    expect(seen).not.toContain('crash swatted');
    expect(shoved).toBeGreaterThan(1);
  }
});

test('a replay is hit at the same tick without a clock', () => {
  const { recorder, ride } = stand('tail', 0);
  recorder.finalCheck(ride.sim);
  const { session } = parseSession(recorder.text({ saved: '', browser: '', pad: null, note: '', build: { page: '', sim: simBuild() } }));
  const attempt = session.attempts.find((a) => a.crash)!;
  let reason: string | null = null;
  const check = rerun(attempt, getMap('test-track').ground, ({ rig }) => void (reason = rig.sim.crashReason), simBuild());
  expect(check).toMatchObject({ sameBuild: true, mismatch: null });
  expect(reason).toBe('swatted');
});
