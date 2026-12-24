/** Bones that reach for things. */
import { Matrix4, Quaternion, Vector3 } from 'three';

const dir = new Vector3(), pole = new Vector3();

/**
 * The middle joint of a two-bone limb from `a` to `c`, bent towards `hint`.
 * Returns how much both bones must stretch to get there (1 = not at all).
 */
export function bendJoint(a: Vector3, c: Vector3, upper: number, lower: number, hint: Vector3, out: Vector3): number {
  dir.copy(c).sub(a);
  const reach = dir.length();
  const most = (upper + lower) * 0.999;
  const stretch = Math.max(1, reach / most);
  const u = upper * stretch, l = lower * stretch;
  const d = Math.max(reach, Math.abs(u - l) + 1e-4);
  dir.divideScalar(reach || 1);
  const along = (u * u - l * l + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, u * u - along * along));
  pole.copy(hint).sub(a);
  pole.addScaledVector(dir, -pole.dot(dir));
  if (pole.lengthSq() < 1e-8) pole.set(0, 0, 1).addScaledVector(dir, -dir.z);
  out.copy(a).addScaledVector(dir, along).addScaledVector(pole.normalize(), off);
  return stretch;
}

const x = new Vector3(), y = new Vector3(), z = new Vector3(), m = new Matrix4();

/** The turn that takes -Y along `down` and +Z as near to `front` as it goes. */
export function hang(down: Vector3, front: Vector3, out: Quaternion): Quaternion {
  y.copy(down).normalize().negate();
  z.copy(front).addScaledVector(y, -front.dot(y));
  if (z.lengthSq() < 1e-8) z.set(1, 0, 0).addScaledVector(y, -y.x);
  z.normalize();
  x.crossVectors(y, z);
  return out.setFromRotationMatrix(m.makeBasis(x, y, z));
}
/** The turn that takes +Z along `forward` and +Y as near to `up` as it goes. */
export function face(forward: Vector3, up: Vector3, out: Quaternion): Quaternion {
  z.copy(forward).normalize();
  y.copy(up).addScaledVector(z, -up.dot(z));
  if (y.lengthSq() < 1e-8) y.set(1, 0, 0).addScaledVector(z, -z.x);
  y.normalize();
  x.crossVectors(y, z);
  return out.setFromRotationMatrix(m.makeBasis(x, y, z));
}
