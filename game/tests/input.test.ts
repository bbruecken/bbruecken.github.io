import { describe, expect, test } from 'vitest';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { DEFAULT_KEYS, DEFAULT_TUNING, PAD_PRESETS, type PadPresetName } from '../src/input/bindings.ts';
import { createInput, type PadLike } from '../src/input/input.ts';
import { AXES, mapKeys, mapPad, ramp, shape, shapeStick } from '../src/input/mapping.ts';
import { buttonLabels, isDualShock4, standardFromRawDs4 } from '../src/input/pads.ts';

const DT = 1 / TICK_HZ;
const BTN = { cross: 0, circle: 1, square: 2, triangle: 3, l1: 4, r1: 5, l2: 6, r2: 7, share: 8, options: 9, up: 12 };
const DS4_ID = 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)';
const DS4_RAW_ID = '054c-05c4-Wireless Controller';

const snap = (axes: number[] = [0, 0, 0, 0], held: Record<number, number> = {}) => ({
  axes,
  buttons: Array.from({ length: 17 }, (_, i) => held[i] ?? 0),
});
const map = (s: ReturnType<typeof snap>, preset: PadPresetName = 'body-stick') =>
  mapPad(s, PAD_PRESETS[preset], DEFAULT_TUNING);

class FakePad implements PadLike {
  connected = true;
  mapping = 'standard';
  axes = [0, 0, 0, 0];
  buttons = Array.from({ length: 17 }, () => ({ value: 0, pressed: false }));
  constructor(public index = 0, public id = DS4_ID) {}
  set(button: number, value: number) {
    this.buttons[button] = { value, pressed: value > 0.1 };
  }
}

function rig(...start: FakePad[]) {
  return rigWith('body-stick', ...start);
}

function rigWith(preset: PadPresetName, ...start: FakePad[]) {
  const win = new EventTarget();
  const doc = Object.assign(new EventTarget(), { hidden: false, hasFocus: () => true });
  const pads: (FakePad | null)[] = [...start];
  const input = createInput({ preset, env: { window: win, document: doc, getGamepads: () => pads } });
  const key = (type: string, code: string, extra: object = {}, target?: object) => {
    const e = new Event(type, { cancelable: true });
    Object.assign(e, { code, key: code, repeat: false, ...extra });
    if (target) Object.defineProperty(e, 'target', { value: target });
    win.dispatchEvent(e);
    return e;
  };
  return {
    input, win, doc, pads,
    down: (code: string, extra?: object, target?: object) => key('keydown', code, extra, target),
    up: (code: string) => key('keyup', code),
    /** Reads for `s` seconds and returns the last value. */
    run(s: number) {
      let r = input.read(DT);
      for (let i = 1; i < s * TICK_HZ; i++) r = input.read(DT);
      return r;
    },
  };
}

describe('tricks on the left bumper and the left stick', () => {
  /** Reads for `s` seconds off the ground, or on it. */
  const go = (r: ReturnType<typeof rig>, s: number, airborne = true) => {
    let out = r.input.read(DT, airborne);
    for (let i = 1; i < s * TICK_HZ; i++) out = r.input.read(DT, airborne);
    return out;
  };
  const start = (preset: PadPresetName = 'body-stick') => {
    const pad = new FakePad(), r = rigWith(preset, pad);
    go(r, 0.1, false);
    return { pad, r };
  };

  test.each(['body-stick', 'classic'] as const)('%s: held in the air, the stick picks the trick and does not steer', (preset) => {
    const { pad, r } = start(preset);
    pad.set(BTN.l1, 1);
    expect(go(r, 0.05)).toMatchObject({ pose: 'seated', rearBrake: 0, clutch: 0 });
    for (const [x, y, pose] of [[0, -1, 'superman'], [-1, 0, 'no-hander'], [1, 0, 'no-footer'], [0, 1, 'can-can']] as const) {
      pad.axes = [x, y, 0, 0];
      expect(go(r, 0.4)).toMatchObject({ pose, steer: 0, leanForward: 0, rearBrake: 0, clutch: 0 });
    }
    // Whipping goes on with the right stick.
    pad.axes = [0, -1, 1, 0];
    expect(go(r, 0.1)).toMatchObject({ pose: 'superman', leanSide: -1 });
    pad.set(BTN.l1, 0);
    expect(go(r, 0.1).pose).toBe('seated');
  });

  test('the right bumper has three more, and a whip', () => {
    const { pad, r } = start();
    pad.set(BTN.r1, 1);
    for (const [x, y, pose] of [[0, -1, 'heel-clicker'], [-1, 0, 'one-hander'], [1, 0, 'nac-nac']] as const) {
      pad.axes = [x, y, 0, 0];
      expect(go(r, 0.4)).toMatchObject({ pose, steer: 0, clutch: 0 });
    }
    // A whip is both sticks to one side, which the right one picks, and it lasts until let go.
    pad.axes = [0, 1, 0, 0];
    const whip = go(r, 0.4);
    expect(whip).toMatchObject({ pose: 'seated', leanForward: 0, clutch: 0, rearBrake: 0 });
    expect([Math.abs(whip.steer), whip.leanSide]).toEqual([1, whip.steer]);
    for (const side of [1, -1]) {
      pad.axes = [0, 1, side, 0];
      go(r, 0.1);
      pad.axes = [0, 1, 0, 0];
      expect(go(r, 0.1)).toMatchObject({ steer: -side, leanSide: -side });
    }
    pad.axes = [0, 0, 0, 0];
    expect(go(r, 0.1)).toMatchObject({ steer: 0, leanSide: 0 });
    pad.axes = [0, 1, 0, 0];
    // On the ground it is the clutch.
    expect(go(r, 0.4, false)).toMatchObject({ pose: 'seated', clutch: 1 });
  });

  test('stick and bumper pushed together count, and a diagonal does not flicker', () => {
    const { pad, r } = start();
    pad.axes = [0, -1, 0, 0];
    go(r, 0.1);
    pad.set(BTN.l1, 1);
    expect(go(r, 0.02).pose).toBe('superman');
    pad.axes = [0.72, -0.68, 0, 0];
    expect(go(r, 0.1).pose).toBe('superman');
    pad.axes = [0.9, -0.3, 0, 0];
    expect(go(r, 0.1).pose).toBe('no-footer');
  });

  test('on the ground it is the rear brake, and stays so over a bump', () => {
    const { pad, r } = start();
    pad.set(BTN.l1, 1);
    pad.axes = [-1, 0, 0, 0];
    for (const airborne of [false, true, false]) expect(go(r, 0.5, airborne)).toMatchObject({ pose: 'seated', rearBrake: 1, steer: 1 });
  });

  test('braking while already steering, just before touching down, is no trick until the stick moves', () => {
    const { pad, r } = start();
    pad.axes = [-1, 0, 0, 0];
    go(r, 0.4);
    pad.set(BTN.l1, 1);
    expect(go(r, 0.4)).toMatchObject({ pose: 'seated', rearBrake: 1, steer: 1 });
    pad.axes = [0, -1, 0, 0];
    expect(go(r, 0.4)).toMatchObject({ pose: 'superman', rearBrake: 0 });
    // Touching down ends it at once: the bumper brakes again.
    expect(go(r, 0.4, false)).toMatchObject({ pose: 'seated', rearBrake: 1 });
  });

  test('alone in the air it brakes after a moment, and then steering starts no trick', () => {
    const { pad, r } = start();
    pad.set(BTN.l1, 1);
    expect(go(r, 0.4).rearBrake).toBe(0);
    expect(go(r, 0.6).rearBrake).toBe(1);
    pad.axes = [-1, 0, 0, 0];
    expect(go(r, 0.4)).toMatchObject({ pose: 'seated', rearBrake: 1, steer: 1 });
    // Pressed again it is for tricks.
    pad.set(BTN.l1, 0);
    pad.axes = [0, 0, 0, 0];
    go(r, 0.1);
    pad.set(BTN.l1, 1);
    pad.axes = [-1, 0, 0, 0];
    expect(go(r, 0.1).pose).toBe('no-hander');
  });

  test('with the body thrown forward the brake works at once, for a frontflip, and a trick can still follow', () => {
    const { pad, r } = start();
    pad.axes = [0, 0, 0, -1];
    pad.set(BTN.l1, 1);
    expect(go(r, 0.2)).toMatchObject({ pose: 'seated', rearBrake: 1, leanForward: 1 });
    pad.axes = [0, -1, 0, -1];
    expect(go(r, 0.2)).toMatchObject({ pose: 'superman', rearBrake: 0 });
  });

  test.each([[-1, 1], [1, -1]])('both sticks to a side with it are a 360 or a scrub, no trick: right stick at %d', (rx, side) => {
    for (const late of [0, 0.1]) {
      const { pad, r } = start();
      pad.set(BTN.l1, 1);
      // The left stick may be there first.
      pad.axes = [-1, 0, 0, 0];
      if (late) go(r, late);
      pad.axes = [-1, 0, rx, 0];
      expect(go(r, 0.2)).toMatchObject({ pose: 'seated', rearBrake: 1, steer: 1, leanSide: side });
    }
    // A trick that is on stays on when the body moves over.
    const { pad, r } = start();
    pad.set(BTN.l1, 1);
    pad.axes = [-1, 0, 0, 0];
    go(r, 0.5);
    pad.axes = [-1, 0, rx, 0];
    expect(go(r, 0.2)).toMatchObject({ pose: 'no-hander', rearBrake: 0 });
  });

  test('letting the stick go while braking keeps the brake; pushing it again is a trick', () => {
    const { pad, r } = start();
    pad.axes = [-1, 0, 0, 0];
    go(r, 0.4);
    pad.set(BTN.l1, 1);
    go(r, 0.4);
    pad.axes = [0, 0, 0, 0];
    expect(go(r, 0.2)).toMatchObject({ pose: 'seated', rearBrake: 1 });
    pad.axes = [-1, 0, 0, 0];
    expect(go(r, 0.1).pose).toBe('no-hander');
  });

  test('a bumper still down after an interruption is not a new press', () => {
    const { pad, r } = start();
    pad.set(BTN.l1, 1);
    pad.axes = [0, -1, 0, 0];
    expect(go(r, 0.1).pose).toBe('superman');
    r.win.dispatchEvent(new Event('blur'));
    expect(go(r, 0.1).pose).toBe('seated');
    r.win.dispatchEvent(new Event('focus'));
    expect(go(r, 0.3).pose).toBe('seated');
    pad.set(BTN.l1, 0);
    go(r, 0.1);
    pad.set(BTN.l1, 1);
    expect(go(r, 0.1).pose).toBe('seated'); // the stick was over all along
    r.input.setPreset('classic');
    expect(go(r, 0.3).pose).toBe('seated');
  });
});

describe('pad mapping', () => {
  test('signs match the contract', () => {
    expect(map(snap([1, 0, 0, 0])).controls.steer).toBe(-1); // stick right = steer right
    expect(map(snap([-1, 0, 0, 0])).controls.steer).toBe(1);
    expect(map(snap([0, 0, 0, -1])).controls.leanForward).toBe(1); // stick up = forward
    expect(map(snap([0, 0, 0, 1])).controls.leanForward).toBe(-1);
    expect(map(snap([0, -1, 0, 0]), 'classic').controls.leanForward).toBe(1);
    expect(map(snap([0, 0, 1, 0])).controls.leanSide).toBe(-1);
    expect(map(snap([0, 0, -1, 0])).controls.leanSide).toBe(1);
  });

  test('body-stick: left stick only steers, right stick is the body', () => {
    const c = map(snap([0.6, -1, 0, 0])).controls;
    expect(c).toMatchObject({ leanForward: 0, leanSide: 0 });
    expect(c.steer).toBe(map(snap([0.6, 0, 0, 0])).controls.steer); // Y does not dilute steering
    const body = map(snap([0, 0, -1, -1])).controls;
    expect(body.leanForward).toBeCloseTo(Math.SQRT1_2);
    expect(body.leanSide).toBeCloseTo(Math.SQRT1_2);
  });

  test('body-stick buttons', () => {
    const m = map(snap([], { [BTN.r2]: 1, [BTN.l2]: 0.5, [BTN.l1]: 1, [BTN.r1]: 1 }));
    expect(m.controls).toMatchObject({ throttle: 1, rearBrake: 1, clutch: 1 });
    expect(m.controls.frontBrake).toBeCloseTo((0.5 - 0.06) / 0.89);
    expect(map(snap([], { [BTN.cross]: 1 })).held).toMatchObject({ shiftUp: true, shiftDown: false });
    expect(map(snap([], { [BTN.square]: 1 })).held.shiftDown).toBe(true);
    expect(map(snap([], { [BTN.share]: 1 })).held.restart).toBe(true);
    expect(map(snap([], { [BTN.options]: 1 })).held.pause).toBe(true);
    const marks = map(snap([], { [BTN.circle]: 1, [BTN.triangle]: 1 }));
    expect(marks.controls.pose).toBe('seated');
    expect(marks.held).toEqual({
      shiftUp: false, shiftDown: false, restart: false, pause: false, markBad: true, markGood: true,
    });
  });

  test('classic buttons', () => {
    const m = map(snap([], { [BTN.cross]: 1, [BTN.l1]: 1 }), 'classic');
    expect(m.controls).toMatchObject({ rearBrake: 1, clutch: 1 });
    expect(map(snap([], { [BTN.r1]: 1 }), 'classic').held.shiftUp).toBe(true);
    expect(map(snap([], { [BTN.circle]: 1 }), 'classic').held.shiftDown).toBe(true);
  });

  test('tricks: nothing on the d-pad, face buttons only in classic', () => {
    for (const held of [12, 13, 14, 15]) {
      expect(map(snap([], { [held]: 1 })).controls.pose).toBe('seated');
      expect(map(snap([], { [held]: 1 }), 'classic').controls.pose).toBe('seated');
    }
    expect(map(snap([], { [BTN.square]: 1 })).controls.pose).toBe('seated');
    const chord = snap([], { [BTN.square]: 1, [BTN.triangle]: 1 });
    expect(map(chord, 'classic').controls.pose).toBe('superman');
  });

  test('triggers stay analog, continuous and reach full', () => {
    const t = DEFAULT_TUNING.rightTrigger;
    expect(shape(t.deadZone, t)).toBe(0);
    expect(shape(t.deadZone + 0.001, t)).toBeLessThan(0.002);
    expect(shape(t.saturation, t)).toBe(1);
    expect(map(snap([], { [BTN.r2]: 0.5 })).controls.throttle).toBeCloseTo((0.5 - 0.04) / 0.91);
  });

  test('radial dead zone has no jump and keeps direction', () => {
    const t = DEFAULT_TUNING.leftStick;
    for (let a = 0; a < 6.3; a += 0.3) {
      const at = (m: number) => shapeStick(Math.cos(a) * m, Math.sin(a) * m, t);
      expect(Math.hypot(at(t.deadZone * 0.99).x, at(t.deadZone * 0.99).y)).toBe(0);
      expect(Math.hypot(at(t.deadZone + 0.001).x, at(t.deadZone + 0.001).y)).toBeLessThan(0.001);
      const full = at(t.saturation);
      expect(Math.hypot(full.x, full.y)).toBeCloseTo(1);
      expect(Math.atan2(full.y, full.x)).toBeCloseTo(Math.atan2(Math.sin(a), Math.cos(a)));
    }
    let last = 0;
    for (let x = 0; x <= 1; x += 0.001) {
      const v = shapeStick(x, 0, t).x;
      expect(v - last).toBeGreaterThanOrEqual(-1e-12);
      expect(v - last).toBeLessThan(0.005);
      last = v;
    }
  });

  test('a worn stick still reaches full; corners stay in range', () => {
    expect(map(snap([0.93, 0, 0, 0])).controls.steer).toBe(-1);
    expect(map(snap([1, 1, 0, 0])).controls.steer).toBe(-1); // steer only
    expect(map(snap([0, 0, 1, 1])).controls.leanSide).toBeCloseTo(-Math.SQRT1_2);
  });

  test('missing and malformed readings give neutral controls', () => {
    for (const s of [
      { axes: [], buttons: [] },
      { axes: [NaN, Infinity, undefined as unknown as number], buttons: [NaN, -3] },
    ]) {
      const c = mapPad(s, PAD_PRESETS['body-stick'], DEFAULT_TUNING).controls;
      for (const a of AXES) expect(c[a]).toBe(0);
    }
  });
});

describe('DualShock 4', () => {
  test('is recognised from its id, and labelled', () => {
    for (const id of [DS4_ID, DS4_RAW_ID, 'Wireless Controller', 'Sony DUALSHOCK 4',
      'Wireless Controller (Vendor: 054c Product: 05c4)']) expect(isDualShock4(id), id).toBe(true);
    for (const id of ['Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
      'Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'Wireless Controller (Vendor: 1234 Product: 0001)', ''])
      expect(isDualShock4(id), id).toBe(false);
    const layout = PAD_PRESETS['body-stick'];
    expect(buttonLabels(DS4_ID)[layout.throttle]).toBe('R2');
    expect(buttonLabels(DS4_ID)[layout.rearBrake]).toBe('L1');
    expect(buttonLabels('pad')[layout.shiftUp[0]]).toBe('A');
    const r = rig(new FakePad());
    r.input.poll();
    expect(r.input.buttonLabels[PAD_PRESETS[r.input.preset].pause[0]]).toBe('Options');
  });

  // Raw layouts: button index of each physical button, and axis of each analog part.
  const layouts = {
    'HID order (10 axes, hat)': {
      axes: 10, square: 0, cross: 1, circle: 2, triangle: 3, l1: 4, r1: 5, rx: 2, ry: 5, l2: 3, r2: 4,
      idle: [[9, 1.2857]] as const, up: [[9, -1]] as const,
      left: [[9, 0.714]] as const, right: [[9, -0.428]] as const,
    },
    'Linux driver (8 axes)': {
      axes: 8, cross: 0, circle: 1, triangle: 2, square: 3, l1: 4, r1: 5, rx: 3, ry: 4, l2: 2, r2: 5,
      idle: [] as const, up: [[7, -1]] as const, left: [[6, -1]] as const, right: [[6, 1]] as const,
    },
  };

  for (const [name, l] of Object.entries(layouts)) {
    test(`raw layout: ${name}`, () => {
      const pad = new FakePad(0, DS4_RAW_ID);
      pad.mapping = '';
      pad.axes = Array.from({ length: l.axes }, () => 0);
      for (const [i, v] of l.idle) pad.axes[i] = v;
      const r = rig(pad);
      // Before the first report, trigger axes read 0 rather than -1.
      for (const a of AXES) expect(r.run(0.05)[a], a).toBe(0);
      pad.axes[l.r2] = -1;
      pad.axes[l.l2] = -1;
      expect(r.run(0.05)).toMatchObject({ throttle: 0, frontBrake: 0 });
      pad.axes[l.r2] = 1;
      pad.axes[l.l2] = 0.004;
      const i = r.input.read(DT);
      expect(i.throttle).toBe(1);
      expect(i.frontBrake).toBeCloseTo((0.502 - 0.06) / 0.89, 2);
      pad.axes[l.rx] = 1;
      expect(r.input.read(DT).leanSide).toBe(-1);
      pad.axes[l.rx] = 0;
      pad.axes[l.ry] = -1;
      expect(r.input.read(DT).leanForward).toBe(1);
      pad.axes[l.ry] = 0;
      pad.set(l.cross, 1);
      expect(r.input.read(DT).shiftUp).toBe(true);
      pad.set(l.square, 1);
      expect(r.input.read(DT).shiftDown).toBe(true);
      pad.set(l.l1, 1);
      expect(r.run(0.5)).toMatchObject({ rearBrake: 1, clutch: 0 });
      pad.set(l.r1, 1);
      expect(r.run(0.5).clutch).toBe(1);
      for (const [dir, button] of [[l.up, 12], [l.left, 14], [l.right, 15]] as const) {
        const before = [...pad.axes];
        for (const [a, v] of dir) pad.axes[a] = v;
        const { buttons } = standardFromRawDs4(pad.id, { axes: pad.axes, buttons: pad.buttons.map((b) => b.value) })!;
        expect([12, 13, 14, 15].filter((i) => buttons[i])).toEqual([button]);
        pad.axes = before;
      }
    });
  }

  test('an unrecognised non-standard pad with axis triggers holds nothing on', () => {
    const pad = new FakePad(0, 'mystery');
    pad.mapping = '';
    pad.axes = [0, 0, -1, 0, 0, -1];
    const r = rig(pad);
    const i = r.run(0.1);
    for (const a of AXES) expect(i[a]).toBe(0);
    pad.axes[1] = -1; // no known right stick, so the left one leans
    expect(r.input.read(DT)).toMatchObject({ leanForward: 1, leanSide: 0 });
  });
});

describe('keyboard', () => {
  test('signs, and opposite keys cancel', () => {
    const t = (...k: string[]) => mapKeys(new Set(k), DEFAULT_KEYS);
    expect(t('KeyA').steer).toBe(1);
    expect(t('KeyD').steer).toBe(-1);
    expect(t('ArrowUp').leanForward).toBe(1);
    expect(t('ArrowLeft').leanSide).toBe(1);
    expect(t('KeyA', 'KeyD').steer).toBe(0);
    expect(t('ArrowUp', 'ArrowDown').leanForward).toBe(0);
  });

  test('keys ramp up to full and back to centre', () => {
    const r = rig();
    r.down('KeyW');
    r.down('KeyA');
    expect(r.input.read(DT).throttle).toBeCloseTo(4 * DT);
    expect(r.run(1)).toMatchObject({ throttle: 1, steer: 1 });
    r.up('KeyW');
    r.up('KeyA');
    expect(r.input.read(DT).throttle).toBeCloseTo(1 - 8 * DT);
    expect(r.run(1)).toMatchObject({ throttle: 0, steer: 0 });
  });

  test('reversing passes through centre; bad dt does nothing', () => {
    const rate = { attack: 2, release: 4 };
    expect(ramp(0.2, -1, rate, 0.1)).toBeCloseTo(-0.1);
    expect(ramp(0.5, 1, rate, NaN)).toBe(0.5);
    expect(ramp(0.5, 1, rate, -1)).toBe(0.5);
  });

  test('only bound keys are captured, and not while typing or with ctrl', () => {
    const r = rig();
    expect(r.down('Space').defaultPrevented).toBe(true);
    r.up('Space');
    expect(r.down('PageDown').defaultPrevented).toBe(false);
    expect(r.down('KeyR', { ctrlKey: true }).defaultPrevented).toBe(false);
    for (const target of [{ tagName: 'INPUT', type: 'text' }, { tagName: 'TEXTAREA' }, { isContentEditable: true }])
      expect(r.down('KeyW', {}, target).defaultPrevented).toBe(false);
    expect(r.run(0.5).throttle).toBe(0);
    expect(r.input.takeRestart()).toBe(false);
  });
});

describe('presses', () => {
  for (const [preset, fps] of (['body-stick', 'classic'] as const).flatMap((p) =>
    [30, 60, 144, 500].map((f) => [p, f] as const))) {
    test(`${preset}: each press is read exactly once at ${fps} Hz`, () => {
      const pad = new FakePad();
      const r = rigWith(preset, pad);
      const layout = PAD_PRESETS[preset];
      let owed = 0;
      const seen = { up: 0, down: 0, restart: 0, pause: 0 };
      for (let frame = 0; frame < fps * 3; frame++) {
        const phase = frame % fps; // one press of each per second, held for a while
        const pressedFrom = (start: number) => (phase >= start && phase < start + Math.ceil(fps / 10) ? 1 : 0);
        for (const b of [layout.shiftUp[0], layout.shiftDown[0]]) pad.set(b, pressedFrom(3));
        // Later, because restart and pause drop shifts still waiting.
        for (const b of [BTN.share, BTN.options]) pad.set(b, pressedFrom(Math.ceil(fps / 2)));
        r.input.poll();
        if (r.input.takeRestart()) seen.restart++;
        if (r.input.takePause()) seen.pause++;
        for (owed += TICK_HZ / fps; owed >= 1; owed--) {
          const i = r.input.read(DT);
          if (i.shiftUp) seen.up++;
          if (i.shiftDown) seen.down++;
        }
      }
      expect(seen).toEqual({ up: 3, down: 3, restart: 3, pause: 3 });
    });
  }

  test('a key tapped between ticks is kept, and key repeat adds nothing', () => {
    const r = rig();
    r.down('KeyE');
    r.up('KeyE');
    r.down('KeyQ');
    r.down('KeyQ', { repeat: true });
    const reads = [r.input.read(DT), r.input.read(DT), r.input.read(DT)];
    expect(reads.map((i) => i.shiftUp)).toEqual([true, false, false]);
    expect(reads.map((i) => i.shiftDown)).toEqual([true, false, false]);
  });

  test('unpausing drops shifts pressed while paused', () => {
    const r = rig();
    r.down('KeyE');
    r.down('KeyP');
    expect(r.input.takePause()).toBe(true);
    expect(r.input.read(DT).shiftUp).toBe(false);
  });
});

describe('release and hot-plug', () => {
  const throttleOn = () => {
    const pad = new FakePad();
    const r = rig(pad);
    r.input.poll();
    pad.set(BTN.r2, 0.8);
    expect(r.input.read(DT).throttle).toBeGreaterThan(0.7);
    return { r, pad };
  };

  test('blur releases; a stale trigger stays off until released', () => {
    const { r, pad } = throttleOn();
    pad.set(BTN.r1, 1);
    r.win.dispatchEvent(new Event('blur'));
    expect(r.input.read(DT)).toMatchObject({ throttle: 0, shiftUp: false });
    r.win.dispatchEvent(new Event('focus'));
    expect(r.run(0.1)).toMatchObject({ throttle: 0, shiftUp: false });
    pad.set(BTN.r2, 0);
    r.input.read(DT);
    pad.set(BTN.r2, 1);
    expect(r.input.read(DT).throttle).toBe(1);
  });

  test('after a blur the throttle works on first squeeze, even coming from the keyboard', () => {
    const pad = new FakePad();
    const r = rig(pad);
    r.input.poll();
    r.down('KeyW');
    r.win.dispatchEvent(new Event('blur'));
    r.win.dispatchEvent(new Event('focus'));
    r.input.read(DT);
    expect(r.input.device).toBe('keyboard'); // refocusing is not pad input
    pad.set(BTN.r2, 1);
    expect(r.input.read(DT).throttle).toBe(1);
  });

  test('blur and tab hiding release held keys', () => {
    for (const hide of [
      (r: ReturnType<typeof rig>) => r.win.dispatchEvent(new Event('blur')),
      (r: ReturnType<typeof rig>) => {
        r.doc.hidden = true;
        r.doc.dispatchEvent(new Event('visibilitychange'));
      },
    ]) {
      const r = rig();
      r.down('KeyW');
      expect(r.run(1).throttle).toBe(1);
      hide(r);
      expect(r.input.read(DT).throttle).toBe(0);
      r.doc.hidden = false;
      r.doc.dispatchEvent(new Event('visibilitychange'));
      r.win.dispatchEvent(new Event('focus'));
      expect(r.input.read(DT).throttle).toBe(0);
    }
  });

  test('disconnect releases, with or without the event; reconnect works', () => {
    for (const withEvent of [true, false]) {
      const { r, pad } = throttleOn();
      r.pads[0] = null;
      if (withEvent) {
        r.win.dispatchEvent(Object.assign(new Event('gamepaddisconnected'), { gamepad: { index: 0 } }));
      }
      expect(r.input.read(DT).throttle).toBe(0);
      expect(r.input.device).toBe('keyboard');
      pad.set(BTN.r2, 0);
      r.pads[0] = pad;
      r.input.read(DT);
      expect(r.input.device).toBe('gamepad');
      pad.set(BTN.r2, 1);
      expect(r.input.read(DT).throttle).toBe(1);
    }
  });

  test('a pad plugged in later is picked up', () => {
    const r = rig();
    r.input.read(DT);
    expect(r.input.device).toBe('keyboard');
    const pad = new FakePad();
    r.pads.push(pad);
    r.input.read(DT);
    pad.axes[0] = -1;
    expect(r.input.read(DT).steer).toBe(1);
    expect(r.input.device).toBe('gamepad');
  });
});

describe('device switching', () => {
  test('drift never takes over from the keyboard; real input does', () => {
    const pad = new FakePad();
    const r = rig(pad);
    r.input.poll();
    r.down('KeyW');
    for (let i = 0; i < 200; i++) {
      pad.axes = [0.2 + 0.1 * Math.sin(i), -0.15, 0.1, 0];
      pad.set(BTN.r2, i % 2 ? 0.03 : 0);
      r.input.read(DT);
    }
    expect(r.input.device).toBe('keyboard');
    pad.set(BTN.r2, 0.6);
    r.input.read(DT);
    expect(r.input.device).toBe('gamepad');
    r.up('KeyW');
    r.down('KeyW');
    expect(r.run(0.5).throttle).toBe(1); // the still-held trigger does not steal back
    expect(r.input.device).toBe('keyboard');
  });

  test('the pad in use wins over an idle one, and its first press counts', () => {
    const a = new FakePad(0, 'idle');
    const b = new FakePad(1);
    const r = rig(a, b);
    r.input.poll();
    b.set(BTN.cross, 1);
    expect(r.input.read(DT).shiftUp).toBe(true);
    expect(r.input.buttonLabels[0]).toBe('Cross');
    b.set(BTN.r2, 1);
    expect(r.input.read(DT).throttle).toBe(1);
  });

  test('buttons ease in, and a blocked gamepad API is harmless', () => {
    const pad = new FakePad();
    const r = rig(pad);
    r.input.poll();
    pad.set(BTN.l1, 1);
    expect(r.input.read(DT).rearBrake).toBeCloseTo(8 * DT);
    const blocked = createInput({
      env: { window: r.win, document: r.doc, getGamepads: () => { throw new Error('SecurityError'); } },
    });
    expect(blocked.read(DT).throttle).toBe(0);
    blocked.dispose();
  });

  test('dispose stops listening', () => {
    const r = rig();
    r.input.dispose();
    expect(r.down('KeyW').defaultPrevented).toBe(false);
    expect(r.run(0.1).throttle).toBe(0);
  });
});

describe('settings', () => {
  test('presets switch live, and a held button is not a new press', () => {
    const pad = new FakePad();
    const r = rig(pad);
    r.input.poll();
    expect(r.input.preset).toBe('body-stick');
    pad.set(BTN.r1, 1); // clutch now, shift up in classic
    expect(r.run(0.5)).toMatchObject({ clutch: 1, shiftUp: false });
    r.input.setPreset('classic');
    expect(r.input.read(DT)).toMatchObject({ clutch: 0, shiftUp: false });
    expect(r.input.read(DT).shiftUp).toBe(false);
    pad.set(BTN.r1, 0);
    r.input.read(DT);
    pad.set(BTN.r1, 1);
    expect(r.input.read(DT).shiftUp).toBe(true);
    expect(r.input.device).toBe('gamepad');
  });

  test('dead zone and curve change live, within limits', () => {
    const pad = new FakePad();
    const r = rig(pad);
    r.input.poll();
    pad.axes[0] = -0.52;
    pad.set(BTN.r2, 0.495);
    expect(r.input.read(DT).steer).toBeCloseTo(0.5 ** 1.5);
    r.input.setTuning('leftStick', { curve: 1 });
    r.input.setTuning('rightTrigger', { curve: 2 });
    expect(r.input.read(DT).steer).toBeCloseTo(0.5);
    expect(r.input.read(DT).throttle).toBeCloseTo(0.25);
    r.input.setTuning('leftStick', { deadZone: 9, curve: NaN });
    expect(r.input.tuning.leftStick).toMatchObject({ deadZone: 0.5, curve: 1 });
    expect(DEFAULT_TUNING.leftStick).toMatchObject({ deadZone: 0.12, curve: 1.5 });
  });
});

describe('mark buttons', () => {
  const press = (r: ReturnType<typeof rig>, pad: FakePad, button: number) => {
    pad.set(button, 1);
    r.input.poll();
    pad.set(button, 0);
    r.input.poll();
    return r.input.takeMark();
  };

  test('Triangle and Circle mark; in classic, R3 and L3 do', () => {
    for (const [preset, bad, good] of [['body-stick', BTN.triangle, BTN.circle], ['classic', 11, 10]] as const) {
      const pad = new FakePad();
      const r = rigWith(preset, pad);
      r.input.poll();
      expect(press(r, pad, bad)).toBe('bad');
      expect(press(r, pad, good)).toBe('good');
      expect(r.input.takeMark()).toBeNull();
    }
  });

  test('M and N mark, and a mark survives a reset pressed after it', () => {
    const r = rig();
    r.down('KeyM');
    r.down('KeyR');
    expect(r.input.takeRestart()).toBe(true);
    expect(r.input.takeMark()).toBe('bad');
    r.down('KeyN');
    expect(r.input.takeMark()).toBe('good');
  });
});
