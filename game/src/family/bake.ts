/** Light painted into the colors: the room must look the same whatever the sun outside does, and a lamp more would have every shader of the map built anew. */
import type { BufferGeometry } from 'three';

/** Brightest from above and from the window (+Z), softly lit from everywhere. */
export function bake(g: BufferGeometry): BufferGeometry {
  const n = g.getAttribute('normal'), c = g.getAttribute('color');
  if (!n || !c) return g;
  for (let i = 0; i < c.count; i++) {
    const y = n.getY(i), z = n.getZ(i), x = n.getX(i);
    const light = 0.66 + 0.24 * Math.max(0, y) + 0.12 * Math.max(0, -y) + 0.12 * z + 0.05 * x;
    c.setXYZ(i, c.getX(i) * light, c.getY(i) * light, c.getZ(i) * light);
  }
  c.needsUpdate = true;
  return g;
}
