/**
 * A visit to the house: pick who you are, play, and see who won. Alone, the computer is the other one; when two are
 * there they play each other. A baby can also be taken along by a rider. Knows nothing of the page or the bike.
 */
import type { MapDef } from '../contracts/map.ts';
import { Presses, type Home, type Phase } from './link.ts';
import { FamilyGame, type FamilyButton, type FamilyState, type Hands, type Role } from './rules.ts';

export const FAMILY_BUTTONS: readonly FamilyButton[] = ['a', 'b', 'x', 'y', 'l', 'r'];
/** Without a controller: the letters themselves. */
export const FAMILY_KEYS: Readonly<Record<FamilyButton, string>> = { a: 'KeyA', b: 'KeyB', x: 'KeyX', y: 'KeyY', l: 'KeyL', r: 'KeyR' };

export type Door = NonNullable<MapDef['door']>;
/** Close enough to the door, m, and slow enough to be stopping by, m/s. */
const NEAR = 4.5, SLOW = 2.5;
export const atDoor = (door: Door | undefined, p: { x: number; z: number }, speed: number): boolean =>
  !!door && speed < SLOW && Math.hypot(p.x - door.x, p.z - door.z) < NEAR;

/** Where the room stands: before the porch, so that nothing of the house is in it or in its window. */
export const roomAt = (door: Door) => ({ x: door.x, z: door.z, heading: door.heading });

const NONE: Hands = { pressed: [], held: [] };
/** After the last second nothing pressed in the heat of the game counts, s. */
const SETTLE = 1.2;
/** Both began at once: until so much of the game is over the one with the higher number gives way, s. */
const JUST = 4;
const other = (role: Role): Role => (role === 'baby' ? 'mommy' : 'baby');

/** Another player who is in the house, as last heard. */
export interface Neighbor { id: number; name: string; home: Home }

export class FamilyVisit {
  phase: Phase = 'choose';
  role: Role = 'mommy';
  /** Only with the one who runs the game. */
  game: FamilyGame | null = null;
  /** What is seen: of this one's game, or of the one joined. */
  state: FamilyState | null = null;
  time = 0;
  /** The player played with, or whose bike this baby is on; 0 for nobody. */
  with = 0;
  /** Their name. */
  name = '';
  private since = 0;
  private presses = 0;
  private button: FamilyButton | null = null;
  private held: readonly FamilyButton[] = [];
  private theirs = new Presses();
  private others: readonly Neighbor[] = [];

  /** `me`: this player's number in the room, 0 when alone. */
  constructor(private o: { random: () => number; hard: boolean; me: number }) {}

  get won(): boolean {
    return this.phase === 'over' && this.state?.winner === this.role;
  }

  /** Somebody who plays alone: whoever comes in now takes the other part. */
  get waiting(): Neighbor | null {
    return this.others.find((n) => n.home.phase === 'play' && (n.home.with === 0 || n.home.with === this.o.me)) ?? null;
  }

  choose(role: Role): void {
    const host = this.waiting;
    this.since = 0;
    if (host) return this.join(host);
    this.role = role;
    this.with = 0;
    this.name = '';
    this.phase = 'play';
    this.start('computer');
  }

  again(): void {
    this.phase = 'choose';
    this.game = null;
    this.state = null;
    this.with = 0;
    this.name = '';
  }

  private start(them: 'player' | 'computer'): void {
    this.since = 0;
    this.game = new FamilyGame({ random: this.o.random, hard: this.o.hard, baby: this.role === 'baby' ? 'player' : them, mommy: this.role === 'mommy' ? 'player' : them });
    this.state = this.game.state;
  }

  private join(host: Neighbor): void {
    this.phase = 'guest';
    this.role = other(host.home.role);
    this.with = host.id;
    this.name = host.name;
    this.game = null;
    this.state = host.home.state;
    this.since = 0;
  }

  /** Who else is in the house, and the rider who has this baby on the bike, if any. Call before `step`. */
  meet(others: readonly Neighbor[], carrier: { id: number; name: string } | null = null): void {
    this.others = others;
    if (carrier && this.role === 'baby' && this.phase !== 'choose') {
      this.phase = 'carried';
      this.with = carrier.id;
      this.name = carrier.name;
      this.game = null;
    } else if (this.phase === 'carried') return this.again();
    const { me } = this.o;
    if (this.phase === 'guest') {
      const host = others.find((n) => n.id === this.with);
      if (!host || (host.home.phase !== 'play' && host.home.phase !== 'over')) return this.again();
      // Until the other has seen this player, theirs is still a game against the computer: its end is not the end of this one.
      if (host.home.with !== me) return this.since > 2 || host.home.phase === 'over' ? this.again() : undefined;
      this.state = host.home.state;
      return;
    }
    if (this.phase !== 'play') return;
    const guest = others.find((n) => n.home.phase === 'guest' && n.home.with === me && n.home.role !== this.role);
    if (guest && this.with !== guest.id) {
      // A fresh start for both.
      this.with = guest.id;
      this.name = guest.name;
      this.theirs = new Presses();
      this.start('player');
    } else if (!guest && this.with) {
      this.game!.seat(other(this.role), 'computer');
      this.with = 0;
      this.name = '';
    }
    // Two who chose in the same moment: one of them gives way.
    const rival = this.with === 0 && me > 0 && this.since < JUST ? others.find((n) => n.home.phase === 'play' && n.home.with === 0 && n.id < me) : undefined;
    if (rival) this.join(rival);
  }

  /** 'won' or 'lost' once, when the two minutes are over; 'leave' when the player has had enough. */
  step(dt: number, hands: Hands): 'won' | 'lost' | 'leave' | null {
    this.time += dt;
    this.since += dt;
    const { pressed } = hands;
    this.held = hands.held;
    if (pressed.length) {
      this.presses = (this.presses + 1) & 31;
      this.button = pressed[0]!;
    }
    switch (this.phase) {
      case 'choose':
        if (pressed.includes('a')) this.choose('baby');
        else if (pressed.includes('b')) this.choose('mommy');
        return null;
      case 'over':
        if (this.since < SETTLE) return null;
        if (pressed.includes('b')) return 'leave';
        if (pressed.includes('a')) this.again();
        return null;
      case 'carried':
        return pressed.includes('b') ? 'leave' : null;
      case 'guest':
        break;
      case 'play': {
        const guest = this.with ? this.others.find((n) => n.id === this.with) : undefined, them = guest ? this.theirs.read(guest.home) : NONE;
        this.game!.step(dt, this.role === 'baby' ? hands : them, this.role === 'mommy' ? hands : them);
      }
    }
    if (!this.state?.winner) return null;
    this.phase = 'over';
    this.since = 0;
    return this.won ? 'won' : 'lost';
  }

  /** For the others. */
  get home(): Home {
    return { phase: this.phase, role: this.role, with: this.with, presses: this.presses, button: this.button, held: this.held, state: this.game ? this.state : null };
  }
}
