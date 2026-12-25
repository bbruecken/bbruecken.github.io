/** What the bike is doing, turned into what it should sound like. No DOM, no Web Audio. */
import type { Stuff } from '../sim/stuff.ts';
import type { BikeSpec, Surface } from '../contracts/bike.ts';

export type Voice =
  | { kind: 'gas'; strokes: 2 | 4; idleRpm: number; limitRpm: number; bodyHz: number; chestHz: number; level: number }
  | { kind: 'electric'; limitRpm: number; polePairs: number; teeth: number; level: number };

/**
 * The bike data says two-stroke or four-stroke only in the name. All are taken
 * to be singles, so a two-stroke fires every turn and a four-stroke every other.
 */
export function voiceFor(spec: Pick<BikeSpec, 'name' | 'powertrain'>): Voice {
  const p = spec.powertrain;
  if (p.kind === 'electric')
    return { kind: 'electric', limitRpm: p.limitRpm, polePairs: 4, teeth: p.gear, level: p.peakPower > 35_000 ? 1.1 : 1 };
  const strokes = /two.stroke/i.test(spec.name) ? 2 : 4;
  const size = Number(/\d+/.exec(spec.name)?.[0] ?? 250);
  return {
    kind: 'gas', strokes, idleRpm: p.idleRpm, limitRpm: p.limitRpm,
    // Where the exhaust rings: the pipe of a small two-stroke far above a big single.
    bodyHz: strokes === 2 ? 1800 : size >= 400 ? 425 : 870,
    // And the body under it, where a laptop speaker can still give it.
    chestHz: strokes === 2 ? 330 : size >= 400 ? 180 : 250,
    level: size >= 400 ? 1.15 : size >= 200 ? 1 : 0.9,
  };
}

/** One moment of the ride, as far as the ears care. */
export interface SoundState {
  rpm: number;
  gear: number;
  stalled: boolean;
  /** 0 to 1, as given to the sim. */
  throttle: number;
  /** Ground speed and upward speed, m/s. */
  speed: number;
  climb: number;
  frontGrounded: boolean;
  rearGrounded: boolean;
  /** Rear wheel: rim speed over road speed less one, and sideways angle in rad. */
  slip: number;
  slipAngle: number;
  surface: Surface;
  crashed: boolean;
  /** Knocks of rider and bike after a crash: how many so far, and the last one's speed, m/s. */
  hits?: number;
  impact?: number;
  /** Things just broken or struck within earshot. */
  blows?: readonly Hit[];
  /** Knocks from other riders: how many so far, and how hard the last one was, 0 to 1. */
  knocks?: number;
  knock?: number;
}

/** A level (0 to 1) and where it sits (Hz). */
export interface Layer { gain: number; hz: number }

export interface SoundParams {
  /** Exhaust: `hz` is the firing rate; `cutoff` opens with load. */
  engine: Layer & { cutoff: number; grit: number; uneven: number; limiter: number };
  motor: Layer;
  whine: Layer;
  chain: Layer;
  tyre: Layer;
  skid: Layer;
  wind: Layer;
}

export interface Hit { kind: 'landing' | 'crash' | Stuff; strength: number }

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : 0));

const off = (): Layer => ({ gain: 0, hz: 100 });
export const silent = (): SoundParams => ({
  engine: { gain: 0, hz: 30, cutoff: 800, grit: 0, uneven: 0, limiter: 0 },
  motor: off(), whine: off(), chain: off(), tyre: off(), skid: off(), wind: off(),
});

/** How each surface sounds under a tyre: centre of its noise, and loudness. */
const SURFACE: Record<Surface, readonly [number, number]> = {
  hardpack: [900, 0.8], loam: [500, 1], sand: [2200, 1.1], mud: [300, 1.2], grass: [1600, 0.6], concrete: [1250, 0.7],
};

/** No drive noise for this long after a gear change, s: the sim's own ignition cut. */
export const SHIFT_CUT = 0.06;
/**
 * The limiter stutters only this close to the limit. Flat out in gear the sim
 * holds a bike a little further under it, which should sound steady.
 */
const LIMITER_BAND = 100;
/** How fast the oscillators follow the revs, s: eases jitter, still quick on a blip. */
export const PITCH_EASE = { gas: 0.025, electric: 0.025 } as const;

/** `sinceShift` is the time since the last gear change, s. */
export function mapSound(voice: Voice, s: SoundState, sinceShift = Infinity): SoundParams {
  const out = silent();
  const speed = clamp(Math.abs(s.speed), 0, 45);
  const throttle = clamp(s.throttle);
  const alive = !s.crashed;
  // A rear wheel in the air takes no work to turn: the motor revs without bark.
  const load = throttle * (s.rearGrounded ? 1 : 0.35);
  const rpm = clamp(s.rpm, 0, voice.limitRpm * 1.05);

  if (alive && voice.kind === 'gas' && !s.stalled && rpm > 0) {
    const rev = clamp((rpm - voice.idleRpm) / (voice.limitRpm - voice.idleRpm));
    const cut = sinceShift < SHIFT_CUT ? 0.25 : 1;
    const overrun = (1 - clamp(throttle * 5)) * rev;
    Object.assign(out.engine, {
      hz: (rpm / 60) * (voice.strokes === 2 ? 1 : 0.5),
      gain: clamp(voice.level * (0.22 + 0.12 * rev + 0.3 * throttle + 0.2 * load) * cut),
      cutoff: voice.bodyHz * (0.9 + 1.2 * rev + 3.5 * load),
      grit: clamp(0.15 + 0.5 * load + 0.25 * overrun),
      // A little lumpy at idle and popping on a shut throttle.
      uneven: clamp(0.18 * (1 - clamp(rev * 6)) + 0.2 * overrun),
      limiter: throttle > 0.5 ? clamp((rpm - (voice.limitRpm - LIMITER_BAND)) / (LIMITER_BAND * 0.6)) : 0,
    });
  }
  if (alive && voice.kind === 'electric' && rpm > 0) {
    const spin = clamp(rpm / 1500);
    const rev = clamp(rpm / voice.limitRpm);
    const turns = rpm / 60;
    out.motor = { hz: Math.max(20, turns * voice.polePairs), gain: clamp(voice.level * spin * (0.1 + 0.08 * rev + 0.25 * load)) };
    out.whine = { hz: Math.max(40, turns * voice.teeth), gain: clamp(voice.level * spin * (0.03 + 0.05 * rev + 0.1 * load)) };
  }

  const rolling = clamp(speed / 3);
  // Chain: louder where nothing else covers it.
  out.chain = { hz: 80 + speed * 22, gain: alive ? rolling * (voice.kind === 'electric' ? 0.12 : 0.04) * (0.4 + 0.6 * throttle) : 0 };
  const grounded = s.frontGrounded || s.rearGrounded;
  const [hz, loud] = SURFACE[s.surface];
  out.tyre = { hz: hz * (1 + speed / 60), gain: grounded ? clamp(loud * 0.2 * rolling * (0.3 + speed / 25)) : 0 };
  const sliding = clamp(Math.max(Math.abs(s.slip) - 0.1, Math.abs(s.slipAngle) - 0.12) * 2);
  out.skid = { hz: hz * 1.7, gain: s.rearGrounded && speed + Math.abs(s.slip) > 1 ? loud * 0.25 * sliding : 0 };
  out.wind = { hz: 250 + speed * 30, gain: clamp((speed / 30) ** 2 * 0.3) };
  return out;
}

/** Follows the ride from frame to frame to hear gear changes, landings and crashes. */
export function createListener() {
  let last: SoundState | null = null;
  let sinceShift = Infinity;
  let airTime = 0;
  let fall = 0;
  return {
    /** Forget what went before, as after a reset or a jump in a replay. */
    reset(): void {
      last = null;
      sinceShift = Infinity;
      airTime = 0;
      fall = 0;
    },
    update(voice: Voice, s: SoundState, dt: number): { params: SoundParams; hits: Hit[] } {
      const hits: Hit[] = [];
      sinceShift += dt;
      if (last && s.gear !== last.gear) sinceShift = 0;
      const airborne = !s.frontGrounded && !s.rearGrounded;
      if (airborne) {
        airTime += dt;
        fall = Math.max(fall, -s.climb);
      } else {
        if (airTime > 0.15 && !s.crashed) hits.push({ kind: 'landing', strength: clamp(0.15 + fall / 7) });
        airTime = 0;
        fall = 0;
      }
      if (last && s.crashed && !last.crashed) hits.push({ kind: 'crash', strength: clamp(0.4 + last.speed / 20) });
      if (last?.crashed && (s.hits ?? 0) > (last.hits ?? 0)) hits.push({ kind: 'crash', strength: clamp((s.impact ?? 0) / 14) });
      if (last && !s.crashed && (s.knocks ?? 0) > (last.knocks ?? 0)) hits.push({ kind: 'landing', strength: clamp(s.knock ?? 0.5) });
      if (s.blows) hits.push(...s.blows);
      last = s;
      return { params: mapSound(voice, s, sinceShift), hits };
    },
  };
}
