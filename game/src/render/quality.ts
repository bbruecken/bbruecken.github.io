/** How much is drawn, and a governor that turns it down when frames run late. No Three, no DOM. */
export type QualityName = 'low' | 'medium' | 'high' | 'ultra' | 'auto';

export interface Quality {
  /** Most screen pixels per page pixel. */
  pixels: number;
  /** Side of the shadow map round the bike. */
  shadow: number;
  /** Side of the picture of the whole map's shade; only read when a map is built. */
  shade: number;
  /** Share of grass and stones, up to `FLORA_MOST`. */
  flora: number;
  /** Multiplies the distances at which things go plain. */
  detail: number;
  /** Share of dust and dirt. */
  particles: number;
  /** The dearer touches: grain right by the camera, shafts of light, more loose stones. */
  extras: boolean;
  /** Shade in corners, glow, blur at speed: the finished picture is worked over once more. */
  post: boolean;
}

export const FLORA_MOST = 1.5;

export const QUALITY: Record<Exclude<QualityName, 'auto'>, Quality> = {
  low: { pixels: 1, shadow: 1024, shade: 1024, flora: 0.2, detail: 0.6, particles: 0.6, extras: false, post: false },
  medium: { pixels: 1.35, shadow: 1024, shade: 2048, flora: 0.6, detail: 0.85, particles: 0.85, extras: false, post: false },
  high: { pixels: 1.8, shadow: 2048, shade: 2048, flora: 1, detail: 1, particles: 1, extras: true, post: false },
  // For strong graphics cards. Only ever chosen by hand: Auto starts from High.
  ultra: { pixels: 1.5, shadow: 2048, shade: 4096, flora: FLORA_MOST, detail: 1.2, particles: 1.25, extras: true, post: true },
};

/**
 * What Auto chooses from. First only the number of pixels, in steps too small
 * to notice; things are left out only when that is not enough.
 */
export const AUTO: readonly Quality[] = [
  ...[1.8, 1.7, 1.6, 1.5, 1.4, 1.3, 1.2, 1.1].map((pixels) => ({ ...QUALITY.high, pixels })),
  { ...QUALITY.high, pixels: 1.1, flora: 0.5, detail: 0.8, extras: false },
  { ...QUALITY.high, pixels: 0.95, flora: 0.25, detail: 0.7, particles: 0.7, extras: false },
  { ...QUALITY.high, pixels: 0.8, flora: 0, detail: 0.5, particles: 0.6, extras: false },
];
/** What a level chosen by hand may fall back to: fewer pixels, never a plainer picture. */
export const stepsOf = (name: QualityName): readonly Quality[] => {
  if (name === 'auto') return AUTO;
  const q = QUALITY[name], out: Quality[] = [q];
  for (let pixels = q.pixels - 0.1; pixels > Math.min(q.pixels, 0.95); pixels -= 0.1) out.push({ ...q, pixels: Math.round(pixels * 100) / 100 });
  return out;
};

/** Where Auto begins, with room to go either way. */
export const START = 2;
/** From here on Auto leaves things out. */
export const PLAINER = 8;

/** A frame this much longer than the screen's own is late. */
const LATE = 1.35;
/** The screen's own time for a frame lies between these, ms; 60 a second is as fast as anything needs to be. */
const FASTEST = 16.6, SLOWEST = 20.5;
const WINDOW = 40;
/** The time between frames at 50 a second, ms. */
const TOO_SLOW = 20;
/** Windows in a row that must be slow: a burst of dust or leaves is over before that. */
const STEADY = 3;
/** Seconds of good frames before trying a step up again; doubles each time that fails soon after, up to the most. */
const PATIENCE = 3, UNTIMED = 12, MOST = 60;
/** What drawing may take of a frame after a step up, and before one down, as shares of the time there is. */
const ROOM = 0.75, FULL = 0.92;
/** How much dearer a step up is that adds things rather than pixels. A guess on the safe side. */
const RICHER = 1.4;

/**
 * Watches how frames come, and picks one of `steps`. Where the graphics chip tells how long it draws, that decides:
 * frames late for another reason would not come any sooner with fewer pixels.
 */
export class Governor {
  private times = new Float32Array(WINDOW);
  private count = 0;
  private drawn = new Float32Array(WINDOW);
  private timed = 0;
  private slow = 0;
  private good = 0;
  private patience = 0;
  /** Seconds since the last step up. */
  private since = Infinity;
  private screen = SLOWEST;

  /** `patient`: only acts on frames that come at under 50 a second. */
  constructor(public step = START, private steps: readonly Quality[] = AUTO, private patient = false) {}

  /** Takes the time between two frames and what the chip took for those it has finished, ms. True when `step` has changed. */
  frame(ms: number, gpu: readonly number[] = []): boolean {
    // Loading, or a hidden tab: says nothing about drawing speed.
    if (!(ms > 0) || ms > 250) return false;
    for (let i = 0; i < gpu.length && this.timed < WINDOW; i++) this.drawn[this.timed++] = gpu[i]!;
    this.times[this.count++] = ms;
    if (this.count < WINDOW) return false;
    this.count = 0;
    this.times.sort();
    this.screen = Math.max(FASTEST, Math.min(this.screen, this.times[4]!));
    let sum = 0, late = 0;
    for (let i = 0; i < WINDOW; i++) {
      sum += this.times[i]!;
      if (this.times[i]! > this.screen * LATE) late++;
    }
    const mean = sum / WINDOW, seconds = sum / 1000;
    this.since += seconds;
    // What four in five frames stay within; NaN where the browser does not tell.
    let busy = NaN;
    if (this.timed >= WINDOW / 4) {
      const known = this.drawn.subarray(0, this.timed).sort();
      busy = known[Math.floor(known.length * 0.8)]!;
    }
    this.timed = 0;

    const behind = this.patient ? mean > TOO_SLOW && !(busy < this.screen * FULL)
      : Number.isNaN(busy) ? late > WINDOW * 0.15 : busy > this.screen * FULL && mean > FASTEST * 1.12;
    this.slow = behind ? this.slow + 1 : 0;
    if (this.slow >= STEADY) {
      this.slow = this.good = 0;
      // That last step up was one too many.
      if (this.since < 12) this.patience = Math.min(MOST, 2 * Math.max(this.patience, this.timer(busy)));
      if (this.step >= this.steps.length - 1) return false;
      // Far too slow: do not creep there.
      this.step = Math.min(this.steps.length - 1, this.step + (mean > 40 ? 4 : mean > 25 ? 2 : 1));
      return true;
    }
    if (this.since > 60) this.patience = 0;
    if (this.step === 0) return false;
    const next = this.steps[this.step - 1]!, now = this.steps[this.step]!;
    const dearer = next.pixels > now.pixels ? (next.pixels / now.pixels) ** 2 : RICHER;
    // Untimed, only frames that all came in time say that there may be room.
    const room = Number.isNaN(busy) ? late <= WINDOW * 0.08 : busy * dearer < this.screen * ROOM;
    if (!room) {
      this.good = 0;
      return false;
    }
    this.good += seconds;
    if (this.good < Math.max(this.patience, this.timer(busy))) return false;
    this.good = this.since = 0;
    this.step--;
    return true;
  }

  private timer(busy: number): number {
    return Number.isNaN(busy) ? UNTIMED : PATIENCE;
  }
}
