import scoring from '../../data/scoring.json';

export const MAX_LEVEL = scoring.maxLevel;

/** Rises steeply at first, so that beginners level up often; from `steadyFrom` on each level costs only a little more than the last. */
const REP: readonly number[] = (() => {
  const early = (level: number) => Math.round((scoring.levelBase * (level - 1) ** scoring.levelExponent) / 10) * 10;
  const out = [0, 0];
  for (let level = 2; level <= MAX_LEVEL; level++)
    out.push(level <= scoring.steadyFrom ? early(level) : 2 * out[level - 1]! - out[level - 2]! + scoring.steadyStep);
  return out;
})();

/** Total rep needed to reach a level. Level 1 needs none. */
export const repForLevel = (level: number): number => REP[Math.max(0, Math.min(level, MAX_LEVEL))]!;

export function levelForRep(rep: number): number {
  let level = 1;
  while (level < MAX_LEVEL && rep >= repForLevel(level + 1)) level++;
  return level;
}
