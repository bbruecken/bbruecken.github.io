/** Turns a recorded session into numbers about how it was ridden. No DOM. */
import type { FallKind, Ground, Vec3 } from '../contracts/bike.ts';
import type { MapDef } from '../contracts/map.ts';
import { TICK_HZ } from '../contracts/sim.ts';
import { summarise, type PerfSummary } from './perf.ts';
import { getMap } from '../maps/index.ts';
import { TEST_TRACK } from '../sim/ground.ts';
import { rotate, wrapAngle } from '../sim/math.ts';
import {
  CHECK, CHECK_EVERY, CHECK_FIELDS, decodeFrames, type Attempt, type Frame, type Mark, type Session,
} from './record.ts';
import { mapHash, rerun, simBuild, type Check, type Override } from './rerun.ts';
import type { Rig } from './rig.ts';
import { buildSpec } from './setup.ts';

const DEG = 180 / Math.PI;
const round = (v: number, places = 1) => Number(v.toFixed(places));
const sec = (ticks: number) => round(ticks / TICK_HZ, 2);
const max = (list: number[]) => list.reduce((a, b) => Math.max(a, b), 0);
const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

/** One tick, in rider's terms: km/h and degrees. */
/** Bottoming out from which a straight landing counts as rough: about a 4 m drop onto the flat. */
const HARD = 0.9;

export interface Row {
  t: number;
  /** Distance along the track and height, m. */
  s: number;
  y: number;
  speed: number;
  /** Nose up, and above the ground's slope. */
  pitch: number;
  pitchToGround: number;
  /** + = right. */
  lean: number;
  /** + = turning left, deg/s. */
  yaw: number;
  /** Nose left of travel. */
  slide: number;
  /** Rear wheel speed over ground speed, minus one: + spinning, -1 locked. */
  slip: number;
  frontSlip: number;
  /** Load as a share of that at rest, and share of the grip in use. */
  load: number;
  frontLoad: number;
  gripUsed: number;
  frontGripUsed: number;
  /** Suspension used, 0 to 1. */
  fork: number;
  shock: number;
  grounded: string;
  throttle: number;
  frontBrake: number;
  rearBrake: number;
  clutch: number;
  steer: number;
  leanForward: number;
  leanSide: number;
}

export interface Jump {
  t: number;
  /** Distance along the route at takeoff, m. */
  s: number;
  airTime: number;
  height: number;
  takeoff: { speed: number; angle: number; pitch: number };
  landing: {
    speed: number;
    /** Degrees between bike and ground, fore-aft and in heading. */
    pitchError: number;
    slip: number;
    bottomOut: number;
    quality: 'clean' | 'rough' | 'crash';
  } | null;
  /** Largest controls used in the air. */
  inputs: { leanForward: [number, number]; steer: number; leanSide: number; throttle: number; rearBrake: number };
}

/** How the bike answered one turn of the stick on the ground. */
export interface Turn {
  t: number;
  /** Distance along the route, m. */
  s: number;
  speed: number;
  /** Largest stick, -1 to 1. */
  steer: number;
  peakYaw: number;
  peakLean: number;
  /** Seconds from the stick moving to half and most of the peak turn rate. */
  to50: number;
  to90: number;
}

export interface Braking { t: number; from: number; to: number; distance: number; decel: number; front: number; rear: number }

/** One pass over a feature. */
export interface Pass {
  id: string;
  /** km/h. */
  entry: number;
  slowest: number;
  exit: number;
  /** Degrees: furthest nose down and up, and largest lean. */
  nose: [number, number];
  lean: number;
  /** Furthest from the centre line, m, and the most suspension used. */
  wide: number;
  fork: number;
  shock: number;
}

/** Where each feature of the test track is, as distance along it. */
const mound = (m: { start: number; up: number; top: number; down: number }) => m.start + m.up + m.top + m.down;
const { whoops: W, tabletop, doubleTakeoff, doubleLanding, berm } = TEST_TRACK;
const SPANS = [
  ['whoops', W.start, W.start + W.spacing * W.count], ['tabletop', tabletop.start, mound(tabletop)],
  ['double', doubleTakeoff.start, mound(doubleLanding)], ['berm', berm.startZ, berm.startZ + Math.PI * berm.radius],
] as const;
const spansOf = (map: MapDef) => (map.id === 'test-track' ? SPANS : []);

function passes(map: MapDef, rows: Row[], wide: number[]): Pass[] {
  return spansOf(map).flatMap(([id, from, to]) => {
    const inside = (r: Row) => r.s >= from && r.s <= to;
    const first = rows.findIndex(inside);
    if (first < 0) return [];
    let end = first;
    while (end + 1 < rows.length && inside(rows[end + 1]!)) end++;
    const span = rows.slice(first, end + 1);
    const low = (pick: (r: Row) => number) => span.reduce((a, r) => Math.min(a, pick(r)), Infinity);
    const high = (pick: (r: Row) => number) => span.reduce((a, r) => Math.max(a, pick(r)), -Infinity);
    return [{
      id, entry: round(span[0]!.speed), slowest: round(low((r) => r.speed)), exit: round(span.at(-1)!.speed),
      nose: [round(low((r) => r.pitch)), round(high((r) => r.pitch))], lean: round(high((r) => Math.abs(r.lean))),
      wide: round(wide.slice(first, end + 1).reduce((a, b) => Math.max(a, b), 0)),
      fork: round(high((r) => r.fork), 2), shock: round(high((r) => r.shock), 2),
    }];
  });
}

export interface Axis { min: number; max: number; fullShare: number; jitter: number | null }

export interface Outcome {
  seconds: number;
  /** `s` is the distance along the route, m. */
  /** `kind` is how rider and bike came apart. Missing where only the recording's own word is known. */
  crash: { at: number; reason: string; s: number; kind?: FallKind } | null;
  distance: number;
  furthest: number;
  reached: string[];
  maxSpeed: number;
  meanSpeed: number;
  jumps: Jump[];
  features: Pass[];
}

export interface AttemptReport extends Outcome {
  n: number;
  at: number;
  map: string;
  bike: string;
  assist: number;
  practising: string | null;
  end: string;
  match: { sameBuild: boolean; checked: number; exact: boolean; firstMismatch: Check['mismatch']; worstPosition: number };
  turns: Turn[];
  wheel: { maxSpin: number; spinSeconds: number; lockSeconds: number; maxSlide: number };
  braking: Braking[];
  beforeCrash: Row[] | null;
  controller: { axes: Record<string, Axis>; l2: Axis; r2: Axis } | null;
  frames: { count: number; medianMs: number; worstMs: number; slow: { t: number; ms: number }[] };
  perf: PerfSummary | null;
  marks: { kind: Mark['kind']; t: number; note: string; rows: Row[] }[];
  /** What the same controls do on the current sim, with `against`. */
  now: (Outcome & { divergedAt: number | null; maxApart: number; differences: string[] }) | null;
}

export interface Report {
  saved: string;
  browser: string;
  pad: string | null;
  note: string;
  build: { recorded: Session['build']; simNow: string };
  warnings: string[];
  attempts: AttemptReport[];
}

function rowOf(rig: Rig, ground: Ground, input: Parameters<Rig['step']>[0], tick: number, s: number): Row {
  const v = rig.sim.view;
  const forward = rotate(v.orientation, { x: 0, y: 0, z: 1 });
  const left = rotate(v.orientation, { x: 1, y: 0, z: 0 });
  const up = rotate(v.orientation, { x: 0, y: 1, z: 0 });
  const flat = Math.hypot(forward.x, forward.z) || 1;
  const n = ground.normal(v.position.x, v.position.z);
  const pitch = Math.asin(Math.max(-1, Math.min(1, forward.y)));
  const slope = Math.atan2(-(n.x * forward.x + n.z * forward.z) / flat, n.y);
  const speed = Math.hypot(v.velocity.x, v.velocity.z);
  const tyres = rig.sim.tyres;
  return {
    t: tick / TICK_HZ, s, y: v.position.y, speed: speed * 3.6,
    pitch: pitch * DEG, pitchToGround: (pitch - slope) * DEG,
    lean: Math.atan2(left.y, up.y) * DEG, yaw: 0,
    slide: speed > 2 ? wrapAngle(Math.atan2(forward.x, forward.z) - Math.atan2(v.velocity.x, v.velocity.z)) * DEG : 0,
    slip: speed > 2 || (input.throttle ?? 0) > 0.2 ? tyres.rear.slip : 0, frontSlip: speed > 2 ? tyres.front.slip : 0,
    load: tyres.rear.loadShare, frontLoad: tyres.front.loadShare, gripUsed: tyres.rear.gripUsed, frontGripUsed: tyres.front.gripUsed,
    fork: v.front.compression / rig.spec.front.suspension.travel, shock: v.rear.compression / rig.spec.rear.suspension.travel,
    grounded: `${v.front.grounded ? 'F' : '-'}${v.rear.grounded ? 'R' : '-'}`,
    throttle: input.throttle, frontBrake: input.frontBrake, rearBrake: input.rearBrake, clutch: input.clutch,
    steer: input.steer, leanForward: input.leanForward, leanSide: input.leanSide,
  };
}

const tidy = (r: Row): Row => Object.fromEntries(Object.entries(r).map(([k, v]) =>
  [k, typeof v === 'number' ? round(v, 2) : v])) as unknown as Row;
const every = (rows: Row[], from: number, to: number, step: number) => {
  const out: Row[] = [];
  for (let i = Math.max(0, from); i < Math.min(rows.length, to); i += step) out.push(tidy(rows[i]!));
  if (to <= rows.length && to > from && out.at(-1)?.t !== round(rows[to - 1]!.t, 2)) out.push(tidy(rows[to - 1]!));
  return out;
};

/** Runs an attempt and measures it. `bike` replaces the recorded one. */
function ride(attempt: Attempt, map: MapDef, recordedBuild: string, bike?: Override) {
  const { ground, route } = map;
  const rows: Row[] = [];
  const wide: number[] = [];
  let near = route.locate(attempt.start.x, attempt.start.z).s;
  const points = new Map<number, Vec3>();
  const wanted = new Set<number>();
  for (let i = 0; i < attempt.checkpoints.length; i += CHECK) wanted.add(attempt.checkpoints[i]!);
  const jumps: Jump[] = [];
  let air: (Jump & { from: number }) | null = null;
  let heading: number | null = null;
  let crashTick = -1;
  let reason = '';
  let kind: FallKind | undefined;
  let distance = 0;
  let last: { x: number; z: number } = attempt.start;
  const check = rerun(attempt, ground, ({ tick, input, step, rig, view }) => {
    const on = route.locate(view.position.x, view.position.z, near);
    near = on.s;
    const row = rowOf(rig, ground, input, tick, on.s);
    const h = Math.atan2(view.velocity.x, view.velocity.z);
    row.yaw = heading !== null && row.speed > 4 ? wrapAngle(h - heading) * TICK_HZ * DEG : 0;
    heading = h;
    rows.push(row);
    wide.push(on.off);
    if (wanted.has(tick)) points.set(tick, view.position);
    distance += Math.hypot(view.position.x - last.x, view.position.z - last.z);
    last = view.position;
    const flying = !view.front.grounded && !view.rear.grounded;
    for (const e of step.events) {
      if (e.type === 'landing' && air) {
        air.landing = {
          speed: round(row.speed), pitchError: round(e.slopeError * DEG), slip: round(e.slip * DEG),
          bottomOut: round(e.bottomOut, 2),
          quality: e.slopeError * DEG > 15 || e.slip * DEG > 15 || e.bottomOut > HARD ? 'rough' : 'clean',
        };
      }
    }
    if (view.crashed && crashTick < 0) {
      crashTick = tick;
      reason = rig.sim.crashReason ?? 'unknown';
      kind = view.fallen?.kind;
    }
    if (flying) {
      if (!air && !view.crashed)
        air = {
          from: tick, t: sec(tick), s: round(row.s), airTime: 0, height: 0, landing: null,
          takeoff: {
            speed: round(row.speed), angle: round(Math.atan2(view.velocity.y, row.speed / 3.6) * DEG), pitch: round(row.pitch),
          },
          inputs: { leanForward: [0, 0], steer: 0, leanSide: 0, throttle: 0, rearBrake: 0 },
        };
      if (air) {
        air.height = Math.max(air.height, round(view.position.y - ground.height(view.position.x, view.position.z), 2));
        const i = air.inputs;
        i.leanForward = [Math.min(i.leanForward[0], input.leanForward), Math.max(i.leanForward[1], input.leanForward)];
        for (const k of ['steer', 'leanSide'] as const) if (Math.abs(input[k]) > Math.abs(i[k])) i[k] = input[k];
        i.throttle = Math.max(i.throttle, input.throttle);
        i.rearBrake = Math.max(i.rearBrake, input.rearBrake);
      }
    } else if (air) {
      const { from, ...jump } = air;
      jump.airTime = sec(tick - from);
      if (jump.landing && crashTick >= from && tick - crashTick < TICK_HZ / 2) jump.landing.quality = 'crash';
      // Skips over bumps are not jumps.
      if (jump.airTime >= 0.25) jumps.push(jump);
      air = null;
    }
  }, recordedBuild, bike);
  // A crash can follow its landing by a few ticks.
  for (const j of jumps)
    if (j.landing && crashTick >= 0 && crashTick / TICK_HZ - (j.t + j.airTime) < 0.5 && crashTick / TICK_HZ >= j.t)
      j.landing.quality = 'crash';
  const speeds = rows.map((r) => r.speed);
  const furthest = max(rows.map((r) => r.s));
  const outcome: Outcome = {
    seconds: sec(rows.length),
    crash: crashTick < 0 ? null : { at: sec(crashTick), reason, s: round(rows[crashTick - 1]!.s), ...(kind ? { kind } : {}) },
    distance: round(distance),
    furthest: round(furthest),
    reached: spansOf(map).filter(([, , end]) => furthest > end && (rows[0]?.s ?? 0) < end).map(([id]) => id),
    maxSpeed: round(max(speeds)),
    meanSpeed: round(speeds.reduce((a, b) => a + b, 0) / Math.max(1, speeds.length)),
    jumps,
    features: passes(map, rows, wide),
  };
  return { rows, points, check, outcome, crashTick };
}

function turns(rows: Row[]): Turn[] {
  const out: Turn[] = [];
  for (let i = 1; i < rows.length; i++) {
    const side = Math.sign(rows[i]!.steer);
    // The stick leaving the middle, then going far enough to mean a turn.
    if (!(Math.abs(rows[i]!.steer) > 0.05 && Math.abs(rows[i - 1]!.steer) <= 0.05)) continue;
    let end = i;
    while (end < rows.length && Math.sign(rows[end]!.steer) === side && Math.abs(rows[end]!.steer) > 0.05) end++;
    const span = rows.slice(i, end);
    const peak = max(span.map((r) => Math.abs(r.steer)));
    if (peak >= 0.3 && span.length > TICK_HZ / 3 && span.every((r) => r.grounded !== '--') && rows[i]!.speed > 8) {
      const peakYaw = max(span.map((r) => r.yaw * side));
      const to = (share: number) => sec(span.findIndex((r) => r.yaw * side >= peakYaw * share));
      if (peakYaw > 3)
        out.push({
          t: round(rows[i]!.t, 2), s: round(rows[i]!.s), speed: round(rows[i]!.speed), steer: round(peak * side, 2),
          peakYaw: round(peakYaw), peakLean: round(max(span.map((r) => Math.abs(r.lean)))), to50: to(0.5), to90: to(0.9),
        });
    }
    i = end - 1;
  }
  return out;
}

function braking(rows: Row[]): Braking[] {
  const out: Braking[] = [];
  const on = (r: Row) => r.frontBrake > 0.1 || r.rearBrake > 0.3;
  for (let i = 0; i < rows.length; i++) {
    if (!on(rows[i]!)) continue;
    let end = i;
    while (end + 1 < rows.length && on(rows[end + 1]!)) end++;
    const a = rows[i]!;
    const b = rows[end]!;
    const time = (end - i) / TICK_HZ;
    if (time >= 0.25 && a.speed > 10) {
      let distance = 0;
      for (let k = i; k <= end; k++) distance += rows[k]!.speed / 3.6 / TICK_HZ;
      out.push({
        t: round(a.t, 2), from: round(a.speed), to: round(b.speed), distance: round(distance),
        decel: round((a.speed - b.speed) / 3.6 / time), front: round(max(rows.slice(i, end + 1).map((r) => r.frontBrake)), 2),
        rear: round(max(rows.slice(i, end + 1).map((r) => r.rearBrake)), 2),
      });
    }
    i = end;
  }
  return out;
}

/** Range, time at full, and how much the value shakes while near the middle. */
function axis(values: number[]): Axis {
  const near: number[] = [];
  for (let i = 1; i < values.length; i++)
    if (Math.abs(values[i]!) < 0.15 && Math.abs(values[i - 1]!) < 0.15) near.push((values[i]! - values[i - 1]!) ** 2);
  return {
    min: values.reduce((a, b) => Math.min(a, b), 0), max: max(values),
    fullShare: round(values.filter((v) => Math.abs(v) > 0.97).length / Math.max(1, values.length), 3),
    jitter: near.length < 20 ? null : round(Math.sqrt(near.reduce((a, b) => a + b, 0) / near.length), 4),
  };
}

function controllerUse(frames: Frame[], pad: string | null): AttemptReport['controller'] {
  if (!pad || frames.length === 0) return null;
  const names = ['leftX', 'leftY', 'rightX', 'rightY'];
  return {
    axes: Object.fromEntries(names.map((n, i) => [n, axis(frames.map((f) => f.axes[i]!))])),
    l2: axis(frames.map((f) => f.l2)),
    r2: axis(frames.map((f) => f.r2)),
  };
}

/** What the checkpoints alone say happened, for a recording this build cannot reproduce. */
function recorded(a: Attempt, { route }: MapDef): Pick<Outcome, 'crash' | 'distance' | 'furthest' | 'maxSpeed'> & { air: number } {
  const col = (name: (typeof CHECK_FIELDS)[number]) => CHECK_FIELDS.indexOf(name);
  let { x, z } = a.start;
  let distance = 0;
  let near = route.locate(x, z).s;
  let furthest = near;
  let fastest = 0;
  let air = 0;
  for (let i = 0; i + CHECK <= a.checkpoints.length; i += CHECK) {
    const at = (name: (typeof CHECK_FIELDS)[number]) => a.checkpoints[i + col(name)]!;
    distance += Math.hypot(at('x') - x, at('z') - z);
    ({ x, z } = { x: at('x'), z: at('z') });
    near = route.locate(x, z, near).s;
    furthest = Math.max(furthest, near);
    fastest = Math.max(fastest, Math.hypot(at('vx'), at('vz')) * 3.6);
    if (!at('frontGrounded') && !at('rearGrounded') && !at('crashed')) air += CHECK_EVERY;
  }
  return {
    crash: a.crash && { at: sec(a.crash.tick), reason: a.crash.reason ?? 'unknown', s: round(near) },
    distance: round(distance), furthest: round(furthest), maxSpeed: round(fastest), air: sec(air),
  };
}

type Then = Pick<Outcome, 'crash' | 'distance' | 'furthest' | 'maxSpeed'> & { jumps?: Jump[]; air?: number };
function differences(then: Then, now: Outcome): string[] {
  const out: string[] = [];
  const crash = (o: Then) => (o.crash ? `${o.crash.reason} at ${o.crash.at} s` : 'no crash');
  if (crash(then) !== crash(now)) out.push(`crash: then ${crash(then)}, now ${crash(now)}`);
  for (const [name, key, unit, by] of [
    ['distance', 'distance', 'm', 1], ['furthest point', 'furthest', 'm', 1], ['top speed', 'maxSpeed', 'km/h', 1],
  ] as const)
    if (Math.abs(then[key] - now[key]) >= by) out.push(`${name}: then ${then[key]} ${unit}, now ${now[key]} ${unit}`);
  if (!then.jumps) {
    const air = round(now.jumps.reduce((n, j) => n + j.airTime, 0), 2);
    if (Math.abs((then.air ?? 0) - air) > 0.5) out.push(`time in the air: then about ${then.air} s, now ${air} s`);
    return out;
  }
  if (then.jumps.length !== now.jumps.length) out.push(`jumps: then ${then.jumps.length}, now ${now.jumps.length}`);
  for (let i = 0; i < Math.min(then.jumps.length, now.jumps.length); i++) {
    const a = then.jumps[i]!;
    const b = now.jumps[i]!;
    const say = (j: Jump) => `${j.airTime} s air, ${j.height} m, ${j.landing ? `${j.landing.quality} (${j.landing.pitchError}° off)` : 'not landed'}`;
    if (say(a) !== say(b)) out.push(`jump ${i + 1}: then ${say(a)}; now ${say(b)}`);
  }
  return out;
}

export interface Options {
  /** Also run the controls on the current sim and compare. */
  against?: boolean;
  /** For `against`: keep the recorded bike numbers rather than today's garage. */
  recordedSpec?: boolean;
}

/**
 * The whole report. The measurements come from re-running the sim, so they are
 * what was ridden only for attempts that match their checkpoints.
 */
export function analyse(session: Session, options: Options = {}): Report {
  const warnings: string[] = [];
  const simNow = simBuild();
  const sameBuild = session.build.sim === simNow;
  if (!sameBuild)
    warnings.push(`Recorded on another build (${session.build.sim}; this is ${simNow}), so it is not checked against the ` +
      'recording. The figures show what this build does with the same controls, not what was ridden.');

  // Recordings from before there were maps do not name one: they are of the test track.
  if (session.attempts.some((a) => a.ground && a.ground.hash !== mapHash(getMap(a.ground.id))))
    warnings.push('Ridden on a different track from the one in this build, so places and surfaces may not match.');

  const attempts = session.attempts.map((a): AttemptReport => {
    const map = getMap(a.ground?.id);
    const replayed = ride(a, map, session.build.sim);
    const { rows, check, outcome, crashTick } = replayed;
    const frames = decodeFrames(a.frames);
    const times = frames.map((f) => f.dt);
    const report: AttemptReport = {
      n: a.n, at: round(a.at), map: map.id, bike: a.config.bike, assist: a.assist, practising: a.feature, end: a.end,
      match: {
        sameBuild: check.sameBuild, checked: check.checked,
        exact: check.sameBuild && !check.mismatch && check.checked === a.checkpoints.length / CHECK,
        firstMismatch: check.mismatch, worstPosition: check.worstPosition,
      },
      ...outcome,
      turns: turns(rows),
      wheel: {
        maxSpin: round(max(rows.map((r) => (r.grounded[1] === 'R' ? r.slip : 0))), 2),
        spinSeconds: sec(rows.filter((r) => r.grounded[1] === 'R' && r.slip > 0.15).length),
        lockSeconds: sec(rows.filter((r) => r.grounded[1] === 'R' && r.slip < -0.3 && r.speed > 8).length),
        maxSlide: round(max(rows.map((r) => (r.grounded !== '--' && r.speed > 8 ? Math.abs(r.slide) : 0)))),
      },
      braking: braking(rows),
      beforeCrash: crashTick < 0 ? null : every(rows, crashTick - 3 * TICK_HZ, crashTick, TICK_HZ / 10),
      controller: controllerUse(frames, session.pad),
      frames: {
        count: frames.length, medianMs: round(median(times)), worstMs: round(max(times)),
        slow: frames.filter((f) => f.dt > 25).slice(0, 20).map((f) => ({ t: sec(f.tick), ms: round(f.dt) })),
      },
      perf: summarise(a.perf),
      marks: session.marks.filter((m) => m.attempt === a.n).map((m) => ({
        kind: m.kind, t: sec(m.tick), note: m.note, rows: every(rows, m.tick - 3 * TICK_HZ, m.tick, TICK_HZ / 10),
      })),
      now: null,
    };
    if (options.against) {
      const next = ride(a, map, session.build.sim, options.recordedSpec
        ? { start: a.spec, after: (change) => change.spec }
        : { start: buildSpec(a.config).spec, after: (change) => (change.config ? buildSpec(change.config).spec : undefined) });
      let divergedAt: number | null = null;
      let apart = 0;
      for (let i = 0; i + CHECK <= a.checkpoints.length; i += CHECK) {
        const q = next.points.get(a.checkpoints[i]!);
        if (!q) break;
        const d = Math.hypot(q.x - a.checkpoints[i + 1]!, q.y - a.checkpoints[i + 2]!, q.z - a.checkpoints[i + 3]!);
        apart = Math.max(apart, d);
        if (divergedAt === null && d > 0.01) divergedAt = sec(a.checkpoints[i]!);
      }
      report.now = {
        ...next.outcome, divergedAt, maxApart: round(apart, 2),
        differences: differences(sameBuild ? outcome : recorded(a, map), next.outcome),
      };
    }
    return report;
  });
  return {
    saved: session.saved, browser: session.browser, pad: session.pad, note: session.note,
    build: { recorded: session.build, simNow }, warnings, attempts,
  };
}
