/** Fun Fair: full lap tests, lane clearance, shallow water rides, freestyle playgrounds and custom park models. */
import '../src/ride/same-math.ts';
import { performance } from 'node:perf_hooks';
import { expect, test } from 'vitest';
import { TICK_HZ } from '../src/contracts/sim.ts';
import {
  FLUME_WATER, FUN_FAIR_INFO, HALF_PIPE, PLAYGROUND, SPIRAL_HILL, SPLASH_WATER, funFair,
} from '../src/maps/places/fun-fair.ts';
import { Kit } from '../src/render/kit.ts';
import { FUNPARK } from '../src/render/places/funpark.ts';
import { mapHash } from '../src/ride/rerun.ts';
import { RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { distanceTo } from '../src/sim/obstacles.ts';
import { BRISK, EASY, rideMap, straightOver } from './maps-rider.ts';
import { IDLE } from './sim-fixture.ts';

const buildStart = performance.now();
const built = funFair();
const buildMs = performance.now() - buildStart;
const { map, features } = built;
const { ground, route, region } = map;
const solids = map.ground.solids!.all;

const beside = (s: number, off: number) => {
  const p = route.at(s);
  return [p.x + off * Math.cos(p.heading), p.z - off * Math.sin(p.heading)] as const;
};

/** Full throttle straight ahead from standing. */
function charge(x: number, z: number, heading: number, seconds: number) {
  const s = new RideSession(map, defaultConfig());
  s.placeAt(x, z, heading);
  for (let i = 0; i < seconds * TICK_HZ && !s.sim.view.crashed; i++) s.tick({ ...IDLE, throttle: 0.8 });
  return { s, gone: Math.hypot(s.current.position.x - x, s.current.position.z - z) };
}

test('identity, size, determinism and map budgets', () => {
  expect(FUN_FAIR_INFO).toMatchObject({ id: 'fun-fair', name: 'Fun Fair', theme: 'funpark' });
  expect(buildMs).toBeLessThan(4000);
  expect(mapHash(map)).toBe(mapHash(funFair().map));
  expect(region.x1 - region.x0).toBeGreaterThanOrEqual(640);
  expect(region.x1 - region.x0).toBeLessThanOrEqual(720);
  expect(region.z1 - region.z0).toBeGreaterThanOrEqual(640);
  expect(region.z1 - region.z0).toBeLessThanOrEqual(720);
  expect(route.closed).toBe(true);
  expect(route.length).toBeGreaterThan(2000);
  expect(route.length).toBeLessThan(2800);
  expect(map.laps).toBe(2);
  expect(map.grid.length).toBe(12);
  expect(map.spots.length).toBeGreaterThanOrEqual(5);
  expect(map.spots.length).toBeLessThanOrEqual(8);
  expect(features.length).toBeGreaterThanOrEqual(9);
  expect([...features].sort((a, b) => a.from - b.from)).toEqual(features);
  expect(map.props.length).toBeLessThanOrEqual(2500);

  // At least three distinct surfaces on the race lap.
  const seen = new Set<string>();
  for (let s = 0; s < route.length; s += 5) seen.add(ground.surface(...beside(s, 0)));
  expect(seen.size).toBeGreaterThanOrEqual(3);

  // Checkpoints in order with gaps under 220 m.
  const { checkpoints } = route;
  expect(checkpoints[0]).toBe(0);
  expect([...checkpoints].sort((a, b) => a - b)).toEqual(checkpoints);
  for (let i = 0; i < checkpoints.length; i++) expect((checkpoints[i + 1] ?? route.length) - checkpoints[i]!).toBeLessThan(220);
});

test('a lap with two bikes and two manners without a crash', () => {
  for (const bike of ['bike-gas-125', 'bike-gas-250'] as const) {
    const easy = rideMap(built, bike, EASY, 0.5);
    const brisk = rideMap(built, bike, BRISK, 0.5);
    expect(easy.crash, `${bike} easy at ${easy.s}`).toBeNull();
    expect(brisk.crash, `${bike} brisk at ${brisk.s}`).toBeNull();
    expect([easy.laps, brisk.laps]).toEqual([1, 1]);
    expect(brisk.time, `${bike} brisk`).toBeGreaterThan(110);
    expect(brisk.time, `${bike} brisk`).toBeLessThan(190);
    expect(brisk.time, `${bike} par`).toBeGreaterThan(map.parTime * 0.8);
    expect(brisk.time, `${bike} par`).toBeLessThan(map.parTime * 1.15);
  }
}, 180_000);

test('ground has no steps and the lane is clear of solid obstacles', () => {
  const E = 0.05;
  let worst = 0;
  const look = (x: number, z: number) => {
    const h = ground.height(x, z);
    worst = Math.max(worst, Math.abs(ground.height(x + E, z) - h) / E, Math.abs(ground.height(x, z + E) - h) / E);
  };
  for (let s = 0; s < route.length; s += 0.73) for (let off = -22; off <= 22; off += 0.91) look(...beside(s, off));
  for (let x = region.x0 - 16; x < region.x1 + 16; x += 2.7) for (let z = region.z0 - 16; z < region.z1 + 16; z += 2.7) look(x, z);
  expect(worst).toBeLessThan(1.5);

  // Every prop origin except gates stands outside the lane.
  for (const p of map.props) {
    if (p.kind === 'gate') continue;
    const { s, off } = route.locate(p.x, p.z);
    expect(off, `${p.kind} ${p.make ?? ''} at ${s.toFixed(0)}`).toBeGreaterThan(route.halfWidth(s) + 0.3);
  }

  // Nothing solid (except bales, tyres, flags, posts, cones, gates) is closer than 1.5 m to the lane edge.
  const soft = new Set(['bale', 'tyres', 'flag', 'post', 'cone', 'gate']);
  for (const o of solids) {
    if (soft.has(o.kind)) continue;
    const { s } = route.locate(o.x, o.z);
    const half = route.halfWidth(s);
    const p = route.at(s);
    const edge = Math.min(
      distanceTo({ ...o, bottom: -99, top: 999 }, p.x + half * Math.cos(p.heading), 0, p.z - half * Math.sin(p.heading)),
      distanceTo({ ...o, bottom: -99, top: 999 }, p.x - half * Math.cos(p.heading), 0, p.z + half * Math.sin(p.heading)),
    );
    expect(edge, `${o.kind} near s=${s.toFixed(0)}`).toBeGreaterThanOrEqual(1.45);
  }
});

test('both water sheets are shallow and can be ridden out of in every direction', () => {
  for (const [name, water, cx, cz] of [
    ['splash', SPLASH_WATER, 105, -54],
    ['flume', FLUME_WATER, 140, 68],
  ] as const) {
    let deepest = 0;
    for (let x = water.x0; x <= water.x1; x += 2) for (let z = water.z0; z <= water.z1; z += 2) {
      deepest = Math.max(deepest, water.level - ground.height(x, z));
    }
    expect(deepest, name).toBeGreaterThan(0.2);
    expect(deepest, name).toBeLessThanOrEqual(0.5);
    expect(ground.surface(cx, cz), name).toBe('mud');
    for (let i = 0; i < 8; i++) {
      const { s, gone } = charge(cx, cz, (i * Math.PI) / 4, 8);
      if (!s.sim.view.crashed) expect(gone, `${name} way ${i}`).toBeGreaterThan(16);
      else expect(s.sim.crashReason, `${name} way ${i}`).toMatch(/building|wall|pole|tree|post|sign|fence|barrier|stand|bench/i);
    }
  }
}, 180_000);

test('what is special to Fun Fair: the funnel, split arena lines, half-pipe, spiral hill and extra ramps', () => {
  // The Funnel is deeply banked on its outer rim (> 3 m higher than centerline).
  let maxBank = 0;
  for (let s = 760; s < 920; s += 4) {
    const mid = ground.height(...beside(s, 0));
    const out = ground.height(...beside(s, -route.halfWidth(s)));
    maxBank = Math.max(maxBank, out - mid);
  }
  expect(maxBank).toBeGreaterThan(3);

  // Stunt Arena has two distinct side-by-side lines (Big Triple center/left, Easy Long Table right).
  const split = features.find((f) => f.kind === 'gap' && f.from > 1350 && f.from < 1600)!;
  expect(split).toBeDefined();
  const tripleLip = ground.height(...beside(split.lip, 0));
  const easyDeck = ground.height(...beside(split.lip + 10, -5.5));
  const tripleDip = ground.height(...beside(split.lip + 4, 0));
  expect(tripleLip - tripleDip).toBeGreaterThan(0.5);
  expect(easyDeck).toBeGreaterThan(2.5);

  // Half-pipe can be ridden through without crashing, and has raised curved side walls.
  const hpFloor = ground.height(HALF_PIPE.x, HALF_PIPE.z);
  const hpWall = ground.height(HALF_PIPE.x + HALF_PIPE.flatHalf + HALF_PIPE.wall, HALF_PIPE.z);
  expect(hpWall - hpFloor).toBeGreaterThan(2.5);
  const hpRide = straightOver(map, 'bike-gas-250', { x: HALF_PIPE.x, z: HALF_PIPE.z - 28, heading: 0 }, 56, 12);
  expect(hpRide.crash).toBeNull();
  expect(hpRide.along).toBeGreaterThanOrEqual(55);

  // Spiral hill rises dramatically to the Rocket summit and is rideable up from the base.
  const summit = ground.height(SPIRAL_HILL.x, SPIRAL_HILL.z);
  const foot = ground.height(SPIRAL_HILL.x - SPIRAL_HILL.radius, SPIRAL_HILL.z);
  expect(summit - foot).toBeGreaterThan(15);
  const climb = charge(SPIRAL_HILL.x - 62, SPIRAL_HILL.z, Math.PI / 2, 6);
  // Straight up and flat out ends at the rocket on its top, and nothing stands in the way before it.
  expect(climb.gone).toBeGreaterThan(climb.s.sim.view.crashed ? 54 : 20);

  // Off-track freestyle ramps can be ridden cleanly.
  for (const [i, l] of PLAYGROUND.entries()) {
    if (i === 2) continue; // angled hip landing of jump 1
    const from = { x: l.x - 28 * Math.sin(l.heading), z: l.z - 28 * Math.cos(l.heading), heading: l.heading };
    const ride = straightOver(map, 'bike-gas-250', from, 28 + l.shape.length + 18, 12);
    expect(ride.crash, `playground ${i}`).toBeNull();
  }
}, 180_000);

test('custom fairground models: >= 14 models, 200..3000 triangles each, and <= 60 draw calls', () => {
  const names = Object.keys(FUNPARK.models);
  expect(names.length).toBeGreaterThanOrEqual(14);
  expect(names.filter((n) => Boolean(FUNPARK.models[n]!.turns)).length).toBeGreaterThanOrEqual(3);

  for (const name of names) {
    const model = FUNPARK.models[name]!;
    const variants = name === 'stall' ? [0, 1, 2, 3] : name === 'bigtop' || name === 'coaster_rail' ? [0, 1] : [0];
    for (const v of variants) {
      const k = new Kit();
      model.build(k, v);
      const base = k.build();
      let tris = (base.index ? base.index.count : base.getAttribute('position').count) / 3;
      base.dispose();
      if (model.turns) {
        const tk = new Kit();
        model.turns.build(tk);
        const tg = tk.build();
        tris += (tg.index ? tg.index.count : tg.getAttribute('position').count) / 3;
        tg.dispose();
      }
      expect(tris, `${name} v${v}`).toBeGreaterThanOrEqual(200);
      expect(tris, `${name} v${v}`).toBeLessThanOrEqual(3000);
    }
  }

  // Every made prop references a known model, and patch-instanced draw calls stay <= 60.
  const PATCH = 130;
  const draws = new Set<string>();
  for (const p of map.props) {
    if (p.kind !== 'made') continue;
    const make = p.make ?? '';
    const model = FUNPARK.models[make];
    expect(model, `unknown model ${make}`).toBeDefined();
    const px = Math.floor(p.x / PATCH), pz = Math.floor(p.z / PATCH);
    draws.add(`s|${make}|${p.variant ?? 0}|${px}|${pz}`);
    if (model!.turns) draws.add(`t|${make}|${px}|${pz}`);
  }
  const totalDraws = draws.size + (map.waters?.length ?? 0);
  expect(totalDraws).toBeLessThanOrEqual(60);
});
