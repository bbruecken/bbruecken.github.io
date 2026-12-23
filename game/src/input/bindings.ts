/** Control layout and feel, as plain data so they can be remapped and tuned later. */
import type { RiderPose } from '../contracts/sim.ts';

/** Every button in the list must be held. The longest matching chord wins. */
export interface PoseBinding<T> { pose: Exclude<RiderPose, 'seated'>; hold: readonly T[] }

/** Indices are W3C "standard" mapping positions; other layouts are converted first. */
export interface PadBindings {
  /** Left stick: X steers, Y leans rider forward and back. */
  move: { x: number; y: number } | null;
  /** Right stick: X leans sideways (whips). Y only counts towards the dead zone. */
  whip: { x: number; y: number } | null;
  /** Buttons with a 0 to 1 value. */
  throttle: number;
  frontBrake: number;
  rearBrake: number;
  clutch: number;
  shiftUp: readonly number[];
  shiftDown: readonly number[];
  restart: readonly number[];
  pause: readonly number[];
  poses: readonly PoseBinding<number>[];
}

/** Named as DualShock 4 / Xbox. */
export const STANDARD_PAD: PadBindings = {
  move: { x: 0, y: 1 },
  whip: { x: 2, y: 3 },
  throttle: 7, // R2 / RT
  frontBrake: 6, // L2 / LT
  rearBrake: 0, // Cross / A
  clutch: 4, // L1 / LB
  shiftUp: [5], // R1 / RB
  shiftDown: [1], // Circle / B
  restart: [8], // Share / Back
  pause: [9], // Options / Start
  poses: [
    { pose: 'superman', hold: [2, 3] }, // Square + Triangle / X + Y
    { pose: 'no-hander', hold: [2] }, // Square / X
    { pose: 'no-footer', hold: [3] }, // Triangle / Y
    { pose: 'superman', hold: [12] }, // D-pad up
    { pose: 'no-hander', hold: [14] }, // D-pad left
    { pose: 'no-footer', hold: [15] }, // D-pad right
  ],
};

/**
 * For unknown pads the browser cannot map. Axes past the first two are not read:
 * on many such pads they are triggers resting at -1, which would hold a lean on.
 */
export const FALLBACK_PAD: PadBindings = { ...STANDARD_PAD, whip: null };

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
  poses: [
    { pose: 'no-hander', hold: ['KeyJ'] },
    { pose: 'no-footer', hold: ['KeyK'] },
    { pose: 'superman', hold: ['KeyL'] },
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
  move: StickTuning;
  whip: StickTuning;
  throttle: TriggerTuning;
  brake: TriggerTuning;
  clutch: TriggerTuning;
  keys: {
    throttle: Rate; frontBrake: Rate; rearBrake: Rate; clutch: Rate;
    steer: Rate; leanForward: Rate; leanSide: Rate;
  };
  /** Smoothing for the on/off pad buttons, so Cross and L1 do not snap. */
  padButtons: { rearBrake: Rate; clutch: Rate };
}

export const DEFAULT_TUNING: Tuning = {
  move: { deadZone: 0.12, saturation: 0.92, curve: 1.5 },
  whip: { deadZone: 0.15, saturation: 0.92, curve: 1.3 },
  throttle: { deadZone: 0.04, saturation: 0.95, curve: 1 },
  brake: { deadZone: 0.06, saturation: 0.95, curve: 1 },
  clutch: { deadZone: 0.06, saturation: 0.95, curve: 1 },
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
