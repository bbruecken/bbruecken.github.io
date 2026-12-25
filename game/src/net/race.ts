/** How far round everyone is, who leads, and by how long. */
import type { Route } from '../contracts/map.ts';

/** Further than this in one step is a cut or a teleport, and does not count. */
const REACH = 40;
/** How far off the edge still counts, as for the game's own checkpoints. */
const VERGE = 7;

/**
 * Follows one bike along the route. Ground only counts when ridden in order, so
 * cutting across the infield gains nothing.
 */
export class RouteProgress {
  /** m since the start line; negative on the grid behind it. */
  distance = 0;
  private s = 0;

  constructor(private route: Route) {}

  /** Puts the bike at a known point, as on the grid. */
  reset(x: number, z: number, distance?: number): void {
    const { length, closed } = this.route;
    this.s = this.route.locate(x, z, distance === undefined ? 0 : ((distance % length) + length) % length).s;
    this.distance = distance ?? (closed && this.s > length / 2 ? this.s - length : this.s);
  }

  /** `respawned`: the game has just put the bike back, which may be a long way. */
  update(x: number, z: number, respawned = false): void {
    const { length, closed } = this.route;
    const { s, off } = this.route.locate(x, z, this.s);
    if (off > this.route.halfWidth(s) + VERGE) return;
    let moved = s - this.s;
    if (closed) moved -= length * Math.round(moved / length);
    if (moved > REACH || (moved < -REACH && !respawned)) return;
    this.s = s;
    this.distance += moved;
  }

  lap(laps: number): number {
    return Math.min(laps, Math.max(1, Math.floor(this.distance / this.route.length) + 1));
  }

  finished(laps: number): boolean {
    const { length, closed } = this.route;
    // An open route may stop a metre short of its own end.
    return this.distance >= (closed ? length * laps : length - 1);
  }
}

export interface Standing { id: number; distance: number; time: number | null }

/** Those home, by time; then the rest, by how far they are. */
export const order = (riders: readonly Standing[]): Standing[] => [...riders].sort((a, b) =>
  a.time !== null && b.time !== null ? a.time - b.time
    : a.time !== null ? -1 : b.time !== null ? 1 : b.distance - a.distance || a.id - b.id);

/** When each rider first got how far, to turn a gap in metres into seconds. */
export class History {
  private points: [distance: number, time: number][] = [];

  add(distance: number, time: number): void {
    let last = this.points[this.points.length - 1];
    // Put back after a fall: the way from there is ridden again, and it is this time round that
    // says who is ahead of whom. Smaller steps back are only rolling backwards.
    if (last && distance < last[0] - 3) {
      while (this.points.length && this.points[this.points.length - 1]![0] >= distance) this.points.pop();
      last = this.points[this.points.length - 1];
    }
    if (last && (distance <= last[0] || time - last[1] < 0.05)) return;
    this.points.push([distance, time]);
    if (this.points.length > 12000) this.points.shift();
  }

  /** Seconds into the race when this rider was at `distance`, or null. */
  timeAt(distance: number): number | null {
    const p = this.points;
    if (p.length === 0 || distance < p[0]![0] || distance > p[p.length - 1]![0]) return null;
    let low = 0, high = p.length - 1;
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (p[mid]![0] <= distance) low = mid;
      else high = mid;
    }
    const [d0, t0] = p[low]!, [d1, t1] = p[high]!;
    return d1 > d0 ? t0 + ((t1 - t0) * (distance - d0)) / (d1 - d0) : t0;
  }
}
