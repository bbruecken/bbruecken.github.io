/** The room of the house game: everything where the layout says, messes come and go, and a hidden baby stays hidden. */
import { describe, expect, it, vi } from 'vitest';
import {
  BufferGeometry, InstancedMesh, Light, Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Vector3, type Material, type Object3D,
} from 'three';
import { HALF, HIDES, MESS_LIST, MESSES, PIECES, type FamilyState, type Mess, type PieceName } from '../src/family/house.ts';
import { beside, FamilyRoom, fovFor, WINDOW } from '../src/family/room.ts';

const messes = (...on: Mess[]): FamilyState['messes'] => Object.fromEntries(MESS_LIST.map((m) => [m, on.includes(m)])) as FamilyState['messes'];
const make = (patch: Partial<FamilyState> = {}): FamilyState => ({
  left: 100, happy: 50, rush: false, parent: 'mommy',
  baby: { x: 0.5, z: -1.6, does: 'still' }, adult: { x: -1, z: 1.7, does: 'still' },
  messes: messes(), progress: { baby: 0, adult: 0 }, wait: { scoot: 0, boo: 0, rattle: 0 }, rattle: null, said: null, winner: null,
  ...patch,
});
const named = (room: FamilyRoom, name: string): Mesh => room.group.getObjectByName(name) as Mesh;
const piece = (name: PieceName): { x: number; z: number; w: number; d: number } => PIECES[name];
const play = (room: FamilyRoom, s: FamilyState, me: 'baby' | 'parent', from: number, steps: number): number => {
  for (let i = 0; i < steps; i++) room.update(s, me, (from += 1 / 60), 1 / 60);
  return from;
};

/** What is drawn: invisible parents hide their children. */
function drawn(root: Object3D): Mesh[] {
  const out: Mesh[] = [];
  root.traverseVisible((o) => { if (o instanceof Mesh && !(o instanceof InstancedMesh && o.count === 0)) out.push(o); });
  return out;
}
function triangles(m: Mesh): number {
  const g = m.geometry as BufferGeometry, all = g.index?.count ?? g.getAttribute('position').count;
  return (Math.min(all, g.drawRange.count) / 3) * (m instanceof InstancedMesh ? m.count : 1);
}
/** Everything about the picture: what is there, where, how much of it, in which material and color. */
const look = (room: FamilyRoom): string[] => {
  room.group.updateMatrixWorld(true);
  return drawn(room.group).map((m) => {
    const mat = m.material as MeshBasicMaterial;
    return [m.name, triangles(m), m.geometry.drawRange.start, mat.opacity.toFixed(4), mat.color.getHex(), ...m.matrixWorld.elements.map((e) => e.toFixed(5)),
      ...(m instanceof InstancedMesh ? Array.from(m.instanceMatrix.array.slice(0, m.count * 16), (e) => e.toFixed(4)) : [])].join(' ');
  });
};

/** Lowest and highest point of a mesh over a rectangle, in the room. */
function span(m: Mesh, x0: number, x1: number, z0: number, z1: number): { low: number; high: number } {
  m.updateMatrixWorld(true);
  const p = m.geometry.getAttribute('position'), v = new Vector3();
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
    if (v.x < x0 || v.x > x1 || v.z < z0 || v.z > z1) continue;
    low = Math.min(low, v.y);
    high = Math.max(high, v.y);
  }
  return { low, high };
}

describe('the furniture', () => {
  it('fills its place on the floor and no more, and leaves room to crawl under', () => {
    const room = new FamilyRoom();
    room.update(make(), 'parent', 0, 0);
    room.group.updateMatrixWorld(true);
    for (const name of HIDES) {
      const m = named(room, `room-${name}`), p = piece(name), v = new Vector3(), at = m.geometry.getAttribute('position');
      const box = { x0: 9, x1: -9, z0: 9, z1: -9 };
      for (let i = 0; i < at.count; i++) {
        v.fromBufferAttribute(at, i).applyMatrix4(m.matrixWorld);
        box.x0 = Math.min(box.x0, v.x); box.x1 = Math.max(box.x1, v.x); box.z0 = Math.min(box.z0, v.z); box.z1 = Math.max(box.z1, v.z);
      }
      for (const [is, should] of [[box.x0, p.x - p.w / 2], [box.x1, p.x + p.w / 2], [box.z0, p.z - p.d / 2], [box.z1, p.z + p.d / 2]] as const)
        expect(Math.abs(is - should), name).toBeLessThan(0.08);
      // Rays straight up from the floor, all over the middle: the corners of large boards alone would say little.
      const ray = new Raycaster();
      for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
        ray.set(new Vector3(p.x + (i / 3) * (p.w / 2 - 0.2), 0.001, p.z + (j / 3) * (p.d / 2 - 0.2)), new Vector3(0, 1, 0));
        const hit = ray.intersectObject(m, false)[0];
        expect(hit?.distance ?? 9, `${name} ${i} ${j}`).toBeGreaterThan(0.45);
      }
    }
    for (const name of ['counter', 'toybox', 'highchair'] as const) {
      const p = piece(name);
      const { high } = span(named(room, 'room-static'), p.x - p.w / 2 - 0.05, p.x + p.w / 2 + 0.05, p.z - p.d / 2 - 0.05, p.z + p.d / 2 + 0.05);
      expect(high, name).toBeGreaterThan(0.4);
    }
    room.dispose();
  });

  it('shakes when the baby under it giggles, and only then', () => {
    for (const me of ['baby', 'parent'] as const) for (const name of HIDES) {
      const room = new FamilyRoom(), p = piece(name), under = { x: p.x, z: p.z };
      const still = make({ baby: { ...under, does: 'still' } });
      const t = play(room, still, me, 0, 30);
      for (const other of HIDES) expect(named(room, `room-${other}`).rotation.z).toBe(0);
      room.update({ ...still, baby: { ...under, does: 'giggle' } }, me, t + 0.02, 0.016);
      for (const other of HIDES) expect(named(room, `room-${other}`).rotation.z !== 0).toBe(other === name);
      room.dispose();
    }
  });
});

describe('the messes', () => {
  it('appear where the baby made them and go again, with a burst each time', () => {
    const room = new FamilyRoom(), mesh = named(room, 'room-messes');
    let t = play(room, make(), 'parent', 0, 2);
    const index = mesh.geometry.index!, tidy = mesh.geometry.drawRange.count, tidyIndex = index.array.slice(0, tidy);
    const flying = (): number => ['fx-stars', 'fx-puffs'].reduce((n, f) => n + (named(room, f) as InstancedMesh).count, 0);
    for (const name of MESS_LIST) {
      const at = MESSES[name], s = make({ messes: messes(name) });
      t = play(room, s, 'parent', t, 3);
      expect(flying(), name).toBeGreaterThan(0);
      t = play(room, s, 'parent', t, 150);
      expect(flying(), name).toBe(0);
      // Triangles on the floor round the place: many more than when it is tidy.
      const near = (): number => {
        const p = mesh.geometry.getAttribute('position');
        let n = 0;
        for (let i = 0; i < mesh.geometry.drawRange.count; i++) {
          const v = index.getX(i);
          if (p.getY(v) < 0.12 && Math.hypot(p.getX(v) - at.x, p.getZ(v) - at.z) < 0.7) n++;
        }
        return n;
      };
      const dirty = near();
      t = play(room, make(), 'parent', t, 3);
      expect(flying(), name).toBeGreaterThan(0);
      t = play(room, make(), 'parent', t, 150);
      expect(dirty, name).toBeGreaterThan(near() + 30);
      expect(mesh.geometry.drawRange.count).toBe(tidy);
      expect(index.array.slice(0, tidy)).toEqual(tidyIndex);
    }
    room.dispose();
  });

  it('that lie there already when one comes in do not burst', () => {
    const room = new FamilyRoom();
    room.update(make({ messes: messes(...MESS_LIST), said: { n: 8, what: 'caught' } }), 'baby', 0, 0.016);
    for (const f of ['fx-stars', 'fx-puffs', 'fx-hearts']) expect(named(room, f).visible).toBe(false);
    room.dispose();
  });
});

describe('what each may see', () => {
  /** Parent screens with the baby under one piece and under another must be the same picture, whatever the baby does but giggle. */
  it('gives nothing of a hidden baby away to the grown-up', () => {
    for (const adult of [{ x: 0, z: -1, does: 'walk' }, { x: -2.6, z: 0.4, does: 'peek' }, { x: 2.4, z: 1.3, does: 'clean' }] as const) {
      const views = HIDES.flatMap((name) => (['still', 'crawl', 'scoot'] as const).map((does) => {
        const room = new FamilyRoom(), p = piece(name);
        const s = make({ adult, baby: { x: p.x + 0.1, z: p.z, does }, messes: messes('toys'), rattle: { x: 1, z: -2, left: 1 } });
        let t = play(room, s, 'parent', 0, 20);
        // Things are said and done meanwhile, some of them about the baby.
        for (const [n, what] of (['hidden', 'caught', 'boo', 'wriggled'] as const).entries()) t = play(room, { ...s, said: { n: n + 1, what } }, 'parent', t, 5);
        expect(named(room, 'room-table').parent!.children.every((o) => !(o instanceof Mesh) || (o.material as Material).opacity !== 0.38)).toBe(true);
        const seen = look(room);
        room.dispose();
        return seen;
      }));
      for (const v of views) expect(v).toEqual(views[0]);
    }
  });

  it('shows the baby to itself through the furniture, and to the grown-up when it giggles or is out', () => {
    const room = new FamilyRoom(), p = piece('sofa'), under = { x: p.x, z: p.z };
    const figure = room.group.children.filter((o) => !(o instanceof Mesh))[0]!;
    const glass = (name: PieceName): boolean => (named(room, `room-${name}`).material as Material).transparent;
    room.update(make({ baby: { ...under, does: 'still' } }), 'baby', 0, 0.016);
    expect([figure.visible, glass('sofa'), glass('table'), glass('bench')]).toEqual([true, true, false, false]);
    room.update(make({ baby: { ...under, does: 'still' } }), 'parent', 0, 0.016);
    expect([figure.visible, glass('sofa')]).toEqual([false, false]);
    room.update(make({ baby: { ...under, does: 'giggle' } }), 'parent', 0, 0.016);
    expect([figure.visible, glass('sofa')]).toEqual([true, false]);
    room.update(make(), 'parent', 0, 0.016);
    expect(figure.visible).toBe(true);
    // Behind the table, not under it: seen through as well.
    room.update(make({ baby: { x: 0, z: 1.15, does: 'still' } }), 'baby', 0, 0.016);
    expect(glass('table')).toBe(true);
    room.dispose();
  });

  it('marks the places where one can do something, each for the one who can', () => {
    const room = new FamilyRoom(), ring = named(room, 'fx-ring'), frame = named(room, 'fx-frame');
    const at = (s: FamilyState, me: 'baby' | 'parent'): [number, number] | null => {
      room.update(s, me, 1, 0.016);
      return ring.visible ? [ring.position.x, ring.position.z] : null;
    };
    const f = MESSES.flour, by = { x: f.x - 0.4, z: f.z }, far = { x: -2, z: -1 };
    expect(at(make({ baby: { ...by, does: 'still' } }), 'baby')).toEqual([f.x, f.z]);
    expect(at(make({ baby: { ...by, does: 'still' }, messes: messes('flour') }), 'baby')).toBeNull();
    expect(at(make({ baby: { ...far, does: 'still' }, adult: { ...by, does: 'still' } }), 'parent')).toBeNull();
    expect(at(make({ baby: { ...far, does: 'still' }, adult: { ...by, does: 'still' }, messes: messes('flour') }), 'parent')).toEqual([f.x, f.z]);
    // The baby comes first.
    expect(at(make({ baby: { x: by.x - 0.5, z: by.z, does: 'still' }, adult: { ...by, does: 'still' }, messes: messes('flour') }), 'parent')).toEqual([by.x - 0.5, by.z]);
    expect(at(make({ adult: { ...far, does: 'carry' }, baby: { ...far, does: 'caught' } }), 'parent')).toEqual([PIECES.highchair.x, PIECES.highchair.z]);
    room.update(make({ adult: { x: 0, z: -0.9, does: 'still' } }), 'parent', 1, 0.016);
    expect([frame.visible, beside({ x: 0, z: -0.9 }, 'table')]).toEqual([true, true]);
    room.update(make({ adult: { x: 0, z: -2.2, does: 'still' } }), 'parent', 1, 0.016);
    expect(frame.visible).toBe(false);
    room.update(make({ baby: { x: 0, z: -0.9, does: 'still' } }), 'baby', 1, 0.016);
    expect(frame.visible).toBe(false);
    room.dispose();
  });

  it('drops the rattle from above where it landed, shakes it, and takes it away', () => {
    const room = new FamilyRoom(), rattle = named(room, 'fx-rattle');
    let t = play(room, make(), 'parent', 0, 2);
    expect(rattle.visible).toBe(false);
    const s = make({ rattle: { x: -2, z: 1, left: 2 } });
    t = play(room, s, 'parent', t, 1);
    expect([rattle.position.x, rattle.position.z]).toEqual([-2, 1]);
    expect(rattle.position.y).toBeGreaterThan(1);
    t = play(room, s, 'parent', t, 40);
    expect(rattle.position.y).toBeLessThan(0.1);
    const before = rattle.rotation.y;
    t = play(room, s, 'parent', t, 2);
    expect(rattle.rotation.y).not.toBe(before);
    play(room, make(), 'parent', t, 1);
    expect(rattle.visible).toBe(false);
    room.dispose();
  });
});

describe('the whole picture', () => {
  it('has the floor, both players at every edge and the open window in view', () => {
    const room = new FamilyRoom(), { eye, look: to, fov } = room.view;
    for (const aspect of [16 / 9, 1.6, 4 / 3]) {
      const c = new PerspectiveCamera(fovFor(aspect, fov), aspect, 0.1, 100);
      c.position.set(...eye);
      c.lookAt(...to);
      c.updateMatrixWorld(true);
      const points = [[WINDOW.half, WINDOW.sill, HALF.z], [-WINDOW.half, WINDOW.top, HALF.z]];
      for (const x of [-HALF.x, HALF.x]) for (const z of [-HALF.z, HALF.z]) points.push([x, 0, z]);
      for (const [x, y, z] of points) {
        const n = new Vector3(x, y, z).project(c);
        expect(Math.max(Math.abs(n.x), Math.abs(n.y)), `${aspect.toFixed(2)}: ${x} ${y} ${z}`).toBeLessThan(1);
      }
    }
    // Nothing in the window, and nothing but furniture between the camera and the floor.
    room.update(make(), 'parent', 0, 0);
    room.group.updateMatrixWorld(true);
    const from = new Vector3(...eye), ray = new Raycaster(), still = ['room-static', 'room-messes', ...HIDES.map((h) => `room-${h}`)].map((n) => named(room, n));
    for (let i = -5; i <= 5; i++) for (let j = 0; j <= 6; j++) {
      const p = new Vector3((i / 5) * 1.3, WINDOW.sill + 0.25 + (j / 6) * (WINDOW.top - WINDOW.sill - 0.45), HALF.z + 0.3);
      ray.set(from, p.sub(from).normalize());
      ray.far = 14;
      expect(ray.intersectObjects(still, false).filter((h) => h.point.z > HALF.z - 0.4)).toHaveLength(0);
    }
    for (let x = -4.2; x <= 4.2; x += 0.7) {
      ray.set(from, new Vector3(x, 0, -1.9).sub(from).normalize());
      ray.far = 30;
      const hit = ray.intersectObjects(still, false)[0]!;
      expect(hit.point.y, `floor at ${x}`).toBeLessThan(1.3);
      expect(Math.abs(hit.point.x - x)).toBeLessThan(0.7);
    }
    room.dispose();
  });

  it('moves the hand of the clock once round in a game', () => {
    const room = new FamilyRoom(), hand = named(room, 'room-clock-hand');
    room.update(make({ left: 120 }), 'baby', 0, 0.016);
    expect(hand.rotation.z).toBeCloseTo(0);
    room.update(make({ left: 60 }), 'baby', 0, 0.016);
    expect(hand.rotation.z).toBeCloseTo(Math.PI);
    room.dispose();
  });

  it('stays within its means, unlit, with everything going on at once', () => {
    const room = new FamilyRoom();
    let t = play(room, make(), 'parent', 0, 1);
    const busy = make({
      messes: messes(...MESS_LIST), baby: { x: 0, z: 0.3, does: 'giggle' }, adult: { x: -1.6, z: -1.6, does: 'still' },
      rattle: { x: 1, z: -2, left: 2 }, said: { n: 1, what: 'boo' },
    });
    t = play(room, busy, 'parent', t, 30);
    const shown = drawn(room.group), own = shown.filter((m) => /^(room|fx)-/.test(m.name));
    expect(own.length).toBeLessThanOrEqual(14);
    expect(own.reduce((n, m) => n + triangles(m), 0)).toBeLessThan(45_000);
    // All of it, with the two figures.
    expect(shown.reduce((n, m) => n + triangles(m), 0)).toBeLessThan(60_000);
    room.group.traverse((o) => {
      expect(o instanceof Light).toBe(false);
      if (o instanceof Mesh) expect(o.material).toBeInstanceOf(MeshBasicMaterial);
    });
    room.dispose();
  });

  it('changes who the grown-up is, and lets go of everything it made', () => {
    const gone = vi.spyOn(BufferGeometry.prototype, 'dispose');
    const room = new FamilyRoom();
    room.update(make(), 'baby', 0, 0.016);
    const count = room.group.children.length;
    gone.mockClear();
    room.update(make({ parent: 'daddy' }), 'baby', 0.1, 0.016);
    expect(room.group.children.length).toBe(count);
    expect(gone).toHaveBeenCalled();
    const geometries = new Set<BufferGeometry>(), materials = new Set<Material>();
    room.group.traverse((o) => { if (o instanceof Mesh) { geometries.add(o.geometry); materials.add(o.material as Material); } });
    const spies = [...geometries, ...materials].map((x) => {
      const spy = vi.fn();
      x.addEventListener('dispose', spy);
      return spy;
    });
    room.dispose();
    for (const s of spies) expect(s).toHaveBeenCalled();
    gone.mockRestore();
  });
});
