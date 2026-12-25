import { afterAll, describe, expect, test } from 'vitest';
import type { Ground, RiderInput, Vec3 } from '../src/contracts/bike.ts';
import { TICK_HZ, type SimEvent, type SimStep } from '../src/contracts/sim.ts';
import {
  createBikeSim, createTestTrack, DEFAULT_ASSIST, flatGround, TEST_TRACK, type MotoSim,
} from '../src/sim/index.ts';
import { RunScorer, type ScoreEvent } from '../src/tricks/scorer.ts';
import { FLIP_LIP, flipRamp } from './sim-rider.ts';
import { IDLE, MX250, testPowertrain } from './sim-fixture.ts';

const DEG = Math.PI / 180;
const G = 9.81;
const measured: string[] = [];
const note = (name: string, text: string) => measured.push(`${name.padEnd(26)} ${text}`);
afterAll(() => console.log(['Measured:', ...measured].join('\n  ')));

if (MX250.powertrain.kind !== 'gas') throw new Error('fixture must be gas');
const engine = MX250.powertrain;
const track = createTestTrack();
const LIP = TEST_TRACK.tabletop.start + TEST_TRACK.tabletop.up;

const make = (assist = 1, ground: Ground = flatGround()): MotoSim =>
  createBikeSim({ spec: MX250, ground, powertrain: testPowertrain(engine), assist });

type Script = (t: number, sim: MotoSim, last: SimStep | null) => Partial<RiderInput>;
/** Rides for `seconds`, or until `each` returns false. */
function ride(sim: MotoSim, seconds: number, script: Script, each?: (s: SimStep, t: number) => boolean | void): SimEvent[] {
  const events: SimEvent[] = [];
  let last: SimStep | null = null;
  for (let i = 0; i < seconds * TICK_HZ; i++) {
    last = sim.step({ ...IDLE, ...script(i / TICK_HZ, sim, last) });
    events.push(...last.events);
    if (each?.(last, (i + 1) / TICK_HZ) === false) break;
  }
  return events;
}
const speedOf = (v: Vec3) => Math.hypot(v.x, v.z);
/** Holds a speed with the throttle. */
const cruise = (sim: MotoSim, v: number) => ({ throttle: Math.min(1, Math.max(0, (v - speedOf(sim.view.velocity)) * 0.6)) });
const startAt = (sim: MotoSim, z: number, v: number) => {
  sim.reset({ x: 0, y: 0, z }, 0);
  sim.launch({ x: 0, y: 0, z: v });
};
const airborne = (s: SimStep) => !s.telemetry.frontGrounded && !s.telemetry.rearGrounded;

describe('at rest', () => {
  test('settles after a small drop, with sag near a third of travel', () => {
    for (const assist of [0, 1]) {
      const sim = make(assist);
      sim.reset({ x: 0, y: MX250.comHeight + 0.3, z: 0 }, 0.7);
      ride(sim, 4, () => ({}));
      const from = sim.view.position;
      let fastest = 0;
      let lowest = Infinity;
      let highest = -Infinity;
      ride(sim, 10, () => ({}), () => {
        fastest = Math.max(fastest, Math.hypot(sim.view.velocity.x, sim.view.velocity.y, sim.view.velocity.z));
        lowest = Math.min(lowest, sim.view.position.y);
        highest = Math.max(highest, sim.view.position.y);
      });
      const to = sim.view.position;
      const drift = Math.hypot(to.x - from.x, to.z - from.z);
      const front = sim.view.front.compression / MX250.front.suspension.travel;
      const rear = sim.view.rear.compression / MX250.rear.suspension.travel;
      note(`rest, assist ${assist}`, `drift ${(drift * 1000).toFixed(3)} mm in 10 s, height jitter ${((highest - lowest) * 1000).toFixed(4)} mm, sag front ${(front * 100).toFixed(0)}% rear ${(rear * 100).toFixed(0)}%`);
      expect(sim.view.crashed).toBe(false);
      expect(drift).toBeLessThan(0.002);
      expect(fastest).toBeLessThan(0.002);
      expect(highest - lowest).toBeLessThan(0.0005);
      for (const sag of [front, rear]) {
        expect(sag).toBeGreaterThan(0.27);
        expect(sag).toBeLessThan(0.4);
      }
    }
  });

  test('stands still on a 20% slope with the brakes on', () => {
    const slope = flatGround('hardpack', 0.2);
    const sim = make(1, slope);
    sim.reset({ x: 0, y: 0, z: 0 }, 0);
    ride(sim, 2, () => ({ frontBrake: 1, rearBrake: 1 }));
    const from = sim.view.position.z;
    ride(sim, 10, () => ({ frontBrake: 1, rearBrake: 1 }));
    note('rest on 20% slope', `creep ${(Math.abs(sim.view.position.z - from) * 1000).toFixed(2)} mm in 10 s`);
    expect(Math.abs(sim.view.position.z - from)).toBeLessThan(0.01);
  });
});

test('coasting never gains energy', () => {
  const hill = flatGround('hardpack', -0.15);
  const weave: Script = (t) => ({ steer: Math.floor(t * 2) % 2 ? 1 : -1 });
  const cases: [string, Ground, number, number, Script][] = [
    ['flat', flatGround(), 0, 20, () => ({})],
    ['downhill', hill, 0, 5, () => ({})],
    ['whoops', track, 40, 14, () => ({})],
    ['tabletop', track, 145, 14, () => ({})],
    ['weaving', flatGround(), 0, 15, weave],
  ];
  for (const [name, ground, z, v, script] of cases) {
    const sim = make(1, ground);
    startAt(sim, z, v);
    let lowest = Infinity;
    let gain = 0;
    // The legs push and the helpers steady the bike; that work is counted apart.
    const free = () => sim.energy - sim.riderWork;
    ride(sim, 6, (t, s, last) => ({ clutch: 1, ...script(t, s, last) }), () => {
      lowest = Math.min(lowest, free());
      gain = Math.max(gain, free() - lowest);
    });
    note(`coasting, ${name}`, `largest gain ${gain.toFixed(3)} J of ${lowest.toFixed(0)}+ J`);
    // Riding over the edge of a lip moves the contact at once, worth about a joule; throwing
    // ten kilojoules of bike from side to side by force a few dozen.
    expect(gain, name).toBeLessThan(name === 'weaving' ? 100 : name === 'tabletop' ? 2 : 1);
    expect(sim.view.crashed, name).toBe(false);
  }
});

test('0-60 km/h and braking distance are those of a 250', () => {
  let sim = make(0.25);
  let time = 0;
  ride(sim, 10, () => ({ throttle: 1, leanForward: 0.2 }), (s, t) => {
    time = t;
    return s.telemetry.speed < 60 / 3.6;
  });
  expect(time).toBeGreaterThan(1.8);
  expect(time).toBeLessThan(3.7);

  sim = make(0.5);
  sim.reset({ x: 0, y: 0, z: 0 }, 0);
  sim.launch({ x: 0, y: 0, z: 60 / 3.6 });
  ride(sim, 6, () => ({ frontBrake: 1, rearBrake: 0.4, leanForward: -1 }), (s) => s.telemetry.speed > 0.2);
  const distance = sim.view.position.z;
  note('0-60 km/h', `${time.toFixed(2)} s; 60-0 km/h in ${distance.toFixed(1)} m (${((60 / 3.6) ** 2 / 2 / distance / G).toFixed(2)} g)`);
  expect(distance).toBeGreaterThan(10);
  expect(distance).toBeLessThan(15);
  expect(sim.view.crashed).toBe(false);
});

test('a 20 m jump follows the ballistic arc', () => {
  const sim = make(1, track);
  startAt(sim, 135, 18);
  let start: { p: Vec3; v: Vec3 } | null = null;
  let end: Vec3 | null = null;
  let time = 0;
  let worst = 0;
  const events = ride(sim, 6, () => cruise(sim, 18), (s) => {
    const { position: p, velocity: v } = sim.view;
    if (airborne(s) && p.z > LIP) {
      start ??= { p, v };
      time += s.telemetry.dt;
      const t = time - s.telemetry.dt;
      worst = Math.max(worst, Math.abs(p.y - (start.p.y + start.v.y * t - 0.5 * G * t * t)));
      end = p;
    } else if (start) return false;
  });
  const { p, v } = start!;
  const length = end!.z - p.z;
  const ideal = v.z * (time - 1 / TICK_HZ);
  note('jump', `${length.toFixed(1)} m in ${time.toFixed(2)} s; without air drag ${ideal.toFixed(1)} m; height off by at most ${(worst * 100).toFixed(1)} cm`);
  expect(length).toBeGreaterThan(17);
  expect(length).toBeLessThan(23);
  expect(Math.abs(length - ideal) / ideal).toBeLessThan(0.03);
  expect(worst).toBeLessThan(0.1);
  expect(events.filter((e) => e.type === 'landing')).toHaveLength(1);
  expect(sim.view.crashed).toBe(false);
});

test('in the air throttle lifts the nose and brakes drop it', () => {
  const pitchAfter = (input: Partial<RiderInput>) => {
    const sim = make(0);
    sim.reset({ x: 0, y: 40, z: 0 }, 0);
    sim.launch({ x: 0, y: 0, z: 14 });
    let pitch = 0;
    ride(sim, 0.4, () => input, (s) => { pitch += s.telemetry.pitchRate * s.telemetry.dt; });
    return pitch / DEG;
  };
  const neutral = pitchAfter({ clutch: 1 });
  const throttle = pitchAfter({ throttle: 1 }) - neutral;
  const rear = pitchAfter({ rearBrake: 1, clutch: 1 }) - neutral;
  const front = pitchAfter({ frontBrake: 1, clutch: 1 }) - neutral;
  note('air pitch after 0.4 s', `throttle ${throttle.toFixed(1)} deg, rear brake ${rear.toFixed(1)}, front brake ${front.toFixed(1)} (+ = nose up)`);
  expect(throttle).toBeGreaterThan(3);
  expect(rear).toBeLessThan(-3);
  expect(front).toBeLessThan(-2);
});

describe('steering', () => {
  test.each([5, 15, 30])('holds a straight line at %i m/s, even after a shove', (v) => {
    for (const assist of [0, 1]) {
      const sim = make(assist);
      sim.launch({ x: 0, y: 0, z: v });
      let widest = 0;
      ride(sim, 5, () => cruise(sim, v), () => { widest = Math.max(widest, Math.abs(sim.view.position.x)); });
      expect(widest).toBeLessThan(0.01);
      // Now with a lean rate of 0.6 rad/s to get rid of.
      sim.launch(sim.view.velocity, { x: 0, y: 0, z: 0.6 });
      let final: SimStep | null = null;
      ride(sim, 4, () => cruise(sim, v), (s) => { final = s; });
      const { roll, yawRate } = final!.telemetry;
      note(`straight ${v} m/s, assist ${assist}`, `off line ${(widest * 1000).toFixed(2)} mm in 5 s; 4 s after a shove lean ${(roll / DEG).toFixed(2)} deg`);
      expect(sim.view.crashed).toBe(false);
      expect(Math.abs(roll)).toBeLessThan(0.02);
      expect(Math.abs(yawRate)).toBeLessThan(0.05);
    }
  });

  test.each([5, 15, 30])('turns both ways alike at %i m/s', (v) => {
    const turn = (steer: number) => {
      const sim = make(1);
      sim.launch({ x: 0, y: 0, z: v });
      let last: SimStep | null = null;
      ride(sim, 2.5, () => ({ steer, ...cruise(sim, v) }), (s) => { last = s; });
      const t = last!.telemetry;
      expect(sim.view.crashed).toBe(false);
      return { ...t, x: sim.view.position.x, z: sim.view.position.z };
    };
    const left = turn(1);
    const right = turn(-1);
    note(`full steer ${v} m/s`, `lean ${(-left.roll / DEG).toFixed(0)} deg, ${(left.yawRate / DEG).toFixed(0)} deg/s, radius ${(left.speed / left.yawRate).toFixed(1)} m`);
    // Contract signs: turning left is + yaw, and leaning left is - roll.
    expect(left.yawRate).toBeGreaterThan(0.15);
    expect(left.roll).toBeLessThan(-0.2);
    expect(left.x).toBeCloseTo(-right.x, 6);
    expect(left.z).toBeCloseTo(right.z, 6);
    expect(left.roll).toBeCloseTo(-right.roll, 6);
    // An ordinary turn must not read as a drift.
    expect(Math.abs(left.yawOffset)).toBeLessThan(15 * DEG);
  });

  test('rides the berm round to the way back', () => {
    const { startZ, radius } = TEST_TRACK.berm;
    const sim = make(1, track);
    startAt(sim, 320, 14);
    let steepest = 0;
    ride(sim, 15, () => {
      const { position: p, velocity: v } = sim.view;
      let wanted = p.x < radius ? 0 : Math.PI;
      if (p.z > startZ) {
        const out = Math.hypot(p.x - radius, p.z - startZ) - radius;
        wanted = Math.PI - Math.atan2(p.z - startZ, p.x - radius) + 0.08 * (out - 1.5);
      }
      const error = Math.atan2(v.x, v.z) - wanted;
      const steer = -2.5 * Math.atan2(Math.sin(error), Math.cos(error)) + (p.z > startZ ? 0.4 : 0);
      return { ...cruise(sim, 14), steer: Math.min(1, Math.max(-1, steer)) };
    }, (s) => {
      steepest = Math.max(steepest, -s.telemetry.roll);
      return !(sim.view.position.z < startZ - 20 && sim.view.velocity.z < 0);
    });
    note('berm at 14 m/s', `lean up to ${(steepest / DEG).toFixed(0)} deg, back at x = ${sim.view.position.x.toFixed(1)} m`);
    expect(sim.view.crashed).toBe(false);
    expect(Math.abs(sim.view.position.x - 2 * radius)).toBeLessThan(7);
  });
});

test('survives the whoops at speed', () => {
  const end = TEST_TRACK.whoops.start + TEST_TRACK.whoops.count * TEST_TRACK.whoops.spacing;
  for (const v of [8, 10, 12, 14, 16, 18]) {
    const sim = make(1, track);
    startAt(sim, 38, v);
    let slowest = Infinity;
    ride(sim, 15, () => cruise(sim, v), (s) => {
      slowest = Math.min(slowest, s.telemetry.speed);
      return sim.view.position.z < end + 8;
    });
    note(`whoops at ${v} m/s`, sim.view.crashed ? `crash (${sim.crashReason})` : `through, slowest ${slowest.toFixed(1)} m/s`);
    expect(sim.view.crashed, `${v} m/s`).toBe(false);
    expect(sim.view.position.z).toBeGreaterThan(end);
  }
});

describe('tricks, through the real scorer', () => {
  const score = (sim: MotoSim, seconds: number, script: Script) => {
    const scorer = new RunScorer();
    const out: ScoreEvent[] = [];
    let turned = 0;
    ride(sim, seconds, script, (s) => {
      out.push(...scorer.step(s));
      if (airborne(s)) turned += s.telemetry.pitchRate * s.telemetry.dt;
    });
    const tricks = out.filter((e) => e.type === 'trick');
    return { ids: tricks.map((t) => t.id), tricks, banked: scorer.banked, turned };
  };

  test('a wheelie held with throttle and lean alone (Assisted)', () => {
    const sim = make(1);
    sim.launch({ x: 0, y: 0, z: 6 });
    const { ids, banked } = score(sim, 7, (t) => (t < 4 ? { throttle: 1, leanForward: -1 } : {}));
    note('wheelie, assisted', `banked ${banked} rep`);
    expect(ids).toEqual(['wheelie']);
    expect(banked).toBeGreaterThan(80);
    expect(sim.view.crashed).toBe(false);
  });

  test('a wheelie balanced on the throttle by the rider (Sim)', () => {
    const sim = make(0);
    sim.launch({ x: 0, y: 0, z: 6 });
    let pitch = 0;
    let highest = 0;
    const { ids, banked } = score(sim, 7, (t, s, last) => {
      const q = s.view.orientation;
      pitch = Math.asin(2 * (q.w * q.x - q.y * q.z)) * -1;
      highest = Math.max(highest, pitch);
      if (t > 4) return {};
      const rate = last?.telemetry.pitchRate ?? 0;
      const drive = 0.25 + 3 * (0.5 - pitch) - 0.9 * rate;
      return { leanForward: -0.6, throttle: Math.min(1, Math.max(0, drive)), rearBrake: Math.min(1, Math.max(0, -drive)) };
    });
    note('wheelie, sim', `banked ${banked} rep, up to ${(highest / DEG).toFixed(0)} deg`);
    expect(ids).toEqual(['wheelie']);
    expect(sim.view.crashed).toBe(false);
  });

  test.each([1, DEFAULT_ASSIST])('a backflip off the flip ramp, assist %d', (assist) => {
    const sim = make(assist, flipRamp());
    startAt(sim, 12, 13);
    let air = 0;
    let angle = 0;
    const { ids, banked, turned } = score(sim, 7, (_t, s, last) => {
      const { z } = s.view.position;
      if (last && airborne(last) && z > FLIP_LIP) air += 1 / TICK_HZ;
      if (air > 0) angle += (last?.telemetry.pitchRate ?? 0) / TICK_HZ;
      if (z > FLIP_LIP + 28) return {};
      if (air > 0 && angle > 5.6) return { leanForward: 0.5, rearBrake: last!.telemetry.pitchRate > 1.5 ? 0.4 : 0 };
      if (z > FLIP_LIP - 2) return { leanForward: -1, throttle: 1 };
      return { ...cruise(s, 13), leanForward: z > FLIP_LIP - 7 ? 0.6 : 0 };
    });
    note(`backflip, assist ${assist}`, `turned ${(turned / DEG).toFixed(0)} deg, ${air.toFixed(2)} s of air, banked ${banked} rep`);
    expect(sim.view.crashed).toBe(false);
    expect(ids).toContain('backflip');
    expect(banked).toBeGreaterThan(250);
  });

  test('a whip that comes back straight', () => {
    const sim = make(1, track);
    startAt(sim, 135, 18);
    let air = 0;
    const { ids } = score(sim, 7, (_t, s, last) => {
      if (last && airborne(last) && s.view.position.z > LIP) air += 1 / TICK_HZ;
      return { ...cruise(s, 18), ...(air > 0 && air < 0.8 ? { steer: 1, leanSide: 1 } : {}) };
    });
    expect(sim.view.crashed).toBe(false);
    expect(ids).toContain('whip');
  });

  test('the front brake raises the rear', () => {
    const sim = make(1);
    sim.launch({ x: 0, y: 0, z: 12 });
    const { ids } = score(sim, 4, () => ({ frontBrake: sim.view.velocity.z > 2 ? 1 : 0, leanForward: 0.6 }));
    expect(ids).toContain('stoppie');
    expect(sim.view.crashed).toBe(false);
  });
});

describe('crashes and landings', () => {
  const drop = (height: number, assist: number, input: Partial<RiderInput> = {}, spin?: Vec3) => {
    const sim = make(assist);
    sim.reset({ x: 0, y: MX250.comHeight + height, z: 0 }, 0);
    sim.launch({ x: 0, y: 0, z: 10 }, spin);
    const events = ride(sim, 2.5, () => input);
    return { sim, events, crashes: events.filter((e) => e.type === 'crash').length };
  };

  test('a flat drop on the wheels is ridden out, with learner help from any height on the track', () => {
    const limit = (assist: number) => {
      let h = 0.5;
      while (h < 12 && drop(h, assist).crashes === 0) h += 0.25;
      return h;
    };
    const [sim, assisted] = [limit(0), limit(DEFAULT_ASSIST)];
    note('flat drop that crashes', `${sim} m at assist 0, ${assisted} m at assist ${DEFAULT_ASSIST}`);
    expect(sim).toBeGreaterThan(2);
    expect(assisted).toBeGreaterThan(7);
  });

  test('landing with hands off, on its side or across crashes once', () => {
    expect(drop(1.5, 1, { pose: 'no-hander' })).toMatchObject({ crashes: 1, sim: { crashReason: 'pose' } });
    expect(drop(2, 0, {}, { x: 0, y: 0, z: 30 }).crashes).toBe(1);
    expect(drop(2, 0, {}, { x: 0, y: 12, z: 0 }).crashes).toBe(1);
  });

  test('landing is reported on the step of first contact, and predicts bottoming', () => {
    for (const h of [0.3, 3]) {
      const sim = make(1);
      sim.reset({ x: 0, y: MX250.comHeight + h, z: 0 }, 0);
      let inAir = false;
      let deepest = 0;
      let bottomOut = -1;
      ride(sim, 2, () => ({}), (s) => {
        const landed = s.events.find((e) => e.type === 'landing');
        expect(landed !== undefined).toBe(inAir && !airborne(s));
        if (landed && bottomOut < 0) bottomOut = landed.bottomOut;
        inAir = airborne(s);
        deepest = Math.max(deepest, sim.view.front.compression / 0.3, sim.view.rear.compression / 0.3);
      });
      note(`landing from ${h} m`, `predicted bottom-out ${bottomOut.toFixed(2)}, reached ${(deepest * 100).toFixed(0)}% of travel`);
      expect(bottomOut > 0).toBe(deepest >= 1);
      expect(bottomOut).toBeLessThan(0.9);
    }
  });

  test('a crash tumbles to rest; reset stands the bike up and reports respawn', () => {
    const { sim } = drop(1.5, 1, { pose: 'superman' });
    ride(sim, 8, () => ({ throttle: 1 }));
    expect(speedOf(sim.view.velocity)).toBeLessThan(0.3);
    sim.reset({ x: 3, y: 0, z: 4 }, 1);
    expect(sim.view.crashed).toBe(false);
    const first = sim.step(IDLE);
    expect(first.events).toEqual([{ type: 'respawn' }]);
    expect(first.telemetry.frontGrounded && first.telemetry.rearGrounded).toBe(true);
    expect(sim.step(IDLE).events).toEqual([]);
  });
});

/** Small seeded generator, so a failing run can be repeated. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
/** Fumbling rider: new random controls every 0.1 to 0.8 s. */
function fumble(seed: number): () => RiderInput {
  const next = random(seed);
  const axis = () => (next() < 0.4 ? 0 : Math.max(-1, Math.min(1, next() * 3 - 1.5)));
  const pedal = (chance: number) => (next() < chance ? Math.min(1, next() * 1.5) : 0);
  let left = 0;
  let input = IDLE;
  return () => {
    if (left-- <= 0) {
      left = 24 + next() * 170;
      input = {
        throttle: pedal(0.75), frontBrake: pedal(0.15), rearBrake: pedal(0.15), clutch: pedal(0.1),
        steer: axis(), leanForward: axis(), leanSide: axis(),
        shiftUp: false, shiftDown: false,
        pose: next() < 0.1 ? 'no-footer' : 'seated',
      };
    }
    return input;
  };
}

test('ten minutes of random riding stays finite, sane and fast', { timeout: 120_000 }, () => {
  for (const assist of [0, 1]) {
    const sim = make(assist, track);
    const scorer = new RunScorer();
    const rider = fumble(7 + assist);
    const next = random(99);
    const steps = 600 * TICK_HZ;
    const times = new Float64Array(steps);
    let crashes = 0;
    let down = 0;
    let fastest = 0;
    let wasAir = false;
    let bad = 0;
    for (let i = 0; i < steps; i++) {
      const input = rider();
      const t0 = performance.now();
      const s = sim.step(input);
      times[i] = performance.now() - t0;
      scorer.step(s);
      const v = sim.view;
      const numbers = [
        ...Object.values(v.position), ...Object.values(v.orientation), ...Object.values(v.velocity),
        v.steerAngle, v.front.compression, v.front.spin, v.rear.compression, v.rear.spin, sim.energy,
        ...Object.values(s.telemetry).filter((x) => typeof x === 'number'),
        ...s.events.flatMap((e) => Object.values(e).filter((x) => typeof x === 'number')),
      ];
      if (!numbers.every(Number.isFinite) || v.position.y < track.height(v.position.x, v.position.z)) bad++;
      fastest = Math.max(fastest, s.telemetry.speed);
      const landed = s.events.some((e) => e.type === 'landing');
      if (!v.crashed && landed !== (wasAir && !airborne(s))) bad++;
      wasAir = airborne(s);
      if (s.events.some((e) => e.type === 'crash')) crashes++;
      if (v.crashed && ++down > 1.5 * TICK_HZ) {
        down = 0;
        sim.reset({ x: next() * 6 - 3, y: 0, z: next() * 330 }, next() * 0.4 - 0.2);
        wasAir = false;
      }
    }
    times.sort();
    const at = (share: number) => (times[Math.floor(steps * share)]! * 1000).toFixed(0);
    note(`random 10 min, assist ${assist}`, `${crashes} crashes, top speed ${fastest.toFixed(1)} m/s, step median ${at(0.5)} us, 99% ${at(0.99)} us`);
    expect(bad).toBe(0);
    expect(fastest).toBeLessThan(50);
    expect(times[steps / 2]!).toBeLessThan(0.5);
  }
});

test('the same input gives exactly the same ride', () => {
  const run = () => {
    const sim = make(0.5, track);
    const rider = fumble(42);
    const out: string[] = [];
    for (let i = 0; i < 60 * TICK_HZ; i++) {
      const s = sim.step(rider());
      if (sim.view.crashed && i % 480 === 0) sim.reset({ x: 0, y: 0, z: 40 }, 0);
      if (i % 24 === 0) out.push(JSON.stringify([s, sim.view]));
    }
    return out;
  };
  expect(run()).toEqual(run());
});

test('broken input is ignored', () => {
  const sim = make(1);
  ride(sim, 1, () => ({ throttle: NaN, steer: Infinity, leanForward: -Infinity, frontBrake: 40 }));
  expect(Object.values(sim.view.position).every(Number.isFinite)).toBe(true);
  expect(sim.view.crashed).toBe(false);
});
