/** Which pad this is: button names for the UI, and raw DualShock 4 layouts. */
import type { PadSnapshot } from './mapping.ts';

const PLAYSTATION = [
  'Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options',
  'L3', 'R3', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'PS',
] as const;
const GENERIC = [
  'A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start',
  'LS', 'RS', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Guide',
] as const;

export function isDualShock4(id: string): boolean {
  // Chromium: "... (Vendor: 054c Product: 09cc)". Firefox: "054c-09cc-...".
  if (/054c\b.*?\b(05c4|09cc|0ba0)\b/i.test(id) || /dualshock/i.test(id)) return true;
  // The bare name Sony uses; not "Xbox Wireless Controller", and not another vendor's.
  return /^wireless controller\s*(\(|$)/i.test(id) && !/vendor:/i.test(id);
}

/** Button names by standard mapping position, matching the indices in `PadBindings`. */
export const buttonLabels = (id: string): readonly string[] => (isDualShock4(id) ? PLAYSTATION : GENERIC);

/**
 * The raw (non-standard) DualShock 4 layouts, told apart by axis count. Indices
 * follow Chromium's gamepad_standard_mappings_{win,linux}.cc, which convert
 * these same raw reports.
 */
const RAW_DS4 = {
  /** HID report order, as on Windows: 10 axes, D-pad as one hat axis. */
  hid: { buttons: [1, 2, 0, 3, 4, 5, -1, -1, 8, 9, 10, 11], right: [2, 5], triggers: [3, 4] },
  /** Linux kernel Sony driver: 8 axes, D-pad as two axes. */
  linux: { buttons: [0, 1, 3, 2, 4, 5, -1, -1, 8, 9, 11, 12], right: [3, 4], triggers: [2, 5] },
} as const;

/**
 * A trigger axis rests at -1. Before the first report some drivers give exactly 0,
 * which an 8-bit trigger cannot otherwise produce, so it also counts as released.
 */
function trigger(v: number | undefined): number {
  return v === undefined || !Number.isFinite(v) || v === 0 ? 0 : Math.min(Math.max((v + 1) / 2, 0), 1);
}

/** Hat: -1 is up, clockwise in sevenths to 1 (up-left); above 1 or exactly 0 is idle. */
function hatToDpad(v: number | undefined): [up: number, down: number, left: number, right: number] {
  if (v === undefined || v === 0 || !(v >= -1.01 && v <= 1.01)) return [0, 0, 0, 0];
  const step = Math.round(((v + 1) * 7) / 2); // 0 = up ... 7 = up-left
  const on = (...steps: number[]) => (steps.includes(step) ? 1 : 0);
  return [on(7, 0, 1), on(3, 4, 5), on(5, 6, 7), on(1, 2, 3)];
}

/** Converts a raw DualShock 4 to standard positions, or returns null if not recognised. */
export function standardFromRawDs4(id: string, pad: PadSnapshot): PadSnapshot | null {
  if (!isDualShock4(id)) return null;
  const linux = pad.axes.length === 8;
  if (!linux && pad.axes.length < 10) return null;
  const layout = linux ? RAW_DS4.linux : RAW_DS4.hid;
  const [l2, r2] = layout.triggers;
  const buttons: number[] = layout.buttons.map((i) => pad.buttons[i] ?? 0);
  buttons[6] = trigger(pad.axes[l2]);
  buttons[7] = trigger(pad.axes[r2]);
  const x = pad.axes[6] ?? 0;
  const y = pad.axes[7] ?? 0;
  const dpad = linux
    ? [y < -0.5 ? 1 : 0, y > 0.5 ? 1 : 0, x < -0.5 ? 1 : 0, x > 0.5 ? 1 : 0]
    : hatToDpad(pad.axes[9]);
  return {
    axes: [pad.axes[0] ?? 0, pad.axes[1] ?? 0, pad.axes[layout.right[0]] ?? 0, pad.axes[layout.right[1]] ?? 0],
    buttons: [...buttons, ...dpad],
  };
}
