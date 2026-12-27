/** The bunny hop: a quick pull and flick of the body, and nothing else, springs the bike off the ground. */
import { describe, expect, test } from 'vitest';
import type { RiderInput } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { createBikeSim, flatGround } from '../src/sim/index.ts';
import { RunScorer } from '../src/tricks/scorer.ts';
import { IDLE, MX250, testPowertrain } from './sim-fixture.ts';

if (MX250.powertrain.kind !== 'gas') throw new Error('fixture must be gas');
const engine = MX250.powertrain;

/** Rolls at `v` m/s for 0.8 s, then moves the body as `lean` says, by seconds from there. */
function go(v: number, lean: (t: number) => number, { assist = 0.25, more = {} as Partial<RiderInput>, seconds = 3 } = {}) {
  const sim = createBikeSim({ spec: MX250, ground: flatGround(), powertrain: testPowertrain(engine), assist });
  sim.launch({ x: 0, y: 0, z: v });
  const scorer = new RunScorer(), tricks: string[] = [];
  let hops = 0, air = 0, most = 0, rest = 0, up = 0;
  for (let i = 0; i < seconds * TICK_HZ; i++) {
    const t = i / TICK_HZ - 0.8;
    if (t < 0) rest = sim.view.position.y;
    const s = sim.step({ ...IDLE, throttle: v > 1 ? 0.15 : 0, ...(t < 0 ? {} : { ...more, leanForward: lean(t) }) });
    hops += s.events.filter((e) => e.type === 'hop').length;
    air = s.telemetry.frontGrounded || s.telemetry.rearGrounded ? 0 : air + 1 / TICK_HZ;
    most = Math.max(most, air);
    up = Math.max(up, sim.view.position.y - rest);
    for (const e of scorer.step(s)) if (e.type === 'trick') tricks.push(e.id);
  }
  return { hops, air: most, up, tricks, crashed: sim.view.crashed, end: sim.view.position };
}
const flick = (down: number, up = 0.3) => (t: number) => (t < down ? -1 : t < down + up ? 1 : 0);

describe('bunny hop', () => {
  test.each([[0, 0.25], [6, 0.25], [20, 0.25], [6, 0.5], [6, 1]])('down and up quickly at %d m/s, assist %d, lifts both wheels and lands well', (v, assist) => {
    for (const down of [0.1, 0.2, 0.35]) {
      const r = go(v, flick(down), { assist });
      expect(r).toMatchObject({ hops: 1, crashed: false });
      expect(r.air).toBeGreaterThan(0.4);
      expect(r.up).toBeGreaterThan(0.25);
      expect(r.up).toBeLessThan(0.6);
      expect(r.tricks).toContain('bunny-hop');
    }
  });

  test('holding the stick forward after the flick does not throw the bike over', () => {
    expect(go(10, flick(0.2, 5), { seconds: 4 })).toMatchObject({ hops: 1, crashed: false });
  });

  test('a stick that takes a moment through the middle, as a thumb does, still hops, a little lower', () => {
    const thumb = (across: number) => (t: number) => (t < 0.15 ? -1 : t < 0.15 + across ? -1 + (2 * (t - 0.15)) / across : t < 0.6 ? 1 : 0);
    const quick = go(6, thumb(0.05)), slower = go(6, thumb(0.2));
    expect([quick.hops, slower.hops]).toEqual([1, 1]);
    expect(slower.up).toBeLessThan(quick.up);
  });

  test('moving about slowly, letting go, or putting a wheelie down is no hop', () => {
    expect(go(6, flick(0.7)).hops).toBe(0);
    expect(go(6, (t) => (t < 0.2 ? -1 : 0)).hops).toBe(0);
    expect(go(6, (t) => (t < 0.2 ? -1 : t < 0.6 ? 0 : 1)).hops).toBe(0);
    expect(go(8, flick(1.2), { more: { throttle: 0.8 } }).hops).toBe(0);
  });

  test('wiggling the stick does not climb into the air', () => {
    const r = go(6, (t) => (Math.floor(t / 0.12) % 2 ? 1 : -1), { seconds: 5 });
    expect(r.crashed).toBe(false);
    expect(r.up).toBeLessThan(0.75);
  });

  test('is the same again from the same input', () => {
    expect(go(12, flick(0.2))).toEqual(go(12, flick(0.2)));
  });
});
