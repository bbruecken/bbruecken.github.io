/** What stands on the screen during a visit: the choice of role, the game's own display, and what to press at the end. */
import { el, setText } from '../lab/dom.ts';
import { familyHud } from './hud.ts';
import type { FamilyButton, Role } from './rules.ts';
import type { FamilyVisit } from './visit.ts';

export function visitView(o: { choose(role: Role): void; again(): void; leave(): void }) {
  const hud = familyHud();
  const key = () => el('span', { class: 'family-key' });
  const keys = { baby: key(), mommy: key(), again: key(), leave: key() };
  const pick = (role: Role, name: string, what: string) =>
    el('button', { type: 'button', class: `family-pick family-pick-${role}`, 'data-test': `family-${role}`, click: () => o.choose(role) },
      keys[role], el('strong', {}, name), el('span', {}, what));
  const choose = el('div', { class: 'family-choose', 'data-test': 'family-choose' },
    el('h2', {}, 'Baby and Mommy'), el('p', {}, 'Two minutes. Who do you want to be?'),
    el('div', { class: 'family-picks' },
      pick('baby', 'Baby', 'Cry, make a mess, throw toys. Win if Mommy cannot keep up.'),
      pick('mommy', 'Mommy', 'Give the baby what it needs, quickly. Win if it is happy at the end.')));
  const end = el('div', { class: 'family-end', 'data-test': 'family-end' },
    el('button', { type: 'button', click: () => o.again() }, keys.again, 'Play again'),
    el('button', { type: 'button', click: () => o.leave() }, keys.leave, 'Back to the bike'));
  const how = el('p', { class: 'family-leave' });
  const node = el('div', { class: 'family-visit', 'data-test': 'family' }, hud.node, choose, end, how);
  node.hidden = true;
  return {
    node,
    update(visit: FamilyVisit, labels: Readonly<Record<FamilyButton, string>>, leave: string): void {
      choose.hidden = visit.phase !== 'choose';
      end.hidden = visit.phase !== 'over';
      hud.node.hidden = visit.phase === 'choose';
      setText(keys.baby, labels.a);
      setText(keys.mommy, labels.b);
      setText(keys.again, labels.a);
      setText(keys.leave, labels.b);
      setText(how, `${leave}: leave the house`);
      if (visit.state) hud.update(visit.state, visit.role, labels);
    },
  };
}
