/**
 * Multiplayer without any page: the room as this player sees it, the race, and
 * the other riders. Nothing here opens a connection until `join` is called, so
 * single player is untouched.
 */
import type { BikeSpec, Break, RiderInput } from '../contracts/bike.ts';
import type { MapDef, RemoteRider, RiderState, TrackPoint } from '../contracts/map.ts';
import { add } from '../sim/math.ts';
import { getMap, MAPS } from '../maps/index.ts';
import { BIKES } from '../garage/bikes.ts';
import { pack, PACKED, unpack } from '../sim/breaks.ts';
import type { Other as Bump } from '../sim/bump.ts';
import { parseAddress } from './address.ts';
import { createClient, type Client, type SocketLike, type Status } from './client.ts';
import { RemoteTrack } from './interp.ts';
import { PROTOCOL, SEND_HZ, type HostMessage, type Mode, type PlayerInfo, type Room, type Sample } from './protocol.ts';
import { History, order, RouteProgress, type Standing } from './race.ts';

/** What multiplayer needs from the game it is added to. */
export interface NetGame {
  /** The map being ridden. */
  mapId(): string;
  /** Switches ground, scene and bike to a map; false if this build has no such map. */
  useMap(id: string): boolean;
  /** Stands the bike at a point, at rest; `passed` m round the route if not at the start. */
  place(point: TrackPoint, passed?: number): void;
  /** A countdown has begun: get the menu out of the way. */
  raceStarting(): void;
  /** The host is about to stop. */
  stopping?(): void;
  /** Someone broke something, or this rider's own break as the host has it. */
  wrecked?(b: Break): void;
  /** All that is broken on this map, as `pack` makes it: nothing else is. */
  adopt?(packed: readonly number[]): void;
}

/** This computer's own ride at this moment. */
export interface OwnRide {
  state: RiderState;
  /** Counts up whenever the bike is put somewhere else. */
  respawns: number;
  bike: string;
  /** On a shortcut that does not count. */
  cut?: boolean;
}

export interface Profile { name: string; colour: number }

export interface OnlineOptions {
  build?: string;
  /** Lasts as long as the tab: who this player is when coming back. */
  key: () => string;
  socket?: (url: string) => SocketLike;
  now?: () => number;
}

export interface Row extends Standing {
  name: string;
  colour: number;
  me: boolean;
  /** s behind (+) or ahead (-) of this player, if both are racing and it is known. */
  gap: number | null;
  /** Straight-line distance, m, when seen. */
  away: number | null;
}

interface Other { track: RemoteTrack; history: History; latest: Sample | null; position: RiderState['position'] | null }

const SEND_EVERY = 1000 / SEND_HZ;
/** Between messages about things broken, ms, and things in one: the host allows few messages. */
const BREAKS_EVERY = 200, BREAKS_MOST = 64;
/** A look is passed on when it has stayed the same for so long, ms: trying them on is nobody else's business. */
const LOOK_SETTLES = 1200;
/** No newer word of a rider than this and they cannot be bumped, ms. */
const STALE = 700;
/** Within this a rider is carried forward to now in full, and beyond the second not at all, m. */
const NEAR = [8, 18] as const;

/** A rider's state carried forward by its age, the less the further off they are. */
export function nowOf(state: RiderState, age: number, from: RiderState['position']): RiderState {
  const t = Math.min(0.3, Math.max(0, age));
  if (t === 0 || state.crashed) return state;
  const { position: p, velocity: v } = state;
  const fly = state.frontGrounded || state.rearGrounded ? 0 : 4.9 * t * t;
  const dx = v.x * t, dy = v.y * t - fly, dz = v.z * t;
  const far = Math.hypot(p.x + dx - from.x, p.z + dz - from.z);
  const share = Math.min(1, Math.max(0, (NEAR[1] - far) / (NEAR[1] - NEAR[0])));
  return share === 0 ? state : { ...state, position: { x: p.x + dx * share, y: p.y + dy * share, z: p.z + dz * share } };
}

export function createOnline(game: NetGame, options: OnlineOptions) {
  const now = options.now ?? (() => performance.now());
  let client: Client | null = null;
  let status: Status | 'off' = 'off';
  let why = '';
  let room: Room | null = null;
  let me = 0;
  let addresses: string[] = [];
  let host = '';
  let web = '';
  let profile: Profile = { name: 'Rider', colour: 0x1f6f8b };
  let bike = 'bike-gas-125';
  let look = '', toldLook = '', lookAt = -Infinity;
  const others = new Map<number, Other>();
  let solid: Bump[] = [];
  let mine = new History();
  let progress: RouteProgress | null = null;
  let progressMap = '';
  let lastRespawns = -1;
  let lastDistance = 0;
  let lastPosition: RiderState['position'] | null = null;
  /** The race this page has lined up for, by its start: numbers begin again if the host restarts. */
  let raced = -1;
  let myTime: number | null = null;
  let finishSent = false;
  let due = 0;
  let hostBuild = '';
  let local = false;
  let upload = '';
  let stopping = false;
  let frames = 0;
  let framed = 0;
  let listener = () => {};
  /** What is broken as the host has it, by thing, or null while the host says nothing about that. */
  let mess: { w: number; map: string; things: Map<number, Break> } | null = null;
  let pending: Break[] = [];
  let told = -Infinity;

  const mapNow = (): MapDef | null => (room && MAPS.some((m) => m.id === room!.map) ? getMap(room.map) : null);
  const serverNow = () => client?.now() ?? 0;
  const racing = () => !!room?.race && (room.phase === 'countdown' || room.phase === 'racing') &&
    room.race.startAt === raced && room.race.racers.some((r) => r.id === me);
  const raceTime = () => (room?.race ? serverNow() - room.race.startAt : 0);
  const holding = () => racing() && raceTime() < 0;

  function useProgress(map: MapDef): RouteProgress {
    if (!progress || progressMap !== map.id) {
      progress = new RouteProgress(map.route);
      progressMap = map.id;
      if (lastPosition) progress.reset(lastPosition.x, lastPosition.z);
    }
    return progress;
  }

  /** Puts this bike on the grid, or back where it had got to after a reload. */
  function lineUp(next: Room): void {
    const map = mapNow();
    const race = next.race;
    if (!map || !race) return;
    const slot = race.racers.find((r) => r.id === me)?.slot;
    if (slot === undefined) return;
    raced = race.startAt;
    // Already home before a reload, perhaps.
    myTime = race.finished.find((f) => f.id === me)?.time ?? null;
    finishSent = false;
    mine = new History();
    for (const other of others.values()) other.history = new History();
    game.raceStarting();
    const gone = next.players.find((p) => p.id === me)?.distance ?? 0;
    const along = useProgress(map);
    let point = map.grid[slot % map.grid.length]!;
    if (next.phase === 'racing' && gone > 20) {
      const { length, checkpoints } = map.route;
      const s = gone % length;
      const back = checkpoints.reduce((best, c) => (c <= s ? c : best), 0);
      point = map.route.at(back);
      game.place(point, back);
      along.reset(point.x, point.z, gone - s + back);
    } else {
      game.place(point);
      along.reset(point.x, point.z);
    }
  }

  const adopt = () => {
    if (mess && mess.map === game.mapId()) game.adopt?.(pack([...mess.things.values(), ...pending]));
  };
  function onBroken(m: Extract<HostMessage, { t: 'broken' }>): void {
    if (m.all) {
      // Those made before everything was set up again are gone; those the host has not heard of yet are not.
      if (mess?.w !== m.w || mess.map !== m.map) pending = [];
      mess = { w: m.w, map: m.map, things: new Map() };
    }
    if (!mess || mess.w !== m.w) return;
    for (let i = 0; i < m.list.length; i += PACKED) {
      const b = unpack(m.list, i, 0);
      mess.things.delete(b.n);
      mess.things.set(b.n, b);
      if (!m.all && mess.map === game.mapId()) game.wrecked?.(b);
    }
    if (m.all) adopt();
  }

  function onRoom(next: Room): void {
    room = next;
    const from = game.mapId();
    if (next.map !== game.mapId() && !game.useMap(next.map))
      why = `This copy of the game does not have the map "${next.map}". Everyone needs the same version.`;
    if (game.mapId() !== from) adopt();
    for (const id of others.keys()) if (!next.players.some((p) => p.id === id && p.online)) others.delete(id);
    const race = next.race;
    if (race && (next.phase === 'countdown' || next.phase === 'racing') && race.startAt !== raced) lineUp(next);
  }

  function onMessage(m: HostMessage): void {
    if (m.t === 'welcome') {
      if (m.id !== me) raced = -1;
      me = m.id;
      addresses = m.addresses;
      others.clear();
      finishSent = false;
      hostBuild = m.build ?? '';
      local = m.local === true;
      upload = typeof m.upload === 'string' ? m.upload : '';
      stopping = false;
    } else if (m.t === 'room') onRoom(m);
    else if (m.t === 'broken') onBroken(m);
    else if (m.t === 'stopping') {
      stopping = true;
      game.stopping?.();
    }
    listener();
  }

  function onSamples(batch: { id: number; sample: Sample }[], arrived: number): void {
    for (const { id, sample } of batch) {
      if (id === me) continue;
      let other = others.get(id);
      if (!other) others.set(id, (other = { track: new RemoteTrack(), history: new History(), latest: null, position: null }));
      other.track.push(sample, arrived);
      other.latest = sample;
      if (room?.race && sample.time >= room.race.startAt)
        other.history.add(sample.distance, (sample.time - room.race.startAt) / 1000);
    }
  }

  function standings(): Row[] {
    if (!room) return [];
    const inRace = room.race ? new Set(room.race.racers.map((r) => r.id)) : null;
    const times = new Map(room.race?.finished.map((f) => [f.id, f.time / 1000]));
    if (myTime !== null) times.set(me, myTime / 1000);
    const riders = room.players.filter((p) => (inRace ? inRace.has(p.id) : p.online));
    const distanceOf = (p: PlayerInfo) =>
      p.id === me ? lastDistance : (others.get(p.id)?.latest?.distance ?? p.distance);
    const t = raceTime() / 1000;
    const rows = riders.map((p): Row => {
      const other = others.get(p.id);
      let gap: number | null = null;
      const distance = distanceOf(p);
      if (p.id !== me && room!.phase === 'racing' && t > 0 && other?.latest) {
        if (distance > lastDistance) {
          const at = other.history.timeAt(lastDistance);
          if (at !== null) gap = -(t - at);
        } else {
          const at = mine.timeAt(distance);
          if (at !== null) gap = (other.latest.time - room!.race!.startAt) / 1000 - at;
        }
      }
      const seen = other?.position;
      return {
        id: p.id, name: p.name, colour: p.colour, me: p.id === me, distance, time: times.get(p.id) ?? null, gap,
        away: seen && lastPosition ? Math.hypot(seen.x - lastPosition.x, seen.z - lastPosition.z) : null,
      };
    });
    const rank = order(rows).map((s) => s.id);
    return rows.sort((a, b) => rank.indexOf(a.id) - rank.indexOf(b.id));
  }

  return {
    set onChange(f: () => void) { listener = f; },
    get status() { return status; },
    get active() { return status !== 'off' && status !== 'stopped'; },
    get why() { return stopping ? 'Hosting is being stopped.' : why; },
    /** This player is on the hosting computer, so may stop it. */
    get local() { return local; },
    /** Where this player's rides go, once the host has said. */
    get upload() { return upload && web ? { url: `${web}/ride`, token: upload } : null; },
    /** True if the host serves another version of the game than this page. */
    get otherVersion() {
      const mine = options.build?.split('.')[0];
      return status === 'open' && !!hostBuild && !!mine && hostBuild !== mine;
    },
    shutdown: () => client?.send({ t: 'shutdown' }),
    get room() { return room; },
    get me() { return me; },
    /** The host's time, s, the same for everyone in the room; null when alone. */
    get clock() { return room && status === 'open' ? serverNow() / 1000 : null; },
    /** The addresses the host says others can use. */
    get addresses() { return addresses; },
    get host() { return host; },
    /** Its page, to open in a browser. */
    get web() { return web; },
    get isHost() { return !!room && room.host === me; },
    get holding() { return holding(); },
    get racing() { return racing(); },
    get raceTime() { return raceTime() / 1000; },
    get myTime() { return myTime === null ? null : myTime / 1000; },
    get lap() { return progress && room ? progress.lap(room.laps) : 1; },
    get distance() { return lastDistance; },
    standings,
    serverNow,

    /** Returns what is wrong with the address, or null once connecting. */
    join(address: string, who: Profile, starts = false): string | null {
      const parsed = parseAddress(address, globalThis.location);
      if ('error' in parsed) return (why = parsed.error);
      this.leave();
      profile = who;
      host = parsed.host;
      web = parsed.web;
      client = createClient({
        url: parsed.url, socket: options.socket, now,
        hello: () => {
          toldLook = look;
          const start = starts;
          // Coming back after a dropped line is not starting again.
          starts = false;
          return { v: PROTOCOL, key: options.key(), ...profile, bike, look, map: game.mapId(), build: options.build, ...(start && { start }) };
        },
        message: onMessage,
        samples: onSamples,
        status: (next, text) => {
          status = next;
          why = text;
          if (next !== 'open') {
            // Others are not shown while cut off; the room is asked for again.
            others.clear();
            if (next === 'stopped') room = null;
          }
          listener();
        },
      });
      return null;
    },
    leave(): void {
      client?.stop();
      client = null;
      room = null;
      others.clear();
      status = 'off';
      why = '';
      me = 0;
      raced = -1;
      mess = null;
      pending = [];
      hostBuild = upload = '';
      local = stopping = false;
      listener();
    },
    setProfile(who: Profile): void {
      profile = who;
      client?.send({ t: 'profile', ...who });
    },
    /** How this player's bike looks, for the others. */
    setLook(text: string): void {
      if (text === look) return;
      look = text;
      lookAt = now();
    },
    ready: (ready: boolean) => client?.send({ t: 'ready', ready }),
    setup: (mode: Mode, map: string, laps: number, bump?: boolean) => client?.send({ t: 'setup', mode, map, laps, bump }),
    /** The host's pick of map, if this player is the host and no race is on. */
    chooseMap(id: string): boolean {
      if (!room || room.host !== me || (room.phase !== 'lobby' && room.phase !== 'results')) return false;
      client?.send({ t: 'setup', mode: room.mode, map: id, laps: getMap(id).route.closed ? getMap(id).laps : 1 });
      return true;
    },
    /** True if everyone in the room sees the same things broken. */
    get shares() { return mess !== null; },
    /** This rider broke something. */
    broke(b: Break): void {
      if (mess && mess.map === game.mapId()) pending.push(b);
    },
    /** Sets everything up again for everyone: the host may, between races. */
    mend: () => client?.send({ t: 'mend' }),
    start: () => client?.send({ t: 'start' }),
    abort: () => client?.send({ t: 'abort' }),

    /** The controls to give the sim: held on the line until GO. */
    controls(raw: RiderInput, spec: BikeSpec): RiderInput {
      if (!holding()) return raw;
      return {
        ...raw, throttle: spec.powertrain.kind === 'gas' ? raw.throttle : 0, frontBrake: 1, rearBrake: 1,
        clutch: 1, shiftUp: false, shiftDown: false, leanForward: 0, leanSide: 0,
      };
    },

    /** Call once a frame: sends this ride, and gives the others to draw. */
    frame(ride: OwnRide, dt: number): RemoteRider[] {
      lastPosition = ride.state.position;
      if (ride.bike !== bike) {
        bike = ride.bike;
        client?.send({ t: 'profile', bike });
      }
      if (look !== toldLook && status === 'open' && now() - lookAt > LOOK_SETTLES) {
        toldLook = look;
        client?.send({ t: 'profile', look });
      }
      const map = mapNow();
      if (!client || !room || !map) return [];
      // Followed even while the line is down, or the bike would seem to have jumped.
      const along = useProgress(map);
      const respawned = ride.respawns !== lastRespawns;
      lastRespawns = ride.respawns;
      if (!ride.cut) along.update(ride.state.position.x, ride.state.position.z, respawned);
      lastDistance = along.distance;
      if (status !== 'open') return [];
      // The host's log wants to know how this computer keeps up.
      frames++;
      framed += dt;
      if (framed >= 10_000) {
        client.send({ t: 'stats', fps: (1000 * frames) / framed });
        frames = framed = 0;
      }
      if (mess && pending.length > 0 && now() - told > BREAKS_EVERY) {
        told = now();
        client.send({ t: 'broke', w: mess.w, list: pack(pending.splice(0, BREAKS_MOST)) });
      }
      const t = raceTime();
      if (racing() && room.phase !== 'results' && t > 0) {
        mine.add(along.distance, t / 1000);
        if (myTime === null && t > 1000 && along.finished(room.laps)) myTime = Math.round(t);
        if (myTime !== null && !finishSent && !room.race!.finished.some((f) => f.id === me)) {
          finishSent = true;
          client.send({ t: 'finish', race: room.race!.n, time: myTime });
        }
      }
      due += dt;
      if (due >= SEND_EVERY - 1) {
        due = Math.min(SEND_EVERY, Math.max(0, due - SEND_EVERY));
        client.sendState({
          time: client.now(), state: ride.state, respawns: ride.respawns,
          lap: along.lap(room.laps), distance: along.distance,
        });
      }
      const time = client.now();
      const out: RemoteRider[] = [];
      const bumps = room.bump !== false;
      solid = [];
      for (const p of room.players) {
        const other = others.get(p.id);
        if (p.id === me || !other) continue;
        const shown = other.track.show(time, dt);
        other.position = shown?.state.position ?? null;
        if (!shown) continue;
        const spec = BIKES.get(p.bike) ?? BIKES.get('bike-gas-125')!;
        // Near enough to touch, a rider is shown where they must be by now, not where they
        // were last heard of: else two side by side would each see the other far behind.
        const state = bumps ? nowOf(shown.state, (time - shown.time) / 1000, ride.state.position) : shown.state;
        other.position = state.position;
        out.push({ id: p.id, name: p.name, colour: p.colour, look: p.look, spec, state, respawns: shown.respawns });
        // One who has stopped sending is a ghost until they are heard again.
        // Nor is the bike of one who is in the house in anyone's way at the door.
        if (bumps && !holding() && !state.home && other.latest && time - other.latest.time < STALE)
          solid.push({
            id: p.id, position: state.position, velocity: state.velocity, orientation: state.orientation,
            rider: state.rider, crashed: state.crashed, respawns: shown.respawns, mass: spec.mass + spec.riderMass,
            ...(state.body ? { lying: add(state.position, state.body) } : {}),
          });
      }
      return out;
    },
    /** The riders that can be bumped into, as of the last `frame`. */
    get solid(): readonly Bump[] { return status === 'open' ? solid : []; },
    /** For tests: how far in the past each rider is shown, ms. */
    delays: () => new Map([...others].map(([id, o]) => [id, o.track.delay])),
  };
}
export type Online = ReturnType<typeof createOnline>;
