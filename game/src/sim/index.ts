import type {
  BikeSim, BikeSpec, BikeView, Ground, PowertrainModel, Quat, RiderInput, SuspensionSpec, Vec3, WheelSpec,
} from '../contracts/bike.ts';
import { TICK_HZ, type RiderPose, type SimEvent, type SimStep } from '../contracts/sim.ts';
import { findWheelContact, type WheelContact } from './contact.ts';
import {
  add, addScaled, clamp, cross, dot, length, lerp, multiply, normalizeQuat, quatFromVector, rotate,
  scale, smoothstep, sub, unit, unrotate, vec, wrapAngle,
} from './math.ts';
import { compressionAt, damperForce, predictPeak, springEnergy, springForce } from './suspension.ts';
import { BODY, TUNING, type BodyPart } from './tuning.ts';
import { stepTyre, type WheelState } from './tyre.ts';

export { createTestTrack, flatGround, groundFromHeight, TEST_TRACK } from './ground.ts';

export interface BikeSimOptions {
  spec: BikeSpec;
  ground: Ground;
  powertrain: PowertrainModel;
  /** 0 = Sim, 1 = Assisted. */
  assist: number;
}

/** Additions to the contract for tests and for flying a simulated rider. */
export interface MotoSim extends BikeSim {
  /** Kinetic, height, wheel-spin and spring energy together, J. */
  readonly energy: number;
  /** Why the bike last crashed; null while riding. For tuning and debug displays. */
  readonly crashReason: CrashReason | null;
  /** Overrides motion, e.g. to start a scenario at speed. Spin is in bike axes. */
  launch(velocity: Vec3, spin?: Vec3): void;
}

export type CrashReason =
  | 'rider' | 'bars' | 'frame' | 'impact' | 'pose' | 'sideways' | 'tip-over' | 'loop-out';

const DT = 1 / TICK_HZ;
const LEFT = vec(1, 0, 0);
const UP = vec(0, 1, 0);
const FORWARD = vec(0, 0, 1);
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
  compression: number;
  angle: number;
  grounded: boolean;
  load: number;
  /** Share of the grip used sideways on the last tick. */
  sideUse: number;
  /** The same for drive and brake, averaged over about a tenth of a second. */
  lengthUse: number;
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
 * Bike and rider as one rigid body on two sprung wheel contacts.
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
  /** Picks from a [sim, assisted] pair. */
  const mix = (pair: readonly [number, number]) => lerp(pair[0], pair[1], assist);

  const mass = spec.mass + spec.riderMass;
  const riderShare = spec.riderMass / mass;
  const gy = TUNING.chassis.gyration;
  const inertia = vec(
    mass * (gy.pitch * spec.wheelbase) ** 2,
    mass * (gy.yaw * spec.wheelbase) ** 2,
    mass * (gy.roll * spec.wheelbase) ** 2,
  );

  const rake = TUNING.chassis.rake;
  const makeWheel = (part: BikeSpec['front'], z: number, axis: Vec3, share: number): Wheel => {
    const sag = compressionAt(part.suspension, mass * share * G * axis.y);
    const atRest = vec(0, part.wheel.radius - spec.comHeight, z);
    return {
      spec: part.wheel, suspension: part.suspension, axis, share, sag,
      mount: addScaled(atRest, axis, -sag),
      state: { omega: 0, stretchLong: 0, stretchLat: 0 },
      compression: sag, angle: 0, grounded: true, load: mass * share * G, sideUse: 0, lengthUse: 0, contact: null,
    };
  };
  const rearZ = -spec.comForward * spec.wheelbase;
  const front = makeWheel(spec.front, rearZ + spec.wheelbase,
    vec(0, Math.cos(rake), -Math.sin(rake)), spec.comForward);
  const rear = makeWheel(spec.rear, rearZ, UP, 1 - spec.comForward);
  const wheels = [front, rear] as const;

  let position: Vec3 = vec(0, 0, 0);
  let orientation: Quat = { x: 0, y: 0, z: 0, w: 1 };
  let velocity: Vec3 = ZERO;
  /** In bike axes. */
  let spin: Vec3 = ZERO;
  /** How far the rider has moved from the seated position, and how fast. */
  let shift: Vec3 = ZERO;
  let shiftRate: Vec3 = ZERO;
  let steerAngle = 0;
  let steerInput = 0;
  let airTime = 0;
  let groundTime = 1;
  let pose: RiderPose = 'seated';
  let poseTimer = 0;
  let crashed = false;
  let crashReason: CrashReason | null = null;
  let respawned = false;
  let landingPitch = 0;
  let landingIn = Infinity;
  let landingCheck = 0;
  /** How long exactly one wheel has been down, s. */
  let oneWheelTime = 0;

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
  /** Position of a point of the bike, given from the seated centre of mass. */
  const bodyPoint = (p: Vec3) => sub(p, scale(shift, riderShare));
  const worldSpin = () => rotate(orientation, spin);

  const energy = () => {
    let e = 0.5 * mass * dot(velocity, velocity) + mass * G * position.y +
      0.5 * (inertia.x * spin.x ** 2 + inertia.y * spin.y ** 2 + inertia.z * spin.z ** 2);
    for (const w of wheels)
      e += 0.5 * w.spec.inertia * w.state.omega ** 2 + springEnergy(w.suspension, w.compression);
    return e;
  };

  function moveRider(input: RiderInput): void {
    const T = TUNING.rider;
    const wanted = crashed ? ZERO
      : vec(input.leanSide * T.reachSide, 0, input.leanForward * T.reachForward);
    // Critically damped: quick, with no overshoot.
    const accel = sub(scale(sub(wanted, shift), T.quickness ** 2), scale(shiftRate, 2 * T.quickness));
    shiftRate = addScaled(shiftRate, accel, DT);
    shift = addScaled(shift, shiftRate, DT);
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
      if (y > ground.height(x, z)) continue;
      landingIn = t;
      landingPitch = slopeAlong(ground.normal(x, z), ahead);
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
    const level = mix(T.levelTorque);
    const upright = a.up.y > 0.35;
    const chase = (rate: number, wanted: number, i: number, cap: number) =>
      clamp(i * T.rateGain * (wanted - rate), -cap, cap);
    const settle = (error: number, rate: number, i: number) =>
      clamp(i * (T.levelStiffness * error - T.levelDamping * rate), -level, level);

    // Squared, so half a stick trims the attitude and a full one flips.
    const flip = input.leanForward * Math.abs(input.leanForward) * room;
    const twist = input.steer * room;
    // Small requests only bias the self-levelling; clear ones replace it.
    const share = (request: number) => smoothstep(0.02, T.fullRequest, Math.abs(request));

    let x = 0;
    let y = 0;
    if (upright) {
      const flight = Math.atan2(velocity.y, Math.max(3, dot(velocity, a.ahead)));
      const wanted = lerp(landingPitch, clamp(flight, -0.6, 0.6), smoothstep(0, T.matchLanding, landingIn));
      x = settle(a.pitch - wanted, spin.x, inertia.x);
      if (Math.hypot(velocity.x, velocity.z) > 2) y = settle(-headingError(a), spin.y, inertia.y);
    }
    x = lerp(x, chase(spin.x, flip * T.pitchRate, inertia.x, T.pitchTorque), share(flip));
    y = lerp(y, chase(spin.y, twist * T.yawRate, inertia.y, T.yawTorque), share(twist));

    let z = 0;
    if (upright) {
      const lean = twist * T.leanFromSteer + input.leanSide * T.leanFromSide;
      const roll = Math.atan2(a.left.y, a.up.y);
      const cap = Math.abs(lean) > 0.02 ? Math.max(level, T.rollTorque) : level;
      z = clamp(inertia.z * (T.levelStiffness * (-lean - roll) - T.levelDamping * spin.z), -cap, cap);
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
    const steer = clamp(steerInput + S.fromLean * input.leanSide, -1, 1);

    const { normal } = contact;
    const bank = Math.atan2(dot(normal, a.side), normal.y);
    // Grip spent on driving or braking is not there for the turn.
    const spent = clamp(Math.max(front.lengthUse, rear.lengthUse), 0, 0.85) * assist;
    const grip = Math.atan(S.gripShare * weakerGrip(contact) * Math.sqrt(1 - spent ** 2));
    const steepest = clamp(grip + bank * Math.sign(steer), 0.05, S.maxLean);
    const curvature = steer * Math.min(S.maxCurvature, (G * Math.tan(steepest)) / (v * v));
    const wanted = Math.atan((v * v * curvature) / G);

    // Lean of the line from the contact patches to the centre of mass, + = left.
    const base = front.grounded && rear.grounded && front.contact && rear.contact
      ? scale(add(front.contact.point, rear.contact.point), 0.5) : contact.point;
    const arm = sub(position, base);
    const lean = Math.atan2(dot(arm, a.side), Math.max(0.2, arm.y));
    const leanRate = -dot(spinW, a.ahead);
    const swing = spec.comHeight + inertia.z / (mass * spec.comHeight);
    const leanAccel = spec.stability * (B.stiffness * (wanted - lean) - B.damping * leanRate);

    // Sideways acceleration the tyres must give for that change of lean.
    const tilt = Math.max(0.3, Math.cos(lean));
    const needed = (G * Math.sin(lean) - swing * leanAccel * mix(B.steerShare)) / tilt;
    const most = G * Math.tan(clamp(grip + Math.abs(bank), 0.1, 1.2));
    const rolling = smoothstep(2, 6, v);
    const side = lerp(v * v * curvature, clamp(needed, -most, most), rolling);

    let target = 0;
    if (front.grounded) {
      // Rear sliding out: the front wheel keeps pointing where the bike is going.
      const slide = speed > 1 ? headingError(a, 1) * smoothstep(1, 4, speed) : 0;
      target = Math.atan((spec.wheelbase * side) / (v * v)) +
        rolling * (side / (G * TUNING.tyre.latStiffness)) - clamp(slide, -0.6, 0.6);
    }
    target = clamp(target, -S.maxAngle, S.maxAngle);
    steerAngle += (target - steerAngle) * (1 - Math.exp(-S.quickness * DT));

    const turning = speed * spinW.y;
    const cap = spec.stability * (mix(B.rollTorque) + B.footTorque * (1 - smoothstep(1, 4, Math.abs(speed))));
    const push = mass * spec.comHeight *
      (swing * leanAccel - G * Math.sin(lean) + turning * Math.cos(lean));
    const yawCap = mix(B.yawTorque);
    const yaw = clamp(inertia.y * B.yawGain * (speed * curvature - spinW.y), -yawCap, yawCap);
    return add(scale(a.ahead, -clamp(push, -cap, cap)), scale(contact.normal, yaw));
  }

  function weakerGrip(contact: WheelContact): number {
    const surface = ground.surface(contact.point.x, contact.point.z);
    return Math.min(front.spec.grip[surface], rear.spec.grip[surface]);
  }

  /** Nose-up angle from the ground at which assist holds a wheelie (or stoppie, negative). */
  function pitchHoldAngle(input: RiderInput): number {
    const P = TUNING.pitchHold;
    if (rear.grounded)
      return input.leanForward > 0 ? P.wheelieIdle * (1 - input.leanForward)
        : lerp(P.wheelieIdle, P.wheelieBack, -input.leanForward);
    return -lerp(P.stoppieIdle, P.stoppieForward, Math.max(0, input.leanForward));
  }

  function slopeError(a: Attitude): number {
    const w = rear.grounded ? rear : front;
    return w.contact ? a.pitch - slopeAlong(w.contact.normal, a.ahead) : 0;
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
      let local = bodyPoint(vec(part.at.x, part.at.y - spec.comHeight, part.at.z));
      if (part.kind === 'rider') local = add(local, shift);
      const arm = rotate(orientation, local);
      const p = add(position, arm);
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
          part: 'wheel', arm: sub(w.contact.point, position), normal: w.contact.normal,
          depth: w.contact.depth, push: 0, bounce: 0,
        });
    if (touches.length === 0) return;

    const invInertia = (v: Vec3) => {
      const l = unrotate(orientation, v);
      return rotate(orientation, vec(l.x / inertia.x, l.y / inertia.y, l.z / inertia.z));
    };
    let spinW = worldSpin();
    const response = (arm: Vec3, dir: Vec3) =>
      1 / mass + dot(cross(invInertia(cross(arm, dir)), arm), dir);
    const kick = (arm: Vec3, impulse: Vec3) => {
      velocity = addScaled(velocity, impulse, 1 / mass);
      spinW = add(spinW, invInertia(cross(arm, impulse)));
    };

    let deepest = touches[0]!;
    for (const t of touches) {
      if (t.depth > deepest.depth) deepest = t;
      const closing = -dot(add(velocity, cross(spinW, t.arm)), t.normal);
      if (t.part === 'rider' || t.part === 'bars') crash(t.part);
      else if (t.part === 'frame' && closing > mix(TUNING.crash.frameSpeed)) crash('frame');
      t.bounce = closing > 1 ? closing * T.restitution : 0;
    }
    for (let pass = 0; pass < 5; pass++) {
      for (const t of touches) {
        const v = add(velocity, cross(spinW, t.arm));
        const vn = dot(v, t.normal);
        const total = Math.max(0, t.push + (t.bounce - vn) / response(t.arm, t.normal));
        kick(t.arm, scale(t.normal, total - t.push));
        t.push = total;
        const after = add(velocity, cross(spinW, t.arm));
        const slide = addScaled(after, t.normal, -dot(after, t.normal));
        const fast = length(slide);
        if (fast < 1e-6) continue;
        const dir = scale(slide, 1 / fast);
        kick(t.arm, scale(dir, -Math.min((T.friction * t.push) / 5, fast / response(t.arm, dir))));
      }
    }
    if (crashed) spinW = scale(spinW, Math.exp(-T.tumbleDamping * DT));
    spin = unrotate(orientation, spinW);
    position = addScaled(position, deepest.normal, 0.2 * Math.max(0, deepest.depth - 0.005));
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

  function step(raw: RiderInput): SimStep {
    const input = cleanInput(raw);
    const events: SimEvent[] = [];
    if (respawned) events.push({ type: 'respawn' });
    respawned = false;
    const startedCrashed = crashed;
    const crash = (why: CrashReason) => {
      if (crashed) return;
      crashed = true;
      crashReason = why;
      events.push({ type: 'crash' });
    };

    const wasAirborne = !front.grounded && !rear.grounded;
    moveRider(input);
    const a = attitude();
    const spinW = worldSpin();
    steerInput += (input.steer - steerInput) * (1 - Math.exp(-TUNING.steering.inputRate * DT));

    // --- Controls -----------------------------------------------------------
    let throttle = crashed ? 0 : input.throttle;
    let frontBrake = crashed ? 0 : input.frontBrake;
    let rearBrake = crashed ? 0.3 : input.rearBrake;
    if (!crashed && rear.grounded && length(velocity) > 1) {
      const [from, to] = TUNING.slideEase;
      const ease = 1 - assist * smoothstep(from, to, Math.abs(headingError(a, 1)));
      throttle *= ease;
      rearBrake *= ease;
    }
    const H = TUNING.leanHelp;
    const leaning = assist * Math.max(
      smoothstep(H.lean[0], H.lean[1], Math.abs(Math.asin(clamp(a.left.y, -1, 1)))),
      smoothstep(0.1, 0.5, Math.abs(input.steer)));
    if (!crashed && leaning > 0 && !wasAirborne) {
      const speed = Math.max(4, dot(velocity, a.forward));
      const wheelspin = (rear.state.omega * rear.spec.radius) / speed - 1;
      throttle *= 1 - leaning * H.throttleCut * smoothstep(H.wheelspin[0], H.wheelspin[1], wheelspin);
      const planted = rear.load / (mass * rear.share * G);
      frontBrake *= (1 - leaning * H.brakeCut) * (1 - leaning * (1 - smoothstep(0, H.rearLoad, planted)));
    }
    if (!crashed && front.grounded !== rear.grounded) {
      const P = TUNING.pitchHold;
      const past = slopeError(a) - spin.x * 0.2 - pitchHoldAngle(input);
      if (rear.grounded) throttle *= 1 - assist * smoothstep(-P.easeBand / 2, P.easeBand, past);
      else frontBrake *= 1 - assist * smoothstep(-P.easeBand / 2, P.easeBand, -past);
    }
    let clutch = crashed ? 1 : input.clutch;
    if (spec.powertrain.kind === 'gas' && assist >= 0.5) {
      const { idleRpm, stallRpm } = spec.powertrain;
      const slip = 1 - smoothstep(stallRpm, idleRpm * TUNING.autoClutch, powertrain.state.rpm);
      clutch = Math.max(clutch, slip);
    }
    let driveTorque = powertrain.step({
      dt: DT, throttle, clutch,
      shiftUp: input.shiftUp && !crashed, shiftDown: input.shiftDown && !crashed,
      wheelSpeed: rear.state.omega - spin.x,
    });
    if (driveTorque < 0) {
      // Like a slipper clutch: engine braking may not drag the rear into a slide.
      const drag = 1 - (rear.state.omega * rear.spec.radius) / Math.max(4, dot(velocity, a.forward));
      driveTorque *= 1 - assist * smoothstep(TUNING.slipperClutch[0], TUNING.slipperClutch[1], drag);
    }

    // --- Wheels -------------------------------------------------------------
    let force = vec(0, -mass * G, 0);
    let torque = ZERO;
    force = addScaled(force, velocity, -TUNING.airDrag * length(velocity));
    const comRate = scale(shiftRate, riderShare);

    for (const w of wheels) {
      const isFront = w === front;
      const axis = rotate(orientation, w.axis);
      const angle = isFront ? steerAngle : 0;
      const axle = angle === 0 ? a.left : addScaled(
        addScaled(scale(a.left, Math.cos(angle)), cross(axis, a.left), Math.sin(angle)),
        axis, dot(axis, a.left) * (1 - Math.cos(angle)));
      const mount = add(position, rotate(orientation, bodyPoint(w.mount)));
      const old = w.compression;
      const contact = findWheelContact(ground, mount, axis, axle, w.spec.radius, old);
      w.contact = contact;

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
          dt: DT, load: 0, grip: 0, surface: 'hardpack', radius: w.spec.radius, inertia: w.spec.inertia,
          velLong: 0, velLat: 0, driveTorque: wheelTorque, brakeTorque: brake, frameOmega,
        });
        w.load = 0;
        torque = addScaled(torque, axle, -out.torque);
        continue;
      }

      if (old <= w.suspension.travel && w.compression > w.suspension.travel &&
        rate > mix(TUNING.crash.stopSpeed)) crash('impact');

      const { normal, point, centre } = contact;
      const along = unit(cross(axle, normal), a.ahead);
      const across = cross(normal, along);
      const surface = ground.surface(point.x, point.z);
      const grip = w.spec.grip[surface];
      const align = dot(normal, axis);

      let axial = Math.max(0, springForce(w.suspension, w.compression) + damperForce(w.suspension, w.compression, rate));
      if (!isFront) axial = Math.max(0, axial + (TUNING.suspension.antiSquat * wheelTorque) / w.spec.radius);
      if (isFront) {
        // Leave room in the friction circle for the grip the turn is using.
        const spare = Math.sqrt(Math.max(0.05, 1 - Math.min(1, w.sideUse) ** 2));
        const limit = TUNING.frontBrakeGrip * grip * w.load * w.spec.radius * spare;
        brake = Math.min(brake, lerp(brake, Math.min(brake, limit), assist));
      }

      const axleVel = add(addScaled(sub(velocity, rotate(orientation, comRate)), axis, rate),
        cross(spinW, sub(centre, position)));
      const carried = addScaled(spinW, axle, -frameOmega);
      const patchVel = add(axleVel, cross(carried, sub(point, centre)));
      const tyre = stepTyre(w.state, {
        dt: DT, load: axial / align, grip, surface, radius: w.spec.radius, inertia: w.spec.inertia,
        velLong: dot(axleVel, along), velLat: dot(patchVel, across),
        driveTorque: wheelTorque, brakeTorque: brake, frameOmega,
      });
      // The part of tyre force that acts along the fork also loads the spring:
      // this is what makes the front dive under braking.
      const grab = add(scale(along, tyre.long), scale(across, tyre.lat));
      w.load = clamp((axial - dot(grab, axis)) / align, 0, 60_000);
      const total = addScaled(grab, normal, w.load);
      force = add(force, total);
      w.sideUse = Math.abs(tyre.lat) / Math.max(1, grip * w.load);
      w.lengthUse += (Math.abs(tyre.long) / Math.max(1, grip * w.load) - w.lengthUse) * 10 * DT;
      const twist = cross(sub(point, position), total);
      const aboutAxle = dot(cross(sub(point, centre), total), axle);
      torque = add(torque, addScaled(twist, axle, -aboutAxle - tyre.torque));
    }

    const airborne = !front.grounded && !rear.grounded;

    // --- Rider --------------------------------------------------------------
    if (!crashed) {
      if (airborne) {
        torque = add(torque, rotate(orientation, airTorque(input, a)));
        const travel = a.up.y > 0.35 && Math.hypot(velocity.x, velocity.z) > 2 ? clamp(-headingError(a), -0.5, 0.5) : 0;
        steerAngle += (travel - steerAngle) * (1 - Math.exp(-10 * DT));
      } else {
        const footing = (rear.grounded ? rear : front).contact!;
        torque = add(torque, balance(input, a, footing, spinW));
        const { gain, torque: limit } = TUNING.legs;
        torque = addScaled(torque, a.left, clamp(-inertia.x * gain * spin.x, -mix(limit), mix(limit)));
        if (front.grounded !== rear.grounded && oneWheelTime > 0.05) {
          const P = TUNING.pitchHold;
          const cap = mix(P.torque);
          const error = slopeError(a) - pitchHoldAngle(input);
          // Only holds back a loop-out; it never lifts a wheel for the player.
          const lifting = rear.grounded ? error : -error;
          const wants = Math.abs(input.leanForward) > 0.3 && (rear.grounded ? input.throttle : input.frontBrake) > 0.05;
          if (lifting > 0 || wants) {
            const push = clamp(inertia.x * (P.stiffness * error - P.damping * spin.x), -cap, cap);
            torque = addScaled(torque, a.left, push);
          }
        }
      }
    }
    oneWheelTime = front.grounded !== rear.grounded ? oneWheelTime + DT : 0;

    // --- Integrate ----------------------------------------------------------
    velocity = addScaled(velocity, force, DT / mass);
    rotateBody(unrotate(orientation, torque));
    collideBody(crash);
    position = addScaled(position, velocity, DT);
    // In free flight add the half-step term, which makes the arc exact.
    if (airborne) position = addScaled(position, UP, 0.5 * G * DT * DT);
    orientation = normalizeQuat(multiply(orientation, quatFromVector(scale(spin, DT))));
    for (const w of wheels) w.angle = (w.angle + (w.state.omega - spin.x) * DT) % (2 * Math.PI);
    // Last resort: never stay below the terrain.
    const floor = ground.height(position.x, position.z) + 0.05;
    if (position.y < floor) {
      position = vec(position.x, floor, position.z);
      velocity = vec(velocity.x, Math.max(0, velocity.y), velocity.z);
      crash('impact');
    }

    // --- What happened ------------------------------------------------------
    updatePose(input, airborne);
    const now = attitude();
    const touched = rear.grounded ? rear : front;
    if (wasAirborne && !airborne && !startedCrashed && touched.contact) {
      const { normal } = touched.contact;
      const slip = Math.hypot(velocity.x, velocity.z) > 1 ? Math.abs(headingError(now)) : 0;
      events.push({
        type: 'landing', slopeError: Math.abs(wrapAngle(now.pitch - slopeAlong(normal, now.ahead))),
        slip, bottomOut: predictBottomOut(normal),
      });
      if (pose !== 'seated') crash('pose');
      if (slip > mix(TUNING.crash.landingSlip) && airTime > 0.3 &&
        Math.hypot(velocity.x, velocity.z) > TUNING.crash.landingSlipSpeed) crash('sideways');
    }
    airTime = airborne ? airTime + DT : 0;
    groundTime = airborne ? 0 : groundTime + DT;
    if (!airborne && !crashed && touched.contact) {
      const n = touched.contact.normal;
      const lean = Math.atan2(dot(now.up, now.side), dot(now.up, n)) - Math.atan2(dot(n, now.side), n.y);
      const pitch = now.pitch - slopeAlong(n, now.ahead);
      if (Math.abs(pitch) > TUNING.crash.pitch) crash('loop-out');
      else if (now.up.y < 0.1 || Math.abs(lean) > TUNING.crash.lean) crash('tip-over');
    }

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

  /** 0 until the suspension will reach 90% of its travel, 1 when it will hit the stop. */
  function predictBottomOut(normal: Vec3): number {
    const impact = Math.max(0, -dot(velocity, normal));
    let worst = 0;
    for (const w of wheels) {
      const peak = predictPeak(w.suspension, mass * w.share, impact * w.axis.y, G) / w.suspension.travel;
      worst = Math.max(worst, clamp((peak - 0.9) / 0.1, 0, 1));
    }
    return worst;
  }

  function reset(at: Vec3, heading: number): void {
    const n = ground.normal(at.x, at.z);
    const ahead = vec(Math.sin(heading), 0, Math.cos(heading));
    const slope = slopeAlong(n, ahead);
    orientation = multiply(quatFromVector(vec(0, heading, 0)), quatFromVector(vec(-slope, 0, 0)));
    // Wheels rest on the straight line between the two contact points.
    const reach = (z: number) => {
      const p = addScaled(at, ahead, z * Math.cos(slope));
      return ground.height(p.x, p.z) - z * Math.sin(slope);
    };
    const base = Math.max(reach(front.mount.z), reach(rear.mount.z));
    const rest = vec(at.x, base, at.z);
    position = add(rest, rotate(orientation, vec(0, spec.comHeight, 0)));
    // `at` may be a point on the ground or, for a drop, a higher centre of mass.
    if (at.y > position.y) position = vec(position.x, at.y, position.z);
    const dropped = at.y > position.y - 1e-9 && at.y > base + spec.comHeight + 0.02;
    velocity = ZERO;
    spin = ZERO;
    shift = ZERO;
    shiftRate = ZERO;
    steerAngle = 0;
    steerInput = 0;
    airTime = 0;
    groundTime = dropped ? 0 : 1;
    pose = 'seated';
    poseTimer = 0;
    crashed = false;
    crashReason = null;
    respawned = true;
    landingPitch = 0;
    landingIn = Infinity;
    landingCheck = 0;
    oneWheelTime = 0;
    for (const w of wheels) {
      w.state.omega = w.state.stretchLat = w.state.stretchLong = 0;
      w.angle = 0;
      w.compression = dropped ? 0 : w.sag;
      w.grounded = !dropped;
      w.load = dropped ? 0 : mass * w.share * G;
      w.sideUse = 0;
      w.lengthUse = 0;
      w.contact = null;
    }
    powertrain.reset();
    syncView();
  }

  const view: BikeView = {
    position, orientation, velocity, steerAngle: 0, crashed: false, powertrain: powertrain.state,
    front: { compression: 0, spin: 0, grounded: true },
    rear: { compression: 0, spin: 0, grounded: true },
  };
  function syncView(): void {
    // Vectors are replaced, never changed in place, so a reader may keep them.
    view.position = position;
    view.orientation = orientation;
    view.velocity = velocity;
    view.steerAngle = steerAngle;
    view.crashed = crashed;
    view.powertrain = powertrain.state;
    view.front = { compression: front.compression, spin: front.angle, grounded: front.grounded };
    view.rear = { compression: rear.compression, spin: rear.angle, grounded: rear.grounded };
  }

  reset(vec(0, ground.height(0, 0), 0), 0);
  respawned = false;

  return {
    view, step, reset,
    get energy() { return energy(); },
    get crashReason() { return crashReason; },
    launch(v, s = ZERO) {
      velocity = v;
      spin = s;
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
