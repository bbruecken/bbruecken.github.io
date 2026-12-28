/** The Upgrades and Tracks pages inside the garage. */
import type { Fitted, Path, Setting } from '../contracts/upgrades.ts';
import { el } from '../lab/dom.ts';
import { change } from '../lab/text.ts';
import type { Career } from '../progression/career.ts';
import { complete, gains, optionOpen, PATHS, settingsOf, stageOwned } from '../progression/upgrades.ts';
import { earnedAt, trackProgress } from './challenges-view.ts';
import { bikeName, groupSettings, optionCard, pathOptionLabel, pips, totalsPanel } from './upgrades-view.ts';

export const FREE_SETTINGS_ID = 'free';

export interface UpgradesPageContext {
  career: Career;
  bike: string;
  parts: Fitted;
  open: boolean;
  selected: string;
  select(id: string): void;
  fit(id: string, value: number | string): void;
  fitAll(stages: Fitted): void;
}

/** Upgrades page: live-preview totals on top, path list on the left, focused path details and option cards on the right. */
export function upgradesPage({ career, bike, parts, open, selected, select, fit, fitAll }: UpgradesPageContext): Node[] {
  const paths = PATHS.get(bike) ?? [];
  const { byPath, free } = groupSettings(settingsOf(bike));
  const valid = (id: string) => paths.some((p) => p.id === id) || (id === FREE_SETTINGS_ID && free.length > 0);
  let active = valid(selected) ? selected : (paths[0]?.id ?? FREE_SETTINGS_ID);
  select(active);

  const tot = totalsPanel(career, bike, parts);
  let focused: { parts: Fitted; label: string } | null = null;
  const showPreview = (cand: { parts: Fitted; label: string } | null) =>
    tot.preview(cand ? cand.parts : null, cand?.label ?? '');
  const preview = (cand: { parts: Fitted; label: string } | null) => ({
    focus: () => {
      focused = cand;
      showPreview(focused);
    },
    blur: () => {
      focused = null;
      showPreview(null);
    },
    hover: (on: boolean) => showPreview(on ? cand : focused),
  });

  const detail = el('div', { class: 'path-detail', 'data-test': 'path-detail' });
  const buttons = new Map<string, HTMLElement>();

  function settingBlocks(list: readonly Setting[]): HTMLElement[] {
    return list.map((s) => {
      const current = (parts[s.id] as string | undefined) ?? s.options[0]!.id;
      return el('div', { class: 'setting-block' },
        el('h4', {}, s.name),
        el('div', { class: 'options settings', role: 'group', 'aria-label': s.name },
          ...s.options.map((o) => {
            const chosen = o.id === current;
            const unlocked = open || optionOpen(career.owned, bike, s, o);
            const p = preview(unlocked && !chosen ? { parts: { ...parts, [s.id]: o.id }, label: o.name } : null);
            return optionCard(s, o, {
              chosen, open: unlocked,
              pick: () => fit(s.id, o.id),
              focus: p.focus, blur: p.blur, hover: p.hover,
            });
          })));
    });
  }

  function stageRows(path: Path, stage: number): HTMLElement {
    return el('div', { class: 'stages' }, ...path.stages.map((u) => {
      const has = u.stage <= stage;
      const brought = gains(u).map((g) => change(g.stat, g.percent)).join(' · ');
      if (!open) {
        return el('div', { class: `stage-row${has ? ' on' : ''}` },
          el('span', { class: 'stage-mark', 'aria-hidden': 'true' }, has ? '✓' : String(u.stage)),
          el('strong', {}, `Stage ${u.stage}: ${u.name}`),
          el('span', { class: 'stage-gains' }, brought));
      }
      const target = stage === u.stage ? u.stage - 1 : u.stage;
      const label = target === 0 ? `${path.name}: Stock` : path.stages[target - 1]!.name;
      const p = preview({ parts: { ...parts, [path.id]: target }, label });
      return el('button', {
        type: 'button', class: `stage-row${has ? ' on' : ''}`, 'data-key': `stage-${path.id}-${u.stage}`, 'aria-pressed': String(stage === u.stage),
        click: () => fit(path.id, target),
        focus: p.focus, blur: p.blur, pointerenter: () => p.hover(true), pointerleave: () => p.hover(false),
      },
      el('span', { class: 'stage-mark', 'aria-hidden': 'true' }, has ? '✓' : String(u.stage)),
      el('strong', {}, `Stage ${u.stage}: ${u.name}`),
      el('span', { class: 'stage-gains' }, brought));
    }));
  }

  function renderDetail(id: string): void {
    if (id === FREE_SETTINGS_ID) {
      detail.replaceChildren(
        el('div', { class: 'detail-head' }, el('h4', {}, 'Free settings')),
        el('p', { class: 'detail-blurb' }, 'Free from the start, and a matter of taste.'),
        ...settingBlocks(free));
      return;
    }
    const path = paths.find((p) => p.id === id);
    if (!path) {
      detail.replaceChildren();
      return;
    }
    const stage = (parts[path.id] as number | undefined) ?? 0;
    const ownedStage = stageOwned(career.owned, bike, path.id);
    const where = ownedStage < path.stages.length ? earnedAt(career.owned, path.id, bike) : '';
    const attached = byPath.get(path.id) ?? [];
    detail.replaceChildren(
      el('div', { class: 'detail-head' }, el('h4', {}, path.name), pips(stage, path.stages.length)),
      el('p', { class: 'detail-blurb' }, path.blurb),
      stageRows(path, stage),
      ...(!open && ownedStage >= path.stages.length ? [el('p', { class: 'detail-done' }, 'Complete')] : where ? [el('p', { class: 'detail-where' }, where)] : []),
      ...settingBlocks(attached));
  }

  function showPath(id: string): void {
    if (active === id) return;
    buttons.get(active)?.removeAttribute('aria-current');
    active = id;
    select(id);
    buttons.get(active)?.setAttribute('aria-current', 'true');
    renderDetail(id);
  }

  const focusOption = () => (detail.querySelector<HTMLElement>('.option[aria-pressed="true"]') ?? detail.querySelector<HTMLElement>('.option'))?.focus();

  const pathItems: HTMLElement[] = paths.map((path) => {
    const stage = (parts[path.id] as number | undefined) ?? 0;
    const nextStage = stage === path.stages.length ? 0 : stage + 1;
    const label = nextStage === 0 ? `${path.name}: Stock` : path.stages[nextStage - 1]!.name;
    const p = preview(open ? { parts: { ...parts, [path.id]: nextStage }, label } : null);
    const chosen = pathOptionLabel(parts, byPath.get(path.id) ?? []);
    const item = el('button', {
      type: 'button', class: 'path-item', 'data-key': `path-${path.id}`,
      focus: () => {
        showPath(path.id);
        p.focus();
      },
      blur: p.blur,
      pointerenter: () => p.hover(true),
      pointerleave: () => p.hover(false),
      click: () => {
        showPath(path.id);
        if (open) fit(path.id, nextStage);
        else focusOption();
      },
    },
    el('span', { class: 'path-item-top' }, el('strong', {}, path.name), pips(stage, path.stages.length)),
    ...(chosen ? [el('small', { class: 'chosen-opt' }, chosen)] : []));
    if (path.id === active) item.setAttribute('aria-current', 'true');
    buttons.set(path.id, item);
    return item;
  });

  if (free.length > 0) {
    const chosen = pathOptionLabel(parts, free);
    const item = el('button', {
      type: 'button', class: 'path-item', 'data-key': `path-${FREE_SETTINGS_ID}`,
      focus: () => {
        showPath(FREE_SETTINGS_ID);
        focused = null;
        showPreview(null);
      },
      click: () => {
        showPath(FREE_SETTINGS_ID);
        focusOption();
      },
    },
    el('span', { class: 'path-item-top' }, el('strong', {}, 'Free settings')),
    ...(chosen ? [el('small', { class: 'chosen-opt' }, chosen)] : []));
    if (active === FREE_SETTINGS_ID) item.setAttribute('aria-current', 'true');
    buttons.set(FREE_SETTINGS_ID, item);
    pathItems.push(item);
  }

  const list = el('div', { class: 'path-list', role: 'group', 'aria-label': 'Upgrade paths' }, ...pathItems);
  list.addEventListener('keydown', (e) => {
    const step = e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    const i = pathItems.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    const next = pathItems[i + step];
    if (!next) return;
    e.preventDefault();
    next.focus();
  });

  renderDetail(active);

  const settingsOnly = Object.fromEntries(Object.entries(parts).filter(([, v]) => typeof v === 'string'));
  const allBtn = () => {
    const p = preview({ parts: { ...settingsOnly, ...complete(bike) }, label: 'Fit everything' });
    return el('button', {
      type: 'button', 'data-key': 'all', click: () => fitAll(complete(bike)),
      focus: p.focus, blur: p.blur, pointerenter: () => p.hover(true), pointerleave: () => p.hover(false),
    }, 'Fit everything');
  };
  const noneBtn = () => {
    const p = preview({ parts: settingsOnly, label: 'Back to stock' });
    return el('button', {
      type: 'button', 'data-key': 'none', click: () => fitAll({}),
      focus: p.focus, blur: p.blur, pointerenter: () => p.hover(true), pointerleave: () => p.hover(false),
    }, 'Back to stock');
  };

  return [
    el('div', { class: 'row' }, el('h3', {}, `Upgrades of the ${bikeName(bike)}`), ...(open ? [allBtn(), noneBtn()] : [])),
    el('small', {}, `${open ? 'Press a path for its next stage, or move right for stages and options.' : 'Move down the list to inspect a path and press to pick its options. New parts go on when you next start from the line.'} Laps with anything changed have a best time and a ghost of their own.`),
    tot.node,
    el('div', { class: 'upgrades-split' }, list, detail),
  ];
}

/** Tracks page: one row per track in MAPS with challenges, showing what it upgrades and its three challenges. */
export function tracksPage({ career, bike, open, openPath }: { career: Career; bike: string; open: boolean; openPath(pathId: string): void }): Node[] {
  const rows = trackProgress(career.owned, bike);
  return [
    el('h3', {}, `Tracks for the ${bikeName(bike)}`),
    el('small', {}, open
      ? 'Track challenges count in Career. Switch to Career on the Bikes page to earn them.'
      : 'Each challenge done brings the next stage of that track\'s upgrade on this bike. Pick a track to view its path.'),
    el('div', { class: 'track-list', role: 'group', 'aria-label': 'Track challenges' },
      ...rows.map((r) => el('button', {
        type: 'button', class: 'track-row', 'data-key': `track-${r.map}`,
        click: () => openPath(r.path.id),
      },
      el('span', { class: 'track-head' },
        el('strong', {}, r.name),
        el('span', { class: 'track-path' }, r.path.name, pips(r.stage, r.path.stages.length))),
      el('span', { class: 'track-goals' },
        ...r.challenges.map((c) => el('span', { class: `track-goal${c.done ? ' done' : ''}` },
          el('i', { 'aria-hidden': 'true' }, c.done ? '✓' : '○'),
          el('span', {}, c.text),
          ...(c.done ? [el('span', { class: 'hidden' }, ' (done)')] : []))))))),
  ];
}
