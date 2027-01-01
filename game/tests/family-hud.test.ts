/** What stands on the screen in the house game: the right words at the right time, and nothing that gives the baby away. */
import { beforeEach, expect, test, vi } from 'vitest';
import { MESS_LIST, PIECES, POINTS, SAID_LIST, type FamilyState, type Mess, type Role, type Spot } from '../src/family/house.ts';
import { familyHud } from '../src/family/hud.ts';
import { visitView, type VisitSeen } from '../src/family/visit-view.ts';

/** As much of a page as these parts use. Counts every write, so that idle frames can be shown to make none. */
let writes = 0;
class Fake {
  attrs: Record<string, string> = {};
  kids: (Fake | string)[] = [];
  styles: Record<string, string> = {};
  classes = new Set<string>();
  on: Record<string, () => void> = {};
  private off = false;
  constructor(readonly tag: string) {}
  setAttribute(k: string, v: string) { writes++; this.attrs[k] = v; if (k === 'class') this.classes = new Set(v.split(' ')); }
  addEventListener(k: string, f: () => void) { this.on[k] = f; }
  append(...kids: (Fake | string)[]) { writes++; this.kids.push(...kids); }
  get hidden() { return this.off; }
  set hidden(v: boolean) { writes++; this.off = v; }
  get textContent(): string { return this.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); }
  set textContent(v: string) { writes++; this.kids = [v]; }
  classList = { toggle: (c: string, on: boolean) => { writes++; if (on) this.classes.add(c); else this.classes.delete(c); } };
  style = { setProperty: (k: string, v: string) => { writes++; this.styles[k] = v; } };
  all(): Fake[] { return [this, ...this.kids.flatMap((k) => (typeof k === 'string' ? [] : k.all()))]; }
  /** What can be read: the texts that are not hidden. */
  seen(): string[] { return this.off ? [] : this.kids.flatMap((k) => (typeof k === 'string' ? (k ? [k] : []) : k.seen())); }
  /** Everything that shows, with styles and classes. */
  look(): unknown { return this.off ? null : [this.tag, [...this.classes].sort(), this.styles, this.kids.map((k) => (typeof k === 'string' ? k : k.look()))]; }
  find(name: string): Fake { return this.all().find((n) => n.attrs['data-test'] === name || n.classes.has(name))!; }
}
beforeEach(() => { vi.stubGlobal('document', { createElement: (tag: string) => new Fake(tag) }); });

const LABELS = { a: 'A', b: 'B', x: 'X', y: 'Y', l: 'L1', r: 'R1' };
const messes = (...lie: Mess[]) => Object.fromEntries(MESS_LIST.map((m) => [m, lie.includes(m)])) as Record<Mess, boolean>;
const game = (o: Partial<FamilyState> = {}): FamilyState => ({
  left: 80, happy: 50, rush: false, parent: 'mommy', baby: { x: 1.5, z: -1.6, does: 'still' }, adult: { x: -2, z: 1.7, does: 'still' }, messes: messes(),
  progress: { baby: 0, adult: 0 }, wait: { scoot: 0, boo: 0, rattle: 0 }, rattle: null, said: null, winner: null, ...o,
});
function hud() {
  const h = familyHud(), node = h.node as unknown as Fake;
  return { node, show(s: FamilyState, role: Role) { h.update(s, role, LABELS); return node.seen().join(' | '); } };
}
const shown = (s: FamilyState, role: Role) => hud().show(s, role);
const under = (p: keyof typeof PIECES): Spot => ({ x: PIECES[p].x, z: PIECES[p].z });
const PLANT = { x: 0.9, z: -2.7 };

test('the meter, the clock and the rush', () => {
  const h = hud();
  expect(h.show(game({ happy: 30 }), 'baby')).toContain('1:20');
  expect(h.node.find('family-bar-fill').styles['left']).toBe('30%');
  expect(h.show(game(), 'baby')).not.toContain('Bedtime rush!');
  expect(h.show(game({ left: 29.2, rush: true }), 'baby')).toMatch(/Bedtime rush!.*0:30/);
});

test('the goal stands there for the first six seconds only', () => {
  expect(shown(game({ left: 119 }), 'baby')).toContain('You are the baby! Make a mess. Then hide from Mommy!');
  expect(shown(game({ left: 119, parent: 'daddy' }), 'parent')).toContain('You are Daddy! Catch the baby.');
  expect(shown(game({ left: 113 }), 'baby') + shown(game({ left: 113 }), 'parent')).not.toContain('You are');
});

test('the baby reads what it can do now', () => {
  expect(shown(game(), 'baby')).toMatch(/Find a place.*R1 \| Scoot!.*X \| Throw the rattle/);
  expect(shown(game(), 'baby')).not.toContain('Hold');
  const at = { ...PLANT, does: 'still' } as const;
  expect(shown(game({ baby: at }), 'baby')).toContain('A | Hold | Dig up the plant');
  expect(shown(game({ baby: at, messes: messes('plant') }), 'baby')).not.toContain('Dig up');
  const h = hud();
  expect(h.show(game({ baby: { ...PLANT, does: 'mess' }, progress: { baby: 0.4, adult: 0 } }), 'baby')).toContain('Keep holding!');
  expect(h.node.find('family-do-main').find('family-do-fill').styles['width']).toBe('40%');
  h.show(game({ wait: { scoot: 2, boo: 0, rattle: 0 } }), 'baby');
  expect(h.node.find('family-do-left').find('family-do-ring').styles['--wait']).toBe('50%');
  const carried = shown(game({ parent: 'daddy', baby: { ...PLANT, does: 'caught' }, adult: { ...PLANT, does: 'carry' } }), 'baby');
  expect(carried).toMatch(/Daddy has you!.*Mash the buttons!/);
  expect(carried).not.toContain('Scoot');
  expect(shown(game({ baby: { ...PLANT, does: 'seated' } }), 'baby')).not.toContain('Scoot');
});

test('a hidden baby is told of the giggle that is coming, and each place starts anew', () => {
  const h = hud(), at = (left: number, p: 'table' | 'sofa', does: 'still' | 'giggle' = 'still') => h.show(game({ left, baby: { ...under(p), does } }), 'baby');
  expect(at(80, 'table')).toContain('You are hidden. Shhh!');
  expect(at(74.9, 'table')).toContain('A giggle is coming!');
  expect(at(74, 'sofa')).toContain('You are hidden. Shhh!');
  expect(at(67, 'sofa', 'giggle')).toContain('you giggled!');
  expect(at(66, 'sofa')).toContain('You are hidden. Shhh!');
});

test('the parent reads what can be done now', () => {
  const near = { x: 1.5, z: -1, does: 'walk' } as const;
  expect(shown(game({ adult: near }), 'parent')).toMatch(/A \| Grab the baby!.*Y \| Peek-a-boo!/);
  // The baby comes first, then the mess.
  const mess = game({ adult: { ...PLANT, does: 'still' }, messes: messes('plant') });
  expect(shown(mess, 'parent')).toContain('A | Hold | Clean it up');
  expect(shown({ ...mess, baby: { ...PLANT, does: 'still' } }, 'parent')).toMatch(/^(?!.*Clean it up).*Grab the baby!/);
  expect(shown(game({ adult: { ...PLANT, does: 'clean' } }), 'parent')).toContain('Keep holding!');
  expect(shown(game({ baby: { ...PLANT, does: 'caught' }, adult: { ...PLANT, does: 'carry' } }), 'parent')).toContain('Bring the baby to the high chair!');
  expect(shown(game({ adult: { ...near, does: 'slip' } }), 'parent')).not.toContain('Grab');
  // In the high chair it cannot be grabbed again.
  expect(shown(game({ adult: near, baby: { x: 1.5, z: -1.6, does: 'seated' } }), 'parent')).not.toContain('Grab');
});

test('every hiding piece can be looked under, all alike, along its whole edge', () => {
  for (const [spot, name] of [[{ x: 0, z: 1.5 }, 'table'], [{ x: 2.2, z: -1.6 }, 'sofa'], [{ x: -3.4, z: 1.6 }, 'crib'], [{ x: -2.6, z: -0.8 }, 'bench']] as const)
    expect(shown(game({ adult: { ...spot, does: 'still' } }), 'parent')).toContain(`B | Look under the ${name}`);
  expect(shown(game({ adult: { x: 1.9, z: -3, does: 'still' } }), 'parent')).not.toContain('Look under the');
});

test('the parent\'s display is the same wherever a hidden baby is, and however it got there', () => {
  const adults: Spot[] = [{ x: 0, z: 1.3 }, { x: 2.3, z: -0.6 }, { x: -3.4, z: 1.7 }, { x: -2.8, z: 0 }, { x: 0.9, z: -2.5 }];
  for (const does of ['still', 'crawl', 'giggle'] as const)
    for (const adult of adults) for (const doing of ['still', 'walk', 'peek', 'clean', 'boo'] as const) {
      const looks = (['table', 'sofa', 'crib', 'bench'] as const).map((p, i) => {
        const h = hud();
        // What only the baby may know differs as well.
        h.show(game({ adult: { ...adult, does: doing }, baby: { ...under(p), does }, messes: messes('plant'), progress: { baby: i / 5, adult: 0.5 }, wait: { scoot: i, boo: 1, rattle: i } }), 'parent');
        return h.node.look();
      });
      for (const l of looks) expect(l).toEqual(looks[0]);
      expect(JSON.stringify(looks[0])).not.toContain('Grab');
    }
});

test('what just happened is told to each side in its own words, and goes away', () => {
  for (const what of SAID_LIST) {
    const s = game({ said: { n: 1, what } }), baby = hud(), parent = hud();
    baby.show(s, 'baby');
    parent.show(s, 'parent');
    const a = baby.node.find('family-said'), b = parent.node.find('family-said');
    expect(a.seen()[0]).not.toBe(b.seen()[0]);
    expect(a.seen()[1]).toBe(POINTS[what] < 0 ? `+${-POINTS[what]}` : `${-POINTS[what]}`);
    expect(a.classes.has('family-bad')).toBe(!b.classes.has('family-bad'));
  }
  const h = hud();
  expect(h.show(game({ said: { n: 1, what: 'mess' } }), 'baby')).toContain('What a mess!');
  expect(h.show(game({ left: 77, said: { n: 1, what: 'mess' } }), 'baby')).not.toContain('What a mess!');
  expect(h.show(game({ left: 76, said: { n: 2, what: 'mess' } }), 'baby')).toContain('What a mess!');
  // The next game counts from the start again.
  expect(h.show(game({ left: 119, said: { n: 2, what: 'mess' } }), 'baby')).toContain('What a mess!');
});

const visit = (o: Partial<VisitSeen> = {}): VisitSeen => ({ phase: 'play', role: 'parent', state: game(), name: '', waiting: null, ...o });
function view() {
  const chosen: string[] = [], v = visitView({ choose: (r, p) => chosen.push(`${r} ${p}`), again: () => chosen.push('again'), leave: () => chosen.push('leave') });
  const node = v.node as unknown as Fake;
  node.hidden = false;
  return { node, chosen, show(s: VisitSeen, prize = false) { v.update(s, prize, LABELS, 'Esc'); return node.seen().join(' | '); } };
}

test('nothing is written to the page while nothing changes', () => {
  const states: VisitSeen[] = [
    visit({ phase: 'choose', state: null }), visit({ name: 'Rider' }), visit({ role: 'baby' }), visit({ role: 'baby', state: game({ baby: { ...under('table'), does: 'still' } }) }),
    visit({ state: game({ said: { n: 3, what: 'found' }, adult: { x: 1, z: 2, does: 'carry' }, baby: { x: 1, z: 2, does: 'caught' } }) }),
    visit({ phase: 'over', state: game({ winner: 'baby' }) }), visit({ phase: 'carried', name: 'Rider' }),
  ];
  const v = view();
  for (const s of states) {
    v.show(s);
    const before = writes;
    for (let i = 0; i < 5; i++) v.show(s);
    expect(writes).toBe(before);
  }
});

test('three cards, each with its button', () => {
  const v = view(), text = v.show(visit({ phase: 'choose', state: null }));
  expect(text).toMatch(/Catch That Baby!.*Baby.*\| A \|.*Mommy.*\| B \|.*Daddy.*\| X/);
  for (const n of ['baby', 'mommy', 'daddy']) v.node.find(`family-${n}`).on['click']!();
  expect(v.chosen).toEqual(['baby mommy', 'parent mommy', 'parent daddy']);
});

test('a controller with shapes has them drawn', () => {
  const h = familyHud(), node = h.node as unknown as Fake;
  h.update(game({ baby: { ...PLANT, does: 'still' } }), 'baby', { ...LABELS, a: 'Cross' });
  expect(node.find('family-do-main').find('family-do-key').attrs['data-key']).toBe('Cross');
});

test('whoever joins sees only the parts still free, and who is waiting', () => {
  const cards = (v: ReturnType<typeof view>) => ['baby', 'mommy', 'daddy'].filter((n) => !v.node.find(`family-${n}`).hidden);
  const v = view();
  expect(v.show(visit({ phase: 'choose', state: null, waiting: { name: 'Rider', home: { role: 'baby', parent: 'mommy' } } }))).toContain('Rider is the baby.');
  expect(cards(v)).toEqual(['mommy', 'daddy']);
  expect(v.show(visit({ phase: 'choose', state: null, waiting: { name: 'Rider', home: { role: 'parent', parent: 'daddy' } } }))).toContain('Rider is Daddy. You can be the baby!');
  expect(cards(v)).toEqual(['baby']);
  v.show(visit({ phase: 'choose', state: null }));
  expect(cards(v)).toEqual(['baby', 'mommy', 'daddy']);
});

test('the end: who won, where the meter stopped, the prize, and what to press', () => {
  const v = view(), over = (winner: Role, role: Role, prize = false) => v.show(visit({ phase: 'over', role, state: game({ parent: 'daddy', happy: 61.6, winner }) }), prize);
  expect(over('parent', 'parent', true)).toMatch(/Daddy wins!.*You did it!.*stopped at 62.*You won the baby!.*A \| Play again.*B \| Back to the bike/);
  const lost = over('baby', 'parent');
  expect(lost).toMatch(/The baby wins!.*Good try!/);
  expect(lost).not.toMatch(/You won the baby|Grab|Look under/);
});

test('the other player is named with their part, and the ride along stays as it was', () => {
  const v = view();
  expect(v.show(visit({ name: 'Rider' }))).toContain('Rider is the baby');
  expect(v.show(visit({ name: 'Rider', role: 'baby', state: game({ parent: 'daddy' }) }))).toContain('Rider is Daddy');
  expect(v.show(visit({ phase: 'carried', role: 'baby', name: 'Rider' }))).toMatch(/^You are on the bike with Rider!.*B: hop off/);
});
