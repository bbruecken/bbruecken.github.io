/** Going into the house: only slowly and close by, a choice, a game, and out again. */
import { expect, test, vi } from 'vitest';
import type { FamilyButton, Hands } from '../src/family/house.ts';
import { atDoor, FamilyVisit, roomAt, walk } from '../src/family/visit.ts';
import { getMap } from '../src/maps/index.ts';

vi.mock('../src/family/rules.ts', async (original) => (await import('./family-fake.ts')).rulesOrFake(original));

const press = (...pressed: FamilyButton[]): Hands => ({ pressed, held: pressed, move: { x: 0, z: 0 } });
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
  expect(map.route.locate(room.x + 18 * Math.sin(room.heading), room.z + 18 * Math.cos(room.heading)).off).toBeLessThan(6);
});

test('the stick: right on the screen is -x, up is away from the camera', () => {
  const none = new Set<string>();
  const at = (x: number, y: number) => walk([x, y], none);
  expect(at(1, 0)).toEqual({ x: -1, z: 0 });
  expect(at(-1, 0)).toEqual({ x: 1, z: 0 });
  expect(at(0, -1)).toEqual({ x: 0, z: 1 });
  expect(at(0, 1)).toEqual({ x: 0, z: -1 });
  // A thumb at rest stands still, just past that is slow, a corner is no faster than straight on.
  expect(at(0.1, 0.1)).toEqual({ x: 0, z: 0 });
  expect(at(0.2, 0).x).toBeGreaterThan(-0.05);
  expect(Math.hypot(at(1, 1).x, at(1, 1).z)).toBeCloseTo(1);
  expect(walk(undefined, none)).toEqual({ x: 0, z: 0 });
  // Without a controller, or past one that lies there.
  expect(walk([0.05, 0], new Set(['ArrowRight']))).toEqual({ x: -1, z: 0 });
  expect(walk(undefined, new Set(['ArrowUp']))).toEqual({ x: 0, z: 1 });
  expect(walk(undefined, new Set(['ArrowLeft', 'ArrowRight']))).toEqual({ x: 0, z: 0 });
  const both = walk(undefined, new Set(['ArrowUp', 'ArrowLeft']));
  expect([both.x > 0, both.z > 0, Math.hypot(both.x, both.z)]).toEqual([true, true, expect.closeTo(1)]);
});

test.each([['a', 'baby', null], ['b', 'parent', 'mommy'], ['x', 'parent', 'daddy']] as const)('%s on the first page is the %s', (button, role, parent) => {
  const visit = new FamilyVisit({ random: () => 0.7, hard: false, me: 0 });
  visit.step(0.05, press(button));
  expect([visit.phase, visit.role]).toEqual(['play', role]);
  expect(visit.parent).toBe(parent ?? visit.state!.parent);
  expect(visit.state!.parent).toBe(visit.parent);
});

test('the stick moves the one played', () => {
  for (const role of ['baby', 'parent'] as const) {
    const visit = new FamilyVisit({ random: () => 0.7, hard: false, me: 0 });
    visit.choose(role, 'daddy');
    const who = role === 'baby' ? 'baby' : 'adult', from = { ...visit.state![who] };
    for (let i = 0; i < 10; i++) visit.step(0.05, { ...NONE, move: { x: 0, z: -1 } });
    expect(visit.state![who].z).toBeLessThan(from.z - 0.2);
  }
});

test('choose, play the two minutes, hear who won once, and play again or leave', () => {
  let n = 0;
  const visit = new FamilyVisit({ random: () => (n = (n * 16807 + 11) % 2147483647) / 2147483647, hard: false, me: 0 });
  expect(visit.step(0.1, press('y'))).toBeNull();
  expect(visit.phase).toBe('choose');
  visit.step(0.1, press('b'));
  expect([visit.phase, visit.role]).toEqual(['play', 'parent']);
  const told: string[] = [];
  for (let t = 0; t < 130; t += 0.05) {
    const over = visit.step(0.05, NONE);
    if (over) told.push(over);
  }
  // Told once.
  expect(told).toEqual([visit.state!.winner === 'parent' ? 'won' : 'lost']);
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
  host.choose('parent', 'mommy');
  host.step(0.05, NONE);
  late.meet([{ id: 1, name: 'A', home: host.home }]);
  late.choose('baby', 'daddy');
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
  a.choose('baby', 'daddy');
  b.choose('parent', 'mommy');
  for (let t = 0; t < 3; t += 0.05) { a.step(0.05, NONE); b.step(0.05, NONE); }
  const see = () => { b.meet([{ id: 1, name: 'A', home: a.home }]); a.meet([{ id: 2, name: 'B', home: b.home }]); };
  for (let i = 0; i < 10; i++) { see(); a.step(0.05, NONE); b.step(0.05, NONE); }
  expect([a.phase, b.phase]).toEqual(['play', 'guest']);
  expect([a.home.with, b.home.with]).toEqual([2, 1]);
});
