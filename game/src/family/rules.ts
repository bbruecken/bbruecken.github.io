/**
 * The rules of "Catch That Baby!" and its computer players. Only the given random function decides, and no clock is read:
 * the same steps give the same game again. The computer parent is told only what its screen would show (`Sight`).
 */
import {
  DURATION, GIGGLES_AFTER, HALF, HIDES, MESS_LIST, MESSES, PIECES, POINTS, RADIUS, REACH, RUSH_AT, TAKES, WAITS, WRIGGLES,
  hiddenUnder, inSight,
  type FamilyButton, type FamilyState, type Hands, type Mess, type Parent, type Piece, type PieceName, type Role, type SaidWhat, type Spot,
} from './house.ts';

export type { FamilyButton, FamilyState, Hands, Role } from './house.ts';

export interface FamilyOptions {
  random: () => number;
  baby: 'player' | 'computer';
  adult: 'player' | 'computer';
  parent: Parent;
  hard: boolean;
}

/** m/s; the last seconds are quicker for both. */
export const SPEED = { baby: 1.7, parent: 2.1, scoot: 3.7, carry: 1.8, rush: 1.15 } as const;
/** After the high chair, or after wriggling free, the baby cannot be caught for so long, s. */
export const GRACE = 1.5;
/** How long a thrown rattle rattles and a giggle lasts, s, and how far the rattle flies, m. */
export const RATTLES = 3, GIGGLE = 1.2, THROW = 2.5;
/** Out from under for so long, and the same place counts as a new one, s. */
const FORGOTTEN = 2;
/** The parent plays peek-a-boo for less time than the baby laughs: room to get nearer, s. */
const BOO_TAKES = 0.5;
/** How near the middle of a mess one slips, how far off it one has left it, m, and how slowly one may walk through, m/s. */
const SLIP_NEAR = 0.38, SLIP_OFF = 0.65, SLIP_SPEED = 1.3;
/** A baby that gets this much farther away during a grab is gone, m. */
const GRAB_SLACK = 0.1;
/** Quickness of starting, turning and stopping, 1/s. */
const AGILE = 11;
/** Longest piece of time worked out at once, s, and longest way, m: less than any radius, so nobody goes through a thing. */
const TICK = 0.05, HOP = 0.08;
const EPS = 1e-6;

const NOTHING: Hands = { pressed: [], held: [], move: { x: 0, z: 0 } };
const ALL: readonly Piece[] = Object.values(PIECES);
const SOLID: Record<Role, readonly Piece[]> = { parent: ALL, baby: ALL.filter((p) => !p.hide) };

/** Not Math.hypot, which is many times slower: this is asked thousands of times a second. */
const long = (x: number, z: number): number => Math.sqrt(x * x + z * z);
const far = (a: Spot, b: Spot): number => long(a.x - b.x, a.z - b.z);
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const at = (p: Spot): Spot => ({ x: p.x, z: p.z });
/** From a spot to the edge of a piece, m; 0 inside. */
const toPiece = (p: Spot, s: Piece): number =>
  long(Math.max(0, Math.abs(p.x - s.x) - s.w / 2), Math.max(0, Math.abs(p.z - s.z) - s.d / 2));

/** Whether somebody of this size fits here. */
export function fits(p: Spot, r: number, solid: readonly Piece[] = ALL): boolean {
  if (Math.abs(p.x) > HALF.x - r + EPS || Math.abs(p.z) > HALF.z - r + EPS) return false;
  for (const s of solid) if (toPiece(p, s) < r - EPS) return false;
  return true;
}

/** The nearest free floor, not under anything either. */
export function freeFloor(p: Spot, r: number): Spot {
  const from = { x: clamp(p.x, r - HALF.x, HALF.x - r), z: clamp(p.z, r - HALF.z, HALF.z - r) };
  if (fits(from, r)) return from;
  for (let ring = 0.05; ring < 9; ring += 0.05) {
    for (let k = 0; k < 24; k++) {
      const q = { x: from.x + Math.cos(k * Math.PI / 12) * ring, z: from.z + Math.sin(k * Math.PI / 12) * ring };
      if (fits(q, r)) return q;
    }
  }
  return { x: 0, z: -1.5 };
}

/** Where a rattle thrown from here lands: across the middle of the room. Only the baby's place decides, so a guest can tell too. */
export function rattleLands(p: Spot): Spot {
  const d = long(p.x, p.z);
  const way = d < 0.05 ? { x: 1, z: 0 } : { x: -p.x / d, z: -p.z / d };
  return freeFloor({ x: p.x + way.x * THROW, z: p.z + way.z * THROW }, RADIUS.baby);
}

/** Moves somebody, sliding along what is in the way. They always end where they fit. */
function slide(p: Spot, dx: number, dz: number, r: number, solid: readonly Piece[]): void {
  const hops = Math.max(1, Math.ceil(long(dx, dz) / HOP));
  for (let i = 0; i < hops; i++) {
    const q = { x: p.x + dx / hops, z: p.z + dz / hops };
    for (let round = 0; round < 3 && !fits(q, r, solid); round++) {
      q.x = clamp(q.x, r - HALF.x, HALF.x - r);
      q.z = clamp(q.z, r - HALF.z, HALF.z - r);
      for (const s of solid) {
        const nx = clamp(q.x, s.x - s.w / 2, s.x + s.w / 2), nz = clamp(q.z, s.z - s.d / 2, s.z + s.d / 2);
        const d = long(q.x - nx, q.z - nz);
        if (d >= r || d === 0) continue;
        q.x = nx + (q.x - nx) / d * r;
        q.z = nz + (q.z - nz) / d * r;
      }
    }
    const next = fits(q, r, solid) ? q : [{ x: q.x, z: p.z }, { x: p.x, z: q.z }].find((w) => fits(w, r, solid));
    if (!next) return;
    p.x = next.x;
    p.z = next.z;
  }
}

/** Runs one game. The state is the whole of what is shown and sent. */
export class FamilyGame {
  readonly state: FamilyState;
  private readonly seats: Record<Role, 'player' | 'computer'>;
  private readonly minds: { baby: ComputerBaby; parent: ComputerParent };
  private gone = 0;
  private saidCount = 0;

  private readonly babyGo: Spot = { x: 0, z: 0 };
  private readonly adultGo: Spot = { x: 0, z: 0 };
  /** Where the baby faces, for a scoot without the stick. */
  private facing: Spot = { x: 0, z: -1 };
  private where: 'free' | 'carried' | 'seated' = 'free';
  private seatedLeft = 0;
  private grace = 0;
  private scoot = 0;
  private laugh = 0;
  private giggle = 0;
  private making: { mess: Mess; done: number } | null = null;
  private wriggles = 0;
  /** Under what the baby hides or hid last, for how long, how long it has been out, and for which place it was paid last. */
  private hide: { piece: PieceName | null; time: number; out: number; paid: PieceName | null } = { piece: null, time: 0, out: 0, paid: null };

  private busy: { does: 'grab' | 'peek' | 'boo' | 'slip'; left: number; total: number; piece?: PieceName } | null = null;
  private cleaning: { mess: Mess; done: number } | null = null;
  private peekWait = 0;
  /** Messes the parent is standing in, and has slipped on or stepped into with care. */
  private readonly standsIn = new Set<Mess>();

  constructor(o: FamilyOptions) {
    this.seats = { baby: o.baby, parent: o.adult };
    this.minds = { baby: new ComputerBaby(o.random, o.hard), parent: new ComputerParent(o.random, o.hard) };
    this.state = {
      left: DURATION, happy: 50, rush: false, parent: o.parent,
      baby: { x: -1.9, z: -1, does: 'still' },
      adult: { x: 2, z: 1.5, does: 'still' },
      messes: Object.fromEntries(MESS_LIST.map((m) => [m, false])) as Record<Mess, boolean>,
      progress: { baby: 0, adult: 0 },
      wait: { scoot: 0, boo: 0, rattle: 0 },
      rattle: null, said: null, winner: null,
    };
  }

  /** Somebody left or joined. */
  seat(role: Role, by: 'player' | 'computer'): void {
    if (this.seats[role] === by) return;
    this.seats[role] = by;
    this.minds[role].reset();
  }

  step(dt: number, baby: Hands, adult: Hands): void {
    if (!(dt > 0)) return;
    const ticks = Math.ceil(dt / TICK - EPS);
    for (let i = 0; i < ticks && this.state.winner === null; i++) {
      const later = i > 0;
      this.tick(dt / ticks, later ? { ...baby, pressed: [] } : baby, later ? { ...adult, pressed: [] } : adult);
    }
  }

  private tick(h: number, babyHands: Hands, adultHands: Hands): void {
    const s = this.state;
    this.gone += h;
    s.left = Math.max(0, DURATION - this.gone);
    if (s.left < EPS) s.left = 0;
    s.rush = s.left <= RUSH_AT;
    const down = (v: number): number => (v - h > EPS ? v - h : 0);
    s.wait.scoot = down(s.wait.scoot);
    s.wait.boo = down(s.wait.boo);
    s.wait.rattle = down(s.wait.rattle);
    this.peekWait = down(this.peekWait);
    this.grace = down(this.grace);
    if (s.rattle) {
      s.rattle.left = down(s.rattle.left);
      if (s.rattle.left === 0) s.rattle = null;
    }

    const b = this.seats.baby === 'computer' ? this.minds.baby.hands(h, s) : babyHands;
    const a = this.seats.parent === 'computer' ? this.minds.parent.hands(h, sightOf(s)) : adultHands;
    this.stepBaby(h, b);
    this.stepAdult(h, a);
    this.show();

    if (s.happy <= 0) s.winner = 'baby';
    else if (s.happy >= 100) s.winner = 'parent';
    else if (s.left === 0) s.winner = s.happy >= 50 ? 'parent' : 'baby';
  }

  private stepBaby(h: number, hands: Hands): void {
    const s = this.state, baby = s.baby;
    if (this.where === 'carried') {
      this.wriggles += hands.pressed.length;
      if (this.wriggles >= WRIGGLES) {
        this.say('wriggled');
        this.release(s.adult);
      }
      return;
    }
    if (this.where === 'seated') {
      this.seatedLeft -= h;
      if (this.seatedLeft <= EPS) {
        // Down on the side away from the parent.
        const c = PIECES.highchair;
        const sides = [{ x: c.x, z: c.z - 0.6 }, { x: c.x - 0.6, z: c.z }, { x: c.x + 0.6, z: c.z }];
        this.release(sides.reduce((best, o) => (far(o, s.adult) > far(best, s.adult) ? o : best)));
      }
      return;
    }

    this.scoot = Math.max(0, this.scoot - h);
    this.laugh = Math.max(0, this.laugh - h);
    const laughing = this.laugh > EPS;
    const stick = stickOf(hands);
    if (!laughing) {
      if (hands.pressed.includes('r') && s.wait.scoot === 0) {
        this.scoot = TAKES.scoot;
        s.wait.scoot = WAITS.scoot;
        this.making = null;
        if (stick.x || stick.z) this.facing = unit(stick);
      }
      if (hands.pressed.includes('x') && s.wait.rattle === 0) {
        s.rattle = { ...rattleLands(baby), left: RATTLES };
        s.wait.rattle = WAITS.rattle;
      }
    }

    // The nearest thing to get into, for as long as A is held. Crawling stops meanwhile.
    const mess = !laughing && this.scoot <= EPS && hands.held.includes('a') && !hiddenUnder(baby)
      ? nearestMess(baby, (m) => !s.messes[m]) : null;
    if (!mess) this.making = null;
    else {
      if (this.making?.mess !== mess) this.making = { mess, done: 0 };
      this.making.done += h;
      if (this.making.done >= TAKES.mess - EPS) {
        s.messes[mess] = true;
        this.making = null;
        this.hide.paid = null;
        this.say('mess');
      }
    }

    const quick = s.rush ? SPEED.rush : 1;
    const scooting = this.scoot > EPS;
    if (scooting && (stick.x || stick.z)) this.facing = unit(stick);
    const want = laughing || mess ? { x: 0, z: 0 }
      : scooting ? { x: this.facing.x * SPEED.scoot, z: this.facing.z * SPEED.scoot }
        : { x: stick.x * SPEED.baby * quick, z: stick.z * SPEED.baby * quick };
    walk(baby, this.babyGo, want, h, RADIUS.baby, SOLID.baby);
    if (speed(this.babyGo) > 0.3) this.facing = unit(this.babyGo);
    this.stepHiding(h);
  }

  private stepHiding(h: number): void {
    const under = hiddenUnder(this.state.baby), hide = this.hide;
    if (!under) {
      this.giggle = 0;
      hide.out += h;
      if (hide.out > FORGOTTEN) hide.piece = null;
      return;
    }
    hide.out = 0;
    if (under !== hide.piece) {
      hide.piece = under;
      hide.time = 0;
      this.giggle = 0;
    }
    if (this.giggle > 0) {
      this.giggle = Math.max(0, this.giggle - h);
      return;
    }
    hide.time += h;
    if (hide.time < GIGGLES_AFTER - EPS) return;
    this.giggle = GIGGLE;
    hide.time = 0;
    // All that time and not found: paid once, until it has hidden elsewhere or got into something.
    if (hide.paid !== under) this.say('hidden');
    hide.paid = under;
  }

  /** The baby is on the floor again and has a moment to get away. */
  private release(from: Spot): void {
    Object.assign(this.state.baby, freeFloor(from, RADIUS.baby));
    this.where = 'free';
    this.grace = GRACE;
    this.babyGo.x = this.babyGo.z = 0;
  }

  private take(what: 'caught' | 'found'): void {
    this.where = 'carried';
    this.wriggles = 0;
    this.making = null;
    this.scoot = this.laugh = this.giggle = 0;
    this.hide.piece = this.hide.paid = null;
    this.babyGo.x = this.babyGo.z = 0;
    Object.assign(this.state.baby, at(this.state.adult));
    this.say(what);
  }

  private canGrab(slack = 0): boolean {
    const s = this.state;
    return this.where === 'free' && this.grace === 0 && !hiddenUnder(s.baby) && far(s.adult, s.baby) <= REACH.grab + slack;
  }

  private stepAdult(h: number, hands: Hands): void {
    const s = this.state, adult = s.adult;
    if (this.busy) {
      this.busy.left -= h;
      if (this.busy.left <= EPS) this.finish();
    }
    const carrying = this.where === 'carried';
    if (!this.busy && !carrying) this.begin(hands);

    // Mopping: as long as A is held near a mess, standing still.
    const mess = !this.busy && !carrying && hands.held.includes('a') ? nearestMess(adult, (m) => s.messes[m]) : null;
    if (!mess) this.cleaning = null;
    else {
      if (this.cleaning?.mess !== mess) this.cleaning = { mess, done: 0 };
      this.cleaning.done += h;
      if (this.cleaning.done >= TAKES.clean - EPS) {
        s.messes[mess] = false;
        this.cleaning = null;
        this.say('cleaned');
      }
    }

    const does = this.busy?.does;
    if (does === 'slip') {
      // Nothing to hold on to: the feet go on by themselves.
      const fade = Math.exp(-3 * h);
      walk(adult, this.adultGo, { x: this.adultGo.x * fade, z: this.adultGo.z * fade }, h, RADIUS.parent, SOLID.parent);
    } else {
      const stick = stickOf(hands);
      const quick = mess || does === 'peek' || does === 'boo' ? 0 : (carrying ? SPEED.carry : SPEED.parent) * (s.rush ? SPEED.rush : 1);
      walk(adult, this.adultGo, { x: stick.x * quick, z: stick.z * quick }, h, RADIUS.parent, SOLID.parent);
      this.stepSlip();
    }

    if (this.where === 'carried') {
      Object.assign(s.baby, at(adult));
      if (far(adult, PIECES.highchair) <= REACH.chair) {
        this.where = 'seated';
        this.seatedLeft = TAKES.seated;
        Object.assign(s.baby, { x: PIECES.highchair.x, z: PIECES.highchair.z });
        this.say('seated');
      }
    }
  }

  /** What a press of a button starts. */
  private begin(hands: Hands): void {
    const s = this.state;
    const start = (does: 'grab' | 'peek' | 'boo', total: number, piece?: PieceName): void => {
      this.busy = { does, left: total, total, ...(piece ? { piece } : {}) };
    };
    if (hands.pressed.includes('a') && this.canGrab()) return start('grab', TAKES.grab);
    if (hands.pressed.includes('b') && this.peekWait === 0) {
      const near = HIDES.filter((n) => toPiece(s.adult, PIECES[n]) <= REACH.peek)
        .sort((m, n) => toPiece(s.adult, PIECES[m]) - toPiece(s.adult, PIECES[n]))[0];
      if (near) return start('peek', TAKES.peek, near);
    }
    if (hands.pressed.includes('y') && s.wait.boo === 0) {
      s.wait.boo = WAITS.boo;
      if (this.where === 'free' && !hiddenUnder(s.baby) && far(s.adult, s.baby) <= REACH.boo) {
        this.laugh = TAKES.boo;
        this.scoot = 0;
        this.making = null;
        this.say('boo');
      }
      start('boo', BOO_TAKES);
    }
  }

  private finish(): void {
    const b = this.busy!;
    if (b.does === 'peek' && b.piece) {
      const there = this.where === 'free' && hiddenUnder(this.state.baby) === b.piece;
      // Just out of the high chair and already under here: look on until it may be caught, rather than say nobody is there.
      if (there && this.grace > 0) return;
      this.peekWait = WAITS.peek;
      if (there) this.take('found');
      else this.say('nobody');
    }
    if (b.does === 'grab' && this.canGrab(GRAB_SLACK)) this.take('caught');
    this.busy = null;
  }

  private stepSlip(): void {
    const s = this.state;
    for (const m of MESS_LIST) {
      const d = far(s.adult, MESSES[m]);
      if (!s.messes[m] || d > SLIP_OFF) this.standsIn.delete(m);
      else if (d < SLIP_NEAR && !this.standsIn.has(m)) {
        this.standsIn.add(m);
        // With a baby on the arm one minds one's step.
        if (this.where === 'carried' || speed(this.adultGo) < SLIP_SPEED) continue;
        this.busy = { does: 'slip', left: TAKES.slip, total: TAKES.slip };
        this.say('slipped');
      }
    }
  }

  /** What both are seen to do. */
  private show(): void {
    const s = this.state;
    s.baby.does = this.where === 'carried' ? 'caught' : this.where === 'seated' ? 'seated'
      : this.laugh > EPS ? 'laugh' : this.giggle > 0 ? 'giggle' : this.scoot > EPS ? 'scoot'
        : this.making ? 'mess' : speed(this.babyGo) > 0.15 ? 'crawl' : 'still';
    s.adult.does = this.busy ? this.busy.does : this.where === 'carried' ? 'carry' : this.cleaning ? 'clean'
      : speed(this.adultGo) > 0.15 ? 'walk' : 'still';
    s.progress.baby = this.where === 'carried' ? Math.min(1, this.wriggles / WRIGGLES) : this.making ? this.making.done / TAKES.mess : 0;
    s.progress.adult = this.cleaning ? this.cleaning.done / TAKES.clean
      : this.busy?.does === 'peek' ? clamp(1 - this.busy.left / this.busy.total, 0, 1) : 0;
  }

  private say(what: SaidWhat): void {
    this.state.said = { n: ++this.saidCount, what };
    this.state.happy = clamp(this.state.happy + POINTS[what], 0, 100);
  }
}

const speed = (v: Spot): number => long(v.x, v.z);
const unit = (v: Spot): Spot => { const l = speed(v) || 1; return { x: v.x / l, z: v.z / l }; };
/** The stick, never longer than 1. */
const stickOf = (h: Hands): Spot => (speed(h.move) > 1 ? unit(h.move) : h.move);

const nearestMess = (p: Spot, ok: (m: Mess) => boolean): Mess | null => {
  let best: Mess | null = null;
  for (const m of MESS_LIST) {
    if (ok(m) && far(p, MESSES[m]) <= REACH.mess && (!best || far(p, MESSES[m]) < far(p, MESSES[best]))) best = m;
  }
  return best;
};

/** Gets up to speed smoothly and moves; running against something takes the speed out of that direction. */
function walk(p: Spot, go: Spot, want: Spot, h: number, r: number, solid: readonly Piece[]): void {
  const ease = 1 - Math.exp(-AGILE * h);
  go.x += (want.x - go.x) * ease;
  go.z += (want.z - go.z) * ease;
  if (speed(go) < 0.01) { go.x = go.z = 0; return; }
  const from = at(p);
  slide(p, go.x * h, go.z * h, r, solid);
  go.x = (p.x - from.x) / h;
  go.z = (p.z - from.z) / h;
}

// ---- The computer players. They hold a pad like anybody else. ----

/** Ways round the furniture: straight from corner to corner, worked out once. */
class Ways {
  private readonly blocks: { x0: number; x1: number; z0: number; z1: number }[];
  private readonly corners: Spot[] = [];
  private readonly length: number[][];
  private readonly next: number[][];
  private readonly x: number;
  private readonly z: number;

  constructor(r: number, solid: readonly Piece[]) {
    const wide = r + 0.01;
    this.x = HALF.x - r;
    this.z = HALF.z - r;
    this.blocks = solid.map((s) => ({ x0: s.x - s.w / 2 - wide, x1: s.x + s.w / 2 + wide, z0: s.z - s.d / 2 - wide, z1: s.z + s.d / 2 + wide }));
    for (const b of this.blocks) {
      for (const x of [b.x0 - 0.05, b.x1 + 0.05]) {
        for (const z of [b.z0 - 0.05, b.z1 + 0.05]) {
          const c = { x: clamp(x, -this.x, this.x), z: clamp(z, -this.z, this.z) };
          if (this.open(c)) this.corners.push(c);
        }
      }
    }
    const n = this.corners.length;
    this.length = this.corners.map((a) => this.corners.map((b) => (this.straight(a, b) ? far(a, b) : Infinity)));
    this.next = this.corners.map(() => this.corners.map((_, j) => j));
    for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const d = this.length[i]![k]! + this.length[k]![j]!;
      if (d < this.length[i]![j]! - EPS) {
        this.length[i]![j] = d;
        this.next[i]![j] = this.next[i]![k]!;
      }
    }
  }

  private open(p: Spot): boolean {
    return !this.blocks.some((b) => p.x > b.x0 + EPS && p.x < b.x1 - EPS && p.z > b.z0 + EPS && p.z < b.z1 - EPS);
  }

  private straight(a: Spot, b: Spot): boolean {
    const dx = b.x - a.x, dz = b.z - a.z;
    for (const k of this.blocks) {
      // Most are quickly seen to be out of the way.
      if (Math.max(a.x, b.x) <= k.x0 + EPS || Math.min(a.x, b.x) >= k.x1 - EPS
        || Math.max(a.z, b.z) <= k.z0 + EPS || Math.min(a.z, b.z) >= k.z1 - EPS) continue;
      let t0 = 0, t1 = 1;
      if (Math.abs(dx) >= EPS) {
        const p = (k.x0 - a.x) / dx, q = (k.x1 - a.x) / dx;
        t0 = Math.max(t0, Math.min(p, q));
        t1 = Math.min(t1, Math.max(p, q));
      }
      if (Math.abs(dz) >= EPS) {
        const p = (k.z0 - a.z) / dz, q = (k.z1 - a.z) / dz;
        t0 = Math.max(t0, Math.min(p, q));
        t1 = Math.min(t1, Math.max(p, q));
      }
      if (t1 - t0 > EPS) return false;
    }
    return true;
  }

  /** The nearest spot one can stand on. */
  stand(p: Spot): Spot {
    const q = { x: clamp(p.x, -this.x, this.x), z: clamp(p.z, -this.z, this.z) };
    if (this.open(q)) return q;
    let best: Spot | null = null;
    for (const b of this.blocks) {
      for (const o of [{ x: b.x0, z: q.z }, { x: b.x1, z: q.z }, { x: q.x, z: b.z0 }, { x: q.x, z: b.z1 }]) {
        if (Math.abs(o.x) <= this.x && Math.abs(o.z) <= this.z && this.open(o) && (!best || far(o, q) < far(best, q))) best = o;
      }
    }
    return best ?? this.corners.reduce((m, c) => (far(c, q) < far(m, q) ? c : m));
  }

  /** How far it is, and where to walk first. */
  to(from: Spot, goal: Spot): { far: number; first: Spot } {
    const a = this.stand(from), b = this.stand(goal);
    if (this.straight(a, b)) return { far: far(a, b), first: b };
    let best = { far: Infinity, first: b };
    const last = this.corners.map((c) => (this.straight(c, b) ? far(c, b) : Infinity));
    this.corners.forEach((c, i) => {
      if (!this.straight(a, c)) return;
      const d0 = far(a, c);
      for (let j = 0; j < last.length; j++) {
        const d = d0 + this.length[i]![j]! + last[j]!;
        if (d >= best.far) continue;
        // As good as at this corner: on to the one after it.
        best = { far: d, first: d0 > 0.12 ? c : i === j ? b : this.corners[this.next[i]![j]!]! };
      }
    });
    return best;
  }
}
const WAYS = { baby: new Ways(RADIUS.baby, SOLID.baby), parent: new Ways(RADIUS.parent, SOLID.parent) };

/** All the computer parent gets to know: what its screen shows. A hidden baby is simply not there. */
export type Sight = Pick<FamilyState, 'rush' | 'happy' | 'adult' | 'messes' | 'rattle'> & { baby: FamilyState['baby'] | null; booWait: number };
export const sightOf = (s: FamilyState): Sight => ({
  rush: s.rush, happy: s.happy, adult: s.adult, messes: s.messes, rattle: s.rattle, booWait: s.wait.boo, baby: inSight(s) ? s.baby : null,
});

/** A thumb on a stick: it turns gradually, a little off at times, and looks for the way again only now and then. */
class Thumb {
  private readonly stick: Spot = { x: 0, z: 0 };
  private first: Spot | null = null;
  private goal: Spot | null = null;
  private look = 0;
  private off = 0;
  private offWait = 0;
  constructor(private readonly random: () => number, private readonly ways: Ways) {}

  reset(): void { this.first = this.goal = null; this.stick.x = this.stick.z = 0; }

  /** Pushes toward a goal; with none, lets go. Near enough counts as there. */
  push(h: number, from: Spot, goal: Spot | null, near: number, strength: number): Spot {
    let x = 0, z = 0;
    this.look -= h;
    this.offWait -= h;
    if (this.offWait <= 0) {
      this.offWait = 0.4 + this.random() * 0.6;
      this.off = (this.random() - 0.5) * 0.4;
    }
    if (goal && far(from, goal) > near) {
      if (!this.first || !this.goal || this.look <= 0 || far(goal, this.goal) > 0.4 || far(from, this.first) < 0.12) {
        this.first = this.ways.to(from, goal).first;
        this.goal = at(goal);
        this.look = 0.2;
      }
      const d = far(from, this.first);
      if (d > 0.03) {
        // Steady close to a corner, a bit off in the open.
        const turn = d > 0.8 ? this.off : 0, cos = Math.cos(turn), sin = Math.sin(turn);
        const ux = (this.first.x - from.x) / d, uz = (this.first.z - from.z) / d;
        x = (ux * cos - uz * sin) * strength;
        z = (ux * sin + uz * cos) * strength;
      }
    } else this.first = null;
    const ease = 1 - Math.exp(-14 * h);
    this.stick.x += (x - this.stick.x) * ease;
    this.stick.z += (z - this.stick.z) * ease;
    return speed(this.stick) < 0.04 ? { x: 0, z: 0 } : at(this.stick);
  }
}

/** Times in s, ways in m, the rest chances from 0 to 1. Easy is for small children. */
const PARENT_MIND = {
  easy: { react: [0.35, 0.75], glance: 0.4, strength: 0.82, lost: 0.6, fooled: 0.8, careful: 0.5, patience: 3, rest: [4, 7], boo: [1.5, 5], pause: [0.4, 1.1] },
  hard: { react: [0.16, 0.36], glance: 0.18, strength: 0.97, lost: 0.5, fooled: 0.6, careful: 0.8, patience: 4, rest: [3, 5.5], boo: [0.8, 4], pause: [0.1, 0.4] },
} as const;

/** How much an easy computer player holds back, 0 to 1: the better it stands the more, as one does with a small child. */
const holdsBack = (ahead: number): number => clamp((ahead + 12) / 20, 0, 1);

/** Thinking about what to do next they stroll on slowly, rather than stand there. */
const DAWDLE = 0.35;

type Errand =
  | { kind: 'chase' } | { kind: 'clean'; mess: Mess } | { kind: 'look'; piece: PieceName }
  | { kind: 'rattle' } | { kind: 'stroll'; to: Spot };

/** Chases what it sees, looks where the baby went out of sight, falls for rattles, and tidies up between. */
class ComputerParent {
  private readonly mind;
  private readonly thumb: Thumb;
  private errand: Errand = { kind: 'stroll', to: { x: 1, z: -1.5 } };
  private decide = 0;
  private pause = 0;
  /** Where it last took note of the baby, and which way that was going. */
  private known: (Spot & { vx: number; vz: number }) | null = null;
  private glance = 0;
  private unseen = 0;
  private lastPlace: Spot | null = null;
  private guess: PieceName | null = null;
  private readonly looked = new Set<PieceName>();
  private wasPeeking = false;
  private grace = 0;
  private chased = 0;
  private tired = 0;
  private rest = 3;
  private grabWait = 0;
  private booWait = 0;
  private pressWait = 0;
  private heard = false;
  private fooled = false;
  private careful = true;
  private ease = 0;

  constructor(private readonly random: () => number, private readonly hard: boolean) {
    this.mind = PARENT_MIND[hard ? 'hard' : 'easy'];
    this.thumb = new Thumb(random, WAYS.parent);
    this.reset();
  }

  private between(r: readonly [number, number]): number { return r[0] + this.random() * (r[1] - r[0]); }

  reset(): void {
    this.thumb.reset();
    this.known = this.lastPlace = null;
    this.guess = null;
    this.looked.clear();
    this.errand = { kind: 'stroll', to: { x: 1, z: -1.5 } };
    this.decide = this.pause = 0.3 + this.random() * 0.7;
    this.unseen = this.grace = this.chased = this.tired = 0;
    this.grabWait = this.between(this.mind.react);
    this.booWait = this.between(this.mind.boo);
  }

  hands(h: number, s: Sight): Hands {
    this.decide -= h;
    this.pause -= h;
    this.pressWait -= h;
    this.tired -= h;
    this.grace -= h;
    this.ease = this.hard ? 0 : holdsBack(s.happy - 48);
    this.watch(h, s);

    const me = s.adult;
    if (me.does === 'carry') {
      this.decide = 0;
      const c = PIECES.highchair;
      return { ...NOTHING, move: this.walk(h, s, { x: c.x, z: c.z - 0.65 }, 0.1) };
    }
    if (me.does === 'peek') this.wasPeeking = true;
    else if (this.wasPeeking) {
      // Nobody there: not here again until the baby has been seen.
      this.wasPeeking = false;
      if (this.errand.kind === 'look') this.looked.add(this.errand.piece);
      this.guess = null;
      this.decide = 0;
      this.pause = this.between(this.mind.pause);
    }
    if (me.does === 'slip' || me.does === 'peek' || me.does === 'boo') return { ...NOTHING, move: this.thumb.push(h, me, null, 0, 0) };
    if (this.decide <= 0 || !this.stillOn(s)) this.choose(s);
    return this.run(h, s);
  }

  private watch(h: number, s: Sight): void {
    const b = s.baby;
    if (s.rattle && !this.heard) this.fooled = this.random() < this.mind.fooled;
    this.heard = s.rattle !== null;
    if (b) {
      if (b.does === 'caught' || b.does === 'seated') {
        this.grace = GRACE;
        this.chased = 0;
        // Done for the moment: tidies up first, as people do.
        if (b.does === 'seated') this.tired = this.rest + this.ease * 4;
        else this.rest = this.between(this.mind.rest);
      }
      this.unseen = 0;
      this.looked.clear();
      this.glance -= h;
      if (this.glance <= 0 || !this.known) {
        const was = this.known, gone = this.mind.glance;
        this.known = { x: b.x, z: b.z, vx: was ? (b.x - was.x) / gone : 0, vz: was ? (b.z - was.z) / gone : 0 };
        this.glance = gone;
      }
      this.lastPlace = at(b);
      this.guess = hiddenUnder(b);
      return;
    }
    if (this.unseen === 0 && this.lastPlace) {
      // Just gone from sight: under what is nearest there, unless it was not paying attention.
      const from = this.lastPlace;
      this.guess = this.random() < this.mind.lost ? null
        : [...HIDES].sort((m, n) => toPiece(from, PIECES[m]) - toPiece(from, PIECES[n]))[0]!;
      this.known = null;
      this.decide = Math.min(this.decide, this.between(this.mind.react));
    }
    this.unseen += h;
  }

  private stillOn(s: Sight): boolean {
    const e = this.errand;
    if (e.kind === 'chase') return s.baby !== null && s.baby.does !== 'seated' && !hiddenUnder(s.baby);
    if (e.kind === 'clean') return s.messes[e.mess];
    if (e.kind === 'rattle') return s.rattle !== null;
    if (e.kind === 'look') return !this.looked.has(e.piece) && (s.baby === null || hiddenUnder(s.baby) === e.piece);
    return true;
  }

  /** Weighs what there is to do; the present errand has the edge, so it does not dither. */
  private choose(s: Sight): void {
    const me = s.adult, options: { errand: Errand; worth: number }[] = [];
    const way = (p: Spot): number => WAYS.parent.to(me, p).far;
    const b = s.baby;
    if (b && this.known && b.does !== 'seated' && b.does !== 'caught' && !hiddenUnder(b)) {
      options.push({ errand: { kind: 'chase' }, worth: 9.5 - way(this.known) * 0.9 + (b.does === 'mess' ? 2 : 0) - (this.tired > 0 ? 7 : 0) - this.ease * 2 });
    }
    for (const mess of MESS_LIST) {
      if (s.messes[mess]) options.push({ errand: { kind: 'clean', mess }, worth: 7 - way(MESSES[mess]) * 0.9 });
    }
    if (this.guess) options.push({ errand: { kind: 'look', piece: this.guess }, worth: 9 - way(PIECES[this.guess]) * 0.8 - (this.tired > 0 ? 6 : 0) });
    else if (!b && this.unseen > 2.5) {
      for (const piece of HIDES) {
        if (!this.looked.has(piece)) options.push({ errand: { kind: 'look', piece }, worth: 3 - way(PIECES[piece]) * 0.5 });
      }
    }
    if (s.rattle && this.fooled && !b) options.push({ errand: { kind: 'rattle' }, worth: 10 - way(s.rattle) * 0.5 });
    const same = (e: Errand): boolean => JSON.stringify(e) === JSON.stringify(this.errand);
    let best: Errand | null = null, most = 0;
    for (const o of options) {
      const worth = o.worth + (same(o.errand) ? 2.5 : 0) + this.random() * 1.5;
      if (worth > most) { most = worth; best = o.errand; }
    }
    this.decide = 0.4 + this.random() * 0.4;
    if (!best) {
      if (this.errand.kind === 'stroll' && far(me, this.errand.to) > 0.4) return;
      best = { kind: 'stroll', to: this.somewhere() };
    }
    if (!same(best)) {
      this.careful = this.random() < this.mind.careful;
      // Thinks it over for a moment, but not again and again.
      if (this.pause < -1.5) this.pause = this.random() * (this.mind.pause[0] + this.ease);
      this.grabWait = this.between(this.mind.react) + (best.kind === 'look' ? 0 : this.ease * 0.8);
    }
    this.errand = best;
  }

  private somewhere(): Spot {
    return WAYS.parent.stand({ x: (this.random() * 2 - 1) * 3.4, z: (this.random() * 2 - 1) * 2.8 });
  }

  private walk(h: number, s: Sight, goal: Spot | null, near: number): Spot {
    const me = s.adult;
    // On tiptoe past a mess, if it minds.
    const wet = this.careful && MESS_LIST.some((m) => s.messes[m] && far(me, MESSES[m]) < 0.75);
    return this.thumb.push(h, me, goal, near, wet ? 0.5 : this.mind.strength * (1 - 0.25 * this.ease));
  }

  private run(h: number, s: Sight): Hands {
    const me = s.adult, e = this.errand, pressed: FamilyButton[] = [], held: FamilyButton[] = [];
    let goal: Spot | null = null, near = 0.1;
    if (e.kind === 'chase' && s.baby) {
      const k = this.known ?? { ...at(s.baby), vx: 0, vz: 0 }, d = far(me, s.baby);
      const lead = Math.min(0.35, d * 0.15);
      goal = this.grace > 0.4 ? { x: k.x, z: k.z } : { x: k.x + k.vx * lead, z: k.z + k.vz * lead };
      near = this.grace > 0.4 ? 1 : 0.25;
      this.chased += h;
      if (this.chased > this.mind.patience) {
        this.chased = 0;
        this.tired = 2 + this.random() * 2;
        this.decide = 0;
      }
      if (d < REACH.grab - 0.03 && this.grace <= 0) {
        this.grabWait -= h;
        if (this.grabWait <= 0 && me.does !== 'grab') {
          pressed.push('a');
          this.grabWait = this.between(this.mind.react);
        }
      }
      if (s.booWait === 0 && d > 0.9 && d < REACH.boo - 0.2 && this.grace <= 0) {
        this.booWait -= h;
        if (this.booWait <= 0) {
          pressed.push('y');
          this.booWait = this.between(this.mind.boo);
        }
      }
    } else if (e.kind === 'clean') {
      goal = MESSES[e.mess];
      near = 0.6;
      if (far(me, goal) <= near + 0.03) {
        held.push('a');
        // The baby comes by: that is the better catch.
        if (s.baby && this.grace <= 0 && far(me, s.baby) < 1.2 && !hiddenUnder(s.baby)) this.decide = Math.min(this.decide, this.grabWait);
      }
    } else if (e.kind === 'look') {
      goal = PIECES[e.piece];
      near = 0;
      if (toPiece(me, PIECES[e.piece]) < 0.6) {
        goal = null;
        this.grabWait -= h;
        if (this.grabWait <= 0 && this.pressWait <= 0) {
          pressed.push('b');
          this.pressWait = 0.3;
        }
      }
    } else if (e.kind === 'rattle' && s.rattle) {
      goal = s.rattle;
      near = 0.6;
    } else if (e.kind === 'stroll') goal = e.to;
    const move = this.walk(h, s, goal, near);
    return { pressed, held, move: this.pause > 0 && e.kind !== 'chase' ? { x: move.x * DAWDLE, z: move.z * DAWDLE } : move };
  }
}

const BABY_MIND = {
  easy: { react: [0.35, 0.8], fear: 1.5, strength: 0.9, mash: 4.5, scoot: 0.25, rattle: 0.15, slipsOut: 0.5, stay: [2, 6], pause: [0.4, 1.3], brave: 0.5 },
  hard: { react: [0.12, 0.35], fear: 2.2, strength: 1, mash: 5.8, scoot: 0.85, rattle: 0.6, slipsOut: 0.9, stay: [1, 5], pause: [0.1, 0.5], brave: 0.65 },
} as const;

type Wish = { kind: 'mess'; mess: Mess } | { kind: 'hide'; piece: PieceName; to: Spot } | { kind: 'run'; to: Spot };

/** Gets into things when the parent is far, flees and hides when not. */
class ComputerBaby {
  private readonly mind;
  private readonly thumb: Thumb;
  private wish: Wish | null = null;
  private decide = 0;
  private pause = 0;
  private scared = 0;
  private alarm = 0;
  private fleeing = false;
  private stay = 0;
  /** Under what it was, and whether it will slip out there when the parent comes near. */
  private under: PieceName | null = null;
  private sneak = false;
  private mash = 0;
  private trick = 0;
  private calm = 0;
  private ease = 0;

  constructor(private readonly random: () => number, private readonly hard: boolean) {
    this.mind = BABY_MIND[hard ? 'hard' : 'easy'];
    this.thumb = new Thumb(random, WAYS.baby);
    this.reset();
  }

  private between(r: readonly [number, number]): number { return r[0] + this.random() * (r[1] - r[0]); }

  reset(): void {
    this.thumb.reset();
    this.wish = null;
    this.fleeing = false;
    this.scared = this.mash = 0;
    this.decide = 0;
    this.pause = 0.2 + this.random() * 0.6;
    this.alarm = this.between(this.mind.react);
    this.trick = 2 + this.random() * 4;
  }

  hands(h: number, s: FamilyState): Hands {
    const me = s.baby;
    this.ease = this.hard ? 0 : holdsBack(47 - s.happy);
    if (me.does === 'caught') {
      this.wish = null;
      this.fleeing = true;
      this.mash += h * this.mind.mash * (1 - 0.3 * this.ease) * (0.7 + this.random() * 0.6);
      if (this.mash < 1) return NOTHING;
      this.mash -= 1;
      return { ...NOTHING, pressed: ['a'] };
    }
    if (me.does === 'seated' || me.does === 'laugh') {
      this.wish = null;
      return { ...NOTHING, move: this.thumb.push(h, me, null, 0, 0) };
    }
    this.decide -= h;
    this.pause -= h;
    this.trick -= h;
    const under = hiddenUnder(me), busy = s.adult.does === 'carry' || s.adult.does === 'slip';
    const d = under ? toPiece(s.adult, PIECES[under]) + 0.4 : far(me, s.adult);
    // A parent who just stands there is not so frightening after a while.
    this.calm = s.adult.does === 'still' ? this.calm + h : 0;
    const close = !busy && d < (this.calm > 2.5 ? 0.6 : under ? 1.3 : this.mind.fear);
    if (under !== this.under) {
      this.under = under;
      this.sneak = this.random() < this.mind.slipsOut;
    }
    const stays = under !== null && !this.sneak;
    // Notices only after a moment, and calms down after another.
    this.scared = clamp(this.scared + (close ? h : -h), 0, this.alarm + 0.6);
    const afraid = this.scared > this.alarm;
    const pressed: FamilyButton[] = [], held: FamilyButton[] = [];

    if (afraid && !this.fleeing) {
      this.fleeing = true;
      this.alarm = this.between(this.mind.react) + this.ease * 0.6;
      const almost = this.wish?.kind === 'mess' && me.does === 'mess' && s.progress.baby > this.mind.brave;
      if (!almost && !stays) this.flee(s);
    } else if (!afraid && this.scared === 0 && this.fleeing) {
      this.fleeing = false;
      if (!under) this.decide = 0;
    }

    if (!this.wish || this.wishDone(h, s, under)) {
      if (this.fleeing && close && !stays) this.flee(s);
      else this.want(s);
    } else if (this.fleeing && close && !stays && me.does !== 'mess' && this.decide <= 0) this.flee(s);

    let goal: Spot | null = null, near = 0.1;
    const w = this.wish;
    if (w?.kind === 'mess') {
      goal = MESSES[w.mess];
      near = 0.4;
      if (far(me, goal) < near + 0.05) held.push('a');
    } else if (w) goal = w.to;

    if (this.fleeing && close && !under && s.wait.scoot === 0 && d < 1.35 && this.trick <= 0 && goal && far(me, goal) > 1.2) {
      if (this.random() < this.mind.scoot) pressed.push('r');
      this.trick = 0.5;
    }
    if (s.wait.rattle === 0 && under && d < 3 && this.trick <= 0) {
      if (this.random() < this.mind.rattle) pressed.push('x');
      this.trick = 1.5;
    }
    const strength = this.mind.strength * (1 - 0.2 * this.ease) * (this.pause > 0 && !this.fleeing ? DAWDLE : 1);
    return { pressed, held, move: this.thumb.push(h, me, goal, near, strength) };
  }

  private wishDone(h: number, s: FamilyState, under: PieceName | null): boolean {
    const w = this.wish!;
    if (w.kind === 'mess') return s.messes[w.mess];
    if (w.kind === 'run') return far(s.baby, w.to) < 0.25;
    if (under !== w.piece) return false;
    this.stay -= h;
    return !this.fleeing && this.stay <= 0;
  }

  private hideUnder(piece: PieceName): Wish {
    const p = PIECES[piece];
    this.stay = this.between(this.mind.stay);
    return { kind: 'hide', piece, to: { x: p.x + (this.random() - 0.5) * (p.w - 0.5), z: p.z + (this.random() - 0.5) * (p.d - 0.5) } };
  }

  /** Away: where the parent is far from and it is quick to get to, best under something, and not past the parent. */
  private flee(s: FamilyState): void {
    const me = s.baby, here = hiddenUnder(me), away = unit({ x: me.x - s.adult.x, z: me.z - s.adult.z });
    let best: Wish | null = null, most = -Infinity;
    const weigh = (to: Spot, make: () => Wish, bonus: number): void => {
      const way = WAYS.baby.to(me, to), dir = unit({ x: way.first.x - me.x, z: way.first.z - me.z });
      const past = Math.max(0, -(dir.x * away.x + dir.z * away.z)) * 4;
      const worth = Math.min(4, WAYS.parent.to(s.adult, to).far) - way.far * 0.7 - past + bonus + this.random();
      if (worth > most) { most = worth; best = make(); }
    };
    for (const n of HIDES) if (n !== here) weigh(PIECES[n], () => this.hideUnder(n), 1.5 + (this.wish?.kind === 'hide' && this.wish.piece === n ? 3 : 0));
    for (const to of [{ x: -3, z: -2.9 }, { x: 2.3, z: -2.7 }, { x: 0, z: 2.5 }, { x: 0, z: -1.6 }, { x: -2, z: 1.4 }, { x: 2.1, z: 0.8 }]) {
      if (far(me, to) > 1) weigh(to, () => ({ kind: 'run', to }), this.wish?.kind === 'run' && far(this.wish.to, to) < 0.1 ? 3 : 0);
    }
    this.wish = best;
    this.decide = 0.6 + this.random() * 0.4;
  }

  /** What to get into next: near, and far from the parent. With nothing left, it plays hide and seek. */
  private want(s: FamilyState): void {
    const me = s.baby;
    let best: Wish | null = null, most = -Infinity;
    for (const mess of MESS_LIST) {
      if (s.messes[mess]) continue;
      const worth = Math.min(5, WAYS.parent.to(s.adult, MESSES[mess]).far) - WAYS.baby.to(me, MESSES[mess]).far * 0.6 + this.random() * 1.5;
      if (worth > most) { most = worth; best = { kind: 'mess', mess }; }
    }
    if (!best) {
      const here = hiddenUnder(me), others = HIDES.filter((n) => n !== here);
      best = this.hideUnder(others[Math.floor(this.random() * others.length)] ?? 'table');
    }
    this.wish = best;
    this.pause = this.between(this.mind.pause) + this.ease * 1.5;
  }
}
