/** Shop windows: they break, are shared and replay like anything else, and change nothing for whoever hits them. */
import '../src/ride/same-math.ts';
import { expect, test } from 'vitest';
import type { Solid } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { DEFAULT_TUNING } from '../src/input/bindings.ts';
import { getMap } from '../src/maps/index.ts';
import { analyse } from '../src/ride/analyse.ts';
import { prepare } from '../src/ride/player.ts';
import { parseSession, Recorder } from '../src/ride/record.ts';
import { simBuild } from '../src/ride/rerun.ts';
import { RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { MOVE, pack, World } from '../src/sim/breaks.ts';
import { solidsFrom } from '../src/sim/cells.ts';
import { flatGround } from '../src/sim/index.ts';
import { panesOf } from '../src/sim/panes.ts';
import { IDLE } from './sim-fixture.ts';
import { bike } from './sim-rider.ts';

const house: Solid = { kind: 'building', shape: 'box', x: 0, z: 26, heading: 0, radius: 11, half: 6, bottom: -0.5, top: 9, deck: true };
const flat = (s: Solid) => new World({ ...flatGround('concrete'), solids: solidsFrom([s]) });

test('a wall with windows stops a bike and rider exactly as one without', () => {
  for (const kmh of [15, 30, 60, 100])
    for (const x of [0, 2.1]) {
      const run = (s: Solid) => {
        const w = flat(s), b = bike(0.5, w.ground, 'bike-gas-250');
        b.start(17 - (kmh / 3.6) * 0.3, kmh / 3.6);
        const seen: unknown[] = [];
        for (let i = 0; i < 3 * TICK_HZ; i++) {
          w.tick++;
          b.step({});
          if (i % 20 === 0) seen.push(b.sim.view.position, b.sim.view.velocity, b.sim.view.orientation, b.sim.view.fallen);
        }
        return { w, seen: JSON.stringify([seen, b.sim.crashReason]) };
      };
      const bare = run({ ...house, x }), glazed = run({ ...house, x, glass: 100 });
      expect(glazed.seen, `${kmh} km/h`).toBe(bare.seen);
      expect(bare.w.list).toEqual([]);
      if (kmh < 20) expect(glazed.w.list).toEqual([]);
      else {
        expect(glazed.w.list.length, `${kmh} km/h`).toBeGreaterThan(0);
        expect(glazed.w.partsOf(glazed.w.list[0]!.n)[0]!.z).toBeCloseTo(20);
        // It falls out towards the street.
        expect(glazed.w.list[0]!.dir).toBe(128);
      }
    }
});

test('in the city: numbered apart from all else, broken only where it is hit, mended, and replayed', () => {
  const recorder = new Recorder();
  const s = new RideSession(getMap('city'), defaultConfig(), recorder, () => ({ preset: 'classic', tuning: DEFAULT_TUNING }));
  const { solids } = s.map.ground, panes = solids!.all.flatMap(panesOf);
  expect(panes.length).toBeGreaterThan(200);
  expect(new Set(panes.map((p) => p.thing)).size).toBe(panes.length);
  expect(Math.min(...panes.map((p) => p.thing!))).toBe(s.map.props.length);
  expect(Math.max(...panes.map((p) => p.thing!))).toBeLessThan(MOVE);
  for (const p of panes) expect(s.world.partsOf(p.thing!)[0]).toEqual(p);
  // One with a free way to it, over flat ground.
  const out = (p: Solid, d: number) => ({ x: p.x + d * Math.sin(p.heading), z: p.z + d * Math.cos(p.heading) });
  const free = panes.filter((p) => [1, 2, 3, 4, 5, 6, 7].every((d) => {
    const o = out(p, d);
    return solids!.near(o.x, o.z).every((k) => k.glass !== undefined && panesOf(k).includes(p) || Math.hypot(k.x - o.x, k.z - o.z) > 3) && Math.abs(s.map.ground.height(o.x, o.z) - p.bottom + 0.59) < 0.2;
  }));
  const pane = free[0] ?? panes.find((p) => [2, 4, 6].every((d) => solids!.near(out(p, d).x, out(p, d).z).filter((k) => k.kind !== 'building').length === 0))!;
  const from = out(pane, 6), h = pane.heading + Math.PI;
  (s as unknown as { place(x: number, z: number, h: number, launch: object): void }).place(from.x, from.z, h, { x: 13 * Math.sin(h), y: 0, z: 13 * Math.cos(h) });
  const near = JSON.stringify(s.world.ground.solids!.near(from.x, from.z));
  for (let i = 0; i < 1.5 * TICK_HZ; i++) s.tick({ ...IDLE });
  expect(s.world.stage(pane.thing!)).toBe(2);
  expect(s.smash.stuff).toBe('glass');
  expect(s.world.touched(pane.x, pane.z)).toBe(false);
  expect(JSON.stringify(s.world.ground.solids!.near(from.x, from.z))).toBe(near);
  recorder.finalCheck(s.sim);
  const { session } = parseSession(recorder.text({ saved: '', browser: '', pad: null, note: '', build: { page: '', sim: simBuild() } }));
  for (const a of analyse(session).attempts) expect(a.match).toMatchObject({ exact: true });
  const play = prepare(session.attempts.at(-1)!, s.map.ground, simBuild());
  expect(pack(play.at(play.length).world.list)).toEqual(pack(s.world.list));
  // Told by a host: only as a whole pane.
  const w = new World(s.map.ground);
  expect(w.set({ n: pane.thing!, stage: 1, dir: 0, hard: 9, at: 0 }, true)).toBe(false);
  w.load(pack(s.world.list));
  expect(w.stage(pane.thing!)).toBe(2);
  s.startAt(null);
  expect(s.world.list).toEqual([]);
}, 60_000);
