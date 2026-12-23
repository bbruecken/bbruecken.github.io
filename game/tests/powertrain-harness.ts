import type { BikeSpec } from '../src/contracts/bike.ts';
import { createPowertrain } from '../src/sim/powertrain/index.ts';

export const DT = 1 / 240;
const G = 9.81;
const ROLLING = 0.025;
/** 0.5 · air density · drag area of bike and rider. */
const DRAG = 0.5 * 1.2 * 0.65;
/** Tyre force per m/s of slip, N. */
const TYRE_STIFFNESS = 800;

export interface Run {
  /** Seconds to first reach each speed in `marks` (km/h); Infinity if never. */
  times: number[];
  /** km/h after `seconds`. */
  top: number;
  stalls: number;
}

/**
 * Full throttle from rest in a straight line: one mass with rolling and air
 * resistance, a rear wheel with its own inertia, and a tyre of limited grip.
 * `rearLoad` is the share of total weight on the rear tyre while driving.
 */
export function drive(spec: BikeSpec, marks: number[] = [60], seconds = 40, rearLoad = 0.7): Run {
  const pt = createPowertrain(spec.powertrain);
  const r = spec.rear.wheel.radius;
  const weight = (spec.mass + spec.riderMass) * G;
  const mass = spec.mass + spec.riderMass + spec.front.wheel.inertia / spec.front.wheel.radius ** 2;
  const grip = spec.rear.wheel.grip.hardpack * rearLoad * weight;
  const shiftAt = spec.powertrain.kind === 'gas' ? spec.powertrain.limitRpm - 500 : Infinity;
  const gears = spec.powertrain.kind === 'gas' ? spec.powertrain.gears.length : 1;
  let v = 0;
  let w = 0;
  let stalls = 0;
  let cooldown = 0;
  const times = marks.map(() => Infinity);
  for (let t = 0; t < seconds; t += DT) {
    cooldown -= DT;
    // Shift on road speed, not revs, so a slipping wheel or clutch does not shift.
    const roadRpm =
      spec.powertrain.kind === 'gas' ? ((v / r) * spec.powertrain.gears[pt.state.gear - 1]! * 30) / Math.PI : 0;
    const shiftUp = cooldown <= 0 && pt.state.gear < gears && roadRpm > shiftAt;
    if (shiftUp) cooldown = 0.3;
    const torque = pt.step({ dt: DT, throttle: 1, clutch: 0, shiftUp, shiftDown: false, wheelSpeed: w });
    const force = Math.max(-grip, Math.min(grip, TYRE_STIFFNESS * (w * r - v)));
    w += ((torque - force * r) / spec.rear.wheel.inertia) * DT;
    const resist = v > 0 ? ROLLING * weight + DRAG * v * v : 0;
    v = Math.max(0, v + ((force - resist) / mass) * DT);
    if (pt.state.stalled) stalls++;
    marks.forEach((mark, i) => {
      if (times[i] === Infinity && v * 3.6 >= mark) times[i] = t;
    });
  }
  return { times, top: v * 3.6, stalls };
}
