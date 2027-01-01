/** Challenges as the rider reads them: in the track picker, in the garage and when one is done. */
import type { Item } from '../contracts/items.ts';
import type { Path } from '../contracts/upgrades.ts';
import { el } from '../lab/dom.ts';
import { MAPS, type MapInfo } from '../maps/index.ts';
import { FAMILY_LOOK, ITEM_BY_ID, MASTERY, MILESTONES, STARTER_ITEMS } from '../progression/catalog.ts';
import { CHALLENGES, isDone, mapOf, pathOf, TRACKS, type ChallengeId, type Won } from '../progression/challenges.ts';
import { TOUR, TOUR_PRIZE } from '../progression/tour.ts';
import { stageOwned } from '../progression/upgrades.ts';
import { TRICKS } from '../tricks/catalog.ts';
import './challenges.css';

export interface TrackProgress {
  map: string;
  name: string;
  path: Path;
  stage: number;
  challenges: { id: ChallengeId; done: boolean; text: string }[];
}

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function trickText(map: string): string {
  const { id, least } = TRACKS.get(map)!.trick, { name, per } = TRICKS[id];
  if (id === 'air-time') return `Stay in the air for ${least} seconds`;
  if (per === 'second') return `${name} for ${least} second${least === 1 ? '' : 's'}`;
  if (per === 'rotation' && least > 1) return `Land ${least} ${name.toLowerCase()}s in one jump`;
  if (id === 'volcano') return 'Jump over the volcano';
  return `Land a ${name.toLowerCase()}`;
}

/** What to do, for example "Finish under 1:30". */
export function challengeText(map: string, bike: string, which: ChallengeId): string {
  const [easy, fast] = TRACKS.get(map)!.times[bike]!;
  return which === 'trick' ? trickText(map) : which === 'easy' ? `Finish under ${clock(easy)}` : `Go fast: under ${clock(fast)}`;
}

/** Every track in `maps` that has challenges for `bike`, with its upgrade path and challenge states. */
export function trackProgress(owned: readonly string[], bike: string, maps: readonly MapInfo[] = MAPS): TrackProgress[] {
  const rows: TrackProgress[] = [];
  for (const m of maps) {
    if (!TRACKS.has(m.id)) continue;
    const path = pathOf(m.id, bike);
    if (!path) continue;
    rows.push({
      map: m.id,
      name: m.name,
      path,
      stage: stageOwned(owned, bike, path.id),
      challenges: CHALLENGES.map((id) => ({ id, done: isDone(owned, bike, m.id, id), text: challengeText(m.id, bike, id) })),
    });
  }
  return rows;
}

/** A track's challenges for one bike, with what they unlock. Nothing for a track without any. */
export function challengeList(owned: readonly string[], map: string, bike: string): HTMLElement[] {
  const path = pathOf(map, bike);
  if (!path) return [];
  return [el('span', { class: 'challenges' },
    el('span', { class: 'unlocks' }, `Unlocks ${path.name}: ${stageOwned(owned, bike, path.id)} of ${path.stages.length}`),
    ...CHALLENGES.map((which) => {
      const done = isDone(owned, bike, map, which);
      return el('span', { class: done ? 'done' : '' },
        el('i', { 'aria-hidden': 'true' }, done ? '✓' : ''), challengeText(map, bike, which), ...(done ? [el('span', { class: 'hidden' }, ' (done)')] : []));
    }))];
}

/** Where the missing stages of a path are earned, for example "Snowline: finish under 2:50". */
export function earnedAt(owned: readonly string[], path: string, bike: string, maps: readonly MapInfo[] = MAPS): string {
  const map = mapOf(path), info = maps.find((m) => m.id === map);
  if (!info) return 'Coming with a new track';
  const left = CHALLENGES.filter((which) => !isDone(owned, bike, info.id, which)).map((which) => challengeText(info.id, bike, which));
  if (left.length === 0) return '';
  return `${info.name}: ${left.map((t) => t[0]!.toLowerCase() + t.slice(1)).join(' · ')}`;
}

/** For the moment one is done, for example "Unlocked: Race pads (Brakes 2 of 3)". */
export const wonText = ({ path, stages, stage, looks }: Won): string => [(stages.length
  ? `Unlocked: ${stages.map((s) => s.name).join(' and ')} (${path.name} ${stage} of ${path.stages.length})`
  : `Challenge done! Your ${path.name.toLowerCase()} upgrades are complete already.`), ...looks.map((id) => `New look: ${ITEM_BY_ID.get(id)!.name}. Find it in Customize.`)].join('\n');

/** How a look or a bike is come by, for example "A reward from level 9 on". */
export function howToGet({ id, minLevel }: Item): string {
  if (STARTER_ITEMS.includes(id)) return 'Yours from the start';
  const level = [...MILESTONES].find(([, item]) => item === id)?.[0];
  if (level !== undefined) return `Comes at level ${level}`;
  const track = [...MASTERY.tracks].find(([, look]) => look === id)?.[0], bike = [...MASTERY.bikes].find(([, look]) => look === id)?.[0];
  if (track) return `Do all three challenges on ${MAPS.find((m) => m.id === track)?.name ?? 'a track to come'} with one bike`;
  if (bike) return `Do every challenge on every track with the ${ITEM_BY_ID.get(bike)!.name}`;
  if (id === FAMILY_LOOK) return 'Win Catch That Baby! in the farmhouse in Iowa';
  const step = TOUR.find((s) => s.prize === id);
  if (step) return `Finish the ${step.name} step of the Grand Tour`;
  if (id === TOUR_PRIZE) return 'Finish all four steps of the Grand Tour';
  return `A reward from level ${minLevel} on`;
}
