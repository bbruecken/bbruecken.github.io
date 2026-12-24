/** Trees and bushes: a trunk, and cards of leaves lit as if they were a solid crown. */
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import type { Theme } from '../contracts/map.ts';
import { Kit, type P3 } from './kit.ts';
import { seeded } from './rand.ts';



const NEEDLES = [0.005, 0, 0.495, 1] as const;
const LEAVES = [0.505, 0.01, 0.995, 0.99] as const;

/** Bends every normal outwards from a centre, so light falls on the crown as a whole. */
function rounded(g: BufferGeometry, centre: P3, up: number): BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal') as BufferAttribute;
  const a = new Vector3();
  for (let i = 0; i < p.count; i++) {
    a.set(p.getX(i) - centre[0], p.getY(i) - centre[1], p.getZ(i) - centre[2]).normalize();
    a.y += up;
    a.normalize();
    n.setXYZ(i, a.x, a.y, a.z);
  }
  return g;
}

/** Wood shares the leaves' picture, so a tree is one draw: it takes the solid middle of the spray. */
function asBark(wood: Kit): BufferGeometry {
  const g = wood.build();
  const uv = g.getAttribute('uv') as BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.75 + (uv.getX(i) - 0.5) * 0.06, 0.5 + (uv.getY(i) - 0.5) * 0.2);
  return g;
}
/** Trees are tinted green as a whole; this comes out brown under that. */
const BARK = 0xc8706c;

/** Skirts of hanging needles, narrower towards the top. */
function conifer(seed: number, height: number, width: number, tiers: number, bare: number, rich: boolean): BufferGeometry {
  const next = seeded(seed);
  const wood = new Kit().color(BARK, 0.8).bar([0, -0.3, 0], [0, height * 0.9, 0], height * 0.022 + 0.05, 0.02, rich ? 7 : 4, true);
  const sides = rich ? 9 : 5;
  const at: number[] = [], uv: number[] = [], col: number[] = [], index: number[] = [];
  for (let t = 0; t < tiers; t++) {
    const k = t / (tiers - 1);
    const y = bare + (height - bare) * k * 0.94;
    const r = width * (1 - k) ** 0.85 * (0.88 + 0.24 * next()) + 0.12;
    const tall = ((height - bare) / tiers) * 2.05;
    const turn = next() * 7, reps = Math.max(1, Math.round(r * 1.1));
    const n = at.length / 3;
    for (let i = 0; i <= sides; i++) {
      const a = turn + (i / sides) * Math.PI * 2;
      const wob = i % sides === 0 ? 1 : 0.85 + 0.3 * next();
      const dx = Math.cos(a), dz = Math.sin(a);
      at.push(dx * r * 0.08, y + tall * 0.8, dz * r * 0.08, dx * r * wob, y - tall * 0.2, dz * r * wob);
      const u = NEEDLES[0] + (NEEDLES[2] - NEEDLES[0]) * (((i * reps) / sides) % 1.0001);
      uv.push(u, 1, u, 0);
      const light = 0.62 + 0.38 * k;
      col.push(...[0.34, 0.34, 0.34].map((c) => c * light), light, light, light);
      if (i < sides) index.push(n + i * 2, n + i * 2 + 2, n + i * 2 + 1, n + i * 2 + 1, n + i * 2 + 2, n + i * 2 + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(at.length), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(index);
  return new Kit().add(rounded(g, [0, height * 0.25, 0], 0.35)).add(asBark(wood)).build();
}

/** Clumps of leaves scattered through a few round lobes. */
function broadleaf(seed: number, height: number, crown: number, cards: number, trunk: boolean, flat = 1): BufferGeometry {
  const next = seeded(seed);
  const wood = new Kit().color(BARK, 0.95);
  const base = trunk ? height * 0.42 : 0;
  if (trunk) {
    const lean: P3 = [(next() - 0.5) * 0.5, base * 1.25, (next() - 0.5) * 0.5];
    wood.bar([0, -0.3, 0], lean, height * 0.03 + 0.04, height * 0.02, 7, true);
    for (let i = 0; i < 4; i++) {
      const a = i * 1.6 + next();
      wood.bar([lean[0] * 0.9, base * 1.1, lean[2] * 0.9],
        [Math.cos(a) * crown * 0.55, base + crown * (0.7 + 0.5 * next()), Math.sin(a) * crown * 0.55], height * 0.014, 0.02, 5, true);
    }
  }
  const middle = trunk ? height - crown * flat : crown * 0.42;
  const kit = new Kit();
  const size = crown * (cards < 12 ? 1.5 : 1.02);
  for (let i = 0; i < cards; i++) {
    // Even spread over a ball, pulled about a little.
    const y = 1 - (2 * (i + 0.5)) / cards, a = i * 2.4 + next() * 0.5;
    const r = Math.sqrt(1 - y * y) * (0.62 + 0.3 * next());
    const at = new Vector3(Math.cos(a) * r * crown, middle + y * crown * 0.72 * flat, Math.sin(a) * r * crown);
    if (!trunk && at.y < 0.12) at.y = 0.12 + next() * 0.2;
    const out = new Vector3(Math.cos(a) * r, y * 0.9 + 0.25, Math.sin(a) * r).add(new Vector3(next() - 0.5, next() - 0.5, next() - 0.5)).normalize();
    const u = new Vector3(-out.z, 0, out.x).normalize().applyAxisAngle(out, next() * 6).multiplyScalar(size * 0.5 * (0.8 + 0.4 * next()));
    const w = out.clone().cross(u);
    const p = (s: number, t: number): P3 => [at.x + u.x * s + w.x * t, at.y + u.y * s + w.y * t, at.z + u.z * s + w.z * t];
    kit.color(0xffffff, 0.5 + 0.5 * Math.min(1, Math.max(0, (y + 1) / 1.5)));
    kit.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), LEAVES);
  }
  const whole = new Kit().add(rounded(kit.build(), [0, middle - crown * 0.3, 0], 0.3));
  return (trunk ? whole.add(asBark(wood)) : whole).build();
}

/** `rich` for near by, plain for far away. */
export function treeShape(theme: Theme, variant: number, rich: boolean): BufferGeometry {
  const n = variant % 5;
  const cards = rich ? 34 : 9;
  if (theme === 'forest') {
    if (n === 4) return broadleaf(40, 8, 2.5, cards, true);
    return conifer(10 + n, [11, 14, 9, 12.5][n]!, [2.3, 2.6, 2.1, 1.9][n]!, rich ? [9, 11, 8, 11][n]! : 5, [1.1, 2.6, 0.5, 3.4][n]!, rich);
  }
  if (theme === 'coast') return broadleaf(60 + n, [6, 7, 5, 6.5, 8][n]!, [2.5, 2.9, 2.2, 2.4, 3][n]!, cards, true, 0.5);
  if (theme === 'desert') return broadleaf(80 + n, [3.4, 4, 3, 3.8, 3.2][n]!, 1.7, rich ? 22 : 7, true, 0.55);
  if (n < 2) return conifer(20 + n, [9, 7][n]!, [2.1, 1.9][n]!, rich ? 8 : 5, 0.7, rich);
  return broadleaf(30 + n, [7, 8.5, 6][n - 2]!, [2.3, 2.7, 2.1][n - 2]!, cards, true);
}

export const bushShape = (theme: Theme, variant: number, rich: boolean): BufferGeometry =>
  broadleaf(100 + (variant % 5), 1, theme === 'desert' ? 0.55 : 0.75 + 0.08 * (variant % 5), rich ? 13 : 5, false, 0.8);

/** A saguaro, for the desert's odd tree. */
export function cactus(kit: Kit): BufferGeometry {
  kit.color(0x5d7440).bar([0, -0.2, 0], [0, 3.4, 0], 0.24, 0.2, 9).bar([0, 3.4, 0], [0, 3.6, 0], 0.2, 0.06, 9);
  kit.bar([0, 1.4, 0], [0.75, 1.6, 0], 0.14, 0.14, 7).bar([0.75, 1.5, 0], [0.75, 2.7, 0], 0.15, 0.1, 7);
  return kit.bar([0, 1.9, 0], [-0.6, 2.1, 0.1], 0.13, 0.13, 7).bar([-0.6, 2, 0.1], [-0.6, 2.9, 0.1], 0.14, 0.09, 7).build();
}
