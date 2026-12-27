/** The garage: rewards to pick, Career or Open garage, the bikes, their parts and the looks. */
import type { Item, PartItem, PartSlot } from '../contracts/items.ts';
import { BIKES } from '../garage/bikes.ts';
import { compare, gaugesOf, levelOfBike, lookSlot, looksInGarage, partsInGarage, rideOf, usable, type Gauges } from '../garage/choice.ts';
import { el, setText } from '../lab/dom.ts';
import { meter } from '../lab/panels.ts';
import { kind, number, slotName, STAT_NAMES } from '../lab/text.ts';
import { ITEM_BY_ID } from '../progression/catalog.ts';
import { LOOK_SLOTS, type GarageChoice, type GarageMode, type LookSlot } from '../progression/career.ts';
import type { CareerStore } from '../progression/career-store.ts';
import { levelForRep, MAX_LEVEL, repForLevel } from '../progression/levels.ts';
import { nextReward, rewardsWaiting } from '../progression/profile.ts';
import { swatchOf } from './looks.ts';
import './garage.css';

const MODES: readonly (readonly [GarageMode, string, string])[] = [
  ['career', 'Career', 'Only the bikes and parts you have earned. Start on the 125 and level up.'],
  ['open', 'Open garage', 'Every bike and every part. You still earn rep and rewards for Career.'],
];
const LOOK_NAMES: Record<LookSlot, string> = { gear: 'Riding gear', paint: 'Paint', plate: 'Number plate' };
const GAUGES: readonly (readonly [keyof Gauges, string, string])[] = [
  ['power', 'Power', 'hp'], ['pull', 'Pull', ''], ['top', 'Top speed', 'km/h'], ['weight', 'Weight', 'kg'],
];
const ALL = new Map([...BIKES.values()].map((b) => [b.id, gaugesOf(b)]));
const MOST = Object.fromEntries(GAUGES.map(([key]) => [key, Math.max(...[...ALL.values()].map((g) => g[key]))])) as unknown as Gauges;
/** A difference of this many percent fills its bar. */
const FULL = 25;

const part = (id: string | undefined): PartItem | null => {
  const item = id === undefined ? undefined : ITEM_BY_ID.get(id);
  return item?.type === 'part' ? item : null;
};
/** The button of an item once it is owned. */
const useKey = (i: Item): string => `${i.type === 'bike' ? 'bike' : i.type === 'part' ? i.slot : lookSlot(i.id)}-${i.id}`;
export const rewardText = (waiting: number): string => (waiting === 1 ? '1 reward to pick' : `${waiting} rewards to pick`);

export function levelText(rep: number): { level: string; next: string; share: number } {
  const n = levelForRep(rep);
  if (n >= MAX_LEVEL) return { level: `Level ${n}`, next: 'Top level', share: 1 };
  const [from, to] = [repForLevel(n), repForLevel(n + 1)];
  return { level: `Level ${n}`, next: `${number(to - rep)} rep to level ${n + 1}`, share: (rep - from) / (to - from) };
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

/** What a part changes against the one fitted now, in words and small bars. */
function differences(item: PartItem | null, now: PartItem | null): HTMLElement {
  return el('span', { class: 'diffs' }, ...compare(item, now).map(({ stat, percent, verdict }) => {
    const bar = el('i');
    bar.style.width = `${Math.min(100, (Math.abs(percent) / FULL) * 100)}%`;
    return el('span', { class: `diff ${verdict}` }, el('span', { class: 'track' }, bar),
      `${Math.abs(percent)}% ${percent > 0 ? 'more' : 'less'} ${STAT_NAMES[stat]}`,
      ...(verdict === 'feel' ? [] : [el('span', { class: 'hidden' }, ` (${verdict})`)]));
  }));
}

function gauges(id: string, now: string): HTMLElement {
  return el('span', { class: 'gauges' }, ...GAUGES.map(([key, name, unit]) => {
    const value = ALL.get(id)![key], was = ALL.get(now)![key];
    const bar = el('i'), mark = el('b');
    bar.style.width = `${(value / MOST[key]) * 100}%`;
    mark.style.left = `${(was / MOST[key]) * 100}%`;
    return el('span', { class: 'gauge' }, el('span', {}, name), el('span', { class: 'track' }, bar, mark), el('span', {}, unit && `${Math.round(value)} ${unit}`));
  }));
}

export function garagePanel(store: CareerStore, { opened, closed }: { opened(): void; closed(): void }) {
  // ---- The line in the menu ----
  const stripLevel = levelLine();
  const riding = el('span', { class: 'riding' });
  const button = el('button', { type: 'button', 'data-test': 'garage', click: () => open() }, 'Garage');
  const waiting = el('button', { type: 'button', class: 'waiting', 'data-test': 'rewards', click: () => open(true) });
  const about = el('small', { class: 'about', 'data-test': 'about-career' },
    'New: Career. Start on the 125 and earn the other bikes and parts. You are in the Open garage, where you have them all. Switch in the garage.');
  const strip = el('div', { class: 'career' }, stripLevel.node, waiting, riding, button, about);

  // ---- The garage itself ----
  const line = levelLine();
  const body = el('div', { class: 'garage-body' });
  const back = el('button', { type: 'button', 'data-back': '', 'data-test': 'garage-back', click: () => close() }, 'Back');
  const node = el('div', { class: 'panel sheet garage', hidden: '', 'data-test': 'garage-view' },
    el('div', { class: 'garage-head' }, el('h2', {}, 'Garage'), line.node, back), body);
  /** Just picked, to be fitted at once if wanted. */
  let gained: Item | null = null;
  let drawn = '';

  const choose = (change: Partial<Omit<GarageChoice, 'rev'>>) => store.choose({ ...store.career.garage, ...change });
  const ride = (id: string) => {
    const { garage } = store.career;
    choose({ bikes: { ...garage.bikes, [garage.mode]: id } });
  };
  const fit = (slot: PartSlot, id: string | null) => {
    const { parts } = store.career.garage, { bike } = rideOf(store.career);
    const next = { ...parts[bike] };
    if (id === null) delete next[slot];
    else next[slot] = id;
    choose({ parts: { ...parts, [bike]: next } });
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

  function rewardBlock(): Node[] {
    const { career, profile } = store, now = rideOf(career);
    const reward = store.claimable ? nextReward(profile) : null;
    const out: Node[] = [];
    if (gained) {
      const item = gained;
      const use = item.type === 'bike' ? now.bike !== item.id && ['Ride it now', () => ride(item.id)] as const
        : item.type === 'cosmetic' ? ['Wear it now', () => wear(lookSlot(item.id), item.id)] as const
        : (!item.powertrain || item.powertrain === BIKES.get(now.bike)!.powertrain.kind) && ['Fit it now', () => fit(item.slot, item.id)] as const;
      out.push(el('p', { class: 'gained', role: 'status' }, el('strong', {}, `${item.name}: yours${career.garage.mode === 'open' ? ' in Career' : ''}.`),
        ...(use ? [el('button', { type: 'button', 'data-key': 'use', click: () => { gained = null; use[1](); draw(rewardsWaiting(store.profile) > 0 ? 'use' : useKey(item)); } }, use[0])] : [])));
    }
    if (!reward) return out;
    const take = (item?: Item) => {
      if (!store.claimable) return;
      gained = item ?? null;
      if (!store.claim(reward.level, item?.id)) gained = null;
      draw('use');
    };
    const card = (item: Item, verb: string) => {
      const hue = swatchOf(item.id), swatch = el('span', { class: 'swatch' });
      if (hue !== null) swatch.style.background = `#${hue.toString(16).padStart(6, '0')}`;
      return option(`pick-${item.id}`, item.name, false, () => take(item), el('small', {}, kind(item)), el('span', {}, item.blurb),
        ...(item.type === 'part' ? [differences(item, part(now.parts[item.slot]))] : item.type === 'bike' ? [gauges(item.id, now.bike)] : hue !== null ? [swatch] : []),
        el('span', { class: 'verb' }, verb));
    };
    const left = rewardsWaiting(profile);
    const title = el('h3', {}, reward.kind === 'milestone' ? `Level ${reward.level}: this one is yours` : reward.choices.length ? `Level ${reward.level}: pick one` : `Level ${reward.level}`);
    out.push(el('section', { class: 'rewards', 'data-test': 'reward' },
      el('div', { class: 'row' }, title, el('small', {}, left > 1 ? `${left - 1} more after this` : '')),
      reward.kind === 'milestone' ? el('div', { class: 'options' }, card(reward.item, 'Take it'))
        : reward.choices.length ? el('div', { class: 'options' }, ...reward.choices.map((i) => card(i, 'Pick this')))
        : el('div', { class: 'row' }, 'You own everything there is for this level.', el('button', { type: 'button', 'data-key': 'pick-none', click: () => take() }, 'Go on'))));
    return out;
  }

  function sections(): Node[] {
    const { career } = store, now = rideOf(career), { mode } = career.garage;
    const locked = [...BIKES.values()].filter((b) => !usable(career, b.id));
    const bikes = [...BIKES.values()].map((b) => {
      const card = option(`bike-${b.id}`, b.name, b.id === now.bike, () => ride(b.id), gauges(b.id, now.bike));
      if (locked.includes(b)) {
        card.setAttribute('aria-disabled', 'true');
        card.classList.add('locked');
        card.firstElementChild!.after(el('small', {}, `Comes at level ${levelOfBike(b.id) ?? '?'}`));
        // It can still be reached and read, with a controller too.
        card.addEventListener('click', (e) => e.stopImmediatePropagation(), true);
      }
      return card;
    });
    const parts = [...partsInGarage(career, now.bike)].map(([slot, items]) => {
      const fitted = part(now.parts[slot]);
      const make = (item: PartItem | null) => {
        const on = item?.id === fitted?.id;
        return option(`${slot}-${item?.id ?? 'stock'}`, item?.name ?? 'Stock', on, () => fit(slot, item?.id ?? null),
          on ? el('small', {}, 'On the bike') : differences(item, fitted));
      };
      return el('div', { class: 'slot' }, el('h4', {}, slotName(slot)), el('div', { class: 'options' }, make(null), ...items.map(make)));
    });
    const looks = LOOK_SLOTS.flatMap((slot) => {
      const items = looksInGarage(career, slot), worn = career.garage.looks[slot];
      if (!items.length) return [];
      return el('div', { class: 'slot' }, el('h4', {}, LOOK_NAMES[slot]), el('div', { class: 'options looks' },
        option(`${slot}-own`, 'My color', !items.some((i) => i.id === worn), () => wear(slot, null)),
        ...items.map((i) => {
          const swatch = el('span', { class: 'swatch' });
          swatch.style.background = `#${(swatchOf(i.id) ?? 0).toString(16).padStart(6, '0')}`;
          return option(`${slot}-${i.id}`, i.name, i.id === worn, () => wear(slot, i.id), swatch);
        })));
    });
    return [
      ...notice(),
      el('div', { class: 'options modes', role: 'group', 'aria-label': 'Career or Open garage' },
        ...MODES.map(([id, name, text]) => option(`mode-${id}`, name, id === mode, () => choose({ mode: id }), el('span', {}, text)))),
      ...rewardBlock(),
      el('h3', {}, 'Bikes'),
      el('small', {}, 'The dark line in each bar is the bike you ride now.'),
      el('div', { class: 'options bikes' }, ...bikes),
      el('h3', {}, `Parts for the ${BIKES.get(now.bike)!.name}`),
      el('small', {}, parts.length ? 'Compared with what is on the bike now. Laps with parts have a best time and a ghost of their own.' : 'None yet. Every level gives you something to pick.'),
      ...parts,
      ...(looks.length ? [el('h3', {}, 'Looks'), ...looks] : []),
    ];
  }

  function notice(): Node[] {
    const text = store.status === 'newer' ? 'A newer version of the game has saved here. What you earn in this one is not kept.'
      : store.status === 'offline' ? 'Your career cannot be saved right now. It lasts until you close the page.'
      : store.status === 'loading' ? 'Loading your career. You can ride; the rep is added.'
      : store.replaced ? 'Your old career could not be read. It was set aside, and this is a new one.' : '';
    return text ? [el('p', { class: 'why' }, text)] : [];
  }

  /** Draws it anew, keeping the place; `to` is where to go instead, if it is there. */
  function draw(to = ''): void {
    const focus = document.activeElement as HTMLElement | null;
    const key = to || (body.contains(focus) ? focus!.dataset.key : undefined);
    const top = node.scrollTop;
    body.replaceChildren(...sections());
    node.scrollTop = top;
    if (key === undefined) return;
    const found = [...body.querySelectorAll<HTMLElement>('[data-key]')];
    (found.find((n) => n.dataset.key === key) ?? (to === 'use' ? found.find((n) => n.dataset.key!.startsWith('pick-')) : undefined) ?? back).focus({ preventScroll: to === '' });
  }

  /** Call when anything about the career has changed and the menu can be seen. */
  function update(): void {
    const { career, profile, status } = store;
    const now = rideOf(career), fitted = Object.keys(now.parts).length, left = store.claimable ? rewardsWaiting(profile) : 0;
    stripLevel.update(profile.rep);
    line.update(profile.rep);
    setText(waiting, rewardText(left));
    waiting.hidden = left === 0;
    setText(riding, `${BIKES.get(now.bike)!.name}${fitted ? `, ${fitted === 1 ? '1 part' : `${fitted} parts`}` : ''} · ${career.garage.mode === 'open' ? 'Open garage' : 'Career'}`);
    about.hidden = career.garage.mode !== 'open' || career.claimedLevel > 1;
    if (node.hidden) return;
    const key = JSON.stringify([career.garage, career.owned, career.claimedLevel, levelForRep(profile.rep), status, gained?.id]);
    if (key === drawn) return;
    drawn = key;
    draw();
  }

  function open(rewards = false): void {
    opened();
    node.hidden = false;
    drawn = '';
    update();
    node.scrollTop = 0;
const find = (what: string) => body.querySelector<HTMLElement>(what);
    ((rewards && find('[data-key^="pick-"]')) || find('[aria-pressed="true"]') || back).focus();
  }
  function close(): void {
    if (node.hidden) return;
    node.hidden = true;
    gained = null;
    closed();
    button.focus();
  }
  update();
  return { strip, node, update, close, get open() { return !node.hidden; } };
}
