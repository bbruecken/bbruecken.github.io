import { describe, expect, it, vi } from 'vitest';
import {
  Box3, BufferGeometry, Light, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  PerspectiveCamera, PointLight, Raycaster, Vector3, type Material, type Object3D,
} from 'three';
import { Baby, type BabyMood } from '../src/family/baby.ts';
import { familyHud } from '../src/family/hud.ts';
import { FamilyRoom } from '../src/family/room.ts';
import type { Act, FamilyButton, FamilyState } from '../src/family/rules.ts';

function meshStats(root: Object3D): {
  meshes: Mesh[];
  triangles: number;
  materials: Set<Material>;
  geometries: Set<BufferGeometry>;
} {
  const meshes: Mesh[] = [];
  const materials = new Set<Material>();
  const geometries = new Set<BufferGeometry>();
  let triangles = 0;

  root.traverse((obj) => {
    if (obj instanceof Mesh) {
      meshes.push(obj);
      const geo = obj.geometry as BufferGeometry;
      geometries.add(geo);
      const idx = geo.getIndex();
      if (idx) triangles += idx.count / 3;
      else triangles += (geo.getAttribute('position')?.count ?? 0) / 3;
      const mat = obj.material;
      if (Array.isArray(mat)) {
        for (const m of mat) materials.add(m);
      } else {
        materials.add(mat);
      }
    }
  });
  return { meshes, triangles, materials, geometries };
}

function makeState(patch: Partial<FamilyState> = {}): FamilyState {
  return {
    left: 120,
    happy: 50,
    rush: false,
    act: null,
    fake: 0,
    peek: 0,
    locked: 0,
    sleepy: false,
    streak: 0,
    cooldown: { cry: 0, diaper: 0, food: 0, toy: 0, fake: 0, peek: 0 },
    said: null,
    winner: null,
    ...patch,
  };
}

/** Captures a pose fingerprint of all child transforms & visibilities so tests verify motion. */
function snapshot(root: Object3D): string {
  root.updateMatrixWorld(true);
  const parts: string[] = [];
  root.traverse((obj) => {
    const p = obj.position;
    const r = obj.rotation;
    const s = obj.scale;
    parts.push(
      `${obj.name}:${obj.visible ? 1 : 0}:${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)}:${r.x.toFixed(3)},${r.y.toFixed(3)},${r.z.toFixed(3)}:${s.x.toFixed(3)},${s.y.toFixed(3)},${s.z.toFixed(3)}`,
    );
  });
  return parts.join('|');
}

describe('Baby mesh and poses', () => {
  it('stays within triangle, mesh, material, and height limits (with and without helmet)', () => {
    for (const helmet of [false, true]) {
      const baby = new Baby({ helmet });
      baby.pose('happy', 0, 0);
      baby.group.updateMatrixWorld(true);

      const stats = meshStats(baby.group);
      expect(stats.meshes.length).toBeLessThanOrEqual(12);
      expect(stats.triangles).toBeLessThanOrEqual(2500);
      expect(stats.materials.size).toBe(1);
      const [mat] = [...stats.materials];
      expect(mat).toBeInstanceOf(MeshLambertMaterial);
      expect((mat as MeshLambertMaterial).vertexColors).toBe(true);

      const box = new Box3().setFromObject(baby.group);
      const height = box.max.y - box.min.y;
      expect(box.min.y).toBeCloseTo(0, 1);
      expect(height).toBeGreaterThan(0.55);
      expect(height).toBeLessThan(0.7);

      const spies = [...stats.geometries].map((g) => vi.spyOn(g, 'dispose'));
      const matSpy = vi.spyOn(mat!, 'dispose');
      baby.dispose();
      for (const s of spies) expect(s).toHaveBeenCalledTimes(1);
      expect(matSpy).toHaveBeenCalledTimes(1);
    }
  });

  it('visibly poses for every BabyMood including ride', () => {
    const baby = new Baby({ helmet: true });
    const moods: readonly BabyMood[] = ['happy', 'cry', 'diaper', 'food', 'toy', 'fake', 'sleepy', 'ride'];
    const seen = new Set<string>();
    for (const mood of moods) {
      baby.pose(mood, 0.7, 0.016);
      seen.add(snapshot(baby.group));
    }
    expect(seen.size).toBe(moods.length);
    baby.dispose();
  });
});

describe('FamilyRoom scene, window view, animation, and cleanup', () => {
  it('stays within draw call, triangle, material, and lighting budgets', () => {
    const room = new FamilyRoom();
    const stats = meshStats(room.group);
    expect(stats.meshes.length).toBeLessThanOrEqual(25);
    expect(stats.triangles).toBeLessThanOrEqual(14000);

    for (const mat of stats.materials) {
      const validLambert = mat instanceof MeshLambertMaterial && mat.vertexColors;
      const validBasic = mat instanceof MeshBasicMaterial;
      expect(validLambert || validBasic).toBe(true);
    }

    const lights: Light[] = [];
    room.group.traverse((obj) => {
      if (obj instanceof Light) lights.push(obj);
    });
    expect(lights.length).toBeLessThanOrEqual(1);
    for (const light of lights) {
      expect(light).toBeInstanceOf(PointLight);
      expect(light.castShadow).toBe(false);
    }

    room.dispose();
  });

  it('keeps the middle 70% of the window clear of all room geometry', () => {
    const room = new FamilyRoom();
    room.update(makeState(), 0, 0);
    room.group.updateMatrixWorld(true);

    // Collect every non-character mesh (everything except baby and mommy).
    const roomMeshes: Mesh[] = [];
    room.group.traverse((obj) => {
      if (obj instanceof Mesh && !obj.name.startsWith('baby-') && !obj.name.startsWith('mommy-')) {
        roomMeshes.push(obj);
      }
    });

    const eye = new Vector3(...room.view.eye);
    expect(eye.z).toBeCloseTo(-1.9, 1);
    expect(eye.y).toBeCloseTo(1.65, 1);

    const raycaster = new Raycaster();
    // Window is 2.6 m wide (-1.3..1.3) and 1.25 m tall (0.95..2.20) at z = +2.3.
    // Middle 70%: x in [-0.91, +0.91], y in [1.1375, 2.0125].
    const stepsX = 11;
    const stepsY = 9;
    for (let ix = 0; ix < stepsX; ix++) {
      const wx = -0.91 + (ix / (stepsX - 1)) * 1.82;
      for (let iy = 0; iy < stepsY; iy++) {
        const wy = 1.1375 + (iy / (stepsY - 1)) * 0.875;
        const target = new Vector3(wx, wy, 2.3);
        const dir = target.clone().sub(eye).normalize();
        const dist = eye.distanceTo(target) + 0.5;
        raycaster.set(eye, dir);
        raycaster.far = dist;
        const hits = raycaster.intersectObjects(roomMeshes, false).filter((h) => h.object.visible);
        expect(hits, `ray to window (${wx.toFixed(2)}, ${wy.toFixed(2)}) hit ${hits[0]?.object.name ?? ''}`).toHaveLength(0);
      }
    }

    // Also verify camera at `view` frames baby, mommy, and window center inside NDC [-1, 1].
    const cam = new PerspectiveCamera(room.view.fov, 16 / 9, 0.1, 30);
    cam.position.set(...room.view.eye);
    cam.lookAt(...room.view.look);
    cam.updateMatrixWorld(true);

    const babyObj = room.group.getObjectByName('baby-root');
    const mommyObj = room.group.getObjectByName('mommy-root');
    expect(babyObj).toBeDefined();
    expect(mommyObj).toBeDefined();

    const checkInView = (p: Vector3, label: string) => {
      const ndc = p.clone().project(cam);
      expect(Math.abs(ndc.x), `${label} x`).toBeLessThan(0.95);
      expect(Math.abs(ndc.y), `${label} y`).toBeLessThan(0.95);
      expect(ndc.z, `${label} z`).toBeGreaterThan(-1);
      expect(ndc.z, `${label} z`).toBeLessThan(1);
    };
    checkInView(new Vector3(-0.78, 0.9, 0.55), 'baby');
    checkInView(new Vector3(0.58, 1.0, 0.48), 'mommy');
    checkInView(new Vector3(0, 1.575, 2.3), 'window');

    room.dispose();
  });

  it('visibly moves something for every act, fake, peek, miss, winner, and clock countdown', () => {
    const room = new FamilyRoom();
    room.update(makeState({ left: 120 }), 0.5, 0.016);
    const idleSnap = snapshot(room.group);
    const handStart = room.group.getObjectByName('room-clock-hand')!.rotation.z;

    // Clock hand moves as time counts down.
    room.update(makeState({ left: 60 }), 0.5, 0.016);
    const handHalf = room.group.getObjectByName('room-clock-hand')!.rotation.z;
    expect(Math.abs(handHalf - handStart)).toBeGreaterThan(2.5);

    // Every act visibly changes the scene AND shows its dedicated prop.
    const propByAct: Record<Act, string> = {
      cry: 'fx-tears',
      diaper: 'fx-stink',
      food: 'fx-splats',
      toy: 'fx-rattle',
    };
    for (const kind of ['cry', 'diaper', 'food', 'toy'] as const) {
      room.update(makeState({ act: { kind, left: 1.2, total: 2.4, held: 0.2 } }), 1.2, 0.016);
      expect(snapshot(room.group)).not.toBe(idleSnap);
      expect(room.group.getObjectByName(propByAct[kind])?.visible).toBe(true);
    }

    // Wiping puree shrinks & clears splats after food hit.
    room.update(makeState({ act: { kind: 'food', left: 1.0, total: 2.2, held: 0 } }), 1.5, 0.016);
    expect(room.group.getObjectByName('fx-splats')?.visible).toBe(true);
    room.update(makeState({ said: { n: 1, what: 'hit', act: 'food', points: 8 } }), 1.6, 0.1);
    room.update(makeState({ said: { n: 1, what: 'hit', act: 'food', points: 8 } }), 2.3, 0.7);
    expect(room.group.getObjectByName('fx-splats')?.visible).toBe(false);

    // Fake, peek, miss/oh-no, and mommy win dance each change the scene.
    room.update(makeState({ fake: 0.4 }), 2.5, 0.016);
    expect(snapshot(room.group)).not.toBe(idleSnap);

    room.update(makeState({ peek: 0.5 }), 2.5, 0.016);
    expect(snapshot(room.group)).not.toBe(idleSnap);

    room.update(makeState({ locked: 0.4, said: { n: 2, what: 'wrong', act: 'cry', points: -10 } }), 2.5, 0.016);
    expect(snapshot(room.group)).not.toBe(idleSnap);

    room.update(makeState({ winner: 'mommy', left: 0, happy: 70 }), 2.5, 0.016);
    expect(snapshot(room.group)).not.toBe(idleSnap);

    room.dispose();
  });

  it('disposes every geometry in the room', () => {
    const room = new FamilyRoom();
    const { geometries, materials } = meshStats(room.group);
    expect(geometries.size).toBeGreaterThan(0);

    const geoSpies = [...geometries].map((g) => vi.spyOn(g, 'dispose'));
    const matSpies = [...materials].map((m) => vi.spyOn(m, 'dispose'));

    room.dispose();

    for (const s of geoSpies) expect(s).toHaveBeenCalledTimes(1);
    for (const s of matSpies) expect(s).toHaveBeenCalledTimes(1);
  });
});

describe('familyHud DOM behavior', () => {
  it('uses only family- classes, hides button name in mommy prompt, and skips redundant DOM writes', () => {
    let writes = 0;

    interface FakeNode {
      tag: string;
      attrs: Record<string, string>;
      classes: Set<string>;
      styles: Record<string, string>;
      children: (FakeNode | string)[];
      _text: string;
      _hidden: boolean;
      textContent: string;
      hidden: boolean;
      classList: { toggle(name: string, force?: boolean): void };
      style: { width: string; setProperty(k: string, v: string): void };
      setAttribute(k: string, v: string): void;
      append(...nodes: (FakeNode | string)[]): void;
      addEventListener(): void;
    }

    const makeFake = (tag: string): FakeNode => {
      const classes = new Set<string>();
      const styles: Record<string, string> = {};
      const node: FakeNode = {
        tag,
        attrs: {},
        classes,
        styles,
        children: [],
        _text: '',
        _hidden: false,
        get textContent() { return node._text; },
        set textContent(v: string) {
          writes += 1;
          node._text = v;
        },
        get hidden() { return node._hidden; },
        set hidden(v: boolean) {
          writes += 1;
          node._hidden = v;
        },
        classList: {
          toggle(name: string, force?: boolean) {
            writes += 1;
            if (force === undefined) {
              if (classes.has(name)) classes.delete(name);
              else classes.add(name);
            } else if (force) {
              classes.add(name);
            } else {
              classes.delete(name);
            }
          },
        },
        style: {
          get width() { return styles.width ?? ''; },
          set width(v: string) {
            writes += 1;
            styles.width = v;
          },
          setProperty(k: string, v: string) {
            writes += 1;
            styles[k] = v;
          },
        },
        setAttribute(k: string, v: string) {
          node.attrs[k] = v;
          if (k === 'class') {
            for (const c of v.split(/\s+/).filter(Boolean)) classes.add(c);
          }
        },
        append(...items: (FakeNode | string)[]) {
          for (const item of items) {
            node.children.push(item);
            if (typeof item === 'string') node._text += item;
          }
        },
        addEventListener() {},
      };
      return node;
    };

    const prevDoc = globalThis.document;
    globalThis.document = {
      createElement: (tag: string) => makeFake(tag),
    } as unknown as Document;

    try {
      const hud = familyHud();
      const labels: Record<FamilyButton, string> = {
        a: 'Cross', b: 'Circle', x: 'Square', y: 'Triangle', l: 'L1', r: 'R1',
      };
      const st = makeState({
        left: 95,
        happy: 62,
        act: { kind: 'diaper', left: 2.1, total: 3.0, held: 0.3 },
        said: { n: 1, what: 'quick', act: 'cry', points: 10 },
      });

      hud.update(st, 'mommy', labels);

      // Verify every class name in the tree starts with 'family-'.
      const walk = (n: FakeNode, visit: (x: FakeNode) => void) => {
        visit(n);
        for (const ch of n.children) {
          if (typeof ch !== 'string') walk(ch, visit);
        }
      };
      const root = hud.node as unknown as FakeNode;
      let promptBox: FakeNode | null = null;
      let saidBox: FakeNode | null = null;
      walk(root, (elNode) => {
        for (const cls of elNode.classes) {
          expect(cls.startsWith('family-'), `class "${cls}" must start with family-`).toBe(true);
        }
        if (elNode.classes.has('family-prompt')) promptBox = elNode;
        if (elNode.classes.has('family-said')) saidBox = elNode;
      });

      // Mommy's diaper prompt mentions Hold but NEVER reveals the button name ("Circle" or "b").
      expect(promptBox).not.toBeNull();
      const collectText = (n: FakeNode): string =>
        n.children.map((c) => (typeof c === 'string' ? c : c.textContent || collectText(c))).join(' ');
      const promptText = collectText(promptBox!);
      expect(promptText).toContain('Hold');
      expect(promptText).not.toContain('Circle');
      expect(saidBox!.textContent).toBe('Quick! +10');

      // Second update with identical state must write NOTHING to the DOM.
      writes = 0;
      hud.update(st, 'mommy', labels);
      expect(writes).toBe(0);
    } finally {
      globalThis.document = prevDoc;
    }
  });
});
