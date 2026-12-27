/** The mountain: ridden top to bottom in every mode, the easy line, the open snow, and slopes that hold. */
import '../src/ride/same-math.ts';
import { expect, test } from 'vitest';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { BOWL, mountain } from '../src/maps/mountain.ts';
import { RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { BRISK, FAST, rideMap, straightOver } from './maps-rider.ts';
import { bike, clamp } from './sim-rider.ts';
import { IDLE } from './sim-fixture.ts';

const built = mountain();
const { map } = built;
const { ground, route, region } = map;

test.each([0.25, 0.5, 1])('ridden from summit to valley at assist %d, on weak and strong bikes', (assist) => {
  for (const [id, how] of [['bike-gas-125', BRISK], ['bike-gas-450', FAST], ['bike-electric-mx', BRISK]] as const) {
    const ride = rideMap(built, id, assist < 0.5 ? { ...how, body: true, slowing: 4 } : how, assist);
    expect(ride, id).toMatchObject({ crash: null, laps: 1 });
    expect(ride.time).toBeGreaterThan(90);
    expect(ride.time).toBeLessThan(150);
    // Off every one of the big jumps.
    const lips = built.features.filter((f) => f.kind !== 'whoops' && f.land - f.lip > 12);
    for (const f of lips) expect(ride.airs.some((a) => a.air > 0.5 && a.s > f.lip - 4 && a.s < f.lip + 6), `${id} lip at ${f.lip}`).toBe(true);
  }
});

test.each([5, 9, 14])('the easy line passes the creek gap with both wheels down, %d m/s', (pace) => {
  const gap = built.features.find((f) => f.kind === 'gap')!, off = -(route.halfWidth(gap.lip) - 2);
  const at = (s: number) => {
    const p = route.at(s);
    return { x: p.x + off * Math.cos(p.heading), z: p.z - off * Math.sin(p.heading), heading: p.heading };
  };
  const b = bike(0.5, ground, 'bike-gas-125'), from = at(gap.from);
  b.sim.reset({ x: from.x, y: ground.height(from.x, from.z), z: from.z }, from.heading);
  let s = gap.from, high = 0;
  for (let t = 0; t < 40 && s < gap.land + 25 && !b.sim.view.crashed; t += 1 / TICK_HZ) {
    const { position: p, velocity: v } = b.sim.view, aim = at(s + Math.max(6, b.speed * 0.7));
    s = route.locate(p.x, p.z, s).s;
    const error = Math.atan2(aim.x - p.x, aim.z - p.z) - Math.atan2(v.x, v.z);
    const { telemetry } = b.step({
      steer: b.speed < 2 ? 0 : clamp(1.5 * Math.atan2(Math.sin(error), Math.cos(error)), -1, 1), throttle: clamp(0.15 + (pace - b.speed) * 0.35, 0, 1),
    });
    if (!telemetry.frontGrounded && !telemetry.rearGrounded) high++;
  }
  expect(b.sim.crashReason).toBeNull();
  expect(s).toBeGreaterThan(gap.land + 24);
  expect(high / TICK_HZ).toBeLessThan(0.25);
});

test('the kickers down the open snow can be rolled and jumped', () => {
  for (const [i, l] of BOWL.entries()) {
    const from = { x: l.x - 30 * Math.sin(l.heading), z: l.z - 30 * Math.cos(l.heading), heading: l.heading };
    for (const pace of [5, 12, 20]) expect(straightOver(map, 'bike-gas-250', from, 65 + l.shape.length, pace).crash, `kicker ${i} at ${pace} m/s`).toBeNull();
  }
});

test('a bike held on its brakes anywhere on the mountain stays there, and nothing slides out of the world', () => {
  const s = new RideSession(map, defaultConfig());
  for (let x = region.x0 + 8; x < region.x1; x += 37)
    for (let z = region.z0 + 8; z < region.z1; z += 37) {
      const n = ground.normal(x, z);
      s.placeAt(x, z, Math.atan2(n.x, n.z));
      for (let i = 0; i < 2 * TICK_HZ; i++) s.tick({ ...IDLE, frontBrake: 0.6, rearBrake: 0.6 });
      const { x: px, z: pz } = s.current.position;
      expect(s.sim.view.crashed, `${x}, ${z}`).toBe(false);
      expect(Math.hypot(px - x, pz - z), `${x}, ${z}`).toBeLessThan(6);
    }
});

test('the drawn land past the edge meets the ground, and goes down to a valley', () => {
  for (const [x, z] of [[region.x0, 200], [region.x1, 200], [200, region.z0], [200, region.z1]] as const) {
    expect(Math.abs(map.beyond!(x, z) - ground.height(x, z))).toBeLessThan(3);
    expect(map.beyond!(x + Math.sign(x - 192) * (z === 200 ? 500 : 0), z + Math.sign(z - 272) * (z === 200 ? 0 : 500))).toBeLessThan(130);
  }
});
