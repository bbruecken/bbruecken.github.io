/** Dirt on the baby: painted into the colors of its own points, in patches, and washed off only where it is touched. */
import { Vector3, type BufferAttribute, type Mesh } from 'three';
import type { Mud } from '../render/mud.ts';
import { soiled, touched, type Wetting } from '../render/rinse.ts';
import { ZONES } from '../render/zones.ts';

/** It sits over the rear wheel, and gets what the back of the bike gets. */
const ZONE = ZONES.indexOf('rear');
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Blotches a few centimeters wide, 0 to 1. */
const blotch = (x: number, y: number, z: number) =>
  0.5 + 0.2 * (Math.sin(x * 45 + 2.1 * Math.sin(y * 31)) + Math.sin(y * 39 + 1.7 * Math.sin(z * 35 + 1)) + 0.5 * Math.sin(z * 67 + x * 51));

interface Piece { mesh: Mesh; color: BufferAttribute; plain: Float32Array; clean: Float32Array; spots: Float32Array }
const p = new Vector3();

export class Grubby {
  private pieces: Piece[];

  constructor(meshes: readonly Mesh[]) {
    this.pieces = meshes.map((mesh) => {
      const at = mesh.geometry.getAttribute('position'), color = mesh.geometry.getAttribute('color') as BufferAttribute;
      const spots = Float32Array.from({ length: at.count }, (_, i) => blotch(at.getX(i), at.getY(i), at.getZ(i)));
      // It gets on clean, however dirty the bike is.
      return { mesh, color, plain: Float32Array.from(color.array), clean: new Float32Array(at.count).fill(1), spots };
    });
  }

  /** Washes what is touched, where it is now in the world. */
  wash(by: Wetting): void {
    for (const { mesh, clean } of this.pieces) {
      const at = mesh.geometry.getAttribute('position');
      for (let i = 0; i < clean.length; i++) {
        p.fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld);
        if (touched(by, p.x, p.y, p.z)) clean[i] = 1;
      }
    }
  }

  /** New dirt, and how it all looks now. */
  soil(mud: Mud): void {
    const at = ZONE * 4, much = mud.cover[at + 3]!, wet = mud.wet[ZONE]!;
    // As on the bike: stored as seen on screen, and darker when wet.
    const tone = [0, 1, 2].map((c) => mud.cover[at + c]! ** 2 * (1.25 - 0.75 * wet));
    for (const { color, plain, clean, spots } of this.pieces) {
      for (let i = 0; i < clean.length; i++) {
        clean[i] = soiled(clean[i]!, mud, ZONE);
        const level = much * (1 - clean[i]!) * 1.1, spot = spots[i]!;
        const dirt = level > 0.01 ? Math.max(0.22 * level, 0.9 * smooth(0.98 - 0.62 * level, 1.1 - 0.62 * level, spot)) : 0;
        const [r, g, b] = [0, 1, 2].map((c) => plain[i * 3 + c]! + (tone[c]! - plain[i * 3 + c]!) * dirt) as [number, number, number];
        color.setXYZ(i, r, g, b);
      }
      color.needsUpdate = true;
    }
  }
}
