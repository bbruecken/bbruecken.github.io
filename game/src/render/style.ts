/** What can be chosen about a bike's looks: a few shapes, which are built, and finishes, which only paint. Nothing here reaches the ride. */
export type BarShape = 'stock' | 'low' | 'high' | 'wide' | 'fat';
export type GuardShape = 'stock' | 'none' | 'full';
export type Tread = 'knobs' | 'paddle' | 'blocks' | 'spikes';
export type Wall = 'plain' | 'letters' | 'line' | 'gum' | 'checks';
export type SeatDesign = 'plain' | 'panel' | 'stripe' | 'pleats' | 'checks' | 'tiger' | 'stitched' | 'camo' | 'splatter';
export type StickerDesign = 'slashes' | 'none' | 'bolts' | 'retro' | 'flames' | 'shark' | 'pixels' | 'topo' | 'camo' | 'checks' | 'shards';
export type FenderShape = 'stock' | 'sharp' | 'stubby' | 'retro';
export type PipeShape = 'stock' | 'shorty' | 'dual' | 'cone' | 'torque' | 'screamer';
export type RotorShape = 'stock' | 'big' | 'wave';
export type SpokeSet = 'stock' | 'race' | 'rally';
export type PackShape = 'stock' | 'sprint' | 'long';
export type HelmetShape = 'stock' | 'aero' | 'retro';
export type Digits = 'racing' | 'block' | 'outline' | 'stencil' | 'shadow';
/** In the order the shader counts them. */
export const CLOTHS = ['plain', 'flannel', 'camo', 'hoops'] as const;
export type Cloth = (typeof CLOTHS)[number];
/** What a gas bike does with fire and an electric one with light. */
export type Effect = 'none' | 'ember' | 'pop' | 'blue' | 'plasma';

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
  pipeShape: PipeShape;
  /** Dark end cap on the silencer. */
  pipeCap: boolean;
  fender: FenderShape;
  seatShape: 'stock' | 'step';
  frame: number;
  /** On the engine or motor; as they are made if not given. */
  cover?: number;
  /** Fork tubes and the body of the shock; black and gold if not given. */
  fork?: number;
  /** The front half of each rim, if it is not all one color. */
  rimTwo?: number;
  /** A chain that shimmers in all colors. */
  oil?: boolean;
  digits: Digits;
  plateWeave?: boolean;
  helmet: HelmetShape;
  /** The jersey's own and the trim's own if not given. */
  helmetColor?: number;
  helmetMark?: number;
  helmetFinish: 'gloss' | 'matte' | 'chrome';
  helmetPrint: 'plain' | 'checks' | 'stripe';
  lens: number;
  boots: number;
  gloves: number;
  /** Over the ones that come with the riding gear. */
  pants?: number;
  cloth: Cloth;
  clothInk: number;
  pantsCloth: Cloth;
  pantsInk: number;
  finish: 'plain' | 'wax' | 'dusty' | 'scarred';
  effect: Effect;
  rotors: RotorShape;
  reservoir: boolean;
  spokeSet: SpokeSet;
  damper: boolean;
  pack: PackShape;
  /** Real training wheels. */
  stabilizers?: boolean;
  /** A baby on the back. */
  passenger?: boolean;
}

export const STOCK: Style = {
  bars: 'stock', bar: 0x101113, grip: 0x18191b, gripRib: 0x141414,
  tread: 'knobs', wall: 'plain', wallColor: 0x141414,
  rim: 0x101113, hub: 0xc9983a, spokes: 0xd3d7db,
  seat: 'plain', seatColor: 0x1b1c1f, seatMark: 0xffffff, stickers: 'slashes',
  guards: 'stock', chain: 0x5b5f64, pipe: 0xa39a8c, can: 0xb9bec4,
  pipeShape: 'stock', pipeCap: false, fender: 'stock', seatShape: 'stock', frame: 0x8f959c, digits: 'racing',
  helmet: 'stock', helmetFinish: 'gloss', helmetPrint: 'plain', lens: 0xd86a1c, boots: 0xeeece6, gloves: 0x131416,
  cloth: 'plain', clothInk: 0x101113, pantsCloth: 'plain', pantsInk: 0x101113, finish: 'plain', effect: 'none',
  rotors: 'stock', reservoir: false, spokeSet: 'stock', damper: false, pack: 'stock',
};

/** How far the left grip sits from where a stock bar has it, m, in the space of the steering; the right one mirrors it. */
export const GRIP_AT: Readonly<Record<BarShape, readonly [out: number, up: number, ahead: number]>> = {
  stock: [0, 0, 0], low: [0, -0.026, 0.004], high: [-0.005, 0.045, -0.012], wide: [0.032, 0.014, -0.004], fat: [0.012, 0.01, 0],
};
