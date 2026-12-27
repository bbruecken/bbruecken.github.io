import type { BikeSpec, FallKind, Ground, Quat, Surface, Vec3 } from './bike.ts';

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

export type Theme = 'training' | 'forest' | 'desert' | 'stadium' | 'coast' | 'city' | 'alpine';

/**
 * Built things of any size, for cities. A block with a flat or evenly sloping top unless
 * noted: `block` plain concrete such as a ledge or a wall, `ramp` a wedge or launch, `plank` a
 * board, `streetlight` a round pole, `rail` a handrail on thin posts.
 */
export type BuiltKind = 'building' | 'block' | 'ramp' | 'plank' | 'car' | 'container' | 'barrier' | 'bench'
  | 'planter' | 'skip' | 'streetlight' | 'rail';

/** Light things that stand about to be ridden into. */
export type LooseKind = 'crate' | 'pallet' | 'bin' | 'carton' | 'barrel' | 'pot' | 'roadsign';

/**
 * Something beside the track. Most kinds are solid, as listed with their sizes in
 * `maps/solids.ts`: the physics finds them in `Ground.solids`. What of them breaks, and
 * how, is in `sim/breaks.ts`.
 */
export interface Prop {
  kind: 'sign' | 'gate' | 'cone' | 'post' | 'flag' | 'banner' | 'bale' | 'tyres' | 'fence' | 'tree' | 'bush' | 'rock'
    | 'stand' | 'light' | 'tent' | 'arrow' | 'bough' | LooseKind | BuiltKind;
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
