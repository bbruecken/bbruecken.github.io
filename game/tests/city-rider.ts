/** Riding about away from a route: along ledges, over gaps between roofs. */
import type { MapDef, TrackPoint } from '../src/contracts/map.ts';
import type { CityLedge } from '../src/maps/city.ts';
import { TICK_HZ, type SimStep } from '../src/contracts/sim.ts';
import { createDecks } from '../src/sim/obstacles.ts';
import { bike, clamp, flying } from './sim-rider.ts';

const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** Follows a ledge end to end from 3 m before it. `off` is the farthest a wheel's line strayed, `share` how much of it was ridden on top. */
export function rideLedge(map: MapDef, id: string, ledge: CityLedge, assist = 0.5, aside = 0) {
  const { ground } = map;
  const pts = ledge.points;
  const [ax, az] = pts[0]!;
  const [bx, bz] = pts[1]!;
  const heading = Math.atan2(bx - ax, bz - az);
  const last = pts.at(-1)!;
  const before = pts.at(-2)!;
  const out = Math.hypot(last[0] - before[0], last[1] - before[1]);
  const path = [[ax - 3 * Math.sin(heading), az - 3 * Math.cos(heading)] as const, ...pts.map((p) => [p[0], p[1]] as const),
    [last[0] + ((last[0] - before[0]) * 6) / out, last[1] + ((last[1] - before[1]) * 6) / out] as const];
  const lengths = [0];
  for (let i = 1; i < path.length; i++) lengths.push(lengths[i - 1]! + Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]));
  const total = lengths.at(-1)!;
  const at = (s: number) => {
    let i = 1;
    while (i < path.length - 1 && lengths[i]! < s) i++;
    const t = clamp((s - lengths[i - 1]!) / (lengths[i]! - lengths[i - 1]!), 0, 1);
    return [path[i - 1]![0] + (path[i]![0] - path[i - 1]![0]) * t, path[i - 1]![1] + (path[i]![1] - path[i - 1]![1]) * t] as const;
  };
  const topAt = (s: number) => {
    let i = 1;
    while (i < pts.length - 1 && lengths[i + 1]! < s) i++;
    const t = clamp((s - lengths[i]!) / (lengths[i + 1]! - lengths[i]!), 0, 1);
    return pts[i - 1]![2] + (pts[i]![2] - pts[i - 1]![2]) * t;
  };
  const b = bike(assist, ground, id);
  const [x0, z0] = path[0]!;
  b.sim.reset({ x: x0 + aside * Math.cos(heading), y: ground.height(x0, z0), z: z0 - aside * Math.sin(heading) }, heading);
  let s = 0;
  let off = 0;
  let t = 0;
  let stick = 0;
  let low = Infinity;
  for (; t < 90 && s < total - 6.5 && !b.sim.view.crashed; t += 1 / TICK_HZ) {
    const { position: p, velocity: v } = b.sim.view;
    let best = Infinity;
    for (let q = s - 0.2; q < s + 1; q += 0.02) {
      const [x, z] = at(q);
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < best) [best, s] = [d, Math.max(s, q)];
    }
    if (s > 3) off = Math.max(off, best);
    // Both wheels on it: how high the bike is above its top.
    if (s > 3 + lengths[2]! - lengths[1]! + 1 && s < lengths.at(-3)! - 1) low = Math.min(low, p.y - topAt(s));
    if (s > 7 && s < total - 13 && best > ledge.width / 2 + 0.3) break;
    const [tx, tz] = at(s + 1 + b.speed * 0.45);
    const way = b.speed > 1 ? Math.atan2(v.x, v.z) : heading;
    const error = wrap(Math.atan2(tx - p.x, tz - p.z) - way);
    stick += (clamp(error * 2.2, -1, 1) - stick) * 0.1;
    b.step({ steer: b.speed < 1 ? 0 : stick, throttle: clamp(0.15 + (ledge.speed - b.speed) * 0.35, 0, 0.6), rearBrake: clamp((b.speed - ledge.speed - 0.5) * 0.4, 0, 1) });
  }
  return { done: s >= total - 6.6, share: Math.round((100 * s) / total) / 100, off: Math.round(off * 100) / 100, low: Math.round(low * 100) / 100, crash: b.sim.crashReason, time: Math.round(t * 10) / 10, speed: b.speed };
}

/** Rides straight from a point at up to `speed`, over whatever is there, and says where the bike was when. */
export function rideLine(map: MapDef, id: string, from: TrackPoint, distance: number, speed: number, assist = 0.5) {
  const { ground } = map;
  const decks = createDecks(ground, ground.solids!);
  const b = bike(assist, ground, id);
  b.sim.reset({ x: from.x, y: decks(99).height(from.x, from.z), z: from.z }, from.heading);
  const [dx, dz] = [Math.sin(from.heading), Math.cos(from.heading)];
  let along = 0;
  let last: SimStep | null = null;
  const airs: { from: number; to: number; speed: number; landedOn: number; hard: number }[] = [];
  let up: { from: number; speed: number } | null = null;
  let falling = 0;
  for (let t = 0; t < 40 && along < distance && !b.sim.view.crashed; t += 1 / TICK_HZ) {
    const { position: p, velocity } = b.sim.view;
    along = (p.x - from.x) * dx + (p.z - from.z) * dz;
    const off = (p.x - from.x) * dz - (p.z - from.z) * dx;
    const error = wrap(from.heading - Math.atan2(velocity.x, velocity.z)) - clamp(off * 0.06, -0.2, 0.2);
    const air = flying(last);
    if (air) {
      up ??= { from: along, speed: b.speed };
      falling = -velocity.y;
    }
    else if (up) {
      if (along - up.from > 2) airs.push({ from: Math.round(up.from * 10) / 10, to: Math.round(along * 10) / 10, speed: Math.round(up.speed * 10) / 10, landedOn: Math.round((p.y - 0.9) * 10) / 10, hard: Math.round(falling * 10) / 10 });
      up = null;
    }
    last = b.step(air ? {} : { steer: b.speed < 2 ? 0 : clamp(error * 1.5, -1, 1), throttle: clamp(0.15 + (speed - b.speed) * 0.35, 0, b.speed < 3 ? 0.5 : 1), rearBrake: clamp((b.speed - speed - 1) * 0.3, 0, 0.6), leanForward: b.speed < 3 ? 0.6 : 0 });
  }
  return { along: Math.round(along), crash: b.sim.crashReason, airs, speed: b.speed, position: b.sim.view.position };
}
