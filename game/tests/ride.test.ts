import '../src/ride/same-math.ts';
import { expect, test } from 'vitest';
import type { RiderInput } from '../src/contracts/bike.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { DEFAULT_TUNING } from '../src/input/bindings.ts';
import { getMap } from '../src/maps/index.ts';
import { BikeModel } from '../src/render/bike.ts';
import { ChaseCamera } from '../src/render/chase.ts';
import { tileData } from '../src/render/terrain.ts';
import { wheelGaps } from '../src/ride/gaps.ts';
import { geometryOf, placeBike } from '../src/ride/pose.ts';
import { DT, MAX_CATCH_UP, RideSession } from '../src/ride/session.ts';
import { loadSettings, OLD_SETTINGS_KEY, saveSettings, SETTINGS_KEY } from '../src/ride/settings.ts';
import { applyFeel, buildSpec, defaultConfig, settingsText } from '../src/ride/setup.ts';
import { CHECKPOINTS, LENGTH, locate, pointAt, Progress } from '../src/ride/track.ts';
import { createTestTrack } from '../src/sim/ground.ts';
import { DEFAULT_ASSIST } from '../src/sim/index.ts';
import { TUNING } from '../src/sim/tuning.ts';

const ground = createTestTrack();
const idle: RiderInput = {
  throttle: 0, frontBrake: 0, rearBrake: 0, clutch: 0, steer: 0, leanForward: 0,
  leanSide: 0, shiftUp: false, shiftDown: false, pose: 'seated',
};
const controller = { preset: 'body-stick' as const, tuning: DEFAULT_TUNING };
const session = (bike = 'bike-gas-125') => new RideSession(getMap(), { ...defaultConfig(), bike });
/** Holds a speed with the throttle. */
const cruise = (s: RideSession, kmh: number): RiderInput => ({
  ...idle, throttle: Math.max(0, Math.min(1, 0.45 + (kmh / 3.6 - (s.telemetry?.speed ?? 0)) * 0.35)),
});

test('the drawn ground stays within a centimetre of the true ground', () => {
  let worst = 0;
  // Whoops, the double's sharp lips and the outside of the berm.
  for (const [x0, z0] of [[-8, 48], [0, 56], [-8, 248], [0, 256], [-16, 344]] as const) {
    const t = tileData(ground, x0, z0);
    for (let i = 0; i < t.indices.length; i += 3) {
      const [a, b, c] = t.indices.slice(i, i + 3).map((v) => t.positions.slice(v * 3, v * 3 + 3));
      for (const [u, v] of [[1 / 3, 1 / 3], [0.5, 0], [0, 0.5], [0.5, 0.5]] as const) {
        const p = [0, 1, 2].map((k) => a![k]! * (1 - u - v) + b![k]! * u + c![k]! * v);
        worst = Math.max(worst, Math.abs(p[1]! - ground.height(p[0]!, p[2]!)));
      }
    }
  }
  expect(worst).toBeLessThan(0.01);
  // The crest of the berm is a sharp edge, rounded off by up to a few cm.
});

test.each([...BIKES.keys()])('%s: drawn wheels stay on the ground while grounded', (bike) => {
  const rides = [[15, 30], [100, 45], [195, 48], [285, 45]] as const;
  const gaps: number[] = [];
  for (const [from, kmh] of rides) {
    const s = session(bike);
    const p = pointAt(from);
    s.sim.reset({ x: p.x, y: ground.height(p.x, p.z), z: p.z }, p.heading);
    const model = new BikeModel(geometryOf(s.spec));
    for (let i = 0; i < 12 / DT; i++) {
      s.tick(cruise(s, kmh));
      if (i % 12 !== 1) continue;
      placeBike(model, s.previous, s.current, 0.5, DT);
      const g = wheelGaps(model, ground);
      if (s.previous.frontGrounded && s.current.frontGrounded) gaps.push(g.front);
      if (s.previous.rearGrounded && s.current.rearGrounded) gaps.push(g.rear);
    }
  }
  gaps.sort((a, b) => a - b);
  const at = (q: number) => gaps[Math.floor(q * (gaps.length - 1))]!;
  console.log(bike, 'wheel gap mm: min', (at(0) * 1000).toFixed(0), 'p1', (at(0.01) * 1000).toFixed(0),
    'median', (at(0.5) * 1000).toFixed(0), 'p99', (at(0.99) * 1000).toFixed(0), 'max', (at(1) * 1000).toFixed(0), 'n', gaps.length);
  expect(gaps.length).toBeGreaterThan(1000);
  expect(at(0)).toBeGreaterThan(-0.065);
  expect(at(1)).toBeLessThan(0.03);
});

test('track distance and position agree all the way round', () => {
  for (let s = 0; s <= LENGTH; s += 7) {
    const p = pointAt(s);
    const at = locate(p.x, p.z);
    expect(at.s).toBeCloseTo(s, 3);
    expect(at.off).toBeCloseTo(0, 6);
  }
});

test('respawn spots count in order, and a whole lap ends one', () => {
  const p = new Progress(getMap());
  const jump = pointAt(CHECKPOINTS.at(-1)!);
  p.update(jump.x, jump.z);
  expect(p.index).toBe(0);
  let laps = 0;
  for (let s = 0; s <= LENGTH + 2; s += 2) {
    const q = pointAt(Math.min(s, LENGTH));
    if (p.update(q.x, s > LENGTH ? LENGTH - s : q.z)) laps++;
  }
  expect(laps).toBe(1);
  p.startAt('double');
  expect(p.spot.z).toBe(195);
  p.update(0, 300);
  expect(p.spot.z).toBe(195);
});

test('a crash resets by itself to the chosen feature, and reset is immediate', () => {
  const s = session();
  s.startAt('tabletop');
  expect(s.current.position.z).toBeCloseTo(100, 0);
  let crashedAt = -1;
  let resetAt = -1;
  // Full gas hanging off the back goes over; the jump itself is landed.
  for (let i = 0; i < 20 / DT && resetAt < 0; i++)
    for (const e of s.tick({ ...idle, throttle: 1, leanForward: -1 })) {
      if (e.type === 'crash') crashedAt = i;
      if (e.type === 'reset') resetAt = i;
    }
  expect(crashedAt).toBeGreaterThan(0);
  // Once it has been seen, sooner when rider and bike lie still.
  const { most, least } = TUNING.fall.wait;
  expect((resetAt - crashedAt) * DT).toBeGreaterThan(least - 0.01);
  expect((resetAt - crashedAt) * DT).toBeLessThan(most + 0.01);
  expect(s.sim.view.crashed).toBe(false);
  expect(s.current.position.z).toBeCloseTo(100, 0);
  for (let i = 0; i < 1 / DT; i++) s.tick(cruise(s, 40));
  s.respawn();
  expect(s.current.position.z).toBeCloseTo(100, 0);
  expect(s.current).toBe(s.previous);
});

test('catch-up is capped and reads input once for every tick', () => {
  const s = session();
  let reads = 0;
  s.advance(10, () => (reads++, idle), () => {});
  expect(reads).toBe(Math.round(MAX_CATCH_UP / DT));
});

test('feel changes apply to a moving bike; weight and bike choice rebuild it', () => {
  const s = session();
  for (let i = 0; i < 2 / DT; i++) s.tick(cruise(s, 30));
  const { sim } = s;
  const z = sim.view.position.z;
  s.configure({ ...s.config, feel: { ...s.config.feel, frontSpring: 1.2, power: 1.1 } });
  expect(s.sim).toBe(sim);
  expect(s.spec.front.suspension.springRate).toBeCloseTo(buildSpec(defaultConfig()).spec.front.suspension.springRate * 1.2);
  s.configure({ ...s.config, feel: { ...s.config.feel, mass: 1.2 } });
  expect(s.sim).not.toBe(sim);
  expect(s.sim.view.position.z).toBeCloseTo(z, 0);
  expect(Math.hypot(s.sim.view.velocity.x, s.sim.view.velocity.z)).toBeGreaterThan(6);
  s.configure({ ...s.config, bike: 'bike-electric-mx' });
  expect(s.sim.view.powertrain.kind).toBe('electric');
});

test('copied settings hold the feel, the controller and the resulting numbers', () => {
  const config = { ...defaultConfig(), feel: { ...defaultConfig().feel, rearSpring: 1.5 } };
  const { spec, base } = buildSpec(config);
  applyFeel(spec, base, config.feel);
  expect(spec.rear.suspension.springRate).toBeCloseTo(base.rear.suspension.springRate * 1.5);
  const text = JSON.parse(settingsText(config, controller));
  expect(text.feel.rearSpring).toBe(1.5);
  expect(text.controller.preset).toBe('body-stick');
  expect(text.controller.rightStick).toEqual(DEFAULT_TUNING.rightStick);
  expect(text.resolved.rear.springRate).toBe(Math.round(spec.rear.suspension.springRate));
});

test('page settings survive a reload, and bad or blocked storage is harmless', () => {
  const data = new Map<string, string>();
  const store = () => ({ getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) });
  const tuning = structuredClone(DEFAULT_TUNING);
  tuning.rightStick.curve = 2;
  saveSettings({ ...defaultConfig(), bike: 'bike-gas-450', assist: 0.5 }, { preset: 'classic', tuning }, store);
  expect([...data.keys()]).toEqual([SETTINGS_KEY]);
  const back = loadSettings(store);
  expect(back.config).toEqual({ bike: 'bike-gas-450', assist: 0.5 });
  expect(back.preset).toBe('classic');
  expect(back.tuning!.rightStick.curve).toBe(2);
  data.set(SETTINGS_KEY, '{"bike":"nope","assist":7,"preset":"x","tuning":{"leftStick":{"curve":99}}}');
  expect(loadSettings(store)).toEqual({ config: {}, tuning: DEFAULT_TUNING });
  const blocked = () => { throw new Error('blocked'); };
  expect(loadSettings(blocked)).toEqual({ config: {} });
  saveSettings(defaultConfig(), controller, blocked);
});

test('the camera follows travel, ignores the bike turning, and stays above ground', () => {
  const camera = new ChaseCamera();
  const moving = { position: { x: 0, y: 3, z: 155 }, velocity: { x: 0, y: 0, z: 12 }, forward: { x: 0, y: 0, z: 1 }, settled: true };
  camera.update(moving, ground, DT, true);
  const before = { ...camera.eye };
  camera.update({ ...moving, forward: { x: 1, y: 0, z: 0 }, settled: false }, ground, 1 / 60);
  expect(camera.eye.x).toBeCloseTo(before.x, 6);
  for (let s = 30; s < 420; s += 0.7) {
    const p = pointAt(s);
    const y = ground.height(p.x, p.z) + 0.9;
    const v = { x: Math.sin(p.heading) * 15, y: 0, z: Math.cos(p.heading) * 15 };
    camera.update({ position: { x: p.x, y, z: p.z }, velocity: v, forward: v, settled: true }, ground, 1 / 60);
    expect(camera.eye.y).toBeGreaterThan(ground.height(camera.eye.x, camera.eye.z) + 0.55);
  }
});

test('settings from the old physics keep everything but the assist', () => {
  const kept: Record<string, string> = {
    [OLD_SETTINGS_KEY]: JSON.stringify({ bike: 'bike-electric-mx', assist: 1, preset: 'classic', tuning: { rightTrigger: { deadZone: 0.2 } } }),
  };
  const store = () => ({ getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => void (kept[k] = v) });
  const loaded = loadSettings(store);
  expect(loaded).toMatchObject({ config: { bike: 'bike-electric-mx' }, preset: 'classic' });
  expect(loaded.config.assist).toBeUndefined();
  expect(loaded.tuning!.rightTrigger.deadZone).toBe(0.2);
  // From then on the rider's own choice of assist is kept.
  saveSettings({ ...defaultConfig(), assist: 0.8 }, { preset: 'classic', tuning: loaded.tuning! }, store);
  expect(loadSettings(store).config.assist).toBe(0.8);
  expect(defaultConfig().assist).toBe(DEFAULT_ASSIST);
});
