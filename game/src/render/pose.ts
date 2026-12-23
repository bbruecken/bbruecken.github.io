import type { RiderPose } from '../contracts/sim.ts';

/**
 * Everything the bike model needs to draw one moment. The scripted rep lab fills
 * this today; the physics can fill it later. Axes: +Y up, +Z forward, +X to the
 * rider's left. Angles in radians, lengths in metres.
 */
export interface BikePose {
  /** Height of the tyres above the ground. */
  height: number;
  /** + = nose up. */
  pitch: number;
  /** + = turned left. */
  yaw: number;
  /** + = leaning right. */
  roll: number;
  /** Decide the pivot: rear contact in a wheelie, front contact in a stoppie. */
  frontGrounded: boolean;
  rearGrounded: boolean;
  rider: RiderPose;
  /** Handlebar angle, + = left. */
  steer: number;
  frontSpin: number;
  rearSpin: number;
  /** Suspension compression, m. */
  frontCompression: number;
  rearCompression: number;
}

export const restingPose = (): BikePose => ({
  height: 0, pitch: 0, yaw: 0, roll: 0, frontGrounded: true, rearGrounded: true, rider: 'seated',
  steer: 0, frontSpin: 0, rearSpin: 0, frontCompression: 0, rearCompression: 0,
});
