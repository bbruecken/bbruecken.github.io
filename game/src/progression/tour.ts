/**
 * The Grand Tour: four harder-and-harder steps over all maps, on any bike.
 * Goals may be done in any order across steps, while each step's prize waits
 * until that step and every step before it are complete.
 */
import raw from '../../data/tour.json';
import { TRICKS, type TrickId } from '../tricks/catalog.ts';
import { modePays } from '../tricks/scorer.ts';
import { ITEM_BY_ID } from './catalog.ts';

export const STEPS = ['rookie', 'rider', 'expert', 'legend'] as const;
export type StepId = (typeof STEPS)[number];

export type Goal =
  | { kind: 'time'; under: number }
  | { kind: 'clean'; under?: number }
  | { kind: 'rep'; least: number }
  | { kind: 'trick'; id: TrickId; least: number }
  | { kind: 'combo'; tricks: number; with?: TrickId };

/**
 * What just happened. A lap also says what it brought: `rep` is the lap's banked rep
 * as paid by the scorer, so `tourWin` divides out `modePays(assist)` for rep goals.
 */
export type TourFeat =
  | { lap: { time: number; falls: number; rep: number } }
  | { tricks: ReadonlyMap<TrickId, number> };

export interface TourGoalWin {
  step: StepId;
  map: string;
  text: string;
  /** How many goals in this step are done now, including this win. */
  done?: number;
  total?: number;
}

export interface TourWin {
  ids: string[];
  goals: TourGoalWin[];
  steps: StepId[];
  looks: string[];
}

export interface TourStep {
  readonly id: StepId;
  readonly name: string;
  readonly goals: ReadonlyMap<string, Goal>;
  readonly prize: string;
}

/** Tricks in `tricks.json` that the ride cannot produce yet: never allowed in tour goals. */
const UNSUPPORTED_TRICKS: ReadonlySet<string> = new Set(['near-miss']);

/** Maximum assist allowed for each step: Weekend or less for Expert, Pro only for Legend. */
export const STEP_MAX_ASSIST: Readonly<Record<StepId, number>> = {
  rookie: Infinity,
  rider: Infinity,
  expert: 0.5,
  legend: 0.25,
};

/** Prefix in `career.owned` so older versions keep tour progress untouched. */
export const TOUR_PREFIX = 'tour/';
export const tourId = (step: StepId, map: string): string => `${TOUR_PREFIX}${step}/${map}`;
export const tourDone = (owned: readonly string[], step: StepId, map: string): boolean =>
  owned.includes(tourId(step, map));

export const stepAllowed = (step: StepId, assist: number): boolean =>
  Number.isFinite(assist) && assist <= STEP_MAX_ASSIST[step];

const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

function parseTrickId(rawId: unknown, where: string): TrickId {
  if (typeof rawId !== 'string' || !Object.hasOwn(TRICKS, rawId)) {
    throw new Error(`tour ${where}: unknown trick "${String(rawId)}"`);
  }
  if (UNSUPPORTED_TRICKS.has(rawId)) {
    throw new Error(`tour ${where}: unsupported trick "${rawId}"`);
  }
  return rawId as TrickId;
}

function parseGoal(rawGoal: unknown, where: string): Goal {
  if (!isObject(rawGoal)) throw new Error(`tour ${where}: expected a goal object`);
  const { kind } = rawGoal;
  if (kind === 'time') {
    const { under } = rawGoal;
    if (typeof under !== 'number' || !Number.isFinite(under) || under <= 0 || under >= 600) {
      throw new Error(`tour ${where}: bad time limit`);
    }
    return { kind, under };
  }
  if (kind === 'clean') {
    const { under } = rawGoal;
    if (under !== undefined && (typeof under !== 'number' || !Number.isFinite(under) || under <= 0 || under >= 600)) {
      throw new Error(`tour ${where}: bad clean time limit`);
    }
    return under === undefined ? { kind } : { kind, under };
  }
  if (kind === 'rep') {
    const { least } = rawGoal;
    if (typeof least !== 'number' || !Number.isFinite(least) || least <= 0) {
      throw new Error(`tour ${where}: bad rep amount`);
    }
    return { kind, least };
  }
  if (kind === 'trick') {
    const id = parseTrickId(rawGoal.id, where);
    const { least } = rawGoal;
    if (typeof least !== 'number' || !Number.isFinite(least) || least <= 0 || least > TRICKS[id].max) {
      throw new Error(`tour ${where}: bad amount for "${id}"`);
    }
    return { kind, id, least };
  }
  if (kind === 'combo') {
    const { tricks } = rawGoal;
    if (!Number.isInteger(tricks) || (tricks as number) < 2) {
      throw new Error(`tour ${where}: combo needs at least 2 tricks`);
    }
    if (rawGoal.with !== undefined) {
      const withId = parseTrickId(rawGoal.with, where);
      return { kind, tricks: tricks as number, with: withId };
    }
    return { kind, tricks: tricks as number };
  }
  throw new Error(`tour ${where}: unknown goal kind "${String(kind)}"`);
}

function checkPrize(id: unknown, taken: Set<string>, where: string): string {
  if (typeof id !== 'string' || !id) throw new Error(`tour ${where}: missing prize`);
  const item = ITEM_BY_ID.get(id);
  if (!item || item.type !== 'cosmetic') throw new Error(`tour ${where}: unknown look "${id}"`);
  if (taken.has(id)) throw new Error(`tour ${where}: duplicate prize "${id}"`);
  taken.add(id);
  return id;
}

/** Checks tour data once at start-up so missing or damaged entries fail loudly. Maps this build lacks are fine. */
export function parseTour(data: unknown): { steps: TourStep[]; prize: string } {
  if (!isObject(data) || !isObject(data.steps)) throw new Error('tour: expected steps and prize');
  const taken = new Set<string>();
  const prize = checkPrize(data.prize, taken, 'prize');
  const extraSteps = Object.keys(data.steps).filter((k) => !(STEPS as readonly string[]).includes(k));
  if (extraSteps.length > 0) throw new Error(`tour: unknown step "${extraSteps[0]}"`);

  const steps: TourStep[] = [];
  let expectedMaps: string[] | null = null;
  for (const id of STEPS) {
    const entry = data.steps[id];
    if (!isObject(entry)) throw new Error(`tour step "${id}": missing`);
    if (typeof entry.name !== 'string' || !entry.name.trim()) throw new Error(`tour step "${id}": missing name`);
    const stepPrize = checkPrize(entry.prize, taken, `step "${id}"`);
    if (!isObject(entry.goals)) throw new Error(`tour step "${id}": missing goals`);
    const entries = Object.entries(entry.goals);
    if (entries.length === 0) throw new Error(`tour step "${id}": needs at least one goal`);
    const goals = new Map<string, Goal>();
    for (const [map, g] of entries) {
      if (!map) throw new Error(`tour step "${id}": empty map id`);
      goals.set(map, parseGoal(g, `${id}/${map}`));
    }
    const keys = [...goals.keys()].sort();
    if (!expectedMaps) expectedMaps = keys;
    else if (keys.length !== expectedMaps.length || keys.some((k, i) => k !== expectedMaps![i])) {
      throw new Error(`tour step "${id}": maps do not match other steps`);
    }
    steps.push({ id, name: entry.name, goals, prize: stepPrize });
  }
  return { steps, prize };
}

const parsed = parseTour(raw);
export const TOUR: readonly TourStep[] = parsed.steps;
export const TOUR_PRIZE: string = parsed.prize;

const clock = (s: number): string => {
  const whole = Math.round(s);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

const formatCount = (n: number): string => n.toLocaleString('en-US');

function withPhrase(id: TrickId): string {
  if (id === 'air-time') return 'air time';
  if (id === 'volcano') return 'a volcano jump';
  return `a ${TRICKS[id].name.toLowerCase()}`;
}

/** Plain description of a goal, for example "Finish under 1:30" or "A lap without a fall". */
export function goalText(goal: Goal): string {
  if (goal.kind === 'time') return `Finish under ${clock(goal.under)}`;
  if (goal.kind === 'clean') {
    return goal.under === undefined ? 'A lap without a fall' : `A lap without a fall, under ${clock(goal.under)}`;
  }
  if (goal.kind === 'rep') return `Earn ${formatCount(goal.least)} rep in one lap`;
  if (goal.kind === 'combo') {
    const base = `${goal.tricks} different tricks in one combo`;
    return goal.with ? `${base}, with ${withPhrase(goal.with)}` : base;
  }
  const { id, least } = goal;
  const { name, per } = TRICKS[id];
  if (id === 'air-time') return `Stay in the air for ${least} second${least === 1 ? '' : 's'}`;
  if (id === 'volcano') return 'Jump over the volcano';
  if (id === 'whip') return `Land a ${Math.round(least * 45)}° whip`;
  if (per === 'second') return `${name} for ${least} second${least === 1 ? '' : 's'}`;
  if (per === 'rotation' && least > 1) return `Land ${least} ${name.toLowerCase()}s in one jump`;
  return `Land a ${name.toLowerCase()}`;
}

function goalMet(goal: Goal, assist: number, feat: TourFeat): boolean {
  if ('lap' in feat) {
    const { time, falls, rep } = feat.lap;
    if (!Number.isFinite(time) || time <= 0) return false;
    if (goal.kind === 'time') return time < goal.under;
    if (goal.kind === 'clean') return falls === 0 && (goal.under === undefined || time < goal.under);
    if (goal.kind === 'rep') {
      if (!Number.isFinite(rep)) return false;
      const pays = modePays(assist);
      return rep / pays >= goal.least - 1e-6;
    }
    return false;
  }
  if (goal.kind === 'trick') return (feat.tricks.get(goal.id) ?? 0) >= goal.least - 1e-6;
  if (goal.kind === 'combo') {
    let count = 0;
    for (const amount of feat.tricks.values()) if (amount > 0) count++;
    if (count < goal.tricks) return false;
    return goal.with === undefined || (feat.tricks.get(goal.with) ?? 0) > 0;
  }
  return false;
}

/** Prizes of finished steps that are not there yet, as when half was done on one computer and half on another. */
export function tourPrizes(owned: readonly string[]): string[] {
  const looks: string[] = [];
  for (const step of TOUR) {
    if (![...step.goals.keys()].every((m) => tourDone(owned, step.id, m))) return looks;
    if (!owned.includes(step.prize) && ITEM_BY_ID.has(step.prize)) looks.push(step.prize);
  }
  if (!owned.includes(TOUR_PRIZE) && ITEM_BY_ID.has(TOUR_PRIZE)) looks.push(TOUR_PRIZE);
  return looks;
}

/**
 * Checks what a feat wins on `map` at `assist` that was not done before, or null.
 * Prizes unlock in step order, and any already-complete step missing its prize catches up here.
 */
export function tourWin(owned: readonly string[], map: string, assist: number, feat: TourFeat): TourWin | null {
  const goalIds: string[] = [];
  const goals: TourGoalWin[] = [];
  for (const step of TOUR) {
    if (!stepAllowed(step.id, assist)) continue;
    const goal = step.goals.get(map);
    if (!goal || tourDone(owned, step.id, map)) continue;
    if (goalMet(goal, assist, feat)) {
      goalIds.push(tourId(step.id, map));
      goals.push({ step: step.id, map, text: goalText(goal) });
    }
  }
  if (goalIds.length === 0) return null;

  const now = [...owned, ...goalIds];
  for (const g of goals) {
    const step = TOUR.find((s) => s.id === g.step)!;
    g.done = [...step.goals.keys()].filter((m) => tourDone(now, step.id, m)).length;
    g.total = step.goals.size;
  }

  const looks = tourPrizes(now), steps = TOUR.filter((s) => looks.includes(s.prize)).map((s) => s.id);
  return { ids: [...goalIds, ...looks], goals, steps, looks };
}
