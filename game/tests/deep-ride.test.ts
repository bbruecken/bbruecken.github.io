/** Optional bike specs and stability: exact identity at 1, directional effect, and validation. */
import { describe, expect, test } from 'vitest';
import type { BikeSpec, ElectricSpec, Ground, PowertrainInput, RiderInput, Surface } from '../src/contracts/bike.ts';
import { TICK_HZ, type SimStep } from '../src/contracts/sim.ts';
import { BIKES, parseBikes } from '../src/garage/bikes.ts';
import { resolveSpec } from '../src/garage/resolve.ts';
import { createAutoShift } from '../src/sim/autoshift.ts';
import { createBikeSim, createTestTrack, DEFAULT_ASSIST, flatGround, groundFromHeight, TEST_TRACK } from '../src/sim/index.ts';
import { createPowertrain } from '../src/sim/powertrain/index.ts';
import { damperForce, predictBottomOut } from '../src/sim/suspension.ts';
import { drive, DT } from './powertrain-harness.ts';
import { IDLE, MX250 } from './sim-fixture.ts';
import { clamp, cruise, type Bike } from './sim-rider.ts';

const STEP_DT = 1 / TICK_HZ;
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

function riderOf(spec: BikeSpec, assist = DEFAULT_ASSIST, ground: Ground = flatGround()): Bike {
  const powertrain = createPowertrain(spec.powertrain);
  const sim = createBikeSim({ spec, ground, powertrain, assist });
  const auto = createAutoShift(spec);
  sim.reset({ x: 0, y: 0, z: 0 }, 0);
  return {
    sim,
    step: (input) => sim.step(auto({ ...IDLE, ...input }, sim.view, STEP_DT)),
    start(z, v) {
      sim.reset({ x: 0, y: 0, z }, 0);
      sim.launch({ x: 0, y: 0, z: v });
      if (spec.powertrain.kind !== 'gas') return;
      const { gears, limitRpm } = spec.powertrain;
      const wheelSpeed = v / spec.rear.wheel.radius;
      const fits = gears.findIndex((g) => (wheelSpeed * g * 30) / Math.PI < 0.8 * limitRpm);
      const want = fits < 0 ? gears.length : fits + 1;
      const run = (steps: number, clutch: number, shift: boolean) => {
        for (let i = 0; i < steps; i++) {
          const gear = powertrain.state.kind === 'gas' ? powertrain.state.gear : 1;
          powertrain.step({
            dt: STEP_DT, throttle: clutch ? 0 : 0.1, clutch, shiftDown: false,
            shiftUp: shift && gear < want && i % 60 === 0, wheelSpeed,
          });
        }
      };
      run(60 * gears.length, 1, true);
      run(120, 0, false);
    },
    get speed() { return Math.hypot(sim.view.velocity.x, sim.view.velocity.z); },
    get pitch() {
      const q = sim.view.orientation;
      return -Math.asin(clamp(2 * (q.w * q.x - q.y * q.z), -1, 1));
    },
  };
}

const ptInput = (over: Partial<PowertrainInput> = {}): PowertrainInput => ({
  dt: DT, throttle: 0, clutch: 0, shiftUp: false, shiftDown: false, wheelSpeed: 0, ...over,
});

describe('bit-for-bit identity at stock and explicit 1', () => {
  const track = createTestTrack();
  /** Four seconds with a drop, whoops, coasting, part throttle and steering. */
  function trace(spec: BikeSpec): string[] {
    const b = riderOf(spec, DEFAULT_ASSIST, track);
    b.sim.reset({ x: 0, y: spec.comHeight + 1.2, z: 40 }, 0);
    b.sim.launch({ x: 0, y: 0, z: 14 });
    const out: string[] = [];
    for (let i = 0; i < 4 * TICK_HZ; i++) {
      const t = i / TICK_HZ;
      const input: Partial<RiderInput> = t < 0.6 ? {}
        : t < 1.5 ? { throttle: t < 1 ? 0.45 : 1 }
          : t < 2.5 ? { throttle: 0, steer: 0.2 }
            : { throttle: 0.6, steer: -0.35 };
      const s = b.step(input);
      if (i % 24 === 0) out.push(JSON.stringify([s, b.sim.view]));
    }
    expect(b.sim.crashReason).toBeNull();
    return out;
  }

  test('each optional field set to 1 matches stock exactly over a 4 s ride', () => {
    const gasBase = resolveSpec('bike-gas-250');
    const gasStock = trace(gasBase);

    const sharp = clone(gasBase);
    sharp.front.suspension.sharpDamping = 1;
    sharp.rear.suspension.sharpDamping = 1;
    expect(trace(sharp)).toEqual(gasStock);

    const roll = clone(gasBase);
    roll.front.wheel.rolling = 1;
    roll.rear.wheel.rolling = 1;
    expect(trace(roll)).toEqual(gasStock);

    const stable = clone(gasBase);
    stable.stability = 1;
    expect(trace(stable)).toEqual(gasStock);

    const elecBase = resolveSpec('bike-electric-mx');
    const elecStock = trace(elecBase);

    const curve = clone(elecBase);
    (curve.powertrain as ElectricSpec).throttleCurve = 1;
    expect(trace(curve)).toEqual(elecStock);

    const allOne = clone(elecBase);
    allOne.stability = 1;
    allOne.front.suspension.sharpDamping = 1;
    allOne.rear.suspension.sharpDamping = 1;
    allOne.front.wheel.rolling = 1;
    allOne.rear.wheel.rolling = 1;
    (allOne.powertrain as ElectricSpec).throttleCurve = 1;
    expect(trace(allOne)).toEqual(elecStock);
  });
});

describe('sharpDamping', () => {
  test('scales high-speed damping above the knee and clamps the product to 0.3..0.95', () => {
    const base = MX250.front.suspension;
    const at = (sharpDamping: number | undefined, rate: number) =>
      damperForce(sharpDamping === undefined ? base : { ...base, sharpDamping }, 0.1, rate);

    expect(at(0.6, 1.5)).toBe(at(undefined, 1.5));
    expect(at(1.4, 1.5)).toBe(at(undefined, 1.5));

    expect(at(1, 5)).toBe(at(undefined, 5));
    expect(at(0.7, 5)).toBeLessThan(at(1, 5));
    expect(at(1.3, 5)).toBeGreaterThan(at(1, 5));

    expect(at(0.1, 5)).toBe(at(0.5, 5));
    expect(at(0.1, 5)).toBeCloseTo(base.compression * (2.5 + 2.5 * 0.3), 6);
    expect(at(2, 5)).toBe(at(5, 5));
    expect(at(5, 5)).toBeCloseTo(base.compression * (2.5 + 2.5 * 0.95), 6);
  });

  test('lower sharpDamping sinks deeper on a hard drop, higher holds up firmer', () => {
    const drop = (sharpDamping: number) => {
      const spec = resolveSpec('bike-gas-250');
      spec.front.suspension.sharpDamping = sharpDamping;
      spec.rear.suspension.sharpDamping = sharpDamping;
      const b = riderOf(spec, DEFAULT_ASSIST, flatGround('hardpack'));
      b.sim.reset({ x: 0, y: spec.comHeight + 0.7, z: 0 }, 0);
      b.sim.launch({ x: 0, y: 0, z: 12 });
      let peak = 0;
      for (let i = 0; i < Math.round(1.2 * TICK_HZ); i++) {
        b.step({});
        peak = Math.max(peak, b.sim.view.front.compression, b.sim.view.rear.compression);
      }
      expect(b.sim.crashReason).toBeNull();
      const predicted = predictBottomOut(
        [spec.front.suspension, spec.rear.suspension], spec.mass, spec.riderMass, 6.5, 7.2,
      );
      return { peak, predicted };
    };
    const soft = drop(0.7), stock = drop(1), firm = drop(1.3);
    expect(soft.peak).toBeGreaterThan(stock.peak);
    expect(stock.peak).toBeGreaterThan(firm.peak);
    expect(soft.predicted).toBeGreaterThan(stock.predicted);
    expect(stock.predicted).toBeGreaterThan(firm.predicted);
  });
});

describe('rolling', () => {
  test('scales coasting drag on both hardpack and sand', () => {
    const coast = (surface: Surface, rolling: number) => {
      const spec = resolveSpec('bike-gas-125');
      spec.front.wheel.rolling = rolling;
      spec.rear.wheel.rolling = rolling;
      const b = riderOf(spec, DEFAULT_ASSIST, flatGround(surface));
      b.start(0, 60 / 3.6);
      for (let i = 0; i < 3 * TICK_HZ; i++) b.step({ clutch: 1 });
      expect(b.sim.crashReason).toBeNull();
      return b.speed;
    };
    for (const surface of ['hardpack', 'sand'] as const) {
      const free = coast(surface, 0.85), stock = coast(surface, 1), draggy = coast(surface, 1.15);
      expect(free, surface).toBeGreaterThan(stock);
      expect(stock, surface).toBeGreaterThan(draggy);
    }
  });
});

describe('throttleCurve', () => {
  const electric = (throttleCurve?: number): ElectricSpec => {
    const p = resolveSpec('bike-electric-mx').powertrain as ElectricSpec;
    return throttleCurve === undefined ? p : { ...p, throttleCurve };
  };

  test('shapes part-throttle torque while keeping 0, 1 and regen unchanged', () => {
    const hold = (curve: number | undefined, throttle: number, wheelSpeed: number, seconds = 0.5) => {
      const pt = createPowertrain(electric(curve));
      let torque = 0;
      for (let i = 0; i < Math.round(seconds / DT); i++) torque = pt.step(ptInput({ throttle, wheelSpeed }));
      return { torque, state: { ...pt.state } };
    };

    const attack = hold(0.75, 0.4, 20), stock = hold(1, 0.4, 20), traction = hold(1.35, 0.4, 20);
    expect(attack.torque).toBeGreaterThan(stock.torque);
    expect(stock.torque).toBeGreaterThan(traction.torque);
    expect(attack.torque / stock.torque).toBeCloseTo(0.4 ** 0.75 / 0.4, 3);
    expect(traction.torque / stock.torque).toBeCloseTo(0.4 ** 1.35 / 0.4, 3);

    for (const c of [0.75, 1, 1.35]) {
      expect(hold(c, 0, 0, 0.1).torque).toBe(0);
      expect(hold(c, 1, 20, 0.5).torque).toBeCloseTo(hold(undefined, 1, 20, 0.5).torque, 3);
    }

    const regenTrace = (curve: number | undefined) => {
      const pt = createPowertrain(electric(curve));
      const torques: number[] = [];
      for (let i = 0; i < Math.round(1 / DT); i++) {
        const t = pt.step(ptInput({ throttle: 0, wheelSpeed: 50 }));
        if (i % 24 === 0) torques.push(t);
      }
      return { torques, charge: pt.state.charge, heat: pt.state.heat };
    };
    const baseRegen = regenTrace(undefined);
    expect(regenTrace(1)).toEqual(baseRegen);
    expect(regenTrace(0.75)).toEqual(baseRegen);
    expect(regenTrace(1.35)).toEqual(baseRegen);
  });

  test('changes part-throttle launch speed without changing full-throttle top speed', () => {
    const launch = (throttleCurve: number) => {
      const spec = resolveSpec('bike-electric-mx');
      (spec.powertrain as ElectricSpec).throttleCurve = throttleCurve;
      const b = riderOf(spec, DEFAULT_ASSIST, flatGround('hardpack'));
      for (let i = 0; i < 2 * TICK_HZ; i++) b.step({ throttle: 0.45 });
      expect(b.sim.crashReason).toBeNull();
      return b.speed;
    };
    expect(launch(0.75)).toBeGreaterThan(launch(1));
    expect(launch(1)).toBeGreaterThan(launch(1.35));

    const top = (throttleCurve: number) => {
      const spec = resolveSpec('bike-electric-mx');
      (spec.powertrain as ElectricSpec).throttleCurve = throttleCurve;
      return drive(spec, [60], 12).top;
    };
    expect(top(0.75)).toBeCloseTo(top(1), 1);
    expect(top(1.35)).toBeCloseTo(top(1), 1);
  });
});

describe('stability', () => {
  const withStability = (stability: number): BikeSpec => {
    const spec = resolveSpec('bike-gas-250');
    spec.stability = stability;
    return spec;
  };

  test('scales side-to-side flick and turn-in by about 8 to 12 percent at the ends', () => {
    const flick = (stability: number) => {
      const b = riderOf(withStability(stability), 0.25, flatGround('hardpack'));
      b.start(0, 60 / 3.6);
      for (let i = 0; i < 60; i++) b.step({ throttle: cruise(b, 60 / 3.6) });
      for (let i = 0; i < TICK_HZ; i++) b.step({ steer: 1, throttle: cruise(b, 60 / 3.6) });
      let ticks = 1;
      while (b.step({ steer: -1, throttle: cruise(b, 60 / 3.6) }).telemetry.roll < 0.6 && ticks < 480) ticks++;
      expect(b.sim.crashReason).toBeNull();
      return ticks / TICK_HZ;
    };
    const quick = flick(0.85), stock = flick(1), calm = flick(1.25);
    expect(quick).toBeLessThan(stock);
    expect(calm).toBeGreaterThan(stock);
    expect(stock / quick).toBeGreaterThan(1.04);
    expect(stock / quick).toBeLessThan(1.13);
    expect(calm / stock).toBeGreaterThan(1.06);
    expect(calm / stock).toBeLessThan(1.15);

    const turnIn = (stability: number) => {
      const b = riderOf(withStability(stability), 0.25, flatGround('hardpack'));
      b.start(0, 60 / 3.6);
      for (let i = 0; i < 60; i++) b.step({ throttle: cruise(b, 60 / 3.6) });
      let ticks = 1;
      while (b.step({ steer: 1, throttle: cruise(b, 60 / 3.6) }).telemetry.roll > -0.5 && ticks < 240) ticks++;
      expect(b.sim.crashReason).toBeNull();
      return ticks / TICK_HZ;
    };
    expect(turnIn(0.85)).toBeLessThan(turnIn(1));
    expect(turnIn(1)).toBeLessThan(turnIn(1.25));
  });

  test('higher stability is calmer over rough ground, crooked landings and yaw kicks', () => {
    const washboard = groundFromHeight(
      (x, z) => (z < 10 ? 0 : 0.08 * Math.sin((z - 10) * 1.4) + 0.04 * Math.sin((z - 10) * 2.9 + x * 1.5)),
      () => 'hardpack',
    );
    const roughBusy = (stability: number) => {
      const b = riderOf(withStability(stability), DEFAULT_ASSIST, washboard);
      b.start(0, 12);
      let pitchWork = 0;
      for (let i = 0; i < 3 * TICK_HZ; i++) {
        const s = b.step({ throttle: cruise(b, 12) });
        if (b.sim.view.position.z > 10) pitchWork += Math.abs(s.telemetry.pitchRate) * STEP_DT;
      }
      expect(b.sim.crashReason).toBeNull();
      return pitchWork;
    };
    expect(roughBusy(1.25)).toBeLessThan(roughBusy(1));
    expect(roughBusy(1)).toBeLessThan(roughBusy(0.85));

    const track = createTestTrack();
    const whoopsEnd = TEST_TRACK.whoops.start + TEST_TRACK.whoops.count * TEST_TRACK.whoops.spacing;
    for (const s of [0.85, 1, 1.25]) {
      const b = riderOf(withStability(s), DEFAULT_ASSIST, track);
      b.start(40, 14);
      for (let i = 0; i < 5 * TICK_HZ && b.sim.view.position.z < whoopsEnd + 4; i++) b.step({ throttle: cruise(b, 14) });
      expect(b.sim.crashReason, `whoops ${s}`).toBeNull();
      expect(b.sim.view.position.z).toBeGreaterThan(whoopsEnd);
    }

    const crookedExit = (stability: number) => {
      const spec = withStability(stability);
      const b = riderOf(spec, DEFAULT_ASSIST, flatGround('hardpack'));
      b.sim.reset({ x: 0, y: spec.comHeight + 1.2, z: 0 }, 0);
      b.sim.launch({ x: 0, y: 0, z: 14 }, { x: -1, y: 0, z: 0 });
      let landed = false;
      let after = 0;
      for (let i = 0; i < 2 * TICK_HZ && after < 0.8; i++) {
        const s: SimStep = b.step(landed ? { clutch: 1 } : { leanForward: -0.5, throttle: 0.5 });
        if (s.events.some((e) => e.type === 'landing')) landed = true;
        if (landed) after += STEP_DT;
      }
      expect(landed).toBe(true);
      expect(b.sim.crashReason).toBeNull();
      return b.speed;
    };
    expect(crookedExit(1.25)).toBeGreaterThan(crookedExit(1));
    expect(crookedExit(1)).toBeGreaterThan(crookedExit(0.85));

    const yawKick = (stability: number) => {
      const b = riderOf(withStability(stability), DEFAULT_ASSIST, flatGround('hardpack'));
      b.start(0, 15);
      b.sim.launch({ x: 0, y: 0, z: 15 }, { x: 0, y: 1.2, z: 0 });
      let worst = 0;
      for (let i = 0; i < Math.round(0.8 * TICK_HZ); i++) {
        const s = b.step({ throttle: cruise(b, 15) });
        worst = Math.max(worst, Math.abs(s.telemetry.yawOffset));
      }
      expect(b.sim.crashReason).toBeNull();
      return worst;
    };
    expect(yawKick(1.25)).toBeLessThan(yawKick(1));
    expect(yawKick(1)).toBeLessThan(yawKick(0.85));
  });

  test('never makes a rider fall sooner on flat ground across the range', () => {
    for (const stability of [0.85, 1, 1.25])
      for (const surface of ['hardpack', 'sand'] as const)
        for (const kmh of [40, 80]) {
          const brake = riderOf(withStability(stability), 0.25, flatGround(surface));
          brake.start(0, kmh / 3.6);
          for (let i = 0; i < 2.5 * TICK_HZ && brake.speed > 1; i++) brake.step({ frontBrake: 1, steer: 0.4 });
          expect(brake.sim.crashReason, `brake ${stability} ${surface} ${kmh}`).toBeNull();

          const slalom = riderOf(withStability(stability), 0.25, flatGround(surface));
          slalom.start(0, kmh / 3.6);
          for (let i = 0; i < 2.5 * TICK_HZ; i++)
            slalom.step({ throttle: cruise(slalom, kmh / 3.6), steer: Math.floor(i / (0.6 * TICK_HZ)) % 2 === 0 ? 1 : -1 });
          expect(slalom.sim.crashReason, `slalom ${stability} ${surface} ${kmh}`).toBeNull();
        }
  });
});

describe('bikes.ts optional field validation', () => {
  const copy = () => clone([...BIKES.values()]);

  test('accepts positive finite optional fields and rejects invalid ones', () => {
    const valid = copy();
    valid[0]!.front.suspension.sharpDamping = 0.8;
    valid[0]!.rear.suspension.sharpDamping = 1.2;
    valid[0]!.front.wheel.rolling = 0.9;
    valid[0]!.rear.wheel.rolling = 1.1;
    const elecIndex = valid.findIndex((b) => b.powertrain.kind === 'electric');
    (valid[elecIndex]!.powertrain as ElectricSpec).throttleCurve = 1.25;
    expect(() => parseBikes(valid)).not.toThrow();

    const badValues: unknown[] = [0, -0.5, Number.NaN, Number.POSITIVE_INFINITY, '1', null];
    for (const bad of badValues) {
      for (const end of ['front', 'rear'] as const) {
        const s = copy();
        (s[0]![end].suspension as unknown as Record<string, unknown>).sharpDamping = bad;
        expect(() => parseBikes(s)).toThrow(/sharpDamping/);

        const r = copy();
        (r[0]![end].wheel as unknown as Record<string, unknown>).rolling = bad;
        expect(() => parseBikes(r)).toThrow(/rolling/);
      }
      const c = copy();
      (c[elecIndex]!.powertrain as unknown as Record<string, unknown>).throttleCurve = bad;
      expect(() => parseBikes(c)).toThrow(/throttleCurve/);
    }
  });
});
