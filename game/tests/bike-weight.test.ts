/** The five bikes are told apart by weight and top speed: what the light ones do quicker, the heavy ones do slower. */
import { expect, test } from 'vitest';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { flatGround } from '../src/sim/index.ts';
import { bike, cruise } from './sim-rider.ts';

const byWeight = [...BIKES.values()].sort((a, b) => a.mass - b.mass).map((b) => b.id);
const rolling = (id: string, kmh: number) => {
  const b = bike(0.25, flatGround('hardpack'), id);
  b.start(0, kmh / 3.6);
  for (let i = 0; i < 60; i++) b.step({ throttle: cruise(b, kmh / 3.6) });
  return b;
};

test('gas bikes and electric ones each go from light and slower to heavy and faster', () => {
  const top = (id: string) => {
    const b = rolling(id, 40);
    let most = 0;
    for (let i = 0; i < 14 * TICK_HZ; i++) {
      b.step({ throttle: 1, leanForward: 0.5 });
      most = Math.max(most, b.speed * 3.6);
    }
    return most;
  };
  const gas = ['bike-gas-125', 'bike-gas-250', 'bike-gas-450'], electric = ['bike-electric-mx', 'bike-electric-pro'];
  for (const line of [gas, electric]) {
    const mass = line.map((id) => BIKES.get(id)!.mass), speed = line.map(top);
    for (let i = 1; i < line.length; i++) {
      expect(mass[i]! - mass[i - 1]!, line[i]).toBeGreaterThan(8);
      expect(speed[i]! - speed[i - 1]!, line[i]).toBeGreaterThan(12);
    }
  }
});

test('the heavier the bike, the longer from one side to the other and the lower the hop, but none is a truck', () => {
  const over = (id: string) => {
    const b = rolling(id, 60);
    for (let i = 0; i < TICK_HZ; i++) b.step({ steer: 1, throttle: cruise(b, 60 / 3.6) });
    let ticks = 1;
    while (b.step({ steer: -1, throttle: cruise(b, 60 / 3.6) }).telemetry.roll < 0.6 && ticks < 480) ticks++;
    expect(b.sim.crashReason, id).toBeNull();
    return ticks / TICK_HZ;
  };
  const hop = (id: string) => {
    const b = rolling(id, 30), from = b.sim.view.position.y;
    let up = 0;
    for (let i = 0; i < TICK_HZ; i++) {
      b.step({ throttle: 0.15, leanForward: i < 40 ? -1 : i < 100 ? 1 : 0 });
      up = Math.max(up, b.sim.view.position.y - from);
    }
    return up;
  };
  const times = byWeight.map(over), hops = byWeight.map(hop);
  for (let i = 1; i < byWeight.length; i++) {
    expect(times[i], byWeight[i]).toBeGreaterThan(times[i - 1]!);
    expect(hops[i], byWeight[i]).toBeLessThan(hops[i - 1]!);
  }
  expect(times.at(-1)! / times[0]!).toBeLessThan(1.5);
  expect(hops.at(-1)).toBeGreaterThan(0.25);
});
