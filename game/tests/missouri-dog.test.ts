/** Giant Missouri dog: triangle/draw-call/update budgets, mouth alignment, ground clearance, Paw Alley and body motion. */
import { performance } from 'node:perf_hooks';
import { Mesh, MeshLambertMaterial, SkinnedMesh, Vector3 } from 'three';
import { expect, test } from 'vitest';
import type { DogPose } from '../src/contracts/map.ts';
import { createDog } from '../src/render/places/missouri-dog.ts';
import { MOUTH_REST } from '../src/render/places/missouri-dog-rig.ts';
import { decorate, createShared, type Patch } from '../src/render/shade.ts';

const REST_POSE: DogPose = { turn: 0, eager: 0, crouch: 0, lunge: 0, mouth: 0.25, tail: 0 };
const shared = createShared();
const paint = (patch: Patch = { key: 'dog' }) => decorate(new MeshLambertMaterial({ vertexColors: true }), shared, patch);

/** Collects every Mesh/SkinnedMesh inside the dog group. */
function meshesOf(dog: ReturnType<typeof createDog>): Mesh[] {
  const out: Mesh[] = [];
  dog.group.traverse((o) => {
    if ((o as Mesh).isMesh) out.push(o as Mesh);
  });
  return out;
}

/** Evaluates vertex `i` of `mesh` in dog-local coordinates after `updateMatrixWorld(true)`. */
function vertexAt(mesh: Mesh, i: number, out: Vector3): Vector3 {
  const pos = mesh.geometry.getAttribute('position');
  out.set(pos.getX(i), pos.getY(i), pos.getZ(i));
  if ((mesh as SkinnedMesh).isSkinnedMesh) {
    (mesh as SkinnedMesh).applyBoneTransform(i, out);
  }
  return out;
}

/** Exact mouth back / tongue start in dog-local coordinates from `ride/swings.ts`. */
function expectedMouth(p: DogPose): Vector3 {
  const dist = 11.5 - 2.5 * p.crouch + 5.0 * p.lunge;
  return new Vector3(Math.sin(p.turn) * dist, 10.5 - 1.5 * p.crouch - 4.0 * p.lunge, 9.0 + Math.cos(p.turn) * dist);
}

test('triangle, draw-call, and per-frame update budgets, with no NaN', () => {
  const dog = createDog(paint);
  const meshes = meshesOf(dog);

  expect(meshes.length).toBeGreaterThan(0);
  expect(meshes.length).toBeLessThanOrEqual(10);

  let tris = 0;
  for (const m of meshes) {
    const g = m.geometry;
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const col = g.getAttribute('color');
    tris += (g.index ? g.index.count : pos.count) / 3;
    for (let i = 0; i < pos.count; i++) {
      expect(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i))).toBe(true);
      expect(Number.isFinite(norm.getX(i)) && Number.isFinite(norm.getY(i)) && Number.isFinite(norm.getZ(i))).toBe(true);
      expect(Number.isFinite(col.getX(i)) && Number.isFinite(col.getY(i)) && Number.isFinite(col.getZ(i))).toBe(true);
    }
  }
  expect(tris).toBeGreaterThan(1000);
  expect(tris).toBeLessThanOrEqual(45_000);

  // Measure per-frame update speed (average over 600 calls must be well under 0.3 ms).
  const pose: DogPose = { turn: 0.5, eager: 0.8, crouch: 0.2, lunge: 0.6, mouth: 0.9, tail: 0.5 };
  for (let i = 0; i < 50; i++) dog.update(pose, i * 0.016, 0.016);
  const t0 = performance.now();
  const runs = 600;
  for (let i = 0; i < runs; i++) {
    pose.turn = Math.sin(i * 0.05) * 1.1;
    pose.lunge = 0.5 + 0.5 * Math.sin(i * 0.07);
    pose.crouch = 0.5 - 0.5 * Math.sin(i * 0.07);
    dog.update(pose, i * 0.016, 0.016);
  }
  const avgMs = (performance.now() - t0) / runs;
  expect(avgMs).toBeLessThan(0.3);

  dog.dispose();
});

test('mouth tracks tongue root within 0.8 m and nothing goes > 0.3 m under ground across pose grid', () => {
  const dog = createDog(paint);
  const meshes = meshesOf(dog);
  const coat = meshes[0] as SkinnedMesh;

  // Locate the coat vertex closest to MOUTH_REST (0, 10.5, 20.5) on the head/jaw junction, plus verify head bone directly.
  const headBone = coat.skeleton.bones[7]!;
  const headInverse = coat.skeleton.boneInverses[7]!;
  const mouthRest = new Vector3(...MOUTH_REST);
  const tmp = new Vector3();

  const turns = [-1.1, -0.55, 0, 0.55, 1.1];
  const phases: readonly { name: string; crouch: number; lunge: number; mouth: number; eager: number; tail: number }[] = [
    { name: 'rest', crouch: 0, lunge: 0, mouth: 0.25, eager: 0, tail: 0 },
    { name: 'eager', crouch: 0, lunge: 0, mouth: 0.45, eager: 1, tail: 0.6 },
    { name: 'crouch', crouch: 1, lunge: 0, mouth: 0.65, eager: 1, tail: 0.4 },
    { name: 'half-lunge', crouch: 0.2, lunge: 0.5, mouth: 0.9, eager: 1, tail: 0.8 },
    { name: 'lunge', crouch: 0, lunge: 1, mouth: 1.0, eager: 1, tail: 1.0 },
  ];

  for (const turn of turns) {
    for (const ph of phases) {
      const pose: DogPose = { turn, eager: ph.eager, crouch: ph.crouch, lunge: ph.lunge, mouth: ph.mouth, tail: ph.tail };
      const label = `turn=${turn} ${ph.name}`;
      dog.update(pose, 1.7, 1 / 60);
      dog.group.updateMatrixWorld(true);
      coat.skeleton.update();

      // Check transformed back-of-mouth position on the head rig.
      tmp.copy(mouthRest).applyMatrix4(headInverse).applyMatrix4(headBone.matrixWorld);
      const target = expectedMouth(pose);
      expect(tmp.distanceTo(target), `${label} mouth error`).toBeLessThanOrEqual(0.8);

      // Check every vertex of every mesh: finite and never more than 0.3 m under ground; check rump covers tail root.
      let minY = Infinity;
      let lowInfo = '';
      let rumpMinZ = Infinity, rumpMinY = Infinity, rumpMaxY = -Infinity;
      for (const m of meshes) {
        const posAttr = m.geometry.getAttribute('position');
        const count = posAttr.count;
        for (let i = 0; i < count; i++) {
          vertexAt(m, i, tmp);
          expect(Number.isFinite(tmp.x) && Number.isFinite(tmp.y) && Number.isFinite(tmp.z), label).toBe(true);
          if (tmp.y < minY) {
            minY = tmp.y;
            lowInfo = `${m.name}#${i} rest=(${posAttr.getX(i).toFixed(2)},${posAttr.getY(i).toFixed(2)},${posAttr.getZ(i).toFixed(2)}) -> (${tmp.x.toFixed(2)},${tmp.y.toFixed(2)},${tmp.z.toFixed(2)})`;
          }
          if (m === coat && Math.abs(tmp.x) < 3.5 && tmp.z < -23.5) {
            if (tmp.z < rumpMinZ) rumpMinZ = tmp.z;
            if (tmp.y < rumpMinY) rumpMinY = tmp.y;
            if (tmp.y > rumpMaxY) rumpMaxY = tmp.y;
          }
        }
      }
      expect(minY, `${label} minY ${lowInfo}`).toBeGreaterThanOrEqual(-0.3);
      // Tail root sits at (0, 3.4, -26): rump must reach behind -25.8 and span y = 3.4.
      expect(rumpMinZ, `${label} tail root Z coverage`).toBeLessThanOrEqual(-25.8);
      expect(rumpMinY, `${label} tail root Y bottom`).toBeLessThanOrEqual(3.2);
      expect(rumpMaxY, `${label} tail root Y top`).toBeGreaterThanOrEqual(4.2);
    }
  }
  dog.dispose();
});

test('lane between paws is free at rest and chest & haunches move >= 0.8 m between rest and lunge', () => {
  const dog = createDog(paint);
  const meshes = meshesOf(dog);
  const coat = meshes[0] as SkinnedMesh;
  const tmp = new Vector3();

  // 1. At rest (crouch=0, lunge=0): Paw Alley |x| < 7, y < 5, z in [18..36] must be completely free!
  dog.update(REST_POSE, 0, 1 / 60);
  dog.group.updateMatrixWorld(true);
  coat.skeleton.update();

  for (const m of meshes) {
    const count = m.geometry.getAttribute('position').count;
    for (let i = 0; i < count; i++) {
      vertexAt(m, i, tmp);
      const inAlley = Math.abs(tmp.x) < 7 && tmp.y < 5 && tmp.z >= 18 && tmp.z <= 36;
      expect(inAlley, `${m.name} v${i} at (${tmp.x.toFixed(2)}, ${tmp.y.toFixed(2)}, ${tmp.z.toFixed(2)})`).toBe(false);
    }
  }

  // Record rest positions of chest (z in [3..10], y > 5) and haunches (z in [-21..-12], y > 4) vertices.
  const count = coat.geometry.getAttribute('position').count;
  const chestVerts: { i: number; rest: Vector3 }[] = [];
  const haunchVerts: { i: number; rest: Vector3 }[] = [];
  for (let i = 0; i < count; i++) {
    vertexAt(coat, i, tmp);
    if (tmp.z >= 3 && tmp.z <= 10 && tmp.y >= 5) chestVerts.push({ i, rest: tmp.clone() });
    if (tmp.z >= -21 && tmp.z <= -12 && tmp.y >= 4) haunchVerts.push({ i, rest: tmp.clone() });
  }
  expect(chestVerts.length).toBeGreaterThan(20);
  expect(haunchVerts.length).toBeGreaterThan(20);

  // 2. Full lunge: verify both chest and haunch body vertices far from the head move by >= 0.8 m!
  dog.update({ turn: 0, eager: 1, crouch: 0, lunge: 1, mouth: 1, tail: 0.5 }, 0.5, 1 / 60);
  dog.group.updateMatrixWorld(true);
  coat.skeleton.update();

  let maxChestMove = 0;
  for (const v of chestVerts) {
    vertexAt(coat, v.i, tmp);
    maxChestMove = Math.max(maxChestMove, tmp.distanceTo(v.rest));
  }
  let maxHaunchMove = 0;
  for (const v of haunchVerts) {
    vertexAt(coat, v.i, tmp);
    maxHaunchMove = Math.max(maxHaunchMove, tmp.distanceTo(v.rest));
  }

  expect(maxChestMove).toBeGreaterThanOrEqual(0.8);
  expect(maxHaunchMove).toBeGreaterThanOrEqual(0.8);

  dog.dispose();
});
