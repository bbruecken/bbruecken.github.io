/** Wheelies a person can catch and hold: the owner's lost ones, and a rider with slow, coarse hands. */
import { afterAll, expect, test } from 'vitest';
import type { RiderInput } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { DEFAULT_ASSIST } from '../src/sim/index.ts';
import { bike, DEG, type Bike } from './sim-rider.ts';

const DT = 1 / TICK_HZ;
const measured: string[] = [];
const note = (text: string) => measured.push(text);
afterAll(() => console.log(['Wheelies:', ...measured].join('\n  ')));

/** Pulls the front up, and from `until` degrees on rides `then`. */
function lift(b: Bike, until: number, then: Partial<RiderInput>, kmh = 20) {
  b.start(0, kmh / 3.6);
  const r = { reached: -1, down: -1, max: 0, fastest: 0, crash: null as string | null };
  for (let t = 0; t < 6 && !b.sim.view.crashed && r.down < 0; t += DT) {
    const s = b.step(r.reached < 0 ? { throttle: 1, leanForward: -1 } : then);
    const nose = b.pitch / DEG;
    r.max = Math.max(r.max, nose);
    r.fastest = Math.max(r.fastest, s.telemetry.pitchRate / DEG);
    if (r.reached < 0 && nose > until) r.reached = t;
    else if (r.reached >= 0 && s.telemetry.frontGrounded) r.down = t - r.reached;
  }
  r.crash = b.sim.crashReason;
  return r;
}

test.each([...BIKES.keys()])('%s: caught, held and dropped', (id) => {
  for (const assist of [DEFAULT_ASSIST, 1]) {
    const shut = lift(bike(assist, undefined, id), 45, {});
    const forward = lift(bike(assist, undefined, id), 45, { leanForward: 1 });
    const brake = lift(bike(assist, undefined, id), 48, { rearBrake: 1 });
    note(`${id}, assist ${assist}: front down after ${shut.down.toFixed(2)} s from 45 deg (max ${shut.max.toFixed(0)}), weight forward ${forward.down.toFixed(2)} s, rear brake from 48 deg ${brake.down.toFixed(2)} s; rises at ${shut.fastest.toFixed(0)} deg/s at most`);
    for (const r of [shut, forward, brake]) {
      expect(r.crash).toBeNull();
      expect(r.reached).toBeGreaterThan(0);
      expect(r.down).toBeGreaterThan(0);
    }
    expect(shut.down).toBeLessThan(0.9);
    expect(shut.max).toBeLessThan(55);
    expect(forward.down).toBeLessThan(shut.down);
    expect(brake.down).toBeLessThan(0.7);
    expect(shut.fastest).toBeLessThan(110);
  }
});

test.each([...BIKES.keys()])('%s: a rider 0.25 s behind, with coarse inputs, holds one for 3 s', (id) => {
  for (const kmh of [12, 25]) {
    const b = bike(DEFAULT_ASSIST, undefined, id);
    b.start(0, kmh / 3.6);
    const seen: number[] = [];
    let input: Partial<RiderInput> = {};
    let held = 0;
    let best = 0;
    for (let i = 0; i < 9 * TICK_HZ && !b.sim.view.crashed; i++) {
      seen.push(b.pitch / DEG);
      const nose = seen[Math.max(0, i - 0.25 * TICK_HZ)]!;
      // Changes the inputs only ten times a second, between four settings.
      if (i % (TICK_HZ / 10) === 0)
        input = nose < 25 ? { throttle: 0.9, leanForward: -1 } : nose < 45 ? { throttle: 0.6, leanForward: -0.5 }
          : nose < 60 ? { throttle: 0.2 } : { leanForward: 0.5 };
      const up = !b.step(input).telemetry.frontGrounded && b.pitch > 10 * DEG;
      held = up ? held + DT : 0;
      best = Math.max(best, held);
    }
    note(`${id}, from ${kmh} km/h: held ${best.toFixed(1)} s`);
    expect(b.sim.crashReason).toBeNull();
    expect(best).toBeGreaterThan(3);
  }
});

test.each([...BIKES.keys()])('%s: letting go settles on two wheels; it never parks', (id) => {
  for (const from of [30, 40, 48]) {
    const r = lift(bike(DEFAULT_ASSIST, undefined, id), from, {});
    expect(r.crash, `${from} deg`).toBeNull();
    expect(r.down, `${from} deg`).toBeGreaterThan(0);
    expect(r.down, `${from} deg`).toBeLessThan(2);
  }
});

test.each([...BIKES.keys()])('%s: everything back and flat out holds at the balance point, in every mode, and comes down after', (id) => {
  for (const assist of [0.25, DEFAULT_ASSIST, 1]) {
    const b = bike(assist, undefined, id);
    b.start(0, 20 / 3.6);
    let most = 0;
    for (let t = 0; t < 8 && !b.sim.view.crashed; t += DT) {
      b.step({ throttle: 1, leanForward: -1 });
      most = Math.max(most, b.pitch / DEG);
    }
    note(`${id}, assist ${assist}: flat out holds ${most.toFixed(0)} deg at most`);
    expect(b.sim.crashReason).toBeNull();
    expect(most).toBeGreaterThan(40);
    expect(most).toBeLessThan(75);
    let down = false;
    for (let t = 0; t < 2; t += DT) down = b.step({}).telemetry.frontGrounded;
    expect(down).toBe(true);
    expect(b.sim.crashReason).toBeNull();
  }
});
