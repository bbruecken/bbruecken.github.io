/** Palm Island: laps on two bikes and manners, clear lane, shallow water, two-line beach, lighthouse hill, decks and models. */
import '../src/ride/same-math.ts';
import { performance } from 'node:perf_hooks';
import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import type { Surface } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { LAGOON, PALM_ISLAND_INFO, palmIsland } from '../src/maps/places/palm-island.ts';
import { ISLAND_JUMPS, LIGHTHOUSE_AT, SHIPWRECK_AT } from '../src/maps/places/palm-island-scenery.ts';
import { SMALL_CACTUS } from '../src/maps/solids.ts';
import { Kit } from '../src/render/kit.ts';
import { createPlace } from '../src/render/places.ts';
import { ISLAND } from '../src/render/places/island.ts';
import { createShared } from '../src/render/shade.ts';
import { RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { distanceTo } from '../src/sim/obstacles.ts';
import { BRISK, EASY, FAST, rideMap, straightOver } from './maps-rider.ts';
import { IDLE } from './sim-fixture.ts';

const buildStart = performance.now();
const built = palmIsland();
const buildMs = performance.now() - buildStart;
const { map, features } = built;
const { ground, route, region } = map;
const solids = ground.solids!.all;

/** Full throttle straight ahead from standing. */
function charge(x: number, z: number, heading: number, seconds: number) {
  const s = new RideSession(map, defaultConfig());
  s.placeAt(x, z, heading);
  let top = 0;
  for (let i = 0; i < seconds * TICK_HZ && !s.sim.view.crashed; i++) {
    s.tick({ ...IDLE, throttle: 0.85 });
    const v = s.sim.view.velocity;
    top = Math.max(top, Math.hypot(v.x, v.z));
  }
  return { s, top, gone: Math.hypot(s.current.position.x - x, s.current.position.z - z) };
}

test('meets size, feature, prop, draw-call, model and build-time budgets', () => {
  expect(PALM_ISLAND_INFO).toMatchObject({ id: 'palm-island', name: 'Palm Island', theme: 'island' });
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
  expect(features.length).toBeGreaterThanOrEqual(9);
  expect([...features].sort((a, b) => a.from - b.from)).toEqual(features);
  expect(map.props.length).toBeLessThanOrEqual(2500);

  // At least 14 distinct custom models, each 200-3000 triangles and standing on the ground.
  const models = Object.entries(ISLAND.models);
  expect(models.length).toBeGreaterThanOrEqual(14);
  for (const [name, model] of models) {
    const k = new Kit();
    model.build(k, 0);
    const g = k.build();
    const pos = g.getAttribute('position');
    let tris = (g.index ? g.index.count : pos.count) / 3;
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    expect(minY, `${name} minY`).toBeLessThanOrEqual(0.1);
    expect(minY, `${name} minY`).toBeGreaterThanOrEqual(-1.5);
    expect(maxY, `${name} maxY`).toBeGreaterThan(0.2);
    g.dispose();
    if (model.turns) {
      const tk = new Kit();
      model.turns.build(tk);
      const tg = tk.build();
      tris += (tg.index ? tg.index.count : tg.getAttribute('position').count) / 3;
      tg.dispose();
    }
    expect(tris, `${name} tris`).toBeGreaterThanOrEqual(200);
    expect(tris, `${name} tris`).toBeLessThanOrEqual(3000);
  }

  // Place render view stays within 60 draw calls.
  const view = createPlace(map, ISLAND.look, createShared(), ground.height);
  expect(view.meshes.length).toBeLessThanOrEqual(60);
  view.view(new Vector3(0, 2, 0), 1);
  view.dispose();
});

test('a lap with two bikes and two manners finishes cleanly and deterministically', () => {
  for (const [id, how] of [
    ['bike-gas-125', EASY],
    ['bike-gas-125', BRISK],
    ['bike-gas-250', BRISK],
    ['bike-gas-250', FAST],
  ] as const) {
    const ride = rideMap(built, id, how, 0.5);
    expect(ride, `${id} ${how.top}`).toMatchObject({ crash: null, laps: 1 });
    if (how === BRISK) {
      expect(ride.time, id).toBeGreaterThanOrEqual(110);
      expect(ride.time, id).toBeLessThanOrEqual(190);
      expect(ride.time, id).toBeGreaterThan(map.parTime * 0.8);
      expect(ride.time, id).toBeLessThan(map.parTime * 1.15);
    }
  }
  expect(rideMap(palmIsland(), 'bike-gas-250', BRISK, 0.5)).toEqual(rideMap(built, 'bike-gas-250', BRISK, 0.5));
}, 180_000);

test('the lane is clear of solids and uses at least three surfaces', () => {
  const ALLOWED_NEAR = new Set([
    'gate', 'bale', 'tyres', 'flag', 'post', 'banner', 'sign', 'arrow', 'cone',
    'crate', 'pallet', 'barrel', 'bin', 'carton', 'pot',
  ]);
  const seen = new Set<Surface>();
  for (let s = 0; s < route.length; s += 3) {
    const p = route.at(s), half = route.halfWidth(s);
    seen.add(ground.surface(p.x, p.z));
    for (const o of solids) {
      if (ALLOWED_NEAR.has(o.kind)) continue;
      const d = distanceTo({ ...o, bottom: -99, top: 999 }, p.x, 0, p.z);
      expect(d, `${o.kind} at s=${s}`).toBeGreaterThan(half + 1.5);
    }
  }
  for (const p of map.props) {
    if (p.kind === 'gate') continue;
    const { s, off } = route.locate(p.x, p.z);
    expect(off, `${p.kind} at s=${s.toFixed(0)}`).toBeGreaterThan(route.halfWidth(s) + (p.kind !== 'tree' ? 0.3 : (p.scale ?? 1) < SMALL_CACTUS ? 2.2 : 5));
  }
  expect(seen.size).toBeGreaterThanOrEqual(3);
});

test('sea and lagoon are at most 0.5 m deep and a bike can ride out of both', () => {
  for (let x = region.x0; x <= region.x1; x += 6) {
    for (let z = region.z0; z <= region.z1; z += 6) {
      const h = ground.height(x, z);
      expect(-h, `sea depth at ${x},${z}`).toBeLessThanOrEqual(0.5);
      if (x >= -68 && x <= 44 && z >= -102 && z <= -8) {
        expect(LAGOON.level - h, `lagoon depth at ${x},${z}`).toBeLessThanOrEqual(0.5);
      }
    }
  }

  // Lagoon center is wet mud and ridden out in all 8 compass directions.
  expect(LAGOON.level - ground.height(LAGOON.x, LAGOON.z)).toBeGreaterThan(0.2);
  expect(ground.surface(LAGOON.x, LAGOON.z)).toBe('mud');
  for (let i = 0; i < 8; i++) {
    const { s, gone } = charge(LAGOON.x, LAGOON.z, (i * Math.PI) / 4, 9);
    if (!s.sim.view.crashed) expect(gone, `lagoon way ${i}`).toBeGreaterThan(20);
    else expect(s.sim.crashReason, `lagoon way ${i}`).toMatch(/tree|post|sign|rock|bale|fence|crate|pallet|barrel/i);
  }

  // Shallow sea off North Beach can be ridden straight back onto dry sand.
  expect(ground.height(40, 305)).toBeLessThan(0);
  const sea = charge(40, 305, Math.PI, 8);
  expect(sea.s.sim.crashReason).toBeNull();
  expect(sea.gone).toBeGreaterThan(35);
  expect(ground.height(sea.s.current.position.x, sea.s.current.position.z)).toBeGreaterThan(0.5);
}, 180_000);

test('island specials: two-line beach, 35 m lighthouse hill, lagoon ford, rideable decks and off-track jumps', () => {
  // Two-line North Beach: firm wet hardpack toward the ocean (off < 0) and soft sand toward the dunes (off > 0).
  const beachS = map.spots.find((sp) => sp.id === 'beach')!.s + 40;
  const bp = route.at(beachS);
  const wet = ground.surface(bp.x - 4 * Math.cos(bp.heading), bp.z + 4 * Math.sin(bp.heading));
  const dry = ground.surface(bp.x + 4 * Math.cos(bp.heading), bp.z - 4 * Math.sin(bp.heading));
  expect(wet).toBe('hardpack');
  expect(dry).toBe('sand');

  // Lighthouse hill summit rises above 32 m with the lighthouse standing on it.
  let peak = -Infinity;
  for (let s = 0; s < route.length; s += 4) {
    const p = route.at(s);
    peak = Math.max(peak, ground.height(p.x, p.z));
  }
  expect(peak).toBeGreaterThan(32);
  expect(ground.height(LIGHTHOUSE_AT.x, LIGHTHOUSE_AT.z)).toBeGreaterThan(28);

  // Racing line crosses the shallow lagoon ford on mud under lagoon water.
  const fordS = map.spots.find((sp) => sp.id === 'lagoon')!.s + 46;
  const fp = route.at(fordS);
  expect(ground.height(fp.x, fp.z)).toBeLessThan(LAGOON.level);
  expect(LAGOON.level - ground.height(fp.x, fp.z)).toBeLessThanOrEqual(0.5);
  expect(ground.surface(fp.x, fp.z)).toBe('mud');

  // Rideable wooden boardwalk & shipwreck decks exist as deck solids.
  const decks = solids.filter((o) => o.deck);
  expect(decks.length).toBeGreaterThanOrEqual(7);
  expect(decks.some((o) => Math.hypot(o.x - SHIPWRECK_AT.x, o.z - SHIPWRECK_AT.z) < 2)).toBe(true);

  // Off-track jumps can be rolled and jumped cleanly.
  const firstJump = ISLAND_JUMPS[0]!;
  const runFrom = {
    x: firstJump.x - 36 * Math.sin(firstJump.heading),
    z: firstJump.z - 36 * Math.cos(firstJump.heading),
    heading: firstJump.heading,
  };
  const ride = straightOver(map, 'bike-gas-250', runFrom, 36 + firstJump.shape.length + 20, 14);
  expect(ride.crash).toBeNull();
  expect(ride.along).toBeGreaterThanOrEqual(Math.round(36 + firstJump.shape.length + 18));
}, 180_000);
