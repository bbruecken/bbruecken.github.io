/** Things that break: how hard, what it costs, what is left, and that it all repeats exactly. */
import '../src/ride/same-math.ts';
import { describe, expect, test } from 'vitest';
import type { Break, Ground, Solid, SolidKind } from '../src/contracts/bike.ts';
import { TICK_HZ } from '../src/contracts/sim.ts';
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
      const r = ride(parts, 45, assist, 'bike-gas-250', 2);
      expect(r.w.stage(7), mode).toBe(2);
      expect(r.crash, mode).toBeNull();
    }
  });
});
