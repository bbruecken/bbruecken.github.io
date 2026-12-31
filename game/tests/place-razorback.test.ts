/** Razorback: open downhill freeride mountain, suspension work in rock garden & big drop, multi-lines, models and budgets. */
import '../src/ride/same-math.ts';
import { performance } from 'node:perf_hooks';
import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import type { Surface } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { FREERIDE, RAZORBACK_INFO, razorback } from '../src/maps/places/razorback.ts';
import { SMALL_CACTUS } from '../src/maps/solids.ts';
import { Kit } from '../src/render/kit.ts';
import { createPlace } from '../src/render/places.ts';
import { RIDGE } from '../src/render/places/ridge.ts';
import { createShared } from '../src/render/shade.ts';
import { distanceTo } from '../src/sim/obstacles.ts';
import { BRISK, EASY, rideMap, straightOver } from './maps-rider.ts';
import { bike, clamp } from './sim-rider.ts';

const built = razorback();
const { map, features, zones } = built;
const { ground, route, region } = map;
const solids = ground.solids!.all;

test('meets size, height drop, prop, draw-call, model and build-time budgets', () => {
  expect(RAZORBACK_INFO).toMatchObject({ id: 'razorback', name: 'Razorback', theme: 'ridge' });
  const buildStart = performance.now();
  razorback();
  const buildMs = performance.now() - buildStart;
  expect(buildMs).toBeLessThan(1500);
  expect(region.x1 - region.x0).toBeGreaterThanOrEqual(420);
  expect(region.x1 - region.x0).toBeLessThanOrEqual(500);
  expect(region.z1 - region.z0).toBeGreaterThanOrEqual(580);
  expect(region.z1 - region.z0).toBeLessThanOrEqual(660);
  expect(route.closed).toBe(false);
  expect(route.length).toBeGreaterThanOrEqual(1500);
  expect(route.length).toBeLessThanOrEqual(2000);
  expect(map.laps).toBe(1);
  expect(map.grid.length).toBe(12);
  expect(map.spots.length).toBeGreaterThanOrEqual(6);
  expect(map.spots.length).toBeLessThanOrEqual(8);
  expect(features.length).toBeGreaterThanOrEqual(8);
  expect([...features].sort((a, b) => a.from - b.from)).toEqual(features);
  expect(map.props.length).toBeLessThanOrEqual(2200);

  // Height falls by at least 140 m from summit to dry riverbed (target 150-190 m).
  const startPt = route.at(0), endPt = route.at(route.length);
  const drop = ground.height(startPt.x, startPt.z) - ground.height(endPt.x, endPt.z);
  expect(drop).toBeGreaterThanOrEqual(140);
  expect(drop).toBeLessThanOrEqual(200);

  // Route never comes closer than 2 * halfWidth + 6 m to itself on non-adjacent sections.
  for (let s1 = 0; s1 < route.length; s1 += 8) {
    const p1 = route.at(s1);
    const need = 2 * route.halfWidth(s1) + 6;
    for (let s2 = s1 + 85; s2 < route.length; s2 += 8) {
      const p2 = route.at(s2);
      const d = Math.hypot(p1.x - p2.x, p1.z - p2.z);
      expect(d, `route self-clearance s1=${s1} s2=${s2}`).toBeGreaterThanOrEqual(need);
    }
  }

  // At least 14 custom models, each 200 to 3000 triangles and standing on the ground.
  const models = Object.entries(RIDGE.models);
  expect(models.length).toBeGreaterThanOrEqual(14);
  let moving = 0;
  for (const [name, model] of models) {
    if (model.turns || model.sways) moving++;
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
      expect(maxY, `${name} v${variant} maxY`).toBeGreaterThan(name === 'garden_stone' ? 0.05 : 0.2);
      g.dispose();
      if (model.turns) {
        const tk = new Kit();
        model.turns.build(tk);
        const tg = tk.build();
        tris += (tg.index ? tg.index.count : tg.getAttribute('position').count) / 3;
        tg.dispose();
      }
      expect(tris, `${name} v${variant} tris`).toBeGreaterThanOrEqual(name === 'garden_stone' ? 60 : 200);
      expect(tris, `${name} v${variant} tris`).toBeLessThanOrEqual(3000);
    }
  }
  expect(moving).toBeGreaterThanOrEqual(3);

  // Place render view stays within 60 draw calls.
  const shared = createShared();
  const view = createPlace(map, RIDGE.look, shared, ground.height);
  console.log(
    `razorback stats: build ${buildMs.toFixed(0)} ms, route ${route.length.toFixed(1)} m, drop ${drop.toFixed(1)} m, ` +
    `props ${map.props.length}, models ${models.length}, drawCalls ${view.meshes.length}`,
  );
  console.log(
    'razorback features:',
    features.map((f) => `${f.kind}@${Math.round(f.from)}-${Math.round(f.lip)}-${Math.round(f.land)}`).join(', '),
  );
  expect(view.meshes.length).toBeLessThanOrEqual(60);
  view.view(new Vector3(200, 100, 300), 1);
  view.dispose();
});

test('two bikes and two manners reach the bottom without a crash, and suspension works in rock garden & big drop', () => {
  const spec250 = BIKES.get('bike-gas-250')!;
  const travel = Math.min(spec250.front.suspension.travel, spec250.rear.suspension.travel);

  for (const [id, how] of [
    ['bike-gas-125', EASY],
    ['bike-gas-125', BRISK],
    ['bike-gas-250', EASY],
    ['bike-gas-250', BRISK],
  ] as const) {
    // Track suspension compression during the rock garden and big drop on bike-gas-250 BRISK.
    let gardenCycles = 0;
    let gardenPeak = 0;
    let gardenTrough = 1;
    let gardenMax = 0;
    let gardenMin = 1;
    let rising = true;
    let bigDropMaxFront = 0;
    let bigDropMaxRear = 0;
    let chuteMax = 0;

    const ride = rideMap(built, id, how, 0.5, 1, 0, undefined, (_step, b) => {
      if (id !== 'bike-gas-250' || how !== BRISK) return;
      const p = b.sim.view.position;
      const s = route.locate(p.x, p.z).s;
      const fc = b.sim.view.front.compression;
      const rc = b.sim.view.rear.compression;
      const c = Math.max(fc, rc);

      if (s >= zones.rockGarden.from && s <= zones.rockGarden.to) {
        if (fc > gardenMax) gardenMax = fc;
        if (fc < gardenMin) gardenMin = fc;
        // Count distinct >= 0.08 m up-and-down oscillations in front fork compression.
        if (rising) {
          if (fc > gardenPeak) gardenPeak = fc;
          if (gardenPeak - fc >= 0.08) {
            gardenCycles++;
            gardenTrough = fc;
            rising = false;
          }
        } else {
          if (fc < gardenTrough) gardenTrough = fc;
          if (fc - gardenTrough >= 0.08) {
            gardenCycles++;
            gardenPeak = fc;
            rising = true;
          }
        }
      }
      if (s >= zones.chute.from && s <= zones.chute.to + 30) {
        if (c > chuteMax) chuteMax = c;
      }
      if (s >= zones.bigDrop.lip && s <= zones.bigDrop.land + 32) {
        if (fc > bigDropMaxFront) bigDropMaxFront = fc;
        if (rc > bigDropMaxRear) bigDropMaxRear = rc;
      }
    });

    expect(ride, `${id} ${how.top}`).toMatchObject({ crash: null, laps: 1 });
    if (how === BRISK) {
      expect(ride.time, id).toBeGreaterThanOrEqual(110);
      expect(ride.time, id).toBeLessThanOrEqual(170);
      expect(ride.time, id).toBeGreaterThan(map.parTime * 0.8);
      expect(ride.time, id).toBeLessThan(map.parTime * 1.15);
    }

    if (id === 'bike-gas-250' && how === BRISK) {
      console.log(
        `razorback suspension: rockGarden range ${(gardenMax - gardenMin).toFixed(3)} m (${gardenCycles} swings >=0.08m), ` +
        `chute max ${chuteMax.toFixed(3)} m, bigDrop max front ${bigDropMaxFront.toFixed(3)} m / rear ${bigDropMaxRear.toFixed(3)} m (travel ${travel.toFixed(3)} m)`,
      );
      expect(gardenMax - gardenMin).toBeGreaterThanOrEqual(0.08);
      expect(gardenCycles).toBeGreaterThanOrEqual(4);
      expect(Math.max(bigDropMaxFront, bigDropMaxRear)).toBeGreaterThanOrEqual(travel * (2 / 3));
    }
  }
}, 180_000);

test('the lane is clear (>= 1.5 m to solids except flags/posts) and uses at least three surfaces', () => {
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
    if (p.kind === 'gate' || p.make === 'garden_stone') continue;
    const { s, off } = route.locate(p.x, p.z);
    expect(off, `${p.kind} at s=${s.toFixed(0)}`).toBeGreaterThan(
      route.halfWidth(s) + (p.kind !== 'tree' ? 0.3 : (p.scale ?? 1) < SMALL_CACTUS ? 2.2 : 5),
    );
  }
  expect(seen.size).toBeGreaterThanOrEqual(3);
  expect(seen.has('hardpack')).toBe(true);
  expect(seen.has('sand')).toBe(true);
  expect(seen.has('loam')).toBe(true);
});

test('easy lines beside the big drop and canyon gap stay smooth, and off-route kickers land cleanly', () => {
  const rideOffset = (fromS: number, toS: number, off: number, pace: number) => {
    const at = (s: number) => {
      const p = route.at(s);
      return { x: p.x + off * Math.cos(p.heading), z: p.z - off * Math.sin(p.heading), heading: p.heading };
    };
    const b = bike(0.5, ground, 'bike-gas-125'), start = at(fromS);
    b.sim.reset({ x: start.x, y: ground.height(start.x, start.z), z: start.z }, start.heading);
    let s = fromS, airTicks = 0;
    for (let t = 0; t < 35 && s < toS && !b.sim.view.crashed; t += 1 / TICK_HZ) {
      const { position: p, velocity: v } = b.sim.view;
      s = route.locate(p.x, p.z, s).s;
      const aim = at(s + Math.max(6, b.speed * 0.7));
      const error = Math.atan2(aim.x - p.x, aim.z - p.z) - Math.atan2(v.x, v.z);
      const { telemetry } = b.step({
        steer: b.speed < 2 ? 0 : clamp(1.5 * Math.atan2(Math.sin(error), Math.cos(error)), -1, 1),
        throttle: clamp(0.15 + (pace - b.speed) * 0.35, 0, 1),
      });
      if (!telemetry.frontGrounded && !telemetry.rearGrounded) airTicks++;
    }
    return { crash: b.sim.crashReason, s, air: airTicks / TICK_HZ };
  };

  // Easy left line beside the Big Drop rolls down cleanly.
  const easyDrop = rideOffset(zones.bigDrop.from - 8, zones.bigDrop.land + 20, 6.2, 9);
  expect(easyDrop.crash).toBeNull();
  expect(easyDrop.s).toBeGreaterThanOrEqual(zones.bigDrop.land + 18);
  expect(easyDrop.air).toBeLessThan(0.35);

  // Easy left line beside the Canyon Gap rolls across with wheels down.
  const easyGap = rideOffset(zones.canyonGap.from - 8, zones.canyonGap.land + 20, 6.2, 9);
  expect(easyGap.crash).toBeNull();
  expect(easyGap.s).toBeGreaterThanOrEqual(zones.canyonGap.land + 18);
  expect(easyGap.air).toBeLessThan(0.25);

  // All 4 off-route freeride kickers can be rolled and jumped cleanly.
  expect(FREERIDE.length).toBeGreaterThanOrEqual(3);
  for (const [i, l] of FREERIDE.entries()) {
    const from = { x: l.x - 28 * Math.sin(l.heading), z: l.z - 28 * Math.cos(l.heading), heading: l.heading };
    for (const pace of [6, 14]) {
      const r = straightOver(map, 'bike-gas-250', from, 58 + l.shape.length, pace);
      expect(r.crash, `freeride kicker ${i} at ${pace} m/s`).toBeNull();
    }
  }
}, 180_000);

test('beyond terrain meets the region edges cleanly', () => {
  for (const [x, z] of [[region.x0, 300], [region.x1, 300], [230, region.z0], [230, region.z1]] as const) {
    expect(Math.abs(map.beyond!(x, z) - ground.height(x, z))).toBeLessThan(3);
  }
});
