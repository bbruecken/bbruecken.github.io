import type { GasSpec, PowertrainInput, PowertrainModel, PowertrainState } from '../../contracts/bike.ts';
import { clamp, finite, lag, RPM_PER_RADS, torqueAt } from './util.ts';

/** Chain and gearbox losses while driving. */
const EFFICIENCY = 0.92;
/** The rev limiter fades combustion out over this many rpm below the limit. */
const LIMITER_BAND = 200;
/** No drive for this long after a gear change, s. */
const SHIFT_CUT = 0.06;
/** Compression drag of a stopped engine at the crank, as a multiple of engineBraking. */
const STALLED_DRAG = 1.5;
/**
 * Lowest rear wheel inertia the clutch coupling is tuned for, kg·m². The model
 * is not told the real one; assuming a low value keeps the coupling soft enough
 * to stay stable for any heavier wheel.
 */
const WHEEL_INERTIA_FLOOR = 0.5;
/** Gears up to this one have the automatic launch clutch. */
const AUTO_LAUNCH_GEARS = 2;

/**
 * Crank with its own inertia, joined to the gearbox by a clutch that can slip.
 * A locked clutch is a stiff torsion spring and damper (as a real cush drive
 * is), which stays stable when the wheel speed is imposed from outside.
 *
 * The automatic clutch: with the throttle shut it opens as the bike slows to a
 * stop, in any gear. With throttle in first or second it engages with rpm, so a
 * launch cannot stall. In higher gears opening the throttle leaves it fully
 * engaged, and too little road speed stalls the engine.
 */
export class GasPowertrain implements PowertrainModel {
  readonly state: PowertrainState;
  private readonly spec: GasSpec;
  /** Crank speed, rad/s. */
  private crank = 0;
  private throttle = 0;
  private twist = 0;
  private cut = 0;
  private readonly launchRpm: number;
  private readonly autoTorque: number;

  constructor(spec: GasSpec) {
    this.spec = spec;
    let peakRpm = spec.torqueCurve[0]![0];
    let peak = 0;
    for (const [rpm, torque] of spec.torqueCurve)
      if (torque > peak) [peak, peakRpm] = [torque, rpm];
    this.launchRpm = spec.idleRpm + 0.75 * (peakRpm - spec.idleRpm);
    this.autoTorque = 1.2 * peak;
    this.state = { kind: 'gas', rpm: 0, gear: 1, stalled: false, charge: 1, heat: 0 };
    this.reset();
  }

  reset(): void {
    this.crank = this.spec.idleRpm / RPM_PER_RADS;
    this.throttle = 0;
    this.twist = 0;
    this.cut = 0;
    Object.assign(this.state, { rpm: this.spec.idleRpm, gear: 1, stalled: false });
  }

  step(input: PowertrainInput): number {
    const s = this.spec;
    const st = this.state;
    const dt = clamp(finite(input.dt), 0, 0.05);
    if (dt === 0) return 0;
    const command = clamp(finite(input.throttle));
    const lever = clamp(finite(input.clutch));
    const wheel = clamp(finite(input.wheelSpeed), -1000, 1000);

    const gear = clamp(st.gear + (input.shiftUp ? 1 : 0) - (input.shiftDown ? 1 : 0), 1, s.gears.length);
    if (gear !== st.gear) {
      st.gear = gear;
      this.cut = SHIFT_CUT;
      this.twist = 0;
    }
    this.cut = Math.max(0, this.cut - dt);
    this.throttle = lag(this.throttle, command, s.throttleResponse, dt);

    const ratio = s.gears[st.gear - 1]!;
    const gearbox = wheel * ratio;
    const inputRpm = gearbox * RPM_PER_RADS;

    if (st.stalled) {
      if (lever > 0.5 && command > 0.05) {
        st.stalled = false;
        this.crank = s.idleRpm / RPM_PER_RADS;
        this.twist = 0;
      } else {
        // A dead engine in gear holds the rear wheel back, fading to nothing at rest.
        this.crank = 0;
        st.rpm = 0;
        const drag = STALLED_DRAG * s.engineBraking * (1 - lever);
        return -drag * clamp(gearbox / 50, -1, 1) * ratio;
      }
    }

    const rpm = this.crank * RPM_PER_RADS;
    const engine = this.engineTorque(rpm);

    let engage = 1 - lever;
    let capacity = s.clutchCapacity;
    const throttleOpen = command > 0.05;
    if (!throttleOpen) {
      // Starts just above idle, so a bike in gear does not creep along by itself.
      const from = s.idleRpm * 1.05;
      engage *= clamp((inputRpm - from) / (s.idleRpm * 0.45));
    } else if (st.gear <= AUTO_LAUNCH_GEARS) {
      const low = 0.7 * this.launchRpm;
      const auto = clamp((Math.max(rpm, inputRpm) - low) / (this.launchRpm - low));
      if (auto < 1) capacity = Math.min(capacity, auto * this.autoTorque);
    }
    capacity *= this.cut > 0 ? 0 : engage;

    const slip = this.crank - gearbox;
    const reduced = 1 / (1 / s.inertia + (ratio * ratio) / WHEEL_INERTIA_FLOOR);
    const stiffness = reduced * 70 * 70;
    const damping = (0.8 * reduced) / dt;
    this.twist += slip * dt;
    const wanted = stiffness * this.twist + damping * slip;
    const clutch = clamp(wanted, -capacity, capacity);
    // While slipping the spring holds only what the clutch can pass on.
    if (clutch !== wanted) this.twist = clamp((clutch - damping * slip) / stiffness, -capacity / stiffness, capacity / stiffness);

    this.crank = Math.max(0, this.crank + ((engine - clutch) / s.inertia) * dt);
    st.rpm = this.crank * RPM_PER_RADS;

    const engaged = engage > 0.3 && this.cut === 0;
    if (engaged && st.rpm < s.stallRpm) {
      st.stalled = true;
      st.rpm = 0;
      this.crank = 0;
      this.twist = 0;
    }
    return clutch * ratio * (clutch > 0 ? EFFICIENCY : 1);
  }

  private engineTorque(rpm: number): number {
    const s = this.spec;
    // Idle governor: enough throttle to hold idle when the rider gives none.
    const idle = clamp((s.idleRpm - rpm) / (0.15 * s.idleRpm));
    // A little twist of the grip already lets in a lot of air.
    const open = Math.max(this.throttle * (2 - this.throttle), idle);
    const limiter = clamp((s.limitRpm - rpm) / LIMITER_BAND);
    const fired = open * limiter * torqueAt(s.torqueCurve, rpm);
    const braking = (1 - open * limiter) * s.engineBraking * (rpm / s.limitRpm);
    return fired - braking;
  }
}
