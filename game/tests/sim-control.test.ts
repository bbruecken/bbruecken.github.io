/** Stoppies, burnouts, whips and launches: what the stick asks for stops at a limit a person can manage. */
import { expect, test } from 'vitest';
import type { RiderInput, Surface } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { createTestTrack, DEFAULT_ASSIST, flatGround, groundFromHeight } from '../src/sim/index.ts';
import { type Bike, bike, cruise, DEG } from './sim-rider.ts';

const DT = 1 / TICK_HZ;
type Ask = Partial<RiderInput>;
const ids = [...BIKES.keys()];
const SURFACES = ['hardpack', 'loam'] as const;

/** Brakes from `kmh`; `rider` sees the nose-down angle, deg, `delay` s late. */
function brake(id: string, assist: number, surface: Surface, kmh: number, rider: (nose: number, t: number) => Ask, delay = 0) {
  const b = bike(assist, flatGround(surface), id);
  b.start(0, kmh / 3.6);
  const noses: number[] = [];
  const r = { crash: null as string | null, top: 0, up: 0, upAt: 99, from: 0, distance: 0, lean: 0 };
  const z0 = b.sim.view.position.z;
  let i = 0;
  for (; i < 12 * TICK_HZ && !b.sim.view.crashed && b.speed > 0.3; i++) {
    noses.push(-b.pitch / DEG);
    const seen = noses[Math.max(0, noses.length - 1 - Math.round(delay * TICK_HZ))]!;
    const { telemetry: t } = b.step(rider(seen, i * DT));
    r.top = Math.max(r.top, -b.pitch / DEG);
    r.lean = Math.max(r.lean, Math.abs(t.roll / DEG));
    if (t.frontGrounded && !t.rearGrounded) { r.up += DT; r.upAt = b.speed * 3.6; }
  }
  r.crash = b.sim.crashReason;
  r.distance = b.sim.view.position.z - z0;
  return r;
}

test.each(ids)('%s: a full front pull comes up into a low stoppie and never goes over', (id) => {
  for (const surface of SURFACES)
    for (const kmh of [40, 80, 105, 110])
      for (const assist of [DEFAULT_ASSIST, 1]) {
        const r = brake(id, assist, surface, kmh, () => ({ frontBrake: 1 }));
        const what = `${surface} ${kmh}, assist ${assist}`;
        expect(r.crash, what).toBeNull();
        expect(r.top, what).toBeGreaterThan(7);
        expect(r.top, what).toBeLessThan(22);
        // Training wheels ease the brakes.
        if (kmh === 80) expect(r.distance, what).toBeLessThan(assist === 1 ? 38 : 34.5);
      }
}, 180_000);

test.each(ids)('%s: a slow, coarse hand can hold a high stoppie almost to a stop, and drop out of it', (id) => {
  const hold = (nose: number): Ask => nose < 20 ? { frontBrake: 1, leanForward: 1 }
    : nose < 40 ? { frontBrake: 1, leanForward: 0.9 } : { frontBrake: 0.2, leanForward: -1 };
  for (const surface of SURFACES)
    for (const kmh of [40, 60, 80, 105])
      for (const assist of [DEFAULT_ASSIST, 1]) {
        const what = `${surface} ${kmh}, assist ${assist}`;
        const r = brake(id, assist, surface, kmh, hold, 0.25);
        expect(r.crash, what).toBeNull();
        expect(r.top, what).toBeGreaterThan(25);
        // The whole stop takes 1.05 s from 40 km/h and 2.7 s from 105.
        expect(r.up, what).toBeGreaterThan(kmh / 60);
        expect(r.upAt, what).toBeLessThan(6);
        expect(r.lean, what).toBeLessThan(5);
        // Let go of everything high up, then gas and a tap on the stick.
        let off = 99;
        const drop = brake(id, assist, surface, kmh, (nose, t) => {
          if (nose > 20 && off === 99) off = t;
          return t < off ? { frontBrake: 1, leanForward: 1 } : t > off + 1 ? { frontBrake: 0.5 }
            : t > off + 0.1 ? { throttle: 0.9, steer: t < off + 0.4 ? -0.6 : 0 } : {};
        });
        expect(off, what).toBeLessThan(5);
        expect(drop.crash, `release, ${what}`).toBeNull();
        expect(drop.lean, what).toBeLessThan(45);
      }
}, 180_000);

test('full brake and full forward held to a stop never goes over, in any mode', () => {
  for (const id of ids)
    for (const assist of [0.25, DEFAULT_ASSIST, 1])
      for (const kmh of [30, 60, 105]) {
        const r = brake(id, assist, 'hardpack', kmh, () => ({ frontBrake: 1, leanForward: 1 }));
        expect(r.crash, `${id} ${assist} ${kmh}`).toBeNull();
        expect(r.top, `${id} ${assist} ${kmh}`).toBeLessThan(40);
      }
});

test.each(ids)('%s: full front brake while leaned slows it and stands it up', (id) => {
  for (const surface of SURFACES)
    for (const kmh of [40, 80, 105])
      for (const [steer, held] of [[0.3, 0], [0.5, 0], [0.5, 1]] as const)
        for (const assist of [DEFAULT_ASSIST, 1]) {
          const b = bike(assist, flatGround(surface), id);
          b.start(0, kmh / 3.6);
          for (let i = 0; i < 2 * TICK_HZ; i++) b.step({ steer, throttle: cruise(b, kmh / 3.6) });
          for (let i = 0; i < 6 * TICK_HZ && !b.sim.view.crashed && b.speed > 0.5; i++) b.step({ steer: held * steer, frontBrake: 1 });
          expect(b.sim.crashReason, `${surface} ${kmh}, stick ${steer} held ${held}, assist ${assist}`).toBeNull();
        }
}, 180_000);

/** From rest or walking pace: slip, how far the rear comes round, deg, and whether it stayed up. */
function spinUp(id: string, surface: Surface, ask: (t: number) => Ask, seconds: number, v0 = 0) {
  const b: Bike = bike(DEFAULT_ASSIST, flatGround(surface), id);
  b.start(0, v0 / 3.6);
  const r = { slip: 0, out: 0, turned: 0, nose: 0, moved: 0, crash: null as string | null };
  for (let i = 0; i < seconds * TICK_HZ && !b.sim.view.crashed; i++) {
    const { telemetry: t } = b.step(ask(i * DT));
    if (i * DT < 1) r.slip = Math.max(r.slip, b.sim.tyres.rear.slip);
    r.out = Math.max(r.out, t.yawOffset / DEG);
    r.turned += t.yawRate / DEG * DT;
    r.nose = Math.max(r.nose, b.pitch / DEG);
    expect(Number.isFinite(b.sim.tyres.rear.slip) && Math.abs(b.sim.tyres.rear.slip) < 60).toBe(true);
  }
  r.crash = b.sim.crashReason;
  r.moved = Math.hypot(b.sim.view.position.x, b.sim.view.position.z);
  return r;
}

test.each(ids)('%s: turn hard and floor it from rest, and the rear comes round without throwing the rider', (id) => {
  for (const surface of SURFACES) {
    for (const v0 of [0, 8]) {
      const r = spinUp(id, surface, () => ({ throttle: 1, steer: 1 }), 3, v0);
      expect(r.crash, surface).toBeNull();
      expect(r.slip, surface).toBeGreaterThan(1);
      expect(r.out, surface).toBeGreaterThan(14);
      expect(r.out, surface).toBeLessThan(60);
      expect(r.turned, surface).toBeGreaterThan(60);
      expect(r.nose, surface).toBeLessThan(15);
    }
    // Shutting the throttle, or straightening up, hooks it up again.
    for (const after of [{}, { steer: 0.3 }, { throttle: 0.4 }, { throttle: 1 }] as Ask[])
      for (const at of [1, 1.5, 2]) {
        const r = spinUp(id, surface, (t) => t < at ? { throttle: 1, steer: 1 } : after, at + 2);
        expect(r.crash, `${surface}, ${JSON.stringify(after)} at ${at}`).toBeNull();
      }
    const right = spinUp(id, surface, () => ({ throttle: 1, steer: -1 }), 2);
    expect(right.turned, surface).toBeLessThan(-40);
  }
}, 180_000);

test.each(ids)('%s: front brake and full gas is a standing burnout; let go and it launches', (id) => {
  for (const surface of SURFACES) {
    const stand = spinUp(id, surface, () => ({ throttle: 1, frontBrake: 1 }), 3);
    expect(stand.crash).toBeNull();
    expect(stand.slip).toBeGreaterThan(5);
    expect(stand.moved).toBeLessThan(3);
    expect(stand.nose).toBeLessThan(6);
    expect(spinUp(id, surface, () => ({ throttle: 1, frontBrake: 1, steer: 1 }), 3).out).toBeGreaterThan(14);
    const go = spinUp(id, surface, (t) => ({ throttle: 1, frontBrake: t < 1.5 ? 1 : 0 }), 4);
    expect(go.crash).toBeNull();
    expect(go.moved).toBeGreaterThan(11);
  }
});

/** A tabletop with about 2 s of air. */
const RAMP = groundFromHeight((_x, z) => {
  const q = z - 40;
  return q < 0 ? 0 : q < 7 ? 2.4 * (q / 7) ** 1.5 : q < 21 ? 2.4 : q < 31 ? 2.4 * (1 - (q - 21) / 10) : 0;
}, () => 'hardpack');
function fly(id: string, assist: number, ask: (left: number) => Ask) {
  const once = (total: number) => {
    const b = bike(assist, RAMP, id);
    b.start(25, 18);
    const r = { air: 0, yaw: 0, roll: 0, endYaw: 0, endRoll: 0, crash: null as string | null };
    let done = false;
    for (let i = 0; i < 5 * TICK_HZ && !b.sim.view.crashed; i++) {
      const { telemetry: t } = b.step(r.air > 0 && !done ? ask(total - r.air) : { throttle: 0.35 });
      if (!done && !t.frontGrounded && !t.rearGrounded && b.sim.view.position.z > 30) {
        r.air += DT;
        r.endYaw = Math.abs(t.yawOffset / DEG);
        r.endRoll = Math.abs(t.roll / DEG);
        r.yaw = Math.max(r.yaw, r.endYaw);
        r.roll = Math.max(r.roll, r.endRoll);
      } else if (r.air > 0.3) done = true;
    }
    r.crash = b.sim.crashReason;
    return r;
  };
  return once(once(99).air);
}

test.each(ids)('%s: whips stop at a limit and come back', (id) => {
  for (const assist of [DEFAULT_ASSIST, 1]) {
    const full = fly(id, assist, () => ({ steer: 1, leanSide: 1 }));
    // Heavy bikes swing out less.
    expect(full.yaw).toBeGreaterThan(37);
    expect(full.yaw).toBeLessThan(65);
    expect(full.roll).toBeLessThan(60);
    expect(full.crash).toBeNull();
    const steer = fly(id, assist, () => ({ steer: 1 }));
    expect(steer.yaw).toBeGreaterThan(16);
    expect(steer.yaw).toBeLessThan(32);
    expect(steer.crash).toBeNull();
    const released = fly(id, assist, (left) => left > 0.35 ? { steer: -1, leanSide: -1 } : {});
    expect(released.crash).toBeNull();
    expect(released.endYaw).toBeLessThan(25);
    const slip = fly(id, assist, () => ({ leanForward: -0.95, leanSide: -0.3 }));
    expect(slip.crash).toBeNull();
    expect(slip.yaw).toBeLessThan(5);
    expect(slip.roll).toBeLessThan(5);
  }
}, 180_000);

test('full gas from a standstill with the body still never loops, on the flat or anywhere on the track', () => {
  const track = createTestTrack();
  for (const id of ids)
    for (const throttle of [0.6, 0.9, 1])
      for (let z = 0; z <= 190; z += 10) {
        const b = bike(DEFAULT_ASSIST, track, id);
        b.start(z, 0);
        for (let i = 0; i < 4 * TICK_HZ && !b.sim.view.crashed && b.sim.view.position.z < z + 60; i++) b.step({ throttle });
        expect(b.sim.crashReason, `${id}, gas ${throttle}, from ${z} m`).toBeNull();
      }
}, 180_000);

test('shutting the throttle in a wheelie sets the front down without going over it', () => {
  for (const id of ids)
    for (const want of [30, 45]) {
      const b = bike(DEFAULT_ASSIST, flatGround(), id);
      b.start(0, 14);
      let shut = false;
      let low = 0;
      for (let i = 0; i < 6 * TICK_HZ && !b.sim.view.crashed; i++) {
        shut ||= b.pitch / DEG > want;
        b.step(shut ? {} : { throttle: 1, leanForward: -1 });
        if (shut) low = Math.min(low, b.pitch / DEG);
      }
      expect(shut, id).toBe(true);
      expect(b.sim.crashReason, id).toBeNull();
      expect(low, id).toBeGreaterThan(-12);
    }
});
