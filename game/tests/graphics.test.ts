import '../src/ride/same-math.ts';
import { Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import type { Surface } from '../src/contracts/bike.ts';
import type { RiderPose } from '../src/contracts/sim.ts';
import { riderState } from '../src/net/state.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { getMap, MAPS } from '../src/maps/index.ts';
import { BONE } from '../src/render/bike-mesh.ts';
import { BikeModel, type BikeParts } from '../src/render/bike.ts';
import { createFeel, type Rush } from '../src/render/feel.ts';
import { pastEdge, readGround, routeField, tiled } from '../src/render/ground-maps.ts';
import { bendJoint } from '../src/render/ik.ts';
import { Mud, type MudInput } from '../src/render/mud.ts';
import { AUTO, Governor, PLAINER, QUALITY, START } from '../src/render/quality.ts';
import { fbm2, noise2 } from '../src/render/rand.ts';
import { ARM, LEG, R } from '../src/render/rider-mesh.ts';
import { sagOf, standingPoint } from '../src/render/riders.ts';
import { trackPlace } from '../src/render/wear.ts';
import { createRoost } from '../src/render/roost-layer.ts';
import { tileData } from '../src/render/terrain.ts';
import { builtShape } from '../src/render/built.ts';
import { under } from '../src/render/under.ts';
import { LOOKS, tonesOf } from '../src/render/theme.ts';
import { DEFAULT_GRAPHICS, GRAPHICS_KEY, inUseText, loadGraphics, saveGraphics } from '../src/ride/graphics.ts';
import { geometryOf } from '../src/ride/pose.ts';
import { DT, RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';

const tones = tonesOf(LOOKS.training);

// ---- Dirt on the bike ----

const riding = (surface: Surface, over: Partial<MudInput> = {}, slip = 0): MudInput => ({
  speed: 12, front: { grounded: true, surface, slip: 0 }, rear: { grounded: true, surface, slip }, landing: 0, ...over,
});
function dirty(surface: Surface, seconds: number, over: Partial<MudInput> = {}, slip = 0): Mud {
  const m = new Mud(tones);
  for (let i = 0; i < seconds * 60; i++) m.update(riding(surface, over, slip), 1 / 60);
  return m;
}
const total = (m: Mud) => m.cover.reduce((sum, v, i) => (i % 4 === 3 ? sum + v : sum), 0);

test('mud builds up with riding, fastest in mud, and settles below its limit', () => {
  const by = (s: Surface) => total(dirty(s, 8));
  expect(by('mud')).toBeGreaterThan(by('loam') * 1.3);
  expect(by('loam')).toBeGreaterThan(by('hardpack') * 1.5);
  expect(total(dirty('loam', 4))).toBeLessThan(by('loam'));
  for (const s of ['mud', 'sand', 'hardpack'] as const)
    for (const z of ['rearWheel', 'under', 'back', 'head'] as const) expect(dirty(s, 200).amount(z)).toBeLessThanOrEqual(1);
  expect(dirty('hardpack', 300).amount('back')).toBeLessThan(0.35);
});

test('wheelspin and landings add more; standing still or flying adds none', () => {
  expect(total(dirty('loam', 3, {}, 1))).toBeGreaterThan(total(dirty('loam', 3)) * 1.3);
  const landed = dirty('loam', 1);
  const before = total(landed);
  landed.update(riding('loam', { landing: 0.8 }), 1 / 60);
  expect(total(landed) - before).toBeGreaterThan(0.2);
  expect(total(dirty('mud', 5, { speed: 0 }))).toBe(0);
  const air = { grounded: false, surface: 'mud' as const, slip: 1 };
  expect(total(dirty('mud', 5, { front: air, rear: air }))).toBe(0);
});

test('the lower parts get it worst, and the rear wheel throws it up the back', () => {
  const m = dirty('loam', 6, {}, 0.6);
  for (const z of ['under', 'legs', 'back', 'head'] as const) expect(m.amount('rearWheel')).toBeGreaterThan(m.amount(z));
  expect(m.amount('back')).toBeGreaterThan(m.amount('head'));
  expect(m.amount('back')).toBeGreaterThan(0.1);
});

test('it takes the colour of the ground, dries, and is flung off the tyres at speed', () => {
  const m = dirty('mud', 6);
  const [r, g, b] = [16, 8, 0].map((s) => ((tones.mud >> s) & 255) / 255);
  [r, g, b].forEach((v, i) => expect(m.cover[2 * 4 + i]).toBeCloseTo(v!, 1));
  expect(m.wet[1]).toBeGreaterThan(0.8);
  const [wheel, under] = [m.amount('rearWheel'), m.amount('under')];
  const off = { grounded: false, surface: 'mud' as const, slip: 0 };
  for (let i = 0; i < 60 * 60; i++) m.update(riding('hardpack', { speed: 24, front: off, rear: off }), 1 / 60);
  expect(m.wet[1]).toBeLessThan(0.4);
  expect(m.amount('rearWheel')).toBeLessThan(wheel * 0.5);
  expect(m.amount('under')).toBeGreaterThan(under * 0.4);
  m.wash();
  expect(total(m)).toBe(0);
});

// ---- Ground ----

test('noise that must repeat does', () => {
  for (const [x, y] of [[0.3, 2.7], [5.9, 1.1]] as const) {
    expect(noise2(x + 8, y, 3, 8)).toBeCloseTo(noise2(x, y, 3, 8), 10);
    expect(fbm2(x, y + 8, 4, 3, 8)).toBeCloseTo(fbm2(x, y, 4, 3, 8), 10);
  }
});

test.each(MAPS.map((m) => m.id))('%s: the drawn track is where the wheels are, and the route is known on it', (id) => {
  const map = getMap(id);
  let worst = 0;
  for (let k = 0; k < 24; k++) {
    const p = map.route.at((map.route.length * (k + 0.5)) / 24);
    const r = map.region;
    const x0 = r.x0 + Math.floor((p.x - r.x0) / 8) * 8, z0 = r.z0 + Math.floor((p.z - r.z0) / 8) * 8;
    const t = tileData(map.ground, x0, z0);
    for (let i = 0; i < t.indices.length; i += 3) {
      const v = [0, 1, 2].map((c) => t.indices[i + c]! * 3);
      const [x, y, z] = [0, 1, 2].map((a) => v.reduce((sum, q) => sum + t.positions[q + a]! / 3, 0)) as [number, number, number];
      worst = Math.max(worst, Math.abs(y - map.ground.height(x, z)));
    }
  }
  expect(worst).toBeLessThan(0.02);

  const grid = { x0: map.region.x0, z0: map.region.z0, cell: 1, width: Math.ceil(map.region.x1 - map.region.x0) + 1, depth: Math.ceil(map.region.z1 - map.region.z0) + 1 };
  const field = routeField(map.route, grid);
  for (let s = 5; s < map.route.length - 5; s += 31) {
    const p = map.route.at(s);
    const i = Math.round(p.x - grid.x0), j = Math.round(p.z - grid.z0), n = (j * grid.width + i) * 4;
    expect(Math.abs(field[n]!)).toBeLessThan(1.2);
    expect(Math.hypot(field[n + 2]!, field[n + 3]!) * 16).toBeGreaterThan(1);
  }
});

test('surfaces, hollows and the edge of the track are read off a map', () => {
  const map = getMap('test-track');
  const m = readGround(map);
  expect(m.region).toEqual(tiled(map.region));
  const at = (x: number, z: number) => Math.round((z - m.grid.z0) / m.grid.cell) * m.grid.width + Math.round((x - m.grid.x0) / m.grid.cell);
  expect(Array.from(m.surfaces.slice(at(0, 20) * 4, at(0, 20) * 4 + 4))).toEqual([255, 0, 0, 0]);
  expect(Array.from(m.surfaces.slice(at(-20, 20) * 4, at(-20, 20) * 4 + 4))).toEqual([0, 0, 0, 0]);
  // Between two whoops, and on top of one.
  expect(m.hollow[at(0, 54)]).toBeGreaterThan(0.1);
  expect(m.hollow[at(0, 52)]).toBeLessThan(-0.1);
  expect(pastEdge(m, 0, 100)).toBeLessThan(0);
  expect(pastEdge(m, 12, 100)).toBeGreaterThan(2);
  expect(pastEdge(m, -30, 200)).toBeGreaterThan(100);
});

test.each(MAPS.map((m) => m.id))('%s: a wheel on the line is found on the rolled-out track', (id) => {
  const map = getMap(id), m = readGround(map), out = { across: 0, along: 0 };
  let known = 0, tries = 0;
  for (let s = 8; s < map.route.length - 8; s += 7.3) {
    const p = map.route.at(s), side = 1.5;
    tries++;
    if (!trackPlace(m, p.x + Math.cos(p.heading) * side, p.z - Math.sin(p.heading) * side, out)) continue;
    known++;
    expect(Math.abs(out.across - side)).toBeLessThan(0.8);
  }
  expect(known / tries).toBeGreaterThan(0.9);
  expect(trackPlace(m, map.region.x0 - 50, 0, out)).toBe(false);
});

// ---- Rider ----

test('a two-bone limb reaches its target, bends towards the hint and stretches only when it must', () => {
  const a = new Vector3(0, 1, 0), c = new Vector3(0, 0.5, 0.1), out = new Vector3();
  expect(bendJoint(a, c, 0.3, 0.3, new Vector3(0, 0.7, 1), out)).toBe(1);
  expect(out.distanceTo(a)).toBeCloseTo(0.3, 6);
  expect(out.distanceTo(c)).toBeCloseTo(0.3, 6);
  expect(out.z).toBeGreaterThan(0.1);
  expect(bendJoint(a, new Vector3(0, 0, 0), 0.3, 0.3, new Vector3(0, 0.7, 1), out)).toBeGreaterThan(1.6);
});

const parts = (over: Partial<BikeParts> = {}): BikeParts => ({
  frontTravel: 0, rearTravel: 0, frontSpin: 0, rearSpin: 0, steer: 0, rider: 'seated', leanSide: 0, leanForward: 0, leanUp: 0, ...over,
});

test.each([...BIKES.values()].map((b) => [b.id, b] as const))('%s: hands stay on the bars and feet on the pegs through every move', (_, spec) => {
  const model = new BikeModel(geometryOf(spec));
  const at = (bone: number) => new Vector3().setFromMatrixPosition(model.mesh.skeleton.bones[bone]!.matrixWorld);
  const show = (p: BikeParts) => {
    model.animate(p, 10);
    model.root.updateMatrixWorld(true);
  };
  show(parts());
  const foot = at(R.foot), grip = at(R.hand);
  for (const leanSide of [-0.25, 0, 0.25])
    for (const leanForward of [-0.35, 0, 0.3])
      for (const [leanUp, steer] of [[0, 0.5], [0.25, -0.5], [-0.12, 0]] as const) {
        show(parts({ leanSide, leanForward, leanUp, steer }));
        expect(at(R.foot).distanceTo(foot)).toBeLessThan(1e-6);
        if (steer === 0) expect(at(R.hand).distanceTo(grip)).toBeLessThan(1e-6);
        // Limbs keep their length, give or take a shrug of the shoulders.
        for (const side of [0, 1]) {
          expect(at(R.foreArm + side).distanceTo(at(R.upperArm + side))).toBeLessThan(ARM[0] * 1.12);
          expect(at(R.shin + side).distanceTo(at(R.thigh + side))).toBeLessThan(LEG[0] * 1.06);
          expect(at(R.foreArm + side).distanceTo(at(R.upperArm + side))).toBeGreaterThan(ARM[0] * 0.99);
        }
      }
  // Poses let go of what they are named after, and only that.
  const off = (pose: RiderPose) => {
    show(parts({ rider: pose }));
    return [at(R.hand).distanceTo(grip) > 0.3, at(R.foot).distanceTo(foot) > 0.3];
  };
  expect(off('no-hander')).toEqual([true, false]);
  expect(off('no-footer')).toEqual([false, true]);
  expect(off('superman')).toEqual([false, true]);
  expect(off('seated')).toEqual([false, false]);
  expect(off('one-hander')).toEqual([true, false]);
  expect(off('heel-clicker')).toEqual([false, true]);
  expect(off('tail-whip')).toEqual([false, true]);
  // One leg over to the other side, the other foot on its peg: over the back, or over the tank.
  for (const [pose, ahead] of [['nac-nac', false], ['can-can', true]] as const) {
    expect(off(pose), pose).toEqual([false, false]);
    expect(at(R.foot + 1).x, pose).toBeGreaterThan(0.3);
    expect(at(R.foot + 1).z > 0, pose).toBe(ahead);
  }
});

test('leaned right over at speed, both hands keep the bars whichever side the body hangs, and no limb stretches', () => {
  const at = (m: BikeModel, bone: number) => new Vector3().setFromMatrixPosition(m.mesh.skeleton.bones[bone]!.matrixWorld);
  for (const deg of [-58, -30, 30, 58])
    for (const steer of [-0.3, 0.3]) {
      const m = new BikeModel(), half = (-deg * Math.PI) / 360;
      const show = (over: Partial<BikeParts>) => {
        m.animate(parts({ steer, ...over }), 10);
        m.root.updateMatrixWorld(true);
      };
      show({});
      const grips = [at(m, R.hand), at(m, R.hand + 1)];
      for (let i = 0; i < 90; i++) m.carry({ x: 0, y: 0, z: Math.sin(half), w: Math.cos(half) }, { x: 0, y: 0, z: 18 }, true, 0, 0, 1 / 60);
      for (const leanSide of [-0.23, 0, 0.23])
        for (const leanForward of [-0.28, 0, 0.3]) {
          show({ leanSide, leanForward });
          for (const side of [0, 1]) {
            expect(at(m, R.hand + side).distanceTo(grips[side]!)).toBeLessThan(1e-6);
            expect(at(m, R.foreArm + side).distanceTo(at(m, R.upperArm + side))).toBeLessThan(ARM[0] * 1.12);
            expect(at(m, R.shin + side).distanceTo(at(m, R.thigh + side))).toBeLessThan(LEG[0] * 1.12);
          }
        }
    }
});

test('the rider stands in the air and over bumps, and hangs the inside leg out in a corner', () => {
  const model = new BikeModel();
  const foot = (side: number) => new Vector3().setFromMatrixPosition(model.mesh.skeleton.bones[R.foot + side]!.matrixWorld);
  const hips = () => new Vector3().setFromMatrixPosition(model.mesh.skeleton.bones[R.hips]!.matrixWorld).y;
  const ride = (lean: number, grounded: boolean, speed: number) => {
    // Leaning left is a turn about +Z the negative way.
    const o = { x: 0, y: 0, z: Math.sin(-lean / 2), w: Math.cos(lean / 2) };
    for (let i = 0; i < 120; i++) {
      model.carry(o, { x: 0, y: 0, z: speed }, grounded, 0, 0, 1 / 60);
      model.animate(parts(), 1 / 60);
    }
    model.root.updateMatrixWorld(true);
  };
  ride(0, true, 1);
  const seat = hips(), pegs = [foot(0), foot(1)] as const;
  ride(0, false, 12);
  expect(hips()).toBeGreaterThan(seat + 0.08);
  ride(0.6, true, 9);
  expect(foot(0).distanceTo(pegs[0])).toBeGreaterThan(0.3);
  expect(foot(1).distanceTo(pegs[1])).toBeLessThan(0.02);
  ride(-0.6, true, 9);
  expect(foot(1).distanceTo(pegs[1])).toBeGreaterThan(0.3);
  expect(foot(0).distanceTo(pegs[0])).toBeLessThan(0.02);
  // At a standstill the left one is down on the ground.
  ride(0, true, 0);
  expect(foot(0).y).toBeLessThan(0.2);
  expect(foot(1).distanceTo(pegs[1])).toBeLessThan(0.02);
});

test('one bike is one mesh of a sane size, and a plain one is far smaller', () => {
  const model = new BikeModel();
  const triangles = () => model.mesh.geometry.index!.count / 3;
  const fine = triangles();
  model.setDetail(false);
  console.log('bike and rider triangles:', fine, 'plain', triangles());
  expect(fine).toBeLessThan(45_000);
  expect(triangles()).toBeLessThan(fine / 2);
  const p = model.mesh.geometry.getAttribute('position');
  for (let i = 0; i < p.count * 3; i++) if (!Number.isFinite(p.array[i])) throw new Error('bad vertex');
});

test('the resting height of the wheels for other riders is what the ride itself uses', () => {
  for (const spec of BIKES.values()) {
    const s = new RideSession(getMap('test-track'), { ...defaultConfig(), bike: spec.id });
    const sag = sagOf(s.spec);
    expect(sag.front).toBeCloseTo(s.sim.tyres.front.sag, 6);
    expect(sag.rear).toBeCloseTo(s.sim.tyres.rear.sag, 6);
  }
});

test.each(MAPS.map((m) => m.id))('%s: another rider stands where their own screen shows them', (id) => {
  for (const bike of BIKES.keys()) {
    const s = new RideSession(getMap(id), { ...defaultConfig(), bike });
    const at = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 2 / DT; i++) {
      s.tick({ throttle: 0.7, frontBrake: 0, rearBrake: 0, clutch: 0, steer: 0.1, leanForward: Math.sin(i / 60), leanSide: 0.3, shiftUp: false, shiftDown: false, pose: 'seated' });
      if (i % 40) continue;
      const state = riderState(s), own = s.current;
      standingPoint(state, s.spec, at);
      expect(Math.hypot(at.x - own.origin.x, at.y - own.origin.y, at.z - own.origin.z)).toBeLessThan(1e-6);
      const sag = sagOf(s.spec);
      expect(state.front - sag.front).toBeCloseTo(own.frontTravel, 6);
      expect(state.rear - sag.rear).toBeCloseTo(own.rearTravel, 6);
    }
  }
});

// ---- Spray ----

test('a landing is reported once, and hooked-up riding leaves nothing in the air', () => {
  const map = getMap('test-track');
  const s = new RideSession(map, defaultConfig());
  s.startAt('tabletop');
  const roost = createRoost(tones);
  const landings: number[] = [];
  for (let i = 0; i < 9 / DT; i++) {
    const v = s.telemetry?.speed ?? 0;
    s.tick({ throttle: v < 16 ? 0.6 : 0.1, frontBrake: 0, rearBrake: 0, clutch: 0, steer: 0, leanForward: 0, leanSide: 0, shiftUp: false, shiftDown: false, pose: 'seated' });
    if (i % 4 !== 3) continue;
    roost.update(s, map.ground, 1 / 60);
    if (roost.main.landing > 0.05) landings.push(roost.main.landing);
  }
  expect(landings.length).toBeGreaterThanOrEqual(1);
  expect(landings.length).toBeLessThanOrEqual(3);
});

// ---- Quality, camera and settings ----

test('auto steps down when frames run late, comes back when they do not, and ignores pauses', () => {
  const g = new Governor();
  const run = (ms: number, seconds: number) => {
    for (let i = 0; i < (seconds * 1000) / ms; i++) g.frame(ms);
  };
  run(16.7, 13);
  expect(g.step).toBe(START - 1);
  run(16.7, 30);
  expect(g.step).toBe(0);
  for (let i = 0; i < 100; i++) g.frame(400);
  expect(g.step).toBe(0);
  run(50, 60);
  expect(g.step).toBe(AUTO.length - 1);
  run(16.7, 13);
  expect(g.step).toBe(AUTO.length - 2);
  // A step up that proves too much is not tried again at once.
  run(33.4, 5.5);
  expect(g.step).toBe(AUTO.length - 1);
  run(16.7, 20);
  expect(g.step).toBe(AUTO.length - 1);
});

test('auto notices every third frame being late, takes it in small steps, and copes with a slower screen', () => {
  const g = new Governor(0);
  for (let i = 0; i < 80; i++) g.frame(i % 3 ? 16.7 : 33.3);
  expect(g.step).toBe(0);
  for (let i = 0; i < 40; i++) g.frame(i % 3 ? 16.7 : 33.3);
  expect(g.step).toBe(1);
  // A single stumble is not a trend.
  for (let i = 0; i < 40; i++) g.frame(i === 7 ? 60 : 16.7);
  expect(g.step).toBe(1);
  const fifty = new Governor(0);
  for (let i = 0; i < 400; i++) fifty.frame(20);
  expect(fifty.step).toBe(0);
  // Only pixels go at first: everything is still drawn.
  for (const q of AUTO.slice(0, PLAINER)) expect({ ...q, pixels: 0 }).toEqual({ ...QUALITY.high, pixels: 0 });
  AUTO.slice(1).forEach((q, i) => expect(q.pixels).toBeLessThanOrEqual(AUTO[i]!.pixels));
  // Ultra is only ever chosen by hand: no step of Auto draws its extra passes or more plants, shade or distance than High.
  for (const q of AUTO) {
    expect(q.post).toBe(false);
    for (const k of ['pixels', 'shadow', 'shade', 'flora', 'detail', 'particles'] as const) expect(q[k]).toBeLessThanOrEqual(QUALITY.high[k]);
  }
  expect(QUALITY.ultra.post).toBe(true);
});

test('auto goes by the time the graphics chip takes, where it is told', () => {
  const run = (g: Governor, seconds: number, ms: (i: number) => number, gpu: (i: number) => number) => {
    let most = g.step;
    for (let i = 0, t = 0; t < seconds * 1000; i++, t += ms(i)) {
      g.frame(ms(i), [gpu(i)]);
      most = Math.max(most, g.step);
    }
    return most;
  };
  const burst = (i: number) => i % 600 >= 540;
  // The owner's city: 5 ms a frame, and now and then a second that takes 35 to 45.
  const city = new Governor(0);
  expect(run(city, 480, (i) => (burst(i) ? 33.3 : 16.7), (i) => (burst(i) ? 40 : 5))).toBe(0);
  // Late for another reason, with the chip idle: fewer pixels would not help.
  const busy = new Governor(0);
  expect(run(busy, 30, () => 33.3, () => 5)).toBe(0);
  // Too much, steadily.
  const steep = new Governor(0);
  expect(run(steep, 3, () => 22, () => 21)).toBeGreaterThan(0);
  // Clearly room: from four steps down all the way up within a quarter of a minute.
  const back = new Governor(4);
  run(back, 16, () => 16.7, () => 5);
  expect(back.step).toBe(0);
  // Just enough as it is: stays where it is, and does not swing.
  const even = new Governor(3);
  run(even, 120, () => 16.7, () => 12);
  expect(even.step).toBe(3);
});

describe('the feeling of speed', () => {
  const DT60 = 1 / 60;
  /** Rides on at `v` m/s for a while, turning left at `turn` rad/s and pushed along by `gas` g at the end. */
  const after = (rush: Rush, v: number, { turn = 0, gas = 0, seconds = 4 } = {}) => {
    const feel = createFeel();
    let out = feel.update({ velocity: { x: 0, z: v }, grounded: true, landing: 0, rough: 0 }, DT60, { rush, shake: false });
    for (let i = 1; i < seconds * 60; i++) {
      const t = i * DT60, speed = v + gas * 9.81 * Math.max(0, t - seconds + 0.6);
      out = feel.update({ velocity: { x: Math.sin(turn * t) * speed, z: Math.cos(turn * t) * speed }, grounded: true, landing: 0, rough: 0 }, DT60, { rush, shake: false });
    }
    return { ...out };
  };

  test('grows with speed: little at 25 km/h, much at 60, most at 90; stronger when asked, nothing when off', () => {
    const [slow, fast, wild] = [25, 60, 90].map((kmh) => after('normal', kmh / 3.6));
    expect(slow!.widen).toBeLessThan(1);
    expect(fast!.widen).toBeGreaterThan(7);
    expect(wild!.widen).toBeGreaterThan(fast!.widen + 6);
    expect(wild!.back).toBeLessThan(-0.5);
    expect(after('strong', 25).widen).toBeGreaterThan(wild!.widen + 5);
    // Never a fisheye, however fast.
    expect(after('strong', 60).widen).toBeLessThanOrEqual(27);
    for (const x of Object.values(after('off', 25, { turn: 0.5, gas: 0.8 }))) expect(x).toBeCloseTo(0, 9);
  });

  test('does nothing for a turn, either way: the view stays level and straight behind', () => {
    const straight = after('strong', 16);
    for (const turn of [0.6, -0.6]) {
      const turning = after('strong', 16, { turn });
      expect(Object.keys(turning)).toEqual(Object.keys(straight));
      // Degrees of view, meters and radians: a hundredth or two is only the arithmetic of a turn in steps.
      for (const [key, x] of Object.entries(turning)) expect(Math.abs(x - straight[key as keyof typeof straight]), key).toBeLessThan(0.02);
    }
  });

  test('gas lets the bike pull away, brakes bring it close, and a blow into a wall does not throw the view', () => {
    const steady = after('normal', 14).back;
    expect(after('normal', 14, { gas: 0.7 }).back).toBeGreaterThan(steady + 0.1);
    expect(after('normal', 20, { gas: -0.9 }).back).toBeLessThan(after('normal', 15).back - 0.1);
    const feel = createFeel();
    for (let i = 0; i < 60; i++) feel.update({ velocity: { x: 0, z: 20 }, grounded: true, landing: 0, rough: 0 }, DT60, { rush: 'strong', shake: true });
    const hit = feel.update({ velocity: { x: 9, z: 0 }, grounded: true, landing: 0, rough: 0 }, DT60, { rush: 'strong', shake: true });
    expect(Math.abs(hit.tilt)).toBeLessThan(0.04);
  });

  test('a landing has weight, unless the shake is off', () => {
    const dip = (shake: boolean) => {
      const feel = createFeel();
      let most = 0;
      for (let i = 0; i < 90; i++) most = Math.max(most, Math.abs(feel.update({ velocity: { x: 0, z: 10 }, grounded: true, landing: i === 10 ? 1 : 0, rough: 0 }, DT60, { rush: 'normal', shake }).drop));
      return most;
    };
    expect(dip(true)).toBeGreaterThan(0.04);
    expect(dip(true)).toBeLessThan(0.14);
    expect(dip(false)).toBe(0);
  });
});

test('graphics settings survive a reload, and bad or blocked storage is harmless', () => {
  const kept = new Map<string, string>();
  const store = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  saveGraphics({ quality: 'low', rush: 'strong', shake: true, blur: false }, store);
  expect(loadGraphics(store)).toEqual({ quality: 'low', rush: 'strong', shake: true, blur: false });
  saveGraphics({ ...DEFAULT_GRAPHICS, quality: 'ultra' }, store);
  expect(loadGraphics(store).quality).toBe('ultra');
  // Saved before there was a switch for the blur.
  kept.set(GRAPHICS_KEY, '{"quality":"high","widen":false,"shake":true}');
  expect(loadGraphics(store)).toEqual({ quality: 'high', rush: 'off', shake: true, blur: true });
  kept.set(GRAPHICS_KEY, '{"quality":"toString","widen":3,"rush":"valueOf"}');
  expect(loadGraphics(store)).toEqual(DEFAULT_GRAPHICS);
  const blocked = () => { throw new Error('blocked'); };
  saveGraphics(DEFAULT_GRAPHICS, blocked);
  expect(loadGraphics(blocked)).toEqual(DEFAULT_GRAPHICS);
});

test('the panel says what is really being drawn', () => {
  expect(inUseText('high', 3061, 1553, 0)).toBe('In use: High, 3061 × 1553 pixels');
  expect(inUseText('auto', 1360, 690, PLAINER)).toBe('In use: Auto, detail turned down 1 of 3 steps to keep up, 1360 × 690 pixels');
  expect(inUseText('auto', 2720, 1380, 0)).toContain('full detail');
});

test('built things are drawn exactly as wide, long and high as they are ridden', () => {
  const map = getMap('city');
  let decks = 0;
  for (const p of map.props) {
    if (!p.size || p.kind === 'streetlight' || p.kind === 'rail') continue;
    const { wide, high, long } = p.size, lift = p.lift ?? 0, rise = p.rise ?? 0;
    const at = builtShape(p, map.theme)!.build().getAttribute('position');
    // What stands on tall houses is out of reach.
    const tall = p.kind === 'building' && high >= 6;
    const corners = new Set<string>();
    for (let i = 0; i < at.count; i++) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
      const top = lift + high + rise * (z / long + 0.5);
      if (!tall) expect(y).toBeLessThan(top + 0.002);
      // The ledge over the shops and the cornice stand out a little, above anyone's head.
      const out = tall && y > 3 ? 0.2 : 0;
      expect(Math.abs(x)).toBeLessThan(wide / 2 + 0.04 + out);
      expect(Math.abs(z)).toBeLessThan(long / 2 + 0.05 + out);
      if (Math.abs(y - top) < 0.002 && Math.abs(Math.abs(x) - wide / 2) < 0.002 && Math.abs(Math.abs(z) - long / 2) < 0.002) corners.add(`${Math.sign(x)}${Math.sign(z)}`);
    }
    if (p.kind !== 'car') expect(corners.size).toBe(4);
    decks++;
  }
  expect(decks).toBeGreaterThan(100);
});

test('tracks and dust find the roof under a wheel, and the street when it is down there', () => {
  const { ground } = getMap('city');
  const street = ground.height(60, 10);
  expect(under(ground, street + 3.2).height(60, 10)).toBeCloseTo(street + 3.2, 3);
  expect(under(ground, street).height(60, 10)).toBeCloseTo(street, 3);
  expect(under(ground, 9).surface(60, 10)).toBe('concrete');
});

test('a tail whip takes the bike round the bars, not the bars with it, and it always ends straight', () => {
  const model = new BikeModel(), bone = (i: number) => model.mesh.skeleton.bones[i]!;
  model.animate(parts(), 1);
  const wheel = bone(BONE.rearWheel).position.clone(), bars = bone(BONE.steering).position.clone();
  let far = 0;
  for (let i = 0; i < 50; i++) {
    model.animate(parts({ rider: 'tail-whip', rearSpin: i }), 1 / 60);
    far = Math.max(far, bone(BONE.rearWheel).position.distanceTo(wheel));
    expect(bone(BONE.steering).position.distanceTo(bars)).toBe(0);
  }
  expect(far).toBeGreaterThan(2);
  for (let i = 0; i < 30; i++) model.animate(parts(), 1 / 60);
  expect(bone(BONE.rearWheel).position.distanceTo(wheel)).toBeLessThan(1e-6);
  expect(bone(BONE.body).quaternion.w).toBe(1);
});
