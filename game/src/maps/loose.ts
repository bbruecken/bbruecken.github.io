/**
 * Things put out only to be ridden into: crates, pallets, bins and barrels beside the
 * track, saplings, and low boughs on the trees. Always clear of the lane, of every spot
 * a bike is put, and of whatever is ridden on, so no line or jump is any different.
 */
import type { MapDef, Prop, Theme } from '../contracts/map.ts';
import type { Solids } from '../contracts/bike.ts';
import { distanceTo } from '../sim/obstacles.ts';
import { random } from './noise.ts';
import { BOUGH } from './solids.ts';

type Out = readonly [kind: Prop['kind'], variant: number, share: number];
/** What lies about where. One look for each kind on a map, so each is one draw. */
const OUT: Record<Theme, readonly Out[]> = {
  training: [['crate', 0, 3], ['barrel', 2, 2], ['pallet', 0, 1], ['carton', 0, 1]],
  forest: [['crate', 1, 3], ['pallet', 1, 2], ['barrel', 0, 2]],
  coast: [['crate', 1, 3], ['pallet', 1, 1], ['barrel', 1, 2]],
  stadium: [['carton', 0, 3], ['bin', 1, 2], ['crate', 2, 2], ['barrel', 2, 1]],
  desert: [['barrel', 2, 3], ['crate', 0, 2], ['pallet', 2, 2]],
  alpine: [['crate', 1, 3], ['pallet', 1, 2], ['barrel', 1, 1]],
  farm: [['crate', 1, 3], ['pallet', 1, 2], ['barrel', 1, 1]],
  city: [['bin', 0, 3], ['carton', 2, 3], ['pot', 0, 3], ['crate', 2, 1], ['pallet', 0, 1]],
  island: [['crate', 1, 3], ['barrel', 1, 2], ['pallet', 1, 2]],
  volcano: [['barrel', 2, 3], ['crate', 0, 2], ['pallet', 2, 1]],
  jungle: [['crate', 1, 3], ['barrel', 0, 2], ['pallet', 1, 2]],
  mine: [['barrel', 2, 3], ['crate', 0, 3], ['pallet', 2, 2]],
  funpark: [['bin', 1, 3], ['carton', 0, 3], ['crate', 2, 2], ['pot', 0, 2]],
  missouri: [['crate', 1, 3], ['pallet', 1, 2], ['barrel', 0, 2]],
  ridge: [['barrel', 0, 2], ['crate', 0, 2], ['pallet', 1, 2]],
};
/** Metres of track for each heap, and how far from the edge of the lane they stand. */
const EVERY = 34;
const FROM = 2.6, TO = 7;
/** Trees further than this from the lane are not worth a bough. */
const BOUGHS = 24;

export function furnish(map: MapDef, solids: Solids): Prop[] {
  const { route, ground, region, theme, props } = map;
  const pick = random(map.id.length * 77 + 5);
  const out: Prop[] = [];
  const kept = [...route.checkpoints, ...map.spots.map((s) => s.s)].map((s) => route.at(s))
    .concat(map.grid, map.spots.flatMap((s) => (s.at ? [s.at] : [])));
  const clear = (x: number, z: number, room: number) => {
    if (x < region.x0 + 3 || x > region.x1 - 3 || z < region.z0 + 3 || z > region.z1 - 3) return false;
    if (ground.normal(x, z).y < 0.94) return false;
    // Nothing hides in the corn, or sits under water.
    if (map.farm?.crop(x, z)) return false;
    if (map.waters?.some((w) => x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1 && ground.height(x, z) < w.level + 0.15)) return false;
    if (kept.some((p) => Math.hypot(p.x - x, p.z - z) < 6)) return false;
    const { s, off } = route.locate(x, z);
    if (off < route.halfWidth(s) + FROM - 0.4) return false;
    for (const o of solids.all) {
      if (Math.abs(o.x - x) > 40 || Math.abs(o.z - z) > 40) continue;
      // Ramps and ledges want a free way on and off.
      if (distanceTo({ ...o, bottom: -99, top: 999 }, x, 0, z) < (o.deck && o.kind !== 'building' ? 5 : room)) return false;
    }
    return out.every((p) => Math.hypot(p.x - x, p.z - z) > 0.95);
  };
  const some = OUT[theme], all = some.reduce((sum, o) => sum + o[2], 0);
  const one = (): Out => {
    let n = pick() * all;
    return some.find((o) => (n -= o[2]) < 0) ?? some[0]!;
  };
  const heap = (x: number, z: number, room: number) => {
    const count = 2 + Math.floor(pick() * 4), [kind, variant] = one();
    for (let i = 0; i < count; i++) {
      const px = x + (pick() - 0.5) * 3.4, pz = z + (pick() - 0.5) * 3.4, turn = pick() * 6;
      const [k, v] = pick() < 0.65 ? [kind, variant] : one();
      if (clear(px, pz, room)) out.push({ kind: k, x: px, z: pz, heading: turn, variant: v });
    }
  };
  for (let s = 12; s < route.length; s += EVERY * (0.7 + 0.6 * pick())) {
    const p = route.at(s), side = pick() < 0.5 ? -1 : 1, off = side * (route.halfWidth(s) + FROM + 0.6 + pick() * (TO - FROM));
    heap(p.x + off * Math.cos(p.heading), p.z - off * Math.sin(p.heading), 0.9);
  }
  // Along the walls of a town, where bins and boxes stand.
  if (theme === 'city')
    for (const b of props) {
      if (b.kind !== 'building' || !b.size) continue;
      for (let i = 0; i < 3; i++) {
        const long = pick() < 0.5, side = pick() < 0.5 ? -1 : 1, along = (pick() - 0.5) * 0.8;
        const u = long ? side * (b.size.wide / 2 + 1.1) : along * b.size.wide, w = long ? along * b.size.long : side * (b.size.long / 2 + 1.1);
        heap(b.x + u * Math.cos(b.heading) + w * Math.sin(b.heading), b.z - u * Math.sin(b.heading) + w * Math.cos(b.heading), 0.45);
      }
    }
  // Street signs along the kerbs.
  if (map.kerb)
    for (let s = 20, n = 0; s < route.length; s += 24) {
      const p = route.at(s);
      for (const side of [-1, 1])
        for (let off = route.halfWidth(s) + FROM; off < 16; off += 0.3) {
          const x = p.x + side * off * Math.cos(p.heading), z = p.z - side * off * Math.sin(p.heading), kerb = map.kerb(x, z);
          if (kerb > -0.4 || kerb < -1) continue;
          // Facing whoever rides along.
          if (clear(x, z, 0.9)) out.push({ kind: 'roadsign', x, z, heading: p.heading, variant: n++ % 3 });
          break;
        }
    }
  // Young trees in the grass, that go over.
  if (theme === 'forest' || theme === 'alpine' || theme === 'training' || theme === 'coast' || theme === 'jungle' || theme === 'mine')
    for (let s = 5; s < route.length; s += 26 * (0.6 + 0.8 * pick())) {
      const p = route.at(s), side = pick() < 0.5 ? -1 : 1, off = side * (route.halfWidth(s) + 3 + 8 * pick());
      const x = p.x + off * Math.cos(p.heading), z = p.z - off * Math.sin(p.heading), variant = Math.floor(pick() * 5), size = 0.19 + 0.08 * pick(), heading = pick() * 6;
      // On a mountain only where grass grows.
      if (theme === 'alpine' && ground.surface(x, z) !== 'grass') continue;
      if (clear(x, z, 0.9)) out.push({ kind: 'tree', x, z, heading, variant: theme === 'alpine' || theme === 'mine' ? variant % 3 : variant, scale: size });
    }

  if (theme === 'desert')
    for (let s = 20; s < route.length; s += 30 * (0.6 + 0.8 * pick())) {
      const p = route.at(s), side = pick() < 0.5 ? -1 : 1, off = side * (route.halfWidth(s) + 3 + 8 * pick());
      const x = p.x + off * Math.cos(p.heading), z = p.z - off * Math.sin(p.heading), size = 0.32 + 0.3 * pick(), heading = pick() * 6;
      if (clear(x, z, 0.9)) out.push({ kind: 'tree', x, z, heading, variant: 0, scale: size });
    }

  // Boughs at the height of bars and chest, on the side the track is, short of it.
  if (theme !== 'desert' && theme !== 'ridge' && theme !== 'island' && theme !== 'volcano')
    for (const t of props) {
      if (t.kind !== 'tree' || (t.scale ?? 1) < 0.5) continue;
      const { s, off } = route.locate(t.x, t.z);
      if (off - route.halfWidth(s) > BOUGHS) continue;
      const p = route.at(s), turn = pick();
      const heading = Math.atan2(p.x - t.x, p.z - t.z) + (turn - 0.5) * 4.4, variant = Math.floor(pick() * BOUGH.heights.length);
      const x = t.x + BOUGH.reach * Math.sin(heading), z = t.z + BOUGH.reach * Math.cos(heading), tip = route.locate(x, z);
      if (tip.off < route.halfWidth(tip.s) + 1.2 || kept.some((k) => Math.hypot(k.x - x, k.z - z) < 4)) continue;
      out.push({ kind: 'bough', x: t.x, z: t.z, heading, variant });
    }
  return out;
}

/** Flags flanking each gate, added after everything else so existing thing numbers stay put. */
export function gateFlags(map: Pick<MapDef, 'props' | 'route'>): Prop[] {
  const out: Prop[] = [];
  for (const gate of map.props) {
    if (gate.kind !== 'gate') continue;
    const half = map.route.halfWidth(map.route.locate(gate.x, gate.z).s) + 2.1;
    const sin = Math.sin(gate.heading), cos = Math.cos(gate.heading);
    for (const side of [-1, 1])
      for (let i = 0; i < 3; i++) {
        const across = side * (half + 0.25 * i), along = -5 + i * 2.6;
        out.push({
          kind: 'flag', x: gate.x + across * cos + along * sin, z: gate.z - across * sin + along * cos,
          heading: gate.heading + 0.5 * side, scale: 1.15, variant: i + (side > 0 ? 1 : 0),
        });
      }
  }
  return out;
}
