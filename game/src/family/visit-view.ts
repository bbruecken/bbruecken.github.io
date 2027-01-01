/** What stands on the screen during a visit: the choice of who to be, the game's own display, and the end. */
import { el, setText } from '../lab/dom.ts';
import type { FamilyState, Parent, Role } from './house.ts';
import { familyHud, keyer, shower, WHO, type Labels } from './hud.ts';
import type { Phase } from './link.ts';

/** What this needs to know of a visit (`FamilyVisit`). */
export interface VisitSeen {
  readonly phase: Phase;
  readonly role: Role;
  readonly state: FamilyState | null;
  /** The player played with, if any. */
  readonly name: string;
  /** Somebody who plays alone and can be joined. */
  readonly waiting: { readonly name: string; readonly home: { readonly role: Role; readonly parent: Parent } } | null;
}

export function visitView(o: { choose(role: Role, parent: Parent): void; again(): void; leave(): void }) {
  const hud = familyHud();
  const key = () => el('span', { class: 'family-key' });
  const keys = { baby: key(), mommy: key(), daddy: key(), again: key(), leave: key() };
  const label = { baby: keyer(keys.baby), mommy: keyer(keys.mommy), daddy: keyer(keys.daddy), again: keyer(keys.again), leave: keyer(keys.leave) };
  const pick = (who: 'baby' | Parent, face: string, name: string, what: string) =>
    el('button', {
      type: 'button', class: `family-pick family-pick-${who}`, 'data-test': `family-${who}`,
      click: () => (who === 'baby' ? o.choose('baby', 'mommy') : o.choose('parent', who)),
    }, el('span', { class: 'family-pick-face' }, face), el('strong', {}, name), el('span', { class: 'family-pick-what' }, what), keys[who]);
  const cards = {
    baby: pick('baby', '\u{1F476}', 'Baby', 'Make a mess and hide!'),
    mommy: pick('mommy', '\u{1F469}', 'Mommy', 'Catch the baby and clean up!'),
    daddy: pick('daddy', '\u{1F468}', 'Daddy', 'Catch the baby and clean up!'),
  };
  const ask = el('p');
  const choose = el('div', { class: 'family-choose', 'data-test': 'family-choose' },
    el('h2', {}, 'Catch That Baby!'), ask, el('div', { class: 'family-picks' }, cards.baby, cards.mommy, cards.daddy));

  const winner = el('h2'), cheer = el('p'), score = el('p', { class: 'family-score' });
  const won = el('p', { class: 'family-won', 'data-test': 'family-won' }, 'You won the baby! It now rides on the back of your bike.');
  const end = el('div', { class: 'family-end', 'data-test': 'family-end' }, winner, cheer, score, won,
    el('div', { class: 'family-end-buttons' },
      el('button', { type: 'button', click: () => o.again() }, keys.again, 'Play again'),
      el('button', { type: 'button', click: () => o.leave() }, keys.leave, 'Back to the bike')));
  const along = el('div', { class: 'family-along', 'data-test': 'family-along' });
  const mate = el('p', { class: 'family-mate' });
  const how = el('p', { class: 'family-leave' });
  const node = el('div', { class: 'family-visit', 'data-test': 'family' }, hud.node, choose, end, along, el('div', { class: 'family-corner' }, mate, how));
  node.hidden = true;
  const show = {
    hud: shower(hud.node), choose: shower(choose), end: shower(end), won: shower(won), along: shower(along), mate: shower(mate),
    baby: shower(cards.baby), mommy: shower(cards.mommy), daddy: shower(cards.daddy),
  };

  return {
    node,
    /** `prize`: the baby for the bike was just won. */
    update(visit: VisitSeen, prize: boolean, labels: Labels, leave: string): void {
      const { phase, role, state, name } = visit;
      const choosing = phase === 'choose', over = phase === 'over', carried = phase === 'carried';
      show.choose(choosing);
      show.end(over);
      show.won(over && prize);
      show.along(carried);
      show.hud(!choosing && !carried && state !== null);
      show.mate(!choosing && !carried && name !== '');
      setText(how, `${leave}: leave the house`);
      if (choosing) {
        const host = visit.waiting;
        // Only the parts that are still free.
        show.baby(host?.home.role !== 'baby');
        show.mommy(host?.home.role !== 'parent');
        show.daddy(host?.home.role !== 'parent');
        setText(ask, !host ? 'Who do you want to be?'
          : host.home.role === 'baby' ? `${host.name} is the baby. Who do you want to be?`
            : `${host.name} is ${WHO[host.home.parent]}. You can be the baby!`);
        label.baby(labels.a);
        label.mommy(labels.b);
        label.daddy(labels.x);
        return;
      }
      if (carried) return setText(along, `You are on the bike with ${name}! Right stick: look around · ${labels.b}: hop off`);
      if (!state) return;
      if (name) setText(mate, `${name} is ${role === 'parent' ? 'the baby' : WHO[state.parent]}`);
      if (over) {
        const mine = state.winner === role;
        setText(winner, state.winner === 'baby' ? 'The baby wins!' : `${WHO[state.parent]} wins!`);
        setText(cheer, mine ? 'You did it! High five!' : 'Good try! Want to go again?');
        setText(score, `The meter stopped at ${Math.round(state.happy)}.`);
        label.again(labels.a);
        label.leave(labels.b);
      }
      hud.update(state, role, labels);
    },
  };
}
