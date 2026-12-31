/** Missouri: laps on two bikes and manners, clear lane, shallow brown river, swings, watcher, giant puppy and landmarks. */
import '../src/ride/same-math.ts';
import { performance } from 'node:perf_hooks';
import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import type { Surface } from '../src/contracts/bike.ts';
import type { Swing } from '../src/contracts/map.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import {
  ARCH_AT, MISSOURI_INFO, MISSOURI_JUMPS, PUPPY_AT, RIVER_LEVEL, RIVER_WATER, RIVERBOAT_AT, SWINGS, WATCHERS, missouri,
} from '../src/maps/places/missouri.ts';
import { SMALL_CACTUS } from '../src/maps/solids.ts';
import { Kit } from '../src/render/kit.ts';
import { createPlace } from '../src/render/places.ts';
import { MISSOURI } from '../src/render/places/missouri.ts';
import { createShared } from '../src/render/shade.ts';
import { SwingView } from '../src/render/swings.ts';
import { RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { armAt, meets } from '../src/ride/swings.ts';
import { distanceTo } from '../src/sim/obstacles.ts';
import { BRISK, EASY, rideMap, straightOver } from './maps-rider.ts';
import { IDLE } from './sim-fixture.ts';

const buildStart = performance.now();
const built = missouri();
const buildMs = performance.now() - buildStart;
const { map, features } = built;
const { ground, route, region } = map;
const solids = ground.solids!.all;
const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 };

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

/** Point on the lane where a swing strikes (centerline for tongue/tail, head impact line for hammer). */
function strikePoint(sw: Swing): { x: number; z: number; heading: number; s: number } {
  const probe = sw.kind === 'hammer' ? sw.reach - sw.thick * 0.5 : sw.reach - 2.2;
  const px = sw.x + Math.sin(sw.mid) * probe;
  const pz = sw.z + Math.cos(sw.mid) * probe;
  const loc = route.locate(px, pz);
  const on = route.at(loc.s);
  return sw.kind === 'hammer'
    ? { x: px, z: pz, heading: on.heading, s: loc.s }
    : { x: on.x, z: on.z, heading: on.heading, s: loc.s };
}

test('meets size, feature, prop, draw-call, model and build-time budgets', () => {
  expect(MISSOURI_INFO).toMatchObject({ id: 'missouri', name: 'Missouri', theme: 'missouri' });
  expect(buildMs).toBeLessThan(4000);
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
  const models = Object.entries(MISSOURI.models);
  expect(models.length).toBeGreaterThanOrEqual(14);
  for (const [name, model] of models) {
    for (const variant of [0, 1]) {
      const k = new Kit();
      model.build(k, variant);
      const g = k.build();
      const pos = g.getAttribute('position');
      let tris = (g.index ? g.index.count : pos.count) / 3;
      let minY = Infinity, maxY = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      expect(minY, `${name} v${variant} minY`).toBeLessThanOrEqual(0.1);
      expect(minY, `${name} v${variant} minY`).toBeGreaterThanOrEqual(-1.5);
      expect(maxY, `${name} v${variant} maxY`).toBeGreaterThan(0.2);
      g.dispose();
      if (model.turns) {
        const tk = new Kit();
        model.turns.build(tk);
        const tg = tk.build();
        tris += (tg.index ? tg.index.count : tg.getAttribute('position').count) / 3;
        tg.dispose();
      }
      expect(tris, `${name} v${variant} tris`).toBeGreaterThanOrEqual(200);
      expect(tris, `${name} v${variant} tris`).toBeLessThanOrEqual(3000);
    }
  }

  // Place render view stays within 60 draw calls, and SwingView builds & updates cleanly.
  const shared = createShared();
  const view = createPlace(map, MISSOURI.look, shared, ground.height);
  expect(view.meshes.length).toBeLessThanOrEqual(60);
  view.view(new Vector3(0, 2, 0), 1);
  view.dispose();

  const swingsView = new SwingView(map, shared);
  expect(swingsView.group.children.length).toBe(SWINGS.length + WATCHERS.length);
  swingsView.update(1.2, { x: 0, y: 6, z: 44 }, new Vector3(0, 10, 60), 1 / 60);
  swingsView.dispose();
});

test('a lap with two bikes and two manners finishes cleanly and deterministically', () => {
  for (const [id, how] of [
    ['bike-gas-125', EASY],
    ['bike-gas-125', BRISK],
    ['bike-gas-250', EASY],
    ['bike-gas-250', BRISK],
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
  expect(rideMap(missouri(), 'bike-gas-250', BRISK, 0.5)).toEqual(rideMap(built, 'bike-gas-250', BRISK, 0.5));
}, 180_000);

test('every solid is at least 1.5 m from the lane edge and the lap uses at least three surfaces', () => {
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
      expect(d, `${o.kind} at (${o.x.toFixed(1)},${o.z.toFixed(1)}) near s=${s}`).toBeGreaterThanOrEqual(half + 1.5);
    }
  }
  for (const p of map.props) {
    if (p.kind === 'gate') continue;
    const { s, off } = route.locate(p.x, p.z);
    expect(off, `${p.kind} at s=${s.toFixed(0)}`).toBeGreaterThan(route.halfWidth(s) + (p.kind !== 'tree' ? 0.3 : (p.scale ?? 1) < SMALL_CACTUS ? 2.2 : 5));
  }
  expect(seen.size).toBeGreaterThanOrEqual(3);
});

test('the brown river is at most 0.5 m deep everywhere and can be ridden out of', () => {
  for (let x = RIVER_WATER.x0; x <= RIVER_WATER.x1; x += 6) {
    for (let z = RIVER_WATER.z0; z <= RIVER_WATER.z1; z += 6) {
      const h = ground.height(x, z);
      expect(RIVER_LEVEL - h, `river depth at ${x},${z}`).toBeLessThanOrEqual(0.5);
    }
  }

  // River ford center is shallow mud under the river water and can be ridden straight out onto dry banks.
  const ford = { x: 214, z: 140 };
  expect(ground.height(ford.x, ford.z)).toBeLessThan(RIVER_LEVEL);
  expect(RIVER_LEVEL - ground.height(ford.x, ford.z)).toBeLessThanOrEqual(0.5);
  expect(ground.surface(ford.x, ford.z)).toBe('mud');

  for (const heading of [Math.PI / 2, -Math.PI / 2, 0, Math.PI]) {
    const { s, gone } = charge(ford.x, ford.z, heading, 8);
    if (!s.sim.view.crashed) {
      expect(gone, `ford heading ${heading.toFixed(2)}`).toBeGreaterThan(22);
    } else {
      expect(s.sim.crashReason, `ford heading ${heading.toFixed(2)}`).toMatch(/tree|post|sign|rock|bale|fence|crate|pallet|barrel|plank/i);
    }
  }
  // Riding directly west out of the river near the riverboat landing climbs cleanly onto dry ground.
  const exit = charge(268, -45, -Math.PI / 2, 8);
  expect(exit.s.sim.crashReason).toBeNull();
  expect(ground.height(exit.s.current.position.x, exit.s.current.position.z)).toBeGreaterThan(RIVER_LEVEL + 0.5);
}, 180_000);

test('each swing reaches over the lane, has >= 1.5 s free windows, and a waiting rider passes unhurt', () => {
  expect(SWINGS.map((s) => s.kind)).toEqual(['tongue', 'tail', 'hammer', 'hammer']);

  for (const [idx, sw] of SWINGS.entries()) {
    const target = strikePoint(sw);
    // Lane at every swing is 8 m half-width and no jump lies within 40 m.
    expect(route.halfWidth(target.s), `swing ${idx} halfWidth`).toBeCloseTo(8, 1);
    for (const f of features) {
      const dist = Math.min(Math.abs(target.s - f.from), Math.abs(target.s - f.land));
      expect(dist, `swing ${idx} jump clearance`).toBeGreaterThanOrEqual(40);
    }

    // Check that the swing's tip/head reaches into the lane during its cycle.
    let reachedLane = false;
    for (let t = 0; t < sw.every * 2; t += 0.02) {
      const { to } = armAt(sw, ground, t);
      const loc = route.locate(to.x, to.z);
      if (loc.off < route.halfWidth(loc.s) && to.y - ground.height(to.x, to.z) < 2.2) {
        reachedLane = true;
        break;
      }
    }
    expect(reachedLane, `swing ${idx} (${sw.kind}) reaches over lane`).toBe(true);

    // Measure longest continuous free window over 2 cycles at the strike point in the lane.
    const pt = { x: target.x, y: ground.height(target.x, target.z) + 0.75, z: target.z };
    const dt = 0.02;
    let curFree = 0, bestFree = 0, hitsAtPoint = 0;
    for (let t = 0; t < sw.every * 2; t += dt) {
      if (meets(sw, ground, pt, UPRIGHT, t)) {
        hitsAtPoint++;
        curFree = 0;
      } else {
        curFree += dt;
        if (curFree > bestFree) bestFree = curFree;
      }
    }
    expect(hitsAtPoint, `swing ${idx} (${sw.kind}) hits strike point`).toBeGreaterThan(0);
    expect(bestFree, `swing ${idx} (${sw.kind}) free window`).toBeGreaterThanOrEqual(1.5);

    // A rider who waits before the swing for a free window passes straight through unhurt.
    const back = sw.kind === 'hammer' ? 12 : 22;
    const startX = target.x - back * Math.sin(target.heading);
    const startZ = target.z - back * Math.cos(target.heading);
    const need = back + (sw.kind === 'hammer' ? 10 : 18);
    let passedClean = false;
    for (let wait = 0; wait < sw.every && !passedClean; wait += 0.25) {
      const session = new RideSession(map, defaultConfig());
      session.placeAt(startX, startZ, target.heading);
      session.sharedClock = wait;
      for (let i = 0; i < Math.ceil(5.0 * TICK_HZ) && !session.sim.view.crashed; i++) {
        session.sharedClock = wait + (i + 1) / TICK_HZ;
        session.tick({ ...IDLE, throttle: 0.95 });
        const dx = session.current.position.x - startX;
        const dz = session.current.position.z - startZ;
        const along = dx * Math.sin(target.heading) + dz * Math.cos(target.heading);
        if (along >= need) {
          if (session.swings.hits === 0 && !session.sim.view.crashed) passedClean = true;
          break;
        }
      }
    }
    expect(passedClean, `waiting rider passes swing ${idx} (${sw.kind}) unhurt`).toBe(true);
  }
}, 180_000);

test('Missouri specials: giant puppy, Paw Alley under chin, glaring schnauzer, riverboat dock, Silver Arch and freeride jumps', () => {
  // Giant puppy stands at center with solid body & paws clear of the lanes, and Paw Alley open under its chin.
  expect(map.props.some((p) => p.make === 'puppy' && p.x === PUPPY_AT.x && p.z === PUPPY_AT.z)).toBe(true);
  expect(map.props.some((p) => p.make === 'puppyHead' && p.x === PUPPY_AT.x && p.z === PUPPY_AT.z)).toBe(true);
  const pawAlley = straightOver(map, 'bike-gas-250', { x: 0, z: 36, heading: Math.PI }, 16, 10);
  expect(pawAlley.crash).toBeNull();
  expect(pawAlley.along).toBeGreaterThanOrEqual(16);

  // Miniature schnauzer watcher sits 5-7 m beside the lane with growls = 9.
  expect(WATCHERS.length).toBe(1);
  const w = WATCHERS[0]!;
  expect(w.growls).toBe(9);
  const wLoc = route.locate(w.x, w.z);
  const besideLane = wLoc.off - route.halfWidth(wLoc.s);
  expect(besideLane).toBeGreaterThanOrEqual(5);
  expect(besideLane).toBeLessThanOrEqual(7);

  // Rideable wooden riverboat dock exists as deck solids beside the moored riverboat.
  const decks = solids.filter((o) => o.deck);
  expect(decks.length).toBeGreaterThanOrEqual(3);
  expect(map.props.some((p) => p.make === 'riverboat' && Math.hypot(p.x - RIVERBOAT_AT.x, p.z - RIVERBOAT_AT.z) < 1)).toBe(true);
  expect(map.props.some((p) => p.make === 'silverArch' && Math.hypot(p.x - ARCH_AT.x, p.z - ARCH_AT.z) < 1)).toBe(true);

  // Off-track freeride jumps can be rolled and jumped cleanly.
  const firstJump = MISSOURI_JUMPS[0]!;
  const runFrom = {
    x: firstJump.x - 36 * Math.sin(firstJump.heading),
    z: firstJump.z - 36 * Math.cos(firstJump.heading),
    heading: firstJump.heading,
  };
  const ride = straightOver(map, 'bike-gas-250', runFrom, 36 + firstJump.shape.length + 18, 14);
  expect(ride.crash).toBeNull();
  expect(ride.along).toBeGreaterThanOrEqual(Math.round(36 + firstJump.shape.length + 16));
}, 180_000);
