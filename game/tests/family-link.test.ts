/** Two in the house: what they tell each other arrives, the host's forty bytes stay forty, and they play one game. */
import { expect, test, vi } from 'vitest';
import {
  BABY_DOES, HALF, MESS_LIST, PARENT_DOES, SAID_LIST, TAKES, WAITS, WRIGGLES,
  type FamilyButton, type FamilyState, type Hands, type Mess, type Spot,
} from '../src/family/house.ts';
import { HOME_BYTES, packHome, PHASES, Presses, readHome, type Home } from '../src/family/link.ts';
import { rattleLands } from '../src/family/rules.ts';
import { FAMILY_BUTTONS, FamilyVisit, type Neighbor } from '../src/family/visit.ts';
import { looksOf } from '../src/garage/choice.ts';
import { LOOK_SLOTS, newCareer } from '../src/progression/career.ts';
import { carriedBy, lookText, readLook } from '../src/ride/looks.ts';
import { decodeSample, encodeSample, STATE_BYTES, type Sample } from '../src/net/protocol.ts';

vi.mock('../src/family/rules.ts', async (original) => (await import('./family-fake.ts')).rulesOrFake(original));

const STILL = { x: 0, z: 0 };
const press = (...pressed: FamilyButton[]): Hands => ({ pressed, held: pressed, move: STILL });
const toward = (x: number, z: number): Hands => ({ pressed: [], held: [], move: { x, z } });
const GUEST: Home = { phase: 'guest', role: 'baby', parent: 'mommy', with: 1, presses: 0, button: null, held: [], move: STILL, state: null };
const sample = (home?: number[]): Sample => ({
  time: 1000, respawns: 3, lap: 1, distance: 12,
  state: {
    position: { x: -32, y: 1, z: 26 }, orientation: { x: 0, y: 0, z: 0, w: 1 }, velocity: { x: 0, y: 0, z: 0 }, rider: { x: 0, y: 0.1, z: 0 },
    steer: 0.4, front: 0.1, rear: 0.1, frontAngle: 1, rearAngle: 1, frontGrounded: true, rearGrounded: true, rearSpin: 2, rpm: 3000, throttle: 0.5,
    pose: home ? 'indoors' : 'seated', crashed: false, ...(home ? { home } : {}),
  },
});
function maker(seed: number) {
  let n = seed;
  return () => (n = (n * 16807 + 11) % 2147483647) / 2147483647;
}
/** A game as it may stand, at random. */
function anyState(r: () => number): FamilyState {
  const of = <T>(list: readonly T[]) => list[Math.floor(r() * list.length)]!;
  const at = () => ({ x: (r() * 2 - 1) * HALF.x, z: (r() * 2 - 1) * HALF.z }), winner = of([null, null, 'baby', 'parent'] as const), left = r() * 120;
  return {
    left, happy: 1 + r() * 98, rush: left <= 30, parent: of(['mommy', 'daddy'] as const),
    baby: { ...at(), does: of(BABY_DOES) }, adult: { ...at(), does: of(PARENT_DOES) },
    messes: Object.fromEntries(MESS_LIST.map((m) => [m, r() < 0.5])) as Record<Mess, boolean>,
    progress: { baby: 0, adult: 0 }, wait: { scoot: 0, boo: 0, rattle: 0 },
    rattle: r() < 0.5 ? { x: 0, z: 0, left: 2 } : null, said: r() < 0.2 ? null : { n: Math.floor(r() * 90), what: of(SAID_LIST) }, winner,
  };
}
/** Joins two visits through the real record. `net`: how many steps a message takes, and whether this one is lost. */
function couple(a: FamilyVisit, b: FamilyVisit, net: { late?: number; lost?: () => boolean } = {}) {
  const line = (from: FamilyVisit, id: number, name: string) => {
    const under: (readonly number[] | null)[] = [];
    let last: readonly number[] | null = null, near: Neighbor[] = [];
    return () => {
      under.push(net.lost?.() ? null : decodeSample(encodeSample(sample(packHome(from.home))))!.state.home!);
      if (under.length > (net.late ?? 0)) last = under.shift() ?? last;
      const home = last && readHome(last, near[0]?.home.state ?? null, 0.05);
      return (near = home ? [{ id, name, home }] : []);
    };
  };
  const atA = line(b, 2, 'Two'), atB = line(a, 1, 'One');
  return (ha: Hands, hb: Hands) => {
    a.meet(atA());
    const x = a.step(0.05, ha);
    b.meet(atB());
    return [x, b.step(0.05, hb)] as const;
  };
}
const pair = () => [new FamilyVisit({ random: maker(5), hard: false, me: 1 }), new FamilyVisit({ random: maker(9), hard: false, me: 2 })] as const;

test('the record carries it, and riders outside travel as before', () => {
  const home = Array.from({ length: HOME_BYTES }, (_, i) => (i * 37) % 256);
  const bytes = encodeSample(sample(home));
  expect(bytes.length).toBe(STATE_BYTES);
  const back = decodeSample(bytes)!;
  expect(back.state.home).toEqual(home);
  expect([back.state.pose, back.state.steer, back.state.rpm, back.state.throttle]).toEqual(['indoors', 0, 0, 0]);
  const out = decodeSample(encodeSample(sample()))!;
  expect(out.state.home).toBeUndefined();
  expect(out.state.pose).toBe('seated');
  expect(out.state.steer).toBeCloseTo(0.4, 1);
});

test('a game told is the game read, whatever it is', () => {
  const r = maker(3);
  for (let i = 0; i < 2000; i++) {
    const s = anyState(r), h: Home = { ...GUEST, phase: r() < 0.5 ? 'play' : 'over', role: r() < 0.5 ? 'baby' : 'parent', parent: s.parent, with: Math.floor(r() * 256), state: s };
    const bytes = packHome(h), back = readHome(bytes)!, t = back.state!;
    expect(bytes.length).toBe(HOME_BYTES);
    expect([back.phase, back.role, back.parent, back.with]).toEqual([h.phase, h.role, h.parent, h.with]);
    expect([t.parent, t.baby.does, t.adult.does, t.messes, t.winner]).toEqual([s.parent, s.baby.does, s.adult.does, s.messes, s.winner]);
    expect(t.said).toEqual(s.said && { n: s.said.n & 7, what: s.said.what });
    expect(!!t.rattle).toBe(!!s.rattle);
    expect(Math.abs(t.left - s.left)).toBeLessThanOrEqual(0.25);
    expect(Math.abs(t.happy - s.happy)).toBeLessThanOrEqual(0.5);
    for (const k of ['baby', 'adult'] as const) expect(Math.hypot(t[k].x - s[k].x, t[k].z - s[k].z)).toBeLessThan(0.03);
  }
});

test('a guest tells its buttons, its stick and who it wants to be', () => {
  const r = maker(7);
  for (let i = 0; i < 1000; i++) {
    const turn = r() * 6.3, far = r();
    const h: Home = {
      phase: PHASES[Math.floor(r() * 5)]!, role: r() < 0.5 ? 'baby' : 'parent', parent: r() < 0.5 ? 'mommy' : 'daddy', with: Math.floor(r() * 256), presses: Math.floor(r() * 32),
      button: [null, ...FAMILY_BUTTONS][Math.floor(r() * 7)]!, held: FAMILY_BUTTONS.filter(() => r() < 0.5), move: { x: far * Math.sin(turn), z: far * Math.cos(turn) }, state: null,
    };
    const { move, ...rest } = readHome(packHome(h))!, { move: sent, ...told } = h;
    expect(rest).toEqual(told);
    expect(Math.hypot(move.x - sent.x, move.z - sent.z)).toBeLessThan(0.01);
    expect(Math.hypot(move.x, move.z)).toBeLessThanOrEqual(1.0001);
  }
  expect(readHome(packHome(GUEST))!.move).toEqual(STILL);
});

test('nonsense is not read, and never breaks anything', () => {
  const told = packHome({ ...GUEST, phase: 'play', state: anyState(maker(2)) }), guest = packHome(GUEST);
  const but = (b: number[], at: number, v: number) => b.map((o, i) => (i === at ? v : o));
  for (const b of [undefined, [], [1, 2], but(told, 2, 999), but(told, 2, NaN), but(told, 2, 1.5), but(told, 0, 7), but(told, 0, 16 | 1 | 96), but(told, 3, 101), but(told, 8, 200), but(told, 9, 15), but(told, 9, 240), but(told, 10, 12),
    but(guest, 2, 7), but(guest, 3, 64), but(guest, 9, 1)])
    expect(readHome(b), String(b)).toBeNull();
  const r = maker(11);
  let before: FamilyState | null = null;
  for (let i = 0; i < 20000; i++) {
    const home = readHome(Array.from({ length: HOME_BYTES }, () => Math.floor(r() * 256)), before, 0.05);
    if (home?.state) before = home.state;
    if (before) expect([before.left, before.baby.x, before.progress.baby, before.wait.boo].every(Number.isFinite)).toBe(true);
  }
});

test('progress, waits, the rattle and the count of what was said are seen from what changes', () => {
  const s = { ...anyState(maker(4)), left: 80, baby: { x: -3, z: -2, does: 'still' as const }, adult: { x: 1, z: -2, does: 'still' as const }, winner: null, rattle: null, said: null, messes: Object.fromEntries(MESS_LIST.map((m) => [m, false])) as Record<Mess, boolean> };
  let last: FamilyState | null = null;
  const hear = (over: Partial<FamilyState>, dt = 0.1) => (last = readHome(packHome({ ...GUEST, phase: 'play', state: { ...s, ...over } }), last, dt)!.state!);
  const baby = (does: FamilyState['baby']['does']) => ({ baby: { x: -3, z: -2, does } }), adult = (does: FamilyState['adult']['does']) => ({ adult: { x: 1, z: -2, does } });
  expect(hear({ ...baby('mess'), ...adult('clean') }).progress).toEqual({ baby: 0, adult: 0 });
  for (let i = 0; i < 8; i++) hear({ ...baby('mess'), ...adult('clean') });
  expect(last!.progress.baby).toBeCloseTo(0.8 / TAKES.mess);
  expect(last!.progress.adult).toBeCloseTo(0.8 / TAKES.clean);
  expect(hear({ ...baby('crawl'), ...adult('peek') }).progress).toEqual({ baby: 0, adult: 0 });
  expect(hear({ ...baby('scoot'), ...adult('boo') }).wait).toEqual({ scoot: WAITS.scoot, boo: WAITS.boo, rattle: 0 });
  expect(hear({ ...baby('scoot'), ...adult('boo') }).wait.boo).toBeCloseTo(WAITS.boo - 0.1);
  const thrown = hear({ ...baby('crawl'), rattle: { x: 0, z: 0, left: 1 } });
  expect(thrown.wait.rattle).toBe(WAITS.rattle);
  const lies = { x: thrown.rattle!.x, z: thrown.rattle!.z };
  expect(Math.hypot(lies.x - rattleLands({ x: -3, z: -2 }).x, lies.z - rattleLands({ x: -3, z: -2 }).z)).toBeLessThan(0.05);
  // It stays where it fell while the baby crawls on.
  expect(hear({ baby: { x: 2, z: 1, does: 'crawl' }, rattle: { x: 0, z: 0, left: 1 } }).rattle).toMatchObject(lies);
  expect(hear({}).rattle).toBeNull();
  for (let n = 1; n < 30; n++) expect(hear({ said: { n, what: 'mess' } }).said!.n).toBe(n);
  // Another game begins: nothing of the old one is left.
  expect(hear({ left: 120, said: { n: 1, what: 'boo' } })).toMatchObject({ wait: { scoot: 0, boo: 0, rattle: 0 }, said: { n: 1 } });
});

test('every press counts once, past lost messages and when the count starts over', () => {
  const p = new Presses(), hear = (presses: number, button: FamilyButton | null = 'a') => p.read({ ...GUEST, presses, button }).pressed;
  expect(hear(30)).toEqual([]);
  expect(hear(30)).toEqual([]);
  expect(hear(31, 'x')).toEqual(['x']);
  expect(hear(0, 'b')).toEqual(['b']);
  expect(hear(3)).toEqual(['a', 'a', 'a']);
  expect(hear(3)).toEqual([]);
});

test('the second one in takes the other part, and both see one game', () => {
  const [a, b] = pair(), go = couple(a, b);
  a.choose('parent', 'daddy');
  for (let i = 0; i < 20; i++) go(press(), press());
  expect(b.waiting?.name).toBe('One');
  // Whatever it asks for: the grown-up is taken.
  go(press(), press('b'));
  for (let i = 0; i < 4; i++) go(press(), press());
  expect([a.phase, a.role, a.with, a.name]).toEqual(['play', 'parent', 2, 'Two']);
  expect([b.phase, b.role, b.with, b.parent]).toEqual(['guest', 'baby', 1, 'daddy']);
  // The guest's stick moves the baby, in the game of the other.
  const from = { ...a.state!.baby };
  for (let i = 0; i < 20; i++) go(press(), toward(0, -1));
  expect(a.state!.baby.z).toBeLessThan(from.z - 0.5);
  expect(Math.hypot(a.state!.baby.x - b.state!.baby.x, a.state!.baby.z - b.state!.baby.z)).toBeLessThan(0.15);
});

test.each(['mommy', 'daddy'] as const)('who joins a baby still picks: %s', (parent) => {
  const [a, b] = pair(), go = couple(a, b);
  a.choose('baby', parent === 'mommy' ? 'daddy' : 'mommy');
  for (let i = 0; i < 20; i++) go(press(), press());
  go(press(), press(parent === 'mommy' ? 'b' : 'x'));
  for (let i = 0; i < 4; i++) go(press(), press());
  expect([a.phase, b.phase, a.role, b.role]).toEqual(['play', 'guest', 'baby', 'parent']);
  expect([a.parent, a.state!.parent, b.parent, b.state!.parent]).toEqual([parent, parent, parent, parent]);
});

test('a guest who is caught sees how far it has wriggled free', () => {
  const b = new FamilyVisit({ random: maker(9), hard: false, me: 2 });
  const caught: FamilyState = { ...anyState(maker(8)), winner: null, baby: { x: 0, z: -2, does: 'caught' } };
  const host = [{ id: 1, name: 'One', home: { ...GUEST, phase: 'play' as const, role: 'parent' as const, with: 0, state: caught } }];
  b.meet(host);
  b.choose('baby', 'mommy');
  host[0]!.home.with = 2;
  for (let i = 0; i < 6; i++) {
    b.meet(host);
    b.step(0.05, press('a'));
  }
  expect(b.state!.progress.baby).toBeCloseTo(6 / WRIGGLES);
  host[0]!.home.state = { ...caught, baby: { ...caught.baby, does: 'crawl' } };
  b.meet(host);
  b.step(0.05, press('a'));
  expect(b.state!.progress.baby).toBe(0);
});

test.each([1, 2, 3, 4, 5, 6])('a whole game with late and lost messages: one wins, the other loses, and both know it (%i)', (seed) => {
  const r = maker(seed * 77), [a, b] = pair(), go = couple(a, b, { late: 3, lost: () => r() < 0.3 });
  a.choose(seed % 2 ? 'baby' : 'parent', 'mommy');
  for (let i = 0; i < 20; i++) go(press(), press());
  go(press(), press(seed % 2 ? 'x' : 'a'));
  const told: [string[], string[]] = [[], []];
  let ways: Spot[] = [STILL, STILL];
  for (let i = 0; i < 2700 && !(told[0].length && told[1].length); i++) {
    if (i % 25 === 0) ways = ways.map(() => ({ x: r() * 1.4 - 0.7, z: r() * 1.4 - 0.7 }));
    const hands = ways.map((move): Hands => ({ pressed: r() < 0.1 ? [FAMILY_BUTTONS[Math.floor(r() * 6)]!] : [], held: i % 100 < 50 ? ['a'] : [], move: i % 100 < 50 ? STILL : move }));
    go(hands[0]!, hands[1]!).forEach((x, k) => x && told[k]!.push(x));
    if (i === 40) expect([a.phase, b.phase, a.with]).toEqual(['play', 'guest', 2]);
  }
  expect([a.phase, b.phase]).toEqual(['over', 'over']);
  expect(a.state!.winner).not.toBeNull();
  expect(b.state!.winner).toBe(a.state!.winner);
  expect([...told[0], ...told[1]].sort()).toEqual(['lost', 'won']);
  // And once more.
  for (let i = 0; i < 40; i++) go(press(), press());
  go(press('a'), press('a'));
  expect([a.phase, b.phase]).toEqual(['choose', 'choose']);
});

test('when the guest goes, the computer takes over; when the one who runs it goes, the guest chooses again', () => {
  const [a, b] = pair(), go = couple(a, b);
  go(press('a'), press());
  go(press(), press('a'));
  for (let i = 0; i < 4; i++) go(press(), press());
  expect(b.phase).toBe('guest');
  b.meet([]);
  expect(b.phase).toBe('choose');
  a.meet([]);
  expect([a.phase, a.with, a.name]).toEqual(['play', 0, '']);
  for (let i = 0; i < 20; i++) expect(a.step(0.05, press())).toBeNull();
});

test('two who choose in the same moment end up in one game', () => {
  const [a, b] = pair(), go = couple(a, b);
  go(press(), press());
  a.choose('parent', 'mommy');
  b.choose('parent', 'daddy');
  for (let i = 0; i < 6; i++) go(press(), press());
  expect([a.phase, b.phase, a.role, b.role]).toEqual(['play', 'guest', 'parent', 'baby']);
  expect(b.state!.parent).toBe('mommy');
});

test('a rider takes the baby along and lets it down again', () => {
  const a = new FamilyVisit({ random: maker(5), hard: false, me: 1 });
  a.choose('baby', 'daddy');
  a.meet([], { id: 4, name: 'Four' });
  expect([a.phase, a.with]).toEqual(['carried', 4]);
  expect(a.step(0.1, press('b'))).toBe('leave');
  a.meet([], null);
  expect(a.phase).toBe('choose');
});

test('who sits on the back is told with the look, however much else there is to tell', () => {
  const looks = Object.fromEntries(LOOK_SLOTS.map((s) => [s, looksOf(s)[0]!.id]));
  const c = { ...newCareer(1), owned: Object.values(looks) };
  for (const garage of [c.garage, { ...c.garage, mode: 'open' as const, looks, number: 999 }]) {
    const text = lookText({ ...c, garage }, {}, 123);
    expect(text.length).toBeLessThanOrEqual(80);
    expect(carriedBy(text)).toBe(123);
    expect(readLook(text).style?.passenger).toBe(true);
  }
  expect(carriedBy(lookText(c))).toBe(0);
  expect(carriedBy(undefined)).toBe(0);
});
