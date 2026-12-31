import { POSES } from '../src/contracts/sim.ts';
import { describe, expect, it } from 'vitest';
import type { RiderState } from '../src/contracts/map.ts';
import { isLocalHost, parseAddress } from '../src/net/address.ts';
import { ClockSync } from '../src/net/clock.ts';
import { GONE_AFTER, MIN_DELAY, RemoteTrack } from '../src/net/interp.ts';
import {
  decodeBatch, decodeSample, encodeSample, parseMessage, STATE_BYTES, TYPE_STATES, type Sample,
} from '../src/net/protocol.ts';
import { History, order, RouteProgress } from '../src/net/race.ts';
import { getMap, MAPS } from '../src/maps/index.ts';
import { riderState, viewOfState } from '../src/net/state.ts';
import { RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { createOnline } from '../src/net/online.ts';

const state = (over: Partial<RiderState> = {}): RiderState => ({
  position: { x: 1.5, y: 2.25, z: -3 }, orientation: { x: 0, y: 0, z: 0, w: 1 }, velocity: { x: 0, y: 0, z: 20 },
  rider: { x: 0.1, y: -0.2, z: 0.3 }, steer: 0.4, front: 0.12, rear: 0.2, frontAngle: 1, rearAngle: 6,
  frontGrounded: true, rearGrounded: true, rearSpin: 3, rpm: 9000, throttle: 1, pose: 'superman', crashed: false,
  ...over,
});
const sample = (time: number, over: Partial<RiderState> = {}, respawns = 1): Sample =>
  ({ time, state: state(over), respawns, lap: 2, distance: -6.5 });

describe('the state record', () => {
  it('survives the round trip to within its steps', () => {
    const q = { x: 0.1, y: -0.7, z: 0.2, w: -Math.sqrt(1 - 0.54) };
    const bytes = encodeSample(sample(123456, { orientation: q, position: { x: -812.3, y: 40.01, z: 5000.7 } }));
    expect(bytes).toHaveLength(STATE_BYTES);
    const out = decodeSample(bytes)!;
    expect(out).toMatchObject({ time: 123456, respawns: 1, lap: 2, distance: -6.5 });
    expect(out.state.position.x).toBeCloseTo(-812.3, 2);
    expect(out.state.position.z).toBeCloseTo(5000.7, 2);
    // The same turn, whichever sign.
    const o = out.state.orientation;
    expect(Math.abs(o.x * q.x + o.y * q.y + o.z * q.z + o.w * q.w)).toBeGreaterThan(0.99999);
    expect(out.state.velocity.z).toBeCloseTo(20, 2);
    expect(out.state.rider.y).toBeCloseTo(-0.2, 2);
    expect(out.state.rpm).toBeGreaterThan(8900);
    expect(out.state).toMatchObject({ pose: 'superman', frontGrounded: true, crashed: false });
  });

  it('carries every pose, and in a fall how it is', () => {
    for (const pose of POSES) expect(decodeSample(encodeSample(sample(1, { pose })))!.state).toMatchObject({ pose, crashed: false });
    const down = decodeSample(encodeSample(sample(1, { pose: 'tail-whip', crashed: true, fall: 'high-side' as never })))!;
    expect(down.state.crashed).toBe(true);
  });

  it('turns nonsense into numbers and refuses short or far-fetched records', () => {
    const bad = encodeSample(sample(1, { position: { x: NaN, y: Infinity, z: 1e12 }, rpm: -5, pose: 'nope' }));
    expect(decodeSample(bad)).toBeNull();
    const out = decodeSample(encodeSample(sample(1, { steer: NaN, pose: 'nope', frontAngle: NaN })))!;
    expect(out.state).toMatchObject({ steer: 0, pose: 'seated', frontAngle: 0 });
    expect(decodeSample(new Uint8Array(STATE_BYTES - 1))).toBeNull();
    // Any bytes at all give finite numbers or nothing.
    for (let i = 0; i < 500; i++) {
      const noise = Uint8Array.from({ length: STATE_BYTES }, (_, k) => (i * 131 + k * 29 + ((i * k) % 251)) & 255);
      const got = decodeSample(noise);
      if (got) expect(JSON.stringify(got)).not.toContain('null');
    }
  });

  it('reads a batch and ignores a damaged one', () => {
    const batch = new Uint8Array(1 + 2 * (STATE_BYTES + 1));
    batch[0] = TYPE_STATES;
    batch[1] = 3;
    encodeSample(sample(10), batch, 2);
    batch[2 + STATE_BYTES] = 5;
    encodeSample(sample(11), batch, 3 + STATE_BYTES);
    expect(decodeBatch(batch).map((b) => [b.id, b.sample.time])).toEqual([[3, 10], [5, 11]]);
    expect(decodeBatch(batch.subarray(0, 20))).toEqual([]);
  });

  it('checks the shape of messages', () => {
    const room = { t: 'room', host: 1, phase: 'lobby', mode: 'free', map: 'a', laps: 1, race: null, players: [] };
    expect(parseMessage(JSON.stringify(room))).not.toBeNull();
    for (const bad of ['{', '[]', '{"t":"x"}', JSON.stringify({ ...room, players: [{ id: 'x' }] }),
      JSON.stringify({ ...room, race: {} })])
      expect(parseMessage(bad)).toBeNull();
  });
});

describe('interpolation', () => {
  /** Riding straight at 20 m/s, sampled at 30 Hz, each arriving `transit(i)` ms late. */
  function run(transit: (i: number) => number, frames = 240, drop: (i: number) => boolean = () => false) {
    const track = new RemoteTrack();
    const queue = Array.from({ length: 200 }, (_, i) => i).filter((i) => !drop(i))
      .map((i) => ({ at: (i * 1000) / 30 + transit(i), s: sample((i * 1000) / 30, { position: { x: 0, y: 0, z: (20 * i) / 30 } }) }));
    const errors: number[] = [];
    let last = 0;
    let backwards = 0;
    for (let f = 0; f < frames; f++) {
      const now = f * (1000 / 60);
      // Over TCP a late one holds back those behind it.
      while (queue.length && queue[0]!.at <= now) track.push(queue.shift()!.s, now);
      const shown = track.show(now, 1000 / 60);
      if (!shown || now < 1000) continue;
      errors.push(Math.abs(shown.state.position.z - (20 * shown.time) / 1000));
      if (shown.state.position.z < last - 0.01) backwards++;
      last = shown.state.position.z;
    }
    return { track, worst: Math.max(...errors), backwards };
  }

  it('stays near 100 ms behind on a good network and is exact', () => {
    const { track, worst } = run(() => 5);
    expect(track.delay).toBeLessThan(MIN_DELAY + 10);
    expect(worst).toBeLessThan(0.02);
  });

  it('waits longer when arrivals are uneven, and bridges a gap', () => {
    const uneven = run((i) => 40 + ((i * 37) % 80));
    expect(uneven.track.delay).toBeGreaterThan(130);
    expect(uneven.track.delay).toBeLessThan(220);
    expect(uneven.worst).toBeLessThan(0.3);
    expect(uneven.backwards).toBe(0);
    expect(run(() => 5, 240, (i) => i >= 60 && i < 66).worst).toBeLessThan(0.05);
  });

  it('jumps on a respawn and does not glide', () => {
    const track = new RemoteTrack();
    for (let i = 0; i < 20; i++)
      track.push(sample(i * 33, { position: { x: i < 10 ? 0 : 100, y: 0, z: 0 } }, i < 10 ? 1 : 2), i * 33);
    for (let now = 300; now < 600; now += 7) {
      const x = track.show(now, 0)!.state.position.x;
      expect(x === 0 || x === 100).toBe(true);
    }
  });

  it('turns wheels the way the speed says and hides a silent rider', () => {
    const track = new RemoteTrack();
    // 30 m/s: the wheel turns 3 rad between samples, past half way.
    for (let i = 0; i < 5; i++)
      track.push(sample(i * 33, { velocity: { x: 0, y: 0, z: 30 }, frontAngle: (i * 4) % (2 * Math.PI) }), i * 33);
    const half = track.show(16.5 + MIN_DELAY, 0)!.state.frontAngle;
    expect(half).toBeCloseTo(2, 0);
    expect(track.show(132 + GONE_AFTER + 1, 16)).toBeNull();
  });
});

describe('the clock', () => {
  it('takes its value from the quickest round trip', () => {
    const clock = new ClockSync();
    clock.seed(5000, 100);
    clock.sample(1000, 6000 + 150, 1300); // slow and lopsided
    clock.sample(2000, 7010, 2020);
    clock.sample(3000, 8100, 3200);
    expect(clock.now(4000)).toBeCloseTo(9000, 0);
  });
});

describe('race positions', () => {
  const map = getMap('test-track');

  it('has room for eight behind the line', () => {
    expect(map.grid).toHaveLength(8);
    for (const g of map.grid) expect(map.route.locate(g.x, g.z).s).toBeLessThan(0);
  });

  it('counts ground ridden in order, not cut across, and laps of a closed route', () => {
    const ring = {
      length: 100, closed: true, checkpoints: [0], halfWidth: () => 5,
      at: (s: number) => ({ x: s, z: 0, heading: 0 }),
      locate: (x: number, z: number) => ({ s: ((x % 100) + 100) % 100, off: Math.abs(z) }),
    };
    const p = new RouteProgress(ring);
    p.reset(95, 0);
    expect(p.distance).toBe(-5);
    for (let x = 100; x <= 230; x += 10) p.update(x, 0);
    expect(p.distance).toBe(130);
    expect(p.lap(3)).toBe(2);
    expect(p.finished(2)).toBe(false);
    p.update(280, 0); // too far in one step
    p.update(250, 30); // off the track
    expect(p.distance).toBe(130);
    for (let x = 240; x <= 400; x += 10) p.update(x, 0);
    expect(p.finished(3)).toBe(true);
  });

  it('follows a respawn back and orders the field', () => {
    const p = new RouteProgress(map.route);
    p.reset(0, 0);
    for (let z = 0; z <= 90; z += 10) p.update(0, z);
    p.update(0, 0, true);
    expect(p.distance).toBe(0);
    expect(order([
      { id: 1, distance: 50, time: null }, { id: 2, distance: 700, time: 61 },
      { id: 3, distance: 80, time: null }, { id: 4, distance: 700, time: 60 },
    ]).map((r) => r.id)).toEqual([4, 2, 3, 1]);
  });

  it('turns a gap in metres into seconds', () => {
    const h = new History();
    for (let t = 0; t <= 10; t += 0.5) h.add(t * 10, t);
    expect(h.timeAt(55)).toBeCloseTo(5.5);
    expect(h.timeAt(101)).toBeNull();
  });
});

describe('addresses', () => {
  it('accepts only this network', () => {
    expect(parseAddress('192.168.1.20')).toEqual({ url: 'ws://192.168.1.20:8000/ws', host: '192.168.1.20:8000', web: 'http://192.168.1.20:8000' });
    expect(parseAddress(' http://Theos-Air.local:8003/#join ')).toMatchObject({ host: 'theos-air.local:8003' });
    for (const ok of ['10.1.2.3', '172.31.0.1', 'localhost', '169.254.3.4', 'macbook']) expect(isLocalHost(ok)).toBe(true);
    for (const no of ['8.8.8.8', '172.32.0.1', 'example.com', '192.168.1.300', ''])
      expect('error' in parseAddress(no)).toBe(true);
  });

  it('joins the host its page came from the same way, whatever it is called', () => {
    const page = { protocol: 'https:', host: 'games.home-net.example' };
    expect(parseAddress('games.home-net.example', page))
      .toEqual({ url: 'wss://games.home-net.example/ws', host: 'games.home-net.example', web: 'https://games.home-net.example' });
    expect(parseAddress('192.168.1.20:8000', { protocol: 'http:', host: '192.168.1.20:8000' })).toMatchObject({ url: 'ws://192.168.1.20:8000/ws' });
    // A browser lets a secure page open nothing else, and another name is as strange as ever.
    expect(parseAddress('192.168.1.20', page)).toHaveProperty('error');
    expect(parseAddress('elsewhere.example', { protocol: 'http:', host: 'games.home-net.example' })).toHaveProperty('error');
    expect(parseAddress('', { protocol: 'file:', host: '' })).toHaveProperty('error');
    expect([isLocalHost('100.101.2.3'), isLocalHost('100.128.0.1'), isLocalHost('100.63.0.1')]).toEqual([true, false, false]);
  });
});

describe('single player and the start line', () => {
  it('opens no connection until asked', () => {
    let opened = 0;
    const online = createOnline({
      mapId: () => 'test-track', useMap: () => true, place: () => {}, raceStarting: () => {},
    }, { key: () => 'k', socket: () => { opened++; throw new Error('no'); } });
    const session = new RideSession(getMap('test-track'), defaultConfig());
    const input = {
      throttle: 1, frontBrake: 0, rearBrake: 0, clutch: 0, steer: 0, leanForward: 0, leanSide: 0,
      shiftUp: false, shiftDown: false, pose: 'seated' as const,
    };
    expect(online.controls(input, session.spec)).toBe(input);
    expect(online.frame({ state: state(), respawns: 1, bike: 'bike-gas-125' }, 16)).toEqual([]);
    expect(online.active).toBe(false);
    expect(opened).toBe(0);
    expect(online.join('example.com', { name: 'a', colour: 1 })).toContain('not on your local network');
    expect(opened).toBe(0);
  });

  it.each(['bike-gas-125', 'bike-gas-450', 'bike-electric-mx'])('holds %s still on the grid with the throttle open', (id) => {
    const config = { ...defaultConfig(), bike: id };
    const session = new RideSession(getMap('test-track'), config);
    const gas = session.spec.powertrain.kind === 'gas';
    session.placeAt(1.5, -3, 0);
    const held = { throttle: gas ? 1 : 0, frontBrake: 1, rearBrake: 1, clutch: 1, steer: 0, leanForward: 0, leanSide: 0,
      shiftUp: false, shiftDown: false, pose: 'seated' as const };
    for (let i = 0; i < 240 * 5; i++) session.tick(held);
    const p = session.sim.view.position;
    expect(Math.hypot(p.x - 1.5, p.z + 3)).toBeLessThan(0.15);
    expect(session.sim.view.crashed).toBe(false);
  });
});

describe('a race as one player sees it', () => {
  it('lines up on its grid place, holds until GO, and reports the finish once', () => {
    const sent: (string | Uint8Array)[] = [];
    const placed: number[] = [];
    let time = 1000;
    let line!: { onopen: () => void; onmessage: (e: { data: string }) => void };
    const map = getMap('test-track');
    const online = createOnline({
      mapId: () => map.id, useMap: () => true, place: (p) => placed.push(p.x), raceStarting: () => {},
    }, {
      key: () => 'key-12345678', now: () => time,
      socket: () => (line = {
        binaryType: '', readyState: 1, bufferedAmount: 0, send: (d: string | Uint8Array) => sent.push(d),
        close: () => {}, onopen: null, onclose: null, onerror: null, onmessage: null,
      } as never),
    });
    expect(online.join('192.168.1.2', { name: 'me', colour: 1 })).toBeNull();
    line.onopen();
    const say = (m: object) => line.onmessage({ data: JSON.stringify(m) });
    say({ t: 'welcome', v: 1, id: 2, now: 0, addresses: [] });
    const player = (id: number) => ({ id, name: 'p', colour: 1, bike: 'b', ping: 0, ready: false, online: true, away: false, distance: 0 });
    say({ t: 'room', host: 1, phase: 'countdown', mode: 'race', map: map.id, laps: 1, players: [player(1), player(2)],
      race: { n: 1, startAt: 3000, endsAt: 0, racers: [{ id: 1, slot: 0 }, { id: 2, slot: 1 }], finished: [], results: [] } });
    expect(placed).toEqual([map.grid[1]!.x]);
    expect(online.holding).toBe(true);
    time += 4500;
    expect(online.holding).toBe(false);
    const ride = (z: number, x = map.grid[1]!.x) =>
      online.frame({ state: state({ position: { x, y: 0, z } }), respawns: 1, bike: 'bike-gas-125' }, 40);
    for (let z = -3; z < 40; z += 20) ride(z);
    // Up the straight and round in steps a bike could make.
    for (let s = 40; s <= map.route.length + 1; s += 20) ride(map.route.at(s).z, map.route.at(s).x);
    const end = map.route.at(map.route.length + 0.5);
    ride(end.z, end.x);
    ride(end.z, end.x);
    const finishes = sent.filter((d) => typeof d === 'string' && d.includes('"finish"'));
    expect(finishes).toHaveLength(1);
    expect(online.myTime).toBeCloseTo(1.5, 1);
    online.leave();
    expect(online.active).toBe(false);
  });
});

it('tells the room how the bike looks: at once on joining, and later when it has settled', () => {
  const sent: { t: string; look?: string }[] = [];
  let time = 1000, line!: { onopen: () => void; onmessage: (e: { data: string }) => void };
  const map = getMap('test-track');
  const online = createOnline({ mapId: () => map.id, useMap: () => true, place: () => {}, raceStarting: () => {} }, {
    key: () => 'key-12345678', now: () => time,
    socket: () => (line = {
      binaryType: '', readyState: 1, bufferedAmount: 0, send: (d: string | Uint8Array) => void (typeof d === 'string' && sent.push(JSON.parse(d) as never)),
      close: () => {}, onopen: null, onclose: null, onerror: null, onmessage: null,
    } as never),
  });
  const looks = () => sent.filter((m) => m.look !== undefined).map((m) => m.look);
  const frame = () => online.frame({ state: state(), respawns: 1, bike: 'bike-gas-125' }, 16);
  online.setLook('1.b1');
  online.join('192.168.1.2', { name: 'me', colour: 1 });
  line.onopen();
  line.onmessage({ data: JSON.stringify({ t: 'welcome', v: 1, id: 2, now: 0, addresses: [] }) });
  expect(looks()).toEqual(['1.b1']);
  for (const look of ['1.b2', '1.b3', '1.b4']) {
    online.setLook(look);
    time += 300;
    frame();
  }
  expect(looks()).toEqual(['1.b1']);
  time += 1500;
  frame();
  frame();
  expect(looks()).toEqual(['1.b1', '1.b4']);
  online.leave();
});

describe('what a RiderState means', () => {
  it('is the sim\'s own view of the bike, there and back through the wire', () => {
    const session = new RideSession(getMap('test-track'), defaultConfig());
    const drive = { throttle: 1, frontBrake: 0, rearBrake: 0, clutch: 0, steer: 0.2, leanForward: 0, leanSide: 0,
      shiftUp: false, shiftDown: false, pose: 'seated' as const };
    for (let i = 0; i < 480; i++) session.tick(drive);
    const view = session.sim.view;
    const sent = riderState(session);
    // The centre of mass, not the model origin on the ground.
    expect(sent.position).toEqual(view.position);
    expect(sent.position.y - session.current.origin.y).toBeGreaterThan(0.4);
    expect(sent.front).toBe(view.front.compression);
    expect(sent.rearAngle).toBe(view.rear.spin);
    const got = decodeSample(encodeSample({ time: 1, state: sent, respawns: 0, lap: 1, distance: 0 }))!.state;
    const back = viewOfState(got, session.spec);
    for (const k of ['x', 'y', 'z'] as const) {
      expect(back.position[k]).toBeCloseTo(view.position[k], 2);
      expect(back.velocity[k]).toBeCloseTo(view.velocity[k], 1);
      expect(back.rider[k]).toBeCloseTo(view.rider[k], 1);
    }
    expect(back.steerAngle).toBeCloseTo(view.steerAngle, 1);
    for (const end of ['front', 'rear'] as const) {
      expect(back[end].compression).toBeCloseTo(view[end].compression, 2);
      const turned = back[end].spin - view[end].spin;
      expect(Math.abs(turned - 2 * Math.PI * Math.round(turned / (2 * Math.PI)))).toBeLessThan(0.02);
      expect(back[end].grounded).toBe(view[end].grounded);
    }
    expect(Math.abs(back.powertrain.rpm - view.powertrain.rpm)).toBeLessThan(33);
    expect(got.rearSpin).toBeCloseTo(sent.rearSpin, 0);
    expect(got.throttle).toBe(1);
  });
});

describe.each(MAPS.map((m) => m.id))('race positions on %s', (id) => {
  const map = getMap(id);
  const { route } = map;
  const at = (p: RouteProgress, s: number) => {
    const q = route.at(s);
    p.update(q.x, q.z);
  };

  it('counts a lap ridden from the grid, once round and not before', () => {
    for (const g of map.grid) {
      const p = new RouteProgress(route);
      p.reset(g.x, g.z);
      expect(p.distance).toBeLessThan(0);
      expect(p.distance).toBeGreaterThan(-15);
    }
    const p = new RouteProgress(route);
    p.reset(map.grid[0]!.x, map.grid[0]!.z);
    for (let s = 0; s < route.length - 10; s += 5) {
      at(p, s);
      expect(p.distance).toBeCloseTo(s, -1);
      expect(p.finished(1)).toBe(false);
    }
    for (let s = route.length - 10; s <= route.length + 2; s += 2) at(p, s);
    expect(p.finished(1)).toBe(true);
  });

  it('gives nothing for cutting across to another part of the track', () => {
    // Every place where riding straight over would gain a good stretch.
    let tried = 0;
    for (let a = 0; a < route.length - 80; a += 7)
      for (let b = a + 60; b < route.length - 5; b += 7) {
        const from = route.at(a), to = route.at(b);
        if (Math.hypot(to.x - from.x, to.z - from.z) > 30) continue;
        const p = new RouteProgress(route);
        p.reset(from.x, from.z, a);
        for (let t = 0; t <= 1.001; t += 0.05) p.update(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t);
        for (let s = b; s <= b + 10; s += 5) at(p, s);
        expect(p.distance, `cut from ${a} to ${b}`).toBeLessThan(a + 45);
        tried++;
      }
    if (route.closed) expect(tried).toBeGreaterThan(0);
  });
});

describe('rejoining a race part way round', () => {
  it('resets from the checkpoint already passed, not from the start', () => {
    const map = getMap('pine-ridge');
    const session = new RideSession(map, defaultConfig());
    const cp = map.route.checkpoints[2]!;
    const point = map.route.at(cp);
    session.placeAt(point.x, point.z, point.heading, cp);
    session.respawn();
    expect(session.sim.view.position.x).toBeCloseTo(point.x, 0);
    expect(session.sim.view.position.z).toBeCloseTo(point.z, 0);
  });
});

it('measures a gap by the latest time round after a rider is put back', () => {
  const h = new History();
  for (let d = 0; d <= 100; d += 10) h.add(d, d / 10);
  // A fall at 100 m, back to the checkpoint at 50 m, and on again from there.
  for (let d = 50; d <= 100; d += 10) h.add(d, 40 + d / 10);
  expect(h.timeAt(80)).toBe(48);
  expect(h.timeAt(30)).toBe(3);
  // Rolling back a little is not a fall.
  h.add(99, 60);
  expect(h.timeAt(100)).toBe(50);
});

it('where a fallen rider lies is told to within a step, near the bike and far from it', () => {
  for (const body of [{ x: 0.3, y: -0.4, z: 1.1 }, { x: -9, y: 1.5, z: 4 }, { x: 40, y: -12, z: 70 }]) {
    const { state } = decodeSample(encodeSample(sample(1, { crashed: true, fall: 'low side', body, throttle: 1 })))!;
    const step = Math.max(...Object.values(body).map(Math.abs)) / 127 + 0.005;
    for (const k of ['x', 'y', 'z'] as const) expect(Math.abs(state.body![k] - body[k])).toBeLessThanOrEqual(step);
    expect(state.rider).toEqual({ x: 0, y: 0, z: 0 });
    expect(state.throttle).toBe(0);
  }
  expect(decodeSample(encodeSample(sample(1, { crashed: true, fall: 'low side' })))!.state.body).toBeUndefined();
  expect(decodeSample(encodeSample(sample(1, {})))!.state.body).toBeUndefined();
});
