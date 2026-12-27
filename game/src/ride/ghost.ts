/**
 * A lap kept to race against. It holds where the bike was, not what was pressed: the physics
 * changes from build to build, and an old lap must still go round as it was ridden.
 */
import type { MapDef, RiderState } from '../contracts/map.ts';
import { between } from '../net/interp.ts';
import { decodeSample, encodeSample, STATE_BYTES, type Sample } from '../net/protocol.ts';
import { riderState } from '../net/state.ts';
import { sagOf, type Frame } from '../render/riders.ts';
import { mapHash } from './rerun.ts';
import { DT } from './rig.ts';
import type { RideSession } from './session.ts';
import { VERGE } from './track.ts';

/** Time between samples, ms. */
const EVERY = 50;
/** Of a lap longer than four minutes only every other sample is kept, so that none takes more than 192 kB. */
const MOST = 4800;
/** Fades out over this long once home, ms. */
const FADE = 800;
/** There is no telling who is ahead before this far from the start, m. */
const AWAY = 3;

/** What of the bike the samples were taken with: later versions may weigh or measure it otherwise. */
export interface Body extends Frame { sag: { front: number; rear: number } }

export interface Ghost {
  /** Of the whole lap, s. */
  time: number;
  /** Of the map it was ridden on. */
  hash: string;
  body: Body;
  /** At least two; `time` in ms from the start of the lap. */
  samples: readonly Sample[];
}

/** As kept in the browser. */
export interface SavedGhost { v: 1; time: number; hash: string; body: Body; data: Uint8Array }

export function packGhost({ time, hash, body, samples }: Ghost): SavedGhost {
  const data = new Uint8Array(samples.length * STATE_BYTES);
  samples.forEach((s, i) => encodeSample(s, data, i * STATE_BYTES));
  return { v: 1, time, hash, body, data };
}

const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** Null for anything missing, damaged, or ridden on ground that has changed since. */
export function readGhost(saved: unknown, hash: string): Ghost | null {
  if (typeof saved !== 'object' || saved === null) return null;
  const { v, time, hash: was, body, data } = saved as Partial<SavedGhost>;
  if (v !== 1 || was !== hash || !positive(time) || !(data instanceof Uint8Array) || data.length % STATE_BYTES !== 0) return null;
  if (![body?.mass, body?.riderMass, body?.comHeight, body?.sag?.front, body?.sag?.rear].every(positive)) return null;
  const samples: Sample[] = [];
  for (let at = 0; at < data.length; at += STATE_BYTES) {
    const s = decodeSample(data, at), last = samples[samples.length - 1];
    if (!s || (last && s.time <= last.time)) return null;
    samples.push(s);
  }
  const end = samples[samples.length - 1];
  if (samples.length < 2 || Math.abs(end!.time - time * 1000) > 1) return null;
  return { time, hash, body: body!, samples };
}

/** The last sample for which `past` holds; it must hold for all before it. */
function lastOf(samples: readonly Sample[], past: (s: Sample) => boolean): number {
  let low = 0, high = samples.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (past(samples[mid]!)) low = mid;
    else high = mid - 1;
  }
  return low;
}

export interface GhostMoment {
  state: RiderState;
  /** Changes where it was put back on the track. */
  respawns: number;
  /** 1 while it rides, going to 0 once it is home. */
  strength: number;
}

/** Where the ghost is at a lap time in s; null once it is gone. */
export function ghostAt({ samples }: Ghost, lapTime: number): GhostMoment | null {
  const time = Math.max(0, lapTime * 1000);
  const i = lastOf(samples, (s) => s.time <= time), a = samples[i]!, b = samples[i + 1];
  if (b) {
    const { state, respawns } = between(a, b, Math.max(a.time, time));
    return { state, respawns, strength: 1 };
  }
  // Home: it rolls on while it fades.
  const over = time - a.time;
  if (over >= FADE) return null;
  const { position: p, velocity: v } = a.state, on = over / 1000;
  return {
    state: { ...a.state, position: { x: p.x + v.x * on, y: p.y + v.y * on, z: p.z + v.z * on } },
    respawns: a.respawns, strength: 1 - over / FADE,
  };
}

/** Seconds behind the ghost (+) or ahead of it (-) at the same place on the route; null close to the start. */
export function gapTo({ samples }: Ghost, distance: number, lapTime: number): number | null {
  if (distance < samples[0]!.distance + AWAY) return null;
  // The distance never falls along a lap, so this is when the ghost left here for good.
  const i = lastOf(samples, (s) => s.distance <= distance), a = samples[i]!, b = samples[i + 1];
  const time = b ? a.time + ((distance - a.distance) / (b.distance - a.distance)) * (b.time - a.time) : a.time;
  return lapTime - time / 1000;
}

/** Takes down the lap being ridden. It only reads the session. */
export class LapTape {
  private samples: Sample[] = [];
  private every = EVERY;
  private map: MapDef | null = null;
  private bike = '';
  private parts: object | null = null;
  /** From the start line, and all on one bike. */
  private whole = false;
  private body!: Body;
  /** Along the route, counted on through the line, m; and the furthest so far. */
  private along = 0;
  private furthest = 0;

  /** How far round the rider was, and when, s. Null with no lap to compare. */
  get last(): { distance: number; time: number } | null {
    const s = this.samples[this.samples.length - 1];
    return this.whole && s ? { distance: this.along, time: s.time / 1000 } : null;
  }

  /** Call before every tick. */
  tick(session: RideSession): void {
    const { lapTime, map, config } = session;
    // Only a lap that has just begun stands at exactly nothing.
    if (lapTime === 0) this.begin(session);
    if (map !== this.map || config.bike !== this.bike || config.parts !== this.parts) this.whole = false;
    if (this.whole && (lapTime === 0 || lapTime * 1000 + DT * 500 >= this.samples[this.samples.length - 1]!.time + this.every))
      this.take(session, lapTime);
  }

  private begin({ map, config, spec, fromLine, sim }: RideSession): void {
    this.samples = [];
    this.every = EVERY;
    this.map = map;
    this.bike = config.bike;
    this.parts = config.parts;
    this.whole = fromLine;
    this.body = { mass: spec.mass, riderMass: spec.riderMass, comHeight: spec.comHeight, sag: sagOf(spec) };
    const { x, z } = sim.view.position, { closed, length } = map.route, { s } = map.route.locate(x, z, 0);
    // Just before the line is less than nothing.
    this.along = this.furthest = closed && s > length / 2 ? s - length : s;
  }

  private take(session: RideSession, time: number): void {
    const { sim: { view: { position: { x, z } } }, respawns } = session;
    const { route } = session.map, { closed, length } = route;
    const { s, off } = route.locate(x, z, closed ? ((this.along % length) + length) % length : this.along);
    // Far off the track, or on a shortcut, nothing counts, just as for the lap itself.
    if (off <= route.halfWidth(s) + VERGE && !session.progress.cut)
      this.along = closed ? s + length * Math.round((this.along - s) / length) : s;
    this.furthest = Math.max(this.furthest, this.along);
    if (this.samples.length >= MOST) {
      this.samples = this.samples.filter((_, i) => i % 2 === 0);
      this.every *= 2;
    }
    this.samples.push({ time: Math.round(time * 1000), state: riderState(session), respawns: respawns & 0xff, lap: 0, distance: this.furthest });
  }

  /** Call when a lap of `time` seconds has just ended. Null if it was not a whole one. */
  finish(session: RideSession, time: number): Ghost | null {
    const { map, samples } = this;
    if (!this.whole || !map || map !== session.map || this.bike !== session.config.bike) return null;
    // The last regular sample may be only a moment old.
    if (samples.length > 1 && samples[samples.length - 1]!.time >= Math.round(time * 1000)) samples.pop();
    this.take(session, time);
    this.whole = false;
    return this.samples.length < 2 ? null : { time, hash: mapHash(map), body: this.body, samples: this.samples };
  }
}
