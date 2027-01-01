/**
 * A visit to the house: pick who you are, play, and see who won. Alone, the computer is the other one; when two are
 * there they play each other. A baby can also be taken along by a rider. Knows nothing of the page or the bike.
 */
import type { MapDef } from '../contracts/map.ts';
import { WRIGGLES, type FamilyButton, type FamilyState, type Hands, type Parent, type Role, type Spot } from './house.ts';
import { Presses, type Home, type Phase } from './link.ts';
import { FamilyGame } from './rules.ts';

export const FAMILY_BUTTONS: readonly FamilyButton[] = ['a', 'b', 'x', 'y', 'l', 'r'];
/** Without a controller: the letters themselves. */
export const FAMILY_KEYS: Readonly<Record<FamilyButton, string>> = { a: 'KeyA', b: 'KeyB', x: 'KeyX', y: 'KeyY', l: 'KeyL', r: 'KeyR' };
/** And the stick: the arrows, or the numbers at the side. */
const WAYS = { up: ['ArrowUp', 'Numpad8'], down: ['ArrowDown', 'Numpad2', 'Numpad5'], left: ['ArrowLeft', 'Numpad4'], right: ['ArrowRight', 'Numpad6'] } as const;
/** A thumb at rest. */
const DEAD = 0.18;
/** Where to walk in the room, from the left stick (right and down are positive) and the keys held. The camera looks along +z, so right is -x. */
export function walk(axes: readonly number[] | undefined, keys: { has(code: string): boolean }): Spot {
  const down = (way: keyof typeof WAYS) => (WAYS[way].some((k) => keys.has(k)) ? 1 : 0);
  let x = down('right') - down('left'), y = down('down') - down('up');
  if (!x && !y) [x, y] = [axes?.[0] ?? 0, axes?.[1] ?? 0];
  const long = Math.hypot(x, y);
  if (!(long > DEAD)) return { x: 0, z: 0 };
  const scale = Math.min(1, (long - DEAD) / (1 - DEAD)) / long;
  // No -0.
  return { x: 0 - x * scale, z: 0 - y * scale };
}

export type Door = NonNullable<MapDef['door']>;
/** Close enough to the door, m, and slow enough to be stopping by, m/s. */
const NEAR = 4.5, SLOW = 2.5;
export const atDoor = (door: Door | undefined, p: { x: number; z: number }, speed: number): boolean =>
  !!door && speed < SLOW && Math.hypot(p.x - door.x, p.z - door.z) < NEAR;

/** Where the room stands: so far before the door, m, that nothing of house and porch is in it or in its window. */
const AHEAD = 14;
export const roomAt = (door: Door) => ({ x: door.x + AHEAD * Math.sin(door.heading), z: door.z + AHEAD * Math.cos(door.heading), heading: door.heading });

const NONE: Hands = { pressed: [], held: [], move: { x: 0, z: 0 } };
/** After the last second nothing pressed in the heat of the game counts, s. */
const SETTLE = 1.2;
/** Both began at once: until so much of the game is over the one with the higher number gives way, s. */
const JUST = 4;
const other = (role: Role): Role => (role === 'baby' ? 'parent' : 'baby');

/** Another player who is in the house, as last heard. */
export interface Neighbor { id: number; name: string; home: Home }

export class FamilyVisit {
  phase: Phase = 'choose';
  role: Role = 'parent';
  /** Which grown-up is in the game, whoever plays it. */
  parent: Parent = 'mommy';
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
  private move: Spot = NONE.move;
  /** A guest who is carried off as the baby: its own presses to get free, which are not told back. */
  private wriggles = 0;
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

  /** `parent`: who the grown-up is, this player or the computer. Who joins gets the part that is free, and as the grown-up still picks which. */
  choose(role: Role, parent: Parent): void {
    const host = this.waiting;
    this.since = 0;
    if (host) return this.join(host, role === 'parent' ? parent : host.home.parent);
    this.role = role;
    this.parent = parent;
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
    this.game = new FamilyGame({ random: this.o.random, hard: this.o.hard, parent: this.parent, baby: this.role === 'baby' ? 'player' : them, adult: this.role === 'parent' ? 'player' : them });
    this.state = this.game.state;
  }

  private join(host: Neighbor, parent: Parent): void {
    this.phase = 'guest';
    this.role = other(host.home.role);
    this.parent = this.role === 'parent' ? parent : host.home.parent;
    this.with = host.id;
    this.name = host.name;
    this.game = null;
    this.state = host.home.state;
    this.wriggles = 0;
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
      if (this.state) this.parent = this.state.parent;
      return;
    }
    if (this.phase !== 'play') return;
    const guest = others.find((n) => n.home.phase === 'guest' && n.home.with === me && n.home.role !== this.role);
    if (guest && this.with !== guest.id) {
      // A fresh start for both.
      this.with = guest.id;
      this.name = guest.name;
      this.theirs = new Presses();
      if (guest.home.role === 'parent') this.parent = guest.home.parent;
      this.start('player');
    } else if (!guest && this.with) {
      this.game!.seat(other(this.role), 'computer');
      this.with = 0;
      this.name = '';
    }
    // Two who chose in the same moment: one of them gives way.
    const rival = this.with === 0 && me > 0 && this.since < JUST ? others.find((n) => n.home.phase === 'play' && n.home.with === 0 && n.id < me) : undefined;
    if (rival) this.join(rival, this.role === 'parent' ? this.parent : rival.home.parent);
  }

  /** 'won' or 'lost' once, when the two minutes are over; 'leave' when the player has had enough. */
  step(dt: number, hands: Hands): 'won' | 'lost' | 'leave' | null {
    this.time += dt;
    this.since += dt;
    const { pressed } = hands;
    this.held = hands.held;
    this.move = hands.move;
    if (pressed.length) {
      this.presses = (this.presses + 1) & 31;
      this.button = pressed[0]!;
    }
    switch (this.phase) {
      case 'choose':
        // Who the computer is then, chance decides.
        if (pressed.includes('a')) this.choose('baby', this.o.random() < 0.5 ? 'mommy' : 'daddy');
        else if (pressed.includes('b')) this.choose('parent', 'mommy');
        else if (pressed.includes('x')) this.choose('parent', 'daddy');
        return null;
      case 'over':
        if (this.since < SETTLE) return null;
        if (pressed.includes('b')) return 'leave';
        if (pressed.includes('a')) this.again();
        return null;
      case 'carried':
        return pressed.includes('b') ? 'leave' : null;
      case 'guest':
        this.wriggle(pressed.length);
        break;
      case 'play': {
        const guest = this.with ? this.others.find((n) => n.id === this.with) : undefined, them = guest ? this.theirs.read(guest.home) : NONE;
        this.game!.step(dt, this.role === 'baby' ? hands : them, this.role === 'parent' ? hands : them);
      }
    }
    if (!this.state?.winner) return null;
    this.phase = 'over';
    this.since = 0;
    return this.won ? 'won' : 'lost';
  }

  private wriggle(presses: number): void {
    const { state } = this;
    if (this.role !== 'baby' || state?.baby.does !== 'caught') this.wriggles = 0;
    else {
      this.wriggles += presses;
      this.state = { ...state, progress: { ...state.progress, baby: Math.min(1, this.wriggles / WRIGGLES) } };
    }
  }

  /** For the others. */
  get home(): Home {
    return { phase: this.phase, role: this.role, parent: this.parent, with: this.with, presses: this.presses, button: this.button, held: this.held, move: this.move, state: this.game ? this.state : null };
  }
}
