import type { Ground, Vec3 } from '../contracts/bike.ts';
import { add, addScaled, cross, dot, scale, sub, unit, vec } from './math.ts';
import { TUNING } from './tuning.ts';

const UP = vec(0, 1, 0);
/** Rim points tried either side of the point facing the ground. */
const ARMS = 4;
const SPACING = (18 * Math.PI) / 180;
const COS = Array.from({ length: 2 * ARMS + 1 }, (_, i) => Math.cos((i - ARMS) * SPACING));
const SIN = Array.from({ length: 2 * ARMS + 1 }, (_, i) => Math.sin((i - ARMS) * SPACING));
/** Contacts within this depth of the deepest share the load: the tyre's give, m. */
const BLEND = 0.02;
/** Below this the suspension points too far from the ground normal to carry load. */
const MIN_ALIGN = 0.3;

export interface WheelContact {
  /** Compression that makes the wheel just touch, m. Negative = gap. */
  compression: number;
  point: Vec3;
  normal: Vec3;
  centre: Vec3;
  /** Depth at the compression that was passed in, m. */
  depth: number;
  /** False when the wheel meets the ground side-on or upside down. */
  sprung: boolean;
}

/**
 * Where a wheel touches the ground. A ray straight down would miss the front of
 * the wheel on a steep face, so the whole lower rim is tested against the
 * terrain, in the wheel's own plane and with a rounded tyre cross-section.
 *
 * @param mount wheel centre at zero compression
 * @param axis direction the wheel moves when compressed
 * @param axle unit vector to the wheel's left
 */
export function findWheelContact(
  ground: Ground, mount: Vec3, axis: Vec3, axle: Vec3, radius: number, guess: number,
): WheelContact {
  const tube = TUNING.tyre.crossSection;
  const hoop = radius - tube;
  let compression = guess;
  let out: WheelContact | null = null;

  for (let pass = 0; pass < 2; pass++) {
    const centre = addScaled(mount, axis, compression);
    const facing = scale(ground.normal(centre.x, centre.z), -1);
    const down = unit(addScaled(facing, axle, -dot(facing, axle)), scale(axis, -1));
    const ahead = cross(down, axle);

    const depths: number[] = [];
    const points: Vec3[] = [];
    const normals: Vec3[] = [];
    let best = 0;
    for (let i = 0; i < COS.length; i++) {
      const p = addScaled(addScaled(centre, down, hoop * COS[i]!), ahead, hoop * SIN[i]!);
      const n = ground.normal(p.x, p.z);
      const depth = tube - (p.y - ground.height(p.x, p.z)) * n.y;
      depths.push(depth);
      points.push(addScaled(p, n, -tube));
      normals.push(n);
      if (depth > depths[best]!) best = i;
    }

    // The true deepest point usually lies between two samples.
    let depth = depths[best]!;
    if (best > 0 && best < COS.length - 1) {
      const a = depths[best - 1]!;
      const b = depths[best + 1]!;
      const curve = 2 * depth - a - b;
      if (curve > 1e-9) depth += Math.min((b - a) ** 2 / (8 * curve), BLEND);
    }

    let point = vec(0, 0, 0);
    let normal = vec(0, 0, 0);
    let total = 0;
    for (let i = 0; i < COS.length; i++) {
      const w = Math.max(0, depths[i]! - depths[best]! + BLEND) ** 2;
      if (w === 0) continue;
      point = addScaled(point, points[i]!, w);
      normal = addScaled(normal, normals[i]!, w);
      total += w;
    }
    point = scale(point, 1 / total);
    normal = unit(normal, UP);

    const align = dot(normal, axis);
    const sprung = align >= MIN_ALIGN;
    out = { compression, point, normal, centre, depth: out ? out.depth : depth, sprung };
    if (!sprung) return out;
    const move = depth / align;
    compression += move;
    const shift = scale(axis, move);
    out = { ...out, compression, point: sub(add(point, shift), scale(normal, depth)), centre: add(centre, shift) };
  }
  return out!;
}
