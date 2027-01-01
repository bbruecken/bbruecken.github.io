/** Kit for the bike and rider: pieces carry their finish, how they catch dirt, and the bones that move them. */
import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2, Vector3 } from 'three';
import { Kit, type P3 } from './kit.ts';
import { ZONES, type Zone } from './zones.ts';

/** Which of the rider's own colours paints a piece; the shader takes 3 and 4 for cloth. */
export const TINT = {
  none: 0, plastic: 1, trim: 2, jersey: 3, trousers: 4, bar: 5, grip: 6, gripRib: 7, rim: 8, hub: 9, spokes: 10, seat: 11, guard: 12, chain: 13, pipe: 14, can: 15,
  frame: 16, cover: 17, fork: 18, shock: 19, helmet: 20, helmetMark: 21, lens: 22, boots: 23, gloves: 24, accent: 25, rimTwo: 26, edge: 27,
} as const;
export interface Finish {
  color: number;
  rough: number;
  metal?: number;
  tint?: keyof typeof TINT;
}

/** Pieces that get marked and bent, as `damage.ts` has them, and those that move as the chain runs. The shader goes by these numbers. */
export const PART = {
  none: 0, fender: 1, tail: 2, plate: 3, left: 4, right: 5, bars: 6, under: 7, tank: 8, leverLeft: 9, leverRight: 10,
  chainTop: 11, chainLow: 12, chainRear: 13, chainFront: 14, guardLeft: 15, guardRight: 16,
} as const;
export type Part = keyof typeof PART;

export type Weights = readonly (readonly [bone: number, weight: number])[];
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class ModelKit extends Kit {
  private surf: number[] = [];
  private grime: number[] = [];
  private decal: number[] = [];
  private bones: number[] = [];
  private weights: number[] = [];
  private finish: Finish = { color: 0xffffff, rough: 0.5 };
  private zone = 0;
  private piece: Part = 'none';
  private catches: number | ((p: Vector3) => number) = 0.5;
  private bone: number | ((p: Vector3) => Weights) = 0;
  private picture: ((p: Vector3) => readonly [number, number] | null) | null = null;
  private here = new Vector3();

  use(finish: Finish): this {
    this.finish = finish;
    return this.color(finish.color);
  }
  on(bone: number | ((p: Vector3) => Weights)): this {
    this.bone = bone;
    return this;
  }
  part(of: Part): this {
    this.piece = of;
    return this;
  }
  /** How readily dirt sticks, 0 to 1. */
  dirt(zone: Zone, catches: number | ((p: Vector3) => number)): this {
    this.zone = ZONES.indexOf(zone);
    this.catches = catches;
    return this;
  }
  /** Where on the sheet of printed graphics each point lies. */
  print(at: ((p: Vector3) => readonly [number, number] | null) | null): this {
    this.picture = at;
    return this;
  }

  protected override extra(x: number, y: number, z: number): void {
    const p = this.here.set(x, y, z);
    const { rough, metal = 0, tint = 'none' } = this.finish;
    this.surf.push(rough, metal, TINT[tint], PART[this.piece]);
    this.grime.push(this.zone, typeof this.catches === 'number' ? this.catches : this.catches(p));
    const uv = this.picture?.(p);
    this.decal.push(uv ? uv[0] : -1, uv ? uv[1] : -1);
    const w = typeof this.bone === 'number' ? [[this.bone, 1] as const] : this.bone(p);
    for (let i = 0; i < 4; i++) {
      this.bones.push(w[i]?.[0] ?? 0);
      this.weights.push(w[i]?.[1] ?? 0);
    }
  }

  /**
   * A grid of points as one smooth sheet. It faces away from the middle of its
   * rows when they close up into rings, or towards `outward` if that is given.
   */
  sheet(ni: number, nj: number, at: (i: number, j: number) => P3, closed = false, outward?: Vector3): this {
    const pos: number[] = [], index: number[] = [];
    for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) pos.push(...at(closed && i === ni ? 0 : i, j));
    const w = ni + 1;
    for (let j = 0; j < nj; j++)
      for (let i = 0; i < ni; i++) {
        const a = j * w + i;
        index.push(a, a + 1, a + w, a + w, a + 1, a + w + 1);
      }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(index);
    g.computeVertexNormals();
    if (closed) {
      const n = g.getAttribute('normal');
      const a = new Vector3(), b = new Vector3();
      for (let j = 0; j <= nj; j++) {
        a.fromBufferAttribute(n, j * w).add(b.fromBufferAttribute(n, j * w + ni)).normalize();
        n.setXYZ(j * w, a.x, a.y, a.z);
        n.setXYZ(j * w + ni, a.x, a.y, a.z);
      }
    }
    const n = g.getAttribute('normal');
    let facing = 0;
    const p = new Vector3(), q = new Vector3(), middle = new Vector3();
    for (let j = 0; j <= nj; j++) {
      middle.set(0, 0, 0);
      for (let i = 0; i < ni; i++) middle.add(p.fromArray(pos, (j * w + i) * 3));
      middle.divideScalar(ni);
      for (let i = 0; i < ni; i++) {
        q.fromBufferAttribute(n, j * w + i);
        facing += outward ? q.dot(outward) : q.dot(p.fromArray(pos, (j * w + i) * 3).sub(middle));
      }
    }
    if (facing < 0) {
      for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
      for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2]!, index[i + 1]!];
      g.setIndex(index);
    }
    return this.add(g);
  }

  /**
   * A closed tube through rings along a path. Each ring: centre, half sizes
   * across (x) and front to back, and how square it is (2 = ellipse).
   */
  loft(rings: readonly { at: P3; w: number; d: number; square?: number }[], sides: number, axis: 'y' | 'z' = 'y', caps = true): this {
    const point = (i: number, j: number): P3 => {
      const r = rings[Math.min(rings.length - 1, Math.max(0, j))]!;
      const a = (i / sides) * Math.PI * 2, e = 2 / (r.square ?? 2);
      const cos = Math.cos(a), sin = Math.sin(a);
      const u = Math.sign(cos) * Math.abs(cos) ** e * r.w, v = Math.sign(sin) * Math.abs(sin) ** e * r.d;
      return axis === 'y' ? [r.at[0] - u, r.at[1], r.at[2] + v] : [r.at[0] + u, r.at[1] + v, r.at[2]];
    };
    this.sheet(sides, rings.length - 1, point, true);
    if (caps)
      for (const [j, next] of [[0, 1], [rings.length - 1, rings.length - 2]] as const) {
        const { at } = rings[j]!;
        this.sheet(sides, 1, (i, k) => (k ? point(i, j) : at), true, new Vector3(...at).sub(new Vector3(...rings[next]!.at)));
      }
    return this;
  }

  /**
   * A raised pad that hugs a surface: `on` gives the surface at two measures of it, `grow` metres out.
   * Its border dips just below, so it looks solid without an edge of its own.
   */
  pad(on: (u: number, v: number, grow: number) => P3, [u0, u1]: readonly [number, number], [v0, v1]: readonly [number, number], rise: number, outward: Vector3, nu = 8, nv = 5): this {
    const at = (i: number, n: number) => (i === 0 ? 0 : i === n ? 1 : n < 3 ? 0.5 : 0.05 + (0.9 * (i - 1)) / (n - 2));
    return this.sheet(nu, nv, (i, j) => on(u0 + (u1 - u0) * at(i, nu), v0 + (v1 - v0) * at(j, nv), i === 0 || i === nu || j === 0 || j === nv ? -0.002 : rise), false, outward);
  }

  /** A bent plastic sheet, both sides: along a path in the y-z plane, `half` wide, edges drooping by `droop`, a `ridge` along the middle. `steps` rows for each given one, on a smooth curve. */
  shell(along: readonly { y: number; z: number; half: number; droop: number; ridge?: number }[], across = 6, thick = 0.006, steps = 1): this {
    const path = steps < 2 ? along : refine(along.map((p) => [p.y, p.z, p.half, p.droop, p.ridge ?? 0] as const), steps).map(([y, z, half, droop, ridge]) => ({ y, z, half, droop, ridge }));
    const n = path.length;
    const out = path.map((_, j) => {
      const a = path[Math.max(0, j - 1)]!, b = path[Math.min(n - 1, j + 1)]!;
      const dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dy, dz);
      return dz >= 0 ? { y: dz / l, z: -dy / l } : { y: -dz / l, z: dy / l };
    });
    const point = (i: number, j: number, k: number): P3 => {
      const p = path[j]!, s = (i / across) * 2 - 1, u = out[j]!;
      const drop = p.droop * Math.abs(s) ** 2.4 + k * thick - (p.ridge ?? 0) * Math.exp(-((s * 3) ** 2));
      return [s * p.half, p.y - u.y * drop, p.z - u.z * drop];
    };
    const mid = out[n >> 1]!;
    for (const k of [0, 1])
      this.sheet(across, n - 1, (i, j) => point(i, j, k), false, new Vector3(0, mid.y, mid.z).multiplyScalar(k ? -1 : 1));
    return this;
  }

  /** A flat panel seen from the side, bulged by `x`, on both sides of the bike. Outline in [z, y], anticlockwise from the left. */
  panel(outline: readonly (readonly [number, number])[], x: (z: number, y: number) => number, thick = 0.008, sides: readonly number[] = [1, -1]): this {
    const flat = outline.map(([z, y]) => new Vector2(z, y));
    // Points inside as well, so the bulge bends smoothly.
    const tris = ShapeUtils.triangulateShape(flat, []);
    for (const side of sides) {
      const pos: number[] = [];
      const put = (z: number, y: number, inner: number) => pos.push(side * (x(z, y) - inner * thick), y, z);
      const split = (a: Vector2, b: Vector2, c: Vector2, depth: number) => {
        if (depth === 0) {
          const ccw = ShapeUtils.area([a, b, c]) > 0;
          // +X looks at the panel from the left, where +Z points left: turn round.
          const order = ccw === side > 0 ? [a, c, b] : [a, b, c];
          for (const p of order) put(p.x, p.y, 0);
          for (const p of [order[0]!, order[2]!, order[1]!]) put(p.x, p.y, 1);
          return;
        }
        const ab = a.clone().lerp(b, 0.5), bc = b.clone().lerp(c, 0.5), ca = c.clone().lerp(a, 0.5);
        split(a, ab, ca, depth - 1);
        split(ab, b, bc, depth - 1);
        split(ca, bc, c, depth - 1);
        split(ab, bc, ca, depth - 1);
      };
      for (const [a, b, c] of tris) split(flat[a!]!, flat[b!]!, flat[c!]!, 1);
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      // Slopes from the bulge itself, so the facets do not show.
      const normal = new Float32Array(pos.length), e = 0.004;
      for (let i = 0; i < pos.length / 3; i++) {
        const y = pos[i * 3 + 1]!, z = pos[i * 3 + 2]!;
        const n = new Vector3(1, -(x(z, y + e) - x(z, y - e)) / (2 * e), -(x(z + e, y) - x(z - e, y)) / (2 * e)).normalize();
        const outward = i % 6 < 3 ? 1 : -1;
        normal.set([n.x * side * outward, n.y * outward, n.z * outward], i * 3);
      }
      g.setAttribute('normal', new BufferAttribute(normal, 3));
      this.add(g);
      // The cut edge.
      const m = flat.length;
      const order = ShapeUtils.area(flat) > 0 === side > 0;
      for (let i = 0; i < m; i++) {
        const a = flat[i]!, b = flat[(i + 1) % m]!;
        const [p, q] = order ? [a, b] : [b, a];
        const c = (v: Vector2, k: number): P3 => [side * (x(v.x, v.y) - k * thick), v.y, v.x];
        this.quad(c(q, 0), c(p, 0), c(p, 1), c(q, 1));
      }
    }
    return this;
  }

  /** A shape turned round the X axis: profile of [x, radius]. */
  turned(profile: readonly (readonly [number, number])[], segments: number, at: P3 = [0, 0, 0]): this {
    return this.sheet(segments, profile.length - 1, (i, j) => {
      const a = (i / segments) * Math.PI * 2, [x, r] = profile[j]!;
      return [at[0] + x, at[1] + Math.cos(a) * r, at[2] + Math.sin(a) * r];
    }, true);
  }

  /** A bar bent through points. */
  pipe(points: readonly P3[], radius: number | ((t: number) => number), sides = 8, steps = 6): this {
    const v = points.map((p) => new Vector3(...p));
    const at = (t: number): Vector3 => {
      const s = Math.min(v.length - 1.0001, Math.max(0, t * (v.length - 1))), i = Math.floor(s), f = s - i;
      const p0 = v[Math.max(0, i - 1)]!, p1 = v[i]!, p2 = v[i + 1]!, p3 = v[Math.min(v.length - 1, i + 2)]!;
      const h = (k: 'x' | 'y' | 'z') => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * f + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * f * f
        + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * f ** 3);
      return new Vector3(h('x'), h('y'), h('z'));
    };
    const n = (points.length - 1) * steps;
    const frames: { c: Vector3; u: Vector3; w: Vector3 }[] = [];
    let u = new Vector3(1, 0, 0);
    for (let j = 0; j <= n; j++) {
      const c = at(j / n), dir = at(Math.min(1, (j + 0.5) / n)).sub(at(Math.max(0, (j - 0.5) / n))).normalize();
      if (j === 0 && Math.abs(dir.x) > 0.9) u = new Vector3(0, 1, 0);
      u = u.clone().addScaledVector(dir, -u.dot(dir)).normalize();
      frames.push({ c, u: u.clone(), w: dir.clone().cross(u) });
    }
    const r = typeof radius === 'number' ? () => radius : radius;
    return this.sheet(sides, n, (i, j) => {
      const { c, u: a, w } = frames[j]!, t = (i / sides) * Math.PI * 2, q = r(j / n);
      return [c.x + (a.x * Math.cos(t) + w.x * Math.sin(t)) * q, c.y + (a.y * Math.cos(t) + w.y * Math.sin(t)) * q,
        c.z + (a.z * Math.cos(t) + w.z * Math.sin(t)) * q];
    }, true);
  }

  override build(): BufferGeometry {
    const g = super.build();
    g.deleteAttribute('uv');
    g.setAttribute('surf', new BufferAttribute(new Float32Array(this.surf), 4));
    g.setAttribute('grime', new BufferAttribute(new Float32Array(this.grime), 2));
    g.setAttribute('decal', new BufferAttribute(new Float32Array(this.decal), 2));
    g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(this.bones), 4));
    g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(this.weights), 4));
    return g;
  }
}

/** Several shapes as one. */
export function joinShapes(shapes: readonly BufferGeometry[]): BufferGeometry {
  const out = new BufferGeometry(), first = shapes[0]!;
  for (const name of Object.keys(first.attributes)) {
    const all = shapes.map((g) => g.getAttribute(name) as BufferAttribute), { array, itemSize } = all[0]!;
    const joined = new (array.constructor as Float32ArrayConstructor)(all.reduce((n, a) => n + a.array.length, 0));
    let at = 0;
    for (const a of all) {
      joined.set(a.array, at);
      at += a.array.length;
    }
    out.setAttribute(name, new BufferAttribute(joined, itemSize));
  }
  const index = new Uint32Array(shapes.reduce((n, g) => n + g.index!.count, 0));
  let at = 0, base = 0;
  for (const g of shapes) {
    const { array } = g.index!;
    for (let i = 0; i < array.length; i++) index[at++] = array[i]! + base;
    base += g.getAttribute('position').count;
  }
  out.setIndex(new BufferAttribute(index, 1));
  return out;
}
export { smooth };

/** More rows between the given ones, along a smooth curve through them. */
export function refine<T extends readonly number[]>(rows: readonly T[], steps: number): T[] {
  const out: T[] = [];
  for (let i = 0; i < rows.length - 1; i++) {
    const [a, b, c, d] = [rows[Math.max(0, i - 1)]!, rows[i]!, rows[i + 1]!, rows[Math.min(rows.length - 1, i + 2)]!];
    for (let k = 0; k < steps; k++) {
      const f = k / steps;
      out.push(b.map((p, n) => {
        const [o, q, r] = [a[n]!, c[n]!, d[n]!];
        return 0.5 * (2 * p + (q - o) * f + (2 * o - 5 * p + 4 * q - r) * f * f + (3 * p - o - 3 * q + r) * f ** 3);
      }) as unknown as T);
    }
  }
  out.push(rows[rows.length - 1]!);
  return out;
}
