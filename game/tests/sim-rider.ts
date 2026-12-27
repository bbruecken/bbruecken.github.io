/** Scripted riders on the real bikes and engines, for measuring how the sim handles. */
import type { Ground, RiderInput, Surface } from '../src/contracts/bike.ts';
import { TICK_HZ, type SimStep } from '../src/contracts/sim.ts';
import { resolveSpec } from '../src/garage/resolve.ts';
import { complete } from '../src/progression/upgrades.ts';
import { LENGTH, locate, pointAt } from '../src/ride/track.ts';
import { createAutoShift } from '../src/sim/autoshift.ts';
import { UNIT } from '../src/sim/bump.ts';
import { createBikeSim, createCorner, flatGround, groundFromHeight, type MotoSim } from '../src/sim/index.ts';
import { createPowertrain } from '../src/sim/powertrain/index.ts';
import { IDLE } from './sim-fixture.ts';

export const DEG = Math.PI / 180;
const DT = 1 / TICK_HZ;
export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export interface Bike {
  sim: MotoSim;
  step(input: Partial<RiderInput>): SimStep;
  /** Puts the bike at a point moving at `v`, already in the right gear. */
  start(z: number, v: number): void;
  readonly speed: number;
  /** Nose-up angle, rad. */
  readonly pitch: number;
}

/** Written behind the name of a bike, it comes with every upgrade. With `UPGRADED=1` in the environment they all do. */
export const FULL = ' upgraded';

export function bike(assist: number, ground: Ground = flatGround(), id = 'bike-gas-125'): Bike {
  const [name, full] = id.split(FULL) as [string, string?];
  const spec = resolveSpec(name, full === undefined && !process.env.UPGRADED ? {} : complete(name));
  const powertrain = createPowertrain(spec.powertrain);
  const sim = createBikeSim({ spec, ground, powertrain, assist });
  const auto = createAutoShift(spec);
  sim.reset({ x: 0, y: 0, z: 0 }, 0);
  return {
    sim,
    step: (input) => sim.step(auto({ ...IDLE, ...input }, sim.view, DT)),
    start(z, v) {
      sim.reset({ x: 0, y: 0, z }, 0);
      sim.launch({ x: 0, y: 0, z: v });
      if (spec.powertrain.kind !== 'gas') return;
      const { gears, limitRpm } = spec.powertrain;
      const wheelSpeed = v / spec.rear.wheel.radius;
      const fits = gears.findIndex((g) => (wheelSpeed * g * 30) / Math.PI < 0.8 * limitRpm);
      const want = fits < 0 ? gears.length : fits + 1;
      const run = (steps: number, clutch: number, shift: boolean) => {
        for (let i = 0; i < steps; i++) {
          const gear = powertrain.state.kind === 'gas' ? powertrain.state.gear : 1;
          powertrain.step({
            dt: DT, throttle: clutch ? 0 : 0.1, clutch, shiftDown: false,
            shiftUp: shift && gear < want && i % 60 === 0, wheelSpeed,
          });
        }
      };
      run(60 * gears.length, 1, true);
      run(120, 0, false);
    },
    get speed() { return Math.hypot(sim.view.velocity.x, sim.view.velocity.z); },
    get pitch() {
      const q = sim.view.orientation;
      return -Math.asin(clamp(2 * (q.w * q.x - q.y * q.z), -1, 1));
    },
  };
}
/** Another rider brings this one down. */
export const knockDown = (b: Bike) => b.sim.step(IDLE, [0, 0, 0, 0, 0, 0, 2]);
/** Riding through a turn to the left, brought down by another. */
export function knockedDown(b: Bike, v = 17): Bike {
  b.start(0, v);
  for (let i = 0; i < 150; i++) b.step({ throttle: cruise(b, v), steer: i > 60 ? 1 : 0 });
  knockDown(b);
  return b;
}
/** Let go 4 m up at `v`, and given `spin` from outside, rad/s, on the way down `at` this height, so that it lands badly. */
export function turnedInAir(b: Bike, v: { x: number; z: number }, spin: [number, number, number], at: number, input: Partial<RiderInput>): Bike {
  b.sim.reset({ x: 0, y: 4, z: 0 }, 0);
  b.sim.launch({ x: v.x, y: 0, z: v.z });
  while (b.sim.view.position.y >= at) b.step(input);
  b.sim.step(IDLE, [0, 0, 0, spin[0] / UNIT, spin[1] / UNIT, spin[2] / UNIT, 0]);
  for (let i = 0; i < 480 && !b.sim.view.crashed; i++) b.step(input);
  return b;
}
export const cruise = (b: Bike, v: number) => clamp((v - b.speed) * 0.6, 0, 1);
export const flying = (s: SimStep | null) => s !== null && !s.telemetry.frontGrounded && !s.telemetry.rearGrounded;

/** A 45 degree ramp of 10 m radius for flips, 9 m of gap, then a long landing. Its lip is at `FLIP_LIP`. */
const FLIP_RADIUS = 10;
export const FLIP_LIP = 30 + FLIP_RADIUS * Math.SQRT1_2;
export function flipRamp(): Ground {
  const top = FLIP_RADIUS * (1 - Math.SQRT1_2);
  return groundFromHeight((_x, z) => {
    if (z <= 30) return 0;
    if (z < FLIP_LIP) return FLIP_RADIUS - Math.sqrt(FLIP_RADIUS ** 2 - (z - 30) ** 2);
    const past = z - FLIP_LIP;
    if (past < 3) return top * Math.min(1, (3 - past) / 2.5);
    const on = past - 9;
    return on < 0 ? 0 : 3.5 * (on < 4 ? on / 4 : Math.max(0, 1 - (on - 4) / 25));
  }, () => 'hardpack');
}

/** One jump. `before` rides up to the lip, `during` gets the seconds in the air. */
export function jump(
  assist: number, ground: Ground, from: number, lip: number, v: number, o: {
    id?: string;
    before?: (z: number) => Partial<RiderInput>;
    during?: (air: number, turned: number, rate: number) => Partial<RiderInput>;
  } = {},
) {
  const b = bike(assist, ground, o.id ?? 'bike-gas-250');
  b.start(from, v);
  let last: SimStep | null = null;
  const r = { apex: 0, air: 0, turned: 0, slopeError: 0, bottomOut: 0, landed: false, crash: null as string | null, exit: 0,
    /** Lean at touchdown; then the highest bounce, the lowest the bike got, energy beyond the rider's own work, and spin left at the end. */
    lean: 0, bounce: 0, lowest: Infinity, gained: 0, sway: 0 };
  let energy = 0;
  let since = 0;
  for (let i = 0; i < 7 * TICK_HZ && !b.sim.view.crashed; i++) {
    const { z, y } = b.sim.view.position;
    if (flying(last) && z > lip && !r.landed) {
      r.air += DT;
      r.turned += last!.telemetry.pitchRate * DT;
      r.apex = Math.max(r.apex, y);
    }
    const input = r.landed ? {}
      : r.air > 0 ? o.during?.(r.air, r.turned, last!.telemetry.pitchRate) ?? {}
        : { throttle: cruise(b, v), ...o.before?.(z) };
    last = b.step(input);
    const landing = last.events.find((e) => e.type === 'landing');
    if (landing && r.air > 0.3 && !r.landed) {
      Object.assign(r, { ...landing, landed: true, lean: Math.abs(last.telemetry.roll) });
      energy = b.sim.energy - b.sim.riderWork;
    }
    if (r.landed) {
      const p = b.sim.view.position;
      const height = p.y - ground.height(p.x, p.z);
      // Later on it may coast up the next jump, which is no bounce.
      since += DT;
      if (flying(last) && since < 2) r.bounce = Math.max(r.bounce, height);
      r.lowest = Math.min(r.lowest, height);
      r.gained = Math.max(r.gained, b.sim.energy - b.sim.riderWork - energy);
    }
  }
  r.sway = Math.abs(last!.telemetry.roll) + Math.abs(last!.telemetry.yawRate);
  r.crash = b.sim.crashReason;
  r.exit = b.speed;
  return r;
}

/** Holds a radius of `RADIUS` at pace `v`: the speed kept up, or 0 when it runs wide or falls. */
export const RADIUS = 15;
export function corner(assist: number, banked: boolean, surface: Surface, v: number): number {
  const b = bike(assist, createCorner(banked, RADIUS, surface));
  b.start(0, Math.min(v, 5));
  let sum = 0;
  let total = 0;
  let stick = 0;
  let last: SimStep | null = null;
  const ready = 5 + (v - 5) / 1.2;
  for (let t = 0; t < ready + 8; t += DT) {
    const { position: p, velocity } = b.sim.view;
    const angle = Math.atan2(p.z, p.x - RADIUS);
    const out = Math.hypot(p.z, p.x - RADIUS) - RADIUS;
    const heading = wrap(Math.PI - angle - Math.atan2(velocity.x, velocity.z));
    // Judge by where the bike will be shortly, as a rider does.
    const soon = 0.35;
    const turnError = heading + (b.speed / RADIUS - (last?.telemetry.yawRate ?? 0)) * soon;
    const line = banked ? 1.5 + clamp((v - 10) * 0.4, 0, 2.5) : 0;
    const error = out + Math.sin(heading) * b.speed * soon - line;
    if (Math.abs(error) > (banked ? 5.5 : 2.5) + (t < ready ? 2 : 0)) return 0;
    sum = clamp(sum + error * 0.15 * DT, -0.6, 0.6);
    const want = clamp(Math.atan(b.speed ** 2 / RADIUS / 9.81) / 0.7 + 1.2 * turnError + 0.08 * error + sum, -1, 1);
    stick += (want - stick) * 8 * DT;
    const slide = Math.abs(last?.telemetry.yawOffset ?? 0) / DEG;
    const pace = Math.min(v, 5 + t * 1.2);
    last = b.step({ steer: stick, throttle: clamp((0.15 + (pace - b.speed) * 0.35) * Math.max(0, 1 - slide / 15), 0, 1) });
    if (b.sim.view.crashed) return 0;
    if (t > ready) total += b.speed * DT;
  }
  return total / 8;
}

/** Longest time the tail stays out more than 10 degrees, front wheel down, steered by throttle. */
export function powerSlide(assist: number, surface: Surface, v: number, stick: number, want: number, gain: number) {
  const b = bike(assist, flatGround(surface), 'bike-gas-250');
  b.start(0, v);
  let held = 0;
  let longest = 0;
  let rate = 0;
  let before = 0;
  let last: SimStep | null = null;
  for (let t = 0; t < 8 && !b.sim.view.crashed; t += DT) {
    const slide = (last?.telemetry.yawOffset ?? 0) / DEG;
    rate += ((slide - before) / DT - rate) * 0.05;
    before = slide;
    const throttle = t < 1 ? 0.3 : clamp(0.55 + gain * (want - slide) - gain * 0.2 * rate, 0, 1);
    last = b.step({ steer: stick, throttle, leanForward: 0.6 });
    const out = slide > 10 && slide < 60 && last.telemetry.frontGrounded && b.speed > 4;
    held = out ? held + DT : 0;
    longest = Math.max(longest, held);
  }
  return { longest, crashed: b.sim.view.crashed };
}

export interface Style {
  pace(s: number): number;
  /** Stick gain and quickness, throttle gain, and how far ahead the line is judged, s. */
  gain: number;
  hands: number;
  throttle: number;
  foresight: number;
  lean(s: number, air: boolean): number;
}
/** Sensible speeds, rolls the throttle on, weight back in the whoops. */
export const SMOOTH: Style = {
  pace: (s) => (s < 95 ? 12 : s < 285 ? 15 : s < 415 ? 12 : 20),
  gain: 1, hands: 8, throttle: 0.3, foresight: 0.3,
  lean: (s, air) => (air ? 0 : s > 48 && s < 92 ? -0.5 : s < 10 ? 0.6 : 0),
};
/** Flat out, throttle on or off, stabs at the bars, weight forward in the whoops. */
export const CARELESS: Style = {
  pace: (s) => (s < 330 ? 20 : s < 415 ? 18 : 28),
  gain: 1.4, hands: 20, throttle: 1, foresight: 0,
  lean: (s) => (s > 48 && s < 92 ? 0.5 : 0),
};
/** Rides the test track from the start to the finish line. */
export function lap(assist: number, ground: Ground, id: string, style: Style) {
  const b = bike(assist, ground, id);
  let stick = 0;
  let last: SimStep | null = null;
  let t = 0;
  let s = 0;
  for (; t < 120 && !b.sim.view.crashed && s < LENGTH - 2; t += DT) {
    const { position: p, velocity } = b.sim.view;
    s = locate(p.x, p.z).s;
    const v = b.speed;
    const aim = pointAt(Math.min(LENGTH, s + Math.max(6, v * 0.8)));
    const air = flying(last);
    const turning = last && !air ? last.telemetry.yawRate * Math.cos(last.telemetry.roll) : 0;
    const expected = s > 340 && s < 409 ? v / 22 : 0;
    const error = wrap(Math.atan2(aim.x - p.x, aim.z - p.z) - Math.atan2(velocity.x, velocity.z) - (turning - expected) * style.foresight);
    const want = v < 2 ? 0 : (Math.atan((2 * v * v * Math.sin(error)) / Math.max(6, v * 0.8) / 9.81) / 0.7) * style.gain;
    stick += (clamp(want, -1, 1) - stick) * Math.min(1, style.hands * DT);
    const pace = style.pace(s);
    const rolled = style.foresight > 0 ? Math.max(0.25, 1 - Math.abs(last?.telemetry.roll ?? 0) / (45 * DEG)) : 1;
    const brake = clamp((v - pace - 1) * 0.25, 0, 1);
    last = b.step(air ? { leanForward: style.lean(s, true) } : {
      steer: stick, throttle: clamp((0.12 + (pace - v) * style.throttle) * rolled, 0, 1),
      frontBrake: 0.6 * brake, rearBrake: 0.5 * brake, leanForward: style.lean(s, false),
    });
  }
  return { time: t, at: s, crash: b.sim.crashReason };
}
