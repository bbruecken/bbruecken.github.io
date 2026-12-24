import { describe, expect, test } from 'vitest';
import type { BikeSpec, ElectricSpec, GasSpec } from '../src/contracts/bike.ts';
import { STATS, type PartItem, type Stat } from '../src/contracts/items.ts';
import { BIKES, parseBikes } from '../src/garage/bikes.ts';
import { resolveSpec } from '../src/garage/resolve.ts';
import { ITEMS } from '../src/progression/catalog.ts';
import { drive } from './powertrain-harness.ts';

const PARTS = ITEMS.filter((i): i is PartItem => i.type === 'part');
const fits = (p: PartItem, spec: BikeSpec) => !p.powertrain || p.powertrain === spec.powertrain.kind;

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

describe('resolveSpec', () => {
  test('is pure and returns a fresh copy', () => {
    const before = JSON.stringify([...BIKES.values()]);
    for (const bike of BIKES.values()) for (const p of PARTS) if (fits(p, bike)) resolveSpec(bike.id, [p.id]);
    const a = resolveSpec('bike-gas-450', []);
    a.mass = 1;
    a.front.wheel.grip.sand = 9;
    (a.powertrain as GasSpec).gears = [1];
    expect(JSON.stringify([...BIKES.values()])).toBe(before);
    expect(resolveSpec('bike-gas-450', [])).toEqual(BIKES.get('bike-gas-450'));
  });

  test('does not depend on the order parts were fitted', () => {
    const parts = ['ecu-rev', 'exhaust-full', 'sprocket-tall', 'frame-stiff', 'forks-firm'];
    expect(resolveSpec('bike-gas-250', parts)).toEqual(resolveSpec('bike-gas-250', [...parts].reverse()));
  });

  test.each([
    [['nope'], 'bike-gas-125', /unknown part "nope"/],
    [[], 'bike-nope', /unknown bike "bike-nope"/],
    [['gear-neon'], 'bike-gas-125', /not a part/],
    [['sprocket-short', 'sprocket-tall'], 'bike-gas-125', /sprockets slot/],
    [['ecu-rev', 'ecu-rev'], 'bike-gas-125', /ecu slot/],
    [['motor-high-torque'], 'bike-gas-125', /only fits a electric/],
    [['exhaust-full'], 'bike-electric-mx', /only fits a gas/],
  ])('rejects %j on %s', (parts, bike, message) => {
    expect(() => resolveSpec(bike, parts)).toThrow(message);
  });

  test('every part changes the spec of every bike it fits', () => {
    for (const bike of BIKES.values())
      for (const p of PARTS) if (fits(p, bike)) expect(resolveSpec(bike.id, [p.id]), p.id).not.toEqual(bike);
  });

  /** Reads the number each stat is meant to move; larger numbers are larger values of the stat. */
  const gasOf = (s: BikeSpec) => s.powertrain as GasSpec;
  const elOf = (s: BikeSpec) => s.powertrain as ElectricSpec;
  const overall = (s: BikeSpec) => (s.powertrain.kind === 'gas' ? s.powertrain.gears[0]! : s.powertrain.gear);
  const READ: Partial<Record<Stat, (s: BikeSpec, p: PartItem) => number>> = {
    peakTorque: (s) => (s.powertrain.kind === 'gas' ? gasOf(s).torqueCurve[2]![1] : elOf(s).peakTorque),
    topEndPower: (s) => (s.powertrain.kind === 'gas' ? gasOf(s).torqueCurve.at(-1)![1] : elOf(s).peakPower),
    revLimit: (s) => s.powertrain.limitRpm,
    throttleResponse: (s) => s.powertrain.throttleResponse,
    engineInertia: (s) => s.powertrain.inertia,
    stallResistance: (s) => 1 / gasOf(s).stallRpm,
    launchGrip: (s) => gasOf(s).clutchCapacity,
    acceleration: (s) => overall(s),
    topSpeed: (s, p) => (p.slot === 'sprockets' ? 1 / overall(s) : s.powertrain.limitRpm),
    regen: (s) => elOf(s).regenTorque,
    batteryCapacity: (s) => elOf(s).batteryEnergy,
    heat: (s) => elOf(s).heatRate,
    mass: (s) => s.mass,
    springRate: (s, p) => (p.slot === 'shock' ? s.rear : s.front).suspension.springRate,
    bumpAbsorption: (s, p) => 1 / (p.slot === 'shock' ? s.rear : s.front).suspension.compression,
    landingSupport: (s, p) => (p.slot === 'shock' ? s.rear : s.front).suspension.bottomOutRate,
    gripHardpack: (s) => s.rear.wheel.grip.hardpack,
    gripLoam: (s) => s.rear.wheel.grip.loam,
    gripSand: (s) => s.rear.wheel.grip.sand,
    gripMud: (s) => s.front.wheel.grip.mud,
    gripConcrete: (s) => s.rear.wheel.grip.concrete,
    brakePower: (s) => s.front.wheel.brakeTorque,
    wheelInertia: (s) => s.rear.wheel.inertia,
    stability: (s) => s.stability,
  };

  test('each stat a part states moves the matching field the promised way', () => {
    let checked = 0;
    for (const bike of BIKES.values())
      for (const part of PARTS) {
        if (!fits(part, bike)) continue;
        const after = resolveSpec(bike.id, [part.id]);
        for (const [stat, v] of Object.entries(part.effects) as [Stat, number][]) {
          // Sprockets state both; they are one gear change, checked through topSpeed.
          if (stat === 'acceleration' && part.effects.topSpeed !== undefined) continue;
          const read = READ[stat];
          expect(read, `no check for ${stat}`).toBeDefined();
          const change = read!(after, part) - read!(bike, part);
          expect(Math.sign(change), `${part.id} ${stat} on ${bike.id}`).toBe(Math.sign(v - 1));
          checked++;
        }
      }
    expect(checked).toBeGreaterThan(150);
    expect(Object.keys(STATS)).toContain('damping'); // handled, though no part uses it yet
  });

  test('gearing is applied once, by the stated top speed', () => {
    const stock = resolveSpec('bike-electric-mx', []).powertrain as ElectricSpec;
    for (const [id, factor] of [['sprocket-short', 0.92], ['sprocket-tall', 1.1]] as const) {
      const p = resolveSpec('bike-electric-mx', [id]).powertrain as ElectricSpec;
      expect(p.gear).toBeCloseTo(stock.gear / factor, 9);
    }
  });

  test('each end of the suspension is changed by its own part', () => {
    const base = resolveSpec('bike-gas-250', []);
    const forks = resolveSpec('bike-gas-250', ['forks-firm']);
    const shock = resolveSpec('bike-gas-250', ['shock-firm']);
    expect(forks.rear).toEqual(base.rear);
    expect(shock.front).toEqual(base.front);
    expect(forks.front.suspension.springRate).toBeCloseTo(base.front.suspension.springRate * 1.15);
    expect(shock.rear.suspension.springRate).toBeCloseTo(base.rear.suspension.springRate * 1.15);
  });

  test('a rev map stretches the curve so it still ends at the limit', () => {
    const p = resolveSpec('bike-gas-250', ['ecu-rev']).powertrain as GasSpec;
    expect(p.limitRpm).toBeCloseTo(13500 * 1.08);
    expect(p.torqueCurve.at(-1)![0]).toBeCloseTo(p.limitRpm);
  });
});

describe('parts on the straight', () => {
  /** 0-40 km/h (all in first gear) with grip to spare, so the drivetrain sets the time. */
  const launch = (bike: string, parts: string[]) => drive(resolveSpec(bike, parts), [40], 6, 2).times[0]!;
  const run = (bike: string, parts: string[]) => drive(resolveSpec(bike, parts), [100], 40, 1.2);

  test.each([...BIKES.keys()])('%s: short gearing launches harder, tall gearing runs faster', (id) => {
    expect(launch(id, ['sprocket-short'])).toBeLessThan(launch(id, []));
    expect(launch(id, ['sprocket-tall'])).toBeGreaterThan(launch(id, []));
    const top = run(id, []).top;
    expect(run(id, ['sprocket-short']).top / top).toBeCloseTo(0.92, 1);
    expect(run(id, ['sprocket-tall']).top / top).toBeGreaterThan(1.07);
  });

  test.each(['bike-gas-125', 'bike-gas-250', 'bike-gas-450'])('%s: exhausts and maps', (id) => {
    const stock = run(id, []);
    expect(run(id, ['exhaust-slip-on']).times[0]).toBeLessThan(stock.times[0]!);
    expect(run(id, ['exhaust-full']).times[0]).toBeLessThan(run(id, ['exhaust-slip-on']).times[0]!);
    expect(run(id, ['ecu-torque']).times[0]).toBeGreaterThan(stock.times[0]!);
    expect(run(id, ['ecu-rev']).top).toBeGreaterThan(stock.top * 1.05);
  });

  test.each(['bike-electric-mx', 'bike-electric-pro'])('%s: the torque motor shoves harder and tops out lower', (id) => {
    const stock = run(id, []);
    const torque = run(id, ['motor-high-torque']);
    expect(torque.times[0]).toBeLessThan(stock.times[0]! * 0.97);
    expect(torque.top / stock.top).toBeCloseTo(0.94, 2);
  });
});
