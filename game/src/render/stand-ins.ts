/**
 * Where each prop is drawn, so that one of them can be moved or hidden without
 * touching the rest: a place in an instanced mesh, or a run of corners in a merged one.
 */
import { InstancedMesh, Matrix4, Vector3, type Box3, type BufferAttribute, type BufferGeometry } from 'three';
import type { Prop } from '../contracts/map.ts';

const GONE = new Matrix4().makeScale(0, 0, 0);
const m = new Matrix4();
const p = new Vector3();

type Slot =
  | { mesh: InstancedMesh; i: number; home: Matrix4; shadow: boolean }
  | { geometry: BufferGeometry; from: number; count: number; back: Matrix4; whole: Float32Array | null };

export class StandIns {
  private slots = new Map<Prop, Slot[]>();
  private homes = new Map<Prop, Matrix4>();
  /** Size of a model of the map's own, about its foot. */
  readonly sizes = new Map<Prop, Box3>();

  private add(prop: Prop, slot: Slot): void {
    const list = this.slots.get(prop);
    if (list) list.push(slot);
    else this.slots.set(prop, [slot]);
  }

  /** It is instance `i` of a mesh, standing at `home`. A `shadow`, or a picture of it from far, is only for what stands. */
  instance(prop: Prop, mesh: InstancedMesh, i: number, home: Matrix4, shadow = false): void {
    if (!shadow) this.homes.set(prop, home);
    this.add(prop, { mesh, i, home, shadow });
  }

  /** Its corners are `count` from `from` on, already in place by `home`. */
  merged(prop: Prop, geometry: BufferGeometry, from: number, count: number, home: Matrix4): void {
    this.homes.set(prop, home);
    this.add(prop, { geometry, from, count, back: home.clone().invert(), whole: null });
  }

  /** Where it stands at first, or nothing if it is not drawn. */
  home(prop: Prop): Matrix4 | undefined {
    return this.homes.get(prop);
  }

  /** Puts it somewhere else; `null` hides it. Its soft shade goes to `shade`, if anywhere. `crumple`, 0 to 1, is for cloth. */
  put(prop: Prop, at: Matrix4 | null, shade: Matrix4 | null = null, crumple = 0): void {
    for (const s of this.slots.get(prop) ?? []) {
      if ('mesh' in s) {
        const to = s.shadow ? shade : at;
        s.mesh.setMatrixAt(s.i, to ?? GONE);
        this.changed(s, to);
        continue;
      }
      const position = s.geometry.getAttribute('position') as BufferAttribute;
      const normal = s.geometry.getAttribute('normal') as BufferAttribute;
      s.whole ??= Float32Array.from([
        ...position.array.slice(s.from * 3, (s.from + s.count) * 3), ...normal.array.slice(s.from * 3, (s.from + s.count) * 3)]);
      m.multiplyMatrices(at ?? GONE, s.back);
      // Folds rise off the ground, on whichever side is up.
      const up = at?.elements[1] ?? 0, heap = crumple * up;
      for (let i = 0; i < s.count; i++) {
        p.fromArray(s.whole, i * 3);
        let fold = 0;
        if (crumple > 0) {
          p.applyMatrix4(s.back);
          const wave = p.z * 4.6 + p.y * 5;
          p.x += heap * 0.1 * (Math.sin(wave) + 0.5 * Math.sin(p.z * 9.7 - p.y * 8) + 1.5);
          fold = -heap * 0.5 * Math.cos(wave);
          p.y *= 1 - 0.3 * crumple * (0.6 + 0.4 * Math.sin(p.z * 3.1));
          p.z *= 1 - 0.13 * crumple;
          p.applyMatrix4(at ?? GONE);
        } else p.applyMatrix4(m);
        position.setXYZ(s.from + i, p.x, p.y, p.z);
        if (!at) continue;
        p.fromArray(s.whole, (s.count + i) * 3);
        if (fold !== 0) {
          p.transformDirection(s.back);
          p.z += fold * Math.sign(p.x);
          p.normalize().transformDirection(at);
        } else p.transformDirection(m);
        normal.setXYZ(s.from + i, p.x, p.y, p.z);
      }
      this.sent(s);
    }
  }

  /** As it was. */
  restore(prop: Prop): void {
    for (const s of this.slots.get(prop) ?? []) {
      if ('mesh' in s) {
        s.mesh.setMatrixAt(s.i, s.home);
        this.changed(s, null);
      } else if (s.whole) {
        const three = s.count * 3;
        (s.geometry.getAttribute('position') as BufferAttribute).array.set(s.whole.subarray(0, three), s.from * 3);
        (s.geometry.getAttribute('normal') as BufferAttribute).array.set(s.whole.subarray(three), s.from * 3);
        this.sent(s);
      }
    }
  }

  private changed(s: Extract<Slot, { mesh: InstancedMesh }>, at: Matrix4 | null): void {
    s.mesh.instanceMatrix.addUpdateRange(s.i * 16, 16);
    s.mesh.instanceMatrix.needsUpdate = true;
    // Else it would vanish with the heap it came from.
    if (at) s.mesh.boundingSphere?.expandByPoint(p.setFromMatrixPosition(at).addScalar(2)).expandByPoint(p.addScalar(-4));
  }

  private sent(s: Extract<Slot, { geometry: BufferGeometry }>): void {
    for (const name of ['position', 'normal']) {
      const a = s.geometry.getAttribute(name) as BufferAttribute;
      a.addUpdateRange(s.from * 3, s.count * 3);
      a.needsUpdate = true;
    }
  }
}
