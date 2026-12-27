/** The rep line of the riding panel: what is at stake, what was just banked, or the level. */
import { el, setText } from '../lab/dom.ts';
import { number } from '../lab/text.ts';
import type { CareerStore } from '../progression/career-store.ts';
import { levelForRep } from '../progression/levels.ts';
import { nextReward } from '../progression/profile.ts';
import type { RunScorer } from '../tricks/scorer.ts';
import { levelText } from './garage.ts';

/** How long each is shown, ms. */
const BANKED = 2500, LEVEL_UP = 7000;

export function repLine(store: CareerStore) {
  const text = el('div', { class: 'rep-line', role: 'status', 'data-test': 'rep' });
  const fill = el('span');
  const node = el('div', {}, text, el('div', { class: 'rep-bar' }, fill));
  let still = '', banked = 0, bankedUntil = 0, level = 0, levelUntil = 0, reward = false;
  let pending = -1, multiplier = 0, stake = '';
  /** Call when the career has changed. */
  const update = () => {
    const { rep } = store.profile, t = levelText(rep);
    still = `${t.level} · ${number(rep)} rep`;
    fill.style.width = `${Math.floor(t.share * 100)}%`;
  };
  update();
  return {
    node, update,
    /** Rep that now belongs to the rider. */
    earn(rep: number, now: number): void {
      const before = levelForRep(store.profile.rep);
      store.award(rep);
      banked = now < bankedUntil ? banked + rep : rep;
      bankedUntil = now + BANKED;
      const after = levelForRep(store.profile.rep);
      if (after === before) return;
      level = after;
      reward = nextReward(store.profile) !== null;
      levelUntil = now + LEVEL_UP;
    },
    frame(scorer: RunScorer, now: number): void {
      const up = now < levelUntil;
      if (scorer.pending !== pending || scorer.multiplier !== multiplier) {
        ({ pending, multiplier } = scorer);
        stake = `At stake ${number(pending)}${multiplier > 1 ? ` ×${multiplier}` : ''}`;
      }
      setText(text, up ? `Level ${level}!${reward ? ' Reward in the menu' : ''}` : pending > 0 ? stake : now < bankedUntil ? `+${number(banked)} rep` : still);
      if (text.classList.contains('up') !== up) text.classList.toggle('up', up);
    },
  };
}
