/**
 * Other riders' engines: which are heard, how loud, from which side and at what
 * pitch, from what the network already brings. No Web Audio here; `synth.ts`
 * makes the voices.
 */
import type { RemoteRider } from '../contracts/map.ts';
import { voiceFor, type Voice } from './mapping.ts';

/** Further off than this nobody is heard, m. */
export const HEARING = 60;
/** At most this many at once. */
export const MOST = 3;
/** One already heard is only given up for one this much nearer, m. */
const KEEP = 3;
const SOUND_SPEED = 343;

/** Where the player hears from: the camera, its right-hand side, and how fast it goes, m/s. */
export interface Ears { x: number; y: number; z: number; rightX: number; rightZ: number; vx: number; vz: number }

export interface OtherMix {
  id: number;
  voice: Voice;
  /** 0 to 1. */
  gain: number;
  /** Firing rate, or the electric motor's note; and the gears' whine above it (0 for gas). */
  hz: number;
  whine: number;
  /** -1 left to 1 right. */
  pan: number;
}

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : 0));

/** The nearest few who can be heard. The fallen are not. */
export function mixOthers(riders: readonly RemoteRider[], ears: Ears, heard: ReadonlySet<number> = new Set()): OtherMix[] {
  return riders
    .map((r) => {
      const p = r.state.position;
      const d = Math.hypot(p.x - ears.x, p.y - ears.y, p.z - ears.z);
      return { r, d, rank: d - (heard.has(r.id) ? KEEP : 0) };
    })
    .filter(({ r, d }) => d < HEARING && !r.state.crashed && r.state.rpm > 0)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MOST)
    .map(({ r, d }) => {
      const s = r.state;
      const voice = voiceFor(r.spec);
      const dx = s.position.x - ears.x, dz = s.position.z - ears.z;
      const flat = Math.max(Math.hypot(dx, dz), 1);
      // Positive while drawing apart, which lowers the note.
      const apart = ((s.velocity.x - ears.vx) * dx + (s.velocity.z - ears.vz) * dz) / flat;
      const shift = clamp(SOUND_SPEED / (SOUND_SPEED + apart), 0.92, 1.09);
      const turns = (clamp(s.rpm, 0, voice.limitRpm * 1.05) / 60) * shift;
      const effort = 0.55 + 0.45 * clamp(s.throttle);
      const near = (1 - d / HEARING) ** 2;
      return {
        id: r.id, voice,
        gain: clamp(voice.level * effort * near * (voice.kind === 'gas' ? 1 : clamp(s.rpm / 1500))),
        hz: voice.kind === 'gas' ? turns * (voice.strokes === 2 ? 1 : 0.5) : Math.max(20, turns * voice.polePairs),
        whine: voice.kind === 'gas' ? 0 : Math.max(40, turns * voice.teeth),
        pan: clamp((dx * ears.rightX + dz * ears.rightZ) / flat, -1, 1) * 0.85,
      };
    });
}

/** One engine sounding. `end` fades it out and frees what it was made of. */
export interface OtherVoice { set(mix: OtherMix): void; end(): void }

/** Keeps one voice for each rider heard. */
export function createOthers(make: (voice: Voice) => OtherVoice) {
  const playing = new Map<number, { key: string; voice: OtherVoice }>();
  return {
    update(riders: readonly RemoteRider[], ears: Ears): void {
      if (!riders.length && !playing.size) return;
      const mix = mixOthers(riders, ears, new Set(playing.keys()));
      for (const [id, p] of playing)
        if (!mix.some((m) => m.id === id)) {
          p.voice.end();
          playing.delete(id);
        }
      for (const m of mix) {
        const key = JSON.stringify(m.voice);
        let p = playing.get(m.id);
        // They have changed bikes.
        if (p && p.key !== key) p.voice.end();
        if (!p || p.key !== key) playing.set(m.id, (p = { key, voice: make(m.voice) }));
        p.voice.set(m);
      }
    },
  };
}
