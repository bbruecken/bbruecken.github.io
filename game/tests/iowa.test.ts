/** Iowa: a lap for every kind of rider, the corn, the pond, and animals nobody can run into. */
import '../src/ride/same-math.ts';
import { expect, test } from 'vitest';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { IOWA_INFO, POND, iowa } from '../src/maps/iowa.ts';
import { RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { BRISK, FAST, rideMap } from './maps-rider.ts';
import { IDLE } from './sim-fixture.ts';

const built = iowa();
const { map } = built;
const { ground, route, region } = map, farm = map.farm!;
const solids = map.ground.solids!.all;
const ANIMALS = ['cow', 'pig', 'chicken', 'horse', 'sheep', 'dog', 'duck', 'finch'];

test('a lap for an easy hand and a quick one, the same each time', () => {
  for (const [id, how] of [['bike-gas-125', BRISK], ['bike-gas-450', FAST], ['bike-electric-mx', BRISK]] as const) {
    const ride = rideMap(built, id, how, 0.5);
    expect(ride, id).toMatchObject({ crash: null, laps: 1 });
    expect(ride.time, id).toBeGreaterThan(60);
    expect(ride.time, id).toBeLessThan(105);
  }
  expect(rideMap(iowa(), 'bike-gas-250', FAST, 0.5)).toEqual(rideMap(built, 'bike-gas-250', FAST, 0.5));
});

test('nothing hard stands on the lane, and nothing grows there', () => {
  for (let s = 0; s < route.length; s += 2) {
    const p = route.at(s), half = route.halfWidth(s);
    for (let off = -half; off <= half; off += 1) expect(farm.crop(p.x + off * Math.cos(p.heading), p.z - off * Math.sin(p.heading)), `at ${s}`).toBe(0);
    for (const o of solids) if (o.kind === 'machine' || o.kind === 'roundbale' || o.kind === 'wall' || o.kind === 'pole' || o.kind === 'tree')
      if (o.kind !== 'pole' || o.top > 3) expect(Math.hypot(o.x - p.x, o.z - p.z) - o.radius, `${o.kind} at ${s}`).toBeGreaterThan(half - 1);
  }
});

test('animals stand clear of the lane and are never solid', () => {
  const mine = map.props.filter((p) => ANIMALS.includes(p.kind));
  for (const kind of ANIMALS) expect(mine.some((p) => p.kind === kind), kind).toBe(true);
  for (const a of mine) {
    const { s, off } = route.locate(a.x, a.z);
    expect(Math.abs(off) - route.halfWidth(s), a.kind).toBeGreaterThan(a.kind === 'finch' ? 4 : 8);
    expect(solids.some((o) => Math.hypot(o.x - a.x, o.z - a.z) < 0.01), a.kind).toBe(false);
  }
});

/** Full throttle straight ahead from standing. */
function charge(x: number, z: number, heading: number, seconds: number) {
  const s = new RideSession(map, defaultConfig());
  s.placeAt(x, z, heading);
  let top = 0;
  for (let i = 0; i < seconds * TICK_HZ && !s.sim.view.crashed; i++) {
    s.tick({ ...IDLE, throttle: 0.8 });
    const v = s.sim.view.velocity;
    top = Math.max(top, Math.hypot(v.x, v.z));
  }
  return { s, top, gone: Math.hypot(s.current.position.x - x, s.current.position.z - z) };
}

test('corn holds a bike back and never stops it', () => {
  // A long row, and grass as long, both as level as the map has them.
  let row: { x: number; z: number } | null = null;
  for (let x = region.x0 + 10; x < region.x1 - 10 && !row; x += 6) for (let z = region.z0 + 10; z < region.z1 - 90 && !row; z += 6)
    if (Array.from({ length: 40 }, (_, i) => farm.crop(x, z + 2 * i)).every((k) => k === 1)) row = { x, z };
  expect(row).not.toBeNull();
  const { x, z } = row!, corn = charge(x, z, 0, 5), road = charge(-128, -60, 0, 5);
  expect(corn.s.sim.crashReason).toBeNull();
  expect(corn.gone).toBeGreaterThan(20);
  expect(corn.gone).toBeLessThan(road.gone * 0.95);
});

test('the pond is shallow: ridden through, stood in and ridden out again on every side', () => {
  expect(farm.pond.level - ground.height(POND.x, POND.z)).toBeGreaterThan(0.2);
  expect(farm.pond.level - ground.height(POND.x, POND.z)).toBeLessThan(1.1);
  for (let i = 0; i < 8; i++) {
    const { s, gone } = charge(POND.x, POND.z, (i * Math.PI) / 4, 9);
    // The dock and the trees are hard, as they look; everything else lets go.
    if (!s.sim.view.crashed) expect(gone, `way ${i}`).toBeGreaterThan(20);
    else expect(s.sim.crashReason, `way ${i}`).toMatch(/tree|dock|plank|step|wood|wall/i);
    s.respawn();
    expect(farm.pond.level).toBeLessThan(s.current.position.y);
  }
});

test('it says what it is', () => {
  expect(IOWA_INFO).toMatchObject({ id: 'iowa', name: 'Iowa', theme: 'farm' });
});
