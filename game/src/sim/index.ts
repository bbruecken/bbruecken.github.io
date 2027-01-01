import type {
  BikeSim, BikeSpec, BikeView, Ground, PowertrainModel, PowertrainState, Quat, RiderInput, SuspensionSpec, Vec3, WheelSpec,
} from '../contracts/bike.ts';
import { TICK_HZ, type RiderPose, type SimEvent, type SimStep } from '../contracts/sim.ts';
import { findWheelContact, type WheelContact } from './contact.ts';
import {
  add, addScaled, clamp, cross, dot, length, lerp, multiply, normalizeQuat, quatFromVector, rotate,
  scale, smoothstep, sub, unit, unrotate, vec, wrapAngle,
} from './math.ts';
import { UNIT, type Push } from './bump.ts';
import { Fall, fallKind } from './fall.ts';
import { createClimbs, type Climber } from './climb.ts';
import { createDecks, createObstacles, obstacleSetup, type HitReason, type Moving } from './obstacles.ts';
import { compressionAt, damperForce, predictBottomOut, springEnergy, springForce } from './suspension.ts';
import { RiderBody } from './rider.ts';
import { BODY, TUNING, type BodyPart } from './tuning.ts';
import { slipStiffness, stepTyre, type SurfaceFeel, type WheelState } from './tyre.ts';

export { FEEL_SLIDERS, readTuning, writeTuning, type FeelSlider } from './tuning.ts';
export { createCorner, createTestTrack, flatGround, groundFromHeight, TEST_TRACK } from './ground.ts';

export interface BikeSimOptions {
  spec: BikeSpec;
  ground: Ground;
  powertrain: PowertrainModel;
  /** 0 = raw, 1 = learner; DEFAULT_ASSIST is what the game is meant to be played at. */
  assist: number;
}

/** Additions to the contract for tests and for flying a simulated rider. */
export interface MotoSim extends BikeSim {
  /** Kinetic, height, wheel-spin and spring energy together, J. */
  readonly energy: number;
  /** Why the bike last crashed; null while riding. For tuning and debug displays. */
  readonly crashReason: CrashReason | null;
  /** Energy put in since the last reset by the rider's muscles and by the helpers' torques, J. */
  readonly riderWork: number;
  /** How right the body is for the corner being ridden, 0 to 1: what tightens it. */
  readonly bodyRight: number;
  /** What each tyre is doing right now, for the telemetry view. */
  readonly tyres: { readonly front: TyreReading; readonly rear: TyreReading };
  /** Overrides motion, e.g. to start a scenario at speed. Spin is in bike axes. */
  launch(velocity: Vec3, spin?: Vec3): void;
  /** `push` is a knock from another bike, worked out by `bump.ts`. */
  step(input: RiderInput, push?: Push): SimStep;
}

export interface TyreReading {
  /** Pressing on the ground, N; and that as a share of the load at rest. */
  load: number;
  loadShare: number;
  /** Rim speed over road speed, less one: + spins, -1 is locked. 0 in the air. */
  slip: number;
  /** Angle between where the wheel points and where it goes, rad, + = sliding right. */
  slipAngle: number;
  /** Share of the grip in use, 0 to 1. At 1 the tyre is sliding. */
  gripUsed: number;
  /** 0 holding, 1 sliding; and the grip there is, as a share of the load. */
  loose: number;
  grip: number;
  /** Suspension compression at rest, m. */
  sag: number;
}

export type CrashReason =
  'rider' | 'bars' | 'frame' | 'impact' | 'pose' | 'sideways' | 'tip-over' | 'loop-out' | 'burned' | 'swatted' | 'hit by another rider' | HitReason;

/** Weekend: nothing is done for the rider, and nothing thrown at them. */
export const DEFAULT_ASSIST = 0.5;

export interface RideMode { id: 'training' | 'weekend' | 'pro'; name: string; assist: number; description: string }
/** How much the game helps. The bike and the ground are the same in all three. */
export const RIDE_MODES: readonly RideMode[] = [
  { id: 'training', name: 'Training wheels', assist: 1, description: 'Slows down for corners and moves the body part of the way for you.' },
  { id: 'weekend', name: 'Weekend rider', assist: DEFAULT_ASSIST, description: 'You brake, you pick the line. Use your body to turn tighter.' },
  { id: 'pro', name: 'Pro', assist: 0.25, description: 'No help, and the most from good body position: the fastest way round.' },
];

const DT = 1 / TICK_HZ;
const DEG = Math.PI / 180;
const LEFT = vec(1, 0, 0);
const UP = vec(0, 1, 0);
const FORWARD = vec(0, 0, 1);
/** Keeps load finite when a wheel is pushed almost sideways. */
const MIN_SHARE = 0.3;
const ZERO = vec(0, 0, 0);
const G = TUNING.gravity;

interface Wheel {
  spec: WheelSpec;
  suspension: SuspensionSpec;
  /** Wheel centre at zero compression, from the seated centre of mass. */
  mount: Vec3;
  /** Direction of travel when compressed, in bike axes. */
  axis: Vec3;
  /** Share of the total mass it carries. */
  share: number;
  sag: number;
  state: WheelState;
  /** Grip and feel of the ground under it, blended when it crosses to another surface. */
  grip: number;
  feel: SurfaceFeel;
  compression: number;
  angle: number;
  grounded: boolean;
  load: number;
  /** Tyre force along the fork on the last tick, as a share of load. */
  forkShare: number;
  slip: number;
  slipAngle: number;
  gripUsed: number;
  contact: WheelContact | null;
}

/** Orientation expressed the way a rider would. */
interface Attitude {
  left: Vec3;
  up: Vec3;
  forward: Vec3;
  /** Horizontal direction the bike points, and its left. */
  ahead: Vec3;
  side: Vec3;
  pitch: number;
}

/**
 * A rigid bike on two sprung wheel contacts, with the rider as a second mass on
 * arms and legs (see rider.ts).
 *
 * The body is integrated here rather than by Rapier. Measured, Rapier is as
 * accurate (8 mm on a 1.5 s arc), but it could only collide with a copy of the
 * terrain, while this reads `Ground` itself, the same surface that is drawn. It
 * also needs no async start and keeps the whole step in one readable place.
 *
 * `reset` takes a point on the ground (or lower) to stand the bike there; a
 * point above the resting centre of mass drops it from that height.
 */
export function createBikeSim(options: BikeSimOptions): MotoSim {
  const { spec, ground, powertrain } = options;
  // Less help than Pro there is not.
  const assist = clamp(options.assist, 0.25, 1);
  /** Strength of the helpers, 0 to 1. */
  const help = assist * assist;
  /** 0 up to the default assist, 1 in Training. */
  const guard = clamp(assist * 2 - 1, 0, 1);
  /** 0 in Pro, 1 from the default assist up. */
  const safe = smoothstep(0.25, 0.5, assist);
  /** One of TUNING.modes for this assist. */
  const mode = (name: Exclude<keyof typeof TUNING.modes, 'calmBrake'>) => {
    const [pro, weekend, training] = TUNING.modes[name];
    return lerp(lerp(pro, weekend, safe), training, guard);
  };
  /** What is left with this bike's weight of something the lightest does in full. */
  const nimble = (name: Exclude<keyof typeof TUNING.weight, 'of'>) => (TUNING.weight.of / spec.mass) ** TUNING.weight[name];
  /** Picks from a [raw, learner] pair. */
  const mix = (pair: readonly [number, number]) => lerp(pair[0], pair[1], help);

  const mass = spec.mass + spec.riderMass;
  const wb = spec.wheelbase;
  const stability = spec.stability;
  const steady = Math.sqrt(stability);
  const bikeShare = spec.mass / mass;
  // Both parts are placed so that together they balance where the spec says.
  // Points below are given from that seated centre of mass.
  const riderHome = vec(0, TUNING.rider.height - spec.comHeight, -TUNING.rider.behind);
  const bikeCentre = scale(riderHome, -spec.riderMass / spec.mass);
  const rider = new RiderBody(spec.riderMass, sub(riderHome, bikeCentre));
  const { gyration: gy, riderInertia: ri } = TUNING.chassis;
  /** Of the bike, with the rider's own turning resistance but not their mass. */
  const inertia = vec(
    spec.mass * (gy.pitch * wb) ** 2 + ri.pitch,
    spec.mass * (gy.yaw * wb) ** 2 + ri.yaw,
    spec.mass * (gy.roll * wb) ** 2 + ri.roll,
  );
  const apart = spec.riderMass * bikeShare * (riderHome.y - bikeCentre.y) ** 2;
  /** Of bike and rider together about their common centre. */
  const whole = vec(inertia.x + apart, inertia.y, inertia.z + apart);

  const rake = TUNING.chassis.rake;
  const makeWheel = (part: BikeSpec['front'], z: number, axis: Vec3, share: number): Wheel => {
    const sag = compressionAt(part.suspension, mass * share * G * axis.y);
    const atRest = vec(0, part.wheel.radius - spec.comHeight, z);
    return {
      spec: part.wheel, suspension: part.suspension, axis, share, sag,
      mount: addScaled(atRest, axis, -sag),
      state: { omega: 0, stretchLong: 0, stretchLat: 0, loose: 0 },
      grip: part.wheel.grip.hardpack, feel: { ...TUNING.tyre.surfaces.hardpack },
      compression: sag, angle: 0, grounded: true, load: mass * share * G, forkShare: 0, slip: 0, slipAngle: 0, gripUsed: 0,
      contact: null,
    };
  };
  const rearZ = -spec.comForward * spec.wheelbase;
  const front = makeWheel(spec.front, rearZ + spec.wheelbase,
    vec(0, Math.cos(rake), -Math.sin(rake)), spec.comForward);
  const rear = makeWheel(spec.rear, rearZ, UP, 1 - spec.comForward);
  const wheels = [front, rear] as const;

  // OBSTACLES: trees, fences and the like, if this ground has any.
  const place = (w: Wheel) => ({ mount: w.mount, axis: w.axis, sag: w.sag, radius: w.spec.radius });
  const climbs = ground.solids?.all.length ? createClimbs(ground.solids, {
    mass: spec.mass, riderMass: spec.riderMass, pitchInertia: inertia.x, radius: spec.rear.wheel.radius, travel: spec.rear.suspension.travel,
    stored: (x) => springEnergy(rear.suspension, x),
  }) : null;
  const obstacles = climbs ? createObstacles(climbs.solids, obstacleSetup({
    assist, mass: spec.mass, riderMass: spec.riderMass, inertia, comHeight: spec.comHeight, bikeCentre, riderHome,
    front: place(front), rear: place(rear),
  })) : null;
  /** The ground for something at height `y`, with the ledges and roofs below it. */
  const decks = climbs ? createDecks(ground, climbs.solids) : () => ground;
  const groundUnder = (y: number): Ground => (climbs?.busy ? climbs.over(decks(y), y) : decks(y));

  /** Of the bike's own centre of mass. */
  let bikePosition: Vec3 = ZERO;
  let bikeVelocity: Vec3 = ZERO;
  /** Of bike and rider together. */
  let position: Vec3 = ZERO;
  let velocity: Vec3 = ZERO;
  let orientation: Quat = { x: 0, y: 0, z: 0, w: 1 };
  /** In bike axes. */
  let spin: Vec3 = ZERO;
  let steerAngle = 0;
  let steerInput = 0;
  /** The bars themselves, which in a wheelie turn without steering: `steerInput` is what is left of them for that. */
  let bars = 0;
  /** 0 on two wheels, 1 in a wheelie: then the body steers. */
  let onRear = 0;
  let airTime = 0;
  let groundTime = 1;
  let pose: RiderPose = 'seated';
  let poseTimer = 0;
  let crashed = false;
  let crashReason: CrashReason | null = null;
  let respawned = false;
  /** The furthest it lately pointed to one side of its way, rad, + = left, wearing off: tells a high side from a low side. */
  let skew = 0;
  let leant = 0;
  /** s left in which a crash is put down to a knock from another rider. */
  let knocked = 0;
  /** After a crash: rider and bike on their own. */
  let fall: Fall | null = null;
  /** The engine then, running down. */
  let dying: PowertrainState = powertrain.state;
  /** How far body movement has tipped the bike this flight (+ = nose down), rad, and its rate. */
  let trim = 0;
  let trimRate = 0;
  /** Weight as the bike feels it, m/s²: more in a dip or on a berm, less over a crest. */
  let felt = G;
  let landingPitch = 0;
  let landingIn = Infinity;
  let landingCheck = 0;
  /** Seconds the front has been up, small hops of the rear included. */
  let frontUpTime = 0;
  /** 0 to 1: how far the rider is sliding the rear on purpose, by gas or by brake. */
  let drift = 0;
  /** How far round it has gone since leaving the ground, rad, + = nose up. */
  let flipped = 0;
  /** Going all the way round to a side: which, + = left, how far it has come, rad, and whether it may begin (once a jump, or after the sticks were let go). */
  let rounding = 0;
  let rounded = 0;
  let roundedAt = 0;
  let mayRound = true;
  /** How long full gas has been getting the bike nowhere, s. */
  let stuck = 0;
  /** The furthest that has been. */
  let furthest = 0;
  /** Speed gained, m/s², its last value, and how far the bike is slowing down into a turn, 0 to 1. */
  let gaining = 0;
  let lastVelocity: Vec3 = ZERO;
  let slowing = 0;
  /** The turn being made, m/s² to the left, and the lean that goes with it, rad. */
  let turning = 0;
  let lying = 0;
  /** Normal of the ground ridden on, bumps smoothed out. */
  let footing: Vec3 = UP;
  /** What the tyres are asked for on top, m/s². */
  let trimmed = 0;
  /** Body towards the side that turns the bike tighter, -1 to 1, and how right that is in this corner, 0 to 1. */
  let body = 0;
  let bodyRight = 0;
  /** The slide being held, rad, how far a burnout is on, 0 to 1, and how fast it turns the bike on the spot, rad/s. */
  let slideAim = 0;
  let lit = 0;
  let spot = 0;
  /** Accelerations of bike and rider that go with leaning the bike over its tyres, m/s². */
  let carried: readonly [Vec3, Vec3] = [ZERO, ZERO];
  /** Wheelie angle being held, rad. */
  let wheelieAim = 0;
  /** On the front wheel on purpose, 0 to 1. */
  let stoppie = 0;
  /** On the ground since the last real flight, s. */
  let landedFor = Infinity;
  /** Bunny hop: how long the body has been pulled back, and since then, s; what is left of the spring, s, and the speed off the ground it is to give, m/s. */
  let pulling = 0;
  let since = Infinity;
  let springing = 0;
  let spring = 0;
  let hopRest = 0;
  /** In a hop the stick is still forward from the flick: it means nothing until it is let go. */
  let hopping = false;
  /** Against something solid just now, wearing off: what it does to the bike goes before the line it was on. */
  let nudged = 0;
  /** Pushed aside by another rider just now, m/s towards the bike's left: the rider goes along with it. */
  let leaned = 0;
  /** How badly the last landing came down on one wheel, wearing off; and the speed it came down with. */
  let slapped = 0;
  /** How far the stick was pushed one way or the other in this flight: a nose off the slope is then the rider's own doing. */
  let pushed = 0;
  /** How hard it came down lately, 0 to 1. */
  let slammed = 0;
  let lastFall: Vec3 = ZERO;
  /** Pressure built up in the front brake, 0 to 1. */
  let frontPressure = 0;

  const attitude = (): Attitude => {
    const left = rotate(orientation, LEFT);
    const up = rotate(orientation, UP);
    const forward = rotate(orientation, FORWARD);
    const ahead = unit(vec(forward.x, 0, forward.z), unit(vec(-left.z, 0, left.x), FORWARD));
    return {
      left, up, forward, ahead, side: vec(ahead.z, 0, -ahead.x), pitch: Math.asin(clamp(forward.y, -1, 1)),
    };
  };
  const slopeAlong = (normal: Vec3, dir: Vec3) => Math.atan2(-dot(normal, dir), normal.y);
  /** From the bike's centre to a point given from the seated centre of mass, in world axes. */
  const armTo = (p: Vec3) => rotate(orientation, sub(p, bikeCentre));
  const combine = () => {
    position = add(scale(bikePosition, bikeShare), scale(rider.position, 1 - bikeShare));
    velocity = add(scale(bikeVelocity, bikeShare), scale(rider.velocity, 1 - bikeShare));
  };
  const worldSpin = () => rotate(orientation, spin);

  const energy = () => {
    let e = 0.5 * spec.mass * dot(bikeVelocity, bikeVelocity) + rider.kinetic() + rider.stored +
      mass * G * position.y +
      0.5 * (inertia.x * spin.x ** 2 + inertia.y * spin.y ** 2 + inertia.z * spin.z ** 2);
    for (const w of wheels)
      e += 0.5 * w.spec.inertia * w.state.omega ** 2 + springEnergy(w.suspension, w.compression);
    return e;
  };

  /** Watches the body for a quick pull and flick. True on the tick that a hop begins. */
  function hops(lean: number, a: Attitude): boolean {
    const H = TUNING.bunnyHop;
    hopRest = Math.max(0, hopRest - DT);
    if (lean < -H.pulled) {
      pulling += DT;
      since = 0;
      return false;
    }
    since += DT;
    const meant = lean > H.pushed && pulling > 0 && pulling <= H.pull && since <= H.flick;
    if (meant || since > H.flick) pulling = 0;
    if (!meant || hopRest > 0 || crashed || (!front.grounded && !rear.grounded) || slopeError(a) > H.nose) return false;
    spring = lerp(H.speed[1]!, H.speed[0]!, smoothstep(H.quick, H.flick, since)) * nimble('hop') ** 0.5;
    springing = H.spring;
    hopRest = H.rest;
    return true;
  }

  function updatePose(input: RiderInput, airborne: boolean): void {
    const wanted = airborne && !crashed && airTime > TUNING.rider.poseDelay ? input.pose : 'seated';
    if (wanted !== 'seated') {
      pose = wanted;
      poseTimer = TUNING.rider.poseRecovery;
    } else if (pose !== 'seated') {
      poseTimer -= DT;
      if (poseTimer <= 0 || (!airborne && crashed)) pose = 'seated';
    }
  }

  /** Follows the flight path to see when, and on what slope, the bike will land. */
  function lookAhead(ahead: Vec3): void {
    landingIn = Infinity;
    for (let t = 0.05; t < 1.6; t += 0.05) {
      const x = position.x + velocity.x * t;
      const z = position.z + velocity.z * t;
      const y = position.y + velocity.y * t - 0.5 * G * t * t - spec.comHeight;
      const below = groundUnder(y + 0.5 + Math.max(0, -0.05 * velocity.y)); // OBSTACLES
      if (y > below.height(x, z)) continue;
      landingIn = t;
      landingPitch = slopeAlong(below.normal(x, z), ahead);
      return;
    }
  }

  /** Rider torque in the air, in bike axes. */
  function airTorque(input: RiderInput, a: Attitude): Vec3 {
    const T = TUNING.air;
    if (landingCheck-- <= 0) {
      lookAhead(a.ahead);
      landingCheck = 8;
    }
    const room = smoothstep(0, T.fadeIn, airTime) *
      smoothstep(T.shortHop, T.fullControl, airTime + landingIn);
    const F = T.flip;
    const nose = noseAngle(a, UP);
    flipped -= spin.x * DT;
    furthest = Math.max(furthest, Math.abs(flipped));
    /** Past upside down in a backflip: it comes round from here. */
    const over = flipped > F.over ? 1 : 0;
    /** What is left until it is in line with the landing; a little gone past counts below zero. */
    const left = wrapAngle((landingPitch - nose) - Math.PI + F.again) + Math.PI - F.again;
    const lean = input.leanForward;
    const enough = over || flipped > F.wild[0] ? 1 : smoothstep(F.air[0], F.air[1], airTime + landingIn);
    // Body back and on the gas over a jump too short for a flip: held to a landing with the nose up.
    const short = (1 - enough) * smoothstep(0.5, 0.8, -lean) * smoothstep(0.3, 0.7, input.throttle);
    // With the stick left alone the rider brings the bike in line with where it comes down, in every mode.
    const S = T.self;
    const alone = (1 - smoothstep(S.stick[0], S.stick[1], Math.abs(lean))) * smoothstep(0, S.after, airTime);
    const itself = mode('flipSelf');
    const wild = smoothstep(F.wild[0], F.wild[1], furthest);
    const level = Math.max(mix(T.levelTorque), alone * mode('self') * (1 - wild * (1 - itself)), TUNING.modes.flipCatch[2] * short, mode('flipCatch') * wild);
    const upright = a.up.y > 0.35;
    const chase = (rate: number, wanted: number, i: number, cap: number) =>
      clamp(i * T.rateGain * (wanted - rate), -cap, cap);
    const settle = (error: number, rate: number, i: number) =>
      clamp(i * (T.levelStiffness * error - T.levelDamping * rate), -level, level);
    // Swinging the body one way tips the bike the other, by a set amount and only
    // while it lasts: it cannot start a spin that outlives it.
    const push = clamp(
      whole.x * T.trimQuickness * (T.trimQuickness * (lean * T.trimAngle - trim) - 2 * trimRate), -T.trimTorque, T.trimTorque);
    trimRate += (DT * push) / whole.x;
    trim += DT * trimRate;
    let x = 0;
    /** Nose above where it should come down, rad. */
    let high = 0;
    if (upright) {
      const flight = Math.atan2(velocity.y, Math.max(3, dot(velocity, a.ahead)));
      // Out of a flip the rider looks for the landing, and the nose stays a little high.
      // Left alone the bike comes down a little nose-high; getting it just right is the rider's part.
      const lazy = safe * (1 - guard) * T.lazy * smoothstep(0.5, 1, airTime + landingIn) * (1 - wild);
      const wanted = lazy + lerp(landingPitch, clamp(flight, -0.6, 0.6), smoothstep(0, T.matchLanding, landingIn) * (1 - wild)) + wild * F.high;
      high = a.pitch - wanted;
      const pedals = (input.throttle * T.throttleLift - Math.max(input.rearBrake, input.frontBrake) * T.brakeDrop) * lerp(1, S.pedals, alone);
      x = settle(a.pitch - wanted + (trim - pedals * room) * (1 - 0.7 * Math.max(wild, short)), spin.x - trimRate, whole.x);
    }
    if (upright) {
      const N = T.steer;
      const [pro, weekend, training] = N.torque;
      const most = room * (1 - alone) * lerp(lerp(pro, weekend, safe), training, guard);
      const fades = (limit: number, way: number) => clamp((limit - high * way) / N.soft, 0, 1);
      const rising = input.throttle * N.gas * fades(N.pedals, 1)
        - Math.max(input.rearBrake, input.frontBrake) * N.brake * fades(N.pedals, -1)
        - lean * N.body * fades(N.lean, -Math.sign(lean));
      x += clamp(whole.x * N.gain * (-rising - spin.x + trimRate), -most, most);
    }
    x += push;
    const pedal = lean < 0 ? input.throttle : input.rearBrake;
    // With the assist a backflip has to be meant: body and pedal nearly all the way, and
    // enough air for it. Then the rider tucks in, brings it right round, and opens up as
    // the wheels come under.
    const helped = lean < 0 ? 1 : 0;
    const flip = room * lerp(smoothstep(0.6, 0.95, Math.min(Math.abs(lean), pedal)),
      smoothstep(F.body[0], F.body[1], Math.abs(lean)) * smoothstep(F.pedal[0], F.pedal[1], pedal) * enough, helped);
    const cap = lerp(mix(T.flipTorque), F.torque, helped) * flip;
    /** Rate that can still be stopped in time, down to `last` at the end. */
    const opening = (last: number) => (over ? Math.min(T.flipRate, Math.sqrt(last ** 2 + 2 * F.slow * Math.max(0, left))) : T.flipRate);
    if (cap > 0) x = lerp(x, chase(spin.x, Math.sign(lean) * lerp(T.flipRate, opening(F.last), helped * itself + 1 - helped), whole.x, cap), flip);
    if (flip < 1 && !upright) {
      // Let go on the way round: far enough and it is brought on round, before that the
      // body thrown the other way brings it back.
      const way = Math.sign(flipped) || 1;
      const back = Math.max(0, lean * way);
      const rate = over ? -way * lerp(mode('flipOpen'), Math.max(F.carry, opening(F.carry)), itself) : way * Math.min(F.carry, Math.sqrt(F.slow * Math.max(0, (nose - landingPitch) * way))) * back;
      const force = (1 - flip) * F.torque * (over ? 1 : back);
      const slack = itself > 0.5 && over && -spin.x * way > F.carry && left > 1.5 ? 0 : 1;
      x = lerp(x, chase(spin.x, rate, whole.x, force), slack * (over ? 1 : smoothstep(0.1, 0.4, back)) * (1 - flip));
    }

    // With the assist a whip is an angle, not a spin: it stops at a limit, swings back
    // when let go, and straightens as the ground nears. A little sideways on a stick
    // held mostly fore and aft is a slip of the thumb.
    const W = T.whip;
    const meant = meantSide(input);
    const R = T.spin;
    const aside = smoothstep(R.sticks[0]!, R.sticks[1]!, Math.min(Math.abs(input.steer), Math.abs(meant)));
    const sticks = aside * smoothstep(R.brake[0]!, R.brake[1]!, input.rearBrake);
    const same = input.steer * meant > 0;
    // After one, sticks still held over mean nothing new, such as a whip, until they are let go.
    if (!same || aside < 0.2) mayRound = true;
    if (rounding === 0 && mayRound && same && sticks > 0.5 && upright && airTime + landingIn > R.air && landingIn > R.air - 0.25) {
      rounding = Math.sign(input.steer);
      // The sticks took a moment to get there, and it has been turning since.
      roundedAt = headingError(a);
      rounded = rounding * roundedAt;
      mayRound = false;
    }
    if (rounding !== 0) {
      const at = headingError(a);
      rounded += rounding * wrapAngle(at - roundedAt);
      roundedAt = at;
      const rest = 2 * Math.PI - rounded;
      // The brake only starts it. Done, or the sticks let go too early: what straightens a whip does the rest.
      if (rest < R.last || (rounded < R.over && (!same || aside < 0.2))) rounding = 0;
      else if (upright) {
        const roll = Math.atan2(a.left.y, a.up.y);
        return vec(x,
          clamp(whole.y * T.rateGain * (rounding * Math.min(R.rate, Math.sqrt(1 + 2 * R.slow * rest)) - spin.y), -R.torque, R.torque),
          clamp(whole.z * (W.stiffness * -roll - W.damping * spin.z), -W.torque, W.torque));
      }
    }
    const scrub = same ? 0 : sticks;
    const held = (mayRound ? 1 : 0) * room * (1 - flip) * smoothstep(W.back[0], W.back[1], landingIn);
    const time = held * mode('whip') * nimble('whip');
    let y: number;
    let z: number;
    // Laid over and a little nose-down it can lean past `upright` without any flip, in which the nose points
    // nearly straight up or down by then, and must come back from there too.
    if (upright || (a.up.y > 0.05 && Math.abs(a.ahead.y) < 0.75)) {
      const roll = Math.atan2(a.left.y, a.up.y);
      const yaw = time * (1 - scrub) * (input.steer * W.yaw[0] + meant * W.yaw[1]);
      const tilt = lerp(clamp(time * (input.steer * W.lean[0] + meant * W.lean[1]), -W.flattest, W.flattest), held * input.steer * T.scrub, scrub);
      const turn = Math.hypot(velocity.x, velocity.z) > 2 ? yaw - headingError(a) : 0;
      y = clamp(whole.y * (W.stiffness * turn - W.damping * spin.y), -W.torque, W.torque);
      z = clamp(whole.z * (W.stiffness * (-tilt - roll) - W.damping * spin.z), -W.torque, W.torque);
    } else {
      // Going round, the assist only keeps it straight.
      y = clamp(-whole.y * W.damping * spin.y, -W.torque, W.torque);
      z = clamp(-whole.z * W.damping * spin.z, -W.torque, W.torque);
    }
    return vec(x, y, z);
  }

  /**
   * Heading minus direction of travel, + = pointing left of it. `behind` picks
   * the point whose travel is meant: the centre of mass, or up to the rear axle.
   * In a tight turn the centre of mass moves sideways without any sliding; the
   * rear wheel does not, so on the ground that is the one that shows a slide.
   */
  function headingError(a: Attitude, behind = 0, below = 0): number {
    const turn = worldSpin();
    // Leaning over moves the body sideways above wheels that go straight on: `below` picks those.
    const swing = -behind * rear.mount.z * turn.y - below * spec.comHeight * a.up.y * dot(turn, a.ahead);
    const x = velocity.x - a.side.x * swing;
    const z = velocity.z - a.side.z * swing;
    return wrapAngle(Math.atan2(a.ahead.x, a.ahead.z) - Math.atan2(x, z));
  }

  /**
   * How hard to turn, m/s² towards the bike's left, and how far to lie into it. Nothing here
   * looks at what the tyres are doing: a corner taken too fast is simply a wider one.
   */
  function aimTurn(input: RiderInput, a: Attitude, contact: WheelContact): void {
    const C = TUNING.corner;
    const speed = dot(velocity, a.ahead);
    const v = Math.max(1.5, Math.abs(speed));
    const way = Math.sign(steerInput) || 1;
    // The bank under the bike and the one it is about to reach, whichever holds less.
    const around = groundUnder(contact.point.y + 0.4); // OBSTACLES
    const after = around.normal(contact.point.x + velocity.x * C.lookAhead, contact.point.z + velocity.z * C.lookAhead);
    const bankOf = (n: Vec3) => Math.atan2(dot(n, a.side), n.y) * way;
    const bank = Math.min(bankOf(footing), bankOf(after));

    // BODY: a flat corner wants it on one side, a berm on the inside, along with the berm.
    const berm = smoothstep(C.berm[0], C.berm[1], bank);
    const right = input.leanSide * way * lerp(C.bodySide, 1, berm);
    const own = Math.abs(steerInput) * mode('bodyHelp');
    body += (Math.max(right, right < 0 ? right + own : own) - body) * (1 - Math.exp(-C.bodyRate * DT));
    const fast = smoothstep(C.bodyFrom[0], C.bodyFrom[1], v);
    slowing += (clamp(-gaining / C.slowing, 0, 1) - slowing) * (1 - Math.exp(-C.bodyRate * DT));
    const reward = fast * mode('bodyGain') * (1 + C.bodyMore * smoothstep(C.bodyFast[0]!, C.bodyFast[1]!, v)) * Math.max(0, body);
    const gain = 1 + reward + fast * C.wrongSide * Math.min(0, body) +
      C.entry * slowing * Math.max(0, input.leanForward);

    // One curve for all speeds: the bars set the tightest circle at walking pace, and the
    // faster it goes the more it is the cornering force that does.
    const surface = Math.min(1.1, (Math.min(front.grip, rear.grip) / C.grip) ** C.surface);
    const most = G * clamp(felt / G, 0.5, 1) * (C.pull * nimble('pull') * surface * gain * (1 - C.braking * Math.min(1, frontPressure)) + C.bank * Math.sin(bank));
    const brisk = smoothstep(C.slow[0], C.slow[1], v);
    const wanted = (v * v * steerInput) / ((C.tightest / nimble('tight')) * (1 - brisk) + (v * v) / Math.max(0.2 * G, most));
    // A front that only gets light on the way out of a corner steers on.
    const alone = rear.grounded ? lerp(1, C.oneWheel, onRear) : C.oneWheel;
    // On the front wheel the bars steer, gently; on the rear one the body does.
    const oneWheel = lerp(alone, C.onNose, stoppie * uprightness(a) * smoothstep(0.05, 0.2, input.leanForward));
    const W = TUNING.wheelie;
    const far = clamp((Math.abs(input.leanSide) - W.slip) / (W.full - W.slip), 0, 1);
    const curve = onRear * Math.sign(input.leanSide) * far ** 2.4 * W.curve * nimble('curve') * G * smoothstep(1.5, 9, v);
    const give = clamp(leaned * C.yield[1]!, -C.yield[2]! * G, C.yield[2]! * G);
    const build = (C.build * nimble('build') * G * DT) / steady;
    turning += clamp(wanted * oneWheel + curve + give - turning, -build, build);
    // How right the body is, for the rider's hands to feel.
    bodyRight = fast * smoothstep(0.35, 0.8, Math.abs(steerInput)) * clamp(right, 0, 1);

    // The lean follows from the force; past a point only a little more, so the bike keeps off its bars.
    const L = C.lean;
    const angle = Math.atan(turning / G) - surfaceBank(a);
    const steep = Math.abs(angle) <= L.free ? angle
      : Math.sign(angle) * (L.free + (L.most - L.free) * (1 - Math.exp(-(Math.abs(angle) - L.free) / (L.most - L.free))));
    lying = steep + surfaceBank(a) - L.body * (1 - onRear) * input.leanSide * smoothstep(2, 8, v);
  }
  /** How far the ground tilts, + = down to the left as a left lean is. */
  const surfaceBank = (a: Attitude) => Math.atan2(dot(footing, a.side), footing.y);

  /** Slip angle at which a tyre gives this share of its sideways grip. */
  function slipFor(w: Wheel, share: number): number {
    const raw = 2 * w.grip * TUNING.tyre.sideGrip * (1 - Math.sqrt(1 - Math.min(0.96, Math.abs(share))));
    return (Math.sign(share) * raw) / slipStiffness(w.feel, w.load, length(velocity), DT);
  }

  /**
   * Steers, leans and points the bike to make the turn aimed at. The rider holds the lean
   * whatever the ground does to it, so no turn, brake or slide can tip the bike over; a
   * knock or something solid can, for a moment, be more than they can hold.
   * `against` is the torque on the bike from everything else.
   */
  function balance(a: Attitude, contact: WheelContact, spinW: Vec3, against: Vec3): Vec3 {
    const C = TUNING.corner;
    const B = TUNING.balance;
    const speed = dot(velocity, a.ahead);
    const v = Math.max(1.5, Math.abs(speed));
    const rolling = smoothstep(2, 6, Math.abs(speed));
    // A banked surface pushes the bike sideways by itself; the tyres add the rest.
    const fromBank = felt * clamp(Math.tan(surfaceBank(a)), -1.5, 1.5);
    const share = (w: Wheel) => clamp((turning + trimmed - fromBank * rolling) / (Math.max(felt, 0.5 * G) * w.grip * TUNING.tyre.sideGrip), -1, 1);
    // Leaned over with the nose in the air, the rear wheel runs along another line than the bike points.
    const runs = cross(a.left, footing);
    const askew = front.grounded ? 0 : wrapAngle(Math.atan2(runs.x, runs.z) - Math.atan2(a.ahead.x, a.ahead.z));
    const slide = speed > 1 ? headingError(a, 1, C.swing * (1 - nudged)) + askew : 0;

    const target = Math.atan((spec.wheelbase * turning) / (v * v)) + rolling * (slipFor(front, share(front)) - clamp(slide * (1 - nudged), -C.counterSteer, C.counterSteer));
    const most = TUNING.steering.maxAngle;
    // Turned about a fork that leans over, the wheel turns further on the ground than in the fork.
    // In the air it turns with the bars, and comes straight as it nears the ground.
    const held = onRear * bars * TUNING.wheelie.bars * smoothstep(9 * DEG, 22 * DEG, slopeError(a));
    steerAngle += (lerp(clamp(Math.atan(Math.tan(clamp(target, -1.2, 1.2)) * a.up.y / Math.cos(TUNING.chassis.rake)), -most, most), held, onRear) - steerAngle) * (1 - Math.exp(-TUNING.steering.quickness * DT));

    const roll = Math.atan2(-a.left.y, a.up.y);
    const rollRate = -dot(spinW, a.ahead);
    const tipRate = (B.tipRate * nimble('tip')) / steady;
    const tip = clamp(B.stiffness * (lying - roll), -tipRate, tipRate);
    const quicken = B.damping * (tip - rollRate);
    const hold = whole.z * quicken + dot(against, a.ahead);
    // The bike pivots on its tyres, not about its middle: that would kick them out sideways
    // and lift them off the ground whenever it is thrown over quickly.
    const room = B.pivot * G * (front.grounded && rear.grounded ? 1 : 0.3);
    const pivot = (at: Vec3) => {
      const arm = sub(at, contact.point);
      const across = dot(arm, a.side);
      const up = arm.y;
      if (struck() || nudged > 0.05) return ZERO;
      const push = add(scale(a.side, quicken * up - rollRate ** 2 * across), vec(0, -quicken * across - rollRate ** 2 * up, 0));
      // No more than tyres could give: a bike rocked by a kerb at a crawl is not shoved along it.
      return scale(push, Math.min(1, room / Math.max(length(push), 1e-6)));
    };
    carried = [pivot(bikePosition), pivot(rider.position)];
    const strength = struck() ? B.shaken * mode('brace') : B.strength;

    // The rear follows the line, a little inside it as its tyre needs, and further out in a slide asked for.
    const off = slide - rolling * slipFor(rear, share(rear)) * (1 - Math.min(1, Math.abs(slideAim) / 0.1)) - slideAim;
    const pace = Math.hypot(velocity.x, velocity.z);
    const yawTo = Math.sign(speed || 1) * (turning / Math.max(1.5, pace)) - (speed > 0 ? smoothstep(1.5, 4, pace) : rolling) * (1 - nudged) * C.align * off + spot;
    const yaw = whole.y * (C.yawGain * stability) * (yawTo - spinW.y);
    const yawMost = C.yawTorque * (struck() ? 0.3 : 1) * (1 - 0.9 * nudged);
    return add(scale(a.ahead, -clamp(hold, -strength, strength)), scale(footing, clamp(yaw, -yawMost, yawMost)));
  }
  /** Knocked by a rider or run into something: that can be more than arms and legs can hold. */
  const struck = () => knocked > 0 || (obstacles?.blame() ?? null) !== null;
  /** That, or just landed: what happens next need not be the rider's doing. */
  const shaken = () => landedFor < TUNING.balance.settle || struck();

  /** Wheelie angle asked for: how far back the stick is, up to the balance point, as long as there is gas to keep it up. */
  function wheelieAngle(input: RiderInput): number {
    const W = TUNING.wheelie;
    const lean = input.leanForward;
    const back = Math.max(0, -lean - W.slip) / (1 - W.slip);
    // In a corner the weight back is for the drive, and the front stays down.
    const straight = lerp(1 - smoothstep(W.corner[0]!, W.corner[1]!, Math.abs(bars)), 1, onRear);
    return W.balance * back * straight * smoothstep(W.gas[0]!, W.gas[1]!, input.throttle) * (1 - smoothstep(0.05, 0.4, input.rearBrake)) - Math.max(0, lean) * W.forwardDrop;
  }
  /** Body to the side less what is only a slip of a thumb held mostly fore and aft. */
  function meantSide(input: RiderInput): number {
    const { deadZone, diagonal } = TUNING.air.whip;
    const far = Math.abs(input.leanSide);
    return input.leanSide * smoothstep(deadZone[0], deadZone[1], far) *
      smoothstep(diagonal[0], diagonal[1], far / Math.max(far, Math.abs(input.leanForward), 0.01));
  }

  /** Bumps kick the rear up: the rider works against going over the front, N·m nose-up. `nose` is from the ground. */
  function catchNose(nose: number, torque: number): number {
    const Q = TUNING.kick;
    return clamp(whole.x * (Q.stiffness * (-Q.from - nose) + Q.damping * spin.x), 0, torque);
  }

  /** Fastest the front may come up unhindered, rad/s. */
  const wheelieRate = (nose: number) =>
    lerp(lerp(TUNING.wheelie.rate[0], TUNING.wheelie.rate[1], smoothstep(10 * DEG, 45 * DEG, nose)),
      TUNING.wheelie.rate[2], smoothstep(42 * DEG, 54 * DEG, nose));

  /** How far to lift the rear on the front brake, rad: not leaned over, and let down as the bike comes to a stop. */
  function stoppieAngle(input: RiderInput, a: Attitude): number {
    const P = TUNING.stoppie;
    // Straight and with the stick at rest the rear only gets light.
    const light = P.light * (1 - smoothstep(0.1, 0.35, Math.abs(steerInput))) * (1 - smoothstep(0.1, 0.4, input.rearBrake)) * smoothstep(-0.3, 0, input.leanForward);
    return stoppie * uprightness(a) * lerp(light, P.angle, Math.max(0, input.leanForward)) * going();
  }
  /** 0 at a standstill, 1 from a crawl on. */
  const going = () => smoothstep(TUNING.stoppie.stop[0], TUNING.stoppie.stop[1], Math.hypot(velocity.x, velocity.z));
  /** 1 upright, 0 leaned over or turning far enough that the rear wheel is needed on the ground. */
  const uprightness = (a: Attitude) =>
    (1 - smoothstep(TUNING.stoppie.upright[0], TUNING.stoppie.upright[1], Math.abs(Math.asin(clamp(a.left.y, -1, 1)))));

  /** Nose-up angle from the ground, right through the vertical, rad. */
  const noseAngle = (a: Attitude, normal: Vec3) => Math.atan2(dot(a.forward, normal), dot(a.up, normal));
  const slopeErrorOf = (a: Attitude, w: Wheel) => (w.contact ? noseAngle(a, w.contact.normal) : 0);
  const slopeError = (a: Attitude) => slopeErrorOf(a, rear.grounded ? rear : front);

  /** Moves the grip and feel of a wheel towards the surface at `at`, having rolled `far` m. */
  function feelGround(w: Wheel, at: Vec3, far: number): void {
    const on = groundUnder(at.y + 0.4).surface(at.x, at.z); // OBSTACLES
    const share = 1 - Math.exp(-far / (TUNING.tyre.crossing / 3));
    const there: SurfaceFeel = TUNING.tyre.surfaces[on];
    w.grip = lerp(w.grip, w.spec.grip[on] * TUNING.tyre.overall, share);
    for (const k of Object.keys(there) as (keyof SurfaceFeel)[]) w.feel[k] = lerp(w.feel[k], there[k], share);
  }

  /** Solid parts against the terrain: impulses that stop them and rub. */
  function collideBody(crash: (why: CrashReason) => void): void {
    const T = TUNING.body;
    interface Touch {
      part: BodyPart['kind'] | 'wheel';
      arm: Vec3;
      normal: Vec3;
      depth: number;
      /** Impulse so far, N·s, and wanted separation speed, m/s. */
      push: number;
      bounce: number;
    }
    const touches: Touch[] = [];
    const flying = airTime > TUNING.balance.flight;
    for (const part of BODY) {
      if (part.kind === 'down' && !crashed) continue;
      const isRider = part.kind === 'rider';
      const at = vec(part.at.x, part.at.y - spec.comHeight, part.at.z);
      const arm = isRider ? rotate(orientation, sub(at, riderHome)) : armTo(at);
      const p = add(isRider ? rider.position : bikePosition, arm);
      const gap = p.y - ground.height(p.x, p.z);
      if (gap > part.radius * 3) continue;
      const normal = ground.normal(p.x, p.z);
      const depth = part.radius - gap * normal.y;
      if (depth > 0)
        touches.push({ part: part.kind, arm: addScaled(arm, normal, -part.radius), normal, depth, push: 0, bounce: 0 });
    }
    for (const w of wheels)
      if (w.contact && !w.contact.sprung && w.contact.depth > 0)
        touches.push({
          part: 'wheel', arm: sub(w.contact.point, bikePosition), normal: w.contact.normal,
          depth: w.contact.depth, push: 0, bounce: 0,
        });
    if (touches.length === 0) return;

    const invInertia = (v: Vec3) => {
      const l = unrotate(orientation, v);
      return rotate(orientation, vec(l.x / inertia.x, l.y / inertia.y, l.z / inertia.z));
    };
    let spinW = worldSpin();
    // The rider is hit as a separate mass that turns with the bike.
    const speedAt = (t: Touch) => add(t.part === 'rider' ? rider.velocity : bikeVelocity, cross(spinW, t.arm));
    const response = (t: Touch, dir: Vec3) =>
      t.part === 'rider' ? 1 / spec.riderMass
        : 1 / spec.mass + dot(cross(invInertia(cross(t.arm, dir)), t.arm), dir);
    const kick = (t: Touch, impulse: Vec3) => {
      if (t.part === 'rider') {
        rider.velocity = addScaled(rider.velocity, impulse, 1 / spec.riderMass);
        return;
      }
      bikeVelocity = addScaled(bikeVelocity, impulse, 1 / spec.mass);
      spinW = add(spinW, invInertia(cross(t.arm, impulse)));
    };

    let deepest = touches[0]!;
    for (const t of touches) {
      if (t.depth > deepest.depth) deepest = t;
      const closing = -dot(speedAt(t), t.normal);
      if (t.part === 'rider' || t.part === 'bars') {
        // On both wheels it is only a turn leaned right down, also just after a landing.
        if (flying || (shaken() && !(front.grounded && rear.grounded))) crash(t.part);
      }
      // The skid plate slapping down under a bike on its wheels is only a hard landing.
      else if (t.part === 'frame' && noseAngle(attitude(), t.normal) > 75 * DEG) crash('loop-out');
      else if (t.part === 'frame' && closing > mix(TUNING.crash.frameSpeed)) {
        const upright = dot(rotate(orientation, UP), t.normal);
        if (upright < 0.6 || !(front.grounded || rear.grounded)) crash('frame');
      }
      t.bounce = closing > 1 ? closing * T.restitution : 0;
    }
    for (let pass = 0; pass < 5; pass++) {
      for (const t of touches) {
        const vn = dot(speedAt(t), t.normal);
        const total = Math.max(0, t.push + (t.bounce - vn) / response(t, t.normal));
        kick(t, scale(t.normal, total - t.push));
        t.push = total;
        const after = speedAt(t);
        const slide = addScaled(after, t.normal, -dot(after, t.normal));
        const fast = length(slide);
        if (fast < 1e-6) continue;
        const dir = scale(slide, 1 / fast);
        kick(t, scale(dir, -Math.min((T.friction * t.push) / 5, fast / response(t, dir))));
      }
    }
    if (crashed) spinW = scale(spinW, Math.exp(-T.tumbleDamping * DT));
    spin = unrotate(orientation, spinW);
    const lift = scale(deepest.normal, 0.2 * Math.max(0, deepest.depth - 0.005));
    bikePosition = add(bikePosition, lift);
    rider.position = add(rider.position, lift);
  }

  /** Advances rotation, keeping the gyroscopic term from adding energy. */
  function rotateBody(torque: Vec3): void {
    spin = vec(
      spin.x + (DT * torque.x) / inertia.x,
      spin.y + (DT * torque.y) / inertia.y,
      spin.z + (DT * torque.z) / inertia.z,
    );
    const spinEnergy = (s: Vec3) => inertia.x * s.x ** 2 + inertia.y * s.y ** 2 + inertia.z * s.z ** 2;
    const before = spinEnergy(spin);
    const c = Math.cos(steerAngle);
    const s = Math.sin(steerAngle);
    const hf = front.spec.inertia * front.state.omega;
    const hr = rear.spec.inertia * rear.state.omega;
    const momentum = vec(
      inertia.x * spin.x + hr + hf * c, inertia.y * spin.y, inertia.z * spin.z - hf * s,
    );
    const gyro = cross(spin, momentum);
    spin = vec(
      spin.x - (DT * gyro.x) / inertia.x,
      spin.y - (DT * gyro.y) / inertia.y,
      spin.z - (DT * gyro.z) / inertia.z,
    );
    const after = spinEnergy(spin);
    if (after > before) spin = scale(spin, Math.sqrt(before / after));
    const rate = length(spin);
    if (rate > TUNING.chassis.maxSpin) spin = scale(spin, TUNING.chassis.maxSpin / rate);
  }

  /** Lets go of the rider: from the next tick on `fall` moves both. */
  function separate(a: Attitude): void {
    const w = rear.contact ?? front.contact;
    // Knocked off by a rider, the fall goes by how the bike was lying, not as into a tree.
    const kind = fallKind(crashReason === 'hit by another rider' ? 'knocked off' : crashReason!, noseAngle(a, w?.normal ?? UP), -spin.x, -Math.asin(clamp(a.left.y, -1, 1)), skew, leant);
    const wheel = (x: Wheel) => ({ mount: x.mount, axis: x.axis, compression: x.compression, radius: x.spec.radius, omega: x.state.omega });
    fall = new Fall({
      spec, ground, kind, bikePosition, bikeVelocity, orientation, spin: worldSpin(), riderVelocity: rider.velocity,
      riderOffset: rider.offset, seat: scale(bikeCentre, -1), front: wheel(front), rear: wheel(rear),
    });
    dying = { ...powertrain.state };
  }

  function stepFall(fallen: Fall): SimStep {
    fallen.step();
    const { body } = fallen;
    ({ position: bikePosition, velocity: bikeVelocity, orientation } = body);
    spin = unrotate(orientation, body.spin);
    for (const [i, w] of wheels.entries()) {
      const b = body.wheels[i]!;
      w.compression = b.compression;
      w.grounded = b.grounded;
      w.state.omega = b.omega;
      w.angle = (w.angle + b.omega * DT) % (2 * Math.PI);
      w.load = w.slip = w.slipAngle = w.gripUsed = w.state.loose = 0;
    }
    steerAngle *= Math.exp(-0.5 * DT);
    const rpm = dying.rpm * Math.exp(-2.5 * DT);
    dying = { ...dying, rpm: rpm < 60 ? 0 : rpm, stalled: dying.kind === 'gas' && rpm < 500 };
    // Where the two would balance if the rider still sat there: what the bike is drawn from.
    position = sub(bikePosition, rotate(orientation, bikeCentre));
    velocity = bikeVelocity;
    syncView();
    const now = attitude();
    const speed = Math.hypot(velocity.x, velocity.z);
    return {
      telemetry: {
        dt: DT, speed, frontGrounded: front.grounded, rearGrounded: rear.grounded, pitchRate: -spin.x, yawRate: spin.y,
        roll: Math.atan2(now.left.y, now.up.y),
        yawOffset: headingError(now) * smoothstep(TUNING.yawOffsetFade[0], TUNING.yawOffsetFade[1], speed), pose: 'seated',
      },
      events: [],
    };
  }

  function step(raw: RiderInput, push?: Push): SimStep {
    if (fall) return stepFall(fall);
    let input = cleanInput(raw);
    const events: SimEvent[] = [];
    if (respawned) events.push({ type: 'respawn' });
    respawned = false;
    const startedCrashed = crashed;
    const crash = (why: CrashReason) => {
      if (crashed) return;
      crashed = true;
      crashReason = why === 'burned' || why === 'swatted' ? why : knocked > 0 ? 'hit by another rider' : obstacles?.blame() ?? why; // OBSTACLES
      rider.goLimp();
      events.push({ type: 'crash' });
    };

    if (knocked > 0) knocked -= DT;
    leaned *= 1 - TUNING.corner.yield[0]! * DT;
    if (push) {
      const change = vec(push[0] * UNIT, push[1] * UNIT, push[2] * UNIT);
      bikeVelocity = add(bikeVelocity, change);
      rider.velocity = add(rider.velocity, change);
      velocity = add(velocity, change);
      leaned += dot(change, attitude().side);
      spin = add(spin, vec(push[3] * UNIT, push[4] * UNIT, push[5] * UNIT));
      if (push[6] === 1 || push[6] === 2) knocked = 0.8;
      if (push[6] === 2) crash('hit by another rider');
      if (push[6] === 3) crash('burned');
      if (push[6] === 4) crash('swatted');
    }

    const wasAirborne = !front.grounded && !rear.grounded;
    const a = attitude();
    const spinW = worldSpin();
    if (hops(input.leanForward, a)) {
      hopping = true;
      events.push({ type: 'hop' });
    }
    if (hopping && input.leanForward < 0.2) hopping = false;
    if (hopping) input = { ...input, leanForward: 0 };
    bars += (input.steer - bars) * (1 - Math.exp(-TUNING.steering.inputRate * DT));
    // A wheel that only skips off the ground for a moment is still steered with.
    const rears = !crashed && rear.grounded && !front.grounded && frontUpTime > TUNING.wheelie.meant[0]! && slopeError(a) > TUNING.wheelie.meant[1]!;
    if (rears) onRear = Math.min(1, onRear + DT / TUNING.wheelie.over);
    else if (front.grounded || crashed || airTime > 0.3) onRear = Math.max(0, onRear - DT / TUNING.wheelie.over);
    steerInput = bars * (1 - onRear);
    const pace = length(vec(velocity.x, 0, velocity.z));
    const along = dot(velocity, a.forward);
    gaining = (pace - Math.hypot(lastVelocity.x, lastVelocity.z)) / DT;
    const sideways = clamp((lastVelocity.z * velocity.x - lastVelocity.x * velocity.z) / Math.max(1, pace) / DT, -4 * G, 4 * G);
    // The rider feels how the bike really turns, and asks the tyres for a little more or less.
    const C = TUNING.corner;
    if (wasAirborne || crashed || pace < 4 || nudged > 0.3 || Math.abs(leaned) > 0.05) trimmed *= 1 - 10 * DT;
    else trimmed = clamp(trimmed + C.trim * (turning - sideways) * DT, -C.trimMost * G, C.trimMost * G);
    lastVelocity = velocity;

    // --- Controls -----------------------------------------------------------
    let throttle = crashed ? 0 : input.throttle;
    let frontBrake = crashed ? 0 : input.frontBrake;
    // A front held up is set down with the wheel still turning, and squeezed from there.
    frontPressure = Math.min(frontBrake, frontPressure + TUNING.brakes.build * DT,
      !front.grounded && rear.grounded && !wasAirborne ? TUNING.wheelie.brake : 1);
    frontBrake = frontPressure;
    let rearBrake = crashed ? 0.3 : input.rearBrake;

    // Training brakes a little for a corner taken fast.
    const calm = mode('calm') * smoothstep(0.5, 1, Math.abs(steerInput)) * smoothstep(9, 16, pace);
    throttle *= 1 - calm;
    if (!crashed) rearBrake = Math.max(rearBrake, TUNING.modes.calmBrake * calm);

    // SLIDES, only ever on purpose: floored, or hard on the rear brake, with the stick right over.
    const Z = TUNING.drift;
    const over = smoothstep(Z.steer[0], Z.steer[1], Math.abs(steerInput)) * (1 - smoothstep(0.15, 0.5, frontPressure));
    const down = !crashed && rear.grounded ? 1 : 0;
    const floored = smoothstep(Z.throttle[0], Z.throttle[1], throttle) * (1 - smoothstep(Z.speed[0], Z.speed[1], pace));
    const locked = smoothstep(Z.brake[0], Z.brake[1], input.rearBrake) * smoothstep(3, 6, pace);
    const asks = down * over * Math.max(floored, locked);
    drift += (asks - drift) * (1 - Math.exp(-(asks > drift ? Z.start : Z.end) * DT));
    const aim = Math.sign(steerInput) * Z.angle * rear.feel.drift * drift * lerp(1, Z.shallow, smoothstep(Z.fast[0], Z.fast[1], pace)) * smoothstep(1, 4, pace);
    slideAim += clamp(aim - slideAim, -Z.swing * DT, Z.swing * DT);
    // Burnouts: slow and on full gas the rear lights up, and with the stick over the bike turns on the spot.
    const U = TUNING.burnout;
    const burnout = down * smoothstep(U.throttle[0], U.throttle[1], input.throttle) * (1 - smoothstep(U.speed[0], U.speed[1], pace)) *
      Math.max(U.straight, U.turned * smoothstep(0.3, 0.8, Math.abs(steerInput)) * (1 - smoothstep(1, 3.5, pace)), smoothstep(0.3, 0.8, frontPressure));
    lit += (burnout - lit) * (1 - Math.exp(-(burnout > lit ? U.start : U.end) * DT));
    spot = U.turn * steerInput * lit * (1 - smoothstep(1, 5, pace));
    throttle *= 1 - lit * smoothstep(U.spin[0], U.spin[1], rear.state.omega * rear.spec.radius);
    /** How far the rear tyre is let go. */
    const skid = Math.max(drift, lit);

    // Hard on the front brake the rear comes up, as far as the stick is forward.
    const P = TUNING.stoppie;
    const onIt = !crashed && front.grounded ? smoothstep(P.brake[0], P.brake[1], frontPressure) * going() : 0;
    stoppie += (onIt - stoppie) * (1 - Math.exp(-(onIt > stoppie ? 12 : 6) * DT));

    /** How far a front that comes up too fast or too far makes the rider back off. */
    let cut = 0;
    if (!crashed && rear.grounded && !front.grounded) {
      const nose = slopeError(a);
      const W = TUNING.wheelie;
      wheelieAim = wheelieAngle(input);
      const past = smoothstep(-W.easeBand / 2, W.easeBand, nose - spin.x * 0.25 - wheelieAim);
      const fast = smoothstep(0, 0.6, -spin.x - wheelieRate(nose));
      cut = smoothstep(0.05, 0.2, frontUpTime) * Math.max(past, fast);
      throttle *= 1 - cut;
    }
    let clutch = crashed ? 1 : input.clutch;
    if (spec.powertrain.kind === 'gas') {
      const { idleRpm, stallRpm } = spec.powertrain;
      const slip = 1 - smoothstep(stallRpm, idleRpm * TUNING.autoClutch, powertrain.state.rpm);
      clutch = Math.max(clutch, slip, smoothstep(0.6, 1, cut));
    }
    let driveTorque = powertrain.step({
      dt: DT, throttle, clutch,
      shiftUp: input.shiftUp && !crashed, shiftDown: input.shiftDown && !crashed,
      wheelSpeed: rear.state.omega - spin.x,
    });
    if (!crashed && rear.grounded) {
      // The gas goes to the ground: no more of it than the tyre holds and the front stays down
      // with, unless the rider hangs back to lift it or lets the rear go on purpose.
      const D = TUNING.drive;
      const back = Math.max(0, -input.leanForward);
      const most = lerp(D.most + D.body * back * Math.abs(steerInput) + Math.max(0, a.forward.y), 2, Math.max(skid, smoothstep(0.1, 0.4, back) * (1 - smoothstep(0.3, 0.7, Math.abs(steerInput)))));
      const holds = lerp(lerp(D.grip, D.slide, drift), 3, lit) * rear.grip * rear.load * rear.spec.radius;
      // Engine braking is no more than half of that, and nothing at a crawl.
      driveTorque = clamp(driveTorque < 0 ? driveTorque * smoothstep(1, 5, along) : driveTorque, -0.5 * holds, Math.min(most * mass * G * rear.spec.radius, Math.max(holds, 0.2 * mass * G * rear.spec.radius)));
    }
    // Stuck on full gas, feet and body shove it along.
    const S = TUNING.getaway;
    const struggling = !crashed && rear.grounded && along < S.speed && Math.max(frontPressure, input.rearBrake) < 0.1 ? smoothstep(S.open[0], S.open[1], input.throttle) : 0;
    stuck = struggling > 0 ? Math.min(S.after[1], stuck + DT) : Math.max(0, stuck - 2 * DT);
    const shove = struggling * smoothstep(S.after[0], S.after[1], stuck) * clamp((S.speed - along) * S.gain, 0, S.force);

    // --- Wheels -------------------------------------------------------------
    /** On the bike alone; drag and weight are shared out by mass. */
    const pull = addScaled(vec(0, -G, 0), velocity, (-TUNING.airDrag * length(velocity)) / mass);
    let force = addScaled(scale(pull, spec.mass), a.forward, shove * mass * G);
    let torque = ZERO;

    /** What the rider's arms and legs do against the front brake lifting the rear, N·m. */
    let arms = 0;
    /** What the rear tyre pushes the bike along with, N. */
    let shoved = 0;
    for (const w of wheels) {
      const isFront = w === front;
      const axis = rotate(orientation, w.axis);
      const angle = isFront ? steerAngle : 0;
      const axle = angle === 0 ? a.left : addScaled(
        addScaled(scale(a.left, Math.cos(angle)), cross(axis, a.left), Math.sin(angle)),
        axis, dot(axis, a.left) * (1 - Math.cos(angle)));
      const mount = add(bikePosition, armTo(w.mount));
      const old = w.compression;
      const below = groundUnder(mount.y + axis.y * old); // OBSTACLES
      const contact = findWheelContact(below, mount, axis, axle, w.spec.radius, old);
      w.contact = contact;
      const give = contact.axis;
      // A tilted line stays put as the bike turns, so the force acts at the mount.
      const hub = contact.tilted ? mount : contact.centre;

      // Left alone, the wheel drops only as fast as rebound damping lets it.
      const free = Math.max(0, old - (DT * springForce(w.suspension, old)) / w.suspension.rebound);
      const touching = contact.sprung && contact.compression > 0 && contact.compression >= free;
      w.compression = touching ? contact.compression : free;
      const rate = (w.compression - old) / DT;
      const wheelTorque = isFront ? 0 : driveTorque;
      let brake = isFront ? frontBrake * w.spec.brakeTorque * TUNING.brakes.front : rearBrake * w.spec.brakeTorque * TUNING.brakes.rear;
      const frameOmega = dot(spinW, axle);
      w.grounded = touching || (!contact.sprung && contact.depth > 0);

      if (!touching) {
        const out = stepTyre(w.state, {
          dt: DT, load: 0, restLoad: 1, dug: 0, grip: 0, surface: w.feel, rolling: w.spec.rolling, radius: w.spec.radius, inertia: w.spec.inertia,
          velLong: 0, velLat: 0, driveTorque: wheelTorque, brakeTorque: brake, frameOmega,
        });
        w.load = w.slip = w.slipAngle = w.gripUsed = 0;
        w.forkShare = 0;
        torque = addScaled(torque, axle, -out.torque);
        continue;
      }

      const { normal, point, centre } = contact;
      const along = unit(cross(axle, normal), a.ahead);
      const across = cross(normal, along);
      // Landing on a surface it is felt at once; rolling onto it takes a wheel's length or so.
      feelGround(w, point, wasAirborne || w.load === 0 ? Infinity : length(velocity) * DT);
      const { feel: surface } = w;
      const grip = w.grip * (isFront ? 1 : lerp(1, TUNING.drift.skid, skid));
      const align = dot(normal, give);

      let axial = Math.max(0, springForce(w.suspension, w.compression) + damperForce(w.suspension, w.compression, rate));
      if (!isFront) axial = Math.max(0, axial + (TUNING.suspension.antiSquat * wheelTorque) / w.spec.radius);
      if (isFront) {
        // Leave room in the friction circle for the grip the turn is using.
        // Soft ground already holds the wheel back, and that comes out of the same grip.
        const limit = Math.max(0, TUNING.brakes.grip[0] * grip - surface.rolling) * w.load * w.spec.radius;
        // No harder than arms and legs can keep the rear down against, or hold it in the air.
        const reach = dot(sub(point, position), along);
        const height = Math.max(0.3, dot(sub(position, point), normal));
        const flat = P.flat * mass * G * Math.max(0, reach);
        if (!crashed) brake = Math.min(brake, limit, (flat / height + P.arms * mass * G) * w.spec.radius);
        // In a stoppie arms and legs take all that would throw the bike over, however hard it brakes.
        const throws = (brake * height) / w.spec.radius;
        arms = lerp(clamp(throws - flat, 0, P.arms * mass * G * height), Math.max(0, throws - mass * G * reach), stoppie);
      } else if (!crashed) {
        // The same for the rear, unless it is meant to come round.
        brake = Math.min(brake, lerp(TUNING.brakes.grip[1], 2, drift) * grip * w.load * w.spec.radius);
      }

      const axleVel = add(addScaled(bikeVelocity, give, rate), cross(spinW, sub(hub, bikePosition)));
      const turned = addScaled(spinW, axle, -frameOmega);
      const patchVel = add(axleVel, cross(turned, sub(point, centre)));
      // The part of tyre force that acts along the fork also loads the spring, so
      // load and grip depend on each other. Last tick's share gives a first
      // answer; scaling both by the new share keeps force within the grip.
      const load = axial / Math.max(MIN_SHARE, align + w.forkShare);
      const velLong = dot(axleVel, along);
      const velLat = dot(patchVel, across);
      const tyre = stepTyre(w.state, {
        dt: DT, load, restLoad: mass * w.share * G, dug: TUNING.air.crooked.drag * slapped, grip: grip * (1 - TUNING.air.crooked.skate * slapped), surface, rolling: w.spec.rolling, radius: w.spec.radius, inertia: w.spec.inertia,
        velLong, velLat,
        driveTorque: wheelTorque, brakeTorque: brake, frameOmega,
      });
      if (!isFront) shoved = tyre.long;
      const pushed = add(scale(along, tyre.long), scale(across, tyre.lat));
      w.forkShare = load > 1 ? dot(pushed, give) / load : 0;
      w.load = Math.min(60_000, axial / Math.max(MIN_SHARE, align + w.forkShare));
      const grab = scale(pushed, load > 1 ? w.load / load : 0);
      const total = addScaled(grab, normal, w.load);
      force = add(force, total);
      const road = Math.max(1, Math.abs(velLong));
      w.slip = (w.state.omega * w.spec.radius - velLong) / road;
      w.slipAngle = -Math.atan2(velLat, road);
      w.gripUsed = tyre.used;
      const twist = cross(add(sub(hub, bikePosition), sub(point, centre)), total);
      const aboutAxle = dot(cross(sub(point, centre), total), axle);
      torque = add(torque, addScaled(twist, axle, -aboutAxle - tyre.torque));
    }

    const airborne = !front.grounded && !rear.grounded;
    const weight = airborne ? G : clamp((force.y + spec.mass * G) / mass, G / 2, 2.5 * G);
    felt += (weight - felt) * (1 - Math.exp(-TUNING.corner.feltRate * DT));

    // --- Rider --------------------------------------------------------------
    const limbs = rider.step(input, DT, orientation, bikePosition, bikeVelocity, spinW);
    const riderArm = sub(rider.position, bikePosition);
    force = sub(force, limbs);
    torque = sub(torque, cross(riderArm, limbs));
    if (airborne && !crashed) {
      const foreAft = dot(limbs, a.forward);
      torque = addScaled(torque, a.left, TUNING.rider.hipHinge * dot(riderArm, a.up) * foreAft);
    }
    const physical = torque;
    if (!crashed) {
      if (slammed > 0) {
        const K = TUNING.air.kick;
        const most = mode('brace') * slammed * K.torque * stability;
        const fast = Math.max(0, spin.x - K.rate);
        torque = addScaled(torque, a.left, -clamp(whole.x * K.gain * fast * stability, 0, most));
      }
      if (airborne) {
        torque = add(torque, rotate(orientation, airTorque(input, a)));
        // On bumps the rear hops, and each hop on the gas would raise the front further.
        const W = TUNING.wheelie;
        const Q = TUNING.kick;
        const flight = airTime + landingIn;
        const nose = a.pitch - landingPitch;
        const hop = (1 - smoothstep(W.hop[0], W.hop[1], flight)) * smoothstep(W.from[0], W.from[1], nose);
        if (hop > 0) {
          const hold = clamp(whole.x * W.damping * (W.stiffness * (Math.max(wheelieAim, wheelieAngle(input)) - nose) + spin.x), -W.torque, 0);
          torque = addScaled(torque, a.left, -hop * hold);
        }
        torque = addScaled(torque, a.left, -catchNose(nose, lerp(Q.torque, 0, smoothstep(Q.hop[0], Q.hop[1], flight)) + mode('catches') * (1 - smoothstep(W.hop[0], W.hop[1], flight))));
        const travel = a.up.y > 0.35 && Math.hypot(velocity.x, velocity.z) > 2 ? clamp(-headingError(a), -0.5, 0.5) : 0;
        steerAngle += (travel - steerAngle) * (1 - Math.exp(-10 * DT));
      } else {
        const under = (rear.grounded ? rear : front).contact!;
        // The face of a kerb or a stone is not a slope to ride on.
        const slope = under.normal.y > 0.7 ? under.normal : UP;
        footing = groundTime < 0.05 ? slope : unit(addScaled(footing, sub(slope, footing), 1 - Math.exp((-TUNING.corner.footing * DT) / stability)), UP);
        aimTurn(input, a, under);
        torque = add(torque, balance(a, under, spinW, torque));
        force = addScaled(force, carried[0], spec.mass);
        const { gain, torque: limit } = TUNING.pitchCalm;
        const calmLimit = mix(limit) * stability;
        torque = addScaled(torque, a.left, clamp(-whole.x * gain * spin.x * stability, -calmLimit, calmLimit));
        // Turning costs speed: a good line is quicker than a tight one.
        const heavy = Math.min(1, Math.abs(turning) / G / 1.5);
        force = addScaled(force, a.ahead, -Math.sign(along) * TUNING.corner.scrub * heavy * heavy * mass * G * smoothstep(3, 8, pace));
        // Braking, arms and legs keep the rear down; and on the gas the front, unless they hang back.
        if (front.grounded) torque = addScaled(torque, a.left, -arms);
        if (rear.grounded && shoved > 0) {
          const D = TUNING.drive;
          const lifts = shoved * spec.comHeight - D.flat * mass * G * spec.comForward * wb;
          torque = addScaled(torque, a.left, (1 - smoothstep(0.05, 0.35, -input.leanForward)) * clamp(lifts, 0, D.arms * mass * G * spec.comHeight));
        }
        if (rear.grounded && !front.grounded) {
          const W = TUNING.wheelie;
          const nose = slopeError(a);
          const rate = -spin.x;
          // Jumps and bumps lift the front for a moment too; those are left alone.
          const real = smoothstep(W.after[0]!, W.after[1]!, frontUpTime) * smoothstep(W.from[0]!, W.from[1]!, nose);
          // The stick sets the height, and body, arms and gas together hold it there: whatever else
          // turns the bike is made up for. It rises and comes down at a steady rate, the last of it slower.
          const fall = lerp(W.fall, W.drop, Math.max(0, input.leanForward)) * lerp(W.gentle, 1, smoothstep(0, 25 * DEG, nose));
          const goes = clamp(W.stiffness * (wheelieAim - nose), -fall, W.rise * nimble('rise'));
          const turns = whole.x * W.damping * (goes - rate) + dot(torque, a.left);
          torque = addScaled(torque, a.left, -real * clamp(turns, -W.torque, input.throttle > 0.05 ? W.torque : 0.5 * W.torque));
        }
        if (front.grounded && !rear.grounded) torque = addScaled(torque, a.left, -catchNose(slopeError(a), (1 - stoppie) * TUNING.kick.torque));
        if (front.grounded && stoppie > 0) {
          // Up to the angle asked for at a steady rate, held there, and let down gently.
          const turnUp = clamp(P.stiffness * (stoppieAngle(input, a) + slopeErrorOf(a, front)), -P.fall, P.rise) - spin.x;
          torque = addScaled(torque, a.left, clamp(whole.x * P.damping * turnUp, rear.grounded ? 0 : -P.torque, P.torque) * stoppie);
        }
      }
    }
    const pivoting = airborne || crashed ? 0 : spec.mass * dot(carried[0], bikeVelocity) + spec.riderMass * dot(carried[1], rider.velocity);
    rider.work += Math.max(0, dot(sub(torque, physical), spinW) + pivoting) * DT;
    frontUpTime = front.grounded || (airborne && airTime > 0.4) ? 0 : frontUpTime + DT;

    /** Legs and arms throwing bike and rider up together, m/s². */
    let thrown = ZERO;
    if (springing > 0 && !crashed) {
      // Whatever body and springs were doing, it leaves the ground at this speed.
      thrown = scale(footing, clamp((spring - dot(velocity, footing)) / Math.max(springing, 4 * DT), 0, TUNING.bunnyHop.most));
      force = addScaled(force, thrown, spec.mass);
      rider.work += Math.max(0, mass * dot(thrown, addScaled(velocity, thrown, 0.5 * DT))) * DT;
    }
    springing = Math.max(0, springing - DT);

    // --- Integrate ----------------------------------------------------------
    bikeVelocity = addScaled(bikeVelocity, force, DT / spec.mass);
    rotateBody(unrotate(orientation, torque));
    collideBody(crash);
    if (climbs && !crashed) {
      const nose = Math.asin(clamp(a.forward.y, -1, 1));
      const c: Climber = { bikePosition, bikeVelocity, riderVelocity: rider.velocity, spin, compression: rear.compression };
      const middle = (w: Wheel) => add(bikePosition, armTo(addScaled(w.mount, w.axis, w.compression)));
      const up = rear.grounded && !front.grounded && slopeError(a) > TUNING.wheelie.meant[1]!;
      if (climbs.step(c, orientation, ground, middle(front), middle(rear), up, nose, Math.max(0, -input.leanForward))) {
        ({ bikeVelocity, spin } = c);
        rider.velocity = c.riderVelocity;
        rear.compression = c.compression;
      }
    }
    if (obstacles) { // OBSTACLES
      const body: Moving = { position: bikePosition, velocity: bikeVelocity, spin, front: front.compression, rear: rear.compression };
      const changedBody = obstacles.step(body, rider, orientation, steerAngle, input, crashed, crash);
      if (changedBody)
        ({ position: bikePosition, velocity: bikeVelocity, spin } = body);
      nudged = changedBody ? 1 : nudged * (1 - 6 * DT);
    }
    bikePosition = addScaled(bikePosition, bikeVelocity, DT);
    // In free flight add the half-step term, which makes the arc exact.
    if (airborne) bikePosition = addScaled(bikePosition, UP, 0.5 * G * DT * DT);
    rider.integrate(addScaled(limbs, add(add(pull, thrown), airborne || crashed ? ZERO : carried[1]), spec.riderMass), DT, airborne);
    orientation = normalizeQuat(multiply(orientation, quatFromVector(scale(spin, DT))));
    for (const w of wheels) w.angle = (w.angle + (w.state.omega - spin.x) * DT) % (2 * Math.PI);
    // Last resort: never stay below the terrain.
    const above = (at: Vec3) => vec(at.x, Math.max(at.y, ground.height(at.x, at.z) + 0.05), at.z);
    const raised = above(bikePosition);
    if (raised.y > bikePosition.y) {
      bikeVelocity = vec(bikeVelocity.x, Math.max(0, bikeVelocity.y), bikeVelocity.z);
      if (attitude().up.y < 0.5) crash('impact');
    }
    bikePosition = raised;
    const riderRaised = above(rider.position);
    if (riderRaised.y > rider.position.y)
      rider.velocity = vec(rider.velocity.x, Math.max(0, rider.velocity.y), rider.velocity.z);
    rider.position = riderRaised;
    combine();

    // --- What happened ------------------------------------------------------
    updatePose(input, airborne);
    const now = attitude();
    const touched = rear.grounded ? rear : front;
    if (wasAirborne && !airborne && !startedCrashed && touched.contact) {
      const { normal } = touched.contact;
      const slip = Math.hypot(velocity.x, velocity.z) > 1 ? Math.abs(headingError(now)) : 0;
      const off = wrapAngle(now.pitch - slopeAlong(normal, now.ahead));
      const C = TUNING.air.crooked;
      const K = TUNING.air.kick;
      slammed = Math.max(slammed, smoothstep(K.drop[0], K.drop[1], -dot(lastFall, normal)));
      slapped = Math.min(2, (smoothstep(C.from[0], C.from[1], Math.abs(off)) * smoothstep(C.drop[0], C.drop[1], -dot(lastFall, normal))) / stability);
      events.push({
        type: 'landing', slopeError: Math.abs(off),
        slip,
        bottomOut: predictBottomOut(
          [front.suspension, rear.suspension], spec.mass, spec.riderMass,
          Math.max(0, -dot(velocity, normal)), mix(TUNING.crash.stopSpeed)),
      });
      if (pose !== 'seated') crash('pose');
      const hop = TUNING.balance.flight;
      // Too far off the slope and coming down hard, the rider goes over the bars or off the back.
      const own = lerp(TUNING.balance.rough, 0, smoothstep(0.3, 0.6, pushed));
      const falling = lerp(2, 1, smoothstep(3, 10, -dot(lastFall, normal)));
      if (airTime > hop && now.up.y > 0 && (off < -Math.max(own, mode('noseLow') * falling) || off > Math.max(own, mode('noseHigh') * falling))) crash(off < 0 ? 'rider' : 'loop-out');
      if (airTime > hop && Math.asin(clamp(Math.abs(dot(now.left, normal)), 0, 1)) > mode('leaned') * falling) crash('tip-over');
      if (slip > mode('crossed') && airTime > hop && now.up.y > 0.3 &&
        Math.hypot(velocity.x, velocity.z) > TUNING.crash.landingSlipSpeed) crash('sideways');
    }
    slammed = Math.max(0, slammed - DT / TUNING.air.kick.lasts);
    slapped = Math.max(0, slapped - DT / TUNING.air.crooked.lasts);
    lastFall = velocity;
    skew *= 1 - 1.2 * DT;
    leant += (-Math.asin(clamp(now.left.y, -1, 1)) - leant) * 2 * DT;
    if (Math.hypot(velocity.x, velocity.z) > 4) {
      const askew = headingError(now, 1);
      if (Math.abs(askew) > Math.abs(skew)) skew = askew;
    }
    if (airborne && airTime > TUNING.balance.flight) landedFor = 0;
    airTime = airborne ? airTime + DT : 0;
    pushed = airborne ? Math.max(pushed, Math.abs(input.leanForward)) : 0;
    if (!airborne) flipped = furthest = rounding = 0;
    if (!airborne) mayRound = true;
    if (!airborne) trim = trimRate = 0;
    groundTime = airborne ? 0 : groundTime + DT;
    landedFor = airborne ? landedFor : landedFor + DT;
    // On its wheels and left to its rider a bike never falls over; only a landing, a knock or a
    // hit does that. Right on its side or back it is down however it got there.
    if (!airborne && !crashed && touched.contact) {
      const n = touched.contact.normal;
      const { lean, pitch, down } = TUNING.crash;
      const tilt = Math.asin(clamp(Math.abs(dot(now.left, n)), 0, 1));
      if (tilt > (shaken() ? lean : down)) crash('tip-over');
      else if (Math.abs(noseAngle(now, n)) > pitch) crash('loop-out');
    }
    if (crashed) separate(now);

    syncView();
    const speed = Math.hypot(velocity.x, velocity.z);
    const [fadeFrom, fadeTo] = TUNING.yawOffsetFade;
    return {
      telemetry: {
        dt: DT, speed,
        frontGrounded: front.grounded, rearGrounded: rear.grounded,
        pitchRate: -spin.x, yawRate: spin.y,
        roll: Math.atan2(now.left.y, now.up.y),
        yawOffset: headingError(now, smoothstep(0, 0.1, groundTime)) * smoothstep(fadeFrom, fadeTo, speed),
        pose,
      },
      events,
    };
  }

  function reset(at: Vec3, heading: number): void {
    const below = groundUnder(at.y + 0.4); // OBSTACLES
    const n = below.normal(at.x, at.z);
    const ahead = vec(Math.sin(heading), 0, Math.cos(heading));
    const slope = slopeAlong(n, ahead);
    orientation = multiply(quatFromVector(vec(0, heading, 0)), quatFromVector(vec(-slope, 0, 0)));
    // Wheels rest on the straight line between the two contact points.
    const reach = (z: number) => {
      const p = addScaled(at, ahead, z * Math.cos(slope));
      return below.height(p.x, p.z) - z * Math.sin(slope);
    };
    const base = Math.max(reach(front.mount.z), reach(rear.mount.z));
    const rest = vec(at.x, base, at.z);
    position = add(rest, rotate(orientation, vec(0, spec.comHeight, 0)));
    // `at` may be a point on the ground or, for a drop, a higher centre of mass.
    if (at.y > position.y) position = vec(position.x, at.y, position.z);
    const dropped = at.y > position.y - 1e-9 && at.y > base + spec.comHeight + 0.02;
    bikePosition = add(position, rotate(orientation, bikeCentre));
    bikeVelocity = ZERO;
    rider.reset(bikePosition, orientation);
    velocity = ZERO;
    spin = ZERO;
    steerAngle = 0;
    steerInput = bars = onRear = 0;
    airTime = 0;
    groundTime = dropped ? 0 : 1;
    pose = 'seated';
    poseTimer = 0;
    crashed = false;
    crashReason = null;
    knocked = 0;
    fall = null;
    respawned = true;
    landingPitch = 0;
    trim = trimRate = 0;
    felt = G;
    landingIn = Infinity;
    landingCheck = 0;
    footing = n;
    nudged = leaned = 0;
    pulling = springing = spring = hopRest = 0;
    since = Infinity;
    hopping = false;
    landedFor = dropped ? 0 : Infinity;
    lastVelocity = ZERO;
    gaining = slowing = turning = lying = trimmed = body = bodyRight = slideAim = lit = spot = wheelieAim = stoppie = drift = flipped = stuck = furthest = frontUpTime = frontPressure = slammed = slapped = pushed = rounding = rounded = 0;
    mayRound = true;
    skew = leant = 0;
    for (const w of wheels) {
      w.state.omega = w.state.stretchLat = w.state.stretchLong = w.state.loose = 0;
      w.angle = 0;
      w.compression = dropped ? 0 : w.sag;
      w.grounded = !dropped;
      w.load = dropped ? 0 : mass * w.share * G;
      w.forkShare = 0;
      w.slip = w.slipAngle = w.gripUsed = 0;
      w.contact = null;
      feelGround(w, add(bikePosition, armTo(w.mount)), Infinity);
    }
    obstacles?.reset(); // OBSTACLES
    climbs?.reset();
    powertrain.reset();
    syncView();
  }

  const view: BikeView = {
    position, orientation, velocity, steerAngle: 0, crashed: false, powertrain: powertrain.state,
    rider: ZERO,
    front: { compression: 0, spin: 0, grounded: true },
    rear: { compression: 0, spin: 0, grounded: true },
  };
  function syncView(): void {
    // Vectors are replaced, never changed in place, so a reader may keep them.
    view.position = position;
    view.orientation = orientation;
    view.velocity = velocity;
    view.steerAngle = steerAngle;
    view.rider = fall && fall.time > 0 ? ZERO : rider.offset;
    view.crashed = crashed;
    view.fallen = fall ? fall.view : null;
    view.powertrain = fall ? dying : powertrain.state;
    view.front = { compression: front.compression, spin: front.angle, grounded: front.grounded };
    view.rear = { compression: rear.compression, spin: rear.angle, grounded: rear.grounded };
  }

  reset(vec(0, ground.height(0, 0), 0), 0);
  respawned = false;

  const reading = (w: Wheel): TyreReading => ({
    load: w.load, loadShare: w.load / (mass * w.share * G),
    slip: w.slip, slipAngle: w.slipAngle, gripUsed: w.gripUsed, sag: w.sag,
    loose: w.state.loose, grip: w.grip,
  });

  return {
    view, step, reset,
    get tyres() { return { front: reading(front), rear: reading(rear) }; },
    get energy() { return fall ? fall.energy : energy(); },
    get crashReason() { return crashReason; },
    get riderWork() { return rider.work; },
    get bodyRight() { return bodyRight; },
    launch(v, s = ZERO) {
      spin = s;
      const turning = rotate(orientation, s);
      bikeVelocity = add(v, cross(turning, sub(bikePosition, position)));
      rider.velocity = add(v, cross(turning, sub(rider.position, position)));
      velocity = v;
      const rolling = dot(v, attitude().forward);
      for (const w of wheels) w.state.omega = rolling / w.spec.radius;
      syncView();
    },
  };
}

/** Bad input (a disconnected gamepad, say) must never poison the simulation. */
function cleanInput(i: RiderInput): RiderInput {
  const share = (x: number) => (Number.isFinite(x) ? clamp(x, 0, 1) : 0);
  const axis = (x: number) => (Number.isFinite(x) ? clamp(x, -1, 1) : 0);
  return {
    throttle: share(i.throttle), frontBrake: share(i.frontBrake), rearBrake: share(i.rearBrake),
    clutch: share(i.clutch), steer: axis(i.steer), leanForward: axis(i.leanForward),
    leanSide: axis(i.leanSide), shiftUp: i.shiftUp, shiftDown: i.shiftDown, pose: i.pose,
  };
}
