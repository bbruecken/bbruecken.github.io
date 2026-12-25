/**
 * Riding a wheelie into something low: the front wheel is already above it, the skid plate and
 * the rear wheel meet its edge like a ramp, and bike and rider go up and over it. What the front
 * wheel does not clear is left to obstacles.ts, and so is everything met on two wheels.
 */
import { TICK_HZ } from '../contracts/sim.ts';
import type { Ground, Quat, Solid, Solids, Vec3 } from '../contracts/bike.ts';
import { smash } from './breaks.ts';
import { addScaled, clamp, dot, rotate, scale, unit, vec } from './math.ts';
import { OBSTACLES, topOver } from './obstacles.ts';
import { TUNING } from './tuning.ts';

const DT = 1 / TICK_HZ;
const G = TUNING.gravity;
const UP: Vec3 = { x: 0, y: 1, z: 0 };

/** Changed by `step`. */
export interface Climber {
  bikePosition: Vec3;
  bikeVelocity: Vec3;
  riderVelocity: Vec3;
  /** In bike axes. */
  spin: Vec3;
  /** Of the rear suspension, m. */
  compression: number;
}

interface Setup {
  mass: number;
  riderMass: number;
  /** About the line across the bike, kg·m². */
  pitchInertia: number;
  radius: number;
  travel: number;
  /** In the spring, J. */
  stored(compression: number): number;
}

/** A thing that breaks is known by its number: shoved along, it is still the same. */
const keyOf = (s: Solid): Solid | number => s.thing ?? s;

/** Where a level line from `p` along `d` comes in over a solid and leaves it, m; null if it passes by. */
function across(s: Solid, p: Vec3, d: Vec3, wider: number): [number, number] | null {
  const x = p.x - s.x, z = p.z - s.z;
  if (s.shape !== 'box') {
    const r = s.radius + wider;
    const b = x * d.x + z * d.z, c = x * x + z * z - r * r;
    if (b * b < c) return null;
    const half = Math.sqrt(b * b - c);
    return [-b - half, -b + half];
  }
  const sin = Math.sin(s.heading), cos = Math.cos(s.heading);
  let from = -Infinity, to = Infinity;
  for (const [at, goes, reach] of [
    [x * cos - z * sin, d.x * cos - d.z * sin, s.radius + wider],
    [x * sin + z * cos, d.x * sin + d.z * cos, s.half + wider],
  ] as const) {
    if (Math.abs(goes) < 1e-6) {
      if (Math.abs(at) > reach) return null;
      continue;
    }
    const a = (-reach - at) / goes, b = (reach - at) / goes;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  return from < to ? [from, to] : null;
}

function covers(s: Solid, x: number, z: number): boolean {
  const rx = x - s.x, rz = z - s.z;
  if (s.shape !== 'box') return rx * rx + rz * rz < s.radius * s.radius;
  const sin = Math.sin(s.heading), cos = Math.cos(s.heading);
  return Math.abs(rx * cos - rz * sin) < s.radius && Math.abs(rx * sin + rz * cos) < s.half;
}

export function createClimbs(solids: Solids, setup: Setup) {
  const { mass, riderMass, pitchInertia, radius } = setup;
  const whole = mass + riderMass;
  /** What is being gone over: whether the rear wheel has met it, and how much higher it is than where that came from, m. */
  const held = new Map<Solid | number, { met: boolean; high: number }>();
  /** Seconds left in which legs and springs still take out what is left of the lift. */
  let settling = 0;

  const near = (x: number, z: number): readonly Solid[] => {
    const all = solids.near(x, z);
    return held.size === 0 ? all : all.filter((s) => !held.has(keyOf(s)));
  };

  /** The ground with the tops of what is being gone over, for a wheel with its middle at height `y`. */
  function over(ground: Ground, y: number): Ground {
    if (held.size === 0) return ground;
    const top = (x: number, z: number): number => {
      let high = -Infinity;
      for (const s of solids.near(x, z)) if (held.has(keyOf(s)) && covers(s, x, z)) high = Math.max(high, topOver(s, x, z));
      // Lower than that the wheel comes up out of it bit by bit.
      return high > y ? -Infinity : Math.min(high, y - radius + TUNING.climb.give);
    };
    return {
      height: (x, z) => Math.max(ground.height(x, z), top(x, z)),
      normal: (x, z) => (top(x, z) > ground.height(x, z) ? UP : ground.normal(x, z)),
      surface: (x, z) => (top(x, z) > ground.height(x, z) ? 'concrete' : ground.surface(x, z)),
    };
  }

  /**
   * One tick. `front` and `rear` are the middles of the wheels; `wheelie` says the front is up and the rear
   * on the ground; `nose` is the bike's angle, `back` how far the stick is back. True when `c` was changed.
   */
  function step(c: Climber, q: Quat, ground: Ground, front: Vec3, rear: Vec3, wheelie: boolean, nose: number, back: number): boolean {
    const C = TUNING.climb;
    const v = c.bikeVelocity, level = Math.hypot(v.x, v.z);
    if (!wheelie && held.size === 0) return false;
    const ahead = rotate(q, vec(0, 0, 1));
    const d = unit(level > 0.5 ? vec(v.x, 0, v.z) : vec(ahead.x, 0, ahead.z), vec(0, 0, 1));
    // What the rear wheel stands on may itself be the top of something.
    const base = Math.max(ground.height(rear.x, rear.z), rear.y - radius);
    const close = solids.near(c.bikePosition.x, c.bikePosition.z);

    let slower = 0;
    for (const s of close) {
      const key = keyOf(s);
      if (held.has(key) || s.shape === 'ball') continue;
      const way = across(s, front, d, C.beside);
      if (!way || way[1] < 0 || way[0] > radius + C.ahead + level * 2 * DT) continue;
      // At its near edge: one that slopes up from the ground is ridden like any slope.
      const at = way[0] + 0.05;
      const top = topOver(s, front.x + d.x * at, front.z + d.z * at);
      const high = top - base, room = front.y - top;
      // Wheels climb low ledges by themselves.
      if (high < (s.deck ? radius - OBSTACLES.climbs : C.least) || s.bottom > front.y || room < -C.clip) continue;
      // It takes speed to get up there.
      if (level * level < C.speed * 2 * G * high) continue;
      held.set(key, { met: false, high });
      if (room < 0) slower += (C.clipped * -room) / C.clip;
    }
    if (held.size === 0) {
      settling = 0;
      return false;
    }

    let need = 0, soon = Infinity, aside = 0, soft = 1;
    const seen = new Set<Solid | number>();
    for (const s of close) {
      const key = keyOf(s), it = held.get(key);
      if (!it) continue;
      const way = across(s, rear, d, C.beside);
      const nose = across(s, front, d, 0.3);
      if ((!way || way[1] < -radius) && (!nose || nose[1] < -radius)) continue;
      seen.add(key);
      const straight = across(s, rear, d, C.track);
      if (!straight) {
        // Only the side of the bike would touch it: a push the other way.
        if (way && way[0] < 1 && way[1] > 0) aside = Math.sign((s.x - rear.x) * d.z - (s.z - rear.z) * d.x) || 1;
        continue;
      }
      if (straight[1] < 0) continue;
      const at = clamp(0, straight[0] + 0.02, straight[1]);
      const top = topOver(s, rear.x + d.x * at, rear.z + d.z * at);
      const short = top + radius + C.over - rear.y;
      const h = clamp(short, 0, radius);
      const reach = Math.sqrt(Math.max(0, radius * radius - (radius - h) ** 2));
      const far = Math.max(0, straight[0] - reach);
      if (!it.met && far < level * DT + 0.02) {
        it.met = true;
        slower += C.bump + C.taller * it.high;
        if (s.thing !== undefined && solids.breakage) {
          const lost = smash(solids.breakage, s, scale(v, C.blow), scale(d, -1), whole);
          slower += lost * C.takes;
        }
      }
      if (short > 0 && far < C.from) {
        need = Math.max(need, short);
        soon = Math.min(soon, far);
        if (s.thing !== undefined) soft = C.soft;
      }
    }
    for (const key of held.keys()) if (!seen.has(key)) held.delete(key);

    const { x: sx, y: sy, z: sz } = c.spin;
    const energy = () => 0.5 * mass * dot(c.bikeVelocity, c.bikeVelocity) + 0.5 * riderMass * dot(c.riderVelocity, c.riderVelocity)
      + 0.5 * pitchInertia * c.spin.x ** 2 + setup.stored(c.compression);
    const before = energy();
    let changed = false;
    const raise = (by: number) => {
      c.bikeVelocity = addScaled(c.bikeVelocity, UP, by);
      c.riderVelocity = addScaled(c.riderVelocity, UP, by);
      changed = true;
    };
    if (need > 0) {
      // Just quick enough to be up there in time, but never thrown.
      const wanted = clamp(need / Math.max(soon / Math.max(level, 1), 2 * DT), Math.min(C.leaves, 0.6 + Math.sqrt(2 * G * need)), C.most) * soft;
      if (v.y < wanted) raise(Math.min(wanted - v.y, C.push * DT));
      else if (v.y > C.most) raise(Math.max(C.most - v.y, -C.settle * DT));
      c.compression = Math.max(c.compression, Math.min(C.shock * setup.travel, c.compression + C.squeeze * DT));
      settling = C.settles;
    } else if (settling > 0) {
      // On top: legs and springs take the rest of it.
      if (v.y > C.leaves) raise(Math.max(C.leaves - v.y, -C.settle * DT));
    }
    settling -= DT;
    if (settling > 0) {
      // The rear comes up under the bike, and the nose down to a little above level.
      const wanted = clamp((nose - C.nose[0]! - back * C.nose[1]!) * C.levels, -0.5, C.tips);
      c.spin = vec(sx + (wanted - sx) * (1 - Math.exp(-C.quick * DT)), sy, sz);
      changed = true;
    }
    if (aside !== 0) {
      const left = vec(d.z, 0, -d.x);
      const by = clamp(-aside * C.aside - dot(c.bikeVelocity, left), -C.shove * DT, C.shove * DT);
      if (by * -aside > 0) {
        c.bikeVelocity = addScaled(c.bikeVelocity, left, by);
        c.riderVelocity = addScaled(c.riderVelocity, left, by);
        changed = true;
      }
    }
    const more = energy() - before;
    // Paid for with speed, and as the edge rounds off into the top most of what is left over is speed again.
    slower += (more > 0 ? more : C.back * more) / (whole * Math.max(level, 2));
    if (slower !== 0) {
      const now = Math.hypot(c.bikeVelocity.x, c.bikeVelocity.z);
      const keep = Math.max(0, 1 - Math.min(slower, 0.4 * now) / Math.max(now, 1e-6));
      c.bikeVelocity = vec(c.bikeVelocity.x * keep, c.bikeVelocity.y, c.bikeVelocity.z * keep);
      c.riderVelocity = vec(c.riderVelocity.x * keep, c.riderVelocity.y, c.riderVelocity.z * keep);
      changed = true;
    }
    return changed;
  }

  return {
    /** What there is to run into: all but what is being gone over. */
    solids: { all: solids.all, near, get breakage() { return solids.breakage; } } as Solids,
    over, step,
    reset(): void {
      held.clear();
      settling = 0;
    },
    get busy() { return held.size > 0; },
  };
}
