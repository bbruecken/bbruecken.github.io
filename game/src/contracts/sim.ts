/**
 * What the simulation reports to the rest of the game, once per fixed tick.
 * Units: seconds, metres, radians. The sim owns these values; readers never
 * write them back.
 */

export const TICK_HZ = 240;

/** What a rider does with hands and feet. Recordings and the network send the place in this list: add at the end only. The next place was once a tail whip. */
export const POSES = [
  'seated', 'no-hander', 'no-footer', 'superman', 'one-hander', 'nac-nac', 'heel-clicker', 'can-can',
] as const;
export type RiderPose = (typeof POSES)[number];

export interface Telemetry {
  dt: number;
  /** Ground speed, m/s. */
  speed: number;
  frontGrounded: boolean;
  rearGrounded: boolean;
  /** Rotation about the bike's own axes, rad/s. + = nose up. */
  pitchRate: number;
  /** + = turning left. */
  yawRate: number;
  /** Lean relative to the horizon, + = right, wrapped to [-pi, pi]. */
  roll: number;
  /** Heading minus direction of travel, wrapped to [-pi, pi]. */
  yawOffset: number;
  pose: RiderPose;
}

export type SimEvent =
  /**
   * Emitted on the first tick with ground contact after being airborne.
   * slopeError: angle between bike and ground pitch. slip: angle between
   * heading and travel. bottomOut: 0 = none, 1 = suspension fully bottomed.
   */
  | { type: 'landing'; slopeError: number; slip: number; bottomOut: number }
  /** The rider springs into a bunny hop. */
  | { type: 'hop' }
  | { type: 'crash' }
  | { type: 'respawn' }
  | { type: 'near-miss' }
  | { type: 'objective'; id: string }
  | { type: 'finish'; time: number; parTime: number };

export interface SimStep {
  telemetry: Telemetry;
  events: readonly SimEvent[];
}
