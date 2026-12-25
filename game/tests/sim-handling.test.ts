import { afterAll, describe, expect, test } from 'vitest';
import type { Surface } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { BIKES } from '../src/garage/bikes.ts';
import {
  createBikeSim, createTestTrack, DEFAULT_ASSIST, FEEL_SLIDERS, flatGround, readTuning,
  TEST_TRACK, writeTuning,
} from '../src/sim/index.ts';
import { IDLE, MX250, testPowertrain } from './sim-fixture.ts';
import { bike, CARELESS, corner, cruise, DEG, FLIP_LIP, flipRamp, jump, lap, powerSlide, SMOOTH } from './sim-rider.ts';

const DT = 1 / TICK_HZ;
const LEVELS = [0, DEFAULT_ASSIST, 1];
const track = createTestTrack();
const { tabletop } = TEST_TRACK;
const LIP = tabletop.start + tabletop.up;
const measured: string[] = [];
const note = (name: string, text: string) => measured.push(`${name.padEnd(26)} ${text}`);
afterAll(() => console.log(['Handling:', ...measured].join('\n  ')));
const deg = (r: number) => (r / DEG).toFixed(0);

describe('the rider as a moving mass', () => {
  test('preload pops the bike higher when timed at the lip, and costs height when late', () => {
    const height = (from: number, release: number) =>
      jump(DEFAULT_ASSIST, track, 130, LIP - 1, 13.5, { before: (z) => ({ leanForward: z > from && z < release ? -1 : 0 }) }).apex;
    const still = height(999, 0);
    const gains = [-9, -6, -5, -4, -3, -2, -1, 0, 1].map((at) => [at, height(LIP - 15, LIP + at) - still] as const);
    const late = height(LIP - 2, LIP + 9) - still;
    const best = gains.reduce((a, b) => (b[1] > a[1] ? b : a));
    note('preload, cm gained', gains.map(([at, g]) => `${at} m: ${(g * 100).toFixed(0)}`).join(', ') + `; crouching only at the lip ${(late * 100).toFixed(0)}`);
    expect(best[1]).toBeGreaterThan(0.12);
    expect(best[0]).toBeGreaterThan(-6);
    expect(best[0]).toBeLessThan(1);
    expect(late).toBeLessThan(-0.12);
    expect(gains[0]![1]).toBeLessThan(best[1] / 2);
  });

  test('coasting gains no more energy than the rider puts in', () => {
    for (const assist of LEVELS) {
      const sim = createBikeSim({
        spec: MX250, ground: track, assist,
        powertrain: testPowertrain(MX250.powertrain as Parameters<typeof testPowertrain>[0]),
      });
      sim.reset({ x: 0, y: 0, z: 40 }, 0);
      sim.launch({ x: 0, y: 0, z: 14 });
      const start = sim.energy;
      let over = -Infinity;
      for (let i = 0; i < 8 * TICK_HZ && !sim.view.crashed; i++) {
        sim.step({ ...IDLE, clutch: 1, leanForward: Math.sin(i / 30), leanSide: 0.3 * Math.sin(i / 50) });
        over = Math.max(over, sim.energy - start - sim.riderWork);
      }
      note(`pumping, assist ${assist}`, `rider put in ${sim.riderWork.toFixed(0)} J; energy beyond that ${over.toFixed(1)} J`);
      expect(over).toBeLessThan(1);
    }
  });
});

describe('in the air', () => {
  const V = 17;
  const turned = (assist: number, during: Parameters<typeof jump>[5] extends infer O ? NonNullable<O>['during' & keyof NonNullable<O>] : never) =>
    jump(assist, track, 130, LIP - 1, V, { during });

  test('body movement tips the bike in proportion, never flips it, and lets go cleanly', () => {
    for (const assist of LEVELS) {
      const by = (lean: number, until = 9) => turned(assist, (air) => ({ leanForward: air < until ? lean : 0 }));
      const still = by(0);
      const some = [-0.2, -0.5, -1, 0.5, 1].map((lean) => (by(lean).turned - still.turned) / DEG);
      const let_go = (by(-1, 0.5).turned - still.turned) / DEG;
      note(`lean in air, assist ${assist}`, `degrees nose-up for stick back 0.2 / 0.5 / 1: ${some.slice(0, 3).map((x) => x.toFixed(0)).join(' / ')}; forward 0.5 / 1: ${some.slice(3).map((x) => x.toFixed(0)).join(' / ')}; back 0.5 s then let go ${let_go.toFixed(0)}`);
      expect(some[0]).toBeGreaterThan(2);
      expect(some[1]).toBeGreaterThan(some[0]! * 1.5);
      expect(some[2]).toBeGreaterThan(some[1]! * 1.3);
      expect(some[2]).toBeLessThan(60);
      expect(some[4]).toBeLessThan(-8);
      expect(Math.abs(let_go)).toBeLessThan(10);
      expect(by(0).crash).toBeNull();
      expect(by(-0.5).crash).toBeNull();
    }
  });

  test('throttle lifts the nose and the rear brake drops it, with help too', () => {
    for (const assist of LEVELS) {
      const still = turned(assist, () => ({})).turned;
      const gas = (turned(assist, () => ({ throttle: 1 })).turned - still) / DEG;
      const brake = (turned(assist, () => ({ rearBrake: 1 })).turned - still) / DEG;
      note(`pedals in air, assist ${assist}`, `throttle ${gas.toFixed(0)} deg, rear brake ${brake.toFixed(0)}`);
      expect(gas).toBeGreaterThan(8);
      expect(brake).toBeLessThan(-8);
    }
  });

  test('a flip needs lean and throttle together, and below full help a big ramp', () => {
    const spin = (until: number) => ({
      during: (_air: number, t: number, rate: number) =>
        (t < until ? { leanForward: -1, throttle: 1 } : { leanForward: 0.5, rearBrake: rate > 1.5 ? 0.4 : 0 }),
    });
    const committed = {
      before: (z: number) => ({
        leanForward: z > FLIP_LIP - 2 ? -1 : z > FLIP_LIP - 7 ? 0.6 : 0,
        ...(z > FLIP_LIP - 2 ? { throttle: 1 } : {}),
      }),
      ...spin(3.8),
    };
    for (const assist of LEVELS) {
      const small = jump(assist, track, 130, LIP - 1, 13.5, spin(3.8));
      const big = jump(assist, flipRamp(), 12, FLIP_LIP - 0.5, 13, committed);
      note(`flip, assist ${assist}`, `ordinary jump ${deg(small.turned)} deg; big ramp ${deg(big.turned)} deg, ${big.crash ?? 'rides away'}`);
      if (assist < 1) expect(small.turned).toBeLessThan(150 * DEG);
      expect(big.turned).toBeGreaterThan(200 * DEG);
      if (assist > 0) expect(big.crash).toBeNull();
    }
  });
});

describe('grip', () => {
  test('berms carry more speed than flat corners, and surfaces differ', () => {
    const fastest = (banked: boolean, surface: Surface) => {
      let best = 0;
      for (let v = 8; v < 24; v += 0.75) {
        const kept = corner(DEFAULT_ASSIST, banked, surface, v);
        if (kept === 0) break;
        best = Math.max(best, kept);
      }
      return best;
    };
    const flat = {} as Record<Surface, number>;
    for (const surface of ['hardpack', 'loam', 'grass', 'sand', 'mud'] as const) {
      flat[surface] = fastest(false, surface);
      const berm = fastest(true, surface);
      note(`15 m corner, ${surface}`, `flat ${flat[surface].toFixed(1)} m/s, berm ${berm.toFixed(1)} m/s`);
      // In a berm the lean is what runs out, not the grip, so grippy ground gains less from one.
      expect(berm, surface).toBeGreaterThan(flat[surface] * 1.06);
    }
    expect(flat.hardpack).toBeGreaterThan(flat.grass);
    expect(flat.grass).toBeGreaterThan(flat.mud);
  }, 180_000);

  test('a rider can hang the tail out on the throttle and ride away', () => {
    for (const surface of ['loam', 'grass', 'sand', 'hardpack'] as const) {
      let best = 0;
      for (const v of [8, 11, 14])
        for (const stick of [0.6, 0.8, 1])
          for (const want of [20, 28])
            for (const gain of [0.03, 0.06]) {
              const r = powerSlide(DEFAULT_ASSIST, surface, v, stick, want, gain);
              if (!r.crashed) best = Math.max(best, r.longest);
            }
      note(`power slide, ${surface}`, `held up to ${best.toFixed(1)} s without falling`);
      if (surface !== 'hardpack') expect(best, surface).toBeGreaterThan(0.5);
    }
  }, 180_000);

  test('the front washes out when grabbed in a corner, not when squeezed', () => {
    const brakeIn = (assist: number, frontBrake: number, steer = 0.6) => {
      const b = bike(assist);
      b.start(0, 12);
      for (let t = 0; t < 3 && !b.sim.view.crashed && b.speed > 1; t += DT)
        b.step({ steer, throttle: t < 1.2 ? cruise(b, 12) : 0, frontBrake: t < 1.2 ? 0 : frontBrake });
      return b.sim.crashReason;
    };
    const most = LEVELS.map((a) => [0.2, 0.35, 0.5, 0.7, 1].filter((f) => brakeIn(a, f) === null).at(-1) ?? 0);
    note('front brake in a turn', `most survived at assist ${LEVELS.join(' / ')}: ${most.join(' / ')}`);
    expect(most[0]).toBeGreaterThan(0.1);
    expect(most[0]).toBeLessThan(1);
    // With the assist it takes a deep lean and a held brake.
    expect(most[1]).toBeGreaterThan(0.4);
    expect(brakeIn(0.5, 1, 0.85)).not.toBeNull();
    expect(brakeIn(0.5, 0.35, 0.7)).toBeNull();
    expect(most[2]).toBe(1);
  });

  test('hard front braking lifts the rear unless the rider sits back', () => {
    const stop = (assist: number, frontBrake: number, rearBrake: number, leanForward: number) => {
      const b = bike(assist);
      b.start(0, 60 / 3.6);
      let nose = 0;
      for (let t = 0; t < 8 && !b.sim.view.crashed && b.speed > 0.3; t += DT) {
        b.step({ frontBrake, rearBrake, leanForward });
        nose = Math.max(nose, -b.pitch);
      }
      return { distance: b.sim.view.position.z, nose, crash: b.sim.crashReason };
    };
    for (const assist of LEVELS) {
      const grab = stop(assist, 1, 0, 0);
      const good = stop(assist, 0.7, 0.4, -1);
      note(`60-0 km/h, assist ${assist}`, `0.7 front and 0.4 rear, weight back ${good.distance.toFixed(1)} m; full front only: nose down ${deg(grab.nose)} deg, ${grab.crash ?? `${grab.distance.toFixed(1)} m`}`);
      expect(good.crash).toBeNull();
      expect(good.distance).toBeLessThan(assist === 1 ? 25 : 22);
      // From the default assist up the rear stops at a low stoppie.
      if (assist < 0.5) expect(grab.crash).not.toBeNull();
      else expect(grab.crash).toBeNull();
    }
  });
});

describe('getting on the gas and turning in', () => {
  test('at the default a launch warns before it loops out, and weight forward holds it down', () => {
    const launch = (assist: number, leanForward: number) => {
      const b = bike(assist);
      let warned = 0;
      let t = 0;
      for (; t < 4 && !b.sim.view.crashed; t += DT) {
        b.step({ throttle: 1, leanForward });
        if (!warned && b.pitch > 15 * DEG) warned = t;
      }
      return { warned, t, crash: b.sim.crashReason };
    };
    const neutral = launch(DEFAULT_ASSIST, 0);
    const forward = launch(DEFAULT_ASSIST, 1);
    note('full-throttle launch', `neutral: front up 15 deg at ${neutral.warned.toFixed(1)} s, ${neutral.crash ? `over at ${neutral.t.toFixed(1)} s` : 'stays up'}; forward: ${forward.crash ?? 'stays down'}`);
    expect(neutral.t - neutral.warned).toBeGreaterThan(0.5);
    expect(forward.crash).toBeNull();
    expect(launch(1, 0).crash).toBeNull();
  });

  test('turns in quickly at any speed without falling', () => {
    for (const kmh of [25, 40, 55, 70]) {
      const b = bike(DEFAULT_ASSIST);
      b.start(0, kmh / 3.6);
      const rates: number[] = [];
      let heading = 0;
      let quarter = 0;
      let lean = 0;
      for (let t = 0; t < 5; t += DT) {
        const { yawRate, roll } = b.step({ steer: 0.75, throttle: cruise(b, kmh / 3.6) }).telemetry;
        rates.push(yawRate);
        heading = Math.atan2(b.sim.view.velocity.x, b.sim.view.velocity.z);
        if (!quarter && heading > 89 * DEG) quarter = t;
        lean = Math.max(lean, -roll);
      }
      const steady = rates.slice(-TICK_HZ).reduce((a, c) => a + c, 0) / TICK_HZ;
      const reached = rates.findIndex((r) => r > 0.9 * steady) * DT;
      note(`turn-in at ${kmh} km/h`, `90% of turn rate in ${reached.toFixed(2)} s, 90 deg in ${quarter.toFixed(1)} s, lean ${deg(lean)} deg`);
      expect(b.sim.view.crashed).toBe(false);
      expect(reached).toBeLessThan(0.6);
    }
  });
});

describe('the test track', () => {
  const clean = (assist: number, from: number, to: number, lip: number, kmh: number) => {
    const b = bike(assist, track);
    b.start(from, kmh / 3.6);
    for (let t = 0; t < 15 && !b.sim.view.crashed && b.sim.view.position.z < to; t += DT)
      b.step({ throttle: b.sim.view.position.z < lip ? Math.max(0.05, cruise(b, kmh / 3.6)) : 0.1 });
    return !b.sim.view.crashed;
  };
  const speeds = [25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90];

  test('jumps forgive a wrong speed', () => {
    const { doubleTakeoff } = TEST_TRACK;
    for (const assist of LEVELS) {
      const table = speeds.filter((v) => clean(assist, 110, 228, LIP, v));
      const double = speeds.filter((v) => clean(assist, 200, 325, doubleTakeoff.start + doubleTakeoff.up, v));
      note(`km/h survived, assist ${assist}`, `tabletop ${table.join(' ')}; double ${double.join(' ')}`);
      if (assist === 0) continue;
      for (const v of speeds.filter((x) => x <= 70)) expect(table, `${v}`).toContain(v);
      for (const v of [45, 50, 55, 60, 65]) expect(double, `${v}`).toContain(v);
    }
  }, 60_000);

  test('whoops reward weight a little back and punish weight forward', () => {
    const paces = [50, 52.5, 55, 57.5, 60, 62.5, 65, 67.5, 70, 72.5, 75, 77.5, 80, 85, 90, 95, 100, 110, 120];
    const ride = (leanForward: number) => {
      const through: number[] = [];
      let out = 0;
      for (const kmh of paces) {
        const b = bike(DEFAULT_ASSIST, track);
        b.start(42, kmh / 3.6);
        for (let t = 0; t < 12 && !b.sim.view.crashed && b.sim.view.position.z < 94; t += DT)
          b.step({ leanForward, throttle: cruise(b, kmh / 3.6) });
        if (b.sim.view.crashed) continue;
        through.push(kmh);
        if (kmh === 60) out = b.speed * 3.6;
      }
      return { through, out };
    };
    const [back, still, forward] = [ride(-0.3), ride(0), ride(0.5)];
    for (const [name, r] of [['0.3 back', back], ['neutral', still], ['0.5 forward', forward]] as const)
      note(`whoops, weight ${name}`, `clean at ${r.through.join(' ')} km/h; 60 in, ${r.out ? r.out.toFixed(0) : 'crash'} out`);
    expect(back.through.length).toBeGreaterThan(still.through.length);
    expect(still.through.length).toBeGreaterThan(forward.through.length);
    expect(back.out).toBeGreaterThan(still.out);
  });

  test('the berm catches a late, full-stick turn at 60 km/h', () => {
    for (const assist of [DEFAULT_ASSIST, 1])
      for (const kmh of [45, 50, 55, 60]) {
        const b = bike(assist, track);
        b.start(300, kmh / 3.6);
        for (let t = 0; t < 10 && !b.sim.view.crashed && !(b.sim.view.velocity.z < 0 && b.sim.view.position.z < 345); t += DT)
          b.step({ steer: b.sim.view.position.z > 345 ? 1 : 0, throttle: cruise(b, kmh / 3.6) });
        expect(b.sim.crashReason, `${kmh} km/h at ${assist}`).toBeNull();
      }
  });

  test('diving into the landing crashes, a level landing on the slope is easy, casing the double costs speed', () => {
    const { doubleTakeoff } = TEST_TRACK;
    const lip = doubleTakeoff.start + doubleTakeoff.up;
    const cased = [36, 38, 40, 42].map((v) => jump(DEFAULT_ASSIST, track, 215, lip - 0.5, v / 3.6));
    const dive = jump(DEFAULT_ASSIST, track, 130, LIP - 1, 17, { during: () => ({ leanForward: 1, rearBrake: 1 }) });
    const level = jump(DEFAULT_ASSIST, track, 130, LIP - 1, 17);
    const show = (r: ReturnType<typeof jump>) => `${r.crash ?? 'clean'}, slope error ${deg(r.slopeError)} deg, bottomOut ${r.bottomOut.toFixed(2)}`;
    note('double at 36 38 40 42 km/h', cased.map((r) => r.crash ?? 'clean').join(', '));
    note('tabletop at 61 km/h', `hands off: ${show(level)}; forward and rear brake: ${show(dive)}`);
    // Coming down short on the wheels is a hard landing, not a crash.
    for (const r of cased) expect(r.crash).toBeNull();
    expect(Math.max(...cased.map((r) => r.bottomOut))).toBeGreaterThan(level.bottomOut);
    expect(level.crash).toBeNull();
    expect(level.bottomOut).toBeLessThan(0.6);
    expect(dive.crash).not.toBeNull();
  });

  test.each([...BIKES.keys()])('%s: a smooth rider gets round at the default, a careless one does not', (id) => {
    const smooth = lap(DEFAULT_ASSIST, track, id, SMOOTH);
    const careless = lap(DEFAULT_ASSIST, track, id, CARELESS);
    note(`lap, ${id}`, `smooth ${smooth.crash ?? `${smooth.time.toFixed(1)} s`}; careless ${careless.crash ?? `${careless.time.toFixed(1)} s`} at ${careless.at.toFixed(0)} m`);
    expect(smooth.crash).toBeNull();
    expect(smooth.time).toBeLessThan(70);
    expect(careless.crash).not.toBeNull();
  });
});

test('a flat landing from tabletop height is survivable and costs something', () => {
  const drop = (assist: number, height: number) => {
    const b = bike(assist, flatGround(), 'bike-gas-250');
    b.sim.reset({ x: 0, y: 0.87 + height, z: 0 }, 0);
    b.sim.launch({ x: 0, y: 0, z: 12 });
    let bottomOut = -1;
    for (let t = 0; t < 2.5; t += DT)
      for (const e of b.step({ clutch: 1 }).events) if (e.type === 'landing' && bottomOut < 0) bottomOut = e.bottomOut;
    return { bottomOut, crash: b.sim.crashReason };
  };
  for (const assist of LEVELS) {
    const grades = [0.5, 1, 1.5, 2.2, 3].map((h) => drop(assist, h).bottomOut);
    let limit = 0.5;
    while (limit < 10 && drop(assist, limit).crash === null) limit += 0.25;
    note(`flat drop, assist ${assist}`, `${limit < 10 ? `crashes from ${limit} m` : 'ridden out up to 10 m'}; bottomOut at 0.5 / 1 / 1.5 / 2.2 / 3 m: ${grades.map((g) => g.toFixed(2)).join(' / ')}`);
    expect(limit).toBeGreaterThan(tabletop.height + 0.5);
    for (let i = 1; i < grades.length; i++) expect(grades[i]).toBeGreaterThan(grades[i - 1]!);
    expect(grades[3]).toBeGreaterThan(0.3);
    expect(grades[4]).toBeLessThan(1);
  }
});

test('tyre readings and live tuning', () => {
  const b = bike(1);
  for (let t = 0; t < 1; t += DT) b.step({});
  const { front, rear } = b.sim.tyres;
  expect(front.loadShare).toBeCloseTo(1, 1);
  expect(rear.loadShare).toBeCloseTo(1, 1);
  expect(front.sag).toBeCloseTo(b.sim.view.front.compression, 2);
  b.start(0, 15);
  for (let t = 0; t < 0.5; t += DT) b.step({ rearBrake: 1, clutch: 1 });
  expect(b.sim.tyres.rear.slip).toBeLessThan(-0.5);
  expect(b.sim.tyres.rear.gripUsed).toBeGreaterThan(0.8);

  for (const { path, min, max } of FEEL_SLIDERS) {
    const now = readTuning(path);
    expect(now, path).toBeGreaterThanOrEqual(min);
    expect(now, path).toBeLessThanOrEqual(max);
  }
  expect(() => readTuning('air.nothing')).toThrow();
  const lean = () => {
    b.start(0, 12);
    let roll = 0;
    for (let t = 0; t < 1.5; t += DT) roll = b.step({ steer: 1, throttle: cruise(b, 12) }).telemetry.roll;
    return -roll;
  };
  const before = readTuning('tyre.sideGrip');
  const normal = lean();
  try {
    writeTuning('tyre.sideGrip', 0.9);
    expect(lean()).toBeLessThan(normal - 3 * DEG);
  } finally {
    writeTuning('tyre.sideGrip', before);
  }
  expect(lean()).toBeCloseTo(normal, 6);
});
