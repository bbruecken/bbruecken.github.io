import '../src/ride/same-math.ts';
import { Quaternion, Vector3 } from 'three';
import { expect, test } from 'vitest';
import type { Ground, Solid, Surface } from '../src/contracts/bike.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { BikeModel } from '../src/render/bike.ts';
import { ChaseCamera } from '../src/render/chase.ts';
import { R } from '../src/render/rider-mesh.ts';
import { createRoost } from '../src/render/roost-layer.ts';
import { geometryOf } from '../src/ride/pose.ts';
import { flatGround, groundFromHeight } from '../src/sim/index.ts';
import { rotate } from '../src/sim/math.ts';
import { distanceTo } from '../src/sim/obstacles.ts';
import { bike, knockedDown, turnedInAir, type Bike } from './sim-rider.ts';

const ID = 'bike-gas-250', spec = BIKES.get(ID)!;
const flat = flatGround('hardpack');
const rider = (ground: Ground = flat) => bike(0.25, ground, ID);
const WAYS: [string, () => Bike][] = [
  ['low side', () => knockedDown(rider())],
  ['across', () => turnedInAir(rider(), { x: 6, z: 11 }, [0, 8, 0], 2, { steer: -1 })],
  ['looped out', () => turnedInAir(rider(), { x: 0, z: 9 }, [-13, 0, 0], 3, { leanForward: -1 })],
];

test.each(WAYS)('%s: no limb is wrung or spins, and nothing is out of place', (_name, ride) => {
  const b = ride();
  expect(b.sim.view.crashed).toBe(true);
  const m = new BikeModel(geometryOf(spec));
  const bones = m.mesh.skeleton.bones, q = new Quaternion(), before: Quaternion[] = [];
  /** Turn of a limb about its own length against what carries it, rad. */
  const twist = (from: number, to: number) => {
    q.copy(bones[from]!.quaternion).invert().multiply(bones[to]!.quaternion);
    const t = Math.abs(2 * Math.atan2(q.y, q.w));
    return Math.min(t, 2 * Math.PI - t);
  };
  let wrung = 0;
  /** Frames in which an arm jumps. One in a whole fall is known, see BACKLOG.md. */
  const jumps = new Set<number>();
  for (let i = 0; i < 4 * 60; i++) {
    const { position, orientation, fallen } = b.sim.view;
    m.root.position.set(position.x, position.y, position.z);
    m.root.quaternion.set(orientation.x, orientation.y, orientation.z, orientation.w);
    m.fall(fallen!, fallen!, 1);
    for (const side of [0, 1]) for (const [from, to] of [[R.chest, R.upperArm], [R.upperArm, R.foreArm], [R.hips, R.thigh], [R.thigh, R.shin]] as const)
      if (twist(from === R.chest || from === R.hips ? from : from + side, to + side) > 1.4) wrung++;
    for (let k = R.hips; k < R.count; k++) {
      const { x, y, z, w } = bones[k]!.quaternion;
      expect(Number.isFinite(x + y + z + w + bones[k]!.position.lengthSq())).toBe(true);
      const now = m.root.quaternion.clone().multiply(bones[k]!.quaternion);
      // Legs and body come to rest, and the rider comes to, without a twitch; only hands and feet go quickly to where they prop.
      if (fallen!.still > 0.05) {
        const turned = now.angleTo(before[k]!);
        if (k > R.head && turned > 0.3) jumps.add(i);
        expect(turned).toBeLessThan(k > R.head ? 0.65 : 0.08);
      }
      before[k] = now;
    }
    for (let k = 0; k < 4; k++) b.step({});
  }
  expect(jumps.size).toBeLessThan(2);
  // More than 80 degrees only while a leg is flung right round.
  expect(wrung / (4 * 60 * 8)).toBeLessThan(0.1);
  expect(b.sim.view.fallen!.still).toBeGreaterThan(0.2);
});

/** What a slide on this ground throws up: most pieces at once, marks laid, dirt on the back of the rider. */
function slide(surface: Surface) {
  const ground = groundFromHeight(() => 0, () => surface);
  const b = knockedDown(rider(ground)), roost = createRoost(), dust = roost.faller(), m = new BikeModel(geometryOf(spec));
  let most = 0;
  for (let i = 0; i < 90; i++) {
    const { position, orientation, fallen } = b.sim.view, down = rotate(orientation, { x: 0, y: -spec.comHeight, z: 0 });
    dust.step({ joints: fallen!.joints, origin: { x: position.x + down.x, y: position.y + down.y, z: position.z + down.z }, orientation }, ground, 1 / 60, 1, m.mud);
    roost.update({ spec, previous: { frontSpin: 0, rearSpin: 0 }, current: { frontSpin: 0, rearSpin: 0, origin: position }, sim: { view: b.sim.view } }, ground, 1 / 60);
    most = Math.max(most, roost.state.alive);
    for (let k = 0; k < 4; k++) b.step({});
  }
  return { most, legs: m.mud.amount('legs') };
}
test('sliding throws up dirt and leaves some on the rider, little on concrete', () => {
  for (const s of ['sand', 'loam', 'mud', 'grass', 'hardpack'] as const) {
    const { most, legs } = slide(s);
    expect(most, s).toBeGreaterThan(20);
    expect(most, s).toBeLessThan(500);
    expect(legs, s).toBeGreaterThan(0.08);
  }
  const hard = slide('concrete');
  expect(hard.most).toBeGreaterThan(20);
  expect(hard.legs).toBeLessThan(0.16);
});

test('nothing stands between the camera and a fallen rider for long', () => {
  const box = (o: Partial<Solid>): Solid => ({ kind: 'building', shape: 'box', x: 0, z: 0, heading: 0, radius: 1, half: 1, bottom: 0, top: 8, ...o });
  const places: Record<string, Solid[]> = {
    tree: [box({ kind: 'tree', shape: 'round', radius: 0.2, z: -2.5 })],
    'a lane between walls': [box({ x: 3, half: 20 }), box({ x: -3, half: 20 }), box({ kind: 'tree', shape: 'round', radius: 0.2, z: -3 })],
    'against a wall behind': [box({ z: -2, radius: 6 })],
    'under a roof': [box({ radius: 8, half: 8, bottom: 2.6, top: 3 })],
  };
  for (const [name, all] of Object.entries(places)) {
    const ground: Ground = { ...flat, solids: { all, near: () => all } }, camera = new ChaseCamera();
    const rider = { x: 0, y: 0.2, z: 0 }, s = { position: rider, velocity: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: 1 }, settled: true };
    camera.update(s, ground, 1 / 60, true);
    let last = { ...camera.eye };
    for (let i = 0; i < 120; i++) {
      camera.update({ ...s, settled: false, bike: { x: 1.5, y: 0.3, z: 2 } }, ground, 1 / 60);
      expect(new Vector3().copy(last).distanceTo(new Vector3().copy(camera.eye)), name).toBeLessThan(0.6);
      last = { ...camera.eye };
    }
    for (let t = 0.1; t <= 1; t += 0.02) {
      const at = (k: 'x' | 'y' | 'z') => rider[k] + (k === 'y' ? 0.3 * (1 - t) : 0) + (camera.eye[k] - rider[k]) * t;
      for (const o of all) expect(distanceTo(o, at('x'), at('y'), at('z')), `${name} ${t.toFixed(2)}`).toBeGreaterThan(0);
    }
    expect(Math.hypot(camera.eye.x, camera.eye.y, camera.eye.z), name).toBeGreaterThan(1);
  }
});
