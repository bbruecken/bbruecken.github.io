import { describe, expect, test } from 'vitest';
import type { BikeSpec, GasSpec } from '../src/contracts/bike.ts';
import type { Stat, Upgrade } from '../src/contracts/upgrades.ts';
import { BIKES, parseBikes } from '../src/garage/bikes.ts';
import { resolveSpec } from '../src/garage/resolve.ts';
import { complete, fittedOn, PATHS, settingsOf } from '../src/progression/upgrades.ts';
import { drive } from './powertrain-harness.ts';

test('every bike sits about a third of the way into its travel', () => {
  for (const b of BIKES.values()) {
    const weight = (b.mass + b.riderMass) * 9.81;
    for (const [end, share] of [[b.front, b.comForward], [b.rear, 1 - b.comForward]] as const) {
      const sag = (weight * share) / end.suspension.springRate / end.suspension.travel;
      expect(sag, b.id).toBeGreaterThan(0.3);
      expect(sag, b.id).toBeLessThan(0.37);
    }
  }
});

test('bad bike data is refused', () => {
  const copy = () => JSON.parse(JSON.stringify([...BIKES.values()])) as BikeSpec[];
  expect(() => parseBikes({})).toThrow(/list/);
  const negative = copy();
  negative[0]!.mass = -1;
  expect(() => parseBikes(negative)).toThrow(/mass/);
  const gears = copy();
  (gears[0]!.powertrain as GasSpec).gears = [10, 20];
  expect(() => parseBikes(gears)).toThrow(/ratios/);
  expect(() => parseBikes(copy().slice(1))).toThrow(/bike-gas-125/);
});

const gasOf = (s: BikeSpec) => s.powertrain as GasSpec;

describe('resolveSpec', () => {
  test('is pure and returns a fresh copy', () => {
    const before = JSON.stringify([...BIKES.values()]);
    for (const id of BIKES.keys()) resolveSpec(id, complete(id));
    const a = resolveSpec('bike-gas-450');
    a.mass = 1;
    a.front.wheel.grip.sand = 9;
    gasOf(a).gears = [1];
    expect(JSON.stringify([...BIKES.values()])).toBe(before);
    expect(resolveSpec('bike-gas-450')).toEqual(BIKES.get('bike-gas-450'));
    expect(() => resolveSpec('bike-nope')).toThrow(/unknown bike "bike-nope"/);
  });

  test('takes any order, and leaves off what does not fit', () => {
    const fitted = { exhaust: 2, engine: 3, gearing: 'tall', chassis: 1 };
    const spec = resolveSpec('bike-gas-250', fitted);
    expect(resolveSpec('bike-gas-250', Object.fromEntries(Object.entries(fitted).reverse()))).toEqual(spec);
    // The last are parts of an older version, as old recordings have them.
    expect(resolveSpec('bike-gas-250', { ...fitted, motor: 3, forks: 'forks-firm', brakes: 'brakes-oversize' })).toEqual(spec);
    expect(fittedOn('bike-gas-250', { engine: 99, tires: -1, gearing: 'standard' })).toEqual({ engine: 3 });
  });

  /** Reads the number each stat is meant to move; larger numbers are larger values of the stat. */
  const READ: Record<Stat, (s: BikeSpec) => number> = {
    pull: ({ powertrain: p }) => (p.kind === 'gas' ? p.torqueCurve[2]![1] : p.peakTorque),
    topPower: ({ powertrain: p }) => (p.kind === 'gas' ? p.torqueCurve.at(-1)![1] : p.peakPower),
    revLimit: (s) => s.powertrain.limitRpm,
    throttleResponse: (s) => s.powertrain.throttleResponse,
    spinning: (s) => s.powertrain.inertia,
    clutchBite: (s) => gasOf(s).clutchCapacity,
    recharge: ({ powertrain: p }) => (p.kind === 'gas' ? 0 : p.regenTorque),
    charge: ({ powertrain: p }) => (p.kind === 'gas' ? 0 : p.batteryEnergy),
    heat: ({ powertrain: p }) => (p.kind === 'gas' ? 0 : p.heatRate),
    mass: (s) => s.mass,
    travel: (s) => s.front.suspension.travel,
    landings: (s) => s.rear.suspension.compression,
    springs: (s) => s.front.suspension.springRate,
    damping: (s) => s.front.suspension.rebound,
    gearing: ({ powertrain: p }) => (p.kind === 'gas' ? p.gears[0]! : p.gear),
    grip: (s) => s.rear.wheel.grip.loam,
    gripHardpack: (s) => s.rear.wheel.grip.hardpack,
    gripSand: (s) => s.rear.wheel.grip.sand,
    gripMud: (s) => s.front.wheel.grip.mud,
    gripConcrete: (s) => s.rear.wheel.grip.concrete,
    brakes: (s) => s.front.wheel.brakeTorque,
    wheelInertia: (s) => s.rear.wheel.inertia,
    gripLoam: (s) => s.rear.wheel.grip.loam,
    gripGrass: (s) => s.rear.wheel.grip.grass,
    frontBrake: (s) => s.front.wheel.brakeTorque,
    rearBrake: (s) => s.rear.wheel.brakeTorque,
    bottomOut: (s) => s.rear.suspension.bottomOutRate,
    engineBraking: (s) => gasOf(s).engineBraking,
    stall: (s) => gasOf(s).stallRpm,
    // As a power of the gears: the first against the middle one.
    gearSpread: (s) => Math.log(gasOf(s).gears[0]! / gasOf(s).gears[gasOf(s).gears.length >> 1]!),
    wheelbase: (s) => s.wheelbase,
    comHeight: (s) => s.comHeight,
    comForward: (s) => s.comForward,
    stability: (s) => s.stability,
    sharpDamping: (s) => s.front.suspension.sharpDamping ?? 1,
    rolling: (s) => s.rear.wheel.rolling ?? 1,
    throttleCurve: ({ powertrain: p }) => (p.kind === 'gas' ? 1 : p.throttleCurve ?? 1),
  };

  test('every stage of every path moves each stat it states further the promised way', () => {
    for (const [bike, paths] of PATHS)
      for (const { id, stages } of paths) {
        let was = resolveSpec(bike);
        stages.forEach(({ effects }: Upgrade, i) => {
          const now = resolveSpec(bike, { [id]: i + 1 });
          for (const [stat, v] of Object.entries(effects) as [Stat, number][])
            expect(Math.sign(READ[stat](now) - READ[stat](was)), `${bike} ${id} ${i + 1} ${stat}`).toBe(Math.sign(v - 1));
          was = now;
        });
      }
  });

  test('every setting does what it says, on every bike', () => {
    for (const bike of BIKES.keys())
      for (const { id, options } of settingsOf(bike)) {
        expect(options[0]!.effects).toEqual({});
        for (const o of options.slice(1)) {
          const [was, now] = [resolveSpec(bike), resolveSpec(bike, { [id]: o.id })];
          for (const [stat, v] of Object.entries(o.effects) as [Stat, number][]) expect(READ[stat](now) / READ[stat](was), `${bike} ${o.id} ${stat}`).toBeCloseTo(v);
        }
      }
  });

  test('more revs stretch the curve so it still ends at the limit', () => {
    const stock = gasOf(BIKES.get('bike-gas-250')!), p = gasOf(resolveSpec('bike-gas-250', { engine: 3 }));
    expect(p.limitRpm).toBeGreaterThan(stock.limitRpm * 1.02);
    expect(p.torqueCurve.at(-1)![0]).toBeCloseTo(p.limitRpm);
  });
});

/** Seconds to 40, 80 and 100 km/h, and the top speed, with grip to spare, so the drivetrain sets them. */
const run = (bike: string, fitted = {}) => drive(resolveSpec(bike, fitted), [40, 80, 100], 30, 1.2);

test.each([...BIKES.keys()])('%s on the straight: every stage of what drives it is quicker, short gearing launches harder, tall gearing runs faster', (id) => {
  const stock = run(id);
  for (const path of ['engine', 'exhaust', 'drivetrain', 'motor', 'controller', 'chassis']) {
    const { stages } = PATHS.get(id)!.find((p) => p.id === path) ?? { stages: [] };
    let was = stock;
    for (const { stage } of stages) {
      const now = run(id, { [path]: stage });
      // What a path is for shows at 40 or at 100 km/h.
      expect(Math.min(now.times[0]! / was.times[0]!, now.times[2]! / was.times[2]!), `${path} ${stage}`).toBeLessThan(0.997);
      expect(now.times[2], `${path} ${stage}`).toBeLessThan(was.times[2]! * 1.002);
      was = now;
    }
  }
  expect(run(id, { gearing: 'short' }).times[0]).toBeLessThan(stock.times[0]!);
  expect(run(id, { gearing: 'tall' }).times[0]).toBeGreaterThan(stock.times[0]!);
  expect(run(id, { gearing: 'short' }).top).toBeLessThan(stock.top * 0.95);
  expect(run(id, { gearing: 'tall' }).top).toBeGreaterThan(stock.top * 1.05);
});
