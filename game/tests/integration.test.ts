import { expect, test } from 'vitest';
import type { RiderInput } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { BIKES } from '../src/garage/bikes.ts';
import type { Fitted } from '../src/contracts/upgrades.ts';
import { resolveSpec } from '../src/garage/resolve.ts';
import { complete } from '../src/progression/upgrades.ts';
import { createAutoShift } from '../src/sim/autoshift.ts';
import { createBikeSim, flatGround } from '../src/sim/index.ts';
import { createPowertrain } from '../src/sim/powertrain/index.ts';

const idle: RiderInput = {
  throttle: 0, frontBrake: 0, rearBrake: 0, clutch: 0, steer: 0, leanForward: 0,
  leanSide: 0, shiftUp: false, shiftDown: false, pose: 'seated',
};
const make = (id: string, fitted: Fitted = {}, assist = 1) => {
  const spec = resolveSpec(id, fitted);
  const sim = createBikeSim({ spec, ground: flatGround(), powertrain: createPowertrain(spec.powertrain), assist });
  sim.reset({ x: 0, y: 0, z: 0 }, 0);
  return { spec, sim };
};

/** Full throttle with the rider forward, shifting near the limiter. */
function drag(id: string, fitted: Fitted = {}, seconds = 25) {
  // Pro: the only mode that eases no gas.
  const { spec, sim } = make(id, fitted, 0.25);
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

test('gearing changes the real bike the way it promises, and every upgraded bike is quicker and faster', () => {
  const stock = drag('bike-gas-250').top;
  expect(drag('bike-gas-250', { gearing: 'tall' }).top).toBeGreaterThan(stock * 1.03);
  expect(drag('bike-gas-250', { gearing: 'short' }).top).toBeLessThan(stock * 0.97);
  for (const id of BIKES.keys()) {
    const [was, is] = [drag(id), drag(id, complete(id))];
    expect(is.crashed, id).toBe(false);
    expect(is.toSixty, id).toBeLessThan(was.toSixty * 0.97);
    expect(is.top, id).toBeGreaterThan(was.top * 1.02);
  }
});

test.each(['bike-gas-125', 'bike-gas-250', 'bike-gas-450'])('automatic gearbox takes %s through every gear and back without hunting', (id) => {
  const { spec, sim } = make(id);
  const auto = createAutoShift(spec);
  const gears = [1];
  let top = 0;
  const ride = (seconds: number, input: RiderInput) => {
    for (let i = 0; i < seconds * TICK_HZ; i++) {
      const s = sim.step(auto(input, sim.view, 1 / TICK_HZ));
      top = Math.max(top, s.telemetry.speed * 3.6);
      const { gear, stalled } = sim.view.powertrain;
      expect(stalled).toBe(false);
      if (gear !== gears.at(-1)) gears.push(gear);
    }
  };
  ride(25, { ...idle, throttle: 1, leanForward: 0.6 });
  expect(gears).toEqual([1, 2, 3, 4, 5]);
  expect(top).toBeGreaterThan(drag(id).top * 0.97);
  ride(12, { ...idle, frontBrake: 0.3, rearBrake: 0.2 });
  expect(gears).toEqual([1, 2, 3, 4, 5, 4, 3, 2, 1]);
  ride(3, { ...idle, throttle: 1, leanForward: 0.6 });
  expect(sim.view.crashed).toBe(false);
});
