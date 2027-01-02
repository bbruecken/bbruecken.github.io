import type { ElectricSpec, PowertrainInput, PowertrainModel, PowertrainState } from '../../contracts/bike.ts';
import { clamp, finite, lag, RPM_PER_RADS } from './util.ts';

/** Chain losses while driving. */
const EFFICIENCY = 0.95;
/** Motor speed under which regen fades out, rad/s. */
const REGEN_FADE = 100;
/** The limiter fades torque out over this share of limitRpm. */
const LIMITER_BAND = 0.06;

export class ElectricPowertrain implements PowertrainModel {
  readonly state: PowertrainState;
  private readonly spec: ElectricSpec;
  private throttle = 0;

  constructor(spec: ElectricSpec) {
    this.spec = spec;
    this.state = { kind: 'electric', rpm: 0, gear: 1, stalled: false };
  }

  reset(): void {
    this.throttle = 0;
    this.state.rpm = 0;
  }

  step(input: PowertrainInput): number {
    const s = this.spec;
    const st = this.state;
    const dt = clamp(finite(input.dt), 0, 0.05);
    if (dt === 0) return 0;
    this.throttle = lag(this.throttle, clamp(finite(input.throttle)), s.throttleResponse, dt);

    const speed = clamp(finite(input.wheelSpeed), -1000, 1000) * s.gear;
    const limit = s.limitRpm / RPM_PER_RADS;

    const available = Math.min(s.peakTorque, s.peakPower / Math.max(Math.abs(speed), 1));
    const limiter = clamp((limit - speed) / (LIMITER_BAND * limit));
    const open = this.throttle ** (s.throttleCurve ?? 1);
    const drive = open * available * limiter;

    // Regen only ever opposes forward rotation, and is gone at standstill.
    const regenLimit = Math.min(s.regenTorque, s.peakPower / Math.max(speed, 1));
    const regen = regenLimit * clamp(1 - this.throttle / 0.1) * clamp(speed / REGEN_FADE);
    const torque = drive - regen;

    st.rpm = Math.abs(speed) * RPM_PER_RADS;
    return torque * s.gear * (torque > 0 ? EFFICIENCY : 1);
  }
}
