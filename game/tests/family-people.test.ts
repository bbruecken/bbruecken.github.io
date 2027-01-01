/** The people of the house game: where they are seen, how they move there, and that each thing they do looks like itself. */
import { Box3, type Material, type Mesh, type Object3D, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { Baby } from '../src/family/baby.ts';
import {
  BABY_DOES, HIDES, MESS_LIST, PARENT_DOES, PIECES, type FamilyState, type Mess, type Parent, type Role,
} from '../src/family/house.ts';
import { BabyFigure, inArms, ParentFigure, SEAT_Y, Walker } from '../src/family/people.ts';

const DT = 1 / 60;
const game = (parent: Parent = 'mommy'): FamilyState => ({
  left: 90, happy: 50, rush: false, parent,
  baby: { x: 1, z: -1.5, does: 'still' }, adult: { x: -1, z: -1.5, does: 'still' },
  messes: Object.fromEntries(MESS_LIST.map((m) => [m, false])) as Record<Mess, boolean>,
  progress: { baby: 0, adult: 0 }, wait: { scoot: 0, boo: 0, rattle: 0 }, rattle: null, said: null, winner: null,
});
interface Figure { group: Object3D; update(s: FamilyState, t: number, dt: number): void; dispose(): void }
/** Runs it on for so many seconds; `each` is called before every frame. */
function run(f: Figure | Figure[], s: FamilyState, seconds: number, from = 5, each?: (t: number) => void): number {
  let t = from;
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    t += DT;
    each?.(t);
    for (const one of [f].flat()) one.update(s, t, DT);
  }
  return t;
}
/** All that is seen of it but the shadow, as it is posed now. */
function bounds(f: Figure): Box3 {
  f.group.updateMatrixWorld(true);
  const all = new Box3(), one = new Box3();
  f.group.traverse((o) => {
    if ((o as Mesh).isMesh && o.name !== 'shadow') {
      // Without what hangs on it, which is counted by itself.
      const m = o as Mesh, p = m.geometry.getAttribute('position'), at = new Vector3();
      one.makeEmpty();
      for (let i = 0; i < p.count; i++) one.expandByPoint(m.getVertexPosition(i, at).applyMatrix4(m.matrixWorld));
      all.union(one);
    }
  });
  return all;
}
/** Every joint of it, as one row of numbers, seen from the figure itself. */
function joints(f: Figure): number[] {
  const out: number[] = [];
  for (const c of f.group.children) c.traverse((o) => void out.push(...o.position.toArray(), o.rotation.x, o.rotation.y, o.rotation.z, ...o.scale.toArray()));
  return out;
}
const apart = (a: number[], b: number[]): number => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));
const turned = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

test('a place told 20 times a second is followed evenly, and no more than a hand behind', () => {
  for (const every of [1, 2, 3]) {
    const w = new Walker(), told = { x: -3, z: 0 };
    let x = -3, least = Infinity, most = 0, off = 0;
    for (let i = 0; i < 150; i++) {
      x += 2.1 * DT;
      if (i % every === 0) told.x = x;
      const before = w.x;
      w.follow(told, DT);
      if (i > 40) {
        least = Math.min(least, w.x - before);
        most = Math.max(most, w.x - before);
        off = Math.max(off, Math.abs(w.x - x));
      }
    }
    expect(off).toBeLessThan(0.1);
    expect(least).toBeGreaterThan(2.1 * DT * 0.75);
    expect(most).toBeLessThan(2.1 * DT * 1.25);
    // And stops where it is told to, without running on.
    let beyond = 0;
    told.x = x;
    for (let i = 0; i < 40; i++) {
      w.follow(told, DT);
      beyond = Math.max(beyond, w.x - told.x);
    }
    expect(beyond).toBeLessThan(0.12);
    expect(w.x).toBeCloseTo(told.x, 2);
  }
});

test('a far jump is made at once, a short one glides', () => {
  const s = game(), b = new BabyFigure(), p = new ParentFigure('daddy');
  run([b, p], s, 0.5);
  s.baby.x -= 2;
  s.adult.z += 3;
  run([b, p], s, DT);
  expect(b.group.position.x).toBeCloseTo(s.baby.x, 5);
  expect(p.group.position.z).toBeCloseTo(s.adult.z, 5);
  const was = p.group.position.x;
  s.adult.x += 1;
  run(p, s, DT);
  expect(p.group.position.x - was).toBeLessThan(0.4);
  run(p, s, 0.6);
  expect(p.group.position.x).toBeCloseTo(s.adult.x, 2);
});

test('both face the way they go, and the grown-up what it is busy with', () => {
  for (const [vx, vz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7]] as const) {
    const s = game(), b = new BabyFigure(), p = new ParentFigure('mommy');
    s.baby.does = 'crawl';
    s.adult.does = 'walk';
    run([b, p], s, 0.7, 5, () => {
      for (const who of [s.baby, s.adult]) { who.x += vx * 1.7 * DT; who.z += vz * 1.7 * DT; }
    });
    for (const f of [b, p]) expect(turned(f.group.rotation.y, Math.atan2(vx, vz))).toBeLessThan(0.1);
  }
  const s = game(), p = new ParentFigure('mommy');
  s.adult = { x: -1, z: -1.5, does: 'grab' };
  s.baby = { x: -0.3, z: -1.5, does: 'still' };
  run(p, s, 0.5);
  expect(turned(p.group.rotation.y, Math.PI / 2)).toBeLessThan(0.1);
  s.adult = { x: 0, z: -0.7, does: 'peek' };
  run(p, s, 0.6);
  expect(turned(p.group.rotation.y, 0)).toBeLessThan(0.1);
});

test('the grown-up does not turn towards a hidden baby', () => {
  const s = game(), p = new ParentFigure('daddy');
  s.adult = { x: 0, z: -2, does: 'still' };
  s.baby = { x: PIECES.table.x, z: PIECES.table.z, does: 'still' };
  const t = run(p, s, 0.3), was = p.group.rotation.y;
  s.adult.does = 'boo';
  run(p, s, 0.8, t);
  expect(p.group.rotation.y).toBeCloseTo(was, 6);
});

test('the baby fits under the furniture, whatever it does there', () => {
  for (const n of HIDES) for (const does of ['still', 'crawl', 'scoot', 'mess', 'giggle', 'laugh'] as const) {
    const s = game(), b = new BabyFigure();
    s.baby = { x: PIECES[n].x - 0.3, z: PIECES[n].z, does };
    let high = 0, low = 0;
    run(b, s, 2, 5, () => {
      if (does === 'crawl' || does === 'scoot') s.baby.x += 0.3 * DT;
      const at = bounds(b);
      if (!at.isEmpty() && b.group.position.lengthSq() > 0) {
        high = Math.max(high, at.max.y);
        low = Math.min(low, at.min.y);
      }
    });
    expect(high, `${n} ${does}`).toBeLessThan(0.45);
    expect(low, `${n} ${does}`).toBeGreaterThan(-0.09);
  }
  // And while it crawls through the open.
  const s = game(), b = new BabyFigure();
  s.baby.does = 'crawl';
  run(b, s, 1.5, 5, () => void (s.baby.x -= 1.7 * DT));
  expect(bounds(b).max.y).toBeLessThan(0.45);
});

test('a carried baby stays in the arms, whoever carries it and wherever they turn', () => {
  for (const who of ['mommy', 'daddy'] as const) {
    const s = game(who), b = new BabyFigure(), p = new ParentFigure(who);
    s.baby = { x: -0.4, z: -1.5, does: 'still' };
    let t = run([b, p], s, 0.5);
    s.adult.does = 'grab';
    s.baby.does = 'caught';
    t = run([b, p], s, 0.4, t);
    s.adult.does = 'carry';
    const local = new Vector3();
    run([b, p], s, 4, t, (now) => {
      s.adult.x += 2 * Math.cos(now * 2) * DT;
      s.adult.z += 2 * Math.sin(now * 2) * DT;
      s.baby.x = s.adult.x;
      s.baby.z = s.adult.z;
      p.group.updateMatrixWorld(true);
      p.group.worldToLocal(local.copy(b.group.position));
      expect(Math.hypot(local.x - 0.19, local.z - 0.245)).toBeLessThan(0.05);
      expect(local.y).toBeGreaterThan(0.95);
      expect(local.y).toBeLessThan(1.15);
    });
    // The hands are at the baby, not somewhere beside it.
    p.group.updateMatrixWorld(true);
    for (const n of ['lf', 'rf']) {
      const hand = p.group.getObjectByName(n)!.localToWorld(new Vector3(0, -0.25, 0));
      expect(hand.distanceTo(b.group.position.clone().setY(b.group.position.y + 0.12)), `${who} ${n}`).toBeLessThan(0.3);
    }
    // Down again on the floor, when it got free.
    s.baby.does = 'crawl';
    s.adult.does = 'still';
    run([b, p], s, 0.4, 20);
    expect(b.group.position.y).toBe(0);
  }
});

test('from the arms into the high chair, without touching the floor', () => {
  const s = game(), b = new BabyFigure();
  s.adult = { x: 1.9, z: 1.7, does: 'carry' };
  s.baby = { x: 1.9, z: 1.7, does: 'caught' };
  const t = run(b, s, 0.5);
  s.baby.does = 'seated';
  s.adult.does = 'still';
  run(b, s, 0.6, t, () => expect(b.group.position.y).toBeGreaterThan(SEAT_Y - 0.01));
  expect(b.group.position.x).toBeCloseTo(PIECES.highchair.x, 5);
  expect(b.group.position.y).toBeCloseTo(SEAT_Y, 5);
  expect(b.group.position.z).toBeCloseTo(PIECES.highchair.z, 5);
});

test('everything they do is a pose of its own, and a sound one', () => {
  const looks = (make: () => Figure, set: (s: FamilyState) => void): number[] => {
    const s = game(), f = make();
    run(f, s, 0.2);
    set(s);
    run(f, s, 0.5, 5.2);
    const j = joints(f);
    expect(j.every(Number.isFinite)).toBe(true);
    return j;
  };
  const sets: [string, () => Figure, ((s: FamilyState) => void)[]][] = [
    ['baby', () => new BabyFigure(), [
      ...BABY_DOES.map((d) => (s: FamilyState) => void (s.baby.does = d)),
      ...(['baby', 'parent'] as Role[]).map((w) => (s: FamilyState) => void (s.winner = w)),
    ]],
    ...(['mommy', 'daddy'] as const).map((who): [string, () => Figure, ((s: FamilyState) => void)[]] => [who, () => new ParentFigure(who), [
      // A walk is a walk only on the way somewhere; standing still it is standing.
      ...PARENT_DOES.filter((d) => d !== 'walk').map((d) => (s: FamilyState) => void (s.adult.does = d)),
      ...(['baby', 'parent'] as Role[]).map((w) => (s: FamilyState) => void (s.winner = w)),
    ]]),
  ];
  for (const [name, make, all] of sets) {
    // Crawling on the spot is waiting on all fours.
    const seen = all.filter((_, i) => name !== 'baby' || BABY_DOES[i] !== 'crawl').map((set) => looks(make, set));
    seen.forEach((a, i) => seen.forEach((b, j) => {
      if (i < j) expect(apart(a, b), `${name} ${i} ${j}`).toBeGreaterThan(0.25);
    }));
  }
  // Under way the legs do move.
  const s = game(), p = new ParentFigure('mommy'), b = new BabyFigure();
  s.adult.does = 'walk';
  s.baby.does = 'crawl';
  const swing = { thigh: 0, leg: 0 };
  run([p, b], s, 1, 5, () => {
    s.adult.x += 2 * DT;
    s.baby.x -= 1.7 * DT;
    swing.thigh = Math.max(swing.thigh, Math.abs(p.group.getObjectByName('ll')!.rotation.x));
    swing.leg = Math.max(swing.leg, Math.abs(b.group.getObjectByName('baby-left-leg')!.rotation.x - 0.72));
  });
  expect(swing.thigh).toBeGreaterThan(0.4);
  expect(swing.leg).toBeGreaterThan(0.3);
});

test('they stand on the floor and not in it', () => {
  for (const who of ['mommy', 'daddy'] as const) for (const does of PARENT_DOES) {
    const s = game(who), p = new ParentFigure(who);
    s.adult.does = does;
    run(p, s, 0.6);
    const at = bounds(p);
    expect(at.min.y, `${who} ${does}`).toBeGreaterThan(-0.09);
    expect(at.min.y, `${who} ${does}`).toBeLessThan(0.1);
    expect(at.max.y, `${who} ${does}`).toBeLessThan(2);
  }
});

test('little to draw, and all of it given back', () => {
  for (const f of [new BabyFigure(), new ParentFigure('mommy'), new ParentFigure('daddy')] as Figure[]) {
    let calls = 0, triangles = 0, given = 0;
    const own = new Set<{ addEventListener(type: 'dispose', f: () => void): void }>();
    f.group.traverse((o) => {
      if (!(o as Mesh).isMesh) return;
      const m = o as Mesh;
      calls++;
      triangles += m.geometry.index!.count / 3;
      own.add(m.geometry as never).add(m.material as Material as never);
    });
    expect(calls).toBeLessThanOrEqual(9);
    expect(triangles).toBeLessThan(9000);
    for (const o of own) o.addEventListener('dispose', () => void given++);
    f.dispose();
    expect(given).toBe(own.size);
  }
});

test('the baby on the back of a bike is as it was', () => {
  const b = new Baby({ helmet: true });
  const count = b.skin.map((m) => m.geometry.getAttribute('position').count);
  const house = new BabyFigure();
  expect(house.group.getObjectByName('baby-torso')).toBeDefined();
  // No big diaper there, and the head where it was.
  expect((house.group.getObjectByName('baby-torso') as Mesh).geometry.getAttribute('position').count).toBeGreaterThan(count[0]!);
  b.pose('ride', 1, 0);
  expect(b.skin[1]!.position.toArray()).toEqual([0, 0.285, 0]);
  expect(inArms({ x: 0, z: 0, heading: 0, gait: 0 }, 'mommy', { x: 0, y: 0, z: 0, heading: 0 }).x).toBeGreaterThan(0);
});
