/**
 * What goes over the wire. Control messages are JSON text; positions are a
 * fixed 40-byte binary record, so eight players fit in under 10 kB/s each way.
 * `host.py` in the MotoX Host app knows the record's size and where `distance` sits.
 */
import { FALL_KINDS } from '../contracts/bike.ts';
import type { RiderState } from '../contracts/map.ts';
import { POSES, type RiderPose } from '../contracts/sim.ts';

export const PROTOCOL = 1;
export const STATE_BYTES = 40;
export const SEND_HZ = 30;
export const TYPE_STATE = 1;
export const TYPE_STATES = 2;

/** One rider at one moment on the host's clock. */
export interface Sample {
  /** ms on the host's clock. */
  time: number;
  state: RiderState;
  respawns: number;
  lap: number;
  /** Ridden along the route since the start line, m; negative behind it. */
  distance: number;
}

const TAU = Math.PI * 2;
/** The pose of one who is in the house, and where in the record they tell about it. */
const INDOORS = 31, HOME_AT = 23, HOME_BYTES = 11;
const STEER = 1.5;
const BIG = Math.SQRT1_2;

const int = (v: number, low: number, high: number) =>
  Number.isFinite(v) ? Math.min(high, Math.max(low, Math.round(v))) : 0;

/** Smallest three: the largest part is left out and worked back from the rest. */
function packQuat(q: RiderState['orientation']): number {
  const parts = [q.x, q.y, q.z, q.w].map((v) => (Number.isFinite(v) ? v : 0));
  const length = Math.hypot(...parts) || 1;
  let top = 0;
  for (let i = 1; i < 4; i++) if (Math.abs(parts[i]!) > Math.abs(parts[top]!)) top = i;
  const sign = parts[top]! < 0 ? -1 : 1;
  let out = top;
  for (let i = 0; i < 4; i++)
    if (i !== top) out = out * 1024 + int(((parts[i]! * sign) / length / BIG + 1) * 511, 0, 1022);
  return out;
}

function unpackQuat(packed: number): RiderState['orientation'] {
  const rest = [Math.floor(packed / 2 ** 20), Math.floor(packed / 1024), packed]
    .map((v) => ((v % 1024) / 511 - 1) * BIG);
  const top = Math.floor(packed / 2 ** 30) % 4;
  const left = Math.sqrt(Math.max(0, 1 - rest.reduce((sum, v) => sum + v * v, 0)));
  const parts = [...rest];
  parts.splice(top, 0, left);
  const length = Math.hypot(...parts) || 1;
  const [x, y, z, w] = parts.map((v) => v / length) as [number, number, number, number];
  return { x, y, z, w };
}

export function encodeSample(s: Sample, out = new Uint8Array(STATE_BYTES), at = 0): Uint8Array {
  const v = new DataView(out.buffer, out.byteOffset + at, STATE_BYTES);
  const { state: r } = s;
  const i24 = (o: number, value: number) => {
    v.setUint16(o, value & 0xffff, true);
    v.setUint8(o + 2, (value >> 16) & 0xff);
  };
  v.setUint32(0, int(s.time, 0, 0xffffffff), true);
  (['x', 'y', 'z'] as const).forEach((k, i) => i24(4 + i * 3, int(r.position[k] * 256, -0x800000, 0x7fffff)));
  v.setUint32(13, packQuat(r.orientation), true);
  (['x', 'y', 'z'] as const).forEach((k, i) => v.setInt16(17 + i * 2, int(r.velocity[k] * 100, -32767, 32767), true));
  // A rider who is off the bike has no place on it and no hand on the gas: then these say where they
  // are, in steps, half centimeters each, that get longer the further they lie from the bike.
  const { body } = r, steps = r.crashed && body ? int(Math.ceil((200 * Math.max(...Object.values(body).map(Math.abs))) / 127), 1, 255) : 0;
  (['x', 'y', 'z'] as const).forEach((k, i) => v.setInt8(23 + i, steps ? int((body![k] * 200) / steps, -127, 127) : r.crashed ? 0 : int(r.rider[k] * 100, -127, 127)));
  v.setInt8(26, int((r.steer / STEER) * 127, -127, 127));
  v.setUint8(27, int(r.front * 400, 0, 255));
  v.setUint8(28, int(r.rear * 400, 0, 255));
  const angle = (a: number) => (Number.isFinite(a) ? Math.round((((a % TAU) + TAU) % TAU) * (256 / TAU)) % 256 : 0);
  v.setUint8(29, angle(r.frontAngle));
  v.setUint8(30, angle(r.rearAngle));
  v.setInt8(31, int(r.rearSpin * 4, -127, 127));
  v.setUint8(32, int(r.rpm / 64, 0, 255));
  v.setUint8(33, r.crashed ? steps : int(r.throttle * 255, 0, 255));
  const home = r.home?.length === HOME_BYTES && !r.crashed ? r.home : null;
  const pose = home ? INDOORS : Math.max(0, POSES.indexOf(r.pose as RiderPose));
  v.setUint8(34, (r.frontGrounded ? 1 : 0) | (r.rearGrounded ? 2 : 0) | (r.crashed ? 4 : 0) |
    ((pose & 3) << 3) |
    // The top three say how a rider falls, or for one who does not the rest of the pose.
    ((r.crashed ? (r.fall ? FALL_KINDS.indexOf(r.fall) + 1 : 0) : pose >> 2) << 5));
  // How the parts of a parked bike stand is of no interest: these bytes tell what its rider does indoors.
  home?.forEach((b, i) => v.setUint8(HOME_AT + i, b & 255));
  v.setUint8(35, s.respawns & 0xff);
  v.setUint8(36, int(s.lap, 0, 255));
  i24(37, int((s.distance + 1000) * 16, 0, 0xffffff));
  return out;
}

/** Null if the record is cut short or plainly nonsense. */
export function decodeSample(data: Uint8Array, at = 0): Sample | null {
  if (at < 0 || data.length < at + STATE_BYTES) return null;
  const v = new DataView(data.buffer, data.byteOffset + at, STATE_BYTES);
  const u24 = (o: number) => v.getUint16(o, true) + v.getUint8(o + 2) * 65536;
  const i24 = (o: number) => (u24(o) << 8) >> 8;
  const vec = (read: (i: number) => number) => ({ x: read(0), y: read(1), z: read(2) });
  const position = vec((i) => i24(4 + i * 3) / 256);
  if (Math.abs(position.x) > 20000 || Math.abs(position.y) > 2000 || Math.abs(position.z) > 20000) return null;
  const flags = v.getUint8(34);
  const crashed = (flags & 4) !== 0, fall = crashed ? FALL_KINDS[(flags >> 5) - 1] : undefined;
  const pose = ((flags >> 3) & 3) + (crashed ? 0 : (flags >> 5) * 4), indoors = pose === INDOORS;
  const home = indoors ? Array.from({ length: HOME_BYTES }, (_, i) => v.getUint8(HOME_AT + i)) : undefined;
  return {
    time: v.getUint32(0, true),
    respawns: v.getUint8(35),
    lap: v.getUint8(36),
    distance: u24(37) / 16 - 1000,
    state: {
      position,
      orientation: unpackQuat(v.getUint32(13, true)),
      velocity: vec((i) => v.getInt16(17 + i * 2, true) / 100),
      rider: indoors || crashed ? { x: 0, y: 0, z: 0 } : vec((i) => v.getInt8(23 + i) / 100),
      steer: indoors ? 0 : (v.getInt8(26) / 127) * STEER,
      front: indoors ? 0.06 : v.getUint8(27) / 400,
      rear: indoors ? 0.06 : v.getUint8(28) / 400,
      frontAngle: indoors ? 0 : v.getUint8(29) * (TAU / 256),
      rearAngle: indoors ? 0 : v.getUint8(30) * (TAU / 256),
      rearSpin: indoors ? 0 : v.getInt8(31) / 4,
      rpm: indoors ? 0 : v.getUint8(32) * 64,
      throttle: indoors || crashed ? 0 : v.getUint8(33) / 255,
      frontGrounded: (flags & 1) !== 0,
      rearGrounded: (flags & 2) !== 0,
      crashed,
      pose: indoors ? 'indoors' : POSES[pose] ?? 'seated',
      ...(home ? { home } : {}),
      ...(fall ? { fall } : {}),
      ...(crashed && v.getUint8(33) > 0 ? { body: vec((i) => (v.getInt8(23 + i) * v.getUint8(33)) / 200) } : {}),
    },
  };
}

/** A batch from the host: each record with the player it belongs to. */
export function decodeBatch(data: Uint8Array): { id: number; sample: Sample }[] {
  const out: { id: number; sample: Sample }[] = [];
  if (data[0] !== TYPE_STATES || (data.length - 1) % (STATE_BYTES + 1) !== 0) return out;
  for (let at = 1; at < data.length; at += STATE_BYTES + 1) {
    const sample = decodeSample(data, at + 1);
    if (sample) out.push({ id: data[at]!, sample });
  }
  return out;
}

export function stateMessage(sample: Sample): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(STATE_BYTES + 1);
  out[0] = TYPE_STATE;
  encodeSample(sample, out, 1);
  return out;
}

// ---- Control messages from the host ----------------------------------------

export interface PlayerInfo {
  id: number;
  name: string;
  colour: number;
  bike: string;
  /** How bike and rider look, as `readLook` in ride/looks.ts has it; an older host never sends it. */
  look?: string;
  /** Round trip to the host, ms. */
  ping: number;
  ready: boolean;
  /** False once the connection has dropped; the place is kept for a while. */
  online: boolean;
  /** Connected but sending nothing, as a hidden tab does. */
  away: boolean;
  distance: number;
}

export type Phase = 'lobby' | 'countdown' | 'racing' | 'results';
export type Mode = 'free' | 'race';

/** What the host tells a page that has not joined yet. No riders: no game. */
export interface GameOn { riders: string[]; host: string; mode: Mode; map: string; laps: number; racing: boolean }

export function parseGame(value: unknown): GameOn | null {
  if (!isObject(value)) return null;
  const ok = Array.isArray(value.riders) && value.riders.every((r) => typeof r === 'string') && typeof value.host === 'string' &&
    (value.mode === 'free' || value.mode === 'race') && typeof value.map === 'string' && num(value.laps) && typeof value.racing === 'boolean';
  return ok ? (value as unknown as GameOn) : null;
}

export interface ResultRow { id: number; name: string; colour: number; time: number | null }

export interface Race {
  /** Counts races, so a new one is noticed. */
  n: number;
  /** ms on the host's clock: GO. */
  startAt: number;
  endsAt: number;
  racers: { id: number; slot: number }[];
  finished: { id: number; time: number }[];
  results: ResultRow[];
}

export interface Room {
  host: number;
  phase: Phase;
  mode: Mode;
  map: string;
  laps: number;
  /** Bikes push each other; missing from an older host, which is as on. */
  bump?: boolean;
  race: Race | null;
  players: PlayerInfo[];
}

export type HostMessage =
  | ({ t: 'room' } & Room)
  | {
    t: 'welcome'; v: number; id: number; now: number; addresses: string[];
    /** The version of the game the host serves. */
    build?: string | null;
    /** This player is on the hosting computer. */
    local?: boolean;
    /** Proves who is sending when rides are uploaded. */
    upload?: string | null;
  }
  /**
   * Things on the map that are broken, four numbers each as `pack` in sim/breaks.ts makes them:
   * news, or with `all` the whole list. `w` counts how often everything was set up again.
   * An older host never sends it; then nobody's breaks are shared.
   */
  | { t: 'broken'; w: number; map: string; all: boolean; list: number[] }
  /** The host is about to stop: last rides, please. */
  | { t: 'stopping' }
  | { t: 'sync'; c: number; s: number };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const list = <T>(v: unknown, ok: (x: Record<string, unknown>) => boolean): v is T[] =>
  Array.isArray(v) && v.length <= 32 && v.every((x) => isObject(x) && ok(x));

/** Checks the shape of what arrives before any of it is used. */
export function parseMessage(text: string): HostMessage | null {
  let m: unknown;
  try {
    m = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(m)) return null;
  if (m.t === 'sync') return num(m.c) && num(m.s) ? (m as unknown as HostMessage) : null;
  if (m.t === 'stopping') return { t: 'stopping' };
  if (m.t === 'welcome') {
    const ok = num(m.id) && num(m.now) && Array.isArray(m.addresses) && m.addresses.every((a) => typeof a === 'string');
    return ok ? (m as unknown as HostMessage) : null;
  }
  if (m.t === 'broken') {
    const { list: things } = m;
    const ok = num(m.w) && typeof m.map === 'string' && typeof m.all === 'boolean' && Array.isArray(things) &&
      things.length % 4 === 0 && things.length <= 20_000 && things.every((v) => Number.isInteger(v) && v >= 0 && v <= 65535);
    return ok ? (m as unknown as HostMessage) : null;
  }
  if (m.t !== 'room') return null;
  const player = (p: Record<string, unknown>) => num(p.id) && typeof p.name === 'string' && num(p.colour) &&
    typeof p.bike === 'string' && num(p.ping) && num(p.distance);
  if (!num(m.host) || !['lobby', 'countdown', 'racing', 'results'].includes(m.phase as string) ||
    (m.mode !== 'free' && m.mode !== 'race') || typeof m.map !== 'string' || !num(m.laps) ||
    !list<PlayerInfo>(m.players, player)) return null;
  const r = m.race;
  if (r !== null && !(isObject(r) && num(r.n) && num(r.startAt) && num(r.endsAt) &&
    list(r.racers, (x) => num(x.id) && num(x.slot)) && list(r.finished, (x) => num(x.id) && num(x.time)) &&
    list(r.results, (x) => num(x.id) && typeof x.name === 'string' && num(x.colour) && (x.time === null || num(x.time)))))
    return null;
  return m as unknown as HostMessage;
}
