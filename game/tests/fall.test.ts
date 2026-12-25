import '../src/ride/same-math.ts';
import { expect, test } from 'vitest';
import { JOINT, type FallKind, type Ground, type RiderInput, type Solid } from '../src/contracts/bike.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { distanceTo } from '../src/sim/obstacles.ts';
import { getMap } from '../src/maps/index.ts';
import { decodeSample, encodeSample, type Sample } from '../src/net/protocol.ts';
import { stateOfView } from '../src/net/state.ts';
import { BikeModel } from '../src/render/bike.ts';
import { Damage } from '../src/render/damage.ts';
import { Tumble } from '../src/render/riders.ts';
import { geometryOf } from '../src/ride/pose.ts';
import { flatGround, groundFromHeight } from '../src/sim/index.ts';
import { World } from '../src/sim/breaks.ts';
import { sub, unrotate } from '../src/sim/math.ts';
import { TUNING } from '../src/sim/tuning.ts';
import { bike, cruise, DEG, knockDown, knockedDown, turnedInAir } from './sim-rider.ts';

type Rider = ReturnType<typeof bike>;
const ids = [...BIKES.keys()];

function until(b: Rider, input: Partial<RiderInput> | (() => Partial<RiderInput>), seconds = 10): Rider {
  for (let i = 0; i < seconds * 240 && !b.sim.view.crashed; i++) b.step(typeof input === 'function' ? input() : input);
  expect(b.sim.view.crashed).toBe(true);
  return b;
}
const flat = flatGround('hardpack');
const behind = (solid: Partial<Solid>): Ground => {
  const all = [{ x: 0, z: 30, heading: 0, half: 0, bottom: -1, ...solid } as Solid];
  return { ...flat, solids: { all, near: () => all } };
};
const tree = behind({ kind: 'tree', shape: 'round', radius: 0.22, top: 9 });
const bale = behind({ kind: 'bale', shape: 'box', radius: 1, half: 0.45, bottom: 0, top: 0.9 });

/** How each kind comes about, by riding. */
const CASES: Record<string, { kind: FallKind; ride: (id: string) => Rider }> = {
  'nose down': {
    kind: 'over the bars',
    ride: (id) => {
      const b = bike(0.25, flat, id);
      b.sim.reset({ x: 0, y: 5, z: 0 }, 0);
      b.sim.launch({ x: 0, y: 2, z: 15 }, { x: 1.1, y: 0, z: 0 });
      return until(b, { frontBrake: 1, leanForward: 1 });
    },
  },
  'brought down in a turn': { kind: 'low side', ride: (id) => until(knockedDown(bike(0.25, flat, id)), {}) },
  'landed across': {
    kind: 'high side',
    ride: (id) => until(turnedInAir(bike(0.25, flat, id), { x: 6, z: 11 }, [0, 8, 0], 2, { steer: -1 }), {}),
  },
  'looped out': {
    kind: 'off the back',
    ride: (id) => until(turnedInAir(bike(0.25, flat, id), { x: 0, z: 9 }, [-13, 0, 0], 3, { leanForward: -1 }), {}),
  },
  'a tree': {
    kind: 'hit something',
    ride: (id) => {
      const b = bike(0.5, tree, id);
      b.start(0, 14);
      return until(b, { throttle: 0.3 });
    },
  },
  'a bale': {
    kind: 'hit something',
    ride: (id) => {
      const b = bike(0.25, bale, id);
      b.start(0, 22);
      return until(b, () => ({ throttle: cruise(b, 22) }));
    },
  },
};

const LENGTHS = [
  [JOINT.hip, JOINT.knee], [JOINT.hip + 1, JOINT.knee + 1], [JOINT.knee, JOINT.foot], [JOINT.knee + 1, JOINT.foot + 1],
  [JOINT.shoulder, JOINT.elbow], [JOINT.shoulder + 1, JOINT.elbow + 1], [JOINT.elbow, JOINT.hand], [JOINT.elbow + 1, JOINT.hand + 1],
  [JOINT.shoulder, JOINT.shoulder + 1], [JOINT.hip, JOINT.hip + 1],
] as const;

test.each(Object.keys(CASES))('%s: rider and bike come apart, lose their energy and lie still', { timeout: 180_000 }, (name) => {
  const { kind, ride } = CASES[name]!;
  for (const id of ids) {
    const b = ride(id);
    const { view } = b.sim;
    const first = view.fallen!;
    expect(first.kind, id).toBe(kind);
    const size = LENGTHS.map(([i, j]) => dist(first.joints[i]!, first.joints[j]!));
    let had = b.sim.energy;
    let still = -1;
    let turned = 0;
    for (let i = 1; i <= 5 * 240; i++) {
      const q = view.orientation;
      b.step({});
      const now = view.fallen!;
      // A centimetre up, out of something, or an arm swung in the air is the most it gets.
      expect(b.sim.energy, `${id} ${i}`).toBeLessThan(had + 1.2);
      had = b.sim.energy;
      const r = view.orientation;
      turned = Math.max(turned, 4 * Math.asin(Math.min(1, Math.hypot(q.x - r.x, q.y - r.y, q.z - r.z, q.w - r.w) / 2)) * 240);
      if (i > 24) for (const j of now.joints) expect(j.y).toBeGreaterThan(0);
      if (i % 24 === 0) LENGTHS.forEach(([a, c], k) => expect(dist(now.joints[a]!, now.joints[c]!) / size[k]!, `${id} bone ${k} at ${i}`).toBeCloseTo(1, 0));
      if (still < 0 && now.still > 0) still = i / 240;
    }
    expect(still, id).toBeGreaterThan(0);
    expect(still, id).toBeLessThan(4.6);
    // The old tumble went half round every 0.2 s, 900 degrees a second.
    expect(turned / DEG, id).toBeLessThan(560);
    // The rider comes to and props themselves up, unhurried and on the spot.
    let last = view.fallen!.joints;
    const lay = last[JOINT.waist]!;
    for (let i = 0; i < 5 * 240; i++) {
      b.step({});
      const now = view.fallen!.joints;
      now.forEach((j, k) => expect(dist(j, last[k]!) * 240, `${id} joint ${k}`).toBeLessThan(2.5));
      last = now;
    }
    expect(dist(last[JOINT.waist]!, lay)).toBeLessThan(0.2);
    expect(last[JOINT.head]!.y).toBeGreaterThan(0.25);
    // Then: not a hair.
    const lies = JSON.stringify(view.fallen!.joints);
    for (let i = 0; i < 120; i++) b.step({});
    expect(JSON.stringify(view.fallen!.joints)).toBe(lies);
    // The bike lies down; the engine has died.
    expect(view.velocity).toEqual({ x: 0, y: 0, z: 0 });
    expect(view.powertrain.rpm).toBeLessThan(400);
    b.sim.reset({ x: 0, y: 0, z: 0 }, 0);
    expect(view.fallen ?? null).toBeNull();
    expect(view.crashed).toBe(false);
  }
});
const dist = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

test('where the rider ends up tells what went wrong', () => {
  /** Rider ahead of the bike, m, along the way they went, at the end. */
  const ahead = (name: string) => {
    const b = CASES[name]!.ride('bike-gas-250');
    const { x, z } = b.sim.view.velocity;
    for (let i = 0; i < 4 * 240; i++) b.step({});
    const r = b.sim.view.fallen!.joints[JOINT.waist]!, p = b.sim.view.position;
    return ((r.x - p.x) * x + (r.z - p.z) * z) / Math.hypot(x, z);
  };
  // Thrown over the front, clear of the bike; left behind it by a wheel that came up or a bike that lay down.
  expect(ahead('nose down')).toBeGreaterThan(3);
  expect(ahead('looped out')).toBeLessThan(-1);
  expect(ahead('brought down in a turn')).toBeLessThan(-0.5);
  expect(ahead('a bale')).toBeGreaterThan(5);
  // A tree stops the rider too.
  const b = CASES['a tree']!.ride('bike-gas-250');
  for (let i = 0; i < 4 * 240; i++) b.step({});
  expect(b.sim.view.fallen!.joints[JOINT.waist]!.z).toBeLessThan(32);
});

test('a high side throws the rider up, and the faster it slid across the higher', () => {
  const top = (across: number) => {
    const b = bike(0.25, flat, 'bike-gas-250');
    until(turnedInAir(b, { x: across, z: 2 * across }, [0, 8, 0], 2, { steer: -1, throttle: 0.3 }), {});
    expect(b.sim.view.fallen!.kind).toBe('high side');
    let high = 0;
    for (let i = 0; i < 240; i++) {
      b.step({});
      high = Math.max(high, b.sim.view.fallen!.joints[JOINT.waist]!.y);
    }
    return high;
  };
  const slow = top(5), quick = top(8);
  expect(slow).toBeGreaterThan(1.6);
  expect(quick).toBeGreaterThan(slow + 0.2);
});

test('nobody is left lying under the bike', () => {
  for (const name of Object.keys(CASES))
    for (const id of ids) {
      const b = CASES[name]!.ride(id);
      for (let i = 0; i < 4.5 * 240; i++) b.step({});
      const { position, orientation, fallen } = b.sim.view;
      const under = fallen!.joints.filter((j) => {
        const l = unrotate(orientation, sub(j, position));
        return j.y < position.y - 0.05 && Math.abs(l.x) < 0.2 && Math.abs(l.y) < 0.4 && Math.abs(l.z) < 0.7;
      });
      expect(under.length, `${name} ${id}`).toBeLessThan(2);
    }
});

test('the same ride falls the same way', () => {
  const run = () => {
    const b = CASES['nose down']!.ride('bike-gas-450');
    for (let i = 0; i < 400; i++) b.step({});
    return JSON.stringify([b.sim.view.fallen, b.sim.view.position, b.sim.view.orientation]);
  };
  expect(run()).toBe(run());
});

test('on a slope and between the things on every map nobody sinks in or flies off', { timeout: 180_000 }, () => {
  const slope = bike(0.25, groundFromHeight((_x, z) => -0.4 * z, () => 'loam'), 'bike-gas-250');
  slope.start(0, 12);
  for (let i = 0; i < 120; i++) slope.step({ steer: 1, throttle: 1 });
  knockDown(slope);
  const settle = (b: Rider, ground: Ground) => {
    for (let i = 0; i < 4 * 240; i++) {
      b.step({});
      if (i > 24) for (const j of b.sim.view.fallen!.joints) expect(j.y - ground.height(j.x, j.z)).toBeGreaterThan(-0.02);
    }
    expect(Number.isFinite(b.sim.energy)).toBe(true);
  };
  settle(slope, groundFromHeight((_x, z) => -0.4 * z, () => 'loam'));
  for (const id of ['pine-ridge', 'dust-bowl', 'stadium-cross', 'city']) {
    const { ground } = getMap(id);
    const all = ground.solids!.all;
    for (let k = 0; k < 6; k++) {
      const s = all[Math.floor(((k + 0.5) / 6) * all.length)]!;
      const b = bike(0.25, ground, ids[k % ids.length]!);
      // From on top of it, and from in front.
      const top = k % 2 === 0 && s.top < 14;
      const z = top ? s.z : s.z - 9;
      b.sim.reset({ x: s.x, y: Math.max(ground.height(s.x, z), top ? s.top : -99) + 0.05, z }, 0);
      b.sim.launch({ x: 0, y: 0, z: 15 });
      for (let i = 0; i < 8 * 240 && !b.sim.view.crashed; i++) b.step({ throttle: 1, steer: i > 300 ? 1 : 0, leanForward: i > 300 ? -1 : 0 });
      if (b.sim.view.crashed) settle(b, ground);
    }
  }
});

test('others see a fall of the same kind; states without one read as before', () => {
  const b = knockedDown(bike(0.25, flat, 'bike-gas-250'), 12);
  const { view } = b.sim;
  const state = () => stateOfView(view, { rearOmega: 0, rearRadius: 0.3, throttle: 0, pose: 'seated' });
  const sample = (fall?: FallKind): Sample => ({ time: 0, respawns: 0, lap: 0, distance: 0, state: { ...state(), fall } });
  expect(state().fall).toBe('low side');
  expect(encodeSample(sample('low side')).byteLength).toBe(encodeSample(sample()).byteLength);
  expect(decodeSample(encodeSample(sample('low side')))!.state.fall).toBe('low side');
  expect(decodeSample(encodeSample(sample()))!.state.fall).toBeUndefined();

  const spec = BIKES.get('bike-gas-250')!;
  const far = new Tumble();
  const model = new BikeModel(geometryOf(spec));
  for (let i = 0; i < 3 * 60; i++) {
    for (let k = 0; k < 4; k++) b.step({});
    far.step(state(), spec, flat, 1 / 60, false);
    expect(far.view!.kind).toBe('low side');
    model.fall(far.view!, far.view!, 1);
  }
  const mine = view.fallen!.joints[JOINT.waist]!, theirs = far.view!.joints[JOINT.waist]!;
  expect(dist(mine, theirs)).toBeLessThan(8);
  expect(theirs.y).toBeLessThan(0.5);
  far.step({ ...state(), crashed: false }, spec, flat, 1 / 60, true);
  expect(far.view).toBeNull();
});

test('the ride goes on once both lie still, not before it was seen', () => {
  const { most, least, still } = TUNING.fall.wait;
  expect(least).toBeGreaterThan(1.5);
  expect(most).toBeLessThanOrEqual(3);
  expect(still).toBeLessThan(least);
});

test('what a crash leaves on the bike comes from the bike alone', () => {
  const marks = (name: string) => {
    const b = CASES[name]!.ride('bike-gas-250');
    const damage = new Damage();
    for (let i = 0; i < 5 * 240; i++) {
      damage.look(b.sim.view, 1 / 240);
      b.step({});
    }
    return damage;
  };
  // Slid along on its left, struck by nothing: letting go of the rider is no blow.
  const slid = marks('brought down in a turn');
  expect(slid.get('left')).toBeGreaterThan(0.2);
  expect(slid.get('right')).toBeLessThan(slid.get('left') / 3);
  for (const clean of ['fender', 'smoke'] as const) expect(slid.get(clean)).toBeLessThan(0.02);
  expect(marks('a tree').get('fender')).toBeGreaterThan(0.4);
});

test('hitting walls, cars and planters leaves no limb inside them, also while the rider comes to', { timeout: 120_000 }, () => {
  const { ground } = getMap('city');
  const solids = ground.solids!;
  let hits = 0;
  for (const kind of ['building', 'wall', 'car', 'skip', 'planter', 'pole'] as const)
    for (const o of solids.all.filter((s) => s.kind === kind).slice(0, 5))
      for (const [turn, away] of [[0, o.half], [Math.PI / 2, o.radius]] as const)
        for (const v of [12, 22])
          for (const steer of [0, 1]) {
            const a = o.heading + turn, x = o.x - (away + 9) * Math.sin(a), z = o.z - (away + 9) * Math.cos(a);
            if (solids.near(x, z).some((s) => distanceTo(s, x, ground.height(x, z) + 0.5, z) < 1)) continue;
            const b = bike(0.25, ground, 'bike-gas-250');
            b.start(0, v);
            b.sim.reset({ x, y: ground.height(x, z), z }, a);
            b.sim.launch({ x: v * Math.sin(a), y: 0, z: v * Math.cos(a) });
            for (let i = 0; i < 300 && !b.sim.view.crashed; i++) b.step({ throttle: 0.4, steer: i > 30 ? steer : 0 });
            if (!b.sim.crashReason?.startsWith('hit')) continue;
            hits++;
            for (let i = 0; i < 720; i++) {
              b.step({});
              if (i % 12 === 0)
                for (const [k, j] of b.sim.view.fallen!.joints.entries())
                  for (const s of solids.near(j.x, j.z))
                    if (s.thing === undefined)
                      expect(distanceTo(s, j.x, j.y, j.z), `${kind} at ${o.x}, ${o.z}, ${v} m/s, joint ${k} after ${i / 240} s`).toBeGreaterThan(-0.15);
            }
          }
  expect(hits).toBeGreaterThan(30);
});

test('a bike that something solid stops falls over once, and its rider goes on over what is low', { timeout: 120_000 }, () => {
  const { ground } = getMap('city');
  const solids = ground.solids!;
  for (const kind of ['planter', 'wall', 'pot', 'pole', 'car'] as const)
    for (const kmh of [60, 84, 103]) {
      let done = 0;
      for (const o of solids.all.filter((s) => s.kind === kind)) {
        const d = (o.half || o.radius) + 9, x = o.x - d * Math.sin(o.heading), z = o.z - d * Math.cos(o.heading);
        if (done || solids.near(x, z).some((s) => distanceTo(s, x, ground.height(x, z) + 0.5, z) < 1)) continue;
        const b = bike(0.25, new World(ground).ground, 'bike-electric-mx');
        b.sim.reset({ x, y: ground.height(x, z), z }, o.heading);
        b.sim.launch({ x: (kmh / 3.6) * Math.sin(o.heading), y: 0, z: (kmh / 3.6) * Math.cos(o.heading) });
        for (let i = 0; i < 200 && !b.sim.view.crashed; i++) b.step({ throttle: 1 });
        if (!b.sim.crashReason?.startsWith('hit ')) continue;
        done++;
        const at = b.sim.view.position, what = `${kind} at ${kmh} km/h`;
        let turned = 0, high = 0, spot = 0;
        for (let i = 0; i < 720; i++) {
          const q = b.sim.view.orientation;
          b.step({});
          const r = b.sim.view.orientation, p = b.sim.view.position, v = b.sim.view.velocity;
          const slow = Math.hypot(v.x, v.y, v.z) < 3;
          if (slow) turned += 2 * Math.acos(Math.min(1, Math.abs(q.x * r.x + q.y * r.y + q.z * r.z + q.w * r.w)));
          high = Math.max(high, p.y - at.y);
          if (slow && Math.hypot(v.x, v.y, v.z) > 0.4) spot += 1 / 240;
        }
        expect(turned * 57.3, `turned on the spot, ${what}`).toBeLessThan(160);
        expect(high, `thrown up, ${what}`).toBeLessThan(0.6);
        expect(spot, `falling over, ${what}`).toBeLessThan(1.6);
        if (kind === 'planter' || kind === 'wall') {
          const j = b.sim.view.fallen!.joints[1]!;
          expect((j.x - o.x) * Math.sin(o.heading) + (j.z - o.z) * Math.cos(o.heading), `rider went on, ${what}`).toBeGreaterThan(3);
        }
      }
      expect(done, `${kind} at ${kmh}`).toBe(1);
    }
});
