/** What can be chosen about a bike's looks: a few shapes, which are built, and finishes, which only paint. Nothing here reaches the ride. */
export type BarShape = 'stock' | 'low' | 'high' | 'wide' | 'fat';
export type GuardShape = 'stock' | 'none' | 'full';
export type Tread = 'knobs' | 'paddle' | 'blocks';
export type Wall = 'plain' | 'letters' | 'line' | 'gum' | 'checks';
export type SeatDesign = 'plain' | 'panel' | 'stripe' | 'pleats' | 'checks' | 'tiger' | 'stitched';
export type StickerDesign = 'slashes' | 'none' | 'bolts' | 'retro' | 'flames' | 'shark' | 'pixels';

/** Colors as 0xRRGGBB. */
export interface Style {
  bars: BarShape;
  bar: number;
  grip: number;
  gripRib: number;
  tread: Tread;
  wall: Wall;
  wallColor: number;
  rim: number;
  hub: number;
  spokes: number;
  seat: SeatDesign;
  seatColor: number;
  seatMark: number;
  stickers: StickerDesign;
  guards: GuardShape;
  /** The plastics' own if not given. */
  guard?: number;
  chain: number;
  pipe: number;
  /** The silencer. */
  can: number;
}

export const STOCK: Style = {
  bars: 'stock', bar: 0x101113, grip: 0x18191b, gripRib: 0x141414,
  tread: 'knobs', wall: 'plain', wallColor: 0x141414,
  rim: 0x101113, hub: 0xc9983a, spokes: 0xd3d7db,
  seat: 'plain', seatColor: 0x1b1c1f, seatMark: 0xffffff, stickers: 'slashes',
  guards: 'stock', chain: 0x5b5f64, pipe: 0xa39a8c, can: 0xb9bec4,
};

/** How far the left grip sits from where a stock bar has it, m, in the space of the steering; the right one mirrors it. */
export const GRIP_AT: Readonly<Record<BarShape, readonly [out: number, up: number, ahead: number]>> = {
  stock: [0, 0, 0], low: [0, -0.026, 0.004], high: [-0.005, 0.045, -0.012], wide: [0.032, 0.014, -0.004], fat: [0.012, 0.01, 0],
};
