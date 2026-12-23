import scoring from '../../data/scoring.json';

export const MAX_LEVEL = scoring.maxLevel;

/** Total rep needed to reach a level, rounded to tens. Level 1 needs none. */
export function repForLevel(level: number): number {
  if (level <= 1) return 0;
  return Math.round((scoring.levelBase * (level - 1) ** scoring.levelExponent) / 10) * 10;
}

export function levelForRep(rep: number): number {
  let level = 1;
  while (level < MAX_LEVEL && rep >= repForLevel(level + 1)) level++;
  return level;
}
