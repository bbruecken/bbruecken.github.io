/** Blends two sim states and places the bike model. */
import { Quaternion } from 'three';
import type { BikeSpec, Vec3 } from '../contracts/bike.ts';
import type { BikeGeometry, BikeModel } from '../render/bike.ts';
import { TUNING } from '../sim/tuning.ts';
import type { Snapshot } from './rig.ts';

export function geometryOf(spec: BikeSpec): BikeGeometry {
  const rearZ = -spec.comForward * spec.wheelbase;
  return {
    rearZ, frontZ: rearZ + spec.wheelbase, rearRadius: spec.rear.wheel.radius,
    frontRadius: spec.front.wheel.radius, rake: TUNING.chassis.rake,
    engine: spec.powertrain.kind === 'electric' ? 'electric' : /two-stroke/i.test(spec.name) ? 'two-stroke' : 'four-stroke',
  };
}

const TAU = Math.PI * 2;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Spin wraps at a full turn; take the short way. */
const turn = (a: number, b: number, t: number) => a + (((((b - a) % TAU) + TAU * 1.5) % TAU) - Math.PI) * t;
export const mixVec = (a: Vec3, b: Vec3, t: number): Vec3 =>
  ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z: mix(a.z, b.z, t) });

const qa = new Quaternion();
const qb = new Quaternion();

export function placeBike(model: BikeModel, a: Snapshot, b: Snapshot, t: number, dt: number): void {
  const { x, y, z } = a.origin;
  model.root.position.set(mix(x, b.origin.x, t), mix(y, b.origin.y, t), mix(z, b.origin.z, t));
  qa.set(a.orientation.x, a.orientation.y, a.orientation.z, a.orientation.w);
  qb.set(b.orientation.x, b.orientation.y, b.orientation.z, b.orientation.w);
  model.root.quaternion.slerpQuaternions(qa, qb, t);
  model.animate({
    frontTravel: mix(a.frontTravel, b.frontTravel, t),
    rearTravel: mix(a.rearTravel, b.rearTravel, t),
    frontSpin: turn(a.frontSpin, b.frontSpin, t),
    rearSpin: turn(a.rearSpin, b.rearSpin, t),
    steer: mix(a.steer, b.steer, t),
    leanSide: mix(a.leanSide, b.leanSide, t),
    leanUp: mix(a.leanUp, b.leanUp, t),
    leanForward: mix(a.leanForward, b.leanForward, t),
    rider: b.pose,
  }, dt);
  if (b.fallen) model.fall(a.fallen ?? b.fallen, b.fallen, t);
}
