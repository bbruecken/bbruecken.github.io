/** A visit to the house: pick who you are, play, and see who won. Knows nothing of the page or the bike. */
import type { MapDef } from '../contracts/map.ts';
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

export class FamilyVisit {
  phase: 'choose' | 'play' | 'over' = 'choose';
  role: Role = 'mommy';
  game: FamilyGame | null = null;
  time = 0;
  private since = 0;

  constructor(private o: { random: () => number; hard: boolean }) {}

  get state(): FamilyState | null {
    return this.game?.state ?? null;
  }
  get won(): boolean {
    return this.phase === 'over' && this.state?.winner === this.role;
  }

  choose(role: Role): void {
    this.role = role;
    this.phase = 'play';
    this.since = 0;
    this.game = new FamilyGame({ ...this.o, baby: role === 'baby' ? 'player' : 'computer', mommy: role === 'mommy' ? 'player' : 'computer' });
  }

  /** 'won' or 'lost' once, when the two minutes are over; 'leave' when the player has had enough. */
  step(dt: number, hands: Hands): 'won' | 'lost' | 'leave' | null {
    this.time += dt;
    this.since += dt;
    const { pressed } = hands;
    if (this.phase === 'choose') {
      if (pressed.includes('a')) this.choose('baby');
      else if (pressed.includes('b')) this.choose('mommy');
      return null;
    }
    if (this.phase === 'over') {
      if (this.since < SETTLE) return null;
      if (pressed.includes('b')) return 'leave';
      if (pressed.includes('a')) this.phase = 'choose';
      return null;
    }
    const game = this.game!;
    game.step(dt, this.role === 'baby' ? hands : NONE, this.role === 'mommy' ? hands : NONE);
    if (!game.state.winner) return null;
    this.phase = 'over';
    this.since = 0;
    return this.won ? 'won' : 'lost';
  }
}
