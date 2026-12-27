/** What the rider has chosen, and the bike that results. */
import type { BikeSpec } from '../contracts/bike.ts';
import type { PartItem, PartSlot, Powertrain } from '../contracts/items.ts';
import type { PadPresetName, Tuning } from '../input/bindings.ts';
import { BIKES } from '../garage/bikes.ts';
import { ANALOG_PARTS } from '../input/bindings.ts';
import { resolveSpec } from '../garage/resolve.ts';
import { DEFAULT_ASSIST, FEEL_SLIDERS, readTuning } from '../sim/index.ts';
import { ITEMS } from '../progression/catalog.ts';

/** Live multipliers on the resolved bike; 1 = as it comes. */
export const FEEL_KEYS = [
  'frontSpring', 'rearSpring', 'compression', 'rebound', 'power', 'brakes', 'mass',
] as const;
export type FeelKey = (typeof FEEL_KEYS)[number];
export type Feel = Record<FeelKey, number>;

export const FEEL_NAMES: Record<FeelKey, string> = {
  frontSpring: 'Front spring', rearSpring: 'Rear spring', compression: 'Damping in', rebound: 'Damping out',
  power: 'Power', brakes: 'Brakes', mass: 'Bike weight',
};

export interface RideConfig {
  bike: string;
  parts: Partial<Record<PartSlot, string>>;
  /** 0 = Sim, 1 = Assisted. */
  assist: number;
  autoGearbox: boolean;
  feel: Feel;
}

/** As the sim ships them, read before anything can have moved a slider. */
export const SLIDER_DEFAULTS: ReadonlyMap<string, number> = new Map(FEEL_SLIDERS.map((s) => [s.path, readTuning(s.path)]));

/** The sim sliders that are away from their defaults. */
export const changedSliders = (): Record<string, number> => Object.fromEntries(
  [...SLIDER_DEFAULTS].flatMap(([path, was]) => (readTuning(path) === was ? [] : [[path, readTuning(path)]])));

export const defaultFeel = (): Feel => Object.fromEntries(FEEL_KEYS.map((k) => [k, 1])) as Feel;
export const defaultConfig = (): RideConfig => ({
  bike: 'bike-gas-125', parts: {}, assist: DEFAULT_ASSIST, autoGearbox: true, feel: defaultFeel(),
});

export const powertrainOf = (bike: string): Powertrain => BIKES.get(bike)!.powertrain.kind;

/** Best laps and ghosts are kept apart by this: the bike as it comes, or the bike with any parts on it. */
export const lapClass = ({ bike, parts }: Pick<RideConfig, 'bike' | 'parts'>): string =>
  Object.keys(parts).length > 0 ? `${bike}+parts` : bike;

/** Parts that fit this bike, grouped by slot. */
export function partsFor(bike: string): Map<PartSlot, PartItem[]> {
  const kind = powertrainOf(bike);
  const out = new Map<PartSlot, PartItem[]>();
  for (const item of ITEMS) {
    if (item.type !== 'part' || (item.powertrain && item.powertrain !== kind)) continue;
    out.set(item.slot, [...(out.get(item.slot) ?? []), item]);
  }
  return out;
}

/** The bike with its parts, before the feel multipliers. Parts that do not fit are left off. */
export function baseSpec(config: RideConfig): BikeSpec {
  const fits = partsFor(config.bike);
  const parts = Object.entries(config.parts).flatMap(([slot, id]) =>
    fits.get(slot as PartSlot)?.some((p) => p.id === id) ? [id] : []);
  return resolveSpec(config.bike, parts);
}

/**
 * Writes `base` times `feel` into `target`. The sim reads these fields every
 * tick (mass is the exception), so a bike being ridden changes as they do.
 */
export function applyFeel(target: BikeSpec, base: BikeSpec, feel: Feel): void {
  for (const end of ['front', 'rear'] as const) {
    const s = target[end].suspension;
    const b = base[end];
    s.springRate = b.suspension.springRate * feel[end === 'front' ? 'frontSpring' : 'rearSpring'];
    s.compression = b.suspension.compression * feel.compression;
    s.rebound = b.suspension.rebound * feel.rebound;
    target[end].wheel.brakeTorque = b.wheel.brakeTorque * feel.brakes;
  }
  const p = target.powertrain;
  if (p.kind === 'gas' && base.powertrain.kind === 'gas') {
    p.torqueCurve = base.powertrain.torqueCurve.map(([rpm, torque]) => [rpm, torque * feel.power] as const);
    p.clutchCapacity = base.powertrain.clutchCapacity * feel.power;
  } else if (p.kind === 'electric' && base.powertrain.kind === 'electric') {
    p.peakTorque = base.powertrain.peakTorque * feel.power;
    p.peakPower = base.powertrain.peakPower * feel.power;
  }
  target.mass = base.mass * feel.mass;
}

export function buildSpec(config: RideConfig): { spec: BikeSpec; base: BikeSpec } {
  const base = baseSpec(config);
  const spec = baseSpec(config);
  applyFeel(spec, base, config.feel);
  return { spec, base };
}

/** The numbers worth sending back after a tuning session. */
export function settingsText(
  config: RideConfig, controller: { preset: PadPresetName; tuning: Readonly<Tuning> },
): string {
  const { spec } = buildSpec(config);
  const end = (e: BikeSpec['front']) => ({
    springRate: Math.round(e.suspension.springRate),
    compression: Math.round(e.suspension.compression),
    rebound: Math.round(e.suspension.rebound),
    brakeTorque: Math.round(e.wheel.brakeTorque),
  });
  const p = spec.powertrain;
  return JSON.stringify({
    ...config,
    controller: {
      preset: controller.preset,
      ...Object.fromEntries(ANALOG_PARTS.map((part) => [part, controller.tuning[part]])),
    },
    sim: { changed: changedSliders(), all: Object.fromEntries(FEEL_SLIDERS.map((s) => [s.path, readTuning(s.path)])) },
    resolved: {
      mass: Number(spec.mass.toFixed(1)),
      front: end(spec.front), rear: end(spec.rear),
      power: p.kind === 'gas'
        ? { peakTorque: Number(Math.max(...p.torqueCurve.map(([, t]) => t)).toFixed(1)), clutchCapacity: Math.round(p.clutchCapacity) }
        : { peakTorque: Math.round(p.peakTorque), peakPower: Math.round(p.peakPower) },
    },
  }, null, 1);
}
