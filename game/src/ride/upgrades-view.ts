/** What the garage shows of upgrades: the paths of a bike, its totals, its settings and the cards to pick from. */
import type { Fitted, Path, Upgrade } from '../contracts/upgrades.ts';
import { BIKES } from '../garage/bikes.ts';
import { gaugesOf, nextBike, type Gauges } from '../garage/choice.ts';
import { resolveSpec } from '../garage/resolve.ts';
import { el } from '../lab/dom.ts';
import { change } from '../lab/text.ts';
import type { Career } from '../progression/career.ts';
import { complete, gains, PATHS, settingsOf } from '../progression/upgrades.ts';
import { earnedAt } from './challenges-view.ts';
import './upgrades.css';

/** A choice as the garage draws it. `key` finds it again after a redraw. */
export type Option = (key: string, name: string, on: boolean, press: () => void, ...more: (Node | string)[]) => HTMLElement;
type Fit = (id: string, value: number | string) => void;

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

/** The number behind a bar; a launch is told by its seconds to 100 km/h. */
const reading = (key: keyof Gauges, g: Gauges): number => (key === 'launch' ? Math.round(1000 / 3.6 / g.launch) / 10 : Math.round(g[key]));

const width = (node: HTMLElement, share: number) => {
  node.style.width = `${Math.min(100, share * 100)}%`;
  return node;
};
const told = (key: keyof Gauges, g: Gauges, unit: string): string => `${reading(key, g).toFixed(key === 'launch' ? 1 : 0)} ${unit}`;
const mark = (kind: string, share: number) => {
  const node = el('b', { class: kind });
  node.style.left = `${share * 100}%`;
  return node;
};

export const bikeName = (id: string): string => BIKES.get(id)!.name;
export const upgradesOn = (fitted: Fitted): number => Object.values(fitted).reduce<number>((n, v) => n + (typeof v === 'number' ? v : 0), 0);
export const upgradesOf = (bike: string): number => upgradesOn(complete(bike));

/** A bike next to the one ridden now, which is the dark line. */
export function gauges(bike: string, fitted: Fitted, now: Gauges): HTMLElement {
  const g = gauge(bike, fitted);
  return el('span', { class: 'gauges' }, ...GAUGES.slice(0, SHORT).map(([key, name, unit]) => el('span', { class: 'gauge' }, el('span', {}, name),
    el('span', { class: 'track' }, width(el('i'), g[key] / MOST[key]), mark('', now[key] / MOST[key])), el('span', {}, unit && told(key, g, unit)))));
}
export const gaugesNow = ({ bike, parts }: { bike: string; parts: Fitted }): Gauges => gauge(bike, parts);

const pips = (stage: number, of: number, next = false): HTMLElement =>
  el('span', { class: 'pips', role: 'img', 'aria-label': `Stage ${stage} of ${of}` },
    ...Array.from({ length: of }, (_, i) => el('i', { class: i < stage ? 'on' : next && i === stage ? 'next' : '' })));

const brings = (u: Upgrade): HTMLElement => el('span', { class: 'diffs' }, ...gains(u).map(({ stat, percent }) =>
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

/** Every path of a bike as a row, in a career with where the missing stages are earned. In the open garage a press goes on to the next stage, and after the last back to stock. */
export function pathRows(bike: string, fitted: Fitted, fit: Fit | null, owned: readonly string[]): HTMLElement {
  return el('div', { class: 'paths' }, ...PATHS.get(bike)!.map(({ id, name, blurb, stages }) => {
    const stage = (fitted[id] as number | undefined) ?? 0, next = stages[stage];
    const row = el('button', {
      type: 'button', class: 'path-row', 'data-key': `path-${id}`,
      click: () => fit?.(id, stage === stages.length ? 0 : stage + 1),
    },
    el('span', { class: 'what' }, el('strong', {}, name), el('small', {}, blurb)),
    el('span', { class: 'has' }, pips(stage, stages.length), el('small', {}, stages[stage - 1]?.name ?? 'Stock')),
    next ? el('span', { class: 'brings' }, el('small', {}, `Next: ${next.name}`), brings(next)) : el('span', { class: 'brings done' }, 'Complete'),
    ...(next && !fit ? [el('span', { class: 'where' }, earnedAt(owned, id, bike))] : []));
    // Without a use it can still be reached and read, with a controller too.
    if (!fit) row.setAttribute('aria-disabled', 'true');
    return row;
  }));
}

const signed = (n: number, unit = '') => (n === 0 ? '' : `${n > 0 ? '+' : '−'}${Math.abs(n)}${unit}`);

/** All in all: against the bike as it comes, and against the next one. */
export function totals(career: Career, bike: string, fitted: Fitted): HTMLElement {
  const now = gauge(bike, fitted), stock = gauge(bike), next = nextBike(career, bike), other = next && gauge(next);
  return el('div', { class: 'totals' },
    el('div', { class: 'legend' }, el('span', { class: 'key now' }, `Your ${bikeName(bike)}`), el('span', { class: 'key stock' }, 'Stock'),
      ...(next ? [el('span', { class: 'key other' }, `${bikeName(next)}, stock`)] : []), el('span', {}, 'Launch: 0 to 100 km/h.')),
    ...GAUGES.map(([key, name, unit]) => {
      const more = unit ? signed(Number((reading(key, now) - reading(key, stock)).toFixed(1)), ` ${unit}`) : signed(Math.round((now[key] / stock[key] - 1) * 100), '%');
      return el('div', { class: 'gauge' }, el('span', {}, name),
        el('span', { class: 'track' }, width(el('i'), now[key] / MOST[key]), mark('', stock[key] / MOST[key]), ...(other ? [mark('other', other[key] / MOST[key])] : [])),
        el('span', {}, unit && told(key, now, unit)), el('span', { class: (now[key] < stock[key]) === (key === 'weight') ? 'better' : 'worse' }, more));
    }));
}

/** The choices that are a matter of taste. */
export function settingRows(bike: string, fitted: Fitted, option: Option, fit: Fit): HTMLElement[] {
  return settingsOf(bike).map(({ id, name, options }) => {
    const now = fitted[id] ?? options[0]!.id;
    return el('div', { class: 'slot' }, el('h4', {}, name), el('div', { class: 'options settings' },
      ...options.map((o) => option(`${id}-${o.id}`, o.name, o.id === now, () => fit(id, o.id), el('span', {}, o.blurb)))));
  });
}

