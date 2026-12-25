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
import { createDecks, createObstacles, obstacleSetup, type HitReason, type Moving } from './obstacles.ts';
import { compressionAt, damperForce, predictBottomOut, springEnergy, springForce } from './suspension.ts';
import { RiderBody } from './rider.ts';
import { BODY, TUNING, type BodyPart } from './tuning.ts';
import { holding, stepTyre, type SurfaceFeel, type WheelState } from './tyre.ts';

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
  /** 0 holding, 1 broken loose; and the grip there is now, as a share of the load. */
  loose: number;
  grip: number;
  /** Suspension compression at rest, m. */
  sag: number;
}

export type CrashReason =
  'rider' | 'bars' | 'frame' | 'impact' | 'pose' | 'sideways' | 'tip-over' | 'loop-out' | 'hit by another rider' | HitReason;

/** Demanding but rideable on a pad: mistakes are felt first, then punished. */
export const DEFAULT_ASSIST = 0.5;

export interface RideMode { id: 'training' | 'weekend' | 'pro'; name: string; assist: number; description: string }
/** How much the game helps. The bike and the ground are the same in all three. */
export const RIDE_MODES: readonly RideMode[] = [
  { id: 'training', name: 'Training wheels', assist: 1, description: 'Hard to fall: lean, gas and brakes are eased for you.' },
  { id: 'weekend', name: 'Weekend rider', assist: DEFAULT_ASSIST, description: 'Real edges, with a warning and time to catch it.' },
  { id: 'pro', name: 'Pro', assist: 0.25, description: 'Nothing eased and nothing caught. Faster, if you can hold it.' },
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
  /** What its share of the bike's weight makes of that grip: above 1 with more than at rest. */
  bite: number;
  compression: number;
  angle: number;
  grounded: boolean;
  load: number;
  /** Share of the grip used sideways on the last tick. */
  sideUse: number;
  /** Tyre force along the fork on the last tick, as a share of load. */
  forkShare: number;
  /** The same for drive and brake, averaged over about a tenth of a second. */
  lengthUse: number;
  slip: number;
  slipAngle: number;
  gripUsed: number;
  /** 0 to 1: how long and how fully the front has been skidding with the wheel stopped. */
  locked: number;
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
  const assist = clamp(options.assist, 0, 1);
  /** Strength of the helpers, 0 to 1. */
  const help = assist * assist;
  /** From the default assist, where the stick may ask for more than the tyres hold, to full, where it may not. */
  const guard = clamp(assist * 2 - 1, 0, 1);
  /** The reflexes that let a stick steer a motorcycle at all: all there from Pro up. */
  const steady = Math.min(1, assist * 4);
  /** 0 in Pro, 1 from the default assist up. */
  const safe = smoothstep(0.25, 0.5, assist);
  /** One of TUNING.modes for this assist. */
  const mode = (name: Exclude<keyof typeof TUNING.modes, 'readable'>) => {
    const [pro, weekend, training] = TUNING.modes[name];
    return lerp(lerp(pro, weekend, safe), training, guard);
  };
  /** Picks from a [raw, learner] pair. */
  const mix = (pair: readonly [number, number]) => lerp(pair[0], pair[1], help);

  const mass = spec.mass + spec.riderMass;
  const wb = spec.wheelbase;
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
      grip: part.wheel.grip.hardpack, bite: 1, feel: { ...TUNING.tyre.surfaces.hardpack },
      compression: sag, angle: 0, grounded: true, load: mass * share * G, sideUse: 0, forkShare: 0, lengthUse: 0, slip: 0, slipAngle: 0, gripUsed: 0, locked: 0,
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
  const obstacles = ground.solids?.all.length ? createObstacles(ground.solids, obstacleSetup({
    assist, mass: spec.mass, riderMass: spec.riderMass, inertia, comHeight: spec.comHeight, bikeCentre, riderHome,
    front: place(front), rear: place(rear),
  })) : null;
  /** The ground for something at height `y`, with the ledges and roofs below it. */
  const groundUnder = ground.solids ? createDecks(ground, ground.solids) : () => ground;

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
  /** How long exactly one wheel has been down, s. */
  let oneWheelTime = 0;
  /** Seconds the front has been up, small hops of the rear included. */
  let frontUpTime = 0;
  /** How far the rear is out, rad, and how fast that grows. */
  let lastSlide = 0;
  let slideRate = 0;
  /** 0 to 1: how far the rider is sliding the rear on purpose, by gas or by brake. */
  let drift = 0;
  /** How far round it has gone since leaving the ground, rad, + = nose up. */
  let flipped = 0;
  /** How long full gas has been getting the bike nowhere, s. */
  let stuck = 0;
  /** The furthest that has been. */
  let furthest = 0;
  /** 0 to 1: how much of a slide the rider still asks for. */
  let slideAsk = 0;
  /** How long the rider still has the clutch in to let a loose rear catch, s. */
  let freed = 0;
  /**
   * How much the rider is doing about a slide, 0 to 1, and what gas, body and brake
   * were a moment ago. Doing the right thing for the end that slides takes the bike
   * off the limit, also with the stick still held.
   */
  let reacted = 0;
  /** How long the stick has been far over, s, + = left. */
  let held = 0;
  /** What the way the bike lies under its rider makes of the sideways grip. */
  let edge = 1;
  /** How much further into the turn the bike leans than the line to the centre of mass, rad. */
  let under = 0;
  /** Speed gained, m/s², and how far the bike is slowing down into a turn, 0 to 1. */
  let gaining = 0;
  let slowing = 0;
  let wasGas = 0;
  let wasBody = 0;
  let wasBrake = 0;
  /** How far the gas is open enough for a burnout and for a power slide, or still is. */
  let lighting = 0;
  let pushing = 0;
  /** The slide being steered to now, rad. */
  let slideAim = 0;
  /** Sideways acceleration of the path, m/s², + = turning left, and the velocity it was taken from. */
  let sideways = 0;
  let lastVelocity: Vec3 = ZERO;
  /** Pressure in the rear brake. In a slide it is let out gently. */
  let rearPressure = 0;
  /** `burnout`, wearing off slowly. */
  let lit = 0;
  /** Wheelie angle being held, rad. */
  let wheelieAim = 0;
  /** On the front wheel by braking, 0 to 1, and for how long with everything forward, s. */
  let stoppie = 0;
  let stoppieTime = 0;
  /** How well the rider modulates the front brake: fades when it is held on far over. */
  let brakeCare = 1;
  /** How much of a jump the last time in the air was, 0 to 1. */
  let landed = 0;
  let wasLoose = 0;
  /** How badly the last landing came down on one wheel, wearing off; and the speed it came down with. */
  let slapped = 0;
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
    const twist = input.steer * room;
    const enough = over || flipped > F.wild[0] ? 1 : smoothstep(F.air[0], F.air[1], airTime + landingIn);
    // Body back and on the gas over a jump too short for a flip: held to a landing with the nose up.
    const short = steady * (1 - enough) * smoothstep(0.5, 0.8, -lean) * smoothstep(0.3, 0.7, input.throttle);
    const level = Math.max(mix(T.levelTorque), steady * F.level * Math.max(short, smoothstep(F.wild[0], F.wild[1], furthest)));
    const upright = a.up.y > 0.35;
    const chase = (rate: number, wanted: number, i: number, cap: number) =>
      clamp(i * T.rateGain * (wanted - rate), -cap, cap);
    const settle = (error: number, rate: number, i: number) =>
      clamp(i * (T.levelStiffness * error - T.levelDamping * rate), -level, level);
    /** How far a request replaces self-levelling. */
    const share = (request: number) => smoothstep(0.05, 0.45, Math.abs(request));

    // Swinging the body one way tips the bike the other, by a set amount and only
    // while it lasts: it cannot start a spin that outlives it.
    const push = clamp(
      whole.x * T.trimQuickness * (T.trimQuickness * (lean * T.trimAngle - trim) - 2 * trimRate), -T.trimTorque, T.trimTorque);
    trimRate += (DT * push) / whole.x;
    trim += DT * trimRate;
    let x = 0;
    let y = 0;
    /** Nose above where it should come down, rad. */
    let high = 0;
    if (upright) {
      const flight = Math.atan2(velocity.y, Math.max(3, dot(velocity, a.ahead)));
      // Out of a flip the rider looks for the landing, and the nose stays a little high.
      const wild = steady * smoothstep(F.wild[0], F.wild[1], furthest);
      // Left alone the bike comes down a little nose-high; getting it just right is the rider's part.
      const lazy = steady * safe * (1 - guard) * T.lazy * smoothstep(0.5, 1, airTime + landingIn) * (1 - wild);
      const wanted = lazy + lerp(landingPitch, clamp(flight, -0.6, 0.6), smoothstep(0, T.matchLanding, landingIn) * (1 - wild)) + wild * F.high;
      high = a.pitch - wanted;
      const pedals = input.throttle * T.throttleLift - Math.max(input.rearBrake, input.frontBrake) * T.brakeDrop;
      x = settle(a.pitch - wanted + (trim - pedals * room) * (1 - 0.7 * Math.max(wild, short)), spin.x - trimRate, whole.x);
      if (Math.hypot(velocity.x, velocity.z) > 2) y = settle(-headingError(a), spin.y, whole.y);
    }
    if (upright) {
      const N = T.steer;
      const [pro, weekend, training] = N.torque;
      const most = steady * room * lerp(lerp(pro, weekend, safe), training, guard);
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
    const helped = lean < 0 ? steady : 0;
    const flip = room * lerp(smoothstep(0.6, 0.95, Math.min(Math.abs(lean), pedal)),
      smoothstep(F.body[0], F.body[1], Math.abs(lean)) * smoothstep(F.pedal[0], F.pedal[1], pedal) * enough, helped);
    const cap = lerp(mix(T.flipTorque), F.torque, helped) * flip;
    /** Rate that can still be stopped in time, down to `last` at the end. */
    const opening = (last: number) => (over ? Math.min(T.flipRate, Math.sqrt(last ** 2 + 2 * F.slow * Math.max(0, left))) : T.flipRate);
    if (cap > 0) x = lerp(x, chase(spin.x, Math.sign(lean) * lerp(T.flipRate, opening(F.last), steady), whole.x, cap), flip);
    if (steady > 0 && flip < 1 && !upright) {
      // Let go on the way round: far enough and it is brought on round, before that the
      // body thrown the other way brings it back.
      const way = Math.sign(flipped) || 1;
      const back = Math.max(0, lean * way);
      const rate = over ? -way * Math.max(F.carry, opening(F.carry)) : way * Math.min(F.carry, Math.sqrt(F.slow * Math.max(0, (nose - landingPitch) * way))) * back;
      const force = steady * (1 - flip) * F.torque * (over ? 1 : back);
      const slack = over && -spin.x * way > F.carry && left > 1.5 ? 0 : 1;
      x = lerp(x, chase(spin.x, rate, whole.x, force), slack * (over ? 1 : smoothstep(0.1, 0.4, back)) * (1 - flip));
    }
    y = lerp(y, chase(spin.y, twist * mix(T.yawRate), whole.y, mix(T.yawTorque)), share(twist));

    // With the assist a whip is an angle, not a spin: it stops at a limit, swings back
    // when let go, and straightens as the ground nears. A little sideways on a stick
    // held mostly fore and aft is a slip of the thumb.
    const W = T.whip;
    const meant = meantSide(input);
    const time = mode('whip') * room * (1 - flip) * smoothstep(W.back[0], W.back[1], landingIn);
    let z = 0;
    if (upright) {
      const bankTo = twist * T.leanFromSteer + input.leanSide * T.leanFromSide;
      const roll = Math.atan2(a.left.y, a.up.y);
      const most = Math.max(level, mix(T.rollTorque) * smoothstep(0.02, 0.2, Math.abs(bankTo)));
      z = clamp(whole.z * (T.levelStiffness * (-bankTo - roll) - T.levelDamping * spin.z), -most, most);
      const yaw = time * (input.steer * W.yaw[0] + meant * W.yaw[1]);
      const tilt = time * (input.steer * W.lean[0] + meant * W.lean[1]);
      const turn = Math.hypot(velocity.x, velocity.z) > 2 ? yaw - headingError(a) : 0;
      y = lerp(y, clamp(whole.y * (W.stiffness * turn - W.damping * spin.y), -W.torque, W.torque), steady);
      z = lerp(z, clamp(whole.z * (W.stiffness * (-tilt - roll) - W.damping * spin.z), -W.torque, W.torque), steady);
    } else {
      // Going round, the assist only keeps it straight.
      y = lerp(y, clamp(-whole.y * W.damping * spin.y, -W.torque, W.torque), steady);
      z = lerp(z, clamp(-whole.z * W.damping * spin.z, -W.torque, W.torque), steady);
    }
    return vec(x, y, z);
  }

  /**
   * Heading minus direction of travel, + = pointing left of it. `behind` picks
   * the point whose travel is meant: the centre of mass, or up to the rear axle.
   * In a tight turn the centre of mass moves sideways without any sliding; the
   * rear wheel does not, so on the ground that is the one that shows a slide.
   */
  function headingError(a: Attitude, behind = 0): number {
    const swing = -behind * rear.mount.z * worldSpin().y;
    const x = velocity.x - a.side.x * swing;
    const z = velocity.z - a.side.z * swing;
    return wrapAngle(Math.atan2(a.ahead.x, a.ahead.z) - Math.atan2(x, z));
  }

  /**
   * Turns "go that way" into a lean angle, then finds the front-wheel angle and
   * a limited lean torque that bring the bike there. To lean left the bike has
   * to be steered right first; that falls out of the equations below.
   */
  function balance(input: RiderInput, a: Attitude, contact: WheelContact, spinW: Vec3): Vec3 {
    const S = TUNING.steering;
    const B = TUNING.balance;
    const speed = dot(velocity, a.ahead);
    const v = Math.max(1.5, Math.abs(speed));
    // On the back wheel a thumb pulling the stick back rarely pulls it dead straight.
    const W = TUNING.wheelie;
    const up = front.grounded ? 0 : steady * smoothstep(W.upright[0], W.upright[1], frontUpTime);
    const hips = lerp(input.leanSide, meantSide(input), up);
    // With the wheels on the ground the body changes the grip in a turn, not the turn asked for.
    const steer = clamp(steerInput + S.fromLean * hips * (1 - steady * (front.grounded ? 1 : 0)), -1, 1);

    const { normal } = contact;
    const bank = Math.atan2(dot(normal, a.side), normal.y);
    const slide = speed > 1 ? headingError(a, 1) * smoothstep(1, 4, speed) : 0;
    // A learner is kept within the grip that is there, less what drive and brake use.
    const real = Math.min(front.grip, rear.grip) * TUNING.tyre.sideGrip * edge;
    const spent = clamp(Math.max(front.lengthUse, rear.lengthUse), 0, 0.85);
    // Slippery ground ahead: a rider sits the bike up before it gets there.
    const around = groundUnder(contact.point.y + 0.4); // OBSTACLES
    const ahead = around.surface(contact.point.x + velocity.x * S.seeSurface, contact.point.z + velocity.z * S.seeSurface);
    const next = front.spec.grip[ahead] * TUNING.tyre.overall * TUNING.tyre.sideGrip * edge;
    const coming = lerp(real, next * S.crossingCare, steady * smoothstep(0.02, 0.15, real - next));
    // Slow turns stay within the grip. Faster, full stick asks for more than there is:
    // about three quarters of it is the quickest clean corner, and the rest is a slide.
    const daring = (1 - guard) * (1 - up) * smoothstep(S.daring[0], S.daring[1], v);
    // A flick of the stick stays on this side of it; only holding it there goes over.
    held = Math.abs(steer) > S.insists[0] && steer * held >= 0 ? clamp(held + Math.sign(steer) * DT, -2, 2) : 0;
    const wait = mode('wait');
    const meant = smoothstep(S.held[0] * wait, S.held[1] * wait, Math.abs(held));
    const reach = lerp(lerp(S.gripShare, mode('overAsk'), guard), lerp(mode('overAsk') * lerp(Math.min(1, S.flick / Math.max(0.1, Math.abs(steer))), 1, meant), S.reaction.ask, reacted * mode('react')), daring);
    let asked = lerp(S.assumedGrip, reach * coming * Math.sqrt(1 - (spent * (1 - daring)) ** 2), steady);
    /** The stick held past that on purpose: nobody sits the bike up then. */
    const insists = daring * steady * smoothstep(S.insists[0], S.insists[1], Math.abs(steer)) * meant * (1 - reacted) * (1 - clamp(slideAsk, 0, 1)) * (1 - up);
    // Braking hard at the front, there is little left to turn with, and a light rear
    // would only swing round: the bike runs wide instead.
    const braking = smoothstep(0.3, 0.8, front.lengthUse) * smoothstep(0.1, 0.3, frontPressure);
    asked *= 1 - steady * safe * braking * S.brakeWide;
    /** The rear well out: what comes next is its snap back, which Pro does not soften. */
    const [out, far] = TUNING.tyre.highSide.angle;
    const stepped = smoothstep(out!, far!, Math.abs(slide));
    // With the rear stepped out and driving, only what its grip has left can hold
    // a lean. A rider feels that and sits the bike up to match.
    const loose = smoothstep(S.looseFrom, S.looseFrom * 2, Math.abs(slide));
    const left = real * holding(rear.state.loose, rear.feel) * Math.sqrt(1 - clamp(rear.lengthUse, 0, 0.95) ** 2);
    asked = lerp(asked, Math.min(asked, left), loose * (1 - insists) * mode('sitUp'));
    const grip = Math.atan(real);
    // A rider sees a berm run out and picks the bike up in time.
    const after = around.normal(contact.point.x + velocity.x * S.lookAhead, contact.point.z + velocity.z * S.lookAhead);
    const support = Math.min(bank * Math.sign(steer), Math.atan2(dot(after, a.side), after.y) * Math.sign(steer));
    const steepest = clamp(Math.atan(asked) + support, 0.05, S.maxLean);
    // The bike itself, leaned further under a rider hanging out, must stay off its bars and pegs.
    const room = lerp(S.maxLean, Math.min(S.maxLean, mode('lean') + Math.max(0, support) - Math.max(0, under)), steady);
    // One curve for all speeds: the bars set the tightest radius at walking pace, the
    // lean adds to it with the square of speed. Slow turns ask for less of the lean.
    const brisk = smoothstep(S.slowTurn[0], S.slowTurn[1], v);
    const most = felt * Math.tan(Math.min(steepest, room)) * lerp(S.slowLean, 1, brisk);
    const curvature = steer / (lerp(S.tightest[0], S.tightest[1], steady) * (1 - brisk) + (v * v) / most);
    const inTurn = Math.atan((v * v * curvature) / felt) * (1 - 0.8 * stoppie * steady);
    // One wheel cannot steer into a fall, so there the lean stays small.
    const wanted = lerp(inTurn, clamp(inTurn, -W.lean, W.lean), up);

    // Lean of the line from the contact patches to the centre of mass, + = left.
    const base = front.grounded && rear.grounded && front.contact && rear.contact
      ? scale(add(front.contact.point, rear.contact.point), 0.5) : contact.point;
    const arm = sub(position, base);
    const lean = Math.atan2(dot(arm, a.side), Math.max(0.2, arm.y));
    const leanRate = -dot(spinW, a.ahead);
    // Pushed down into the turn under a rider who stays over it, the bike lies on its side
    // knobs, and they bite; hung off to the inside it stands up on the middle of the tyre.
    // A bank already holds the tyre square, and there it pays to stay in line.
    const E = TUNING.tyre.edge;
    // The round of the tyre alone makes up a twentieth of the lean.
    const down = (Math.atan2(-a.left.y, a.up.y) - lean * 1.05) * Math.sign(lean);
    under += (down - under) * (1 - Math.exp(-E.rate * DT));
    const over = clamp(down / E.full, -1, 1);
    const outside = clamp(under / E.full, -1, 1);
    const flat = 1 - smoothstep(E.bank[0], E.bank[1], bank * Math.sign(lean));
    const turned = smoothstep(E.lean[0], E.lean[1], Math.abs(lean - bank)) * smoothstep(E.speed[0], E.speed[1], v);
    const berm = smoothstep(E.lean[0], E.lean[1], Math.abs(lean)) * smoothstep(E.speed[0], E.speed[1], v);
    const knobs = flat * turned * over * (over > 0 ? E.outside : E.inside) +
      (1 - flat) * berm * (over > 0 ? -over * E.bermOutside : Math.min(-over, 1 + over) * E.bermInside);
    // Going in, slowing down, a rider crouched over the front keeps both ends dug in; one
    // still sitting back floats. Coming out it is the load on the rear that counts.
    slowing += (clamp(-gaining / E.slowing, 0, 1) - slowing) * (1 - Math.exp(-E.rate * DT));
    const forward = clamp(rider.offset.z / TUNING.rider.reachForward, -1, 1);
    edge += ((1 + (mode('corner') - 1) * steady * (1 - stepped)) * (1 + knobs + turned * slowing * forward * E.entry) - edge) * (1 - Math.exp(-E.rate * DT));
    const swing = spec.comHeight + whole.z / (mass * spec.comHeight);
    // The faster the wheels spin, the more a bike resists being tipped over.
    const heavy = lerp(1, B.fastShare, smoothstep(B.heavyFrom[0], B.heavyFrom[1], v));
    // Thrown from one side to the other faster than this, the bike lifts itself off its tyres.
    const quickest = B.damping * Math.sqrt(heavy) * lerp(20, mode('tipRate'), steady) *
      // Bouncing back up from a landing there is little weight on them to stop the lean again.
      (1 - B.landingTip * steady * landed * (1 - smoothstep(B.landingTime[0], B.landingTime[1], groundTime)));
    const leanAccel = spec.stability * (clamp(B.stiffness * heavy * (wanted - lean), -quickest, quickest) - B.damping * Math.sqrt(heavy) * leanRate);

    // Sideways acceleration the tyres must give for that change of lean.
    const tilt = Math.max(0.3, Math.cos(lean));
    const needed = (felt * Math.sin(lean) - swing * leanAccel * B.steerShare) / tilt;
    const limit = felt * Math.tan(clamp(grip + Math.abs(bank), 0.1, 1.2));
    const rolling = smoothstep(2, 6, v);
    const asking = v * v * curvature;
    // Tipping in by steering the other way first is quick but points the bike the
    // wrong way for a moment. Only so much of it is used, less the slower it goes.
    // It ends well before the lean is reached, which is left to the balance above.
    const entering = steady * smoothstep(0, 0.1, Math.abs(wanted)) *
      (1 - smoothstep(0.35, 0.8, (lean / wanted) || 0));
    const least = asking * lerp(S.lead[0], S.lead[1], brisk);
    const settling = clamp(needed, -limit, limit);
    const eager = Math.sign(wanted) * Math.max(settling * Math.sign(wanted), least * Math.sign(wanted));
    const side = lerp(asking, lerp(settling, eager, entering), rolling);

    let target = 0;
    if (front.grounded && front.contact) {
      // A banked surface pushes the wheel sideways by itself; the tyre adds the rest.
      const n = front.contact.normal;
      const fromBank = felt * clamp(dot(n, a.side) / Math.max(0.3, n.y), -1.5, 1.5);
      // Rear sliding out: the front wheel keeps pointing where the bike is going.
      const T = TUNING.tyre;
      const share = clamp((side - fromBank) / (felt * real), -0.98, 0.98);
      // Leaned further than the tyre can hold and still asking, the bars go past its best
      // angle, and it pushes.
      const demand = Math.abs(felt * Math.tan(clamp(lean, -1.2, 1.2)) - fromBank) / (felt * real);
      const past = Math.min(S.push[1], Math.max(0, demand - 0.95) * S.push[0]) * insists * (1 - 0.6 * Math.max(0, outside));
      // The slip angle that gives this share of the grip, from the tyre's curve.
      const slip = (2 * real * (1 - Math.sqrt(1 - Math.abs(share)))) / (T.latStiffness * Math.min(front.feel.sharp, rear.feel.sharp)) * (1 + past);
      target = Math.atan((spec.wheelbase * side) / (v * v)) + rolling * Math.sign(share) * slip - clamp(slide, -S.counterSteer, S.counterSteer) -
        rolling * loose * S.slideDamping * (spinW.y - (felt * Math.tan(clamp(lean, -1.1, 1.1))) / v);
    }
    if (stoppie > 0)
      target = lerp(target, steerInput * TUNING.stoppie.bars - (speed > 1 ? headingError(a) : 0), stoppie * steady);
    // Sliding the rear on purpose, the front wheel points along the way the bike goes,
    // and a little to either side of that holds the slide at the angle the stick asks for.
    const Z = TUNING.drift;
    const sliding = drift * smoothstep(1, 3, Math.abs(speed));
    const outward = headingError(a, 1);
    const swingTo = Z.stiffness * (slideAim - outward) - Z.damping * (spinW.y - sideways / v);
    // Turning harder than it leans, the bike is about to be thrown over the outside: less bars.
    const thrown = Math.atan(sideways / felt) - lean;
    const spare = Math.sign(thrown) * Math.max(0, Math.abs(thrown) - Z.thrown);
    if (sliding > 0) target = lerp(target, clamp(swingTo * Z.bars, -Z.lead, Z.lead) - outward - spare * Z.save, sliding);
    target = clamp(target, -S.maxAngle, S.maxAngle);
    steerAngle += (target - steerAngle) * (1 - Math.exp(-S.quickness * DT));

    const turning = speed * spinW.y;
    // Direct help lets go in a slide, front or rear, and past the lean the grip can
    // hold, so that getting out of those stays the rider's business.
    const beyond = Math.abs(lean) - grip - Math.abs(bank);
    const settled = 1 - (1 - help) * Math.max(
      front.locked, smoothstep(B.slideFade[0], B.slideFade[1], Math.abs(slide)), smoothstep(B.leanFade[0], B.leanFade[1], beyond));
    // Coming down hard with some lean on, the ground hits back with many times the
    // bike's weight. A rider lands braced for that, unless the bike is far over or crossed.
    const brace = B.landing * steady * mode('brace') * landed * (1 - smoothstep(B.landingTime[0], B.landingTime[1], groundTime)) *
      (1 - smoothstep(B.landingLean[0], B.landingLean[1], Math.max(Math.abs(lean), Math.abs(slide))));
    const push = mass * spec.comHeight *
      (swing * leanAccel - felt * Math.sin(lean) + turning * Math.cos(lean));
    // Help is for staying up. Leaning in is left to counter-steering: pushed over
    // faster than the tyres can turn it, the bike would only slide out.
    const strength = push * wanted > 0 && push * lean > 0 ? lerp(B.leanInTorque[0], lerp(B.leanInTorque[1], B.leanInTorque[2], brisk), entering) : mix(B.rollTorque);
    // Leaning further than asked, or the wrong way, a practised rider heaves the bike
    // back up. With the front wheel locked there is nothing to push against.
    const tooFar = push * lean < 0 ? smoothstep(2 * DEG, 10 * DEG, (lean - wanted) * Math.sign(lean)) : 0;
    const R = TUNING.modes.readable;
    const readable = steady * (1 - safe) * (1 - stepped) * (1 - smoothstep(R.speed[0]!, R.speed[1]!, v));
    const heave = steady * lerp(1, lerp(mode('heave'), R.heave, readable), smoothstep(0.85, 1, Math.max(front.gripUsed, rear.gripUsed))) * (1 - insists) * brakeCare * (1 - front.locked) * tooFar * B.pickUp *
      (1 - smoothstep(B.pickUpRate[0], B.pickUpRate[1], -leanRate * Math.sign(lean)));
    const cap = spec.stability * (Math.max(strength * settled, heave, up * W.balance) + B.footTorque * (1 - smoothstep(1, 4, Math.abs(speed))) + brace);
    const yawCap = mix(B.yawTorque) * settled + brace * B.landingYaw + steady * safe * braking * B.brakingYaw + up * W.balanceYaw;
    const yaw = clamp(whole.y * B.yawGain * (1 + steady * braking + 3 * up) * (speed * curvature - spinW.y), -yawCap, yawCap);
    // Past what the tyres hold it goes down slowly at first: a leg out and a shove on the
    // bars win the time to do something about it, but do not save it.
    const bracing = 1 + outside * (outside > 0 ? 2 : 0.9);
    const dropping = leanRate * lean > 0 && front.grounded && rear.grounded ? steady * lerp(mode('slowFall'), R.slowFall, readable) * smoothstep(0, B.dropFrom, beyond) * bracing : 0;
    const roll = clamp(push, -cap, cap) - dropping * clamp(whole.z * B.dropGain * leanRate, -B.dropTorque * bracing, B.dropTorque * bracing);
    // A rear that bites again whips back in line. The rider lets it, but not past it.
    const whip = Math.sign(spinW.y) * Math.max(0, Math.abs(spinW.y) - Z.whip) *
      steady * mode('snap') * Math.max(0, 1 - sliding - stoppie) * smoothstep(5, 10, v);
    const steadied = clamp(whole.y * whip * Z.whipGain, -Z.yawTorque, Z.yawTorque);
    if (sliding > 0.01 && stoppie * steady < 0.01) {
      // The bike leans to match the turn it really makes, and the rider holds it there.
      const furthest = Math.min(Z.most, grip * Z.within);
      const lying = clamp(Math.atan(sideways / felt) + steerInput * Z.lean,
        -furthest * clamp(Z.free - 2 * steerInput, 0, 1), furthest * clamp(Z.free + 2 * steerInput, 0, 1));
      const hold = mass * spec.comHeight * (swing * spec.stability * (B.stiffness * (lying - lean) - B.damping * leanRate) -
        felt * Math.sin(lean) + sideways * Math.cos(lean));
      return add(
        scale(a.ahead, -lerp(roll, clamp(hold, -Z.rollTorque, Z.rollTorque), sliding)),
        scale(contact.normal, lerp(yaw - steadied, clamp(whole.y * swingTo, -Z.yawTorque, Z.yawTorque), sliding)));
    }
    if (stoppie * steady < 0.01) return add(scale(a.ahead, -roll), scale(contact.normal, yaw - steadied));
    // On the front wheel alone nothing trails behind to keep the bike in line, so
    // hips and arms do: straight along the way it goes, a little off it for the stick.
    const P = TUNING.stoppie;
    const share = stoppie * steady;
    const line = whole.y * (P.lineStiffness * (steerInput * P.steer - headingError(a)) - P.lineDamping * spinW.y);
    return add(
      scale(a.ahead, -lerp(roll, clamp(push, -P.rollTorque, P.rollTorque), share)),
      scale(contact.normal, lerp(yaw, clamp(line, -P.yawTorque, P.yawTorque), share)));
  }

  /**
   * Wheelie angle that throttle and body ask for. More gas or more weight back is
   * higher, so small changes hold it; everything back and flat out is past saving.
   */
  function wheelieAngle(input: RiderInput): number {
    const W = TUNING.wheelie;
    const lean = input.leanForward;
    const asked = input.throttle * mix(W.fromThrottle) +
      (lean < 0 ? -lean * mix(W.fromBack) : -lean * W.fromForward) - input.rearBrake * 2;
    const { ask, angle } = W;
    let at = 0;
    for (let i = 1; i < ask.length; i++)
      at += (angle[i]! - angle[i - 1]!) * clamp((asked - ask[i - 1]!) / (ask[i]! - ask[i - 1]!), 0, 1);
    return at * smoothstep(0.02, 0.15, input.throttle) - Math.max(0, lean) * W.forwardDrop;
  }
  /** Body to the side less what is only a slip of a thumb held mostly fore and aft. */
  function meantSide(input: RiderInput): number {
    const { deadZone, diagonal } = TUNING.air.whip;
    const far = Math.abs(input.leanSide);
    return input.leanSide * smoothstep(deadZone[0], deadZone[1], far) *
      smoothstep(diagonal[0], diagonal[1], far / Math.max(far, Math.abs(input.leanForward), 0.01));
  }

  /**
   * Bumps kick the rear up, which without a brake on nobody asked for: the assist
   * works against going over the front, N·m nose-up. `nose` is from the ground.
   */
  function catchNose(input: RiderInput, nose: number, share: number): number {
    const Q = TUNING.kick;
    const idle = (1 - smoothstep(0.05, 0.3, input.frontBrake)) * (1 - smoothstep(-0.4, 0.5, input.leanForward));
    return steady * mode('endo') * share * idle * clamp(whole.x * (Q.stiffness * (-Q.from - nose) + Q.damping * spin.x), 0, Q.torque);
  }

  /** Fastest the front may come up unhindered, rad/s. */
  const wheelieRate = (nose: number) =>
    lerp(lerp(TUNING.wheelie.rate[0], TUNING.wheelie.rate[1], smoothstep(10 * DEG, 45 * DEG, nose)),
      TUNING.wheelie.rate[2], smoothstep(42 * DEG, 54 * DEG, nose));

  /** Nose-down angle from the ground at which assist holds a stoppie, negative. */
  function pitchHoldAngle(input: RiderInput): number {
    const P = TUNING.pitchHold;
    return -lerp(P.stoppieIdle, P.stoppieForward, Math.max(0, input.leanForward));
  }

  /**
   * How far to lift the rear on the front brake, rad: more brake and body forward
   * for more, body back for less. Leaned over it stays down, since a lifted rear
   * cannot hold the bike in line; and it is let down as the bike comes to a stop.
   */
  function stoppieAngle(input: RiderInput, a: Attitude): number {
    const P = TUNING.stoppie;
    const { leanForward: body } = input;
    const full = body < 0 ? lerp(P.angle[1], P.angle[0], -body) : lerp(P.angle[1], P.angle[2], body);
    const asked = smoothstep(P.brake[0], P.brake[1], input.frontBrake) *
      smoothstep(P.stop[0], P.stop[1], Math.hypot(velocity.x, velocity.z));
    // Everything forward for too long, and it creeps on over the balance point.
    const greedy = Math.max(0, stoppieTime - P.patience) * P.creep;
    return lerp(P.leaned, full + greedy, uprightness(a)) * asked;
  }
  /** 1 upright, 0 leaned over or turning far enough that the rear wheel is needed on the ground. */
  const uprightness = (a: Attitude) =>
    (1 - smoothstep(TUNING.stoppie.upright[0], TUNING.stoppie.upright[1], Math.abs(Math.asin(clamp(a.left.y, -1, 1))))) *
    (1 - smoothstep(0.35, 0.8, Math.abs(steerInput)));

  /** Nose-up angle from the ground, right through the vertical, rad. */
  const noseAngle = (a: Attitude, normal: Vec3) => Math.atan2(dot(a.forward, normal), dot(a.up, normal));
  function slopeError(a: Attitude): number {
    const w = rear.grounded ? rear : front;
    return w.contact ? noseAngle(a, w.contact.normal) : 0;
  }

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
      if (t.part === 'rider' || t.part === 'bars') crash(t.part);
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
      w.load = w.slip = w.slipAngle = w.gripUsed = w.locked = w.state.loose = 0;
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
    const input = cleanInput(raw);
    const events: SimEvent[] = [];
    if (respawned) events.push({ type: 'respawn' });
    respawned = false;
    const startedCrashed = crashed;
    const crash = (why: CrashReason) => {
      if (crashed) return;
      crashed = true;
      crashReason = knocked > 0 ? 'hit by another rider' : obstacles?.blame() ?? why; // OBSTACLES
      rider.goLimp();
      events.push({ type: 'crash' });
    };

    if (knocked > 0) knocked -= DT;
    if (push) {
      const change = vec(push[0] * UNIT, push[1] * UNIT, push[2] * UNIT);
      bikeVelocity = add(bikeVelocity, change);
      rider.velocity = add(rider.velocity, change);
      velocity = add(velocity, change);
      spin = add(spin, vec(push[3] * UNIT, push[4] * UNIT, push[5] * UNIT));
      if (push[6] > 0) knocked = 0.8;
      if (push[6] === 2) crash('hit by another rider');
    }

    const wasAirborne = !front.grounded && !rear.grounded;
    const a = attitude();
    const spinW = worldSpin();
    steerInput += (input.steer - steerInput) * (1 - Math.exp(-TUNING.steering.inputRate * mode('inputRate') * DT));

    // --- Controls -----------------------------------------------------------
    let throttle = crashed ? 0 : input.throttle;
    let frontBrake = crashed ? 0 : input.frontBrake * mode('brake');
    let rearBrake = crashed ? 0.3 : input.rearBrake * mode('brake');
    // A front held up is set down with the wheel still turning, and squeezed from there.
    frontPressure = Math.min(frontBrake, frontPressure + TUNING.frontBrakeBuild * DT,
      !front.grounded && rear.grounded && !wasAirborne ? lerp(1, TUNING.wheelie.brake, steady) : 1);
    frontBrake = frontPressure;
    const Q = TUNING.steering.reaction;
    const braked = Math.max(input.frontBrake, input.rearBrake);
    const slipping = smoothstep(0.97, 1, Math.max(front.gripUsed, rear.gripUsed));
    // How far each end is out, 0 to 1.
    const pushes = smoothstep(Q.out[0], Q.out[1], Math.abs(front.slipAngle));
    const steps = smoothstep(Q.out[0], Q.out[1], Math.abs(rear.slipAngle));
    const more = input.throttle - wasGas;
    const moved = input.leanForward - wasBody;
    const right = Math.max(-more, more * pushes) * Q.gas + Math.max(moved * pushes, -moved * steps) * Q.body + (wasBrake - braked) * Q.brake;
    reacted = Math.max(reacted - DT / Q.lasts, slipping * steady * smoothstep(0.6, 1.2, right));
    const forget = 1 - Math.exp(-DT / Q.memory);
    wasGas += more * forget;
    wasBody += moved * forget;
    wasBrake += (braked - wasBrake) * forget;
    // Slow and on full gas, the rider means to light up the rear: the help that keeps
    // the tyre hooked up lets go, and comes back with speed.
    const U = TUNING.burnout;
    // A tyre that has let go takes less gas to keep going than it took to break loose.
    const kept = rear.state.loose * smoothstep(0.03, 0.12, rear.slip) * smoothstep(U.keep[0], U.keep[1], input.throttle);
    const flatOut = (from: readonly [number, number], before: number) =>
      Math.max(smoothstep(from[0], from[1], input.throttle), Math.min(kept, before));
    // The weight on the rear decides how much gas it takes to light it up.
    const gas = input.throttle ** lerp(1, clamp(rear.bite ** U.weight, 0.4, 2.5), steady);
    lighting = Math.max(smoothstep(U.throttle[0], U.throttle[1], gas), Math.min(kept, lighting));
    pushing = flatOut(TUNING.drift.throttle, pushing);
    const burnout = steady * (1 - smoothstep(U.speed[0], U.speed[1], Math.hypot(velocity.x, velocity.z))) *
      lighting;
    // Once lit up, the rider stays careful with the slide until it has had time to settle.
    lit = Math.max(burnout, lit - DT / U.settle);
    const care = smoothstep(0, 0.2, lit);
    // Rear slides on purpose: floored with the stick right over, or on a locked rear brake.
    const Z = TUNING.drift;
    const pace = Math.hypot(velocity.x, velocity.z);
    rearPressure = Math.max(rearBrake, rearPressure - DT / lerp(0.02, Z.letGo, steady * smoothstep(5 * DEG, 15 * DEG, Math.abs(lastSlide))));
    rearBrake = rearPressure;
    const floored = steady * pushing *
      smoothstep(Z.steer[0], Z.steer[1], Math.abs(steerInput)) * (1 - smoothstep(Z.speed[0], Z.speed[1], pace));
    const locked = steady * smoothstep(0.3, 0.8, -rear.slip) * smoothstep(0.1, 0.4, rearPressure);
    const asks = Math.max(floored, locked);
    // The moment the rear catches again there is no slide left to hold.
    const ending = lerp(Z.caught, Z.end, smoothstep(0.2, 0.6, rear.state.loose));
    slideAsk += (asks - slideAsk) * (1 - Math.exp(-(asks > slideAsk ? Z.start : ending) * DT));
    const aim = steerInput * Z.angle * slideAsk *
      (1 - (rearPressure > 0.1 ? 0 : 0.6 * smoothstep(Z.shallow[0], Z.shallow[1], pace)));
    slideAim += clamp(aim - slideAim, -Z.swing * DT, Z.swing * DT);
    // Once sliding, the rider keeps riding it as a slide until it has straightened out.
    const drifting = front.grounded && rear.grounded && !crashed
      ? Math.max(asks, Math.min(1, drift * 2) * smoothstep(Z.over[0], Z.over[1], Math.abs(lastSlide)) * smoothstep(0.2, 0.6, rear.state.loose)) *
        (1 - smoothstep(0.15, 0.5, frontPressure)) : 0;
    drift += (drifting - drift) * (1 - Math.exp(-(drifting > drift ? Z.start : ending) * DT));
    /** Help that keeps the rear hooked up lets go for either kind of slide on the gas. */
    const loosened = Math.max(burnout, floored);
    const turned = (lastVelocity.z * velocity.x - lastVelocity.x * velocity.z) / Math.max(1, pace) / DT;
    sideways += (clamp(turned, -15, 15) - sideways) * (1 - Math.exp(-Z.feel * DT));
    gaining = (pace - Math.hypot(lastVelocity.x, lastVelocity.z)) / DT;
    lastVelocity = velocity;
    // On slippery ground at any speed.
    const slippery = steady * (1 - smoothstep(U.slippery[0], U.slippery[1], rear.grip));
    // Turning, a rider also drags the front brake so that the rear is driven round the
    // front, but never holds it so hard that the bike cannot pivot.
    const pivot = burnout * smoothstep(0.2, 0.9, Math.abs(steerInput));
    frontBrake = lerp(frontBrake, clamp(frontBrake, U.drag, U.hold), pivot);
    const K = TUNING.brakeHelp;
    const over = smoothstep(K.lean[0], K.lean[1], Math.abs(Math.asin(clamp(a.left.y, -1, 1)))) * smoothstep(0.5, 0.9, frontBrake);
    const light = TUNING.stoppie.light;
    const rearLight = front.grounded && !crashed ? 1 - smoothstep(light[0], light[1], rear.load / (mass * rear.share * G)) : 0;
    // Starts with the brake, and lasts until the rear is back down.
    const doing = rearLight * Math.max(smoothstep(0.1, 0.3, frontBrake), stoppie);
    stoppie += (doing - stoppie) * (1 - Math.exp(-(doing > stoppie ? 20 : 5) * DT));
    stoppieTime = !rear.grounded && stoppie > 0.5 && frontBrake > 0.95 && input.leanForward > 0.95 ? stoppieTime + DT : 0;
    brakeCare = clamp(brakeCare + (over > 0.5 ? -DT / K.warning : 4 * DT), 0, 1);
    if (!crashed && rear.grounded && length(velocity) > 1) {
      const [from, to] = TUNING.slideEase;
      const slide = headingError(a, 1);
      const out = Math.abs(slide);
      slideRate += (clamp(wrapAngle(slide - lastSlide) / DT, -6, 6) - slideRate) * (1 - Math.exp(-20 * DT));
      lastSlide = slide;
      // Where it will be in a moment, so that a fast swing is met early.
      const soon = out + Math.max(0, Math.sign(slide) * slideRate) * U.foresee * smoothstep(1.5, 3, length(velocity));
      const ease = 1 - help * (1 - loosened) * smoothstep(from, to, out);
      // In a burnout the rear may come round further before the rider backs off.
      throttle *= Math.min(ease, 1 - mode('ease') * Math.max(care, slippery, smoothstep(0, 0.3, drift)) * U.ease * smoothstep(U.slide[0], U.slide[1], soon + U.sooner * smoothstep(U.fast[0], U.fast[1], pace)));
      rearBrake *= ease;
    }
    const H = TUNING.leanHelp;
    const leaning = help * Math.max(
      smoothstep(H.lean[0], H.lean[1], Math.abs(Math.asin(clamp(a.left.y, -1, 1)))),
      smoothstep(0.1, 0.5, Math.abs(input.steer)));
    if (!crashed) throttle *= 1 - care * smoothstep(U.spin[0], U.spin[1], rear.state.omega * rear.spec.radius);
    if (!crashed && leaning > 0 && !wasAirborne) {
      const speed = Math.max(4, dot(velocity, a.forward));
      const wheelspin = (rear.state.omega * rear.spec.radius) / speed - 1;
      throttle *= 1 - leaning * (1 - loosened) * H.throttleCut * smoothstep(H.wheelspin[0], H.wheelspin[1], wheelspin);
      const planted = rear.load / (mass * rear.share * G);
      frontBrake *= (1 - leaning * H.brakeCut) * (1 - leaning * (1 - smoothstep(0, H.rearLoad, planted)));
    }
    // Getting going. On part throttle the rider keeps the rear from digging in; held wide
    // open it spins, and if that gets the bike nowhere, feet and body shove it along.
    const L = TUNING.getaway;
    const straight = steady * (1 - smoothstep(L.brake[0], L.brake[1], Math.max(frontPressure, rearPressure)));
    const along = dot(velocity, a.forward);
    const feathered = crashed || !rear.grounded ? 0 : straight * mode('ease') * (1 - smoothstep(L.open[0], L.open[1], gas)) *
      (1 - smoothstep(L.steer[0], L.steer[1], Math.abs(steerInput))) * (1 - smoothstep(L.until[0], L.until[1], pace)) *
      smoothstep(lerp(L.spin[0], L.loose[0], rear.state.loose), lerp(L.spin[1], L.loose[1], rear.state.loose), rear.state.omega * rear.spec.radius - along);
    throttle *= 1 - feathered;
    const struggling = !crashed && rear.grounded && along < L.speed ? straight * smoothstep(L.open[0], L.open[1], input.throttle) : 0;
    stuck = struggling > 0 ? Math.min(L.after[1], stuck + DT) : Math.max(0, stuck - 2 * DT);
    const shove = straight * smoothstep(L.after[0], L.after[1], stuck) * smoothstep(L.open[0], L.open[1], input.throttle) *
      (rear.grounded && !crashed ? clamp((L.speed - along) * L.gain, 0, L.force) : 0);
    /** How far a front that comes up too fast or too far makes the rider back off. */
    let cut = 0;
    if (!crashed && front.grounded !== rear.grounded) {
      const P = TUNING.pitchHold;
      if (rear.grounded) {
        const nose = slopeError(a);
        const W = TUNING.wheelie;
        // On the gas the wanted angle sinks only slowly, which leaves time to react.
        // Shut the throttle or touch the rear brake and it goes at once.
        const target = wheelieAngle(input);
        const slow = input.throttle > 0.08 && input.rearBrake < 0.1;
        wheelieAim = slow ? Math.max(target, Math.min(wheelieAim, nose + 5 * DEG) - W.sink * DT) : target;
        const over = smoothstep(-W.easeBand / 2, W.easeBand, nose - spin.x * 0.25 - wheelieAim);
        const fast = smoothstep(0, 0.6, -spin.x - wheelieRate(nose));
        cut = steady * mode('loopOut') * smoothstep(0.05, 0.2, frontUpTime) * Math.max(over, fast);
        throttle *= 1 - cut;
      }
      else frontBrake *= 1 - help * (1 - steady) *
        smoothstep(-P.easeBand / 2, P.easeBand, pitchHoldAngle(input) + spin.x * 0.2 - slopeError(a));
    }
    let clutch = crashed ? 1 : input.clutch;
    if (spec.powertrain.kind === 'gas' && assist > 0) {
      const { idleRpm, stallRpm } = spec.powertrain;
      const slip = 1 - smoothstep(stallRpm, idleRpm * TUNING.autoClutch, powertrain.state.rpm);
      // Shut the throttle and a heavy crank still drives on; so the clutch goes in too,
      // and at once when the rear is spinning loose, until the crank has slowed.
      const shut = steady * (1 - smoothstep(0.02, 0.12, input.throttle));
      const { clutch: out } = TUNING.burnout;
      const spun = rear.grounded ? smoothstep(0.3, 0.7, rear.state.loose) * smoothstep(0.05, 0.2, rear.slip) : 0;
      freed = shut * Math.max(spun * (out[0] + out[1]), freed - DT);
      clutch = Math.max(clutch, slip, smoothstep(0.6, 1, cut), feathered * smoothstep(0.02, 0.1, input.throttle), Math.min(1, freed / out[1]));
    }
    let driveTorque = powertrain.step({
      dt: DT, throttle, clutch,
      shiftUp: input.shiftUp && !crashed, shiftDown: input.shiftDown && !crashed,
      wheelSpeed: rear.state.omega - spin.x,
    });
    if (!crashed && rear.grounded) {
      // Full gas unloads the front, and a front with no weight on it cannot turn the
      // bike. Asked to turn, a rider slips the clutch enough to keep it biting.
      // Weight forward does the same, and leaves the power to slide the rear.
      const D = TUNING.turnDrive;
      const bite = Math.min(1, rear.grip);
      // The gas is eased to what is easily held, except to lift the front or light up the rear on purpose.
      const straight = lerp(mode('push') + Math.max(0, a.forward.y), D[0], Math.max(loosened, smoothstep(0.1, 0.4, -input.leanForward)));
      const most = lerp(straight, D[1] * bite, steady * mode('drive') * smoothstep(0.1, 0.9, Math.abs(steerInput)) *
        (1 - smoothstep(0.2, 0.6, input.leanForward)) * (1 - loosened));
      driveTorque = Math.min(driveTorque, most * mass * G * rear.spec.radius);
    }
    if (driveTorque < 0) {
      // Like a slipper clutch: engine braking may not drag the rear into a slide.
      const drag = 1 - (rear.state.omega * rear.spec.radius) / Math.max(4, dot(velocity, a.forward));
      driveTorque *= 1 - Math.max(help, steady * mode('ease')) * smoothstep(TUNING.slipperClutch[0], TUNING.slipperClutch[1], drag);
    }

    // --- Wheels -------------------------------------------------------------
    /** On the bike alone; drag and weight are shared out by mass. */
    const pull = addScaled(vec(0, -G, 0), velocity, (-TUNING.airDrag * length(velocity)) / mass);
    let force = addScaled(scale(pull, spec.mass), a.forward, shove * mass * G);
    let torque = ZERO;

    // Weight on one wheel is weight off the other, and on dirt the heavy one digs in and
    // the light one skates: more than the load alone would say.
    const onBoth = front.load + rear.load;
    for (const w of wheels) {
      const E = TUNING.tyre.weight;
      const now = onBoth > 0.1 * mass * G ? clamp((w.load / onBoth / w.share) ** E.power, E.range[0], E.range[1]) : 1;
      w.bite += (now - w.bite) * (1 - Math.exp(-E.rate * DT));
    }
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
      let brake = (isFront ? frontBrake : rearBrake) * w.spec.brakeTorque;
      const frameOmega = dot(spinW, axle);
      w.grounded = touching || (!contact.sprung && contact.depth > 0);

      if (!touching) {
        const out = stepTyre(w.state, {
          dt: DT, load: 0, restLoad: 1, dug: 0, grip: 0, edge: 1, surface: w.feel, radius: w.spec.radius, inertia: w.spec.inertia,
          velLong: 0, velLat: 0, driveTorque: wheelTorque, brakeTorque: brake, frameOmega,
        });
        w.load = w.slip = w.slipAngle = w.gripUsed = w.locked = 0;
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
      const grip = w.grip * w.bite;
      const align = dot(normal, give);

      let axial = Math.max(0, springForce(w.suspension, w.compression) + damperForce(w.suspension, w.compression, rate));
      if (!isFront) axial = Math.max(0, axial + (TUNING.suspension.antiSquat * wheelTorque) / w.spec.radius);
      if (isFront) {
        // Leave room in the friction circle for the grip the turn is using.
        const spare = Math.sqrt(Math.max(0.05, 1 - Math.min(1, w.sideUse) ** 2));
        // Soft ground already holds the wheel back, and that comes out of the same grip.
        const drag = surface.rolling * (1 + surface.sink * Math.max(0, w.load / (mass * w.share * G) - 1));
        const limit = Math.max(0, TUNING.frontBrakeGrip * grip * holding(w.state.loose, surface) * spare - drag) * w.load * w.spec.radius;
        // And no harder than keeps the rear at the stoppie angle asked for: the force
        // that balances the bike on its front wheel, more to lift it, less to lower it.
        const P = TUNING.stoppie;
        const reach = dot(sub(point, position), along);
        const height = Math.max(0.3, dot(sub(position, point), normal));
        const lifted = -noseAngle(a, normal);
        const turnUp = clamp(P.stiffness * (stoppieAngle(input, a) - lifted), -P.fall, P.rise) - spin.x;
        const pressed = P.press * stoppie * (1 - Math.abs(input.leanForward));
        const tip = Math.min(
          Math.max(0, mass * G * reach + pressed + whole.x * P.damping * turnUp),
          mass * G * reach * lerp(P.leanedForce, 10, uprightness(a))) / height * w.spec.radius *
          // Braking at the front swings a bike that is out of line further round, so ease off.
          (1 - P.crossedCut * smoothstep(P.crossed[0], P.crossed[1], Math.abs(headingError(a))));
        brake = lerp(brake, Math.min(brake, limit, tip), Math.max(help, steady * brakeCare) * Math.max(mode('brakeFeel'), safe * (1 - smoothstep(12 * DEG, 30 * DEG, Math.abs(Math.asin(clamp(a.left.y, -1, 1)))))) * (1 - burnout));
      }

      const axleVel = add(addScaled(bikeVelocity, give, rate), cross(spinW, sub(hub, bikePosition)));
      const carried = addScaled(spinW, axle, -frameOmega);
      const patchVel = add(axleVel, cross(carried, sub(point, centre)));
      // The part of tyre force that acts along the fork also loads the spring, so
      // load and grip depend on each other. Last tick's share gives a first
      // answer; scaling both by the new share keeps force within the grip.
      const load = axial / Math.max(MIN_SHARE, align + w.forkShare);
      const velLong = dot(axleVel, along);
      const velLat = dot(patchVel, across);
      const tyre = stepTyre(w.state, {
        dt: DT, load, restLoad: mass * w.share * G, dug: TUNING.air.crooked.drag * slapped, grip: grip * (1 - TUNING.air.crooked.skate * slapped), edge: edge * TUNING.tyre.ends[isFront ? 0 : 1], surface, radius: w.spec.radius, inertia: w.spec.inertia,
        velLong, velLat,
        driveTorque: wheelTorque, brakeTorque: brake, frameOmega,
      });
      // Ground is never quite even, so a locked front wheel wanders and tucks.
      const locked = isFront ? smoothstep(0.5, 0.95, -w.slip) * smoothstep(1, 4, Math.abs(velLong)) : 0;
      w.locked += (locked - w.locked) * (1 - Math.exp(-TUNING.tyre.lockRate * DT));
      const wander = w.locked * TUNING.tyre.lockWander * load * Math.sin(2 * point.x + 1.3 * point.z);
      const pushed = add(scale(along, tyre.long), scale(across, tyre.lat + wander));
      w.forkShare = load > 1 ? dot(pushed, give) / load : 0;
      w.load = Math.min(60_000, axial / Math.max(MIN_SHARE, align + w.forkShare));
      const grab = scale(pushed, load > 1 ? w.load / load : 0);
      const total = addScaled(grab, normal, w.load);
      force = add(force, total);
      w.sideUse = Math.abs(tyre.lat) / Math.max(1, grip * TUNING.tyre.sideGrip * edge * TUNING.tyre.ends[isFront ? 0 : 1] * w.load);
      w.lengthUse += (Math.abs(tyre.long) / Math.max(1, grip * w.load) - w.lengthUse) * 10 * DT;
      const road = Math.max(1, Math.abs(velLong));
      w.slip = (w.state.omega * w.spec.radius - velLong) / road;
      w.slipAngle = -Math.atan2(velLat, road);
      w.gripUsed = tyre.used;
      const twist = cross(add(sub(hub, bikePosition), sub(point, centre)), total);
      const aboutAxle = dot(cross(sub(point, centre), total), axle);
      torque = add(torque, addScaled(twist, axle, -aboutAxle - tyre.torque));
    }

    // A tyre that bites while still going sideways stops the wheels, not the bike: it is
    // thrown up and over to the far side, the harder the faster it was sliding.
    const throwing = TUNING.tyre.highSide;
    const across = velocity.x * a.side.x + velocity.z * a.side.z;
    const biting = rear.grounded && !wasAirborne ? Math.max(0, wasLoose - rear.state.loose) : 0;
    const threw = Math.sign(across) * Math.max(0, Math.abs(across) - throwing.from) * biting *
      smoothstep(throwing.angle[0], throwing.angle[1], Math.abs(headingError(a, 1))) * Math.min(1.5, rear.load / (mass * rear.share * G));
    if (threw !== 0) torque = addScaled(torque, a.ahead, (-throwing.gain * mode('thrown') * (whole.z + mass * spec.comHeight ** 2) * threw) / DT);
    wasLoose = rear.state.loose;

    const airborne = !front.grounded && !rear.grounded;
    const weight = airborne ? G : clamp((force.y + spec.mass * G) / mass, G / 2, 2.5 * G);
    felt += (weight - felt) * (1 - Math.exp(-TUNING.steering.feltRate * DT));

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
        const most = steady * mode('brace') * slammed * K.torque;
        const fast = Math.max(0, spin.x - K.rate);
        torque = addScaled(torque, a.left, -clamp(whole.x * K.gain * fast, 0, most));
      }
      if (airborne) {
        torque = add(torque, rotate(orientation, airTorque(input, a)));
        // On bumps the rear hops, and each hop on the gas would raise the front further.
        const W = TUNING.wheelie;
        const nose = a.pitch - landingPitch;
        const hop = steady * (1 - smoothstep(W.hop[0], W.hop[1], airTime + landingIn)) * smoothstep(W.from[0], W.from[1], nose);
        if (hop > 0) {
          const hold = clamp(whole.x * (W.stiffness * (Math.max(wheelieAim, wheelieAngle(input)) - nose) + W.damping * spin.x), -W.torque, 0);
          torque = addScaled(torque, a.left, -hop * hold);
        }
        torque = addScaled(torque, a.left, -catchNose(input, nose, 1 - smoothstep(W.hop[0], W.hop[1], airTime + landingIn)));
        const travel = a.up.y > 0.35 && Math.hypot(velocity.x, velocity.z) > 2 ? clamp(-headingError(a), -0.5, 0.5) : 0;
        steerAngle += (travel - steerAngle) * (1 - Math.exp(-10 * DT));
      } else {
        const footing = (rear.grounded ? rear : front).contact!;
        torque = add(torque, balance(input, a, footing, spinW));
        const { gain, torque: limit } = TUNING.pitchCalm;
        torque = addScaled(torque, a.left, clamp(-whole.x * gain * spin.x, -mix(limit), mix(limit)));
        // Weight over the bars keeps the front planted and lets the rear spin; hanging back does not.
        if (rear.grounded) torque = addScaled(torque, a.left, Math.max(burnout * U.press, floored * lerp(U.press, Z.press, smoothstep(2, 8, pace))) * clamp(1 + input.leanForward, 0, 1.3));
        // Turning on the spot, a foot down helps the rear start coming round.
        if (rear.grounded && front.grounded) {
          const short = steerInput * U.turn - spinW.y;
          const foot = pivot * Math.max(0, short * Math.sign(steerInput)) * whole.y * U.turnGain * (1 - smoothstep(1.5, 4, length(velocity)));
          torque = addScaled(torque, footing.normal, Math.sign(steerInput) * Math.min(U.foot, foot));
        }
        if (rear.grounded && !front.grounded) {
          const W = TUNING.wheelie;
          const nose = slopeError(a);
          const rate = -spin.x;
          // Jumps and bumps lift the front for a moment too; those are left alone.
          // Weight back holds the front up; just rolling along on the gas lets it down.
          const real = steady * smoothstep(W.after[0], W.after[1], frontUpTime) * smoothstep(W.from[0], W.from[1], nose);
          const up = input.throttle > 0.05 ? W.lift * smoothstep(0, 0.3, -input.leanForward) : 0;
          const hold = clamp(whole.x * (W.stiffness * (wheelieAim - nose) - W.damping * rate), -W.torque, up);
          const slow = whole.x * W.rateGain * Math.max(0, rate - wheelieRate(nose));
          torque = addScaled(torque, a.left, -real * clamp(hold - slow, -W.torque, up));
          // Shutting the throttle sets the front down; it does not slam it.
          const drop = whole.x * W.rateGain * Math.max(0, spin.x - W.setDown * lerp(1, lerp(W.gentle, 1, smoothstep(0, 25 * DEG, nose)), steady));
          torque = addScaled(torque, a.left, -steady * Math.min(W.catch, drop) * smoothstep(-5 * DEG, 5 * DEG, nose) *
            (1 - Math.max(0, input.leanForward)));
        } else if (front.grounded && stoppie * steady > 0.02 && frontBrake > 0.1) {
          torque = addScaled(torque, a.left, -steady * stoppie * TUNING.stoppie.press * (1 - Math.abs(input.leanForward)));
        }
        if (front.grounded && !rear.grounded) torque = addScaled(torque, a.left, -catchNose(input, slopeError(a), 1 - stoppie));
        if (front.grounded && !rear.grounded && oneWheelTime > 0.05) {
          const P = TUNING.pitchHold;
          const cap = mix(P.torque);
          const error = slopeError(a) - pitchHoldAngle(input);
          // Only holds back a loop-out; it never lifts a wheel for the player.
          const lifting = -error;
          const wants = Math.abs(input.leanForward) > 0.3 && input.frontBrake > 0.05;
          if (stoppie * steady > 0.1) {
            // Arms and legs help the brake, past the balance point too, and let the rear down gently.
            const Q = TUNING.stoppie;
            const greedy = stoppieTime > Q.patience ? 0.4 : 1;
            const turnUp = clamp(Q.stiffness * (stoppieAngle(input, a) + slopeError(a)), -Q.fall, Q.rise) - spin.x;
            const most = steady * mode('endo') * stoppie * Q.torque * greedy;
            torque = addScaled(torque, a.left, clamp(whole.x * Q.damping * turnUp, -most, most));
          } else if (lifting > 0 || wants) {
            const push = clamp(whole.x * (P.stiffness * error - P.damping * spin.x), -cap, cap);
            torque = addScaled(torque, a.left, push);
          }
        }
      }
    }
    rider.work += Math.max(0, dot(sub(torque, physical), spinW)) * DT;
    oneWheelTime = front.grounded !== rear.grounded ? oneWheelTime + DT : 0;
    frontUpTime = front.grounded || (airborne && airTime > 0.4) ? 0 : frontUpTime + DT;

    // --- Integrate ----------------------------------------------------------
    bikeVelocity = addScaled(bikeVelocity, force, DT / spec.mass);
    rotateBody(unrotate(orientation, torque));
    collideBody(crash);
    if (obstacles) { // OBSTACLES
      const body: Moving = { position: bikePosition, velocity: bikeVelocity, spin, front: front.compression, rear: rear.compression };
      if (obstacles.step(body, rider, orientation, steerAngle, input, crashed, crash))
        ({ position: bikePosition, velocity: bikeVelocity, spin } = body);
    }
    bikePosition = addScaled(bikePosition, bikeVelocity, DT);
    // In free flight add the half-step term, which makes the arc exact.
    if (airborne) bikePosition = addScaled(bikePosition, UP, 0.5 * G * DT * DT);
    rider.integrate(addScaled(limbs, pull, spec.riderMass), DT, airborne);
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
      slapped = smoothstep(C.from[0], C.from[1], Math.abs(off)) * smoothstep(C.drop[0], C.drop[1], -dot(lastFall, normal));
      events.push({
        type: 'landing', slopeError: Math.abs(off),
        slip,
        bottomOut: predictBottomOut(
          [front.suspension, rear.suspension], spec.mass, spec.riderMass,
          Math.max(0, -dot(velocity, normal)), mix(TUNING.crash.stopSpeed)),
      });
      if (pose !== 'seated') crash('pose');
      // Too far off the slope and coming down hard, the rider goes over the bars or off the back.
      const falling = lerp(2, 1, smoothstep(3, 10, -dot(lastFall, normal)));
      if (airTime > 0.3 && now.up.y > 0 && (off < -mode('noseLow') * falling || off > mode('noseHigh') * falling)) crash(off < 0 ? 'rider' : 'loop-out');
      if (slip > mode('crossed') && airTime > 0.3 && now.up.y > 0.3 &&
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
    if (airborne) landed = smoothstep(0.3, 0.8, airTime);
    airTime = airborne ? airTime + DT : 0;
    if (!airborne) flipped = furthest = 0;
    if (!airborne) trim = trimRate = 0;
    groundTime = airborne ? 0 : groundTime + DT;
    if (!airborne && !crashed && touched.contact) {
      const n = touched.contact.normal;
      if (Math.abs(dot(now.left, n)) > Math.sin(TUNING.crash.lean)) crash('tip-over');
      else if (Math.abs(noseAngle(now, n)) > TUNING.crash.pitch) crash('loop-out');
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
    steerInput = 0;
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
    edge = 1;
    under = gaining = slowing = 0;
    oneWheelTime = lastSlide = slideRate = reacted = held = wasGas = wasBody = wasBrake = freed = lighting = pushing = flipped = stuck = furthest = drift = slideAsk = slideAim = sideways = rearPressure = lit = frontUpTime = wheelieAim = frontPressure = landed = wasLoose = slammed = slapped = stoppie = stoppieTime = 0;
    brakeCare = 1;
    skew = leant = 0;
    for (const w of wheels) {
      w.state.omega = w.state.stretchLat = w.state.stretchLong = w.state.loose = 0;
      w.angle = 0;
      w.compression = dropped ? 0 : w.sag;
      w.grounded = !dropped;
      w.load = dropped ? 0 : mass * w.share * G;
      w.sideUse = 0;
      w.forkShare = 0;
      w.lengthUse = w.slip = w.slipAngle = w.gripUsed = w.locked = 0;
      w.contact = null;
      w.bite = 1;
      feelGround(w, add(bikePosition, armTo(w.mount)), Infinity);
    }
    obstacles?.reset(); // OBSTACLES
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
    loose: w.state.loose, grip: w.grip * w.bite * holding(w.state.loose, w.feel),
  });

  return {
    view, step, reset,
    get tyres() { return { front: reading(front), rear: reading(rear) }; },
    get energy() { return fall ? fall.energy : energy(); },
    get crashReason() { return crashReason; },
    get riderWork() { return rider.work; },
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
