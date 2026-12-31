/** The real training wheels: on the ground at any lean, folded in the air, and only in Training. */
import { expect, test } from 'vitest';
import { Vector3 } from 'three';
import { BikeModel, DEFAULT_LIVERY } from '../src/render/bike.ts';
import { Stabilizers } from '../src/render/stabilizers.ts';
import { loadStabilizers, saveStabilizers } from '../src/ride/settings.ts';
import { packParts, unpackParts } from '../src/ride/visible.ts';

const still = { frontTravel: 0, rearTravel: 0, frontSpin: 0, rearSpin: 0, steer: 0, rider: 'seated' as const, leanSide: 0, leanForward: 0, leanUp: 0 };
const wheels = (m: BikeModel) => {
  const out: Vector3[] = [];
  m.root.updateMatrixWorld(true);
  m.root.traverse((o) => {
    if (o.position.x === 0.36) out.push(new Vector3().setFromMatrixPosition(o.matrixWorld));
  });
  return out;
};
const dressed = () => {
  const m = new BikeModel();
  m.setLivery({ ...DEFAULT_LIVERY, style: { stabilizers: true } });
  return m;
};

test('they touch the ground on both sides however far the bike leans, as far as the arms go', () => {
  for (const deg of [0, 10, 25, -25, 45]) {
    const m = dressed(), a = (-deg * Math.PI) / 180, o = { x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) };
    m.root.quaternion.set(o.x, o.y, o.z, o.w);
    for (let i = 0; i < 60; i++) {
      m.carry(o, { x: 0, y: 0, z: 9 }, true, 0, 0, 1 / 60);
      m.animate(still, 1 / 60);
    }
    const [left, right] = wheels(m);
    // The side it leans to, or both when upright; the other hangs as low as it can.
    const low = deg > 0 ? [left!] : deg < 0 ? [right!] : [left!, right!];
    for (const w of low) expect(w.y, `${deg}`).toBeCloseTo(0.15, 1);
    for (const w of [left!, right!]) expect(w.y, `${deg}`).toBeGreaterThan(0.1);
  }
});

test('in the air they fold up, and nobody has them who did not ask', () => {
  expect(Stabilizers.angle(1, 0, 0.33, false)).toBeGreaterThan(1);
  const m = dressed();
  expect(wheels(m)).toHaveLength(2);
  m.setLivery(DEFAULT_LIVERY);
  expect(wheels(m)).toHaveLength(0);
});

test('the others are told, and the choice is kept', () => {
  expect(unpackParts(packParts({ stabilizers: true }))).toEqual({ stabilizers: true });
  expect(unpackParts(packParts({ stabilizers: true, damper: true, rotors: 'wave' }))).toEqual({ stabilizers: true, damper: true, rotors: 'wave' });
  const kept = new Map<string, string>(), store = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  expect(loadStabilizers(store)).toBe(true);
  saveStabilizers(false, store);
  expect(loadStabilizers(store)).toBe(false);
});
