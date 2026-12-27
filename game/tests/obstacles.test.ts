/** Trees, fences and bales: they stop a bike as they should, let it go again, and are not in the way. */
import '../src/ride/same-math.ts';
import { describe, expect, test } from 'vitest';
import type { Ground, RiderInput, Solid, SolidKind } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { city } from '../src/maps/city.ts';
import { desert } from '../src/maps/desert.ts';
import { getMap, MAPS } from '../src/maps/index.ts';
import { random } from '../src/maps/noise.ts';
import { iowa } from '../src/maps/iowa.ts';
import { mountain } from '../src/maps/mountain.ts';
import { national } from '../src/maps/national.ts';
import { solidsFrom, trunk } from '../src/maps/solids.ts';
import { supercross } from '../src/maps/supercross.ts';
import { treeShape } from '../src/render/trees.ts';
import { DEFAULT_TUNING } from '../src/input/bindings.ts';
import { analyse } from '../src/ride/analyse.ts';
import { reportText } from '../src/ride/print.ts';
import { parseSession, Recorder } from '../src/ride/record.ts';
import { mapHash, simBuild } from '../src/ride/rerun.ts';
import { RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { flatGround } from '../src/sim/index.ts';
import { World } from '../src/sim/breaks.ts';
import { distanceTo, OBSTACLES } from '../src/sim/obstacles.ts';
import { BRISK, EASY, rideMap } from './maps-rider.ts';
import { IDLE } from './sim-fixture.ts';
import { bike, DEG, type Bike } from './sim-rider.ts';

const WALL = Math.PI / 2;
const solid = (kind: SolidKind, o: Partial<Solid>): Solid =>
  ({ kind, shape: 'round', x: 0, z: 20, heading: 0, radius: 0.3, half: 0, bottom: -0.5, top: 3, ...o });
/** Things that hardly hold a bike: `wreck.test.ts` has those. */
type Light = 'cone' | 'post' | 'flag' | 'banner' | 'cactus' | 'bush' | 'branch' | 'crate' | 'pallet' | 'bin' | 'carton' | 'barrel' | 'pot' | 'glass';
type Heavy = Exclude<SolidKind, Light>;
/** One of each, square across the way at z = 20. Nothing breaks here. */
const KINDS: Record<Heavy, Solid> = {
  tree: solid('tree', {}),
  rock: solid('rock', { shape: 'ball', radius: 0.55, top: 0.55 }),
  pole: solid('pole', { radius: 0.6 }),
  gate: solid('gate', { shape: 'box', half: 0.3 }),
  stand: solid('stand', { shape: 'box', heading: WALL, half: 6 }),
  tent: solid('tent', { radius: 0.05, top: 2.15 }),
  fence: solid('fence', { shape: 'box', heading: WALL, radius: 0.05, half: 6, top: 1.15 }),
  sign: solid('sign', { shape: 'box', heading: WALL, radius: 0.03, half: 1.1, bottom: 0.71, top: 1.34 }),
  bale: solid('bale', { shape: 'box', heading: WALL, radius: 0.26, half: 0.58, top: 0.46 }),
  tyres: solid('tyres', { radius: 0.36, top: 0.84 }),
  building: solid('building', { shape: 'box', half: 6, radius: 6, z: 26, top: 9, deck: true }),
  wall: solid('wall', { shape: 'box', heading: WALL, half: 6, top: 1, deck: true }),
  car: solid('car', { shape: 'box', radius: 0.92, half: 2.2, z: 22.2, top: 1.45, deck: true }),
  container: solid('container', { shape: 'box', heading: WALL, radius: 1.2, half: 3, z: 21.2, top: 2.4, deck: true }),
  barrier: solid('barrier', { shape: 'box', heading: WALL, radius: 0.2, half: 2, top: 1 }),
  bench: solid('bench', { shape: 'box', heading: WALL, radius: 0.25, half: 0.9, top: 0.45, deck: true }),
  planter: solid('planter', { shape: 'box', radius: 0.7, half: 0.7, top: 0.6, deck: true }),
  skip: solid('skip', { shape: 'box', heading: WALL, radius: 0.9, half: 1.8, top: 1.3, deck: true }),
  plank: solid('plank', { shape: 'box', heading: WALL, radius: 0.4, half: 3, top: 0.5, deck: true }),
  rail: solid('rail', { shape: 'box', heading: WALL, radius: 0.03, half: 2, top: 0.9 }),
  machine: solid('machine', { shape: 'box', radius: 1.2, half: 2.2, z: 22.2, top: 2.6 }),
  roundbale: solid('roundbale', { shape: 'box', heading: WALL, radius: 0.72, half: 0.65, z: 20.5, top: 1.4 }),
};
const world = (...solids: Solid[]): Ground => ({ ...flatGround('loam'), solids: solidsFrom(solids) });

/** Height and speed of the whole, as if it were a stone: springs and wheels left out. */
const motion = (b: Bike) => {
  const { velocity: v, position: p } = b.sim.view;
  return 0.5 * (v.x ** 2 + v.y ** 2 + v.z ** 2) + 9.81 * p.y;
};

function hit(s: Solid, kmh: number, input: Partial<RiderInput> = {}, id = 'bike-gas-250', seconds = 3, assist = 0.5) {
  const b = bike(assist, world(s), id);
  b.start(20 - 3 - kmh / 3.6 * 0.3, kmh / 3.6);
  const before = motion(b);
  let most = 0;
  let deepest = 0;
  for (let i = 0; i < seconds * TICK_HZ; i++) {
    b.step(input);
    most = Math.max(most, motion(b));
    const { x, y, z } = b.sim.view.position;
    deepest = Math.max(deepest, -distanceTo(s, x, y, z));
  }
  return { b, crash: b.sim.crashReason, before, most, deepest, z: b.sim.view.position.z, speed: b.speed * 3.6 };
}

describe.each(Object.keys(KINDS) as Heavy[])('%s', (kind) => {
  const s = KINDS[kind];
  const soft = OBSTACLES.materials[kind].hold < Infinity;

  test('never throws a bike or lets it through, at any speed, square, at an edge or by the bars', () => {
    const width = s.shape === 'box' ? s.half : s.radius;
    for (const kmh of [5, 20, 50, 100, 110])
      for (const x of [0, width * 0.7, width + 0.2, width + 0.38, -width - 0.3]) {
        const r = hit({ ...s, x }, kmh);
        const what = `${kmh} km/h, ${x.toFixed(2)} aside`;
        expect(Number.isFinite(r.z), what).toBe(true);
        // A bike pitched over its front wheel swings a little; it gets nothing for free.
        expect(r.most, what).toBeLessThan(r.before * 1.02 + 1);
        if (!soft) expect(r.deepest, what).toBeLessThan(0.05);
        if (kmh === 5 && kind !== 'sign') {
          expect(r.crash, what).toBeNull();
        }
      }
  }, 180_000);

  test('square on: a stop at walking pace, a named crash at speed', () => {
    const slow = hit(s, 5);
    expect(slow.crash).toBeNull();
    expect(slow.speed).toBeLessThan(2);
    expect(slow.z).toBeLessThan(20);
    if (kind !== 'rock' && kind !== 'tent') expect(hit(s, 18).crash).toBeNull();
    expect(hit(s, 100).crash).toBe(`hit ${OBSTACLES.materials[kind].name}`);
  });

  test('nose against it, the rider gets away in every way, and leaning on it is calm', () => {
    for (const id of ['bike-gas-125', 'bike-electric-mx']) {
      const { b } = hit(s, 5, {}, id, 4);
      const from = b.sim.view.position;
      let shake = 0;
      let last = b.sim.view.velocity;
      for (let i = 0; i < 2 * TICK_HZ; i++) {
        b.step({ throttle: 0.15 });
        const v = b.sim.view.velocity;
        shake += Math.hypot(v.x - last.x, v.y - last.y, v.z - last.z);
        last = v;
      }
      expect(shake, id).toBeLessThan(4);
      for (let i = 0; i < 3 * TICK_HZ; i++) b.step({ leanForward: -1 });
      const to = b.sim.view.position;
      expect(from.z - to.z, id).toBeGreaterThan(0.8);
      expect(from.z - to.z, id).toBeLessThan(4);
      // Then round it; held any longer, the turn is tight enough to come back to it.
      for (let i = 0; i < 2.2 * TICK_HZ; i++) b.step({ throttle: 0.5, steer: 1 });
      const end = b.sim.view.position;
      expect(b.sim.crashReason, id).toBeNull();
      expect(Math.hypot(end.x - to.x, end.z - to.z), id).toBeGreaterThan(3);
    }
  });
});

test('Training takes harder hits than Weekend, Weekend than Pro, and a crash is always named', () => {
  const survived = (assist: number) => {
    let ok = 0;
    for (const kind of ['tree', 'fence', 'building', 'tyres', 'sign'] as const) {
      const s = KINDS[kind];
      const edge = (s.shape === 'box' ? s.half : s.radius) + 0.33;
      for (const x of kind === 'building' ? [0] : [0, edge])
        for (const kmh of [10, 20, 28, 35, 50, 80]) {
          const { crash } = hit({ ...s, x }, kmh, {}, 'bike-gas-250', 3, assist);
          if (crash) expect(crash, `${kind} at ${kmh}, assist ${assist}`).toBe(`hit ${OBSTACLES.materials[kind].name}`);
          else ok++;
        }
    }
    return ok;
  };
  const [pro, weekend, training] = [survived(0.25), survived(0.5), survived(1)] as const;
  expect(pro).toBeLessThan(weekend);
  expect(weekend).toBeLessThan(training);
}, 180_000);

test('straw and tyres are survived at a moderate speed, and cost some', () => {
  for (const kind of ['bale', 'tyres'] as const) {
    const r = hit({ ...KINDS[kind], x: kind === 'bale' ? 0 : 0.3 }, 35);
    expect(r.crash, kind).toBeNull();
    // Coasting past nothing at all for as long.
    expect(r.speed, kind).toBeLessThan(hit({ ...KINDS[kind], x: 9 }, 35).speed - 2);
  }
});

test('a fence turns a bike along it at a shallow angle, for some speed', () => {
  for (const [deg, kmh] of [[5, 100], [10, 80], [10, 50], [20, 50], [20, 35]] as const) {
    const heading = deg * DEG;
    const fence = solid('fence', {
      shape: 'box', heading, radius: 0.05, half: 60, top: 1.15, x: Math.sin(heading) * 50, z: 20 + Math.cos(heading) * 50,
    });
    const r = hit({ ...fence }, kmh);
    const { velocity: v } = r.b.sim.view;
    const what = `${deg} deg, ${kmh} km/h`;
    expect(r.crash, what).toBeNull();
    expect(Math.atan2(v.x, v.z) / DEG, what).toBeGreaterThan(deg - 2);
    expect(r.speed, what).toBeLessThan(kmh * 0.85);
    expect(r.speed, what).toBeGreaterThan(kmh * 0.2);
  }
});

test('a handlebar on a tree turns the bike when slow and brings it down when fast', () => {
  const x = KINDS.tree.radius + 0.36;
  const slow = hit({ ...KINDS.tree, x }, 15, { throttle: 0.2 });
  expect(slow.crash).toBeNull();
  const { velocity: v } = slow.b.sim.view;
  expect(Math.abs(Math.atan2(v.x, v.z)) / DEG).toBeGreaterThan(3);
  expect(hit({ ...KINDS.tree, x }, 60).crash).toBe('hit a tree');
  expect(hit({ ...KINDS.tree, x: x + 0.2 }, 60).crash).toBeNull();
});

test('trunks are as thick and tall as they are drawn', () => {
  for (const theme of ['forest', 'coast', 'desert', 'stadium', 'training', 'farm'] as const)
    for (let variant = 0; variant < 5; variant++) {
      if (theme === 'desert' && variant % 2 === 0) continue; // a cactus
      const p = treeShape(theme, variant).getAttribute('position');
      let r = 0;
      // The foot of the trunk is the only thing under the ground.
      for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.2) r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i)));
      expect(trunk(theme, variant).radius, `${theme} ${variant}`).toBeCloseTo(r, 1);
    }
});

describe.each([['pine-ridge', national], ['stadium-cross', supercross], ['dust-bowl', desert], ['city', city], ['snowline', mountain], ['iowa', iowa]] as const)('%s', (id, build) => {
  const built = build();
  const { map } = built;
  const { solids } = map.ground;
  const open = { ...built, map: { ...map, ground: { ...map.ground, solids: undefined } } } as unknown as typeof built;

  test('a normal line, slow or quick, touches nothing', () => {
    expect(solids!.all.length).toBeGreaterThan(100);
    for (const how of [EASY, BRISK]) expect(rideMap(built, 'bike-gas-250', how)).toEqual(rideMap(open, 'bike-gas-250', how));
  }, 180_000);
  test('along the lane there is mostly nothing to look at', () => {
    let found = 0;
    for (let s = 0; s < map.route.length; s++) {
      const p = map.route.at(s);
      for (const k of solids!.near(p.x, p.z)) if (distanceTo({ ...k, bottom: -99, top: 999 }, p.x, 0, p.z) < 1.7) found++;
      expect(solids!.near(p.x, p.z).length).toBeLessThan(12);
    }
    expect(found).toBe(0);
  });

  test('riding anywhere at random ends in nothing worse than a crash', () => {
    const pick = random(id.length);
    const { region, route, ground } = map;
    for (let n = 0; n < 24; n++) {
      const start = route.at(pick() * route.length);
      const world = new World(ground);
      const b = bike(0.5, world.ground, ['bike-gas-125', 'bike-gas-250', 'bike-electric-mx'][n % 3]!);
      b.sim.reset({ x: start.x, y: ground.height(start.x, start.z), z: start.z }, start.heading + (pick() - 0.5) * 3);
      let [steer, gas] = [0, 1];
      // Two ticks back too: in a hard hit the bike gives way first and the rider takes it along again.
      let [before, last] = [Infinity, Infinity];
      for (let i = 0; i < 14 * TICK_HZ; i++) {
        if (i % 180 === 0) [steer, gas] = [(pick() - 0.5) * 1.2, 0.3 + 0.6 * pick()];
        b.step({ steer, throttle: b.speed < 16 ? gas : 0 });
        const now = motion(b);
        expect(now - Math.max(before, last), `ride ${n}, tick ${i}`).toBeLessThan(12);
        [before, last] = [last, now];
        const { x, y, z } = b.sim.view.position;
        for (const s of world.ground.solids!.near(x, z))
          if (OBSTACLES.materials[s.kind].hold === Infinity) expect(distanceTo(s, x, y, z), `ride ${n} in a ${s.kind}`).toBeGreaterThan(-0.15);
        if (x < region.x0 || x > region.x1 || z < region.z0 || z > region.z1) break;
      }
    }
  }, 180_000);
});

test.each(MAPS.map((m) => m.id))('%s: respawns, grid, lane and run-off are clear', (id) => {
  const map = getMap(id);
  const { route, ground } = map;
  const all = ground.solids!.all;
  /** From a point at the height of a rider's knee to the nearest thing. */
  const room = (x: number, z: number, only?: (s: Solid) => boolean) => {
    let least = Infinity;
    for (const s of all) if (!only || only(s)) least = Math.min(least, distanceTo({ ...s, bottom: -99, top: 999 }, x, 0, z));
    return least;
  };
  for (const s of [...route.checkpoints, ...map.spots.map((p) => p.s)]) {
    const p = route.at(s);
    expect(room(p.x, p.z), `respawn at ${s}`).toBeGreaterThan(3);
  }
  for (const { id: name, at } of map.spots) if (at) expect(room(at.x, at.z), name).toBeGreaterThan(1);
  for (const p of map.grid) expect(room(p.x, p.z), 'grid').toBeGreaterThan(1.2);
  // Markers stand right at the edge of the lane.
  const isLight = (s: Solid) => !(s.kind in KINDS);
  const isSoft = (s: Solid) => ['bale', 'tyres', 'sign'].includes(s.kind);
  const isFence = (s: Solid) => s.kind === 'fence' || s.kind === 'barrier';
  for (let s = 0; s < route.length; s += 2)
    for (const side of [-1, 1]) {
      const p = route.at(s);
      const off = side * route.halfWidth(s);
      const [x, z] = [p.x + off * Math.cos(p.heading), p.z - off * Math.sin(p.heading)];
      expect(room(x, z, isLight), `light things at ${s}`).toBeGreaterThan(-0.25);
      expect(room(x, z, isSoft), `soft things at ${s}`).toBeGreaterThan(0.25);
      expect(room(x, z, (k) => k.kind === 'gate'), `gate at ${s}`).toBeGreaterThan(0.5);
      expect(room(x, z, (k) => !isLight(k) && !isSoft(k) && k.kind !== 'gate' && !isFence(k)), `hard things at ${s}`).toBeGreaterThan(4);
      expect(room(x, z, isFence), `fence at ${s}`).toBeGreaterThan(1.4);
    }
  // Solids count towards what tells tracks apart.
  expect(mapHash(map)).not.toBe(mapHash({ ...map, ground: { ...ground, solids: undefined } } as unknown as typeof map));
});

test('a crash into something replays exactly, by name; without solids the track counts as another', () => {
  const recorder = new Recorder();
  const s = new RideSession(getMap('pine-ridge'), defaultConfig(), recorder, () => ({ preset: 'classic', tuning: DEFAULT_TUNING }));
  for (let i = 0; i < 40 * TICK_HZ; i++) s.tick({ ...IDLE, steer: 0.06, throttle: (s.telemetry?.speed ?? 0) < 13 ? 0.6 : 0.1 });
  recorder.finalCheck(s.sim);
  const text = recorder.text({ saved: '', browser: '', pad: null, note: '', build: { page: '', sim: simBuild() } });
  const report = analyse(parseSession(text).session);
  expect(report.warnings).toEqual([]);
  for (const a of report.attempts) expect(a.match).toMatchObject({ exact: true, sameBuild: true });
  expect(reportText(report)).toMatch(/hit a \w+/);
  const old = JSON.parse(text);
  for (const a of old.attempts) a.ground.hash = '12345678';
  expect(analyse(parseSession(JSON.stringify(old)).session).warnings.join()).toMatch(/track|ground/);
}, 180_000);
