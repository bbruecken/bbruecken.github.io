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

/** Seconds from the stick going over to the fall, or Infinity; and whether a tyre let go before it. */
function hold(assist: number, id: string, surface: Surface, kmh: number, steer: number, until = Infinity) {
  const b = bike(assist, flatGround(surface), id);
  b.start(0, kmh / 3.6);
  for (let t = 0; t < 0.5; t += DT) b.step({ throttle: cruise(b, kmh / 3.6) });
  let slid = false;
  for (let t = 0; t < 5; t += DT) {
    b.step({ steer: t < until ? steer : 0, throttle: 0.4 });
    slid ||= Math.max(b.sim.tyres.front.gripUsed, b.sim.tyres.rear.gripUsed) > 0.97;
    if (b.sim.view.crashed) return { fell: t, slid };
  }
  return { fell: Infinity, slid };
}

describe('turning too sharp at 60 km/h', () => {
  test.each(['hardpack', 'loam'] as const)('%s: never on training wheels, after a slide in Weekend, at once in Pro', (surface) => {
    for (const id of ids) {
      expect(hold(TRAINING, id, surface, 60, 1).fell, id).toBe(Infinity);
      const weekend = hold(WEEKEND, id, surface, 60, 1);
      expect(weekend.fell, id).toBeLessThan(4);
      expect(weekend.fell, id).toBeGreaterThan(0.8);
      expect(weekend.slid, id).toBe(true);
      const pro = hold(PRO, id, surface, 60, 1);
      // The 125 on hardpack spins its rear loose equally soon in both.
      expect(pro.fell, id).toBeLessThan(weekend.fell + 0.05);
      expect(pro.fell, id).toBeLessThan(1.5);
      expect(pro.slid, id).toBe(true);
      // Within the grip nobody falls, and a flick let go again does not count.
      for (const assist of [WEEKEND, PRO]) expect(hold(assist, id, surface, 60, 0.45).fell, id).toBe(Infinity);
      expect(hold(WEEKEND, id, surface, 60, 1, 0.3).fell, id).toBe(Infinity);
    }
  });
});

/** A power slide to `angle`, then let go at once or eased out over 0.6 s. Roll to the far side, degrees. */
function letGo(assist: number, id: string, eased: boolean) {
  const b = bike(assist, flatGround('hardpack'), id);
  b.start(0, 43 / 3.6);
  let out = 0;
  for (let t = 0; t < 2 && out < 33; t += DT) out = b.step({ throttle: 1, steer: 1 }).telemetry.yawOffset / DEG;
  if (out < 33) return null;
  let far = 0;
  for (let t = 0; t < 1.5 && !b.sim.view.crashed; t += DT) {
    const f = eased ? Math.max(0, 1 - t / 0.6) : 0;
    const now = b.step({ throttle: 0.8 * f, steer: 0.3 * f - (eased ? 0.3 * out * DEG : 0) }).telemetry;
    out = now.yawOffset / DEG;
    far = Math.max(far, now.roll / DEG);
  }
  return { far, crash: b.sim.crashReason };
}

test('letting go of a big slide snaps back: hard in Pro, less in Weekend, and easing it out is clean', () => {
  let tried = 0;
  for (const id of ids) {
    const [pro, weekend, training] = [PRO, WEEKEND, TRAINING].map((a) => letGo(a, id, false));
    if (!pro || !weekend || !training) continue; // not every bike slides that far
    tried++;
    expect(pro.far, id).toBeGreaterThan(15);
    expect(weekend.far, id).toBeLessThan(pro.far);
    expect(training.far, id).toBeLessThan(5);
    expect(weekend.crash, id).toBeNull();
    const eased = letGo(PRO, id, true)!;
    expect(eased.crash, id).toBeNull();
    expect(eased.far, id).toBeLessThan(5);
  }
  expect(tried).toBeGreaterThan(1);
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
  }, 60_000);

  test('a clearly wrong one is not, and Pro forgives least', () => {
    for (const id of ids) {
      // Nose-down at the start of the fall: the help levels it out, Pro has none.
      expect(slam(PRO, id, 'loam', 7, 60, -40).crash, id).not.toBeNull();
      expect(slam(WEEKEND, id, 'loam', 7, 60, -40).crash, id).toBeNull();
      // With the front brake held in the air it stays down, which Weekend does not save.
      expect(slam(WEEKEND, id, 'loam', 5, 60, -45, 0, { frontBrake: 1 }).crash, id).not.toBeNull();
      expect(slam(TRAINING, id, 'loam', 5, 60, -45, 0, { frontBrake: 1 }).crash, id).toBeNull();
    }
  });
});

test('weight decides the traction: body back drives harder on slippery ground, body forward spins', () => {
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
    for (const surface of ['sand', 'mud', 'grass'] as const)
      expect(drive(id, surface, -0.9) / drive(id, surface, 1), `${id} ${surface}`).toBeGreaterThan(1.2);
});

test('in a flat corner the body belongs outside, left and right alike', () => {
  /** Hardest turning held for two seconds, in g, over a range of sticks. */
  const best = (id: string, way: number, leanSide: number) => {
    let most = 0;
    for (let stick = 0.6; stick <= 0.95; stick += 0.05) {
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
      expect(best(id, way, 1) / middle, `${id} ${way} outside`).toBeGreaterThan(1.08);
      expect(best(id, way, -1) / middle, `${id} ${way} inside`).toBeLessThan(0.94);
    }
}, 60_000);

test('Pro at 45 km/h: held at full stick it goes down, but a slide eased after 0.3 s is saved', () => {
  let saved = 0;
  let tried = 0;
  for (const id of ids)
    for (const surface of ['hardpack', 'loam'] as const)
      for (const eased of [true, false]) {
        const b = bike(PRO, flatGround(surface), id);
        b.start(0, 45 / 3.6);
        for (let t = 0; t < 0.25; t += DT) b.step({ throttle: cruise(b, 45 / 3.6) });
        let sliding = 0;
        for (let t = 0; t < 5 && !b.sim.view.crashed; t += DT) {
          if (sliding > 0 || (t > 0.4 && Math.max(b.sim.tyres.front.gripUsed, b.sim.tyres.rear.gripUsed) > 0.995)) sliding += DT;
          b.step({ steer: eased && sliding > 0.3 ? 0.3 : 1, throttle: 0.45 });
        }
        if (!eased) expect(b.sim.crashReason, `${id} ${surface}, held`).not.toBeNull();
        else {
          tried++;
          if (!b.sim.view.crashed) saved++;
        }
      }
  expect(saved / tried).toBeGreaterThanOrEqual(0.7);
});

describe('the nose in the air on Pro', () => {
  /** Nose after a flight of 1.3 s that begins with the nose falling at `rate`, degrees a second; the rider answers after 0.3 s. */
  const flight = (id: string, rate: number, answer: Input) => {
    const b = bike(PRO, flatGround('loam'), id);
    b.sim.reset({ x: 0, y: 9, z: 0 }, 0);
    b.sim.launch({ x: 0, y: 3, z: 13 }, { x: rate * DEG, y: 0, z: 0 });
    for (let t = 0; t < 1.3; t += DT) b.step(t < 0.3 ? {} : answer);
    return b.pitch / DEG;
  };
  test.each(ids)('%s: a dive slows down by itself, gas and body back lift it, the brake drops it', (id) => {
    const alone = flight(id, 60, {});
    expect(alone).toBeGreaterThan(-28);
    expect(flight(id, 60, { throttle: 1 })).toBeGreaterThan(alone + 15);
    expect(flight(id, 60, { leanForward: -1 })).toBeGreaterThan(alone + 20);
    expect(flight(id, 60, { rearBrake: 1 })).toBeLessThan(alone - 8);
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
