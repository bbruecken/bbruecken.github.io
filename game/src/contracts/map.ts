import type { BikeSpec, FallKind, Ground, Quat, Solid, SolidKind, Surface, Vec3 } from './bike.ts';

/** `heading` 0 faces +Z and grows towards +X, the rider's left. */
export interface TrackPoint { x: number; z: number; heading: number }

/** The racing line. Distances `s` run along its centre, in metres from the start line. */
export interface Route {
  readonly length: number;
  /** A closed route ends where it starts; otherwise it is ridden once, start to finish. */
  readonly closed: boolean;
  halfWidth(s: number): number;
  at(s: number): TrackPoint;
  /**
   * Nearest part of the route and how far off its centre. `near`, the last known
   * `s`, picks the right piece where the route passes close to itself.
   */
  locate(x: number, z: number, near?: number): { s: number; off: number };
  /** Respawn spots in riding order, each upright and with a run-up to what follows. */
  readonly checkpoints: readonly number[];
}

/** Where to start practising one thing: at `s` along the route, or `at` a place away from it that is nearest `s`. */
export interface StartSpot { id: string; name: string; s: number; at?: TrackPoint }

export type Theme = 'training' | 'forest' | 'desert' | 'stadium' | 'coast' | 'city' | 'alpine' | 'farm'
  | 'island' | 'volcano' | 'jungle' | 'mine' | 'funpark' | 'missouri' | 'ridge';

/** One solid part of a prop of natural size, `x` to its left and `z` ahead of it. */
export interface SolidPart {
  kind: SolidKind;
  shape: Solid['shape'];
  x: number;
  z: number;
  radius: number;
  half: number;
  bottom: number;
  top: number;
  rise?: number;
  deck?: boolean;
}

/** A level sheet of water or lava; ground higher than `level` hides it. `'sea'` also reaches to the horizon. */
export interface Water {
  kind: 'sea' | 'river' | 'lava' | 'lagoon';
  level: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** Something big that swings over the lane, to be dodged: see `ride/swings.ts`. It hangs on `x`, `z`, so high over the ground, m. */
export interface Swing {
  /** `tongue` is licked at the nearest rider and is gone in between; `tail` goes up and down, to be passed under; `hammer` comes down from above. */
  kind: 'tongue' | 'tail' | 'hammer';
  x: number;
  z: number;
  high: number;
  /** Its length, and half its thickness (of a hammer: of its head), m. */
  reach: number;
  thick: number;
  /** Where its tip points half way (a hammer: always), and how far it goes from that, rad: a tongue's aim to each side, a tail up. */
  mid: number;
  arc: number;
  /** Of a tongue: from `x`, `z`, which the head turns about, to the mouth, m. */
  neck?: number;
  /** Seconds from one time to the next, and how far into that it begins, 0 to 1. */
  every: number;
  offset?: number;
}

/** How a big dog that licks at riders holds itself: see `Dog` in `ride/swings.ts`. */
export interface DogPose {
  /** Head to one side, rad, as a heading: + towards its +x. */
  turn: number;
  /** 0 to 1: it has seen somebody. */
  eager: number;
  /** 0 to 1: gathered back, about to go. */
  crouch: number;
  /** 0 to 1: thrown forward behind the tongue. */
  lunge: number;
  /** 0 to 1: how far the mouth is open. */
  mouth: number;
  /** The tail: 0 on the ground, 1 all the way up. */
  tail: number;
}

/** An animal whose head follows whoever rides by, and which growls at those closer than `growls`, m. `high` is its neck. */
export interface Watcher {
  x: number;
  z: number;
  heading: number;
  high: number;
  growls: number;
}

/** A volcano to jump over, erupting on a rhythm: its fire burns, and so do the streams of lava down its sides. */
export interface Volcano {
  x: number;
  z: number;
  /** Height of the lava in its crater, and how wide that is, m. */
  level: number;
  radius: number;
}

/**
 * Built things of any size, for cities. A block with a flat or evenly sloping top unless
 * noted: `block` plain concrete such as a ledge or a wall, `ramp` a wedge or launch, `plank` a
 * board, `streetlight` a round pole, `rail` a handrail on thin posts.
 */
export type BuiltKind = 'building' | 'block' | 'ramp' | 'plank' | 'car' | 'container' | 'barrier' | 'bench'
  | 'planter' | 'skip' | 'streetlight' | 'rail';

/**
 * What stands about on a farm. Sizes of the solid ones are in `maps/solids.ts`; the models face along their
 * heading. Animals, cattails and flowers stand in nobody's way.
 */
export type FarmKind = 'barn' | 'farmhouse' | 'grainbin' | 'silo' | 'shed' | 'windmill' | 'church' | 'turbine' | 'watertower'
  | 'tractor' | 'combine' | 'wagon' | 'seeder' | 'disk' | 'pickup' | 'roundbale' | 'utility' | 'mailbox' | 'trough' | 'dock' | 'rowboat'
  | 'cattail' | 'sunflower' | Animal;
export type Animal = 'cow' | 'pig' | 'chicken' | 'horse' | 'sheep' | 'dog' | 'duck' | 'finch';

/** The rest of a farm. Only to look at: what the ground is made of and what is solid follow the same plan. */
export interface Farm {
  /** What grows at a spot, on the map and far beyond it: 0 nothing tall, 1 corn, 2 soybeans. */
  crop(x: number, z: number): 0 | 1 | 2;
  /** Water, an ellipse at a height. */
  pond: { x: number; z: number; rx: number; rz: number; level: number };
  /** Past the edge of the map, where nobody rides. */
  far: readonly Prop[];
}

/** Light things that stand about to be ridden into. */
export type LooseKind = 'crate' | 'pallet' | 'bin' | 'carton' | 'barrel' | 'pot' | 'roadsign';

/**
 * Something beside the track. Most kinds are solid, as listed with their sizes in
 * `maps/solids.ts`: the physics finds them in `Ground.solids`. What of them breaks, and
 * how, is in `sim/breaks.ts`.
 */
export interface Prop {
  kind: 'sign' | 'gate' | 'cone' | 'post' | 'flag' | 'banner' | 'bale' | 'tyres' | 'fence' | 'tree' | 'bush' | 'rock'
    | 'stand' | 'light' | 'tent' | 'arrow' | 'bough' | 'made' | LooseKind | BuiltKind | FarmKind;
  x: number;
  z: number;
  heading: number;
  /** 1 is natural size. */
  scale?: number;
  text?: string;
  /** Tells variants of the same kind apart. */
  variant?: number;
  /** Of a `BuiltKind`, m: across the heading, upwards, and along the heading. Drawn to the centimetre, as bikes ride on it. */
  size?: { wide: number; high: number; long: number };
  /** How much higher its top is at the far end than at the near one, m; `high` is the near end. */
  rise?: number;
  /** Height above the ground at its middle where it starts, m; what is under it is open. */
  lift?: number;
  /** For `'made'`: name of the model from the map's own place. */
  make?: string;
  /** For `'made'`: what of it is solid, at natural size; absent = only to look at. */
  parts?: readonly SolidPart[];
}

/** A place to ride. All of it is a pure function of `id`: every computer builds the same one. */
export interface MapDef {
  id: string;
  name: string;
  blurb: string;
  theme: Theme;
  /** Ground to draw; beyond it is scenery. */
  region: { x0: number; x1: number; z0: number; z1: number };
  ground: Ground;
  /** In a city: metres from the kerb, + on the road and - on what is paved for walking. Only to look at. */
  kerb?(x: number, z: number): number;
  /** Height of the land past the region, where that has a shape of its own; it meets the region's edge. Only to look at. */
  beyond?(x: number, z: number): number;
  /** Fields, animals and water. */
  farm?: Farm;
  /** Level sheets of water or lava, hidden wherever the ground rises above them. */
  waters?: readonly Water[];
  volcano?: Volcano;
  /** The spot before a front door where riders may go in, and which way the house looks. */
  door?: { x: number; z: number; heading: number };
  swings?: readonly Swing[];
  watchers?: readonly Watcher[];
  /** What lies off the track, for the distance. */
  offTrack: Surface;
  route: Route;
  spots: readonly StartSpot[];
  props: readonly Prop[];
  /** Laps in a race, and a decent time for one, s. */
  laps: number;
  parTime: number;
  /** Side-by-side places behind the start line, at least 8. */
  grid: readonly TrackPoint[];
}

/** One moment of someone else's ride: everything needed to draw it. */
export interface RiderState {
  position: Vec3;
  orientation: Quat;
  velocity: Vec3;
  /** Relative to the bike, as in `BikeView.rider`. */
  rider: Vec3;
  steer: number;
  /** Suspension compression, m, and wheel turn, rad. */
  front: number;
  rear: number;
  frontAngle: number;
  rearAngle: number;
  frontGrounded: boolean;
  rearGrounded: boolean;
  /** Tyre surface speed less ground speed, m/s, for dirt spray. */
  rearSpin: number;
  rpm: number;
  throttle: number;
  pose: string;
  crashed: boolean;
  /** How rider and bike came apart, once crashed. Players with an older game do not say. */
  fall?: FallKind;
  /** Once crashed: from `position` to the middle of the rider, m, wherever they lie. */
  body?: Vec3;
  /** The rider is in the house, and this is what they do there (`family/link.ts`); the pose is then `indoors`. */
  home?: readonly number[];
}

/** Another player, ready to draw this frame: network delay is already smoothed out. */
export interface RemoteRider {
  id: number;
  name: string;
  /** 0xRRGGBB. */
  colour: number;
  /** As sent over the network: not to be trusted. */
  look?: unknown;
  spec: BikeSpec;
  state: RiderState;
  /** Changes when they respawn: jump there, do not glide. */
  respawns: number;
}
