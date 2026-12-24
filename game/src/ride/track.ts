/** Where the test track goes, as a distance along its centre line. */
import { TEST_TRACK } from '../sim/ground.ts';

const { berm: { startZ: BERM_Z, radius: R }, surfaces: SURFACES } = TEST_TRACK;
const ARC = Math.PI * R;
export const BACK_X = 2 * R;
/** Out, round the berm and back to level with the start. */
export const LENGTH = BERM_Z + ARC + BERM_Z;

export interface TrackPoint { x: number; z: number; heading: number }

export function pointAt(s: number): TrackPoint {
  if (s <= BERM_Z) return { x: 0, z: s, heading: 0 };
  if (s <= BERM_Z + ARC) {
    const a = (s - BERM_Z) / R;
    return { x: R - R * Math.cos(a), z: BERM_Z + R * Math.sin(a), heading: a };
  }
  return { x: BACK_X, z: BERM_Z - (s - BERM_Z - ARC), heading: Math.PI };
}

/** Distance along the track of the nearest part of it, and how far off to the side. */
export function locate(x: number, z: number): { s: number; off: number } {
  if (z > BERM_Z) {
    const a = Math.atan2(z - BERM_Z, R - x);
    return { s: BERM_Z + a * R, off: Math.abs(Math.hypot(x - R, z - BERM_Z) - R) };
  }
  return Math.abs(x) <= Math.abs(x - BACK_X)
    ? { s: z, off: Math.abs(x) }
    : { s: BERM_Z + ARC + (BERM_Z - z), off: Math.abs(x - BACK_X) };
}

/** Respawn spots, each on flat ground with a run-up to what follows. */
export const CHECKPOINTS: readonly number[] = [
  0, // start
  100, // tabletop at 150
  195, // double at 240
  285, // berm at 340
  BERM_Z + ARC / 2,
  // One where each surface starts on the way back, and one after the last.
  ...[0, 1, 2, 3, 4, 5].map((n) => BERM_Z + ARC + BERM_Z - SURFACES.startZ + n * SURFACES.length),
];

/** Places to practise one thing over and over. */
export const FEATURES = [
  { id: 'whoops', name: 'Whoops', s: 15 },
  { id: 'tabletop', name: 'Tabletop', s: 100 },
  { id: 'double', name: 'Double', s: 195 },
  { id: 'berm', name: 'Berm', s: 285 },
  { id: 'surfaces', name: 'Surfaces', s: BERM_Z + ARC + 15 },
] as const;
export type FeatureId = (typeof FEATURES)[number]['id'];

const REACH = 40;
const WIDTH = 14;

/** Remembers the last spot passed. They only count in order, so cutting across skips nothing. */
export class Progress {
  index = 0;
  /** Set while practising: every reset goes back here. */
  pinned: FeatureId | null = null;

  get spot(): TrackPoint {
    const feature = FEATURES.find((f) => f.id === this.pinned);
    return pointAt(feature ? feature.s : CHECKPOINTS[this.index]!);
  }

  /** `null` goes back to following progress, from the start line. */
  startAt(feature: FeatureId | null): void {
    this.pinned = feature;
    const s = FEATURES.find((f) => f.id === feature)?.s ?? 0;
    this.index = CHECKPOINTS.reduce((best, c, i) => (c <= s ? i : best), 0);
  }

  /** Call while riding upright on the ground. True when a full lap has just ended. */
  update(x: number, z: number): boolean {
    const { s, off } = locate(x, z);
    if (off > WIDTH) return false;
    const next = CHECKPOINTS[this.index + 1];
    if (next !== undefined) {
      if (s >= next && s < next + REACH) this.index++;
      return false;
    }
    if (s >= LENGTH - 1 && s < LENGTH + REACH) {
      this.index = 0;
      return true;
    }
    return false;
  }
}
