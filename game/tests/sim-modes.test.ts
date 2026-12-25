/** Training wheels, Weekend rider and Pro: one bike, different help. And what riding right or wrong is worth. */
import { describe, expect, test } from 'vitest';
import type { RiderInput, Surface } from '../src/contracts/bike.ts';
import type { Ground } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { DEFAULT_ASSIST, flatGround, RIDE_MODES } from '../src/sim/index.ts';
import { supercross } from '../src/maps/supercross.ts';
import { bike, cruise, DEG } from './sim-rider.ts';

const DT = 1 / TICK_HZ;
const ids = ['bike-gas-125', 'bike-gas-250', 'bike-gas-450', 'bike-electric-mx', 'bike-electric-pro'];
const [TRAINING, WEEKEND, PRO] = ['training', 'weekend', 'pro'].map((id) => RIDE_MODES.find((m) => m.id === id)!.assist) as [number, number, number];
type Input = Partial<RiderInput>;

test('the three modes are points on the one assist scale, and the default is Weekend', () => {
  expect(TRAINING).toBe(1);
  expect(WEEKEND).toBe(DEFAULT_ASSIST);
  expect(PRO).toBeLessThan(0.4);
  expect(PRO).toBeGreaterThan(0);
});

/** Put down on flat ground at a set attitude, falling as fast as a drop of `height` makes it. */
function slam(assist: number, id: string, surface: Surface, height: number, kmh: number, nose: number, yaw = 0, input: Input = {}) {
  let slope = Math.tan(nose * DEG);
  let low = 0;
  const ground: Ground = {
    height: (_x: number, z: number) => slope * z + low,
    normal: () => ({ x: 0, y: 1 / Math.hypot(1, slope), z: -slope / Math.hypot(1, slope) }),
    surface: () => surface,
  } as Ground;
  const b = bike(assist, ground, id);
  b.sim.reset({ x: 0, y: 0, z: 0 }, 0);
  slope = 0;
  low = -5;
  const v = kmh / 3.6;
  b.sim.launch({ x: v * Math.sin(yaw * DEG), y: -Math.sqrt(2 * 9.81 * height), z: v * Math.cos(yaw * DEG) });
  let down = -1;
  let kept = 0;
  for (let i = 0; i < 3 * TICK_HZ; i++) {
    const { frontGrounded, rearGrounded } = b.step(input).telemetry;
    if (down < 0 && (frontGrounded || rearGrounded)) down = i;
    if (i === down + 0.3 * TICK_HZ) kept = b.speed / v;
  }
  return { kept, crash: b.sim.crashReason };
}

describe('hard landings on the flat', () => {
  test.each(['hardpack', 'loam'] as const)('%s: a sensible angle is ridden away with most of the speed, in every mode', (surface) => {
    for (const id of ids)
      for (const assist of [TRAINING, WEEKEND, PRO])
        for (const height of [3, 5, 7])
          for (const nose of [-10, 0, 20]) {
            const what = `${id}, assist ${assist}, ${height} m, nose ${nose}`;
            const free = slam(assist, id, surface, height, 60, nose);
            expect(free.crash, what).toBeNull();
            expect(free.kept, what).toBeGreaterThan(0.65);
            // Grabbing the front as it lands is for Pro riders to regret.
            if (assist !== PRO) expect(slam(assist, id, surface, height, 60, nose, 0, { frontBrake: 1 }).crash, `${what}, braking`).toBeNull();
          }
  }, 180_000);

  test('one the rider steers into the ground is not, and Pro forgives least', () => {
    for (const id of ids) {
      // Left alone the bike rights itself; held forward with the front brake on it does not.
      expect(slam(PRO, id, 'loam', 5, 60, -45).crash, id).toBeNull();
      expect(slam(PRO, id, 'loam', 5, 60, -45, 0, { frontBrake: 1, leanForward: 1 }).crash, id).not.toBeNull();
      expect(slam(WEEKEND, id, 'loam', 5, 60, -45).crash, id).toBeNull();
      expect(slam(TRAINING, id, 'loam', 5, 60, -45, 0, { frontBrake: 1 }).crash, id).toBeNull();
    }
  });
});

test('weight decides the traction: body a little back drives harder on slippery ground, body forward less', () => {
  const drive = (id: string, surface: Surface, leanForward: number) => {
    let best = 0;
    for (let throttle = 0.3; throttle <= 1; throttle += 0.1) {
      const b = bike(WEEKEND, flatGround(surface), id);
      b.start(0, 15 / 3.6);
      for (let t = 0; t < 0.4; t += DT) b.step({ leanForward, throttle: 0.2 });
      const from = b.speed;
      for (let t = 0; t < 0.8; t += DT) b.step({ leanForward, throttle });
      if (!b.sim.view.crashed) best = Math.max(best, (b.speed - from) / 0.8);
    }
    return best;
  };
  for (const id of ids)
    for (const surface of ['sand', 'mud'] as const)
      expect(drive(id, surface, -0.3) / drive(id, surface, 1), `${id} ${surface}`).toBeGreaterThan(1.02);
});

test('in a flat corner the body belongs outside, left and right alike', () => {
  /** Hardest turning held for two seconds, in g, over a range of sticks. */
  const best = (id: string, way: number, leanSide: number) => {
    let most = 0;
    for (const stick of [0.6, 0.8, 1]) {
      const b = bike(WEEKEND, flatGround('hardpack'), id);
      b.start(0, 55 / 3.6);
      let sum = 0;
      let last = b.sim.view.velocity;
      for (let i = 0; i < 4 * TICK_HZ && !b.sim.view.crashed; i++) {
        b.step({ steer: way * stick, leanSide: -way * leanSide, throttle: cruise(b, 55 / 3.6) });
        const v = b.sim.view.velocity;
        if (i > 2 * TICK_HZ) sum += Math.hypot(v.x - last.x, v.z - last.z) * TICK_HZ;
        last = v;
      }
      if (!b.sim.view.crashed && b.speed > 45 / 3.6) most = Math.max(most, sum / (2 * TICK_HZ) / 9.81);
    }
    return most;
  };
  for (const id of ids)
    for (const way of [1, -1]) {
      const middle = best(id, way, 0);
      expect(best(id, way, 1) / middle, `${id} ${way} outside`).toBeGreaterThan(1.3);
      // The wrong side costs next to nothing.
      const inside = best(id, way, -1) / middle;
      expect(inside, `${id} ${way} inside`).toBeLessThan(1);
      expect(inside, `${id} ${way} inside`).toBeGreaterThan(0.92);
    }
}, 180_000);

describe('the nose in the air on Pro', () => {
  /** Nose after a flight of 1.3 s that begins with the nose falling at `rate`, degrees a second; the rider answers after 0.3 s. */
  const flight = (id: string, rate: number, answer: Input) => {
    const b = bike(PRO, flatGround('loam'), id);
    b.sim.reset({ x: 0, y: 9, z: 0 }, 0);
    b.sim.launch({ x: 0, y: 3, z: 13 }, { x: rate * DEG, y: 0, z: 0 });
    for (let t = 0; t < 1.3; t += DT) b.step(t < 0.3 ? {} : answer);
    return b.pitch / DEG;
  };
  test.each(ids)('%s: a dive rights itself, gas and body back lift it more, the brake holds it down', (id) => {
    const alone = flight(id, 60, {});
    expect(alone).toBeGreaterThan(-28);
    expect(flight(id, 60, { throttle: 1 })).toBeGreaterThan(alone + 5);
    expect(flight(id, 60, { leanForward: -1 })).toBeGreaterThan(alone + 20);
    expect(flight(id, 60, { rearBrake: 1 })).toBeLessThan(alone - 5);
    // Held all the way, gas alone does not loop it.
    expect(Math.abs(flight(id, 0, { throttle: 1 }))).toBeLessThan(35);
  });
});

test('coming down on supercross faces and between them does not throw a Weekend rider over the front', () => {
  const { map } = supercross();
  // Only the ground: with nobody steering, a bale beside a bend would be hit.
  const { solids: _, ...bare } = map.ground;
  for (let s = 0; s < 590; s += 8)
    for (const throttle of [0, 1]) {
      const p = map.route.at(s);
      const [sin, cos] = [Math.sin(p.heading), Math.cos(p.heading)];
      const slope = Math.tan(5 * DEG);
      const top = map.ground.height(p.x, p.z) + 1.4;
      let held = true;
      const ground: Ground = {
        ...bare,
        height: (x: number, z: number) => (held ? top + ((x - p.x) * sin + (z - p.z) * cos) * slope : map.ground.height(x, z)),
        normal: (x: number, z: number) => {
          const l = Math.hypot(1, slope);
          return held ? { x: (-slope * sin) / l, y: 1 / l, z: (-slope * cos) / l } : map.ground.normal(x, z);
        },
      };
      const b = bike(WEEKEND, ground, 'bike-gas-125');
      b.sim.reset({ x: p.x, y: top, z: p.z }, p.heading);
      held = false;
      b.sim.launch({ x: (58 / 3.6) * sin, y: -1.5, z: (58 / 3.6) * cos });
      for (let t = 0; t < 1.6 && !b.sim.view.crashed; t += DT) b.step({ throttle: t > 0.4 ? throttle : 0 });
      expect(b.sim.crashReason, `at ${s} m, gas ${throttle}`).toBeNull();
    }
});
