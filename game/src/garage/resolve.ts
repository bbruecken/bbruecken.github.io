import type { BikeSpec, Surface } from '../contracts/bike.ts';
import type { Fitted, Stat } from '../contracts/upgrades.ts';
import { effectsOf } from '../progression/upgrades.ts';
import { BIKES } from './bikes.ts';

/** A copy of the bike being modified, plus changes to the gas torque curve. */
interface Draft {
  spec: BikeSpec;
  /** Multiplier on torque up to the rpm of peak torque. */
  low: number;
  /** Multiplier on torque from the rpm of peak power up. */
  top: number;
  /** Multiplier on the rev limit. */
  revs: number;
}
type Apply = (draft: Draft, value: number) => void;

const both = (f: (end: BikeSpec['front'], value: number) => void): Apply => (d, v) => {
  f(d.spec.front, v);
  f(d.spec.rear, v);
};
const grip = (...surfaces: Surface[]) => both((end, v) => {
  for (const s of surfaces) end.wheel.grip[s] *= v;
});

/** Every stat must be listed, so a new one fails to compile until handled. */
const APPLY: Record<Stat, Apply> = {
  pull: (d, v) => {
    if (d.spec.powertrain.kind === 'gas') d.low *= v;
    else d.spec.powertrain.peakTorque *= v;
  },
  topPower: (d, v) => {
    if (d.spec.powertrain.kind === 'gas') d.top *= v;
    else d.spec.powertrain.peakPower *= v;
  },
  revLimit: (d, v) => {
    // Gas applies this with the curve, which has to stretch along with the limit.
    if (d.spec.powertrain.kind === 'gas') d.revs *= v;
    else d.spec.powertrain.limitRpm *= v;
  },
  throttleResponse: (d, v) => {
    d.spec.powertrain.throttleResponse *= v;
  },
  spinning: (d, v) => {
    d.spec.powertrain.inertia *= v;
  },
  clutchBite: (d, v) => {
    if (d.spec.powertrain.kind === 'gas') d.spec.powertrain.clutchCapacity *= v;
  },
  recharge: (d, v) => {
    if (d.spec.powertrain.kind === 'electric') d.spec.powertrain.regenTorque *= v;
  },
  charge: (d, v) => {
    if (d.spec.powertrain.kind === 'electric') d.spec.powertrain.batteryEnergy *= v;
  },
  heat: (d, v) => {
    if (d.spec.powertrain.kind === 'electric') d.spec.powertrain.heatRate *= v;
  },
  mass: (d, v) => {
    d.spec.mass *= v;
  },
  travel: both(({ suspension }, v) => {
    suspension.travel *= v;
  }),
  // Damping takes most of a landing, stiffness near the end of the travel the rest.
  landings: both(({ suspension }, v) => {
    suspension.compression *= v;
    suspension.rebound *= Math.sqrt(v);
    suspension.bottomOutRate *= v;
  }),
  grip: grip('hardpack', 'loam', 'sand', 'mud', 'grass', 'concrete'),
  brakes: both(({ wheel }, v) => {
    wheel.brakeTorque *= v;
  }),
  wheelInertia: both(({ wheel }, v) => {
    wheel.inertia *= v;
  }),
  springs: both(({ suspension }, v) => {
    suspension.springRate *= v;
  }),
  damping: both(({ suspension }, v) => {
    suspension.compression *= v;
    suspension.rebound *= v;
  }),
  gearing: ({ spec: { powertrain: p } }, v) => {
    if (p.kind === 'gas') p.gears = p.gears.map((g) => g * v);
    else p.gear *= v;
  },
  gripHardpack: grip('hardpack'),
  gripSand: grip('sand'),
  gripMud: grip('mud'),
  gripConcrete: grip('concrete'),
  gripLoam: grip('loam'),
  gripGrass: grip('grass'),
  frontBrake: ({ spec }, v) => {
    spec.front.wheel.brakeTorque *= v;
  },
  rearBrake: ({ spec }, v) => {
    spec.rear.wheel.brakeTorque *= v;
  },
  bottomOut: both(({ suspension }, v) => {
    suspension.bottomOutRate *= v;
  }),
  engineBraking: ({ spec: { powertrain: p } }, v) => {
    if (p.kind === 'gas') p.engineBraking *= v;
  },
  stall: ({ spec: { powertrain: p } }, v) => {
    if (p.kind === 'gas') p.stallRpm *= v;
  },
  gearSpread: ({ spec: { powertrain: p } }, v) => {
    if (p.kind !== 'gas') return;
    const middle = p.gears[p.gears.length >> 1]!;
    p.gears = p.gears.map((g) => middle * (g / middle) ** v);
  },
  wheelbase: ({ spec }, v) => {
    spec.wheelbase *= v;
  },
  comHeight: ({ spec }, v) => {
    spec.comHeight *= v;
  },
  comForward: ({ spec }, v) => {
    spec.comForward *= v;
  },
  stability: ({ spec }, v) => {
    spec.stability *= v;
  },
  sharpDamping: both(({ suspension }, v) => {
    suspension.sharpDamping = (suspension.sharpDamping ?? 1) * v;
  }),
  rolling: both(({ wheel }, v) => {
    wheel.rolling = (wheel.rolling ?? 1) * v;
  }),
  throttleCurve: ({ spec: { powertrain: p } }, v) => {
    if (p.kind === 'electric') p.throttleCurve = (p.throttleCurve ?? 1) * v;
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

/** A bike with what is fitted on it; what does not fit is left off. Always a new object: the bike data is never touched. */
export function resolveSpec(bike: string, fitted: Fitted = {}): BikeSpec {
  const base = BIKES.get(bike);
  if (!base) throw new Error(`unknown bike "${bike}"`);
  // The core build has no DOM or Node types, and specs are plain JSON data.
  const spec = JSON.parse(JSON.stringify(base)) as BikeSpec;
  const draft: Draft = { spec, low: 1, top: 1, revs: 1 };
  for (const effects of effectsOf(bike, fitted))
    for (const [stat, value] of Object.entries(effects) as [Stat, number][]) APPLY[stat](draft, value);
  tune(draft);
  return spec;
}
