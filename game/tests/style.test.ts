import '../src/ride/same-math.ts';
import { expect, test } from 'vitest';
import type { RiderInput } from '../src/contracts/bike.ts';
import type { SimEvent, Telemetry } from '../src/contracts/sim.ts';
import { getMap } from '../src/maps/index.ts';
import { DT, RideSession, type RideEvent } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { createBikeSim } from '../src/sim/index.ts';
import { createPowertrain } from '../src/sim/powertrain/index.ts';
import { RunScorer } from '../src/tricks/scorer.ts';
import { RidingStyle } from '../src/tricks/style.ts';

const idle: RiderInput = {
  throttle: 0, frontBrake: 0, rearBrake: 0, clutch: 0, steer: 0, leanForward: 0,
  leanSide: 0, shiftUp: false, shiftDown: false, pose: 'seated',
};
const PERFECT: SimEvent = { type: 'landing', slopeError: 0, slip: 0, bottomOut: 0 };

/** A point moved by hand, scored as the ride scores it. */
class Course {
  style = new RidingStyle();
  scorer = new RunScorer();
  x = 0;
  z = 0;
  heading = 0;
  tick(speed: number, body: number, t: Partial<Telemetry> = {}, ...events: SimEvent[]): void {
    this.x += speed * Math.sin(this.heading) * DT;
    this.z += speed * Math.cos(this.heading) * DT;
    const telemetry: Telemetry = {
      dt: DT, speed, frontGrounded: true, rearGrounded: true, pitchRate: 0, yawRate: 0, roll: 0, yawOffset: 0, pose: 'seated', ...t,
    };
    this.scorer.step({ telemetry, events }, this.style.step(telemetry, {
      x: this.x, z: this.z, vx: speed * Math.sin(this.heading), vz: speed * Math.cos(this.heading), body, moving: body,
    }, events));
  }
  straight(seconds: number, speed: number): this {
    for (let i = 0; i < seconds / DT; i++) this.tick(speed, 0);
    return this;
  }
  bend(degrees: number, speed: number, radius: number, body = 0): this {
    const n = Math.abs((degrees * Math.PI) / 180) * radius / speed / DT;
    for (let i = 0; i < n; i++) {
      this.heading += (Math.sign(degrees) * speed * DT) / radius;
      this.tick(speed, body);
    }
    return this;
  }
  jump(seconds: number, speed: number, moving = 0, ...land: SimEvent[]): this {
    for (let i = 0; i < seconds / DT; i++) this.tick(speed, moving, { frontGrounded: false, rearGrounded: false });
    this.tick(speed, 0, {}, ...(land.length ? land : [PERFECT]));
    return this;
  }
  get rep(): number {
    return this.scorer.banked + this.scorer.pending;
  }
}
const corner = (speed: number, radius: number, body: number) =>
  new Course().straight(1, speed).bend(90, speed, radius, body).straight(3, speed).rep;

test('a corner pays for speed, and nearly three times as much with the body right', () => {
  const fast = corner(20, 45, 0);
  expect(fast).toBeGreaterThan(50);
  expect(corner(20, 45, 1) / fast).toBeCloseTo(1 / 0.35, 0);
  expect(corner(12, 20, 0)).toBeLessThan(fast / 2);
  expect(corner(5, 6, 1)).toBe(0);
  expect(new Course().straight(1, 20).bend(15, 20, 45, 1).straight(3, 20).rep).toBe(0);
});

test('a clean landing pays, more with the body used on the way, a rough one does not', () => {
  const extra = (moving: number, ...land: SimEvent[]) => {
    const c = new Course().straight(1, 15).jump(0.55, 15, moving, ...land);
    return c.rep;
  };
  expect(extra(0)).toBe(20);
  expect(extra(1)).toBe(35);
  expect(extra(1, { ...PERFECT, bottomOut: 0.6 } as SimEvent)).toBe(0);
});

test('a place pays once until a lap is done, and a crash takes only what is at stake', () => {
  const lap = (c: Course) => c.straight(4, 20).bend(180, 20, 45, 1).straight(4, 20).bend(180, 20, 45, 1);
  const once = lap(new Course()).straight(3, 20).rep;
  expect(once).toBeGreaterThan(200);
  const c = new Course();
  lap(lap(lap(c))).straight(1, 20);
  expect(c.rep).toBe(once);
  c.style.lap();
  lap(c).straight(0.5, 20);
  expect(c.scorer.pending).toBeGreaterThan(0);
  const { banked } = c.scorer;
  c.tick(20, 0, {}, { type: 'crash' });
  expect(c.scorer.pending).toBe(0);
  expect(c.scorer.banked).toBe(banked);
});

test('ten minutes of circling pay next to nothing', () => {
  const c = new Course();
  // A wide fast circle, broken now and then so that each piece counts as a corner.
  for (let i = 0; i < 90; i++) c.bend(140, 18, 35, 1).straight(0.4, 18);
  const early = c.rep;
  for (let i = 0; i < 180; i++) c.bend(220, 14, 20, 1).bend(-20, 14, 60);
  expect(c.rep - early).toBeLessThan(1500);
  // Wheelies on the same meadow fade as well, however far one rides round it.
  const w = new Course();
  const wheelies = (n: number) => {
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 2 / DT; k++) {
        w.heading += (12 * DT) / 40;
        w.tick(12, 0, { frontGrounded: false });
      }
      for (let k = 0; k < 2 / DT; k++) w.tick(12, 0);
    }
  };
  wheelies(20);
  const { rep } = w;
  wheelies(40);
  expect(w.rep - rep).toBeLessThan(200);
});

test('new ground makes tricks worth more again', () => {
  const flip = (c: Course) => {
    for (let i = 0; i < 1 / DT; i++) c.tick(15, 0, { frontGrounded: false, rearGrounded: false, pitchRate: 2 * Math.PI });
    c.tick(15, 0, {}, { ...PERFECT, bottomOut: 0.9 } as SimEvent);
    c.straight(2, 15);
  };
  const paid = (between: number) => {
    const c = new Course().straight(1, 15);
    for (let i = 0; i < 8; i++) {
      flip(c);
      c.straight(between, 15);
    }
    return c.rep;
  };
  expect(paid(20)).toBeGreaterThan(paid(0) * 1.5);
});

const map = getMap('pine-ridge');
const ride = (s: RideSession, seconds: number, input: (s: RideSession) => Partial<RiderInput>): RideEvent[] => {
  const out: RideEvent[] = [];
  for (let i = 0; i < seconds / DT; i++) out.push(...s.tick({ ...idle, ...input(s) }));
  return out;
};
const banked = (events: RideEvent[]) => events.reduce((sum, e) => sum + (e.type === 'banked' ? e.rep : 0), 0);

test('on the real bike the same bend pays much more with the stick to the outside', () => {
  const bend = (leanSide: number) => {
    const s = new RideSession(getMap('test-track'), defaultConfig()), style = new RidingStyle();
    const flat = { height: () => 0, normal: () => ({ x: 0, y: 1, z: 0 }), surface: () => 'hardpack' as const };
    const sim = createBikeSim({ spec: s.spec, ground: flat, powertrain: createPowertrain(s.spec.powertrain), assist: 0.5 });
    sim.reset({ x: 0, y: 0, z: 0 }, 0);
    sim.launch({ x: 0, y: 0, z: 20 });
    let paid = 0, last = 0, turned = 0;
    for (let i = 0; i < 6 / DT; i++) {
      const on = turned < 1.4;
      const step = sim.step({ ...idle, throttle: 0.4, clutch: 1, steer: on ? 0.8 : 0, leanSide: on ? leanSide : 0 });
      const { position: p, velocity: v } = sim.view;
      const heading = Math.atan2(v.x, v.z);
      turned += Math.abs(Math.atan2(Math.sin(heading - last), Math.cos(heading - last)));
      last = heading;
      for (const t of style.step(step.telemetry, { x: p.x, z: p.z, vx: v.x, vz: v.z, body: sim.bodyRight, moving: 0 }, step.events).tricks)
        if (t.id === 'corner') paid += t.amount;
    }
    return paid;
  };
  const [still, outside, inside] = [bend(0), bend(-1), bend(1)];
  console.log('one bend', still, outside, inside);
  expect(outside).toBeGreaterThan(still * 1.8);
  expect(inside).toBeLessThan(still * 1.1);
});

test('standing still, falling over and circling at the start pay nothing much', () => {
  const s = new RideSession(map, defaultConfig());
  expect(banked(ride(s, 30, () => ({})))).toBe(0);
  const events = ride(s, 120, (r) => ({ throttle: (r.telemetry?.speed ?? 0) < 9 ? 0.5 : 0, steer: 0.7, leanSide: -0.7 }));
  const corners = events.reduce((n, e) => n + (e.type === 'trick' && e.id === 'corner' ? e.points : 0), 0);
  console.log('two minutes of circles', corners, 'and all in all', banked(events));
  expect(corners).toBeLessThan(400);
  // Round and round it may come over a jump, which pays as a jump does, but not again and again.
  expect(events.filter((e) => e.type === 'trick' && e.id === 'air-time').length).toBeLessThan(3);
  expect(banked(events)).toBeLessThan(1000);
});

test('a practice spot by the line pays no lap, and less each time', () => {
  const s = new RideSession(map, defaultConfig());
  const spot = map.spots.reduce((a, b) => (b.s > a.s ? b : a));
  const goes: number[] = [];
  for (let i = 0; i < 12; i++) {
    s.startAt(spot.id);
    const events = ride(s, 10, (r) => ({ throttle: (r.telemetry?.speed ?? 0) < 13 ? 0.8 : 0.2 }));
    expect(events.some((e) => e.type === 'banked' && e.reason !== 'combo')).toBe(false);
    goes.push(banked(events));
  }
  console.log('goes', goes.join(' '));
  expect(goes.slice(-4).reduce((a, b) => a + b, 0)).toBeLessThan(Math.max(60, 0.4 * goes.slice(0, 4).reduce((a, b) => a + b, 0)));
});

test('only a lap from before the line pays as a lap', () => {
  const s = new RideSession(map, defaultConfig());
  const { route } = map;
  /** Carried round the route, past every checkpoint. */
  const carry = (from: number) => {
    const events: RideEvent[] = [];
    for (let d = from; d <= route.length + 6; d += 5) {
      const p = route.at(d % route.length);
      s.sim.reset({ x: p.x, y: map.ground.height(p.x, p.z), z: p.z }, p.heading);
      events.push(...s.tick(idle));
    }
    return events.flatMap((e) => (e.type === 'banked' ? [e.reason] : e.type === 'lap' ? ['lap'] : []));
  };
  expect(carry(0)).toContain('finish');
  s.startAt(map.spots.find((p) => p.s > 100)!.id);
  const part = carry(map.spots.find((p) => p.s > 100)!.s);
  expect(part).toContain('lap');
  expect(part).not.toContain('finish');
  // From a starting grid behind the line it is one, though not a timed one.
  const back = route.at(route.length - 6);
  s.startAt(null);
  s.placeAt(back.x, back.z, back.heading);
  expect(carry(0)).toContain('finish');
});
