/** A recorded attempt ready to be watched: the whole of it simulated once. No DOM. */
import type { BikeSpec, BikeView, Ground, RiderInput } from '../contracts/bike.ts';
import type { MotoSim } from '../sim/index.ts';
import { TICK_HZ, type SimStep } from '../contracts/sim.ts';
import { wrapAngle } from '../sim/math.ts';
import type { Attempt } from './record.ts';
import { Damage } from '../render/damage.ts';
import { rerun, type Check } from './rerun.ts';
import type { Snapshot } from './rig.ts';

/** Every second tick is kept. */
const KEEP = 2;

interface Sample { snap: Snapshot; view: BikeView; telemetry: SimStep['telemetry']; input: RiderInput; reason: string | null; tyres: MotoSim['tyres']; damage: Damage }

export interface Playback {
  attempt: Attempt;
  check: Check;
  /** s. */
  length: number;
  /** What to draw at a time, with how far to blend towards `current`. */
  at(time: number): {
    previous: Snapshot; current: Snapshot; blend: number; spec: BikeSpec; sim: { view: BikeView };
    telemetry: SimStep['telemetry']; input: RiderInput; reason: string | null;
    wheelSpeeds: [number, number];
    tyres: MotoSim['tyres'];
    damage: Damage;
  };
}

export function prepare(attempt: Attempt, ground: Ground, recordedBuild: string): Playback {
  const samples: Sample[] = [];
  let spec!: BikeSpec;
  const damage = new Damage();
  damage.load(attempt.damage);
  /** The state above as last kept; copied only when a blow or a slide has changed it. */
  let kept = damage.copy();
  const check = rerun(attempt, ground, ({ tick, input, step, rig, view }) => {
    spec = rig.spec;
    damage.look(view, 1 / TICK_HZ);
    if (tick !== 1 && tick % KEEP !== 0 && tick !== attempt.ticks) return;
    if (!damage.same(kept)) kept = damage.copy();
    samples.push({
      snap: rig.snapshot(step.telemetry.pose), view: { ...view, powertrain: { ...view.powertrain } },
      telemetry: step.telemetry, input, reason: rig.sim.crashReason, tyres: rig.sim.tyres, damage: kept,
    });
  }, recordedBuild);
  const length = attempt.ticks / TICK_HZ;
  return {
    attempt, check, length,
    at(time) {
      const exact = (Math.min(length, Math.max(0, time)) * TICK_HZ) / KEEP;
      const i = Math.min(samples.length - 1, Math.floor(exact));
      const a = samples[i]!;
      const b = samples[Math.min(samples.length - 1, i + 1)]!;
      return {
        previous: a.snap, current: b.snap, blend: Math.min(1, exact - i), spec, sim: { view: b.view },
        telemetry: b.telemetry, input: b.input, reason: b.reason, tyres: b.tyres, damage: b.damage,
        // Samples are close enough that a wheel turns less than half way between them.
        wheelSpeeds: [wrapAngle(b.view.front.spin - a.view.front.spin), wrapAngle(b.view.rear.spin - a.view.rear.spin)]
          .map((d) => (d * TICK_HZ) / KEEP) as [number, number],
      };
    },
  };
}
