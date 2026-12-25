/** Hears solid things go by close at speed. Reads positions only. */
import type { Solid, Vec3 } from '../contracts/bike.ts';
import type { Hit } from './mapping.ts';

/** Slower than this nothing whooshes, m/s; further off than this neither, m. */
const FROM = 11;
const CLOSE = 1.8;
/** Between two, and before the same thing sounds again, s. */
const GAP = 0.12;
const AGAIN = 1;

export function createPasser() {
  let now = 0;
  let last = -Infinity;
  const heard = new WeakMap<Solid, number>();
  /** `near` is what stands round about; the answer is the closest thing just gone by, if any. */
  return (near: readonly Solid[], at: Vec3, velocity: Vec3, dt: number): Hit | null => {
    now += dt;
    const speed = Math.hypot(velocity.x, velocity.z);
    if (!(speed >= FROM) || now - last < GAP) return null;
    const fx = velocity.x / speed, fz = velocity.z / speed;
    let best: Solid | null = null, strength = 0, pan = 0;
    for (const s of near) {
      const dx = s.x - at.x, dz = s.z - at.z;
      // Abreast of it since the last frame.
      const ahead = dx * fx + dz * fz;
      if (ahead > 0 || ahead < -speed * dt) continue;
      // Too low to hear, or high overhead.
      if (s.top - s.bottom < 0.4 || s.top < at.y - 0.3 || s.bottom > at.y + 1.5) continue;
      // Positive is to the left.
      const aside = dx * fz - dz * fx;
      let wide = s.radius;
      if (s.shape === 'box') {
        const across = Math.abs(Math.sin(s.heading) * fz - Math.cos(s.heading) * fx);
        wide = s.half * across + s.radius * Math.sqrt(1 - Math.min(1, across * across));
      }
      const gap = Math.max(0, Math.abs(aside) - wide);
      const loud = Math.min(1, (speed - FROM + 4) / 18) * (1 - gap / CLOSE);
      if (loud <= strength || now - (heard.get(s) ?? -Infinity) < AGAIN) continue;
      best = s;
      strength = loud;
      pan = aside > 0 ? -0.7 : 0.7;
    }
    if (!best) return null;
    heard.set(best, now);
    last = now;
    return { kind: 'whoosh', strength, pan };
  };
}
