/**
 * Where each prop is drawn, so that one of them can be moved or hidden without
 * touching the rest: a place in an instanced mesh, or a run of corners in a merged one.
 */
import { InstancedMesh, Matrix4, Vector3, type BufferAttribute, type BufferGeometry } from 'three';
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

  /** Puts it somewhere else; `null` hides it. */
  put(prop: Prop, at: Matrix4 | null): void {
    for (const s of this.slots.get(prop) ?? []) {
      if ('mesh' in s) {
        s.mesh.setMatrixAt(s.i, s.shadow || !at ? GONE : at);
        this.changed(s, at);
        continue;
      }
      const position = s.geometry.getAttribute('position') as BufferAttribute;
      const normal = s.geometry.getAttribute('normal') as BufferAttribute;
      s.whole ??= Float32Array.from([
        ...position.array.slice(s.from * 3, (s.from + s.count) * 3), ...normal.array.slice(s.from * 3, (s.from + s.count) * 3)]);
      m.multiplyMatrices(at ?? GONE, s.back);
      for (let i = 0; i < s.count; i++) {
        p.fromArray(s.whole, i * 3).applyMatrix4(m);
        position.setXYZ(s.from + i, p.x, p.y, p.z);
        if (!at) continue;
        p.fromArray(s.whole, (s.count + i) * 3).transformDirection(m);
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
