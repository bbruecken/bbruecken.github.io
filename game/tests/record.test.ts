import '../src/ride/same-math.ts';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { expect, test } from 'vitest';
import type { RiderInput } from '../src/contracts/bike.ts';
import { DEFAULT_TUNING } from '../src/input/bindings.ts';
import { analyse } from '../src/ride/analyse.ts';
import { reportText } from '../src/ride/print.ts';
import { prepare } from '../src/ride/player.ts';
import {
  CHECK, decodeFrames, decodeInputs, gzip, parseSession, readSession, Recorder, SessionError,
} from '../src/ride/record.ts';
import { getMap } from '../src/maps/index.ts';
import { groundHash, rerun, simBuild } from '../src/ride/rerun.ts';
import { DT, quantise } from '../src/ride/rig.ts';
import { RideSession } from '../src/ride/session.ts';
import { defaultConfig, SLIDER_DEFAULTS } from '../src/ride/setup.ts';
import { FEEL_SLIDERS, readTuning, writeTuning } from '../src/sim/index.ts';

// With what stands on it: a rider thrown off may well slide into something.
const { ground } = getMap();
const controller = () => ({ preset: 'body-stick' as const, tuning: structuredClone(DEFAULT_TUNING) });
const meta = () => ({
  saved: '2026-01-01T00:00:00.000Z', browser: 'test', pad: 'pad', note: 'a note',
  build: { page: 'x', sim: simBuild() },
});

/** Controls that vary all the time, as a real rider's do. */
function wiggle(s: RideSession, i: number, kmh: number): RiderInput {
  const t = i * DT;
  return {
    throttle: Math.max(0, Math.min(0.8, 0.45 + (kmh / 3.6 - (s.telemetry?.speed ?? 0)) * 0.35)),
    frontBrake: 0, rearBrake: 0, clutch: 0, steer: 0.0501 * Math.sin(t * 3.7), leanForward: 0.4 - 0.11 * Math.sin(t * 2.3),
    leanSide: 0.07 * Math.sin(t * 5.1), shiftUp: false, shiftDown: false, pose: 'seated',
  };
}

/** A session with a crash and its reset, slider changes, and a bike change. */
function ridden() {
  const recorder = new Recorder();
  const s = new RideSession(getMap(), defaultConfig(), recorder, controller);
  let i = 0;
  const run = (seconds: number, kmh: number) => {
    for (const end = i + seconds / DT; i < end; i++) {
      s.tick(wiggle(s, i, kmh));
      if (i % 4 === 0) recorder.frame(16.7, { axes: [0.01, -0.02, 0.5, 1], buttons: [0, 0, 0, 0, 0, 0, 0.25, 1] });
    }
  };
  run(2, 40);
  s.configure({ ...s.config, feel: { ...s.config.feel, frontSpring: 1.3, power: 1.15 } });
  s.setTuning('tyre.sideGrip', 2.1); // a sim slider, moved while riding
  run(1, 40);
  s.setTuning('rider.limbs.y.stiffness', 7000);
  s.setTuning('tyre.sideGrip', 1.5);
  run(1, 40);
  recorder.mark('bad');
  s.startAt('tabletop');
  run(4, 75);
  s.startAt('tabletop');
  // Still without hands on the bars at the landing: crashes, and resets by itself.
  for (const end = i + 11 / DT; i < end; i++) {
    const { frontGrounded, rearGrounded } = s.current;
    const flying = !frontGrounded && !rearGrounded && s.current.position.z > 125;
    s.tick({ ...wiggle(s, i, 60), ...(flying ? { pose: 'no-hander' as const } : {}) });
  }
  s.configure({ ...s.config, bike: 'bike-electric-mx' });
  run(2, 40);
  s.configure({ ...s.config, assist: 0.6 }); // while riding: carries speed over
  run(2, 30);
  s.respawn();
  run(1, 20);
  recorder.finalCheck(s.sim);
  // Back to what the sim ships with, as the replaying side will have it.
  for (const f of FEEL_SLIDERS) writeTuning(f.path, SLIDER_DEFAULTS.get(f.path)!);
  return { recorder, session: s };
}

const { recorder } = ridden();
const text = recorder.text(meta());

test('controls are quantised, and never -0 or not a number', () => {
  const q = quantise({ ...wiggle({ telemetry: null } as RideSession, 0, 20), steer: -0.0001, throttle: NaN, leanSide: 0.12345 });
  expect(Object.is(q.steer, 0)).toBe(true);
  expect(q.throttle).toBe(0);
  expect(q.leanSide).toBe(0.123);
});

test('a saved session replays to the same state at every checkpoint', async () => {
  const bytes = await (await gzip(text)).arrayBuffer();
  const { session, problems } = await readSession(bytes);
  expect(problems).toEqual([]);
  expect(session.attempts.some((a) => a.end === 'crash' && a.crash)).toBe(true);
  expect(session.attempts.some((a) => a.end === 'rebuild' && a.changes.length === 0)).toBe(true);
  expect(session.attempts.some((a) => a.changes.some((c) => c.spec))).toBe(true);
  expect(session.attempts.some((a) => a.launch)).toBe(true);
  expect(new Set(session.attempts.map((a) => a.config.bike)).size).toBe(2);
  for (const a of session.attempts) {
    const check = rerun(a, ground, () => {}, session.build.sim);
    expect(check.mismatch, `attempt ${a.n}`).toBeNull();
    expect(check.checked).toBe(a.checkpoints.length / CHECK);
    expect(check.worstPosition).toBe(0);
    expect([...decodeInputs(a.inputs)].length).toBe(a.ticks);
  }
  expect(decodeFrames(session.attempts[0]!.frames)[1]).toMatchObject({ tick: 5, dt: 16.7, r2: 1, l2: 0.25 });
});

test('a changed control shows where the replay parts company', () => {
  const { session } = parseSession(text);
  const a = session.attempts[0]!;
  a.inputs[5] = a.inputs[5]! + 300; // steer of the first run
  const check = rerun(a, ground, () => {}, session.build.sim);
  expect(check.mismatch!.tick).toBeGreaterThan(0);
  expect(check.worstPosition).toBeGreaterThan(0);
});

test('the report covers the crash, the mark and a comparison with the current sim', () => {
  const report = analyse(parseSession(text).session, { against: true, recordedSpec: true });
  expect(report.warnings).toEqual([]);
  expect(report.attempts.every((a) => a.match.exact)).toBe(true);
  expect(report.attempts.every((a) => a.now!.differences.length === 0 && a.now!.divergedAt === null)).toBe(true);
  const crashed = report.attempts.find((a) => a.crash)!;
  expect(crashed.beforeCrash!.length).toBeGreaterThan(8);
  expect(crashed.jumps.at(-1)!.landing!.quality).toBe('crash');
  expect(report.attempts[0]!.marks[0]!.rows.length).toBeGreaterThan(8);
  expect(reportText(report)).toMatch(/MARK "felt wrong"[\s\S]*CRASH at/);
  // A different bike today: the comparison says so.
  const other = parseSession(text).session;
  other.attempts[0]!.config.feel.power = 0.3;
  expect(analyse(other, { against: true }).attempts[0]!.now!.differences.length).toBeGreaterThan(0);
  const player = prepare(parseSession(text).session.attempts[0]!, ground, simBuild());
  expect(player.check.mismatch).toBeNull();
  expect(player.at(player.length).current.position.z).toBeGreaterThan(20);
});

test('damaged, foreign and other-version files are refused or partly read, with a reason', async () => {
  const bytes = new Uint8Array(await (await gzip(text)).arrayBuffer());
  const open = (b: Uint8Array) => readSession(b.slice().buffer);
  await expect(open(bytes.slice(0, bytes.length / 2))).rejects.toThrow(/damaged or was cut short/);
  const flipped = bytes.slice();
  flipped[200] = flipped[200]! ^ 0xff;
  await expect(open(flipped)).rejects.toThrow(SessionError);
  await expect(open(new TextEncoder().encode(text.slice(0, 500)))).rejects.toThrow(/cannot be read/);
  await expect(open(new Uint8Array())).rejects.toThrow(SessionError);
  expect(() => parseSession('{"a":1}')).toThrow(/not a ride session/);
  expect(() => parseSession(text.replace('"version":2', '"version":1'))).toThrow(/version 1/);
  expect(() => parseSession(text.replace('"version":2', '"version":3'))).toThrow(/version 3/);
  const data = JSON.parse(text);
  data.attempts[0].inputs.pop();
  data.attempts[1].ticks += 1;
  data.attempts[2] = null;
  const { session, problems } = parseSession(JSON.stringify(data));
  expect(problems).toHaveLength(3);
  expect(session.attempts).toHaveLength(data.attempts.length - 3);
  expect(groundHash(ground)).toMatch(/^[0-9a-f]{8}$/);
});

test('slider changes are recorded with their tick, restored for a replay and put back after', () => {
  const { session } = parseSession(text);
  const changes = session.attempts[0]!.changes.filter((c) => c.tuning);
  expect(changes.map((c) => c.tuning)).toEqual([{ 'tyre.sideGrip': 2.1 }, { 'rider.limbs.y.stiffness': 7000, 'tyre.sideGrip': 1.5 }]);
  expect(changes[0]!.tick).toBeLessThan(changes[1]!.tick);
  writeTuning('tyre.sideGrip', 1.7); // where the rider has it now
  try {
    expect(rerun(session.attempts[0]!, ground, () => {}, session.build.sim).mismatch).toBeNull();
    // A later attempt began with the sliders already moved.
    expect(session.attempts.at(-1)!.sliders).toEqual({ 'tyre.sideGrip': 1.5, 'rider.limbs.y.stiffness': 7000 });
    expect(rerun(session.attempts.at(-1)!, ground, () => {}, session.build.sim).mismatch).toBeNull();
    expect(readTuning('tyre.sideGrip')).toBe(1.7);
    expect(readTuning('rider.limbs.y.stiffness')).toBe(SLIDER_DEFAULTS.get('rider.limbs.y.stiffness'));
  } finally {
    writeTuning('tyre.sideGrip', SLIDER_DEFAULTS.get('tyre.sideGrip')!);
  }
});

test('a recording from another build says so, and reports no mismatch', () => {
  const data = JSON.parse(text);
  data.build.sim = '00000000';
  // What an older sim and track would have left behind.
  for (const a of data.attempts) {
    a.ground.hash = 'ffffffff';
    a.tuning = { old: true };
    for (let i = 1; i < a.checkpoints.length; i += 7) a.checkpoints[i] += 0.5;
  }
  const { session } = parseSession(JSON.stringify(data));
  const check = rerun(session.attempts[0]!, ground, () => {}, session.build.sim);
  expect(check).toMatchObject({ sameBuild: false, checked: 0, mismatch: null });
  const report = analyse(session);
  expect(report.warnings).toEqual([expect.stringContaining('another build (00000000'), expect.stringContaining('different track')]);
  expect(report.attempts.every((a) => !a.match.sameBuild && a.match.firstMismatch === null)).toBe(true);
  expect(reportText(report)).toContain('from another build: not checked');
  expect(reportText(report)).not.toMatch(/matches|diverge/i);
});

test('only the latest minutes are kept, dropping whole attempts and their marks', () => {
  const r = new Recorder(9 / DT);
  const s = new RideSession(getMap(), defaultConfig(), r, controller);
  for (let n = 0; n < 5; n++) {
    for (let i = 0; i < 3 / DT; i++) s.tick(wiggle(s, i, 20));
    r.mark('good');
    s.respawn();
  }
  expect(r.attempts.map((a) => a.n)).toEqual([3, 4, 5]);
  expect(r.marks.map((m) => m.attempt)).toEqual([3, 4, 5]);
});

test('a mark just after a reset belongs to the attempt before it', () => {
  const r = new Recorder();
  const s = new RideSession(getMap(), defaultConfig(), r, controller);
  for (let i = 0; i < 3 / DT; i++) s.tick(wiggle(s, i, 20));
  s.respawn();
  for (let i = 0; i < 0.5 / DT; i++) s.tick(wiggle(s, i, 20));
  expect(r.mark('bad')).toMatchObject({ attempt: 1, tick: 720 });
});

test('the command line replays a saved file', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'moto-'));
  try {
    const file = join(dir, 's.json.gz');
    writeFileSync(file, Buffer.from(await (await gzip(text)).arrayBuffer()));
    const out = execFileSync('node', ['scripts/replay.mjs', file, '--json'], { encoding: 'utf8', maxBuffer: 1 << 26 });
    const report = JSON.parse(out) as ReturnType<typeof analyse>;
    expect(report.attempts.every((a) => a.match.exact)).toBe(true);
    writeFileSync(file, 'nonsense');
    expect(() => execFileSync('node', ['scripts/replay.mjs', file], { stdio: 'pipe' })).toThrow(/cannot be read/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 180_000);

test('recording costs little, and the file is small', async () => {
  const time = (record: boolean) => {
    const r = record ? new Recorder() : null;
    const s = new RideSession(getMap(), defaultConfig(), r, controller);
    const from = performance.now();
    for (let i = 0; i < 20 / DT; i++) {
      s.tick(wiggle(s, i, 30));
      if (i % 4 === 0) r?.frame(16.7, { axes: [Math.sin(i), 0, 0, 0], buttons: [0, 0, 0, 0, 0, 0, 0, 0.5] });
    }
    return { ms: performance.now() - from, r };
  };
  time(true);
  const without = Math.min(time(false).ms, time(false).ms);
  const { ms, r } = time(true);
  const size = (await gzip(r!.text(meta()))).size;
  const closing = performance.now();
  r!.close('reset');
  console.log(`sim 20 s: ${without.toFixed(0)} ms, recording adds ${(ms - without).toFixed(0)} ms (${(((ms - without) / (20 * 60)) * 1000).toFixed(0)} µs per frame); ` +
    `file ${((size * 3) / 1024).toFixed(0)} kB per minute; closing a 20 s attempt ${(performance.now() - closing).toFixed(1)} ms`);
  expect(size * 3).toBeLessThan(600_000);
});

test('the replacement arithmetic is as accurate as needed', async () => {
  // Reference values from series that do not go through Math's own functions.
  const { sameMath: m } = await import('../src/ride/same-math.ts');
  for (let x = -20; x <= 20; x += 0.0137) {
    expect(m.sin(x) ** 2 + m.cos(x) ** 2).toBeCloseTo(1, 14);
    expect(m.sin(2 * x)).toBeCloseTo(2 * m.sin(x) * m.cos(x), 13);
    expect(m.atan2(m.sin(x), m.cos(x))).toBeCloseTo(x - 2 * Math.PI * Math.round(x / (2 * Math.PI)), 12);
    expect(m.exp(x) * m.exp(-x)).toBeCloseTo(1, 13);
    const u = x / 20;
    expect(m.sin(m.asin(u))).toBeCloseTo(u, 14);
    expect(m.cos(m.acos(u))).toBeCloseTo(u, 14);
    expect(m.tan(m.atan(x))).toBeCloseTo(x, 10);
  }
  expect(m.exp(1)).toBeCloseTo(2.718281828459045, 15);
  expect(m.atan(1)).toBeCloseTo(Math.PI / 4, 15);
  expect([m.atan2(0, -1), m.atan2(-0, -1), m.atan2(1, 0), m.hypot(3, 4)]).toEqual([Math.PI, -Math.PI, Math.PI / 2, 5]);
});

test('the short report leads with marks and crashes and stays small', async () => {
  const { BUDGET, compactReport, indexText } = await import('../src/ride/compact.ts');
  const { session } = parseSession(text);
  session.marks[0]!.note = 'front kicked';
  const report = analyse(session);
  const short = compactReport(report);
  expect(new TextEncoder().encode(short).length).toBeLessThanOrEqual(BUDGET);
  expect(short).toMatch(/Replay matches[\s\S]*MARK WRONG a1 at [\d.]+s: front kicked[\s\S]*CRASHES \([1-9]\)[\s\S]*CRASH a\d[\s\S]*MEASUREMENTS/);
  // The moments that matter come with their 3 s at 10 Hz.
  expect(short.split('\n').filter((l) => /^\s*-?\d\.\d\s+\d+/.test(l)).length).toBeGreaterThan(40);
  expect(short).toMatch(/slpF\s+slpR\s+gnd\s+frk\s+shk/);
  expect(report.attempts.flatMap((a) => a.features).map((f) => f.id)).toContain('tabletop');
  // Many marks: all are still listed, and the size holds.
  session.marks = Array.from({ length: 30 }, (_, i) => ({ attempt: 1, tick: 400 + i, kind: 'bad' as const, note: 'x'.repeat(40) }));
  const busy = compactReport(analyse(session));
  expect(new TextEncoder().encode(busy).length).toBeLessThanOrEqual(BUDGET);
  expect(busy.match(/^MARK WRONG/gm)).toHaveLength(30);
  expect(busy).toMatch(/left out for size/);

  const index = indexText(session.attempts, session.marks, 'page/phys', 'now', new Map([[1, 'a.txt']]));
  const lines = index.trim().split('\n');
  expect(lines).toHaveLength(session.attempts.length + 1);
  expect(lines[0]).toContain('build page/phys');
  expect(lines.at(-1)).toMatch(/^a1 \| gas-125 \| assist 50% \| run \| marks: 30 wrong \| ok [\d.]+s \| a\.txt$/);
});
