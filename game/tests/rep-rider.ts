/** Lets a scripted rider go round a real track on the real bike, and counts the rep. */
import type { BuiltMap } from '../src/maps/build.ts';
import type { TrickCounts } from '../src/tricks/scorer.ts';
import type { SimEvent } from '../src/contracts/sim.ts';
import { RunScorer } from '../src/tricks/scorer.ts';
import { RidingStyle } from '../src/tricks/style.ts';
import { rideMap, type Manner } from './maps-rider.ts';

export interface Earned { laps: { time: number; rep: number }[]; from: Record<string, number>; crash: string | null }

/** `every` so many seconds the scorer is told of a crash, which costs `DOWN` seconds; the rider itself rides on. */
const DOWN = 5;
export function earn(built: BuiltMap, bike: string, how: Manner, laps: number, every = Infinity, assist = 0.5): Earned {
  const out: Earned = { laps: [], from: {}, crash: null };
  let scorer = new RunScorer(), time = 0, next = every, carry: TrickCounts;
  const style = new RidingStyle();
  out.crash = rideMap(built, bike, how, assist, laps, -8, undefined, (step, b, input, lap) => {
    const { position: p, velocity: v } = b.sim.view;
    time += step.telemetry.dt;
    const fell = time > next;
    if (fell) {
      time += DOWN;
      next = time + every;
    }
    const seen: readonly SimEvent[] = fell ? [{ type: 'crash' }, { type: 'respawn' }] : step.events;
    const styled = style.step(step.telemetry, {
      x: p.x, z: p.z, vx: v.x, vz: v.z, body: b.sim.bodyRight, moving: Math.hypot(input.leanForward ?? 0, input.leanSide ?? 0),
    }, seen);
    const events = lap ? [...seen, { type: 'finish' as const, time, parTime: built.map.parTime }] : seen;
    for (const e of scorer.step({ ...step, events }, styled)) {
      const [key, n] = e.type === 'trick' ? [e.id, e.points] : e.type === 'banked' ? [`= ${e.reason}`, e.rep] : ['', 0];
      if (key) out.from[key] = (out.from[key] ?? 0) + n;
    }
    if (!lap) return;
    out.laps.push({ time: Math.round(time * 10) / 10, rep: scorer.banked });
    carry = scorer.carry;
    scorer = new RunScorer(carry);
    style.lap();
    next -= time;
    time = 0;
  }).crash;
  return out;
}
