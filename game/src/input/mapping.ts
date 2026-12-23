/** Pure mapping from device snapshots to controls. No DOM. */
import type { RiderPose } from '../contracts/sim.ts';
import type { KeyBindings, PadBindings, PoseBinding, Rate, StickTuning, TriggerTuning, Tuning } from './bindings.ts';

export interface PadSnapshot { axes: readonly number[]; buttons: readonly number[] }

export const AXES = [
  'throttle', 'frontBrake', 'rearBrake', 'clutch', 'steer', 'leanForward', 'leanSide',
] as const;
export const PRESSES = ['shiftUp', 'shiftDown', 'restart', 'pause', 'markBad', 'markGood'] as const;
export type AxisName = (typeof AXES)[number];
export type PressName = (typeof PRESSES)[number];

export type Controls = Record<AxisName, number> & { pose: RiderPose };
export interface Mapped {
  controls: Controls;
  /** Whether each press control is held now; edges are found by the caller. */
  held: Record<PressName, boolean>;
}

export const neutralControls = (): Controls => ({
  throttle: 0, frontBrake: 0, rearBrake: 0, clutch: 0,
  steer: 0, leanForward: 0, leanSide: 0, pose: 'seated',
});

/** A button counts as held above this. */
export const PRESSED = 0.5;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
/** Missing or non-finite readings count as zero. */
const finite = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const axis = (pad: PadSnapshot, i: number) => clamp(finite(pad.axes[i]), -1, 1);
const button = (pad: PadSnapshot, i: number) => clamp(finite(pad.buttons[i]), 0, 1);

/** Dead zone, rescale to start from zero, then response curve. `m` and result are 0 to 1. */
export function shape(m: number, t: StickTuning | TriggerTuning): number {
  const span = Math.max(t.saturation - t.deadZone, 1e-6);
  return clamp((finite(m) - t.deadZone) / span, 0, 1) ** t.curve;
}

/** Radial dead zone: the direction is kept and only the distance is reshaped. */
export function shapeStick(x: number, y: number, t: StickTuning): { x: number; y: number } {
  const m = Math.hypot(x, y);
  if (!(m > t.deadZone)) return { x: 0, y: 0 };
  const k = shape(m, t) / m;
  return { x: clamp(x * k, -1, 1), y: clamp(y * k, -1, 1) };
}

export function poseFrom<T>(bindings: readonly PoseBinding<T>[], held: (c: T) => boolean): RiderPose {
  let best: PoseBinding<T> | undefined;
  for (const b of bindings)
    if (b.hold.length > (best?.hold.length ?? 0) && b.hold.every(held)) best = b;
  return best?.pose ?? 'seated';
}

/** Gamepad sticks are + right and + down; RiderInput is + left and + forward. */
export function mapPad(pad: PadSnapshot, b: PadBindings, t: Tuning): Mapped {
  const used = [b.steer, b.leanForward, b.leanSide];
  const read = (i: number) => (used.includes(i) ? axis(pad, i) : 0);
  const left = shapeStick(read(0), read(1), t.leftStick);
  const right = shapeStick(read(2), read(3), t.rightStick);
  const sticks = [left.x, left.y, right.x, right.y];
  const lean = (i: number | null) => 0 - (i === null ? 0 : (sticks[i] ?? 0));
  const down = (i: number) => button(pad, i) > PRESSED;
  // Only the triggers are analog on a standard pad; other buttons pass straight through.
  const analog = (i: number) =>
    i === 6 ? shape(button(pad, i), t.leftTrigger)
    : i === 7 ? shape(button(pad, i), t.rightTrigger)
    : button(pad, i);
  return {
    controls: {
      throttle: analog(b.throttle),
      frontBrake: analog(b.frontBrake),
      rearBrake: analog(b.rearBrake),
      clutch: analog(b.clutch),
      steer: lean(b.steer),
      leanForward: lean(b.leanForward),
      leanSide: lean(b.leanSide),
      pose: poseFrom(b.poses, down),
    },
    held: {
      shiftUp: b.shiftUp.some(down),
      shiftDown: b.shiftDown.some(down),
      restart: b.restart.some(down),
      pause: b.pause.some(down),
      markBad: b.markBad.some(down),
      markGood: b.markGood.some(down),
    },
  };
}

/** Targets for the held keys, before ramping. Opposite keys cancel. */
export function mapKeys(keys: ReadonlySet<string>, b: KeyBindings): Controls {
  const on = (codes: readonly string[]) => (codes.some((c) => keys.has(c)) ? 1 : 0);
  return {
    throttle: on(b.throttle),
    frontBrake: on(b.frontBrake),
    rearBrake: on(b.rearBrake),
    clutch: on(b.clutch),
    steer: on(b.steerLeft) - on(b.steerRight),
    leanForward: on(b.leanForward) - on(b.leanBack),
    leanSide: on(b.leanLeft) - on(b.leanRight),
    pose: poseFrom(b.poses, (c) => keys.has(c)),
  };
}

/** Moves `value` towards `target` over `dt` seconds. */
export function ramp(value: number, target: number, rate: Rate, dt: number): number {
  let time = dt > 0 ? Math.min(dt, 0.1) : 0;
  // Reversing: return to centre at the release rate, then spend what is left attacking.
  if (value * target < 0) {
    const toCentre = Math.abs(value) / rate.release;
    if (time <= toCentre) return value - Math.sign(value) * rate.release * time;
    time -= toCentre;
    value = 0;
  }
  const step = (Math.abs(target) > Math.abs(value) ? rate.attack : rate.release) * time;
  return Math.abs(target - value) <= step ? target : value + Math.sign(target - value) * step;
}
