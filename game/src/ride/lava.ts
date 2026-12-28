/**
 * What lava does to riders, and the small volcano that erupts on a rhythm. No DOM.
 * Burning reaches the sim as a push, which recordings keep: a replay burns at the same tick without a clock.
 */
import type { Vec3 } from '../contracts/bike.ts';
import type { MapDef, Volcano } from '../contracts/map.ts';
import type { Push } from '../sim/bump.ts';

/** Seconds from one eruption to the next, how long one burns, and how long before it the smoke thickens. */
export const ERUPTION = { every: 8, burns: 2.8, warns: 1.7 } as const;
/** Fire stands this high over the crater, m, and this wide around it. */
const FIRE = { high: 16, wide: 5 };
/** The middle of a bike whose wheels stand in lava is no higher over it than this, m. */
const WHEELS = 0.55;
/** What tells the sim. */
export const BURN: Push = [0, 0, 0, 0, 0, 0, 3];

/** Seconds since the last eruption began, on a clock all riders share. */
export const sinceEruption = (clock: number): number => ((clock % ERUPTION.every) + ERUPTION.every) % ERUPTION.every;
/** 0 at rest, rising to 1 as the next eruption begins. */
export const warning = (clock: number): number => Math.max(0, 1 - (ERUPTION.every - sinceEruption(clock)) / ERUPTION.warns);

/** Over or in lava, whatever its height. */
export const overLava = (map: Pick<MapDef, 'waters' | 'ground'>, x: number, z: number): number | null => {
  for (const w of map.waters ?? [])
    if (w.kind === 'lava' && x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1 && map.ground.height(x, z) < w.level) return w.level;
  return null;
};

/** Whether a bike there, by its middle, is on fire. */
export function burns(map: Pick<MapDef, 'waters' | 'ground' | 'volcano'>, at: Vec3, clock: number): boolean {
  const level = overLava(map, at.x, at.z);
  if (level !== null && at.y < level + WHEELS) return true;
  const v = map.volcano;
  if (!v) return false;
  const away = Math.hypot(at.x - v.x, at.z - v.z);
  // Its glowing sides, and the fire over it.
  if (away < v.radius && at.y < v.base + v.height * (1 - away / v.radius) + WHEELS) return true;
  return away < FIRE.wide && at.y < v.base + v.height + FIRE.high && sinceEruption(clock) < ERUPTION.burns;
}

/** Tells when a rider has flown over the crater and landed. */
export class Crossing {
  private over = false;

  reset(): void { this.over = false; }

  step(v: Volcano | undefined, at: Vec3, flying: boolean, crashed: boolean): boolean {
    if (!v || crashed) this.over = false;
    else if (flying) this.over ||= Math.hypot(at.x - v.x, at.z - v.z) < v.radius * 0.6;
    else if (this.over) {
      this.over = false;
      return true;
    }
    return false;
  }
}

/** Whether one who lies there fell in lava or at the volcano, as far as another can tell. */
export const onFire = (map: Pick<MapDef, 'waters' | 'ground' | 'volcano'>, at: Vec3): boolean => {
  const level = overLava(map, at.x, at.z), v = map.volcano;
  return (level !== null && at.y < level + 1.2) || (!!v && Math.hypot(at.x - v.x, at.z - v.z) < v.radius + 3);
};
