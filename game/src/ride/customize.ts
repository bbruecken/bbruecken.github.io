/** Customize: how bike and rider look, a slot at a time, with the bike beside it to turn round. */
import type { CosmeticItem } from '../contracts/items.ts';
import { BIKES } from '../garage/bikes.ts';
import { looksOf, rideOf, usable } from '../garage/choice.ts';
import { el, setText } from '../lab/dom.ts';
import { lookName } from '../lab/text.ts';
import { LOOK_SLOTS, raceNumber, type LookSlot } from '../progression/career.ts';
import type { CareerStore } from '../progression/career-store.ts';
import { howToGet } from './challenges-view.ts';
import { colorsOf, stockColors } from './looks.ts';
import { DEFAULT_LIVERY } from '../render/bike.ts';
import type { StageView } from './studio.ts';
import './customize.css';

const DEG = Math.PI / 180;
const see = (turn: number, tilt: number, away: number, at: StageView['at'], rider = false): StageView => ({ turn: turn * DEG, tilt: tilt * DEG, away, at, rider });
/** Where each kind of look is seen best. */
const VIEWS: Record<LookSlot, StageView> = {
  paint: see(62, 13, 4.1, [0, 0.62, 0]), stickers: see(84, 9, 2.7, [0, 0.76, 0.02]), plate: see(24, 9, 2.5, [0, 0.9, 0.2]),
  bars: see(152, 26, 1.75, [0, 1.06, 0.36]), grips: see(160, 30, 1.6, [0, 1.08, 0.34]), guards: see(36, 14, 1.9, [0, 1.06, 0.4]),
  seat: see(128, 34, 2.3, [0, 0.95, -0.3]), tires: see(116, 9, 2.3, [0, 0.42, -0.6]), rims: see(88, 6, 3.7, [0, 0.42, 0]),
  chain: see(98, 8, 1.7, [0, 0.42, -0.4]), pipe: see(-78, 10, 2.9, [0, 0.62, -0.1]), gear: see(38, 9, 4.1, [0, 0.9, 0], true),
  num: see(24, 9, 2.5, [0, 0.9, 0.2]), fender: see(58, 26, 4.1, [0, 0.8, 0]), frame: see(94, 8, 2.8, [0, 0.62, 0]), cover: see(-86, 8, 2, [0, 0.5, 0]),
  fork: see(34, 10, 2.7, [0, 0.72, 0.4]), helmet: see(52, 12, 1.9, [0, 1.62, 0.05], true), lens: see(20, 6, 1.7, [0, 1.6, 0.1], true), pants: see(78, 8, 2.8, [0, 0.95, 0], true),
  boots: see(74, 8, 2.1, [0, 0.55, 0], true), gloves: see(48, 14, 1.8, [0, 1.15, 0.3], true), wear: see(62, 13, 4.1, [0, 0.62, 0]), fx: see(-104, 10, 3.2, [0, 0.66, -0.25]), passenger: see(118, 12, 2.4, [0, 1.15, -0.45], true),
};
/** The kinds of look, a page of them at a time; and one page with everything. */
const PAGES: readonly (readonly [name: string, slots: readonly LookSlot[]])[] = [
  ['Colors', ['paint', 'stickers', 'plate', 'num', 'fender', 'wear']],
  ['Controls', ['bars', 'grips', 'guards', 'seat']],
  ['Metal', ['frame', 'cover', 'fork', 'rims', 'tires', 'chain', 'pipe', 'fx']],
  ['Rider', ['gear', 'pants', 'helmet', 'lens', 'gloves', 'boots', 'passenger']],
];
const ALL = PAGES.length;
const TILT = [-4 * DEG, 75 * DEG] as const;
const STOCK_NAMES: Partial<Record<LookSlot, string>> = { paint: 'Starter color', gear: 'Starter color', plate: 'White plate', stickers: 'Slashes', num: 'Racing numbers', helmet: 'Matches the jersey', pants: 'Go with the jersey', wear: 'Plain', fx: 'None', passenger: 'Nobody' } as Partial<Record<LookSlot, string>>;

export function customizePanel(store: CareerStore, { opened, closed, color }: { opened(): void; closed(): void; /** The player's own. */ color(): number }) {
  let slot: LookSlot = 'paint', all = false, drawn = '', live = false;
  const pageOf = (s: LookSlot) => PAGES.findIndex(([, slots]) => slots.includes(s));
  /** Where the view is, and where it is going until the player takes over. */
  let now: StageView = { ...VIEWS.paint }, to: StageView | null = null;

  const pages = el('div', { class: 'tabs pages', role: 'group', 'aria-label': 'Part of the bike' });
  const tabs = el('div', { class: 'tabs', role: 'group', 'aria-label': 'What to change' });
  const title = el('h3'), choices = el('div', { class: 'options looks' }), number = el('div', { class: 'number', hidden: '' });
  const back = el('button', { type: 'button', 'data-back': '', 'data-test': 'customize-back', click: () => close() }, 'Back');
  const node = el('div', { class: 'panel sheet customize', hidden: '', 'data-test': 'customize-view' },
    el('div', { class: 'row' }, el('h2', {}, 'Customize'), back),
    el('small', {}, 'Looks only: the bike rides the same. Turn it by dragging, with the right stick or with ← and →. Scroll to come closer.'),
    pages, tabs, title, number, choices);

  const wear = (id: string | null) => {
    const { garage } = store.career, looks = { ...garage.looks };
    if (id === null) delete looks[slot];
    else looks[slot] = id;
    store.choose({ ...garage, looks });
  };
  const setNumber = (n: number) => {
    const valid = raceNumber(n);
    if (valid !== undefined) store.choose({ ...store.career.garage, number: valid });
  };

  // ---- The race number: typed, or stepped with buttons ----
  const typed = el('input', { type: 'text', inputmode: 'numeric', maxlength: '3', 'aria-label': 'Race number, 1 to 999', 'data-test': 'race-number' });
  typed.addEventListener('input', () => setNumber(/^\d{1,3}$/.test(typed.value) ? Number(typed.value) : NaN));
  // The game leaves every key to a text field, so this one has to let go by itself.
  typed.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' || e.code === 'Enter') tabs.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
  });
  typed.addEventListener('blur', () => update());
  const numberNow = () => store.career.garage.number ?? DEFAULT_LIVERY.number;
  const step = (by: number) => el('button', {
    type: 'button', 'data-key': `number${by}`, click: () => setNumber(Math.min(999, Math.max(1, numberNow() + by))),
  }, by > 0 ? `+${by}` : `−${-by}`);
  number.append(el('strong', {}, 'Race number'), el('span', { class: 'row' }, step(-100), step(-10), step(-1), typed, step(1), step(10), step(100)));

  const swatch = (colors: readonly number[]) => {
    const s = el('span', { class: 'swatch' }), hex = colors.map((c) => `#${c.toString(16).padStart(6, '0')}`);
    const stops = hex.map((c, i) => `${c} ${(100 * i) / hex.length}% ${(100 * (i + 1)) / hex.length}%`);
    if (hex.length) s.style.background = `linear-gradient(100deg, ${stops.join(', ')})`;
    return s;
  };
  const option = (key: string, name: string, on: boolean, colors: readonly number[], press: () => void) =>
    el('button', { type: 'button', class: 'option', 'data-key': key, 'aria-pressed': String(on), click: press }, el('strong', {}, name), swatch(colors));

  function cards(): HTMLElement[] {
    const { career } = store, items = looksOf(slot), id = career.garage.looks[slot];
    const worn = items.find((i) => i.id === id && usable(career, i.id));
    const mine = items.filter((i) => usable(career, i.id)), later = items.filter((i) => !mine.includes(i));
    const locked = (i: CosmeticItem) => {
      const card = option(`${slot}-${i.id}`, i.name, false, colorsOf(i.id), () => {});
      card.classList.add('locked');
      card.setAttribute('aria-disabled', 'true');
      card.append(el('small', {}, howToGet(i)));
      return card;
    };
    return [
      option(`${slot}-own`, STOCK_NAMES[slot] ?? 'Stock', !worn, slot === 'paint' || slot === 'gear' ? [color()] : stockColors(slot), () => wear(null)),
      ...mine.map((i) => option(`${slot}-${i.id}`, i.name, i === worn, colorsOf(i.id), () => wear(i.id))),
      ...later.sort((a, b) => a.minLevel - b.minLevel).map(locked),
    ];
  }

  /** Every look there is, what is owned, and how to get the rest. A press goes to that kind. */
  function overview(slots: readonly LookSlot[]): HTMLElement[] {
    const { owned } = store.career;
    return slots.map((s) => {
      const items = looksOf(s).sort((a, b) => a.minLevel - b.minLevel), got = items.filter((i) => owned.includes(i.id)).length;
      return el('button', { type: 'button', class: 'option all', 'data-key': `all-${s}`, click: () => pick(s) },
        el('strong', {}, `${lookName(s)}: ${got} of ${items.length}`),
        ...items.map((i) => {
          const mine = owned.includes(i.id);
          return el('small', { class: mine ? 'mine' : '' }, `${mine ? '✓ ' : ''}${i.name}${mine ? '' : `: ${howToGet(i)}`}`);
        }));
    });
  }

  function pick(next: LookSlot): void {
    slot = next;
    all = false;
    to = VIEWS[next];
    // The short way round.
    now.turn = to.turn + Math.atan2(Math.sin(now.turn - to.turn), Math.cos(now.turn - to.turn));
    update();
  }

  /** Call when the career has changed. */
  function update(): void {
    if (!live) return;
    const { career } = store, electric = BIKES.get(rideOf(career).bike)!.powertrain.kind === 'electric';
    if (electric && slot === 'pipe') slot = 'paint';
    if (document.activeElement !== typed) typed.value = String(numberNow());
    const key = JSON.stringify([slot, all, electric, career.garage.looks[slot], career.garage.mode, career.owned]);
    if (key === drawn) return;
    drawn = key;
    const held = (document.activeElement as HTMLElement | null)?.dataset.key;
    const page = all ? ALL : pageOf(slot);
    pages.replaceChildren(...[...PAGES.map(([name]) => name), 'All looks'].map((name, i) =>
      el('button', { type: 'button', 'data-key': `page-${i}`, 'aria-pressed': String(i === page), click: () => {
        if (i !== ALL) return pick(PAGES[i]![1][0]!);
        all = true;
        update();
      } }, name)));
    tabs.replaceChildren(...(all ? [] : PAGES[page]![1]).filter((s) => s !== 'pipe' || !electric).map((s) =>
      el('button', { type: 'button', 'data-key': `tab-${s}`, 'aria-pressed': String(s === slot), click: () => pick(s) }, lookName(s))));
    const kinds = looksOwned(store.career.owned);
    setText(title, all ? `${kinds.got} of ${kinds.all} looks are yours` : lookName(slot));
    number.hidden = all || slot !== 'plate' && slot !== 'num';
    choices.replaceChildren(...(all ? overview(LOOK_SLOTS) : cards()));
    if (held) [...node.querySelectorAll<HTMLElement>('[data-key]')].find((n) => n.dataset.key === held)?.focus({ preventScroll: true });
  }

  function open(at: LookSlot = slot): void {
    opened();
    live = true;
    node.hidden = false;
    drawn = '';
    slot = at;
    all = false;
    update();
    now = { ...VIEWS[slot] };
    to = null;
    node.scrollTop = 0;
    tabs.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
  }
  function close(): void {
    if (!live) return;
    live = false;
    node.hidden = true;
    closed();
  }

  // ---- Turning the bike ----
  const turn = (by: number, up: number) => {
    // From here on the player decides from where, but not yet what is looked at.
    now = { ...now, turn: now.turn + by, tilt: Math.min(TILT[1], Math.max(TILT[0], now.tilt + up)) };
    if (to) to = { ...to, turn: now.turn, tilt: now.tilt };
  };
  let key = 0;
  const arrows = (e: KeyboardEvent) => {
    const way = e.code === 'ArrowLeft' ? 1 : e.code === 'ArrowRight' ? -1 : 0;
    if (!way || !live || e.target === typed) return;
    key = e.type === 'keydown' ? way : key === way ? 0 : key;
    e.preventDefault();
  };
  window.addEventListener('keydown', arrows);
  window.addEventListener('keyup', arrows);
  window.addEventListener('blur', () => (key = 0));

  return {
    node, update, open, close,
    get shown() { return live; },
    /** Lets the bike be turned by dragging anywhere on `page` that is not this panel. */
    drag(page: HTMLElement): void {
      let last: PointerEvent | null = null;
      page.addEventListener('pointerdown', (e) => {
        if (!live || e.target !== page) return;
        last = e;
        page.setPointerCapture(e.pointerId);
      });
      page.addEventListener('pointermove', (e) => {
        if (!last || e.pointerId !== last.pointerId) return;
        turn(-(e.clientX - last.clientX) * 0.009, (e.clientY - last.clientY) * 0.006);
        last = e;
      });
      for (const end of ['pointerup', 'pointercancel'] as const) page.addEventListener(end, () => (last = null));
      page.addEventListener('wheel', (e) => {
        if (!live || node.contains(e.target as Node)) return;
        now = { ...now, away: Math.min(6, Math.max(1.1, now.away * Math.exp(Math.sign(e.deltaY) * 0.08))) };
        if (to) to = { ...to, away: now.away };
      }, { passive: true });
    },
    /** The view for this frame; `stick` is the controller's right one. */
    frame(dt: number, stick: readonly [number, number]): StageView {
      const [x, y] = stick.map((v) => (Math.abs(v) > 0.15 ? v : 0)) as [number, number];
      if (x || y || key) turn((key * 1.6 - x * 2.6) * dt, y * 1.4 * dt);
      if (to) {
        const k = 1 - Math.exp(-dt * 7), mix = (a: number, b: number) => a + (b - a) * k, goal = to;
        now = {
          turn: mix(now.turn, to.turn), tilt: mix(now.tilt, to.tilt), away: mix(now.away, to.away), rider: to.rider,
          at: now.at.map((v, i) => mix(v, goal.at[i]!)) as unknown as StageView['at'],
        };
      }
      return now;
    },
    /** What this panel covers of the page, in its pixels. */
    covers(): { right: number; bottom: number } {
      const { left, top, width } = node.getBoundingClientRect();
      return width > window.innerWidth * 0.8 ? { right: 0, bottom: window.innerHeight - top } : { right: window.innerWidth - left, bottom: 0 };
    },
  };
}


function looksOwned(owned: readonly string[]): { got: number; all: number } {
  const items = LOOK_SLOTS.flatMap((s) => looksOf(s));
  return { got: items.filter((i) => owned.includes(i.id)).length, all: items.length };
}

export type Customize = ReturnType<typeof customizePanel>;
