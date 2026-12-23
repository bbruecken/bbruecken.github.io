import { expect, test } from 'vitest';
import type { RiderInput } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { resolveSpec } from '../src/garage/resolve.ts';
import { createBikeSim, flatGround } from '../src/sim/index.ts';
import { createPowertrain } from '../src/sim/powertrain/index.ts';

const idle: RiderInput = {
  throttle: 0, frontBrake: 0, rearBrake: 0, clutch: 0, steer: 0, leanForward: 0,
  leanSide: 0, shiftUp: false, shiftDown: false, pose: 'seated',
};
const make = (id: string, parts: string[] = [], assist = 1) => {
  const spec = resolveSpec(id, parts);
  const sim = createBikeSim({ spec, ground: flatGround(), powertrain: createPowertrain(spec.powertrain), assist });
  sim.reset({ x: 0, y: 0, z: 0 }, 0);
  return { spec, sim };
};

/** Full throttle with the rider forward, shifting near the limiter. */
function drag(id: string, parts: string[] = [], seconds = 25) {
  const { spec, sim } = make(id, parts);
  const limit = spec.powertrain.limitRpm;
  let toSixty = 0, speed = 0, crashed = false, sinceShift = 1;
  for (let i = 0; i < seconds * TICK_HZ; i++) {
    sinceShift += 1 / TICK_HZ;
    const pt = sim.view.powertrain;
    const shiftUp = pt.kind === 'gas' && pt.rpm > limit * 0.95 && pt.gear < 5 && sinceShift > 0.3 && speed > pt.gear * 4;
    if (shiftUp) sinceShift = 0;
    const s = sim.step({ ...idle, throttle: 1, leanForward: 0.6, shiftUp });
    speed = s.telemetry.speed;
    crashed ||= sim.view.crashed;
    if (!toSixty && speed >= 60 / 3.6) toSixty = i / TICK_HZ;
  }
  return { toSixty, top: speed * 3.6, crashed };
}

test.each([...BIKES.keys()])('%s rides, settles and stops with its real engine', (id) => {
  const r = drag(id);
  console.log(id, r.toSixty.toFixed(2), 's to 60,', r.top.toFixed(0), 'km/h top');
  expect(r.crashed).toBe(false);
  expect(r.toSixty).toBeGreaterThan(1.8);
  expect(r.toSixty).toBeLessThan(4.5);
  expect(r.top).toBeGreaterThan(85);
  expect(r.top).toBeLessThan(150);

  const { sim } = make(id);
  for (let i = 0; i < 5 * TICK_HZ; i++) sim.step(idle);
  expect(Math.hypot(sim.view.velocity.x, sim.view.velocity.z)).toBeLessThan(0.02);
  expect(sim.view.crashed).toBe(false);
});

test('gearing and motor parts change the real bike the way they promise', () => {
  const stock = drag('bike-gas-250').top;
  expect(drag('bike-gas-250', ['sprocket-tall']).top).toBeGreaterThan(stock * 1.03);
  expect(drag('bike-gas-250', ['sprocket-short']).top).toBeLessThan(stock * 0.97);
  expect(drag('bike-electric-mx', ['motor-high-torque']).top).toBeLessThan(drag('bike-electric-mx').top * 0.98);
});
