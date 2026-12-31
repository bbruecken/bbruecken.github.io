/**
 * What `RiderState` means, both ways. `position` is the combined centre of mass
 * (not the model's origin on the ground), `front` and `rear` are suspension
 * compression from fully extended in m (sag included), `frontAngle` and
 * `rearAngle` are how far the wheels have turned in rad, `rider` is the body's
 * offset from seated in bike axes, and `rearSpin` is the rear tyre's surface
 * speed less the bike's speed along its own heading.
 */
import { JOINT, type BikeSpec, type BikeView } from '../contracts/bike.ts';
import type { RiderState } from '../contracts/map.ts';
import { TICK_HZ, type RiderPose } from '../contracts/sim.ts';
import type { RideSession } from '../ride/session.ts';
import { rotate, sub, wrapAngle } from '../sim/math.ts';

export function stateOfView(
  view: BikeView, extra: { rearOmega: number; rearRadius: number; throttle: number; pose: RiderPose },
): RiderState {
  const forward = rotate(view.orientation, { x: 0, y: 0, z: 1 });
  const along = view.velocity.x * forward.x + view.velocity.y * forward.y + view.velocity.z * forward.z;
  return {
    position: view.position, orientation: view.orientation, velocity: view.velocity, rider: view.rider,
    steer: view.steerAngle,
    front: view.front.compression, rear: view.rear.compression,
    frontAngle: view.front.spin, rearAngle: view.rear.spin,
    frontGrounded: view.front.grounded, rearGrounded: view.rear.grounded,
    rearSpin: extra.rearOmega * extra.rearRadius - along,
    rpm: view.powertrain.rpm,
    throttle: extra.throttle,
    pose: extra.pose,
    crashed: view.crashed,
    ...(view.fallen ? { fall: view.fallen.kind, body: sub(view.fallen.joints[JOINT.waist]!, view.position) } : {}),
  };
}

/** The way back, as far as a `RiderState` goes: what a bike is drawn from. */
export function viewOfState(state: RiderState, spec: BikeSpec): BikeView {
  return {
    position: state.position, orientation: state.orientation, velocity: state.velocity, rider: state.rider,
    steerAngle: state.steer,
    front: { compression: state.front, spin: state.frontAngle, grounded: state.frontGrounded },
    rear: { compression: state.rear, spin: state.rearAngle, grounded: state.rearGrounded },
    crashed: state.crashed,
    // Only the revs travel: they are all that is heard or seen of another's engine.
    powertrain: { kind: spec.powertrain.kind, rpm: state.rpm, gear: 1, stalled: false, charge: 1, heat: 0 },
  };
}

export function riderState(session: RideSession): RiderState {
  return stateOfView(session.sim.view, {
    rearOmega: wrapAngle(session.current.rearSpin - session.previous.rearSpin) * TICK_HZ,
    rearRadius: session.spec.rear.wheel.radius,
    throttle: session.input?.throttle ?? 0,
    pose: session.current.pose,
  });
}
