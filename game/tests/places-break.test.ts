/** What a map's own models do when ridden into: the drawn one goes with the solid one. */
import '../src/ride/same-math.ts';
import { InstancedMesh, Matrix4, Vector3, type Object3D } from 'three';
import { expect, test } from 'vitest';
import type { MapDef, Prop } from '../src/contracts/map.ts';
import { getMap, MAPS } from '../src/maps/index.ts';
import { LooseShade } from '../src/render/loose-shade.ts';
import { createPlace } from '../src/render/places.ts';
import { createShared } from '../src/render/shade.ts';
import { StandIns } from '../src/render/stand-ins.ts';
import { LOOKS } from '../src/render/theme.ts';
import { createWreckage } from '../src/render/wreckage.ts';
import { BREAKS, World } from '../src/sim/breaks.ts';

const breakable = (p: Prop) => p.kind === 'made' && !!p.parts?.some((q) => BREAKS[q.kind]);

/** The map with only one of each such model, and everything that draws them. */
function stage(map: MapDef) {
  const standIns = new StandIns(), shared = createShared();
  const place = createPlace(map, LOOKS[map.theme], shared, map.ground.height, true, standIns);
  const wreckage = createWreckage(map, LOOKS[map.theme], shared, standIns, new LooseShade());
  return { standIns, place, wreckage };
}
/** Whether some picture of it stands exactly at `home`. */
const standsAt = (meshes: readonly Object3D[], home: Matrix4): boolean => {
  const m = new Matrix4();
  return meshes.some((o) => o instanceof InstancedMesh && Array.from({ length: o.count }, (_, i) => i).some((i) => {
    o.getMatrixAt(i, m);
    return m.elements.every((e, k) => Math.abs(e - home.elements[k]!) < 1e-3);
  }));
};

for (const { id } of MAPS) {
  const map = getMap(id), props = map.props.filter(breakable);
  const kinds = [...new Map(props.map((p) => [`${p.make} ${p.variant ?? 0}`, p])).entries()];
  for (const [name, prop] of kinds) {
    test(`${id}: ${name} goes down when it breaks, lies on the ground, and is back after a restart`, () => {
      const { standIns, place, wreckage } = stage(map);
      const n = map.props.indexOf(prop), home = standIns.home(prop)!;
      expect(home).toBeDefined();
      expect(standsAt(place.meshes, home)).toBe(true);
      const world = new World(map.ground);
      world.set({ n, stage: 2, dir: 40, hard: 48, at: 0 });
      wreckage.update(world, 1);
      for (let i = 0; i < 240 * 4; i++) world.tick++;
      wreckage.update(world, 1);
      expect(standsAt(place.meshes, home)).toBe(false);
      // Whatever is still drawn of it has gone over, and its middle is near the ground.
      const m = new Matrix4(), up = new Vector3(), size = standIns.sizes.get(prop)!;
      for (const o of place.meshes) {
        if (!(o instanceof InstancedMesh)) continue;
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m);
          if (Math.hypot(m.elements[12]! - prop.x, m.elements[14]! - prop.z) > 9 || o.geometry.boundingBox !== size || m.elements[5] === 1) continue;
          up.setFromMatrixColumn(m, 1).normalize();
          const middle = new Vector3(0, size.max.y / 2, 0).applyMatrix4(m), low = map.ground.height(middle.x, middle.z);
          if (Math.abs(up.y) < 0.9) expect(middle.y - low).toBeLessThan(1.6);
        }
      }
      world.restore();
      wreckage.update(world, 1);
      expect(standsAt(place.meshes, home)).toBe(true);
      wreckage.dispose();
      place.dispose();
    });
  }
}

test('the big maps, Missouri and Razorback have such models at all', () => {
  expect(MAPS.filter(({ id }) => getMap(id).props.some(breakable)).length).toBe(7);
});
