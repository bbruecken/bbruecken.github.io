import { describe, expect, test } from 'vitest';
import { buttonLabels } from '../src/input/pads.ts';
import { number } from '../src/lab/text.ts';
import { SCORING, TRICKS, type TrickId } from '../src/tricks/catalog.ts';
import { tricksGuide } from '../src/ride/tricks-page.ts';

const PS = buttonLabels('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)');
const XBOX = buttonLabels('Xbox Wireless Controller');

describe('tricks page data', () => {
  test('lists every trick that can be done in the three groups, with names and rep from TRICKS', () => {
    const guide = tricksGuide(PS, 'body-stick');
    expect(guide.groups.map((g) => g.title)).toEqual(['Riding well', 'On the ground', 'In the air']);

    const rows = guide.groups.flatMap((g) => g.tricks);
    const ids = rows.map((r) => r.id);
    const expected = (Object.keys(TRICKS) as TrickId[]).filter((id) => !['near-miss', 'spin-360', 'scrub'].includes(id));

    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual([...expected].sort());

    for (const row of rows) {
      const def = TRICKS[row.id];
      expect(row.name).toBe(def.name);
      expect(row.pays).toContain(number(def.points * def.max));
      expect(row.how.trim().length).toBeGreaterThan(0);
    }
  });

  test('uses controller button names from the active pad and layout', () => {
    const rowOf = (labels: readonly string[], preset: 'body-stick' | 'classic', id: TrickId) =>
      tricksGuide(labels, preset).groups.flatMap((g) => g.tricks).find((r) => r.id === id)!;

    expect(rowOf(PS, 'body-stick', 'superman').how).toContain('L1');
    expect(rowOf(PS, 'body-stick', 'superman').how).not.toContain('LB');
    expect(rowOf(XBOX, 'body-stick', 'superman').how).toContain('LB');
    expect(rowOf(XBOX, 'body-stick', 'superman').how).not.toContain('L1');

    expect(rowOf(PS, 'body-stick', 'wheelie').how).toContain('R2');
    expect(rowOf(XBOX, 'body-stick', 'wheelie').how).toContain('RT');
    expect(rowOf(PS, 'body-stick', 'stoppie').how).toContain('L2');
    expect(rowOf(XBOX, 'body-stick', 'stoppie').how).toContain('LT');

    expect(rowOf(PS, 'classic', 'no-hander').how).toContain('Square');
    expect(rowOf(XBOX, 'classic', 'no-hander').how).toContain('X');
    expect(rowOf(PS, 'classic', 'drift').how).toContain('Cross');
    expect(rowOf(XBOX, 'classic', 'drift').how).toContain('A');
    expect(rowOf(PS, 'classic', 'wheelie').how).toContain('left stick');
    expect(rowOf(PS, 'body-stick', 'wheelie').how).toContain('right stick');
  });

  test('includes rules for combos, repeats, landings and laps with numbers from SCORING', () => {
    const { rules } = tricksGuide(PS, 'body-stick');
    expect(rules.map((r) => r.title)).toEqual(['Modes', 'Combos', 'Repeats', 'Landings', 'Laps']);
    const [modes, combos, repeats, landings, laps] = rules.map((r) => r.text);

    expect(modes).toContain('Weekend pays 25% more and Pro 50% more');
    expect(combos).toContain(String(SCORING.comboStep));
    expect(combos).toContain(String(SCORING.comboMax));
    expect(combos).toContain(String(SCORING.bankDelay));

    for (const f of SCORING.repeatFactors) expect(repeats).toContain(`${Math.round(f * 100)}%`);
    expect(repeats).toContain(`${Math.round((1 - SCORING.repeatTail) * 100)}%`);

    expect(landings).toContain(String(SCORING.landingMin));
    expect(landings).toContain(String(SCORING.landingMax));

    expect(laps).toContain(number(SCORING.finishRep));
    expect(laps).toContain(number(SCORING.speedRep));
    expect(laps).toContain(number(SCORING.noCrashRep));
    expect(laps).toContain(number(SCORING.bestLapRep));
  });

  test('keeps player text free of jargon and British tire spelling', () => {
    for (const preset of ['body-stick', 'classic'] as const) {
      const guide = tricksGuide(XBOX, preset);
      const text = [
        ...guide.groups.flatMap((g) => [g.title, ...g.tricks.flatMap((t) => [t.name, t.pays, t.how])]),
        ...guide.rules.flatMap((r) => [r.title, r.text]),
      ].join(' ');
      expect(text).not.toMatch(/radian|tyre/i);
    }
  });
});
