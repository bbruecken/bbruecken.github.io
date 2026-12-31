/** Things that break: how hard, what it costs, what is left, and that it all repeats exactly. */
import '../src/ride/same-math.ts';
import { InstancedMesh, Mesh, type BufferAttribute, type WebGLRenderer } from 'three';
import { describe, expect, test, vi } from 'vitest';
import type { Break, Ground, Solid, SolidKind } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { getMap } from '../src/maps/index.ts';
import { solidsOf } from '../src/maps/solids.ts';
import { LooseShade } from '../src/render/loose-shade.ts';
import { createProps } from '../src/render/props.ts';
import { createShared } from '../src/render/shade.ts';
import { LOOKS } from '../src/render/theme.ts';
import { createWreckage } from '../src/render/wreckage.ts';
import { solidsFrom } from '../src/sim/cells.ts';
import { BREAKS, World } from '../src/sim/breaks.ts';
import { flatGround } from '../src/sim/index.ts';
import { bike } from './sim-rider.ts';

const WALL = Math.PI / 2;
const thing = (kind: SolidKind, o: Partial<Solid> = {}): Solid =>
  ({ kind, shape: 'round', x: 0, z: 20, heading: 0, radius: 0.1, half: 0, bottom: -0.5, top: 1, thing: 7, ...o });
/** Every part of one thing, in the way at z = 20. */
export const THINGS: Partial<Record<SolidKind, Solid[]>> = {
  cone: [thing('cone', { radius: 0.12, top: 0.48 })],
  post: [thing('post', { radius: 0.05, top: 1.38 })],
  flag: [thing('flag', { radius: 0.03, top: 2.9 })],
  banner: [thing('banner', { shape: 'box', heading: WALL, radius: 0.03, half: 1.5, top: 0.9 })],
  sign: [thing('sign', { x: -0.92, radius: 0.05, top: 1.3 }), thing('sign', { x: 0.92, radius: 0.05, top: 1.3 }),
    thing('sign', { shape: 'box', heading: WALL, radius: 0.03, half: 1.14, bottom: 0.71, top: 1.34 })],
  fence: [thing('fence', { shape: 'box', heading: WALL, radius: 0.05, half: 1.25, top: 1.15 })],
  barrier: [thing('barrier', { shape: 'box', heading: WALL, radius: 0.05, half: 1.25, top: 1.1 })],
  bale: [thing('bale', { shape: 'box', heading: WALL, radius: 0.26, half: 0.58, top: 0.46 })],
  tyres: [thing('tyres', { radius: 0.36, top: 0.84 })],
  bench: [thing('bench', { shape: 'box', heading: WALL, radius: 0.25, half: 0.9, top: 0.45, deck: true })],
  planter: [thing('planter', { shape: 'box', radius: 0.7, half: 0.7, top: 0.6, deck: true })],
  cactus: [thing('cactus', { radius: 0.14, top: 2 })],
  bush: [thing('bush', { radius: 0.12, top: 0.5 })],
  branch: [thing('branch', { shape: 'box', heading: WALL, radius: 0.05, half: 0.7, bottom: 1.1, top: 1.35 })],
  crate: [thing('crate', { shape: 'box', radius: 0.31, half: 0.31, top: 0.56 })],
  pallet: [thing('pallet', { shape: 'box', radius: 0.5, half: 0.6, top: 0.45 })],
  bin: [thing('bin', { radius: 0.28, top: 0.98 })],
  carton: [thing('carton', { shape: 'box', radius: 0.25, half: 0.31, top: 0.44 })],
  barrel: [thing('barrel', { radius: 0.29, top: 0.9 })],
  pot: [thing('pot', { radius: 0.3, top: 0.72 })],
};
export const world = (parts: readonly Solid[]): World => new World({ ...flatGround('loam'), solids: solidsFrom(parts) } as Ground);
const MODES = [['Pro', 0.25], ['Weekend', 0.5], ['Training', 1]] as const;

export function ride(parts: readonly Solid[], kmh: number, assist = 0.5, id = 'bike-gas-250', seconds = 3, throttle = 0) {
  const w = world(parts);
  const b = bike(assist, w.ground, id);
  b.start(20 - 3 - (kmh / 3.6) * 0.3, kmh / 3.6);
  const energy = () => {
    const { velocity: v, position: p } = b.sim.view;
    return 0.5 * (v.x ** 2 + v.y ** 2 + v.z ** 2) + 9.81 * p.y;
  };
  const before = energy();
  let most = 0, finite = true, steepest = 0;
  for (let i = 0; i < seconds * TICK_HZ; i++) {
    w.tick++;
    b.step({ throttle });
    most = Math.max(most, energy());
    finite &&= Number.isFinite(b.sim.view.position.z + b.sim.view.orientation.w);
    steepest = Math.max(steepest, Math.abs(b.pitch));
  }
  return { w, broke: w.fresh as readonly Break[], b, before, most, finite, steepest, crash: b.sim.crashReason, speed: b.speed * 3.6, z: b.sim.view.position.z };
}

test('all kinds that can break are tried here', () => {
  expect(Object.keys(THINGS).sort()).toEqual(Object.keys(BREAKS).sort());
});

/** `bales.test.ts` has those: they are not broken once and gone. */
describe.each((Object.keys(THINGS) as SolidKind[]).filter((k) => !BREAKS[k]!.whole))('%s', (kind) => {
  const parts = THINGS[kind]!;
  test('at any speed, in every mode: finite, no energy for free, and nothing breaks twice', () => {
    const bikes = ['bike-gas-125', 'bike-gas-450', 'bike-electric-mx'];
    let n = 0;
    for (const [mode, assist] of MODES)
      for (const kmh of [4, 12, 25, 50, 90])
        for (const x of [0, 0.35]) {
          const r = ride(parts.map((p) => ({ ...p, x: p.x + x })), kmh, assist, bikes[n++ % 3]!);
          const what = `${mode}, ${kmh} km/h, ${x} aside`;
          expect(r.finite, what).toBe(true);
          expect(r.most, what).toBeLessThan(r.before * 1.02 + 1);
          expect(r.broke.filter((b) => b.stage === 2).length, what).toBeLessThan(2);
          expect(r.broke.filter((b) => b.stage === 1).length, what).toBeLessThan(2);
          expect(r.w.list.length, what).toBeLessThan(2);
          if (r.crash) expect(r.crash, what).toMatch(/^hit an? /);
        }
  }, 180_000);

  test('gives way at speed, and it is ridden on', () => {
    for (const [mode, assist] of MODES) {
      if (kind === 'planter') {
        expect(ride(parts, 45, assist, 'bike-gas-250', 2).w.stage(7), `${mode} at 45`).toBe(0);
        expect(ride(parts, 75, assist, 'bike-gas-250', 2).w.stage(7), `${mode} at 75`).toBe(2);
        continue;
      }
      const r = ride(parts, 45, assist, 'bike-gas-250', 2);
      expect(r.w.stage(7), mode).toBe(2);
      expect(r.crash, mode).toBeNull();
    }
  });
});

test('planters stay put below ~60 km/h, crack above it, and are never harder on the rider than before', () => {
  const parts = THINGS.planter!;
  expect(ride(parts, 45, 0.5).w.stage(7)).toBe(0);
  expect(ride(parts, 55, 0.5).w.stage(7)).toBe(0);
  const hard = ride(parts, 70, 0.5);
  expect(hard.w.stage(7)).toBe(2);
  const at = hard.w.rest(hard.w.list[0]!);
  expect(hard.w.litter(at.x, at.z).length).toBeGreaterThan(0);
  // In an old recording nothing breaks.
  const old = new World({ ...flatGround('loam'), solids: solidsFrom(parts) } as Ground, false);
  const ob = bike(0.5, old.ground, 'bike-gas-250');
  ob.start(20 - 3 - (75 / 3.6) * 0.3, 75 / 3.6);
  for (let i = 0; i < 2 * TICK_HZ; i++) ob.step({});
  expect(old.list).toEqual([]);
  // Never crashes where an unbreakable planter did not.
  for (const [mode, assist] of MODES)
    for (const kmh of [5, 15, 22, 35, 55, 75, 95]) {
      const solid = bike(assist, { ...flatGround('loam'), solids: solidsFrom(parts.map((p) => ({ ...p, thing: undefined }))) } as Ground, 'bike-gas-250');
      solid.start(20 - 3 - (kmh / 3.6) * 0.3, kmh / 3.6);
      for (let i = 0; i < 2 * TICK_HZ; i++) solid.step({});
      const r = ride(parts, kmh, assist, 'bike-gas-250', 2);
      if (!solid.sim.crashReason) expect(r.crash, `${mode} at ${kmh} km/h`).toBeNull();
    }
});

test('city benches and planters hide when broken, fling their pieces, and come back on restore', () => {
  const city = getMap('city');
  const targets = city.props.filter((p) => p.kind === 'bench' || p.kind === 'planter');
  expect(targets.filter((p) => p.kind === 'bench').length).toBeGreaterThan(0);
  expect(targets.filter((p) => p.kind === 'planter').length).toBeGreaterThan(0);
  for (const p of targets) {
    const idx = city.props.indexOf(p);
    expect(city.ground.solids!.all.some((s) => s.thing === idx && s.kind === p.kind)).toBe(true);
  }
  const grad = () => ({ addColorStop() {} });
  const ctx = () => new Proxy({}, {
    get: (_, k: string) => (k === 'getImageData'
      ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) })
      : k === 'createLinearGradient' || k === 'createRadialGradient' ? grad : () => {}),
  });
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: ctx }) });
  try {
    const sub = { ...city, props: targets };
    const ground: Ground = { ...city.ground, solids: solidsOf(sub) };
    const shared = createShared();
    const scenery = { trees: [], dressing: [], height: ground.height, past: () => 0 };
    const props = createProps({} as WebGLRenderer, { ...sub, ground }, LOOKS.city, shared, scenery);
    const wreckage = createWreckage({ ...sub, ground }, LOOKS.city, shared, props.standIns, new LooseShade());
    const meshes = props.group.children.filter((o): o is Mesh => o instanceof Mesh && !(o instanceof InstancedMesh));
    const bits = wreckage.group.children[0] as InstancedMesh;
    const before = meshes.map((m) => Float32Array.from((m.geometry.getAttribute('position') as BufferAttribute).array));
    const world = new World(ground);
    for (const kind of ['bench', 'planter'] as const) {
      const n = targets.findIndex((p) => p.kind === kind);
      expect(props.standIns.home(targets[n]!), kind).toBeDefined();
      world.set({ n, stage: 2, dir: 32, hard: 72, at: 0 });
      wreckage.update(world, 1);
      expect(bits.count, `${kind} pieces`).toBeGreaterThan(0);
      const changed = meshes.some((m, i) => {
        const now = (m.geometry.getAttribute('position') as BufferAttribute).array;
        return before[i]!.some((v, k) => v !== now[k]);
      });
      expect(changed, `${kind} mesh updated`).toBe(true);
      world.restore();
      wreckage.update(world, 1);
      expect(bits.count, `${kind} cleared`).toBe(0);
      meshes.forEach((m, i) => {
        const now = (m.geometry.getAttribute('position') as BufferAttribute).array;
        expect(Array.from(now)).toEqual(Array.from(before[i]!));
      });
    }
    wreckage.dispose();
    props.dispose();
  } finally {
    vi.unstubAllGlobals();
  }
});
