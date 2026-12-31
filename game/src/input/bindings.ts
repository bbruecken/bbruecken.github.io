/** Control layout and feel, as plain data so they can be remapped and tuned later. */
import type { RiderPose } from '../contracts/sim.ts';
import type { StickTricks } from './trick-hold.ts';

/** Every button in the list must be held. The longest matching chord wins. */
export interface PoseBinding<T> { pose: Exclude<RiderPose, 'seated'>; hold: readonly T[] }

/** Indices are W3C "standard" mapping positions; other layouts are converted first. */
export interface PadBindings {
  /**
   * Stick axis for each control, or null. Axes 0/1 are the left stick and 2/3
   * the right; each stick's dead zone is radial over the axes bound on it.
   */
  steer: number | null;
  leanForward: number | null;
  leanSide: number | null;
  /** Buttons with a 0 to 1 value. */
  throttle: number;
  frontBrake: number;
  rearBrake: number;
  clutch: number;
  shiftUp: readonly number[];
  shiftDown: readonly number[];
  restart: readonly number[];
  pause: readonly number[];
  /** Flag the last few seconds as wrong or good, for the session recording. */
  markBad: readonly number[];
  markGood: readonly number[];
  poses: readonly PoseBinding<number>[];
  /** Held in the air, each of these buttons has the left stick do tricks of its own. */
  tricks: readonly { hold: number; ways: StickTricks }[];
}

const STICK_TRICKS = {
  tricks: [
    { hold: 4, ways: { up: 'superman', left: 'no-hander', right: 'no-footer', down: 'can-can' } }, // L1 / LB
    { hold: 5, ways: { up: 'heel-clicker', left: 'one-hander', right: 'nac-nac', down: 'tail-whip' } }, // R1 / RB
  ],
} as const;

/** Layouts to offer in settings. Named as DualShock 4 / Xbox. */
export const PAD_PRESETS = {
  /** The right thumb stays on the stick: it is the rider's body. */
  'body-stick': {
    steer: 0, // left stick X
    leanForward: 3, // right stick Y
    leanSide: 2, // right stick X
    throttle: 7, // R2 / RT
    frontBrake: 6, // L2 / LT
    rearBrake: 4, // L1 / LB
    clutch: 5, // R1 / RB
    shiftUp: [0], // Cross / A
    shiftDown: [2], // Square / X
    restart: [8], // Share / Back
    pause: [9], // Options / Start
    markBad: [3], // Triangle / Y
    markGood: [1], // Circle / B
    poses: [],
    ...STICK_TRICKS,
  },
  /** Left stick steers and leans forward and back; right stick only whips. */
  classic: {
    steer: 0,
    leanForward: 1,
    leanSide: 2,
    throttle: 7,
    frontBrake: 6,
    rearBrake: 0, // Cross / A
    clutch: 4, // L1 / LB
    shiftUp: [5], // R1 / RB
    shiftDown: [1], // Circle / B
    restart: [8],
    pause: [9],
    markBad: [11], // R3: Triangle is a pose here
    markGood: [10], // L3
    poses: [
      { pose: 'superman', hold: [2, 3] }, // Square + Triangle / X + Y
      { pose: 'no-hander', hold: [2] }, // Square / X
      { pose: 'no-footer', hold: [3] }, // Triangle / Y
    ],
    ...STICK_TRICKS,
  },
} as const satisfies Record<string, PadBindings>;

export type PadPresetName = keyof typeof PAD_PRESETS;
export const DEFAULT_PRESET: PadPresetName = 'body-stick';

/**
 * For unknown pads the browser cannot map. Axes past the first two are not read:
 * on many such pads they are triggers resting at -1, which would hold a lean on.
 * With no known right stick, forward lean moves to the left stick.
 */
export const fallbackPad = (b: PadBindings): PadBindings => ({ ...b, leanForward: 1, leanSide: null });

export interface KeyBindings {
  throttle: readonly string[];
  frontBrake: readonly string[];
  rearBrake: readonly string[];
  clutch: readonly string[];
  steerLeft: readonly string[];
  steerRight: readonly string[];
  leanForward: readonly string[];
  leanBack: readonly string[];
  leanLeft: readonly string[];
  leanRight: readonly string[];
  shiftUp: readonly string[];
  shiftDown: readonly string[];
  restart: readonly string[];
  pause: readonly string[];
  markBad: readonly string[];
  markGood: readonly string[];
  poses: readonly PoseBinding<string>[];
}

/** `KeyboardEvent.code` values, so the layout is by position, not by letter. */
export const DEFAULT_KEYS: KeyBindings = {
  throttle: ['KeyW'],
  frontBrake: ['KeyS'],
  rearBrake: ['Space'],
  clutch: ['ShiftLeft'],
  steerLeft: ['KeyA'],
  steerRight: ['KeyD'],
  leanForward: ['ArrowUp'],
  leanBack: ['ArrowDown'],
  leanLeft: ['ArrowLeft'],
  leanRight: ['ArrowRight'],
  shiftUp: ['KeyE'],
  shiftDown: ['KeyQ'],
  restart: ['KeyR'],
  pause: ['Escape', 'KeyP'],
  markBad: ['KeyM'],
  markGood: ['KeyN'],
  poses: [
    { pose: 'no-hander', hold: ['KeyJ'] },
    { pose: 'no-footer', hold: ['KeyK'] },
    { pose: 'superman', hold: ['KeyL'] },
    { pose: 'one-hander', hold: ['KeyU'] },
    { pose: 'nac-nac', hold: ['KeyI'] },
    { pose: 'heel-clicker', hold: ['KeyO'] },
    { pose: 'can-can', hold: ['KeyH'] },
    { pose: 'tail-whip', hold: ['KeyY'] },
  ],
};

export interface StickTuning {
  /** Radius ignored around the centre. */
  deadZone: number;
  /** Radius already counted as full, so worn sticks still reach it. */
  saturation: number;
  /** Response exponent: 1 linear, higher is finer near the centre. */
  curve: number;
}
export type TriggerTuning = StickTuning;
/** Units per second: `attack` away from centre, `release` back towards it. */
export interface Rate { attack: number; release: number }

export interface Tuning {
  leftStick: StickTuning;
  rightStick: StickTuning;
  /** L2 / LT. */
  leftTrigger: TriggerTuning;
  /** R2 / RT. */
  rightTrigger: TriggerTuning;
  keys: {
    throttle: Rate; frontBrake: Rate; rearBrake: Rate; clutch: Rate;
    steer: Rate; leanForward: Rate; leanSide: Rate;
  };
  /** Smoothing for the on/off pad buttons, so the brake and clutch do not snap. */
  padButtons: { rearBrake: Rate; clutch: Rate };
}

/** The parts of the tuning that have a dead zone and response curve. */
export const ANALOG_PARTS = ['leftStick', 'rightStick', 'leftTrigger', 'rightTrigger'] as const;
export type AnalogPart = (typeof ANALOG_PARTS)[number];

/** Allowed ranges, for sliders. */
export const TUNING_LIMITS = {
  deadZone: { min: 0, max: 0.5 },
  saturation: { min: 0.6, max: 1 },
  curve: { min: 0.3, max: 4 },
} as const satisfies Record<keyof StickTuning, { min: number; max: number }>;

export const DEFAULT_TUNING: Tuning = {
  leftStick: { deadZone: 0.12, saturation: 0.92, curve: 1.5 },
  rightStick: { deadZone: 0.12, saturation: 0.92, curve: 1.3 },
  leftTrigger: { deadZone: 0.06, saturation: 0.95, curve: 1 },
  rightTrigger: { deadZone: 0.04, saturation: 0.95, curve: 1 },
  keys: {
    throttle: { attack: 4, release: 8 },
    frontBrake: { attack: 4, release: 10 },
    rearBrake: { attack: 6, release: 12 },
    clutch: { attack: 20, release: 4 },
    steer: { attack: 3, release: 6 },
    leanForward: { attack: 4, release: 6 },
    leanSide: { attack: 4, release: 6 },
  },
  padButtons: {
    rearBrake: { attack: 8, release: 16 },
    clutch: { attack: 20, release: 6 },
  },
};
