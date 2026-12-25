import { Matrix4, Quaternion, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { flatGround } from '../src/sim/index.ts';
import { LooseShade, SHADES } from '../src/render/loose-shade.ts';

const ground = flatGround('loam'), flat = new Quaternion();
const sizeOf = (s: LooseShade) => { const m = new Matrix4(); s.mesh.getMatrixAt(0, m); return new Vector3().setFromMatrixScale(m); };

it('draws nothing until something is loose, and nothing again once it is gone', () => {
  const s = new LooseShade(), thing = {};
  expect(s.mesh.visible).toBe(false);
  s.put(thing, new Vector3(0, 0.3, 0), flat, new Vector3(0.3, 0.3, 0.3), ground);
  expect([s.mesh.visible, s.lying]).toEqual([true, 1]);
  // Flying high it throws none.
  s.put(thing, new Vector3(0, 2, 0), flat, new Vector3(0.3, 0.3, 0.3), ground);
  expect([s.mesh.visible, s.lying]).toEqual([false, 0]);
});

it('takes the outline of a thing as it lies', () => {
  const s = new LooseShade(), post = new Vector3(0.05, 0.65, 0.05);
  s.put({}, new Vector3(0, 0.05, 0), new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2), post, ground);
  const size = sizeOf(s);
  expect(size.z).toBeCloseTo(0.65 + 0.13, 3);
  expect(size.x).toBeCloseTo(0.05 + 0.13, 3);
});

it('copes with more things than it has room for', () => {
  const s = new LooseShade(), things = Array.from({ length: SHADES + 20 }, () => ({}));
  for (const t of things) s.put(t, new Vector3(0, 0.1, 0), flat, new Vector3(0.1, 0.1, 0.1), ground);
  expect(s.lying).toBe(SHADES);
  for (const t of things) s.remove(t);
  expect([s.lying, s.mesh.count]).toEqual([0, 0]);
});
