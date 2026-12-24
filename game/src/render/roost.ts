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
  hardpack: { clods: { rate: 140, size: 0.063 }, dust: { rate: 150, size: 0.45, alpha: 0.55, life: 0.9 } },
  loam: { clods: { rate: 320, size: 0.13 }, dust: { rate: 50, size: 0.35, alpha: 0.3 } },
  sand: { clods: { rate: 160, size: 0.055, spread: 0.55 }, dust: { rate: 130, size: 0.55, alpha: 0.45, life: 0.8 } },
  mud: { clods: { rate: 170, size: 0.17, gravity: 16, spread: 0.3 }, dust: { rate: 0, size: 0.2 } },
  grass: { clods: { rate: 180, size: 0.09 }, dust: { rate: 15, size: 0.3, alpha: 0.22 } },
};

export type Tones = Record<Surface, number>;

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

const stream = (): Stream => ({
  rate: 0, back: 0, right: 0, up: 0, spread: 0.3, size: 0.1, grow: 0, life: 0.6, gravity: 9.8, drag: 0.5,
  alpha: 1, soft: 0, colour: 0, speck: 0,
});

/**
 * One wheel's emission, eased so it neither flickers at the threshold nor
 * jumps. `scale` makes the front wheel's smaller. The result is reused.
 */
export function createEmitter(tones: Tones, scale = 1) {
  const out: Emission = { intensity: 0, mode: 'drive', clods: stream(), dust: stream() };
  let level = 0;
  return {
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

      const kind = SURFACES[w.surface];
      const tone = tones[w.surface];
      // Dirt turned over is darker than the ground; dust is paler.
      const colours = {
        clods: [shade(tone, 0.5), w.surface === 'grass' ? tones.loam : shade(tone, 1.3)],
        dust: [shade(tone, 1.05), shade(tone, 1.35)],
      };
      for (const name of ['clods', 'dust'] as const) {
        const s = out[name];
        const k = kind[name];
        const dust = name === 'dust';
        Object.assign(s, stream(), dust ? { gravity: 0.6, drag: 2.2, life: 0.7, alpha: 0.3, soft: 1, spread: 0.45 } : {}, k);
        // A trickle of crumbs as it starts to go, then far more than in proportion.
        s.rate = k.rate * i ** 1.6 * scale;
        s.size = k.size * (0.55 + 0.45 * i) * (scale < 1 ? 0.8 : 1);
        s.grow = dust ? s.size * 1.6 : 0;
        s.back = back * (dust && slip >= 0 ? 0.55 : 1);
        s.right = right * (dust ? 0.6 : 1);
        s.up = up * (dust ? 0.6 : 1);
        // Pushed dust keeps going ahead of the tyre rather than hanging where it rose.
        if (dust && slip < 0) s.drag = 0.6;
        [s.colour, s.speck] = colours[name] as [number, number];
      }
      return out;
    },
  };
}
export type Emitter = ReturnType<typeof createEmitter>;
