/** Clean stick steps: a bike turns quickest at low speed and gets heavier with speed, but always answers at once. */
import { afterAll, expect, test } from 'vitest';
import type { Surface } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { DEFAULT_ASSIST, flatGround } from '../src/sim/index.ts';
import { bike, cruise, DEG } from './sim-rider.ts';

const measured: string[] = [];
afterAll(() => console.log(['Stick steps:', ...measured].join('\n  ')));

function turnIn(kmh: number, steer: number, id = 'bike-gas-125', assist: number = DEFAULT_ASSIST, surface: Surface = 'hardpack', gas?: number) {
  const b = bike(assist, flatGround(surface), id);
  const v = kmh / 3.6;
  b.start(0, v);
  for (let i = 0; i < TICK_HZ; i++) b.step({ throttle: cruise(b, v) });
  const yaw: number[] = [];
  let seen = -1;
  let turned = 0;
  let half = 0;
  let lean = 0;
  for (let i = 0; i < 4 * TICK_HZ && !b.sim.view.crashed; i++) {
    const { telemetry: t } = b.step({ steer, throttle: gas ?? cruise(b, v) });
    yaw.push(t.yawRate / DEG);
    lean = -t.roll / DEG;
    turned += t.yawRate / DEG / TICK_HZ;
    if (i === TICK_HZ / 2) half = turned;
    // The bars move, or the bike leans, by an amount a rider can see.
    if (seen < 0 && (Math.abs(b.sim.view.steerAngle) > 1.5 * DEG || Math.abs(lean) > 2)) seen = i / TICK_HZ;
  }
  const last = yaw.slice(-TICK_HZ);
  const rate = last.reduce((a, c) => a + c, 0) / last.length;
  return {
    rate, seen, half, lean, crash: b.sim.crashReason,
    radius: b.speed / (rate * DEG),
    t50: yaw.findIndex((y) => y > rate / 2) / TICK_HZ,
    t90: yaw.findIndex((y) => y > rate * 0.9) / TICK_HZ,
    wrongWay: -Math.min(0, ...yaw),
    weave: Math.max(...last) - Math.min(...last),
  };
}

test('yaw rate and quickness fall as speed rises, without a dead region', () => {
  for (const steer of [0.5, 0.75]) {
    const steps = [10, 15, 20, 25, 30, 38, 45, 60, 80].map((kmh) => ({ kmh, ...turnIn(kmh, steer) }));
    for (const s of steps)
      measured.push(`stick ${steer} at ${s.kmh} km/h: seen ${s.seen.toFixed(2)} s, 50% ${s.t50.toFixed(2)} s, 90% ${s.t90.toFixed(2)} s, ${s.rate.toFixed(0)} deg/s, radius ${s.radius.toFixed(1)} m, lean ${s.lean.toFixed(0)}, turned ${s.half.toFixed(1)} deg in 0.5 s, wrong way ${s.wrongWay.toFixed(0)} deg/s`);
    for (const [i, s] of steps.entries()) {
      const what = `${s.kmh} km/h, stick ${steer}`;
      expect(s.crash, what).toBeNull();
      expect(s.seen, what).toBeGreaterThanOrEqual(0);
      expect(s.seen, what).toBeLessThan(0.11);
      expect(s.t90, what).toBeLessThan(0.45);
      // Dropped quickly into the lean at a crawl, the bars turn out for a blink before they turn in.
      expect(s.wrongWay, what).toBeLessThan(s.kmh <= 20 ? 18 : 10);
      // Slower than that, the engine surges a little on this rider's throttle, and the turn with it.
      expect(s.weave, what).toBeLessThan(s.kmh >= 30 ? 3 : 18);
      const slower = steps[i - 1];
      if (!slower) continue;
      // Level at walking pace, falling from there on; and no sudden drop on the way.
      expect(s.rate, what).toBeLessThan(slower.rate * (s.kmh <= 20 ? 1.3 : 1.12));
      expect(s.half, what).toBeLessThan(slower.half * (s.kmh <= 20 ? 1.4 : 1.12));
      expect(s.rate, what).toBeGreaterThan(slower.rate * 0.6);
      expect(s.half, what).toBeGreaterThan(slower.half * 0.6);
    }
    expect(steps[0]!.rate).toBeGreaterThan(steps.at(-1)!.rate * 1.8);
    expect(steps[0]!.half).toBeGreaterThan(steps.at(-1)!.half * 1.8);
  }
});

test.each([...BIKES.keys()])('%s: full stick is safe at any speed on any surface, and part stick does part of it', (id) => {
  for (const surface of ['hardpack', 'loam', 'grass'] as const)
    for (const kmh of [10, 20, 30, 45, 80]) {
      const half = turnIn(kmh, 0.4, id, DEFAULT_ASSIST, surface);
      const full = turnIn(kmh, 1, id, DEFAULT_ASSIST, surface);
      const what = `${surface}, ${kmh} km/h`;
      expect(full.crash, what).toBeNull();
      expect(half.rate / full.rate, what).toBeGreaterThan(0.34);
      expect(half.rate / full.rate, what).toBeLessThan(0.9);
      if (kmh <= 20) for (const gas of [0.3, 1]) expect(turnIn(kmh, gas < 1 ? 0.75 : 1, id, DEFAULT_ASSIST, surface, gas).crash, `${what}, gas ${gas}`).toBeNull();
    }
}, 180_000);
