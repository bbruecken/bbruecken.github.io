/**
 * The page's sound. Browsers only let sound start from a key or pointer press,
 * so the context is made and woken on those; a controller button is tried too,
 * and `blocked` says when none of that has worked yet.
 */
import type { BikeSpec, BikeView, Ground, RiderInput } from '../contracts/bike.ts';
import type { MapDef, RemoteRider } from '../contracts/map.ts';
import type { World } from '../sim/breaks.ts';
import { createEars, type Blow } from '../sim/stuff.ts';
import { ERUPTION, sinceEruption } from '../ride/lava.ts';
import { beat, BLOW } from '../ride/swings.ts';
import { createListener, voiceFor, type SoundState, type Voice } from './mapping.ts';
import { createPasser } from './passing.ts';
import { createOthers, type Ears } from './others.ts';
import { createSynth, type Synth } from './synth.ts';

export interface SoundSettings { volume: number; muted: boolean }
export const DEFAULT_SOUND: SoundSettings = { volume: 0.7, muted: false };

/** What a ride or a replay shows of itself. */
export interface SoundSource {
  spec: BikeSpec;
  sim: { view: BikeView; tyres?: { rear: { slip: number; slipAngle: number } } };
  tyres?: { rear: { slip: number; slipAngle: number } };
  telemetry: { speed: number; yawRate?: number; roll?: number } | null;
  input: RiderInput | null;
  /** Things break in it. */
  world?: World;
  /** A volcano nearby and the clock it goes by. */
  map?: Pick<MapDef, 'volcano' | 'swings' | 'watchers'>;
  clock?: number;
  /** Knocks from other riders. */
  knocks?: number;
  knock?: number;
}

/** Past this nothing breaking is heard, m. */
const EARSHOT = 45;
/** As many at once as can be told apart. */
const VOICES = 4;

export function stateOf(src: SoundSource, ground: Ground, blows: readonly Blow[] = []): SoundState {
  const v = src.sim.view;
  const tyre = (src.tyres ?? src.sim.tyres)?.rear;
  return {
    rpm: v.powertrain.rpm, gear: v.powertrain.gear, stalled: v.powertrain.stalled,
    throttle: src.input?.throttle ?? 0,
    speed: src.telemetry?.speed ?? Math.hypot(v.velocity.x, v.velocity.z), climb: v.velocity.y,
    frontGrounded: v.front.grounded, rearGrounded: v.rear.grounded,
    slip: tyre?.slip ?? 0, slipAngle: tyre?.slipAngle ?? 0,
    surface: ground.surface(v.position.x, v.position.z), crashed: v.crashed,
    ...(src.telemetry ? { yawRate: src.telemetry.yawRate ?? 0, roll: src.telemetry.roll ?? 0 } : {}),
    ...(blows.length ? {
      blows: blows.map((b) => ({ kind: b.stuff, strength: b.strength * Math.max(0, 1 - Math.hypot(b.x - v.position.x, b.z - v.position.z) / EARSHOT) ** 2 }))
        .filter((h) => h.strength > 0.02).sort((a, b) => b.strength - a.strength).slice(0, VOICES),
    } : {}),
    ...(src.knocks ? { knocks: src.knocks, knock: src.knock ?? 0 } : {}),
    ...(v.fallen ? { hits: v.fallen.hits, impact: v.fallen.impact } : {}),
  };
}

export function createSound(ground: Ground, settings: SoundSettings = DEFAULT_SOUND) {
  let { volume, muted } = settings;
  let ctx: AudioContext | null = null;
  let synth: Synth | null = null;
  const others = createOthers((v) => synth!.other(v));
  const listener = createListener();
  const ears = createEars();
  const passing = createPasser();
  let voice: Voice | null = null;
  let spec: BikeSpec | null = null;
  let respawns = NaN;
  let focused = true;
  let padDown = false;
  let erupted = 0;
  /** For each hammer whether it had landed when last looked at, and seconds until the next growl. */
  const beats: boolean[] = [];
  let growled = 0;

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
    /** The other riders' engines, once a frame; an empty list frees them all. */
    riders(list: readonly RemoteRider[], ears: Ears): void {
      if (synth) others.update(list, ears);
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
      const { params, hits } = listener.update(voice!, stateOf(src, ground, src.world && ears(src.world)), dt);
      synth.apply(params);
      for (const h of hits) synth.hit(h);
      const view = src.sim.view, hill = src.map?.volcano;
      if (hill && src.clock !== undefined) {
        const since = sinceEruption(src.clock);
        const loud = Math.max(0, 1 - Math.hypot(hill.x - view.position.x, hill.z - view.position.z) / 420) ** 2;
        if (since < erupted && loud > 0.02) synth.erupt(loud, ERUPTION.burns);
        erupted = since;
      }
      const far = (o: { x: number; z: number }) => Math.hypot(o.x - view.position.x, o.z - view.position.z);
      // Hammers thump where they land, heard from far; whoever watches growls at those too close.
      src.map?.swings?.forEach((s, i) => {
        if (s.kind !== 'hammer' || src.clock === undefined) return;
        const landed = beat(s, src.clock) >= BLOW.lies, loud = Math.max(0, 1 - far(s) / 90) ** 2;
        if (landed && beats[i] === false && loud > 0.02) synth!.hit({ kind: 'landing', strength: loud });
        beats[i] = landed;
      });
      growled -= dt;
      const angry = growled <= 0 && src.map?.watchers?.find((w) => far(w) < w.growls);
      if (angry) {
        growled = 1.3;
        synth.growl(1 - 0.6 * (far(angry) / angry.growls));
      }
      const near = view.crashed ? undefined : src.world?.ground.solids?.near(view.position.x, view.position.z);
      const by = near?.length ? passing(near, view.position, view.velocity, dt) : null;
      if (by) synth.hit(by);
    },
  };
}
export type Sound = ReturnType<typeof createSound>;
