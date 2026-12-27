/** "Who is riding?": the first page on a computer the host does not know yet. */
import { el, setText } from '../lab/dom.ts';
import { WHO_KEY, type Ask, type Listed } from './player-store.ts';

/** The name this browser has been using, as a first guess. */
function known(): string {
  try {
    const { name } = JSON.parse(window.localStorage.getItem(WHO_KEY) ?? '{}') as { name?: unknown };
    return typeof name === 'string' && name !== 'Rider' ? name.slice(0, 16) : '';
  } catch {
    return '';
  }
}

export function chooseRider(root: HTMLElement): (there: Listed[], ask: Ask) => Promise<string> {
  return (there, ask) => new Promise((resolve) => {
    const name = el('input', { type: 'text', maxlength: '16', placeholder: 'Your name', autocomplete: 'off', 'data-test': 'who-name' });
    const why = el('p', { class: 'why', role: 'status' });
    const page = el('div', { class: 'menu who' });
    const done = (id: string) => {
      page.remove();
      resolve(id);
    };
    const add = async () => {
      const mine = name.value.trim();
      if (!mine) return name.focus();
      try {
        const { status, body } = await ask('/players', { name: mine });
        if (status === 200) return done((body as Listed).id);
        setText(why, status === 409 ? 'Someone has that name already. Pick it above if it is you.' : 'That did not work. Try again in a moment.');
      } catch {
        setText(why, 'The server does not answer. Try again in a moment.');
      }
    };
    name.value = there.length ? '' : known();
    name.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') void add();
    });
    page.append(el('div', { class: 'panel sheet front' },
      el('div', { class: 'front-head' }, el('h2', {}, 'Who is riding?')),
      el('p', {}, there.length ? 'Pick your name, or add a new rider. Your bikes, upgrades and laps come with it, on any computer.'
        : 'Type your name. Your bikes, upgrades and laps are kept on the server under it, for any computer here.'),
      el('div', { class: 'riders' }, ...there.map((p) =>
        el('button', { type: 'button', 'data-test': 'who-pick', click: () => done(p.id) }, p.name))),
      why,
      el('div', { class: 'row' }, name, el('button', { type: 'button', class: 'go', 'data-test': 'who-add', click: () => void add() }, there.length ? 'New rider' : 'Start'))));
    root.append(page);
    (there.length ? page.querySelector('button')! : name).focus();
  });
}
