/** What the garage shows of upgrades: totals with live preview, path pips, and option cards. */
import { STATS, type Choice, type Effects, type Fitted, type Path, type Setting, type Stat, type Upgrade } from '../contracts/upgrades.ts';
import { BIKES } from '../garage/bikes.ts';
import { gaugesOf, nextBike, type Gauges } from '../garage/choice.ts';
import { resolveSpec } from '../garage/resolve.ts';
import { el, setText } from '../lab/dom.ts';
import { change } from '../lab/text.ts';
import type { Career } from '../progression/career.ts';
import { complete, gains, PATHS } from '../progression/upgrades.ts';
import './upgrades.css';

export type Tone = 'better' | 'worse' | 'neutral';
export interface StatDiff { stat: Stat; percent: number; tone: Tone; text: string }
export interface GaugeDelta { text: string; tone: 'better' | 'worse' | null; share: number }

const GAUGES: readonly (readonly [keyof Gauges, string, string])[] = [
  ['power', 'Power', 'hp'], ['launch', 'Launch', 's'], ['top', 'Top speed', 'km/h'], ['weight', 'Weight', 'kg'],
  ['grip', 'Grip', ''], ['brakes', 'Brakes', ''], ['landings', 'Landings', ''],
];
/** Enough to tell one bike from another. */
const SHORT = 4;
const gauge = (bike: string, fitted: Fitted = {}) => gaugesOf(resolveSpec(bike, fitted));
const MOST = Object.fromEntries(GAUGES.map(([key]) =>
  [key, 1.04 * Math.max(...[...BIKES.keys()].flatMap((id) => [gauge(id)[key], gauge(id, complete(id))[key]]))])) as unknown as Gauges;
/** A change of this many percent fills its bar. */
const FULL = 15;
const TONE_ORDER: Record<Tone, number> = { better: 0, neutral: 1, worse: 2 };

/** The number behind a bar; a launch is told by its seconds to 100 km/h. */
const reading = (key: keyof Gauges, g: Gauges): number => (key === 'launch' ? Math.round(1000 / 3.6 / g.launch) / 10 : Math.round(g[key]));
const clampShare = (share: number): number => Math.min(1, Math.max(0, share));
const width = (node: HTMLElement, share: number) => {
  node.style.width = `${clampShare(share) * 100}%`;
  return node;
};
const told = (key: keyof Gauges, g: Gauges, unit: string): string => `${reading(key, g).toFixed(key === 'launch' ? 1 : 0)} ${unit}`;
const mark = (kind: string, share: number) => {
  const node = el('b', { class: kind });
  node.style.left = `${clampShare(share) * 100}%`;
  return node;
};
const signed = (n: number, unit = '') => (n === 0 ? '' : `${n > 0 ? '+' : '−'}${Math.abs(n)}${unit}`);

export const bikeName = (id: string): string => BIKES.get(id)!.name;
export const upgradesOn = (fitted: Fitted): number => Object.values(fitted).reduce<number>((n, v) => n + (typeof v === 'number' ? v : 0), 0);
export const upgradesOf = (bike: string): number => upgradesOn(complete(bike));
export const stageOpenText = (stage: number): string => `Opens at stage ${stage}`;

/** What an option changes against Standard, worded by `change()`, better first and worse last. */
export function optionDiffs(effects: Effects): StatDiff[] {
  const out: StatDiff[] = [];
  for (const [stat, value] of Object.entries(effects) as [Stat, number | undefined][]) {
    if (typeof value !== 'number') continue;
    const percent = Math.round((value - 1) * 100);
    if (percent === 0) continue;
    const want = STATS[stat];
    const tone: Tone = want === null ? 'neutral' : (want === 'higher' ? value > 1 : value < 1) ? 'better' : 'worse';
    out.push({ stat, percent, tone, text: change(stat, percent) });
  }
  return out.sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone] || Math.abs(b.percent) - Math.abs(a.percent));
}

/** Names of non-standard options fitted among `settings`, joined cleanly. */
export function pathOptionLabel(fitted: Fitted, settings: readonly Setting[]): string {
  return settings.flatMap((s) => {
    const chosen = fitted[s.id];
    if (typeof chosen !== 'string') return [];
    const found = s.options.slice(1).find((o) => o.id === chosen);
    return found ? [found.name] : [];
  }).join(' · ');
}

/** Splits settings into those that belong to a path and those that are free. */
export function groupSettings(settings: readonly Setting[]): { byPath: Map<string, Setting[]>; free: Setting[] } {
  const byPath = new Map<string, Setting[]>(), free: Setting[] = [];
  for (const s of settings) {
    if (!s.path) {
      free.push(s);
      continue;
    }
    const list = byPath.get(s.path) ?? [];
    list.push(s);
    byPath.set(s.path, list);
  }
  return { byPath, free };
}

function gaugeDelta(key: keyof Gauges, base: Gauges, target: Gauges, unit: string): { text: string; tone: 'better' | 'worse' | null } {
  const text = unit
    ? signed(Number((reading(key, target) - reading(key, base)).toFixed(1)), ` ${unit}`)
    : signed(Math.round((target[key] / base[key] - 1) * 100), '%');
  if (!text) return { text: '', tone: null };
  const better = (target[key] < base[key]) === (key === 'weight');
  return { text, tone: better ? 'better' : 'worse' };
}

/** What would change on each gauge from `fitted` to `candidate`, for live preview. */
export function previewDiffs(bike: string, fitted: Fitted, candidate: Fitted): Record<keyof Gauges, GaugeDelta> {
  const base = gauge(bike, fitted), target = gauge(bike, candidate);
  return Object.fromEntries(GAUGES.map(([key, , unit]) => [
    key,
    { ...gaugeDelta(key, base, target, unit), share: target[key] / MOST[key] },
  ])) as Record<keyof Gauges, GaugeDelta>;
}

/** A bike next to the one ridden now, which is the dark line. */
export function gauges(bike: string, fitted: Fitted, now: Gauges): HTMLElement {
  const g = gauge(bike, fitted);
  return el('span', { class: 'gauges' }, ...GAUGES.slice(0, SHORT).map(([key, name, unit]) => el('span', { class: 'gauge' }, el('span', {}, name),
    el('span', { class: 'track' }, width(el('i'), g[key] / MOST[key]), mark('', now[key] / MOST[key])), el('span', {}, unit && told(key, g, unit)))));
}
export const gaugesNow = ({ bike, parts }: { bike: string; parts: Fitted }): Gauges => gauge(bike, parts);

export const pips = (stage: number, of: number, next = false): HTMLElement =>
  el('span', { class: 'pips', role: 'img', 'aria-label': `Stage ${stage} of ${of}` },
    ...Array.from({ length: of }, (_, i) => el('i', { class: i < stage ? 'on' : next && i === stage ? 'next' : '' })));

export const brings = (u: Upgrade): HTMLElement => el('span', { class: 'diffs' }, ...gains(u).map(({ stat, percent }) =>
  el('span', { class: 'diff better' }, el('span', { class: 'track' }, width(el('i'), Math.abs(percent) / FULL)), change(stat, percent))));

const pathOf = (u: Upgrade): Path => PATHS.get(u.bike)!.find((p) => p.id === u.path)!;

/** What a reward card says of an upgrade; `now` is the bike being ridden. */
export function upgradeCard(u: Upgrade, now: string): Node[] {
  const path = pathOf(u);
  return [
    el('small', { class: 'path' }, `${path.name}${u.bike === now ? '' : `, for the ${bikeName(u.bike)}`}`, pips(u.stage - 1, path.stages.length, true)),
    el('span', {}, path.blurb), brings(u),
  ];
}

/** Totals against stock and the next bike, with in-place preview updates that never touch DOM focus. */
export function totalsPanel(career: Career, bike: string, fitted: Fitted) {
  const now = gauge(bike, fitted), stock = gauge(bike), next = nextBike(career, bike), other = next && gauge(next);
  const note = el('span', { class: 'preview-note', hidden: '' });
  const rows = GAUGES.map(([key, name, unit]) => {
    const nowShare = now[key] / MOST[key];
    const base = gaugeDelta(key, stock, now, unit);
    const previewBar = el('i', { class: 'preview', hidden: '' });
    const delta = el('span', { class: base.tone ?? '' }, base.text);
    const row = el('div', { class: 'gauge' }, el('span', {}, name),
      el('span', { class: 'track' }, width(el('i'), nowShare), previewBar, mark('', stock[key] / MOST[key]), ...(other ? [mark('other', other[key] / MOST[key])] : [])),
      el('span', {}, unit && told(key, now, unit)), delta);
    return { key, nowShare, base, previewBar, delta, row };
  });
  const node = el('div', { class: 'totals', 'data-test': 'garage-totals' },
    el('div', { class: 'legend' }, el('span', { class: 'key now' }, `Your ${bikeName(bike)}`), el('span', { class: 'key stock' }, 'Stock'),
      ...(next ? [el('span', { class: 'key other' }, `${bikeName(next)}, stock`)] : []), el('span', {}, 'Launch: 0 to 100 km/h.'), note),
    ...rows.map((r) => r.row));

  return {
    node,
    preview(candidate: Fitted | null, label = ''): void {
      if (!candidate) {
        node.classList.remove('previewing');
        note.hidden = true;
        for (const r of rows) {
          r.previewBar.hidden = true;
          setText(r.delta, r.base.text);
          r.delta.className = r.base.tone ?? '';
        }
        return;
      }
      const diffs = previewDiffs(bike, fitted, candidate);
      node.classList.add('previewing');
      setText(note, label ? `Preview: ${label}` : 'Preview');
      note.hidden = false;
      for (const r of rows) {
        const d = diffs[r.key];
        if (d.text && d.tone) {
          const a = clampShare(r.nowShare), b = clampShare(d.share);
          r.previewBar.style.left = `${Math.min(a, b) * 100}%`;
          r.previewBar.style.width = `${Math.abs(b - a) * 100}%`;
          r.previewBar.className = `preview ${d.tone}`;
          r.previewBar.hidden = false;
          setText(r.delta, d.text);
          r.delta.className = `preview-diff ${d.tone}`;
        } else {
          r.previewBar.hidden = true;
          setText(r.delta, '');
          r.delta.className = '';
        }
      }
    },
  };
}

export const totals = (career: Career, bike: string, fitted: Fitted): HTMLElement => totalsPanel(career, bike, fitted).node;

export interface OptionCardHandlers {
  chosen: boolean;
  open: boolean;
  pick: () => void;
  focus: () => void;
  blur: () => void;
  hover: (on: boolean) => void;
}

/** One setting option card: name, blurb, green/amber/plain stat changes, fitted or locked state. */
export function optionCard(setting: Setting, option: Choice, h: OptionCardHandlers): HTMLElement {
  const diffs = optionDiffs(option.effects);
  const tag = h.chosen ? el('small', { class: 'opt-tag' }, 'Fitted')
    : !h.open && option.stage ? el('small', { class: 'opt-tag locked-tag' }, stageOpenText(option.stage)) : '';
  const card = el('button', {
    type: 'button', class: 'option', 'data-key': `${setting.id}-${option.id}`, 'aria-pressed': String(h.chosen),
    click: () => h.pick(),
    focus: () => h.focus(),
    blur: () => h.blur(),
    pointerenter: () => h.hover(true),
    pointerleave: () => h.hover(false),
  },
  el('span', { class: 'opt-head' }, el('strong', {}, option.name), tag),
  el('span', {}, option.blurb),
  ...(diffs.length > 0 ? [el('span', { class: 'stat-diffs' }, ...diffs.map((d) => el('span', { class: `stat-diff ${d.tone}` }, d.text)))] : []));
  if (!h.open) {
    card.setAttribute('aria-disabled', 'true');
    card.classList.add('locked');
    card.addEventListener('click', (e) => e.stopImmediatePropagation(), true);
  }
  return card;
}
