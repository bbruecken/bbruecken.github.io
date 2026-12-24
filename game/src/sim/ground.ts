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
  /** Lip angle is atan(2 * height / up): 18 degrees here, 22 on the double. */
  tabletop: { start: 150, up: 13.5, top: 11, down: 19, height: 2.2 },
  doubleTakeoff: { start: 240, up: 11, top: 0.5, down: 5, height: 2.2 },
  doubleLanding: { start: 256, up: 6, top: 1, down: 21, height: 2 },
  /** Half-circle to the left; the track then runs back along x = 2 * radius. */
  berm: { startZ: 340, radius: 22, height: 6, width: 10 },
  /** On the way back, one surface after another, from this z downwards. */
  surfaces: { startZ: 310, length: 45, order: ['hardpack', 'loam', 'sand', 'mud', 'grass'] },
  halfWidth: 7,
} as const;

/** Ever steeper up to `CREST` of the width, then rounded off until level at `END`. */
const CREST = 0.7;
const END = 1.15;
function bermProfile(u: number): number {
  if (u < CREST) return Math.max(0, u) ** 2;
  const past = Math.min(u, END) - CREST;
  return CREST ** 2 + 2 * CREST * past - (CREST / (END - CREST)) * past * past;
}

/** Straight with whoops, a tabletop and a double, a banked left U-turn, and a flat way back over every surface. */
export function createTestTrack(): Ground {
  const T = TEST_TRACK;
  const mounds: Mound[] = [T.tabletop, T.doubleTakeoff, T.doubleLanding];
  const whoopsEnd = T.whoops.start + T.whoops.spacing * T.whoops.count;

  const height = (x: number, z: number): number => {
    if (z > T.berm.startZ - 10) {
      // Distance outside the centre line; before the turn proper it is just -x.
      const dz = Math.max(0, z - T.berm.startZ);
      const out = Math.hypot(x - T.berm.radius, dz) - T.berm.radius;
      const bank = T.berm.height * bermProfile((out - 0.5) / T.berm.width);
      const fadeIn = smoothstep(T.berm.startZ - 10, T.berm.startZ + 8, z);
      const back = 1 - smoothstep(T.berm.width + 3, T.berm.width + 12, out);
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
    if (Math.abs(x) < T.halfWidth) return 'hardpack';
    if (Math.abs(x - 2 * T.berm.radius) >= T.halfWidth) return 'grass';
    return T.surfaces.order[Math.floor((T.surfaces.startZ - z) / T.surfaces.length)] ?? 'hardpack';
  };
  return groundFromHeight(height, surface);
}

/**
 * An endless left-hand corner around (radius, 0), starting at the origin along
 * +Z: flat, or with a banked outside. For measuring cornering speed.
 */
export function createCorner(banked: boolean, radius: number, surface: Surface): Ground {
  return groundFromHeight((x, z) => {
    const rise = clamp((Math.hypot(x - radius, z) - radius - 0.5) / 5, 0, 1.4);
    return banked ? 2 * rise * rise : 0;
  }, () => surface);
}
