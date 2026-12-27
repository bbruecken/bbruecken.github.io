/** The centre line of a track: straights joined by arcs, never kinked; a loop, or from one place to another. */
import type { TrackPoint } from '../contracts/map.ts';

/** Where two straights would meet, and the radius of the bend that joins them, m. */
export type Corner = readonly [x: number, z: number, radius: number];

/** `turn` is 1 for a left-hand bend, -1 for a right, 0 for a straight. */
export interface Piece {
  s: number;
  length: number;
  turn: -1 | 0 | 1;
  heading: number;
  /** Where it starts. */
  x: number;
  z: number;
  /** Direction at the start. */
  dx: number;
  dz: number;
  radius: number;
  /** Centre of the bend. */
  cx: number;
  cz: number;
}

export interface Line {
  /** From the start line to the finish, or once round. */
  length: number;
  closed: boolean;
  /** What is laid out: 0 to `length`, or further each way where there is a run-in and a run-out. */
  from: number;
  to: number;
  pieces: readonly Piece[];
  at(s: number): TrackPoint;
  /** From the start of the straight after corner `i` to its end. */
  straight(i: number): { from: number; to: number };
  bend(i: number): { from: number; to: number; turn: -1 | 0 | 1; radius: number };
}

const TURN = 2 * Math.PI;
export const wrap = (a: number) => a - TURN * Math.round(a / TURN);

/**
 * The line starts `start` metres into the straight that leads to the first
 * corner, and passes the corners in order, back to where it began.
 */
export function closedLine(corners: readonly Corner[], start: number): Line {
  return layOut(corners, true, start, 0);
}

/**
 * From the first point to the last, whose radii do not count, round the corners between.
 * The start line is `before` metres on from the first, the finish `after` metres short of the last.
 */
export function openLine(points: readonly Corner[], before: number, after: number): Line {
  return layOut(points, false, before, after);
}

function layOut(corners: readonly Corner[], closed: boolean, start: number, after: number): Line {
  const n = corners.length;
  const at = (i: number) => corners[(i + n) % n]!;
  const heading = corners.map((c, i) => Math.atan2(at(i + 1)[0] - c[0], at(i + 1)[1] - c[1]));
  // How far before and after its corner each bend starts and ends.
  const bends = corners.map(([, , radius], i) => {
    if (!closed && (i === 0 || i === n - 1)) return { angle: 0, radius: 0, cut: 0 };
    const angle = wrap(heading[i]! - heading[(i + n - 1) % n]!);
    return { angle, radius, cut: radius * Math.tan(Math.abs(angle) / 2) };
  });
  const pieces: Piece[] = [];
  const bendAt: Piece[] = [];
  const straightAt: Piece[] = [];
  let s = closed ? 0 : -start;
  const add = (piece: Omit<Piece, 's' | 'dx' | 'dz'>) => {
    if (piece.length <= 0) throw new Error(`corners too close together near ${piece.x}, ${piece.z}`);
    const p = { ...piece, s, dx: Math.sin(piece.heading), dz: Math.cos(piece.heading) };
    pieces.push(p);
    s += p.length;
    return p;
  };
  const end = closed ? n : n - 1;
  for (let i = closed ? 0 : 1; i <= end; i++) {
    const from = at(i - 1);
    const to = at(i);
    const h = heading[(i + n - 1) % n]!;
    const whole = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const first = closed && i === 0 ? start : bends[(i + n - 1) % n]!.cut;
    const last = closed && i === n ? start : whole - bends[i % n]!.cut;
    const straight = add({
      length: last - first, turn: 0, heading: h, radius: 0, cx: 0, cz: 0,
      x: from[0] + first * Math.sin(h), z: from[1] + first * Math.cos(h),
    });
    if (i > 0) straightAt[(i + n - 1) % n] = straight;
    if (i === end) break;
    const { angle, radius } = bends[i]!;
    const turn = angle > 0 ? 1 : -1;
    const x = from[0] + last * Math.sin(h);
    const z = from[1] + last * Math.cos(h);
    bendAt[i] = add({
      length: Math.abs(angle) * radius, turn, heading: h, radius, x, z,
      cx: x + turn * radius * Math.cos(h), cz: z - turn * radius * Math.sin(h),
    });
  }
  const length = closed ? s : s - after;
  const span = (p: Piece) => ({ from: p.s, to: p.s + p.length });
  return {
    length, closed, pieces, from: pieces[0]!.s, to: s,
    straight: (i) => span(straightAt[i]!),
    bend: (i) => ({ ...span(bendAt[i]!), turn: bendAt[i]!.turn, radius: bendAt[i]!.radius }),
    at(distance) {
      const t = closed ? distance - length * Math.floor(distance / length) : distance;
      let p = pieces[pieces.length - 1]!;
      for (const q of pieces) if (t < q.s + q.length) { p = q; break; }
      const along = t - p.s;
      if (p.turn === 0) return { x: p.x + along * p.dx, z: p.z + along * p.dz, heading: p.heading };
      const h = p.heading + (p.turn * along) / p.radius;
      return { x: p.cx - p.turn * p.radius * Math.cos(h), z: p.cz + p.turn * p.radius * Math.sin(h), heading: h };
    },
  };
}

/** The last answer of `nearest`, kept here so that asking makes no garbage. */
export const hit = { s: 0, /** Metres to the left of the centre line. */ off: 0, distance: 0 };

/** Writes the nearest point of a piece to `hit`. */
export function nearest(p: Piece, x: number, z: number): void {
  if (p.turn === 0) {
    const rx = x - p.x;
    const rz = z - p.z;
    const along = rx * p.dx + rz * p.dz;
    const t = along < 0 ? 0 : along > p.length ? p.length : along;
    const side = rx * p.dz - rz * p.dx;
    hit.s = p.s + t;
    hit.off = side;
    hit.distance = t === along ? Math.abs(side) : Math.sqrt(side * side + (along - t) * (along - t));
    return;
  }
  const rx = x - p.cx;
  const rz = z - p.cz;
  const middle = p.length / 2 / p.radius;
  // Angle ridden round the bend, measured from its middle so that it never wraps on it.
  const turned = p.turn * wrap(Math.atan2(p.turn * rz, -p.turn * rx) - p.heading - p.turn * middle);
  const away = Math.sqrt(rx * rx + rz * rz);
  if (turned >= -middle && turned <= middle) {
    hit.s = p.s + (turned + middle) * p.radius;
    hit.off = p.turn * (p.radius - away);
    hit.distance = Math.abs(p.radius - away);
    return;
  }
  // Past an end, where the next piece is nearer.
  hit.s = turned < 0 ? p.s : p.s + p.length;
  hit.off = p.turn * (p.radius - away);
  const h = p.heading + (turned < 0 ? 0 : p.turn * 2 * middle);
  const ex = rx + p.turn * p.radius * Math.cos(h);
  const ez = rz - p.turn * p.radius * Math.sin(h);
  hit.distance = Math.sqrt(ex * ex + ez * ez);
}
