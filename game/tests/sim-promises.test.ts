/** What the riding promises: no controls throw the rider, too fast runs wide, and the body is what turns tighter. */
import { afterAll, describe, expect, test } from 'vitest';
import type { Ground, RiderInput, Surface } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { getMap } from '../src/maps/index.ts';
import { flatGround, groundFromHeight } from '../src/sim/index.ts';
import { bike, cruise, DEG, turnedInAir, type Bike } from './sim-rider.ts';

const DT = 1 / TICK_HZ;
const ids = [...BIKES.keys()];
const MODES = [0.25, 0.5, 1];
const [PRO, WEEKEND] = MODES as [number, number];
const SURFACES = ['hardpack', 'loam', 'sand', 'mud', 'grass', 'concrete'] as const satisfies readonly Surface[];
const SPEEDS = [10, 20, 35, 50, 65, 80, 95, 110];
type Input = Partial<RiderInput>;
const measured: string[] = [];
afterAll(() => console.log(['Promises:', ...measured].join('\n  ')));

/** The same dice every time. */
function dice(seed: number) {
  let s = seed;
  const roll = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  return { roll, pick: <T>(of: readonly T[]) => of[Math.floor(roll() * of.length)]! };
}

/** Six seconds of a rider who does anything at all, all the way or half. What threw them, unless a jump, or a thing they hit, did. */
function mad(b: Bike, { pick }: ReturnType<typeof dice>): { fell: string | null; did: string } {
  const did: string[] = [];
  let input: Input = {};
  let next = 0;
  let air = 0;
  let flew = -Infinity;
  for (let i = 0; i < 6 * TICK_HZ; i++) {
    if (i === next) {
      input = {
        steer: pick([0, 1, -1, 1, -1, 0.5, -0.5]), throttle: pick([0, 1, 1, 0.5]),
        frontBrake: pick([0, 0, 1, 0.5]), rearBrake: pick([0, 0, 1, 0.5]),
        leanForward: pick([0, 1, -1, 0]), leanSide: pick([0, 1, -1]),
      };
      next += pick([60, 120, 240, 480]);
      did.push(`${(i * DT).toFixed(2)} s ${JSON.stringify(input)}`);
    }
    const { frontGrounded, rearGrounded } = b.step(input).telemetry;
    air = frontGrounded || rearGrounded ? 0 : air + DT;
    if (air > 0.34) flew = i;
    if (!b.sim.view.crashed) continue;
    const why = b.sim.crashReason!;
    return { fell: i - flew < 1.5 * TICK_HZ || why.startsWith('hit ') ? null : why, did: did.join('; ') };
  }
  return { fell: null, did: '' };
}

/** Puts a bike on the ground at a place, moving along its slope at `v`. */
function put(b: Bike, ground: Ground, at: { x: number; z: number; heading: number }, v: number): void {
  b.start(0, v);
  b.sim.reset({ x: at.x, y: ground.height(at.x, at.z), z: at.z }, at.heading);
  const n = ground.normal(at.x, at.z);
  const [x, z] = [Math.sin(at.heading), Math.cos(at.heading)];
  const up = -(n.x * x + n.z * z) / n.y;
  const level = v / Math.hypot(1, up);
  b.sim.launch({ x: level * x, y: level * up, z: level * z });
}

const GROUNDS: [string, (s: Surface) => Ground][] = [
  ['flat', (s) => flatGround(s)],
  ['uphill', (s) => groundFromHeight((_x, z) => 0.3 * z, () => s)],
  ['downhill', (s) => groundFromHeight((_x, z) => -0.3 * z, () => s)],
  ['across a slope', (s) => groundFromHeight((x) => 0.35 * x, () => s)],
  ['bumps', (s) => groundFromHeight((x, z) => 0.12 * Math.sin(z * 1.1) * Math.sin(x * 0.9 + z * 0.2), () => s)],
  ['berms all round', (s) => groundFromHeight((x, z) => {
    const out = Math.max(Math.hypot(x - 25, z - 20) - 22, 0);
    return out < 6 ? 0.06 * out * out : 2.16 + 0.72 * (out - 6);
  }, () => s)],
  ['patches of everything', () => groundFromHeight((_x, z) => 0.05 * Math.sin(z * 0.8), (x, z) => SURFACES[Math.abs(Math.floor(x / 7) + 3 * Math.floor(z / 7)) % 6]!)],
];

describe('nobody falls by the controls', () => {
  test.each(GROUNDS)('%s: whatever a rider does', (_name, make) => {
    const d = dice(7);
    for (let i = 0; i < 60; i++) {
      const [assist, id, surface, kmh] = [d.pick(MODES), d.pick(ids), d.pick(SURFACES), d.pick(SPEEDS)];
      const ground = make(surface);
      const b = bike(assist, ground, id);
      put(b, ground, { x: 0, z: 0, heading: 0 }, kmh / 3.6);
      const { fell, did } = mad(b, d);
      expect(fell, `${id}, assist ${assist}, ${surface}, ${kmh} km/h: ${did}`).toBeNull();
    }
  }, 120_000);

  test.each(['pine-ridge', 'stadium-cross', 'dust-bowl', 'city'])('%s: whatever a rider does on it', (name) => {
    const { ground, route } = getMap(name);
    const d = dice(11);
    for (let i = 0; i < 60; i++) {
      const [assist, id, kmh] = [d.pick(MODES), d.pick(ids), d.pick(SPEEDS.slice(0, 7))];
      const s = d.roll() * route.length * 0.95;
      const b = bike(assist, ground, id);
      put(b, ground, route.at(s), kmh / 3.6);
      const { fell, did } = mad(b, d);
      expect(fell, `${id}, assist ${assist}, ${s.toFixed(0)} m, ${kmh} km/h: ${did}`).toBeNull();
    }
  }, 120_000);

  test('the classic mistakes, in every mode, on every bike and surface', () => {
    const turn: Input = { steer: 1, throttle: 0.4 };
    const MISTAKES: [string, (t: number) => Input][] = [
      ['full stick held', () => turn],
      ['both brakes leaned over', (t) => (t < 1 ? turn : { steer: 1, frontBrake: 1, rearBrake: 1 })],
      ['sudden gas leaned over', (t) => (t < 1 ? { steer: 1 } : { steer: 1, throttle: 1 })],
      ['letting go in a slide', (t) => (t < 1.2 ? { steer: 1, throttle: 1, rearBrake: t < 0.4 ? 1 : 0 } : {})],
      ['the body on the wrong side and thrown over', (t) => ({ steer: t < 1 ? 1 : -1, leanSide: t < 1 ? 1 : -1, throttle: 1 })],
    ];
    for (const [name, ask] of MISTAKES)
      for (const assist of MODES)
        for (const id of ids)
          for (const surface of SURFACES)
            for (const kmh of [25, 60, 100]) {
              const b = bike(assist, flatGround(surface), id);
              b.start(0, kmh / 3.6);
              for (let t = 0; t < 2.5 && !b.sim.view.crashed; t += DT) b.step(ask(t));
              expect(b.sim.crashReason, `${name}: ${id}, assist ${assist}, ${surface}, ${kmh} km/h`).toBeNull();
            }
  }, 180_000);
});

/** Steady cornering, g; time to turn 45 degrees, s; the deepest lean, degrees; and speed at the end as a share. */
function turn(kmh: number, body: number, { assist = WEEKEND, id = 'bike-gas-250', surface = 'hardpack' as Surface, steer = 1, gas = true } = {}) {
  const v = kmh / 3.6;
  const b = bike(assist, flatGround(surface), id);
  b.start(0, v);
  for (let t = 0; t < 0.5; t += DT) b.step({ throttle: cruise(b, v) });
  const r = { g: 0, t45: Infinity, lean: 0, kept: 0, slide: 0, after: 0 };
  for (let t = 0; t < 3; t += DT) {
    const before = b.sim.view.velocity;
    const { telemetry } = b.step({ steer, leanSide: -body * steer, throttle: gas ? cruise(b, v) : 0 });
    const now = b.sim.view.velocity;
    const way = Math.atan2(now.x, now.z);
    if (r.t45 === Infinity && Math.abs(way) > 45 * DEG) r.t45 = t;
    r.lean = Math.max(r.lean, Math.abs(telemetry.roll) / DEG);
    r.slide = Math.max(r.slide, Math.abs(telemetry.yawOffset) / DEG);
    const turned = Math.abs(before.z * now.x - before.x * now.z) / (Math.hypot(before.x, before.z) * Math.hypot(now.x, now.z));
    if (t > 1.5) r.g += (turned * b.speed) / 1.5 / 9.81;
  }
  r.kept = b.speed / v;
  return r;
}

describe('cornering', () => {
  test('hard, at every speed, and tighter as it gets slower', () => {
    for (const id of ids) {
      let slower = 0;
      for (const [kmh, within] of [[40, 0.75], [60, 1.05], [80, 1.35], [100, 1.7]] as const) {
        const r = turn(kmh, 0, { id });
        measured.push(`${id}, ${kmh} km/h: ${r.g.toFixed(2)} g, 45 deg in ${r.t45.toFixed(2)} s, lean ${r.lean.toFixed(0)}`);
        expect(r.g, `${id} ${kmh}`).toBeGreaterThan(1.42);
        expect(r.t45, `${id} ${kmh}`).toBeLessThan(within);
        expect(r.t45, `${id} ${kmh}`).toBeGreaterThan(slower);
        expect(r.lean, `${id} ${kmh}`).toBeLessThan(65);
        slower = r.t45;
      }
    }
  });

  test('the body to the outside gives a third more, two thirds more when fast, a little more in Pro, in proportion, and the wrong side costs little', () => {
    for (const id of ids)
      for (const kmh of [50, 80, 100]) {
        const none = turn(kmh, 0, { id }).g;
        const [half, full] = [turn(kmh, 0.5, { id }).g / none, turn(kmh, 1, { id }).g / none];
        const pro = turn(kmh, 1, { id, assist: PRO }).g / none;
        const wrong = turn(kmh, -1, { id }).g / none;
        const what = `${id} ${kmh}`;
        measured.push(`body, ${what} km/h: half x${half.toFixed(2)}, full x${full.toFixed(2)}, Pro x${pro.toFixed(2)}, wrong x${wrong.toFixed(2)}`);
        expect(full, what).toBeGreaterThan(kmh > 75 ? 1.62 : 1.33);
        expect(full, what).toBeLessThan(kmh > 75 ? 1.8 : 1.55);
        expect(half, what).toBeGreaterThan(1.1);
        expect(half, what).toBeLessThan(full - 0.1);
        expect(pro, what).toBeGreaterThan(full);
        expect(wrong, what).toBeGreaterThan(0.92);
        expect(wrong, what).toBeLessThan(1);
      }
  });

  test('the reward is felt within a quarter of a second', () => {
    const b = bike(WEEKEND, flatGround(), 'bike-gas-250');
    b.start(0, 70 / 3.6);
    /** Mean cornering force over the last twelfth of a second, m/s². */
    const ride = (seconds: number, leanSide: number) => {
      let from = b.sim.view.velocity;
      for (let t = 0; t < seconds; t += DT) {
        if (t < seconds - 20 * DT) from = b.sim.view.velocity;
        b.step({ steer: 1, leanSide, throttle: cruise(b, 70 / 3.6) });
      }
      const to = b.sim.view.velocity;
      return Math.hypot(to.x - from.x, to.z - from.z) / (20 * DT);
    };
    const before = ride(1.5, 0);
    const quarter = ride(0.25, -1);
    const settled = ride(1, -1);
    expect(quarter - before).toBeGreaterThan(0.85 * (settled - before));
    expect(settled).toBeGreaterThan(before * 1.3);
  });

  test('turning costs speed, the harder the more, and too fast for a bend means wide of it', () => {
    const [straight, some, full] = [0.01, 0.5, 1].map((steer) => turn(80, 0, { steer, gas: false }).kept) as [number, number, number];
    measured.push(`3 s off the gas from 80 km/h keeps ${[straight, some, full].map((x) => (100 * x).toFixed(0)).join(' / ')} % at no, half and full stick`);
    expect(some).toBeLessThan(straight);
    expect(full).toBeLessThan(some);
    // Out where it turned a right angle, m across the way it came: always further, never in a jump.
    let last = 0;
    for (let kmh = 40; kmh <= 110; kmh += 10) {
      const b = bike(WEEKEND, flatGround(), 'bike-gas-250');
      b.start(0, kmh / 3.6);
      for (let t = 0; t < 6 && b.sim.view.velocity.z > 0; t += DT) b.step({ steer: 1, throttle: cruise(b, kmh / 3.6) });
      const wide = b.sim.view.position.z;
      expect(wide, `${kmh} km/h`).toBeGreaterThan(last);
      if (last) expect(wide / last, `${kmh} km/h`).toBeLessThan(2);
      last = wide;
    }
  });
});

/** The owner's lost jumps: off every lip of the stadium, the right stick never touched. */
const HELD: Record<string, Partial<RiderInput>> = { gas: { throttle: 1 }, nothing: {}, 'front brake': { frontBrake: 1 } };
test.each(MODES.flatMap((assist) => Object.keys(HELD).map((air) => [assist, air] as const)))('assist %s: with the stick left alone every jump comes down in line with the landing, on %s', (assist, air) => {
  const held = HELD[air]!;
  const { ground, route } = getMap('stadium-cross');
  const straight = (s: number, on: number) => Math.abs(Math.sin(route.at(s + on).heading - route.at(s).heading)) < 0.1;
  const off: number[] = [];
  for (const kmh of [40, 48, 56, 64, 75])
      for (let s = 5; s < route.length - 60; s += 12) {
        if (!straight(s, 18) || !straight(s, 35)) continue;
        const b = bike(assist, ground, 'bike-electric-mx');
        put(b, ground, route.at(s), kmh / 3.6);
        let flight = 0;
        for (let t = 0; t < 2.6 && !b.sim.view.crashed; t += DT) {
          const { telemetry, events } = b.step(flight > 0 ? held : { throttle: cruise(b, kmh / 3.6) });
          for (const e of events) if (e.type === 'landing' && flight > 0.25) off.push(e.slopeError / DEG);
          flight = telemetry.frontGrounded || telemetry.rearGrounded ? 0 : flight + DT;
        }
        const why = b.sim.crashReason;
        expect(why?.startsWith('hit ') ? null : why, `assist ${assist}, ${air}, from ${s} m at ${kmh}`).toBeNull();
      }
  off.sort((x, y) => x - y);
  const middle = off[off.length >> 1]!;
  measured.push(`${off.length} jumps left alone, assist ${assist}, ${air}: off the slope by ${middle.toFixed(1)} deg, nine in ten under ${off[Math.floor(off.length * 0.9)]!.toFixed(1)}, worst ${off.at(-1)!.toFixed(1)}`);
  expect(middle).toBeLessThan(12);
  expect(off.at(-1)).toBeLessThan(45);
}, 120_000);

test('a landing 40 degrees off that the rider did not cause is rough, not a fall; one forced by the stick is', () => {
  for (const id of ids) {
    const b = turnedInAir(bike(PRO, flatGround(), id), { x: 0, z: 15 }, [9, 0, 0], 1.8, {});
    expect(b.sim.crashReason, id).toBeNull();
    const forced = bike(PRO, flatGround(), id);
    forced.sim.reset({ x: 0, y: 5, z: 0 }, 0);
    forced.sim.launch({ x: 0, y: 2, z: 15 }, { x: 1.1, y: 0, z: 0 });
    for (let t = 0; t < 2 && !forced.sim.view.crashed; t += DT) forced.step({ frontBrake: 1, leanForward: 1 });
    expect(forced.sim.crashReason, id).not.toBeNull();
  }
});

test('slides happen when asked for, hold an angle, and end by themselves', () => {
  for (const id of ids)
    for (const surface of SURFACES)
      for (const [name, slide] of [['gas', { steer: 1, throttle: 1 }], ['rear brake', { steer: 1, rearBrake: 1 }]] as const) {
        const b = bike(WEEKEND, flatGround(surface), id);
        b.start(0, 40 / 3.6);
        let most = 0;
        for (let t = 0; t < 1; t += DT) most = Math.max(most, b.step(slide).telemetry.yawOffset / DEG);
        let left = 0;
        for (let t = 0; t < 1; t += DT) left = Math.abs(b.step({ throttle: 0.2 }).telemetry.yawOffset) / DEG;
        const what = `${id}, ${surface}, ${name}`;
        expect(most, what).toBeGreaterThan(12);
        expect(most, what).toBeLessThan(57);
        expect(left, what).toBeLessThan(4);
        expect(b.sim.crashReason, what).toBeNull();
      }
});
