/**
 * The session recording: what the sim was fed, tick by tick, with enough to
 * start it the same way and to check that a replay matches. No DOM.
 */
import type { Push } from '../sim/bump.ts';
import type { BikeSpec, Break, RiderInput, Vec3 } from '../contracts/bike.ts';
import { pack, PACKED } from '../sim/breaks.ts';
import { TICK_HZ, type RiderPose } from '../contracts/sim.ts';
import type { PadPresetName, Tuning } from '../input/bindings.ts';
import type { MotoSim } from '../sim/index.ts';
import { ANALOG, STEPS, type Start } from './rig.ts';
import type { RideConfig } from './setup.ts';
import { addFrame, newPerf, type Drawn, type Perf } from './perf.ts';

export const FORMAT = 'moto-session';
export const VERSION = 2;
/** A state checkpoint every this many ticks. */
export const CHECK_EVERY = TICK_HZ / 4;
export const KEEP_TICKS = 20 * 60 * TICK_HZ;
const POSES: readonly RiderPose[] = ['seated', 'no-hander', 'no-footer', 'superman'];

/** Numbers per tick run: count, seven analog changes, flags. */
const RUN = 9;
/** Numbers per checkpoint. The first is the tick it was taken after. */
export const CHECK_FIELDS = [
  'tick', 'x', 'y', 'z', 'qx', 'qy', 'qz', 'qw', 'vx', 'vy', 'vz', 'steer',
  'frontCompression', 'frontSpin', 'frontGrounded', 'rearCompression', 'rearSpin', 'rearGrounded',
  'crashed', 'rpm', 'gear', 'stalled', 'charge', 'heat', 'riderX', 'riderY', 'riderZ',
  'frontLoad', 'frontSlip', 'frontSlipAngle', 'frontGripUsed', 'frontSag',
  'rearLoad', 'rearSlip', 'rearSlipAngle', 'rearGripUsed', 'rearSag',
] as const;
export const CHECK = CHECK_FIELDS.length;
/** Numbers per display frame, each stored as the change from the frame before. */
export const FRAME_FIELDS = ['tick', 'dt', 'lx', 'ly', 'rx', 'ry', 'l2', 'r2', 'buttons'] as const;
export const FRAME = FRAME_FIELDS.length;

export interface Controller { preset: PadPresetName; tuning: Tuning }

export interface Change {
  /** Takes effect before this tick. */
  tick: number;
  /** The sliders moved: the choices, and the bike that resulted. */
  config?: RideConfig;
  spec?: BikeSpec;
  /** Sim sliders moved, by path. */
  tuning?: Record<string, number>;
  controller?: Controller;
}

export type Ending = 'open' | 'crash' | 'reset' | 'rebuild';

export interface Attempt {
  n: number;
  /** Seconds from the start of the session. */
  at: number;
  config: RideConfig;
  spec: BikeSpec;
  assist: number;
  tuning: unknown;
  /** The sim sliders away from their defaults, so the same can be tried on another build. */
  sliders: Record<string, number>;
  ground: { id: string; hash: string };
  controller: Controller;
  /** The feature being practised, if any. */
  feature: string | null;
  start: Start;
  launch: Vec3 | null;
  ticks: number;
  inputs: number[];
  checkpoints: number[];
  frames: number[];
  changes: Change[];
  crash: { tick: number; reason: string | null } | null;
  end: Ending;
  /** What the bike had been through before: only to look at. Missing if nothing. */
  damage?: number[];
  /** How the computer kept up. Missing in older recordings. */
  perf?: Perf;
  /** Knocks from other riders: for each tick with one, its number and the `Push`. */
  bumps?: number[];
  /** What was broken already when it began, four numbers each (`pack` in sim/breaks.ts). Missing from before things broke. */
  broken?: number[];
  /** What others broke meanwhile: the tick it came in before, then the same four. */
  wrecks?: number[];
}

export interface Mark { attempt: number; tick: number; kind: 'bad' | 'good'; note: string }

export interface SessionMeta {
  format: typeof FORMAT;
  version: number;
  saved: string;
  browser: string;
  pad: string | null;
  /** `page` tells builds of the page apart; `sim` builds of the physics and track. */
  build: { page: string; sim: string };
  note: string;
}
export interface Session extends SessionMeta { attempts: Attempt[]; marks: Mark[] }

/** What a frame's controller looked like, unshaped. */
export interface RawPad { axes: readonly number[]; buttons: readonly number[] }

export type AttemptStart = Pick<Attempt,
  'config' | 'spec' | 'assist' | 'tuning' | 'sliders' | 'ground' | 'controller' | 'feature' | 'start' | 'launch' | 'damage' | 'broken'>;

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function stateOf(sim: MotoSim, tick: number): number[] {
  const v = sim.view;
  const p = v.powertrain;
  const q = v.orientation;
  return [
    tick, v.position.x, v.position.y, v.position.z, q.x, q.y, q.z, q.w,
    v.velocity.x, v.velocity.y, v.velocity.z, v.steerAngle,
    v.front.compression, v.front.spin, +v.front.grounded, v.rear.compression, v.rear.spin, +v.rear.grounded,
    +v.crashed, p.rpm, p.gear, +p.stalled, p.charge, p.heat, v.rider.x, v.rider.y, v.rider.z,
    ...[sim.tyres.front, sim.tyres.rear].flatMap((t) => [t.load, t.slip, t.slipAngle, t.gripUsed, t.sag]),
  ];
}

export class Recorder {
  /** Finished attempts, oldest first, each with its text ready for saving. */
  private done: { attempt: Attempt; text: string }[] = [];
  private open: Attempt | null = null;
  private count = 0;
  private lastInput: number[] = [];
  private lastFrame: number[] = [];
  private doneTicks = 0;
  private clock = 0;
  marks: Mark[] = [];
  /** Told when an attempt ends, or a mark is added to one that had. */
  onClose: ((attempt: Attempt) => void) | null = null;

  constructor(private keep = KEEP_TICKS) {}

  get attempts(): Attempt[] {
    const all = this.done.map((d) => d.attempt);
    return this.open && this.open.ticks > 0 ? [...all, this.open] : all;
  }

  begin(from: AttemptStart): void {
    this.close(this.open?.crash ? 'crash' : 'reset');
    this.open = {
      ...copy(from), n: ++this.count, at: this.clock / TICK_HZ, ticks: 0, inputs: [], checkpoints: [],
      frames: [], changes: [], crash: null, end: 'open',
    };
    this.lastInput = [];
    this.lastFrame = [];
  }

  /** Ends the attempt being recorded; one in which nothing happened is forgotten. */
  close(end: Ending): void {
    const a = this.open;
    this.open = null;
    if (!a) return;
    if (a.ticks === 0) {
      this.count--;
      return;
    }
    a.end = end;
    this.done.push({ attempt: a, text: JSON.stringify(a) });
    this.doneTicks += a.ticks;
    this.trim();
    this.onClose?.(a);
  }

  private trim(): void {
    while (this.done.length > 1 && this.doneTicks + (this.open?.ticks ?? 0) > this.keep) {
      const gone = this.done.shift()!.attempt;
      this.doneTicks -= gone.ticks;
      this.marks = this.marks.filter((m) => m.attempt !== gone.n);
    }
  }

  change(change: Omit<Change, 'tick'>): void {
    const a = this.open;
    if (!a) return;
    // A slider dragged while paused would otherwise leave a copy for every step.
    const last = a.changes.at(-1);
    if (last?.tick === a.ticks) {
      const tuning = { ...last.tuning, ...change.tuning };
      Object.assign(last, copy(change), Object.keys(tuning).length ? { tuning } : {});
    }
    else a.changes.push({ tick: a.ticks, ...copy(change) });
  }

  /** `input` must be the quantised controls the sim is about to be given; `sim` is after the step. */
  tick(input: RiderInput, sim: MotoSim, push: Push | null = null): void {
    const a = this.open;
    if (!a) return;
    if (push) (a.bumps ??= []).push(a.ticks, ...push);
    const flags = +input.shiftUp + 2 * +input.shiftDown + 4 * Math.max(0, POSES.indexOf(input.pose));
    const last = this.lastInput;
    let same = last.length > 0 && last[7] === flags;
    for (let i = 0; same && i < ANALOG.length; i++) same = Math.round(input[ANALOG[i]!] * STEPS) === last[i];
    if (same) a.inputs[a.inputs.length - RUN]!++;
    else {
      a.inputs.push(1);
      for (let i = 0; i < ANALOG.length; i++) {
        const v = Math.round(input[ANALOG[i]!] * STEPS);
        a.inputs.push(v - (last[i] ?? 0));
        last[i] = v;
      }
      a.inputs.push(flags);
      last[7] = flags;
    }
    a.ticks++;
    this.clock++;
    if (a.ticks % CHECK_EVERY === 0) {
      a.checkpoints.push(...stateOf(sim, a.ticks));
      this.trim();
    }
  }

  /** Another player broke something, before the next tick. */
  wreck(b: Break): void {
    const a = this.open;
    if (a) (a.wrecks ??= []).push(a.ticks, ...pack([b]));
  }

  /** The state after the last tick, so the very end of an attempt is checked too. */
  finalCheck(sim: MotoSim): void {
    const a = this.open;
    if (a && a.ticks > 0 && a.checkpoints.at(-CHECK) !== a.ticks) a.checkpoints.push(...stateOf(sim, a.ticks));
  }

  crashed(reason: string | null): void {
    if (this.open) this.open.crash = { tick: this.open.ticks, reason };
  }

  /** `dt` is the frame's length in ms. */
  frame(dt: number, pad: RawPad | null): void {
    const a = this.open;
    if (!a) return;
    const m = (v: number | undefined) => (Number.isFinite(v) ? Math.round(v! * STEPS) : 0);
    let mask = 0;
    for (let i = 0; i < (pad?.buttons.length ?? 0) && i < 24; i++) if (pad!.buttons[i]! > 0.5) mask |= 1 << i;
    const now = [
      a.ticks, Math.round(dt * 10), m(pad?.axes[0]), m(pad?.axes[1]), m(pad?.axes[2]), m(pad?.axes[3]),
      m(pad?.buttons[6]), m(pad?.buttons[7]), mask,
    ];
    for (let i = 0; i < FRAME; i++) a.frames.push(now[i]! - (this.lastFrame[i] ?? 0));
    this.lastFrame = now;
  }

  /** `interval` and `cpu` are this frame's times in ms; `gpu` those that came in, of frames just before. */
  worked(interval: number, cpu: number, gpu: readonly number[], drawn: Drawn): void {
    if (this.open) addFrame(this.open.perf ??= newPerf(), interval, cpu, gpu, drawn);
  }

  /** Flags the seconds just ridden. Right after a reset that means the attempt before. */
  mark(kind: Mark['kind']): Mark | null {
    const before = this.done.at(-1)?.attempt;
    const late = this.open && this.open.ticks < 2 * TICK_HZ && before;
    const a = late ? before : this.open;
    if (!a || a.ticks === 0) return null;
    const mark = { attempt: a.n, tick: a.ticks, kind, note: '' };
    this.marks.push(mark);
    if (late) this.onClose?.(a);
    return mark;
  }

  /** The whole file's text, or only the attempts numbered in `only`. */
  text(meta: Omit<SessionMeta, 'format' | 'version'>, only?: readonly number[]): string {
    const wanted = (n: number) => only === undefined || only.includes(n);
    const attempts = this.done.filter((d) => wanted(d.attempt.n)).map((d) => d.text);
    const open = this.open;
    if (open && open.ticks > 0 && wanted(open.n)) attempts.push(JSON.stringify(open));
    const marks = this.marks.filter((m) => wanted(m.attempt));
    const head = JSON.stringify({ format: FORMAT, version: VERSION, ...meta, marks });
    return `${head.slice(0, -1)},"attempts":[${attempts.join(',')}]}`;
  }
}

/** The controls of every tick of an attempt, as the sim was given them. */
export function* decodeInputs(runs: readonly number[]): Generator<RiderInput> {
  const now = [0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i + RUN <= runs.length; i += RUN) {
    for (let k = 0; k < ANALOG.length; k++) now[k]! += runs[i + 1 + k]!;
    const flags = runs[i + 8]!;
    for (let n = 0; n < runs[i]!; n++) {
      const input = {
        shiftUp: (flags & 1) !== 0, shiftDown: (flags & 2) !== 0, pose: POSES[flags >> 2] ?? 'seated',
      } as RiderInput;
      for (let k = 0; k < ANALOG.length; k++) input[ANALOG[k]!] = now[k]! / STEPS;
      yield input;
    }
  }
}

export interface Frame {
  tick: number;
  /** ms. */
  dt: number;
  /** Left stick x, y, right stick x, y. */
  axes: [number, number, number, number];
  l2: number;
  r2: number;
  buttons: number;
}

export function decodeFrames(data: readonly number[]): Frame[] {
  const now = Array.from({ length: FRAME }, () => 0);
  const out: Frame[] = [];
  for (let i = 0; i + FRAME <= data.length; i += FRAME) {
    for (let k = 0; k < FRAME; k++) now[k]! += data[i + k]!;
    const [tick, dt, lx, ly, rx, ry, l2, r2, buttons] = now as [number, number, number, number, number, number, number, number, number];
    out.push({
      tick, dt: dt / 10, axes: [lx / STEPS, ly / STEPS, rx / STEPS, ry / STEPS], l2: l2 / STEPS, r2: r2 / STEPS, buttons,
    });
  }
  return out;
}

// ---- Files -----------------------------------------------------------------

export async function gzip(text: string): Promise<Blob> {
  return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
}

/** An error whose message is fit to show to the rider. */
export class SessionError extends Error {}

export interface Opened { session: Session; problems: string[] }

const numbers = (v: unknown, stride: number): v is number[] =>
  Array.isArray(v) && v.length % stride === 0 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** What is wrong with an attempt, or null if it can be replayed. */
function fault(a: unknown): string | null {
  if (!object(a)) return 'not an object';
  if (!object(a.spec) || !object(a.spec.front) || !object(a.spec.rear) || !object(a.spec.powertrain)) return 'bike data missing';
  const start = a.start as Record<string, unknown>;
  if (!object(start) || !['x', 'y', 'z', 'heading'].every((k) => Number.isFinite(start[k]))) return 'start position missing';
  if (typeof a.assist !== 'number' || typeof a.n !== 'number' || !object(a.config)) return 'settings missing';
  if (!numbers(a.inputs, RUN)) return 'controls damaged';
  if (!numbers(a.checkpoints, CHECK)) return 'checkpoints damaged';
  if (!numbers(a.frames, FRAME)) return 'frame data damaged';
  if (a.bumps !== undefined && !numbers(a.bumps, 8)) return 'knocks from other riders damaged';
  if ((a.broken !== undefined && !numbers(a.broken, PACKED)) || (a.wrecks !== undefined && !numbers(a.wrecks, PACKED + 1))) return 'broken things damaged';
  if (!Array.isArray(a.changes)) return 'changes damaged';
  let ticks = 0;
  for (let i = 0; i < a.inputs.length; i += RUN) {
    if (!(a.inputs[i]! >= 1) || !Number.isInteger(a.inputs[i])) return 'controls damaged';
    ticks += a.inputs[i]!;
  }
  return ticks === a.ticks && ticks <= 4 * KEEP_TICKS ? null : 'length does not match its controls';
}

/** Reads a session from text. Damaged attempts are left out and listed. */
export function parseSession(text: string): Opened {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new SessionError('This file is damaged: its contents cannot be read.');
  }
  if (!object(data) || data.format !== FORMAT) throw new SessionError('This is not a ride session file.');
  if (data.version !== VERSION)
    throw new SessionError(`This session file is format version ${String(data.version)}; this page reads version ${VERSION}.`);
  if (!Array.isArray(data.attempts)) throw new SessionError('This file is damaged: it has no attempts.');
  const problems: string[] = [];
  const attempts = data.attempts.filter((a, i) => {
    const wrong = fault(a);
    if (wrong) problems.push(`Attempt ${i + 1} left out: ${wrong}.`);
    return !wrong;
  }) as Attempt[];
  const marks = (Array.isArray(data.marks) ? data.marks : []).filter((m): m is Mark =>
    object(m) && typeof m.attempt === 'number' && typeof m.tick === 'number' && (m.kind === 'bad' || m.kind === 'good'))
    .map((m) => ({ ...m, note: typeof m.note === 'string' ? m.note : '' }));
  const build = object(data.build) ? data.build : {};
  const session: Session = {
    format: FORMAT, version: VERSION, saved: String(data.saved ?? ''), browser: String(data.browser ?? ''),
    pad: typeof data.pad === 'string' ? data.pad : null,
    build: { page: String(build.page ?? '?'), sim: String(build.sim ?? '?') },
    note: typeof data.note === 'string' ? data.note : '', attempts, marks,
  };
  return { session, problems };
}

/** Reads a session file, gzipped or not. */
export async function readSession(bytes: ArrayBuffer): Promise<Opened> {
  const head = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  let text: string;
  try {
    text = head[0] === 0x1f && head[1] === 0x8b
      ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
      : new TextDecoder().decode(bytes);
  } catch {
    throw new SessionError('This file is damaged or was cut short: it will not unpack.');
  }
  return parseSession(text);
}
