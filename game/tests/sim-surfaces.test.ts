/** Every surface has its own feel, crossing between them is smooth, and the help respects the grip that is there. */
import { expect, test } from 'vitest';
import type { Surface } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { resolveSpec } from '../src/garage/resolve.ts';
import { SETTINGS } from '../src/progression/upgrades.ts';
import { BACK_X, FEATURES, LENGTH, locate, pointAt } from '../src/ride/track.ts';
import { createTestTrack, DEFAULT_ASSIST, flatGround, groundFromHeight, TEST_TRACK } from '../src/sim/index.ts';
import { bike, cruise } from './sim-rider.ts';

const DT = 1 / TICK_HZ;
const ALL = ['hardpack', 'loam', 'sand', 'mud', 'grass'] as const satisfies readonly Surface[];
const ids = [...BIKES.keys()];
const on = (id: string, surface: Surface, kmh: number) => {
  const b = bike(DEFAULT_ASSIST, flatGround(surface), id);
  b.start(0, kmh / 3.6);
  return b;
};

test('stopping, launching and coasting differ in the way each surface promises', () => {
  const stop = {} as Record<Surface, number>, launch = { ...stop }, coast = { ...stop };
  for (const s of ALL) {
    const a = on('bike-gas-125', s, 60);
    while (a.speed > 0.4 && !a.sim.view.crashed) a.step({ frontBrake: 1 });
    expect(a.sim.crashReason, s).toBeNull();
    stop[s] = a.sim.view.position.z;
    // The quickest start a rider can find: where the body belongs depends on the grip.
    launch[s] = Infinity;
    for (const leanForward of [0, 0.5, 1])
      for (const throttle of [0.6, 0.7, 0.8, 0.9, 1]) {
        // Pro, where the ground sets the limit and not the help.
        const b = bike(0.25, flatGround(s), 'bike-gas-125');
        b.start(0, 0);
        let took = 0;
        for (; b.speed < 60 / 3.6 && took < 20; took += DT) b.step({ throttle, leanForward });
        if (!b.sim.view.crashed) launch[s] = Math.min(launch[s], took);
      }
    const c = on('bike-gas-125', s, 60);
    for (let i = 0; i < 3 * TICK_HZ; i++) c.step({ clutch: 1 });
    coast[s] = 60 - c.speed * 3.6;
  }
  expect(stop.loam).toBeLessThan(stop.hardpack);
  expect(stop.hardpack).toBeLessThan(stop.grass);
  expect(stop.grass).toBeLessThan(stop.sand);
  expect(stop.sand).toBeLessThan(stop.mud);
  expect(launch.loam).toBeLessThan(launch.hardpack * 1.1);
  expect(launch.mud).toBeGreaterThan(launch.grass * 1.1);
  expect(coast.sand).toBeGreaterThan(coast.mud);
  expect(coast.mud).toBeGreaterThan(coast.loam);
  expect(coast.loam).toBeGreaterThan(coast.hardpack);
});

test('each special tire is the best one on its own surface', () => {
  const tread = SETTINGS.find((s) => s.id === 'tread')!.options.map((o) => o.id);
  for (const s of ['hardpack', 'sand', 'mud'] as const) {
    const grip = (id: string) => resolveSpec('bike-gas-125', { tread: id }).rear.wheel.grip[s];
    expect(tread.reduce((a, b) => (grip(b) > grip(a) ? b : a))).toBe(s);
  }
});

test.each(ids)('%s: brake and stick at the default stay within what every surface gives', (id) => {
  for (const s of ALL)
    for (const kmh of [40, 60, 90])
      for (const steer of [0, 0.4, 0.75]) {
        const b = on(id, s, kmh);
        for (let i = 0; i < 6 * TICK_HZ && !b.sim.view.crashed && b.speed > 1; i++)
          b.step(i < TICK_HZ ? { steer, throttle: cruise(b, kmh / 3.6) } : { frontBrake: 1 });
        expect(b.sim.crashReason, `${s} ${kmh}, stick ${steer}`).toBeNull();
      }
}, 180_000);

test.each(ids)('%s: crossing to another surface while leaned, braking or on the gas does not throw the rider', (id) => {
  for (const from of ALL)
    for (const to of ALL) {
      if (from === to) continue;
      const ground = groundFromHeight(() => 0, (_x, z) => (z < 60 ? from : to));
      for (const kmh of [35, 60, 85])
        for (const [steer, then] of [[0.5, {}], [0.7, {}], [0, { frontBrake: 1 }], [0.4, { throttle: 0.8 }]] as const) {
          const b = bike(DEFAULT_ASSIST, ground, id);
          const v = kmh / 3.6;
          b.start(10, v);
          for (let i = 0; i < 6 * TICK_HZ && !b.sim.view.crashed; i++) {
            const { z } = b.sim.view.position;
            b.step({ steer: z > 60 - v ? steer : 0, throttle: cruise(b, v), ...(z > 58 ? then : {}) });
          }
          expect(b.sim.crashReason, `${from} to ${to} at ${kmh}, stick ${steer} ${JSON.stringify(then)}`).toBeNull();
        }
    }
}, 180_000);

test('drag builds up over about a wheel, not in one step', () => {
  const b = bike(DEFAULT_ASSIST, groundFromHeight(() => 0, (_x, z) => (z < 20 ? 'hardpack' : 'sand')));
  b.start(0, 12);
  let last = b.speed;
  const loss: number[] = [];
  while (b.sim.view.position.z < 24) {
    b.step({ clutch: 1 });
    loss.push(last - b.speed);
    last = b.speed;
  }
  const most = Math.max(...loss);
  const steps = loss.slice(1).map((l, i) => Math.abs(l - loss[i]!));
  expect(Math.max(...steps)).toBeLessThan(most / 3);
});

test('the way back runs over all five surfaces, and nothing before the berm exit changed', () => {
  const track = createTestTrack();
  const { startZ, length, order } = TEST_TRACK.surfaces;
  order.forEach((s, i) => {
    for (const into of [1, length / 2, length - 1]) {
      expect(track.surface(BACK_X, startZ - i * length - into)).toBe(s);
      expect(track.height(BACK_X, startZ - i * length - into)).toBe(0);
    }
  });
  for (let z = 0; z < 325; z += 5) expect(track.surface(0, z)).toBe('hardpack');
  const spot = pointAt(FEATURES.find((f) => f.id === 'surfaces')!.s);
  expect(spot.x).toBe(BACK_X);
  expect(spot.z).toBeGreaterThan(startZ + 5);
  expect(locate(BACK_X, 0).s).toBeCloseTo(LENGTH, 6);
});
