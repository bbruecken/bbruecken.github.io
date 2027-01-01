/** Browser layer: polls gamepads, listens for keys, and picks the active device. */
import type { RiderInput } from '../contracts/bike.ts';
import {
  DEFAULT_KEYS, DEFAULT_PRESET, DEFAULT_TUNING, fallbackPad, PAD_PRESETS, TUNING_LIMITS,
  type AnalogPart, type KeyBindings, type PadBindings, type PadPresetName, type PoseBinding,
  type StickTuning, type Tuning,
} from './bindings.ts';
import {
  AXES, mapKeys, mapPad, neutralControls, PRESSES, ramp,
  type Controls, type PadSnapshot, type PressName,
} from './mapping.ts';
import { buttonLabels, standardFromRawDs4 } from './pads.ts';
import { TrickHold } from './trick-hold.ts';

export type Device = 'keyboard' | 'gamepad';

export interface Input {
  /**
   * Controls for one sim tick. Call once per tick with the tick length: each
   * shift press is true in exactly one returned value. `airborne`: both wheels
   * are off the ground, where the trick button and the left stick do tricks.
   */
  read(dt: number, airborne?: boolean): RiderInput;
  /** Samples the pads. Call once per display frame, so frames with no tick (or a paused sim) see presses. */
  poll(): void;
  /** True once per press of restart / respawn. */
  takeRestart(): boolean;
  /** True once per press of pause. Also drops shifts pressed before it. */
  takePause(): boolean;
  /** One waiting "that felt wrong" or "that felt good" press, or null. */
  takeMark(): 'bad' | 'good' | null;
  readonly device: Device;
  /** `navigator.getGamepads()` index of the pad in use (or last used), or null. */
  readonly padIndex: number | null;
  /**
   * Pad button names by standard position: `buttonLabels[STANDARD_PAD.throttle]`
   * is "R2" on a DualShock 4 and "RT" otherwise. Follows the pad in use.
   */
  readonly buttonLabels: readonly string[];
  /** Pad layout in use. Its indices are positions in `buttonLabels`. */
  readonly preset: PadPresetName;
  setPreset(name: PadPresetName): void;
  /** Current values, for showing on sliders. Change them with `setTuning`. */
  readonly tuning: Readonly<Tuning>;
  /** Takes effect from the next read. Values are kept within `TUNING_LIMITS`. */
  setTuning(part: AnalogPart, patch: Partial<StickTuning>): void;
  dispose(): void;
}

/** The parts of `Gamepad` that are used. */
export interface PadLike {
  index: number;
  id: string;
  connected: boolean;
  mapping: string;
  axes: readonly number[];
  buttons: readonly { value: number; pressed: boolean }[];
}

export interface InputEnv {
  window: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
  document: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> & {
    hidden: boolean;
    hasFocus?: () => boolean;
  };
  getGamepads: () => ArrayLike<PadLike | null>;
}

export interface InputOptions {
  keys?: KeyBindings;
  preset?: PadPresetName;
  tuning?: Tuning;
  env?: InputEnv;
}

interface TrickPush { buttons: readonly boolean[]; x: number; y: number; bindings: PadBindings }

interface PadState {
  id: string;
  held: Record<PressName, boolean>;
  /** Button values then stick axes, as compared to spot deliberate input. */
  anchor: number[];
  controls: Controls;
  /** For tricks: the button, and the left stick as it is. */
  trick: TrickPush;
  /** Set after blur or tab hiding: take the next sample as the starting point, not as input. */
  stale: boolean;
  /** Set after an interruption: throttle stays off until seen released. */
  locked: boolean;
}

/** Deliberate input: how far out, and how far moved, before a device takes over. */
const BUTTON_WAKE = { level: 0.25, move: 0.2 };
const STICK_WAKE = { level: 0.5, move: 0.35 };
/** Most presses of one kind waiting to be read. */
const MAX_PENDING = 3;

const browserEnv = (): InputEnv => ({
  window,
  document,
  getGamepads: () => navigator.getGamepads?.() ?? [],
});

function snapshot(pad: PadLike): PadSnapshot {
  return {
    axes: Array.from(pad.axes ?? [], (v) => (Number.isFinite(v) ? v : 0)),
    buttons: Array.from(pad.buttons ?? [], (b) =>
      Number.isFinite(b?.value) ? b.value : b?.pressed ? 1 : 0),
  };
}

const isTyping = (target: unknown): boolean => {
  const el = target as { tagName?: string; type?: string; isContentEditable?: boolean } | null;
  if (!el) return false;
  if (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  return el.tagName === 'INPUT' && !['button', 'checkbox', 'radio', 'submit', 'reset'].includes(el.type ?? '');
};

export function createInput(options: InputOptions = {}): Input {
  const env = options.env ?? browserEnv();
  const keyMap = options.keys ?? DEFAULT_KEYS;
  const tuning = structuredClone(options.tuning ?? DEFAULT_TUNING);
  let preset = options.preset ?? DEFAULT_PRESET;

  const bound = new Set<string>(
    Object.values(keyMap).flatMap((v: KeyBindings[keyof KeyBindings]) =>
      v.flatMap((e: string | PoseBinding<string>) => (typeof e === 'string' ? [e] : e.hold))),
  );
  const keys = new Set<string>();
  const pads = new Map<number, PadState>();
  const pending: Record<PressName, number> = {
    shiftUp: 0, shiftDown: 0, restart: 0, pause: 0, markBad: 0, markGood: 0,
  };
  let device: Device = 'keyboard';
  let activePad: number | null = null;
  let labelId = '';
  let out = neutralControls();
  /** One for each button that does tricks with the stick. */
  const holds = [new TrickHold(), new TrickHold()];
  let whipTo = 1;
  const letGo = () => holds.forEach((h) => h.reset());
  let blurred = false;
  /** Set once an interruption has happened, for pads that show up afterwards. */
  let lockNewPads = false;

  const press = (name: PressName) => {
    pending[name] = Math.min(pending[name] + 1, MAX_PENDING);
  };
  const take = (name: PressName): boolean => {
    if (pending[name] === 0) return false;
    pending[name]--;
    return true;
  };
  const releaseAll = () => {
    keys.clear();
    for (const state of pads.values()) state.stale = state.locked = true;
    for (const name of PRESSES) pending[name] = 0;
    out = neutralControls();
    letGo();
    lockNewPads = true;
  };
  const use = (next: Device) => {
    if (next === device) return;
    device = next;
    out = neutralControls(); // ramps of one device do not carry over to the other
    letGo();
  };

  /** The pad's state in standard positions, with the bindings that suit it. */
  function read(pad: PadLike): { snap: PadSnapshot; bindings: PadBindings } {
    let snap = snapshot(pad);
    let known = pad.mapping === 'standard';
    if (!known) {
      const converted = standardFromRawDs4(pad.id, snap);
      if (converted) {
        snap = converted;
        known = true;
      }
    }
    const bindings: PadBindings = PAD_PRESETS[preset];
    return { snap, bindings: known ? bindings : fallbackPad(bindings) };
  }

  function poll(): void {
    if (blurred || env.document.hidden) return;
    let list: ArrayLike<PadLike | null>;
    try {
      list = env.getGamepads();
    } catch {
      list = []; // blocked by permissions policy
    }
    const seen = new Set<number>();
    for (const pad of Array.from(list)) {
      if (!pad?.connected) continue;
      seen.add(pad.index);
      const { snap, bindings } = read(pad);
      const mapped = mapPad(snap, bindings, tuning);
      const trick: TrickPush = { buttons: bindings.tricks.map((t) => (snap.buttons[t.hold] ?? 0) > 0.5), x: snap.axes[0] ?? 0, y: snap.axes[1] ?? 0, bindings };
      const sticks = [bindings.steer, bindings.leanForward, bindings.leanSide].filter((i) => i !== null);
      const buttonCount = snap.buttons.length;
      const raw = [...snap.buttons, ...sticks.map((i) => snap.axes[i] ?? 0)];

      let state = pads.get(pad.index);
      const released = mapped.controls.throttle === 0;
      if (!state || state.id !== pad.id) {
        state = {
          id: pad.id, held: mapped.held, anchor: raw, controls: mapped.controls, trick,
          stale: false, locked: lockNewPads && !released,
        };
        pads.set(pad.index, state);
        if (activePad === null) activePad = pad.index;
        if (activePad === pad.index) {
          labelId = pad.id;
          if (keys.size === 0) use('gamepad');
        }
        continue;
      }
      if (released) state.locked = false;
      if (state.stale) {
        Object.assign(state, { held: mapped.held, anchor: raw, controls: mapped.controls, trick, stale: false });
        continue;
      }

      const { anchor } = state;
      const woke = raw.some((v, i) => {
        const wake = i < buttonCount ? BUTTON_WAKE : STICK_WAKE;
        return Math.abs(v) > wake.level && Math.abs(v - (anchor[i] ?? 0)) > wake.move;
      });
      const edges = PRESSES.filter((n) => mapped.held[n] && !state.held[n]);
      if (woke || edges.length > 0) {
        if (activePad !== pad.index) {
          out = neutralControls();
          letGo();
        }
        activePad = pad.index;
        labelId = pad.id;
        use('gamepad');
      }
      if (device === 'gamepad' && activePad === pad.index) {
        state.anchor = raw;
        edges.forEach(press);
      } else {
        // Follow releases only, so drift never accumulates into a wake-up.
        state.anchor = raw.map((v, i) => (Math.abs(v) < Math.abs(anchor[i] ?? 0) ? v : (anchor[i] ?? 0)));
      }
      state.held = mapped.held;
      state.controls = mapped.controls;
      state.trick = trick;
    }

    for (const index of pads.keys()) if (!seen.has(index)) drop(index);
    if (activePad === null) activePad = pads.keys().next().value ?? null;
  }

  function drop(index: number): void {
    if (!pads.delete(index) || index !== activePad) return;
    letGo();
    activePad = null;
    if (device !== 'gamepad') return;
    for (const name of PRESSES) pending[name] = 0;
    out = neutralControls();
    lockNewPads = true;
    if (pads.size === 0) use('keyboard');
  }

  function update(dt: number, airborne: boolean): void {
    if (blurred || env.document.hidden) {
      out = neutralControls();
      return;
    }
    if (device === 'keyboard') {
      const target = mapKeys(keys, keyMap);
      for (const a of AXES) out[a] = ramp(out[a], target[a], tuning.keys[a], dt);
      out.pose = target.pose;
      return;
    }
    const state = activePad === null ? undefined : pads.get(activePad);
    if (!state) {
      out = neutralControls();
      return;
    }
    const { rearBrake, clutch } = out;
    const wanted = { ...state.controls }, { buttons, x, y, bindings: b } = state.trick;
    const aside = Math.abs(wanted.leanSide) > 0.5;
    const each = b.tricks.map((t, i) => ({ ...holds[i]!.step(buttons[i]!, x, y, airborne, t.ways, dt, aside && t.hold === b.rearBrake), at: t.hold }));
    // With both held, the first that has a trick; the stick is taken by either.
    const held = each.find((h) => h.pose !== 'seated') ?? each.find((h) => h.stick) ?? each[0]!;
    if (held.pose !== 'seated' && held.pose !== 'whip') wanted.pose = held.pose;
    if (held.stick) {
      for (const a of ['steer', 'leanForward', 'leanSide'] as const) if (b[a] === 0 || b[a] === 1) wanted[a] = 0;
    }
    // The body's stick picks the side the front goes to; without it the same side as last time.
    if (Math.abs(wanted.leanSide) > 0.3) whipTo = Math.sign(wanted.leanSide);
    if (held.pose === 'whip') {
      wanted.steer = wanted.leanSide = whipTo;
      // It only picks the side: a thumb a little off must not tip the bike over as well.
      wanted.leanForward = 0;
    }
    // Over the front with the body and the rear brake is a frontflip, for which the brake must not wait.
    const flipping = held.pose === 'seated' && wanted.leanForward > 0.5;
    if (!flipping) for (const h of each) if (h.button) for (const a of ['rearBrake', 'clutch'] as const) if (b[a] === h.at) wanted[a] = 0;
    out = { ...wanted };
    // These are on/off on a standard pad, so ease them like keys.
    out.rearBrake = ramp(rearBrake, wanted.rearBrake, tuning.padButtons.rearBrake, dt);
    out.clutch = ramp(clutch, wanted.clutch, tuning.padButtons.clutch, dt);
    if (state.locked) out.throttle = 0;
  }

  const onKeyDown = (event: Event) => {
    const e = event as KeyboardEvent;
    // While Meta or Alt is down, key-ups can go missing.
    if (e.key === 'Meta' || e.key === 'Alt') keys.clear();
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || !bound.has(e.code)) return;
    e.preventDefault();
    blurred = false; // a key event proves we have focus
    keys.add(e.code);
    if (e.repeat) return;
    use('keyboard');
    for (const name of PRESSES) if (keyMap[name].includes(e.code)) press(name);
  };
  const onKeyUp = (event: Event) => {
    keys.delete((event as KeyboardEvent).code);
  };
  const onBlur = () => {
    blurred = true;
    releaseAll();
  };
  const onFocus = () => {
    blurred = false;
  };
  const onVisibility = () => {
    if (env.document.hidden) releaseAll();
    else if (env.document.hasFocus?.()) blurred = false;
  };
  const onDisconnect = (event: Event) => {
    const index = (event as GamepadEvent).gamepad?.index;
    if (index !== undefined) drop(index);
  };

  const listeners = [
    [env.window, 'keydown', onKeyDown],
    [env.window, 'keyup', onKeyUp],
    [env.window, 'blur', onBlur],
    [env.window, 'focus', onFocus],
    [env.window, 'gamepaddisconnected', onDisconnect],
    [env.document, 'visibilitychange', onVisibility],
  ] as const;
  for (const [target, type, fn] of listeners) target.addEventListener(type, fn);

  return {
    read(dt, airborne = false) {
      poll();
      update(dt, airborne);
      return { ...out, shiftUp: take('shiftUp'), shiftDown: take('shiftDown') };
    },
    poll,
    takeRestart() {
      poll();
      if (!take('restart')) return false;
      pending.shiftUp = pending.shiftDown = 0;
      return true;
    },
    takePause() {
      poll();
      if (!take('pause')) return false;
      pending.shiftUp = pending.shiftDown = 0;
      return true;
    },
    takeMark() {
      poll();
      if (take('markBad')) return 'bad';
      return take('markGood') ? 'good' : null;
    },
    get device() {
      return device;
    },
    get padIndex() {
      return activePad;
    },
    get buttonLabels() {
      return buttonLabels(labelId);
    },
    get preset() {
      return preset;
    },
    setPreset(name) {
      if (name === preset || !Object.hasOwn(PAD_PRESETS, name)) return;
      preset = name;
      // Buttons already held must not count as presses under their new meaning.
      for (const state of pads.values()) state.stale = true;
      for (const n of PRESSES) pending[n] = 0;
      out = neutralControls();
      letGo();
    },
    get tuning() {
      return tuning;
    },
    setTuning(part, patch) {
      for (const key of ['deadZone', 'saturation', 'curve'] as const) {
        const v = patch[key];
        const { min, max } = TUNING_LIMITS[key];
        if (v !== undefined && Number.isFinite(v)) tuning[part][key] = Math.min(Math.max(v, min), max);
      }
    },
    dispose() {
      for (const [target, type, fn] of listeners) target.removeEventListener(type, fn);
      releaseAll();
      blurred = true;
    },
  };
}
