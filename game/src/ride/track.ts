/** How far round a map's route the rider has got, and where a reset puts them. */
import type { MapDef, TrackPoint } from '../contracts/map.ts';

export type { TrackPoint } from '../contracts/map.ts';
export { BACK_X, CHECKPOINTS, FEATURES, LENGTH, locate, pointAt } from '../maps/test-track.ts';

/** The id of a map's start spot. */
export type FeatureId = string;

/** A checkpoint counts up to this far past it, and this far off the edge of the track. */
const REACH = 40;
export const VERGE = 7;
/** Past a broken fence, more ground won than this is a shortcut: so many times what was ridden for it, and so many metres. */
const CUT = { times: 1.3, free: 12 };

/** Of the spots with a place of their own. */
function nearest(spots: MapDef['spots'], x: number, z: number): TrackPoint | null {
  let best: TrackPoint | null = null;
  let least = Infinity;
  for (const { at } of spots) {
    const d = at ? Math.hypot(at.x - x, at.z - z) : Infinity;
    if (d < least) [best, least] = [at!, d];
  }
  return best;
}

/** Remembers the last spot passed. They only count in order, so cutting across skips nothing. */
export class Progress {
  index = 0;
  /** Set while practising: every reset goes back here. */
  pinned: FeatureId | null = null;
  /** In a race every reset goes back to the route, also from far away. */
  racing = false;
  /** Away from the route on a map to roam: the nearest of its start spots. */
  private roaming: TrackPoint | null = null;
  /** Distance along the route when last on it. */
  private s = 0;

  /** Took a shortcut through something broken: nothing counts until back where the track was left. */
  cut = false;
  /** Metres ridden since the route last counted, and whether something broken was passed on the way. */
  private ridden = 0;
  private opened = false;
  private last: { x: number; z: number } | null = null;

  constructor(private map: Pick<MapDef, 'route' | 'spots'>) {}

  private get at(): number {
    return this.map.spots.find((f) => f.id === this.pinned)?.s ?? this.map.route.checkpoints[this.index]!;
  }

  get spot(): TrackPoint {
    const spot = this.map.spots.find((f) => f.id === this.pinned);
    return spot?.at ?? (spot || this.racing ? null : this.roaming) ?? this.map.route.at(this.at);
  }

  /** Call when the bike has been put at `spot`. */
  placed(): void {
    this.s = this.at;
    this.fresh();
  }

  private fresh(): void {
    this.cut = this.opened = false;
    this.ridden = 0;
    this.last = null;
  }

  /** Carries on from a distance already ridden, as after rejoining a race. */
  resume(s: number): void {
    this.pinned = this.roaming = null;
    this.index = this.map.route.checkpoints.reduce((best, c, i) => (c <= s ? i : best), 0);
    this.s = s;
    this.fresh();
  }

  /** `null` goes back to following progress, from the start line. */
  startAt(feature: FeatureId | null): void {
    this.pinned = feature;
    this.roaming = null;
    const s = this.map.spots.find((f) => f.id === feature)?.s ?? 0;
    this.index = this.map.route.checkpoints.reduce((best, c, i) => (c <= s ? i : best), 0);
    this.s = s;
    this.fresh();
  }

  /** Call while riding upright on the ground; `broken` where something has been broken. True when a full lap has just ended. */
  update(x: number, z: number, broken = false): boolean {
    const { route } = this.map;
    const { s, off } = route.locate(x, z, this.s);
    if (this.last) this.ridden += Math.hypot(x - this.last.x, z - this.last.z);
    this.last = { x, z };
    this.opened ||= broken;
    if (off > route.halfWidth(s) + VERGE) {
      this.roaming = nearest(this.map.spots, x, z);
      return false;
    }
    if (this.opened) {
      let won = s - this.s;
      if (route.closed) won -= route.length * Math.round(won / route.length);
      this.cut = won > CUT.times * this.ridden + CUT.free;
      if (this.cut) return false;
    }
    this.opened = broken;
    this.ridden = 0;
    this.roaming = null;
    this.s = s;
    const next = route.checkpoints[this.index + 1];
    if (next !== undefined) {
      if (s >= next && s < next + REACH) this.index++;
      return false;
    }
    if (route.closed ? s < REACH : s >= route.length - 1 && s < route.length + REACH) {
      this.index = 0;
      return true;
    }
    return false;
  }
}
