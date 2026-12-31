/** Two in the house: what they tell each other arrives, the host's forty bytes stay forty, and they play one game. */
import { expect, test } from 'vitest';
import { HOME_BYTES, packHome, readHome } from '../src/family/link.ts';
import { FamilyVisit, type Neighbor } from '../src/family/visit.ts';
import type { FamilyButton, Hands } from '../src/family/rules.ts';
import { looksOf } from '../src/garage/choice.ts';
import { LOOK_SLOTS, newCareer } from '../src/progression/career.ts';
import { carriedBy, lookText, readLook } from '../src/ride/looks.ts';
import { decodeSample, encodeSample, STATE_BYTES, type Sample } from '../src/net/protocol.ts';

const press = (...pressed: FamilyButton[]): Hands => ({ pressed, held: pressed });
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
/** Sends each what the other says, through the real record. */
function couple(a: FamilyVisit, b: FamilyVisit) {
  const hear = (v: FamilyVisit, id: number, name: string, before?: Neighbor): Neighbor[] => {
    const s = decodeSample(encodeSample(sample(packHome(v.home))))!, home = readHome(s.state.home, before?.home.state ?? null, 0.05);
    return home ? [{ id, name, home }] : [];
  };
  let atA: Neighbor[] = [], atB: Neighbor[] = [];
  return (ha: Hands, hb: Hands) => {
    atA = hear(b, 2, 'Two', atA[0]);
    a.meet(atA);
    const x = a.step(0.05, ha);
    atB = hear(a, 1, 'One', atB[0]);
    b.meet(atB);
    return [x, b.step(0.05, hb)] as const;
  };
}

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

test('nonsense is not read', () => {
  expect(readHome(undefined)).toBeNull();
  expect(readHome([1, 2])).toBeNull();
  expect(readHome([7, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])).toBeNull();
  expect(readHome([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 999])).toBeNull();
});

test('the second one in takes the other part, both see one game, and one wins where the other loses', () => {
  const a = new FamilyVisit({ random: maker(5), hard: false, me: 1 }), b = new FamilyVisit({ random: maker(9), hard: false, me: 2 });
  const go = couple(a, b);
  go(press('b'), press());
  expect(a.phase).toBe('play');
  for (let i = 0; i < 20; i++) go(press(), press());
  expect(b.waiting?.name).toBe('One');
  go(press(), press('b'));
  for (let i = 0; i < 4; i++) go(press(), press());
  expect([a.phase, a.role, a.with, a.name]).toEqual(['play', 'mommy', 2, 'Two']);
  expect([b.phase, b.role, b.with]).toEqual(['guest', 'baby', 1]);
  // The baby cries, and the mommy's own game has it.
  go(press(), press('a'));
  for (let i = 0; i < 3; i++) go(press(), press());
  expect(a.state!.act?.kind).toBe('cry');
  expect(b.state!.act?.kind).toBe('cry');
  const told: (string | null)[][] = [[], []];
  for (let t = 0; t < 130; t += 0.05) go(press(), press()).forEach((x, i) => x && told[i]!.push(x));
  expect(told.flat().sort()).toEqual(['lost', 'won']);
});

test('when the guest goes, the computer takes over; when the one who runs it goes, the guest chooses again', () => {
  const a = new FamilyVisit({ random: maker(5), hard: false, me: 1 }), b = new FamilyVisit({ random: maker(9), hard: false, me: 2 });
  const go = couple(a, b);
  go(press('a'), press());
  go(press(), press('a'));
  for (let i = 0; i < 4; i++) go(press(), press());
  expect(b.phase).toBe('guest');
  b.meet([]);
  expect(b.phase).toBe('choose');
  a.meet([]);
  expect([a.phase, a.with]).toEqual(['play', 0]);
});

test('two who choose in the same moment end up in one game', () => {
  const a = new FamilyVisit({ random: maker(5), hard: false, me: 1 }), b = new FamilyVisit({ random: maker(9), hard: false, me: 2 });
  const go = couple(a, b);
  go(press(), press());
  a.choose('mommy');
  b.choose('mommy');
  for (let i = 0; i < 6; i++) go(press(), press());
  expect([a.phase, b.phase, a.role, b.role]).toEqual(['play', 'guest', 'mommy', 'baby']);
});

test('a rider takes the baby along and lets it down again', () => {
  const a = new FamilyVisit({ random: maker(5), hard: false, me: 1 });
  a.choose('baby');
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
