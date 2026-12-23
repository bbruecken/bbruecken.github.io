import type { BikeSpec, BikeView, RiderInput } from '../contracts/bike.ts';

const RPM_PER_RADS = 30 / Math.PI;
/** Shift up here, as a share of the rev limit. */
const UP = 0.9;
/** Shift down once the lower gear would turn slower than this. Must stay well
 * under UP, or it would hunt between two gears. */
const DOWN = 0.7;
/** Shortest time between shifts, s. */
const PAUSE = 0.35;

/**
 * Optional automatic gearbox: presses the shift buttons for the rider, who can
 * still shift by hand. It goes by road speed, not engine speed, so wheelspin
 * and revving in the air do not cause shifts. Does nothing on electric bikes.
 */
export function createAutoShift(spec: BikeSpec) {
  let wait = 0;
  return (input: RiderInput, view: BikeView, dt: number): RiderInput => {
    const engine = spec.powertrain;
    wait = Math.max(0, wait - dt);
    if (input.shiftUp || input.shiftDown) wait = PAUSE * 2;
    if (engine.kind !== 'gas' || wait > 0 || !view.rear.grounded || view.crashed) return input;

    const speed = Math.hypot(view.velocity.x, view.velocity.y, view.velocity.z);
    const rpmIn = (gear: number) => (speed / spec.rear.wheel.radius) * engine.gears[gear - 1]! * RPM_PER_RADS;
    const { gear } = view.powertrain;
    const shiftUp = gear < engine.gears.length && input.throttle > 0.2 && rpmIn(gear) > UP * engine.limitRpm;
    const shiftDown = gear > 1 && rpmIn(gear - 1) < DOWN * engine.limitRpm;
    if (!shiftUp && !shiftDown) return input;
    wait = PAUSE;
    return { ...input, shiftUp, shiftDown };
  };
}
