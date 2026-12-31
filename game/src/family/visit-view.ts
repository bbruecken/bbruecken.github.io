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
  const title = el('p');
  const choose = el('div', { class: 'family-choose', 'data-test': 'family-choose' },
    el('h2', {}, 'Baby and Mommy'), title,
    el('div', { class: 'family-picks' },
      pick('baby', 'Baby', 'Cry, make a mess, throw toys. Bring the meter down to 0 to win.'),
      pick('mommy', 'Mommy', 'Give the baby what it needs, quickly. Bring the meter up to 100 to win.')));
  const won = el('p', { class: 'family-won', 'data-test': 'family-won' }, 'You won the baby! It now rides on the back of your bike.');
  const end = el('div', { class: 'family-end', 'data-test': 'family-end' },
    el('button', { type: 'button', click: () => o.again() }, keys.again, 'Play again'),
    el('button', { type: 'button', click: () => o.leave() }, keys.leave, 'Back to the bike'));
  const along = el('div', { class: 'family-along', 'data-test': 'family-along' });
  const mate = el('p', { class: 'family-mate' });
  const how = el('p', { class: 'family-leave' });
  const node = el('div', { class: 'family-visit', 'data-test': 'family' }, hud.node, choose, won, end, mate, along, how);
  node.hidden = true;
  return {
    node,
    /** `prize`: the baby for the bike was just won. */
    update(visit: FamilyVisit, prize: boolean, labels: Readonly<Record<FamilyButton, string>>, leave: string): void {
      choose.hidden = visit.phase !== 'choose';
      won.hidden = !prize || visit.phase !== 'over';
      end.hidden = visit.phase !== 'over';
      along.hidden = visit.phase !== 'carried';
      hud.node.hidden = visit.phase === 'choose' || visit.phase === 'carried';
      const host = visit.waiting;
      setText(title, host ? `${host.name} is the ${host.home.role} and waits for you to be the other one!` : 'Two minutes. Who do you want to be?');
      keys.baby.parentElement!.hidden = host?.home.role === 'baby';
      keys.mommy.parentElement!.hidden = host?.home.role === 'mommy';
      mate.hidden = !visit.name || visit.phase === 'carried' || visit.phase === 'choose';
      setText(mate, `${visit.name} is the ${visit.role === 'baby' ? 'mommy' : 'baby'}`);
      setText(along, `You are on the bike with ${visit.name}! Right stick: look around · ${labels.b}: hop off`);
      setText(keys.baby, labels.a);
      setText(keys.mommy, labels.b);
      setText(keys.again, labels.a);
      setText(keys.leave, labels.b);
      setText(how, `${leave}: leave the house`);
      if (visit.state) hud.update(visit.state, visit.role, labels);
    },
  };
}
