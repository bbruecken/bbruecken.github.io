/** How much is drawn, and a governor that turns it down when frames run late. No Three, no DOM. */
export type QualityName = 'low' | 'medium' | 'high' | 'auto';

export interface Quality {
  /** Most screen pixels per page pixel. */
  pixels: number;
  /** Side of the shadow map round the bike. */
  shadow: number;
  /** Side of the picture of the whole map's shade; only read when a map is built. */
  shade: number;
  /** Share of grass and stones. */
  flora: number;
  /** Multiplies the distances at which things go plain. */
  detail: number;
  /** Share of dust and dirt. */
  particles: number;
}

export const QUALITY: Record<Exclude<QualityName, 'auto'>, Quality> = {
  low: { pixels: 1, shadow: 1024, shade: 1024, flora: 0.2, detail: 0.6, particles: 0.6 },
  medium: { pixels: 1.35, shadow: 1024, shade: 2048, flora: 0.6, detail: 0.85, particles: 0.85 },
  high: { pixels: 1.8, shadow: 2048, shade: 2048, flora: 1, detail: 1, particles: 1 },
};

/** Auto starts near the top and steps down this list. */
export const AUTO: readonly Quality[] = [
  { ...QUALITY.high, pixels: 1.6 },
  { ...QUALITY.high, pixels: 1.3, flora: 0.75 },
  { ...QUALITY.high, pixels: 1.1, flora: 0.5, detail: 0.8 },
  { ...QUALITY.high, pixels: 0.95, flora: 0.25, detail: 0.7, particles: 0.7 },
  { ...QUALITY.high, pixels: 0.8, flora: 0, detail: 0.5, particles: 0.6 },
];

/** A frame later than this counts as slow at 60 a second, ms. */
const LATE = 19.5;
const WINDOW = 40;
/** Seconds of good frames before trying a step up again; doubles each time that fails. */
const PATIENCE = 12;

export class Governor {
  step = 0;
  private sum = 0;
  private count = 0;
  private good = 0;
  private patience = PATIENCE;
  private rose = false;

  constructor(private steps = AUTO.length) {}

  /** Takes the time between two frames, ms. True when `step` has changed. */
  frame(ms: number): boolean {
    // Loading, or a hidden tab: says nothing about drawing speed.
    if (!(ms > 0) || ms > 250) return false;
    this.sum += ms;
    if (++this.count < WINDOW) return false;
    const mean = this.sum / this.count;
    const seconds = this.sum / 1000;
    this.sum = this.count = 0;
    if (mean > LATE) {
      if (this.rose) this.patience = Math.min(300, this.patience * 2);
      this.rose = false;
      this.good = 0;
      if (this.step >= this.steps - 1) return false;
      // Far too slow: do not creep there.
      this.step = Math.min(this.steps - 1, this.step + (mean > 32 ? 2 : 1));
      return true;
    }
    this.good += seconds;
    if (this.step === 0 || this.good < this.patience) return false;
    this.good = 0;
    this.rose = true;
    this.step--;
    return true;
  }
}
