/**
 * Two at home: what the players in the house tell each other. It travels in the eleven bytes of a rider's state
 * that say how the parts of a bike move, which stand still while its rider is indoors, so the host needs to know nothing of it.
 * One of the two runs the game (`play`); the other (`guest`) tells its buttons and shows what it hears.
 */
import { ACTS, RUSH_COOLDOWN_SCALE, type Act, type FamilyButton, type FamilyState, type Hands, type Role } from './rules.ts';

export const HOME_BYTES = 11;
export const PHASES = ['choose', 'play', 'guest', 'over', 'carried'] as const;
export type Phase = (typeof PHASES)[number];

export interface Home {
  phase: Phase;
  role: Role;
  /** The player whose game this one joined, or who carries this baby; for the one who runs the game, its guest. 0: nobody. */
  with: number;
  /** Counts the presses, so that none is lost or taken twice, and the last one. */
  presses: number;
  button: FamilyButton | null;
  held: readonly FamilyButton[];
  state: FamilyState | null;
}

const BUTTONS: readonly FamilyButton[] = ['a', 'b', 'x', 'y', 'l', 'r'];
const KINDS = Object.keys(ACTS) as Act[];
const SAID = ['hit', 'quick', 'streak', 'miss', 'wrong', 'fooled', 'peek', 'sleepy'] as const;
const HOLD = 0.6;
const byte = (v: number) => Math.max(0, Math.min(255, Math.round(Number.isFinite(v) ? v : 0)));

export function packHome(h: Home): number[] {
  const s = h.state, act = s?.act;
  return [
    PHASES.indexOf(h.phase) | (h.role === 'baby' ? 8 : 0) | ((s?.winner ? (s.winner === 'baby' ? 1 : 2) : 0) << 5) | (s ? 16 : 0),
    byte(h.with),
    (h.button ? BUTTONS.indexOf(h.button) + 1 : 0) | ((h.presses & 31) << 3),
    BUTTONS.reduce((m, b, i) => m | (h.held.includes(b) ? 1 << i : 0), 0),
    byte((s?.left ?? 0) * 2), byte(s?.happy ?? 0),
    (act ? KINDS.indexOf(act.kind) + 1 : 0) | (s && s.fake > 0 ? 8 : 0) | (s && s.peek > 0 ? 16 : 0) | (s && s.locked > 0 ? 32 : 0) | (s?.sleepy ? 64 : 0),
    byte(act ? (255 * act.left) / act.total : 0), byte(act ? (255 * act.held) / HOLD : 0),
    s?.said ? SAID.indexOf(s.said.what) | ((s.said.n & 31) << 3) : 0,
    byte((s?.said?.points ?? 0) + 100),
  ];
}

/** Null for anything that makes no sense. `before`: what was last read from the same player, for cooldowns, which are not sent but seen. */
export function readHome(b: readonly number[] | undefined, before: FamilyState | null = null, dt = 0): Home | null {
  if (!b || b.length !== HOME_BYTES || !b.every((v) => Number.isInteger(v) && v >= 0 && v < 256)) return null;
  const phase = PHASES[b[0]! & 7];
  if (!phase) return null;
  let state: FamilyState | null = null;
  if (b[0]! & 16) {
    const kind = KINDS[(b[6]! & 7) - 1], winner = (b[0]! >> 5) & 3, what = SAID[b[9]! & 7]!, n = b[9]! >> 3;
    const total = kind ? ACTS[kind].react : 0;
    const pace = b[4]! / 2 <= 30 ? RUSH_COOLDOWN_SCALE : 1;
    const cooldown = { ...(before?.cooldown ?? { cry: 0, diaper: 0, food: 0, toy: 0, fake: 0, peek: 0 }) };
    for (const k of Object.keys(cooldown) as (keyof typeof cooldown)[]) cooldown[k] = Math.max(0, cooldown[k] - dt);
    if (kind && before?.act?.kind !== kind) cooldown[kind] = ACTS[kind].cooldown * pace;
    if (b[6]! & 8 && !before?.fake) cooldown.fake = 8 * pace;
    if (b[6]! & 16 && !before?.peek) cooldown.peek = 6 * pace;
    state = {
      left: b[4]! / 2, happy: b[5]!, rush: b[4]! / 2 <= 30, streak: 0, sleepy: (b[6]! & 64) !== 0, cooldown,
      act: kind ? { kind, total, left: (b[7]! / 255) * total, held: (b[8]! / 255) * HOLD } : null,
      fake: b[6]! & 8 ? 0.3 : 0, peek: b[6]! & 16 ? 0.4 : 0, locked: b[6]! & 32 ? 0.25 : 0,
      said: n || b[10] !== 100 ? { n, what, points: b[10]! - 100, ...(kind ? { act: kind } : {}) } : null,
      winner: winner === 1 ? 'baby' : winner === 2 ? 'mommy' : null,
    };
  }
  return {
    phase, role: b[0]! & 8 ? 'baby' : 'mommy', with: b[1]!, presses: b[2]! >> 3, button: BUTTONS[(b[2]! & 7) - 1] ?? null,
    held: BUTTONS.filter((_, i) => b[3]! & (1 << i)), state,
  };
}

/** Turns the counted presses of another player back into buttons, each once. */
export class Presses {
  private seen: number | null = null;

  read(h: Home): Hands {
    const fresh = this.seen !== null && h.presses !== this.seen;
    this.seen = h.presses;
    return { pressed: fresh && h.button ? [h.button] : [], held: h.held };
  }
}
