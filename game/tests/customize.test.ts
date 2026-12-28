import { Vector3, type MeshLambertMaterial } from 'three';
import { expect, test } from 'vitest';
import { BIKES } from '../src/garage/bikes.ts';
import { BikeModel, DEFAULT_LIVERY } from '../src/render/bike.ts';
import { Damage, LOOSENS } from '../src/render/damage.ts';
import { LooseShade } from '../src/render/loose-shade.ts';
import { LostParts } from '../src/render/lost-parts.ts';
import { TINT } from '../src/render/model-kit.ts';
import { remoteLivery } from '../src/render/riders.ts';
import { R } from '../src/render/rider-mesh.ts';
import { createShared } from '../src/render/shade.ts';
import { GRIP_AT, STOCK, type BarShape, type Style } from '../src/render/style.ts';
import { geometryOf } from '../src/ride/pose.ts';
import { flatGround } from '../src/sim/ground.ts';

const bike = (style: Partial<Style> = {}, id = 'bike-gas-125') => {
  const m = new BikeModel(geometryOf(BIKES.get(id)!));
  m.setLivery({ ...DEFAULT_LIVERY, style });
  m.animate({ frontTravel: 0, rearTravel: 0, frontSpin: 0, rearSpin: 0, steer: 0, rider: 'seated', leanSide: 0, leanForward: 0, leanUp: 0 }, 10);
  m.root.updateMatrixWorld(true);
  return m;
};
const hand = (m: BikeModel, side: number) => new Vector3().setFromMatrixPosition(m.mesh.skeleton.bones[R.hand + side]!.matrixWorld);

test('whatever shapes are chosen, a bike stays one mesh of a sane size with sound vertices', () => {
  for (const id of ['bike-gas-450', 'bike-electric-mx'])
    for (const style of [{ bars: 'low', tread: 'paddle' }, { bars: 'high', guards: 'full' }, { bars: 'wide', guards: 'none', tread: 'blocks' }, { bars: 'fat' },
      { fender: 'sharp', pipeShape: 'dual', helmet: 'aero', seatShape: 'step', tread: 'blocks' }, { fender: 'retro', pipeShape: 'cone', helmet: 'retro' }, { fender: 'stubby', pipeShape: 'shorty' },
      { tread: 'spikes', rotors: 'wave', reservoir: true, spokeSet: 'rally', damper: true, pipeShape: 'torque', pipeCap: true, pack: 'long' },
      { rotors: 'big', spokeSet: 'race', pipeShape: 'screamer', pack: 'sprint' }] as const)
      for (const fine of [true, false]) {
        const m = bike(style, id);
        m.setDetail(fine);
        let meshes = 0;
        m.root.traverse((o) => void ('isMesh' in o && meshes++));
        expect(meshes).toBe(1);
        const { geometry: g } = m.mesh, p = g.getAttribute('position');
        expect(g.index!.count / 3).toBeLessThan(fine ? 46_000 : 22_000);
        for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) throw new Error('bad vertex');
        for (const name of ['normal', 'color', 'surf', 'grime', 'decal', 'skinIndex', 'skinWeight']) expect(g.getAttribute(name).count).toBe(p.count);
        for (let i = 0; i < g.index!.count; i++) if (g.index!.getX(i) >= p.count) throw new Error('bad index');
      }
});

test('the hands go where the grips of each bar are, on both sides', () => {
  const stock = bike();
  for (const bars of Object.keys(GRIP_AT) as BarShape[]) {
    const m = bike({ bars });
    for (const side of [0, 1]) {
      const [x, y, z] = GRIP_AT[bars], moved = hand(m, side).sub(hand(stock, side));
      expect(moved.distanceTo(new Vector3(side ? -x : x, y, z)), bars).toBeLessThan(1e-6);
    }
  }
});

test('colors only repaint; a new shape is shared by all who chose it, and those nobody rides are not all kept', () => {
  const a = bike(), was = a.mesh.geometry;
  a.setLivery({ ...DEFAULT_LIVERY, style: { rim: 0xff0000, seat: 'checks' } });
  expect(a.mesh.geometry).toBe(was);
  expect(a.uniforms.uTints.value[TINT.rim]!.getHex()).toBe(0xff0000);
  expect(a.uniforms.uTints.value[TINT.chain]!.getHex()).toBe(STOCK.chain);
  expect(bike({ bars: 'low' }).mesh.geometry).toBe(bike({ bars: 'low' }).mesh.geometry);
  let gone = 0;
  const m = bike({ bars: 'fat', tread: 'blocks' });
  m.mesh.geometry.addEventListener('dispose', () => gone++);
  for (const id of BIKES.keys()) for (const guards of ['none', 'full', 'stock'] as const) bike({ guards }, id).dispose();
  expect(gone).toBe(0);
  m.dispose();
  for (const id of BIKES.keys()) for (const guards of ['none', 'full', 'stock'] as const) bike({ guards, bars: 'high' }, id).dispose();
  expect(gone).toBe(1);
}, 60_000);

test('parts knocked off have the chosen paint and print, and hand guards that are not there do not fall', () => {
  const ground = flatGround('loam');
  const crash = (style: Partial<Style>) => {
    const model = bike(style), lost = new LostParts(createShared(), new LooseShade());
    model.damage = new Damage();
    for (let i = 0; i < 6; i++) model.damage.strike(12, { x: i % 2 ? 0.7 : -0.7, y: 0, z: -0.7 });
    lost.watch(model, { x: 0, y: 0, z: 12 }, ground, false);
    return { lost, model };
  };
  const { lost } = crash({ guard: 0x0000ff });
  expect(lost.lying).toBe(LOOSENS.length);
  const blue = lost.group.children.filter((o) => {
    const c = (o as unknown as { geometry: BikeModel['mesh']['geometry'] }).geometry.getAttribute('color');
    return c.count > 5 && Array.from({ length: c.count }, (_, i) => c.getZ(i) === 1 && c.getX(i) === 0).every(Boolean);
  });
  expect(blue).toHaveLength(2);
  const keys = new Set(lost.group.children.map((o) => ((o as unknown as { material: MeshLambertMaterial }).material).customProgramCacheKey()));
  expect(keys.size).toBe(1);
  expect(crash({ guards: 'none' }).lost.lying).toBe(LOOSENS.length - 2);
});

test('others are drawn in the look they sent, and stock without one', () => {
  const who = { id: 3, name: 'A', colour: 0x112233 };
  expect(remoteLivery({ ...who, look: '1.b2.r88' })).toMatchObject({ plastic: 0x112233, number: 88, style: { bars: 'high' } });
  expect(remoteLivery({ ...who, look: 12 })).toEqual(remoteLivery(who));
  expect(remoteLivery(who).style).toBeUndefined();
});

test('fire comes from a gas exhaust when the gas is let go or the revs are high, and an electric bike only shines', () => {
  const still = { x: 0, y: 0, z: 0 }, dt = 1 / 60;
  const ride = (id: string, style: Partial<Style>) => {
    const spec = BIKES.get(id)!, m = bike(style, id), top = spec.powertrain.limitRpm, at: Vector3[] = [];
    const flames = { flame: (p: { x: number; y: number; z: number }) => void at.push(new Vector3(p.x, p.y, p.z)) };
    const run = (rpm: number, throttle: number, seconds: number) => {
      at.length = 0;
      for (let t = 0; t < seconds; t += dt) m.show.step(spec, rpm * top, throttle, still, dt, flames);
      return [...at];
    };
    return { m, run };
  };
  const pop = ride('bike-gas-250', { effect: 'pop', pipeShape: 'dual' });
  expect(pop.run(0.9, 1, 1)).toHaveLength(0);
  const burst = pop.run(0.85, 0, 1);
  expect(burst.length).toBeGreaterThan(8);
  // Behind both silencers, then it is over.
  expect(new Set(burst.map((p) => Math.sign(p.x))).size).toBe(2);
  for (const p of burst) expect(p.z).toBeLessThan(-0.6);
  expect(pop.run(0.3, 0, 1)).toHaveLength(0);
  expect(ride('bike-gas-250', { effect: 'blue' }).run(0.95, 1, 1).length).toBeGreaterThan(20);
  const ember = ride('bike-gas-125', { effect: 'ember' });
  expect(ember.run(0.95, 1, 4)).toHaveLength(0);
  expect(ember.m.uniforms.uShine.value.y).toBeGreaterThan(0.8);
  const light = ride('bike-electric-mx', { effect: 'plasma' });
  expect([...light.run(0.9, 1, 1), ...light.run(0.8, 0, 1)]).toHaveLength(0);
  expect(light.m.uniforms.uShine.value.x).toBeGreaterThan(0.5);
  expect(ride('bike-electric-mx', {}).m.uniforms.uShine.value.x).toBe(0);
});
