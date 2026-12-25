/** The city: ledges to balance on, roofs to jump between, and edges that behave. */
import '../src/ride/same-math.ts';
import { describe, expect, test } from 'vitest';
import type { Ground, Solid } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { city, CITY_GAPS, CITY_LEDGES } from '../src/maps/city.ts';
import { solidsFrom } from '../src/maps/solids.ts';
import { RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { flatGround } from '../src/sim/index.ts';
import { createDecks, distanceTo } from '../src/sim/obstacles.ts';
import { rideLedge, rideLine } from './city-rider.ts';
import { IDLE } from './sim-fixture.ts';
import { bike, DEG, type Bike } from './sim-rider.ts';

const { map } = city();
const BIKES = ['bike-gas-125', 'bike-electric-mx'] as const;

test('ledges are drawn and ridden at the same height, to the centimetre', () => {
  const seen = createDecks(map.ground, map.ground.solids!)(99);
  for (const { name, points } of CITY_LEDGES)
    for (let i = 1; i < points.length; i++)
      for (const t of [0.02, 0.5, 0.98]) {
        const [a, b] = [points[i - 1]!, points[i]!];
        const at = (k: 0 | 1 | 2) => a[k] + (b[k] - a[k]) * t;
        const base = map.ground.height(at(0), at(1));
        expect(Math.abs(seen.height(at(0), at(1)) - base - at(2)), `${name} ${i}`).toBeLessThan(0.02);
      }
});

describe.each(CITY_LEDGES.map((l) => [l.name, l] as const))('ledge: %s', (_name, ledge) => {
  test.each([[0.5, ledge.speed], [0.5, 1.6], [0.25, ledge.speed], [0.25, 1.6]])('can be ridden end to end at assist %d, %d m/s', (assist, speed) => {
    const rides = BIKES.map((id) => rideLedge(map, id, { ...ledge, speed }, assist));
    for (const r of rides) {
      expect(r).toMatchObject({ done: true, crash: null });
      expect(r.low).toBeGreaterThan(0.7);
    }
  }, 180_000);
});

test.each(CITY_GAPS)('gap: $name', (gap) => {
  for (const id of BIKES)
    for (const speed of [gap.speed, gap.speed * 1.15, 21]) {
      const r = rideLine(map, id, gap.from, gap.land + 20, speed);
      expect(r.crash, `${id} at ${speed}`).toBeNull();
      const over = r.airs.find((a) => a.from > gap.lip - 1 && a.from < gap.lip + 2);
      expect(over?.to, `${id} at ${speed}`).toBeGreaterThan(gap.land - 1);
      // As from 2.2 m onto flat ground.
      expect(over?.hard, `${id} at ${speed}`).toBeLessThan(speed > 20 ? 7.5 : 6.6);
    }
}, 180_000);

test.each(map.spots.map((s) => [s.id, s] as const))('%s: starts standing on open ground', (id) => {
  const s = new RideSession(map, defaultConfig());
  s.startAt(id);
  const { at } = map.spots.find((p) => p.id === id)!;
  for (let i = 0; i < 2 * TICK_HZ; i++) s.tick(IDLE);
  expect(s.sim.view.crashed).toBe(false);
  expect(Math.hypot(s.current.position.x - at!.x, s.current.position.z - at!.z)).toBeLessThan(1);
});

test('a crash away from the loop puts the rider back at the nearest spot', () => {
  const s = new RideSession(map, defaultConfig());
  s.placeAt(5, 60, 0);
  for (let i = 0; i < 60; i++) s.tick(IDLE);
  s.respawn();
  expect(s.current.position).toMatchObject({ x: expect.closeTo(5, 0), z: expect.closeTo(36, 0) });
});

test('in a race it goes back to the loop instead', () => {
  const s = new RideSession(map, defaultConfig());
  s.placeAt(5, 60, 0);
  s.progress.racing = true;
  for (let i = 0; i < 60; i++) s.tick(IDLE);
  s.respawn();
  const { x, z } = s.current.position;
  expect(map.route.locate(x, z).off).toBeLessThan(1);
});

test('all grid places stand clear on open ground', () => {
  expect(map.grid.length).toBeGreaterThanOrEqual(8);
  for (const p of map.grid) {
    const s = new RideSession(map, defaultConfig());
    s.placeAt(p.x, p.z, p.heading);
    for (let i = 0; i < TICK_HZ; i++) s.tick(IDLE);
    expect(s.crashReason).toBeNull();
    expect(Math.hypot(s.current.position.x - p.x, s.current.position.z - p.z)).toBeLessThan(0.3);
  }
});

const block = (o: Partial<Solid>): Solid =>
  ({ kind: 'wall', shape: 'box', deck: true, x: 0, z: 0, heading: 0, radius: 20, half: 20, bottom: -0.5, top: 0.5, ...o });
const paved = (...solids: Solid[]): Ground => ({ ...flatGround('concrete'), solids: solidsFrom(solids) });
/** As if the bike were a stone. */
const motion = (b: Bike) => {
  const { velocity: v, position: p } = b.sim.view;
  return 0.5 * (v.x ** 2 + v.y ** 2 + v.z ** 2) + 9.81 * p.y;
};

/** Coasts towards the edge of a wide block from below or on top, `angle` off square. */
function cross(top: number, kmh: number, angle: number, up: boolean) {
  const s = block({ top, half: 60, heading: Math.PI / 2 });
  const b = bike(0.5, paved(s), 'bike-gas-250');
  const heading = (up ? 0 : Math.PI) + angle * DEG;
  const v = kmh / 3.6;
  const back = (1.2 + v * 0.2) * Math.cos(angle * DEG);
  b.sim.reset({ x: 0, y: up ? 0 : top, z: up ? -20 - back : -20 + back }, heading);
  b.sim.launch({ x: v * Math.sin(heading), y: 0, z: v * Math.cos(heading) });
  const before = motion(b);
  let gained = 0;
  for (let i = 0; i < 2.5 * TICK_HZ; i++) {
    b.step({ throttle: kmh < 10 && b.speed < v ? 0.1 : 0 });
    gained = Math.max(gained, motion(b) - before);
  }
  const { x, y, z } = b.sim.view.position;
  return { gained, crash: b.sim.crashReason, inside: -distanceTo(s, x, y, z), z };
}

test('edges of every height, up, down and along them, never launch a bike or swallow it', () => {
  for (const top of [0.12, 0.16, 0.2, 0.25, 0.4, 0.8, 1.5])
    for (const kmh of [5, 20, 45, 80])
      for (const angle of [0, 40, 80])
        for (const up of [true, false]) {
          const r = cross(top, kmh, angle, up);
          const what = `${top} m, ${kmh} km/h, ${angle} deg, ${up ? 'from below' : 'from on top'}`;
          // Scraping along a kerb at a crawl may push it to a run, no more.
          expect(r.gained, what).toBeLessThan(6);
          expect(r.inside, what).toBeLessThan(0);
          // Kerbs are ridden up; everything is ridden off, faster than a crawl.
          if (up && top <= 0.16 && angle < 60) expect(r.crash, what).toBeNull();
          if (!up && kmh >= 20 && top < 1) expect(r.crash, what).toBeNull();
        }
}, 180_000);

test.each([0.25, 0.5, 1])('slipping off the side of a ledge is a drop, not a crash, at assist %d', (assist) => {
  for (const [width, top, angle] of [0.4, 0.8].flatMap((w) => [0.4, 0.8].flatMap((t) => [5, -12].map((a) => [w, t, a] as const))))
      for (const kmh of [4, 6, 12, 25]) {
        const b = bike(assist, paved(block({ top, radius: width / 2, half: 40 })), 'bike-gas-125');
        b.sim.reset({ x: 0, y: top, z: -30 }, angle * DEG);
        b.sim.launch({ x: (kmh / 3.6) * Math.sin(angle * DEG), y: 0, z: kmh / 3.6 });
        for (let i = 0; i < 5 * TICK_HZ; i++) b.step({ throttle: b.speed < kmh / 3.6 ? 0.2 : 0 });
        const what = `${width} m wide, ${top} m high, ${kmh} km/h, ${angle} deg`;
        expect(b.sim.crashReason, what).toBeNull();
        expect(b.sim.view.position.y, what).toBeLessThan(1);
      }
});

test('stairs can be ridden down and jumped', () => {
  for (const speed of [4, 8, 14]) {
    const r = rideLine(map, 'bike-gas-125', { x: -58, z: 145, heading: Math.PI }, 32, speed);
    expect(r.crash, `${speed} m/s`).toBeNull();
    expect(r.along).toBeGreaterThanOrEqual(32);
  }
});
