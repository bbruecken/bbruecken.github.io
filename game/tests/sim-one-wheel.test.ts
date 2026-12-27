/** Stoppies at any speed and wheelies ridden with the right stick, from what riders ask for in recordings. */
import { describe, expect, test } from 'vitest';
import type { RiderInput } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { flatGround, groundFromHeight } from '../src/sim/index.ts';
import { bike, cruise, DEG, type Bike } from './sim-rider.ts';

const ids = [...BIKES.keys()];
const MODES = [0.25, 0.5, 1];
const G = 9.81;
const DT = 1 / TICK_HZ;

const rolling = (id: string, assist: number, kmh: number, ground = flatGround()): Bike => {
  const b = bike(assist, ground, id);
  b.start(0, kmh / 3.6);
  for (let i = 0; i < 60; i++) b.step({ throttle: cruise(b, kmh / 3.6) });
  return b;
};
const nose = (b: Bike) => b.pitch / DEG;

describe('stoppies', () => {
  /** Nose-down angles and braking all the way to walking pace. */
  const stop = (b: Bike, input: Partial<RiderInput>) => {
    const down: number[] = [];
    const slowing: number[] = [];
    const z0 = b.sim.view.position.z;
    let up = 0;
    while (b.speed > 1.5 && !b.sim.view.crashed && down.length < 10 * TICK_HZ) {
      const v = b.speed;
      if (!b.step(input).telemetry.rearGrounded) up++;
      down.push(-nose(b));
      slowing.push((v - b.speed) / DT);
    }
    return { down, slowing, distance: b.sim.view.position.z - z0, up: up / down.length, crash: b.sim.crashReason };
  };

  test.each(ids)('%s: full front brake with the stick forward brings the rear up at once, from any speed, and holds it to the stop', (id) => {
    for (const assist of MODES)
      for (const kmh of [40, 60, 85, 100, 110]) {
        const what = `${kmh} km/h, assist ${assist}`;
        const full = stop(rolling(id, assist, kmh), { frontBrake: 1, leanForward: 1 });
        const half = stop(rolling(id, assist, kmh), { frontBrake: 1, leanForward: 0.5 });
        for (const r of [full, half]) {
          expect(r.crash, what).toBeNull();
          expect(r.down[Math.round(0.15 * TICK_HZ)], what).toBeGreaterThan(3.5);
        }
        for (const [r, angle] of [[full, 30], [half, 21]] as const) {
          const held = r.down.slice(Math.round(0.65 * TICK_HZ), -40);
          expect(Math.min(...held), what).toBeGreaterThan(angle - 4);
          expect(Math.max(...r.down), what).toBeLessThan(angle + 4);
          // The brake goes on braking with the rear up.
          const braking = r.slowing.slice(Math.round(0.65 * TICK_HZ), -40);
          expect(braking.reduce((a, c) => a + c, 0) / braking.length, what).toBeGreaterThan(8);
          expect(Math.min(...braking), what).toBeGreaterThan(6);
        }
      }
  });

  test.each(ids)('%s: with the stick at rest the rear only gets light, and it stops as short as ever', (id) => {
    for (const assist of MODES) {
      const r = stop(rolling(id, assist, 80), { frontBrake: 1 });
      expect(r.crash).toBeNull();
      // Fork down and rear light: 8 degrees of that is the fork.
      expect(Math.max(...r.down)).toBeGreaterThan(9);
      expect(Math.max(...r.down)).toBeLessThan(15);
      expect(r.distance).toBeLessThan(assist === 1 ? 26 : 24);
    }
  });

  test.each(ids)('%s: letting go of stick or brake lets it down gently', (id) => {
    for (const off of [{ frontBrake: 1 }, { leanForward: 1 }, {}]) {
      const b = rolling(id, MODES[0]!, 95);
      for (let i = 0; i < 200; i++) b.step({ frontBrake: 1, leanForward: 1 });
      let fastest = 0;
      for (let i = 0; i < 150; i++) fastest = Math.max(fastest, b.step(off).telemetry.pitchRate / DEG);
      expect(-nose(b)).toBeLessThan(16);
      expect(fastest).toBeLessThan(130);
      expect(b.sim.crashReason).toBeNull();
    }
  });

  test('nobody goes over the bars: steered, body to the side, up and down slopes, in any mode', () => {
    for (const id of ids)
      for (const assist of MODES)
        for (const slope of [-0.3, 0, 0.25])
          for (const steer of [0, 0.5, 1])
            for (const leanForward of [0, 1]) {
              const b = bike(assist, groundFromHeight((_x, z) => slope * z, () => 'hardpack'), id);
              b.start(0, 22);
              const h = Math.hypot(1, slope);
              b.sim.launch({ x: 0, y: (22 * slope) / h, z: 22 / h });
              const r = stop(b, { frontBrake: 1, leanForward, steer, leanSide: -steer });
              expect(r.crash, `${id} ${assist}, slope ${slope}, steer ${steer}, body ${leanForward}`).toBeNull();
            }
  });

  test('the bars steer it, gently', () => {
    for (const id of ids)
      for (const way of [1, -1]) {
        const b = rolling(id, MODES[0]!, 90);
        for (let i = 0; i < 150; i++) b.step({ frontBrake: 1, leanForward: 1 });
        for (let i = 0; i < 200; i++) b.step({ frontBrake: 1, leanForward: 1, steer: way });
        const v = b.sim.view.velocity;
        const turned = (way * Math.atan2(v.x, v.z)) / DEG;
        expect(turned, id).toBeGreaterThan(5);
        expect(turned, id).toBeLessThan(45);
        expect(-nose(b), id).toBeGreaterThan(25);
        expect(b.sim.crashReason, id).toBeNull();
      }
  });
});

describe('wheelies', () => {
  /** Pulls one up and has it settle at this much stick. */
  const up = (id: string, assist: number, kmh: number, back: number, gas = 1) => {
    const b = rolling(id, assist, kmh);
    // The first pull starts it; too little stick alone would not.
    for (let i = 0; i < 600 && nose(b) < 15; i++) b.step({ throttle: 1, leanForward: -1 });
    for (let i = 0; i < 1.5 * TICK_HZ; i++) b.step({ throttle: gas, leanForward: -back });
    return b;
  };

  test.each(ids)('%s: how far back the stick is sets the height, whatever the gas, and it stays there', (id) => {
    for (const assist of MODES)
      for (const kmh of [30, 45]) {
        const heights: number[] = [];
        for (const back of [0.4, 0.6, 0.8, 1]) {
          const all: number[] = [];
          for (const gas of [0.5, 1]) {
            const b = up(id, assist, kmh, back, gas);
            for (let i = 0; i < 1.5 * TICK_HZ; i++) {
              expect(b.step({ throttle: gas, leanForward: -back }).telemetry.frontGrounded, `${kmh} km/h, ${back} back`).toBe(false);
              all.push(nose(b));
            }
            expect(b.sim.crashReason).toBeNull();
          }
          expect(Math.max(...all) - Math.min(...all), `${kmh} km/h, ${back} back, assist ${assist}`).toBeLessThan(4);
          heights.push(all.at(-1)!);
        }
        for (let i = 1; i < heights.length; i++) expect(heights[i]! - heights[i - 1]!).toBeGreaterThan(8);
        expect(heights.at(-1)).toBeGreaterThan(50);
        expect(heights.at(-1)).toBeLessThan(62);
      }
  });

  test.each(ids)('%s: stick let go brings the front down smoothly, forward and rear brake fast', (id) => {
    const down = (input: Partial<RiderInput>) => {
      const b = up(id, MODES[0]!, 40, 0.8);
      let t = 0;
      while (t < 3 && !b.step(input).telemetry.frontGrounded) t += DT;
      expect(b.sim.crashReason).toBeNull();
      return t;
    };
    const middle = down({ throttle: 0.5 });
    expect(middle).toBeGreaterThan(0.4);
    expect(middle).toBeLessThan(1.4);
    expect(down({ throttle: 0.5, leanForward: 1 })).toBeLessThan(0.75 * middle);
    expect(down({ throttle: 0.5, leanForward: -0.8, rearBrake: 1 })).toBeLessThan(middle);
  });

  test.each(ids)('%s: the right stick to the side curves it that way, the left stick only turns the bars', (id) => {
    for (const assist of MODES)
      for (const kmh of [35, 55])
        for (const way of [1, -1]) {
          const what = `${kmh} km/h, way ${way}, assist ${assist}`;
          const heading = (b: Bike) => Math.atan2(b.sim.view.velocity.x, b.sim.view.velocity.z);
          const side = up(id, assist, kmh, 0.7, 0.5);
          const from = heading(side);
          let sum = 0;
          let last = from;
          let bend = 0;
          for (let i = 0; i < 2 * TICK_HZ; i++) {
            const s = side.step({ throttle: 0.5, leanForward: -0.7, leanSide: way });
            expect(s.telemetry.frontGrounded, what).toBe(false);
            if (i > TICK_HZ) sum += (way * (heading(side) - last) * side.speed) / DT / TICK_HZ;
            last = heading(side);
            bend = Math.max(bend, Math.abs(s.telemetry.roll) / DEG);
          }
          expect(sum / G, what).toBeGreaterThan(1.3);
          expect(sum / G, what).toBeLessThan(2.1);
          expect(bend, what).toBeLessThan(58);
          // Let go, it rights itself and runs straight.
          for (let i = 0; i < TICK_HZ; i++) side.step({ throttle: 0.5, leanForward: -0.7 });
          const straight = heading(side);
          for (let i = 0; i < TICK_HZ / 2; i++) side.step({ throttle: 0.5, leanForward: -0.7 });
          expect(Math.abs(heading(side) - straight) / DEG, what).toBeLessThan(2.5);
          expect(side.sim.crashReason, what).toBeNull();

          const steered = up(id, assist, kmh, 0.7, 0.5);
          const before = heading(steered);
          for (let i = 0; i < 1.5 * TICK_HZ; i++) {
            const s = steered.step({ throttle: 0.5, leanForward: -0.7, steer: way });
            expect(Math.abs(s.telemetry.roll) / DEG, what).toBeLessThan(2);
          }
          expect(Math.abs(heading(steered) - before) / DEG, what).toBeLessThan(1.5);
          expect(way * steered.sim.view.steerAngle, what).toBeGreaterThan(20 * DEG);
        }
  });

  test.each(MODES)('assist %d: held back and to the side at once, as far as a round stick goes, it still turns quickly', (assist) => {
    const b = up('bike-gas-250', assist, 35, 0.7, 0.5);
    const heading = () => Math.atan2(b.sim.view.velocity.x, b.sim.view.velocity.z);
    let last = heading(), turned = 0;
    for (let i = 0; i < 2 * TICK_HZ; i++) {
      b.step({ throttle: 0.5, leanForward: -0.7, leanSide: 0.7 });
      turned += Math.atan2(Math.sin(heading() - last), Math.cos(heading() - last));
      last = heading();
    }
    expect(b.sim.crashReason).toBeNull();
    // It was 45 before, on every bike.
    expect(turned / DEG).toBeGreaterThan(55);
  });

  test('the front lands with either stick held over without a jerk or a fall', () => {
    for (const id of ids)
      for (const assist of MODES)
        for (const hold of [{ steer: 1 }, { steer: -0.5 }, { leanSide: 1 }, { steer: 1, leanSide: -1 }, { steer: -1, leanSide: -1 }]) {
          const b = up(id, assist, 40, 0.6, 0.6);
          for (let i = 0; i < 100; i++) b.step({ throttle: 0.6, leanForward: -0.6, ...hold });
          let last = b.step({ throttle: 0.4, ...hold }).telemetry.roll;
          let quickest = 0;
          let touched = 0;
          for (let i = 0; i < 2 * TICK_HZ && !b.sim.view.crashed; i++) {
            const t = b.step({ throttle: 0.4, ...hold }).telemetry;
            if (t.frontGrounded) touched++;
            quickest = Math.max(quickest, Math.abs(t.roll - last) / DT / DEG);
            last = t.roll;
          }
          const what = `${id} ${assist} ${JSON.stringify(hold)}`;
          expect(b.sim.crashReason, what).toBeNull();
          expect(touched, what).toBeGreaterThan(TICK_HZ / 2);
          expect(quickest, what).toBeLessThan(260);
        }
  });

  test('a front that gets light out of a corner under gas leaves the steering where it is', () => {
    for (const id of ids)
      for (const kmh of [40, 55, 70])
        for (const leanForward of [0, -0.6]) {
          const b = rolling(id, MODES[0]!, kmh);
          for (let i = 0; i < 200; i++) b.step({ steer: 0.6, throttle: cruise(b, kmh / 3.6) });
          let least = 9;
          let last = Math.atan2(b.sim.view.velocity.x, b.sim.view.velocity.z);
          for (let k = 0; k < 6; k++) {
            for (let i = 0; i < 60; i++) b.step({ steer: 0.6, throttle: 1, leanForward });
            const now = Math.atan2(b.sim.view.velocity.x, b.sim.view.velocity.z);
            least = Math.min(least, (Math.atan2(Math.sin(now - last), Math.cos(now - last)) * b.speed) / 0.25 / G);
            last = now;
          }
          expect(least, `${id} ${kmh} km/h, body ${leanForward}`).toBeGreaterThan(0.35);
          expect(b.sim.crashReason).toBeNull();
        }
  });
});
