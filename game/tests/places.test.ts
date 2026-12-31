/** The common base for new places: models, looks, waters, solid parts, trunks and the five stubs. */
import '../src/ride/same-math.ts';
import { Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import type { MapDef, Prop, SolidPart, Theme } from '../src/contracts/map.ts';
import { DEFAULT_TUNING } from '../src/input/bindings.ts';
import { getMap, MAPS } from '../src/maps/index.ts';
import { copperPit } from '../src/maps/places/copper-pit.ts';
import { emberPeak } from '../src/maps/places/ember-peak.ts';
import { funFair } from '../src/maps/places/fun-fair.ts';
import { lostTemple } from '../src/maps/places/lost-temple.ts';
import { palmIsland } from '../src/maps/places/palm-island.ts';
import { partsOf, solidsOf, trunk } from '../src/maps/solids.ts';
import { readGround } from '../src/render/ground-maps.ts';
import { Kit } from '../src/render/kit.ts';
import { createPlace, PLACES } from '../src/render/places.ts';
import { createShared } from '../src/render/shade.ts';
import { LOOKS } from '../src/render/theme.ts';
import { treeShape } from '../src/render/trees.ts';
import { analyse } from '../src/ride/analyse.ts';
import { parseSession, Recorder } from '../src/ride/record.ts';
import { mapHash, simBuild } from '../src/ride/rerun.ts';
import { DT, RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { distanceTo } from '../src/sim/obstacles.ts';
import { IDLE } from './sim-fixture.ts';

const NEW_THEMES: readonly Theme[] = ['island', 'volcano', 'jungle', 'mine', 'funpark', 'missouri', 'ridge'];
const STUBS = [
  ['palm-island', palmIsland, ['sea', 'lagoon']],
  ['ember-peak', emberPeak, ['lava', 'lagoon']],
  ['lost-temple', lostTemple, ['river']],
  ['copper-pit', copperPit, ['lagoon']],
  ['fun-fair', funFair, ['lagoon']],
] as const;

test('every new theme has a place, a look and models for all made props on every map', () => {
  for (const theme of NEW_THEMES) {
    const place = PLACES[theme];
    expect(place, theme).toBeDefined();
    expect(LOOKS[theme], theme).toBe(place!.look);
    expect(Object.keys(place!.models).length, theme).toBeGreaterThanOrEqual(3);
  }
  for (const { id } of MAPS) {
    const map = getMap(id);
    const made = map.props.filter((p) => p.kind === 'made');
    for (const p of made) {
      const place = PLACES[map.theme];
      expect(place, `${id} theme ${map.theme}`).toBeDefined();
      expect(p.make && p.make in place!.models, `${id} model ${p.make ?? '(none)'}`).toBe(true);
    }
  }
});

test('every model in every place is under 6000 triangles and stands on the ground', () => {
  for (const theme of NEW_THEMES) {
    const place = PLACES[theme]!;
    for (const [name, model] of Object.entries(place.models)) {
      for (const variant of [0, 1, 2]) {
        const k = new Kit();
        model.build(k, variant);
        const g = k.build();
        const pos = g.getAttribute('position');
        let tris = (g.index ? g.index.count : pos.count) / 3;
        expect(tris, `${theme}/${name} v${variant}`).toBeGreaterThan(0);

        let minY = Infinity, maxY = -Infinity;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `${theme}/${name}`).toBe(true);
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
        expect(minY, `${theme}/${name} v${variant} minY`).toBeLessThanOrEqual(0.1);
        expect(minY, `${theme}/${name} v${variant} minY`).toBeGreaterThanOrEqual(-1.5);
        // The stones of Razorback's rock garden are only the tops of what lies in the ground.
        expect(maxY, `${theme}/${name} v${variant} maxY`).toBeGreaterThan(name === 'garden_stone' ? 0.05 : 0.2);
        g.dispose();

        if (model.turns) {
          const tk = new Kit();
          model.turns.build(tk);
          const tg = tk.build();
          const tpos = tg.getAttribute('position');
          const ttris = (tg.index ? tg.index.count : tpos.count) / 3;
          expect(ttris, `${theme}/${name} turns`).toBeGreaterThan(0);
          for (let i = 0; i < tpos.count; i++) {
            expect(Number.isFinite(tpos.getX(i)) && Number.isFinite(tpos.getY(i)) && Number.isFinite(tpos.getZ(i))).toBe(true);
          }
          tris += ttris;
          tg.dispose();
        }
        expect(tris, `${theme}/${name} v${variant} total triangles`).toBeLessThan(6000);
      }
    }
  }
});

test('partsOf returns prop.parts for made props, and solidsOf turns them into positioned solids', () => {
  const parts: readonly SolidPart[] = [
    { kind: 'building', shape: 'box', x: 1, z: 2, radius: 1.5, half: 2.5, bottom: 0, top: 6 },
    { kind: 'pole', shape: 'round', x: -1, z: 0, radius: 0.3, half: 0, bottom: 0, top: 4 },
  ];
  const solidProp: Prop = { kind: 'made', make: 'lighthouse', x: 10, z: 20, heading: Math.PI / 2, scale: 2, parts };
  const decorProp: Prop = { kind: 'made', make: 'buoy', x: -10, z: -20, heading: 0 };

  expect(partsOf(solidProp, 'island', 6)).toBe(parts);
  expect(partsOf(decorProp, 'island', 6)).toEqual([]);

  const base = palmIsland().map;
  const placed = solidsOf({ ...base, props: [solidProp, decorProp] });
  expect(placed.all.length).toBe(2);
  expect(placed.all[0]!.kind).toBe('building');
  expect(placed.all[0]!.radius).toBeCloseTo(3, 6);
  expect(placed.all[0]!.half).toBeCloseTo(5, 6);
  // At heading +pi/2, local (x=1, z=2) scaled by 2 moves to (+4, -2) from (10, 20).
  expect(placed.all[0]!.x).toBeCloseTo(14, 5);
  expect(placed.all[0]!.z).toBeCloseTo(18, 5);
  expect(placed.all[1]!.kind).toBe('pole');
  expect(placed.all[1]!.radius).toBeCloseTo(0.6, 6);
});

test('createPlace throws on unknown models in tests and skips them in game mode', () => {
  const map = palmIsland().map;
  const bad: MapDef = { ...map, props: [...map.props, { kind: 'made', make: 'no-such-thing', x: 40, z: 40, heading: 0 }] };
  const shared = createShared();
  expect(() => createPlace(bad, LOOKS.island, shared, bad.ground.height)).toThrow(/no-such-thing/);
  const view = createPlace(bad, LOOKS.island, shared, bad.ground.height, false);
  expect(view.meshes.length).toBeGreaterThan(0);
  view.view(new Vector3(0, 2, 0), 1);
  view.dispose();
});

test('trunks agree with drawn trees for all five new themes', () => {
  for (const theme of NEW_THEMES) {
    for (let variant = 0; variant < 5; variant++) {
      const g = treeShape(theme, variant);
      const p = g.getAttribute('position');
      let r = 0, maxY = -Infinity;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        if (y < -0.2) r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i)));
        if (y > maxY) maxY = y;
      }
      const t = trunk(theme, variant);
      expect(t.radius, `${theme} ${variant} radius`).toBeCloseTo(r, 1);
      expect(t.height, `${theme} ${variant} height`).toBeGreaterThan(2);
      expect(t.height, `${theme} ${variant} height`).toBeLessThanOrEqual(maxY + 0.5);
      g.dispose();
    }
  }
});

describe.each(STUBS)('%s stub', (id, build, waterKinds) => {
  const built = build();
  const { map } = built;
  const { route, ground, region } = map;

  test('is registered, deterministic, valid 2-3 km loop with gate, made props and waters', () => {
    expect(MAPS.some((m) => m.id === id)).toBe(true);
    expect(getMap(id).id).toBe(id);
    expect(mapHash(map)).toBe(mapHash(getMap(id)));
    expect(route.closed).toBe(true);
    expect(route.length).toBeGreaterThanOrEqual(2000);
    expect(route.length).toBeLessThanOrEqual(3000);
    expect(map.props.some((p) => p.kind === 'gate')).toBe(true);
    expect(map.props.filter((p) => p.kind === 'made').length).toBeGreaterThanOrEqual(3);
    expect(new Set((map.waters ?? []).map((w) => w.kind))).toEqual(new Set(waterKinds));
    expect(map.spots.length).toBeGreaterThanOrEqual(2);
    expect(map.grid.length).toBeGreaterThanOrEqual(8);
    expect(route.checkpoints[0]).toBe(0);
    expect([...route.checkpoints].sort((a, b) => a - b)).toEqual(route.checkpoints);

    // Clear of the lane and no steps; each map's own test is stricter.
    const solids = ground.solids!.all;
    for (let s = 0; s < route.length; s += 4) {
      const p = route.at(s), half = route.halfWidth(s);
      for (const o of solids) {
        if (o.kind === 'gate') continue;
        const d = distanceTo({ ...o, bottom: -99, top: 999 }, p.x, 0, p.z);
        expect(d, `${o.kind} at s=${s}`).toBeGreaterThan(half - 0.5);
      }
    }
    for (let x = region.x0; x <= region.x1; x += 6)
      for (let z = region.z0; z <= region.z1; z += 6) {
        const h = ground.height(x, z);
        expect(Math.abs(ground.height(x + 0.1, z) - h) / 0.1).toBeLessThan(2.2);
        expect(Math.abs(ground.height(x, z + 0.1) - h) / 0.1).toBeLessThan(2.2);
      }

    // Place view builds and disposes cleanly.
    const view = createPlace(map, LOOKS[map.theme], createShared(), ground.height);
    expect(view.meshes.length).toBeGreaterThanOrEqual(3 + waterKinds.length);
    view.view(new Vector3(0, 2, 0), 1);
    view.dispose();
  });
});

test('all five stubs replay exactly in one sitting, as maps.test.ts checks', () => {
  const recorder = new Recorder();
  const s = new RideSession(getMap(STUBS[0][0]), defaultConfig(), recorder, () => ({ preset: 'classic', tuning: DEFAULT_TUNING }));
  const ride = (seconds: number) => {
    for (let i = 0; i < seconds / DT; i++) s.tick({ ...IDLE, throttle: (s.telemetry?.speed ?? 0) < 9 ? 0.45 : 0.1 });
  };
  s.startAt(getMap(STUBS[0][0]).spots[1]!.id);
  ride(6);
  for (const [id] of STUBS.slice(1)) {
    s.setMap(getMap(id));
    s.startAt(getMap(id).spots[1]!.id);
    ride(6);
  }
  recorder.finalCheck(s.sim);
  const text = recorder.text({ saved: '', browser: '', pad: null, note: '', build: { page: '', sim: simBuild() } });
  const report = analyse(parseSession(text).session);
  expect(report.warnings).toEqual([]);
  expect(new Set(report.attempts.map((a) => a.map))).toEqual(new Set(STUBS.map(([id]) => id)));
  for (const a of report.attempts) expect(a.match, a.map).toMatchObject({ exact: true, sameBuild: true });
});

test('large 720x720 regions step ground-maps grid up while existing maps stay at 0.5 m', () => {
  const small = readGround(getMap('test-track'));
  expect(small.grid.cell).toBe(0.5);
  expect(small.routeGrid.cell).toBe(1);

  const map = palmIsland().map;
  const big = readGround({ ...map, region: { x0: -360, x1: 360, z0: -360, z1: 360 } });
  expect(big.grid.cell).toBe(1);
  expect(big.routeGrid.cell).toBe(2);
  expect(big.grid.width).toBe(721);
  expect(big.routeGrid.width).toBe(361);
});
