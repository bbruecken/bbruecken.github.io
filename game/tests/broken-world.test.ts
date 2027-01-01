/** The world with things broken in it: it stays that way as long as it should, replays exactly, and opens no shortcut. */
import '../src/ride/same-math.ts';
import { expect, test } from 'vitest';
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
import { breakable, brokenSuite } from './map-suite.ts';
import { IDLE } from './sim-fixture.ts';

const start = (id: string, recorder: Recorder | null = null) =>
  new RideSession(getMap(id), defaultConfig(), recorder, () => ({ preset: 'classic', tuning: DEFAULT_TUNING }));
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

for (const [id, make] of [['pine-ridge', national], ['stadium-cross', supercross], ['dust-bowl', desert], ['city', city], ['snowline', mountain], ['iowa', iowa]] as const) brokenSuite(id, make);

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

test('practising one thing starts with a clear lane, and what broke beside it stays broken', () => {
  const s = start('iowa'), { route } = s.map, far = (x: number, z: number) => {
    const at = route.locate(x, z);
    return at.off - route.halfWidth(at.s);
  };
  const spot = s.map.spots.find((f) => f.id !== null)!.id;
  // A bale shoved from the side of the lane into it, twice, and one shoved the other way.
  const near = breakable('iowa').filter((n) => s.map.props[n]?.kind === 'bale').map((n) => {
    const o = s.world.partsOf(n)[0]!, at = route.at(route.locate(o.x, o.z).s);
    return { n, o, off: far(o.x, o.z), way: { x: at.x - o.x, z: at.z - o.z } };
  }).filter((b) => b.off > 0.7 && b.off < 3);
  let shoved: (typeof near)[number] | undefined;
  for (const b of near) {
    for (let k = 0; k < 2; k++) {
      s.world.hit(b.n, 1, b.way, 16);
      s.world.settle();
    }
    const last = s.world.list.at(-1)!, lies = s.world.rest(last);
    if (far(lies.x, lies.z) < 0) {
      shoved = b;
      break;
    }
    s.world.restore();
  }
  expect(shoved, 'some bale can be shoved into the lane').toBeDefined();
  const out = near.find((b) => b !== shoved)!;
  s.world.hit(out.n, 1, { x: -out.way.x, z: -out.way.z }, 12);
  s.world.settle();
  s.startAt(spot);
  const lying = s.world.list.map((b) => b.n % 4096);
  expect(lying).not.toContain(shoved!.n);
  expect(lying).toContain(out.n);
  expect(s.world.ground.solids!.near(shoved!.o.x, shoved!.o.z).some((o) => o.thing === shoved!.n), 'back where it stood').toBe(true);
});
