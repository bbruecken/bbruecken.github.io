/** The upgrade paths of every bike, and its settings. */
import raw from '../../data/upgrades.json';
import type { Powertrain } from '../contracts/items.ts';
import { STATS, type Choice, type Effects, type Fitted, type Path, type Setting, type Stat, type Upgrade } from '../contracts/upgrades.ts';
import { ITEMS } from './catalog.ts';

interface RawPath { id: string; name: string; blurb: string; powertrain?: string; stages: string[] }
interface Raw { paths: RawPath[]; bikes: Record<string, Record<string, Record<string, number>>>; settings: Setting[] }

/** How much of the whole path the stages bring: the first the most, so that a new bike soon catches up. Each goes the same way on, so none is worse than the one before. */
const SHARES: Readonly<Record<number, readonly number[]>> = { 3: [0.4, 0.72, 1], 4: [0.34, 0.6, 0.82, 1] };
const BASE_NAMES = new Set(['Standard', 'All-round']);
const POWERTRAINS = new Set<string>(['gas', 'electric']);
const partWay = (full: Effects, share: number): Effects =>
  Object.fromEntries(Object.entries(full).map(([stat, v]) => [stat, Number((1 + (v - 1) * share).toFixed(4))]));

function checkSettings(paths: readonly RawPath[], settings: readonly Setting[]): void {
  const pathStages = new Map(paths.map((p) => [p.id, p.stages.length]));
  const seen = new Set<string>();
  for (const s of settings) {
    const fail = (why: string): never => { throw new Error(`setting "${s.id}": ${why}`); };
    if (!s.id) fail('missing id');
    if (pathStages.has(s.id)) fail('id matches a path');
    if (seen.has(s.id)) fail('duplicate id');
    seen.add(s.id);
    const stages = s.path !== undefined ? pathStages.get(s.path) : undefined;
    if (s.path !== undefined && stages === undefined) fail(`unknown path "${s.path}"`);
    if (!Array.isArray(s.options) || s.options.length < 2) fail('needs options');
    const [first, ...rest] = s.options;
    if (!first?.id) return fail('missing first option');
    if (first.stage !== undefined || first.powertrain !== undefined) fail('first option must be free for every bike');
    if (Object.keys(first.effects).length !== 0) fail('first option must have no effects');
    if (!BASE_NAMES.has(first.name)) fail('first option must be named Standard or All-round');
    const ids = new Set([first.id]);
    const maxStage = stages !== undefined ? Math.min(3, stages) : 0;
    for (const o of rest) {
      if (!o.id || ids.has(o.id)) fail(`duplicate or missing option "${o.id}"`);
      ids.add(o.id);
      if (o.stage !== undefined && (!Number.isInteger(o.stage) || o.stage < 1 || o.stage > maxStage)) fail(`option "${o.id}" bad stage`);
      if (o.powertrain !== undefined && !POWERTRAINS.has(o.powertrain)) fail(`option "${o.id}" unknown powertrain`);
      const entries = Object.entries(o.effects);
      if (entries.length === 0) fail(`option "${o.id}" has no effects`);
      let trades = false;
      for (const [stat, v] of entries) {
        if (!Object.hasOwn(STATS, stat)) fail(`option "${o.id}" unknown stat ${stat}`);
        if (typeof v !== 'number' || !Number.isFinite(v) || !(v >= 0.5 && v <= 2) || v === 1) fail(`option "${o.id}" ${stat} outside 0.5 to 2`);
        const good = STATS[stat as Stat];
        if (good === null || (good === 'higher' ? v < 1 : v > 1)) trades = true;
      }
      if (!trades) fail(`option "${o.id}" must have a cost`);
    }
  }
}

/** Checks the data once at start-up, so a bad entry fails loudly. */
export function parsePaths({ paths, bikes, settings = [] }: Pick<Raw, 'paths' | 'bikes'> & { settings?: readonly Setting[] }): Map<string, Path[]> {
  const out = new Map<string, Path[]>();
  for (const bike of ITEMS) {
    if (bike.type !== 'bike') continue;
    const sizes = bikes[bike.id];
    if (!sizes) throw new Error(`upgrades: none for "${bike.id}"`);
    const fits = paths.filter((p) => !p.powertrain || p.powertrain === bike.powertrain);
    for (const id of Object.keys(sizes)) if (!fits.some((p) => p.id === id)) throw new Error(`upgrades: "${id}" does not fit "${bike.id}"`);
    out.set(bike.id, fits.map(({ id, name, blurb, powertrain, stages }) => {
      const full = Object.entries(sizes[id] ?? {});
      const fail = (why: string): never => { throw new Error(`upgrade "${bike.id}/${id}": ${why}`); };
      if (full.length === 0) fail('no effects');
      const shares = SHARES[stages.length] ?? fail('needs 3 or 4 stages');
      for (const [stat, v] of full) {
        if (!Object.hasOwn(STATS, stat)) fail(`unknown stat ${stat}`);
        const good = STATS[stat as Stat];
        if (typeof v !== 'number' || !(v >= 0.5 && v <= 1.6)) fail(`${stat} outside 0.5 to 1.6`);
        if (good === null || (good === 'higher' ? v <= 1 : v >= 1)) fail(`${stat} must get better`);
      }
      return {
        id, name, blurb, ...(powertrain ? { powertrain: powertrain as Powertrain } : {}),
        stages: stages.map((stage, i): Upgrade => ({
          id: `${bike.id}/${id}/${i + 1}`, type: 'upgrade', bike: bike.id, path: id, stage: i + 1, name: stage,
          effects: partWay(Object.fromEntries(full), shares[i]!),
        })),
      };
    }));
  }
  checkSettings(paths, settings);
  return out;
}

export const PATHS: ReadonlyMap<string, readonly Path[]> = parsePaths(raw as unknown as Raw);
export const SETTINGS: readonly Setting[] = (raw as unknown as Raw).settings;
const SETTINGS_OF: ReadonlyMap<string, readonly Setting[]> = new Map([...PATHS].map(([bike, paths]) => {
  const powertrain = ITEMS.find((i) => i.id === bike && i.type === 'bike') as { powertrain?: Powertrain } | undefined;
  return [bike, SETTINGS.filter((s) => !s.path || paths.some((p) => p.id === s.path))
    .map((s) => ({ ...s, options: s.options.filter((o) => !o.powertrain || o.powertrain === powertrain?.powertrain) }))];
}));
/** The settings a bike has, each with the options that fit it, open or not. */
export const settingsOf = (bike: string): readonly Setting[] => SETTINGS_OF.get(bike) ?? [];
export const UPGRADES: ReadonlyMap<string, Upgrade> = new Map(
  [...PATHS.values()].flatMap((paths) => paths.flatMap((p) => p.stages.map((u) => [u.id, u]))));

/** Begins the id under which a challenge done is kept with what is owned: `won/bike/path/map/challenge`. See `challenges.ts`. */
export const WON = 'won/';

/**
 * How many stages of a path are owned: those picked at a level, before tracks gave them, and one for each
 * challenge done. Counted anew each time, so copies of a career that did different challenges add up.
 */
export const stageOwned = (owned: readonly string[], bike: string, path: string): number => {
  const picked = `${bike}/${path}/`, won = `${WON}${picked}`;
  const all = PATHS.get(bike)?.find((p) => p.id === path)?.stages.length ?? 0;
  return Math.min(all, owned.filter((id) => id.startsWith(won) || (id.startsWith(picked) && UPGRADES.has(id))).length);
};

/** What a stage changes against the one before it, in percent, the largest first. + = more. */
export function gains({ bike, path, stage, effects }: Upgrade): { stat: Stat; percent: number }[] {
  const before = PATHS.get(bike)?.find((p) => p.id === path)?.stages[stage - 2]?.effects ?? {};
  return (Object.entries(effects) as [Stat, number][])
    .map(([stat, v]) => ({ stat, percent: Math.round((v / (before[stat] ?? 1) - 1) * 100) }))
    .sort((a, b) => Math.abs(b.percent) - Math.abs(a.percent));
}

/** Whether an option of a setting may be fitted, with what is owned. */
export const optionOpen = (owned: readonly string[], bike: string, setting: Setting, option: Choice): boolean =>
  !setting.path || !option.stage || stageOwned(owned, bike, setting.path) >= option.stage;

/** The next stage of every path of a bike that is not complete. */
export function nextStages(owned: readonly string[], bike: string): Upgrade[] {
  const paths = PATHS.get(bike);
  if (!paths) return [];
  // Most of what is owned is for other bikes: looked through once, not for every path.
  const its = `${bike}/`, mine = owned.filter((id) => id.includes(its));
  return paths.flatMap((p) => p.stages[stageOwned(mine, bike, p.id)] ?? []);
}

/** What of `wanted` makes sense on a bike, always in the same order, with nothing that is as it comes. */
export function fittedOn(bike: string, wanted: Readonly<Record<string, unknown>>): Fitted {
  const out: Record<string, number | string> = {};
  for (const { id, stages } of PATHS.get(bike) ?? []) {
    const stage = wanted[id];
    if (Number.isInteger(stage) && (stage as number) > 0) out[id] = Math.min(stage as number, stages.length);
  }
  for (const { id, options } of settingsOf(bike))
    if (options.slice(1).some((o) => o.id === wanted[id])) out[id] = wanted[id] as string;
  return out;
}

/** Everything fitted on a bike as changes to it. */
export function effectsOf(bike: string, fitted: Fitted): Effects[] {
  const now = fittedOn(bike, fitted);
  return [
    ...(PATHS.get(bike) ?? []).flatMap((p) => p.stages[(now[p.id] as number | undefined ?? 0) - 1]?.effects ?? []),
    ...settingsOf(bike).flatMap((s) => s.options.find((o) => o.id === now[s.id])?.effects ?? []),
  ];
}

/** Every path of a bike at its last stage. */
export const complete = (bike: string): Fitted =>
  Object.fromEntries((PATHS.get(bike) ?? []).map((p) => [p.id, p.stages.length]));
