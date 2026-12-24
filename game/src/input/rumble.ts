/**
 * Sends vibration to the pad in use. Short effects are refreshed a few times
 * a second, so that they die out by themselves if the page stops running.
 */
import type { RumbleLevel } from './rumble-mix.ts';

export interface RumbleSettings {
  /** 0 to 1. */
  strength: number;
  /** Faint buzz following the revs. Off by default: it would hide the grip warnings. */
  engine: boolean;
}
export const DEFAULT_RUMBLE: RumbleSettings = { strength: 0.6, engine: false };

/** The parts of `Gamepad` that vibrate, in the current and the older form. */
export interface ActuatorPad {
  vibrationActuator?: {
    effects?: readonly string[];
    playEffect?: (type: 'dual-rumble', params: {
      startDelay: number; duration: number; strongMagnitude: number; weakMagnitude: number;
    }) => unknown;
    reset?: () => unknown;
  } | null;
  hapticActuators?: readonly ({
    pulse?: (value: number, duration: number) => unknown;
    reset?: () => unknown;
  } | null | undefined)[];
}

export type Support = 'dual-rumble' | 'pulse' | 'none';

export function supportOf(pad: ActuatorPad): Support {
  const a = pad.vibrationActuator;
  if (a?.playEffect && (a.effects?.includes('dual-rumble') ?? true)) return 'dual-rumble';
  return pad.hapticActuators?.[0]?.pulse ? 'pulse' : 'none';
}

/** Between sends (25 a second), and how long each effect lasts, ms. */
export const SEND_EVERY = 40;
export const EFFECT_MS = 80;
const TEST_MS = 300;
/** Weaker than this does not turn a motor. */
const SILENT = 0.02;

export interface RumbleEnv {
  window: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
  document: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> & {
    hidden: boolean;
    hasFocus?: () => boolean;
  };
  now: () => number;
  later: (fn: () => void, ms: number) => unknown;
  cancel: (handle: unknown) => void;
}

const browserEnv = (): RumbleEnv => ({
  window,
  document,
  now: () => performance.now(),
  later: (fn, ms) => setTimeout(fn, ms),
  cancel: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
});

export interface Rumble {
  /** 0 to 1; scales everything. */
  strength: number;
  /** Call once per frame while riding. Sends at most every `SEND_EVERY` ms. */
  play(level: RumbleLevel): void;
  /** Quiet at once: pause, reset, replay, keyboard in use. */
  stop(): void;
  /** Heavy motor, then light. Resolves to what to tell the player. */
  test(): Promise<string>;
  dispose(): void;
}

/** Calls a vibration method, ignoring both throws and rejections. True if neither was immediate. */
function quietly(call: () => unknown): Promise<boolean> {
  try {
    return Promise.resolve(call()).then(() => true, () => false);
  } catch {
    return Promise.resolve(false);
  }
}

export function createRumble(
  /** The pad in use, or null. */
  getPad: () => ActuatorPad | null,
  env: RumbleEnv = browserEnv(),
): Rumble {
  let strength = DEFAULT_RUMBLE.strength;
  /** The pad last sent to, while something may still be vibrating on it. */
  let playing: ActuatorPad | null = null;
  let sentAt = -Infinity;
  /** Strongest level asked for since the last send, so short hits are not missed. */
  let held: RumbleLevel = { strong: 0, weak: 0 };
  let testing = false;
  let timers: unknown[] = [];

  const away = () => env.document.hidden || env.document.hasFocus?.() === false;

  const current = (): ActuatorPad | null => {
    try {
      return getPad();
    } catch {
      return null;
    }
  };

  const hush = (pad: ActuatorPad) => {
    const a = pad.vibrationActuator;
    if (a?.reset) return void quietly(() => a.reset!());
    const h = pad.hapticActuators?.[0];
    if (h?.reset) void quietly(() => h.reset!());
    else if (h?.pulse) void quietly(() => h.pulse!(0, 0));
  };

  const send = (pad: ActuatorPad, strong: number, weak: number, duration: number): Promise<boolean> => {
    const support = supportOf(pad);
    if (support === 'none') return Promise.resolve(false);
    playing = pad;
    if (support === 'pulse') {
      const value = Math.max(strong, 0.6 * weak);
      return quietly(() => pad.hapticActuators![0]!.pulse!(value, duration));
    }
    const a = pad.vibrationActuator!;
    // Chrome on macOS keeps a player running across overlapping effects and scales
    // later levels by its first one. Resetting first makes each level mean itself.
    if (a.reset) void quietly(() => a.reset!());
    return quietly(() => a.playEffect!('dual-rumble', {
      startDelay: 0, duration, strongMagnitude: strong, weakMagnitude: weak,
    }));
  };

  const stop = () => {
    for (const t of timers) env.cancel(t);
    timers = [];
    testing = false;
    held = { strong: 0, weak: 0 };
    sentAt = -Infinity;
    if (playing) hush(playing);
    playing = null;
  };

  function play(level: RumbleLevel): void {
    if (testing) return;
    if (away()) return stop();
    held.strong = Math.max(held.strong, level.strong);
    held.weak = Math.max(held.weak, level.weak);
    const now = env.now();
    if (now - sentAt < SEND_EVERY) return;
    const strong = Math.min(1, held.strong * strength);
    const weak = Math.min(1, held.weak * strength);
    held = { strong: 0, weak: 0 };
    const pad = current();
    // Another pad took over, or this one went: leave the old one quiet.
    if (playing && (!pad || pad.vibrationActuator !== playing.vibrationActuator)) {
      hush(playing);
      playing = null;
    }
    if (!pad || !(Math.max(strong, weak) >= SILENT)) {
      if (playing) hush(playing);
      playing = null;
      return;
    }
    sentAt = now;
    void send(pad, strong, weak, EFFECT_MS);
  }

  async function test(): Promise<string> {
    stop();
    const pad = current();
    if (!pad) return 'No controller detected: press any button on it.';
    if (supportOf(pad) === 'none') return 'This browser reports no vibration support for this controller.';
    if (strength <= 0) return 'Vibration strength is at 0%.';
    testing = true;
    const first = send(pad, strength, 0, TEST_MS);
    timers = [
      env.later(() => void send(pad, 0, strength, TEST_MS), TEST_MS + 200),
      env.later(() => {
        testing = false;
        playing = null;
      }, 2 * TEST_MS + 200),
    ];
    return (await first)
      ? 'Heavy motor, then light motor. If you felt nothing, try the other connection (USB or Bluetooth).'
      : 'The browser refused to vibrate the controller, or the test was interrupted.';
  }

  const onHidden = () => {
    if (env.document.hidden) stop();
  };
  const listeners = [
    [env.window, 'blur', stop],
    [env.window, 'pagehide', stop],
    [env.window, 'gamepaddisconnected', stop],
    [env.document, 'visibilitychange', onHidden],
  ] as const;
  for (const [target, type, fn] of listeners) target.addEventListener(type, fn);

  return {
    get strength() {
      return strength;
    },
    set strength(v) {
      strength = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : strength;
      if (strength === 0) stop();
    },
    play,
    stop,
    test,
    dispose() {
      for (const [target, type, fn] of listeners) target.removeEventListener(type, fn);
      stop();
    },
  };
}
