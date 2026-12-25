/** The shop windows of a town: where each pane is, for whoever breaks one and whoever draws it. Glass never stops anything: the wall it is on does. */
import type { Solid } from '../contracts/bike.ts';

export const SHOPS = {
  /** Houses from this height have shops in their lowest floor, m, and that is so high. */
  from: 6, floor: 3.6,
  /** A wall is shared out in windows about this wide, m. */
  bay: 4.4,
  /** The glass in each: its share of the width, and from where to where up the floor. As drawn in `city-skins.ts`. */
  wide: 0.875, low: 0.164, high: 0.719,
};
export const baysOf = (long: number): number => Math.max(1, Math.round(long / SHOPS.bay));
/** The foot of a house is sunk so deep. */
const SUNK = 0.5;

/** The panes of a house, numbered from `s.glass`: flat boxes in its walls, whose heading is the way out. */
export function panesOf(s: Solid): Solid[] {
  if (s.glass === undefined) return [];
  const out: Solid[] = [], foot = s.bottom + SUNK, sin = Math.sin(s.heading), cos = Math.cos(s.heading);
  for (let side = 0; side < 4; side++) {
    const ends = side < 2, sign = side % 2 ? 1 : -1, long = 2 * (ends ? s.radius : s.half), n = baysOf(long);
    for (let i = 0; i < n; i++) {
      const along = ((i + 0.5) / n - 0.5) * long, u = ends ? along : sign * s.radius, w = ends ? sign * s.half : along;
      out.push({
        kind: 'glass', shape: 'box', x: s.x + u * cos + w * sin, z: s.z + w * cos - u * sin,
        heading: s.heading + (ends ? (sign > 0 ? 0 : Math.PI) : (sign * Math.PI) / 2),
        radius: (SHOPS.wide * long) / n / 2, half: 0.02,
        bottom: foot + SHOPS.low * SHOPS.floor, top: foot + SHOPS.high * SHOPS.floor, thing: s.glass + out.length,
      });
    }
  }
  return out;
}
