import { performance } from 'node:perf_hooks';
import { Points } from 'three';
import { expect, test } from 'vitest';
import type { Ground, Surface } from '../src/contracts/bike.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { getMap } from '../src/maps/index.ts';
import { createEmitter, skid, slipIntensity, type Tones, type WheelInput } from '../src/render/roost.ts';
import { createRoost } from '../src/render/roost-layer.ts';
import { DT } from '../src/ride/rig.ts';
import { RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { TUNING } from '../src/sim/tuning.ts';
import { createTestTrack } from '../src/sim/ground.ts';

const tones: Tones = { hardpack: 0xb3a695, loam: 0x7a5c45, sand: 0xd8c690, mud: 0x54433a, grass: 0x6f8a58, concrete: 0x908d86, earth: 0x7a5c45 };
const R = 0.33;
/** A rear wheel at `speed` m/s whose tread moves at `tread` m/s. */
const wheel = (speed: number, tread: number, over: Partial<WheelInput> = {}): WheelInput =>
  ({ omega: tread / R, radius: R, along: speed, across: 0, load: 1, grounded: true, surface: 'loam', ...over });
/** After half a second of the same. */
function settled(w: WheelInput) {
  const e = createEmitter(tones);
  for (let i = 0; i < 30; i++) e.update(w, 1 / 60);
  return e.update(w, 1 / 60);
}

test('a hooked up tyre throws nothing, at rest or at speed', () => {
  for (const [speed, tread] of [[0, 0], [10, 10.3], [22, 23.2], [22, 21], [0, 0.4]] as const) {
    const e = settled(wheel(speed, tread));
    expect([e.intensity, e.clods.rate, e.dust.rate]).toEqual([0, 0, 0]);
  }
});

test('spray grows with the slip speed, and far more than in proportion', () => {
  const rates = [2.5, 6, 14].map((s) => settled(wheel(8, 8 + s)).clods.rate);
  expect(rates[0]).toBeGreaterThan(0);
  expect(rates[0]).toBeLessThan(rates[1]! / 4);
  expect(rates[2]).toBeGreaterThan(rates[1]! * 1.5);
});

test('a burnout at a standstill is a full roost, thrown back and up but kept low', () => {
  const e = settled(wheel(0, 14));
  expect(e.intensity).toBeGreaterThan(0.95);
  expect(e.mode).toBe('drive');
  expect(e.clods.back).toBeGreaterThan(4);
  expect(e.clods.up).toBeGreaterThan(2);
  // Height reached, v² / 2g: below the rider's hips.
  expect(e.clods.up ** 2 / (2 * e.clods.gravity)).toBeLessThan(0.8);
});

test('a locked wheel pushes a low spray forward', () => {
  const e = settled(wheel(10, 0));
  expect(e.mode).toBe('brake');
  expect(e.intensity).toBeGreaterThan(0.9);
  expect(e.clods.back).toBeLessThan(-6);
  expect(e.clods.up).toBeLessThan(settled(wheel(0, 14)).clods.up / 2);
});

test('a sideways slide throws it to the side it is sliding towards', () => {
  for (const across of [4, -4]) {
    const e = settled(wheel(12, 12, { across }));
    expect(e.mode).toBe('slide');
    expect(Math.sign(e.clods.right)).toBe(Math.sign(across));
    expect(e.intensity).toBeGreaterThan(0.3);
  }
});

test('nothing in the air, less with less load, and smaller from the front', () => {
  expect(slipIntensity(wheel(0, 14, { grounded: false }))).toBe(0);
  const e = createEmitter(tones);
  for (let i = 0; i < 30; i++) e.update(wheel(0, 14), 1 / 60);
  expect(e.update(wheel(0, 14, { grounded: false }), 1 / 60).intensity).toBe(0);
  expect(slipIntensity(wheel(5, 9, { load: 0.3 }))).toBeLessThan(slipIntensity(wheel(5, 9)));
  const front = createEmitter(tones, 0.55);
  for (let i = 0; i < 30; i++) front.update(wheel(10, 0), 1 / 60);
  expect(front.update(wheel(10, 0), 1 / 60).clods.rate).toBeLessThan(settled(wheel(10, 0)).clods.rate * 0.6);
});

test('it eases in and out, so a slip hovering at the threshold does not flicker', () => {
  const e = createEmitter(tones);
  const seen: number[] = [];
  for (let i = 0; i < 120; i++) seen.push(e.update(wheel(5, 5 + (i % 2 ? 1.2 : 2.8)), 1 / 60).intensity);
  const late = seen.slice(60);
  expect(Math.max(...late) - Math.min(...late)).toBeLessThan(0.03);
  expect(Math.max(...seen.slice(1).map((v, i) => v - seen[i]!))).toBeLessThan(0.05);
});

test('each surface throws its own stuff', () => {
  const at = (surface: Surface) => {
    const e = settled(wheel(0, 14, { surface }));
    return { clods: { ...e.clods }, dust: { ...e.dust } };
  };
  const [hard, loam, sand, mud, grass] = (['hardpack', 'loam', 'sand', 'mud', 'grass'] as const).map(at) as [
    ReturnType<typeof at>, ReturnType<typeof at>, ReturnType<typeof at>, ReturnType<typeof at>, ReturnType<typeof at>];
  expect(loam.clods.size).toBeGreaterThan(hard.clods.size * 2);
  expect(hard.dust.rate).toBeGreaterThan(hard.clods.rate);
  expect(sand.dust.size).toBeGreaterThan(loam.dust.size);
  expect(mud.clods.size).toBeGreaterThan(loam.clods.size);
  expect(mud.clods.gravity).toBeGreaterThan(loam.clods.gravity);
  expect(mud.dust.rate).toBe(0);
  expect(grass.clods.speck).toBe(tones.loam);
  expect(new Set([hard, loam, sand, mud, grass].map((s) => s.clods.colour)).size).toBe(5);
});

test('drawing it changes nothing that is ridden', () => {
  const ground = createTestTrack();
  const ride = (roost: ReturnType<typeof createRoost> | null) => {
    const s = new RideSession(getMap(), defaultConfig());
    let thrown = 0;
    for (let i = 0; i < 6 / DT; i++) {
      s.tick({ throttle: 1, frontBrake: 0, rearBrake: i > 4 / DT ? 1 : 0, clutch: 0, steer: 0.5, leanForward: 0.8, leanSide: 0, shiftUp: false, shiftDown: false, pose: 'seated' });
      if (roost && i % 4 === 3) {
        roost.update(s, ground, 1 / 60);
        thrown = Math.max(thrown, roost.state.alive);
      }
    }
    return { at: s.sim.view.position, spin: s.sim.view.rear.spin, thrown };
  };
  const roost = createRoost(tones);
  const random = Math.random;
  let drawn: ReturnType<typeof ride>;
  try {
    Math.random = () => { throw new Error('the shared dice'); };
    drawn = ride(roost);
  } finally {
    Math.random = random;
  }
  const bare = ride(null);
  expect({ ...drawn, thrown: 0 }).toEqual(bare);
  expect(drawn.thrown).toBeGreaterThan(20);
  const before = roost.state.alive;
  roost.update(new RideSession(getMap(), defaultConfig()), ground, 0);
  expect(roost.state.alive).toBe(before);
  roost.clear();
  expect(roost.state).toEqual({ alive: 0, front: 0, rear: 0 });
});

test('a full burnout costs little', () => {
  const ground = createTestTrack();
  const roost = createRoost(tones);
  const s = new RideSession(getMap(), defaultConfig());
  const src = {
    spec: s.spec, sim: { view: s.sim.view }, previous: s.previous, current: s.current,
    wheelSpeeds: [0, 60] as [number, number],
  };
  for (let i = 0; i < 60; i++) roost.update(src, ground, 1 / 60);
  const from = performance.now();
  for (let i = 0; i < 600; i++) roost.update(src, ground, 1 / 60);
  const ms = (performance.now() - from) / 600;
  console.log(`burnout: ${ms.toFixed(3)} ms a frame, ${roost.state.alive} particles`);
  expect(roost.state.alive).toBeGreaterThan(150);
  expect(roost.state.alive).toBeLessThan(700);
  expect(ms).toBeLessThan(2);
});

test('a tyre that holds digs in as it turns the bike, most with the body on the side the riding rewards, and throws dirt to the outside', () => {
  const spec = [...BIKES.values()][0]!;
  const flat: Ground = { height: () => 0, normal: () => ({ x: 0, y: 1, z: 0 }), surface: () => 'loam' };
  /** Turns left at one g for a second. */
  const corner = (hang: number, turn = 0.65, ground = flat) => {
    const roost = createRoost(), one = roost.join(), v = 15;
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * turn, omega = v / spec.rear.wheel.radius;
      one.step({
        spec, origin: { x: 0, y: 0, z: 0 }, orientation: { x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) }, velocity: { x: Math.sin(a) * v, y: 0, z: Math.cos(a) * v },
        steer: 0, omega: [omega, omega], load: [1, 1], grounded: [true, true], crashed: false, hang,
      }, ground, 1 / 60);
    }
    const points = roost.group.children.find((c) => c instanceof Points) as Points;
    const look = points.geometry.getAttribute('look');
    let lumps = 0;
    for (let i = 0; i < look.count; i++) if (look.getX(i) > 0 && look.getZ(i) < 0.5) lumps++;
    const poised = one.poised;
    roost.dispose();
    return { lumps, poised };
  };
  const side = TUNING.corner.bodySide;
  const right = corner(side), middle = corner(0), wrong = corner(-side), straight = corner(side, 0);
  expect(right.poised).toBeGreaterThan(0.8);
  expect(middle.poised + wrong.poised + straight.poised).toBe(0);
  expect(right.lumps).toBeGreaterThan(middle.lumps * 1.7);
  expect(wrong.lumps).toBe(middle.lumps);
  expect(middle.lumps).toBeGreaterThan(20);
  expect(straight.lumps).toBe(0);
  // In a berm it is always the inside. This one tilts down to the left of a bike heading along z.
  const berm: Ground = { ...flat, normal: () => ({ x: Math.sin(0.5), y: Math.cos(0.5), z: 0 }) };
  expect(corner(1, 0.65, berm).poised).toBeGreaterThan(0.5);
  expect(corner(-1, 0.65, berm).poised).toBe(0);
});

test('on concrete only a skid leaves a line: hard braking, a burnout, a slide', () => {
  const on = (along: number, tread: number, across = 0) => skid(wheel(along, tread, { across, surface: 'concrete' }));
  for (const v of [3, 14, 25]) {
    expect(on(v, v)).toBe(0);
    expect(on(v, v * 1.12), 'full gas').toBe(0);
    expect(on(v, v * 0.94), 'gentle braking').toBe(0);
    expect(on(v, v, v * 0.15), 'cornering').toBe(0);
    expect(on(v, v * 0.8), 'hard braking').toBeGreaterThan(0.4);
    expect(on(v, 0), 'locked').toBeGreaterThan(0.8);
  }
  expect(on(0, 14), 'burnout').toBeGreaterThan(0.8);
  expect(on(14, 14, 10), 'sideways').toBeGreaterThan(0.8);
});
