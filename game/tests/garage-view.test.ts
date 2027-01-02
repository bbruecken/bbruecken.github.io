import '../src/ride/same-math.ts';
import { describe, expect, test } from 'vitest';
import type { Setting } from '../src/contracts/upgrades.ts';
import { MAPS } from '../src/maps/index.ts';
import { newCareer } from '../src/progression/career.ts';
import { CHALLENGES, pathOf, TRACKS, win } from '../src/progression/challenges.ts';
import { complete, PATHS, settingsOf } from '../src/progression/upgrades.ts';
import { earnedAt, trackProgress } from '../src/ride/challenges-view.ts';
import { nearestInDirection, type Rect } from '../src/ride/menu.ts';
import { groupSettings, optionDiffs, pathOptionLabel, previewDiffs, stageOpenText } from '../src/ride/upgrades-view.ts';

describe('option diffs and labels', () => {
  test('words changes against Standard as better, neutral, or worse, sorted cleanly', () => {
    expect(optionDiffs({})).toEqual([]);
    expect(optionDiffs({ gripSand: 1.001 })).toEqual([]);
    expect(optionDiffs({
      gripHardpack: 0.88,
      gripSand: 1.2,
      gearing: 1.09,
      mass: 0.94,
      rolling: 1.12,
      springs: 0.9,
    })).toEqual([
      { stat: 'gripSand', percent: 20, tone: 'better', text: '20% more grip on sand' },
      { stat: 'mass', percent: -6, tone: 'better', text: '6% less bike weight' },
      { stat: 'springs', percent: -10, tone: 'neutral', text: '10% less spring stiffness' },
      { stat: 'gearing', percent: 9, tone: 'neutral', text: '9% more acceleration' },
      { stat: 'gripHardpack', percent: -12, tone: 'worse', text: '12% less grip on hard dirt' },
      { stat: 'rolling', percent: 12, tone: 'worse', text: '12% more rolling drag' },
    ]);
  });

  test('every real bike setting option other than Standard has at least one diff', () => {
    for (const bike of PATHS.keys()) {
      for (const s of settingsOf(bike)) {
        expect(optionDiffs(s.options[0]!.effects), `${bike}/${s.id}/standard`).toEqual([]);
        for (const o of s.options.slice(1)) {
          expect(optionDiffs(o.effects).length, `${bike}/${s.id}/${o.id}`).toBeGreaterThan(0);
        }
      }
    }
    expect(stageOpenText(2)).toBe('Opens at stage 2');
  });

  test('groups path-attached and free settings and labels non-standard choices', () => {
    const sample: Setting[] = [
      { id: 'pipe', name: 'Pipe', path: 'exhaust', options: [
        { id: 'stock', name: 'Standard', blurb: '', effects: {} },
        { id: 'torque', name: 'Torque', blurb: '', effects: { pull: 1.05 } },
      ] },
      { id: 'tip', name: 'Tip', path: 'exhaust', options: [
        { id: 'stock', name: 'Standard', blurb: '', effects: {} },
        { id: 'spark', name: 'Spark', blurb: '', effects: { rolling: 0.95 } },
      ] },
      { id: 'gearing', name: 'Gearing', options: [
        { id: 'standard', name: 'Standard', blurb: '', effects: {} },
        { id: 'short', name: 'Short', blurb: '', effects: { gearing: 1.09 } },
      ] },
    ];
    const grouped = groupSettings(sample);
    expect(grouped.byPath.get('exhaust')?.map((s) => s.id)).toEqual(['pipe', 'tip']);
    expect(grouped.free.map((s) => s.id)).toEqual(['gearing']);
    expect(groupSettings(sample.slice(0, 2)).free).toEqual([]);

    const exhaust = grouped.byPath.get('exhaust')!;
    expect(pathOptionLabel({}, exhaust)).toBe('');
    expect(pathOptionLabel({ pipe: 'stock' }, exhaust)).toBe('');
    expect(pathOptionLabel({ pipe: 'torque' }, exhaust)).toBe('Torque');
    expect(pathOptionLabel({ pipe: 'torque', tip: 'spark' }, exhaust)).toBe('Torque · Spark');
  });
});

describe('live preview diffs', () => {
  test('shows signed gauge changes and tones between fitted and candidate parts', () => {
    const bike = [...PATHS.keys()][0]!;
    const same = previewDiffs(bike, {}, {});
    for (const d of Object.values(same)) {
      expect(d.text).toBe('');
      expect(d.tone).toBeNull();
    }

    const full = previewDiffs(bike, {}, complete(bike));
    expect(full.power.text).toMatch(/^\+\d+ hp$/);
    expect(full.power.tone).toBe('better');
    expect(full.weight.text).toMatch(/^−\d+ kg$/);
    expect(full.weight.tone).toBe('better');
    expect(full.launch.tone).toBe('better');

    for (const s of settingsOf(bike)) {
      const lowerGrip = s.options.find((o) => (o.effects.gripHardpack ?? 1) < 1);
      if (lowerGrip) {
        const diff = previewDiffs(bike, {}, { [s.id]: lowerGrip.id });
        expect(diff.grip.text).toMatch(/^−\d+%$/);
        expect(diff.grip.tone).toBe('worse');
      }
      const lowerTop = s.options.find((o) => (o.effects.gearing ?? 1) > 1);
      if (lowerTop) {
        const diff = previewDiffs(bike, {}, { [s.id]: lowerTop.id });
        expect(diff.top.text).toMatch(/^−\d+ km\/h$/);
        expect(diff.top.tone).toBe('worse');
      }
    }
  });
});

describe('tracks page and missing maps', () => {
  const bike = [...PATHS.keys()][0]!;
  const liveMaps = MAPS.filter((m) => TRACKS.has(m.id));

  test('lists every track in MAPS with challenges and updates done flags as challenges are won', () => {
    const rows = trackProgress([], bike);
    expect(rows.map((r) => r.map)).toEqual(liveMaps.map((m) => m.id));
    for (const r of rows) {
      expect(r.stage).toBe(0);
      expect(r.challenges.map((c) => c.id)).toEqual([...CHALLENGES]);
      expect(r.challenges.every((c) => !c.done)).toBe(true);
    }

    const target = liveMaps[0]!;
    const fast = TRACKS.get(target.id)!.times[bike]![1] - 0.1;
    const won = win(newCareer(1).owned, bike, target.id, { time: fast })!;
    const after = trackProgress(won.ids, bike).find((r) => r.map === target.id)!;
    expect(after.stage).toBe(2);
    expect(after.challenges.map((c) => c.done)).toEqual([true, false, true]);
  });

  test('skips tracks not in MAPS everywhere and says "Coming with a new track" for their paths', () => {
    const hidden = liveMaps.at(-1)!;
    const hiddenPath = pathOf(hidden.id, bike)!.id;
    const subset = MAPS.filter((m) => m.id !== hidden.id);
    const rows = trackProgress([], bike, subset);
    expect(rows.some((r) => r.map === hidden.id)).toBe(false);
    expect(earnedAt([], hiddenPath, bike, subset)).toBe('Coming with a new track');
    expect(earnedAt([], 'no-such-path', bike)).toBe('Coming with a new track');

    const track = TRACKS.get(hidden.id)!;
    const allDone = [
      ...(win([], bike, hidden.id, { time: track.times[bike]![1] - 0.1 })?.ids ?? []),
      ...(win([], bike, hidden.id, { tricks: new Map([[track.trick.id, track.trick.least]]) })?.ids ?? []),
    ];
    expect(earnedAt(allDone, hiddenPath, bike)).toBe('');
  });
});

describe('2D spatial pad navigation', () => {
  const box = (x: number, y: number, w: number, h: number): Rect => ({ left: x, top: y, right: x + w, bottom: y + h });

  test('moves directly across rows and columns of a card grid without stepping through every card', () => {
    const grid = [
      box(0, 0, 200, 80), box(210, 0, 200, 80), box(420, 0, 200, 80),
      box(0, 90, 200, 80), box(210, 90, 200, 80), box(420, 90, 200, 80),
    ];
    expect(nearestInDirection(grid, 0, 'down')).toBe(3);
    expect(nearestInDirection(grid, 1, 'down')).toBe(4);
    expect(nearestInDirection(grid, 2, 'down')).toBe(5);
    expect(nearestInDirection(grid, 5, 'up')).toBe(2);
    expect(nearestInDirection(grid, 0, 'right')).toBe(1);
    expect(nearestInDirection(grid, 2, 'right')).toBe(-1);
    expect(nearestInDirection(grid, 0, 'left')).toBe(-1);
    expect(nearestInDirection(grid, 4, 'left')).toBe(3);
  });

  test('handles uneven grids, master-detail splits, and full-width bars between rows', () => {
    const uneven = [
      box(0, 0, 200, 80), box(210, 0, 200, 80), box(420, 0, 200, 80),
      box(0, 90, 200, 80), box(210, 90, 200, 80),
    ];
    expect(nearestInDirection(uneven, 2, 'down')).toBe(4);

    // Left path list (0..2) and right option cards sitting lower down (3, 4).
    const split = [
      box(20, 200, 220, 36), box(20, 240, 220, 36), box(20, 280, 220, 36),
      box(252, 290, 240, 90), box(500, 290, 240, 90),
    ];
    expect(nearestInDirection(split, 0, 'down')).toBe(1);
    expect(nearestInDirection(split, 0, 'right')).toBe(3);
    expect(nearestInDirection(split, 3, 'right')).toBe(4);
    expect(nearestInDirection(split, 3, 'left')).toBe(2);

    // Wide bar between a two-column top row and a narrow button below is never skipped.
    const menu = [
      box(20, 70, 380, 140), box(412, 70, 380, 140),
      box(20, 222, 772, 44),
      box(20, 280, 100, 30),
    ];
    expect(nearestInDirection(menu, 0, 'down')).toBe(2);
    expect(nearestInDirection(menu, 1, 'down')).toBe(2);
    expect(nearestInDirection(menu, 2, 'down')).toBe(3);

    // Zero-size and invalid indices are ignored safely.
    expect(nearestInDirection([box(0, 0, 100, 40), box(0, 50, 0, 0)], 0, 'down')).toBe(-1);
    expect(nearestInDirection([], 5, 'down')).toBe(-1);
  });
});
