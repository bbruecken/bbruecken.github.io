import { describe, expect, it } from 'vitest';
import { Governor, QUALITY, stepsOf } from '../src/render/quality.ts';
import { checkText, costs, median, planned, type Timed } from '../src/ride/check.ts';

const timed = (without: Timed['without'], ms: number, level: Timed['level'] = 'high'): Timed =>
  ({ level, without, ms, slow: ms, calls: 1, triangles: 1000, width: 10, height: 5 });

describe('graphics check', () => {
  it('times the full picture first, last and in between on each level', () => {
    for (const level of ["high", "ultra"]) {
      const list = planned().filter((c) => c.level === level);
      expect(list[0]!.without).toBeNull();
      expect(list.at(-1)!.without).toBeNull();
      list.forEach((_, i) => expect(list.slice(i, i + 4).some((c) => !c.without) || i > list.length - 4).toBe(true));
    }
  });
  it('measures a thing against the pictures just before and after, as the computer slows down', () => {
    const list = [timed(null, 10), timed('grass', 8), timed(null, 12), timed(null, 30, 'ultra'), timed('post', 20, 'ultra')];
    expect(costs(list).map((c) => c.ms)).toEqual([3, 10]);
    expect(checkText(list, 'b', 'c', true)).toContain('3.00 ms   27%  grass and stones');
  });
  it('takes the middle of the times', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 3])).toBe(2);
  });
});

describe('a level chosen by hand', () => {
  const run = (g: Governor, ms: number, frames: number) => { for (let i = 0; i < frames; i++) g.frame(ms); return g.step; };
  it('gives up nothing but pixels', () => {
    for (const name of ['low', 'medium', 'high', 'ultra'] as const)
      stepsOf(name).forEach((q, i, all) => {
        expect({ ...q, pixels: 0 }).toEqual({ ...QUALITY[name], pixels: 0 });
        if (i) expect(q.pixels).toBeLessThan(all[i - 1]!.pixels);
      });
  });
  it('holds at over 50 a second, and gives way only after seconds below it', () => {
    const make = () => new Governor(0, stepsOf('ultra'), true);
    expect(run(make(), 18.5, 2000)).toBe(0);
    expect(run(make(), 25, 80)).toBe(0);
    expect(run(make(), 25, 125)).toBeGreaterThan(0);
  });
  it('climbs back once there is time to spare', () => {
    const g = new Governor(0, stepsOf('high'), true);
    run(g, 25, 125);
    expect(run(g, 16.7, 60 * 20)).toBe(0);
  });
});
