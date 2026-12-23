/**
 * The ride itself, with no DOM and no graphics: sim, gearbox, scorer, respawns
 * and the state to draw. One call to `tick` is one sim step.
 */
import type { BikeSpec, Ground, Quat, RiderInput, Vec3 } from '../contracts/bike.ts';
import { TICK_HZ, type RiderPose, type SimStep } from '../contracts/sim.ts';
import { createAutoShift } from '../sim/autoshift.ts';
import { createBikeSim, type CrashReason, type MotoSim } from '../sim/index.ts';
import { clamp, rotate } from '../sim/math.ts';
import { createPowertrain } from '../sim/powertrain/index.ts';
import { compressionAt } from '../sim/suspension.ts';
import { TUNING } from '../sim/tuning.ts';
import { RunScorer, type ScoreEvent } from '../tricks/scorer.ts';
import { applyFeel, buildSpec, type RideConfig } from './setup.ts';
import { Progress, type FeatureId } from './track.ts';

export const DT = 1 / TICK_HZ;
/** Most time caught up in one frame, s. */
export const MAX_CATCH_UP = 0.1;
export const CRASH_PAUSE = 1.5;
export const PAR_TIME = 55;

/** One moment to draw. `origin` is the model's origin: on the ground under a resting bike. */
export interface Snapshot {
  position: Vec3;
  origin: Vec3;
  orientation: Quat;
  frontTravel: number;
  rearTravel: number;
  frontSpin: number;
  rearSpin: number;
  steer: number;
  leanSide: number;
  leanUp: number;
  leanForward: number;
  pose: RiderPose;
  frontGrounded: boolean;
  rearGrounded: boolean;
}

export type RideEvent =
  | ScoreEvent
  | { type: 'crash'; reason: CrashReason | null }
  | { type: 'reset' }
  | { type: 'lap'; time: number; rep: number };

/**
 * How far the rider's body is from seated, in bike axes, m. The one place that
 * knows where this comes from: the sim's `view.rider` once it has one, and until
 * then the copy of its movement kept here.
 */
export function riderOffset(view: object, mirrored: { x: number; z: number }): Vec3 {
  return (view as { rider?: Vec3 }).rider ?? { x: mirrored.x, y: 0, z: mirrored.z };
}

export class RideSession {
  config: RideConfig;
  sim!: MotoSim;
  spec!: BikeSpec;
  private base!: BikeSpec;
  scorer = new RunScorer();
  readonly progress = new Progress();
  private auto!: ReturnType<typeof createAutoShift>;
  private sag = { front: 0, rear: 0 };
  /** The sim does not expose where the rider is, so this repeats its movement. */
  private shift = { x: 0, z: 0, vx: 0, vz: 0 };
  previous!: Snapshot;
  current!: Snapshot;
  telemetry: SimStep['telemetry'] | null = null;
  /** The controls as given to the sim on the last tick. */
  input: RiderInput | null = null;
  crashReason: CrashReason | null = null;
  private downFor = 0;
  lapTime = 0;
  /** Counts respawns, so a camera knows to jump rather than glide. */
  respawns = 0;
  private accumulator = 0;

  constructor(private ground: Ground, config: RideConfig) {
    this.config = config;
    this.build();
    this.respawn();
  }

  private build(): void {
    const { spec, base } = buildSpec(this.config);
    this.spec = spec;
    this.base = base;
    const mass = spec.mass + spec.riderMass;
    const g = TUNING.gravity;
    this.sag = {
      front: compressionAt(spec.front.suspension, mass * spec.comForward * g * Math.cos(TUNING.chassis.rake)),
      rear: compressionAt(spec.rear.suspension, mass * (1 - spec.comForward) * g),
    };
    this.sim = createBikeSim({
      spec, ground: this.ground, powertrain: createPowertrain(spec.powertrain), assist: this.config.assist,
    });
    this.auto = createAutoShift(spec);
  }

  /** Stands the bike at a point, at rest. */
  private place(x: number, z: number, heading: number): void {
    this.sim.reset({ x, y: this.ground.height(x, z), z }, heading);
    this.auto = createAutoShift(this.spec);
    this.shift = { x: 0, z: 0, vx: 0, vz: 0 };
    this.downFor = 0;
    this.crashReason = null;
    this.telemetry = null;
    this.input = null;
    this.respawns++;
    this.previous = this.current = this.snapshot('seated');
  }

  /** Back to the last safe spot, at once. The pot is lost, as the scorer sees a respawn. */
  respawn(): void {
    const { x, z, heading } = this.progress.spot;
    this.place(x, z, heading);
  }

  /** Practise one feature (resets return to it), or `null` for a run from the start line. */
  startAt(feature: FeatureId | null): void {
    this.scorer = new RunScorer(this.scorer.carry);
    this.progress.startAt(feature);
    this.lapTime = 0;
    this.respawn();
  }

  /**
   * Takes new choices. Feel sliders other than weight change the bike under the
   * rider; anything else needs a new sim, which keeps position and speed.
   */
  configure(next: RideConfig): void {
    const old = this.config;
    const rebuild = next.bike !== old.bike || next.assist !== old.assist || next.feel.mass !== old.feel.mass ||
      JSON.stringify(next.parts) !== JSON.stringify(old.parts);
    this.config = next;
    if (!rebuild) {
      applyFeel(this.spec, this.base, next.feel);
      return;
    }
    const { position, velocity, orientation, crashed } = this.sim.view;
    const riding = !crashed && this.current.rearGrounded;
    this.build();
    if (!riding) return this.respawn();
    const forward = rotate(orientation, { x: 0, y: 0, z: 1 });
    this.place(position.x, position.z, Math.atan2(forward.x, forward.z));
    this.sim.launch({ x: velocity.x, y: 0, z: velocity.z });
  }

  private moveRider(input: RiderInput): void {
    const T = TUNING.rider;
    const axis = (v: number) => (Number.isFinite(v) ? clamp(v, -1, 1) : 0);
    const down = this.sim.view.crashed;
    const s = this.shift;
    const wantX = down ? 0 : axis(input.leanSide) * T.reachSide;
    const wantZ = down ? 0 : axis(input.leanForward) * T.reachForward;
    s.vx += ((wantX - s.x) * T.quickness ** 2 - 2 * T.quickness * s.vx) * DT;
    s.vz += ((wantZ - s.z) * T.quickness ** 2 - 2 * T.quickness * s.vz) * DT;
    s.x += s.vx * DT;
    s.z += s.vz * DT;
  }

  private snapshot(pose: RiderPose): Snapshot {
    const v = this.sim.view;
    const share = this.spec.riderMass / (this.spec.mass + this.spec.riderMass);
    const rider = riderOffset(v, this.shift);
    const offset = rotate(v.orientation, {
      x: -rider.x * share, y: -this.spec.comHeight - rider.y * share, z: -rider.z * share,
    });
    return {
      position: v.position,
      origin: { x: v.position.x + offset.x, y: v.position.y + offset.y, z: v.position.z + offset.z },
      orientation: v.orientation,
      frontTravel: v.front.compression - this.sag.front,
      rearTravel: v.rear.compression - this.sag.rear,
      frontSpin: v.front.spin,
      rearSpin: v.rear.spin,
      steer: v.steerAngle,
      leanSide: rider.x,
      leanUp: rider.y,
      leanForward: rider.z,
      pose,
      frontGrounded: v.front.grounded,
      rearGrounded: v.rear.grounded,
    };
  }

  tick(raw: RiderInput): RideEvent[] {
    const input = this.config.autoGearbox ? this.auto(raw, this.sim.view, DT) : raw;
    this.input = input;
    this.moveRider(input);
    const step = this.sim.step(input);
    this.previous = this.current;
    this.current = this.snapshot(step.telemetry.pose);
    this.telemetry = step.telemetry;
    this.lapTime += DT;

    const out: RideEvent[] = [];
    const { view } = this.sim;
    for (const e of step.events)
      if (e.type === 'crash') {
        this.crashReason = this.sim.crashReason;
        out.push({ type: 'crash', reason: this.crashReason });
      }

    const riding = !view.crashed && view.rear.grounded;
    const lapDone = riding && this.progress.update(view.position.x, view.position.z);
    const scored: SimStep = lapDone
      ? { ...step, events: [...step.events, { type: 'finish', time: this.lapTime, parTime: PAR_TIME }] }
      : step;
    out.push(...this.scorer.step(scored));
    if (lapDone) {
      out.push({ type: 'lap', time: this.lapTime, rep: this.scorer.banked });
      this.scorer = new RunScorer(this.scorer.carry);
      this.lapTime = 0;
    }

    this.downFor = view.crashed ? this.downFor + DT : 0;
    const lost = view.position.y < -5 || Math.abs(view.position.x - 22) > 80 ||
      view.position.z < -60 || view.position.z > 420;
    if (this.downFor >= CRASH_PAUSE || lost) {
      this.respawn();
      out.push({ type: 'reset' });
    }
    return out;
  }

  /**
   * Runs the whole ticks that fit into `seconds`, reading input once for each.
   * Returns how far to blend from `previous` to `current`, 0 to 1.
   */
  advance(seconds: number, read: (dt: number) => RiderInput, listen: (e: RideEvent) => void): number {
    this.accumulator += Math.min(MAX_CATCH_UP, Math.max(0, seconds));
    while (this.accumulator >= DT - 1e-9) {
      this.accumulator -= DT;
      for (const e of this.tick(read(DT))) listen(e);
    }
    return clamp(this.accumulator / DT, 0, 1);
  }
}
