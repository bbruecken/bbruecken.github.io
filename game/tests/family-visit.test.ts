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
