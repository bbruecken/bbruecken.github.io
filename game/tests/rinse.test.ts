/** Water and licks clean a bike, its rider and the baby on the back, and only where they touch. */
import '../src/ride/same-math.ts';
import { Vector3, type Mesh } from 'three';
import { expect, test } from 'vitest';
import { getMap } from '../src/maps/index.ts';
import { BikeModel, DEFAULT_LIVERY } from '../src/render/bike.ts';
import { CELLS, waterOf, type Wetting } from '../src/render/rinse.ts';
import { ZONES } from '../src/render/zones.ts';
import { armAt, meets } from '../src/ride/swings.ts';

const DRY: Wetting = { water: () => null, licks: [] };
const pool = (level: number): Wetting => ({ water: () => level, licks: [] });
const EACH = CELLS ** 3;

function ride(m: BikeModel, seconds: number, by = DRY, surface: 'mud' | 'hardpack' = 'mud') {
  const wheel = { grounded: true, surface, slip: 0.6 };
  for (let t = 0; t < seconds; t += 0.1) {
    m.mud.update({ speed: 12, front: wheel, rear: wheel, landing: 0 }, 0.1);
    m.wet(by, 0.1);
  }
}
function dirty(passenger = false): BikeModel {
  const m = new BikeModel();
  if (passenger) m.setLivery({ ...DEFAULT_LIVERY, style: { passenger: true } });
  m.root.position.set(0, 0.75, 0);
  m.root.updateMatrixWorld(true);
  ride(m, 20);
  return m;
}
/** Every cell in the world, and how clean it is. */
function cells(m: BikeModel): { at: Vector3; clean: number }[] {
  const { clean, low, size } = m.rinse, { bones, boneInverses } = m.mesh.skeleton, out = [];
  for (let b = 0; b < bones.length; b++)
    for (let i = 0; i < EACH; i++) {
      const k = 1 / (CELLS - 1), cell = new Vector3(i % CELLS, Math.floor(i / CELLS) % CELLS, Math.floor(i / CELLS ** 2)).multiplyScalar(k);
      out.push({ at: cell.multiply(size[b]!).add(low[b]!).applyMatrix4(boneInverses[b]!).applyMatrix4(bones[b]!.matrixWorld), clean: clean[b * EACH + i]! });
    }
  return out;
}
/** How far the colors of the baby are from those of a clean one, and where. */
function stains(m: BikeModel): { at: Vector3; off: number }[] {
  const out: { at: Vector3; off: number }[] = [], colors = (model: BikeModel) => {
    const found: Mesh[] = [];
    model.root.traverse((o) => void (/^baby-(torso|head|left|right)/.test(o.name) && found.push(o as Mesh)));
    return found;
  };
  const fresh = new BikeModel();
  fresh.setLivery({ ...DEFAULT_LIVERY, style: { passenger: true } });
  const plain = colors(fresh);
  colors(m).forEach((mesh, k) => {
    const now = mesh.geometry.getAttribute('color'), was = plain[k]!.geometry.getAttribute('color'), at = mesh.geometry.getAttribute('position');
    for (let i = 0; i < now.count; i++)
      out.push({
        at: new Vector3().fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld),
        off: Math.abs(now.getX(i) - was.getX(i)) + Math.abs(now.getY(i) - was.getY(i)) + Math.abs(now.getZ(i) - was.getZ(i)),
      });
  });
  return out;
}
const mean = (n: readonly number[]) => n.reduce((a, b) => a + b, 0) / n.length;

test('water cleans what is under it and nothing above', () => {
  const m = dirty();
  m.wet(pool(0.5), 0.01);
  for (const { at, clean } of cells(m)) if (Math.abs(at.y - 0.5) > 1e-3) expect(clean).toBe(at.y < 0.5 ? 1 : 0);
  expect(m.mud.amount('front'), 'the rest is as dirty as before').toBeGreaterThan(0.4);
});

test('a lick cleans its own stripe', () => {
  const m = dirty();
  const lick = { from: { x: -3, y: 1.1, z: 0.5 }, to: { x: 3, y: 1.1, z: 0.5 }, thick: 0.2 };
  m.wet({ water: () => null, licks: [lick] }, 0.01);
  const all = cells(m), off = (p: Vector3) => Math.hypot(p.y - 1.1, p.z - 0.5);
  expect(all.filter((c) => c.clean === 1).length).toBeGreaterThan(100);
  for (const c of all) {
    if (off(c.at) < 0.2) expect(c.clean).toBe(1);
    if (off(c.at) > 0.4) expect(c.clean).toBe(0);
  }
});

test('a clean spot stays on the part it is on, and riding covers it again', () => {
  const m = dirty();
  m.wet(pool(0.5), 0.01);
  const was = m.rinse.clean.slice();
  m.root.position.set(40, 3, -7);
  m.root.rotation.set(0.4, 1, 0.3);
  m.wet(DRY, 0.01);
  expect(m.rinse.clean).toEqual(was);
  ride(m, 4);
  expect(mean([...m.rinse.clean])).toBeLessThan(mean([...was]) * 0.8);
  ride(m, 60);
  expect(mean([...m.rinse.clean])).toBeLessThan(mean([...was]) * 0.15);
});

test('hard ground never makes a clean spot dirtier than hard ground does', () => {
  const m = dirty();
  m.wet(pool(5), 0.01);
  ride(m, 60, DRY, 'hardpack');
  const rear = m.mud.amount('rear'), zone = ZONES.indexOf('rear');
  expect(rear * (1 - Math.max(0, 1 - m.mud.most[zone]! / rear))).toBeLessThan(0.35);
  expect(Math.max(...m.rinse.clean)).toBeGreaterThan(0.2);
});

test('the baby gets on clean, gets dirty riding, and is washed only where it is touched', () => {
  const m = new BikeModel();
  m.setLivery({ ...DEFAULT_LIVERY, style: { passenger: true } });
  m.root.position.set(0, 0.75, 0);
  m.root.updateMatrixWorld(true);
  expect(mean(stains(m).map((s) => s.off))).toBe(0);
  ride(m, 0.5);
  const little = mean(stains(m).map((s) => s.off));
  ride(m, 25);
  const much = mean(stains(m).map((s) => s.off));
  expect(little).toBeGreaterThan(0);
  expect(much).toBeGreaterThan(little * 1.5);
  const before = stains(m), ys = before.map((s) => s.at.y).sort((a, b) => a - b), middle = ys[ys.length >> 1]!;
  m.wet(DRY, 1);
  m.wet(pool(middle), 1);
  const after = stains(m);
  expect(mean(after.filter((s) => s.at.y < middle - 0.01).map((s) => s.off))).toBeLessThan(0.002);
  expect(mean(after.filter((s) => s.at.y > middle + 0.01).map((s) => s.off))).toBeGreaterThan(much * 0.5);
  m.mud.wash();
  expect(mean(stains(m).map((s) => s.off)), 'a clean bike has a clean baby').toBeCloseTo(0, 6);
});

test('every map with water washes, and lava does not', () => {
  const iowa = getMap('iowa'), { pond } = iowa.farm!;
  expect(waterOf(iowa)(pond.x, pond.z)).toBe(pond.level);
  expect(waterOf(iowa)(pond.x + pond.rx * 1.01, pond.z)).toBeNull();
  const lava = { waters: [{ kind: 'lava' as const, level: 5, x0: -9, x1: 9, z0: -9, z1: 9 }] };
  expect(waterOf(lava)(0, 0)).toBeNull();
});

test('a lick of the dog in Missouri that knocks a bike also cleans some of it', () => {
  const map = getMap('missouri'), tongue = map.swings!.find((s) => s.kind === 'tongue')!;
  const UP = { x: 0, y: 0, z: 0, w: 1 };
  const aim = { heading: tongue.mid, far: (tongue.neck ?? 0) + tongue.reach * 0.7 };
  const x = tongue.x + Math.sin(aim.heading) * aim.far, z = tongue.z + Math.cos(aim.heading) * aim.far;
  const m = dirty(), at = { x, y: map.ground.height(x, z) + 0.75, z };
  m.root.position.set(x, map.ground.height(x, z), z);
  let hits = 0;
  for (let t = 0; t < tongue.every && !hits; t += 1 / 60) {
    if (!meets(tongue, map.ground, at, UP, t, aim)) continue;
    hits++;
    m.wet({ water: () => null, licks: [{ ...armAt(tongue, map.ground, t, aim), thick: tongue.thick }] }, 0.01);
  }
  expect(hits).toBe(1);
  const share = mean([...m.rinse.clean]);
  expect(share).toBeGreaterThan(0.01);
  expect(share).toBeLessThan(0.9);
});

test('a rider lying in the water away from the bike is washed, and the bike is not', () => {
  const m = dirty(), far = { water: (x: number) => (x > 5 ? 9 : null), licks: [] }, { bones } = m.mesh.skeleton;
  // The rider's bones, as a fall leaves them.
  for (const b of bones.slice(7)) b.position.x += 8;
  m.wet(far, 0.01);
  const each = bones.map((_, b) => mean([...m.rinse.clean.subarray(b * EACH, (b + 1) * EACH)]));
  expect(Math.min(...each.slice(7))).toBe(1);
  expect(Math.max(...each.slice(0, 7))).toBe(0);
});
