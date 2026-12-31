import { afterEach, describe, expect, test } from 'vitest';
import rawTour from '../data/tour.json';
import { lookSlot } from '../src/garage/choice.ts';
import { MAPS } from '../src/maps/index.ts';
import { joinCareers, newCareer, readCareer, writeCareer, type Career } from '../src/progression/career.ts';
import { ITEM_BY_ID, MASTERY_LOOKS, TOUR_LOOKS } from '../src/progression/catalog.ts';
import { TRACKS } from '../src/progression/challenges.ts';
import { MAX_LEVEL, repForLevel } from '../src/progression/levels.ts';
import { awardRep, claimReward, newProfile, nextReward } from '../src/progression/profile.ts';
import {
  goalText, parseTour, STEPS, TOUR, TOUR_PRIZE, tourDone, tourId, tourPrizes, tourWin,
  type Goal, type StepId, type TourFeat,
} from '../src/progression/tour.ts';
import { howToGet } from '../src/ride/challenges-view.ts';
import { codesOf, colorsOf, lookOf, lookText, readLook } from '../src/ride/looks.ts';
import { tourPage, tourWonText } from '../src/ride/tour-view.ts';
import { TRICKS, type TrickId } from '../src/tricks/catalog.ts';
import { modePays } from '../src/tricks/scorer.ts';

const UNSUPPORTED = new Set<TrickId>(['near-miss']);
const NEW_TRICKS: readonly TrickId[] = ['one-hander', 'nac-nac', 'heel-clicker', 'can-can', 'tail-whip'];

const stepOf = (id: StepId) => TOUR.find((s) => s.id === id)!;
const goalOf = (step: StepId, map: string): Goal => stepOf(step).goals.get(map)!;

/** Builds a feat that cleanly satisfies `goal` at `assist`. */
function passFeat(goal: Goal, assist: number): TourFeat {
  if (goal.kind === 'time') return { lap: { time: goal.under - 0.1, falls: 1, rep: 0 } };
  if (goal.kind === 'clean') return { lap: { time: (goal.under ?? 120) - 0.1, falls: 0, rep: 0 } };
  if (goal.kind === 'rep') return { lap: { time: 100, falls: 0, rep: Math.ceil(goal.least * modePays(assist)) } };
  if (goal.kind === 'trick') return { tricks: new Map([[goal.id, goal.least]]) };
  const pool: TrickId[] = ['wheelie', 'stoppie', 'drift', 'air-time', 'bunny-hop', 'whip'];
  const picked: [TrickId, number][] = goal.with ? [[goal.with, 1]] : [];
  for (const id of pool) {
    if (picked.length >= goal.tricks) break;
    if (!picked.some(([k]) => k === id)) picked.push([id, 1]);
  }
  return { tricks: new Map(picked) };
}

describe('tour data', () => {
  test('has four steps in order, every map in MAPS in every step, and valid doable tricks', () => {
    expect(TOUR.map((s) => [s.id, s.name])).toEqual([
      ['rookie', 'Rookie'],
      ['rider', 'Rider'],
      ['expert', 'Expert'],
      ['legend', 'Legend'],
    ]);
    expect(TOUR.reduce((n, s) => n + s.goals.size, 0)).toBe(MAPS.length * 4);

    const usedTricks = new Map<TrickId, Set<StepId>>();
    const noteTrick = (id: TrickId, step: StepId) => {
      const set = usedTricks.get(id) ?? new Set<StepId>();
      set.add(step);
      usedTricks.set(id, set);
    };

    for (const step of TOUR) {
      for (const m of MAPS) {
        expect(step.goals.has(m.id), `${step.id}/${m.id}`).toBe(true);
      }
      for (const [map, goal] of step.goals) {
        if (goal.kind === 'trick') {
          expect(Object.hasOwn(TRICKS, goal.id), `${step.id}/${map}`).toBe(true);
          expect(UNSUPPORTED.has(goal.id), `${step.id}/${map}`).toBe(false);
          expect(goal.least, `${step.id}/${map}`).toBeGreaterThan(0);
          expect(goal.least, `${step.id}/${map}`).toBeLessThanOrEqual(TRICKS[goal.id].max);
          noteTrick(goal.id, step.id);
        } else if (goal.kind === 'combo' && goal.with) {
          expect(Object.hasOwn(TRICKS, goal.with), `${step.id}/${map}`).toBe(true);
          expect(UNSUPPORTED.has(goal.with), `${step.id}/${map}`).toBe(false);
          noteTrick(goal.with, step.id);
        }
      }
    }

    for (const id of NEW_TRICKS) expect(usedTricks.has(id), id).toBe(true);
    expect([...(usedTricks.get('tail-whip') ?? [])]).toEqual(['legend']);
  });

  test('times get harder from step to step and stay at or above 0.95x the 125 fast time', () => {
    const fast125 = (map: string): number | undefined => TRACKS.get(map)?.times['bike-gas-125']?.[1];

    // Per map: any later timed goal must be strictly faster than an earlier one.
    for (const m of MAPS) {
      let prev = Infinity;
      for (const step of TOUR) {
        const g = step.goals.get(m.id)!;
        const limit = g.kind === 'time' ? g.under : g.kind === 'clean' ? g.under : undefined;
        if (limit === undefined) continue;
        expect(limit, `${step.id}/${m.id} vs prior step`).toBeLessThan(prev);
        prev = limit;
        const fast = fast125(m.id);
        if (fast !== undefined) {
          expect(limit, `${step.id}/${m.id} vs 0.95x 125 fast`).toBeGreaterThanOrEqual(fast * 0.95);
        }
      }
    }

    // Across steps: average time ratio against 125 fast strictly tightens from Rookie to Legend.
    const ratioOf = (stepId: StepId, kind: 'time' | 'clean'): number[] => {
      const ratios: number[] = [];
      for (const [map, g] of stepOf(stepId).goals) {
        const fast = fast125(map);
        if (fast === undefined || g.kind !== kind) continue;
        const limit = g.kind === 'time' ? g.under : g.under;
        if (limit !== undefined) ratios.push(limit / fast);
      }
      return ratios;
    };
    const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean(ratioOf('rookie', 'time'))).toBeGreaterThan(mean(ratioOf('rider', 'time')));
    expect(mean(ratioOf('rider', 'time'))).toBeGreaterThan(mean(ratioOf('expert', 'time')));
    expect(mean(ratioOf('expert', 'time'))).toBeGreaterThan(mean(ratioOf('legend', 'time')));
    expect(mean(ratioOf('expert', 'clean'))).toBeGreaterThan(mean(ratioOf('legend', 'clean')));

    // Missouri requirements from the spec.
    expect(goalOf('rookie', 'missouri')).toEqual({ kind: 'clean' });
    expect(goalOf('rider', 'missouri')).toEqual({ kind: 'trick', id: 'nac-nac', least: 0.6 });
    const missouriExpert = goalOf('expert', 'missouri');
    expect(missouriExpert.kind).toBe('time');
    if (missouriExpert.kind === 'time') {
      expect(missouriExpert.under).toBeGreaterThanOrEqual(140 * 0.95);
      expect(missouriExpert.under).toBeLessThan(158);
    }
    expect(goalOf('legend', 'missouri')).toEqual({ kind: 'combo', tricks: 4 });
  });

  test('missing or damaged data fails loudly, while an unknown map id is accepted', () => {
    const clone = () => JSON.parse(JSON.stringify(rawTour)) as {
      prize: string;
      steps: Record<string, { name: string; prize: string; goals: Record<string, unknown> }>;
    };

    const withFuture = clone();
    for (const s of STEPS) withFuture.steps[s]!.goals['future-canyon'] = { kind: 'clean' };
    expect(parseTour(withFuture).steps[0]!.goals.has('future-canyon')).toBe(true);

    const mutate = (fn: (d: ReturnType<typeof clone>) => void) => {
      const d = clone();
      fn(d);
      return d;
    };

    const badCases: unknown[] = [
      null,
      {},
      mutate((d) => { d.prize = 'not-a-look'; }),
      mutate((d) => { d.prize = 'plate-compass'; }), // duplicate prize
      mutate((d) => { delete d.steps.legend; }),
      mutate((d) => { d.steps.extra = { name: 'Extra', prize: 'livery-red', goals: { city: { kind: 'clean' } } }; }),
      mutate((d) => { d.steps.rookie!.name = ''; }),
      mutate((d) => { d.steps.rookie!.prize = 'bike-gas-125'; }),
      mutate((d) => { delete d.steps.rider!.goals.city; }), // mismatched maps
      mutate((d) => { d.steps.rookie!.goals.city = { kind: 'time', under: 0 }; }),
      mutate((d) => { d.steps.rookie!.goals.city = { kind: 'clean', under: 999 }; }),
      mutate((d) => { d.steps.rookie!.goals.city = { kind: 'rep', least: 0 }; }),
      mutate((d) => { d.steps.rookie!.goals.city = { kind: 'trick', id: 'near-miss', least: 1 }; }),
      mutate((d) => { d.steps.rookie!.goals.city = { kind: 'trick', id: 'near-miss', least: 1 }; }),
      mutate((d) => { d.steps.rookie!.goals.city = { kind: 'trick', id: 'bunny-hop', least: 2 }; }), // exceeds max
      mutate((d) => { d.steps.rookie!.goals.city = { kind: 'trick', id: 'moonwalk', least: 1 }; }),
      mutate((d) => { d.steps.rookie!.goals.city = { kind: 'combo', tricks: 1 }; }),
      mutate((d) => { d.steps.rookie!.goals.city = { kind: 'combo', tricks: 3, with: 'near-miss' }; }),
      mutate((d) => { d.steps.rookie!.goals.city = { kind: 'mystery' }; }),
    ];
    for (const bad of badCases) expect(() => parseTour(bad), JSON.stringify(bad)).toThrow();
  });
});

describe('tour goal matching and rules', () => {
  test('each goal kind is met and just missed cleanly', () => {
    // time: test-track rookie is under 53 s
    expect(tourWin([], 'test-track', 1, { lap: { time: 53, falls: 0, rep: 0 } })).toBeNull();
    expect(tourWin([], 'test-track', 1, { lap: { time: 52.99, falls: 2, rep: 0 } })?.ids).toEqual(['tour/rookie/test-track']);
    expect(tourWin([], 'test-track', 1, { lap: { time: 0, falls: 0, rep: 0 } })).toBeNull();

    // clean (untimed): dust-bowl rookie is clean lap
    expect(tourWin([], 'dust-bowl', 1, { lap: { time: 90, falls: 1, rep: 0 } })).toBeNull();
    expect(tourWin([], 'dust-bowl', 1, { lap: { time: 180, falls: 0, rep: 0 } })?.ids).toEqual(['tour/rookie/dust-bowl']);

    // clean (timed): city expert is clean lap under 70 s (assist <= 0.5)
    expect(tourWin([], 'city', 0.5, { lap: { time: 65, falls: 1, rep: 0 } })).toBeNull();
    expect(tourWin([], 'city', 0.5, { lap: { time: 70, falls: 0, rep: 0 } })).toBeNull();
    expect(tourWin([], 'city', 0.5, { lap: { time: 69.9, falls: 0, rep: 0 } })?.ids).toEqual(['tour/expert/city']);

    // rep: before the mode bonus!
    // iowa rookie = 450 rep (Training 1x -> 450 passes, 445 misses; Pro 1.5x -> 670 misses, 675 passes)
    expect(tourWin([], 'iowa', 1, { lap: { time: 120, falls: 0, rep: 445 } })).toBeNull();
    expect(tourWin([], 'iowa', 1, { lap: { time: 120, falls: 0, rep: 450 } })?.ids).toEqual(['tour/rookie/iowa']);
    expect(tourWin([], 'iowa', 0.25, { lap: { time: 120, falls: 0, rep: 670 } })).toBeNull();
    expect(tourWin([], 'iowa', 0.25, { lap: { time: 120, falls: 0, rep: 675 } })?.ids).toEqual(['tour/rookie/iowa']);

    // pine-ridge legend = 1500 rep (Pro 1.5x -> 2245 misses, 2250 passes)
    const pineOwned = ['tour/rider/pine-ridge', 'tour/expert/pine-ridge'];
    expect(tourWin(pineOwned, 'pine-ridge', 0.25, { lap: { time: 90, falls: 0, rep: 2245 } })).toBeNull();
    expect(tourWin(pineOwned, 'pine-ridge', 0.25, { lap: { time: 90, falls: 0, rep: 2250 } })?.ids).toEqual(['tour/legend/pine-ridge']);

    // trick: missouri rider = nac-nac 0.6 s
    expect(tourWin([], 'missouri', 1, { tricks: new Map([['nac-nac', 0.59]]) })).toBeNull();
    expect(tourWin([], 'missouri', 1, { tricks: new Map([['one-hander', 2]]) })).toBeNull();
    expect(tourWin([], 'missouri', 1, { tricks: new Map([['nac-nac', 0.6]]) })?.ids).toEqual(['tour/rider/missouri']);

    // combo with required trick: test-track rider = 2 tricks with one-hander
    expect(tourWin([], 'test-track', 1, { tricks: new Map([['one-hander', 0.5]]) })).toBeNull();
    expect(tourWin([], 'test-track', 1, { tricks: new Map([['wheelie', 2], ['air-time', 1]]) })).toBeNull();
    expect(tourWin([], 'test-track', 1, { tricks: new Map([['one-hander', 0.5], ['air-time', 1]]) })?.ids).toEqual(['tour/rider/test-track']);

    // combo without required trick: missouri legend = 4 tricks (Pro only)
    expect(tourWin([], 'missouri', 0.25, { tricks: new Map([['wheelie', 1], ['air-time', 1], ['drift', 1]]) })).toBeNull();
    expect(tourWin([], 'missouri', 0.25, { tricks: new Map([['wheelie', 1], ['air-time', 1], ['drift', 1], ['stoppie', 0]]) })).toBeNull();
    expect(tourWin([], 'missouri', 0.25, { tricks: new Map([['wheelie', 1], ['air-time', 1], ['drift', 1], ['stoppie', 1]]) })?.ids)
      .toEqual(['tour/legend/missouri']);
  });

  test('enforces assist rules: Rookie/Rider any, Expert <= 0.5, Legend <= 0.25', () => {
    // Expert on copper-pit: time under 118
    const skipRookie = ['tour/rookie/copper-pit'];
    expect(tourWin(skipRookie, 'copper-pit', 1, { lap: { time: 110, falls: 1, rep: 0 } })).toBeNull();
    expect(tourWin(skipRookie, 'copper-pit', 0.51, { lap: { time: 110, falls: 1, rep: 0 } })).toBeNull();
    expect(tourWin(skipRookie, 'copper-pit', 0.5, { lap: { time: 110, falls: 1, rep: 0 } })?.ids).toEqual(['tour/expert/copper-pit']);

    // Legend on copper-pit: frontflip 1
    expect(tourWin([], 'copper-pit', 0.5, { tricks: new Map([['frontflip', 1]]) })).toBeNull();
    expect(tourWin([], 'copper-pit', 0.26, { tricks: new Map([['frontflip', 1]]) })).toBeNull();
    expect(tourWin([], 'copper-pit', 0.25, { tricks: new Map([['frontflip', 1]]) })?.ids).toEqual(['tour/legend/copper-pit']);
    expect(tourWin([], 'copper-pit', 0, { tricks: new Map([['frontflip', 1]]) })?.ids).toEqual(['tour/legend/copper-pit']);

    // One fast clean lap in Pro can win both Rookie and Legend on test-track at once.
    const doubleWin = tourWin([], 'test-track', 0.25, { lap: { time: 35, falls: 0, rep: 0 } })!;
    expect(doubleWin.ids).toEqual(['tour/rookie/test-track', 'tour/legend/test-track']);
    expect(doubleWin.goals.map((g) => g.step)).toEqual(['rookie', 'legend']);
  });

  test('prizes unlock only in step order, catch up if missing, and nothing is earned twice', () => {
    const allMaps = MAPS.map((m) => m.id);
    const allOf = (step: StepId, except?: string) =>
      allMaps.filter((m) => m !== except).map((m) => tourId(step, m));

    // Complete every Rider goal before Rookie is finished: no prize yet!
    const riderButOne = allOf('rider', 'missouri');
    const riderLast = tourWin(riderButOne, 'missouri', 1, passFeat(goalOf('rider', 'missouri'), 1))!;
    expect(riderLast.ids).toEqual(['tour/rider/missouri']);
    expect(riderLast.steps).toEqual([]);
    expect(riderLast.looks).toEqual([]);

    // Now finish Rookie: BOTH Rookie and Rider prizes unlock together!
    const ownedWithRider = [...riderButOne, ...riderLast.ids, ...allOf('rookie', 'snowline')];
    const rookieLast = tourWin(ownedWithRider, 'snowline', 1, passFeat(goalOf('rookie', 'snowline'), 1))!;
    expect(rookieLast.steps).toEqual(['rookie', 'rider']);
    expect(rookieLast.looks).toEqual([stepOf('rookie').prize, stepOf('rider').prize]);
    expect(rookieLast.ids).toEqual(['tour/rookie/snowline', stepOf('rookie').prize, stepOf('rider').prize]);

    // Repeating that same snowline goal earns nothing.
    const afterBoth = [...ownedWithRider, ...rookieLast.ids];
    expect(tourWin(afterBoth, 'snowline', 1, passFeat(goalOf('rookie', 'snowline'), 1))).toBeNull();
    expect(tourDone(afterBoth, 'rookie', 'snowline')).toBe(true);

    // If a step was already complete without its prize (data change), the next win brings it.
    const missingPrizeOwned = [...allOf('rookie')]; // no plate-compass!
    const nextWin = tourWin(missingPrizeOwned, 'missouri', 1, passFeat(goalOf('rider', 'missouri'), 1))!;
    expect(nextWin.steps).toEqual(['rookie']);
    expect(nextWin.looks).toEqual([stepOf('rookie').prize]);
    expect(nextWin.ids).toEqual(['tour/rider/missouri', stepOf('rookie').prize]);

    // Finishing the very last goal of all 4 steps unlocks Legend's prize and Prism together.
    const almostAll = [
      ...allOf('rookie'), stepOf('rookie').prize,
      ...allOf('rider'), stepOf('rider').prize,
      ...allOf('expert'), stepOf('expert').prize,
      ...allOf('legend', 'fun-fair'),
    ];
    const finale = tourWin(almostAll, 'fun-fair', 0.25, passFeat(goalOf('legend', 'fun-fair'), 0.25))!;
    expect(finale.steps).toEqual(['legend']);
    expect(finale.looks).toEqual([stepOf('legend').prize, TOUR_PRIZE]);
    expect(finale.ids).toEqual(['tour/legend/fun-fair', stepOf('legend').prize, TOUR_PRIZE]);

    // After all 56 goals and all prizes are owned, repeating anything yields null.
    const everything = [...almostAll, ...finale.ids];
    expect(tourWin(everything, 'fun-fair', 0.25, passFeat(goalOf('legend', 'fun-fair'), 0.25))).toBeNull();
  });

  test('tour progress survives career save/load and merges cleanly', () => {
    const base = newCareer(42);
    const a: Career = { ...base, owned: [...base.owned, 'tour/rookie/snowline'] };
    const b: Career = { ...base, owned: [...base.owned, 'tour/rider/missouri', 'plate-compass'] };
    const merged = joinCareers(a, b);
    expect(tourDone(merged.owned, 'rookie', 'snowline')).toBe(true);
    expect(tourDone(merged.owned, 'rider', 'missouri')).toBe(true);
    expect(merged.owned).toContain('plate-compass');

    const back = readCareer(writeCareer(merged));
    expect(back.status).toBe('ok');
    if (back.status === 'ok') {
      expect(tourDone(back.career.owned, 'rookie', 'snowline')).toBe(true);
      expect(tourDone(back.career.owned, 'rider', 'missouri')).toBe(true);
      expect(back.career.owned).toContain('plate-compass');
    }
  });
});

describe('tour prizes and looks', () => {
  test('every prize is reserved from level-ups, has unique code, colors, howToGet, and survives lookText -> readLook', () => {
    const prizes = [...TOUR.map((s) => s.prize), TOUR_PRIZE];
    expect(new Set(prizes).size).toBe(5);
    expect(new Set(codesOf()).size).toBe(codesOf().length);

    for (const id of prizes) {
      expect(TOUR_LOOKS).toContain(id);
      expect(MASTERY_LOOKS).toContain(id);
      expect(colorsOf(id).length, id).toBeGreaterThan(0);

      const item = ITEM_BY_ID.get(id)!;
      expect(item.type).toBe('cosmetic');
      expect(howToGet(item)).toContain('Grand Tour');

      const slot = lookSlot(id);
      const base = newCareer(1);
      const c: Career = {
        ...base,
        owned: [...base.owned, id],
        garage: { ...base.garage, looks: { [slot]: id }, number: 42 },
      };
      const text = lookText(c);
      expect(text.length, id).toBeGreaterThan(0);
      expect(text.length, id).toBeLessThanOrEqual(80);
      expect(readLook(text), id).toEqual(lookOf(c));
    }

    // Verify Prism changes paint, trim, jersey, wheels, chain shimmer, plasma effect, and chrome helmet all at once.
    const base = newCareer(1);
    const prism: Career = {
      ...base,
      owned: [...base.owned, TOUR_PRIZE],
      garage: { ...base.garage, looks: { paint: TOUR_PRIZE } },
    };
    const livery = lookOf(prism);
    expect(livery.plastic).toBeDefined();
    expect(livery.trim).toBeDefined();
    expect(livery.jersey).toBeDefined();
    expect(livery.style).toMatchObject({
      oil: true,
      effect: 'plasma',
      helmetFinish: 'chrome',
    });
    expect(livery.style?.rim).toBeDefined();
    expect(readLook(lookText(prism))).toEqual(livery);

    // Exact howToGet wording check.
    expect(howToGet(ITEM_BY_ID.get(stepOf('rookie').prize)!)).toBe('Finish the Rookie step of the Grand Tour');
    expect(howToGet(ITEM_BY_ID.get(TOUR_PRIZE)!)).toBe('Finish all four steps of the Grand Tour');

    // Levels never grant any tour prize.
    let p = awardRep(newProfile(9), repForLevel(MAX_LEVEL));
    for (let r = nextReward(p); r; r = nextReward(p)) {
      p = claimReward(p);
    }
    for (const id of prizes) expect(p.owned).not.toContain(id);
  });

  test('goalText and tourWonText read clearly', () => {
    expect(goalText({ kind: 'time', under: 90 })).toBe('Finish under 1:30');
    expect(goalText({ kind: 'clean' })).toBe('A lap without a fall');
    expect(goalText({ kind: 'clean', under: 36 })).toBe('A lap without a fall, under 0:36');
    expect(goalText({ kind: 'rep', least: 1500 })).toBe('Earn 1,500 rep in one lap');
    expect(goalText({ kind: 'trick', id: 'nac-nac', least: 0.6 })).toBe('Nac-nac for 0.6 seconds');
    expect(goalText({ kind: 'combo', tricks: 4 })).toBe('4 different tricks in one combo');
    expect(goalText({ kind: 'combo', tricks: 4, with: 'tail-whip' })).toBe('4 different tricks in one combo, with a tail whip');

    const ownedSix = MAPS.filter((m) => m.id !== 'snowline').slice(0, 6).map((m) => tourId('rookie', m.id));
    const win7 = tourWin(ownedSix, 'snowline', 1, passFeat(goalOf('rookie', 'snowline'), 1))!;
    expect(tourWonText(win7)).toBe('Grand Tour · Rookie: Snowline done (7 of 14)');

    const almostRookie = MAPS.filter((m) => m.id !== 'snowline').map((m) => tourId('rookie', m.id));
    const win13 = tourWin(almostRookie, 'snowline', 1, passFeat(goalOf('rookie', 'snowline'), 1))!;
    expect(tourWonText(win13)).toBe(
      'Grand Tour · Rookie: Snowline done (14 of 14)\nNew look: Compass plate. Find it in Customize.',
    );
  });
});

// ---- Minimal DOM harness for testing tourPage without external packages ----

class FakeClassList {
  private set = new Set<string>();
  constructor(private onMutate: () => void) {}
  setFromString(s: string): void {
    this.set = new Set(s.split(/\s+/).filter(Boolean));
  }
  contains(name: string): boolean {
    return this.set.has(name);
  }
  toggle(name: string, force?: boolean): boolean {
    const next = force === undefined ? !this.set.has(name) : force;
    if (next) this.set.add(name);
    else this.set.delete(name);
    this.onMutate();
    return next;
  }
  toString(): string {
    return [...this.set].join(' ');
  }
}

class FakeElement {
  readonly tagName: string;
  readonly children: (FakeElement | string)[] = [];
  readonly attrs = new Map<string, string>();
  readonly listeners = new Map<string, ((e: Event) => void)[]>();
  readonly classList: FakeClassList;
  readonly style: Record<string, string>;
  private _text = '';
  private _hidden = false;

  constructor(tag: string, private doc: FakeDocument) {
    this.tagName = tag.toUpperCase();
    this.classList = new FakeClassList(() => this.doc.mutations++);
    const rawStyle: Record<string, string> = {};
    this.style = new Proxy(rawStyle, {
      set: (target, prop: string, val: string) => {
        target[prop] = val;
        this.doc.mutations++;
        return true;
      },
    });
  }

  get hidden(): boolean {
    return this._hidden;
  }
  set hidden(v: boolean) {
    this._hidden = v;
    this.doc.mutations++;
  }

  get textContent(): string {
    if (this.children.length === 0) return this._text;
    return this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('');
  }
  set textContent(v: string) {
    this.children.length = 0;
    this._text = v;
    this.doc.mutations++;
  }

  append(...nodes: (FakeElement | string)[]): void {
    this.children.push(...nodes);
    this.doc.mutations++;
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
    if (name === 'class') this.classList.setFromString(value);
    this.doc.mutations++;
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }

  addEventListener(name: string, fn: (e: Event) => void): void {
    const list = this.listeners.get(name) ?? [];
    list.push(fn);
    this.listeners.set(name, list);
  }

  click(): void {
    for (const fn of this.listeners.get('click') ?? []) fn({ currentTarget: this } as unknown as Event);
  }

  focus(): void {
    this.doc.activeElement = this;
  }

  findAll(pred: (el: FakeElement) => boolean, out: FakeElement[] = []): FakeElement[] {
    if (pred(this)) out.push(this);
    for (const c of this.children) if (c instanceof FakeElement) c.findAll(pred, out);
    return out;
  }

  byTest(id: string): FakeElement {
    const found = this.findAll((n) => n.getAttribute('data-test') === id)[0];
    if (!found) throw new Error(`missing [data-test="${id}"]`);
    return found;
  }
}

class FakeDocument {
  mutations = 0;
  activeElement: FakeElement | null = null;
  createElement(tag: string): FakeElement {
    return new FakeElement(tag, this);
  }
}

describe('tour page UI', () => {
  const realDoc = globalThis.document;
  afterEach(() => {
    if (realDoc === undefined) delete (globalThis as { document?: Document }).document;
    else globalThis.document = realDoc;
  });

  function mount() {
    const doc = new FakeDocument();
    globalThis.document = doc as unknown as Document;
    const rode: string[] = [];
    const page = tourPage({ ride: (map) => rode.push(map) });
    const root = page.node as unknown as FakeElement;
    return { doc, page, root, rode };
  }

  test('renders initial, partial, and complete states with real buttons, help rules, and prize swatches', () => {
    const { root, page } = mount();
    page.update([]);

    expect(root.textContent).toContain('All 4 steps');
    expect(root.byTest('tour-count').textContent).toBe('0 of 56 done');
    expect(root.byTest('tour-rookie').tagName).toBe('BUTTON');
    expect(root.byTest('tour-rookie').getAttribute('aria-pressed')).toBe('true');
    expect(root.byTest('tour-rookie').textContent).toContain('0/14');
    expect(root.byTest('tour-rookie').textContent).toContain('Compass plate');
    expect(root.byTest('tour-step-info').textContent).toContain('Any mode');

    // Every step tab has a color swatch and every map has a ride button.
    for (const s of STEPS) {
      const tab = root.byTest(`tour-${s}`);
      expect(tab.tagName).toBe('BUTTON');
      const swatches = tab.findAll((n) => n.classList.contains('tour-swatch'));
      expect(swatches).toHaveLength(1);
      expect(swatches[0]!.style.background).toContain('linear-gradient');
    }
    for (const m of MAPS) {
      const row = root.byTest(`tour-ride-${m.id}`);
      expect(row.tagName).toBe('BUTTON');
      expect(row.textContent).toContain(m.name);
      expect(row.textContent).toContain(goalText(goalOf('rookie', m.id)));
    }

    // Starting with Rookie complete picks Rider automatically and ticks Rookie.
    const partial = mount();
    const rookieDone = MAPS.map((m) => tourId('rookie', m.id));
    partial.page.update([...rookieDone, tourId('rider', 'missouri')]);
    expect(partial.root.byTest('tour-count').textContent).toBe('15 of 56 done');
    expect(partial.root.byTest('tour-rookie').textContent).toContain('✓');
    expect(partial.root.byTest('tour-rookie').textContent).toContain('14/14');
    expect(partial.root.byTest('tour-rider').getAttribute('aria-pressed')).toBe('true');
    expect(partial.root.byTest('tour-rider').textContent).toContain('1/14');
    expect(partial.root.byTest('tour-ride-missouri').classList.contains('tour-done')).toBe(true);

    // Clicking Expert and Legend tabs shows their help rules and goals.
    partial.root.byTest('tour-expert').click();
    expect(partial.root.byTest('tour-expert').getAttribute('aria-pressed')).toBe('true');
    expect(partial.root.byTest('tour-step-info').textContent).toContain('Weekend or Pro');
    expect(partial.root.byTest('tour-ride-missouri').textContent).toContain(goalText(goalOf('expert', 'missouri')));

    partial.root.byTest('tour-legend').click();
    expect(partial.root.byTest('tour-step-info').textContent).toContain('Pro only');
    expect(partial.root.byTest('tour-ride-iowa').textContent).toContain('tail whip');

    // All 56 complete shows full progress and ticks on all 4 tabs and the grand prize.
    const full = mount();
    const allIds = STEPS.flatMap((s) => MAPS.map((m) => tourId(s, m.id)));
    full.page.update(allIds);
    expect(full.root.byTest('tour-count').textContent).toBe('56 of 56 done');
    expect(full.root.byTest('tour-grand').classList.contains('tour-grand-done')).toBe(true);
    for (const s of STEPS) expect(full.root.byTest(`tour-${s}`).textContent).toContain('✓');
  });

  test('calls ride(map), writes to the DOM only on change, and keeps focus across updates', () => {
    const { doc, page, root, rode } = mount();
    page.update(['tour/rookie/snowline'], { map: 'snowline' });
    expect(root.byTest('tour-ride-snowline').classList.contains('tour-picked')).toBe(true);

    // Clicking map rows tells ride(map).
    root.byTest('tour-ride-missouri').click();
    root.byTest('tour-ride-snowline').click();
    expect(rode).toEqual(['missouri', 'snowline']);

    // Focus a row button and call update with no tour change (including unrelated owned items): zero DOM writes, focus kept.
    const row = root.byTest('tour-ride-missouri');
    row.focus();
    const before = doc.mutations;
    page.update(['tour/rookie/snowline'], { map: 'snowline' });
    page.update(['tour/rookie/snowline', 'bike-gas-250', 'livery-red'], { map: 'snowline' });
    expect(doc.mutations).toBe(before);
    expect(doc.activeElement).toBe(row);

    // When a real change happens, DOM updates in place and focus STILL stays on the exact button.
    page.update(['tour/rookie/snowline', 'tour/rookie/missouri'], { map: 'missouri' });
    expect(doc.mutations).toBeGreaterThan(before);
    expect(doc.activeElement).toBe(row);
    expect(row.classList.contains('tour-done')).toBe(true);

    // Focus a step tab button, update owned: focus stays on that tab button.
    const tab = root.byTest('tour-expert');
    tab.focus();
    tab.click();
    page.update(['tour/rookie/snowline', 'tour/rookie/missouri', 'tour/expert/city']);
    expect(doc.activeElement).toBe(tab);
    expect(root.byTest('tour-expert').textContent).toContain('1/14');
  });
});

test('prizes missing after two careers were joined are found again', () => {
  const rookie = MAPS.map((m) => tourId('rookie', m.id));
  expect(tourPrizes(rookie)).toEqual([TOUR.find((s) => s.id === 'rookie')!.prize]);
  expect(tourPrizes([...rookie, ...tourPrizes(rookie)])).toEqual([]);
  expect(tourPrizes(rookie.slice(1))).toEqual([]);
});
