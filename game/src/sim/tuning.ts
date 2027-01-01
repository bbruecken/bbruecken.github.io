import type { FallKind, Surface, Vec3 } from '../contracts/bike.ts';
import type { SurfaceFeel } from './tyre.ts';

const DEG = Math.PI / 180;

/**
 * Every number that shapes the feel and is not part of a BikeSpec.
 * Pairs are `[raw, learner]`, for assist 0 and 1. In between, help grows with the
 * square of assist, so the lower half of the scale stays close to raw.
 * The ones worth trying first when tuning by hand are marked (FEEL).
 */
const START = {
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
    /** All grip, everywhere, times this. More than the corners ask for, so that no tyre lets go by itself. (FEEL) */
    overall: 1.45,
    /** Grip gained per unit of slip at first; it then flattens towards the limit. (FEEL) */
    longStiffness: 12,
    latStiffness: 13,
    /** How much more a leaned, knobbly tyre holds sideways than along. (FEEL) */
    sideGrip: 2,
    /** Distance rolled before grip builds up, m. */
    relaxation: 0.25,
    /** Radius of the tyre's rounded cross-section, m. */
    crossSection: 0.05,
    /**
     * Character of each surface. `sharp` scales how fast grip builds with slip:
     * low is vague. `rolling` is drag as a share of load, growing by `sink` for each extra
     * resting load pressed on it. `plough` is the dirt a sideways tyre pushes ahead of it, as
     * a share of load when fully sideways. `drift` is how far the rear comes out in a slide
     * asked for, as a share of `drift.angle`.
     *
     * Peak grip per surface is in data/bikes.json; it sets how hard the bike turns there, see
     * `corner.surface`. Rolling: 0.05 on unpaved road, 0.1 to 0.35 on a field, 0.3 on sand
     * (Wong; Bosch). (FEEL)
     */
    surfaces: {
      hardpack: { sharp: 1.3, rolling: 0.018, sink: 0.4, plough: 0.06, drift: 0.9 },
      loam: { sharp: 0.95, rolling: 0.035, sink: 0.7, plough: 0.2, drift: 1 },
      sand: { sharp: 0.8, rolling: 0.09, sink: 0.9, plough: 0.3, drift: 1.05 },
      mud: { sharp: 0.8, rolling: 0.07, sink: 0.7, plough: 0.2, drift: 1.15 },
      grass: { sharp: 1, rolling: 0.03, sink: 0.5, plough: 0.1, drift: 1.2 },
      concrete: { sharp: 1.2, rolling: 0.014, sink: 0.15, plough: 0.02, drift: 0.7 },
    } satisfies Record<Surface, SurfaceFeel>,
    /**
     * A slam. Landing hard, the ground pushes back with many times the weight for a few
     * hundredths of a second. Grip follows the load up to `from` times the weight on the
     * wheel, then only this share of the rest; and the wheel sinks no deeper than so much
     * extra load would push it. Otherwise a flat landing would stop the bike dead. (FEEL)
     */
    slam: { from: 3, share: 0.3, sink: 5 },
    /** Crossing to another surface, the tyre takes about this far to change over, m. */
    crossing: 0.5,
  },

  rider: {
    /** Height of the rider's centre of mass above ground at rest, m, and its place
     * behind the combined centre of mass. */
    height: 1.28,
    behind: 0.04,
    /** Where full lean puts the rider, m. Back is also down, over the rear fender;
     * forward is slightly up. So pulling back and letting go is a preload. (FEEL) */
    reachForward: 0.3,
    reachBack: 0.28,
    crouch: 0.32,
    rise: 0.08,
    reachSide: 0.23,
    /** Muscles: how eagerly the body goes where it is told, 1/s, and the most power, W. */
    quickness: 14,
    maxPower: 5000,
    /**
     * Arms and legs, by direction: sideways, up, forward. Stiffness N/m, damping
     * N·s/m, strength N [pulling the rider that way back, pushing], reach m, and
     * the fastest voluntary movement m/s. Legs push hard and pull little.
     */
    limbs: {
      x: { stiffness: 12_000, damping: 1500, strength: [-1400, 1400], reach: [-0.3, 0.3], speed: 1.5 },
      y: { stiffness: 10_000, damping: 800, strength: [-600, 4200], reach: [-0.36, 0.14], speed: 4 },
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

  /**
   * What sets Pro, Weekend and Training apart (see RIDE_MODES), in that order. One bike, one
   * physics, and none of them falls over by itself. (FEEL)
   */
  modes: {
    /** Extra turn with the body just right: the reward for riding with both thumbs. */
    bodyGain: [0.45, 0.4, 0.36],
    /** How much of that the rider does by themselves. */
    bodyHelp: [0, 0, 0.45],
    /** Gas eased, as a share, with the stick far over at speed; and `calmBrake`, the rear brake that goes with all of it. */
    calm: [0, 0, 0.4],
    calmBrake: 0.1,
    /** Stopping the nose from dropping in hops too long to be a bump and too short to be a jump, N·m. */
    catches: [125, 500, 500],
    /** Bringing the nose in line with the landing by themselves, N·m. */
    self: [450, 650, 800],
    /** Holding on to a landing that is not straight. */
    brace: [0.35, 0.9, 1],
    /** Landing hard (10 m/s down; twice this at 3) with the nose this far under or over the
     * slope, the bike this far over to one side, or this far across the way it goes, throws the rider, rad. */
    noseLow: [27 * DEG, 38 * DEG, 60 * DEG],
    noseHigh: [42 * DEG, 52 * DEG, 80 * DEG],
    leaned: [48 * DEG, 53 * DEG, 60 * DEG],
    crossed: [42 * DEG, 54 * DEG, 68 * DEG],
    /** How much of a backflip finishes itself: slows down for the landing though held on, and is brought
     * round though let go of early. Without it the rider lets go at the right moment. */
    flipSelf: [0, 0, 1],
    /** Then: how fast it goes on round once let go, rad/s, and strength for catching it upright, N·m. */
    flipOpen: [2.4, 3, 4],
    flipCatch: [330, 520, 700],
    /** Size of a whip, as a share. */
    whip: [1.4, 1, 0.8],
  } as { calmBrake: number } & Record<'bodyGain' | 'bodyHelp' | 'calm' | 'self' | 'catches' | 'brace' | 'noseLow' | 'noseHigh' | 'leaned' | 'crossed' | 'flipSelf' | 'flipOpen' | 'flipCatch' | 'whip', [number, number, number]>,

  steering: {
    maxAngle: 42 * DEG,
    /** Fork response, rad/s. */
    quickness: 35,
    /** Smoothing of the player's input, 1/s. Lower = calmer, lazier. (FEEL) */
    inputRate: 30,
  },

  /**
   * Turning. The stick asks for a cornering force, and the bike makes it: the same force is a
   * tight turn when slow and a wide one when fast, so the speed brought into a corner decides
   * the line. (FEEL)
   */
  /**
   * What a heavy bike is like to throw about. Each goes with this power of its weight over that of the
   * lightest, `of`, kg: 0 not at all, 1 twice the weight half as much. (FEEL)
   */
  weight: {
    of: 94,
    /** Holding a turn, going into it and from one side to the other, and leaning over. */
    pull: 0.25,
    build: 1.5,
    tip: 1,
    /** Tightest circle at walking pace. */
    tight: 0.6,
    /** How high it hops, how fast a wheelie comes up, and how sharply it turns in one. */
    hop: 1.2,
    rise: 1,
    curve: 0.7,
    /** Size of a whip. */
    whip: 0.5,
  },

  corner: {
    /** Cornering force at full stick on hardpack without any help of the body, as a share of the weight. */
    pull: 1.5,
    /** Elsewhere it goes with this power of the grip, against `grip`, that of hardpack. */
    surface: 0.6,
    grip: 1.07 * 1.45,
    /** Added by a bank, as a share of the weight, per sine of its angle. */
    bank: 1.3,
    /** How fast it builds up and goes over to the other side, as a share of the weight per second. */
    build: 8,
    /** Given up while the front brakes hard: the bike runs a little wide. */
    braking: 0.12,
    /** And while on one wheel, what is left of it. */
    oneWheel: 0.35,
    /** On the front wheel. */
    onNose: 0.15,
    /** Tightest circle the bars alone turn, m, and the speeds between which turning goes over from bars to lean, m/s. */
    tightest: 1.4,
    slow: [3, 8],

    /**
     * BODY. Which side turns the bike tighter in a flat corner: -1 with the body to the outside,
     * over the outside peg, 1 with it to the inside. In a berm, from a bank between these, it
     * is always to the inside, with the berm. How much is in modes.bodyGain.
     */
    bodySide: -1,
    berm: [10 * DEG, 24 * DEG],
    /** 1/s: how fast that comes and goes; and the speeds between which it starts to count, m/s. */
    bodyRate: 16,
    bodyFrom: [6, 12],
    /** Fast corners pay the most: this much more of modes.bodyGain between these speeds, m/s. (FEEL) */
    bodyMore: 0.7,
    bodyFast: [13, 21],
    /** Lost with the body all the way to the wrong side. */
    wrongSide: 0.04,
    /** Gained with the body forward while slowing down into a turn by `slowing`, m/s². */
    entry: 0.08,
    slowing: 4,

    /** Speed lost by turning as hard as `pull`, as a share of the weight; it goes with the square. */
    scrub: 0.1,

    /** Lean from the ground follows the force up to `free` and never gets past `most`; the body
     * moves the bike under it by `body`, rad. */
    lean: { free: 42 * DEG, most: 60 * DEG, body: 5 * DEG },

    /** 1/s: how fast the rider makes up for turning less or more than meant, and by how much at most, as a share of the weight. */
    trim: 5,
    trimMost: 0.6,
    /** 1/s: how firmly the bike is kept pointing along its line, the strength for that, N·m, and most the bars turn into a slide, rad. */
    align: 14,
    yawGain: 22,
    yawTorque: 1800,
    /** Leaned on by another rider it turns away with the push, and no more into them: forgets it at, 1/s; turning per m/s, 1/s; at most, G. */
    yield: [4, 7, 0.8],
    counterSteer: 0.6,
    /** Thrown over, the body swings out over wheels that run straight on: the share of that not taken for
     * a slide. With all of it the bike first points the wrong way, with none it darts. */
    swing: 0.5,
    /** How far ahead, in seconds, the rider allows for the ground tilting. */
    lookAhead: 0.25,
    /** Smoothing of the slope and of the weight the rider feels under them, 1/s. */
    footing: 40,
    feltRate: 12,
  },

  /** Holding the lean the turn asks for. */
  balance: {
    /** 1/s towards it, the fastest it is leaned over, rad/s, and how sharply that rate is held, 1/s. (FEEL) */
    stiffness: 13,
    tipRate: 4.5,
    damping: 45,
    /** Strength for it, N·m: always enough. */
    strength: 12_000,
    /** Throwing the bike over swings it about its tyres, not its middle: the most push that takes, G; less on one wheel. */
    pivot: 3,
    /** Not so after a knock or a hit; and for `settle` seconds after a flight longer than `flight` a fall is still the landing's. */
    shaken: 3500,
    settle: 0.7,
    flight: 0.35,
    /** With the stick left alone in the air, a nose this far off the slope is a rough landing, not a fall, rad. */
    rough: 46 * DEG,
  },

  /** Learner help against fore-aft pitching over bumps: gain 1/s, limit N·m. */
  pitchCalm: { gain: 4, torque: [0, 350] },

  /**
   * Wheelies, the same in every mode: started by stick back and gas. From then on how far back the
   * stick is sets the height, and the stick to the side curves the way; the bars only turn. (FEEL)
   */
  /** Over low things in a wheelie, see climb.ts. */
  climb: {
    /** Lower than this it is a bump like any other, m. */
    least: 0.1,
    /** Things may be this much taller than the middle of the raised front wheel, m; clipping that much costs m/s. */
    clip: 0.2,
    clipped: 3.5,
    /** The front wheel counts as there this far ahead of its rim, m. */
    ahead: 0.1,
    /** Half as wide as the bike, for what it brushes past, and as the track of the rear wheel, m. */
    beside: 0.3,
    track: 0.08,
    /** Needs this many times the energy of the climb. */
    speed: 1.3,
    /** The skid plate starts to lift this far before the rear wheel is there, m, to so much above the top. */
    from: 2.1,
    over: 0.03,
    /**
     * Upwards: at most, m/s, and how quickly that is reached and lost again on top, m/s², within so many s;
     * and at most as it leaves. (FEEL)
     */
    most: 7,
    push: 160,
    settle: 220,
    settles: 0.15,
    leaves: 2.6,
    /** Share of what is lost again that goes into speed. */
    back: 0.7,
    /** Of that over things that break or slide. */
    soft: 0.8,
    /** Speed lost at the edge, m/s, and more per metre of height. (FEEL) */
    bump: 0.7,
    taller: 2,
    /** The rear shock goes in this far, as a share of its travel, at so much, m/s. */
    shock: 0.55,
    squeeze: 3,
    /** Nose above level as the rear comes up, and more with the stick all the way back, rad; and how that is reached: 1/s, rad/s, 1/s. */
    nose: [0.1, 0.3],
    levels: 6,
    tips: 2.4,
    quick: 25,
    /** Wheels come up out of a top no faster than so much a tick, m. */
    give: 0.012,
    /** Share of its speed a thing that breaks is hit with, and of what that costs that the bike loses. */
    blow: 0.5,
    takes: 0.5,
    /** Pushed aside by what only brushes the side, m/s, at so much, m/s². */
    aside: 1.2,
    shove: 25,
  },
  wheelie: {
    /** Height with the stick all the way back: the balance point, rad. */
    balance: 56 * DEG,
    /** Gas that keeps one up. */
    gas: [0.03, 0.2],
    /** Stick forward presses the front down past level, rad. */
    forwardDrop: 0.35,
    /** With the bars turned this far in a corner the front is not meant to come up. */
    corner: [0.25, 0.6],
    /** Stick this far off its middle counts for nothing. */
    slip: 0.1,
    /** Turning with the stick over to the side, G; all of it at `full`, as held back too it does not
     * reach the edge; and how far the bars turn, rad. (FEEL) */
    curve: 2,
    full: 0.8,
    bars: 30 * DEG,
    /** It is one after so long on the rear wheel, s, with the nose this high, rad; and then takes over in so long, s. */
    meant: [0.25, 8 * DEG],
    over: 0.2,
    /** 1/s towards the height, fastest rise, fall and fall with the stick forward, rad/s, and how sharply that is kept, 1/s. */
    stiffness: 7,
    rise: 1.5,
    fall: 1.3,
    drop: 2.4,
    damping: 18,
    /** The last of a fall is this much slower, as a share. */
    gentle: 0.5,
    /** Strength for it, N·m. */
    torque: 2600,
    /** Fastest rise left alone near the ground, near the balance point, and from there on over, rad/s. (FEEL) */
    rate: [1.5, 1, 0.1],
    easeBand: 14 * DEG,
    /** Fades in over this time on one wheel, s, and this nose angle. */
    after: [0.05, 0.2],
    from: [3 * DEG, 10 * DEG],
    /** Front brake held in the meantime is let off to this. */
    brake: 0.027,
    /** Off the ground it goes on holding the front down through hops this short, s. */
    hop: [0.65, 1.05],
  },

  /** Against bumps throwing the rear over the front: from this far nose-down, up to `torque`, N·m, on the
   * ground and in hops as short as the first of `hop`, s; in longer ones see modes.catches. (FEEL) */
  kick: { from: 10 * DEG, stiffness: 40, damping: 9, torque: 2500, hop: [0.2, 0.4] },

  /** Brake torque as a share of the bike's own; how fast a squeezed front bites, 1/s; and both stop
   * short of locking a wheel, at these shares of the grip, front and rear. (FEEL) */
  brakes: { front: 1.75, rear: 1.4, build: 9, grip: [0.9, 0.7] },

  /**
   * Bunny hop: body pulled back and flicked forward at once, both wheels down. The rider springs up and
   * takes the bike along. Slower than this it is moving about on the bike, or a wheelie being put down. (FEEL)
   */
  bunnyHop: {
    /** Where the body counts as pulled back and as pushed forward, of full lean. */
    pulled: 0.6,
    pushed: 0.5,
    /** Longest pull, and longest time from pull to push, s; up to `quick` it is a full hop, at `flick` the smallest. */
    pull: 0.45,
    flick: 0.22,
    quick: 0.1,
    /** Speed upwards, m/s, smallest and full, and the time the legs take for it, s. */
    speed: [2.4, 3.1],
    spring: 0.09,
    /** Hardest push, m/s². */
    most: 70,
    /** Nose no higher than this over the ground, rad: beyond, it is a wheelie. */
    nose: 14 * DEG,
    /** Before the next, s. */
    rest: 0.5,
  },

  /**
   * Hard on the front brake. The rider's arms and legs keep the rear down, unless the weight is
   * forward, the bike upright and the brake pulled right in: then it lifts, and is held. (FEEL)
   */
  stoppie: {
    /** Share of the weight on the rear given up before the rider has to work, and how hard they
     * then do, as a share of the weight: together that is how hard the bike brakes. */
    flat: 0.6,
    arms: 0.75,
    /** Rear up with the body all the way forward. */
    angle: 30 * DEG,
    /** With the stick at rest: the fork is down 8 degrees by itself, so the rear just comes off the ground. */
    light: 12 * DEG,
    brake: [0.35, 0.65],
    /** Leaned over further than this it stays down, rad. */
    upright: [16 * DEG, 30 * DEG],
    /** Let down as the bike slows between these, m/s. */
    stop: [0.4, 1.8],
    /** The rear moves to its angle at this rate per rad of error, at most this fast up and down, rad/s. */
    stiffness: 10,
    rise: 1.5,
    fall: 1.5,
    damping: 30,
    /** Strength to hold it there, N·m. */
    torque: 3000,
  },

  /** Slow and on full gas the rear lights up, and with the stick over it swings round. (FEEL) */
  burnout: {
    speed: [4, 7], throttle: [0.75, 0.95],
    /** 1/s: how quickly it comes and goes; and how much of it there is
     * without the front brake, riding straight and with the stick over: only the brake holds the bike for a donut. */
    start: 12, end: 7, straight: 0.25, turned: 0.6,
    /** The rider keeps the tyre from spinning faster than about this, m/s. */
    spin: [14, 20],
    /** Turn on the spot at full stick, rad/s. */
    turn: 2.2,
  },

  /**
   * Sliding the rear on purpose: floored, or hard on the rear brake, with the stick right over.
   * It is held at an angle and straightens as soon as the rider stops asking. (FEEL)
   */
  drift: {
    throttle: [0.8, 0.97],
    brake: [0.5, 0.85],
    steer: [0.75, 0.95],
    /** Power slides fade out between these speeds, m/s; any slide is only `shallow` of its angle from `fast` on. */
    speed: [16, 21],
    fast: [9, 20],
    shallow: 0.45,
    /** Slide asked for at full stick, on loam. */
    angle: 26 * DEG,
    /** It swings out and back no faster than this, rad/s. */
    swing: 2.2,
    /** 1/s: how quickly it comes and goes. */
    start: 9,
    end: 7,
    /** Grip the rear is left with, as a share. */
    skid: 0.6,
  },

  /** Most drive force, as a share of the weight: anywhere, with the body back in a turn on top, and as
   * a share of the grip, and that in a slide asked for. The front is kept down as the rear is under braking, see `stoppie`. (FEEL) */
  drive: { most: 0.95, body: 0.15, grip: 0.85, slide: 0.75, flat: 0.6, arms: 0.5 },

  /**
   * Stuck: with the throttle open beyond `open` and slower than `speed`, m/s, for `after` seconds the
   * rider pushes the bike along with up to `force` of its weight, `gain` per m/s short.
   */
  getaway: { open: [0.6, 0.9], speed: 3, after: [0.6, 1.2], gain: 0.5, force: 0.6 },

  air: {
    /**
     * What the rider can still do beyond throttle, brakes and moving about, as
     * torque N·m and fastest rotation rad/s.
     */
    /** Moving the body tips the bike this far, rad, no further, and back again after. */
    trimAngle: 0.5,
    /** 1/s: how briskly it does so, and the torque limit. */
    trimQuickness: 5,
    trimTorque: 260,
    /** Assist aims this much higher on the throttle and lower on the brakes, rad,
     * so that it goes along with what the wheels do instead of cancelling it. */
    throttleLift: 0.3,
    brakeDrop: 0.45,
    /** Extra body effort for flips. Needs full lean AND throttle (or rear brake, forwards). */
    flipTorque: [80, 420],
    flipRate: 6.2,
    /**
     * Backflips from the default assist up: body, pedal and air time, s, needed, and
     * the strength, N·m. (FEEL)
     */
    flip: {
      body: [0.8, 0.95],
      pedal: [0.7, 0.9],
      air: [1.18, 1.22],
      torque: 1300,
      /** From this far round it comes on round, rad. */
      over: 130 * DEG,
      /** Slows down this hard as the wheels come under, rad/s², to this rate while held, rad/s. */
      slow: 14,
      last: 1.2,
      /** Rate it is brought on round at once let go, or back out of it with the body, rad/s. */
      carry: 4,
      /** The self-levelling after it (modes.flipCatch) is there after having gone this far round. */
      wild: [40 * DEG, 80 * DEG],
      /** Held on past the landing by this, it goes round again. */
      again: 40 * DEG,
      /** Nose above the landing slope after it, rad. */
      high: 9 * DEG,
    },
    /** 1/s: how sharply the asked-for rotation is chased. */
    rateGain: 14,
    /**
     * Whips from the default assist up. Yaw and lean, rad, from the stick and
     * from the body (both together add up). (FEEL)
     */
    whip: {
      yaw: [25 * DEG, 31 * DEG],
      lean: [18 * DEG, 32 * DEG],
      /** Laid over no further than this, rad, in any mode and on any bike: near 70 degrees nothing brings it back up. */
      flattest: 58 * DEG,
      /** 1/s² and 1/s towards that angle, and the torque limit, N·m. */
      stiffness: 60,
      damping: 14,
      torque: 500,
      /** Seconds before touchdown over which it straightens by itself. */
      back: [0.3, 0.6],
      /** Sideways body input that counts, and its share of the stick's main direction. */
      deadZone: [0.1, 0.3],
      diagonal: [0.35, 0.7],
    },
    /**
     * Both sticks to one side with the rear brake: all the way round, given this much flight still to come, s. Rate,
     * rad/s, how hard it is stopped at the end, rad/s², torque, N·m. Past `over` it goes on round by itself; let go
     * before that it swings back. The last `last` of it is left to what straightens a whip. (FEEL)
     */
    spin: { sticks: [0.6, 0.85], brake: [0.3, 0.6], air: 1.15, rate: 7.4, slow: 15, torque: 900, over: 170 * DEG, last: 8 * DEG },
    /** The sticks to opposite sides with the rear brake: laid flat towards the side steered to, this far, rad. (FEEL) */
    scrub: 52 * DEG,
    /**
     * Held by arms, legs and the spinning wheels, the nose turns towards a steady rate and
     * no more spin than that is left after a moment: gas brings it up, brake down, body
     * either way, rad/s; 1/s, and the most torque in Pro, Weekend and Training, N·m. Each fades
     * out as the nose gets this far off the landing: pedals, body, rad, over the last `soft`. (FEEL)
     */
    steer: { gas: 1, brake: 1.1, body: 1.1, gain: 9, torque: [110, 50, 0], pedals: 28 * DEG, lean: 45 * DEG, soft: 25 * DEG },
    /** Self-levelling when there is no input. (FEEL) */
    levelTorque: [15, 450],
    levelStiffness: 22,
    levelDamping: 8.5,
    /**
     * With the stick within the first of `stick` the rider does it: strength in modes.self, full so many s
     * after take-off; gas and brakes then move the nose only this share of what they can. (FEEL)
     */
    self: { stick: [0.15, 0.4], after: 0.05, pedals: 0.35 },
    /** Seconds before touchdown at which the bike starts matching the landing slope. */
    matchLanding: 0.9,
    /** Nose this much too high when the rider does nothing about it, at the default assist, rad. (FEEL) */
    lazy: 7 * DEG,
    /**
     * A landing this far off the slope, rad, coming down at least this fast, m/s, slaps the
     * other wheel down: it digs in and skates, share of the load and of the grip, for so many s. (FEEL)
     */
    crooked: { from: [8 * DEG, 35 * DEG], drop: [1.5, 5], drag: 0.2, skate: 0.2, lasts: 0.9 },
    /**
     * Coming down hard, the rear kicks: from this pitch rate, rad/s, arms and legs stop it with up
     * to this torque, N·m, for so long, s. Full from the second of these falling speeds, m/s. (FEEL)
     */
    kick: { rate: 1.2, gain: 14, torque: 1800, lasts: 0.7, drop: [2, 6] },
    /** Air control fades in over this time after leaving the ground. */
    fadeIn: 0.12,
    /** Turning is asked for in full only on flights this long (s); on hops shorter
     * than the first number not at all. */
    shortHop: 0.3,
    fullControl: 0.9,
  },

  crash: {
    /** Speed left when the suspension hits its stop that grades as a landing of 1, m/s.
     * It only grades: landing on the wheels is never a crash by itself. */
    stopSpeed: [6, 7.2],
    /** Speed of frame parts into the ground, m/s. */
    frameSpeed: [3.5, 5],
    /** Lean and nose-up/nose-down angles from the ground, rad. */
    lean: 74 * DEG,
    pitch: 105 * DEG,
    /** On its side, whatever put it there. */
    down: 82 * DEG,
    /** Slower than this, m/s, a landing across the way it goes is not a high-side, see modes.crossed. */
    landingSlipSpeed: 5,
  },

  /** Rider and bike after they have come apart: see fall.ts. Nothing here has a part in when that happens. */
  fall: {
    /**
     * Seconds until the ride goes on by itself: at most, and at least; in between as soon as
     * both have lain still for so long. A reset is always at once.
     */
    wait: { most: 3, least: 2, still: 0.9 },
    /** Clothing on each surface. */
    friction: { hardpack: 0.6, loam: 0.75, sand: 0.85, mud: 0.7, grass: 0.55, concrete: 0.6 },
    /** Bars, pegs and frame digging in, and what is left of that along a wheel that rolls. */
    bikeFriction: { hardpack: 0.6, loam: 0.75, sand: 0.9, mud: 0.8, grass: 0.6, concrete: 0.45 },
    rolling: 0.04,
    /** Speed given back by a hard knock, as a share. */
    bounce: 0.12,
    /**
     * How the rider is thrown as they come apart, m/s: more than before the way they travel, upwards,
     * and to the side the bike falls to; how much further up at full strength, as a share; and the
     * share of its speed the bike loses by digging in under the rider.
     */
    throw: {
      'over the bars': [1, 2.8, 0, 0.2, 0.03], 'high side': [0.4, 2, 1.8, 1.1, 0], 'low side': [-0.9, 0, 0.6, 0, 0],
      'off the back': [-1.3, 0, 0, 0, 0], 'hit something': [0, 1.4, 1, 0.5, 0],
    } as Record<FallKind, number[]>,
    /** Most speed away from the ground a rider's middle gets by rolling over an arm or a leg, m/s. */
    vault: 0.5,
    /** How far sliding friction slows a rider as a whole instead of tripping them over what touches: low side, others. */
    lie: [0.85, 0.12],
    /** The same share for a bike upside down over its rider. */
    plough: 0.13,
    /** A rider under the bike gets out: seconds after the crash from and until when, and how fast, m/s. */
    crawl: { after: 0.7, until: 2.9, speed: 0.9 },
    /** Full strength: over the bars at this speed, m/s, and off the high side at this roll, rad/s,
     * or sliding across this fast, m/s. */
    fast: 20,
    whip: 9,
    across: 12,
    /** Share of the bike's spin a rider going down on the low side takes along. */
    layDown: 0.4,
    /** Roll and yaw, rad/s, with which even a straight fall goes to one side. */
    lurch: [0.7, 0.5],
    /** Over the bars a rider turns head first, rad/s, so as to have turned this far as they land, rad: past the head, on to the shoulders. */
    over: { slow: 1, fast: 4, turn: 2.6 },
    /**
     * Into something solid: as low as this the bike trips over it, as high as that it stops there, m; the
     * share of its remaining speed it then keeps; how fast it still turns, stopped and tripping, rad/s.
     * A rider goes on over things up to so much above their middle, clearing them by so much, m, with no
     * more than this upwards, m/s. The bike falls to its side this many times
     * more readily and is thrown up no faster than `rise`, m/s; and a rider whose
     * hips are no higher than the edge loses up to this share of the speed, legs drawn up at so much, m/s. `nudge`: how a bike
     * left standing starts to fall over, rad/s.
     */
    hit: { low: [0.45, 0.75], keep: 0.25, turn: [2.2, 4.5], over: 0.35, clear: 0.6, lift: 3.6, lurch: 4, rise: 1.5, caught: 0.4, climb: 7, nudge: 1.2 },
    /** 1/s: joints and muscles stop the limbs flailing, at first and once the worst is over; and how long that takes, s. */
    brace: [13, 8],
    limp: 1.3,
    /**
     * Muscles hold the rider in a pose, see fall-pose.ts: how quickly they change it, 1/s, and the share of the
     * way there a limb is moved every tick, at first, once the main hits are over, and at rest. In the air
     * arms and legs may move by their own strength, W, with the joints this much looser, as a share. (FEEL)
     */
    muscle: { quick: 11, tight: 0.024, easy: 0.008, rest: 0.0005, power: 260, free: 0.35 },
    /** Once still a rider comes to and props themselves up, this much slower after hits this hard, m/s. */
    wake: { hard: [5, 13], slow: 0.6 },
    /** Fastest rider or bike turn, rad/s: more is a blur that tells nothing. */
    spin: 9,
    /** Rider and bike each lose their tumbling this fast while something of them touches, 1/s. */
    tumble: 1.2,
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

type Loose<T> = T extends number ? number
  : T extends readonly [number, number] ? [number, number]
  : T extends object ? { -readonly [K in keyof T]: Loose<T[K]> } : T;
/** Read afresh every tick, so changing a number here changes a bike being ridden. */
export const TUNING = START as unknown as Loose<typeof START>;

/** One number worth a slider. For a [raw, learner] pair, `path` ends in its index. */
export interface FeelSlider { path: string; name: string; min: number; max: number }
/** The numbers that change the feel most, best first, over ranges that stay rideable. */
export const FEEL_SLIDERS: readonly FeelSlider[] = [
  { path: 'tyre.overall', name: 'Overall grip', min: 1, max: 1.9 },
  { path: 'tyre.sideGrip', name: 'Sideways grip', min: 1.2, max: 2.4 },
  { path: 'corner.pull', name: 'Cornering force', min: 0.8, max: 2.2 },
  { path: 'modes.bodyGain.0', name: 'Body reward, Pro', min: 0, max: 0.8 },
  { path: 'modes.bodyGain.1', name: 'Body reward, Weekend', min: 0, max: 0.8 },
  { path: 'corner.bodyMore', name: 'More of it in fast corners', min: 0, max: 1.5 },
  { path: 'corner.build', name: 'Turn-in speed', min: 3, max: 15 },
  { path: 'corner.scrub', name: 'Speed lost turning', min: 0, max: 0.3 },
  { path: 'drift.angle', name: 'Slide angle', min: 0.1, max: 0.8 },
  { path: 'air.trimAngle', name: 'Body tilt in the air', min: 0.2, max: 0.9 },
  { path: 'air.levelTorque.0', name: 'Self-levelling, raw', min: 0, max: 150 },
  { path: 'air.throttleLift', name: 'Throttle in the air', min: 0, max: 0.6 },
  { path: 'air.brakeDrop', name: 'Brake in the air', min: 0, max: 0.8 },
  { path: 'rider.limbs.y.stiffness', name: 'Leg stiffness', min: 5000, max: 16000 },
  { path: 'rider.crouch', name: 'Crouch depth', min: 0.1, max: 0.36 },
  { path: 'rider.reachForward', name: 'Forward reach', min: 0.15, max: 0.35 },
  { path: 'rider.reachBack', name: 'Backward reach', min: 0.15, max: 0.35 },
  { path: 'steering.inputRate', name: 'Stick response', min: 8, max: 45 },
  { path: 'tyre.latStiffness', name: 'Tire sharpness', min: 7, max: 20 },
];
function place(path: string): [Record<string, number>, string] {
  const keys = path.split('.');
  const last = keys.pop()!;
  let at: unknown = TUNING;
  for (const k of keys) at = (at as Record<string, unknown> | undefined)?.[k];
  const found = at as Record<string, number> | undefined;
  if (typeof found?.[last] !== 'number') throw new Error(`no tuning number at ${path}`);
  return [found, last];
}
export function readTuning(path: string): number {
  const [at, key] = place(path);
  return at[key]!;
}
/** Takes effect on the next tick of every sim. */
export function writeTuning(path: string, value: number): void {
  const [at, key] = place(path);
  if (Number.isFinite(value)) at[key] = value;
}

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
