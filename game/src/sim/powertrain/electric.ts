import type { ElectricSpec, PowertrainInput, PowertrainModel, PowertrainState } from '../../contracts/bike.ts';
import { clamp, finite, lag, RPM_PER_RADS } from './util.ts';

/** Chain losses while driving. */
const EFFICIENCY = 0.95;
/** Share of battery energy that reaches the motor shaft. */
const DISCHARGE_EFFICIENCY = 0.88;
/** Share of braking energy that gets back into the pack. */
const REGEN_EFFICIENCY = 0.6;
/** Winding loss at peak torque, as a share of peak power. Paid even at rest. */
const COPPER_LOSS = 0.08;
/** Seconds of peak output to go from cool to the limit, and the cooling time constant. */
const HEAT_TIME = 120;
const COOL_TIME = 200;
/** Heat where power starts to be cut, and the share left at the limit. */
const HEAT_KNEE = 0.7;
const HEAT_FLOOR = 0.35;
/** Charge below which power tapers to nothing. */
const LOW_CHARGE = 0.15;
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
    this.state = { kind: 'electric', rpm: 0, gear: 1, stalled: false, charge: 1, heat: 0 };
  }

  reset(): void {
    this.throttle = 0;
    Object.assign(this.state, { rpm: 0, charge: 1, heat: 0 });
  }

  step(input: PowertrainInput): number {
    const s = this.spec;
    const st = this.state;
    const dt = clamp(finite(input.dt), 0, 0.05);
    if (dt === 0) return 0;
    this.throttle = lag(this.throttle, clamp(finite(input.throttle)), s.throttleResponse, dt);

    const speed = clamp(finite(input.wheelSpeed), -1000, 1000) * s.gear;
    const limit = s.limitRpm / RPM_PER_RADS;

    const heatCut = 1 - (1 - HEAT_FLOOR) * clamp((st.heat - HEAT_KNEE) / (1 - HEAT_KNEE));
    const chargeCut = clamp(st.charge / LOW_CHARGE);
    const available = Math.min(s.peakTorque, s.peakPower / Math.max(Math.abs(speed), 1));
    const limiter = clamp((limit - speed) / (LIMITER_BAND * limit));
    const open = this.throttle ** (s.throttleCurve ?? 1);
    const drive = open * available * limiter * heatCut * chargeCut;

    // Regen only ever opposes forward rotation, and is gone at standstill.
    const regenLimit = Math.min(s.regenTorque, s.peakPower / Math.max(speed, 1));
    const regen = regenLimit * clamp(1 - this.throttle / 0.1) * clamp(speed / REGEN_FADE);
    const torque = drive - regen;

    const load = drive / s.peakTorque;
    const loss = COPPER_LOSS * s.peakPower * load * load;
    const used = drive * Math.max(speed, 0);
    const recovered = regen * Math.max(speed, 0);
    const joules = (recovered * REGEN_EFFICIENCY - used / DISCHARGE_EFFICIENCY - loss) * dt;
    st.charge = clamp(st.charge + joules / s.batteryEnergy);

    const work = 0.5 * load * load + (0.5 * (used + 0.5 * recovered)) / s.peakPower;
    st.heat = clamp(st.heat + ((s.heatRate * work) / HEAT_TIME - st.heat / COOL_TIME) * dt);
    st.rpm = Math.abs(speed) * RPM_PER_RADS;
    return torque * s.gear * (torque > 0 ? EFFICIENCY : 1);
  }
}
