/** Parts knocked off a bike: they fly on, tumble and lie where they fell until the bike is as new again. Looks only. */
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshLambertMaterial, Quaternion, Vector3 } from 'three';
import type { Ground, Vec3 } from '../contracts/bike.ts';
import { BONE } from './bike-mesh.ts';
import type { BikeModel } from './bike.ts';
import { LOOSENS } from './damage.ts';
import type { LooseShade } from './loose-shade.ts';
import { PART } from './model-kit.ts';
import { seeded } from './rand.ts';
import { decorate, type Shared } from './shade.ts';
import { heightAt } from './wreckage.ts';

/** At once, of all bikes. */
const MOST = 18;
const UP = new Vector3(0, 1, 0);

interface Part {
  model: BikeModel;
  bit: number;
  mesh: Mesh<BufferGeometry, MeshLambertMaterial>;
  from: Vector3;
  to: Vector3;
  start: Quaternion;
  end: Quaternion;
  axis: Vector3;
  /** Half its sides, and what it falls on. */
  half: Vector3;
  ground: Ground;
  spin: number;
  up: number;
  age: number;
  time: number;
}

/** One part cut out of a bike's shape, in its paint, about its own middle. */
function cut(model: BikeModel, part: number): { geometry: BufferGeometry; middle: Vector3 } | null {
  const g = model.mesh.geometry, surf = g.getAttribute('surf'), index = g.index!;
  const seen = new Map<number, number>(), at: number[] = [], normal: number[] = [], colour: number[] = [], faces: number[] = [];
  const [p, n, c] = ['position', 'normal', 'color'].map((k) => g.getAttribute(k)!) as [BufferAttribute, BufferAttribute, BufferAttribute];
  const tints = model.uniforms.uTints.value;
  for (let i = 0; i < index.count; i++) {
    const v = index.getX(i);
    if (Math.round(surf.getW(v)) !== part) continue;
    let k = seen.get(v);
    if (k === undefined) {
      seen.set(v, (k = at.length / 3));
      const tint = tints[Math.round(surf.getZ(v))]!;
      at.push(p.getX(v), p.getY(v), p.getZ(v));
      normal.push(n.getX(v), n.getY(v), n.getZ(v));
      colour.push(c.getX(v) * tint.r, c.getY(v) * tint.g, c.getZ(v) * tint.b);
    }
    faces.push(k);
  }
  if (faces.length === 0) return null;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colour), 3));
  geometry.setIndex(faces);
  geometry.computeBoundingBox();
  const middle = geometry.boundingBox!.getCenter(new Vector3());
  geometry.translate(-middle.x, -middle.y, -middle.z);
  geometry.computeBoundingBox();
  return { geometry, middle };
}

export class LostParts {
  readonly group = new Group();
  private parts: Part[] = [];
  private had = new WeakMap<BikeModel, number>();
  private material: MeshLambertMaterial;
  private count = 0;
  private first: Mesh;

  constructor(shared: Shared, private under: LooseShade) {
    this.material = decorate(new MeshLambertMaterial({ vertexColors: true }), shared, { key: 'lost' });
    // Never seen: it is there for `Early` to get the paint ready before anything comes off.
    const none = new BufferGeometry();
    for (const k of ['position', 'normal', 'color']) none.setAttribute(k, new BufferAttribute(new Float32Array(9), 3));
    const first = this.first = new Mesh(none.setIndex([0, 1, 2]), this.material);
    first.castShadow = first.receiveShadow = true;
    first.visible = false;
    this.group.add(first);
  }

  /** Once a frame for each bike, after it is placed. `jumped`: it was put here, so nothing came off just now. */
  watch(model: BikeModel, velocity: Vec3, ground: Ground, jumped: boolean): void {
    const now = model.damage.lost, had = this.had.get(model) ?? 0;
    if (now === had) return;
    this.had.set(model, now);
    if (had & ~now) this.drop((p) => p.model === model && (now & (1 << p.bit)) === 0);
    if (jumped) return;
    LOOSENS.forEach((name, bit) => {
      if ((now & ~had) & (1 << bit)) this.fly(model, bit, PART[name], velocity, ground);
    });
  }

  private fly(model: BikeModel, bit: number, part: number, velocity: Vec3, ground: Ground): void {
    const made = cut(model, part);
    if (!made) return;
    if (this.parts.length >= MOST) this.drop((p) => p === this.parts[0]);
    const bone = model.mesh.skeleton.bones[BONE.steering]!, next = seeded(++this.count * 7 + bit);
    bone.updateWorldMatrix(true, false);
    const mesh = new Mesh(made.geometry, this.material);
    mesh.castShadow = mesh.receiveShadow = true;
    // After the soft shade.
    mesh.renderOrder = 2;
    const from = made.middle.applyMatrix4(bone.matrixWorld), start = bone.getWorldQuaternion(new Quaternion());
    const speed = Math.hypot(velocity.x, velocity.z), time = 0.9 + 0.5 * next(), side = (next() - 0.5) * 2;
    const far = 0.35 * Math.min(16, speed) * time, wide = side * (0.6 + 0.06 * speed), by = 1 / Math.max(0.5, speed);
    const x = from.x + velocity.x * by * far + velocity.z * by * wide, z = from.z + velocity.z * by * far - velocity.x * by * wide;
    // Comes to rest on its flattest side.
    const size = made.geometry.boundingBox!.getSize(new Vector3()), least = Math.min(size.x, size.y, size.z);
    const flat = least === size.y ? new Vector3(0, 1, 0) : least === size.z ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0);
    const n = ground.normal(x, z);
    const end = new Quaternion().setFromUnitVectors(UP, new Vector3(n.x, n.y, n.z))
      .multiply(new Quaternion().setFromAxisAngle(UP, next() * 7)).multiply(new Quaternion().setFromUnitVectors(flat, UP));
    this.parts.push({
      half: size.clone().multiplyScalar(0.5), ground,
      model, bit, mesh, from, start, end, time, age: 0, to: new Vector3(x, ground.height(x, z) + least / 2, z), up: 1.4 + 2.2 * next(),
      axis: new Vector3(next() - 0.5, next() - 0.5, next() - 0.5).normalize(), spin: (next() < 0.5 ? -1 : 1) * (5 + 9 * next()),
    });
    this.group.add(mesh);
  }

  update(dt: number): void {
    for (const p of this.parts) {
      if (p.age > p.time && p.age > 0) continue;
      p.age += dt;
      const s = Math.min(1, p.age / p.time), ease = 1 - (1 - s) * (1 - s);
      p.mesh.position.lerpVectors(p.from, p.to, ease);
      p.mesh.position.y = s < 1 ? heightAt(p.from.y, p.to.y, p.up, p.age) : p.to.y;
      // From how it sat to how it lies, tumbling less and less.
      p.mesh.quaternion.setFromAxisAngle(p.axis, p.spin * ease * (1 - ease)).multiply(turn.copy(p.start).slerp(p.end, ease));
      this.under.put(p, p.mesh.position, p.mesh.quaternion, p.half, p.ground);
    }
  }

  private drop(which: (p: Part) => boolean): void {
    this.parts = this.parts.filter((p) => {
      if (!which(p)) return true;
      this.under.remove(p);
      p.mesh.removeFromParent();
      p.mesh.geometry.dispose();
      return false;
    });
  }

  /** A bike has left, or `null` for all of them, as on another map. */
  forget(model: BikeModel | null): void {
    this.drop((p) => model === null || p.model === model);
  }

  get lying(): number { return this.parts.length; }

  dispose(): void {
    this.forget(null);
    this.first.geometry.dispose();
    this.material.dispose();
  }
}
const turn = new Quaternion();
