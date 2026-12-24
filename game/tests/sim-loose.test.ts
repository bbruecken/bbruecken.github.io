/** Tyres that break loose, stay loose while gas or brake keeps them slipping, and snap back. */
import { afterEach, expect, test } from 'vitest';
import type { RiderInput, Surface } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { DEFAULT_ASSIST, flatGround, writeTuning } from '../src/sim/index.ts';
import { TUNING } from '../src/sim/tuning.ts';
import { slipIntensity } from '../src/render/roost.ts';
import { bike, cruise, DEG } from './sim-rider.ts';

const DT = 1 / TICK_HZ;
const ids = ['bike-gas-125', 'bike-gas-250', 'bike-gas-450', 'bike-electric-mx', 'bike-electric-pro'];
/** Grip hooked up, and the least and most of it lost once loose. */
const SURFACES: [Surface, number, number, number][] = [
  ['hardpack', 0.99, 0.32, 0.43], ['grass', 0.77, 0.32, 0.43], ['loam', 1.1, 0.26, 0.34],
  ['mud', 0.55, 0.24, 0.32], ['sand', 0.66, 0.15, 0.24],
];

afterEach(() => {
  writeTuning('tyre.overall', 1);
  writeTuning('tyre.looseLoss', 1);
});

/** On training wheels, where the rear does not hop as it catches. Held for 1.4 s, then eased for 0.8 s, then let go: grip at each stage and the time to catch, s. */
function trace(id: string, surface: Surface, kmh: number, held: Partial<RiderInput>, eased: Partial<RiderInput>) {
  const b = bike(1, flatGround(surface), id);
  b.start(0, kmh / 3.6);
  const r = { peak: b.sim.tyres.rear.grip, held: 0, eased: 0, back: Infinity, wheel: Infinity, jump: 0, crash: null as string | null };
  let last = NaN;
  for (let i = 0; i < 3.2 * TICK_HZ; i++) {
    const t = i * DT;
    b.step(t < 1.4 ? held : t < 2.2 ? eased : {});
    const { grip, slip } = b.sim.tyres.rear;
    if (i > 0) r.jump = Math.max(r.jump, Math.abs(grip - last));
    last = grip;
    r.peak = Math.max(r.peak, grip);
    if (t < 1.4) r.held = grip;
    else if (t < 2.2) r.eased = grip;
    else {
      if (grip > 0.92 * r.peak) r.back = Math.min(r.back, t - 2.2);
      if (Math.abs(slip) < 0.1) r.wheel = Math.min(r.wheel, t - 2.2);
    }
  }
  r.crash = b.sim.crashReason;
  return r;
}

test.each(SURFACES)('%s: grip drops when the rear breaks loose, stays down on less gas or brake, and is back at once when let go',
  (surface, peak, least, most) => {
    for (const id of ids)
      for (const [name, r] of [
        ['gas', trace(id, surface, 32, { throttle: 1, steer: 1 }, { throttle: 0.55, steer: 1 })],
        ['brake', trace(id, surface, 75, { rearBrake: 1, steer: 0.6 }, { rearBrake: 0.45, steer: 0.6 })],
      ] as const) {
        const what = `${id} ${name}`;
        expect(r.crash, what).toBeNull();
        // The surface's own grip, a little more or less as weight comes and goes.
        expect(r.peak, what).toBeGreaterThan(peak * 0.98);
        expect(r.peak, what).toBeLessThan(peak * TUNING.tyre.weight.range[1] + 0.005);
        for (const loose of [r.held, r.eased]) {
          expect(1 - loose / r.peak, what).toBeGreaterThan(least);
          // A lightly loaded rear holds up to a tenth less on top of that.
          expect(1 - loose / peak, what).toBeLessThan(1 - (1 - most) * 0.9);
        }
        expect(r.back, what).toBeLessThan(0.33);
        expect(r.wheel, what).toBeLessThan(0.35);
        // Never a step: that would make the bike jitter.
        expect(r.jump, what).toBeLessThan(0.04);
      }
  });

test.each(ids)('%s: on training wheels letting go of a slide at 15 to 35° never throws the rider; at the default not up to 25°', (id) => {
  let caught = 0;
  for (const assist of [1, DEFAULT_ASSIST])
  for (const [surface] of SURFACES)
    for (const how of ['gas', 'brake'] as const)
      for (const kmh of [20, 40, 60])
        for (const angle of assist === 1 ? [15, 25, 35] : [15, 25])
          for (const after of [0, 1]) {
            const b = bike(assist, flatGround(surface), id);
            b.start(0, (kmh * (how === 'gas' ? 0.95 : 1.25)) / 3.6);
            const slide = how === 'gas' ? { throttle: 1, steer: 1 } : { rearBrake: 1, steer: 1 };
            let out = 0;
            for (let t = 0; t < 2 && out < angle; t += DT) out = b.step(slide).telemetry.yawOffset / DEG;
            if (out < angle) continue; // not every bike slides that far at that speed
            caught++;
            let straight = Infinity, past = 0;
            for (let t = 0; t < 1.5; t += DT) {
              const now = b.step({ steer: after }).telemetry.yawOffset / DEG;
              if (now < 6) straight = Math.min(straight, t);
              if (t < 0.8) past = Math.max(past, -now);
            }
            const what = `assist ${assist}, ${surface} ${how} ${kmh} km/h ${angle}°, stick ${after}`;
            expect(b.sim.crashReason, what).toBeNull();
            if (assist === 1 || after === 0) expect(straight, what).toBeLessThan(assist === 1 ? 0.65 : 1.5);
            expect(past, what).toBeLessThan(assist === 1 ? 20 : 45);
          }
  expect(caught).toBeGreaterThan(80);
});

test('a leaned front that lets go is saved by letting go of the brake early', () => {
  for (const id of ids) {
    const tuck = (held: number) => {
      const b = bike(DEFAULT_ASSIST, flatGround('grass'), id);
      b.start(0, 45 / 3.6);
      for (let t = 0; t < 1; t += DT) b.step({ steer: 0.85, throttle: cruise(b, 45 / 3.6) });
      let loose = 0;
      for (let t = 0; t < 2 && !b.sim.view.crashed; t += DT) {
        b.step(t < held ? { steer: 0.85, frontBrake: 1 } : {});
        loose = Math.max(loose, b.sim.tyres.front.loose);
      }
      return { loose, crash: b.sim.crashReason, after: b.sim.tyres.front.loose };
    };
    const early = tuck(0.2);
    expect(early.loose, id).toBeGreaterThan(0.5);
    expect(early.crash, id).toBeNull();
    expect(early.after, id).toBeLessThan(0.1);
    expect(tuck(2).crash, id).not.toBeNull();
  }
});

test('the spray stops as the rear bites', () => {
  const b = bike(DEFAULT_ASSIST, flatGround('loam'), 'bike-gas-450');
  b.start(0, 32 / 3.6);
  const spray = () => {
    const { slip, slipAngle, loadShare } = b.sim.tyres.rear;
    // The real wheel speeds, from what the tyre reports.
    const along = b.speed * Math.cos(slipAngle);
    return slipIntensity({
      grounded: true, omega: (1 + slip) * along, radius: 1, along, across: b.speed * Math.sin(slipAngle), load: loadShare,
    } as Parameters<typeof slipIntensity>[0]);
  };
  for (let t = 0; t < 1.4; t += DT) b.step({ throttle: 1, steer: 1 });
  expect(spray()).toBeGreaterThan(0.3);
  for (let t = 0; t < 0.45; t += DT) b.step({});
  expect(spray()).toBeLessThan(0.05);
});

test('respawning hooks the tyres up again, and the same ride gives the same grip', () => {
  const run = () => {
    const b = bike(DEFAULT_ASSIST, flatGround('mud'));
    b.start(0, 5);
    for (let i = 0; i < 200; i++) b.step({ throttle: 1, steer: 1 });
    return b;
  };
  const b = run();
  expect(b.sim.tyres.rear.loose).toBeGreaterThan(0.8);
  expect(b.sim.tyres.rear.loose).toBe(run().sim.tyres.rear.loose);
  b.start(0, 5);
  expect(b.sim.tyres.rear.loose).toBe(0);
});

test('the two grip sliders do what they say', () => {
  const loss = () => {
    const r = trace('bike-gas-250', 'hardpack', 32, { throttle: 1, steer: 1 }, { throttle: 1, steer: 1 });
    expect(r.crash).toBeNull();
    return [r.peak, 1 - r.held / r.peak] as const;
  };
  const [peak, lost] = loss();
  writeTuning('tyre.overall', 1.2);
  expect(loss()[0]).toBeCloseTo(peak * 1.2, 1);
  writeTuning('tyre.overall', 1);
  writeTuning('tyre.looseLoss', 1.5);
  expect(loss()[1]).toBeCloseTo(lost * 1.5, 1);
});
