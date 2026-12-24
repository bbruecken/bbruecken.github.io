/** Getting going from rest, and riders' mistakes, on the real maps with their slopes, ruts and surfaces. */
import { describe, expect, test } from 'vitest';
import type { Ground, RiderInput, Surface } from '../src/contracts/bike.ts';
import type { TrackPoint } from '../src/contracts/map.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { desert } from '../src/maps/desert.ts';
import { national } from '../src/maps/national.ts';
import { supercross } from '../src/maps/supercross.ts';
import { DEFAULT_ASSIST, groundFromHeight } from '../src/sim/index.ts';
import { bike, clamp, cruise, DEG, type Bike } from './sim-rider.ts';

const DT = 1 / TICK_HZ;
const ids = [...BIKES.keys()];
const MAPS = [national(), supercross(), desert()].map((built) => [built.map.id, built] as const);

/** The ground as seen from `p`, looking along its heading with `p` at the origin. */
function seenFrom(g: Ground, p: TrackPoint) {
  const c = Math.cos(p.heading);
  const s = Math.sin(p.heading);
  const at = (x: number, z: number): [number, number] => [p.x + x * c + z * s, p.z - x * s + z * c];
  const y = g.height(p.x, p.z);
  const ground: Ground = {
    height: (x, z) => g.height(...at(x, z)) - y,
    surface: (x, z) => g.surface(...at(x, z)),
    normal: (x, z) => {
      const n = g.normal(...at(x, z));
      return { x: n.x * c - n.z * s, y: n.y, z: n.x * s + n.z * c };
    },
  };
  return { ground, at };
}

describe('getting going', () => {
  /** Speed after 4 s from rest, km/h, and the mean wheelspin over the last 2. */
  const start = (id: string, surface: Surface, slope: number, throttle: number) => {
    const b = bike(DEFAULT_ASSIST, groundFromHeight((_x, z) => slope * z, () => surface), id);
    b.start(0, 0);
    let spin = 0;
    for (let t = 0; t < 4; t += DT) {
      b.step({ throttle });
      if (t > 2) spin += (b.sim.tyres.rear.slip * DT) / 2;
    }
    expect(b.sim.crashReason, `${id} ${surface} ${slope}`).toBeNull();
    return { speed: Math.sign(b.sim.view.velocity.z) * b.speed * 3.6, spin };
  };

  test('full gas climbs from rest on every surface', () => {
    for (const id of ids) {
      for (const surface of ['hardpack', 'loam', 'grass', 'sand', 'mud'] as const)
        for (const slope of [0, 0.15, 0.25, 0.4])
          expect(start(id, surface, slope, 1).speed, `${id} ${surface} ${slope}`).toBeGreaterThan(6);
    }
  });

  test('in sand and mud it spins a lot, and a little over half throttle is clearly quicker', () => {
    for (const id of ids)
      for (const surface of ['sand', 'mud'] as const) {
        const floored = start(id, surface, 0.15, 1);
        const half = start(id, surface, 0.15, 0.6);
        const what = `${id} ${surface}`;
        expect(floored.spin, what).toBeGreaterThan(2);
        expect(half.spin, what).toBeLessThan(0.8);
        expect(half.speed, what).toBeGreaterThan(floored.speed * (surface === 'mud' ? 1.6 : 1.25));
      }
  });
});

describe.each(MAPS)('%s', (_id, { map, features }) => {
  const { route } = map;

  test('full gas gets a stopped bike going anywhere in the lane', () => {
    let n = 0;
    for (let s = 3; s < route.length - 12; s += 17) {
      const { ground, at } = seenFrom(map.ground, route.at(s));
      const id = ids[n++ % ids.length]!;
      const b = bike(DEFAULT_ASSIST, ground, id);
      let on = s;
      for (let t = 0; t < 8 && on < s + 8 && !b.sim.view.crashed; t += DT) {
        const { position: p, velocity } = b.sim.view;
        on = route.locate(...at(p.x, p.z), on).s;
        const aim = route.at(on + 5);
        const [x, z] = at(p.x, p.z);
        const heading = Math.atan2(velocity.x, velocity.z) + route.at(s).heading;
        const off = Math.atan2(aim.x - x, aim.z - z) - heading;
        b.step({ throttle: 1, steer: b.speed > 1 ? clamp(1.5 * Math.atan2(Math.sin(off), Math.cos(off)), -1, 1) : 0 });
      }
      expect(b.sim.crashReason, `${id} at ${s}`).toBeNull();
      expect(on, `${id} at ${s}`).toBeGreaterThanOrEqual(s + 8);
    }
  }, 60_000);

  const MISTAKES: [string, number, (t: number, way: number, b: Bike) => Partial<RiderInput>][] = [
    ['rear brake skid', 45, (_t, way) => ({ rearBrake: 1, steer: way })],
    ['skid one way, then the other', 40, (t, way) => ({ rearBrake: 1, steer: t < 0.6 ? 0.7 * way : -way })],
    ['power slide', 32, (_t, way) => ({ throttle: 1, steer: way })],
    ['power slide, let go', 32, (t, way) => (t < 1.2 ? { throttle: 1, steer: way } : {})],
    ['full front brake', 50, () => ({ frontBrake: 1 })],
    ['full front brake and some stick', 50, (_t, way) => ({ frontBrake: 1, steer: 0.6 * way })],
    ['stick from side to side', 60, (t, way) => ({ steer: t > 2 ? 0 : t % 1 < 0.5 ? way : -way })],
    ['crooked wheelie', 25, (t, way, b) => ({
      leanForward: -0.9, leanSide: 0.25 * way, throttle: t < 0.3 ? 1 : clamp(0.5 + (45 - b.pitch / DEG) * 0.04, 0, 1),
    })],
  ];
  test('mistakes on slopes, cambers and surface changes are saved', () => {
    const crashes: string[] = [];
    for (const [name, kmh, input] of MISTAKES) {
      let n = 0;
      for (let s = 3; s < route.length - 60; s += route.length < 800 ? 17 : 43) {
        if (features.some((f) => s > f.from - kmh * 0.7 - 8 && s < f.land + 3)) continue;
        const centre = route.at(s);
        const off = [0, 0.6, -0.6][n % 3]! * route.halfWidth(s);
        const from = { x: centre.x + off * Math.cos(centre.heading), z: centre.z - off * Math.sin(centre.heading), heading: centre.heading };
        const { ground, at } = seenFrom(map.ground, from);
        const id = ids[n % ids.length]!;
        const way = n++ % 2 ? 1 : -1;
        const b = bike(DEFAULT_ASSIST, ground, id);
        b.start(0, kmh / 3.6);
        for (let t = -0.1; t < 2.4 && !b.sim.view.crashed; t += DT) {
          const here = route.locate(...at(b.sim.view.position.x, b.sim.view.position.z), s);
          // Off the track it is another matter.
          if (here.off > route.halfWidth(here.s) + 1) break;
          b.step(t < 0 ? { throttle: cruise(b, kmh / 3.6) } : input(t, way, b));
        }
        if (b.sim.view.crashed) crashes.push(`${name}, ${id} at ${s}: ${b.sim.crashReason}`);
      }
      expect(n, name).toBeGreaterThan(3);
    }
    expect(crashes).toEqual([]);
  }, 60_000);
});
