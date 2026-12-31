/** Going into the house: only slowly and close by, a choice, a game, and out again. */
import { expect, test } from 'vitest';
import { atDoor, FamilyVisit, roomAt } from '../src/family/visit.ts';
import type { FamilyButton, Hands } from '../src/family/rules.ts';
import { getMap } from '../src/maps/index.ts';

const press = (...pressed: FamilyButton[]): Hands => ({ pressed, held: pressed });
const NONE = press();

test('the door is in Iowa, off the lane, on open ground, and only for those who stop there', () => {
  const map = getMap('iowa'), door = map.door!;
  expect(map.route.locate(door.x, door.z).off).toBeGreaterThan(20);
  for (let a = 0; a < 6.3; a += 0.4)
    expect(map.ground.solids!.near(door.x + 1.2 * Math.cos(a), door.z + 1.2 * Math.sin(a)).some((s) => Math.hypot(s.x - door.x, s.z - door.z) < 0.8)).toBe(false);
  expect(atDoor(door, door, 0)).toBe(true);
  expect(atDoor(door, door, 9)).toBe(false);
  expect(atDoor(door, { x: 0, z: 26 }, 0)).toBe(false);
  expect(atDoor(undefined, door, 0)).toBe(false);
  // The window looks at the first straight.
  const room = roomAt(door);
  expect(map.route.locate(room.x + 32 * Math.sin(room.heading), room.z + 32 * Math.cos(room.heading)).off).toBeLessThan(6);
});

test('choose, play the two minutes, hear who won once, and play again or leave', () => {
  let n = 0;
  const visit = new FamilyVisit({ random: () => (n = (n * 16807 + 11) % 2147483647) / 2147483647, hard: false, me: 0 });
  expect(visit.step(0.1, press('x'))).toBeNull();
  expect(visit.phase).toBe('choose');
  visit.step(0.1, press('b'));
  expect([visit.phase, visit.role]).toEqual(['play', 'mommy']);
  const told: string[] = [];
  for (let t = 0; t < 130; t += 0.05) {
    const over = visit.step(0.05, NONE);
    if (over) told.push(over);
  }
  // A mommy who does nothing loses.
  expect(told).toEqual(['lost']);
  expect(visit.phase).toBe('over');
  visit.step(0.1, press('a'));
  expect(visit.phase).toBe('choose');
  visit.step(0.1, press('a'));
  expect(visit.role).toBe('baby');
  for (let t = 0; t < 130; t += 0.05) visit.step(0.05, NONE);
  expect(visit.step(0.05, press('b'))).toBe('leave');
});

test('joining somebody just as their game against the computer ends wins nothing', () => {
  const o = { random: () => 0.5, hard: false }, host = new FamilyVisit({ ...o, me: 1 }), late = new FamilyVisit({ ...o, me: 2 });
  host.choose('mommy');
  host.step(0.05, NONE);
  late.meet([{ id: 1, name: 'A', home: host.home }]);
  late.choose('baby');
  late.meet([{ id: 1, name: 'A', home: host.home }]);
  expect(late.phase).toBe('guest');
  for (let t = 0; t < 130; t += 0.05) host.step(0.05, NONE);
  expect(host.phase).toBe('over');
  late.meet([{ id: 1, name: 'A', home: host.home }]);
  expect(late.phase).toBe('choose');
  expect(late.step(0.05, NONE)).toBeNull();
});

test('two who chose in the same moment end up in one game, however late they see it', () => {
  const o = { random: () => 0.5, hard: false }, a = new FamilyVisit({ ...o, me: 1 }), b = new FamilyVisit({ ...o, me: 2 });
  a.choose('baby');
  b.choose('mommy');
  for (let t = 0; t < 3; t += 0.05) { a.step(0.05, NONE); b.step(0.05, NONE); }
  const see = () => { b.meet([{ id: 1, name: 'A', home: a.home }]); a.meet([{ id: 2, name: 'B', home: b.home }]); };
  for (let i = 0; i < 10; i++) { see(); a.step(0.05, NONE); b.step(0.05, NONE); }
  expect([a.phase, b.phase]).toEqual(['play', 'guest']);
  expect([a.home.with, b.home.with]).toEqual([2, 1]);
});
