import { describe, expect, test } from 'vitest';
import type { BikeSpec, GasSpec, Surface } from '../src/contracts/bike.ts';
import { STATS, type Choice, type Effects, type Setting, type Stat } from '../src/contracts/upgrades.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { BIKES_IN_ORDER, fittedNow, gaugesOf, rideOf } from '../src/garage/choice.ts';
import { resolveSpec } from '../src/garage/resolve.ts';
import { change, STAT_NAMES } from '../src/lab/text.ts';
import { newCareer, type Career } from '../src/progression/career.ts';
import { mapOf, pathOf, TRACKS, win } from '../src/progression/challenges.ts';
import { complete, gains, optionOpen, parsePaths, PATHS, SETTINGS, settingsOf, UPGRADES } from '../src/progression/upgrades.ts';

const SURFACES: readonly Surface[] = ['hardpack', 'loam', 'sand', 'mud', 'grass', 'concrete'];

const careerOf = (mode: 'career' | 'open', bike: string, parts: Record<string, number | string> = {}, owned: string[] = []): Career => {
  const base = newCareer(1);
  return {
    ...base,
    owned: [...base.owned, ...owned],
    garage: { ...base.garage, mode, bikes: { career: bike, open: bike }, parts: { [bike]: parts } },
  };
};

const gasOf = (s: BikeSpec) => s.powertrain as GasSpec;

/** Reads the bike field each stat changes, matching resolve.ts. */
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
  gripLoam: (s) => s.rear.wheel.grip.loam,
  gripGrass: (s) => s.rear.wheel.grip.grass,
  brakes: (s) => s.front.wheel.brakeTorque,
  frontBrake: (s) => s.front.wheel.brakeTorque,
  rearBrake: (s) => s.rear.wheel.brakeTorque,
  wheelInertia: (s) => s.rear.wheel.inertia,
  bottomOut: (s) => s.rear.suspension.bottomOutRate,
  engineBraking: (s) => gasOf(s).engineBraking,
  stall: (s) => gasOf(s).stallRpm,
  gearSpread: (s) => Math.log(gasOf(s).gears[0]! / gasOf(s).gears[gasOf(s).gears.length >> 1]!),
  wheelbase: (s) => s.wheelbase,
  comHeight: (s) => s.comHeight,
  comForward: (s) => s.comForward,
  stability: (s) => s.stability,
  sharpDamping: (s) => s.front.suspension.sharpDamping ?? 1,
  rolling: (s) => s.rear.wheel.rolling ?? 1,
  throttleCurve: ({ powertrain: p }) => (p.kind === 'gas' ? 1 : p.throttleCurve ?? 1),
};

const hasCost = (effects: Effects): boolean =>
  (Object.entries(effects) as [Stat, number][]).some(([stat, v]) => {
    const good = STATS[stat];
    return good === null || (good === 'higher' ? v < 1 : v > 1);
  });

const words = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;

describe('paths and tracks', () => {
  const GAS_PATHS = ['airbox', 'brakes', 'chassis', 'drivetrain', 'engine', 'exhaust', 'flywheel', 'gearing-kit', 'steering', 'suspension', 'tires', 'wheels'];
  const ELECTRIC_PATHS = ['battery', 'brakes', 'chassis', 'controller', 'cooling', 'gearing-kit', 'motor', 'powermap', 'steering', 'suspension', 'tires', 'wheels'];

  test('every bike has 12 paths of 3 stages each, and complete() stays paths only', () => {
    expect(UPGRADES.size).toBe(BIKES.size * 12 * 3);
    for (const [bike, paths] of PATHS) {
      const kind = BIKES.get(bike)!.powertrain.kind;
      expect(paths.map((p) => p.id).toSorted(), bike).toEqual(kind === 'gas' ? GAS_PATHS : ELECTRIC_PATHS);
      for (const p of paths) expect(p.stages, `${bike}/${p.id}`).toHaveLength(3);
      const full = complete(bike);
      expect(Object.keys(full).toSorted()).toEqual(paths.map((p) => p.id).toSorted());
      for (const v of Object.values(full)) expect(v).toBe(3);
    }
  });

  test('the five new tracks unlock the five new paths', () => {
    const expected: readonly [string, string, string][] = [
      ['palm-island', 'flywheel', 'powermap'],
      ['copper-pit', 'wheels', 'wheels'],
      ['ember-peak', 'steering', 'steering'],
      ['lost-temple', 'airbox', 'cooling'],
      ['fun-fair', 'gearing-kit', 'gearing-kit'],
    ];
    expect(TRACKS.size).toBe(12);
    for (const [map, gas, electric] of expected) {
      expect(TRACKS.has(map), map).toBe(true);
      expect(pathOf(map, 'bike-gas-125')?.id, map).toBe(gas);
      expect(pathOf(map, 'bike-electric-mx')?.id, map).toBe(electric);
      expect(mapOf(gas), gas).toBe(map);
      expect(mapOf(electric), electric).toBe(map);
    }
    const wonGas = win([], 'bike-gas-125', 'palm-island', { time: 150 });
    expect(wonGas?.path.id).toBe('flywheel');
    expect(wonGas?.stage).toBe(1);
    const wonElectric = win([], 'bike-electric-mx', 'palm-island', { time: 150 });
    expect(wonElectric?.path.id).toBe('powermap');
    expect(wonElectric?.stage).toBe(1);
  });

  test('every stage of every path reports a non-zero percent gain', () => {
    for (const u of UPGRADES.values()) {
      const list = gains(u);
      expect(list.length, u.id).toBeGreaterThan(0);
      for (const { stat, percent } of list) {
        expect(percent, `${u.id} ${stat}`).not.toBe(0);
        expect(change(stat, percent)).toMatch(/^\d+% (more|less) \S/);
      }
    }
  });
});

describe('settings and choices', () => {
  test('existing settings keep their free options, ids never clash with paths, and names and blurbs stay short', () => {
    const pathIds = new Set([...PATHS.values()].flatMap((list) => list.map((p) => p.id)));
    for (const s of SETTINGS) {
      expect(pathIds.has(s.id), s.id).toBe(false);
      for (const o of s.options) {
        expect(words(o.name), `${s.id}/${o.id} name`).toBeGreaterThanOrEqual(1);
        expect(words(o.name), `${s.id}/${o.id} name`).toBeLessThanOrEqual(3);
        expect(words(o.blurb), `${s.id}/${o.id} blurb`).toBeLessThanOrEqual(12);
      }
    }
    const freeIds = (id: string) => SETTINGS.find((s) => s.id === id)!.options.filter((o) => !o.stage).map((o) => o.id);
    expect(freeIds('gearing')).toEqual(['standard', 'short', 'tall']);
    expect(freeIds('springs')).toEqual(['standard', 'soft', 'firm']);
    expect(freeIds('tread')).toEqual(['all', 'hardpack', 'sand', 'mud']);

    const ids = SETTINGS.map((s) => s.id);
    const tail = ['springs', 'tread', 'frame', 'wheel-set', 'damper', 'bias'];
    expect(ids.slice(-tail.length)).toEqual(tail);
  });

  test('every option of every setting on every bike moves what it says and has a cost', () => {
    for (const bike of BIKES_IN_ORDER) {
      const stock = resolveSpec(bike);
      for (const s of settingsOf(bike)) {
        expect(s.options[0]!.effects, `${bike} ${s.id}`).toEqual({});
        for (const o of s.options.slice(1)) {
          expect(hasCost(o.effects), `${bike} ${s.id}/${o.id} must have a cost`).toBe(true);
          const now = resolveSpec(bike, { [s.id]: o.id });
          for (const [stat, v] of Object.entries(o.effects) as [Stat, number][])
            expect(READ[stat](now) / READ[stat](stock), `${bike} ${s.id}/${o.id} ${stat}`).toBeCloseTo(v);
        }
      }
    }
  });

  test('an option is closed until its stage is owned in Career, open in Open garage, and locked choices fall back to standard', () => {
    for (const bike of BIKES_IN_ORDER) {
      for (const s of settingsOf(bike)) {
        for (const o of s.options) {
          if (!o.stage) continue;
          const path = s.path!;
          const under = Array.from({ length: o.stage - 1 }, (_, i) => `${bike}/${path}/${i + 1}`);
          const enough = [...under, `${bike}/${path}/${o.stage}`];

          expect(optionOpen(under, bike, s, o), `${bike} ${s.id}/${o.id} closed`).toBe(false);
          expect(optionOpen(enough, bike, s, o), `${bike} ${s.id}/${o.id} open`).toBe(true);

          // Career without the required stage falls back to standard.
          const lockedCareer = careerOf('career', bike, { [s.id]: o.id }, [bike, ...under]);
          expect(fittedNow(lockedCareer, bike)[s.id], `${bike} ${s.id}/${o.id} fallback`).toBeUndefined();
          expect(rideOf(lockedCareer).parts[s.id]).toBeUndefined();

          // Career once the stage is owned keeps the choice.
          const openCareer = careerOf('career', bike, { [s.id]: o.id }, [bike, ...enough]);
          expect(fittedNow(openCareer, bike)[s.id], `${bike} ${s.id}/${o.id} fitted`).toBe(o.id);

          // Open garage allows every option with zero stages owned.
          const openGarage = careerOf('open', bike, { [s.id]: o.id });
          expect(fittedNow(openGarage, bike)[s.id], `${bike} ${s.id}/${o.id} open garage`).toBe(o.id);
        }
      }
    }
  });

  test('parsePaths refuses bad settings loudly', () => {
    const basePaths = [{ id: 'brakes', name: 'Brakes', blurb: '', stages: ['A', 'B', 'C'] }];
    const baseBikes = Object.fromEntries([...PATHS.keys()].map((id) => [id, { brakes: { brakes: 1.2 } }]));
    const goodChoice: Choice = { id: 'front', name: 'Front bite', blurb: 'More front, less rear.', stage: 2, effects: { frontBrake: 1.1, rearBrake: 0.9 } };
    const goodSetting: Setting = {
      id: 'bias', name: 'Brake balance', path: 'brakes',
      options: [{ id: 'standard', name: 'Standard', blurb: 'Even.', effects: {} }, goodChoice],
    };
    const parse = (settings: readonly Setting[]) => parsePaths({ paths: basePaths, bikes: baseBikes, settings });
    expect(parse([goodSetting]).size).toBe(5);

    const badSettings: readonly Setting[][] = [
      [{ ...goodSetting, id: 'brakes' }],
      [goodSetting, goodSetting],
      [{ ...goodSetting, path: 'wings' }],
      [{ ...goodSetting, options: [goodSetting.options[0]!, goodChoice, goodChoice] }],
      [{ ...goodSetting, options: [{ ...goodSetting.options[0]!, stage: 1 }, goodChoice] }],
      [{ ...goodSetting, options: [{ ...goodSetting.options[0]!, effects: { brakes: 1.1 } }, goodChoice] }],
      [{ ...goodSetting, options: [{ ...goodSetting.options[0]!, name: 'Stock' }, goodChoice] }],
      [{ ...goodSetting, options: [goodSetting.options[0]!, { ...goodChoice, stage: 0 }] }],
      [{ ...goodSetting, options: [goodSetting.options[0]!, { ...goodChoice, stage: 4 }] }],
      [{ ...goodSetting, options: [goodSetting.options[0]!, { ...goodChoice, stage: 1.5 }] }],
      [{ id: 'free-only', name: 'Free', options: [goodSetting.options[0]!, goodChoice] }],
      [{ ...goodSetting, options: [goodSetting.options[0]!, { ...goodChoice, effects: {} }] }],
      [{ ...goodSetting, options: [goodSetting.options[0]!, { ...goodChoice, effects: { horn: 1.1 } as unknown as Effects }] }],
      [{ ...goodSetting, options: [goodSetting.options[0]!, { ...goodChoice, effects: { frontBrake: 2.1, rearBrake: 0.9 } }] }],
      [{ ...goodSetting, options: [goodSetting.options[0]!, { ...goodChoice, effects: { frontBrake: 1.1, rearBrake: 0.4 } }] }],
      [{ ...goodSetting, options: [goodSetting.options[0]!, { ...goodChoice, effects: { frontBrake: 1, rearBrake: 0.9 } }] }],
      [{ ...goodSetting, options: [goodSetting.options[0]!, { ...goodChoice, effects: { frontBrake: 1.1 } }] }],
      [{ ...goodSetting, options: [goodSetting.options[0]!, { ...goodChoice, effects: { frontBrake: 1.1, mass: 0.95 } }] }],
    ];
    for (const bad of badSettings) expect(() => parse(bad), JSON.stringify(bad)).toThrow();
  });
});

describe('budget', () => {
  test.each([...BIKES_IN_ORDER])('%s complete bike stays inside the budget against stock', (id) => {
    const stock = gaugesOf(resolveSpec(id));
    const full = gaugesOf(resolveSpec(id, complete(id)));

    expect(full.power / stock.power, `${id} power`).toBeGreaterThanOrEqual(1.09);
    expect(full.power / stock.power, `${id} power`).toBeLessThanOrEqual(1.12);
    expect(full.launch, `${id} launch`).toBeGreaterThan(stock.launch);
    expect(full.top / stock.top, `${id} top`).toBeGreaterThanOrEqual(1.03);
    expect(full.top / stock.top, `${id} top`).toBeLessThanOrEqual(1.05);
    expect(full.weight / stock.weight, `${id} weight`).toBeGreaterThanOrEqual(0.91);
    expect(full.weight / stock.weight, `${id} weight`).toBeLessThanOrEqual(0.94);
    expect(full.grip / stock.grip, `${id} grip`).toBeGreaterThanOrEqual(1.07);
    expect(full.grip / stock.grip, `${id} grip`).toBeLessThanOrEqual(1.09);
    expect(full.brakes / stock.brakes, `${id} brakes`).toBeGreaterThanOrEqual(1.25);
    expect(full.brakes / stock.brakes, `${id} brakes`).toBeLessThanOrEqual(1.30);
    expect(full.landings / stock.landings, `${id} landings`).toBeGreaterThanOrEqual(1.20);
    expect(full.landings / stock.landings, `${id} landings`).toBeLessThanOrEqual(1.25);
  });

  test('no complete bike weighs more than 3 kg less than the stock version of the next lighter class', () => {
    const byMass = [...BIKES.keys()].toSorted((a, b) => BIKES.get(a)!.mass - BIKES.get(b)!.mass);
    for (let i = 1; i < byMass.length; i++) {
      const lighter = BIKES.get(byMass[i - 1]!)!.mass;
      const fullMass = resolveSpec(byMass[i]!, complete(byMass[i]!)).mass;
      expect(fullMass, `${byMass[i]} vs ${byMass[i - 1]}`).toBeGreaterThanOrEqual(lighter - 3);
    }
  });

  test('bikes stay in the same order by top speed complete as stock', () => {
    const byTop = (full: boolean) =>
      [...BIKES.keys()].toSorted((a, b) =>
        gaugesOf(resolveSpec(a, full ? complete(a) : {})).top - gaugesOf(resolveSpec(b, full ? complete(b) : {})).top);
    expect(byTop(true)).toEqual(byTop(false));
  });

  test('no single choice moves headline numbers past the cap', () => {
    for (const bike of BIKES_IN_ORDER) {
      const stockSpec = resolveSpec(bike);
      const stock = gaugesOf(stockSpec);
      for (const s of settingsOf(bike)) {
        for (const o of s.options.slice(1)) {
          const spec = resolveSpec(bike, { [s.id]: o.id });
          const now = gaugesOf(spec);
          expect(Math.abs(now.power / stock.power - 1), `${bike} ${s.id}/${o.id} power`).toBeLessThanOrEqual(0.14 + 1e-9);
          expect(Math.abs(now.weight / stock.weight - 1), `${bike} ${s.id}/${o.id} mass`).toBeLessThanOrEqual(0.14 + 1e-9);
          if (s.id !== 'gearing')
            expect(Math.abs(now.top / stock.top - 1), `${bike} ${s.id}/${o.id} top`).toBeLessThanOrEqual(0.14 + 1e-9);
          for (const surf of SURFACES) {
            const ratio = spec.rear.wheel.grip[surf] / stockSpec.rear.wheel.grip[surf];
            const lo = s.id === 'tread' ? 0.82 : 0.86;
            const hi = s.id === 'tread' && (o.id === 'sand' || o.id === 'mud') ? 1.2 : 1.14;
            expect(ratio, `${bike} ${s.id}/${o.id} grip ${surf}`).toBeGreaterThanOrEqual(lo - 1e-9);
            expect(ratio, `${bike} ${s.id}/${o.id} grip ${surf}`).toBeLessThanOrEqual(hi + 1e-9);
          }
        }
      }
    }
  });
});

describe('text', () => {
  test('STAT_NAMES covers every stat and change() reads cleanly', () => {
    for (const stat of Object.keys(STATS) as Stat[]) {
      expect(STAT_NAMES[stat].length, stat).toBeGreaterThan(0);
      expect(change(stat, 8)).toBe(`8% more ${STAT_NAMES[stat]}`);
      expect(change(stat, -8)).toBe(`8% less ${STAT_NAMES[stat]}`);
    }
    expect(change('rolling', -8)).toBe('8% less rolling drag');
  });
});
