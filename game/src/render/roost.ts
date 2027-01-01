/**
 * What each tyre throws up, from how hard it is slipping. No Three, no DOM.
 * The point is information: the size of the spray is the size of the slip.
 */
import type { Surface } from '../contracts/bike.ts';

export interface WheelInput {
  /** Wheel spin, rad/s. */
  omega: number;
  radius: number;
  /** Speed over the ground the way the wheel points, and across it, + = to the right, m/s. */
  along: number;
  across: number;
  /** Load as a share of that at rest. */
  load: number;
  grounded: boolean;
  surface: Surface;
}

/** A kind of debris leaving the contact patch. `back`, `right` and `up` are in m/s over the ground. */
export interface Stream {
  /** Particles a second. */
  rate: number;
  back: number;
  right: number;
  up: number;
  /** Random part of the velocity, as a share of it. */
  spread: number;
  /** Across, m, and how it changes, m/s. */
  size: number;
  grow: number;
  /** s. */
  life: number;
  gravity: number;
  /** How fast the air stops it, 1/s. */
  drag: number;
  alpha: number;
  /** 0 = hard-edged lump, 1 = soft puff. */
  soft: number;
  /** 0xrrggbb, and a second colour for a share of the particles. */
  colour: number;
  speck: number;
}

export interface Emission {
  /** 0 = hooked up, 1 = all it can throw. For the tyre mark too. */
  intensity: number;
  /** Drive wheel spinning, or wheel held back against the ground. */
  mode: 'drive' | 'brake' | 'slide';
  clods: Stream;
  dust: Stream;
}

interface Kind {
  clods: Partial<Stream> & { rate: number; size: number };
  dust: Partial<Stream> & { rate: number; size: number };
}

/** Each surface's lumps and dust, at full intensity. */
const SURFACES: Record<Surface, Kind> = {
  hardpack: { clods: { rate: 140, size: 0.063 }, dust: { rate: 150, size: 0.45, alpha: 0.42, life: 1.5 } },
  loam: { clods: { rate: 320, size: 0.13 }, dust: { rate: 50, size: 0.35, alpha: 0.28, life: 1.1 } },
  sand: { clods: { rate: 160, size: 0.055, spread: 0.55 }, dust: { rate: 130, size: 0.55, alpha: 0.36, life: 1.3 } },
  mud: { clods: { rate: 170, size: 0.17, gravity: 16, spread: 0.3 }, dust: { rate: 0, size: 0.2 } },
  grass: { clods: { rate: 180, size: 0.09 }, dust: { rate: 15, size: 0.3, alpha: 0.22 } },
  // Nothing to throw: pale dust and tyre smoke.
  concrete: { clods: { rate: 0, size: 0.03 }, dust: { rate: 70, size: 0.5, alpha: 0.26, life: 1.3 } },
};

export type Tones = Record<Surface, number> & { earth: number };

/** Lightens (k > 1) or darkens a 0xrrggbb colour. */
export function shade(colour: number, k: number): number {
  const part = (s: number) => Math.min(255, Math.max(0, Math.round(((colour >> s) & 255) * k)));
  return (part(16) << 16) | (part(8) << 8) | part(0);
}

const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, Number.isFinite(x) ? x : 0));
const ramp = (from: number, to: number, x: number) => {
  const t = clamp((x - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** Slip speed a tyre carries while still hooked up, m/s: a little, and more the faster it goes. */
const deadband = (speed: number) => 0.9 + 0.08 * Math.abs(speed);
/** Slip past the deadband that is a full roost, m/s. */
const FULL = 9;

/** How hard a wheel is slipping, 0 to 1, before any smoothing. */
export function slipIntensity(w: WheelInput): number {
  if (!w.grounded) return 0;
  const slip = w.omega * w.radius - w.along;
  const along = ramp(0, FULL, Math.abs(slip) - deadband(w.along));
  const side = ramp(0, 6, Math.abs(w.across) - (0.6 + 0.07 * Math.abs(w.along)));
  return clamp(Math.max(along, side) * clamp(0.35 + 0.65 * w.load, 0, 1.15));
}

/**
 * How dark a line a tyre draws on hard ground, 0 to 1. Rolling, cornering and driving off
 * leave nothing: only a wheel braked hard, spun or slid sideways rubs off on it.
 */
export function skid(w: WheelInput): number {
  if (!w.grounded) return 0;
  const pace = Math.max(2, Math.abs(w.along)), slip = (w.omega * w.radius - w.along) / pace;
  return Math.max(ramp(0.1, 0.24, -slip), ramp(0.3, 0.8, slip), ramp(0.3, 0.6, Math.abs(w.across) / Math.max(4, pace))) * clamp(0.4 + 0.6 * w.load, 0, 1);
}

const stream = (): Stream => ({
  rate: 0, back: 0, right: 0, up: 0, spread: 0.3, size: 0.1, grow: 0, life: 0.6, gravity: 9.8, drag: 0.5,
  alpha: 1, soft: 0, colour: 0, speck: 0,
});

/**
 * One wheel's emission, eased so it neither flickers at the threshold nor
 * jumps. `scale` makes the front wheel's smaller. The result is reused.
 */
export function createEmitter(first: Tones, scale = 1) {
  let tones = first;
  const out: Emission = { intensity: 0, mode: 'drive', clods: stream(), dust: stream() };
  let level = 0;
  let made: Surface | null = null;
  /** The parts of both streams that only depend on the ground. */
  function make(surface: Surface): void {
    made = surface;
    const tone = tones[surface], k = SURFACES[surface];
    Object.assign(out.clods, stream(), k.clods);
    Object.assign(out.dust, stream(), { gravity: 0.6, drag: 2.2, life: 0.7, alpha: 0.3, soft: 1, spread: 0.45 }, k.dust);
    // Dirt turned over is darker than the ground; dust is paler.
    out.clods.colour = shade(tone, 0.78);
    out.clods.speck = surface === 'grass' ? tones.earth : shade(tone, 1.25);
    out.dust.colour = shade(tone, 1.05);
    out.dust.speck = shade(tone, 1.35);
  }
  return {
    /** Another place, with dirt of other colours. */
    retone(to: Tones): void {
      tones = to;
      made = null;
    },
    reset(): void {
      level = 0;
      out.intensity = out.clods.rate = out.dust.rate = 0;
    },
    update(w: WheelInput, dt: number): Emission {
      const target = slipIntensity(w);
      // Quick to show, slower to die away; nothing at all off the ground.
      level = w.grounded ? level + (target - level) * (1 - Math.exp(-dt / (target > level ? 0.05 : 0.18))) : 0;
      if (level < 0.02 && target === 0) level = 0;
      const i = level;
      out.intensity = i * scale;

      const slip = w.omega * w.radius - w.along;
      const sideways = Math.abs(w.across);
      out.mode = sideways > Math.abs(slip) ? 'slide' : slip >= 0 ? 'drive' : 'brake';
      const thrown = clamp(Math.abs(slip), 0, 16);
      let back: number, up: number;
      if (slip >= 0) {
        // Flung back and up off the top of the spinning tyre, but kept low.
        back = 1.2 + 0.4 * thrown - 0.3 * w.along;
        up = 0.8 + 3 * i;
      } else {
        // Pushed along ahead of a tyre that is not turning fast enough.
        back = -(1.15 * Math.abs(w.along) + 1.5) * Math.sign(w.along || 1);
        up = 0.5 + 0.9 * i;
      }
      const right = Math.sign(w.across) * Math.min(6, sideways) * 0.8;

      if (w.surface !== made) make(w.surface);
      const k = SURFACES[w.surface], low = scale < 1 ? 0.8 : 1;
      // A trickle of crumbs as it starts to go, then far more than in proportion.
      const much = i ** 1.6 * scale, big = (0.55 + 0.45 * i) * low;
      const { clods, dust } = out;
      clods.rate = k.clods.rate * much;
      clods.size = k.clods.size * big;
      clods.back = back;
      clods.right = right;
      clods.up = up;
      dust.rate = k.dust.rate * much;
      dust.size = k.dust.size * big;
      dust.grow = dust.size * 1.6;
      dust.back = back * (slip >= 0 ? 0.55 : 1);
      dust.right = right * 0.6;
      dust.up = up * 0.6;
      // Pushed dust keeps going ahead of the tyre rather than hanging where it rose.
      dust.drag = slip < 0 ? 0.6 : 2.2;
      return out;
    },
  };
}
export type Emitter = ReturnType<typeof createEmitter>;

/** What a wheel throws up out of water. The layer above turns `right` to either side, drop by drop. */
export interface Splash {
  /** 0 = standing still or dry, 1 = flat out through deep water. */
  strength: number;
  drops: Stream;
  mist: Stream;
}

/** The softness that marks a drop of water. */
export const DROP = 0.3;
/** Water on its own takes no color from the ground. */
const WATER = 0xb9d3dc, WHITE = 0xdeedf6;

/** One wheel's splash, `deep` in the water by so many m. The result is reused. */
export function createSplash(front: boolean) {
  const out: Splash = {
    strength: 0,
    drops: { ...stream(), gravity: 9.8, drag: 0.35, spread: 0.38, life: 0.7, alpha: 0.9, soft: DROP, colour: WATER, speck: WHITE },
    mist: { ...stream(), gravity: 2.2, drag: 1.9, spread: 0.5, life: 0.65, alpha: 0.62, soft: 1, colour: WHITE, speck: WATER },
  };
  const { drops, mist } = out;
  return (w: WheelInput, deep: number): Splash => {
    const pace = Math.hypot(w.along, w.across), slip = Math.max(0, w.omega * w.radius - w.along);
    const dipped = ramp(0.02, 0.16, deep), fast = ramp(0.6, 13, pace), spun = front ? 0 : ramp(1.5, 12, slip);
    out.strength = dipped * Math.max(fast, spun * 0.8);
    drops.rate = 300 * out.strength;
    mist.rate = 95 * out.strength ** 1.3;
    drops.size = 0.045 + 0.03 * out.strength;
    mist.size = 0.28 + 0.3 * out.strength;
    mist.grow = 1.1;
    // A bow wave to both sides, dragged along a little; a wheel that spins flings it out behind.
    drops.back = -0.6 * w.along + 0.35 * Math.min(14, slip);
    drops.right = 0.7 + 0.17 * Math.min(18, pace);
    drops.up = 0.9 + 0.15 * Math.min(18, pace) + 1.6 * spun;
    mist.back = drops.back * 0.8;
    mist.right = drops.right * 0.85;
    mist.up = drops.up * 0.75;
    return out;
  };
}
