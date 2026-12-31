/** A scripted rider who looks at the map ahead: slows for bends, picks a speed for each jump. */
import type { Feature, BuiltMap } from '../src/maps/build.ts';
import type { RiderInput } from '../src/contracts/bike.ts';
import type { MapDef } from '../src/contracts/map.ts';
import { Progress } from '../src/ride/track.ts';
import { TICK_HZ, type SimStep } from '../src/contracts/sim.ts';
import { DEG, bike, clamp, flying, type Bike } from './sim-rider.ts';

const DT = 1 / TICK_HZ;
const G = 9.81;
const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

export interface Manner {
  /** Fastest on a straight, m/s, and sideways acceleration taken in a flat bend, m/s². */
  top: number;
  sideways: number;
  /** Clears the gaps, or rolls over them. */
  jumps: boolean;
  /** Speed at a lip over that needed. */
  over?: number;
  whoops: number;
  /** Slowing planned, m/s², default 3.2; and how hard both brakes are worked for it, default 1. */
  slowing?: number;
  /** Stick for 1 g of turning, and the most used. By default what suits the default assist. */
  stick?: { perG: number; most: number };
  /** Moves the body as well: outside in flat bends, forward going in, back coming out. */
  body?: boolean;
  /** Lean at which the gas would be all the way shut, degrees, default 55. */
  gasLean?: number;
}
export const EASY: Manner = { top: 11, sideways: 3.5, jumps: false, whoops: 7 };
export const BRISK: Manner = { top: 19, sideways: 5.5, jumps: true, whoops: 11 };
/** Rides past what the jumps ask for, to see what a mistake costs. */
export const FAST: Manner = { top: 24, sideways: 6.2, jumps: true, whoops: 14, over: 1.2 };

/** Speed off the lip, m/s, that comes down at the landing, by throwing a stone. */
export function clearing({ route, ground }: MapDef, f: Feature): number {
  const y = (s: number) => {
    const p = route.at(s);
    return ground.height(p.x, p.z);
  };
  const slope = Math.atan((y(f.lip - 0.2) - y(f.lip - 1)) / 0.8);
  for (let v = 5; v < 30; v += 0.1) {
    let s = f.lip;
    let h = y(f.lip) + 0.05;
    let up = v * Math.sin(slope);
    const across = v * Math.cos(slope);
    for (; h > y(s) || up > 0; s += across * 0.01) {
      h += up * 0.01;
      up -= G * 0.01;
    }
    if (s > f.land + 1) return v;
  }
  return Infinity;
}

/** Speed wanted at every metre of the lap. */
export function paces({ map, features }: BuiltMap, how: Manner): Float64Array {
  const { route, ground } = map;
  const n = Math.floor(route.length);
  const v = new Float64Array(n).fill(how.top);
  const limit = (from: number, to: number, speed: number) => {
    for (let s = Math.floor(from); s <= to; s++) v[((s % n) + n) % n] = Math.min(v[((s % n) + n) % n]!, speed);
  };
  for (let s = 0; s < n; s++) {
    const p = route.at(s);
    const bend = wrap(route.at(s + 3).heading - route.at(s - 3).heading) / 6;
    if (Math.abs(bend) < 0.005) continue;
    // How far the ground 2.5 m out leans into the bend.
    const out = -Math.sign(bend) * 2.5;
    const at = (off: number) => ground.height(p.x + off * Math.cos(p.heading), p.z - off * Math.sin(p.heading));
    const lean = (at(out * 1.4) - at(out * 0.6)) / 2;
    const grip = { hardpack: 1, loam: 1.05, sand: 0.75, mud: 0.6, grass: 0.8, concrete: 1 }[ground.surface(p.x, p.z)];
    v[s] = Math.min(v[s]!, Math.sqrt(Math.max(1.5, how.sideways * grip + 0.45 * G * lean) / Math.abs(bend)));
  }
  for (const f of features) {
    if (f.kind === 'whoops') limit(f.from - 3, f.land, how.whoops);
    else {
      const need = clearing(map, f);
      if (how.jumps) limit(f.lip - 14, f.lip + 1, need * (how.over ?? 1.03));
      else limit(f.from - 6, f.land + 6, f.kind === 'gap' ? 6 : 9);
    }
  }
  // Braking has to start in time, twice round so that the start line is no different.
  for (let i = 2 * n - 1; i >= 0; i--) v[i % n] = Math.min(v[i % n]!, Math.sqrt(v[(i + 1) % n]! ** 2 + 2 * (how.slowing ?? 3.2)));
  return v;
}

export interface Ride {
  time: number;
  /** Laps counted by the game itself, through its checkpoints. */
  laps: number;
  s: number;
  crash: string | null;
  /** Farthest from the centre line as a share of the half-width, and where. */
  wide: number;
  wideAt: number;
  airs: { s: number; to: number; air: number; speed: number }[];
}

/** Rides from the start line for `laps`, or until a crash. */
export function rideMap(built: BuiltMap, id: string, how: Manner, assist = 0.5, laps = 1, from = 0, watch?: (row: string) => void,
  each?: (step: SimStep, bike: Bike, input: Partial<RiderInput>, lap: boolean) => void): Ride {
  const { route, ground } = built.map;
  const progress = new Progress(built.map);
  const v = paces(built, how);
  const b = bike(assist, ground, id);
  const start = route.at(from);
  b.sim.reset({ x: start.x, y: ground.height(start.x, start.z), z: start.z }, start.heading);
  let last: SimStep | null = null;
  let stick = 0;
  let spare = 1;
  let s = from;
  let ridden = from;
  let t = 0;
  const out: Ride = { time: 0, laps: 0, s: 0, crash: null, wide: 0, wideAt: 0, airs: [] };
  let air: Ride['airs'][number] | null = null;
  for (; t < Math.max(260, route.length / 8.5) * laps && !b.sim.view.crashed && ridden < route.length * laps + 15; t += DT) {
    const { position: p, velocity } = b.sim.view;
    const at = route.locate(p.x, p.z, s);
    ridden += wrap(((at.s - s) / route.length) * 2 * Math.PI) * route.length / 2 / Math.PI;
    s = at.s;
    const share = at.off / route.halfWidth(s);
    if (share > out.wide) Object.assign(out, { wide: share, wideAt: s });
    const speed = b.speed;
    // On a straight, looks far ahead: the bike should be upright at a lip, wherever in the lane it is.
    const straight = Math.abs(wrap(route.at(s + speed * 1.5).heading - route.at(s).heading)) < 0.02;
    const ahead = Math.max(6, speed * (straight ? 1.4 : 0.75));
    const airborne = flying(last);
    // Judges by where the bike will be shortly, as a rider does: it takes time to lean.
    const soon = Math.min(0.3, speed / 20);
    const turning = last && !airborne ? last.telemetry.yawRate * Math.cos(last.telemetry.roll) : 0;
    const heading = Math.atan2(velocity.x, velocity.z);
    const px = p.x + speed * soon * Math.sin(heading + (turning * soon) / 2);
    const pz = p.z + speed * soon * Math.cos(heading + (turning * soon) / 2);
    const then = s + speed * soon;
    // Rides a little to the outside of a bend, where the berm is.
    const bend = wrap(route.at(then + ahead + 3).heading - route.at(then + ahead - 3).heading) / 6;
    const line = clamp(-bend * 20, -1.2, 1.2);
    const aim = route.at(then + ahead);
    const ax = aim.x + line * Math.cos(aim.heading) - px;
    const az = aim.z - line * Math.sin(aim.heading) - pz;
    const error = wrap(Math.atan2(ax, az) - heading - turning * soon);
    const want = speed < 2 || airborne ? 0
      : ((g: number) => (how.stick ? g * how.stick.perG : Math.atan(g) / 0.7))((2 * speed * speed * Math.sin(error)) / Math.hypot(ax, az) / G);
    // A skilled rider feels a tyre start to go, and gives it some stick, gas and brake back.
    const slipping = !airborne && speed > 6 && (Math.max(b.sim.tyres.front.loose, b.sim.tyres.rear.loose) > 0.25 || Math.min(b.sim.tyres.front.gripUsed, 1) > 0.96);
    spare = clamp(spare + (slipping ? -5 : 1.2) * DT, 0.3, 1);
    const most = (how.stick?.most ?? 0.78) * (how.body ? spare : 1);
    // Full stick asks for more than the tyres hold, so this rider stays short of it.
    stick += (clamp(want, -most, most) - stick) * Math.min(1, 10 * DT);
    const pace = v[clamp(Math.floor(s), 0, v.length - 1)]!;
    const rolled = Math.max(0.25, 1 - Math.abs(last?.telemetry.roll ?? 0) / ((how.gasLean ?? 55) * DEG));
    const brake = clamp((speed - pace - 0.6) * 0.3 * ((how.slowing ?? 3.2) / 3.2), 0, 1);
    /** How far the nose is up from the ground, rad, and where it is going. */
    const up = Math.max(0, b.pitch - Math.asin(clamp(-ground.normal(p.x, p.z).x * Math.sin(heading) - ground.normal(p.x, p.z).z * Math.cos(heading), -1, 1)) + (last && !airborne ? last.telemetry.pitchRate * 0.25 : 0) - 0.06);
    const flat = Math.abs(ground.normal(p.x, p.z).x * Math.cos(heading) - ground.normal(p.x, p.z).z * Math.sin(heading)) < 0.15;
    const whoops = built.features.some((f) => f.kind === 'whoops' && s > f.from - 2 && s < f.land);
    const input: Partial<RiderInput> = airborne ? {} : {
      steer: stick, throttle: clamp((0.15 + (pace - speed) * 0.35) * rolled, 0, speed < 3 ? 0.65 : 1) * (how.body ? clamp(1.4 - up * 3, 0.1, 1) * (0.4 + 0.6 * spare) : 1),
      frontBrake: 0.6 * brake * (how.body ? spare * clamp(b.sim.tyres.rear.loadShare * 3, 0, 1) * (1 - Math.min(0.7, Math.abs(stick))) : 1), rearBrake: brake * (how.body ? 0.2 * spare : 0.5), leanForward: whoops ? -0.5 : speed < 3 ? 0.6 : how.body ? clamp(up * 5, 0, 1) : 0,
      ...(how.body && flat && speed > 7 ? { leanSide: clamp(-stick * 1.8, -1, 1) } : {}),
    };
    last = b.step(input);
    watch?.([t, s, share, speed, pace, last.telemetry.roll / DEG, stick, b.pitch / DEG, brake, last.telemetry.yawOffset / DEG, b.sim.tyres.front.gripUsed, b.sim.tyres.rear.gripUsed, b.sim.tyres.front.loadShare, b.sim.tyres.rear.loadShare].map((x) => x.toFixed(2)).join(' ') + (flying(last) ? ' air' : ''));
    const lap = b.sim.view.rear.grounded && !b.sim.view.crashed && progress.update(b.sim.view.position.x, b.sim.view.position.z);
    if (lap) out.laps++;
    each?.(last, b, input, lap);
    if (flying(last)) {
      air ??= { s: Math.round(s), to: 0, air: 0, speed: Math.round(speed * 10) / 10 };
      air.air += DT;
    } else if (air) {
      if (air.air > 0.35) out.airs.push({ ...air, to: Math.round(s), air: Math.round(air.air * 100) / 100 });
      air = null;
    }
  }
  return { ...out, time: Math.round(t * 100) / 100, s: Math.round(s), crash: b.sim.crashReason ?? (ridden < route.length * laps + 15 ? 'too slow' : null) };
}

/** Rides straight from a point at a steady speed, holding the line. */
export function straightOver(map: MapDef, id: string, from: { x: number; z: number; heading: number }, distance: number, pace: number) {
  const { ground } = map;
  const b = bike(0.5, ground, id);
  b.sim.reset({ x: from.x, y: ground.height(from.x, from.z), z: from.z }, from.heading);
  const [dx, dz] = [Math.sin(from.heading), Math.cos(from.heading)];
  let along = 0;
  let last: SimStep | null = null;
  let air = 0;
  for (let t = 0; t < 40 && along < distance && !b.sim.view.crashed; t += DT) {
    const { position: p, velocity } = b.sim.view;
    along = (p.x - from.x) * dx + (p.z - from.z) * dz;
    const off = (p.x - from.x) * dz - (p.z - from.z) * dx;
    const error = wrap(from.heading - Math.atan2(velocity.x, velocity.z)) - clamp(off * 0.06, -0.2, 0.2);
    const airborne = flying(last);
    if (airborne) air += DT;
    last = b.step(airborne ? {} : {
      steer: b.speed < 2 ? 0 : clamp(error * 1.5, -1, 1), throttle: clamp(0.15 + (pace - b.speed) * 0.35, 0, b.speed < 3 ? 0.5 : 1),
      leanForward: b.speed < 3 ? 0.6 : 0,
    });
  }
  return { along: Math.round(along), crash: b.sim.crashReason, air: Math.round(air * 100) / 100, speed: Math.round(b.speed * 10) / 10 };
}
