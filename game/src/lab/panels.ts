import type { Item } from '../contracts/items.ts';
import type { Upgrade } from '../contracts/upgrades.ts';
import { ITEM_BY_ID } from '../progression/catalog.ts';
import { levelForRep, MAX_LEVEL, repForLevel } from '../progression/levels.ts';
import { nextReward, rewardsWaiting, type Profile } from '../progression/profile.ts';
import { UPGRADES } from '../progression/upgrades.ts';
import { el, setText } from './dom.ts';
import { effects, kind, number, RARITY_NAMES } from './text.ts';

/** A labelled progress bar. */
export function meter(label: string) {
  const fill = el('span');
  const node = el('div', { class: 'meter', role: 'progressbar', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': '100' }, fill);
  return {
    node,
    set(share: number) {
      const percent = String(Math.floor(Math.min(1, Math.max(0, share)) * 100));
      if (node.getAttribute('aria-valuenow') === percent) return;
      node.setAttribute('aria-valuenow', percent);
      fill.style.width = `${percent}%`;
    },
  };
}

export function levelPanel() {
  const level = el('strong', { class: 'level', 'data-test': 'level' });
  const total = el('span', { class: 'total', 'data-test': 'total' });
  const next = el('p', { class: 'small', 'data-test': 'to-next' });
  const bar = meter('Progress to the next level');
  return {
    node: el('header', { class: 'panel rep' }, el('div', { class: 'split' }, level, total), bar.node, next),
    update(p: Profile) {
      const n = levelForRep(p.rep);
      setText(level, `Level ${n}`);
      setText(total, `${number(p.rep)} rep`);
      if (n >= MAX_LEVEL) {
        bar.set(1);
        setText(next, 'Top level reached.');
        return;
      }
      const from = repForLevel(n);
      const to = repForLevel(n + 1);
      bar.set((p.rep - from) / (to - from));
      setText(next, `${number(to - p.rep)} rep to level ${n + 1}`);
    },
  };
}

const rarity = (item: Item | Upgrade) => (item.type === 'upgrade' ? 'common' : item.rarity);

function card(item: Item | Upgrade, action?: HTMLButtonElement): HTMLElement {
  return el('article', { class: `card ${rarity(item)}` },
    el('p', { class: 'tags' }, ...(item.type === 'upgrade' ? [] : [el('span', { class: 'rarity' }, RARITY_NAMES[item.rarity]), ' · ']), kind(item)),
    el('h3', {}, item.name),
    ...(item.type === 'upgrade' ? [el('ul', { class: 'effects' }, ...effects(item).map((e) => el('li', { class: 'better' }, e)))] : [el('p', { class: 'blurb' }, item.blurb)]),
    ...(action ? [action] : []));
}

export function rewardPanel(claim: (level: number, itemId?: string) => void) {
  const heading = el('h2', { tabindex: '-1' }, 'Rewards');
  const body = el('div', { 'aria-live': 'polite' });
  return {
    node: el('section', { class: 'panel rewards' }, heading, body),
    heading,
    update(p: Profile) {
      const reward = nextReward(p);
      const waiting = rewardsWaiting(p);
      setText(heading, waiting > 0 ? `Rewards (${waiting} waiting)` : 'Rewards');
      if (!reward) {
        body.replaceChildren(el('p', { class: 'small' },
          p.rep >= repForLevel(MAX_LEVEL) ? 'You have claimed every reward.' : 'Bank rep to reach the next level. Every level gives you something.'));
        return;
      }
      const button = (label: string, name: string, id?: string) =>
        el('button', { type: 'button', class: 'claim', 'aria-label': `${label}: ${name}`, click: () => claim(reward.level, id) }, label);
      const extra = reward.look ? [el('p', { class: 'small' }, `Also yours: ${reward.look.name}.`)] : [];
      if (reward.kind === 'bike') {
        body.replaceChildren(
          el('p', {}, `Level ${reward.level}: a new bike. This one is yours.`),
          card(reward.bike, button('Claim', reward.bike.name)));
      } else if (reward.choices.length === 0) {
        body.replaceChildren(
          el('p', {}, `Level ${reward.level}: every upgrade is yours already.`), ...extra,
          button('Continue', `level ${reward.level}`));
      } else {
        body.replaceChildren(
          el('p', {}, `Level ${reward.level}: pick one.`), ...extra,
          ...reward.choices.map((item) => card(item, button('Pick this', item.name, item.id))));
      }
    },
  };
}

export function garagePanel() {
  const heading = el('h2');
  const list = el('ul', { class: 'owned', 'data-test': 'garage' });
  return {
    node: el('section', { class: 'panel garage' }, heading, list),
    update(p: Profile) {
      const items = p.owned.flatMap((id) => ITEM_BY_ID.get(id) ?? UPGRADES.get(id) ?? []);
      setText(heading, `Garage (${items.length})`);
      list.replaceChildren(...items.reverse().map((item) =>
        el('li', { class: rarity(item) },
          el('strong', {}, item.name),
          el('span', { class: 'tags' }, kind(item)),
          ...(item.type === 'upgrade' ? [el('span', { class: 'tags' }, effects(item).join(', '))] : []))));
    },
  };
}

export function developerPanel(addRep: () => void, reset: () => void) {
  const body = el('div', { class: 'row' });
  const idle = (focus: boolean) => {
    const ask = el('button', { type: 'button', click: () => confirm() }, 'Reset profile');
    body.replaceChildren(el('button', { type: 'button', click: addRep }, '+1,000 rep'), ask);
    if (focus) ask.focus();
  };
  const confirm = () => {
    const cancel = el('button', { type: 'button', click: () => idle(true) }, 'Keep it');
    body.replaceChildren(
      el('p', {}, 'Erase all rep and items? This cannot be undone.'),
      el('button', { type: 'button', class: 'danger', click: () => { reset(); idle(true); } }, 'Yes, erase'),
      cancel);
    cancel.focus();
  };
  idle(false);
  return { node: el('section', { class: 'developer' }, el('h2', {}, 'Developer tools'), body) };
}
