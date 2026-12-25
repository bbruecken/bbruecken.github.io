/**
 * What the two vibration motors should be doing, from what the bike is doing.
 * Pure: reads samples of the sim, never writes to it.
 */
import type { BikeSpec, BikeView, Ground } from '../contracts/bike.ts';
import type { MotoSim } from '../sim/index.ts';
import type { Stuff } from '../sim/stuff.ts';

export interface WheelSample {
  grounded: boolean;
  /** Suspension compression and its full travel, m. */
  compression: number;
  travel: number;
  /** As in the sim's `TyreReading`. */
  slip: number;
  slipAngle: number;
}

export interface BikeSample {
  crashed: boolean;
  /** Knocks of rider and bike after a crash: how many so far, and the last one's speed, m/s. */
  hits?: number;
  impact?: number;
  /** Knocks from other riders: how many so far, and how hard the last one was, 0 to 1. */
  knocks?: number;
  knock?: number;
  /** Things ridden into: how many so far, how hard the last one was, 0 to 1, and what it was made of. */
  smashes?: number;
  smash?: { strength: number; stuff: Stuff };
  /** Over the ground, m/s. */
  speed: number;
  /** Speed towards the ground under the bike, m/s. */
  closing: number;
  front: WheelSample;
  rear: WheelSample;
  engine: { kind: 'gas' | 'electric'; rpm: number; limitRpm: number };
  /** 0 to 1. */
  throttle: number;
  /** As in the sim: how right the body is for this corner, 0 to 1. */
  bodyRight?: number;
}

/** Heavy (low frequency) and light (high frequency) motor, each 0 to 1. */
export interface RumbleLevel { strong: number; weak: number }

export function sampleBike(
  view: BikeView, tyres: MotoSim['tyres'], spec: BikeSpec, ground: Ground, throttle: number, bodyRight = 0,
): BikeSample {
  const { position: p, velocity: v } = view;
  const n = ground.normal(p.x, p.z);
  const wheel = (end: 'front' | 'rear'): WheelSample => ({
    grounded: view[end].grounded,
    compression: view[end].compression,
    travel: spec[end].suspension.travel,
    slip: tyres[end].slip,
    slipAngle: tyres[end].slipAngle,
  });
  return {
    crashed: view.crashed,
    ...(view.fallen ? { hits: view.fallen.hits, impact: view.fallen.impact } : {}),
    speed: Math.hypot(v.x, v.z),
    closing: -(v.x * n.x + v.y * n.y + v.z * n.z),
    front: wheel('front'),
    rear: wheel('rear'),
    engine: {
      kind: view.powertrain.kind,
      rpm: view.powertrain.rpm,
      limitRpm: spec.powertrain.limitRpm,
    },
    throttle,
    bodyRight,
  };
}

/** Times in s, speeds in m/s. */
export const MIX = {
  /** Time off the ground before a touchdown counts as a landing. */
  minAir: 0.2,
  /** Time off the ground before everything but the engine goes quiet. */
  quietAfter: 0.05,
  thump: { hold: 0.09, fade: 0.11, least: 0.65, soft: 1, hard: 6, watchBottom: 0.15, bottomed: 0.95 },
  crash: { time: 0.35, strong: 1, weak: 0.8 },
  /** Each knock after it: as long, and full from this speed. */
  knock: { time: 0.14, hard: 9, least: 0.25 },
  bump: { from: 0.45, full: 2.2, strong: 0.38, decay: 0.07 },
  /** Light motor while the body is where it turns the bike tighter: there, but no more. */
  body: 0.14,
  slide: { attack: 0.03, release: 0.09, cap: 0.7 },
  /** A locked front wheel judders at this rate, on both motors. */
  lockPulseHz: 6,
  /** How long the front must stay locked first: a wheel touching down is briefly still. */
  lockAfter: 0.06,
} as const;

const clamp01 = (v: number) => (v > 0 ? Math.min(v, 1) : 0);
/** 0 below `from`, 1 above `to`, smooth between. Non-finite counts as 0. */
const rise = (from: number, to: number, v: number) => {
  const t = clamp01((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};

export interface MixerOptions {
  /** Read on every update, so a setting can change while riding. */
  engine?: () => boolean;
}

export interface Mixer {
  /** `dt` is the simulated time since the last sample, s. */
  update(sample: BikeSample, dt: number): RumbleLevel;
  /** Forget everything: after a respawn or a pause, the next sample is not a change. */
  reset(): void;
}

/** Sharp things are felt in the light motor, heavy and soft ones in the other. */
const SMASH: Record<Stuff, { strong: number; weak: number; time: number }> = {
  wood: { strong: 0.7, weak: 1, time: 0.13 }, plastic: { strong: 0.35, weak: 0.8, time: 0.1 }, metal: { strong: 0.7, weak: 1, time: 0.24 },
  straw: { strong: 0.9, weak: 0.2, time: 0.2 }, rubber: { strong: 0.8, weak: 0.3, time: 0.18 }, leaves: { strong: 0.1, weak: 0.55, time: 0.22 },
  glass: { strong: 0.3, weak: 1, time: 0.16 }, clay: { strong: 0.4, weak: 1, time: 0.12 }, paper: { strong: 0.2, weak: 0.4, time: 0.09 },
};

export function createMixer(options: MixerOptions = {}): Mixer {
  let previous: BikeSample | null = null;
  let airTime = 0;
  let thumpAge = Infinity;
  let thumpStrength = 0;
  let bottomed = false;
  let crashAge = Infinity;
  let knockAge = Infinity;
  let knock = 0;
  let smashAge = Infinity;
  let bump = 0;
  let slide = 0;
  let lockClock = 0;

  const reset = () => {
    previous = null;
    airTime = bump = slide = lockClock = thumpStrength = 0;
    thumpAge = crashAge = knockAge = smashAge = Infinity;
    bottomed = false;
  };

  const engineLevel = (s: BikeSample): number => {
    if (!options.engine?.()) return 0;
    if (s.engine.kind === 'electric') return 0.02 * clamp01(s.throttle);
    const rev = clamp01(s.engine.rpm / s.engine.limitRpm);
    return (0.03 + 0.09 * rev) * (0.6 + 0.4 * clamp01(s.throttle));
  };

  /** Slides, and a hum for a body in the right place: light motor steady, plus a judder for a locked front. */
  const tyres = (s: BikeSample): { steady: number; judder: number } => {
    let steady = s.front.grounded || s.rear.grounded ? MIX.body * rise(0.3, 0.9, s.bodyRight ?? 0) : 0;
    let judder = 0;
    for (const end of ['front', 'rear'] as const) {
      const w = s[end];
      if (!w.grounded) continue;
      // Rim speed, so that spinning on the spot counts as moving.
      const rim = s.speed + w.slip * Math.max(1, s.speed);
      if (!(Math.max(s.speed, Math.abs(rim)) > 1.5)) continue;
      const sideways = rise(0.2, 0.5, Math.abs(w.slipAngle));
      const spin = rise(0.15, 0.8, w.slip);
      const lock = rise(0.5, 0.9, -w.slip);
      steady = Math.max(steady, sideways && 0.2 + 0.35 * sideways, spin && 0.2 + 0.4 * spin);
      if (end === 'front') judder = Math.max(judder, lock);
      else steady = Math.max(steady, 0.4 * lock);
    }
    return { steady, judder };
  };

  /** What something breaking adds to all the rest. */
  function update(s: BikeSample, dt: number): RumbleLevel {
    const last = previous, level = riding(s, dt);
    if (last && s.smash && (s.smashes ?? 0) > (last.smashes ?? 0)) smashAge = 0;
    else smashAge += dt > 0 ? Math.min(dt, 0.1) : 0;
    const f = s.smash && SMASH[s.smash.stuff];
    if (!f || !(smashAge < f.time)) return level;
    const now = (0.35 + 0.65 * s.smash!.strength) * (1 - smashAge / f.time);
    return { strong: Math.max(level.strong, f.strong * now), weak: Math.max(level.weak, f.weak * now) };
  }

  function riding(s: BikeSample, dt: number): RumbleLevel {
    const last = previous;
    previous = s;
    const step = dt > 0 ? Math.min(dt, 0.1) : 0;

    if (s.crashed) {
      // One strong hit, then one for every knock on the way. A first sample already down is not a hit.
      if (last?.crashed && (s.hits ?? 0) > (last.hits ?? 0)) {
        knockAge = 0;
        knock = Math.max(MIX.knock.least, clamp01((s.impact ?? 0) / MIX.knock.hard));
      } else knockAge += step;
      if (last && !last.crashed) crashAge = 0;
      else crashAge += step;
      thumpAge = Infinity;
      bump = slide = airTime = 0;
      const hit = crashAge < MIX.crash.time;
      if (hit) return { strong: MIX.crash.strong, weak: MIX.crash.weak };
      return knockAge < MIX.knock.time ? { strong: knock, weak: 0.5 * knock } : { strong: 0, weak: 0 };
    }

    const engine = engineLevel(s);
    const airborne = !s.front.grounded && !s.rear.grounded;
    if (airborne) {
      airTime += step;
      if (airTime > MIX.quietAfter) {
        bump = slide = 0;
        thumpAge = Infinity;
        return { strong: 0, weak: engine };
      }
    } else {
      const T = MIX.thump;
      if (last && airTime >= MIX.minAir) {
        thumpAge = 0;
        bottomed = false;
        thumpStrength = T.least + (1 - T.least) * clamp01((last.closing - T.soft) / (T.hard - T.soft));
      }
      airTime = 0;
    }

    const T = MIX.thump;
    // Another rider's knock is a thump of its own.
    if (last && (s.knocks ?? 0) > (last.knocks ?? 0)) {
      thumpAge = 0;
      bottomed = true;
      thumpStrength = 0.35 + 0.65 * clamp01(s.knock ?? 0.5);
    }
    if (thumpAge < T.hold + T.fade) {
      const deepest = Math.max(s.front.compression / s.front.travel, s.rear.compression / s.rear.travel);
      if (!bottomed && thumpAge < T.watchBottom && deepest >= T.bottomed) {
        bottomed = true;
        thumpStrength = 1;
        thumpAge = 0;
      }
      const shape = clamp01((T.hold + T.fade - thumpAge) / T.fade);
      thumpAge += step;
      bump = slide = 0;
      return {
        strong: thumpStrength * shape,
        weak: Math.max(engine, (bottomed ? 0.7 : 0.35 * thumpStrength) * shape),
      };
    }

    // Suspension being driven in: a thud per bump, so whoops come through as a rhythm.
    let rate = 0;
    if (last && step > 0 && s.speed > 1.5)
      rate = Math.max(s.front.compression - last.front.compression, s.rear.compression - last.rear.compression) / step;
    const thud = MIX.bump.strong * clamp01((rate - MIX.bump.from) / (MIX.bump.full - MIX.bump.from));
    bump = Math.max(thud, bump * Math.exp(-step / MIX.bump.decay));

    const { steady, judder } = tyres(s);
    const tau = steady > slide ? MIX.slide.attack : MIX.slide.release;
    slide += (steady - slide) * (1 - Math.exp(-step / tau));

    lockClock = judder > 0 ? lockClock + step : 0;
    const locked = lockClock > MIX.lockAfter;
    const beat = locked && ((lockClock - MIX.lockAfter) * MIX.lockPulseHz) % 1 < 0.5 ? judder : 0;

    let weak = Math.min(MIX.slide.cap, Math.max(slide, 0.7 * beat));
    // While juddering, the gaps must be gaps.
    const gap = locked && judder > 0.5 && beat === 0;
    if (gap) weak = 0;
    const strong = Math.max(bump < 0.02 ? 0 : bump, 0.3 * beat);
    return { strong: clamp01(strong), weak: clamp01(Math.max(weak < 0.02 ? 0 : weak, locked ? 0 : engine)) };
  }

  return { update, reset };
}
