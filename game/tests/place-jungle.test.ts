/** Lost Temple: laps for two bikes and two manners, clear lane, shallow water, log bridge and jungle models. */
import '../src/ride/same-math.ts';
import { performance } from 'node:perf_hooks';
import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { TICK_HZ } from '../src/contracts/sim.ts';
import {
  BRIDGE_POINT, FORD_POINT, JUNGLE_WATERS, LOST_TEMPLE_INFO, TEMPLE_POINT, lostTemple,
} from '../src/maps/places/lost-temple.ts';
import { Kit } from '../src/render/kit.ts';
import { createPlace } from '../src/render/places.ts';
import { JUNGLE } from '../src/render/places/jungle.ts';
import { createShared } from '../src/render/shade.ts';
import { mapHash } from '../src/ride/rerun.ts';
import { RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { distanceTo } from '../src/sim/obstacles.ts';
import { BRISK, EASY, FAST, rideMap, straightOver } from './maps-rider.ts';
import { IDLE } from './sim-fixture.ts';

const t0 = performance.now();
const built = lostTemple();
const buildMs = performance.now() - t0;
const { map } = built;
const { ground, route, region } = map;
const solids = ground.solids!.all;

test('identity, size, features, spots, surfaces, grid and build time match spec', () => {
  expect(LOST_TEMPLE_INFO).toMatchObject({ id: 'lost-temple', name: 'Lost Temple', theme: 'jungle' });
  expect(mapHash(map)).toBe(mapHash(lostTemple().map));
  expect(buildMs).toBeLessThan(1500);

  expect(region.x1 - region.x0).toBeGreaterThanOrEqual(640);
  expect(region.x1 - region.x0).toBeLessThanOrEqual(720);
  expect(region.z1 - region.z0).toBeGreaterThanOrEqual(640);
  expect(region.z1 - region.z0).toBeLessThanOrEqual(720);
  expect(route.closed).toBe(true);
  expect(route.length).toBeGreaterThanOrEqual(2000);
  expect(route.length).toBeLessThanOrEqual(2800);

  expect(map.laps).toBe(2);
  expect(map.grid.length).toBe(12);
  expect(map.spots.length).toBeGreaterThanOrEqual(5);
  expect(map.spots.length).toBeLessThanOrEqual(8);
  expect(built.features.length).toBeGreaterThanOrEqual(9);
  for (let i = 1; i < built.features.length; i++) {
    expect(built.features[i]!.from).toBeGreaterThanOrEqual(built.features[i - 1]!.from);
  }

  // Height range and surfaces along the lap.
  let lo = Infinity, hi = -Infinity;
  const seen = new Set<string>();
  for (let s = 0; s < route.length; s += 2) {
    const p = route.at(s);
    const y = ground.height(p.x, p.z);
    if (y < lo) lo = y;
    if (y > hi) hi = y;
    seen.add(ground.surface(p.x, p.z));
  }
  expect(hi - lo).toBeGreaterThan(32);
  expect(seen.size).toBeGreaterThanOrEqual(3);

  // Checkpoints ordered and spaced < 220 m.
  const { checkpoints } = route;
  expect(checkpoints[0]).toBe(0);
  expect([...checkpoints].sort((a, b) => a - b)).toEqual(checkpoints);
  for (let i = 0; i < checkpoints.length; i++) {
    expect((checkpoints[i + 1] ?? route.length) - checkpoints[i]!).toBeLessThan(220);
  }
});

test('a lap with two bikes and two manners without a crash', () => {
  for (const [id, how] of [
    ['bike-gas-125', EASY],
    ['bike-gas-125', BRISK],
    ['bike-gas-250', BRISK],
    ['bike-gas-250', FAST],
  ] as const) {
    const ride = rideMap(built, id, how, 0.5);
    expect(ride, `${id} ${how.top}`).toMatchObject({ crash: null, laps: 1 });
    if (how === BRISK) {
      expect(ride.time, id).toBeGreaterThan(110);
      expect(ride.time, id).toBeLessThan(190);
      expect(ride.time, id).toBeGreaterThan(map.parTime * 0.8);
      expect(ride.time, id).toBeLessThan(map.parTime * 1.15);
    }
  }
}, 240_000);

test('the lane is clear of hard obstacles and ground slopes stay smooth', () => {
  const exempt = new Set(['gate', 'bale', 'tyres', 'flag', 'post']);
  for (let s = 0; s < route.length; s += 2) {
    const p = route.at(s), half = route.halfWidth(s);
    for (const o of solids) {
      if (o.deck || exempt.has(o.kind)) continue;
      if (Math.abs(o.x - p.x) > 36 || Math.abs(o.z - p.z) > 36) continue;
      const d = distanceTo({ ...o, bottom: -99, top: 999 }, p.x, 0, p.z);
      expect(d, `${o.kind} at s=${s}`).toBeGreaterThan(half + 1.4);
    }
  }
  const E = 0.08;
  for (let x = region.x0; x <= region.x1; x += 6) {
    for (let z = region.z0; z <= region.z1; z += 6) {
      const h = ground.height(x, z);
      expect(Math.abs(ground.height(x + E, z) - h) / E, `dx at ${x},${z}`).toBeLessThan(1.2);
      expect(Math.abs(ground.height(x, z + E) - h) / E, `dz at ${x},${z}`).toBeLessThan(1.2);
    }
  }
});

/** Full throttle straight ahead from standing. */
function charge(x: number, z: number, heading: number, seconds: number) {
  const s = new RideSession(map, defaultConfig());
  s.placeAt(x, z, heading);
  for (let i = 0; i < seconds * TICK_HZ && !s.sim.view.crashed; i++) {
    s.tick({ ...IDLE, throttle: 0.85 });
  }
  return { s, gone: Math.hypot(s.current.position.x - x, s.current.position.z - z) };
}

test('all water sheets are shallow (<= 0.5 m) and the river ford can be ridden out of', () => {
  for (const w of JUNGLE_WATERS) {
    let deepest = 0;
    for (let x = w.x0; x <= w.x1; x += 3) {
      for (let z = w.z0; z <= w.z1; z += 3) {
        const d = w.level - ground.height(x, z);
        if (d > deepest) deepest = d;
      }
    }
    expect(deepest, `sheet at ${w.level}`).toBeGreaterThan(0.15);
    expect(deepest, `sheet at ${w.level}`).toBeLessThanOrEqual(0.5);
  }
  const fordDepth = JUNGLE_WATERS[0]!.level - ground.height(FORD_POINT.x, FORD_POINT.z);
  expect(fordDepth).toBeGreaterThan(0.15);
  expect(fordDepth).toBeLessThanOrEqual(0.5);
  expect(ground.surface(FORD_POINT.x, FORD_POINT.z)).toBe('mud');

  // Ride out of the river ford in 8 directions without getting trapped.
  for (let i = 0; i < 8; i++) {
    const { s, gone } = charge(FORD_POINT.x, FORD_POINT.z, (i * Math.PI) / 4, 9);
    if (!s.sim.view.crashed) expect(gone, `ford dir ${i}`).toBeGreaterThan(16);
    else expect(s.sim.crashReason, `ford dir ${i}`).toMatch(/tree|rock|plank|bush|crate|bale|post|sign/i);
  }
}, 120_000);

test('the log bridge spans a gully as a rideable deck and the stepped temple towers over the canopy', () => {
  // Gully floor under the bridge is > 2 m below the banks, with a deck solid bridging it.
  const dx = Math.sin(BRIDGE_POINT.heading), dz = Math.cos(BRIDGE_POINT.heading);
  const bankBefore = ground.height(BRIDGE_POINT.x - 14 * dx, BRIDGE_POINT.z - 14 * dz);
  const gullyFloor = ground.height(BRIDGE_POINT.x, BRIDGE_POINT.z);
  const bankAfter = ground.height(BRIDGE_POINT.x + 14 * dx, BRIDGE_POINT.z + 14 * dz);
  expect(bankBefore - gullyFloor).toBeGreaterThan(2.0);
  expect(bankAfter - gullyFloor).toBeGreaterThan(2.0);

  const deck = solids.find((o) => o.deck && Math.hypot(o.x - BRIDGE_POINT.x, o.z - BRIDGE_POINT.z) < 2);
  expect(deck).toBeDefined();
  expect(deck!.top).toBeCloseTo(bankBefore, 1);

  const start = { x: BRIDGE_POINT.x - 22 * dx, z: BRIDGE_POINT.z - 22 * dz, heading: BRIDGE_POINT.heading };
  const across = straightOver(map, 'bike-gas-125', start, 44, 12);
  expect(across).toMatchObject({ crash: null, along: 44 });

  // Stepped temple stands on the high terrace and reaches > 24 m above it.
  const templeProp = map.props.find((p) => p.kind === 'made' && p.make === 'temple');
  expect(templeProp).toBeDefined();
  expect(Math.hypot(templeProp!.x - TEMPLE_POINT.x, templeProp!.z - TEMPLE_POINT.z)).toBeLessThan(1);
  expect(JUNGLE.models.temple!.view).toBeGreaterThanOrEqual(600);
});

test('jungle models, prop budget and draw calls meet requirements', () => {
  const names = Object.keys(JUNGLE.models);
  expect(names.length).toBeGreaterThanOrEqual(14);
  expect(names.filter((n) => JUNGLE.models[n]!.turns !== undefined).length).toBeGreaterThanOrEqual(3);

  for (const [name, model] of Object.entries(JUNGLE.models)) {
    for (const v of [0, 1, 2]) {
      const k = new Kit();
      model.build(k, v);
      const g = k.build();
      const pos = g.getAttribute('position');
      let tris = (g.index ? g.index.count : pos.count) / 3;
      let minY = Infinity, maxY = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      expect(minY, `${name} v${v}`).toBeLessThanOrEqual(0.1);
      expect(minY, `${name} v${v}`).toBeGreaterThanOrEqual(-1.5);
      expect(maxY, `${name} v${v}`).toBeGreaterThan(0.2);
      if (name === 'temple') expect(maxY).toBeGreaterThanOrEqual(24);
      g.dispose();

      if (model.turns) {
        const tk = new Kit();
        model.turns.build(tk);
        const tg = tk.build();
        tris += (tg.index ? tg.index.count : tg.getAttribute('position').count) / 3;
        tg.dispose();
      }
      expect(tris, `${name} v${v} tris`).toBeGreaterThanOrEqual(200);
      expect(tris, `${name} v${v} tris`).toBeLessThanOrEqual(3000);
    }
  }

  expect(map.props.length).toBeLessThanOrEqual(2500);
  const view = createPlace(map, JUNGLE.look, createShared(), ground.height);
  expect(view.meshes.length).toBeLessThanOrEqual(60);
  view.view(new Vector3(0, 20, 0), 1);
  view.dispose();
});

test('a bike stands upright on every practice spot', () => {
  const session = new RideSession(map, defaultConfig());
  for (const spot of map.spots) {
    session.startAt(spot.id);
    const { position } = session.current;
    for (let i = 0; i < 360; i++) session.tick(IDLE);
    expect(session.sim.view.crashed, spot.id).toBe(false);
    expect(Math.hypot(session.current.position.x - position.x, session.current.position.z - position.z), spot.id).toBeLessThan(6);
  }
}, 120_000);
