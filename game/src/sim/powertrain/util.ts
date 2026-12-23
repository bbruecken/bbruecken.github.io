export const RPM_PER_RADS = 30 / Math.PI;

export const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));

/** Bad input becomes `fallback`, so one NaN cannot poison the state for good. */
export const finite = (v: number, fallback = 0): number => (Number.isFinite(v) ? v : fallback);

/** First-order lag; `rate` is in 1/s. Exact for any dt. */
export const lag = (value: number, target: number, rate: number, dt: number): number =>
  value + (target - value) * (1 - Math.exp(-rate * dt));

/** Linear interpolation of [rpm, N·m] points, held flat outside the ends. */
export function torqueAt(curve: readonly (readonly [number, number])[], rpm: number): number {
  let prev = curve[0]!;
  if (rpm <= prev[0]) return prev[1];
  for (let i = 1; i < curve.length; i++) {
    const next = curve[i]!;
    if (rpm <= next[0]) return prev[1] + ((next[1] - prev[1]) * (rpm - prev[0])) / (next[0] - prev[0]);
    prev = next;
  }
  return prev[1];
}
