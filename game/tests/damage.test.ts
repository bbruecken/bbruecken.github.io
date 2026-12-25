import '../src/ride/same-math.ts';
import { expect, test } from 'vitest';
import { DEFAULT_TUNING } from '../src/input/bindings.ts';
import { getMap } from '../src/maps/index.ts';
import { BikeModel, PLACEHOLDER } from '../src/render/bike.ts';
import { chainOffset, CHAIN } from '../src/render/bike-mesh.ts';
import { Damage, HURTS, LOOSENS } from '../src/render/damage.ts';
import { LooseShade } from '../src/render/loose-shade.ts';
import { LostParts } from '../src/render/lost-parts.ts';
import { createShared } from '../src/render/shade.ts';
import { flatGround } from '../src/sim/index.ts';
import { prepare } from '../src/ride/player.ts';
import { parseSession, Recorder } from '../src/ride/record.ts';
import { simBuild } from '../src/ride/rerun.ts';
import { RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { IDLE } from './sim-fixture.ts';

const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 };
const total = (d: Damage) => d.values.reduce((sum, v) => sum + Math.abs(v), 0);
/** Comes at `v` and is stopped at once. */
function stopped(v: { x: number; y: number; z: number }, grounded = false, q = UPRIGHT): Damage {
  const d = new Damage();
  for (let i = 0; i < 120; i++) d.step(q, v, grounded, 1 / 240);
  for (let i = 0; i < 120; i++) d.step(q, { x: 0, y: 0, z: 0 }, grounded, 1 / 240);
  return d;
}

test('a blow marks the side that was struck, and a harder one marks it more', () => {
  const front = stopped({ x: 0, y: 0, z: 7 }), left = stopped({ x: 7, y: 0, z: 0 }), right = stopped({ x: -7, y: 0, z: 0 });
  expect(front.get('fender')).toBeGreaterThan(2 * front.get('tail') + 0.2);
  // +x is the bike's left: moving that way into a wall strikes the left.
  expect(left.get('left')).toBeGreaterThan(left.get('right') + 0.3);
  expect(left.get('leverLeft')).toBeGreaterThan(left.get('leverRight'));
  expect(right.get('right')).toBeCloseTo(left.get('left'), 6);
  expect(right.get('barTurn')).toBeCloseTo(-left.get('barTurn'), 6);
  const soft = stopped({ x: 0, y: 0, z: 2.6 }), hard = stopped({ x: 0, y: 0, z: 12 });
  expect(total(soft)).toBeGreaterThan(0);
  expect(soft.get('fenderDrop')).toBeLessThan(0.05);
  expect(total(front)).toBeGreaterThan(3 * total(soft));
  expect(total(hard)).toBeGreaterThan(total(front));
  expect(soft.get('smoke')).toBe(0);
  expect(hard.get('smoke')).toBeGreaterThan(0.2);
  expect(total(stopped({ x: 0, y: 0, z: 1.2 }))).toBe(0);
});

test('springs take what a landing on the wheels gives, and only that', () => {
  expect(total(stopped({ x: 0, y: -3.5, z: 0 }, true))).toBe(0);
  expect(total(stopped({ x: 0, y: -3.5, z: 0 }, false))).toBeGreaterThan(0);
  const over = { x: 0, y: 0, z: 1, w: 0 };
  expect(stopped({ x: 0, y: -3.5, z: 0 }, true, over).get('bars')).toBeGreaterThan(0);
});

test('what bends stays within what a part can bend, however often it is struck', () => {
  const d = new Damage();
  for (let i = 0; i < 200; i++) d.strike(15, { x: -0.6, y: 0.2, z: -0.77 });
  for (const v of d.values) expect(Math.abs(v)).toBeLessThanOrEqual(1);
  expect(Math.abs(d.get('barTurn'))).toBeLessThanOrEqual(0.1001);
  const back = new Damage();
  back.load(JSON.parse(JSON.stringify(d.save())));
  expect(back.same(d)).toBe(true);
  back.load([Number.NaN, 7]);
  expect([back.get('fender'), back.get('tail'), back.get('tank')]).toEqual([0, 1, 0]);
});

test('the chain runs on without a jump when the wheel has gone round', () => {
  expect(chainOffset(0)).toBe(0);
  expect(chainOffset(Math.PI * 2 - 1e-7)).toBeCloseTo(CHAIN.pair, 5);
  expect(chainOffset(0.02)).toBeCloseTo(0.02 * CHAIN.rear, 6);
  expect(chainOffset(-0.001)).toBeGreaterThan(0);
});

test('marks outlast a restart, go with a fresh start, a map or a bike, and a replay shows the same ones', () => {
  const recorder = new Recorder();
  const s = new RideSession(getMap(), defaultConfig(), recorder, () => ({ preset: 'body-stick' as const, tuning: structuredClone(DEFAULT_TUNING) }));
  // Leaning over until it falls.
  const fall = () => { for (let i = 0; i < 240 * 4 && !s.sim.view.crashed; i++) s.tick({ ...IDLE, throttle: 0.5, steer: i > 300 ? 1 : 0, leanSide: i > 300 ? 1 : 0 }); for (let i = 0; i < 200; i++) s.tick(IDLE); };
  fall();
  s.damage.strike(6, { x: 0, y: 0, z: -1 });
  s.startAt('tabletop');
  const before = Array.from(s.damage.values);
  expect(total(s.damage)).toBeGreaterThan(0.5);
  for (let i = 0; i < 480; i++) s.tick({ ...IDLE, throttle: 1, leanForward: -1 });
  const after = Array.from(s.damage.values);
  const saved = parseSession(recorder.text({ saved: '2026-01-01T00:00:00.000Z', browser: 't', pad: 'p', note: '', build: { page: 'x', sim: simBuild() } }));
  const [first, second] = saved.session.attempts;
  expect(first!.damage).toBeUndefined();
  expect(second!.damage).toHaveLength(HURTS);
  const replay = prepare(second!, getMap().ground, simBuild());
  expect(replay.check.mismatch).toBeNull();
  expect(Array.from(replay.at(0).damage.values)[0]).toBeCloseTo(before[0]!, 6);
  expect(Array.from(replay.at(replay.length).damage.values)).toEqual(after);

  s.startAt(null);
  expect(total(s.damage)).toBe(0);
  s.damage.strike(6, { x: 0, y: 0, z: -1 });
  s.configure({ ...s.config, feel: { ...s.config.feel, power: 1.1 } });
  expect(total(s.damage)).toBeGreaterThan(0);
  s.configure({ ...s.config, bike: 'bike-electric-mx' });
  expect(total(s.damage)).toBe(0);
  s.damage.strike(6, { x: 0, y: 0, z: -1 });
  s.setMap(getMap('pine-ridge'));
  expect(total(s.damage)).toBe(0);
});

test('a clean lap over the jumps of the stadium leaves the bike as new', () => {
  const s = new RideSession(getMap('stadium-cross'), defaultConfig()), r = s.map.route, begun = s.respawns;
  for (let i = 0; i < 240 * 60; i++) {
    const { position: p, orientation: o } = s.sim.view, speed = s.telemetry?.speed ?? 0;
    const t = r.at((r.locate(p.x, p.z).s + 6 + speed * 0.6) % r.length);
    const off = Math.atan2(t.x - p.x, t.z - p.z) - Math.atan2(2 * (o.x * o.z + o.w * o.y), 1 - 2 * (o.x * o.x + o.y * o.y));
    s.tick({ ...IDLE, throttle: speed < 7.7 ? 0.7 : 0.1, steer: Math.max(-1, Math.min(1, Math.atan2(Math.sin(off), Math.cos(off)) * 2.2)), frontBrake: speed > 10.7 ? 0.3 : 0 });
  }
  expect(s.respawns).toBe(begun);
  expect(total(s.damage)).toBe(0);
});

test("another rider's bike works out its own marks from what is seen of it, and washing mends it", () => {
  const bike = new BikeModel(PLACEHOLDER);
  for (let i = 0; i < 60; i++) bike.carry(UPRIGHT, { x: 0, y: 0, z: 12 }, true, 0, 0, 1 / 60);
  expect(total(bike.damage)).toBe(0);
  for (let i = 0; i < 60; i++) bike.carry(UPRIGHT, { x: 0, y: 0, z: 0 }, true, 0, 0, 1 / 60);
  expect(bike.damage.get('fender')).toBeGreaterThan(0.3);
  expect(bike.uniforms.uHurt.value).toBe(bike.damage.values);
  bike.mud.wash();
  expect(total(bike.damage)).toBe(0);
});

test('parts come off in a hard blow on their side, stay off, and come back with a mended bike', () => {
  const lost = (d: Damage) => LOOSENS.filter((_, i) => d.lost & (1 << i));
  expect(lost(stopped({ x: 0, y: 0, z: 4 }))).toEqual([]);
  expect(lost(stopped({ x: 0, y: 0, z: 13 }))).toContain('fender');
  const left = lost(stopped({ x: 10, y: 0, z: 0 }));
  expect(left).toContain('guardLeft');
  expect(left).not.toContain('guardRight');
  const d = stopped({ x: 0, y: 0, z: 13 }), had = d.lost;
  const back = new Damage();
  back.load(JSON.parse(JSON.stringify(d.save())));
  expect(back.lost).toBe(had);
  d.step(UPRIGHT, { x: 0, y: 0, z: 0 }, true, 1 / 240);
  expect(d.lost).toBe(had);
  d.mend();
  expect(d.lost).toBe(0);
});

test('a lost part flies from the bike, comes to rest on the ground, and goes when the bike is mended', () => {
  const model = new BikeModel(PLACEHOLDER), parts = new LostParts(createShared(), new LooseShade()), ground = flatGround('loam');
  parts.watch(model, { x: 0, y: 0, z: 12 }, ground, false);
  expect(parts.lying).toBe(0);
  model.damage = new Damage();
  for (let i = 0; i < 6; i++) model.damage.strike(12, { x: i % 2 ? 0.7 : -0.7, y: 0, z: -0.7 });
  const count = LOOSENS.filter((_, i) => model.damage.lost & (1 << i)).length;
  expect(count).toBe(LOOSENS.length);
  parts.watch(model, { x: 0, y: 0, z: 12 }, ground, false);
  expect(parts.lying).toBe(count);
  let highest = 0;
  for (let i = 0; i < 180; i++) {
    parts.update(1 / 60);
    for (const { position: p } of parts.group.children) {
      expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
      expect(p.y).toBeGreaterThan(-0.001);
      highest = Math.max(highest, p.y);
    }
  }
  expect(highest).toBeLessThan(3);
  for (const { position: p } of parts.group.children) expect(p.y).toBeLessThan(0.25);
  // Put back somewhere with parts missing: they do not come off again.
  const other = new BikeModel(PLACEHOLDER);
  other.damage = model.damage;
  parts.watch(other, { x: 0, y: 0, z: 0 }, ground, true);
  expect(parts.lying).toBe(count);
  model.damage.mend();
  parts.watch(model, { x: 0, y: 0, z: 0 }, ground, false);
  expect(parts.lying).toBe(0);
});
