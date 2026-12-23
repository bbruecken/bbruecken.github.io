import type { Surface, Vec3 } from '../contracts/bike.ts';

const DEG = Math.PI / 180;

/**
 * Every number that shapes the feel and is not part of a BikeSpec.
 * Pairs are `[raw, learner]`, for assist 0 and 1. In between, help grows with the
 * square of assist, so the lower half of the scale stays close to raw.
 * The ones worth trying first when tuning by hand are marked (FEEL).
 */
export const TUNING = {
  gravity: 9.81,
  /** Half air density times drag area, N per (m/s)². */
  airDrag: 0.36,

  chassis: {
    /** Radius of gyration of the bare bike as a share of the wheelbase: pitch, yaw, roll. */
    gyration: { pitch: 0.34, yaw: 0.3, roll: 0.17 },
    /** The rider's own resistance to turning over, kg·m²: pitch, yaw, roll. */
    riderInertia: { pitch: 6, yaw: 1.5, roll: 5 },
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
    /** Grip gained per unit of slip at first; it then flattens towards the limit. (FEEL) */
    longStiffness: 12,
    latStiffness: 13,
    /** Distance rolled before grip builds up, m. */
    relaxation: 0.25,
    /** Radius of the tyre's rounded cross-section, m. */
    crossSection: 0.05,
    /**
     * Character of each surface. `sharp` scales how fast grip builds with slip:
     * low is vague but gives warning. `slideLoss` is the share of grip lost when
     * fully sliding: high is hard to catch. `rolling` is drag as a share of
     * load, growing by `sink` for each extra resting load pressed on it. (FEEL)
     */
    surfaces: {
      hardpack: { sharp: 1.15, slideLoss: 0.28, rolling: 0.02, sink: 0.5 },
      loam: { sharp: 0.9, slideLoss: 0.1, rolling: 0.035, sink: 0.7 },
      sand: { sharp: 0.55, slideLoss: 0.02, rolling: 0.09, sink: 0.8 },
      mud: { sharp: 0.6, slideLoss: 0.2, rolling: 0.08, sink: 0.7 },
      grass: { sharp: 0.85, slideLoss: 0.3, rolling: 0.04, sink: 0.5 },
    } satisfies Record<Surface, { sharp: number; slideLoss: number; rolling: number; sink: number }>,
  },

  rider: {
    /** Height of the rider's centre of mass above ground at rest, m, and its place
     * behind the combined centre of mass. */
    height: 1.28,
    behind: 0.04,
    /** Where full lean puts the rider, m. Back is also down, over the rear fender;
     * forward is slightly up. So pulling back and letting go is a preload. (FEEL) */
    reachForward: 0.24,
    reachBack: 0.28,
    crouch: 0.26,
    rise: 0.04,
    reachSide: 0.2,
    /** Muscles: how eagerly the body goes where it is told, 1/s, and the most power, W. */
    quickness: 14,
    maxPower: 3000,
    /**
     * Arms and legs, by direction: sideways, up, forward. Stiffness N/m, damping
     * N·s/m, strength N [pulling the rider that way back, pushing], reach m, and
     * the fastest voluntary movement m/s. Legs push hard and pull little.
     */
    limbs: {
      x: { stiffness: 12_000, damping: 1500, strength: [-1400, 1400], reach: [-0.3, 0.3], speed: 1.5 },
      y: { stiffness: 10_000, damping: 800, strength: [-600, 4200], reach: [-0.36, 0.14], speed: 3 },
      z: { stiffness: 7_000, damping: 1000, strength: [-1300, 1300], reach: [-0.36, 0.32], speed: 1.6 },
    } as Record<'x' | 'y' | 'z', {
      stiffness: number; damping: number; strength: readonly [number, number];
      reach: readonly [number, number]; speed: number;
    }>,
    /** Seat, tank and straight arms at the end of the reach. */
    stopStiffness: 50_000,
    stopDamping: 2_500,
    /** How well a crashed rider still hangs on. */
    limpHold: 0.35,
    /**
     * In the air, moving the body one way turns the bike the other. A rider who
     * bends at the hips cancels this share of that for fore-aft movement.
     */
    hipHinge: 0.8,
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
    /**
     * Cornering force that full steering asks for. A learner gets this share of
     * the grip that is really there; otherwise the stick means the same lean
     * everywhere (as if grip were `assumedGrip`) and slippery ground is the
     * rider's problem. (FEEL)
     */
    gripShare: 0.8,
    assumedGrip: 1.05,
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
    rollTorque: [60, 750],
    /** Extra at walking pace: the rider's foot on the ground. */
    footTorque: 350,
    /** Balance help fades while the rear slides between these angles. */
    slideFade: [8 * DEG, 24 * DEG],
    yawTorque: [0, 160],
    yawGain: 6,
  },

  /** Learner help against fore-aft pitching over bumps: gain 1/s, limit N·m. */
  pitchCalm: { gain: 4, torque: [0, 350] },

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
   * `brakeCut` always (it pulls the front into the turn), and further while the
   * rear carries under `rearLoad` of its resting weight, since a lifted rear
   * wheel cannot stop the bike from swapping ends.
   */
  leanHelp: { lean: [8 * DEG, 22 * DEG], wheelspin: [0.12, 0.4], throttleCut: 0.85, brakeCut: 0.65, rearLoad: 0.35 },

  /** Assist fades out engine braking as the rear turns this much slower than the ground. */
  slipperClutch: [0.03, 0.12],

  air: {
    /**
     * What the rider can still do beyond throttle, brakes and moving about, as
     * torque N·m and fastest rotation rad/s. Trim answers to lean alone. (FEEL)
     */
    trimTorque: [90, 160],
    trimRate: [0.55, 0.8],
    /** Learner help for flips: needs full lean AND throttle (or rear brake, forwards). */
    flipTorque: [0, 420],
    flipRate: 6.2,
    yawTorque: [70, 320],
    yawRate: [2.2, 5.2],
    rollTorque: [70, 200],
    /** 1/s: how sharply the asked-for rotation is chased. */
    rateGain: 9,
    /** Lean while whipping, and from leaning sideways, rad. */
    leanFromSteer: 0.35,
    leanFromSide: 0.9,
    /** Self-levelling when there is no input. (FEEL) */
    levelTorque: [12, 450],
    levelStiffness: 22,
    levelDamping: 8.5,
    /** Seconds before touchdown at which the bike starts matching the landing slope. */
    matchLanding: 0.9,
    /** Air control fades in over this time after leaving the ground. */
    fadeIn: 0.12,
    /** Turning is asked for in full only on flights this long (s); on hops shorter
     * than the first number not at all. */
    shortHop: 0.3,
    fullControl: 0.9,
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
