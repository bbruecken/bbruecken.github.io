import { describe, expect, test } from 'vitest';
import type { SimEvent, SimStep, Telemetry } from '../src/contracts/sim.ts';
import { modePays, RunScorer, type ScoreEvent } from '../src/tricks/scorer.ts';

// Telemetry is built here by hand on purpose: RideScript shares its author with
// the scorer. Expected numbers are worked out from docs/PLAN.md section 4 and
// data/tricks.json, never copied from the scorer's output.
// `test.fails` marks a confirmed defect: it flips to red once the defect is fixed.

const DEG = Math.PI / 180;
const AIR = { frontGrounded: false, rearGrounded: false };
const FRONT_UP = { frontGrounded: false };
const REAR_UP = { rearGrounded: false };
const PERFECT: SimEvent = { type: 'landing', slopeError: 0, slip: 0, bottomOut: 0 };
const landing = (o: Partial<Extract<SimEvent, { type: 'landing' }>>): SimEvent => ({ ...PERFECT, ...o });
const NEAR: SimEvent = { type: 'near-miss' };
const CRASH: SimEvent = { type: 'crash' };
const RESPAWN: SimEvent = { type: 'respawn' };
const FINISH: SimEvent = { type: 'finish', time: 60, parTime: 60 };

class Ride {
  readonly steps: SimStep[] = [];
  constructor(private readonly dt = 1 / 240) {}
  tick(t: Partial<Telemetry> = {}, ...events: SimEvent[]): this {
    this.steps.push({
      telemetry: {
        dt: this.dt, speed: 15, frontGrounded: true, rearGrounded: true,
        pitchRate: 0, yawRate: 0, roll: 0, yawOffset: 0, pose: 'seated', ...t,
      },
      events,
    });
    return this;
  }
  hold(seconds: number, t: Partial<Telemetry> = {}): this {
    for (let i = Math.round(seconds / this.dt); i > 0; i--) this.tick(t);
    return this;
  }
  air(seconds: number, t: Partial<Telemetry> = {}): this {
    return this.hold(seconds, { ...AIR, ...t });
  }
  /** One second in the air with something in the middle of it. */
  jump(middle: number, t: Partial<Telemetry>): this {
    return this.air((1 - middle) / 2).air(middle, t).air((1 - middle) / 2);
  }
  land(e: SimEvent = PERFECT, t: Partial<Telemetry> = {}): this {
    return this.tick(t, e);
  }
}

const play = (r: Ride) => {
  const scorer = new RunScorer();
  const events = r.steps.flatMap((s) => scorer.step(s));
  return {
    scorer, events, total: scorer.banked,
    ids: events.flatMap((e) => (e.type === 'trick' ? [e.id] : [])),
    of: <T extends ScoreEvent['type']>(type: T) =>
      events.filter((e): e is Extract<ScoreEvent, { type: T }> => e.type === type),
  };
};
const TURN = 2 * Math.PI;

describe('exact rep', () => {
  // [name, ride, tricks, rep]. An air trick comes with 60/s of air time, a perfect
  // landing pays x1.5 and two different tricks x1.5. Each trick is rounded to 5, and so is the sum.
  const cases: [string, Ride, string[], number][] = [
    ['air time 1 s: 60 x 1.5', new Ride().air(1).land(), ['air-time'], 90],
    ['wheelie 2 s: 35 x 2', new Ride().hold(2, FRONT_UP), ['wheelie'], 70],
    ['stoppie 1 s: 80', new Ride().hold(1, REAR_UP), ['stoppie'], 80],
    ['drift 2 s: 40 x 2', new Ride().hold(2, { yawOffset: -0.5 }), ['drift'], 80],
    ['near miss: 25', new Ride().tick({}, NEAR), ['near-miss'], 25],
    ['whip 90 deg: (60 + 240) x 2.25', new Ride().jump(0.4, { yawOffset: -90 * DEG }).land(), ['air-time', 'whip'], 675],
    ['scrub 45 deg: (60 + 100) x 2.25', new Ride().jump(0.4, { roll: 45 * DEG }).land(), ['air-time', 'scrub'], 360],
    ['backflip: (60 + 250) x 2.25 = 697.5', new Ride().air(1, { pitchRate: TURN }).land(), ['air-time', 'backflip'], 700],
    ['frontflip: (60 + 320) x 2.25', new Ride().air(1, { pitchRate: -TURN }).land(), ['air-time', 'frontflip'], 855],
    ['360 left: (60 + 280) x 2.25', new Ride().air(1, { yawRate: TURN }).land(), ['air-time', 'spin-360'], 765],
    ['360 right pays the same', new Ride().air(1, { yawRate: -TURN }).land(), ['air-time', 'spin-360'], 765],
    ['no-hander 0.5 s: (60 + 75) x 2.25 = 303.75', new Ride().jump(0.5, { pose: 'no-hander' }).land(), ['air-time', 'no-hander'], 310],
    ['no-footer 0.5 s: (60 + 65) x 2.25 = 281.25', new Ride().jump(0.5, { pose: 'no-footer' }).land(), ['air-time', 'no-footer'], 285],
    ['superman 0.5 s: (60 + 130) x 2.25 = 427.5', new Ride().jump(0.5, { pose: 'superman' }).land(), ['air-time', 'superman'], 430],
  ];
  test.each(cases)('%s', (_name, ride, ids, rep) => {
    const r = play(ride.hold(2));
    expect(r.ids).toEqual(ids);
    expect(r.of('banked')).toEqual([{ type: 'banked', rep, reason: 'combo' }]);
  });

  test('each trick stops paying at its ceiling', () => {
    expect(play(new Ride().air(9).land().hold(2)).total).toBe(450); // 60 x 5 x 1.5
    expect(play(new Ride().hold(20, FRONT_UP).hold(2)).total).toBe(350);
    expect(play(new Ride().hold(9, REAR_UP).hold(2)).total).toBe(320);
    expect(play(new Ride().hold(9, { yawOffset: 1 }).hold(2)).total).toBe(200);
    // Six flips pay four: (60 x 5 + 1000) x 2.25
    expect(play(new Ride().air(6, { pitchRate: TURN }).land().hold(2)).total).toBe(2925);
  });

  test('repeats pay 100, 70, 50, 30 percent and then fade by a fifth each time, across separate combos', () => {
    const r = new Ride();
    for (let i = 0; i < 6; i++) r.air(1).land().hold(2);
    expect(play(r).of('banked').map((e) => e.rep)).toEqual([90, 65, 45, 25, 20, 15]);
  });

  test('landing quality: the worst of angle, slip and bottom-out decides, x0.5 to x1.5', () => {
    const rep = (e: SimEvent) => play(new Ride().air(1).land(e).hold(2)).total;
    expect(rep(landing({ slopeError: 22.5 * DEG }))).toBe(60);
    expect(rep(landing({ slip: -22.5 * DEG }))).toBe(60);
    expect(rep(landing({ bottomOut: 1 }))).toBe(30);
    expect(rep(landing({ slopeError: -3, slip: 3, bottomOut: 9 }))).toBe(30);
    expect(rep(landing({ slopeError: 9 * DEG, slip: 9 * DEG, bottomOut: 0.25 }))).toBe(75);
  });

  test('landing quality scales only the jump it belongs to', () => {
    // wheelie 70 unscaled, worst landing 60 x 0.5 = 30, two kinds: 100 x 1.5
    expect(play(new Ride().hold(2, FRONT_UP).hold(0.3).air(1).land(landing({ bottomOut: 1 })).hold(2)).total).toBe(150);
  });

  const everything = () => new Ride()
    .hold(1.2, FRONT_UP).hold(0.3) // 42
    .hold(1, REAR_UP).hold(0.3) // 80
    .hold(1, { yawOffset: 0.5 }).hold(0.3) // 40
    .tick({}, NEAR) // 25
    .air(0.25, { pitchRate: TURN, yawRate: TURN })
    .air(0.5, { pitchRate: TURN, yawRate: TURN, pose: 'no-hander' })
    .air(0.25, { pitchRate: TURN, yawRate: TURN }).land().hold(0.3) // (60 + 250 + 280 + 75) x 1.5 = 997.5
    .air(0.25, { pitchRate: -TURN }).air(0.5, { pitchRate: -TURN, pose: 'superman' })
    .air(0.25, { pitchRate: -TURN }).land(); // (42 + 320 + 130) x 1.5 = 738

  test('ten different tricks are capped at x5', () => {
    const r = play(everything().hold(2));
    expect(new Set(r.ids).size).toBe(10);
    expect(r.of('banked').map((e) => e.rep)).toEqual([9625]); // 1922.5 x 5, in fives
  });

  test('a clean ride-away of just under 1.5 s keeps the combo, just over banks it', () => {
    const two = (gap: number) => play(new Ride().tick({}, NEAR).hold(gap).tick({}, NEAR).hold(2)).of('banked').map((e) => e.rep);
    expect(two(1.45)).toEqual([45]); // 25 + 17.5, in fives
    expect(two(1.55)).toEqual([25, 20]);
  });

  // A ground trick only counts as "busy" after its minimum time, so the pot banks underneath it.
  test('fixed: a wheelie begun 0.8 s after the last trick does not join the combo', () => {
    const r = play(new Ride().tick({}, NEAR).hold(0.8).hold(2, FRONT_UP).hold(2));
    expect(r.of('banked').map((e) => e.rep)).toEqual([145]); // (25 + 70) x 1.5, in fives
  });

  test('finish 200, speed 0 to 200 around par, no crash 100', () => {
    const rep = (time: number) => play(new Ride().tick({}, { type: 'finish', time, parTime: 80 })).total;
    expect([60, 70, 80, 100, 500].map(rep)).toEqual([500, 450, 400, 300, 300]);
  });

  test('finishing banks the pot, a held wheelie and a landing in the same tick; nothing pays after it', () => {
    const jump = play(new Ride().air(1).tick({}, PERFECT, FINISH).hold(1, FRONT_UP).tick({}, FINISH));
    expect(jump.of('banked').map((e) => e.rep)).toEqual([90, 200, 100, 100]);
    expect(play(new Ride().hold(2, FRONT_UP).tick(FRONT_UP, FINISH)).of('banked')[0]!.rep).toBe(70);
    expect(play(new Ride().air(2).tick(AIR, FINISH)).total).toBe(400); // never landed
  });

  test('objectives pay once per id', () => {
    const o = (id: string): SimEvent => ({ type: 'objective', id });
    expect(play(new Ride().tick({}, o('a'), o('a')).tick({}, o('a')).tick({}, o('b'))).total).toBe(300);
  });
});

describe('crashes', () => {
  test('a crash beats a landing or a finish in the same tick, in either order', () => {
    for (const ev of [[PERFECT, CRASH], [CRASH, PERFECT]]) {
      const r = play(new Ride().tick({}, NEAR).air(1, { pitchRate: TURN }).tick({}, ...ev).hold(2));
      expect(r.of('lost')).toEqual([{ type: 'lost', rep: 25 }]);
      expect(r.total).toBe(0);
    }
    for (const ev of [[FINISH, CRASH], [CRASH, FINISH]])
      expect(play(new Ride().tick({}, NEAR).tick({}, ...ev)).total).toBe(300); // finish + speed only
  });

  test('nothing is earned while down, and riding starts clean after the respawn', () => {
    const r = play(new Ride()
      .hold(5, FRONT_UP).tick({}, CRASH).tick({}, CRASH)
      .hold(3, FRONT_UP).air(2, { pitchRate: TURN }).land().tick({}, NEAR).hold(2)
      .tick({}, RESPAWN).hold(0.9, FRONT_UP).hold(2));
    expect(r.events).toEqual([]);
    expect(play(new Ride().tick({}, CRASH, RESPAWN).hold(1.2, FRONT_UP).hold(2)).total).toBe(40);
  });

  test('fixed: a respawn in mid-air without a crash pays out the unlanded jump', () => {
    // The rider bails out with the reset key; the first contact afterwards "lands" the flip.
    const r = play(new Ride().air(1, { pitchRate: TURN }).tick({}, RESPAWN).hold(2));
    expect(r.ids).toEqual([]);
  });
});

describe('messy telemetry', () => {
  test('bouncing after a landing pays the jump once', () => {
    const r = new Ride().air(1).land();
    for (let i = 0; i < 6; i++) r.air(0.08).land().hold(0.03, FRONT_UP);
    expect(play(r.hold(2)).of('banked').map((e) => e.rep)).toEqual([90]);
  });

  test('one wheel first is a landing, with that landing\'s quality', () => {
    for (const wheel of [FRONT_UP, REAR_UP]) {
      const r = play(new Ride().air(1).land(landing({ slopeError: 22.5 * DEG }), wheel).hold(0.2, wheel).hold(2));
      expect(r.ids).toEqual(['air-time']);
      expect(r.total).toBe(60);
    }
  });

  test('a real wheelie survives short contact chatter', () => {
    const r = new Ride();
    for (let i = 0; i < 4; i++) r.hold(0.5, FRONT_UP).hold(0.1);
    expect(play(r.hold(2)).of('banked').map((e) => e.rep)).toEqual([70]);
  });

  test('a wheelie running into a jump counts both', () => {
    expect(play(new Ride().hold(2, FRONT_UP).air(1).land().hold(2)).total).toBe(240); // (70 + 90) x 1.5
  });

  // Whoops 3 m apart. At 15 m/s a cycle takes 0.2 s and the front wheel skims half of it.
  // At 17 m/s it takes 0.18 s and each wheel is light for a quarter of it in turn.
  const whoops = (seconds: number, fast: boolean) => {
    const r = new Ride();
    if (fast) for (let i = Math.round(seconds / 0.18); i > 0; i--) r.hold(0.045, FRONT_UP).hold(0.045).hold(0.045, REAR_UP).hold(0.045);
    else for (let i = Math.round(seconds / 0.2); i > 0; i--) r.hold(0.1, FRONT_UP).hold(0.1);
    return r;
  };
  // detector.ts joins contacts from the first tick, not "only once the trick has begun".
  test('fixed: skimming the front wheel over whoops counts as a wheelie', () => {
    expect(play(whoops(10, false).hold(2)).ids).toEqual([]);
  });
  test('fixed: fast whoops count as a wheelie and a stoppie at once', () => {
    expect(play(whoops(10, true).hold(2)).ids).toEqual([]);
  });
  test('fixed: a pot picked up in long whoops stays unbanked, because the false wheelie keeps it busy', () => {
    const r = whoops(3, false).tick({}, NEAR);
    r.steps.push(...whoops(8, false).steps);
    expect(play(r).total).toBeGreaterThanOrEqual(25);
  });

  test('a flip needs at least 310 degrees and a spin the same', () => {
    const ids = (deg: number, axis: 'pitchRate' | 'yawRate') => play(new Ride().air(1, { [axis]: deg * DEG }).land()).ids;
    for (const axis of ['pitchRate', 'yawRate'] as const) {
      expect(ids(305, axis)).toEqual(['air-time']);
      expect(ids(315, axis)).toHaveLength(2);
      expect(ids(-315, axis)).toHaveLength(2);
    }
  });

  test('a whip before a flip counts', () => {
    const r = play(new Ride().air(0.3, { yawOffset: 60 * DEG }).air(1, { pitchRate: TURN }).land());
    expect(r.ids).toEqual(['air-time', 'backflip', 'whip']);
  });
  // detector.ts compares total pitch, 360 deg after one flip, with 60 deg.
  test('fixed: a whip after a completed flip is ignored although the bike is upright', () => {
    const r = play(new Ride().air(1, { pitchRate: TURN }).air(0.3, { yawOffset: 60 * DEG }).air(0.1).land());
    expect(r.ids).toEqual(['air-time', 'backflip', 'whip']);
  });

  test('a whip that is not brought back does not count, and a 360 is not also a whip', () => {
    expect(play(new Ride().air(1, { yawOffset: 60 * DEG }).land(PERFECT, { yawOffset: 30 * DEG })).ids).toEqual(['air-time']);
    const spin = new Ride();
    for (let i = 1; i <= 240; i++) {
      const yaw = (TURN * i) / 240;
      spin.tick({ ...AIR, yawRate: TURN, yawOffset: Math.atan2(Math.sin(yaw), Math.cos(yaw)) });
    }
    expect(play(spin.land()).ids).toEqual(['air-time', 'spin-360']);
  });

  test('a pose held into the landing does not count; the jump does', () => {
    const r = play(new Ride().air(1, { pose: 'superman' }).land(PERFECT, { pose: 'superman' }).hold(2));
    expect(r.of('banked').map((e) => e.rep)).toEqual([90]);
  });

  test('the tick length hardly matters', () => {
    for (const dt of [1 / 2400, 1 / 240, 1 / 30, 1 / 10])
      expect(play(new Ride(dt).air(1, { pitchRate: TURN }).land().hold(2)).total, `dt ${dt}`).toBe(700);
    expect(play(new Ride().tick({ ...AIR, dt: 1e9, pitchRate: 1e9 }).land().hold(2)).total).toBe(2925); // all ceilings
  });

  test('ticks with invalid numbers are skipped, and later play still scores', () => {
    const r = new Ride().air(0.5, { pitchRate: TURN });
    for (const bad of [NaN, Infinity, -Infinity])
      for (const key of ['dt', 'speed', 'pitchRate', 'yawRate', 'roll', 'yawOffset'] as const) r.tick({ ...AIR, [key]: bad });
    r.tick({ dt: 0 }).tick({ dt: -1 });
    expect(play(r.air(0.5, { pitchRate: TURN }).land().hold(2)).total).toBe(700);
  });
  // scorer.ts checks telemetry but not event values: Math.max(NaN, ...) is NaN.
  test('fixed: one landing with an invalid number turns the whole run\'s rep into NaN', () => {
    const r = play(new Ride().air(1).land(landing({ slip: NaN })).hold(2).tick({}, FINISH));
    expect(Number.isSafeInteger(r.total)).toBe(true);
  });
  // step() returns as soon as it meets the finish.
  test('fixed: an objective listed after the finish in the same tick is lost', () => {
    const o: SimEvent = { type: 'objective', id: 'beat-par' };
    expect(play(new Ride().tick({}, o, FINISH)).total).toBe(550);
    expect(play(new Ride().tick({}, FINISH, o)).total).toBe(550);
  });

  test('random input: rep is always whole, positive, and equal to the sum of its events', () => {
    let a = 1;
    const rnd = () => (a = (a * 48271) % 2147483647) / 2147483647;
    for (let run = 0; run < 60; run++) {
      const r = new Ride();
      for (let i = 0; i < 400; i++) {
        const events: SimEvent[] = [];
        if (rnd() < 0.05) events.push(landing({ slopeError: rnd() * 6 - 3, slip: rnd() * 6 - 3, bottomOut: rnd() }));
        if (rnd() < 0.02) events.push(NEAR);
        if (rnd() < 0.01) events.push(CRASH);
        if (rnd() < 0.05) events.push(RESPAWN);
        const odd = rnd() < 0.05 ? NaN : 1;
        const t = {
          dt: rnd() * 0.05, speed: rnd() * 30 * odd, frontGrounded: rnd() < 0.5, rearGrounded: rnd() < 0.5,
          pitchRate: rnd() * 40 - 20, yawRate: rnd() * 40 - 20, roll: rnd() * 6 - 3, yawOffset: rnd() * 6 - 3,
          pose: (['seated', 'no-hander', 'no-footer', 'superman'] as const)[Math.floor(rnd() * 4)]!,
        };
        for (let k = Math.ceil(rnd() * 20); k > 0; k--) r.tick(t, ...(k === 1 ? events : []));
      }
      const p = play(r.tick({}, FINISH));
      const reps = p.of('banked').map((e) => e.rep);
      expect(reps.every((x) => Number.isSafeInteger(x) && x > 0 && x % 5 === 0)).toBe(true);
      expect(p.total).toBe(reps.reduce((s, x) => s + x, 0));
    }
  });
});

describe('modes', () => {
  const finish: SimEvent = { type: 'finish', time: 80, parTime: 80 };
  test('Pro pays the most, then Weekend, then Training, for tricks and for laps', () => {
    expect([1, 0.75, 0.5, 0.375, 0.25].map(modePays)).toEqual([1, 1.125, 1.25, 1.375, 1.5]);
    const total = (assist: number, ride: Ride) => {
      const s = new RunScorer(new Map(), modePays(assist));
      for (const step of ride.steps) s.step(step);
      return s.banked;
    };
    const flip = () => new Ride().air(1, { pitchRate: TURN }).land().hold(2);
    // (60 + 250) x 1.5, two kinds: x 1.5
    expect([1, 0.5, 0.25].map((a) => total(a, flip()))).toEqual([700, 880, 1050]); // Weekend: 115 + 470, x 1.5
    expect([1, 0.5, 0.25].map((a) => total(a, new Ride().tick({}, finish)))).toEqual([400, 500, 600]);
  });

  test('changing to Pro just before the finish does not pay the lap as Pro; at its start it does', () => {
    const lap = (fresh: boolean) => {
      const s = new RunScorer(new Map(), 1);
      s.setPays(1.5, fresh);
      for (const step of new Ride().tick({}, finish).steps) s.step(step);
      return s.banked;
    };
    expect([lap(false), lap(true)]).toEqual([400, 600]);
  });
});

describe('exploits', () => {
  test('hops under 0.4 s pay nothing, however many', () => {
    const r = new Ride();
    for (let i = 0; i < 200; i++) r.air(0.35).land();
    expect(play(r.hold(2)).total).toBe(0);
  });

  test('chopping a wheelie below its ceiling pays less than holding it', () => {
    const r = new Ride();
    for (let i = 0; i < 10; i++) r.hold(1.2, FRONT_UP).hold(0.2);
    expect(play(r.hold(2)).total).toBe(145); // 40 + 30 + 20 + 15 + 10 + 10 + 4 x 5, against 350
  });

  test('repeating one pose inside a jump is one trick', () => {
    const r = new Ride().air(0.1);
    for (let i = 0; i < 5; i++) r.air(0.1, { pose: 'superman' }).air(0.1);
    expect(play(r.land()).ids).toEqual(['air-time', 'superman']);
  });

  test('restarting a run does not refresh a trick, finishing it does', () => {
    const jump = new Ride().air(1).land().hold(2).steps;
    const quit = new RunScorer();
    for (const s of jump) quit.step(s);
    const again = new RunScorer(quit.carry);
    for (const s of jump) again.step(s);
    expect([quit.banked, again.banked]).toEqual([90, 65]);
    for (const s of new Ride().tick({}, FINISH).steps) again.step(s);
    const fresh = new RunScorer(again.carry);
    for (const s of jump) fresh.step(s);
    expect(fresh.banked).toBe(90);
  });

  test('a pot held open is still lost whole in a crash', () => {
    const r = new Ride();
    for (let i = 0; i < 50; i++) r.tick({}, NEAR).hold(1);
    const p = play(r.tick({}, CRASH));
    expect(p.total).toBe(0);
    expect(p.of('lost')).toEqual([{ type: 'lost', rep: 90 }]); // 25 + 20 + 15 + 10 + 4 x 5, then nothing
  });

  test('closed exploit: one 3.5 s trick loop repeated for eleven minutes is worth the whole career', () => {
    // Wheelie, near miss, backflip no-hander, drift: 200 times, every trick at the 30% floor and x3.5.
    const r = new Ride(1 / 60);
    for (let i = 0; i < 200; i++)
      r.hold(1.1, FRONT_UP).hold(0.2).tick({}, NEAR)
        .air(0.3, { pitchRate: TURN }).air(0.4, { pitchRate: TURN, pose: 'no-hander' }).air(0.3, { pitchRate: TURN }).land()
        .hold(0.2).hold(0.8, { yawOffset: 0.5 }).hold(0.2);
    expect(play(r.hold(2)).total).toBeLessThan(109_000); // level 30
  });

  // Within the letter of the plan: the 30% floor never ends, so a run that is never
  // finished earns without limit. 0.4 s of air is a hop of 20 cm.
  test('closed exploit: ten minutes of 20 cm hops without finishing is worth several levels', () => {
    const r = new Ride();
    for (let i = 0; i < 1200; i++) r.air(0.4 + 1 / 240).land().hold(0.0917);
    expect(play(r.hold(2)).total).toBeLessThan(4590); // level 5
  });
});
