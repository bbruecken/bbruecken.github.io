/** A stand with people in it: each with shoulders, arms and a head, some on their feet, and never quite still. */
import { BufferAttribute, BufferGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import { Kit, type P3 } from './kit.ts';
import { seeded } from './rand.ts';

const SHIRTS = [0xb8452f, 0x2f5a96, 0xdcd8ce, 0xd2cfc6, 0x25282e, 0x2b2f38, 0xc79a34, 0x3c7450, 0x7f8894, 0x8f3a52, 0x5a6470, 0x9aa7b4] as const;
const SKIN = [0xc79270, 0xdcae8c, 0x74492f, 0xa8704c] as const;
const HAIR = [0x1c1613, 0x3a281c, 0x6b4a2c, 0xa8865a] as const;
const TROUSERS = [0x2b3340, 0x23262b, 0x4a4438, 0x39465a] as const;

/** Rings joined into one smooth skin; each is [height, half width, half depth, forward]. */
function skin(rows: readonly (readonly [number, number, number, number])[], sides: number): BufferGeometry {
  const at: number[] = [], index: number[] = [];
  rows.forEach(([y, w, d, z], j) => {
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      at.push(Math.sin(a) * w, y, Math.cos(a) * d + z);
      if (j > 0) {
        const p = (j - 1) * sides + i, q = (j - 1) * sides + ((i + 1) % sides);
        index.push(p, q, p + sides, q, q + sides, p + sides);
      }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Marks everything in `g` as belonging to one person: when they move, and how much. */
function alive(g: BufferGeometry, phase: number, much: number): BufferGeometry {
  const n = g.getAttribute('position').count;
  g.setAttribute('uv', new BufferAttribute(Float32Array.from({ length: n * 2 }, (_, i) => (i % 2 ? much : phase)), 2));
  return g;
}

function person(next: () => number, standing: boolean): Kit {
  const k = new Kit();
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)]!;
  const shirt = pick(SHIRTS), flesh = pick(SKIN), legs = pick(TROUSERS), hip = standing ? 0.86 : 0.12;
  if (standing) for (const s of [-1, 1]) k.color(legs).bar([s * 0.09, 0, 0], [s * 0.08, hip, 0], 0.07, 0.085, 5, true);
  else for (const s of [-1, 1]) k.color(legs).bar([s * 0.1, hip, 0], [s * 0.12, hip - 0.02, 0.4], 0.09, 0.07, 5).bar([s * 0.12, hip, 0.4], [s * 0.12, -0.32, 0.36], 0.065, 0.05, 4, true);
  k.color(shirt).add(skin([[hip - 0.06, 0.15, 0.11, 0], [hip + 0.1, 0.165, 0.12, 0.01], [hip + 0.34, 0.19, 0.115, 0], [hip + 0.46, 0.185, 0.09, -0.01], [hip + 0.53, 0.07, 0.06, 0]], 8));
  // Arms: in the lap, folded, or up in the air.
  const top = hip + 0.45, cheers = next() < (standing ? 0.4 : 0.1);
  for (const s of [-1, 1]) {
    const elbow: P3 = cheers ? [s * 0.33, top + 0.16, 0.05] : [s * 0.25, hip + 0.2, 0.06];
    const hand: P3 = cheers ? [s * 0.27, top + 0.44, 0.08] : [s * 0.08, hip + 0.16, 0.25];
    k.color(shirt).bar([s * 0.18, top, 0], elbow, 0.055, 0.045, 5, true);
    k.color(flesh).bar(elbow, hand, 0.04, 0.035, 5);
  }
  const y = hip + 0.53;
  k.color(flesh).add(skin([[y - 0.03, 0.045, 0.045, 0], [y + 0.03, 0.055, 0.065, 0.01], [y + 0.1, 0.085, 0.1, 0.005], [y + 0.17, 0.088, 0.1, 0]], 7));
  const cap = next() < 0.45, hair = cap ? pick(SHIRTS) : pick(HAIR);
  k.color(hair).add(skin([[y + 0.13, 0.093, 0.108, -0.01], [y + 0.2, 0.088, 0.1, -0.008], [y + 0.25, 0.05, 0.055, -0.005], [y + 0.262, 0.004, 0.004, 0]], 7));
  if (cap) k.box([0.13, 0.012, 0.1], [0, y + 0.17, 0.12], [0.15, 0, 0]);
  return k;
}

/** Raked seats, a dozen metres wide, facing +Z. `roof` is the colour of the cover. */
export function stand(roof: number): BufferGeometry {
  const k = new Kit(), people = new Kit(), next = seeded(12);
  const rows = 8, wide = 12, up = new Vector3(0, 1, 0);
  for (let r = 0; r < rows; r++) {
    const y = 0.5 + r * 0.42, z = 2.6 - r * 0.72;
    k.color(0x7c8289).box([wide, 0.07, 0.72], [0, y, z]).color(0x454b52).box([wide, 0.36, 0.03], [0, y - 0.2, z + 0.35]);
    // The bench itself, behind their knees.
    k.color(0x3f5f8c).box([wide, 0.05, 0.3], [0, y + 0.3, z - 0.12]);
    for (let i = 0; i < 20; i++) {
      if (next() < 0.16) continue;
      const x = -wide / 2 + 0.35 + i * 0.595 + (next() - 0.5) * 0.14, standing = next() < 0.3;
      const size = 0.92 + 0.14 * next();
      const m = new Matrix4().compose(
        new Vector3(x, y + (standing ? 0.03 : 0.34), z + (standing ? 0.12 : -0.1)),
        new Quaternion().setFromAxisAngle(up, (next() - 0.5) * 0.8), new Vector3(size, size, size));
      people.add(alive(person(next, standing).build(), next() * 6.28, standing ? 1 : 0.35), m);
    }
  }
  k.color(0x6b727a);
  for (let i = 0; i <= 6; i++) {
    const x = -wide / 2 + i * 2;
    k.bar([x, 0, -3], [x, 6, -3], 0.05, 0.05, 6, true).bar([x, 0, 2.8], [x, 1.5, 2.95], 0.03, 0.03, 5, true);
    // Trusses under the roof.
    k.bar([x, 5.6, -2.9], [x, 5.95, 1.6], 0.03, 0.03, 4, true).bar([x, 4.6, -3], [x, 5.95, -0.6], 0.03, 0.03, 4, true);
  }
  k.bar([-wide / 2, 1.5, 2.95], [wide / 2, 1.5, 2.95], 0.03, 0.03, 5, true).bar([-wide / 2, 1, 2.95], [wide / 2, 1, 2.95], 0.02, 0.02, 5, true);
  k.color(roof, 0.9).box([wide + 0.6, 0.1, 5.2], [0, 6.15, -0.9], [0.1, 0, 0]).color(0xe4e2da).box([wide + 0.62, 0.22, 0.06], [0, 5.92, 1.68]);
  // What is no person stays put.
  return new Kit().add(alive(k.build(), 0, 0)).add(people.build()).build();
}

/** Vertex code for a material that draws them: `uv` holds when and how much. */
export const SWAY = `
  float much = uv.y;
  float hop = much * max( 0.0, sin( uTime * ( 4.0 + 2.5 * fract( uv.x * 3.7 ) ) + uv.x * 5.0 ) ) * step( 0.55, fract( uv.x * 7.3 ) + 0.25 * sin( uTime * 0.23 + uv.x ) );
  transformed.y += 0.07 * hop;
  transformed.x += much * 0.03 * sin( uTime * 1.1 + uv.x * 9.0 );
`;
