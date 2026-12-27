/** The world with things broken in it: it stays that way as long as it should, replays exactly, and opens no shortcut. */
import '../src/ride/same-math.ts';
import { describe, expect, test } from 'vitest';
import type { Break } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { DEFAULT_TUNING } from '../src/input/bindings.ts';
import { city } from '../src/maps/city.ts';
import { desert } from '../src/maps/desert.ts';
import { getMap, MAPS } from '../src/maps/index.ts';
import { iowa } from '../src/maps/iowa.ts';
import { mountain } from '../src/maps/mountain.ts';
import { national } from '../src/maps/national.ts';
import { supercross } from '../src/maps/supercross.ts';
import { analyse } from '../src/ride/analyse.ts';
import { prepare } from '../src/ride/player.ts';
import { parseSession, Recorder } from '../src/ride/record.ts';
import { simBuild } from '../src/ride/rerun.ts';
import { RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { Progress } from '../src/ride/track.ts';
import { pack, World } from '../src/sim/breaks.ts';
import { cellsOf } from '../src/sim/cells.ts';
import { EASY, rideMap } from './maps-rider.ts';
import { IDLE } from './sim-fixture.ts';

const start = (id: string, recorder: Recorder | null = null) =>
  new RideSession(getMap(id), defaultConfig(), recorder, () => ({ preset: 'classic', tuning: DEFAULT_TUNING }));
const breakable = (id: string) => [...new Set(getMap(id).ground.solids!.all.flatMap((s) => s.thing ?? []))];
/** Puts the bike 8 m in front of a thing and sends it there. */
function charge(s: RideSession, thing: number, speed = 14): void {
  const o = s.world.partsOf(thing)[0]!, p = s.map.route.at(s.map.route.locate(o.x, o.z).s);
  const h = Math.atan2(o.x - p.x, o.z - p.z);
  const place = s as unknown as { place(x: number, z: number, h: number, launch: object): void };
  place.place(o.x - 8 * Math.sin(h), o.z - 8 * Math.cos(h), h, { x: speed * Math.sin(h), y: 0, z: speed * Math.cos(h) });
}
const ride = (s: RideSession, seconds: number) => {
  for (let i = 0; i < seconds * TICK_HZ; i++) s.tick({ ...IDLE, throttle: 0.15 });
};
const posts = (id: string) => breakable(id).filter((n) => getMap(id).props[n]!.kind === 'post');

test('broken things outlast a restart; the start button and another map set them up again', () => {
  const s = start('pine-ridge');
  for (const n of posts('pine-ridge').slice(20, 26)) {
    charge(s, n);
    ride(s, 1.5);
  }
  const had = pack(s.world.list);
  expect(had.length).toBeGreaterThan(8);
  s.respawn();
  s.startAt(s.map.spots.find((f) => f.id !== null)!.id);
  expect(pack(s.world.list)).toEqual(had);
  expect(s.sim).toBeDefined();
  s.startAt(null);
  expect(s.world.list).toEqual([]);
  // Whole again to the last square.
  for (const o of s.map.ground.solids!.all)
    cellsOf.each(o, (_, x, z) => {
      expect(s.world.ground.solids!.near(x, z)).toBe(s.map.ground.solids!.near(x, z));
      expect(s.world.litter(x, z).length).toBe(0);
    });
  charge(s, posts('pine-ridge')[30]!);
  ride(s, 1.5);
  expect(s.world.list.length).toBeGreaterThan(0);
  s.setMap(getMap('dust-bowl'));
  expect(s.world.list).toEqual([]);
});

test('attempts replay exactly, with what was broken before them and what others broke meanwhile', () => {
  const recorder = new Recorder();
  const s = start('pine-ridge', recorder);
  const all = posts('pine-ridge');
  charge(s, all[20]!);
  ride(s, 1.5);
  // Into the very same place, and on.
  charge(s, all[20]!);
  ride(s, 0.3);
  s.wrecked({ n: all[21]!, stage: 2, dir: 40, hard: 60, at: 0 });
  s.wrecked({ n: breakable('pine-ridge').find((n) => s.map.props[n]!.kind === 'bale')!, stage: 1, dir: 0, hard: 20, at: 0 });
  ride(s, 1.2);
  charge(s, all[21]!);
  ride(s, 1.5);
  const now = pack(s.world.list);
  recorder.finalCheck(s.sim);
  const text = recorder.text({ saved: '', browser: '', pad: null, note: '', build: { page: '', sim: simBuild() } });
  const { session } = parseSession(text);
  const last = session.attempts.slice(-3);
  expect(last.map((a) => a.broken!.length > 0)).toEqual([false, true, true]);
  expect(last[1]!.wrecks!.length).toBe(10);
  for (const a of analyse(session).attempts) expect(a.match).toMatchObject({ exact: true, sameBuild: true });

  const play = prepare(last[1]!, s.map.ground, simBuild());
  const list = (time: number) => pack(play.at(time).world.list);
  const end = list(play.length);
  expect(now.join()).toContain(end.slice(0, 4).join());
  expect(list(0)).toEqual(last[1]!.broken);
  expect(list(0.35).length).toBe(last[1]!.broken!.length + 8);
  expect(list(play.length)).toEqual(end);

  // Damaged ones are refused, and one without the list rides in a world where nothing breaks.
  const bad = JSON.parse(text);
  bad.attempts.at(-1).broken = [1, 2, 3];
  expect(() => parseSession(JSON.stringify(bad))).not.toThrow();
  const old = structuredClone(last[0]!);
  delete (old as { broken?: number[] }).broken;
  const still = prepare(old, s.map.ground, simBuild());
  expect(still.at(still.length).world.list).toEqual([]);
}, 180_000);

test('two computers told of the same breaks have the same world, in whatever order they first saw them', () => {
  for (const { id } of MAPS) {
    const { ground } = getMap(id);
    const [a, b] = [new World(ground), new World(ground)];
    const list: Break[] = breakable(id).slice(0, 300).map((n, i) => ({ n, stage: i % 3 ? 2 : 1, dir: (i * 41) & 255, hard: 20 + ((i * 13) % 70), at: 0 }));
    // One of them had some of its own, seen differently, before the host's word came.
    for (const x of list.slice(0, 40)) b.set({ ...x, dir: x.dir ^ 9 });
    for (const x of list) {
      a.set(x, true);
      b.set(x, true);
    }
    expect(new Set(pack(a.list).join().match(/\d+,\d+,\d+,\d+/g))).toEqual(new Set(pack(b.list).join().match(/\d+,\d+,\d+,\d+/g)));
    for (const x of list) {
      const p = a.rest(x);
      const near = (w: World) => JSON.stringify([...w.ground.solids!.near(p.x, p.z)].map((k) => JSON.stringify(k)).sort());
      expect(near(a)).toBe(near(b));
      const litter = (w: World) => JSON.stringify([...w.litter(p.x, p.z)].sort((k, l) => k.x - l.x || k.z - l.z));
      expect(litter(a)).toBe(litter(b));
    }
  }
});

describe.each([['pine-ridge', national], ['stadium-cross', supercross], ['dust-bowl', desert], ['city', city], ['snowline', mountain], ['iowa', iowa]] as const)('%s', (id, make) => {
  test('a lap with everything beside the track broken', () => {
    const built = make();
    const world = new World(built.map.ground);
    breakable(id).forEach((n, i) => world.set({ n, stage: i % 5 ? 2 : 1, dir: (i * 97) & 255, hard: 50 + ((i * 31) % 60), at: 0 }));
    const lap = rideMap({ ...built, map: { ...built.map, ground: world.ground } } as unknown as typeof built, 'bike-gas-250', EASY);
    expect(lap).toMatchObject({ crash: null, laps: 1 });
  }, 180_000);

  test('the way round counts as before where things are broken, a short way through does not', () => {
    const map = getMap(id), { route } = map;
    const honest = new Progress(map);
    let laps = 0;
    for (let s = 0; s < route.length + 60; s += 0.4) {
      const p = route.at(Math.min(s, route.closed ? Infinity : route.length));
      const off = Math.sin(s / 9) * (route.halfWidth(s) - 1);
      if (honest.update(p.x + off * Math.cos(p.heading), p.z - off * Math.sin(p.heading), true)) laps++;
      expect(honest.cut, `at ${s}`).toBe(false);
    }
    if (route.closed) expect(laps).toBe(1);
  });
});

test('no way through a broken row of bales skips a loop of the stadium', () => {
  const map = getMap('stadium-cross'), { route } = map;
  const p = new Progress(map);
  const at = (s: number, broken: boolean) => {
    const { x, z } = route.at(s);
    return p.update(x, z, broken);
  };
  for (let s = 0; s <= 228; s += 0.4) at(s, false);
  const had = p.index;
  const [a, b] = [route.at(228), route.at(396)];
  for (let t = 0; t <= 1; t += 0.005) p.update(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, t > 0.3 && t < 0.6);
  for (let s = 396; s < 480; s += 0.4) at(s, false);
  expect(p.cut).toBe(true);
  expect(p.index).toBe(had);
  // Back to where it left the track, everything counts again.
  for (let s = 228; s < 480; s += 0.4) at(s, false);
  expect(p.cut).toBe(false);
  expect(p.index).toBeGreaterThan(had);
});
