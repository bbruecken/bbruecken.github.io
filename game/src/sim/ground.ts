import type { Ground, Surface, Vec3 } from '../contracts/bike.ts';
import { clamp, smoothstep } from './math.ts';

/** Makes a Ground from a height function; normals come from its slope. */
export function groundFromHeight(
  height: (x: number, z: number) => number,
  surface: (x: number, z: number) => Surface,
): Ground {
  const E = 0.02;
  return {
    height,
    surface,
    normal(x, z): Vec3 {
      const dx = (height(x + E, z) - height(x - E, z)) / (2 * E);
      const dz = (height(x, z + E) - height(x, z - E)) / (2 * E);
      const l = Math.hypot(dx, 1, dz);
      return { x: -dx / l, y: 1 / l, z: -dz / l };
    },
  };
}

/** Flat, or a constant slope (rise per metre) along +Z. */
export function flatGround(surface: Surface = 'hardpack', slope = 0): Ground {
  return groundFromHeight((_x, z) => slope * z, () => surface);
}

/** A mound with curved faces: gentle at the foot, steepest at the lips. */
export interface Mound { start: number; up: number; top: number; down: number; height: number }
export function moundHeight(m: Mound, z: number): number {
  const s = z - m.start;
  if (s <= 0 || s >= m.up + m.top + m.down) return 0;
  if (s < m.up) return m.height * (s / m.up) ** 2;
  if (s <= m.up + m.top) return m.height;
  return m.height * ((m.up + m.top + m.down - s) / m.down) ** 2;
}

/** Layout of the test track, in metres along +Z from the start at the origin. */
export const TEST_TRACK = {
  whoops: { start: 50, spacing: 4, count: 10, height: 0.45 },
  /** Lip angle atan(2 * 2.2 / 9), about 26 degrees. */
  tabletop: { start: 150, up: 9, top: 13, down: 11, height: 2.2 },
  doubleTakeoff: { start: 240, up: 9, top: 0.5, down: 3.5, height: 2.2 },
  doubleLanding: { start: 259, up: 3.5, top: 0.5, down: 11, height: 2.2 },
  /** Half-circle to the left; the track then runs back along x = 2 * radius. */
  berm: { startZ: 340, radius: 22, height: 2.2, width: 6 },
  halfWidth: 7,
} as const;

/** Straight with whoops, a tabletop and a double, then a banked left U-turn. */
export function createTestTrack(): Ground {
  const T = TEST_TRACK;
  const mounds: Mound[] = [T.tabletop, T.doubleTakeoff, T.doubleLanding];
  const whoopsEnd = T.whoops.start + T.whoops.spacing * T.whoops.count;

  const height = (x: number, z: number): number => {
    if (z > T.berm.startZ - 10) {
      // Distance outside the centre line; before the turn proper it is just -x.
      const dz = Math.max(0, z - T.berm.startZ);
      const out = Math.hypot(x - T.berm.radius, dz) - T.berm.radius;
      const rise = clamp((out - 0.5) / T.berm.width, 0, 1);
      const bank = rise * rise * T.berm.height;
      const fadeIn = smoothstep(T.berm.startZ - 10, T.berm.startZ + 8, z);
      const back = 1 - smoothstep(T.berm.width + 3, T.berm.width + 8, out);
      return bank * fadeIn * back;
    }
    const lane = 1 - smoothstep(T.halfWidth, T.halfWidth + 4, Math.abs(x));
    if (lane === 0) return 0;
    let h = 0;
    if (z > T.whoops.start && z < whoopsEnd)
      h = 0.5 * T.whoops.height * (1 - Math.cos((2 * Math.PI * (z - T.whoops.start)) / T.whoops.spacing));
    for (const m of mounds) h = Math.max(h, moundHeight(m, z));
    return h * lane;
  };

  const surface = (x: number, z: number): Surface => {
    if (z > T.berm.startZ - 10) {
      const out = Math.hypot(x - T.berm.radius, Math.max(0, z - T.berm.startZ)) - T.berm.radius;
      return Math.abs(out) < T.berm.width + 2 ? 'loam' : 'grass';
    }
    const onLane = Math.abs(x) < T.halfWidth || Math.abs(x - 2 * T.berm.radius) < T.halfWidth;
    return onLane ? 'hardpack' : 'grass';
  };
  return groundFromHeight(height, surface);
}

export type CornerShape = 'flat' | 'berm' | 'rut';

/**
 * An endless left-hand corner around (radius, 0), starting at the origin along
 * +Z: flat, with a banked outside, or with a wheel-wide rut on the line.
 */
export function createCorner(shape: CornerShape, radius: number, surface: Surface): Ground {
  const height = (x: number, z: number): number => {
    const out = Math.hypot(x - radius, z) - radius;
    if (shape === 'berm') {
      const rise = clamp((out - 0.5) / 5, 0, 1.4);
      return 2 * rise * rise;
    }
    if (shape === 'rut') {
      const across = clamp(out / RUT.halfWidth, -1, 1);
      return -RUT.depth * (1 - across * across) ** 2;
    }
    return 0;
  };
  return groundFromHeight(height, () => surface);
}
const RUT = { depth: 0.2, halfWidth: 0.65 };
