import { describe, expect, test } from 'vitest';
import type { ElectricSpec, GasSpec, PowertrainInput, PowertrainModel } from '../src/contracts/bike.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { resolveSpec } from '../src/garage/resolve.ts';
import { createPowertrain, torqueAt } from '../src/sim/powertrain/index.ts';
import { drive, DT } from './powertrain-harness.ts';

const GAS = ['bike-gas-125', 'bike-gas-250', 'bike-gas-450'];
const ELECTRIC = ['bike-electric-mx', 'bike-electric-pro'];
const gas = (id: string) => resolveSpec(id, []).powertrain as GasSpec;
const electric = (id: string) => resolveSpec(id, []).powertrain as ElectricSpec;

const input = (over: Partial<PowertrainInput> = {}): PowertrainInput => ({
  dt: DT, throttle: 0, clutch: 0, shiftUp: false, shiftDown: false, wheelSpeed: 0, ...over,
});
/** Holds the same input for some seconds and returns the last torque. */
function hold(pt: PowertrainModel, seconds: number, over: Partial<PowertrainInput> = {}): number {
  let torque = 0;
  for (let i = 0; i < Math.round(seconds / DT); i++) torque = pt.step(input(over));
  return torque;
}
function toGear(pt: PowertrainModel, gear: number): void {
  while (pt.state.gear < gear) pt.step(input({ shiftUp: true, clutch: 1 }));
  while (pt.state.gear > gear) pt.step(input({ shiftDown: true, clutch: 1 }));
}

test('torque curve is interpolated and held flat outside its ends', () => {
  const curve = [[1000, 10], [3000, 30]] as const;
  expect([500, 1000, 1500, 3000, 9000].map((r) => torqueAt(curve, r))).toEqual([10, 10, 15, 30, 30]);
});

describe('performance on the straight', () => {
  const stock = (id: string) => drive(resolveSpec(id, []), [60, 100]);
  const results = new Map([...BIKES.keys()].map((id) => [id, stock(id)]));
  const ranges: Record<string, { zeroToSixty: [number, number]; top: [number, number] }> = {
    'bike-gas-125': { zeroToSixty: [2.8, 3.8], top: [100, 118] },
    'bike-electric-mx': { zeroToSixty: [2.4, 3.3], top: [105, 122] },
    'bike-gas-250': { zeroToSixty: [2.7, 3.7], top: [112, 130] },
    'bike-electric-pro': { zeroToSixty: [2.4, 3.3], top: [115, 132] },
    'bike-gas-450': { zeroToSixty: [2.5, 3.5], top: [126, 145] },
  };

  test.each(Object.keys(ranges))('%s is plausible and never stalls', (id) => {
    const r = results.get(id)!;
    const { zeroToSixty, top } = ranges[id]!;
    expect(r.times[0]).toBeGreaterThan(zeroToSixty[0]);
    expect(r.times[0]).toBeLessThan(zeroToSixty[1]);
    expect(r.top).toBeGreaterThan(top[0]);
    expect(r.top).toBeLessThan(top[1]);
    expect(r.stalls).toBe(0);
  });

  test('classes are ordered', () => {
    const top = (id: string) => results.get(id)!.top;
    const toHundred = (id: string) => results.get(id)!.times[1]!;
    expect(top('bike-gas-125')).toBeLessThan(top('bike-gas-250'));
    expect(top('bike-gas-250')).toBeLessThan(top('bike-gas-450'));
    expect(top('bike-electric-mx')).toBeLessThan(top('bike-electric-pro'));
    expect(toHundred('bike-gas-450')).toBeLessThan(toHundred('bike-gas-250'));
    expect(toHundred('bike-gas-250')).toBeLessThan(toHundred('bike-gas-125'));
    expect(toHundred('bike-electric-pro')).toBeLessThan(toHundred('bike-electric-mx'));
  });
});

describe('gas', () => {
  test.each(GAS)('%s launches in first from rest, with any throttle, against a held wheel', (id) => {
    for (const throttle of [0.15, 0.5, 1]) {
      const pt = createPowertrain(gas(id));
      const torque = hold(pt, 3, { throttle });
      expect(pt.state.stalled).toBe(false);
      expect(torque).toBeGreaterThan(30);
    }
  });

  test.each(GAS)('%s can be braked to a stop in any gear without stalling or creeping', (id) => {
    const spec = gas(id);
    for (let gear = 1; gear <= spec.gears.length; gear++) {
      const pt = createPowertrain(spec);
      toGear(pt, gear);
      for (let w = 40; w > 0; w -= 40 * DT) pt.step(input({ wheelSpeed: w }));
      expect(hold(pt, 2)).toBeCloseTo(0, 5);
      expect(pt.state.stalled).toBe(false);
      expect(pt.state.rpm).toBeGreaterThan(spec.idleRpm * 0.95);
    }
  });

  test.each(GAS)('%s stalls in top gear at a crawl, and restarts with clutch and throttle', (id) => {
    const pt = createPowertrain(gas(id));
    toGear(pt, 5);
    hold(pt, 1, { throttle: 1, wheelSpeed: 1 });
    expect(pt.state).toMatchObject({ stalled: true, rpm: 0 });
    // Compression holds a rolling wheel back and does nothing to a still one.
    expect(pt.step(input({ wheelSpeed: 5 }))).toBeLessThan(0);
    expect(pt.step(input())).toBeCloseTo(0);
    expect(hold(pt, 0.5, { clutch: 1 })).toBeCloseTo(0);
    expect(pt.state.stalled).toBe(true);
    hold(pt, 0.1, { clutch: 1, throttle: 0.5 });
    expect(pt.state.stalled).toBe(false);
  });

  test('gears change one at a time and stay in the box', () => {
    const pt = createPowertrain(gas('bike-gas-250'));
    for (let i = 0; i < 9; i++) pt.step(input({ shiftUp: true }));
    expect(pt.state.gear).toBe(5);
    for (let i = 0; i < 9; i++) pt.step(input({ shiftDown: true }));
    expect(pt.state.gear).toBe(1);
  });

  test('a lower gear gives more wheel torque at the same engine speed', () => {
    const spec = gas('bike-gas-450');
    const at = (gear: number) => {
      const pt = createPowertrain(spec);
      toGear(pt, gear);
      return hold(pt, 1, { throttle: 1, wheelSpeed: (7000 * Math.PI) / 30 / spec.gears[gear - 1]! });
    };
    expect(at(1) / at(5)).toBeCloseTo(spec.gears[0]! / spec.gears[4]!, 1);
    expect(at(5)).toBeCloseTo(51 * spec.gears[4]! * 0.92, 0);
  });

  test('engine braking is negative and grows with rpm', () => {
    const spec = gas('bike-gas-450');
    const at = (rpm: number) => {
      const pt = createPowertrain(spec);
      return hold(pt, 1, { wheelSpeed: (rpm * Math.PI) / 30 / spec.gears[0]! });
    };
    expect(at(5000)).toBeLessThan(-50);
    expect(at(10000)).toBeLessThan(at(5000) * 1.8);
  });

  test('throttle response lags', () => {
    const pt = createPowertrain(gas('bike-gas-450'));
    const wheelSpeed = (7000 * Math.PI) / 30 / gas('bike-gas-450').gears[0]!;
    hold(pt, 1, { wheelSpeed });
    const early = hold(pt, 0.03, { throttle: 1, wheelSpeed });
    const late = hold(pt, 1, { throttle: 1, wheelSpeed });
    expect(early).toBeLessThan(late * 0.6);
  });

  test('the limiter holds a free engine at the limit', () => {
    const pt = createPowertrain(gas('bike-gas-250'));
    for (let i = 0; i < 2 / DT; i++) {
      pt.step(input({ throttle: 1, clutch: 1 }));
      expect(pt.state.rpm).toBeLessThan(13600);
    }
    expect(pt.state.rpm).toBeGreaterThan(13200);
  });

  test('dumping the clutch with revs passes more than the engine alone makes, more with a billet clutch', () => {
    const peak = (parts: string[]) => {
      const spec = resolveSpec('bike-gas-450', parts).powertrain as GasSpec;
      const pt = createPowertrain(spec);
      hold(pt, 1.5, { throttle: 1, clutch: 1 });
      let best = 0;
      for (let i = 0; i < 0.3 / DT; i++) best = Math.max(best, pt.step(input({ throttle: 1 })));
      return best / (spec.gears[0]! * 0.92);
    };
    expect(peak([])).toBeCloseTo(62, 0);
    expect(peak(['clutch-billet'])).toBeCloseTo(62 * 1.12, 0);
  });

  test('a heavy flywheel revs more slowly, a sharper intake responds sooner', () => {
    const revs = (parts: string[], seconds: number) => {
      const pt = createPowertrain(resolveSpec('bike-gas-250', parts).powertrain);
      hold(pt, seconds, { throttle: 1, clutch: 1 });
      return pt.state.rpm;
    };
    expect(revs(['flywheel-heavy'], 0.2)).toBeLessThan(revs([], 0.2) * 0.92);
    expect(revs(['intake-high-flow'], 0.1)).toBeGreaterThan(revs([], 0.1) + 50);
  });

  test('stall resistance moves the wheel speed at which top gear dies', () => {
    const slowestSurvived = (parts: string[]) => {
      const spec = resolveSpec('bike-gas-450', parts).powertrain as GasSpec;
      for (let rpm = 700; rpm < 3000; rpm += 10) {
        const pt = createPowertrain(spec);
        toGear(pt, 5);
        hold(pt, 1, { throttle: 0.3, wheelSpeed: (rpm * Math.PI) / 30 / spec.gears[4]! });
        if (!pt.state.stalled) return rpm;
      }
      return Infinity;
    };
    const stock = slowestSurvived([]);
    expect(slowestSurvived(['flywheel-heavy'])).toBeLessThan(stock - 100);
    expect(slowestSurvived(['intake-high-flow'])).toBeGreaterThan(stock + 50);
  });
});

describe('electric', () => {
  const still = (id: string) => createPowertrain(electric(id));

  test.each(ELECTRIC)('%s: torque limit low down, power limit higher up, nothing past the rev limit', (id) => {
    const s = electric(id);
    const motorTorque = (motorRads: number) =>
      hold(still(id), 0.5, { throttle: 1, wheelSpeed: motorRads / s.gear }) / s.gear / 0.95;
    expect(motorTorque(0)).toBeCloseTo(s.peakTorque, 1);
    expect(motorTorque(1100) * 1100).toBeCloseTo(s.peakPower, -2);
    expect(motorTorque((s.limitRpm * Math.PI) / 30)).toBeCloseTo(0);
  });

  test('regen brakes a rolling wheel, fades out, and never drives it backwards', () => {
    const at = (wheelSpeed: number) => hold(still('bike-electric-mx'), 0.5, { wheelSpeed });
    expect(at(50)).toBeCloseTo(-12 * 13.2, 1);
    expect(at(2)).toBeGreaterThan(at(50) / 3);
    expect(at(2)).toBeLessThan(0);
    for (const w of [0, -0.1, -5, -80]) expect(at(w)).toBeCloseTo(0);
    // Coasting down under regen alone, the wheel stops and stays forwards.
    const pt = still('bike-electric-mx');
    let w = 80;
    for (let i = 0; i < 30 / DT; i++) {
      w += (pt.step(input({ wheelSpeed: w })) / 0.75) * DT;
      expect(w).toBeGreaterThanOrEqual(0);
    }
    expect(w).toBeLessThan(0.1);
  });

  test('regen returns less than the braking took, and driving costs more than it delivers', () => {
    const s = electric('bike-electric-mx');
    const pt = createPowertrain(s);
    let out = 0;
    for (let i = 0; i < 60 / DT; i++) out += pt.step(input({ throttle: 1, wheelSpeed: 60 })) * 60 * DT;
    const used = (1 - pt.state.charge) * s.batteryEnergy;
    expect(used).toBeGreaterThan(out);
    let absorbed = 0;
    const before = pt.state.charge;
    for (let i = 0; i < 60 / DT; i++) absorbed -= pt.step(input({ wheelSpeed: 60 })) * 60 * DT;
    const gained = (pt.state.charge - before) * s.batteryEnergy;
    expect(gained).toBeGreaterThan(absorbed * 0.3);
    expect(gained).toBeLessThan(absorbed * 0.65);
  });

  test('a wheel rolled backwards or held still never charges the pack', () => {
    for (const wheelSpeed of [0, -30]) {
      const pt = still('bike-electric-pro');
      let last = 1;
      for (let i = 0; i < 20 / DT; i++) {
        pt.step(input({ throttle: i % 480 < 240 ? 1 : 0, wheelSpeed }));
        expect(pt.state.charge).toBeLessThanOrEqual(last);
        last = pt.state.charge;
      }
    }
  });

  test('heat builds with hard use, cuts power, and drains away', () => {
    const pt = still('bike-electric-pro');
    const flat = { throttle: 1, wheelSpeed: 80 };
    const cold = hold(pt, 1, flat);
    hold(pt, 240, flat);
    expect(pt.state.heat).toBeGreaterThan(0.75);
    expect(pt.state.heat).toBeLessThanOrEqual(1);
    const hot = hold(pt, 1, flat);
    expect(hot).toBeLessThan(cold * 0.85);
    const before = pt.state.heat;
    hold(pt, 120);
    expect(pt.state.heat).toBeLessThan(before * 0.65);
  });

  test('a low battery tapers power and an empty one gives none', () => {
    const s = { ...electric('bike-electric-mx'), batteryEnergy: 1e6, heatRate: 1e-6 };
    const pt = createPowertrain(s);
    const flat = { throttle: 1, wheelSpeed: 60 };
    const full = hold(pt, 1, flat);
    while (pt.state.charge > 0.05) pt.step(input(flat));
    expect(pt.step(input(flat))).toBeLessThan(full * 0.4);
    hold(pt, 600, flat);
    expect(pt.state.charge).toBeGreaterThanOrEqual(0);
    expect(pt.step(input(flat))).toBeLessThan(full * 0.01);
    pt.reset();
    expect(pt.state).toMatchObject({ charge: 1, heat: 0 });
  });
});

describe('robustness', () => {
  /** Seeded noise, so a failure can be replayed. */
  function random(seed: number) {
    let a = seed;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function chaos(id: string, seed: number): number[] {
    const next = random(seed);
    const pt = createPowertrain(resolveSpec(id, []).powertrain);
    const trace: number[] = [];
    let held = input();
    let w = 0;
    let external = false;
    for (let i = 0; i < 600 / DT; i++) {
      if (i % 120 === 0) {
        held = input({ throttle: next(), clutch: next() < 0.3 ? next() : 0 });
        external = next() < 0.4;
        // Locked, spinning, rolling backwards, or left to run free.
        if (external) w = [0, 400 * next(), -60 * next()][Math.floor(next() * 3)]!;
      }
      const torque = pt.step({ ...held, shiftUp: next() < 0.005, shiftDown: next() < 0.004, wheelSpeed: w });
      if (!external) w += ((torque - 0.5 * w) / 0.75) * DT;
      if (!Number.isFinite(torque) || !Number.isFinite(w) || !Number.isFinite(pt.state.rpm)) throw new Error(`NaN at tick ${i}`);
      if (Math.abs(torque) > 2500 || Math.abs(w) > 500) throw new Error(`runaway at tick ${i}: ${torque}, ${w}`);
      if (i % 2400 === 0) trace.push(torque, pt.state.rpm, pt.state.charge, pt.state.heat);
    }
    return trace;
  }

  test.each([...BIKES.keys()])('%s stays finite through ten minutes of random input, repeatably', (id) => {
    expect(chaos(id, 7)).toEqual(chaos(id, 7));
  });

  test.each([...BIKES.keys()])('%s: a free wheel at full throttle settles without chattering', (id) => {
    const pt = createPowertrain(resolveSpec(id, []).powertrain);
    let w = 0;
    let last = 0;
    for (let i = 0; i < 6 / DT; i++) {
      const torque = pt.step(input({ throttle: 1, wheelSpeed: w }));
      w += (torque / 0.6) * DT;
      if (i > 4 / DT) expect(Math.abs(torque - last)).toBeLessThan(5);
      last = torque;
    }
  });

  test.each([...BIKES.keys()])('%s shrugs off invalid input', (id) => {
    const pt = createPowertrain(resolveSpec(id, []).powertrain);
    const bad = { dt: DT, throttle: NaN, clutch: Infinity, shiftUp: false, shiftDown: false, wheelSpeed: NaN };
    expect(Number.isFinite(pt.step(bad))).toBe(true);
    expect(Number.isFinite(pt.step({ ...bad, dt: NaN }))).toBe(true);
    expect(hold(pt, 1, { throttle: 1 })).toBeGreaterThan(0);
  });
});
