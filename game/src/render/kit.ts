/** Builds one merged geometry out of many coloured pieces. */
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Matrix4, Quaternion, Vector3,
} from 'three';

export type P3 = readonly [number, number, number];
const UP = new Vector3(0, 1, 0);
const v = (p: P3) => new Vector3(...p);

export class Kit {
  protected position: number[] = [];
  protected normal: number[] = [];
  protected colour: number[] = [];
  protected uv: number[] = [];
  protected index: number[] = [];
  private paint = new Color(1, 1, 1);

  get vertices(): number { return this.position.length / 3; }

  /** 0xRRGGBB for whatever is added next. */
  color(hex: number, k = 1): this {
    this.paint.setHex(hex).multiplyScalar(k);
    return this;
  }

  /** Called for each vertex added, for the extra attributes of a subclass. */
  protected extra(_x: number, _y: number, _z: number): void {}

  add(g: BufferGeometry, m?: Matrix4): this {
    const base = this.vertices;
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), t = g.getAttribute('uv'), c = g.getAttribute('color');
    const a = new Vector3();
    const flip = m && m.determinant() < 0;
    const normals = m ? new Matrix4().copy(m).invert().transpose() : null;
    for (let i = 0; i < p.count; i++) {
      a.fromBufferAttribute(p, i);
      if (m) a.applyMatrix4(m);
      this.position.push(a.x, a.y, a.z);
      this.extra(a.x, a.y, a.z);
      a.fromBufferAttribute(n, i);
      if (normals) a.transformDirection(normals);
      this.normal.push(a.x, a.y, a.z);
      if (c) this.colour.push(c.getX(i), c.getY(i), c.getZ(i));
      else this.colour.push(this.paint.r, this.paint.g, this.paint.b);
      this.uv.push(t ? t.getX(i) : 0, t ? t.getY(i) : 0);
    }
    const idx = g.index;
    const count = idx ? idx.count : p.count;
    for (let i = 0; i < count; i += 3) {
      const [q, r, s] = [0, flip ? 2 : 1, flip ? 1 : 2].map((k) => base + (idx ? idx.getX(i + k) : i + k)) as [number, number, number];
      this.index.push(q, r, s);
    }
    g.dispose();
    return this;
  }

  box(size: P3, at: P3, turn: P3 = [0, 0, 0]): this {
    const m = new Matrix4().makeRotationFromQuaternion(rotation(turn)).setPosition(...at);
    return this.add(new BoxGeometry(...size), m);
  }

  /** A round bar from a to b; `r2` at the far end if it tapers. */
  bar(a: P3, b: P3, r: number, r2 = r, sides = 8, open = false): this {
    const from = v(a), d = v(b).sub(from), length = d.length();
    const m = new Matrix4().compose(from.addScaledVector(d, 0.5), new Quaternion().setFromUnitVectors(UP, d.normalize()), new Vector3(1, 1, 1));
    return this.add(new CylinderGeometry(r2, r, length, sides, 1, open), m);
  }

  /** A four-cornered panel, corners anticlockwise from the front, uv from the first. */
  quad(a: P3, b: P3, c: P3, d: P3, uv: readonly [number, number, number, number] = [0, 0, 1, 1]): this {
    const n = v(b).sub(v(a)).cross(v(d).sub(v(a))).normalize();
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([...a, ...b, ...c, ...d]), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array([n, n, n, n].flatMap((q) => [q.x, q.y, q.z])), 3));
    const [u0, v0, u1, v1] = uv;
    g.setAttribute('uv', new BufferAttribute(new Float32Array([u0, v0, u1, v0, u1, v1, u0, v1]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return this.add(g);
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.normal), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.colour), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setIndex(this.index);
    return g;
  }
}

/** Turns about X, then Y, then Z, rad. */
export function rotation([x, y, z]: P3): Quaternion {
  const q = new Quaternion();
  const axis = (a: Vector3, r: number) => new Quaternion().setFromAxisAngle(a, r);
  return q.copy(axis(new Vector3(0, 0, 1), z)).multiply(axis(UP, y)).multiply(axis(new Vector3(1, 0, 0), x));
}
