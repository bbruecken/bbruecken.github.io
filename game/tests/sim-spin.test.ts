/** All the way round, and laid flat: the 360 and the scrub, on a jump big enough for them. */
import { expect, test } from 'vitest';
import type { RiderInput } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { groundFromHeight } from '../src/sim/index.ts';
import { TrickDetector } from '../src/tricks/detector.ts';
import { bike, cruise, DEG, FULL } from './sim-rider.ts';

const LIP = 40;
/** A ramp, a gap and a long landing. */
const ground = groundFromHeight((_x, z) => {
  if (z < LIP - 14) return 0;
  if (z < LIP) return 4.2 * ((z - LIP + 14) / 14) ** 2;
  return Math.max(0, z < LIP + 14 ? 4.2 : 4.2 - 0.42 * (z - LIP - 14));
}, () => 'loam');

function jump(id: string, assist: number, speed: number, ask: (air: number, left: number) => Partial<RiderInput>) {
  const once = (flight: number) => {
    const b = bike(assist, ground, id), detector = new TrickDetector();
    b.start(4, speed);
    const r = { tricks: [] as string[], crash: null as string | null, air: 0, turned: 0, roll: 0, off: 0 };
    let landed = 0;
    for (let i = 0; i < 9 * TICK_HZ && landed < 1.5 && !b.sim.view.crashed; i++) {
      const { z } = b.sim.view.position, flying = z > LIP && landed === 0;
      const step = b.step({ throttle: cruise(b, speed), ...(flying ? { throttle: 0, ...ask(r.air, flight - r.air) } : {}) }), t = step.telemetry;
      r.tricks.push(...detector.step(step).map((x) => x.id));
      if (z > LIP && !t.frontGrounded && !t.rearGrounded && landed === 0) {
        r.air += 1 / TICK_HZ;
        r.turned += (t.yawRate / TICK_HZ) / DEG;
        r.roll = Math.max(r.roll, Math.abs(t.roll) / DEG);
        r.off = t.yawOffset / DEG;
      } else if (r.air > 0.3) landed += 1 / TICK_HZ;
    }
    r.crash = b.sim.crashReason;
    return r;
  };
  return once(once(99).air);
}
const ids = [...BIKES.keys()];
const ROUND = { steer: 1, leanSide: 1, rearBrake: 1 };

test.each(ids)('%s: both sticks to a side with the rear brake go round once, held or let go past half way', (id) => {
  for (const assist of [0.25, 0.5, 1])
    for (const side of [1, -1]) {
      const all = { steer: side, leanSide: side, rearBrake: 1 };
      for (const [what, ask] of [['held', () => all], ['let go after it', (air: number) => (air < 0.75 ? all : {})]] as const) {
        const r = jump(id, assist, 19, ask);
        expect(r.crash, `${what}, assist ${assist}`).toBeNull();
        expect(r.tricks, `${what}, assist ${assist}`).toContain('spin-360');
      }
    }
}, 120_000);

/** From four 360s ridden in Pro: the body's stick comes round from the front in 0.3 s, and the brake may be let go once it turns. */
test.each(ids)('%s: a thumb that takes its time still goes round once and lands straight', (id) => {
  for (const assist of [0.25, 0.5])
    for (const side of [1, -1])
      for (const [what, brake, hold] of [['held', 9, 9], ['let go half way', 9, 0.75], ['only the brake let go', 0.5, 9]] as const) {
        const r = jump(id, assist, 20, (air) => (air > hold ? {} :
          { steer: side, leanSide: side * Math.min(1, air / 0.35), leanForward: Math.max(0, 1 - air / 0.35), rearBrake: air < brake ? 1 : 0 }));
        const told = `${what}, assist ${assist}, side ${side}, ${JSON.stringify(r)}`;
        expect.soft(r.crash, told).toBeNull();
        expect.soft(r.tricks, told).toContain('spin-360');
        expect.soft(Math.abs(r.off), told).toBeLessThan(15);
      }
}, 120_000);

/** In Pro every upgraded bike went over past saving on a long jump, and nothing brought it back. */
test.each(ids)('%s: a full whip comes back from any jump, in every mode, as it comes and with every upgrade', (id) => {
  for (const bike of [id, id + FULL])
    for (const assist of [0, 0.25, 0.5, 1])
      for (const speed of [13, 20])
        for (const [until, lean] of [[0, 0], [0.35, 0], [0.35, -0.6], [0.8, 0.5]] as const) {
          const r = jump(bike, assist, speed, (_air, left) => (left > until ? { steer: -1, leanSide: -Math.sqrt(1 - lean * lean), leanForward: lean } : {}));
          const told = `${bike}, assist ${assist}, ${speed} m/s, until ${until}, body ${lean}, ${JSON.stringify(r)}`;
          expect.soft(r.crash, told).toBeNull();
          expect.soft(r.roll, told).toBeLessThan(66);
          expect.soft(Math.abs(r.off), told).toBeLessThan(35);
        }
}, 120_000);

test.each(ids)('%s: let go early it comes back, and without the brake it is the whip it always was', (id) => {
  for (const assist of [0.25, 0.5, 1]) {
    const back = jump(id, assist, 19, (air) => (air < 0.3 ? ROUND : {}));
    expect(back.crash, `back ${JSON.stringify(back)} ${assist}`).toBeNull();
    expect(Math.abs(back.turned)).toBeLessThan(60);
    const whip = jump(id, assist, 19, (_air, left) => (left > 0.7 ? { steer: 1, leanSide: 1 } : {}));
    expect(whip.tricks).not.toContain('spin-360');
  }
}, 120_000);

test.each(ids)('%s: on a jump too short for it nobody is turned across', (id) => {
  for (const assist of [0.25, 0.5, 1]) {
    const r = jump(id, assist, 7.5, (_air, left) => (left > 0.3 ? ROUND : {}));
    expect(r.crash, `assist ${assist}, air ${r.air}`).toBeNull();
    expect(r.air).toBeLessThan(1);
    expect(r.tricks).not.toContain('spin-360');
  }
}, 120_000);

test.each(ids)('%s: the sticks apart with the rear brake lay it flat, and it comes back up', (id) => {
  for (const assist of [0.25, 0.5, 1])
    for (const side of [1, -1])
      for (const until of [0, 0.35]) {
        const r = jump(id, assist, 17, (_air, left) => (left > until ? { steer: side, leanSide: -side, rearBrake: 1 } : {}));
        expect(r.crash, `assist ${assist}`).toBeNull();
        expect(r.tricks, `assist ${assist}`).toContain('scrub');
      }
}, 120_000);
