/** Lava burns, and the jump over the volcano: clear it between two eruptions and what is at stake pays three times. */
import '../src/ride/same-math.ts';
import { expect, test } from 'vitest';
import type { RiderInput } from '../src/contracts/bike.ts';
import { DEFAULT_TUNING } from '../src/input/bindings.ts';
import { getMap } from '../src/maps/index.ts';
import { HILL_LONG, KICKER, VOLCANO } from '../src/maps/places/ember-peak.ts';
import { burns, ERUPTION, sinceEruption, warning } from '../src/ride/lava.ts';
import { parseSession, Recorder } from '../src/ride/record.ts';
import { rerun, simBuild } from '../src/ride/rerun.ts';
import { DT, RideSession, type RideEvent } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { SCORING } from '../src/tricks/catalog.ts';
import { IDLE } from './sim-fixture.ts';
import { clamp } from './sim-rider.ts';

const map = getMap('ember-peak');
const BIKES = ['bike-gas-125', 'bike-electric-mx', 'bike-gas-250', 'bike-gas-450', 'bike-electric-pro'];
/** Rides straight at the ramp from where the practice spot is, at up to `top` m/s, and reaches it with the eruption clock at `phase` or left alone. */
function go(bike: string, top: number, clock: number | null, assist = 0.5, recorder: Recorder | null = null) {
  const s = new RideSession(map, { ...defaultConfig(), bike, assist }, recorder, () => ({ preset: 'classic', tuning: DEFAULT_TUNING }));
  s.startAt('volcano-jump');
  const events: RideEvent[] = [];
  let lip = 0;
  for (let t = 0; t < 20; t += DT) {
    // Still until the ramp's lip, so that the moment is chosen here.
    s.sharedClock = clock;
    const { position: p, velocity: v } = s.sim.view, speed = Math.hypot(v.x, v.z), flying = !s.sim.view.front.grounded && !s.sim.view.rear.grounded;
    if (!lip && p.z > VOLCANO.z - KICKER.gap / 2) lip = speed;
    const steer = clamp((Math.atan2(VOLCANO.x - p.x, 14) - Math.atan2(v.x, Math.max(1, v.z))) * 1.6, -0.6, 0.6);
    const input: Partial<RiderInput> = flying ? {} : { steer: speed < 2 ? 0 : steer, throttle: p.z > VOLCANO.z + 18 ? 0 : clamp(0.2 + (top - speed) * 0.5, 0, speed < 5 ? 0.6 : 1), leanForward: speed < 5 ? 0.7 : 0.2 };
    for (const e of s.tick({ ...IDLE, ...input })) events.push(e);
    if (events.some((e) => e.type === 'crash') || (p.z > VOLCANO.z + HILL_LONG - 10 && !s.scorer.pending)) break;
  }
  const crash = events.find((e) => e.type === 'crash');
  return { s, events, lip, crash: crash?.type === 'crash' ? crash.reason : null };
}
const CALM = ERUPTION.burns + 1, FIRE = 1;

test('the clock: fire, rest, and thicker smoke before the next', () => {
  expect(sinceEruption(ERUPTION.every * 5 + 1)).toBeCloseTo(1);
  expect(warning(ERUPTION.burns + 0.5)).toBe(0);
  expect(warning(ERUPTION.every - 0.1)).toBeGreaterThan(0.9);
});

test.each(BIKES)('%s clears it flat out between eruptions, and pays three times', (bike) => {
  for (const assist of [1, 0.5, 0.25]) {
    const { crash, events, lip } = go(bike, 40, CALM, assist);
    console.log(`${bike} ${assist}: ${(lip * 3.6).toFixed(0)} km/h`);
    expect(crash, `${assist} at ${(lip * 3.6).toFixed(0)} km/h`).toBeNull();
    const kept = events.find((e) => e.type === 'kept');
    expect(kept?.type === 'kept' && kept.tricks.get('volcano')).toBe(1);
    const done = events.filter((e) => e.type === 'trick'), banked = events.find((e) => e.type === 'banked');
    const sum = done.reduce((n, e) => n + (e.type === 'trick' ? e.points : 0), 0);
    expect(banked?.type === 'banked' && banked.rep).toBeGreaterThanOrEqual(sum * SCORING.volcanoPays);
  }
});

test('in the fire of an eruption, or too slow, you burn; a restart puts you back', () => {
  for (const bike of BIKES) expect(go(bike, 40, FIRE).crash, bike).toBe('burned');
  for (const top of [9, 12, 15]) expect(go('bike-gas-250', top, CALM).crash, `${top} m/s`).toBe('burned');
  expect(go('bike-gas-250', 40, FIRE).events.some((e) => e.type === 'kept')).toBe(false);
});

test('a burn is in the recording and replays without a clock', () => {
  const recorder = new Recorder();
  go('bike-gas-250', 40, FIRE, 0.5, recorder);
  const { session } = parseSession(recorder.text({ saved: '', browser: '', pad: null, note: '', build: { page: '', sim: simBuild() } }));
  const attempt = session.attempts.at(-1)!;
  let reason: string | null = null;
  const check = rerun(attempt, map.ground, ({ rig }) => void (reason = rig.sim.crashReason), simBuild());
  expect(check).toMatchObject({ sameBuild: true, mismatch: null });
  expect(check.checked).toBeGreaterThan(3);
  expect(reason).toBe('burned');
});

test('every pool of lava burns, and nowhere on the lane does', () => {
  const pools = map.waters!.filter((w) => w.kind === 'lava');
  expect(pools.length).toBeGreaterThanOrEqual(5);
  for (const w of pools) {
    const [x, z] = [(w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2];
    const y = map.ground.height(x, z);
    if (map.route.locate(x, z).off > 12) expect(y, `${x},${z}`).toBeLessThan(w.level);
    if (y < w.level) expect(burns(map, { x, y: y + 0.5, z }, CALM)).toBe(true);
  }
  for (let s = 0; s < map.route.length; s += 0.5)
    for (const off of [-1, -0.6, 0, 0.6, 1]) {
      const p = map.route.at(s), d = off * map.route.halfWidth(s), x = p.x + d * Math.cos(p.heading), z = p.z - d * Math.sin(p.heading);
      expect(burns(map, { x, y: map.ground.height(x, z) + 0.5, z }, FIRE), `${s.toFixed(0)} ${off}`).toBe(false);
    }
});

test('a lap that ends over the volcano counts, from the last corner to the line', () => {
  const s = new RideSession(map, { ...defaultConfig(), bike: 'bike-gas-125', assist: 0.5 });
  const last = map.route.checkpoints.at(-1)!, start = map.route.at(last);
  s.placeAt(start.x, start.z, start.heading, last);
  s.placeAt(VOLCANO.x, VOLCANO.z - 112, 0);
  s.sharedClock = CALM;
  let lap = false;
  for (let t = 0; t < 30 && !lap; t += DT) {
    const { position: p, velocity: v } = s.sim.view, speed = Math.hypot(v.x, v.z), flying = !s.sim.view.front.grounded && !s.sim.view.rear.grounded;
    // Down the far side, then across to the track.
    const past = p.z > VOLCANO.z + 45, aim = past ? { x: -192, z: Math.min(96, p.z + 45) } : { x: VOLCANO.x, z: p.z + 14 };
    const want = Math.atan2(aim.x - p.x, aim.z - p.z), error = want - (speed > 1 ? Math.atan2(v.x, v.z) : 0);
    for (const e of s.tick({ ...IDLE, ...(flying ? {} : { steer: speed < 2 ? 0 : clamp(error * 1.6, -0.8, 0.8), throttle: past && speed > 17 ? 0 : speed < 5 ? 0.6 : 1, leanForward: speed < 5 ? 0.7 : 0.2, rearBrake: past && speed > 19 ? 0.6 : 0 }) })) {
      expect(e.type).not.toBe('crash');
      lap ||= e.type === 'lap';
    }
  }
  expect(lap).toBe(true);
});

test('beyond the volcano there is room to slow down and get back to the track', () => {
  /** Knocked over without a fall. */
  const light = ['barrel', 'crate', 'pallet', 'carton', 'bin'];
  const near = map.ground.solids!.all.filter((s) => s.x < -204 && s.x > -290 && s.z > VOLCANO.z + 60 && s.z < 105 && !['flag', 'sign', ...light].includes(s.kind));
  expect(near.map((s) => `${s.kind} ${s.x.toFixed(0)},${s.z.toFixed(0)}`)).toEqual([]);
  // Straight on without turning at all: a long way before anything solid.
  const ahead = map.ground.solids!.all.filter((s) => Math.abs(s.x - VOLCANO.x) < 12 && s.z > VOLCANO.z + 60 && s.z < 230 && s.kind !== 'flag' && !light.includes(s.kind));
  expect(ahead.map((s) => `${s.kind} ${s.x.toFixed(0)},${s.z.toFixed(0)}`)).toEqual([]);
});
