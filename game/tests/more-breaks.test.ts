/** Gate flags (and extra breakables): numbering stays put, clear of the lane, and brushing never throws a rider. */
import '../src/ride/same-math.ts';
import { InstancedMesh, Matrix4, type WebGLRenderer } from 'three';
import { expect, test, vi } from 'vitest';
import type { Ground, Solid } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { getMap, MAPS } from '../src/maps/index.ts';
import { gateFlags } from '../src/maps/loose.ts';
import { partsOf, solidsOf } from '../src/maps/solids.ts';
import { LooseShade } from '../src/render/loose-shade.ts';
import { createProps } from '../src/render/props.ts';
import { createShared } from '../src/render/shade.ts';
import { LOOKS } from '../src/render/theme.ts';
import { createWreckage } from '../src/render/wreckage.ts';
import { MOVE, World } from '../src/sim/breaks.ts';
import { solidsFrom } from '../src/sim/cells.ts';
import { flatGround } from '../src/sim/index.ts';
import { bike } from './sim-rider.ts';

const thingList = (solids: readonly Solid[]) =>
  solids.filter((s) => s.thing !== undefined).map((s) => [s.thing, s.kind, s.x, s.z] as const);

test.each(MAPS.map((m) => m.id))('%s: gate flags are numbered after all existing things, keeping every old number', (id) => {
  const map = getMap(id);
  const gates = map.props.filter((p) => p.kind === 'gate');
  const added = gateFlags(map);
  expect(added.length).toBe(gates.length * 6);
  const before = map.props.length - added.length;
  expect(map.props.slice(before)).toEqual(added);
  expect(map.props.length).toBeLessThan(MOVE);

  const withoutNew = solidsOf({ ...map, props: map.props.slice(0, before) });
  const existing = map.ground.solids!.all.filter((s) => s.thing !== undefined && s.thing < before);
  expect(thingList(existing)).toEqual(thingList(withoutNew.all));

  const addedSolids = map.ground.solids!.all.filter((s) => s.thing !== undefined && s.thing >= before);
  expect(addedSolids.length).toBe(added.length);
  for (const s of addedSolids) {
    expect(s.kind).toBe('flag');
    expect(s.thing).toBeGreaterThanOrEqual(before);
    expect(s.thing).toBeLessThan(map.props.length);
  }
  // Old recordings (breaks = false) do not see flags at all.
  const old = new World(map.ground, false);
  expect(old.ground.solids!.all.some((s) => s.kind === 'flag')).toBe(false);
});

test.each(MAPS.map((m) => m.id))('%s: gate flags stand clear of the lane, grid and checkpoints', (id) => {
  const map = getMap(id);
  const { route } = map;
  for (const f of gateFlags(map)) {
    const { s, off } = route.locate(f.x, f.z);
    expect(off - route.halfWidth(s), `${id} at s=${s.toFixed(0)}`).toBeGreaterThan(1.5);
    for (const g of map.grid) expect(Math.hypot(g.x - f.x, g.z - f.z)).toBeGreaterThan(1.2);
    for (const ck of route.checkpoints) {
      const p = route.at(ck);
      expect(Math.hypot(p.x - f.x, p.z - f.z)).toBeGreaterThan(3);
    }
  }
});

test('brushing a gate flag knocks it down and never makes the rider fall', () => {
  const sample = gateFlags(getMap('pine-ridge'))[0]!;
  const [part] = partsOf(sample, 'forest', 0);
  const size = sample.scale ?? 1;
  const flag = (x: number): Solid => ({
    kind: part!.kind, shape: part!.shape, x, z: 20, heading: 0,
    radius: part!.radius * size, half: part!.half * size, bottom: -0.5, top: part!.top * size, thing: 7,
  });
  for (const assist of [0.25, 0.5, 1])
    for (const kmh of [15, 40, 70, 90])
      for (const x of [0, 0.15, 0.25, 0.38]) {
        const w = new World({ ...flatGround('loam'), solids: solidsFrom([flag(x)]) } as Ground);
        const b = bike(assist, w.ground, 'bike-gas-250');
        b.start(20 - 3 - (kmh / 3.6) * 0.3, kmh / 3.6);
        for (let i = 0; i < 2 * TICK_HZ; i++) {
          w.tick++;
          b.step({});
        }
        const what = `assist ${assist}, ${kmh} km/h, x=${x}`;
        expect(b.sim.crashReason, what).toBeNull();
        expect(w.stage(7), what).toBe(2);
      }
});

test('gate flags move when broken and return to their home matrix on restore', () => {
  const map = getMap('pine-ridge');
  const flags = gateFlags(map);
  const sub = { ...map, props: flags };
  const ground: Ground = { ...map.ground, solids: solidsOf(sub) };
  const grad = () => ({ addColorStop() {} });
  const ctx = () => new Proxy({}, {
    get: (_, k: string) => (k === 'getImageData'
      ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) })
      : k === 'createLinearGradient' || k === 'createRadialGradient' ? grad : () => {}),
  });
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: ctx }) });
  try {
    const shared = createShared();
    const scenery = { trees: [], dressing: [], height: ground.height, past: () => 0 };
    const props = createProps({} as WebGLRenderer, { ...sub, ground }, LOOKS.forest, shared, scenery);
    const wreckage = createWreckage({ ...sub, ground }, LOOKS.forest, shared, props.standIns, new LooseShade());
    const home = props.standIns.home(flags[0]!)!;
    expect(home).toBeDefined();
    const standsAtHome = () => {
      const m = new Matrix4();
      return props.group.children.some((o) => o instanceof InstancedMesh && Array.from({ length: o.count }, (_, i) => i).some((i) => {
        o.getMatrixAt(i, m);
        return m.elements.every((e, k) => Math.abs(e - home.elements[k]!) < 1e-3);
      }));
    };
    expect(standsAtHome()).toBe(true);
    const world = new World(ground);
    world.set({ n: 0, stage: 2, dir: 32, hard: 48, at: 0 });
    wreckage.update(world, 1);
    for (let i = 0; i < 2 * TICK_HZ; i++) world.tick++;
    wreckage.update(world, 1);
    expect(standsAtHome()).toBe(false);
    world.restore();
    wreckage.update(world, 1);
    expect(standsAtHome()).toBe(true);
    wreckage.dispose();
    props.dispose();
  } finally {
    vi.unstubAllGlobals();
  }
});
