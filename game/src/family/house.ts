/**
 * The house as both players and all parts of the family game know it: where things stand, who can do what, and what is
 * told of a game. Room coordinates, m: +z is the wall with the window, -z where the camera is, and +x is LEFT on the screen.
 * No page, no Three.js, no clock.
 */
export type Role = 'baby' | 'parent';
export type Parent = 'mommy' | 'daddy';
export type FamilyButton = 'a' | 'b' | 'x' | 'y' | 'l' | 'r';
export interface Spot { x: number; z: number }

/** Buttons that went down since the last step, those held, and where the stick points, in room coordinates, length 0 to 1. */
export interface Hands {
  pressed: readonly FamilyButton[];
  held: readonly FamilyButton[];
  move: Spot;
}

/** Half the room, m. */
export const HALF = { x: 4.5, z: 3.5 } as const;
export const RADIUS = { baby: 0.22, parent: 0.3 } as const;

/** Furniture: center and full size on the floor. Under `hide` the baby can crawl, the parent cannot; the rest stops both. */
export interface Piece extends Spot { w: number; d: number; hide: boolean }
export const PIECES = {
  table: { x: 0, z: 0.3, w: 2.2, d: 1.2, hide: true },
  sofa: { x: 3.3, z: -0.6, w: 1.1, d: 2.2, hide: true },
  crib: { x: -3.4, z: 2.6, w: 1.4, d: 0.9, hide: true },
  bench: { x: -3.7, z: 0, w: 0.9, d: 1.8, hide: true },
  counter: { x: 3.9, z: 2.2, w: 1, d: 2.2, hide: false },
  toybox: { x: -1.6, z: -2.8, w: 0.9, d: 0.6, hide: false },
  highchair: { x: 1.9, z: 2.6, w: 0.6, d: 0.6, hide: false },
} as const satisfies Record<string, Piece>;
export type PieceName = keyof typeof PIECES;
export const HIDES = ['table', 'sofa', 'crib', 'bench'] as const satisfies readonly PieceName[];

/** What the baby can get into: where it sits to do so, which is also where the mess lies. The order is that of the bits sent. */
export const MESSES = {
  flour: { x: 3, z: 1.7 },
  paint: { x: -1.9, z: 3.1 },
  paper: { x: -3.9, z: -1.9 },
  toys: { x: -1.6, z: -2.1 },
  plant: { x: 0.9, z: -2.9 },
  laundry: { x: 3.4, z: -2.6 },
} as const satisfies Record<string, Spot>;
export type Mess = keyof typeof MESSES;
export const MESS_LIST = Object.keys(MESSES) as Mess[];
/** Close enough to do something there, m. */
export const REACH = { mess: 0.7, grab: 0.85, peek: 1.1, chair: 1.1, boo: 2.6 } as const;

/** What somebody is busy with; the order is the number sent. At most 16 each. */
export const BABY_DOES = ['still', 'crawl', 'scoot', 'mess', 'giggle', 'caught', 'laugh', 'seated'] as const;
export type BabyDoes = (typeof BABY_DOES)[number];
export const PARENT_DOES = ['still', 'walk', 'clean', 'grab', 'peek', 'carry', 'boo', 'slip'] as const;
export type ParentDoes = (typeof PARENT_DOES)[number];

/** Worth saying, and what each does to the meter: up is good for the parent. At most 32. */
export const POINTS = {
  mess: -9, cleaned: 5, caught: 4, seated: 12, wriggled: -5, found: 5, nobody: -2, boo: 2, slipped: -3, hidden: -2,
} as const;
export type SaidWhat = keyof typeof POINTS;
export const SAID_LIST = Object.keys(POINTS) as SaidWhat[];

export const DURATION = 120, RUSH_AT = 30;
/** How long things take, s. */
export const TAKES = { mess: 1.6, clean: 1.3, peek: 0.6, grab: 0.45, seated: 2, scoot: 0.6, boo: 1, slip: 1.1 } as const;
/** Before it can be done again, s. */
export const WAITS = { scoot: 4, boo: 8, rattle: 7, peek: 0.8 } as const;
/** Presses of any button that free a carried baby. */
export const WRIGGLES = 12;
/** Hidden for so long the baby has to giggle, and the furniture shakes, s. */
export const GIGGLES_AFTER = 7;

export interface FamilyState {
  left: number;
  /** 50 at the start; at 0 the baby has won, at 100 the parent; else who is ahead at the end. */
  happy: number;
  rush: boolean;
  parent: Parent;
  baby: Spot & { does: BabyDoes };
  /** The grown-up. */
  adult: Spot & { does: ParentDoes };
  /** Messes that lie there now. */
  messes: Record<Mess, boolean>;
  /** Share done of what each is busy with (mess, clean, peek) or, when carried, of the wriggling free; 0 to 1. */
  progress: { baby: number; adult: number };
  wait: { scoot: number; boo: number; rattle: number };
  /** A rattle thrown as a decoy: where it landed and how long it still rattles, s. */
  rattle: (Spot & { left: number }) | null;
  /** The last thing worth saying, with a number that goes up each time. */
  said: { n: number; what: SaidWhat } | null;
  winner: Role | null;
}

/** The piece the baby is under, if any. */
export const hiddenUnder = (p: Spot): PieceName | null =>
  HIDES.find((n) => { const s = PIECES[n]; return Math.abs(p.x - s.x) < s.w / 2 && Math.abs(p.z - s.z) < s.d / 2; }) ?? null;

/** Whether the grown-up's screen may show the baby: not under furniture, unless it gives itself away by a giggle. */
export const inSight = (s: FamilyState): boolean => s.baby.does === 'giggle' || hiddenUnder(s.baby) === null;
