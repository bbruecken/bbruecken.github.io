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
/**
 * Steeper than this (cosine to the ground normal) the wheel is taken to give along
 * a line tilted back towards the normal. Without that the suspension would turn
 * rigid in a tall wheelie, and the bike would stick at the angle where it does.
 */
const MIN_ALIGN = 0.45;
/** Beyond this the wheel is on its side or upside down, and just a solid part. */
const MAX_TILT = -0.25;

/** `axis` tilted towards `normal` until it is `MIN_ALIGN` along it. */
function givingAlong(axis: Vec3, normal: Vec3): Vec3 {
  const align = dot(normal, axis);
  if (align >= MIN_ALIGN) return axis;
  const across = unit(addScaled(axis, normal, -align), axis);
  return addScaled(scale(normal, MIN_ALIGN), across, Math.sqrt(1 - MIN_ALIGN ** 2));
}

export interface WheelContact {
  /** Compression that makes the wheel just touch, m. Negative = gap. */
  compression: number;
  point: Vec3;
  normal: Vec3;
  centre: Vec3;
  /** Direction the wheel gives in, and whether that was tilted off its own axis. */
  axis: Vec3;
  tilted: boolean;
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
 * @param ownAxis direction the wheel moves when compressed
 * @param axle unit vector to the wheel's left
 */
export function findWheelContact(
  ground: Ground, mount: Vec3, ownAxis: Vec3, axle: Vec3, radius: number, guess: number,
): WheelContact {
  const tube = TUNING.tyre.crossSection;
  const hoop = radius - tube;
  let compression = guess;
  let out: WheelContact | null = null;
  let axis = ownAxis;

  for (let pass = 0; pass < (axis === ownAxis ? 2 : 3); pass++) {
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

    const sprung = dot(normal, ownAxis) > MAX_TILT;
    if (sprung && !out) {
      axis = givingAlong(ownAxis, normal);
      if (axis !== ownAxis) {
        // Measured along the wrong line so far; start again along the right one.
        out = { compression, point, normal, centre, axis, tilted: true, depth, sprung };
        continue;
      }
    }
    const align = Math.max(0.2, dot(normal, axis));
    out = { compression, point, normal, centre, axis, tilted: axis !== ownAxis, depth: out ? out.depth : depth, sprung };
    if (!sprung) return out;
    // High above the ground with the fork nearly level, the full step would land the
    // next guess under some other piece of terrain.
    const move = Math.max(depth / align, -radius);
    compression += move;
    const shift = scale(axis, move);
    out = { ...out, compression, point: sub(add(point, shift), scale(normal, depth)), centre: add(centre, shift) };
  }
  return out!;
}
