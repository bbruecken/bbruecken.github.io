/** Runs a recorded attempt through the sim again, tick by tick. No DOM. */
import type { BikeSpec, BikeView, Ground, RiderInput } from '../contracts/bike.ts';
import type { SimStep } from '../contracts/sim.ts';
import { createBikeSim } from '../sim/index.ts';
import { flatGround } from '../sim/ground.ts';
import { createPowertrain } from '../sim/powertrain/index.ts';
import { BIKES } from '../garage/bikes.ts';
import { resolveSpec } from '../garage/resolve.ts';
import { CHECK, CHECK_FIELDS, decodeInputs, stateOf, type Attempt, type Change } from './record.ts';
import { Rig } from './rig.ts';

/** FNV-1a. */
export function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Tells versions of the terrain apart: heights and surfaces at many points. */
export function groundHash(ground: Ground): string {
  let text = '';
  for (let z = -20; z <= 400; z += 1.3)
    for (const x of [-3.1, 0, 2.2, 11, 22, 33, 44, 47.3]) text += `${ground.height(x, z).toFixed(4)}${ground.surface(x, z)[0]!}`;
  return hash(text);
}

/** Tells versions of the physics apart: where a fixed two-second ride ends up. */
export function physicsHash(): string {
  const spec = resolveSpec([...BIKES.keys()][0]!, []);
  const sim = createBikeSim({ spec, ground: flatGround(), powertrain: createPowertrain(spec.powertrain), assist: 0.5 });
  for (let i = 0; i < 480; i++)
    sim.step({
      throttle: 0.6, frontBrake: i > 400 ? 0.3 : 0, rearBrake: 0, clutch: 0, steer: i > 200 ? 0.4 : 0,
      leanForward: -0.2, leanSide: 0, shiftUp: false, shiftDown: false, pose: 'seated',
    });
  return hash(stateOf(sim, 480).map((v) => v.toPrecision(10)).join());
}

/** Copies values into `target` without replacing its objects, which the sim holds on to. */
export function assignSpec(target: object, from: object): void {
  const to = target as Record<string, unknown>;
  for (const [key, value] of Object.entries(from)) {
    const old = to[key];
    if (value && typeof value === 'object' && !Array.isArray(value) && old && typeof old === 'object')
      assignSpec(old, value as object);
    else to[key] = value;
  }
}

export interface Mismatch {
  /** Tick of the first checkpoint that differs. */
  tick: number;
  field: string;
  recorded: number;
  replayed: number;
}

export interface Tick {
  /** 1 for the first. */
  tick: number;
  input: RiderInput;
  step: SimStep;
  rig: Rig;
  view: BikeView;
}

export interface Check { checked: number; mismatch: Mismatch | null; worstPosition: number }

/** A bike other than the recorded one, at the start and after each change. */
export interface Override { start: BikeSpec; after(change: Change): BikeSpec | undefined }

/**
 * Re-simulates an attempt, giving each tick to `visit`, and compares the state
 * with the recorded checkpoints. `bike` overrides the recorded one, for seeing
 * what the same controls do now.
 */
export function rerun(attempt: Attempt, ground: Ground, visit: (t: Tick) => void, bike?: Override): Check {
  const fresh = (s: BikeSpec) => JSON.parse(JSON.stringify(s)) as BikeSpec;
  const own = fresh(bike?.start ?? attempt.spec);
  const rig = new Rig(own, ground, attempt.assist, attempt.start, attempt.launch);
  const result: Check = { checked: 0, mismatch: null, worstPosition: 0 };
  const points = attempt.checkpoints;
  let next = 0;
  let change = 0;
  let tick = 0;
  for (const input of decodeInputs(attempt.inputs)) {
    for (; change < attempt.changes.length && attempt.changes[change]!.tick <= tick; change++) {
      const made = attempt.changes[change]!;
      const s = bike ? bike.after(made) : made.spec;
      if (s) assignSpec(own, fresh(s));
    }
    const step = rig.step(input);
    tick++;
    if (next < points.length && points[next] === tick) {
      const now = stateOf(rig.sim, tick);
      result.checked++;
      result.worstPosition = Math.max(result.worstPosition,
        Math.hypot(now[1]! - points[next + 1]!, now[2]! - points[next + 2]!, now[3]! - points[next + 3]!));
      for (let i = 1; i < CHECK && !result.mismatch; i++)
        if (now[i] !== points[next + i]! && !(now[i] === 0 && points[next + i] === 0))
          result.mismatch = { tick, field: CHECK_FIELDS[i]!, recorded: points[next + i]!, replayed: now[i]! };
      next += CHECK;
    }
    visit({ tick, input, step, rig, view: rig.sim.view });
  }
  return result;
}
