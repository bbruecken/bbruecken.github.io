import { describe, expect, test } from 'vitest';
import '../src/ride/same-math.ts';
import type { Ground, RiderInput } from '../src/contracts/bike.ts';
import { resolveSpec } from '../src/garage/resolve.ts';
import { createInput } from '../src/input/input.ts';
import { createMixer, sampleBike, type BikeSample, type RumbleLevel, type WheelSample } from '../src/input/rumble-mix.ts';
import {
  createRumble, DEFAULT_RUMBLE, SEND_EVERY, supportOf, type ActuatorPad,
} from '../src/input/rumble.ts';
import { loadSettings, saveSettings, SETTINGS_KEY } from '../src/ride/settings.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { DEFAULT_TUNING } from '../src/input/bindings.ts';
import { createTestTrack, flatGround } from '../src/sim/ground.ts';
import { bike, cruise } from './sim-rider.ts';

const DT = 1 / 60;
const wheel = (over: Partial<WheelSample> = {}): WheelSample =>
  ({ grounded: true, compression: 0.1, travel: 0.3, gripUsed: 0.2, slip: 0, slipAngle: 0, ...over });
const sample = (over: Partial<BikeSample> = {}): BikeSample => ({
  crashed: false, speed: 12, closing: 0, front: wheel(), rear: wheel(),
  engine: { kind: 'gas', rpm: 7000, limitRpm: 12000 }, throttle: 0.3, ...over,
});
const air = (closing = 4) => sample({ front: wheel({ grounded: false }), rear: wheel({ grounded: false }), closing });
const feed = (m: ReturnType<typeof createMixer>, s: BikeSample, seconds: number) => {
  const out: RumbleLevel[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) out.push(m.update(s, DT));
  return out;
};
const peak = (l: RumbleLevel[], motor: keyof RumbleLevel) => Math.max(...l.map((x) => x[motor]));
const silent = (l: RumbleLevel[]) => peak(l, 'strong') === 0 && peak(l, 'weak') === 0;

describe('mixer', () => {
  test('steady riding is silent, and so is standing still', () => {
    expect(silent(feed(createMixer(), sample(), 2))).toBe(true);
    const stopped = sample({ speed: 0, rear: wheel({ gripUsed: 1, slipAngle: 0.5 }) });
    expect(silent(feed(createMixer(), stopped, 1))).toBe(true);
  });

  test('nothing in the air but the engine; a landing thumps, harder when faster or bottomed', () => {
    const land = (closing: number, compression = 0.1) => {
      const m = createMixer();
      feed(m, sample(), 0.2);
      // The first moments off the ground are let through.
      expect(silent(feed(m, air(closing), 0.6).slice(4))).toBe(true);
      return feed(m, sample({ front: wheel({ compression }), rear: wheel({ compression }) }), 0.5);
    };
    const soft = land(1.5);
    const hard = land(6);
    const bottomed = land(2, 0.3);
    expect(soft[0]!.strong).toBeGreaterThan(0.6);
    expect(peak(hard, 'strong')).toBeGreaterThan(soft[0]!.strong);
    expect(peak(bottomed, 'strong')).toBe(1);
    expect(peak(bottomed, 'weak')).toBeGreaterThan(peak(soft, 'weak'));
    expect(silent(soft.slice(15))).toBe(true); // short

    const m = createMixer({ engine: () => true });
    expect(peak(feed(m, air(), 0.5), 'strong')).toBe(0);
    expect(peak(feed(m, air(), 0.1), 'weak')).toBeGreaterThan(0);
  });

  test('a hop too short to be a jump does not thump', () => {
    const m = createMixer();
    feed(m, sample(), 0.1);
    feed(m, air(), 0.1);
    expect(silent(feed(m, sample(), 0.3))).toBe(true);
  });

  test('grip warning rises before the slide, then a spin and a locked front differ', () => {
    const weak = (rear: Partial<WheelSample>) => peak(feed(createMixer(), sample({ rear: wheel(rear) }), 0.5), 'weak');
    const levels = [0.5, 0.75, 0.85, 0.97].map((gripUsed) => weak({ gripUsed }));
    expect(levels[0]).toBe(0);
    expect(levels[1]!).toBeGreaterThan(0);
    expect(levels[2]!).toBeGreaterThan(levels[1]!);
    expect(weak({ gripUsed: 1, slip: 0.8 })).toBeGreaterThan(levels[3]!);
    expect(weak({ gripUsed: 1, slipAngle: 0.4 })).toBeGreaterThan(levels[3]!);

    const spin = feed(createMixer(), sample({ rear: wheel({ slip: 1, gripUsed: 1 }) }), 1).slice(12);
    const lock = feed(createMixer(), sample({ front: wheel({ slip: -1, gripUsed: 1 }) }), 1).slice(12);
    expect(peak(spin, 'strong')).toBe(0);
    expect(Math.min(...spin.map((l) => l.weak))).toBeGreaterThan(0.5); // steady
    expect(Math.min(...lock.map((l) => l.weak))).toBe(0); // judders
    expect(peak(lock, 'weak')).toBeGreaterThan(0.6);
    expect(peak(lock, 'strong')).toBeGreaterThan(0.2);
  });

  test('a front wheel touching down still is not taken for a locked one', () => {
    const touching = createMixer();
    feed(touching, sample(), 0.2);
    expect(peak(feed(touching, sample({ front: wheel({ slip: -1 }) }), 0.05), 'strong')).toBe(0);
  });

  test('bumps thud with compression speed, gentler than a landing', () => {
    const m = createMixer();
    const out: RumbleLevel[] = [];
    for (let i = 0; i < 120; i++) {
      const compression = 0.12 + 0.1 * Math.sin((i * DT) * 2 * Math.PI * 3);
      out.push(m.update(sample({ front: wheel({ compression }) }), DT));
    }
    expect(peak(out, 'strong')).toBeGreaterThan(0.2);
    expect(peak(out, 'strong')).toBeLessThan(0.4);
    expect(Math.min(...out.slice(20).map((l) => l.strong))).toBeLessThan(peak(out, 'strong') / 2); // a rhythm
  });

  test('a crash is one hit, then nothing, whatever the wheels do', () => {
    const m = createMixer({ engine: () => true });
    feed(m, sample(), 0.2);
    const down = sample({ crashed: true, rear: wheel({ slip: 1 }) });
    const out = feed(m, down, 2);
    expect(out[0]).toEqual({ strong: 1, weak: 0.8 });
    expect(silent(out.slice(25))).toBe(true);
    // Starting out already down (no change seen) is not a hit.
    expect(silent(feed(createMixer(), down, 0.5))).toBe(true);
  });

  test('engine: off by default, light on gas, almost nothing on electric, never over a slide', () => {
    expect(silent(feed(createMixer(), sample(), 0.5))).toBe(true);
    const on = () => createMixer({ engine: () => true });
    const gas = peak(feed(on(), sample({ throttle: 1 }), 0.5), 'weak');
    expect(gas).toBeGreaterThan(0.03);
    expect(gas).toBeLessThan(0.13);
    const electric = sample({ engine: { kind: 'electric', rpm: 7000, limitRpm: 12000 }, throttle: 1 });
    expect(peak(feed(on(), electric, 0.5), 'weak')).toBeLessThanOrEqual(0.02);
    expect(peak(feed(on(), sample({ rear: wheel({ slip: 1 }) }), 0.5), 'weak')).toBeLessThanOrEqual(0.7);
  });

  test('levels stay within 0 to 1 on nonsense', () => {
    const bad = sample({
      speed: NaN, closing: Infinity, front: wheel({ compression: NaN, travel: 0, gripUsed: NaN, slip: Infinity }),
    });
    const m = createMixer({ engine: () => true });
    for (const s of [sample(), air(), bad, bad, sample()]) {
      const l = m.update(s, NaN);
      for (const v of [l.strong, l.weak]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('mixer on the real sim', () => {
  const spec = resolveSpec('bike-gas-125', []);
  function ride(ground: Ground, z: number, v: number, seconds: number, input: (speed: number, t: number) => Partial<RiderInput>) {
    const b = bike(0.5, ground);
    b.start(z, v);
    const m = createMixer();
    const out: RumbleLevel[] = [];
    for (let i = 0; i < seconds * 240; i++) {
      b.step(input(b.speed, i / 240));
      if (i % 4 === 3) out.push(m.update(sampleBike(b.sim.view, b.sim.tyres, spec, ground, 0.3), DT));
    }
    return { out, b };
  }
  const throttle = (v: number) => (speed: number) => ({ throttle: cruise({ speed } as never, v) });
  const mean = (l: RumbleLevel[], k: keyof RumbleLevel) => l.reduce((a, x) => a + x[k], 0) / l.length;

  test('hands-off cruise, whoops, front lock and rear skid are each distinct', () => {
    const flat = ride(flatGround(), 0, 12, 3, throttle(12)).out;
    expect(silent(flat)).toBe(true);

    const whoops = ride(createTestTrack(), 30, 9, 4.5, throttle(9)).out.slice(60);
    expect(peak(whoops, 'strong')).toBeGreaterThan(0.25);
    expect(mean(whoops, 'strong')).toBeGreaterThan(mean(whoops, 'weak'));

    const skid = ride(flatGround(), 0, 15, 2, (_v, t) => ({ rearBrake: t > 0.3 ? 1 : 0 })).out.slice(60);
    expect(peak(skid, 'strong')).toBe(0);
    expect(Math.min(...skid.map((l) => l.weak))).toBeGreaterThan(0.2);

    // Upright the assist keeps the front rolling; held on in a deep lean it lets go.
    const front = ride(flatGround(), 0, 12.5, 3, (v, t) => ({
      steer: 1, ...(t > 1.5 ? { frontBrake: 1 } : throttle(12.5)(v)),
    })).out.slice(90);
    expect(peak(front, 'strong')).toBeGreaterThan(0.2);
    expect(peak(front, 'weak')).toBeGreaterThan(0.6);
    expect(front.filter((l) => l.weak === 0).length).toBeGreaterThan(10);
  });

  test('reading for vibration does not change the ride', () => {
    const run = (reading: boolean) => {
      const ground = createTestTrack();
      const b = bike(0.5, ground);
      b.start(30, 10);
      const m = createMixer();
      for (let i = 0; i < 480; i++) {
        b.step({ throttle: 0.5 });
        if (reading) m.update(sampleBike(b.sim.view, b.sim.tyres, spec, ground, 0.5), 1 / 240);
      }
      return JSON.stringify(b.sim.view);
    };
    expect(run(true)).toBe(run(false));
  });
});

function fakePad(playResult: () => unknown = () => Promise.resolve('complete')) {
  const calls: { strong: number; weak: number; duration: number }[] = [];
  const pad = {
    resets: 0,
    calls,
    vibrationActuator: {
      effects: ['dual-rumble'],
      playEffect: (_type: 'dual-rumble', p: { duration: number; strongMagnitude: number; weakMagnitude: number }) => {
        calls.push({ strong: p.strongMagnitude, weak: p.weakMagnitude, duration: p.duration });
        return playResult();
      },
      reset: () => {
        pad.resets++;
        return Promise.resolve('complete');
      },
    },
  };
  return pad;
}

function layer(initial: ActuatorPad | null) {
  const win = new EventTarget();
  const doc = Object.assign(new EventTarget(), { hidden: false, focus: true, hasFocus: () => doc.focus });
  const clock = { now: 0 };
  const timers = new Map<number, { at: number; fn: () => void }>();
  let id = 0;
  const use = { pad: initial };
  const rumble = createRumble(() => use.pad, {
    window: win, document: doc, now: () => clock.now,
    later: (fn, ms) => (timers.set(++id, { at: clock.now + ms, fn }), id),
    cancel: (h) => timers.delete(h as number),
  });
  rumble.strength = 1;
  const advance = (ms: number) => {
    clock.now += ms;
    for (const [key, t] of timers) if (t.at <= clock.now) {
      timers.delete(key);
      t.fn();
    }
  };
  return { rumble, win, doc, use, advance };
}

const HIT = { strong: 0.8, weak: 0.4 };

describe('actuator', () => {
  test('sends about 25 times a second however fast the frames come, keeping peaks', () => {
    const pad = fakePad();
    const l = layer(pad);
    for (let i = 0; i < 1000; i++) {
      l.rumble.play(i === 3 ? { strong: 1, weak: 0 } : { strong: 0.1, weak: 0 });
      l.advance(1);
    }
    expect(pad.calls.length).toBeLessThanOrEqual(1000 / SEND_EVERY);
    expect(pad.calls.length).toBeGreaterThanOrEqual(20);
    expect(pad.calls[1]!.strong).toBe(1); // the one-frame spike
    expect(pad.calls.every((c) => c.duration > SEND_EVERY && c.duration < 150)).toBe(true);
  });

  test('silence sends nothing; strength scales and caps', () => {
    const pad = fakePad();
    const l = layer(pad);
    l.rumble.play({ strong: 0, weak: 0 });
    expect(pad.calls).toHaveLength(0);
    l.rumble.strength = DEFAULT_RUMBLE.strength;
    l.rumble.play({ strong: 1, weak: 5 });
    expect(pad.calls[0]).toMatchObject({ strong: 0.6, weak: 1 });
    l.advance(50);
    l.rumble.play({ strong: 0, weak: 0 });
    const resets = pad.resets;
    l.advance(50);
    l.rumble.play({ strong: 0, weak: 0 });
    expect(pad.resets).toBe(resets); // hushed once, not every frame
    l.rumble.strength = 0;
    l.rumble.play(HIT);
    expect(pad.calls).toHaveLength(1);
  });

  test('stops at once on blur, hiding, disconnect, page leaving and stop()', () => {
    const causes: ((l: ReturnType<typeof layer>) => void)[] = [
      (l) => l.win.dispatchEvent(new Event('blur')),
      (l) => l.win.dispatchEvent(new Event('pagehide')),
      (l) => l.win.dispatchEvent(new Event('gamepaddisconnected')),
      (l) => {
        l.doc.hidden = true;
        l.doc.dispatchEvent(new Event('visibilitychange'));
      },
      (l) => l.rumble.stop(),
    ];
    for (const cause of causes) {
      const pad = fakePad();
      const l = layer(pad);
      l.rumble.play(HIT);
      const before = pad.resets;
      cause(l);
      expect(pad.resets).toBe(before + 1);
    }
    // Still out of focus: frames keep coming but nothing is sent.
    const pad = fakePad();
    const l = layer(pad);
    l.doc.focus = false;
    l.rumble.play(HIT);
    expect(pad.calls).toHaveLength(0);
  });

  test('only the pad in use: the old one is hushed when it changes or goes', () => {
    const a = fakePad();
    const b = fakePad();
    const l = layer(a);
    l.rumble.play(HIT);
    l.use.pad = b;
    l.advance(50);
    const before = a.resets;
    l.rumble.play(HIT);
    expect(a.resets).toBe(before + 1);
    expect([a.calls.length, b.calls.length]).toEqual([1, 1]);
    l.use.pad = null;
    l.advance(50);
    const was = b.resets;
    l.rumble.play(HIT);
    expect(b.resets).toBe(was + 1);
  });

  test('unsupported, older and misbehaving actuators are harmless', async () => {
    expect(supportOf({})).toBe('none');
    expect(supportOf({ vibrationActuator: { effects: ['trigger-rumble'], playEffect: () => 0 } })).toBe('none');
    const none = layer({});
    none.rumble.play(HIT);
    expect(await none.rumble.test()).toMatch(/no vibration support/);
    expect(await layer(null).rumble.test()).toMatch(/No controller/);

    const pulses: number[] = [];
    const old = layer({ hapticActuators: [{ pulse: (v) => (pulses.push(v), Promise.resolve(true)) }] });
    old.rumble.play(HIT);
    old.rumble.stop();
    expect(pulses).toEqual([0.8, 0]);

    for (const bad of [() => Promise.reject(new Error('no')), () => { throw new Error('no'); }]) {
      const l = layer(fakePad(bad));
      l.rumble.play(HIT);
      expect(await l.rumble.test()).toMatch(/refused/);
    }
    const throwing = createRumble(() => { throw new Error('SecurityError'); }, {
      window: new EventTarget(), document: Object.assign(new EventTarget(), { hidden: false }),
      now: () => 0, later: () => 0, cancel: () => {},
    });
    expect(() => throwing.play(HIT)).not.toThrow();
  });

  test('the test plays heavy then light, is not talked over, and can be cut off', async () => {
    const pad = fakePad();
    const l = layer(pad);
    expect(await l.rumble.test()).toMatch(/Heavy motor/);
    l.rumble.play(HIT);
    expect(pad.calls).toEqual([{ strong: 1, weak: 0, duration: 300 }]);
    l.advance(500);
    expect(pad.calls[1]).toEqual({ strong: 0, weak: 1, duration: 300 });
    await l.rumble.test();
    l.win.dispatchEvent(new Event('blur'));
    const sent = pad.calls.length;
    l.advance(1000);
    expect(pad.calls).toHaveLength(sent);
  });
});

test('the input says which pad is in use', () => {
  const pad = { index: 2, id: 'x', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: [] };
  const input = createInput({
    env: {
      window: new EventTarget(), document: Object.assign(new EventTarget(), { hidden: false }),
      getGamepads: () => [null, null, pad],
    },
  });
  expect(input.padIndex).toBeNull();
  input.poll();
  expect(input.padIndex).toBe(2);
});

test('vibration settings are remembered, and older or damaged ones tolerated', () => {
  const data = new Map<string, string>();
  const store = () => ({ getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) });
  data.set(SETTINGS_KEY, '{"bike":"bike-gas-125","preset":"classic"}');
  expect(loadSettings(store).rumble).toBeUndefined();
  saveSettings(defaultConfig(), { preset: 'classic', tuning: DEFAULT_TUNING, rumble: { strength: 0, engine: true } }, store);
  expect(loadSettings(store).rumble).toEqual({ strength: 0, engine: true });
  data.set(SETTINGS_KEY, '{"rumble":{"strength":9,"engine":"yes"}}');
  expect(loadSettings(store).rumble).toEqual(DEFAULT_RUMBLE);
});
