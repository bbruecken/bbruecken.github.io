import { describe, expect, it } from 'vitest';
import {
  DURATION, GIGGLES_AFTER, HALF, HIDES, MESS_LIST, MESSES, PIECES, POINTS, RADIUS, REACH, TAKES, WAITS, WRIGGLES,
  hiddenUnder, inSight, type PieceName, type SaidWhat, type Spot,
} from '../src/family/house.ts';
import {
  FamilyGame, GRACE, RATTLES, SPEED, fits, freeFloor, rattleLands, sightOf,
  type FamilyButton, type FamilyState, type Hands, type Role,
} from '../src/family/rules.ts';

const NONE: Hands = { pressed: [], held: [], move: { x: 0, z: 0 } };
const BABY_SOLID = Object.values(PIECES).filter((p) => !p.hide);
const DT = 1 / 60;

/** Mulberry32, so that a test is the same each time. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Who = 'player' | 'computer';
const game = (baby: Who = 'player', adult: Who = 'player', hard = false, seed = 1): FamilyGame =>
  new FamilyGame({ random: seeded(seed), baby, adult, parent: 'mommy', hard });
const press = (...pressed: FamilyButton[]): Hands => ({ ...NONE, pressed, held: pressed });
const go = (x: number, z: number, ...held: FamilyButton[]): Hands => ({ pressed: [], held, move: { x, z } });
const far = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Time goes by; what is pressed is pressed once, what is held and the stick stay. */
function run(g: FamilyGame, seconds: number, baby: Hands = NONE, adult: Hands = NONE, dt = DT): void {
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    g.step(dt, i ? { ...baby, pressed: [] } : baby, i ? { ...adult, pressed: [] } : adult);
  }
}
function put(g: FamilyGame, baby: Spot, adult: Spot): FamilyGame {
  Object.assign(g.state.baby, { x: baby.x, z: baby.z });
  Object.assign(g.state.adult, { x: adult.x, z: adult.z });
  return g;
}
const mash = (g: FamilyGame, n: number): void => { for (let i = 0; i < n; i++) g.step(DT, press('b'), NONE); };
const OPEN = { x: 0, z: -1.5 }, AWAY = { x: -2.4, z: 1.2 };
/** Caught in the open, far from the high chair. */
function caught(): FamilyGame {
  const g = put(game(), OPEN, { x: 0.6, z: -1.5 });
  run(g, TAKES.grab + 0.05, NONE, press('a'));
  expect(g.state.baby.does).toBe('caught');
  return g;
}

describe('moving', () => {
  it('starts in the middle of the meter, as plain data, on free floor', () => {
    const s = game().state;
    expect([s.left, s.happy, s.winner, s.rush]).toEqual([DURATION, 50, null, false]);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    expect(fits(s.baby, RADIUS.baby) && fits(s.adult, RADIUS.parent)).toBe(true);
  });

  it('gets up to speed smoothly, at the speeds agreed, and no faster with a stick pushed too far', () => {
    const g = put(game(), { x: -3, z: -2.9 }, { x: -2, z: -1.5 });
    g.step(DT, go(1, 0), go(1, 0));
    expect(g.state.adult.x + 2).toBeLessThan(0.02);
    run(g, 0.5, go(1, 0), go(1, 0));
    const from = { b: g.state.baby.x, a: g.state.adult.x };
    run(g, 0.5, NONE, go(3, 0));
    expect(g.state.adult.x - from.a).toBeCloseTo(SPEED.parent * 0.5, 1);
    expect(g.state.adult.does).toBe('walk');
    expect(g.state.baby.does).toBe('still');
  });

  it('lets the baby crawl under things, and the parent walk round them', () => {
    const g = put(game(), { x: 0, z: -1.2 }, { x: 0.3, z: -1.2 });
    run(g, 0.9, go(0, 1), go(0, 1));
    expect(hiddenUnder(g.state.baby)).toBe('table');
    expect(inSight(g.state)).toBe(false);
    expect(g.state.adult.z).toBeCloseTo(-0.3 - RADIUS.parent, 2);
    run(g, 1.5, go(0, 1), go(0.7, 0.7));
    expect(g.state.baby.z).toBeGreaterThan(1.5);
    expect(g.state.adult.x).toBeGreaterThan(1.3);
  });

  it('never goes through furniture or walls, in steps of any size', () => {
    for (const dt of [0.1, 1 / 60]) {
      const g = game(), random = seeded(5);
      let b = NONE, a = NONE;
      for (let t = 0; t < 110; t += dt) {
        g.state.happy = 50;
        if (random() < dt * 2) {
          const u = random() * 7, v = random() * 7;
          b = { pressed: ['r'], held: [], move: { x: Math.cos(u), z: Math.sin(u) } };
          a = { pressed: [], held: [], move: { x: Math.cos(v), z: Math.sin(v) } };
        }
        const was = { b: { ...g.state.baby }, a: { ...g.state.adult } };
        g.step(dt, b, a);
        expect(fits(g.state.baby, RADIUS.baby - 1e-4, BABY_SOLID)).toBe(true);
        expect(fits(g.state.adult, RADIUS.parent - 1e-4)).toBe(true);
        expect(far(was.b, g.state.baby)).toBeLessThan(SPEED.scoot * dt + 0.01);
        expect(far(was.a, g.state.adult)).toBeLessThan(SPEED.parent * SPEED.rush * dt + 0.01);
      }
    }
  });

  it('is the same again from the same steps', () => {
    const one = game('computer', 'computer', true, 9), two = game('computer', 'computer', true, 9);
    run(one, 40);
    run(two, 40);
    expect(one.state).toEqual(two.state);
  });

  it('is quicker in the bedtime rush', () => {
    const g = game();
    for (let i = 0; i < 91 * 20; i++) { g.state.happy = 50; g.step(0.05, NONE, NONE); }
    expect(g.state.rush).toBe(true);
    put(g, { x: -3, z: -2.9 }, { x: -2, z: -1.5 });
    run(g, 1, NONE, go(1, 0));
    expect(g.state.adult.x + 2).toBeGreaterThan(SPEED.parent);
  });
});

describe('messes', () => {
  it('are made by holding A for a while, not by letting go early', () => {
    const g = put(game(), { x: -3.9, z: -1.6 }, { x: 2, z: 1.5 });
    run(g, TAKES.mess - 0.2, go(0, 0, 'a'));
    expect(g.state.baby.does).toBe('mess');
    expect(g.state.progress.baby).toBeGreaterThan(0.8);
    run(g, 0.1);
    expect(g.state.progress.baby).toBe(0);
    run(g, TAKES.mess + 0.02, go(0, 0, 'a'));
    expect(g.state.messes.paper).toBe(true);
    expect(g.state.said?.what).toBe('mess');
    expect(g.state.happy).toBe(50 + POINTS.mess);
  });

  it('are cleaned by holding A, standing still', () => {
    const g = put(game(), AWAY, { x: -1, z: -1.8 });
    g.state.messes.toys = true;
    run(g, TAKES.clean + 0.02, NONE, go(1, 0, 'a'));
    expect(g.state.messes.toys).toBe(false);
    expect(g.state.happy).toBe(50 + POINTS.cleaned);
    expect(far(g.state.adult, { x: -1, z: -1.8 })).toBeLessThan(0.1);
  });

  it('make a running parent slip, once until they have left it', () => {
    const g = put(game(), AWAY, { x: 2.4, z: -2.9 });
    g.state.messes.plant = true;
    run(g, 0.7, NONE, go(-1, 0));
    expect(g.state.adult.does).toBe('slip');
    expect(g.state.happy).toBe(50 + POINTS.slipped);
    run(g, TAKES.slip + 0.3, NONE, NONE);
    expect(g.state.adult.does).toBe('still');
    run(g, 0.1, NONE, go(-1, 0));
    expect(g.state.happy).toBe(50 + POINTS.slipped);
    run(g, 1.2, NONE, go(-1, 0));
    run(g, 1.5, NONE, go(1, 0));
    expect(g.state.happy).toBe(50 + POINTS.slipped * 2);
  });

  it('do not fell a parent with a baby on the arm', () => {
    const g = caught();
    g.state.messes.plant = true;
    put(g, g.state.baby, { x: 2.4, z: -2.9 });
    run(g, 1, NONE, go(-1, 0));
    expect([g.state.adult.does, g.state.baby.does]).toEqual(['carry', 'caught']);
  });

  it('can be walked through with care', () => {
    const g = put(game(), AWAY, { x: 2, z: -2.9 });
    g.state.messes.plant = true;
    run(g, 2, NONE, go(-0.5, 0));
    expect(g.state.adult.x).toBeLessThan(0.3);
    expect(g.state.happy).toBe(50);
  });
});

describe('catching', () => {
  it('takes a near baby, brings it to the high chair, and gives it a moment to get away', () => {
    const g = put(game(), { x: 1.9, z: 0.4 }, { x: 1.9, z: 1 });
    run(g, TAKES.grab + 0.02, NONE, press('a'));
    expect(g.state.happy).toBe(50 + POINTS.caught);
    expect(g.state.baby.does).toBe('caught');
    run(g, 0.6, NONE, go(0, 1));
    expect(g.state.baby.does).toBe('seated');
    expect(g.state.happy).toBe(50 + POINTS.caught + POINTS.seated);
    run(g, TAKES.seated + 0.02);
    expect(g.state.baby.does).toBe('still');
    expect(fits(g.state.baby, RADIUS.baby)).toBe(true);
    const happy = g.state.happy;
    put(g, g.state.baby, freeFloor(g.state.baby, RADIUS.parent));
    run(g, GRACE - 0.2, NONE, press('a'));
    expect(g.state.happy).toBe(happy);
    run(g, 0.3);
    run(g, TAKES.grab + 0.02, NONE, press('a'));
    expect(g.state.baby.does).not.toBe('still');
  });

  it('comes before cleaning', () => {
    const g = put(game(), { x: -1.3, z: -1.6 }, { x: -1, z: -1.8 });
    g.state.messes.toys = true;
    run(g, TAKES.grab + 0.02, NONE, press('a'));
    expect(g.state.baby.does).toBe('caught');
  });

  it('misses a baby that is out of reach, scoots off or is under something', () => {
    const out = put(game(), OPEN, { x: REACH.grab + 0.1, z: -1.5 });
    run(out, 1, NONE, press('a'));
    const off = put(game(), OPEN, { x: 0.7, z: -1.5 });
    run(off, 1, { ...go(-1, 0), pressed: ['r'] }, press('a'));
    expect(off.state.wait.scoot).toBeCloseTo(WAITS.scoot - 1, 1);
    const under = put(game(), { x: 0, z: -0.25 }, { x: 0, z: -0.6 });
    run(under, 1, NONE, press('a'));
    for (const g of [out, off, under]) expect(g.state.happy).toBe(50);
  });

  it('ends when the baby has wriggled enough, on free floor and not caught again at once', () => {
    const g = caught();
    mash(g, WRIGGLES - 1);
    expect(g.state.baby.does).toBe('caught');
    expect(g.state.progress.baby).toBeCloseTo(1 - 1 / WRIGGLES);
    mash(g, 1);
    expect(g.state.said?.what).toBe('wriggled');
    expect(g.state.happy).toBe(50 + POINTS.caught + POINTS.wriggled);
    expect(fits(g.state.baby, RADIUS.baby)).toBe(true);
    run(g, 0.6, NONE, press('a'));
    expect(g.state.baby.does).toBe('still');
  });
});

describe('hiding', () => {
  it('ends by being found when the parent looks there, on free floor', () => {
    for (const n of HIDES) {
      const g = put(game(), PIECES[n], freeFloor(PIECES[n], RADIUS.parent));
      run(g, TAKES.peek + 0.02, NONE, press('b'));
      expect(g.state.said?.what).toBe('found');
      expect(g.state.happy).toBe(50 + POINTS.found);
      mash(g, WRIGGLES);
      expect(hiddenUnder(g.state.baby)).toBeNull();
      expect(fits(g.state.baby, RADIUS.baby)).toBe(true);
    }
  });

  it('costs the parent a little when nobody is there, and not more often than every so often', () => {
    const g = put(game(), PIECES.sofa, { x: 0, z: -0.7 });
    run(g, TAKES.peek + 0.02, NONE, press('b'));
    expect(g.state.said?.what).toBe('nobody');
    run(g, 0.5, NONE, press('b'));
    expect(g.state.happy).toBe(50 + POINTS.nobody);
  });

  it('gives itself away by a giggle after a while; paid once in the same place, and a new place starts anew', () => {
    const g = put(game(), PIECES.table, { x: 2, z: 1.5 });
    run(g, GIGGLES_AFTER - 0.1);
    expect(inSight(g.state)).toBe(false);
    run(g, 0.2);
    expect(g.state.baby.does).toBe('giggle');
    expect(inSight(g.state)).toBe(true);
    run(g, 5);
    expect(inSight(g.state)).toBe(false);
    run(g, 20);
    expect(g.state.happy).toBe(50 + POINTS.hidden);
    put(g, PIECES.bench, g.state.adult);
    run(g, GIGGLES_AFTER - 0.1);
    expect(inSight(g.state)).toBe(false);
    run(g, 0.2);
    expect(g.state.happy).toBe(50 + POINTS.hidden * 2);
  });
});

describe('tricks', () => {
  it('peek-a-boo makes a baby in sight laugh, and no other', () => {
    const g = put(game(), OPEN, { x: 2, z: -1.5 });
    run(g, 0.5, go(-1, 0), press('y'));
    expect(g.state.baby.does).toBe('laugh');
    expect(far(g.state.baby, OPEN)).toBeLessThan(0.1);
    expect(g.state.happy).toBe(50 + POINTS.boo);
    run(g, TAKES.boo, go(-1, 0), press('y'));
    expect(g.state.baby.does).toBe('crawl');
    expect(g.state.happy).toBe(50 + POINTS.boo);
    const hidden = put(game(), PIECES.table, { x: 0, z: -0.8 });
    run(hidden, 0.5, NONE, press('y'));
    expect(hidden.state.happy).toBe(50);
  });

  it('a rattle lands elsewhere, always on free floor, and stops', () => {
    const g = put(game(), PIECES.table, { x: 2, z: 1.5 });
    g.step(DT, press('x'), NONE);
    expect(g.state.rattle).toMatchObject(rattleLands(PIECES.table));
    run(g, RATTLES, press('x'));
    expect(g.state.rattle).toBeNull();
    for (let x = -4.2; x < 4.3; x += 0.3) for (let z = -3.2; z < 3.3; z += 0.3) {
      const lands = rattleLands({ x, z });
      expect(fits(lands, RADIUS.baby)).toBe(true);
      expect(far(lands, { x, z })).toBeGreaterThan(1.2);
    }
  });

  it('a scoot is a short burst', () => {
    const g = put(game(), { x: -3, z: -1.5 }, { x: 2, z: 1.5 });
    run(g, TAKES.scoot, { ...go(1, 0), pressed: ['r'] });
    expect(g.state.baby.x + 3).toBeGreaterThan(SPEED.baby * TAKES.scoot * 1.5);
    run(g, 0.5, go(1, 0));
    expect(g.state.baby.does).toBe('crawl');
  });
});

describe('the end', () => {
  it('comes at once at either end of the meter', () => {
    const b = put(game(), { x: -3.9, z: -1.6 }, { x: 2, z: 1.5 });
    b.state.happy = 5;
    run(b, TAKES.mess + 0.1, go(0, 0, 'a'));
    expect([b.state.happy, b.state.winner]).toEqual([0, 'baby']);
    const p = put(game(), OPEN, { x: 0.6, z: -1.5 });
    p.state.happy = 97;
    run(p, 1, NONE, press('a'));
    expect([p.state.happy, p.state.winner]).toEqual([100, 'parent']);
    const left = p.state.left;
    run(p, 1);
    expect(p.state.left).toBe(left);
  });

  it('else when time is up, for who is ahead, the parent at 50', () => {
    for (const [happy, winner] of [[49, 'baby'], [50, 'parent']] as const) {
      const g = game();
      run(g, DURATION - 0.1, NONE, NONE, 0.05);
      expect(g.state.winner).toBeNull();
      g.state.happy = happy;
      run(g, 0.2);
      expect([g.state.left, g.state.winner]).toEqual([0, winner]);
    }
  });
});

// ---- The computer players ----

/** A small child with a pad: goes straight at things, slow to notice, sidesteps when it gets stuck. */
function child(role: Role, random: () => number): (dt: number, s: FamilyState) => Hands {
  let wait = 0, to: Spot = { x: 0, z: 0 }, act: FamilyButton | null = null, tap = 0, last: Spot = { x: 9, z: 9 }, side = 0, stuck = 0, seen: Spot | null = null;
  const nearest = (me: Spot, lying: boolean, s: FamilyState): Spot | undefined =>
    MESS_LIST.filter((m) => s.messes[m] === lying).map((m) => MESSES[m]).sort((a, b) => far(a, me) - far(b, me))[0];
  return (dt, s) => {
    const me = role === 'baby' ? s.baby : s.adult, pressed: FamilyButton[] = [], held: FamilyButton[] = [];
    wait -= dt; tap -= dt; side -= dt;
    if (role === 'parent' && inSight(s)) seen = { x: s.baby.x, z: s.baby.z };
    if (wait <= 0) {
      wait = 0.5 + random() * 0.4;
      act = null;
      if (role === 'baby') {
        const mess = nearest(me, false, s);
        if (mess) { to = mess; act = 'a'; } else to = PIECES.table;
        if (far(me, s.adult) < 1.1 && s.baby.does !== 'mess') { to = { x: me.x * 2 - s.adult.x, z: me.z * 2 - s.adult.z }; act = null; }
      } else if (me.does === 'carry') to = PIECES.highchair;
      else if (inSight(s) && s.baby.does !== 'seated') { to = s.baby; act = 'a'; } else {
        const mess = nearest(me, true, s);
        if (mess && (!seen || random() < 0.5)) { to = mess; act = 'a'; } else if (seen) { to = seen; act = 'b'; }
      }
      stuck = far(me, last) < 0.15 ? stuck + 1 : 0;
      last = { x: me.x, z: me.z };
      if (stuck > 1) { side = 0.9; stuck = 0; }
    }
    const d = far(me, to);
    if (me.does === 'caught' ? tap <= 0 : act && act !== 'b' && d < 0.9 && tap <= 0) { pressed.push('a'); tap = me.does === 'caught' ? 0.25 : 0.6; }
    if (act === 'b' && d < 1.5 && tap <= 0) { pressed.push('b'); tap = 1; seen = null; }
    if (act === 'a' && d < 0.9) held.push('a');
    if (d < 0.3) return { pressed, held, move: { x: 0, z: 0 } };
    const x = (to.x - me.x) / d * 0.85, z = (to.z - me.z) / d * 0.85;
    return { pressed, held, move: side > 0 ? { x: -z, z: x } : { x, z } };
  };
}

interface Tally { games: number; baby: number; length: number[]; leads: number; said: Partial<Record<SaidWhat, number>> }
type Player = (dt: number, s: FamilyState) => Hands;
/** Plays many games; without a player of its own a side is the computer's. */
function play(games: number, hard: boolean, baby?: (r: () => number) => Player, adult?: (r: () => number) => Player, check?: (g: FamilyGame) => void): Tally {
  const t: Tally = { games, baby: 0, length: [], leads: 0, said: {} };
  for (let i = 0; i < games; i++) {
    const r = seeded(i * 7919 + 1);
    const g = new FamilyGame({ random: r, baby: baby ? 'player' : 'computer', adult: adult ? 'player' : 'computer', parent: 'daddy', hard });
    const b = baby?.(r), a = adult?.(r);
    let n = 0, ahead = 0;
    while (!g.state.winner) {
      g.step(0.05, b?.(0.05, g.state) ?? NONE, a?.(0.05, g.state) ?? NONE);
      check?.(g);
      if (!g.state.said || g.state.said.n === n) continue;
      n = g.state.said.n;
      t.said[g.state.said.what] = (t.said[g.state.said.what] ?? 0) + 1;
      const now = Math.sign(g.state.happy - 50);
      if (now && ahead && now !== ahead) t.leads++;
      if (now) ahead = now;
    }
    if (g.state.winner === 'baby') t.baby++;
    t.length.push(DURATION - g.state.left);
  }
  t.length.sort((a, b) => a - b);
  return t;
}
const tell = (name: string, t: Tally): void => {
  if (!process.env.TELL) return;
  const per = Object.entries(t.said).map(([k, v]) => `${k} ${(v / t.games).toFixed(1)}`).join(', ');
  console.log(`${name}: baby wins ${(t.baby / t.games * 100).toFixed(1)}%, length mean ${(t.length.reduce((a, b) => a + b, 0) / t.games).toFixed(0)} `
    + `median ${t.length[t.games >> 1]!.toFixed(0)} min ${t.length[0]!.toFixed(0)}, ended early ${(t.length.filter((l) => l < 119.9).length / t.games * 100).toFixed(0)}%, `
    + `lead changes ${(t.leads / t.games).toFixed(1)}; ${per}`);
};

describe('the computer players', () => {
  it.each([false, true])('are as likely to win as each other, in exciting games (hard: %s)', (hard) => {
    let still = { b: 0, a: 0 }, longest = { b: 0, a: 0 }, was = { b: { x: 0, z: 0 }, a: { x: 0, z: 0 } };
    const t = play(200, hard, undefined, undefined, (g) => {
      const s = g.state;
      // Nobody ever gets stuck in a thing, or stands about for long; hiding and sitting are no standing about.
      if (!fits(s.adult, RADIUS.parent - 1e-4)) throw new Error('the parent is in something');
      if (s.baby.does !== 'seated' && !fits(s.baby, RADIUS.baby - 1e-4, BABY_SOLID)) throw new Error('the baby is in something');
      const moved = { b: far(s.baby, was.b) > 0.25 || hiddenUnder(s.baby) || s.baby.does !== 'still', a: far(s.adult, was.a) > 0.25 || s.adult.does !== 'walk' && s.adult.does !== 'still' };
      for (const k of ['b', 'a'] as const) {
        if (moved[k]) { still[k] = 0; was = { ...was, [k]: { ...(k === 'b' ? s.baby : s.adult) } }; } else still[k] += 0.05;
        longest[k] = Math.max(longest[k], still[k]);
      }
    });
    tell(hard ? 'hard' : 'easy', t);
    if (process.env.TELL) console.log('longest without getting anywhere, s', longest);
    expect(t.baby / t.games).toBeGreaterThanOrEqual(0.4);
    expect(t.baby / t.games).toBeLessThanOrEqual(0.6);
    expect(t.length.filter((l) => l < 30).length).toBe(0);
    expect(t.length[t.games >> 1]).toBeGreaterThan(80);
    expect(t.leads / t.games).toBeGreaterThan(1.5);
    expect(Math.max(longest.a, longest.b)).toBeLessThan(4);
  }, 120_000);

  it('beat somebody who does nothing, always', () => {
    for (const hard of [false, true]) {
      const baby = play(25, hard, () => () => NONE), adult = play(25, hard, undefined, () => () => NONE);
      tell(`idle baby, hard ${hard}`, baby);
      tell(`idle parent, hard ${hard}`, adult);
      expect(baby.baby).toBe(0);
      expect(adult.baby).toBe(25);
    }
  }, 90_000);

  it('let a small child win most of the time when easy', () => {
    const baby = play(60, false, (r) => child('baby', r)), adult = play(60, false, undefined, (r) => child('parent', r));
    tell('child as the baby', baby);
    tell('child as the parent', adult);
    expect(baby.baby / 60).toBeGreaterThan(0.55);
    expect(adult.baby / 60).toBeLessThan(0.45);
  }, 90_000);

  it('do not cheat: the parent does the same wherever a hidden baby is', () => {
    const places: PieceName[] = ['sofa', 'crib', 'bench'];
    for (const hard of [false, true]) for (let seed = 1; seed <= 20; seed++) {
      // The same game up to where the baby is out of sight, then under different things.
      const games = places.map(() => put(game('player', 'computer', hard, seed), { x: 0, z: -0.6 }, { x: 3, z: -2.8 }));
      for (const g of games) run(g, 0.6, go(0, 1), NONE, 0.05);
      expect(hiddenUnder(games[0]!.state.baby)).toBe('table');
      games.forEach((g, i) => put(g, PIECES[places[i]!], g.state.adult));
      for (let i = 0; i < GIGGLES_AFTER * 20 - 15; i++) {
        for (const g of games) g.step(0.05, NONE, NONE);
        const [one, ...others] = games;
        // Found under one of them: from there on they know different things.
        if (games.some((g) => g.state.said?.what === 'found')) break;
        for (const o of others) expect(o.state.adult).toEqual(one!.state.adult);
      }
    }
  });

  it('are not even told where a hidden baby is', () => {
    const g = put(game(), PIECES.table, { x: 2, z: 1.5 });
    g.step(DT, NONE, NONE);
    expect(sightOf(g.state).baby).toBeNull();
    run(g, GIGGLES_AFTER + 0.1);
    expect(sightOf(g.state).baby?.does).toBe('giggle');
  });

  it('take over a seat in the middle of a game, and give it back', () => {
    const g = game();
    run(g, 5);
    const from = { ...g.state.adult };
    g.seat('parent', 'computer');
    run(g, 4);
    expect(far(from, g.state.adult)).toBeGreaterThan(0.5);
    g.seat('parent', 'player');
    run(g, 3);
    const stands = { ...g.state.adult };
    run(g, 1);
    expect(far(stands, g.state.adult)).toBeLessThan(0.01);
  });

  it('stay in the room', () => {
    expect(fits({ x: HALF.x, z: 0 }, RADIUS.baby)).toBe(false);
  });
});
