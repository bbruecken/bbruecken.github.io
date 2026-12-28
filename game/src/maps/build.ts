/**
 * Shapes the ground of a track: natural terrain, with a bed cut into it along a
 * centre line and jumps, berms and ruts laid on the bed. Whatever depends only on
 * the distance along the track is worked out once, into tables.
 */
import type { Ground, Surface } from '../contracts/bike.ts';
import type { MapDef, Prop, Route, TrackPoint } from '../contracts/map.ts';
import { groundFromHeight } from '../sim/ground.ts';
import { clamp, smoothstep } from '../sim/math.ts';
import { hit, nearest, type Line, type Piece } from './line.ts';
import { GATE_LEG } from './solids.ts';

export type Region = MapDef['region'];
type Height = (x: number, z: number) => number;

// ---- Shapes along the track -------------------------------------------------

/** Height added to the bed, `u` metres after the shape's start. Zero from `length` on. */
export interface Shape { length: number; height(u: number): number }

/** Steepening to a lip, flat, then steepest at the top and easing to the ground: the test track's mound. */
export function mound(height: number, up: number, top: number, down: number): Shape {
  return {
    length: up + top + down,
    height(u) {
      if (u < up) return height * (u / up) * (u / up);
      if (u <= up + top) return height;
      const left = Math.max(0, up + top + down - u) / down;
      return height * left * left;
    },
  };
}

/**
 * A jump that catches many speeds: a climb steepening to the lip, a deck to come up
 * short on, then a landing of one steady `slope` that eases out over `out` metres. It
 * may end `dip` below the ground, which comes back up gently over `back` metres.
 */
export function leap(
  { height, up, deck, slope, out, dip = 0, back = 0 }:
  { height: number; up: number; deck: number; slope: number; out: number; dip?: number; back?: number },
): Shape {
  const bend = 3;
  const steady = Math.max(0, (height + dip) / slope - bend / 2 - out / 2);
  // What is left if the drop is too small for all of `out`.
  const ease = Math.min(out, 2 * ((height + dip) / slope - bend / 2));
  const fall = (t: number) => {
    const a = Math.min(t, bend);
    const c = clamp(t - bend, 0, steady);
    const e = clamp(t - bend - steady, 0, ease);
    return slope * ((a * a) / (2 * bend) + c + e - (e * e) / (2 * ease));
  };
  const end = up + deck + bend + steady + ease;
  return {
    length: end + back,
    height: (u) => (u < up ? height * (u / up) * (u / up)
      : u < up + deck ? height
        : u < end ? height - fall(u - up - deck)
          : dip === 0 || back === 0 ? 0 : -dip * (1 - smoothstep(0, back, u - end))),
  };
}

/** Rounded lumps, each `spacing` long. */
export function lumpsInARow(count: number, spacing: number, height: number): Shape {
  return {
    length: count * spacing,
    height: (u) => 0.5 * height * (1 - Math.cos((2 * Math.PI * u) / spacing)),
  };
}

/** Several shapes, each from its own place; the highest counts, so a landing can start in a take-off's back. */
export function together(...parts: readonly (readonly [at: number, shape: Shape])[]): Shape {
  return {
    length: Math.max(...parts.map(([at, p]) => at + p.length)),
    height: (u) => parts.reduce((h, [at, p]) => (u > at && u < at + p.length ? Math.max(h, p.height(u - at)) : h), 0),
  };
}

/** Straight-line heights between points, with every corner eased over `ease` metres each way. */
export function profile(points: readonly (readonly [u: number, h: number])[], ease = 1.5): Shape {
  const raw = (u: number) => {
    let before = points[0]!;
    if (u <= before[0]) return before[1];
    for (const p of points) {
      if (u < p[0]) return before[1] + ((p[1] - before[1]) * (u - before[0])) / (p[0] - before[0]);
      before = p;
    }
    return before[1];
  };
  return {
    length: points.at(-1)![0] + ease,
    height(u) {
      let sum = 0;
      for (let i = -4; i <= 4; i++) sum += raw(u + (i * ease) / 4) * (5 - Math.abs(i));
      return sum / 25;
    },
  };
}

// ---- What a track is made of ------------------------------------------------

export interface Berm {
  /** Along the track, m. The bank grows and fades over `ease` outside this. */
  from: number;
  to: number;
  /** 1 = on the rider's left. */
  side: -1 | 1;
  /** Steepness: the bank is about half this high where the lane ends. */
  height: number;
  ease?: number;
}

/** A value over part of the track, growing and fading over `ease` metres outside it. */
export interface Stretch { from: number; to: number; amount: number; ease?: number }

/** A shape standing by itself, away from the track: it starts at a point and runs along `heading`. */
export interface Loose extends TrackPoint { shape: Shape; halfWidth: number; /** Width of its sloping sides, m. */ sides: number }

/** A shape on part of the lane only, `from` and `to` metres to the left of its middle: a jump with a way round it. */
export interface PartLane { at: number; shape: Shape; from: number; to: number; ease: number }

export interface TrackPlan {
  line: Line;
  region: Region;
  /** How far past the region the terrain goes on, m, where its edge is a slope. */
  margin?: number;
  natural: Height;
  /** Lane from centre to edge, m, and where it differs. */
  halfWidth: number;
  wider?: readonly Stretch[];
  /** Metres over which the bed blends into the terrain. */
  blend: number;
  /** Length of terrain averaged into the bed's own height, m. */
  smoothing: number;
  shapes: readonly { at: number; shape: Shape }[];
  partly?: readonly PartLane[];
  berms: readonly Berm[];
  /** Metres higher per metre to the left. */
  camber?: readonly Stretch[];
  /** Depth of the grooves, m. */
  ruts?: readonly Stretch[];
  surface: Surface;
  surfaces: readonly { from: number; to: number; surface: Surface }[];
  offTrack: Surface;
  /** What the ground off the track is, where that varies. */
  wild?: (x: number, z: number) => Surface;
  /** The highest one counts where they overlap. */
  loose?: readonly Loose[];
  checkpoints: readonly number[];
}

export interface BuiltTrack {
  ground: Ground;
  route: Route;
  /** Height of the bare terrain. */
  natural: Height;
  /** A point `off` metres to the left of the centre line. */
  beside(s: number, off: number): TrackPoint;
  /** Metres from the edge of the worked ground: negative on the track, its berms and shoulders. */
  clearOf(x: number, z: number): number;
}

/** Something to ride over: where it starts, where wheels leave the ground, and where they should meet it again. */
export interface Feature { kind: 'gap' | 'table' | 'whoops'; from: number; lip: number; land: number }

export interface BuiltMap { map: MapDef; features: readonly Feature[] }

const CELL = 4;
/** Spacing of the tables along the track, m. */
const STEP = 0.125;
/** Terrain is stored this far apart, m. */
const NET = 4;
/** Loose shapes are looked up by squares this wide, m. */
const SQUARE = 16;
/** Grooves, from one to the next, m. */
const GROOVE = 1.15;

const CREST = 0.7;
const END = 1.15;
/** Ever steeper up to the crest, then rounded off until level: the test track's berm. */
function bank(u: number): number {
  if (u <= 0) return 0;
  if (u < CREST) return u * u;
  const past = (u < END ? u : END) - CREST;
  return CREST * CREST + 2 * CREST * past - (CREST / (END - CREST)) * past * past;
}
/** The bank reaches its crest where the lane ends. */
const bankWidth = (half: number) => half / CREST;

/** The terrain on a net, smoothed between its knots by a cubic B-spline: cheap, and with no edges. */
function spread(height: Height, inner: Region, margin: number): Height {
  const region = { x0: inner.x0 - margin, x1: inner.x1 + margin, z0: inner.z0 - margin, z1: inner.z1 + margin };
  const nx = Math.ceil((region.x1 - region.x0) / NET) + 4;
  const nz = Math.ceil((region.z1 - region.z0) / NET) + 4;
  const net = new Float64Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) net[j * nx + i] = height(region.x0 + (i - 1) * NET, region.z0 + (j - 1) * NET);
  return (x, z) => {
    const gx = clamp((x - region.x0) / NET, 0, nx - 3.001);
    const gz = clamp((z - region.z0) / NET, 0, nz - 3.001);
    const i = Math.floor(gx);
    const j = Math.floor(gz);
    const u = gx - i;
    const w = gz - j;
    const v = 1 - u;
    const a0 = v * v * v;
    const a1 = 3 * u * u * u - 6 * u * u + 4;
    const a3 = u * u * u;
    const a2 = 6 - a0 - a1 - a3;
    const row = (k: number) => a0 * net[k]! + a1 * net[k + 1]! + a2 * net[k + 2]! + a3 * net[k + 3]!;
    const y = 1 - w;
    const b0 = y * y * y;
    const b1 = 3 * w * w * w - 6 * w * w + 4;
    const b3 = w * w * w;
    const at = j * nx + i;
    return (b0 * row(at) + b1 * row(at + nx) + (6 - b0 - b1 - b3) * row(at + 2 * nx) + b3 * row(at + 3 * nx)) / 36;
  };
}

function withLoose(bare: Height, loose: readonly Loose[], region: Region): Height {
  const all = loose.map((l) => {
    const dx = Math.sin(l.heading);
    const dz = Math.cos(l.heading);
    // The heights along it are looked up, like those of the track.
    const n = Math.ceil(l.shape.length / STEP) + 2;
    const heights = Float64Array.from({ length: n }, (_, i) => l.shape.height(i * STEP));
    return { ...l, dx, dz, heights, reach: Math.hypot(l.shape.length, l.halfWidth + l.sides) };
  });
  const cols = Math.ceil((region.x1 - region.x0) / SQUARE);
  const rows = Math.ceil((region.z1 - region.z0) / SQUARE);
  const near = Array.from({ length: cols * rows }, (_, k) => {
    const x = region.x0 + ((k % cols) + 0.5) * SQUARE;
    const z = region.z0 + (Math.floor(k / cols) + 0.5) * SQUARE;
    return all.filter((l) => Math.hypot(x - l.x, z - l.z) < l.reach + SQUARE);
  });
  return (x, z) => {
    const h = bare(x, z);
    const i = Math.floor((x - region.x0) / SQUARE);
    const j = Math.floor((z - region.z0) / SQUARE);
    if (i < 0 || j < 0 || i >= cols || j >= rows) return h;
    let most = 0;
    for (const l of near[j * cols + i]!) {
      const u = ((x - l.x) * l.dx + (z - l.z) * l.dz) / STEP;
      if (u <= 0 || u >= l.heights.length - 1) continue;
      const v = Math.abs((x - l.x) * l.dz - (z - l.z) * l.dx);
      if (v >= l.halfWidth + l.sides) continue;
      const k = Math.floor(u);
      const along = l.heights[k]! + (l.heights[k + 1]! - l.heights[k]!) * (u - k);
      most = Math.max(most, along * (1 - smoothstep(l.halfWidth, l.halfWidth + l.sides, v)));
    }
    return h + most;
  };
}

export function buildTrack(plan: TrackPlan): BuiltTrack {
  const { line, region } = plan;
  const { pieces, length, closed, from: begin, to: finish } = line;
  const long = finish - begin;
  const bare = spread(plan.natural, region, plan.margin ?? 0);
  const natural = plan.loose ? withLoose(bare, plan.loose, region) : bare;
  const n = Math.round(long / STEP);
  const step = long / n;
  /** Index into the tables: on round the loop, or no further than the ends. */
  const round = closed ? (i: number) => ((i % n) + n) % n : (i: number) => (i < 0 ? 0 : i >= n ? n - 1 : i);

  /** Distance from a stretch along the track: 0 on it. */
  const outside = (s: number, from: number, to: number) => {
    const middle = (from + to) / 2;
    const d = closed ? s - middle - length * Math.round((s - middle) / length) : s - middle;
    return Math.max(0, Math.abs(d) - (to - from) / 2);
  };
  const table = (value: (s: number) => number) => Float64Array.from({ length: n }, (_, i) => value(begin + i * step));
  const total = (list: readonly Stretch[] = [], ease = 8) => table((s) =>
    list.reduce((sum, p) => sum + p.amount * (1 - smoothstep(0, p.ease ?? ease, outside(s, p.from, p.to))), 0));
  /** Running average over `metres`, twice. */
  const smooth = (values: Float64Array, metres: number): Float64Array => {
    const reach = Math.round(metres / 2 / step);
    let from = values;
    for (let pass = 0; pass < 2; pass++) {
      const out = new Float64Array(n);
      let sum = 0;
      for (let i = -reach; i <= reach; i++) sum += from[round(i)]!;
      for (let i = 0; i < n; i++) {
        out[i] = sum / (2 * reach + 1);
        sum += from[round(i + reach + 1)]! - from[round(i - reach)]!;
      }
      from = out;
    }
    return from;
  };

  // ---- Which pieces of the track can be nearest to each square of the map ----
  const cols = Math.ceil((region.x1 - region.x0) / CELL);
  const rows = Math.ceil((region.z1 - region.z0) / CELL);
  const FAR = 34;
  const HALF_CELL = (CELL * Math.SQRT2) / 2;
  const pad = FAR + 2 * HALF_CELL + 0.01;
  const none: Piece[] = [];
  const cand: Piece[][] = Array.from({ length: cols * rows }, () => none);
  for (const p of pieces) {
    let x0 = p.x, x1 = p.x, z0 = p.z, z1 = p.z;
    const grow = (px: number, pz: number) => {
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (pz < z0) z0 = pz;
      if (pz > z1) z1 = pz;
    };
    if (p.turn === 0) {
      grow(p.x + p.length * p.dx, p.z + p.length * p.dz);
    } else {
      const h0 = p.heading, h1 = h0 + (p.turn * p.length) / p.radius;
      const at = (h: number) => grow(p.cx - p.turn * p.radius * Math.cos(h), p.cz + p.turn * p.radius * Math.sin(h));
      at(h1);
      const q = Math.PI / 2, lo = Math.min(h0, h1), hi = Math.max(h0, h1);
      for (let k = Math.ceil(lo / q); k <= Math.floor(hi / q); k++) at(k * q);
    }
    const i0 = Math.max(0, Math.floor((x0 - pad - region.x0) / CELL));
    const i1 = Math.min(cols - 1, Math.floor((x1 + pad - region.x0) / CELL));
    const j0 = Math.max(0, Math.floor((z0 - pad - region.z0) / CELL));
    const j1 = Math.min(rows - 1, Math.floor((z1 + pad - region.z0) / CELL));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const c = j * cols + i;
        if (cand[c] === none) cand[c] = [p];
        else cand[c]!.push(p);
      }
  }
  const near: Piece[][] = Array.from({ length: cols * rows }, () => none);
  const dists = new Float64Array(pieces.length);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const c = j * cols + i, list = cand[c]!;
      if (list === none) { near[c] = none; continue; }
      const x = region.x0 + (i + 0.5) * CELL;
      const z = region.z0 + (j + 0.5) * CELL;
      let least = Infinity;
      for (let k = 0; k < list.length; k++) {
        nearest(list[k]!, x, z);
        dists[k] = hit.distance;
        if (hit.distance < least) least = hit.distance;
      }
      if (least > FAR) { near[c] = none; continue; }
      const keep: Piece[] = [];
      for (let k = 0; k < list.length; k++) if (dists[k]! <= least + 2 * HALF_CELL + 1e-6) keep.push(list[k]!);
      near[c] = keep;
    }
  /** Leaves the nearest point of the track in `s`, `off` and `dist`; false when it is far away. */
  let s = 0;
  let off = 0;
  let dist = 0;
  const find = (x: number, z: number): boolean => {
    const i = Math.floor((x - region.x0) / CELL);
    const j = Math.floor((z - region.z0) / CELL);
    if (i < 0 || j < 0 || i >= cols || j >= rows) return false;
    const list = near[j * cols + i]!;
    let best = FAR;
    for (let k = 0; k < list.length; k++) {
      nearest(list[k]!, x, z);
      if (hit.distance < best) {
        best = hit.distance;
        s = hit.s;
        off = hit.off;
      }
    }
    dist = best;
    return best < FAR;
  };

  // ---- Tables along the track -------------------------------------------------
  const half = total(plan.wider, 25).map((extra) => plan.halfWidth + extra);
  const centre = table((at) => {
    const p = line.at(at);
    return natural(p.x, p.z);
  });
  const rise = smooth(centre, plan.smoothing);
  for (const { at, shape } of plan.shapes)
    for (let i = Math.ceil((at - begin) / step); begin + i * step < at + shape.length; i++) rise[round(i)]! += shape.height(begin + i * step - at);
  const partly = (plan.partly ?? []).map((p) => ({ ...p, heights: Float64Array.from({ length: Math.ceil(p.shape.length / STEP) + 2 }, (_, i) => p.shape.height(i * STEP)) }));
  /** What the shapes on part of the lane add. */
  const added = (at: number, across: number): number => {
    let sum = 0;
    for (const { at: from, shape, from: a, to: b, ease, heights } of partly) {
      if (at <= from || at >= from + shape.length || across < a - ease || across > b + ease) continue;
      const u = (at - from) / STEP, k = Math.floor(u);
      sum += (heights[k]! + (heights[k + 1]! - heights[k]!) * (u - k)) * smoothstep(a - ease, a, across) * (1 - smoothstep(b, b + ease, across));
    }
    return sum;
  };
  /** 1 where the track is laid, 0 at the ends of an open one, where it has become the bare terrain. */
  const laid = (at: number) => (closed ? 1 : smoothstep(begin, begin + 14, at) * (1 - smoothstep(finish - 20, finish, at)));
  const camber = total(plan.camber, 12);
  const rut = total(plan.ruts);
  const berms = ([1, -1] as const).map((side) => total(plan.berms.filter((b) => b.side === side)
    .map((b) => ({ from: b.from, to: b.to, amount: b.height, ease: b.ease ?? 10 }))));

  /**
   * The worked ground must end before another part of the track is nearer, or
   * there would be a step: how far that is on each side.
   */
  const sides = ([1, -1] as const).map((side, k) => {
    const free = new Float64Array(n);
    const every = Math.round(1 / step);
    for (let i = 0; i < n; i += every) {
      const at = begin + i * step;
      const p = line.at(at);
      let d = 2;
      for (; d < 30; d += 0.5) {
        const x = p.x + side * d * Math.cos(p.heading);
        const z = p.z - side * d * Math.sin(p.heading);
        if (!find(x, z) || outside(s, at, at) > 0.5) break;
      }
      for (let m = i; m < Math.min(n, i + every); m++) free[m] = d - 0.5;
    }
    const least = free.map((_, i) => {
      let low = Infinity;
      for (let m = -40; m <= 40; m += 4) low = Math.min(low, free[round(i + m)]!);
      return low;
    });
    const wanted = half.map((h, i) => h + 0.8 + (bankWidth(h) * END - h) * Math.min(1, berms[k]![i]!));
    const end = smooth(wanted.map((w, i) => Math.min(w + plan.blend, least[i]!)), 4);
    const edge = smooth(wanted.map((w, i) => Math.min(w, end[i]! * 0.66)), 4);
    return { edge, end };
  });
  const [left, right] = sides as [typeof sides[0], typeof sides[0]];

  const kinds: Surface[] = Array.from({ length: n }, (_, i) =>
    plan.surfaces.findLast((p) => outside(begin + i * step, p.from, p.to) === 0)?.surface ?? plan.surface);

  // ---- The ground -------------------------------------------------------------
  const height: Height = (x, z) => {
    if (!find(x, z)) return natural(x, z);
    const at = (s - begin) / step;
    const whole = Math.floor(at);
    const u = at - whole;
    const i = whole >= n ? round(whole) : whole;
    const next = round(i + 1);
    const mix = (t: Float64Array) => t[i]! + (t[next]! - t[i]!) * u;
    const side = off >= 0 ? left : right;
    const away = off >= 0 ? off : -off;
    const end = mix(side.end);
    if (away >= end) return natural(x, z);

    const a = rise[round(i - 1)]!;
    const b = rise[i]!;
    const c = rise[next]!;
    const d = rise[round(next + 1)]!;
    let bed = b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
    bed += mix(camber) * off;
    if (partly.length > 0) bed += added(s, off);
    const berm = mix(berms[off >= 0 ? 0 : 1]!);
    const lane = mix(half);
    if (berm > 0) bed += berm * bank(away / bankWidth(lane));
    const depth = mix(rut);
    if (depth > 0 && away < lane) {
      // The grooves drift from side to side, and flatten out towards the edge.
      const across = away / lane;
      const drift = 0.35 * Math.sin(s * 0.11);
      bed -= depth * (1 - across * across) * 0.5 * (1 - Math.cos((2 * Math.PI * (off + drift)) / GROOVE));
    }
    const here = laid(s);
    if (here < 1) {
      const bare = natural(x, z);
      bed = bare + (bed - bare) * here;
    }
    const edge = mix(side.edge);
    if (away <= edge) return bed;
    return bed + (natural(x, z) - bed) * smoothstep(edge, end, away);
  };
  const wild = plan.wild ?? (() => plan.offTrack);
  const surface = (x: number, z: number): Surface => {
    if (!find(x, z) || (!closed && (s <= begin || s >= finish))) return wild(x, z);
    const i = Math.min(n - 1, Math.floor((s - begin) / step));
    return Math.abs(off) < (off >= 0 ? left : right).edge[i]! ? kinds[i]! : wild(x, z);
  };

  // ---- The route ----------------------------------------------------------------
  const halfWidth = (distance: number) => half[round(Math.floor((distance - begin) / step))]!;
  const locate = (x: number, z: number, last?: number) => {
    if (last === undefined && find(x, z)) return { s: closed && s >= length ? s - length : s, off: dist };
    let best = Infinity;
    let here = Infinity;
    const out = { s: 0, off: 0 };
    const close = { s: 0, off: 0 };
    for (const p of pieces) {
      nearest(p, x, z);
      if (hit.distance < best) {
        best = hit.distance;
        out.s = hit.s;
        out.off = hit.distance;
      }
      if (last !== undefined && hit.distance < here && outside(hit.s, last, last) < 40) {
        here = hit.distance;
        close.s = hit.s;
        close.off = hit.distance;
      }
    }
    const found = here < halfWidth(close.s) + 6 ? close : out;
    if (closed && found.s >= length) found.s -= length;
    return found;
  };
  const beside = (distance: number, away: number): TrackPoint => {
    const p = line.at(distance);
    return { x: p.x + away * Math.cos(p.heading), z: p.z - away * Math.sin(p.heading), heading: wrapHeading(p.heading) };
  };
  return {
    ground: groundFromHeight(height, surface),
    natural,
    route: {
      length, closed, halfWidth, locate, checkpoints: plan.checkpoints,
      at: (distance) => beside(distance, 0),
    },
    beside,
    clearOf(x, z) {
      if (!find(x, z)) return FAR;
      const i = Math.min(n - 1, Math.floor((s - begin) / step));
      return Math.abs(off) - (off >= 0 ? left : right).edge[i]!;
    },
  };
}

const wrapHeading = (h: number) => h - 2 * Math.PI * Math.round(h / (2 * Math.PI));

// ---- Things beside the track --------------------------------------------------

/** Half the width of what stands across the track, m. */
const BOARDS: Partial<Record<Prop['kind'], number>> = { sign: 1.4, arrow: 1.1 };

type Extra = Partial<Pick<Prop, 'text' | 'scale' | 'variant'>> & { turn?: number };

/** Places props by their distance along the track. */
export class Dresser {
  readonly props: Prop[] = [];

  constructor(private track: BuiltTrack) {}

  /** `past` metres outside the worked ground on the left (`side` 1) or right: for boards, their nearer end. */
  beside(kind: Prop['kind'], s: number, side: -1 | 1, clear: number, { turn = 0, ...extra }: Extra = {}): void {
    const past = clear + (BOARDS[kind] ?? 0);
    let off = 0;
    let p = this.track.beside(s, 0);
    // Outwards until clear, since berms and shoulders vary in width.
    do {
      off += 0.25;
      p = this.track.beside(s, side * off);
    } while (off < 30 && this.track.clearOf(p.x, p.z) < past);
    if (off >= 30) return;
    this.props.push({ kind, x: p.x, z: p.z, heading: p.heading + turn, ...extra });
  }

  /** A gate over the track, with straw in front of each leg. */
  gate(s: number, text: string): void {
    this.over('gate', s, 0, { text });
    const off = this.track.route.halfWidth(s) + GATE_LEG;
    for (const side of [1, -1]) this.over('bale', s - 0.9, side * off, { turn: Math.PI / 2, variant: 2 });
  }

  /** `off` metres to the left of the centre line, whatever is there. */
  over(kind: Prop['kind'], s: number, off: number, { turn = 0, ...extra }: Extra = {}): void {
    const p = this.track.beside(s, off);
    this.props.push({ kind, x: p.x, z: p.z, heading: p.heading + turn, ...extra });
  }

  /** A row along the track, `gap` metres apart. */
  row(kind: Prop['kind'], from: number, to: number, gap: number, side: -1 | 1, past: number, extra?: Extra): void {
    for (let s = from; s <= to; s += gap) this.beside(kind, s, side, past, extra);
  }
}
