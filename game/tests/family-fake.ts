/** Stands in for the rules of the house game until the real ones are merged: both walk, mess, clean, grab and wriggle, no more. */
import { DURATION, HALF, MESS_LIST, MESSES, PIECES, POINTS, REACH, RUSH_AT, TAKES, WRIGGLES, type FamilyState, type Hands, type Mess, type Parent, type Role, type SaidWhat, type Spot } from '../src/family/house.ts';

type Seat = 'player' | 'computer';
const NONE: Hands = { pressed: [], held: [], move: { x: 0, z: 0 } };

const RATTLES = 4;
/** How far it flies, m. */
const THROW = 2.5;
function rattleLands(from: Spot): Spot {
  const toMiddle = Math.hypot(from.x, from.z) > 0.3 ? Math.atan2(-from.x, -from.z) : Math.PI / 2;
  const free = (p: Spot) => Math.abs(p.x) < HALF.x - 0.2 && Math.abs(p.z) < HALF.z - 0.2 &&
    !Object.values(PIECES).some((s) => !s.hide && Math.abs(p.x - s.x) < s.w / 2 + 0.1 && Math.abs(p.z - s.z) < s.d / 2 + 0.1);
  for (const turn of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.2, -2.2, 3.1]) {
    const a = toMiddle + turn, p = { x: from.x + THROW * Math.sin(a), z: from.z + THROW * Math.cos(a) };
    if (free(p)) return p;
  }
  return { x: 0, z: -1.2 };
}

class FakeGame {
  readonly state: FamilyState;
  private seats: Record<Role, Seat>;
  private wriggled = 0;
  constructor(o: { random: () => number; baby: Seat; adult: Seat; parent: Parent; hard: boolean }) {
    this.seats = { baby: o.baby, parent: o.adult };
    this.state = {
      left: DURATION, happy: 50, rush: false, parent: o.parent, baby: { x: -2.5, z: -1, does: 'still' }, adult: { x: 2, z: -1.5, does: 'still' },
      messes: Object.fromEntries(MESS_LIST.map((m) => [m, false])) as Record<Mess, boolean>,
      progress: { baby: 0, adult: 0 }, wait: { scoot: 0, boo: 0, rattle: 0 }, rattle: null, said: null, winner: null,
    };
  }
  seat(role: Role, by: Seat): void {
    this.seats[role] = by;
  }
  private say(what: SaidWhat): void {
    const s = this.state;
    s.said = { n: (s.said?.n ?? 0) + 1, what };
    s.happy = Math.max(0, Math.min(100, s.happy + POINTS[what]));
  }
  step(dt: number, babyHands: Hands, adultHands: Hands): void {
    const s = this.state, { baby, adult } = s;
    if (s.winner) return;
    const b = this.seats.baby === 'player' ? babyHands : NONE, p = this.seats.parent === 'player' ? adultHands : NONE;
    s.left = Math.max(0, s.left - dt);
    s.rush = s.left <= RUSH_AT;
    const go = (at: { x: number; z: number }, h: Hands, speed: number) => {
      at.x = Math.max(-4.2, Math.min(4.2, at.x + h.move.x * speed * dt));
      at.z = Math.max(-3.2, Math.min(3.2, at.z + h.move.z * speed * dt));
      return Math.hypot(h.move.x, h.move.z) > 0.01;
    };
    const near = (at: { x: number; z: number }) => MESS_LIST.find((m) => Math.hypot(at.x - MESSES[m].x, at.z - MESSES[m].z) < REACH.mess);
    const walks = go(adult, p, 2.1);
    adult.does = baby.does === 'caught' ? 'carry' : walks ? 'walk' : 'still';
    if (baby.does === 'caught') {
      Object.assign(baby, { x: adult.x, z: adult.z });
      this.wriggled += b.pressed.length;
      s.progress.baby = this.wriggled / WRIGGLES;
      if (this.wriggled >= WRIGGLES) {
        baby.does = 'still';
        this.say('wriggled');
      }
    } else {
      const at = near(baby);
      baby.does = go(baby, b, 1.7) ? 'crawl' : 'still';
      if (at && !s.messes[at] && b.held.includes('a')) {
        baby.does = 'mess';
        if ((s.progress.baby += dt / TAKES.mess) >= 1) {
          s.messes[at] = true;
          this.say('mess');
        }
      } else s.progress.baby = 0;
      if (p.pressed.includes('a') && Math.hypot(baby.x - adult.x, baby.z - adult.z) < REACH.grab) {
        baby.does = 'caught';
        this.wriggled = 0;
        this.say('caught');
      }
    }
    if (s.happy <= 0) s.winner = 'baby';
    else if (s.happy >= 100) s.winner = 'parent';
    else if (s.left === 0) s.winner = s.happy >= 50 ? 'parent' : 'baby';
  }
}

/** The real rules as soon as they know the new game. */
export async function rulesOrFake(original: () => Promise<unknown>): Promise<object> {
  const real = (await original()) as { FamilyGame: typeof FakeGame };
  const made = new real.FamilyGame({ random: () => 0.5, baby: 'player', adult: 'player', parent: 'mommy', hard: false });
  return 'adult' in made.state ? real : { ...real, FamilyGame: FakeGame, RATTLES, rattleLands };
}
