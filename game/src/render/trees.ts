/** Trees and bushes: trunk, limbs and cards of twigs, lit as crowns with light on top and dark inside. */
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import type { Theme } from '../contracts/map.ts';
import { BARK, LEAVES, NEEDLES } from './foliage-texture.ts';
import { ALPINE, BURNT, JUNGLE_TREES, MINE_PINES, OAKS, PALMS, PARK_TREES } from '../maps/solids.ts';
import { Kit, type P3 } from './kit.ts';
import { seeded } from './rand.ts';

/** Trees are tinted green as a whole; this comes out grey-brown under that. */
const BROWN = 0xf09aa8;
/** Branches that begin lower than this can be ridden into: they come last in the mesh, so they can be left out. */
export const LOW_BRANCH = 2.2;

/** Wood shares the leaves' picture, so a tree is one draw. */
function asBark(wood: Kit): BufferGeometry {
  const g = wood.build();
  const uv = g.getAttribute('uv') as BufferAttribute, p = g.getAttribute('position');
  for (let i = 0; i < uv.count; i++) {
    // Up and down along one strip, so it never runs off its end.
    const along = Math.abs((((p.getY(i) + 9) / 3) % 2) - 1);
    uv.setXY(i, BARK[0] + (BARK[2] - BARK[0]) * Math.abs(((uv.getX(i) * 2) % 2) - 1), BARK[1] + (BARK[3] - BARK[1]) * along);
  }
  return g;
}

/** Leaves as they are gathered: the low ones apart. */
export class Crown {
  private high = new Kit();
  private low = new Kit();
  readonly wood = new Kit().color(BROWN, 0.8);

  /** A card with its own light, never into the ground: `out` is which way the crown bulges here, `light` how much of the sky it sees. */
  card(a: P3, b: P3, c: P3, d: P3, uv: readonly [number, number, number, number], out: Vector3, near: number, far: number, warm: number, low: boolean): void {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([a, b, c, d].flatMap(([x, y, z]) => [x, Math.max(0.02, y), z])), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array([out, out, out, out].flatMap((n) => [n.x, n.y, n.z])), 3));
    const tone = [near, near, far, far].flatMap((k) => [k * (1 + warm), k, k * (1 - warm * 1.4)]);
    g.setAttribute('color', new BufferAttribute(new Float32Array(tone), 3));
    const [u0, v0, u1, v1] = uv;
    g.setAttribute('uv', new BufferAttribute(new Float32Array([u0, v0, u1, v0, u1, v1, u0, v1]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    (low ? this.low : this.high).add(g);
  }

  /** `userData.whole` is how many indices there are, `userData.pruned` how many without the low branches. */
  build(): BufferGeometry {
    const low = this.low.build(), extra = low.index!.count;
    const g = new Kit().add(asBark(this.wood)).add(this.high.build()).add(low).build();
    g.userData = { whole: g.index!.count, pruned: g.index!.count - extra };
    return g;
  }
}

const three = (v: Vector3): P3 => [v.x, v.y, v.z];

/** Whorls of drooping branches, shorter and steeper towards the top. */
function conifer(seed: number, height: number, width: number, bare: number, full: number): BufferGeometry {
  const next = seeded(seed), crown = new Crown();
  crown.wood.bar([0, -0.3, 0], [0, height * 0.55, 0], height * 0.022 + 0.05, height * 0.012 + 0.02, 7, true)
    .bar([0, height * 0.55, 0], [0, height * 0.97, 0], height * 0.012 + 0.02, 0.015, 5, true);
  const whorls = Math.round((height - bare) * 1.75 * full);
  for (let t = 0; t < whorls; t++) {
    const k = t / (whorls - 1), y = bare + (height * 0.985 - bare) * k;
    const long = width * (1 - k) ** 0.78 * (0.92 + 0.16 * next()) + 0.22;
    const n = k > 0.86 ? 4 : 6, turn = t * 2.4 + next();
    for (let i = 0; i < n; i++) {
      const a = turn + ((i + (next() - 0.5) * 0.6) / n) * Math.PI * 2, reach = long * (0.74 + 0.4 * next());
      // Up at the top, level in the middle, hanging at the foot.
      const hangs = 0.95 * k * k - 0.52 + (next() - 0.5) * 0.35;
      // Never into the ground.
      const pitch = Math.max(hangs, -Math.asin(Math.min(1, Math.max(0, y - 0.35) / reach)));
      const out = new Vector3(Math.cos(a) * Math.cos(pitch), Math.sin(pitch), Math.sin(a) * Math.cos(pitch));
      const roll = (i % 2 ? 1 : -1) * (0.45 + 0.5 * next());
      const side = new Vector3(-Math.sin(a), 0, Math.cos(a)).applyAxisAngle(out, roll).multiplyScalar(reach * 0.33 + 0.08);
      const from = new Vector3(0, y + (next() - 0.5) * 0.25, 0), to = from.clone().addScaledVector(out, reach);
      const near = 0.42 + 0.2 * k, far = (0.82 + 0.26 * k) * (0.82 + 0.36 * next());
      const normal = new Vector3(out.x, 0.55 + 0.35 * Math.abs(next()), out.z).normalize();
      const p = (at: Vector3, s: number) => three(at.clone().addScaledVector(side, s));
      crown.card(p(from, -1), p(from, 1), p(to, 1), p(to, -1), NEEDLES, normal, near, far, (next() - 0.5) * 0.12, y < LOW_BRANCH);
    }
  }
  return crown.build();
}

/** Clumps of twigs on a few limbs, so the crown has lobes with sky between them. */
function broadleaf(seed: number, height: number, wide: number, lobes: number, each: number, trunk: boolean, flat = 1): BufferGeometry {
  const next = seeded(seed), crown = new Crown();
  const base = trunk ? height * 0.42 : 0, middle = trunk ? height - wide * flat : wide * 0.42;
  const lean: P3 = [(next() - 0.5) * 0.5, base * 1.25, (next() - 0.5) * 0.5];
  if (trunk) crown.wood.bar([0, -0.3, 0], lean, height * 0.03 + 0.04, height * 0.02, 7, true);
  for (let l = 0; l < lobes; l++) {
    // The first sits on top, the rest go round it.
    const top = l === 0, a = l * 2.4 + next() * 0.6, up = top ? 0.5 : -0.34 + 0.75 * next();
    const off = top ? 0.08 : 0.5 + 0.12 * next(), size = wide * (trunk ? (top ? 0.56 : 0.4 + 0.16 * next()) : 0.55);
    const at = new Vector3(Math.cos(a) * off * wide, middle + up * wide * 0.72 * flat, Math.sin(a) * off * wide);
    if (trunk && l < 6) crown.wood.bar([lean[0] * 0.85, base * (0.95 + 0.1 * l / lobes), lean[2] * 0.85], three(at), height * 0.013, 0.02, 4, true);
    for (let i = 0; i < each; i++) {
      const y = 1 - (2 * (i + 0.5)) / each, b = i * 2.4 + l + next() * 0.6, r = Math.sqrt(1 - y * y);
      const dir = new Vector3(Math.cos(b) * r, y, Math.sin(b) * r);
      const spot = at.clone().add(new Vector3(dir.x, dir.y * 0.8 * flat, dir.z).multiplyScalar(size * (0.55 + 0.25 * next())));
      if (!trunk && spot.y < 0.14) spot.y = 0.14 + next() * 0.2;
      const face = dir.clone().add(new Vector3(next() - 0.5, next() - 0.2, next() - 0.5).multiplyScalar(1.3)).normalize();
      const u = (Math.abs(face.y) > 0.95 ? new Vector3(1, 0, 0) : new Vector3(-face.z, 0, face.x).normalize())
        .applyAxisAngle(face, next() * 6.28).multiplyScalar(size * (0.72 + 0.26 * next()));
      const w = face.clone().cross(u);
      const p = (s: number, t: number): P3 => three(spot.clone().addScaledVector(u, s).addScaledVector(w, t));
      // Light from the crown as a whole, a little from the lobe, a little from the clump itself.
      const whole = spot.clone().sub(new Vector3(0, middle - wide * 0.35, 0)).normalize();
      const n = whole.clone().multiplyScalar(0.9).add(dir.clone().multiplyScalar(0.7)).add(new Vector3(0, 0.35, 0)).normalize();
      const deep = Math.min(1, spot.clone().sub(new Vector3(0, middle, 0)).length() / wide);
      const light = (0.52 + 0.4 * deep + 0.26 * Math.max(-0.6, y)) * (0.84 + 0.32 * next());
      crown.card(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), LEAVES, n, light, light * (0.9 + 0.2 * next()), (next() - 0.4) * 0.16, trunk && spot.y - size * 0.5 < LOW_BRANCH);
    }
  }
  return crown.build();
}

/** A slender curved palm with arching feathery fronds at the top. */
function palm(seed: number, height: number): BufferGeometry {
  const next = seeded(seed), crown = new Crown();
  const r0 = height * 0.02 + 0.06, r1 = height * 0.011 + 0.03, top = height * 0.88;
  const dir = next() * Math.PI * 2, bend = (0.45 + 0.55 * next()) * (height / 8);
  const lx = Math.cos(dir) * bend, lz = Math.sin(dir) * bend;
  // Straight foot so the buried base ring matches `trunk()`.
  crown.wood.bar([0, -0.3, 0], [0, 0.35, 0], r0, r0 * 0.94, 7, true);
  const segs = 5;
  let prev: P3 = [0, 0.35, 0], pr = r0 * 0.94;
  for (let i = 1; i <= segs; i++) {
    const t = i / segs, curve = t * t;
    const cur: P3 = [lx * curve, 0.35 + (top - 0.35) * t, lz * curve];
    const r = r0 * 0.94 + (r1 - r0 * 0.94) * t;
    crown.wood.bar(prev, cur, pr, r, 7, true);
    prev = cur;
    pr = r;
  }
  const head = new Vector3(lx, top, lz);
  const fronds = 10;
  for (let i = 0; i < fronds; i++) {
    const upper = i < 4;
    const a = (i / fronds) * Math.PI * 2 + (next() - 0.5) * 0.35;
    const reach = (2.1 + 0.7 * next()) * (upper ? 0.85 : 1.05) * (height / 8.5);
    const dirXZ = new Vector3(Math.cos(a), 0, Math.sin(a));
    const side = new Vector3(-Math.sin(a), 0, Math.cos(a));
    const pts = [0, 0.35, 0.72, 1].map((t) => {
      const lift = upper ? 0.85 * t - 0.55 * t * t : 0.45 * t - 1.15 * t * t;
      return head.clone().addScaledVector(dirXZ, reach * t).add(new Vector3(0, lift * reach * 0.55, 0));
    });
    for (let s = 0; s < 3; s++) {
      const from = pts[s]!, to = pts[s + 1]!;
      const w0 = (0.28 + 0.24 * Math.sin((s / 3) * Math.PI)) * (reach / 2.2);
      const w1 = (0.28 + 0.24 * Math.sin(((s + 1) / 3) * Math.PI)) * (reach / 2.2);
      const drop = 0.08 * w0;
      const n = new Vector3(dirXZ.x * 0.35, 0.9, dirXZ.z * 0.35).normalize();
      const near = 0.65 + 0.1 * s, far = 0.78 + 0.12 * s;
      const p = (at: Vector3, k: number, w: number): P3 => [at.x + side.x * k * w, at.y - drop, at.z + side.z * k * w];
      crown.card(p(from, -1, w0), p(from, 1, w0), p(to, 1, w1), p(to, -1, w1), NEEDLES, n, near, far, 0.08, false);
    }
  }
  return crown.build();
}

/** A bare charred trunk with broken stubs, for a volcano. */
function burnt(seed: number, height: number): BufferGeometry {
  const next = seeded(seed), crown = new Crown();
  const r0 = height * 0.03 + 0.04, top = height * 0.9;
  const leanX = (next() - 0.5) * 0.5, leanZ = (next() - 0.5) * 0.5;
  crown.wood.color(0xd8c8c0, 0.75)
    .bar([0, -0.3, 0], [0, 0.4, 0], r0, r0 * 0.92, 7, true)
    .bar([0, 0.4, 0], [leanX * 0.45, top * 0.55, leanZ * 0.45], r0 * 0.92, r0 * 0.55, 6, true)
    .bar([leanX * 0.45, top * 0.55, leanZ * 0.45], [leanX, top, leanZ], r0 * 0.55, 0.03, 5, true);
  for (let i = 0; i < 3; i++) {
    const t = 0.45 + i * 0.2, a = i * 2.3 + next(), reach = 0.5 + 0.6 * next();
    const bx = leanX * t, by = top * t, bz = leanZ * t;
    crown.wood.bar([bx, by, bz], [bx + Math.cos(a) * reach, by + 0.25 + 0.35 * next(), bz + Math.sin(a) * reach], r0 * 0.35, 0.02, 4, true);
  }
  return crown.build();
}

/** The tree itself, for near by. From far off it is a picture of this one: see `tree-pictures.ts`. */
export function treeShape(theme: Theme, variant: number): BufferGeometry {
  const n = variant % 5;
  if (theme === 'forest') {
    if (n === 4) return broadleaf(40, 8, 2.5, 7, 8, true);
    return conifer(10 + n, [11, 14, 9, 12.5][n]!, [2.3, 2.6, 2.1, 1.9][n]!, [1.1, 2.6, 0.5, 3.4][n]!, 1);
  }
  // Slender, for snow to slide off.
  if (theme === 'alpine') return conifer(110 + (n % 3), ALPINE[n % 3]!, [1.9, 2.2, 1.8][n % 3]!, [0.9, 2.2, 0.5][n % 3]!, 1);
  if (theme === 'farm' || theme === 'missouri') return n === 4 ? conifer(24, 11, 2.3, 0.6, 1) : broadleaf(140 + n, OAKS[n]!, [3.4, 3.9, 2.8, 3.1][n]!, 8, 8, true, 0.85);
  if (theme === 'coast') return broadleaf(60 + n, [6, 7, 5, 6.5, 8][n]!, [2.5, 2.9, 2.2, 2.4, 3][n]!, 7, 8, true, 0.5);
  if (theme === 'desert' || theme === 'ridge') return broadleaf(80 + n, (theme === 'ridge' ? [3.4, 4, 3.7, 3.8, 3.6] : [3.4, 4, 3, 3.8, 3.2])[n]!, 1.7, 5, 6, true, 0.55);
  if (theme === 'island') return palm(160 + n, PALMS[n]!);
  if (theme === 'volcano') return burnt(170 + n, BURNT[n]!);
  if (theme === 'jungle') return broadleaf(180 + n, JUNGLE_TREES[n]!, [4.2, 5.0, 3.8, 5.6, 4.5][n]!, 9, 9, true, 0.78);
  if (theme === 'mine') return conifer(190 + (n % 3), MINE_PINES[n % 3]!, [1.8, 2.1, 1.6][n % 3]!, [1.0, 1.8, 0.7][n % 3]!, 0.9);
  if (theme === 'funpark') return broadleaf(200 + n, PARK_TREES[n]!, [2.8, 3.3, 2.6, 3.5, 3.0][n]!, 8, 8, true, 1.0);
  if (n < 2) return conifer(20 + n, [9, 7][n]!, [2.1, 1.9][n]!, 0.7, 1.1);
  return broadleaf(30 + n, [7, 8.5, 6][n - 2]!, [2.3, 2.7, 2.1][n - 2]!, 7, 8, true);
}

export const bushShape = (theme: Theme, variant: number): BufferGeometry =>
  broadleaf(
    100 + (variant % 5), 1,
    theme === 'desert' || theme === 'ridge' || theme === 'volcano' ? 0.55 : theme === 'jungle' ? 1.0 + 0.1 * (variant % 5) : 0.75 + 0.08 * (variant % 5),
    3, 6, false, 0.8,
  );

/** A saguaro, for the desert's odd tree: ribbed, paler on the ribs, round at the ends. */
export function cactus(kit: Kit): BufferGeometry {
  const limb = (points: readonly P3[], r: number, ribs: number) => {
    const sides = ribs * 2, at: number[] = [], nor: number[] = [], col: number[] = [], index: number[] = [];
    const path = points.map((p) => new Vector3(...p)), last = path.length - 1;
    path.forEach((p, i) => {
      const way = path[Math.min(last, i + 1)]!.clone().sub(path[Math.max(0, i - 1)]!).normalize();
      const u = new Vector3(0, 0, 1).cross(way).normalize(), w = way.clone().cross(u);
      const thick = i === last ? 0.18 : i === last - 1 ? 0.72 : 1;
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2, rib = k % 2 === 0;
        const out = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a)), d = r * thick * (rib ? 1 : 0.8);
        at.push(p.x + out.x * d, p.y + out.y * d, p.z + out.z * d);
        out.addScaledVector(way, i >= last - 1 ? 0.7 : 0).normalize();
        nor.push(out.x, out.y, out.z);
        col.push(...(rib ? [0.29, 0.33, 0.16] : [0.075, 0.12, 0.05]));
        if (i < last && k < sides) {
          const n = i * (sides + 1) + k;
          index.push(n, n + 1, n + sides + 1, n + 1, n + sides + 2, n + sides + 1);
        }
      }
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
    g.setIndex(index);
    kit.add(g);
  };
  limb([[0, -0.2, 0], [0, 1.6, 0], [0, 3.3, 0], [0, 3.52, 0], [0, 3.6, 0]], 0.23, 9);
  limb([[0, 1.3, 0], [0.5, 1.42, 0], [0.72, 1.65, 0], [0.76, 2.55, 0], [0.76, 2.68, 0], [0.76, 2.74, 0]], 0.14, 6);
  limb([[0, 1.85, 0], [-0.42, 1.95, 0.08], [-0.6, 2.2, 0.1], [-0.62, 2.8, 0.1], [-0.62, 2.93, 0.1], [-0.62, 2.98, 0.1]], 0.13, 6);
  return kit.build();
}
