/** The baby on the back: on the seat, round with a tail whip, and safely up in the air when the bike goes down. */
import { Quaternion, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { Passenger } from '../src/family/passenger.ts';
import { BikeModel, DEFAULT_LIVERY } from '../src/render/bike.ts';

test('it sits on the back of the seat, and only with those who have it', () => {
  const m = new BikeModel(), inner = m.root.children[0]!.children[0]!, before = inner.children.length;
  m.setLivery({ ...DEFAULT_LIVERY, style: { passenger: true } });
  expect(inner.children.length).toBe(before + 1);
  const at = inner.children.at(-1)!.position;
  expect(at.z).toBeLessThan(-0.45);
  expect(at.y).toBeGreaterThan(0.9);
  m.setLivery(DEFAULT_LIVERY);
  expect(inner.children.length).toBe(before);
});

test('in a fall it goes up under its parachute whichever way the bike lies, upright, and never near the ground', () => {
  for (const [x, y, z, w] of [[0, 0, 0, 1], [0, 0, 0.7071, 0.7071], [1, 0, 0, 0]] as const) {
    const p = new Passenger(), root = { position: new Vector3(5, 0.4, 2), quaternion: new Quaternion(x, y, z, w).normalize() };
    let last = -1;
    for (let t = 0; t < 8; t += 1 / 60) {
      p.float(t, root, 1 / 60);
      const high = p.group.position.clone().applyQuaternion(root.quaternion).y;
      if (t > 0.7) expect(high).toBeGreaterThan(1.1);
      if (t > 0.8) expect(high).toBeLessThanOrEqual(last + 1e-6);
      last = high;
    }
    const up = new Vector3(0, 1, 0).applyQuaternion(p.group.quaternion).applyQuaternion(root.quaternion);
    expect(up.y).toBeCloseTo(1, 5);
    p.dispose();
  }
});
