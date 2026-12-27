/** The built tracks: smooth ground, a route that knows where it is, and laps that can be ridden. */
import '../src/ride/same-math.ts';
import { SMALL_CACTUS } from '../src/maps/solids.ts';
import { performance } from 'node:perf_hooks';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { BuiltMap } from '../src/maps/build.ts';
import { city } from '../src/maps/city.ts';
import { desert, PLAYGROUND } from '../src/maps/desert.ts';
import { getMap, MAPS } from '../src/maps/index.ts';
import { iowa } from '../src/maps/iowa.ts';
import { mountain } from '../src/maps/mountain.ts';
import { national } from '../src/maps/national.ts';
import { supercross } from '../src/maps/supercross.ts';
import { mapHash } from '../src/ride/rerun.ts';
import { RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { createTestTrack } from '../src/sim/ground.ts';
import { arrivals, flyOver, GAS } from './jump-range.ts';
import { BRISK, EASY, rideMap, straightOver } from './maps-rider.ts';
import { IDLE } from './sim-fixture.ts';

const BUILDERS: readonly (readonly [string, () => BuiltMap, { length: [number, number]; rise: [number, number]; steep: number }])[] = [
  ['pine-ridge', national, { length: [1200, 1600], rise: [10, 25], steep: 1.3 }],
  ['stadium-cross', supercross, { length: [450, 620], rise: [0, 3.5], steep: 1.9 }],
  ['dust-bowl', desert, { length: [1000, 1300], rise: [10, 25], steep: 1.3 }],
  ['city', city, { length: [900, 1000], rise: [3, 5], steep: 1.9 }],
  ['snowline', mountain, { length: [1800, 2100], rise: [160, 190], steep: 1.45 }],
  ['iowa', iowa, { length: [1100, 1300], rise: [7, 16], steep: 1.3 }],
];

test('every map on the list is tested here', () => {
  expect(['test-track', ...BUILDERS.map(([id]) => id)]).toEqual(MAPS.map((m) => m.id));
});

test('maps use only arithmetic that is the same everywhere', () => {
  for (const file of readdirSync('src/maps')) {
    const code = readFileSync(`src/maps/${file}`, 'utf8');
    expect(code.match(/Math\.(log\w*|pow|cbrt|random|sinh|cosh|tanh|expm1)|Date|\w \*\* (?!2\b)/g), file).toBeNull();
  }
});

describe.each(BUILDERS)('%s', (id, build, want) => {
  const built = build();
  const { map } = built;
  const { ground, route, region } = map;
  const beside = (s: number, off: number) => {
    const p = route.at(s);
    return [p.x + off * Math.cos(p.heading), p.z - off * Math.sin(p.heading)] as const;
  };

  test('is built the same every time', () => {
    expect(map.id).toBe(id);
    expect(mapHash(map)).toBe(mapHash(getMap(id)));
    expect(JSON.stringify(map.props)).toBe(JSON.stringify(getMap(id).props));
  });

  test('has the length and hills it should', () => {
    let low = Infinity;
    let high = -Infinity;
    for (let s = 0; s < route.length; s++) {
      const y = ground.height(...beside(s, 0));
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
    expect(route.length).toBeGreaterThan(want.length[0]);
    expect(route.length).toBeLessThan(want.length[1]);
    expect(high - low).toBeGreaterThan(want.rise[0]);
    expect(high - low).toBeLessThan(want.rise[1]);
  });

  test('the ground has no steps, on the track or off it', () => {
    const E = 0.05;
    let worst = { slope: 0, x: 0, z: 0 };
    const look = (x: number, z: number) => {
      const h = ground.height(x, z);
      for (const [dx, dz] of [[E, 0], [0, E]] as const) {
        const slope = Math.abs(ground.height(x + dx, z + dz) - h) / E;
        if (!(slope <= worst.slope)) worst = { slope, x, z };
      }
    };
    for (let s = 0; s < route.length; s += 0.37) for (let off = -25; off <= 25; off += 0.61) look(...beside(s, off));
    for (let x = region.x0 - 20; x < region.x1 + 20; x += 1.7) for (let z = region.z0 - 20; z < region.z1 + 20; z += 1.7) look(x, z);
    expect(worst.slope, JSON.stringify(worst)).toBeLessThan(want.steep);
  });

  test('slopes in the lane change gently except at the lips', () => {
    const lips = built.features.filter((f) => f.kind !== 'whoops');
    for (const off of [-3, 0, 3])
      for (let s = 0; s < route.length; s += 0.25) {
        if (lips.some((f) => s > f.from - 2 && s < f.land + 25)) continue;
        const [a, b, c] = [-0.3, 0, 0.3].map((d) => ground.height(...beside(s + d, off))) as [number, number, number];
        expect(Math.abs(a - 2 * b + c) / 0.3, `at ${s}, ${off}`).toBeLessThan(0.25);
      }
  });

  test('the route finds its way back to every point of itself', () => {
    const apart = (a: number, b: number) => Math.abs(a - b - (route.closed ? route.length * Math.round((a - b) / route.length) : 0));
    for (let s = 0; s < route.length; s += 1.3)
      for (const off of [-route.halfWidth(s), -2, 0, 3, route.halfWidth(s)]) {
        for (const near of [undefined, s - 10, s + 10]) {
          const at = route.locate(...beside(s, off), near);
          expect(apart(at.s, s), `s ${s} off ${off}`).toBeLessThan(0.01);
          expect(at.off).toBeCloseTo(Math.abs(off), 6);
          expect(at.s).toBeLessThan(route.length);
        }
      }
    if (!route.closed) {
      // Goes on straight past both ends.
      for (const s of [-8, route.length + 30]) expect(route.locate(...beside(s, 2))).toMatchObject({ s: expect.closeTo(s, 6), off: expect.closeTo(2, 6) });
      return;
    }
    const [a, b] = [route.at(route.length - 1e-6), route.at(0)];
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.001);
    expect(route.at(route.length + 5)).toEqual(route.at(5));
  });

  test('checkpoints, spots and the grid are in order, and a bike stands on each', () => {
    const { checkpoints } = route;
    expect(checkpoints[0]).toBe(0);
    expect([...checkpoints].sort((a, b) => a - b)).toEqual(checkpoints);
    for (let i = 0; i < checkpoints.length; i++) expect((checkpoints[i + 1] ?? route.length) - checkpoints[i]!).toBeLessThan(220);
    expect(map.grid.length).toBeGreaterThanOrEqual(8);
    for (const p of map.grid) {
      const at = route.locate(p.x, p.z);
      expect(route.closed ? route.length - at.s : -at.s).toBeLessThan(12);
      expect(at.off).toBeLessThan(route.halfWidth(at.s));
      expect(straightOver(map, 'bike-gas-125', p, 8, 6).along).toBeGreaterThanOrEqual(8);
    }
    const session = new RideSession(map, defaultConfig());
    const stands = (where: string) => {
      const { position } = session.current;
      for (let i = 0; i < 480; i++) session.tick(IDLE);
      expect(session.sim.view.crashed, where).toBe(false);
      expect(Math.hypot(session.current.position.x - position.x, session.current.position.z - position.z), where).toBeLessThan(6);
    };
    for (let i = 0; i < checkpoints.length; i++) {
      session.progress.index = i;
      session.respawn();
      stands(`checkpoint ${i}`);
    }
    for (const spot of map.spots) {
      session.startAt(spot.id);
      stands(spot.id);
    }
  }, 180_000);

  test('a bike that stopped can get going again, all round the lane', () => {
    const steep = built.features.filter((f) => f.kind === 'gap');
    const stuck: string[] = [];
    for (let s = 0; s < route.length; s += 11) {
      if (steep.some((f) => s > f.from && s < f.land + 3)) continue;
      const { along } = straightOver(map, 'bike-gas-125', route.at(s), 9, 6);
      if (along < 9) stuck.push(`${s} ${ground.surface(...beside(s, 0))}`);
    }
    expect(stuck).toEqual([]);
  }, 180_000);

  test('nothing solid stands where bikes ride', () => {
    for (const p of map.props) {
      if (p.kind === 'gate') continue;
      const { s, off } = route.locate(p.x, p.z);
      expect(off, `${p.kind} at ${s.toFixed(0)}`).toBeGreaterThan(route.halfWidth(s) + (p.kind !== 'tree' ? 0.3 : (p.scale ?? 1) < SMALL_CACTUS ? 2.2 : 5));
    }
  });

  test('sampling the ground stays cheap', () => {
    const points = Array.from({ length: 2000 }, (_, i) => beside((i * route.length) / 2000, (i % 11) - 5));
    const track = createTestTrack();
    let sum = 0;
    const time = (g: typeof track) => {
      let best = Infinity;
      for (let n = 0; n < 12; n++) {
        const from = performance.now();
        for (const [x, z] of points) sum += g.height(x, z);
        best = Math.min(best, ((performance.now() - from) * 1000) / points.length);
      }
      return best;
    };
    const [here, there] = [time(ground), time(track)];
    console.log(`${id}: ${here.toFixed(2)} µs a height, test track ${there.toFixed(2)} µs`);
    expect(Number.isFinite(sum)).toBe(true);
    expect(here).toBeLessThan(3);
  });

  test.each(['bike-gas-125', 'bike-gas-250', 'bike-electric-mx'])('%s laps it, easy and brisk', (bike) => {
    const laps = bike === 'bike-gas-125' && route.closed ? 2 : 1;
    const easy = rideMap(built, bike, EASY);
    const brisk = rideMap(built, bike, BRISK, 0.5, laps, -8);
    console.log(`${id} ${bike}: easy ${easy.time} s, brisk ${brisk.time / laps} s`);
    expect(easy.crash, `easy at ${easy.s}`).toBeNull();
    expect(brisk.crash, `brisk at ${brisk.s}`).toBeNull();
    expect([easy.laps, brisk.laps]).toEqual([1, laps]);
    expect(brisk.time / laps).toBeGreaterThan(map.parTime * 0.8);
    expect(brisk.time / laps).toBeLessThan(map.parTime * 1.15);
  }, 180_000);
});

test('the desert jumps away from the loop can be rolled and jumped', () => {
  const { map } = desert();
  for (const [i, l] of PLAYGROUND.entries()) {
    if (i === 1) continue; // the landing of the first
    const from = { x: l.x - 48 * Math.sin(l.heading), z: l.z - 48 * Math.cos(l.heading), heading: l.heading };
    for (const pace of [5, 10, 15]) {
      const ride = straightOver(map, 'bike-gas-250', from, 48 + l.shape.length + 35, pace);
      expect(ride, `jump ${i} at ${pace} m/s`).toMatchObject({ crash: null, along: Math.round(48 + l.shape.length + 35) });
    }
  }
}, 180_000);

/** The map, and the fastest a rider meets its jumps at who saves speed only for bends, km/h. */
const JUMPED: readonly (readonly [string, () => BuiltMap])[] = [['pine-ridge', national], ['stadium-cross', supercross], ['dust-bowl', desert], ['city', city], ['snowline', mountain], ['iowa', iowa]];

test.each(JUMPED.flatMap(([id, build]) => [[id, 'Weekend', 0.5, build], [id, 'Pro', 0.25, build]] as const))('%s: jumps catch every speed riders arrive with, %s', (_id, _mode, assist, build) => {
  const built = build();
  const brisk = arrivals(built, 'bike-gas-250', BRISK);
  const gas = arrivals(built, 'bike-gas-250', GAS);
  for (const f of built.features) {
    if (f.kind === 'whoops') continue;
    const [usual, most] = [brisk.get(f) ?? 45, gas.get(f) ?? 60];
    for (const speed of [35, 45, usual, (usual + most) / 2, most]) {
      const l = flyOver(built.map, 'bike-gas-250', f.lip, speed, assist);
      const what = `lip ${f.lip.toFixed(0)} at ${l.speed.toFixed(0)} km/h, ${l.far.toFixed(0)} m, down at ${l.hard.toFixed(1)} m/s`;
      // As hard as dropping 2.2 m onto flat ground, or 4.3 m when going all out: all five bikes ride away from that and more.
      expect(l.hard, what).toBeLessThan(speed > usual + 1 ? 9.2 : 6.6);
      // A crash further on is a bend taken too fast, not the jump.
      if (speed <= usual && l.crashAt < f.land - f.lip + 20) expect(l.crash, `${what}, ${l.crashAt.toFixed(0)} m on`).toBeNull();
    }
  }
}, 180_000);
