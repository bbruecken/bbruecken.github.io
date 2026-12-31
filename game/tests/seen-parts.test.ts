import { Color, Vector3, type BufferGeometry } from 'three';
import { expect, test } from 'vitest';
import type { Fitted } from '../src/contracts/upgrades.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { LOOK_SLOTS, newCareer, type Career } from '../src/progression/career.ts';
import { ITEMS } from '../src/progression/catalog.ts';
import { BikeModel, bikeModelOf, DEFAULT_LIVERY } from '../src/render/bike.ts';
import { buildCalipers, buildDamper, buildPack, buildReservoir, mouthsOf } from '../src/render/bike-mesh.ts';
import { GhostView } from '../src/render/ghost.ts';
import { ModelKit, TINT } from '../src/render/model-kit.ts';
import { remoteLivery } from '../src/render/riders.ts';
import { STOCK, type Style } from '../src/render/style.ts';
import { codesOf, lookOf, lookText, PARTS_PREFIX, readLook } from '../src/ride/looks.ts';
import { geometryOf } from '../src/ride/pose.ts';
import { GOLD_FORK, LIGHT_HUB, packParts, partsSeen, unpackParts, WORKS_PIPE } from '../src/ride/visible.ts';

const bikeModel = (id: string, style: Partial<Style> = {}, fine = true) => {
  const m = new BikeModel(geometryOf(BIKES.get(id)!));
  m.setLivery({ ...DEFAULT_LIVERY, style });
  m.setDetail(fine);
  return m;
};

const trianglesOf = (g: BufferGeometry): number => g.index!.count / 3;

const positionsEqual = (a: BufferGeometry, b: BufferGeometry): boolean => {
  const pa = a.getAttribute('position'), pb = b.getAttribute('position');
  if (pa.count !== pb.count) return false;
  for (let i = 0; i < pa.array.length; i++) if (Math.abs(pa.array[i]! - pb.array[i]!) > 1e-6) return false;
  return true;
};

/** Counts vertices painted with the given 0xRRGGBB color (within 1/255). */
function colorVertices(g: BufferGeometry, hex: number): number {
  const c = g.getAttribute('color'), target = new Color(hex);
  let n = 0;
  for (let i = 0; i < c.count; i++)
    if (Math.abs(c.getX(i) - target.r) < 0.01 && Math.abs(c.getY(i) - target.g) < 0.01 && Math.abs(c.getZ(i) - target.b) < 0.01) n++;
  return n;
}

const openCareer = (bike: string, parts: Fitted = {}, looks: Career['garage']['looks'] = {}, number?: number): Career => {
  const base = newCareer(1);
  return {
    ...base,
    garage: {
      ...base.garage,
      mode: 'open',
      bikes: { ...base.garage.bikes, open: bike },
      parts: { [bike]: parts },
      looks,
      ...(number === undefined ? {} : { number }),
    },
  };
};

test('partsSeen turns every upgrade stage and setting option into the promised style changes', () => {
  expect(partsSeen('bike-gas-125', {})).toEqual({});
  expect(partsSeen('bike-electric-mx', {})).toEqual({});

  // Tires / tread
  expect(partsSeen('bike-gas-125', { tread: 'all' })).toEqual({});
  expect(partsSeen('bike-gas-125', { tread: 'loam' })).toEqual({});
  expect(partsSeen('bike-gas-125', { tread: 'hardpack' })).toEqual({ tread: 'blocks' });
  expect(partsSeen('bike-gas-125', { tread: 'street' })).toEqual({ tread: 'blocks' });
  expect(partsSeen('bike-gas-125', { tread: 'sand' })).toEqual({ tread: 'paddle' });
  expect(partsSeen('bike-gas-125', { tread: 'mud' })).toEqual({ tread: 'spikes' });

  // Brakes
  expect(partsSeen('bike-gas-125', { brakes: 1 })).toEqual({});
  expect(partsSeen('bike-gas-125', { brakes: 2 })).toEqual({ rotors: 'big' });
  expect(partsSeen('bike-gas-125', { brakes: 3 })).toEqual({ rotors: 'wave' });

  // Suspension
  expect(partsSeen('bike-gas-125', { suspension: 1 })).toEqual({});
  expect(partsSeen('bike-gas-125', { suspension: 2 })).toEqual({ reservoir: true });
  expect(partsSeen('bike-gas-125', { suspension: 3 })).toEqual({ reservoir: true, fork: GOLD_FORK });

  // Exhaust and pipe (gas only)
  expect(partsSeen('bike-gas-250', { exhaust: 1 })).toEqual({});
  expect(partsSeen('bike-gas-250', { exhaust: 2 })).toEqual({ pipe: WORKS_PIPE });
  expect(partsSeen('bike-gas-250', { exhaust: 3 })).toEqual({ pipe: WORKS_PIPE, pipeCap: true });
  expect(partsSeen('bike-gas-250', { pipe: 'standard' })).toEqual({});
  expect(partsSeen('bike-gas-250', { pipe: 'torque' })).toEqual({ pipeShape: 'torque' });
  expect(partsSeen('bike-gas-250', { pipe: 'screamer' })).toEqual({ pipeShape: 'screamer' });
  expect(partsSeen('bike-electric-mx', { exhaust: 3, pipe: 'torque' })).toEqual({});

  // Wheel set
  expect(partsSeen('bike-gas-125', { 'wheel-set': 'standard' })).toEqual({});
  expect(partsSeen('bike-gas-125', { 'wheel-set': 'race' })).toEqual({ spokeSet: 'race' });
  expect(partsSeen('bike-gas-125', { 'wheel-set': 'rally' })).toEqual({ spokeSet: 'rally' });

  // Steering
  expect(partsSeen('bike-gas-125', { steering: 2 })).toEqual({});
  expect(partsSeen('bike-gas-125', { steering: 3 })).toEqual({ damper: true });

  // Electric battery pack (electric only)
  expect(partsSeen('bike-electric-mx', { pack: 'standard' })).toEqual({});
  expect(partsSeen('bike-electric-mx', { pack: 'sprint' })).toEqual({ pack: 'sprint' });
  expect(partsSeen('bike-electric-mx', { pack: 'long' })).toEqual({ pack: 'long' });
  expect(partsSeen('bike-gas-125', { pack: 'long' })).toEqual({});

  // Chassis
  expect(partsSeen('bike-gas-125', { chassis: 1 })).toEqual({});
  expect(partsSeen('bike-gas-125', { chassis: 2 })).toEqual({ hub: LIGHT_HUB });

  // Unknown option ids change nothing.
  expect(partsSeen('bike-gas-125', { tread: 'ice', pipe: 'mega', 'wheel-set': 'wood', pack: 'solar' })).toEqual({});
  expect(partsSeen('bike-electric-mx', { tread: 'toString', pack: 'unknown' })).toEqual({});
});

test('every upgrade stage and option visibly changes geometry or tint on the 3D bike', () => {
  const stockGas = bikeModel('bike-gas-450');
  const stockTwo = bikeModel('bike-gas-125');
  const stockElec = bikeModel('bike-electric-mx');

  // Tread: sand, mud (spikes), hardpack (blocks) all differ from stock and each other.
  const sand = bikeModel('bike-gas-450', partsSeen('bike-gas-450', { tread: 'sand' }));
  const mud = bikeModel('bike-gas-450', partsSeen('bike-gas-450', { tread: 'mud' }));
  const hard = bikeModel('bike-gas-450', partsSeen('bike-gas-450', { tread: 'hardpack' }));
  expect(positionsEqual(stockGas.mesh.geometry, sand.mesh.geometry)).toBe(false);
  expect(positionsEqual(stockGas.mesh.geometry, mud.mesh.geometry)).toBe(false);
  expect(positionsEqual(stockGas.mesh.geometry, hard.mesh.geometry)).toBe(false);
  expect(positionsEqual(mud.mesh.geometry, sand.mesh.geometry)).toBe(false);
  expect(trianglesOf(mud.mesh.geometry)).toBeLessThan(trianglesOf(stockGas.mesh.geometry));

  // Brakes: stage 2 enlarges rotors; stage 3 enlarges further with wavy edge and gold calipers.
  const b2 = bikeModel('bike-gas-450', partsSeen('bike-gas-450', { brakes: 2 }));
  const b3 = bikeModel('bike-gas-450', partsSeen('bike-gas-450', { brakes: 3 }));
  expect(positionsEqual(stockGas.mesh.geometry, b2.mesh.geometry)).toBe(false);
  expect(positionsEqual(b2.mesh.geometry, b3.mesh.geometry)).toBe(false);
  expect(colorVertices(b3.mesh.geometry, 0xc9983a)).toBeGreaterThan(colorVertices(b2.mesh.geometry, 0xc9983a));

  // Suspension: stage 2 adds shock reservoir; stage 3 also paints fork tubes gold.
  const s2 = bikeModel('bike-gas-450', partsSeen('bike-gas-450', { suspension: 2 }));
  const s3 = bikeModel('bike-gas-450', partsSeen('bike-gas-450', { suspension: 3 }));
  expect(trianglesOf(s2.mesh.geometry)).toBeGreaterThan(trianglesOf(stockGas.mesh.geometry));
  expect(s2.uniforms.uTints.value[TINT.fork]!.getHex()).toBe(0x101113);
  expect(s3.uniforms.uTints.value[TINT.fork]!.getHex()).toBe(GOLD_FORK);

  // Exhaust & pipe: stage 2 tints pipe, stage 3 adds dark end cap, torque/screamer reshape can on 2T & 4T.
  const e2 = bikeModel('bike-gas-450', partsSeen('bike-gas-450', { exhaust: 2 }));
  const e3 = bikeModel('bike-gas-450', partsSeen('bike-gas-450', { exhaust: 3 }));
  expect(e2.uniforms.uTints.value[TINT.pipe]!.getHex()).toBe(WORKS_PIPE);
  expect(trianglesOf(e3.mesh.geometry)).toBeGreaterThan(trianglesOf(e2.mesh.geometry));
  for (const [id, stock] of [['bike-gas-125', stockTwo], ['bike-gas-450', stockGas]] as const) {
    const torque = bikeModel(id, partsSeen(id, { pipe: 'torque' }));
    const screamer = bikeModel(id, partsSeen(id, { pipe: 'screamer' }));
    expect(positionsEqual(stock.mesh.geometry, torque.mesh.geometry)).toBe(false);
    expect(positionsEqual(stock.mesh.geometry, screamer.mesh.geometry)).toBe(false);
    expect(positionsEqual(torque.mesh.geometry, screamer.mesh.geometry)).toBe(false);
    const engine = id === 'bike-gas-125' ? 'two-stroke' : 'four-stroke';
    expect(mouthsOf(engine, 'screamer')[0]![2]).toBeGreaterThan(mouthsOf(engine, 'stock')[0]![2]);
  }

  // Wheel set: race and rally reshape rim lip / spokes.
  const race = bikeModel('bike-gas-450', partsSeen('bike-gas-450', { 'wheel-set': 'race' }));
  const rally = bikeModel('bike-gas-450', partsSeen('bike-gas-450', { 'wheel-set': 'rally' }));
  expect(positionsEqual(stockGas.mesh.geometry, race.mesh.geometry)).toBe(false);
  expect(positionsEqual(stockGas.mesh.geometry, rally.mesh.geometry)).toBe(false);
  expect(positionsEqual(race.mesh.geometry, rally.mesh.geometry)).toBe(false);

  // Steering stage 3: adds gold steering damper (~12 triangles).
  const steer3 = bikeModel('bike-gas-450', partsSeen('bike-gas-450', { steering: 3 }));
  expect(trianglesOf(steer3.mesh.geometry) - trianglesOf(stockGas.mesh.geometry)).toBe(12);
  expect(colorVertices(steer3.mesh.geometry, 0xc9983a)).toBeGreaterThan(colorVertices(stockGas.mesh.geometry, 0xc9983a));

  // Electric pack: sprint is slimmer, long adds side cooling fins.
  const sprint = bikeModel('bike-electric-mx', partsSeen('bike-electric-mx', { pack: 'sprint' }));
  const longPack = bikeModel('bike-electric-mx', partsSeen('bike-electric-mx', { pack: 'long' }));
  expect(positionsEqual(stockElec.mesh.geometry, sprint.mesh.geometry)).toBe(false);
  expect(positionsEqual(stockElec.mesh.geometry, longPack.mesh.geometry)).toBe(false);
  expect(trianglesOf(longPack.mesh.geometry)).toBeGreaterThan(trianglesOf(stockElec.mesh.geometry));

  // Chassis stage 2: lighter hub tint.
  const ch2 = bikeModel('bike-gas-450', partsSeen('bike-gas-450', { chassis: 2 }));
  expect(ch2.uniforms.uTints.value[TINT.hub]!.getHex()).toBe(LIGHT_HUB);
  expect(new Color(LIGHT_HUB).getHSL({ h: 0, s: 0, l: 0 }).l).toBeGreaterThan(new Color(STOCK.hub).getHSL({ h: 0, s: 0, l: 0 }).l);

  // Identical fitted upgrades share the cached BufferGeometry; coarse detail omits small extras.
  const again = bikeModel('bike-gas-450', partsSeen('bike-gas-450', { brakes: 3, suspension: 2, steering: 3 }));
  const same = bikeModel('bike-gas-450', partsSeen('bike-gas-450', { brakes: 3, suspension: 2, steering: 3 }));
  expect(again.mesh.geometry).toBe(same.mesh.geometry);
  const coarseStock = bikeModel('bike-gas-450', {}, false);
  const coarseSmall = bikeModel('bike-gas-450', { reservoir: true, damper: true }, false);
  expect(trianglesOf(coarseSmall.mesh.geometry)).toBe(trianglesOf(coarseStock.mesh.geometry));

  for (const m of [stockGas, stockTwo, stockElec, sand, mud, hard, b2, b3, s2, s3, e2, e3, race, rally, steer3, sprint, longPack, ch2, again, same, coarseStock, coarseSmall])
    m.dispose();
});

test('each new modular piece is under 700 triangles and a fully fitted bike stays within limits', () => {
  const layout = {
    head: new Vector3(0, 1, 0.4), axis: new Vector3(0, 0.9, -0.44), forkLength: 0.73,
    pivot: new Vector3(0, 0.46, -0.14), rearAxle: new Vector3(0, 0.34, -0.72), frontAxle: new Vector3(0, 0.34, 0.73),
    shockLow: new Vector3(0, 0.45, -0.31), shockTop: new Vector3(0, 0.82, -0.2),
  };
  const count = (build: (k: ModelKit) => void) => {
    const k = new ModelKit();
    build(k);
    const g = k.build();
    const tris = trianglesOf(g);
    g.dispose();
    return tris;
  };
  expect(count((k) => buildCalipers(k, layout, true))).toBeLessThan(700);
  expect(count((k) => buildReservoir(k, true))).toBeLessThan(700);
  expect(count((k) => buildDamper(k, layout))).toBe(12);
  for (const pack of ['stock', 'sprint', 'long'] as const)
    expect(count((k) => buildPack(k, pack, true)), pack).toBeLessThan(700);

  const everything: Partial<Style> = {
    bars: 'wide', guards: 'full', fender: 'retro', seatShape: 'step', helmet: 'aero',
    tread: 'spikes', rotors: 'wave', reservoir: true, spokeSet: 'rally', damper: true,
    pipeShape: 'torque', pipeCap: true, pack: 'long', fork: GOLD_FORK, hub: LIGHT_HUB, pipe: WORKS_PIPE,
  };
  for (const id of BIKES.keys())
    for (const fine of [true, false]) {
      const m = bikeModel(id, everything, fine);
      let meshes = 0;
      m.root.traverse((o) => void ('isMesh' in o && meshes++));
      expect(meshes).toBe(1);
      const { geometry: g } = m.mesh, p = g.getAttribute('position');
      expect(trianglesOf(g), `${id} fine=${fine}`).toBeLessThan(fine ? 46_000 : 22_000);
      for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) throw new Error('bad vertex');
      for (let i = 0; i < g.index!.count; i++) if (g.index!.getX(i) >= p.count) throw new Error('bad index');
      m.dispose();
    }
});

test('a chosen look always wins over what fitted upgrades show', () => {
  const c = openCareer(
    'bike-gas-450',
    { tread: 'sand', brakes: 3, suspension: 3, exhaust: 3, chassis: 2 },
    { tires: 'tires-blocks', pipe: 'pipe-shorty', fork: 'fork-red', rims: 'rims-blue' },
    42,
  );
  const livery = lookOf(c);
  expect(livery.style).toMatchObject({
    tread: 'blocks',
    pipeShape: 'shorty',
    pipe: 0xa9a398,
    fork: 0xc0201c,
    hub: 0xc9ced3,
    rotors: 'wave',
    reservoir: true,
  });
  expect(livery.style?.pipeCap).toBeUndefined();
  expect(readLook(lookText(c))).toEqual(livery);

  // A tire wall look that does not set tread lets the fitted tire tread show through.
  const wallOnly = openCareer('bike-gas-450', { tread: 'mud' }, { tires: 'tires-letters' });
  expect(lookOf(wallOnly).style).toMatchObject({ tread: 'spikes', wall: 'letters' });
  expect(readLook(lookText(wallOnly))).toEqual(lookOf(wallOnly));
});

test('the upgrade code prefix is unused and the longest possible text fits in 80 characters', () => {
  const used = new Set([...codesOf().map((c) => c[0]!), 'r']);
  expect(used.has(PARTS_PREFIX)).toBe(false);

  // Pick one real look for every one of the 25 slots.
  const allLooks: Career['garage']['looks'] = {};
  for (const slot of LOOK_SLOTS) {
    const prefix = slot === 'paint' ? 'livery-' : `${slot}-`;
    const item = ITEMS.find((i) => i.type === 'cosmetic' && i.id.startsWith(prefix));
    if (!item) throw new Error(`missing cosmetic for ${slot}`);
    allLooks[slot] = item.id;
  }
  expect(Object.keys(allLooks)).toHaveLength(25);

  const fullParts: Fitted = { tread: 'mud', brakes: 3, suspension: 3, exhaust: 3, chassis: 2 };
  for (const bike of ['bike-gas-450', 'bike-electric-pro']) {
    const text = lookText(openCareer(bike, fullParts, allLooks, 999));
    expect(text.length, `${bike}: ${text}`).toBeLessThanOrEqual(80);
    expect(text).toMatch(/^[0-9A-Za-z.]+$/);
    expect(readLook(text).number).toBe(999);
  }
  // With the baby on the back as well there is no room for upgrades; without it there is.
  const { passenger: _, ...noBaby } = allLooks;
  // Electric bikes omit the unused pipe look so all 23 valid looks + 3-digit number + upgrades fit together.
  const electricText = lookText(openCareer('bike-electric-pro', fullParts, noBaby, 999));
  expect(electricText.split('.').some((code) => code.startsWith(PARTS_PREFIX))).toBe(true);
  expect(readLook(electricText)).toEqual(lookOf(openCareer('bike-electric-pro', fullParts, noBaby, 999)));

  // When every upgrade visual is already hidden by chosen looks, no upgrade code is sent at all.
  const hidden = openCareer('bike-gas-450', { tread: 'sand', exhaust: 3, chassis: 2 }, { tires: 'tires-blocks', pipe: 'pipe-shorty', rims: 'rims-gold' }, 7);
  expect(lookText(hidden).split('.').some((code) => code.startsWith(PARTS_PREFIX))).toBe(false);
});

test('packed upgrade codes and lookText survive round trips across many random fittings', () => {
  let s = 1337;
  const next = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!;

  const bikes = [...BIKES.keys()];
  const treads = [undefined, 'all', 'hardpack', 'sand', 'mud', 'loam', 'street'] as const;
  const pipes = [undefined, 'standard', 'torque', 'screamer'] as const;
  const wheels = [undefined, 'standard', 'race', 'rally'] as const;
  const packs = [undefined, 'standard', 'sprint', 'long'] as const;

  // Direct pack/unpack round trip over every possible combination of visible parts (including settings added in parallel).
  for (let i = 0; i < 200; i++) {
    const bike = pick(bikes);
    const fitted: Record<string, number | string> = {};
    const stage = (k: string, max: number) => {
      const v = Math.floor(next() * (max + 1));
      if (v > 0) fitted[k] = v;
    };
    stage('brakes', 3);
    stage('suspension', 3);
    stage('exhaust', 3);
    stage('steering', 3);
    stage('chassis', 3);
    const t = pick(treads);
    if (t) fitted.tread = t;
    const p = pick(pipes);
    if (p) fitted.pipe = p;
    const w = pick(wheels);
    if (w) fitted['wheel-set'] = w;
    const pk = pick(packs);
    if (pk) fitted.pack = pk;

    const seen = partsSeen(bike, fitted);
    const packed = packParts(seen);
    if (Object.keys(seen).length === 0) expect(packed).toBe('');
    else {
      expect(packed.length).toBeGreaterThanOrEqual(2);
      expect(packed.length).toBeLessThanOrEqual(4);
      expect(packed).toMatch(/^[0-9A-Za-z]+$/);
      expect(unpackParts(packed)).toEqual(seen);
      expect(readLook(`1.${PARTS_PREFIX}${packed}`).style ?? {}).toEqual(seen);
    }
  }

  // Full career lookText -> readLook round trip with looks, race numbers, and upgrades.
  const someLooks = [
    ['bars', 'bars-low'], ['tires', 'tires-letters'], ['tires', 'tires-blocks'],
    ['pipe', 'pipe-blue'], ['pipe', 'pipe-dual'], ['fork', 'fork-black'], ['rims', 'rims-gold'], ['seat', 'seat-checks'],
  ] as const;
  for (let i = 0; i < 120; i++) {
    const bike = pick(bikes);
    const parts: Record<string, number | string> = {
      brakes: Math.floor(next() * 4),
      suspension: Math.floor(next() * 4),
      exhaust: Math.floor(next() * 4),
      chassis: Math.floor(next() * 4),
      tread: pick(['all', 'hardpack', 'sand', 'mud'] as const),
    };
    const looks: Career['garage']['looks'] = {};
    for (const [slot, id] of someLooks) if (next() < 0.3) looks[slot] = id;
    const number = next() < 0.5 ? 1 + Math.floor(next() * 999) : undefined;
    const c = openCareer(bike, parts, looks, number);
    const text = lookText(c);
    expect(text.length).toBeLessThanOrEqual(80);
    expect(readLook(text)).toEqual(lookOf(c));
  }
});

test('garbage look texts are harmless and fall back to stock', () => {
  for (const bad of [
    null, undefined, 0, 123, {}, [], '', '2.U01', '1.U', '1.U0', '1.U00', '1.Uzzz', '1.U999',
    '1.U12345', '1.U0!', '1.U 1', `1.${'a1.'.repeat(30)}`,
  ]) {
    expect(readLook(bad), String(bad)).toEqual({});
  }
  // A valid look next to a corrupted upgrade code keeps the valid look and drops the bad upgrade code.
  expect(readLook('1.b1.Uzzz')).toEqual(readLook('1.b1'));
  expect(readLook('1.b1.U12345')).toEqual(readLook('1.b1'));
  expect(unpackParts(undefined)).toEqual({});
  expect(unpackParts('')).toEqual({});
  expect(unpackParts('0')).toEqual({});
  expect(unpackParts('00')).toEqual({});
  expect(unpackParts('zzzz')).toEqual({});
});

test('remote riders and ghost riders show fitted upgrade shapes too', () => {
  const c = openCareer('bike-gas-250', { brakes: 3, suspension: 3, tread: 'mud', exhaust: 3 });
  const text = lookText(c);
  const remote = remoteLivery({ id: 5, name: 'Other', colour: 0x224488, look: text });
  expect(remote.style).toEqual(lookOf(c).style);
  const localModel = bikeModel('bike-gas-250', lookOf(c).style);
  const remoteModel = bikeModel('bike-gas-250', remote.style);
  expect(remoteModel.mesh.geometry).toBe(localModel.mesh.geometry);

  const spec = BIKES.get('bike-gas-250')!;
  const ghost = new GhostView();
  ghost.prepare(spec);
  const ghostModel = bikeModelOf(ghost.group.children[0]!)!;
  expect(ghostModel).toBeDefined();
  const before = ghostModel.mesh.geometry;
  ghostModel.setShapes(lookOf(c).style);
  expect(ghostModel.mesh.geometry).not.toBe(before);
  ghostModel.setDetail(true);
  expect(ghostModel.mesh.geometry).toBe(localModel.mesh.geometry);

  localModel.dispose();
  remoteModel.dispose();
  ghost.dispose();
});
