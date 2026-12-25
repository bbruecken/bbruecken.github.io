/** A broken shop window: the dark hole with what is left of the pane round it, and the pieces that fall out. */
import { BufferAttribute, BufferGeometry, Color } from 'three';
import { seeded } from './rand.ts';

export const GLASS = 0xa9c4c6;

/** One wide and one high, its foot at the origin, looking along +Z. */
export function holeShape(): BufferGeometry {
  const position: number[] = [], colour: number[] = [], next = seeded(12), c = new Color();
  const tri = (corners: readonly (readonly [number, number])[], z: number, hex: number, lights: readonly number[]) => {
    corners.forEach(([x, y], i) => {
      position.push(x, y, z);
      c.setHex(hex).multiplyScalar(lights[i]!);
      colour.push(c.r, c.g, c.b);
    });
  };
  // A dim room: some light still falls on its floor.
  const rows = [[0, 3.4], [0.2, 2.2], [0.24, 1.2], [0.6, 0.7], [1, 0.45]] as const;
  for (let i = 0; i + 1 < rows.length; i++) {
    const [y0, a] = rows[i]!, [y1, b] = rows[i + 1]!;
    tri([[-0.5, y0], [0.5, y0], [0.5, y1]], 0, 0x2a2622, [a, a, b]);
    tri([[-0.5, y0], [0.5, y1], [-0.5, y1]], 0, 0x2a2622, [a, b, b]);
  }
  // The post in the middle holds.
  tri([[-0.008, 0], [0.008, 0], [0.008, 1]], 0.012, 0x30353a, [1, 1, 1]);
  tri([[-0.008, 0], [0.008, 1], [-0.008, 1]], 0.012, 0x30353a, [1, 1, 1]);
  /** Teeth along an edge of a half: from `a` to `b`, pointing `in_`. */
  const teeth = (a: readonly [number, number], b: readonly [number, number], in_: readonly [number, number], long: number, gaps: number) => {
    let t = 0;
    while (t < 1) {
      const w = (0.03 + 0.24 * next() ** 2) / Math.max(Math.abs(a[0] - b[0]) * 2, 0.6), to = Math.min(1, t + w);
      if (next() > gaps) {
        const at = (k: number): [number, number] => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
        const p = at(t), q = at(to), m = at(t + (to - t) * next()), far = long * (0.12 + 0.88 * next() ** 2.4), l = 0.34 + 0.4 * next(), lean = (next() - 0.5) * 0.09;
        const tip: [number, number] = [m[0] + in_[0] * far + Math.abs(in_[1]) * lean, m[1] + in_[1] * far + Math.abs(in_[0]) * lean];
        // The right way round for either side of the frame.
        const turned = (q[0] - p[0]) * (tip[1] - p[1]) - (q[1] - p[1]) * (tip[0] - p[0]) > 0;
        tri(turned ? [p, q, tip] : [q, p, tip], 0.008, GLASS, [l * 0.7, l * 0.7, l * 1.25]);
      }
      t = to;
    }
  };
  for (const s of [-1, 1] as const) {
    const [near, far] = [s * 0.008, s * 0.5];
    teeth([near, 0], [far, 0], [0, 1], 0.24, 0.2);
    teeth([near, 1], [far, 1], [0, -1], 0.34, 0.45);
    teeth([far, 0], [far, 1], [-s, 0], 0.11, 0.35);
    teeth([near, 0], [near, 1], [s, 0], 0.05, 0.6);
  }
  return finish(position, colour);
}

/** A thin three-cornered splinter about one across, seen from both sides. */
export function splinterShape(): BufferGeometry {
  const a = [-0.5, 0, -0.35], b = [0.5, 0, -0.1], c = [-0.1, 0, 0.5];
  return finish([...a, ...c, ...b, ...a, ...b, ...c], Array.from({ length: 18 }, () => 1));
}

function finish(position: number[], colour: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(colour), 3));
  g.computeVertexNormals();
  return g;
}
