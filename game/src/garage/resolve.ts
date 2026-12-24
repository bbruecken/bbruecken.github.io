import type { BikeSpec } from '../contracts/bike.ts';
import type { PartItem, Stat } from '../contracts/items.ts';
import { ITEM_BY_ID } from '../progression/catalog.ts';
import { BIKES } from './bikes.ts';

type End = BikeSpec['front'];
type Surface = keyof End['wheel']['grip'];

/** A copy of the base bike being modified, plus changes to the gas torque curve. */
interface Draft {
  spec: BikeSpec;
  /** Multiplier on torque up to the base bike's peak-torque rpm. */
  low: number;
  /** Multiplier on torque from the base bike's peak-power rpm up. */
  top: number;
  /** Multiplier on the rev limit. */
  revs: number;
}

type Apply = (draft: Draft, value: number, part: PartItem) => void;

/** Forks act on the front, a shock on the rear, any other part on both. */
const ends = (d: Draft, part: PartItem): End[] =>
  part.slot === 'forks' ? [d.spec.front] : part.slot === 'shock' ? [d.spec.rear] : [d.spec.front, d.spec.rear];

function gearing(d: Draft, factor: number): void {
  const p = d.spec.powertrain;
  if (p.kind === 'gas') p.gears = p.gears.map((g) => g * factor);
  else p.gear *= factor;
}

function revCeiling(d: Draft, factor: number): void {
  // Gas applies this with the curve, which has to stretch along with the limit.
  if (d.spec.powertrain.kind === 'gas') d.revs *= factor;
  else d.spec.powertrain.limitRpm *= factor;
}

const grip = (surface: Surface): Apply => (d, v) => {
  for (const end of [d.spec.front, d.spec.rear]) end.wheel.grip[surface] *= v;
};

/** Every stat must be listed, so a new one fails to compile until handled. */
const APPLY: Record<Stat, Apply> = {
  peakTorque: (d, v) => {
    if (d.spec.powertrain.kind === 'gas') d.low *= v;
    else d.spec.powertrain.peakTorque *= v;
  },
  topEndPower: (d, v) => {
    if (d.spec.powertrain.kind === 'gas') d.top *= v;
    else d.spec.powertrain.peakPower *= v;
  },
  revLimit: (d, v) => revCeiling(d, v),
  throttleResponse: (d, v) => {
    d.spec.powertrain.throttleResponse *= v;
  },
  engineInertia: (d, v) => {
    d.spec.powertrain.inertia *= v;
  },
  // No field of its own: resisting a stall means running down to fewer rpm.
  // An electric motor cannot stall, so there is nothing to change there.
  stallResistance: (d, v) => {
    if (d.spec.powertrain.kind === 'gas') d.spec.powertrain.stallRpm /= v;
  },
  // No field of its own: the part is a clutch, and what a harder-biting clutch
  // changes is how much torque it passes when dumped. Electric has no clutch.
  launchGrip: (d, v) => {
    if (d.spec.powertrain.kind === 'gas') d.spec.powertrain.clutchCapacity *= v;
  },
  // Gearing gives both acceleration and top speed, so a part that states a top
  // speed is described by that alone. Alone, acceleration means shorter gearing.
  acceleration: (d, v, part) => {
    if (part.effects.topSpeed === undefined) gearing(d, v);
  },
  // On sprockets this is the gearing. On anything else (a motor with a "lower
  // ceiling") it is how fast the engine can turn.
  topSpeed: (d, v, part) => {
    if (part.slot === 'sprockets') gearing(d, 1 / v);
    else revCeiling(d, v);
  },
  regen: (d, v) => {
    if (d.spec.powertrain.kind === 'electric') d.spec.powertrain.regenTorque *= v;
  },
  batteryCapacity: (d, v) => {
    if (d.spec.powertrain.kind === 'electric') d.spec.powertrain.batteryEnergy *= v;
  },
  heat: (d, v) => {
    if (d.spec.powertrain.kind === 'electric') d.spec.powertrain.heatRate *= v;
  },
  mass: (d, v) => {
    d.spec.mass *= v;
  },
  springRate: (d, v, part) => {
    for (const end of ends(d, part)) end.suspension.springRate *= v;
  },
  damping: (d, v, part) => {
    for (const end of ends(d, part)) {
      end.suspension.compression *= v;
      end.suspension.rebound *= v;
    }
  },
  travel: (d, v, part) => {
    for (const end of ends(d, part)) end.suspension.travel *= v;
  },
  // No field of its own: a wheel follows bumps better with less compression damping.
  bumpAbsorption: (d, v, part) => {
    for (const end of ends(d, part)) end.suspension.compression /= v;
  },
  // No field of its own: big landings are held up by the bottom-out stiffness.
  landingSupport: (d, v, part) => {
    for (const end of ends(d, part)) end.suspension.bottomOutRate *= v;
  },
  gripHardpack: grip('hardpack'),
  gripLoam: grip('loam'),
  gripSand: grip('sand'),
  gripMud: grip('mud'),
  gripConcrete: grip('concrete'),
  brakePower: (d, v) => {
    for (const end of [d.spec.front, d.spec.rear]) end.wheel.brakeTorque *= v;
  },
  wheelInertia: (d, v) => {
    for (const end of [d.spec.front, d.spec.rear]) end.wheel.inertia *= v;
  },
  stability: (d, v) => {
    d.spec.stability *= v;
  },
};

/** Reshapes the torque curve: `low` and `top` scale its two halves, `revs` stretches the upper one. */
function tune(d: Draft): void {
  const p = d.spec.powertrain;
  if (p.kind !== 'gas' || (d.low === 1 && d.top === 1 && d.revs === 1)) return;
  let torqueRpm = 0;
  let powerRpm = 0;
  let bestTorque = 0;
  let bestPower = 0;
  for (const [rpm, torque] of p.torqueCurve) {
    if (torque > bestTorque) [bestTorque, torqueRpm] = [torque, rpm];
    if (torque * rpm > bestPower) [bestPower, powerRpm] = [torque * rpm, rpm];
  }
  const limit = p.limitRpm * d.revs;
  const stretch = (limit - torqueRpm) / (p.limitRpm - torqueRpm);
  p.torqueCurve = p.torqueCurve.map(([rpm, torque]) => {
    const w = Math.min(1, Math.max(0, (rpm - torqueRpm) / Math.max(1, powerRpm - torqueRpm)));
    const newRpm = rpm > torqueRpm ? torqueRpm + (rpm - torqueRpm) * stretch : rpm;
    return [newRpm, torque * (d.low + (d.top - d.low) * w)] as const;
  });
  p.limitRpm = limit;
}

/** Base bike plus parts. Always returns a new object; the base data is never touched. */
export function resolveSpec(bikeId: string, partIds: readonly string[]): BikeSpec {
  const base = BIKES.get(bikeId);
  if (!base) throw new Error(`unknown bike "${bikeId}"`);
  const spec = structuredCopy(base);
  const draft: Draft = { spec, low: 1, top: 1, revs: 1 };
  const slots = new Map<string, string>();
  const parts = partIds.map((id) => {
    const item = ITEM_BY_ID.get(id);
    if (!item) throw new Error(`unknown part "${id}"`);
    if (item.type !== 'part') throw new Error(`"${id}" is not a part`);
    const other = slots.get(item.slot);
    if (other) throw new Error(`"${id}" and "${other}" both use the ${item.slot} slot`);
    slots.set(item.slot, id);
    if (item.powertrain && item.powertrain !== spec.powertrain.kind)
      throw new Error(`"${id}" only fits a ${item.powertrain} bike, not "${bikeId}"`);
    return item;
  });
  // A fixed order, so the order parts were fitted in cannot change the result.
  parts.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const part of parts)
    for (const [stat, value] of Object.entries(part.effects) as [Stat, number][]) APPLY[stat](draft, value, part);
  tune(draft);
  return spec;
}

/** The core build has no DOM or Node types, and specs are plain JSON data. */
const structuredCopy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
