/** Water: how deep it is drawn, what wheels throw up in it, and the rings behind them. Looks only. */
import { Points } from 'three';
import { expect, test } from 'vitest';
import type { Ground } from '../src/contracts/bike.ts';
import { getMap } from '../src/maps/index.ts';
import { waterOf } from '../src/render/rinse.ts';
import { createSplash, type WheelInput } from '../src/render/roost.ts';
import { createRoost, type SprayBody } from '../src/render/roost-layer.ts';
import { createShared } from '../src/render/shade.ts';
import { LOOKS, tonesOf } from '../src/render/theme.ts';
import { bedOf, RINGS, waterSheet, wakeOf, WATERS, waveTexture } from '../src/render/water.ts';
import { BIKES } from '../src/garage/bikes.ts';

const spec = [...BIKES.values()][0]!;
const flat: Ground = { height: () => 0, normal: () => ({ x: 0, y: 1, z: 0 }), surface: () => 'loam' };
const wheel = (along: number, omega = along / 0.33): WheelInput => ({ omega, radius: 0.33, along, across: 0, load: 1, grounded: true, surface: 'mud' });

test('waves repeat without a seam', () => {
  const { data, width: n } = waveTexture().image as { data: Uint8Array; width: number };
  const step = (x0: number, x1: number) => {
    let most = 0;
    for (let y = 0; y < n; y++) most = Math.max(most, Math.abs(data[(y * n + x0) * 4 + 2]! - data[(y * n + x1) * 4 + 2]!));
    return most;
  };
  let inside = 0;
  for (let x = 1; x < n; x++) inside = Math.max(inside, step(x - 1, x));
  expect(step(n - 1, 0)).toBeLessThanOrEqual(inside);
});

test('the picture of the bed is small, and knows wet from dry', () => {
  const bed = bedOf(1, (x) => x, -10, 0, 10, 400);
  const { data, width, height } = bed.image as unknown as { data: Uint16Array; width: number; height: number };
  expect(Math.max(width, height)).toBeLessThanOrEqual(224);
  // Half floats keep their sign in the highest bit.
  expect(data[0]! >> 15).toBe(0);
  expect(data[width - 1]! >> 15).toBe(1);
});

test('a faster wheel and deeper water splash more, a wheel at rest or dry not at all', () => {
  const splash = createSplash(false), much = (w: WheelInput, deep: number) => splash(w, deep).strength;
  expect(much(wheel(12), 0.3)).toBeGreaterThan(much(wheel(4), 0.3));
  expect(much(wheel(12), 0.3)).toBeGreaterThan(much(wheel(12), 0.06));
  expect(much(wheel(0), 0.3)).toBe(0);
  expect(much(wheel(12), 0)).toBe(0);
  // Spun on the spot, only the driven wheel throws it.
  expect(much(wheel(0, 40), 0.3)).toBeGreaterThan(0.4);
  expect(createSplash(true)(wheel(0, 40), 0.3).strength).toBe(0);
});

/** Rides straight on at 14 m/s for a second. */
function through(level: number | null) {
  const shared = createShared(), roost = createRoost(tonesOf(LOOKS.training), shared), one = roost.join();
  roost.water = () => level;
  const body: SprayBody = {
    spec, origin: { x: 0, y: 0, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 }, velocity: { x: 0, y: 0, z: 14 }, steer: 0,
    omega: [14 / spec.front.wheel.radius, 14 / spec.rear.wheel.radius], load: [1, 1], grounded: [true, true], crashed: false,
  };
  for (let i = 0; i < 60; i++) {
    shared.uTime.value += 1 / 60;
    body.origin.z += 14 / 60;
    one.step(body, flat, 1 / 60);
    roost.drift(1 / 60);
  }
  const points = roost.group.children.find((c) => c instanceof Points) as Points, tint = points.geometry.getAttribute('tint');
  const look = points.geometry.getAttribute('look');
  let blue = 0, brown = 0;
  for (let i = 0; i < tint.count; i++) {
    if (look.getY(i) <= 0) continue;
    if (tint.getZ(i) >= tint.getX(i) * 0.98) blue++;
    else brown++;
  }
  return { roost, shared, alive: roost.state.alive, blue, brown, rings: wakeOf(shared) };
}

test('through water it is water that flies, with rings behind; on dry ground neither', () => {
  const wet = through(0.3), dry = through(null);
  expect(wet.blue).toBeGreaterThan(80);
  expect(wet.brown).toBe(0);
  expect(wet.alive).toBeLessThan(700);
  expect(wet.rings.to.filter((r) => r.w > 0).length).toBeGreaterThan(4);
  expect(dry.blue).toBe(0);
  expect(dry.rings.count.value).toBe(0);
  // On a bridge the water is far below.
  expect(through(-2).blue).toBe(0);
  wet.roost.clear();
  expect(wet.rings.count.value).toBe(0);
});

test('rings run out, and there are never more than the water looks at', () => {
  const shared = createShared(), wake = wakeOf(shared);
  const [one, two] = [wake.trail(), wake.trail()];
  for (let i = 0; i < RINGS * 3; i++) {
    shared.uTime.value += 0.02;
    one.run(i * 2, 0, 1);
    two.run(i * 2, 50, 1);
  }
  // No stretch leads from one rider to the other.
  wake.to.forEach((q, i) => expect(q.y).toBe(wake.from[i]!.y));
  expect(wake.to.length).toBe(RINGS);
  expect(wake.count.value).toBe(RINGS);
  wake.tend();
  expect(wake.count.value).toBe(RINGS);
  shared.uTime.value += 5;
  wake.tend();
  expect(wake.count.value).toBe(0);
});

test('a sheet of water is two triangles at its level, and a sea goes on past the map', () => {
  const map = getMap('palm-island'), look = LOOKS[map.theme] ?? LOOKS.training;
  for (const w of map.waters!) {
    const sea = w.kind === 'sea', s = waterSheet(w, WATERS[w.kind as 'sea'], look, createShared(), () => 0, sea ? 1400 : 0);
    const at = s.mesh.geometry.getAttribute('position');
    expect(s.mesh.geometry.index!.count).toBe(6);
    expect(at.getY(0)).toBeCloseTo(w.level);
    expect(at.getX(0)).toBeCloseTo(w.x0 - (sea ? 1400 : 0));
    s.dispose();
  }
  expect(waterOf(map)(map.waters![1]!.x0 + 1, map.waters![1]!.z0 + 1)).toBe(1.4);
});

test('coming down in water throws up a crown of it, and no dirt', () => {
  const land = (level: number | null) => {
    const roost = createRoost(tonesOf(LOOKS.training)), one = roost.join();
    roost.water = () => level;
    const body: SprayBody = {
      spec, origin: { x: 0, y: 0, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 }, velocity: { x: 0, y: -7, z: 0 }, steer: 0,
      omega: [0, 0], load: [1, 1], grounded: [false, false], crashed: false,
    };
    body.origin.y = 2;
    for (let i = 0; i < 30; i++) one.step(body, flat, 1 / 60);
    body.origin.y = 0;
    body.grounded = [true, true];
    one.step(body, flat, 1 / 60);
    roost.drift(1 / 60);
    const points = roost.group.children.find((c) => c instanceof Points) as Points, tint = points.geometry.getAttribute('tint');
    let blue = 0;
    for (let i = 0; i < tint.count; i++) if (tint.getX(i) > 0 && tint.getZ(i) > tint.getX(i)) blue++;
    return { blue, alive: roost.state.alive };
  };
  const wet = land(0.3), dry = land(null);
  expect(wet.blue).toBeGreaterThan(30);
  expect(wet.blue).toBe(wet.alive);
  expect(dry.blue).toBe(0);
  expect(dry.alive).toBeGreaterThan(10);
});
