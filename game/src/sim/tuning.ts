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
    /** All grip, everywhere, times this; and the loss when loose, times this. (FEEL) */
    overall: 1,
    looseLoss: 1,
    /** Grip gained per unit of slip at first; it then flattens towards the limit. (FEEL) */
    longStiffness: 12,
    latStiffness: 13,
    /** How much more a leaned, knobbly tyre holds sideways than along. (FEEL) */
    sideGrip: 1.35,
    /** Share of that at the front and at the rear: which end lets go first in a neutral corner. (FEEL) */
    ends: [0.95, 1.06],
    /** A locked front wheel takes this long (1/s) to start wandering, by this share
     * of its load. That is the time a rider has to let go of the lever. (FEEL) */
    lockRate: 4,
    lockWander: 0.12,
    /** Distance rolled before grip builds up, m. */
    relaxation: 0.25,
    /** Radius of the tyre's rounded cross-section, m. */
    crossSection: 0.05,
    /**
     * Character of each surface. `sharp` scales how fast grip builds with slip:
     * low is vague but gives warning. `slideLoss` is the share of grip lost once
     * broken loose, see `loosen`. `rolling` is drag as a share of
     * load, growing by `sink` for each extra resting load pressed on it. `plough`
     * is the dirt a sideways tyre pushes ahead of it, as a share of load when fully
     * sideways: it is what lets a slide settle at an angle. `dig` is the further
     * share lost when the wheel spins several times faster than the ground: the
     * knobs throw loose dirt away instead of biting into it.
     *
     * Peak grip per surface is in data/bikes.json. Published figures, all for car
     * tyres: earth road 0.68 peak and 0.65 sliding when dry, 0.55 and 0.4 to 0.5
     * wet; rolling 0.05 on unpaved road, 0.1 to 0.35 on a field, 0.3 on sand (Wong;
     * Bosch); grass 0.68 to 0.80 dragged slowly, 0.21 to 0.38 locked (Cenek et al.).
     * Knobs bite deeper, so ours are higher; loam, sand and mud are estimates. (FEEL)
     */
    surfaces: {
      hardpack: { sharp: 1.3, slideLoss: 0.38, rolling: 0.018, sink: 0.4, plough: 0.06, dig: 0 },
      loam: { sharp: 0.85, slideLoss: 0.3, rolling: 0.04, sink: 0.7, plough: 0.3, dig: 0.25 },
      sand: { sharp: 0.5, slideLoss: 0.2, rolling: 0.12, sink: 0.9, plough: 0.45, dig: 0.13 },
      mud: { sharp: 0.6, slideLoss: 0.28, rolling: 0.08, sink: 0.7, plough: 0.25, dig: 0.1 },
      grass: { sharp: 1, slideLoss: 0.38, rolling: 0.035, sink: 0.5, plough: 0.1, dig: 0.05 },
      concrete: { sharp: 0.95, slideLoss: 0.42, rolling: 0.014, sink: 0.15, plough: 0.02, dig: 0 },
    } satisfies Record<Surface, SurfaceFeel>,
    /**
     * Sideways grip gained with the bike leaned `full` further than the line from the
     * tyres to the common centre of mass (body to the outside of the turn), and lost with it as much
     * more upright (body inside); on a bank, a little lost and a little gained the other way.
     * It fades in between these leans and speeds, m/s, and changes over between these banks. (FEEL)
     */
    edge: {
      outside: 0.24, inside: 0.2, bermOutside: 0.08, bermInside: 0.06,
      /** Grip gained with the body forward, and lost with it back, slowing by `slowing`, m/s², in a turn. */
      entry: 0.35, slowing: 2.5,
      full: 6 * DEG, lean: [8 * DEG, 24 * DEG], speed: [6, 10], bank: [7 * DEG, 20 * DEG], rate: 8,
    },
    /**
     * Grip changes with the share of the weight a wheel carries, against its share at
     * rest: this power of it, within this range, following at this rate, 1/s. The load
     * itself counts on top of that. (FEEL)
     */
    weight: { power: 0.2, range: [0.8, 1.12], rate: 12 },
    /**
     * How a tyre lets go and catches again. Slip is in units of the slip of most grip:
     * it goes between the first pair and, once loose, stays so down to the second. Gas or
     * brake has to keep it there with `torque`, as a share of what the grip can hold;
     * without, only the share `coasting` of the loss is left. Rates are 1/s: letting go, biting, and fading
     * in the air. (FEEL)
     */
    /**
     * A slam. Landing hard, the ground pushes back with many times the weight for a few
     * hundredths of a second. Grip follows the load up to `from` times the weight on the
     * wheel, then only this share of the rest; and the wheel sinks no deeper than so much
     * extra load would push it. Otherwise a flat landing would stop the bike dead. (FEEL)
     */
    slam: { from: 3, share: 0.3, sink: 5 },
    /** High-sides: roll thrown at the bike as the rear bites, rad/s, per m/s it was still
     * going sideways over the first; only from a slide of about these angles. (FEEL) */
    highSide: { from: 2.5, angle: [12 * DEG, 26 * DEG], gain: 0.7 },
    loosen: {
      go: [1, 1.8],
      stay: [0.5, 1.1],
      torque: [0.05, 0.2],
      coasting: 0.25,
      crawl: 3,
      lets: 25,
      bites: 18,
      air: 6,
    },
    /** Wheel spin over ground speed at which digging starts and is complete. */
    digging: [0.5, 2],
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
   * What a rider's reflexes do for the player, in Pro, Weekend and Training (see
   * RIDE_MODES), as a share of the help described further on, unless said otherwise.
   * One bike and one physics: only the help differs. (FEEL)
   */
  modes: {
    /** Fastest the bike is leaned over, rad/s, and how sharply the stick is followed, as a share. */
    tipRate: [2, 1.8, 1.5],
    inputRate: [1.4, 1, 0.85],
    /** Cornering force asked for at full stick, as a share of the grip there is, and how
     * much of the wait before a held stick means more than the grip. */
    overAsk: [1.2, 1.1, 0.68],
    wait: [0.5, 0.6, 1],
    /** Most the bike is leaned from the ground on purpose, rad. */
    lean: [69 * DEG, 68 * DEG, 62 * DEG],
    /** Slowing the fall past the limit, heaving a bike up that leans too far while a tyre slides, sitting it up
     * when the rear steps out, and credit for easing, body or brake in a slide. */
    slowFall: [0.75, 0.8, 1],
    heave: [0.25, 0.85, 1],
    sitUp: [0.35, 1.35, 1],
    react: [0.8, 1, 1],
    /** Sideways grip a rider gets out of the same tyre: what Pro pays back for its edge. (FEEL) */
    corner: [1.12, 1, 1],
    /** On Pro too, below these speeds, m/s, pushing over the limit takes a while and can be caught:
     * slowFall and heave there. A rear that has stepped out still snaps back. */
    readable: { speed: [14, 16.5], slowFall: 1.4, heave: 1.5 },
    /** Steadying a rear that bites and whips back. */
    snap: [0.08, 0.55, 1],
    /** And how hard that throws the bike: a practised rider goes loose and lets it move. */
    thrown: [1, 0.6, 0.1],
    /** Bracing against a hard landing that is not straight. */
    brace: [0.35, 0.9, 1],
    /** Backing off as the front comes up, and holding the rear down on the front brake. */
    loopOut: [0.2, 1, 1],
    endo: [0.25, 1, 1],
    /** Keeping a squeezed front brake below what the tyre holds, leaned over; upright it is all there from Weekend up. */
    brakeFeel: [0, 0.75, 1],
    /** Easing the gas as the rear comes round, and holding back drive in a turn. */
    ease: [0.3, 0.9, 1],
    drive: [0.25, 1, 1],
    /** Landing hard (10 m/s down; twice this at 3) with the nose this far under or over the
     * slope, or the bike this far across the way it goes, throws the rider, rad. */
    noseLow: [27 * DEG, 38 * DEG, 60 * DEG],
    noseHigh: [42 * DEG, 52 * DEG, 80 * DEG],
    crossed: [32 * DEG, 48 * DEG, 65 * DEG],
    /** Size of a whip, as a share. */
    whip: [1.4, 1, 0.8],
    /** Most drive on the gas alone, as a share of the weight on top of what the slope takes, and most of the brakes given. */
    push: [2, 0.5, 0.32],
    brake: [1, 1, 0.75],
  } as { readable: { speed: number[]; slowFall: number; heave: number } } & Record<'corner' | 'tipRate' | 'inputRate' | 'overAsk' | 'wait' | 'lean' | 'slowFall' | 'heave' | 'sitUp' | 'react' | 'snap' | 'thrown' |
    'brace' | 'loopOut' | 'endo' | 'brakeFeel' | 'ease' | 'drive' | 'noseLow' | 'noseHigh' | 'crossed' | 'whip' | 'push' | 'brake', [number, number, number]>,

  steering: {
    maxAngle: 42 * DEG,
    /** Fork response, rad/s. */
    quickness: 28,
    /** Smoothing of the player's input, 1/s. Lower = calmer, lazier. (FEEL) */
    inputRate: 16,
    /** Share of the turning given up while the front brakes hard. (FEEL) */
    brakeWide: 0.22,
    /** Tightest radius the bars alone turn, m: raw, and from the default assist up. (FEEL) */
    tightest: [3.5, 1.5],
    /** Between these speeds, m/s, turning goes over from bars to lean; slower, full
     * stick asks for only this share of the cornering force. (FEEL) */
    slowTurn: [4, 10],
    slowLean: 0.75,
    /**
     * From the default assist up, the least cornering force while tipping in, as a
     * share of what is asked: slow and fast. Negative allows steering the other way
     * first, as on a real bike at speed. (FEEL)
     */
    lead: [0.5, -0.4],
    /**
     * Cornering force that full steering asks for. A learner gets this share of
     * the grip that is really there; otherwise the stick means the same lean
     * everywhere (as if grip were `assumedGrip`) and slippery ground is the
     * rider's problem. (FEEL)
     */
    gripShare: 0.88,
    assumedGrip: 1.1,
    /**
     * At speed, coming in between these, m/s, full stick asks for more than the tyres hold,
     * see modes.overAsk; full assist never does. (FEEL)
     */
    daring: [9, 12],
    /** Until the stick has been far over for about this long, s, further than this
     * counts for no more than this. (FEEL) */
    held: [0.3, 0.7],
    flick: 0.85,
    /** Stick from which the rider clearly means it, and nothing sits the bike up again. */
    insists: [0.75, 0.9],
    /**
     * Gas eased (or added while the front pushes), weight moved towards the end that
     * slides, or a brake let go: that much change, against about `memory` seconds ago,
     * counts, for up to `lasts` seconds. Meanwhile full stick asks for only `ask`. (FEEL)
     */
    reaction: { out: [0.06, 0.14], gas: 3, body: 1.4, brake: 3, memory: 0.6, lasts: 1.6, ask: 0.85 },
    /** How far past the best slip angle the bars go then, per share of grip too much, and at most. (FEEL) */
    push: [8, 3],
    /** Extra steering from leaning sideways. */
    fromLean: 0.3,
    maxLean: 68 * DEG,
    /** Slide angle from which the lean is matched to the grip that is left, rad. */
    looseFrom: 6 * DEG,
    /** Most the bars turn into a slide by themselves, rad, and how much they calm a
     * tail that is swinging out or back, s. (FEEL) */
    counterSteer: 0.6,
    slideDamping: 0.1,
    /** How far ahead, in seconds, the rider allows for the ground tilting. */
    lookAhead: 0.4,
    /** The same for a change to a slippery surface, s. */
    seeSurface: 0.8,
    /** Share of the new surface's grip used until it is reached. (FEEL) */
    crossingCare: 0.75,
    /** Smoothing of the weight the rider feels under them, 1/s, which sets how hard to turn. */
    feltRate: 12,
  },

  balance: {
    /** Stiffness (1/s²) and damping (1/s) of the return to the wanted lean. (FEEL) */
    stiffness: 65,
    damping: 16.5,
    /** That stiffness falls to this share between these speeds, m/s. (FEEL) */
    fastShare: 0.65,
    heavyFrom: [9, 24],
    /** How much of that is done by counter-steering. Much more makes the bike weave at speed. */
    steerShare: 0.6,
    /** Limit on the direct lean torque, N·m. This is what decides which mistakes are saved. */
    rollTorque: [120, 750],
    /** The same for leaning further in: raw, where counter-steering does it, and with
     * help the rider's weight thrown to the inside, slow and fast. (FEEL) */
    leanInTorque: [60, 1500, 600],
    /** Extra at walking pace: the rider's foot on the ground. */
    footTorque: 350,
    /** From Pro up, leaned over less quickly by this share just after a landing. */
    landingTip: 0.6,
    /** From the default assist up, most torque to lift a bike that leans more than asked, N·m. (FEEL) */
    pickUp: 1400,
    /** It lets go once the bike comes up this fast, rad/s, or it would be thrown over the other way. */
    pickUpRate: [0.6, 1.8],
    /** From the default assist up, a bike leaned past its grip by about this, rad, goes down slowed
     * by this, 1/s, up to this torque, N·m. (FEEL) */
    dropFrom: 4 * DEG,
    dropGain: 25,
    dropTorque: 450,
    /** Balance help fades while the rear slides between these angles. */
    slideFade: [12 * DEG, 36 * DEG],
    /** And between these angles past the lean that the grip can hold. */
    leanFade: [2 * DEG, 14 * DEG],
    /** From the default assist up, extra strength against being thrown over by a hard
     * landing, N·m; it fades over this time on the ground, s, and this lean or slide. (FEEL) */
    landing: 4000,
    /** The same against being swung round, as a share of that. */
    landingYaw: 0.2,
    /** From the default assist up, extra against swapping ends under the front brake, N·m. (FEEL) */
    brakingYaw: 1000,
    landingTime: [0.35, 0.8],
    landingLean: [28 * DEG, 45 * DEG],
    yawTorque: [0, 160],
    yawGain: 6,
  },

  /** Learner help against fore-aft pitching over bumps: gain 1/s, limit N·m. */
  pitchCalm: { gain: 4, torque: [0, 350] },

  /**
   * Wheelies: the help of a practised rider, in full from the default assist up and
   * none at 0. Throttle (raw, learner) and body add up to an `ask`, and each `ask`
   * has its `angle`. The help brings the bike there with limited torque, and slows
   * the front on its way up. Without throttle it only brings the front down.
   */
  wheelie: {
    fromThrottle: [.3, 0.25],
    fromBack: [1, 0.65],
    fromForward: 0.7,
    /** Weight forward also presses the front down this much harder, rad. */
    forwardDrop: 0.35,
    ask: [0.12, 0.3, 0.75, 1.1, 1.3],
    angle: [0, 22 * DEG, 45 * DEG, 60 * DEG, 110 * DEG],
    stiffness: 30,
    damping: 9,
    /** Strongest push down, and up while on the gas with weight back, N·m. (FEEL) */
    torque: 1300,
    lift: 350,
    /** Fastest rise left alone near the ground, near the balance point, and from there on over, rad/s. (FEEL) */
    rate: [1.1, 0.7, -0.1],
    rateGain: 14,
    /** On the gas, the angle held sinks no faster than this, rad/s. (FEEL) */
    sink: 0.5,
    easeBand: 14 * DEG,
    /** Fades in over this time on one wheel, s, and this nose angle. */
    after: [0.08, 0.3],
    from: [5 * DEG, 14 * DEG],
    /** Throttle shut, the front comes down no faster than about this, rad/s, up to this torque, N·m. (FEEL) */
    setDown: 1.6,
    catch: 900,
    /** The last of it slows to this share of that. */
    gentle: 0.5,
    /** Front brake held in the meantime is let off to this. */
    brake: 0.027,
    /** From the default assist up, balance from side to side once the front has been up this long, s:
     * most lean asked for, and the strength to hold it, N·m. (FEEL) */
    upright: [0.05, 0.25],
    lean: 16 * DEG,
    balance: 1500,
    /** And against swinging round with no front wheel to stop it, N·m. */
    balanceYaw: 800,
    /** Off the ground it goes on holding the front down through hops this short, s. */
    hop: [0.65, 1.05],
  },

  /** Against bumps throwing the rear over the front: from this far nose-down, up to this torque, N·m. (FEEL) */
  kick: { from: 10 * DEG, stiffness: 40, damping: 9, torque: 500 },

  /** Holding stoppies. Angles are relative to the ground. */
  pitchHold: {
    torque: [0, 600],
    stiffness: 40,
    damping: 11,
    stoppieIdle: 5 * DEG,
    stoppieForward: 24 * DEG,
    /** Assist eases off the throttle or front brake over this band past the hold angle. */
    easeBand: 11 * DEG,
  },

  /** Pressure in the front brake builds this fast, 1/s, so a snatch is not an instant lock. */
  frontBrakeBuild: 8,
  /** Assist keeps front braking below this share of the grip; Sim lets the wheel lock. */
  frontBrakeGrip: 0.93,
  /** Held on this far over, the feel for the front brake is lost within `warning` s, and the front washes out. */
  brakeHelp: { lean: [32 * DEG, 40 * DEG], warning: 0.6 },

  /**
   * Hard braking and stoppies, in full from the default assist up and none at 0. The
   * brake is squeezed to what the front tyre holds and what keeps the rear at an angle
   * set by body and brake: body back, neutral, forward. (FEEL)
   */
  stoppie: {
    angle: [11 * DEG, 13 * DEG, 40 * DEG],
    /** The same while leaned over, between these leans. */
    leaned: 7 * DEG,
    /** And there the brake force stays below this share of what would lift the rear. */
    leanedForce: 0.4,
    /** Brake let off, up to this share, as the bike gets this far out of line. */
    crossedCut: 0.8,
    crossed: [6 * DEG, 20 * DEG],
    /** The help starts as the rear goes this light, share of its weight at rest. */
    light: [0.05, 0.25],
    upright: [3 * DEG, 12 * DEG],
    /** Brake over which the angle grows from nothing to all of it. */
    brake: [0.2, 0.85],
    /** Let down as the bike slows between these, m/s. */
    stop: [0.4, 1.8],
    /** The rear moves to its angle at this rate per rad of error, at most this fast up and down, rad/s. */
    stiffness: 5,
    rise: 0.9,
    fall: 1.6,
    damping: 10,
    /** What the rider's body adds, N·m, also past the balance point. */
    torque: 450,
    /** Body in the middle, it also presses the rear down this much, for a shorter stop, N·m. */
    press: 200,
    /** Full brake and fully forward for longer than this, s, and it creeps up this fast, rad/s, and over. */
    patience: 1.6,
    creep: 0.5,
    /** Keeping it upright and in line, and how far stick and bars turn it, rad. */
    rollTorque: 700,
    yawTorque: 1100,
    lineStiffness: 40,
    lineDamping: 18,
    steer: 0.12,
    bars: 0.12,
  },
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

  /** Below these speeds, m/s, this much throttle spins up the rear and swings it out. (FEEL) */
  burnout: { speed: [6, 8.5], throttle: [0.45, 0.85],
    /** Weight on the rear takes more gas for that, off it less: strength of this. (FEEL) */
    weight: 9,
    /** The same once the rear has broken loose, here and in a power slide. (FEEL) */
    keep: [0.25, 0.5],
    /** Gas off, the clutch stays in this long after the wheel has slowed, then comes out over this, s. */
    clutch: [0.3, 0.25],
    /** Front brake while turning like this: least, and most when the rider holds it. */
    drag: 0.06, hold: 0.08,
    /** Throttle let off, up to this share, as the rear comes this far round. (FEEL) */
    ease: 1, slide: [26 * DEG, 46 * DEG],
    /** Much sooner when fast, m/s, where a slide that catches late throws the bike: by this, rad. */
    fast: [15, 19], sooner: 12 * DEG,
    /** The rider sees a slide coming this long ahead, s. */
    foresee: 0.55,
    /** That care lasts about this long after, s. */
    settle: 2,
    /** Below these grips the throttle is eased in a slide at any speed. */
    slippery: [0.79, 0.93],
    /** The rider keeps the tyre from spinning faster than about this, m/s. (FEEL) */
    spin: [14, 20],
    /** Weight the rider puts on the front meanwhile, N·m, none with the body back. */
    press: 260,
    /** Turn wanted on the spot at full stick, rad/s, 1/s towards it, and most a foot on the ground helps, N·m. (FEEL) */
    turn: 1.4, turnGain: 12, foot: 350 },

  /**
   * Sliding the rear on purpose, from the default assist up: floored with the stick
   * right over, or with the rear wheel locked by the brake. (FEEL)
   */
  drift: {
    throttle: [0.7, 0.92],
    steer: [0.55, 0.9],
    /** Power slides fade out between the first speeds, m/s, and get shallower between the second. */
    speed: [16, 18.5],
    shallow: [13, 17.5],
    /** Slide asked for at full stick. */
    angle: 38 * DEG,
    /** That moves over from side to side no faster than this, rad/s. */
    swing: 2.5,
    /** 1/s: how quickly the rider settles into the slide, and out of it again. */
    start: 12,
    end: 2.5,
    /** And out of it once the rear has caught. */
    caught: 14,
    /** A rear snapping back in line faster than this, rad/s, is steadied this hard, 1/s. */
    whip: 0.9,
    whipGain: 14,
    /** A slide counts as over between these angles. */
    over: [5 * DEG, 14 * DEG],
    /** Time to let the rear brake out while still sliding, s. */
    letGo: 0.06,
    /** Smoothing of the turn felt, 1/s. */
    feel: 10,
    /** Holding the angle: 1/s² and 1/s, bars per unit of that, most bars off the line, and yaw torque, N·m. */
    stiffness: 50,
    damping: 11,
    bars: 0.03,
    lead: 0.35,
    /** Leaning less than the turn needs by more than this, rad, the bars give way by this share of it. */
    thrown: 5 * DEG,
    save: 0.6,
    yawTorque: 600,
    /** Lean into the slide beyond what the turn needs, rad, and the strength to hold it, N·m. */
    lean: 5 * DEG,
    rollTorque: 1300,
    /** Furthest it leans in a slide, rad. */
    most: 38 * DEG,
    /** And as a share of the angle the grip could hold. */
    within: 0.85,
    /** Share of that it may lean without the stick. */
    free: 0.3,
    /** Weight over the front that lets the rear go at speed, N·m. */
    press: 600,
  },

  /** Most drive force, as a share of the weight, riding straight and (from the default
   * assist up) with full stick, so that full gas does not lift the front out of a turn. (FEEL) */
  turnDrive: [2, 0.32],

  /**
   * Starting off from the default assist up. Part throttle lets the rear spin only
   * a little; with the throttle open beyond `open` it spins freely, and once the bike has
   * been slower than `speed`, m/s, for `after` seconds the rider pushes it along with up to
   * `force` of its weight, `gain` per m/s short. Not while braking, so burnouts stay. (FEEL)
   */
  getaway: {
    open: [0.6, 0.9],
    /** Spin allowed on part throttle, m/s, up to these speeds, m/s, and this much steering. */
    spin: [0.3, 1.4],
    /** The same once the rear has let go, so that it catches again. */
    loose: [-0.4, 0.4],
    until: [6, 10],
    steer: [0.3, 0.7],
    brake: [0.05, 0.2],
    speed: 3,
    after: [0.6, 1.2],
    gain: 0.5,
    force: 0.6,
  },

  /** Assist fades out engine braking as the rear turns this much slower than the ground. */
  slipperClutch: [0.03, 0.12],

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
      /** Strength of the self-levelling after it, N·m. */
      level: 700,
      /** And that is there after having gone this far round. */
      wild: [40 * DEG, 80 * DEG],
      /** Held on past the landing by this, it goes round again. */
      again: 40 * DEG,
      /** Nose above the landing slope after it, rad. */
      high: 9 * DEG,
    },
    yawTorque: [70, 320],
    yawRate: [2.2, 4.2],
    rollTorque: [70, 200],
    /** 1/s: how sharply the asked-for rotation is chased. */
    rateGain: 14,
    /** Lean while whipping, and from leaning sideways, rad. */
    leanFromSteer: 0.35,
    leanFromSide: 0.9,
    /**
     * Whips from the default assist up. Yaw and lean, rad, from the stick and
     * from the body (both together add up). (FEEL)
     */
    whip: {
      yaw: [25 * DEG, 31 * DEG],
      lean: [18 * DEG, 32 * DEG],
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
    /** Slower than this, m/s, a landing across the way it goes is not a high-side, see modes.crossed. */
    landingSlipSpeed: 5,
  },

  /** Rider and bike after they have come apart: see fall.ts. Nothing here has a part in when that happens. */
  fall: {
    /**
     * Seconds until the ride goes on by itself: at most, and at least; in between as soon as
     * both have lain still for so long. A reset is always at once.
     */
    wait: { most: 3, least: 1.8, still: 0.5 },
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
    lie: [0.85, 0.3],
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
    /** 1/s: joints and muscles stop the limbs flailing, at first and once gone limp; and how long that takes, s. */
    brace: [7, 2.5],
    limp: 1.3,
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
  { path: 'tyre.overall', name: 'Overall grip', min: 0.7, max: 1.3 },
  { path: 'tyre.looseLoss', name: 'Grip lost when loose', min: 0, max: 1.8 },
  { path: 'tyre.sideGrip', name: 'Cornering grip', min: 0.9, max: 1.4 },
  { path: 'steering.assumedGrip', name: 'Full-stick lean', min: 0.7, max: 1.2 },
  { path: 'balance.stiffness', name: 'Turn-in speed', min: 30, max: 90 },
  { path: 'balance.damping', name: 'Turn-in calm', min: 10, max: 22 },
  { path: 'balance.rollTorque.0', name: 'Saves, raw', min: 40, max: 250 },
  { path: 'air.trimAngle', name: 'Body tilt in the air', min: 0.2, max: 0.9 },
  { path: 'air.levelTorque.0', name: 'Self-levelling, raw', min: 0, max: 150 },
  { path: 'air.throttleLift', name: 'Throttle in the air', min: 0, max: 0.6 },
  { path: 'air.brakeDrop', name: 'Brake in the air', min: 0, max: 0.8 },
  { path: 'rider.limbs.y.stiffness', name: 'Leg stiffness', min: 5000, max: 16000 },
  { path: 'rider.crouch', name: 'Crouch depth', min: 0.1, max: 0.36 },
  { path: 'rider.reachForward', name: 'Forward reach', min: 0.15, max: 0.35 },
  { path: 'rider.reachBack', name: 'Backward reach', min: 0.15, max: 0.35 },
  { path: 'steering.slideDamping', name: 'Slide calm', min: 0, max: 0.3 },
  { path: 'steering.inputRate', name: 'Stick response', min: 5, max: 25 },
  { path: 'tyre.latStiffness', name: 'Tyre sharpness', min: 7, max: 20 },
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
