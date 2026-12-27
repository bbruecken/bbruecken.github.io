/** The tricks just done, by name, with what they pay and what became of it: kept or lost. */
import { el } from '../lab/dom.ts';
import { number } from '../lab/text.ts';
import { TRICKS } from '../tricks/catalog.ts';
import type { RunScorer } from '../tricks/scorer.ts';
import type { RideEvent } from './session.ts';

/** How long the outcome stays, ms. */
const STAYS = 2200;
/** Most names at once: the newest. */
const MOST = 4;

export interface Named { name: string; points: number; again: boolean }
export interface FeedView { tricks: readonly Named[]; total: string; tone: '' | 'good' | 'bad' }

export class TrickFeed {
  private tricks: Named[] = [];
  /** What became of the last combo, until it is taken down or the next one begins. */
  private end: { total: string; tone: 'good' | 'bad'; until: number } | null = null;

  on(e: RideEvent, now: number): void {
    if (e.type === 'trick') {
      if (e.points <= 0) return;
      if (this.end) this.clear();
      this.tricks.push({ name: TRICKS[e.id].name, points: e.points, again: e.repeat < 1 });
      if (this.tricks.length > MOST) this.tricks.shift();
    } else if (e.type === 'banked' && e.reason === 'combo') this.end = { total: `+${number(e.rep)} rep`, tone: 'good', until: now + STAYS };
    else if (e.type === 'lost') this.end = { total: `Lost ${number(e.rep)} rep`, tone: 'bad', until: now + STAYS };
  }

  /** What to show now, or null for nothing. */
  view(scorer: Pick<RunScorer, 'pending' | 'multiplier'>, now: number): FeedView | null {
    const { end, tricks } = this;
    // Over, or gone without a word, as when another map is chosen.
    if (end ? now > end.until : scorer.pending === 0) this.clear();
    if (this.end) return { tricks, total: this.end.total, tone: this.end.tone };
    if (this.tricks.length === 0) return null;
    const { pending, multiplier } = scorer;
    return { tricks, total: `At stake ${number(pending)}${multiplier > 1 ? ` · combo ×${multiplier}` : ''}`, tone: '' };
  }

  private clear(): void {
    this.tricks = [];
    this.end = null;
  }
}

export function trickFeed() {
  const feed = new TrickFeed();
  const names = el('div', { class: 'trick-names' });
  const total = el('div', { class: 'trick-total' });
  const node = el('div', { class: 'tricks', hidden: '', 'data-test': 'tricks' }, names, total);
  let shown = '';
  return {
    node,
    on: (e: RideEvent, now: number) => feed.on(e, now),
    frame(scorer: RunScorer, now: number, wanted: boolean): void {
      const view = feed.view(scorer, now);
      node.hidden = !view || !wanted;
      const next = JSON.stringify(view);
      if (!view || next === shown) return;
      shown = next;
      names.replaceChildren(...view.tricks.map((t) =>
        el('span', {}, `${t.name} `, el('b', {}, `+${number(t.points)}`), t.again ? el('small', {}, ' repeat') : '')));
      total.textContent = view.total;
      total.className = `trick-total ${view.tone}`;
    },
  };
}
