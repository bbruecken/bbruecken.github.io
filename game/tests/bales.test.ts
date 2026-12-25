/** Bales of straw: heavy and soft, whole after most hits, the same on every computer. */
import '../src/ride/same-math.ts';
import { describe, expect, test } from 'vitest';
import type { Break, Solid } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { DEFAULT_TUNING } from '../src/input/bindings.ts';
import { getMap, MAPS } from '../src/maps/index.ts';
import { analyse } from '../src/ride/analyse.ts';
import { prepare } from '../src/ride/player.ts';
import { parseSession, Recorder } from '../src/ride/record.ts';
import { simBuild } from '../src/ride/rerun.ts';
import { RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { flightOf, MOVE, MOVES, pack, thingOf, World } from '../src/sim/breaks.ts';
import { solidsFrom } from '../src/sim/cells.ts';
import { flatGround } from '../src/sim/index.ts';
import { IDLE } from './sim-fixture.ts';
import { bike } from './sim-rider.ts';

const bale = (thing: number, o: Partial<Solid> = {}): Solid =>
  ({ kind: 'bale', shape: 'box', x: 0, z: 20, heading: Math.PI / 2, radius: 0.26, half: 0.58, bottom: -0.5, top: 0.46, thing, ...o });
const flat = (...solids: Solid[]) => new World({ ...flatGround('loam'), solids: solidsFrom(solids) });
const at = (w: World, thing: number) => w.ground.solids!.near(w.rest(w.list.at(-1)!).x, w.rest(w.list.at(-1)!).z).find((s) => s.thing === thing);

function ride(w: World, kmh: number, o: { assist?: number; id?: string; seconds?: number; throttle?: number; x?: number } = {}) {
  const b = bike(o.assist ?? 0.5, w.ground, o.id ?? 'bike-gas-250');
  b.start(17 - (kmh / 3.6) * 0.3, kmh / 3.6);
  const energy = () => {
    const { velocity: v, position: p } = b.sim.view;
    return 0.5 * (v.x ** 2 + v.y ** 2 + v.z ** 2) + 9.81 * p.y;
  };
  const before = energy();
  let most = 0, jolt = 0, finite = true, was = b.speed;
  for (let i = 0; i < (o.seconds ?? 3) * TICK_HZ; i++) {
    w.tick++;
    b.step({ throttle: o.throttle ?? 0 });
    most = Math.max(most, energy());
    jolt = Math.max(jolt, was - b.speed);
    was = b.speed;
    finite &&= Number.isFinite(b.sim.view.position.z + b.sim.view.orientation.w);
  }
  return { b, before, most, jolt, finite, crash: b.sim.crashReason, speed: b.speed * 3.6 };
}

describe('ridden into', () => {
  test('at any speed, in every mode: finite, no energy for free, never a knock', () => {
    const bikes = ['bike-gas-125', 'bike-gas-450', 'bike-electric-mx'];
    let n = 0;
    for (const assist of [0.25, 0.5, 1])
      for (const kmh of [4, 12, 25, 50, 90])
        for (const x of [0, 0.35, -0.6]) {
          const w = flat(bale(n, { x }));
          const r = ride(w, kmh, { assist, id: bikes[n++ % 3]! });
          const what = `assist ${assist}, ${kmh} km/h, ${x} aside`;
          expect(r.finite, what).toBe(true);
          expect(r.most, what).toBeLessThan(r.before * 1.02 + 1);
          // Each move is one more thing to a recording, and none comes twice.
          expect(new Set(w.list.map((b) => b.n)).size, what).toBe(w.list.length);
          expect(w.list.length, what).toBeLessThan(MOVES);
          if (kmh === 25) expect(r.jolt * 3.6, what).toBeLessThan(1.5);
          if (kmh <= 50) expect(r.crash, what).toBeNull();
        }
  }, 120_000);

  test('stays whole and is somewhere else; only some burst, and only when hit very hard', () => {
    const burst = (kmh: number) => {
      let count = 0;
      for (let n = 0; n < 12; n++) {
        const w = flat(bale(n)), r = ride(w, kmh, { seconds: 2 });
        w.settle();
        expect(r.crash, `${kmh} km/h`).toBeNull();
        expect(w.list.length, `${kmh} km/h`).toBeGreaterThan(0);
        // It takes speed, and not much of it.
        expect(r.speed, `${kmh} km/h`).toBeLessThan(kmh - 0.05 * kmh);
        expect(r.speed, `${kmh} km/h`).toBeGreaterThan(kmh * 0.45);
        if (w.list.some((b) => b.stage === 2)) count++;
        else expect(at(w, n), `${kmh} km/h`).toMatchObject({ kind: 'bale', radius: 0.26, half: 0.58 });
      }
      return count;
    };
    expect(burst(20)).toBe(0);
    expect(burst(45)).toBe(0);
    expect(burst(80)).toBeLessThan(7);
  }, 180_000);

  test('a bike standing against one drives it out of the way', () => {
    for (const x of [0, 0.4]) {
      const w = flat(bale(4, { x }));
      const r = ride(w, 5, { throttle: 0.25, seconds: 6 });
      expect(r.crash).toBeNull();
      expect(r.b.sim.view.position.z).toBeGreaterThan(24);
    }
  });

  test('loose straw drags and does not kick', () => {
    const w = flat(bale(3));
    w.set({ n: 3, stage: 2, dir: 0, hard: 0, at: 0 });
    const clear = ride(flat(bale(3, { x: 30 })), 40), straw = ride(w, 40);
    expect(straw.speed).toBeLessThan(clear.speed - 0.5);
    expect(straw.speed).toBeGreaterThan(clear.speed - 6);
    expect(straw.jolt).toBeLessThan(0.1);
  });
});

const way = { x: 0, z: 1 };
const run = (w: World, seconds: number) => {
  for (let i = 0; i < seconds * TICK_HZ; i++) w.tick++;
};

test('in nobody\'s way while it flies, then it can be hit again, but not without end', () => {
  const w = flat(bale(5));
  expect(w.hit(5, 1, way, 6)).toBe(true);
  expect(w.stage(5)).toBe(2);
  expect(w.hit(5, 1, way, 6)).toBe(false);
  expect(at(w, 5)).toBeUndefined();
  run(w, flightOf(w.list[0]!) + 0.05);
  expect(w.stage(5)).toBe(1);
  expect(at(w, 5)!.z).toBeGreaterThan(21);
  let hits = 1;
  for (let i = 0; i < 40; i++, run(w, 1)) if (w.hit(5, 1, way, 4)) hits++;
  expect(hits).toBe(MOVES);
  expect(w.stage(5)).toBe(1);
});

test('the upper of two comes down when the lower is hit, clear of it', () => {
  const w = flat(bale(1), bale(2, { bottom: 0.46, top: 0.92 }));
  w.hit(1, 1, way, 8);
  expect(w.list.map(thingOf).sort()).toEqual([1, 2]);
  run(w, 2);
  const [low, up] = [1, 2].map((n) => w.rest(w.list.find((b) => b.n === n)!)) as unknown as [{ x: number; z: number }, { x: number; z: number }];
  expect(Math.hypot(low.x - up.x, low.z - up.z)).toBeGreaterThan(0.5);
  expect(w.ground.solids!.near(up.x, up.z).find((s) => s.thing === 2)!.top).toBeCloseTo(0.46);
  // Hit alone, the upper one leaves the lower where it is.
  const v = flat(bale(1), bale(2, { bottom: 0.46, top: 0.92 }));
  v.hit(2, 1, way, 3);
  expect(v.list.map(thingOf)).toEqual([2]);
  expect(v.rest(v.list[0]!).z).toBeGreaterThan(20.9);
});

test('it does not go through a wall', () => {
  const wall: Solid = { kind: 'wall', shape: 'box', x: 0, z: 23, heading: Math.PI / 2, radius: 0.2, half: 8, bottom: -1, top: 2 };
  const w = flat(bale(6), wall);
  w.hit(6, 1, way, 20);
  expect(w.rest(w.list[0]!).z).toBeLessThan(22.6);
});

test('a world told of the moves later, in another order, or all at once is the same to the last square', () => {
  for (const { id } of MAPS) {
    const { ground, props } = getMap(id);
    expect(props.length).toBeLessThan(MOVE);
    const bales = [...new Set(ground.solids!.all.filter((s) => s.kind === 'bale').map((s) => s.thing!))].slice(0, 30);
    const live = new World(ground);
    for (let k = 0; k < 4; k++) {
      bales.forEach((n, i) => live.hit(n, k === 3 && i % 4 === 0 ? 2 : 1, { x: Math.sin(i + k), z: Math.cos(i + k) }, 2 + ((i * 7 + k * 5) % 19)));
      run(live, 0.6);
    }
    live.settle();
    const told = new World(ground), mixed = new World(ground);
    told.load(pack(live.list));
    told.settle();
    for (const b of [...live.list].reverse()) mixed.set({ ...b, at: -1e6 }, true);
    for (const b of live.list) {
      const p = live.rest(b), seen = JSON.stringify([live.ground.solids!.near(p.x, p.z), live.litter(p.x, p.z).length]);
      for (const w of [told, mixed]) {
        expect(w.rest(b)).toEqual(p);
        expect(JSON.stringify([w.ground.solids!.near(p.x, p.z), w.litter(p.x, p.z).length])).toBe(seen);
      }
    }
    live.restore();
    for (const n of bales) expect(live.stage(n)).toBe(0);
  }
});

test('attempts replay exactly with bales on their way at the start and moved by others', () => {
  const recorder = new Recorder();
  const s = new RideSession(getMap('stadium-cross'), defaultConfig(), recorder, () => ({ preset: 'classic', tuning: DEFAULT_TUNING }));
  const bales = [...new Set(s.map.ground.solids!.all.filter((o) => o.kind === 'bale').map((o) => o.thing!))];
  const charge = (n: number, speed: number) => {
    const last = s.world.list.filter((b) => thingOf(b) === n).at(-1), o = last ? s.world.rest(last) : s.world.partsOf(n)[0]!;
    const p = s.map.route.at(s.map.route.locate(o.x, o.z).s), h = Math.atan2(o.x - p.x, o.z - p.z);
    (s as unknown as { place(x: number, z: number, h: number, launch: object): void })
      .place(o.x - 6 * Math.sin(h), o.z - 6 * Math.cos(h), h, { x: speed * Math.sin(h), y: 0, z: speed * Math.cos(h) });
  };
  const ride = (seconds: number) => {
    for (let i = 0; i < seconds * TICK_HZ; i++) s.tick({ ...IDLE, throttle: 0.2 });
  };
  const few = [bales[0]!, bales[5]!, bales[9]!, bales.at(-1)!];
  let flew = 0;
  for (const n of few)
    for (const speed of [6, 12, 20]) {
      charge(n, speed);
      const had = s.world.list.length;
      // On to the next as soon as it is hit.
      for (let i = 0; i < 2 * TICK_HZ && s.world.list.length === had; i++) s.tick({ ...IDLE, throttle: 0.2 });
      if (s.world.list.length > had) flew++;
      ride(0.1);
    }
  expect(flew).toBeGreaterThan(3);
  charge(few[1]!, 9);
  const other: Break = { n: few[2]! + 14 * MOVE, stage: 1, dir: 30, hard: 60, at: s.world.tick };
  s.wrecked(other);
  ride(2);
  recorder.finalCheck(s.sim);
  const { session } = parseSession(recorder.text({ saved: '', browser: '', pad: null, note: '', build: { page: '', sim: simBuild() } }));
  for (const a of analyse(session).attempts) expect(a.match).toMatchObject({ exact: true, sameBuild: true });
  const last = session.attempts.at(-1)!, play = prepare(last, s.map.ground, simBuild());
  expect(pack(play.at(play.length).world.list)).toEqual(pack(s.world.list));
}, 180_000);
