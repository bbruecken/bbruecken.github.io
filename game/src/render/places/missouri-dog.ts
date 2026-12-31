/** The giant golden dog of Missouri: it watches who rides by, gathers itself and throws itself after its tongue. */
import { Group, Mesh } from 'three';
import { Kit } from '../kit.ts';
import type { DogPaint, DogView } from '../places.ts';
import { puppyBody, puppyHead } from './missouri-puppy.ts';

export function createDog(paint: DogPaint): DogView {
  const group = new Group(), material = paint();
  const part = (build: (k: Kit) => void) => {
    const k = new Kit();
    build(k);
    return new Mesh(k.build(), material);
  };
  const body = part(puppyBody), head = part(puppyHead), neck = new Group();
  neck.position.set(0, 0, 9);
  head.position.z = -9;
  neck.add(head);
  group.add(body, neck);
  return {
    group,
    update(p) {
      neck.rotation.y = p.turn;
      neck.position.set(0, -1.5 * p.crouch - 4 * p.lunge, 9);
      head.position.z = -9 - 2.5 * p.crouch + 5 * p.lunge;
      body.position.set(0, -p.crouch - p.lunge, 1.5 * p.lunge - p.crouch);
    },
    dispose() {
      for (const m of [body, head]) m.geometry.dispose();
      material.dispose();
    },
  };
}
