import '../src/ride/same-math.ts';
import { expect, test } from 'vitest';
import type { MapDef } from '../src/contracts/map.ts';
import { getMap } from '../src/maps/index.ts';
import { STATE_BYTES } from '../src/net/protocol.ts';
import { ghostFade, GhostView } from '../src/render/ghost.ts';
import { sagOf, standingPoint } from '../src/render/riders.ts';
import { gapTo, ghostAt, LapTape, packGhost, readGhost, type Ghost } from '../src/ride/ghost.ts';
import { mapHash } from '../src/ride/rerun.ts';
import { Rival, type GhostStore } from '../src/ride/rival.ts';
import { DT, RideSession } from '../src/ride/session.ts';
import { loadRival, RIVAL_KEY, saveRival } from '../src/ride/settings.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { Vector3 } from 'three';

const idle = {
  throttle: 0, frontBrake: 0, rearBrake: 0, clutch: 0, steer: 0, leanForward: 0,
  leanSide: 0, shiftUp: false, shiftDown: false, pose: 'seated' as const,
};
const track = getMap('test-track'), loop = getMap('pine-ridge');
const hash = mapHash(track);
const real = (map = track) => new RideSession(map, defaultConfig());

/** Slides a bike round the route at a steady speed after `wait` seconds, without the physics. */
function glide(map: MapDef, speed: number, rival: Rival | LapTape, seconds: number, wait = 0, session = real(map), from = 0) {
  const state = session.sim.view;
  let position = state.position;
  Object.defineProperty(session, 'sim', { value: { view: new Proxy(state, { get: (t, k) => (k === 'position' ? position : t[k as keyof typeof t]) }) }, configurable: true });
  const total = Math.round(seconds / DT);
  for (let i = 0; i < total; i++) {
    session.lapTime = i * DT;
    const p = map.route.at((from + speed * Math.max(0, session.lapTime - wait)) % map.route.length);
    position = { x: p.x, y: 1, z: p.z };
    rival.tick(session);
  }
  const p = map.route.at((from + speed * (seconds - wait)) % map.route.length);
  position = { x: p.x, y: 1, z: p.z };
  session.lapTime = seconds;
  return session;
}
function ridden(speed = 20, seconds = 10, wait = 0, map = track): Ghost {
  const tape = new LapTape();
  return tape.finish(glide(map, speed, tape, seconds, wait), seconds)!;
}

const memory = (kept = new Map<string, unknown>()): GhostStore & { kept: Map<string, unknown> } => ({
  kept, load: async (key) => kept.get(key), save: async (key, value) => void kept.set(key, value),
});
const settle = () => new Promise((done) => setTimeout(done, 5));

test('a lap plays back where it was ridden, also after saving', () => {
  const s = real(), tape = new LapTape();
  const seen: { time: number; at: { x: number; y: number; z: number } }[] = [];
  for (let i = 0; i < 9 / DT; i++) {
    tape.tick(s);
    if (i % 37 === 5) seen.push({ time: s.lapTime, at: s.current.origin });
    s.tick({ ...idle, throttle: 0.7 });
  }
  const ghost = tape.finish(s, s.lapTime)!;
  expect(ghost.samples.length).toBeGreaterThan(9 * 19);
  expect(ghost.body.sag).toEqual(sagOf(s.spec));
  const saved = structuredClone(packGhost(ghost));
  expect(saved.data.length).toBe(ghost.samples.length * STATE_BYTES);
  for (const g of [ghost, readGhost(saved, hash)!]) {
    const out = { x: 0, y: 0, z: 0 };
    for (const { time, at } of seen) {
      standingPoint(ghostAt(g, time)!.state, g.body, out);
      expect(Math.hypot(out.x - at.x, out.y - at.y, out.z - at.z)).toBeLessThan(0.05);
    }
  }
});

test('recording leaves the ride as it was', () => {
  const a = real(), b = real(), tape = new LapTape();
  for (let i = 0; i < 4 / DT; i++) {
    tape.tick(a);
    for (const s of [a, b]) s.tick({ ...idle, throttle: 0.8 });
  }
  expect(a.sim.view.position).toEqual(b.sim.view.position);
});

test('at the end it fades and is gone', () => {
  const g = ridden();
  expect(ghostAt(g, -0.01)!.strength).toBe(1);
  expect(ghostAt(g, 9.9)!.strength).toBe(1);
  expect(ghostAt(g, 10.4)!.strength).toBeCloseTo(0.5);
  expect(ghostAt(g, 11)).toBeNull();
});

test('a long lap stays small', () => {
  const g = ridden(1, 500);
  expect(packGhost(g).data.length).toBeLessThan(200_000);
  expect(g.samples[g.samples.length - 1]!.time).toBe(500_000);
  // Also one that ends just when it is thinned out.
  for (const n of [4799, 4800, 4801]) expect(readGhost(packGhost(ridden(1, n / 20)), hash)).not.toBeNull();
  expect(ghostAt(g, 400)!.state.position.z).toBeCloseTo(track.route.at(400).z, 1);
});

test('the gap is taken at the same place on the route', () => {
  // Stood still for a second, then 20 m/s.
  const g = ridden(20, 10, 1);
  expect(gapTo(g, 1, 0.5)).toBeNull();
  expect(gapTo(g, 100, 6)).toBeCloseTo(0, 1);
  expect(gapTo(g, 100, 7.5)).toBeCloseTo(1.5, 1);
  expect(gapTo(g, 100, 5)).toBeCloseTo(-1, 1);
});

test('the distance counts on through the line of a closed track', () => {
  const { length } = loop.route, tape = new LapTape();
  const s = glide(loop, 20, tape, length / 20, 0, real(loop), 5);
  const g = tape.finish(s, length / 20)!;
  expect(g.samples[0]!.distance).toBeCloseTo(5, 0);
  expect(g.samples[g.samples.length - 1]!.distance).toBeCloseTo(length + 5, 0);
});

test('only a whole lap on one bike from the line counts', () => {
  const tape = new LapTape();
  const spot = real();
  spot.startAt(track.spots[1]!.id);
  expect(tape.finish(glide(track, 20, tape, 5, 0, spot), 5)).toBeNull();
  const swapped = glide(track, 20, tape, 5);
  swapped.config = { ...swapped.config, bike: 'bike-gas-450' };
  tape.tick(swapped);
  expect(tape.finish(swapped, 5)).toBeNull();
});

test('damaged, foreign and outdated saves are dropped', () => {
  const good = packGhost(ridden());
  expect(readGhost(good, hash)).not.toBeNull();
  const shuffled = good.data.slice();
  shuffled.copyWithin(STATE_BYTES * 5, 0, STATE_BYTES);
  for (const bad of [
    null, undefined, 'x', 7, {}, { ...good, v: 2 }, { ...good, time: NaN }, { ...good, time: 9 }, { ...good, body: undefined },
    { ...good, body: { ...good.body, mass: 'heavy' } }, { ...good, data: [1, 2] }, { ...good, data: good.data.slice(0, 90) },
    { ...good, data: new Uint8Array(0) }, { ...good, data: shuffled },
  ]) expect(readGhost(bad, hash)).toBeNull();
  expect(readGhost(good, 'another map')).toBeNull();
});

test('the fastest lap is kept and found again', async () => {
  const store = memory();
  const rival = new Rival(true, store);
  const lap = (seconds: number) => rival.lap(glide(track, 20, rival, seconds), seconds);
  lap(10);
  expect(rival.ghost!.time).toBe(10);
  lap(12);
  expect(rival.ghost!.time).toBe(10);
  lap(9);
  await settle();
  expect(rival.ghost!.time).toBe(9);

  const later = new Rival(true, store), s = real();
  expect(later.now(s, 1)).toBeNull();
  await settle();
  expect(later.now(s, 1)!.strength).toBe(1);
  expect(later.ghost!.time).toBe(9);
  // Another bike has none, and coming back finds it again.
  s.configure({ ...s.config, bike: 'bike-gas-450' });
  expect(later.now(s, 1)).toBeNull();
  await settle();
  expect(later.ghost).toBeNull();
});

test('a lap ridden before the save has been read does not replace a faster one', async () => {
  const store = memory();
  const key = `${track.id}/${defaultConfig().bike}`;
  store.kept.set(key, packGhost(ridden(20, 8)));
  const rival = new Rival(true, store);
  rival.lap(glide(track, 20, rival, 10), 10);
  await settle();
  expect(rival.ghost!.time).toBe(8);
  expect((store.kept.get(key) as Ghost).time).toBe(8);
});

test('storage that fails is harmless', async () => {
  const no = async () => Promise.reject(new Error('blocked'));
  const rival = new Rival(true, { load: no, save: no });
  rival.lap(glide(track, 20, rival, 10), 10);
  await settle();
  expect(rival.ghost!.time).toBe(10);
  // No IndexedDB at all, as here.
  const plain = new Rival(true);
  plain.lap(glide(track, 20, plain, 10), 10);
  await settle();
  expect(plain.ghost!.time).toBe(10);
});

test('it starts again with a new lap and a reset, and stays away from practice spots', () => {
  const rival = new Rival(true, memory());
  rival.lap(glide(track, 20, rival, 10), 10);
  const s = real();
  const start = rival.now(s, 1)!.state.position;
  for (let i = 0; i < 2 / DT; i++) {
    rival.tick(s);
    s.tick({ ...idle, throttle: 1 });
  }
  expect(rival.now(s, 1)!.state.position.z).toBeGreaterThan(start.z + 30);
  expect(rival.behind(s)).toBeGreaterThan(0);
  s.respawn();
  expect(rival.now(s, 1)!.state.position).toEqual(start);
  expect(rival.behind(s)).toBeNull();
  s.startAt(track.spots[1]!.id);
  expect(rival.now(s, 1)).toBeNull();
  s.startAt(null);
  expect(rival.now(s, 1)).not.toBeNull();
  rival.on = false;
  expect(rival.now(s, 1)).toBeNull();
});

test('the switch is remembered, on at first', () => {
  const kept = new Map<string, string>();
  const open = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  expect(loadRival(open as never)).toBe(true);
  saveRival(false, open as never);
  expect(kept.get(RIVAL_KEY)).toBe('off');
  expect(loadRival(open as never)).toBe(false);
  expect(loadRival(() => { throw new Error('blocked'); })).toBe(true);
});

test('drawn with two shadowless draws, and never in the way', () => {
  expect(ghostFade(1.5)).toBe(0);
  expect(ghostFade(3)).toBeLessThan(0.6);
  expect(ghostFade(5)).toBe(1);
  const view = new GhostView(), g = ridden(), s = real();
  const eye = new Vector3(0, 2, -5), ahead = new Vector3(0, 0, 1), rider = (time: number) => ({ ...ghostAt(g, time)!, spec: s.spec, body: g.body });
  const draw = (time: number) => view.update(rider(time), { x: 0, y: 1, z: 0 }, eye, ahead, track.ground, DT);
  view.prepare(s.spec);
  expect(view.group.visible).toBe(true);
  draw(0);
  expect(view.group.visible).toBe(false);
  draw(2);
  expect(view.group.visible).toBe(true);
  const meshes: { castShadow: boolean; receiveShadow: boolean }[] = [];
  view.group.traverse((o) => void ('isMesh' in o && meshes.push(o)));
  expect(meshes).toHaveLength(2);
  expect(meshes.some((m) => m.castShadow || m.receiveShadow)).toBe(false);
  view.update(null, { x: 0, y: 1, z: 0 }, eye, ahead, track.ground, DT);
  expect(view.group.visible).toBe(false);
  view.dispose();
});
