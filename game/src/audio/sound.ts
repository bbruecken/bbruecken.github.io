/**
 * The page's sound. Browsers only let sound start from a key or pointer press,
 * so the context is made and woken on those; a controller button is tried too,
 * and `blocked` says when none of that has worked yet.
 */
import type { BikeSpec, BikeView, Ground, RiderInput } from '../contracts/bike.ts';
import { createListener, voiceFor, type SoundState, type Voice } from './mapping.ts';
import { createSynth, type Synth } from './synth.ts';

export interface SoundSettings { volume: number; muted: boolean }
export const DEFAULT_SOUND: SoundSettings = { volume: 0.7, muted: false };

/** What a ride or a replay shows of itself. */
export interface SoundSource {
  spec: BikeSpec;
  sim: { view: BikeView; tyres?: { rear: { slip: number; slipAngle: number } } };
  tyres?: { rear: { slip: number; slipAngle: number } };
  telemetry: { speed: number } | null;
  input: RiderInput | null;
  /** Knocks from other riders. */
  knocks?: number;
  knock?: number;
}

export function stateOf(src: SoundSource, ground: Ground): SoundState {
  const v = src.sim.view;
  const tyre = (src.tyres ?? src.sim.tyres)?.rear;
  return {
    rpm: v.powertrain.rpm, gear: v.powertrain.gear, stalled: v.powertrain.stalled,
    throttle: src.input?.throttle ?? 0,
    speed: src.telemetry?.speed ?? Math.hypot(v.velocity.x, v.velocity.z), climb: v.velocity.y,
    frontGrounded: v.front.grounded, rearGrounded: v.rear.grounded,
    slip: tyre?.slip ?? 0, slipAngle: tyre?.slipAngle ?? 0,
    surface: ground.surface(v.position.x, v.position.z), crashed: v.crashed,
    ...(src.knocks ? { knocks: src.knocks, knock: src.knock ?? 0 } : {}),
    ...(v.fallen ? { hits: v.fallen.hits, impact: v.fallen.impact } : {}),
  };
}

export function createSound(ground: Ground, settings: SoundSettings = DEFAULT_SOUND) {
  let { volume, muted } = settings;
  let ctx: AudioContext | null = null;
  let synth: Synth | null = null;
  const listener = createListener();
  let voice: Voice | null = null;
  let spec: BikeSpec | null = null;
  let respawns = NaN;
  let focused = true;
  let padDown = false;

  const level = () => synth?.volume(muted ? 0 : volume);
  const wake = () => {
    if (muted) return;
    try {
      if (!ctx) {
        ctx = new AudioContext();
        synth = createSynth(ctx);
        level();
      }
      if (ctx.state !== 'running') void ctx.resume().catch(() => {});
    } catch {
      // No sound on this machine: the ride goes on without it.
      ctx = null;
      synth = null;
    }
  };
  for (const type of ['pointerdown', 'pointerup', 'keydown', 'touchend'])
    window.addEventListener(type, wake, { capture: true });
  const hush = () => synth?.gate(false);
  window.addEventListener('blur', () => {
    focused = false;
    hush();
  });
  window.addEventListener('focus', () => (focused = true));
  document.addEventListener('visibilitychange', () => {
    // No frames are drawn while hidden, so stop the clock too.
    if (document.hidden) {
      hush();
      void ctx?.suspend().catch(() => {});
    } else if (ctx) void ctx.resume().catch(() => {});
  });

  return {
    get volume() { return volume; },
    get muted() { return muted; },
    /** True while sound is wanted and the browser has not allowed it. */
    get blocked() { return !muted && volume > 0 && ctx?.state !== 'running'; },
    set(next: Partial<SoundSettings>): void {
      volume = next.volume ?? volume;
      muted = next.muted ?? muted;
      wake();
      level();
    },
    /** A controller button may or may not count as a press to this browser. */
    pad(buttons: readonly number[] | undefined): void {
      const down = buttons?.some((b) => b > 0.5) ?? false;
      if (down && !padDown) wake();
      padDown = down;
    },
    /**
     * Call once a frame. `null` is silence: paused, or a replay standing still.
     * `count` changes whenever the bike has been put somewhere else.
     */
    frame(src: SoundSource | null, count: number, dt: number): void {
      if (!synth) return;
      if (!src || !focused || count !== respawns) {
        respawns = count;
        listener.reset();
        synth.gate(false);
        if (!src) return;
        if (!focused) return;
      } else synth.gate(true);
      if (src.spec !== spec) {
        spec = src.spec;
        voice = voiceFor(spec);
        synth.setVoice(voice);
      }
      const { params, hits } = listener.update(voice!, stateOf(src, ground), dt);
      synth.apply(params);
      for (const h of hits) synth.hit(h);
    },
  };
}
export type Sound = ReturnType<typeof createSound>;
