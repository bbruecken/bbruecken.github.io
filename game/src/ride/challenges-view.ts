/** Challenges as the rider reads them: in the track picker, in the garage and when one is done. */
import { el } from '../lab/dom.ts';
import { MAPS } from '../maps/index.ts';
import { CHALLENGES, isDone, mapOf, pathOf, TRACKS, type ChallengeId, type Won } from '../progression/challenges.ts';
import { stageOwned } from '../progression/upgrades.ts';
import { TRICKS } from '../tricks/catalog.ts';
import './challenges.css';

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function trickText(map: string): string {
  const { id, least } = TRACKS.get(map)!.trick, { name, per } = TRICKS[id];
  if (id === 'air-time') return `Stay in the air for ${least} seconds`;
  if (per === 'second') return `${name} for ${least} second${least === 1 ? '' : 's'}`;
  if (per === 'rotation' && least > 1) return `Land ${least} ${name.toLowerCase()}s in one jump`;
  return `Land a ${name.toLowerCase()}`;
}

/** What to do, for example "Finish under 1:30". */
export function challengeText(map: string, bike: string, which: ChallengeId): string {
  const [easy, fast] = TRACKS.get(map)!.times[bike]!;
  return which === 'trick' ? trickText(map) : which === 'easy' ? `Finish under ${clock(easy)}` : `Go fast: under ${clock(fast)}`;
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
export function earnedAt(owned: readonly string[], path: string, bike: string): string {
  const map = mapOf(path), info = MAPS.find((m) => m.id === map);
  if (!info) return 'Earned on a new track, coming later.';
  const left = CHALLENGES.filter((which) => !isDone(owned, bike, info.id, which)).map((which) => challengeText(info.id, bike, which));
  return `${info.name}: ${left.map((t) => t[0]!.toLowerCase() + t.slice(1)).join(' · ')}`;
}

/** For the moment one is done, for example "Unlocked: Race pads (Brakes 2 of 3)". */
export const wonText = ({ path, stages, stage }: Won): string => (stages.length
  ? `Unlocked: ${stages.map((s) => s.name).join(' and ')} (${path.name} ${stage} of ${path.stages.length})`
  : `Challenge done! Your ${path.name.toLowerCase()} upgrades are complete already.`);
