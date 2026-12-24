/** Where bikes come down from a jump, over the range of speeds they arrive with. */
import type { MapDef } from '../src/contracts/map.ts';
import { TICK_HZ, type SimStep } from '../src/contracts/sim.ts';
import type { BuiltMap, Feature } from '../src/maps/build.ts';
import { rideMap, type Manner } from './maps-rider.ts';
import { bike, clamp, flying } from './sim-rider.ts';

const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** Holds nothing back for a jump; slows only for bends. */
export const GAS: Manner = { top: 40, sideways: 6.2, jumps: true, whoops: 14, over: Infinity };

export interface Landing {
  /** Speed at the lip, km/h, metres from the lip to the landing, and the ground's fall there (rise over run, + = downhill). */
  speed: number;
  far: number;
  fall: number;
  /** Speed into the ground, m/s. */
  hard: number;
  /** Nose up from the ground at the landing, degrees, and where a crash came, metres past the lip. */
  nose: number;
  crashAt: number;
  crash: string | null;
}

/** Down the middle of the lane over a lip at `kmh`, with `gas` held in the air, on for 4 s after. */
export function flyOver(map: MapDef, id: string, lip: number, kmh: number, assist = 0.5, gas = 0): Landing {
  const { route, ground } = map;
  const from = lip - 16;
  const b = bike(assist, ground, id);
  const start = route.at(from);
  const v = kmh / 3.6;
  b.start(0, 0.1);
  b.sim.reset({ x: start.x, y: ground.height(start.x, start.z), z: start.z }, start.heading);
  b.sim.launch({ x: v * Math.sin(start.heading), y: 0, z: v * Math.cos(start.heading) });
  const out: Landing = { speed: 0, far: 0, fall: 0, hard: 0, nose: 0, crashAt: 0, crash: null };
  let last: SimStep | null = null;
  let s = from;
  let up = false;
  let flown = 0;
  for (let i = 0; i < 6 * TICK_HZ; i++) {
    const { position: p, velocity } = b.sim.view;
    s = route.locate(p.x, p.z, s).s;
    if (s >= lip && !out.speed) out.speed = b.speed * 3.6;
    const air = flying(last);
    if (air && s > lip - 1 && !out.far) { up = true; flown++; }
    const aim = route.at(s + Math.max(6, b.speed));
    const error = wrap(Math.atan2(aim.x - p.x, aim.z - p.z) - Math.atan2(velocity.x, velocity.z));
    last = b.step(air ? { throttle: gas } : { steer: clamp(error * 1.5, -1, 1), throttle: clamp(0.15 + (v - b.speed) * 0.35, 0, 1) });
    if (up && !flying(last) && !out.far) {
      if (flown < 0.25 * TICK_HZ && s < lip + 3) { up = false; flown = 0; continue; }
      const n = ground.normal(p.x, p.z);
      out.far = s - lip;
      out.fall = (n.x * Math.sin(aim.heading) + n.z * Math.cos(aim.heading)) / n.y;
      out.nose = (b.pitch + Math.atan(out.fall)) * 180 / Math.PI;
      out.hard = -(velocity.x * n.x + velocity.y * n.y + velocity.z * n.z);
    }
    if (b.sim.view.crashed) { out.crash = b.sim.crashReason; out.crashAt = s - lip; break; }
  }
  return out;
}

/** Speeds, km/h, at which riders of each manner reach a lip on a lap. */
export function arrivals(built: BuiltMap, id: string, how: Manner, assist = 0.5): Map<Feature, number> {
  const seen = new Map<Feature, number>();
  rideMap(built, id, how, assist, 1, 0, (row) => {
    const [, s, , speed] = row.split(' ').map(parseFloat) as [number, number, number, number];
    for (const f of built.features) if (f.kind !== 'whoops' && !seen.has(f) && s >= f.lip - 0.5 && s < f.lip + 3) seen.set(f, speed * 3.6);
  });
  return seen;
}
