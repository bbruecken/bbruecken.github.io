import { BoxGeometry, InstancedMesh, Mesh, MeshBasicMaterial, Scene, type Material, type WebGLRenderer } from 'three';
import { expect, it } from 'vitest';
import { Early } from '../src/render/early.ts';

it('draws every hidden thing once, one a frame and a single triangle of it, and leaves it as it was', () => {
  const done = new Set<Material>();
  const early = new Early({ properties: { get: (m: Material) => ({ programs: new Map(done.has(m) ? [['a', 1]] : []) }) } } as unknown as WebGLRenderer);
  const scene = new Scene(), seen = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  const hidden = new Mesh(new BoxGeometry(), new MeshBasicMaterial()), heap = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 9);
  hidden.visible = heap.visible = false;
  heap.count = 0;
  hidden.geometry.setDrawRange(0, 12);
  scene.add(seen, hidden, heap);
  done.add(seen.material);
  const frames: number[] = [];
  early.start();
  for (let i = 0; i < 5; i++) {
    early.before();
    const shown = [hidden, heap].filter((m) => m.visible);
    for (const m of shown) {
      expect(m.geometry.drawRange.count).toBe(3);
      done.add(m.material as Material);
    }
    if (heap.visible) expect(heap.count).toBe(1);
    frames.push(shown.length);
    early.after(scene);
  }
  expect(frames).toEqual([0, 1, 1, 0, 0]);
  expect([hidden.visible, heap.visible, heap.count, hidden.geometry.drawRange.count]).toEqual([false, false, 0, 12]);
  expect(early.left).toBe(0);
});
