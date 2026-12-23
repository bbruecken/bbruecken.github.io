import type { Surface, Vec3 } from '../contracts/bike.ts';

const DEG = Math.PI / 180;

/**
 * Every number that shapes the feel and is not part of a BikeSpec.
 * Pairs written `[sim, assisted]` are blended by the `assist` setting (0 to 1).
 * The ones worth trying first when tuning by hand are marked (FEEL).
 */
export const TUNING = {
  gravity: 9.81,
  /** Half air density times drag area, N per (m/s)². */
  airDrag: 0.36,

  chassis: {
    /** Radius of gyration as a share of the wheelbase: pitch, yaw, roll. */
    gyration: { pitch: 0.33, yaw: 0.29, roll: 0.22 },
    /** Fork angle from vertical. */
    rake: 26 * DEG,
    /** Hard cap that keeps a violent tumble numerically sane, rad/s. */
    maxSpin: 25,
  },

  suspension: {
    /** Share of the travel at which the progressive bottom-out begins. */
    bottomOutStart: 0.65,
    /**
     * Stop past full travel, N/m and N·s/m. Heavily damped because it also
     * stands in for the rider's legs, which soak up what the suspension cannot.
     */
    stopRate: 200_000,
    stopDamping: 6_000,
    /** Dampers give less extra force above this speed (m/s), so sharp hits do not kick. */
    damperKnee: 2.5,
    damperHighSpeed: 0.6,
    /** Share of drive force that extends the rear suspension (chain pull). */
    antiSquat: 0.35,
  },

  tyre: {
    /** Grip gained per unit of slip before the limit. Higher = sharper. (FEEL) */
    longStiffness: 11,
    latStiffness: 9,
    /** Distance rolled before grip builds up, m. */
    relaxation: 0.25,
    /** Share of grip lost when fully sliding. Higher = slides are harder to catch. (FEEL) */
    slideLoss: 0.18,
    /** Radius of the tyre's rounded cross-section, m. */
    crossSection: 0.05,
    rollingResistance: {
      hardpack: 0.02, loam: 0.035, sand: 0.09, mud: 0.08, grass: 0.04,
    } satisfies Record<Surface, number>,
  },

  rider: {
    /** How far the rider's mass moves at full lean, m. (FEEL) */
    reachForward: 0.26,
    reachSide: 0.2,
    /** Quickness of moving about, rad/s. */
    quickness: 11,
    /** Time to get hands and feet back on after a pose, s. */
    poseRecovery: 0.15,
    /** Poses only start once airborne this long, s. */
    poseDelay: 0.15,
  },

  steering: {
    maxAngle: 42 * DEG,
    /** Fork response, rad/s. */
    quickness: 28,
    /** Smoothing of the player's input, 1/s. Lower = calmer, lazier. (FEEL) */
    inputRate: 9,
    /** Tightest curve at walking pace, 1/m. */
    maxCurvature: 0.32,
    /** Share of the available grip that full steering asks for. (FEEL) */
    gripShare: 0.8,
    /** Extra steering from leaning sideways. */
    fromLean: 0.3,
    maxLean: 62 * DEG,
  },

  balance: {
    /** Stiffness (1/s²) and damping (1/s) of the return to the wanted lean. (FEEL) */
    stiffness: 34,
    damping: 11,
    /** How much of that is done by counter-steering. */
    steerShare: [0.75, 1],
    /** Limit on the direct lean torque, N·m. This is what decides which mistakes are saved. */
    rollTorque: [160, 750],
    /** Extra at walking pace: the rider's foot on the ground. */
    footTorque: 350,
    yawTorque: [0, 160],
    yawGain: 6,
  },

  /** The rider's legs and arms calming fore-aft pitching over bumps: gain 1/s, limit N·m. */
  legs: { gain: 4, torque: [40, 350] },

  /** Holding wheelies and stoppies. Angles are relative to the ground. */
  pitchHold: {
    torque: [0, 450],
    stiffness: 40,
    damping: 11,
    /** Wheelie angle with the rider sitting still, and leaning fully back. (FEEL) */
    wheelieIdle: 1 * DEG,
    wheelieBack: 31 * DEG,
    stoppieIdle: 5 * DEG,
    stoppieForward: 24 * DEG,
    /** Assist eases off the throttle or front brake over this band past the hold angle. */
    easeBand: 11 * DEG,
  },

  /** Assist keeps front braking below this share of the grip; Sim lets the wheel lock. */
  frontBrakeGrip: 0.93,
  /** Assist eases throttle and rear brake while the rear slides out between these angles. (FEEL) */
  slideEase: [22 * DEG, 45 * DEG],

  /**
   * Assist while leaned over or steering: less throttle once the rear wheel
   * spins faster than the ground (share of speed), and less front brake: by
   * `brakeCut` always (it pulls the front into the turn), and further while the rear carries under `rearLoad` of its resting weight, since a lifted rear
   * wheel cannot stop the bike from swapping ends.
   */
  leanHelp: { lean: [8 * DEG, 22 * DEG], wheelspin: [0.12, 0.4], throttleCut: 0.85, brakeCut: 0.65, rearLoad: 0.35 },

  /** Assist fades out engine braking as the rear turns this much slower than the ground. */
  slipperClutch: [0.03, 0.12],

  air: {
    /** Torque the rider can apply, N·m: pitch, yaw, roll. (FEEL) */
    pitchTorque: 420,
    yawTorque: 320,
    rollTorque: 200,
    /** Fastest rotation the rider can ask for, rad/s. (FEEL) */
    pitchRate: 6.2,
    yawRate: 5.2,
    /** 1/s: how sharply the asked-for rotation is chased. */
    rateGain: 9,
    /** Lean while whipping, and from leaning sideways, rad. */
    leanFromSteer: 0.35,
    leanFromSide: 0.9,
    /** Self-levelling when there is no input. Sim keeps a little: the rider's instinct. (FEEL) */
    levelTorque: [70, 450],
    levelStiffness: 22,
    levelDamping: 8.5,
    /** Seconds before touchdown at which the bike starts matching the landing slope. */
    matchLanding: 0.9,
    /** Air tricks fade in over this time after leaving the ground. */
    fadeIn: 0.12,
    /** Rotation is asked for in full only on flights this long (s); on hops shorter than
     * the first number not at all, so leaning back through whoops is not a backflip. */
    shortHop: 0.3,
    fullControl: 0.9,
    /** Input (after the above) at which the rider's wish fully replaces self-levelling. */
    fullRequest: 0.4,
  },

  crash: {
    /** Speed left when the suspension hits its stop, m/s. */
    stopSpeed: [5.5, 8.5],
    /** Speed of frame parts into the ground, m/s. */
    frameSpeed: [3.5, 5],
    /** Lean and nose-up/nose-down angles from the ground, rad. */
    lean: 74 * DEG,
    pitch: 80 * DEG,
    /** Landing this far sideways at speed is a high-side. */
    landingSlip: [50 * DEG, 65 * DEG],
    landingSlipSpeed: 5,
  },

  body: {
    friction: 0.55,
    restitution: 0.08,
    /** 1/s, slows tumbling while something is touching the ground. */
    tumbleDamping: 2.5,
  },

  /** Below the first speed `yawOffset` reads zero, above the second it is exact, m/s. */
  yawOffsetFade: [0.7, 2.5],
  /** Assist works the clutch below this multiple of idle rpm. */
  autoClutch: 1.35,
} as const;

/**
 * Solid parts, measured on the bike at rest: `at.y` is height above ground,
 * `at.x`/`at.z` are from the centre of mass. `rider` parts move with the rider.
 * `down` parts only count once crashed (pegs fold up in a deep lean).
 */
export interface BodyPart { kind: 'rider' | 'bars' | 'frame' | 'down'; at: Vec3; radius: number }
export const BODY: readonly BodyPart[] = [
  { kind: 'rider', at: { x: 0, y: 1.72, z: 0.1 }, radius: 0.14 },
  { kind: 'rider', at: { x: 0.2, y: 1.42, z: 0 }, radius: 0.1 },
  { kind: 'rider', at: { x: -0.2, y: 1.42, z: 0 }, radius: 0.1 },
  { kind: 'rider', at: { x: 0, y: 1.2, z: -0.3 }, radius: 0.13 },
  { kind: 'bars', at: { x: 0.4, y: 1.18, z: 0.42 }, radius: 0.04 },
  { kind: 'bars', at: { x: -0.4, y: 1.18, z: 0.42 }, radius: 0.04 },
  { kind: 'frame', at: { x: 0, y: 0.4, z: -0.02 }, radius: 0.06 },
  { kind: 'frame', at: { x: 0, y: 0.98, z: -0.92 }, radius: 0.06 },
  { kind: 'down', at: { x: 0.24, y: 0.42, z: -0.12 }, radius: 0.04 },
  { kind: 'down', at: { x: -0.24, y: 0.42, z: -0.12 }, radius: 0.04 },
];
