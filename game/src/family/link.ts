/**
 * Two at home: what the players in the house tell each other. It travels in the eleven bytes of a rider's state
 * that say how the parts of a bike move, which stand still while its rider is indoors, so the host needs to know nothing of it.
 * One of the two runs the game (`play`) and tells all of it; the other (`guest`) tells its hands and shows what it hears.
 */
import {
  BABY_DOES, HALF, MESS_LIST, PARENT_DOES, RUSH_AT, SAID_LIST, TAKES, WAITS,
  type FamilyButton, type FamilyState, type Hands, type Mess, type Parent, type Role, type Spot,
} from './house.ts';
import { RATTLES, rattleLands } from './rules.ts';

export const HOME_BYTES = 11;
export const PHASES = ['choose', 'play', 'guest', 'over', 'carried'] as const;
export type Phase = (typeof PHASES)[number];

export interface Home {
  phase: Phase;
  role: Role;
  /** Who the grown-up is: in the game that is told, or as picked by a guest. */
  parent: Parent;
  /** The player whose game this one joined, or who carries this baby; for the one who runs the game, its guest. 0: nobody. */
  with: number;
  /** Counts the presses, so that none is lost or taken twice, and the last one. Like `held` and `move` only told without a state. */
  presses: number;
  button: FamilyButton | null;
  held: readonly FamilyButton[];
  move: Spot;
  state: FamilyState | null;
}

const BUTTONS: readonly FamilyButton[] = ['a', 'b', 'x', 'y', 'l', 'r'];
const DADDY = 128, BABY = 8, TOLD = 16, RATTLE = 64, SILENT = 31;
const byte = (v: number) => Math.max(0, Math.min(255, Math.round(Number.isFinite(v) ? v : 0)));
const place = (v: number, half: number) => byte(((v + half) / (2 * half)) * 255);
const placed = (b: number, half: number) => (b / 255) * 2 * half - half;
const tilt = (v: number) => 128 + Math.max(-127, Math.min(127, Math.round((Number.isFinite(v) ? v : 0) * 127)));
const tilted = (b: number) => Math.max(-1, (b - 128) / 127);

export function packHome(h: Home): number[] {
  const s = h.state;
  const first = PHASES.indexOf(h.phase) | (h.role === 'baby' ? BABY : 0) | ((s?.parent ?? h.parent) === 'daddy' ? DADDY : 0);
  if (!s)
    return [
      first, byte(h.with), (h.button ? BUTTONS.indexOf(h.button) + 1 : 0) | ((h.presses & 31) << 3),
      BUTTONS.reduce((m, b, i) => m | (h.held.includes(b) ? 1 << i : 0), 0), tilt(h.move.x), tilt(h.move.z), 0, 0, 0, 0, 0,
    ];
  // Nearly won is not won: the meter touches its ends only when the game is over.
  // How far a carried baby has wriggled, in eighths, in the three bits left over.
  const free = s.baby.does === 'caught' ? Math.max(0, Math.min(7, Math.floor(s.progress.baby * 8 + 1e-6))) : 0;
  const happy = s.winner ? Math.max(0, Math.min(100, s.happy)) : Math.max(1, Math.min(99, s.happy));
  return [
    first | TOLD | ((s.winner ? (s.winner === 'baby' ? 1 : 2) : 0) << 5), byte(h.with), byte(s.left * 2), byte(happy),
    place(s.baby.x, HALF.x), place(s.baby.z, HALF.z), place(s.adult.x, HALF.x), place(s.adult.z, HALF.z),
    MESS_LIST.reduce((m, k, i) => m | (s.messes[k] ? 1 << i : 0), (s.rattle ? RATTLE : 0) | ((free & 1) << 7)),
    BABY_DOES.indexOf(s.baby.does) | ((free & 2) << 2) | (PARENT_DOES.indexOf(s.adult.does) << 4) | ((free & 4) << 5),
    (s.said ? SAID_LIST.indexOf(s.said.what) : SILENT) | (((s.said?.n ?? 0) & 7) << 5),
  ];
}

/**
 * Null for anything that makes no sense. `before`: what was last read from the same player, `dt` s ago: what is not sent
 * (progress, waits, where the rattle lies) is seen from what changed since.
 */
export function readHome(b: readonly number[] | undefined, before: FamilyState | null = null, dt = 0): Home | null {
  if (!b || b.length !== HOME_BYTES || !b.every((v) => Number.isInteger(v) && v >= 0 && v < 256)) return null;
  const phase = PHASES[b[0]! & 7], parent: Parent = b[0]! & DADDY ? 'daddy' : 'mommy';
  if (!phase) return null;
  const who = { phase, role: b[0]! & BABY ? 'baby' : 'parent', parent, with: b[1]! } as const;
  if (b[0]! & TOLD) {
    const state = readState(b, parent, before, dt);
    return state && { ...who, presses: 0, button: null, held: [], move: { x: 0, z: 0 }, state };
  }
  if ((b[2]! & 7) > BUTTONS.length || b[3]! > 63 || b[0]! & 96 || b.slice(6).some((v) => v)) return null;
  const x = tilted(b[4]!), z = tilted(b[5]!), long = Math.max(1, Math.hypot(x, z));
  return {
    ...who, presses: b[2]! >> 3, button: BUTTONS[(b[2]! & 7) - 1] ?? null,
    held: BUTTONS.filter((_, i) => b[3]! & (1 << i)), move: { x: x / long, z: z / long }, state: null,
  };
}

function readState(b: readonly number[], parent: Parent, last: FamilyState | null, dt: number): FamilyState | null {
  const left = b[2]! / 2, won = (b[0]! >> 5) & 3, what = b[10]! & 31;
  const babyDoes = BABY_DOES[b[9]! & 7], adultDoes = PARENT_DOES[(b[9]! >> 4) & 7], said = SAID_LIST[what];
  const free = (b[8]! >> 7) | ((b[9]! & 8) >> 2) | ((b[9]! & 128) >> 5);
  if (won === 3 || b[3]! > 100 || (free && babyDoes !== 'caught') || !babyDoes || !adultDoes || (!said && what !== SILENT)) return null;
  // More time than before is another game.
  const before = last && left <= last.left + 1 ? last : null;
  const messes = Object.fromEntries(MESS_LIST.map((k, i) => [k, (b[8]! & (1 << i)) !== 0])) as Record<Mess, boolean>;
  const baby = { x: placed(b[4]!, HALF.x), z: placed(b[5]!, HALF.z), does: babyDoes };
  const adult = { x: placed(b[6]!, HALF.x), z: placed(b[7]!, HALF.z), does: adultDoes };
  // One thing done right after another of the same kind shows in the messes.
  const same = !!before && MESS_LIST.every((k) => messes[k] === before.messes[k]);
  const share = (on: boolean, was: number, takes: number) => (on ? Math.min(1, was + dt / takes) : 0);
  const wait = (starts: boolean, was: number, takes: number) => (starts ? takes : Math.max(0, was - dt));
  const rattles = (b[8]! & RATTLE) !== 0, heard = before?.rattle;
  const n = b[10]! >> 5;
  return {
    left, happy: b[3]!, rush: left <= RUSH_AT, parent, baby, adult, messes,
    progress: {
      baby: babyDoes === 'caught' ? free / 8 : share(babyDoes === 'mess' && before?.baby.does === 'mess' && same, before?.progress.baby ?? 0, TAKES.mess),
      adult: adultDoes === 'clean' ? share(before?.adult.does === 'clean' && same, before?.progress.adult ?? 0, TAKES.clean)
        : share(adultDoes === 'peek' && before?.adult.does === 'peek', before?.progress.adult ?? 0, TAKES.peek),
    },
    wait: {
      scoot: wait(babyDoes === 'scoot' && before?.baby.does !== 'scoot', before?.wait.scoot ?? 0, WAITS.scoot),
      boo: wait(adultDoes === 'boo' && before?.adult.does !== 'boo', before?.wait.boo ?? 0, WAITS.boo),
      rattle: wait(rattles && !heard, before?.wait.rattle ?? 0, WAITS.rattle),
    },
    // Shown where the baby is, it would give away the baby.
    rattle: !rattles ? null : heard ? { ...heard, left: Math.max(0.1, heard.left - dt) } : { ...rattleLands(baby), left: RATTLES },
    // Only the last three bits of the number come along: it goes on from the one before.
    said: said ? { n: before?.said ? before.said.n + ((n - before.said.n) & 7) : n, what: said } : null,
    winner: won === 1 ? 'baby' : won === 2 ? 'parent' : null,
  };
}

/** Turns the counted presses of another player back into buttons, each once. */
export class Presses {
  private seen: number | null = null;

  read(h: Home): Hands {
    // Of several since the last word only the last is known by name; that there were more counts when wriggling free.
    const fresh = this.seen === null ? 0 : Math.min(4, (h.presses - this.seen) & 31);
    this.seen = h.presses;
    return { pressed: h.button ? Array<FamilyButton>(fresh).fill(h.button) : [], held: h.held, move: h.move };
  }
}
