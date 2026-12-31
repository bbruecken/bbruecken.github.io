/** The Grand Tour page and win banner: readable from across the room and driven by controller buttons. */
import { el, setText } from '../lab/dom.ts';
import { MAPS } from '../maps/index.ts';
import { ITEM_BY_ID } from '../progression/catalog.ts';
import {
  goalText, TOUR, TOUR_PREFIX, TOUR_PRIZE, tourDone,
  type StepId, type TourStep, type TourWin,
} from '../progression/tour.ts';
import { colorsOf } from './looks.ts';
import './tour.css';

const STEP_HELP_SHORT: Readonly<Record<StepId, string>> = {
  rookie: 'Any mode',
  rider: 'Any mode',
  expert: 'Weekend or Pro',
  legend: 'Pro only',
};

const STEP_HELP_LONG: Readonly<Record<StepId, string>> = {
  rookie: 'Any mode (Training, Weekend, or Pro)',
  rider: 'Any mode (Training, Weekend, or Pro)',
  expert: 'Weekend or Pro only (assist 50% or less)',
  legend: 'Pro only (assist 25% or less)',
};

const TOUR_PRIZES = new Set<string>([...TOUR.map((s) => s.prize), TOUR_PRIZE]);

const mapName = (id: string): string => MAPS.find((m) => m.id === id)?.name ?? id;
const lookNameOf = (id: string): string => ITEM_BY_ID.get(id)?.name ?? id;

function setAttr(node: HTMLElement, name: string, value: string): void {
  if (node.getAttribute(name) !== value) node.setAttribute(name, value);
}

function setClass(node: HTMLElement, name: string, on: boolean): void {
  if (node.classList.contains(name) !== on) node.classList.toggle(name, on);
}

function swatch(colors: readonly number[]): HTMLElement {
  const node = el('span', { class: 'tour-swatch', 'aria-hidden': 'true' });
  const hex = colors.map((c) => `#${c.toString(16).padStart(6, '0')}`);
  if (hex.length > 0) {
    const stops = hex.map((c, i) => `${c} ${(100 * i) / hex.length}% ${(100 * (i + 1)) / hex.length}%`);
    node.style.background = `linear-gradient(100deg, ${stops.join(', ')})`;
  }
  return node;
}

/** On-screen message when one or more tour goals are won, with each new look on its own line. */
export const tourWonText = (w: TourWin): string => [
  ...w.goals.map((g) => {
    const stepName = TOUR.find((s) => s.id === g.step)?.name ?? g.step;
    const tally = g.done !== undefined && g.total !== undefined ? ` (${g.done} of ${g.total})` : '';
    return `Grand Tour · ${stepName}: ${mapName(g.map)} done${tally}`;
  }),
  ...w.looks.map((id) => `New look: ${lookNameOf(id)}. Find it in Customize.`),
].join('\n');

function stepBannerText(step: TourStep): string {
  const prize = lookNameOf(step.prize);
  if (step.id === 'rookie') return `${step.name} · ${STEP_HELP_LONG[step.id]}. Finish all ${step.goals.size} to earn ${prize}.`;
  if (step.id === 'legend') {
    return `${step.name} · ${STEP_HELP_LONG[step.id]}. Finish all four steps to earn ${prize} and ${lookNameOf(TOUR_PRIZE)}.`;
  }
  return `${step.name} · ${STEP_HELP_LONG[step.id]}. Finish Rookie through ${step.name} to earn ${prize}.`;
}

/** Menu page showing Grand Tour progress, four step tabs, and one ride button per map. */
export function tourPage(o: { ride: (map: string) => void }): {
  node: HTMLElement;
  update(owned: readonly string[], picks?: { map?: string }): void;
} {
  // Show every map in this build that appears in the tour, in the game's track order.
  const maps = MAPS.filter((m) => TOUR.some((s) => s.goals.has(m.id)));
  const totalGoals = TOUR.reduce((sum, s) => sum + maps.filter((m) => s.goals.has(m.id)).length, 0);

  let chosen: StepId | null = null;
  let lastOwned: readonly string[] = [];
  let lastPickedMap = '';
  let drawn = '';

  const count = el('span', { class: 'tour-count', 'data-test': 'tour-count' });
  const grandTick = el('span', { class: 'tour-grand-tick', 'aria-hidden': 'true' });
  const grand = el(
    'span',
    { class: 'tour-grand', 'data-test': 'tour-grand' },
    grandTick,
    el('span', { class: 'tour-grand-label' }, `All 4 steps: ${lookNameOf(TOUR_PRIZE)}`),
    swatch(colorsOf(TOUR_PRIZE)),
  );
  const fill = el('span', { class: 'tour-bar-fill' });
  const bar = el(
    'div',
    {
      class: 'tour-bar',
      role: 'progressbar',
      'aria-label': 'Grand Tour progress',
      'aria-valuemin': '0',
      'aria-valuemax': String(totalGoals),
      'aria-valuenow': '0',
    },
    fill,
  );
  const rules = el(
    'p',
    { class: 'tour-rules' },
    'Any bike works. Goals can be done in any order; step prizes unlock in order once earlier steps are done. Rep goals count base rep before mode bonuses.',
  );

  const tabs = TOUR.map((step) => {
    const tick = el('span', { class: 'tour-tab-tick', 'aria-hidden': 'true' });
    const tally = el('span', { class: 'tour-tab-count' });
    const button = el(
      'button',
      {
        type: 'button',
        class: 'tour-tab',
        'data-test': `tour-${step.id}`,
        'aria-pressed': 'false',
        click: () => {
          if (chosen === step.id) return;
          chosen = step.id;
          render();
        },
      },
      el('span', { class: 'tour-tab-head' }, el('strong', {}, step.name), tick, tally),
      el('span', { class: 'tour-tab-help' }, STEP_HELP_SHORT[step.id]),
      el('span', { class: 'tour-tab-prize' }, el('span', {}, lookNameOf(step.prize)), swatch(colorsOf(step.prize))),
    );
    return { step, button, tick, tally };
  });

  const stepInfo = el('p', { class: 'tour-step-info', 'data-test': 'tour-step-info' });

  const rows = maps.map((m) => {
    const mark = el('span', { class: 'tour-mark', 'aria-hidden': 'true' });
    const goal = el('span', { class: 'tour-goal' });
    const status = el('span', { class: 'tour-status' });
    const button = el(
      'button',
      {
        type: 'button',
        class: 'tour-row',
        'data-test': `tour-ride-${m.id}`,
        click: () => o.ride(m.id),
      },
      mark,
      el('span', { class: 'tour-map' }, m.name),
      goal,
      status,
    );
    return { map: m.id, button, mark, goal, status };
  });

  const node = el(
    'div',
    { class: 'page tour-page', 'data-test': 'tour-page' },
    el('div', { class: 'tour-head' }, el('h2', { class: 'tour-title' }, 'Grand Tour'), count, grand),
    bar,
    rules,
    el('div', { class: 'tour-tabs', role: 'group', 'aria-label': 'Grand Tour steps' }, ...tabs.map((t) => t.button)),
    stepInfo,
    el('div', { class: 'tour-list', role: 'group', 'aria-label': 'Grand Tour tracks' }, ...rows.map((r) => r.button)),
  );

  function countStep(owned: readonly string[], step: TourStep): { done: number; total: number } {
    let done = 0;
    let total = 0;
    for (const m of maps) {
      if (!step.goals.has(m.id)) continue;
      total++;
      if (tourDone(owned, step.id, m.id)) done++;
    }
    return { done, total };
  }

  function stateKey(stepId: StepId, owned: readonly string[], pickedMap: string): string {
    const relevant = owned.filter((id) => id.startsWith(TOUR_PREFIX) || TOUR_PRIZES.has(id)).sort();
    return `${stepId}|${pickedMap}|${relevant.join(',')}`;
  }

  function render(): void {
    const owned = lastOwned;
    const stepId = chosen ?? TOUR[0]!.id;
    const key = stateKey(stepId, owned, lastPickedMap);
    if (key === drawn) return;
    drawn = key;

    let totalDone = 0;
    for (const tab of tabs) {
      const { done, total } = countStep(owned, tab.step);
      totalDone += done;
      const complete = total > 0 && done === total;
      setAttr(tab.button, 'aria-pressed', String(tab.step.id === stepId));
      setClass(tab.button, 'tour-tab-done', complete);
      setText(tab.tick, complete ? '✓' : '');
      setText(tab.tally, `${done}/${total}`);
    }

    setText(count, `${totalDone} of ${totalGoals} done`);
    setAttr(bar, 'aria-valuenow', String(totalDone));
    const pct = totalGoals > 0 ? `${(totalDone / totalGoals) * 100}%` : '0%';
    if (fill.style.width !== pct) fill.style.width = pct;

    const allDone = totalGoals > 0 && totalDone === totalGoals;
    setClass(grand, 'tour-grand-done', allDone);
    setText(grandTick, allDone ? '✓ ' : '');

    const active = TOUR.find((s) => s.id === stepId) ?? TOUR[0]!;
    setText(stepInfo, stepBannerText(active));

    for (const row of rows) {
      const g = active.goals.get(row.map);
      if (!g) {
        row.button.hidden = true;
        continue;
      }
      if (row.button.hidden) row.button.hidden = false;
      const done = tourDone(owned, active.id, row.map);
      const picked = lastPickedMap !== '' && lastPickedMap === row.map;
      setClass(row.button, 'tour-done', done);
      setClass(row.button, 'tour-picked', picked);
      setText(row.mark, done ? '✓' : '○');
      setText(row.goal, goalText(g));
      setText(row.status, done ? 'Done' : 'Ride');
    }
  }

  return {
    node,
    update(owned: readonly string[], picks?: { map?: string }): void {
      lastOwned = owned;
      lastPickedMap = picks?.map ?? '';
      if (chosen === null) {
        const firstOpen = TOUR.find((step) => {
          const { done, total } = countStep(owned, step);
          return done < total;
        });
        chosen = firstOpen?.id ?? TOUR[TOUR.length - 1]!.id;
      }
      render();
    },
  };
}
