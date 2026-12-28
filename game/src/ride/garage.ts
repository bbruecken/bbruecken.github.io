/** The garage: three pages (Bikes, Upgrades, Tracks), rewards to pick, and Career or Open garage. */
import type { Item } from '../contracts/items.ts';
import type { Fitted, Upgrade } from '../contracts/upgrades.ts';
import { BIKES_IN_ORDER, fittedNow, levelOfBike, lookSlot, rideOf, usable } from '../garage/choice.ts';
import { el, setText } from '../lab/dom.ts';
import { meter } from '../lab/panels.ts';
import { kind, number } from '../lab/text.ts';
import type { GarageChoice, GarageMode, LookSlot } from '../progression/career.ts';
import type { CareerStore } from '../progression/career-store.ts';
import { levelForRep, MAX_LEVEL, repForLevel } from '../progression/levels.ts';
import { nextReward, rewardsWaiting, type Reward } from '../progression/profile.ts';
import { fittedOn, nextStages } from '../progression/upgrades.ts';
import { tracksPage, upgradesPage } from './garage-upgrades.ts';
import { colorsOf } from './looks.ts';
import { bikeName, gauges, gaugesNow, upgradeCard, upgradesOf, upgradesOn } from './upgrades-view.ts';
import './garage.css';

export type GaragePage = 'bikes' | 'upgrades' | 'tracks';

const PAGES: readonly (readonly [GaragePage, string])[] = [
  ['bikes', 'Bikes'],
  ['upgrades', 'Upgrades'],
  ['tracks', 'Tracks'],
];
const MODES: readonly (readonly [GarageMode, string, string])[] = [
  ['career', 'Career', 'Start on the 125, build it up, and earn the next bike.'],
  ['open', 'Open garage', 'Every bike with any upgrades. You still earn rep and rewards for Career, but track challenges do not count.'],
];
/** The button of an item once it is owned. */
const useKey = (i: Item): string => `${i.type === 'bike' ? 'bike' : 'look'}-${i.id}`;
export const rewardText = (waiting: number): string => (waiting === 1 ? '1 reward waiting' : `${waiting} rewards waiting`);

export function levelText(rep: number): { level: string; next: string; share: number } {
  const n = levelForRep(rep);
  if (n >= MAX_LEVEL) return { level: `Level ${n}`, next: 'Top level', share: 1 };
  const [from, to] = [repForLevel(n), repForLevel(n + 1)];
  return { level: `Level ${n}`, next: `${number(Math.ceil((to - rep) / 5) * 5)} rep to level ${n + 1}`, share: (rep - from) / (to - from) };
}

/** Level, how far to the next, and what can be done about it. */
function levelLine() {
  const level = el('strong'), next = el('small'), bar = meter('Progress to the next level');
  return {
    node: el('div', { class: 'level-line' }, level, bar.node, next),
    update(rep: number) {
      const t = levelText(rep);
      setText(level, t.level);
      setText(next, t.next);
      bar.set(t.share);
    },
  };
}

function swatch(id: string): HTMLElement {
  const node = el('span', { class: 'swatch' });
  node.style.background = `#${(colorsOf(id)[0] ?? 0).toString(16).padStart(6, '0')}`;
  return node;
}

export function garagePanel(store: CareerStore, { opened, closed, customize }: { opened(): void; closed(): void; /** Opens the Customize view, at one kind of look if given. */ customize(slot?: LookSlot): void }) {
  // ---- The line in the menu ----
  const stripLevel = levelLine();
  const riding = el('span', { class: 'riding' });
  const button = el('button', { type: 'button', 'data-test': 'garage', click: () => open() }, 'Garage');
  const waiting = el('button', { type: 'button', class: 'waiting', 'data-test': 'rewards', click: () => open(true) });
  const about = el('small', { class: 'about', 'data-test': 'about-career' },
    'Career is the game now: start on the 125, build it up and earn the rest. You still have every bike in the ',
    el('button', { type: 'button', 'data-test': 'to-open', click: () => { choose({ mode: 'open' }); open(); } }, 'Open garage'));
  const looks = el('button', { type: 'button', 'data-test': 'customize', click: () => customize() }, 'Customize');
  const strip = el('div', { class: 'career' }, stripLevel.node, waiting, riding, button, looks, about);

  // ---- The garage itself ----
  const line = levelLine();
  const pages = el('div', { class: 'tabs pages', role: 'group', 'aria-label': 'Garage page', 'data-pages': '' });
  const body = el('div', { class: 'garage-body' });
  const back = el('button', { type: 'button', 'data-back': '', 'data-test': 'garage-back', click: () => close() }, 'Back');
  const node = el('div', { class: 'panel sheet garage', hidden: '', 'data-test': 'garage-view' },
    el('div', { class: 'garage-head' }, el('h2', {}, 'Garage'), line.node, back), pages, body);
  /** Just taken. */
  let gained: { upgrade?: Upgrade; items: Item[] } | null = null;
  let page: GaragePage = 'bikes';
  let selectedPath = '';
  let drawn = '';

  const choose = (change: Partial<Omit<GarageChoice, 'rev'>>) => store.choose({ ...store.career.garage, ...change });
  const ride = (id: string) => {
    const { garage } = store.career;
    choose({ bikes: { ...garage.bikes, [garage.mode]: id } });
  };
  /** Sets a stage or a setting of the bike being ridden. */
  const fit = (id: string, value: number | string) => {
    const { parts } = store.career.garage, { bike } = rideOf(store.career);
    choose({ parts: { ...parts, [bike]: fittedOn(bike, { ...parts[bike], [id]: value }) } });
  };
  const fitAll = (stages: Fitted) => {
    const { bike, parts: now } = rideOf(store.career);
    const settings = Object.fromEntries(Object.entries(now).filter(([, v]) => typeof v === 'string'));
    choose({ parts: { ...store.career.garage.parts, [bike]: fittedOn(bike, { ...settings, ...stages }) } });
  };
  const wear = (slot: LookSlot, id: string | null) => {
    const looks = { ...store.career.garage.looks };
    if (id === null) delete looks[slot];
    else looks[slot] = id;
    choose({ looks });
  };

  /** One choice out of several. `key` finds it again after a redraw. */
  const option = (key: string, name: string, on: boolean, press: () => void, ...more: (Node | string)[]) =>
    el('button', { type: 'button', class: 'option', 'data-key': key, 'aria-pressed': String(on), click: press }, el('strong', {}, name), ...more);

  /** What was just taken, and what can be done with it at once. */
  function gainedLine({ upgrade, items }: NonNullable<typeof gained>): Node {
    const openMode = store.career.garage.mode === 'open';
    const use = (item: Item) => (item.type === 'bike' ? () => ride(item.id) : () => {
      wear(lookSlot(item.id), item.id);
      customize(lookSlot(item.id));
    });
    return el('p', { class: 'gained', role: 'status' },
      el('strong', {}, [
        ...(upgrade ? [`${upgrade.name} fitted to your ${bikeName(upgrade.bike)}${openMode ? ' in Career' : ''}.`] : []),
        ...items.map((i) => `${i.name}: yours${openMode ? ' in Career' : ''}.`),
      ].join(' ')),
      ...items.filter((i) => usable(store.career, i.id) && rideOf(store.career).bike !== i.id).map((i) =>
        el('button', { type: 'button', 'data-key': 'use', click: () => {
          gained = null;
          use(i)();
          draw(rewardsWaiting(store.profile) > 0 ? 'use' : useKey(i));
        } }, i.type === 'bike' ? 'Ride it now' : 'Put it on now')));
  }

  function rewardBlock(): Node[] {
    const now = rideOf(store.career), reward = store.claimable ? nextReward(store.profile) : null;
    const out: Node[] = gained ? [gainedLine(gained)] : [];
    if (!reward) return out;
    const take = (upgrade?: Upgrade) => {
      if (!store.claimable) return;
      gained = { upgrade, items: [...(reward.kind === 'bike' ? [reward.bike] : []), ...(reward.look ? [reward.look] : [])] };
      if (!store.claim(reward.level, upgrade?.id)) gained = null;
      draw('use');
    };
    const left = rewardsWaiting(store.profile);
    out.push(el('section', { class: 'rewards', 'data-test': 'reward' },
      el('div', { class: 'row' }, el('h3', {}, rewardTitle(reward)), el('small', {}, [
        ...(left > 1 ? [`${left - 1} more after this.`] : []),
        ...(reward.kind === 'pick' && store.profile.owned.some((id) => id !== now.bike && nextStages(store.profile.owned, id).length > 0) ? ['Ride another bike to pick for that one.'] : []),
      ].join(' '))),
      reward.kind === 'bike'
        ? el('div', { class: 'options' }, option(`pick-${reward.bike.id}`, reward.bike.name, false, () => take(), el('small', {}, kind(reward.bike)), el('span', {}, reward.bike.blurb),
          gauges(reward.bike.id, {}, gaugesNow(now)), el('small', {}, `The dark line is your ${bikeName(now.bike)}. Room for ${upgradesOf(reward.bike.id)} upgrades.`), el('span', { class: 'verb' }, 'Take it')))
        : reward.kind === 'pick'
          ? el('div', { class: 'options' }, ...reward.choices.map((u) =>
            option(`pick-${u.id}`, u.name, false, () => take(u), ...upgradeCard(u, now.bike), el('span', { class: 'verb' }, 'Pick this'))))
          : el('div', { class: 'options' }, option(`pick-${reward.look.id}`, reward.look.name, false, () => take(), el('small', {}, kind(reward.look)), swatch(reward.look.id),
            el('span', {}, reward.look.blurb), el('span', { class: 'verb' }, 'Take it'))),
      ...(reward.look && reward.kind !== 'look' ? [el('p', { class: 'extra' }, `Comes with it: ${reward.look.name}`, swatch(reward.look.id))] : [])));
    return out;
  }

  const rewardTitle = ({ level, ...r }: Reward): string =>
    r.kind === 'bike' ? `Level ${level}: a new bike` : r.kind === 'look' ? `Level ${level}: a new look` : `Level ${level}: pick one for your ${bikeName(r.choices[0]!.bike)}`;

  function notice(): Node[] {
    const text = store.status === 'newer' ? 'A newer version of the game has saved here. What you earn in this one is not kept.'
      : store.status === 'offline' ? 'Your career cannot be saved right now. It lasts until you close the page.'
      : store.status === 'loading' ? 'Loading your career. You can ride; the rep is added.'
      : store.replaced ? 'Your old career could not be read. It was set aside, and this is a new one.' : '';
    return text ? [el('p', { class: 'why' }, text)] : [];
  }

  function bikesPage(): Node[] {
    const { career } = store, now = rideOf(career), { mode } = career.garage, ridden = gaugesNow(now);
    const bikes = BIKES_IN_ORDER.map((id) => {
      const mine = usable(career, id), fitted = mine ? fittedNow(career, id) : {};
      const card = option(`bike-${id}`, bikeName(id), id === now.bike, () => ride(id),
        el('small', {}, mine ? `${upgradesOn(fitted)} of ${upgradesOf(id)} upgrades` : `Comes at level ${levelOfBike(id)}`), gauges(id, fitted, ridden));
      if (!mine) {
        card.setAttribute('aria-disabled', 'true');
        card.classList.add('locked');
        // It can still be reached and read, with a controller too.
        card.addEventListener('click', (e) => e.stopImmediatePropagation(), true);
      }
      return card;
    });
    return [
      ...rewardBlock(),
      el('div', { class: 'options modes', role: 'group', 'aria-label': 'Career or Open garage' },
        ...MODES.map(([id, name, text]) => option(`mode-${id}`, name, id === mode, () => choose({ mode: id }), el('span', {}, text)))),
      el('div', { class: 'row' }, el('button', { type: 'button', 'data-key': 'customize', 'data-test': 'garage-customize', click: () => customize() }, 'Customize'),
        el('small', {}, 'Paint, helmet, exhaust, wheels, your number and more. Looks only.')),
      el('h3', {}, 'Bikes'),
      el('small', {}, 'The dark line in each bar is the bike you ride now.'),
      el('div', { class: 'options bikes' }, ...bikes),
    ];
  }

  const drawnKey = () => {
    const { career, profile, status } = store;
    return JSON.stringify([page, career.garage, career.owned, career.claimedLevel, levelForRep(profile.rep), status, gained]);
  };

  function switchPage(next: GaragePage, focusKey = `page-${next}`): void {
    page = next;
    drawn = drawnKey();
    node.scrollTop = 0;
    draw(focusKey);
  }

  function sections(): Node[] {
    const { career } = store, now = rideOf(career), openMode = career.garage.mode === 'open';
    const content = page === 'bikes'
      ? bikesPage()
      : page === 'upgrades'
        ? upgradesPage({
          career, bike: now.bike, parts: now.parts, open: openMode, selected: selectedPath,
          select: (id) => { selectedPath = id; }, fit, fitAll,
        })
        : tracksPage({
          career, bike: now.bike, open: openMode,
          openPath: (pathId) => {
            selectedPath = pathId;
            switchPage('upgrades', `path-${pathId}`);
          },
        });
    return [...notice(), ...content];
  }

  /** Draws it anew, keeping the place; `to` is where to go instead, if it is there. */
  function draw(to = ''): void {
    const focus = document.activeElement as HTMLElement | null;
    const key = to || (node.contains(focus) ? focus?.dataset.key : undefined);
    const top = node.scrollTop;
    pages.replaceChildren(...PAGES.map(([id, label]) => el('button', {
      type: 'button', 'data-key': `page-${id}`, 'data-test': `garage-page-${id}`, 'aria-pressed': String(id === page),
      click: () => { if (page !== id) switchPage(id); },
    }, label)));
    body.replaceChildren(...sections());
    node.scrollTop = top;
    if (key === undefined) return;
    const found = [...node.querySelectorAll<HTMLElement>('[data-key]')];
    (found.find((n) => n.dataset.key === key) ?? (to === 'use' ? found.find((n) => n.dataset.key?.startsWith('pick-')) : undefined) ?? back).focus({ preventScroll: to === '' });
  }

  /** Call when anything about the career has changed and the menu can be seen. */
  function update(): void {
    const { career, profile } = store;
    const now = rideOf(career), fitted = upgradesOn(now.parts), left = store.claimable ? rewardsWaiting(profile) : 0;
    stripLevel.update(profile.rep);
    line.update(profile.rep);
    setText(waiting, rewardText(left));
    waiting.hidden = left === 0;
    setText(riding, `${bikeName(now.bike)}${fitted ? `, ${fitted} upgrade${fitted === 1 ? '' : 's'}` : ''} · ${career.garage.mode === 'open' ? 'Open garage' : 'Career'}`);
    about.hidden = !career.garage.veteran || career.garage.mode === 'open' || career.claimedLevel > 1;
    if (node.hidden) return;
    const key = drawnKey();
    if (key === drawn) return;
    drawn = key;
    draw();
  }

  function open(rewards = false): void {
    opened();
    node.hidden = false;
    const hasReward = store.claimable && rewardsWaiting(store.profile) > 0;
    if (rewards || hasReward) page = 'bikes';
    drawn = '';
    update();
    node.scrollTop = 0;
    const find = (what: string) => node.querySelector<HTMLElement>(what);
    (((rewards || hasReward) && find('[data-key^="pick-"]')) || body.querySelector<HTMLElement>('[aria-pressed="true"]') || pages.querySelector<HTMLElement>('[aria-pressed="true"]') || back).focus();
  }
  function close(): void {
    if (node.hidden) return;
    node.hidden = true;
    gained = null;
    closed();
    button.focus();
  }
  /** Comes back after something else was shown in its place. */
  function show(): void {
    node.hidden = false;
    drawn = '';
    update();
    (body.querySelector<HTMLElement>('[data-key="customize"]') ?? pages.querySelector<HTMLElement>('[aria-pressed="true"]') ?? back).focus();
  }
  update();
  return { strip, node, update, close, show, get open() { return !node.hidden; } };
}
