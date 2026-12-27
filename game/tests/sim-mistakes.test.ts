import { afterAll, describe, expect, test } from 'vitest';
import type { RiderInput } from '../src/contracts/bike.ts';
import { TICK_HZ, type SimStep } from '../src/contracts/sim.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { createTestTrack, DEFAULT_ASSIST, flatGround, TEST_TRACK } from '../src/sim/index.ts';
import { UNIT } from '../src/sim/bump.ts';
import { IDLE } from './sim-fixture.ts';
import { bike, cruise, DEG, flying, type Bike } from './sim-rider.ts';

/**
 * What riders really did on the round 3 build at assist 0.5 and fell over by, or
 * found too tame: numbers are from their recordings.
 */
const DT = 1 / TICK_HZ;
const ids = [...BIKES.keys()];
const SURFACES = ['hardpack', 'loam'] as const;
type Input = Partial<RiderInput>;
const measured: string[] = [];
afterAll(() => console.log(['Riders\' mistakes:', ...measured].join('\n  ')));

interface Ride {
  crash: string | null; slide: number; lean: number; turned: number; speed: number;
  /** Mean slide and speed over the last second. */
  held: number;
  bike: Bike;
}
/** Up to speed, then `input` for `seconds`. Angles in degrees, speeds in km/h. */
function ride(id: string, surface: (typeof SURFACES)[number] | 'grass', kmh: number, seconds: number, input: (t: number, b: Bike) => Input): Ride {
  const b = bike(DEFAULT_ASSIST, flatGround(surface), id);
  b.start(0, kmh / 3.6);
  if (kmh > 0) for (let i = 0; i < 60; i++) b.step({ throttle: cruise(b, kmh / 3.6) });
  const r = { slide: 0, lean: 0, turned: 0, held: 0 };
  let n = 0;
  for (let t = 0; t < seconds && !b.sim.view.crashed; t += DT) {
    const { telemetry } = b.step(input(t, b));
    const slide = b.speed > 1.5 ? Math.abs(telemetry.yawOffset) / DEG : 0;
    r.slide = Math.max(r.slide, slide);
    r.lean = Math.max(r.lean, Math.abs(telemetry.roll) / DEG);
    r.turned += (telemetry.yawRate / DEG) * DT;
    if (t > seconds - 1) { r.held += slide; n++; }
  }
  return { ...r, held: r.held / Math.max(1, n), crash: b.sim.crashReason, speed: b.speed * 3.6, bike: b };
}
const each = (run: (id: string, surface: (typeof SURFACES)[number]) => void) => {
  for (const surface of SURFACES) for (const id of ids) run(id, surface);
};

describe('rear brake skids', () => {
  const SKIDS: [string, number, (t: number) => Input][] = [
    ['75 km/h, tapping the other way, then off and on the gas', 75, (t) =>
      t < 1 ? { rearBrake: 1, steer: t % 0.4 < 0.2 ? -1 : 0 } : { throttle: 0.6 }],
    ['32 km/h, one way and then the other', 32, (t) => ({ rearBrake: 1, steer: t < 0.6 ? 0.7 : -1 })],
    ['27 km/h, full stick, then on the gas', 27, (t) => (t < 0.8 ? { rearBrake: 1, steer: -1 } : { throttle: 0.7, steer: -1 })],
    ['60 km/h, held to a stop', 60, () => ({ rearBrake: 1, steer: 1 })],
  ];
  test.each(SKIDS)('%s', (name, kmh, input) => {
    const slides: number[] = [];
    each((id, surface) => {
      const r = ride(id, surface, kmh, 3.5, input);
      expect(r.crash, `${id} ${surface}`).toBeNull();
      // The heavy ones step out a little less.
      expect(r.slide, `${id} ${surface}`).toBeGreaterThan(11);
      expect(r.slide, `${id} ${surface}`).toBeLessThan(57);
      slides.push(r.slide);
    });
    measured.push(`skid, ${name}: slides ${Math.min(...slides).toFixed(0)} to ${Math.max(...slides).toFixed(0)} deg`);
  });
});

describe('power slides', () => {
  test('full stick and floored holds 15 to 40 degrees from standstill to 42 km/h, and less by 65', () => {
    for (const kmh of [0, 20, 32, 42, 65]) {
      const held: number[] = [];
      each((id, surface) => {
        const v = kmh / 3.6;
        const r = ride(id, surface, kmh, kmh ? 1.6 : 2.5, () => ({ throttle: 1, steer: 1 }));
        expect(r.crash, `${id} ${surface} ${kmh}`).toBeNull();
        if (kmh < 60) {
          expect(r.held, `${id} ${surface} from ${v}`).toBeGreaterThan(13);
          expect(r.slide, `${id} ${surface} from ${v}`).toBeLessThan(46);
        } else expect(r.held, `${id} ${surface} from ${v}`).toBeLessThan(12);
        held.push(r.held);
      });
      measured.push(`power slide from ${kmh} km/h: ${Math.min(...held).toFixed(0)} to ${Math.max(...held).toFixed(0)} deg`);
    }
  });

  test('part throttle still grips, and letting go ends a slide', () => {
    each((id, surface) => {
      const part = ride(id, surface, 45, 3, () => ({ throttle: 0.4, steer: 0.5 }));
      expect(part.crash, id).toBeNull();
      // A big bike on grass steps out this much, and no further.
      expect(part.slide, id).toBeLessThan(14);
      const caught = ride(id, surface, 32, 4, (t) => (t < 1.2 ? { throttle: 1, steer: 1 } : {}));
      expect(caught.crash, id).toBeNull();
      expect(caught.held, id).toBeLessThan(4);
    });
  });

  test('on the spot with the front brake on, the rear comes round, also with the body forward', () => {
    for (const leanForward of [0, 1])
      each((id, surface) => {
        const turned = [-1, 1].map((steer) =>
          ride(id, surface, 0, 3, (t) => ({ throttle: 0.95, frontBrake: 1, leanForward, steer: t < 1.5 ? 0 : steer })));
        for (const r of turned) {
          expect(r.crash, id).toBeNull();
          expect(Math.abs(r.turned), `${id} ${surface} body ${leanForward}`).toBeGreaterThan(45);
        }
      });
  });
});

describe('front brake', () => {
  test('full brake and most of the stick from 58 to 34 km/h turns in', () => {
    const all: string[] = [];
    each((id, surface) => {
      let slowed = Infinity;
      const r = ride(id, surface, 58, 1.7, (t, b) => {
        if (b.speed * 3.6 < 34) slowed = Math.min(slowed, t);
        return { frontBrake: 1, steer: 0.75 };
      });
      expect(r.crash, id).toBeNull();
      expect(slowed, id).toBeLessThan(1.7);
      expect(r.lean, id).toBeGreaterThan(29);
      expect(r.turned, id).toBeGreaterThan(28);
      all.push(`${r.lean.toFixed(0)}/${r.turned.toFixed(0)}`);
    });
    measured.push(`brake-in turn, lean/turned: ${all.join(' ')}`);
  });

  test('full brake out of a wheelie sets the front wheel down still rolling', () => {
    for (const surface of SURFACES)
      for (const id of ids) {
        const b = bike(DEFAULT_ASSIST, flatGround(surface), id);
        b.start(0, 40 / 3.6);
        for (let t = 0; t < 4 && b.pitch < 22 * DEG; t += DT) b.step({ throttle: 1, leanForward: -1 });
        let down = 0;
        for (let t = 0; t < 2 && b.speed > 3; t += DT) {
          const { telemetry } = b.step({ frontBrake: 1 });
          if (telemetry.frontGrounded) down += DT;
          if (down > 0 && down < 0.3) expect(b.sim.tyres.front.slip, `${id} ${surface}`).toBeGreaterThan(-0.7);
        }
        expect(b.sim.crashReason, `${id} ${surface}`).toBeNull();
        expect(down, `${id} ${surface}`).toBeGreaterThan(0);
      }
  });

  test('held to a stop on grass it neither locks nor falls', () => {
    for (const id of ids)
      for (const steer of [0, 0.15]) {
        let locked = 0;
        const r = ride(id, 'grass', 45, 5, (_t, b) => {
          if (b.speed > 3.5 && b.sim.tyres.front.slip < -0.5) locked += DT;
          return { frontBrake: 1, steer };
        });
        expect(r.crash, id).toBeNull();
        expect(locked, id).toBeLessThan(0.1);
      }
  });
});

test('throwing the stick from side to side at 77 km/h does not drop the bike', () => {
  each((id, surface) => {
    for (const every of [0.2, 0.35, 0.5])
      for (const leanForward of [-1, 0]) {
        const r = ride(id, surface, 77, 4.5, (t) => ({ steer: t > 4 * every ? 0 : Math.floor(t / every) % 2 ? -1 : 1, leanForward }));
        const what = `${id} ${surface}, ${every} s, body ${leanForward}`;
        expect(r.crash, what).toBeNull();
        expect(r.lean, what).toBeLessThan(64);
      }
  });
}, 180_000);

describe('wheelies', () => {
  /** Body back and to the side as given, the throttle holding about 48 degrees for 5 s. */
  const wheelie = (id: string, surface: (typeof SURFACES)[number], hold: Input) => {
    let before = 0;
    return ride(id, surface, 25, 6, (t, b) => {
      const pitch = b.pitch / DEG;
      const rate = (pitch - before) / DT;
      before = pitch;
      if (t < 0.25) return { throttle: 1, leanForward: -1 };
      return { ...hold, throttle: Math.min(1, Math.max(0, 0.5 + (48 - pitch - 0.25 * rate) * 0.04)) };
    });
  };
  test('a thumb that is not quite straight does not tip one over, the right stick turns one', () => {
    each((id, surface) => {
      for (const leanSide of [0.15, 0.25, 0.35]) {
        const r = wheelie(id, surface, { leanForward: -0.9, leanSide });
        expect(r.crash, `${id} ${surface}`).toBeNull();
        expect(r.lean, `${id} ${surface} side ${leanSide}`).toBeLessThan(13);
      }
      for (const side of [0.9, -0.9]) {
        const r = wheelie(id, surface, { leanForward: -0.8, leanSide: side });
        expect(r.crash, `${id} ${surface}`).toBeNull();
        expect(r.turned * Math.sign(side), `${id} ${surface}`).toBeGreaterThan(15);
      }
    });
  }, 180_000);
});

/** From two whip landings riders marked as wrong: 34 degrees across, and leaned over 54, both in Pro. */
test('coming down across the way it goes is ridden away up to a limit, higher with more help', () => {
  for (const [assist, limit] of [[0.25, 42], [0.5, 54], [1, 68]] as const) {
    let [saved, lost] = [0, Infinity];
    for (let spin = 0; spin <= 9; spin += 0.25) {
      const b = bike(assist, flatGround(), 'bike-electric-mx');
      b.sim.reset({ x: 0, y: 4, z: 0 }, 0);
      b.sim.launch({ x: 0, y: 0, z: 18 });
      while (b.sim.view.position.y >= 2) b.step({});
      b.sim.step(IDLE, [0, 0, 0, 0, spin / UNIT, 0, 0]);
      let slip: number | null = null;
      for (let i = 0; i < 480 && !b.sim.view.crashed; i++)
        for (const e of b.step({}).events) if (e.type === 'landing') slip ??= e.slip / DEG;
      if (slip === null) continue;
      if (b.sim.crashReason === null) saved = Math.max(saved, slip);
      else lost = Math.min(lost, slip);
    }
    expect(lost, `assist ${assist}`).toBeGreaterThan(limit - 1);
    if (assist < 1) expect(lost, `assist ${assist}`).toBeLessThan(limit + 8);
    expect(saved, `assist ${assist}`).toBeGreaterThan(Math.min(limit, 50) - 8);
  }
});

describe('backflips off the tabletop', () => {
  const track = createTestTrack();
  const { tabletop } = TEST_TRACK;
  const lip = tabletop.start + tabletop.up;
  const COMMIT: Input = { throttle: 1, leanForward: -1 };
  function flip(id: string, kmh: number, air: (turned: number, furthest: number) => Input, assist = DEFAULT_ASSIST) {
    const b = bike(assist, track, id);
    b.start(130, kmh / 3.6);
    let last: SimStep | null = null;
    let [time, turned, furthest, round, landed] = [0, 0, 0, 0, false];
    for (let t = 0; t < 5 && !b.sim.view.crashed; t += DT) {
      const { z } = b.sim.view.position;
      if (flying(last) && z > lip && !landed) {
        time += DT;
        turned += (last!.telemetry.pitchRate * DT) / DEG;
        furthest = Math.max(furthest, turned);
        if (!round && turned > 330) round = time;
      } else if (time > 0.3) landed = true;
      last = b.step(landed ? {} : z > lip - 1.5 ? air(turned, furthest) : { throttle: cruise(b, kmh / 3.6) });
    }
    return { crash: b.sim.crashReason, turned, round };
  }

  test('Weekend and Pro have to let go in time: there is a moment for it, longer in Weekend, and holding on goes too far', () => {
    for (const id of ids) {
      const good = (assist: number) => [130, 170, 200, 230, 255, 280, 305, 330].filter((until) => {
        const r = flip(id, 78, (_t, furthest) => (furthest < until ? COMMIT : {}), assist);
        return r.crash === null && r.turned > 300;
      });
      const [pro, weekend] = [good(0.25), good(0.5)];
      for (const until of [255, 280]) expect(pro, id).toContain(until);
      expect(pro, id).not.toContain(130);
      expect(weekend.length, id).toBeGreaterThan(pro.length);
      for (const assist of [0.25, 0.5]) expect(flip(id, 78, () => COMMIT, assist).crash, `${id} ${assist}`).not.toBeNull();
    }
  });

  test('in Training, body back and floored comes right round in 1.1 to 1.3 s and lands', () => {
    const times: number[] = [];
    for (const id of ids)
      for (const kmh of [60, 70, 80])
        for (const until of [330, 999]) {
          const r = flip(id, kmh, (_t, furthest) => (furthest < until ? COMMIT : {}), 1);
          expect(r.crash, `${id} ${kmh}`).toBeNull();
          expect(r.round, `${id} ${kmh}`).toBeGreaterThan(1.05);
          expect(r.round, `${id} ${kmh}`).toBeLessThan(1.3);
          times.push(r.round);
        }
    measured.push(`backflip: round in ${Math.min(...times).toFixed(2)} to ${Math.max(...times).toFixed(2)} s`);
  });

  test('too slow for one, body back and floored lands nose up instead', () => {
    for (const id of ids)
      for (const until of [330, 999]) {
        const r = flip(id, 50, (turned) => (turned < until ? COMMIT : {}));
        expect(r.crash, id).toBeNull();
        expect(Math.abs(r.turned), id).toBeLessThan(30);
      }
  });

  test('not by accident, and body forward gets out of one', () => {
    for (const id of ids)
      for (const kmh of [60, 80]) {
        for (const air of [{ throttle: 1, leanForward: -0.78 }, { leanForward: -1 }, { throttle: 0.5, leanForward: -1 }]) {
          const r = flip(id, kmh, () => air);
          expect(r.crash, `${id} ${kmh}`).toBeNull();
          expect(r.turned, `${id} ${kmh}`).toBeLessThan(45);
        }
        // Nearly upside down it is too late for that, but not with all the help.
        for (const [from, assist] of [[60, 0.25], [60, 0.5], [60, 1], [150, 1]] as const)
          expect(flip(id, kmh, (_t, furthest) => (furthest < from ? COMMIT : { leanForward: 1 }), assist).crash, `${id} ${kmh} from ${from}, assist ${assist}`).toBeNull();
      }
  });
});
