/** What each track asks of each bike. Every challenge done brings the next stage of the track's own upgrade path. */
import raw from '../../data/challenges.json';
import type { Path, Upgrade } from '../contracts/upgrades.ts';
import { TRICKS, type TrickId } from '../tricks/catalog.ts';
import { ITEM_BY_ID, MASTERY } from './catalog.ts';
import { PATHS, stageOwned, WON } from './upgrades.ts';

/** From the easiest to the hardest; they may be done in any order. */
export const CHALLENGES = ['easy', 'trick', 'fast'] as const;
export type ChallengeId = (typeof CHALLENGES)[number];

export interface TrackChallenges {
  /** The path on gas bikes and on electric ones, or one that all have. */
  paths: readonly string[];
  /** `least` is in the trick's own unit, as in `tricks.json`. */
  trick: { id: TrickId; least: number };
  /** A relaxed time and a fast one, s, for each bike. */
  times: Readonly<Record<string, readonly [easy: number, fast: number]>>;
}

/** Checks the data once at start-up, so a bad entry fails loudly. Maps this build lacks are fine: they may come later. */
export function parseChallenges(data: Record<string, unknown>): Map<string, TrackChallenges> {
  const taken = new Set<string>();
  return new Map(Object.entries(data).map(([map, entry]) => {
    const { paths, trick, times } = entry as TrackChallenges;
    const fail = (why: string): never => { throw new Error(`challenges of "${map}": ${why}`); };
    if (!Array.isArray(paths) || !trick || !times) fail('needs paths, trick and times');
    for (const id of paths) {
      if (taken.has(id)) fail(`"${id}" is another track's`);
      taken.add(id);
    }
    if (!Object.hasOwn(TRICKS, trick.id)) fail(`unknown trick "${trick.id}"`);
    if (!(trick.least > 0 && trick.least <= TRICKS[trick.id].max)) fail('bad least amount');
    for (const id of Object.keys(times)) if (!PATHS.has(id)) fail(`unknown bike "${id}"`);
    for (const [bike, all] of PATHS) {
      const mine = all.filter((p) => paths.includes(p.id));
      if (mine.length !== 1 || mine[0]!.stages.length !== CHALLENGES.length) fail(`needs one path of three stages on "${bike}"`);
      const [easy, fast] = times[bike] ?? fail(`no times for "${bike}"`);
      if (!(fast > 0 && easy >= fast * 1.1 && easy < 600)) fail(`times of "${bike}" too close or wrong`);
    }
    return [map, { paths, trick, times }];
  }));
}

export const TRACKS: ReadonlyMap<string, TrackChallenges> = parseChallenges(raw);

/** The path a track gives to a bike, if it has challenges. */
export const pathOf = (map: string, bike: string): Path | undefined =>
  PATHS.get(bike)?.find((p) => TRACKS.get(map)?.paths.includes(p.id));
/** The map where a path is earned. */
export const mapOf = (path: string): string | undefined => [...TRACKS].find(([, t]) => t.paths.includes(path))?.[0];

/** The path is part of the id, so that a stage earned stays even if the track one day gives another. */
const idOf = (bike: string, path: string, map: string, which: ChallengeId): string => `${WON}${bike}/${path}/${map}/${which}`;
export const isDone = (owned: readonly string[], bike: string, map: string, which: ChallengeId): boolean =>
  owned.some((id) => id.startsWith(`${WON}${bike}/`) && id.endsWith(`/${map}/${which}`));

/** Looks earned by doing all of a track, or all of a bike, that are not owned yet. */
export function mastered(owned: readonly string[]): string[] {
  const all = (bike: string, map: string) => CHALLENGES.every((which) => isDone(owned, bike, map, which)), bikes = [...PATHS.keys()], maps = [...TRACKS.keys()];
  return [
    ...[...MASTERY.tracks].filter(([map]) => bikes.some((bike) => all(bike, map))),
    ...[...MASTERY.bikes].filter(([bike]) => maps.every((map) => all(bike, map))),
  ].map(([, look]) => look).filter((id) => ITEM_BY_ID.has(id) && !owned.includes(id));
}

/** A full lap, s, or the tricks of a combo that was kept. */
export type Feat = { time: number } | { tricks: ReadonlyMap<TrickId, number> };

function met({ trick, times }: TrackChallenges, bike: string, feat: Feat): ChallengeId[] {
  if ('tricks' in feat) return (feat.tricks.get(trick.id) ?? 0) >= trick.least - 1e-6 ? ['trick'] : [];
  const [easy, fast] = times[bike]!;
  return [...(feat.time < easy ? ['easy' as const] : []), ...(feat.time < fast ? ['fast' as const] : [])];
}

export interface Won {
  /** To be kept with what is owned. */
  ids: string[];
  path: Path;
  /** The stages this brought; none if the path was complete before. */
  stages: Upgrade[];
  /** The stage the path is at now. */
  stage: number;
  /** What doing all of the track, or of the bike, brought on top. */
  looks: string[];
}

/** What a feat earns that was not done before with this bike, or null. */
export function win(owned: readonly string[], bike: string, map: string, feat: Feat): Won | null {
  const track = TRACKS.get(map), path = pathOf(map, bike);
  if (!track || !path) return null;
  const ids = met(track, bike, feat).filter((which) => !isDone(owned, bike, map, which)).map((which) => idOf(bike, path.id, map, which));
  if (ids.length === 0) return null;
  const before = stageOwned(owned, bike, path.id), now = [...owned, ...ids], stage = stageOwned(now, bike, path.id), looks = mastered(now);
  return { ids: [...ids, ...looks], path, stages: path.stages.slice(before, stage), stage, looks };
}
