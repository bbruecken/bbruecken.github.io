/**
 * What stands on the screen while "Catch That Baby!" is played: the meter and the clock on top, and at the bottom only
 * what can be done right now. The middle stays free for the room. Writes to the page only when something changes.
 */
import { el } from '../lab/dom.ts';
import {
  DURATION, GIGGLES_AFTER, HIDES, hiddenUnder, inSight, MESS_LIST, MESSES, PIECES, POINTS, REACH, WAITS,
  type FamilyButton, type FamilyState, type Mess, type Parent, type PieceName, type Role, type SaidWhat, type Spot,
} from './house.ts';
import './family.css';

export type Labels = Readonly<Record<FamilyButton, string>>;

/** How long the goal stands there at the start, and how long a word about what just happened, s of the game. */
const HINT = 6, SAID = 2.4;
/** The baby is told so long before it must giggle, s, and when the grown-up is this near, m. */
const SOON = 2.5, CLOSE = 1.8;

export const WHO: Readonly<Record<Parent, string>> = { mommy: 'Mommy', daddy: 'Daddy' };

const MAKE: Readonly<Record<Mess, string>> = {
  flour: 'Spill the flour', paint: 'Splash the paint', paper: 'Pull the paper',
  toys: 'Dump the toys', plant: 'Dig up the plant', laundry: 'Throw the laundry',
};
const LOOK: Readonly<Record<(typeof HIDES)[number], string>> = {
  table: 'Look under the table', sofa: 'Look under the sofa', crib: 'Look under the crib', bench: 'Look under the bench',
};

/** Every sentence with the grown-up in it, made once for each of them. */
const words = (who: string) => ({
  who,
  hint: {
    baby: `You are the baby! Make a mess. Then hide from ${who}!`,
    parent: `You are ${who}! Catch the baby. Clean up the mess!`,
  },
  has: `${who} has you! Get away!`,
  near: `${who} is close! Crawl away!`,
  fell: `${who} slipped! Go, go, go!`,
  /** What just happened: happy for one, teasing for the other. */
  said: {
    mess: { baby: 'What a mess! Ha ha!', parent: 'Uh-oh! A big mess!' },
    cleaned: { baby: `${who} cleaned it up!`, parent: 'All clean! Good job!' },
    caught: { baby: `${who} got you!`, parent: 'You got the baby!' },
    seated: { baby: 'Snack time! Open wide!', parent: 'Yum! Snack time!' },
    wriggled: { baby: 'You got away!', parent: 'Oops! The baby got away!' },
    found: { baby: `${who} found you!`, parent: 'You found the baby!' },
    nobody: { baby: `Hee hee! ${who} missed you!`, parent: 'Nobody here! Only dust!' },
    boo: { baby: 'Peek-a-boo! Hee hee!', parent: 'The baby is laughing!' },
    slipped: { baby: `Ha ha! ${who} slipped!`, parent: 'Whoops! You slipped!' },
    hidden: { baby: 'Good hiding!', parent: 'Hmm. Where is that baby?' },
  } satisfies Record<SaidWhat, Record<Role, string>>,
});
const WORDS = { mommy: words(WHO.mommy), daddy: words(WHO.daddy) };

/** Made once, so that a frame makes no strings. */
const PERCENT: readonly string[] = Array.from({ length: 101 }, (_, i) => `${i}%`);
const percent = (share: number): string => PERCENT[Math.round(100 * Math.min(1, Math.max(0, share)))] ?? '0%';

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const apart = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);

/** The nearest mess spot in reach where a mess lies, or where there is none yet. */
function messNear(s: FamilyState, p: Spot, lies: boolean): Mess | null {
  let best: Mess | null = null, d: number = REACH.mess;
  for (const m of MESS_LIST) {
    const to = apart(p, MESSES[m]);
    if (s.messes[m] === lies && to <= d) { best = m; d = to; }
  }
  return best;
}

/** From the edge of a piece, not its center: the sofa is long. */
const beside = (p: Spot, name: PieceName): number => {
  const s = PIECES[name];
  return Math.hypot(Math.max(0, Math.abs(p.x - s.x) - s.w / 2), Math.max(0, Math.abs(p.z - s.z) - s.d / 2));
};

/** The nearest piece to look under. Never asks where the baby is. */
function pieceNear(p: Spot): (typeof HIDES)[number] | null {
  let best: (typeof HIDES)[number] | null = null, d: number = REACH.peek;
  for (const n of HIDES) {
    const to = beside(p, n);
    if (to <= d) { best = n; d = to; }
  }
  return best;
}

/** Sets a text, and only when it is another one. */
function texter(node: HTMLElement): (text: string) => void {
  let last = '';
  return (text) => { if (text !== last) node.textContent = last = text; };
}
/** The name of a button. The shapes of a PlayStation controller are drawn (family.css): who learns to read knows those first. */
export function keyer(node: HTMLElement): (label: string) => void {
  let last = '';
  return (label) => {
    if (label === last) return;
    node.textContent = last = label;
    node.setAttribute('data-key', label);
  };
}
function classer(node: HTMLElement, name: string): (on: boolean) => void {
  let last = false;
  return (on) => { if (on !== last) node.classList.toggle(name, (last = on)); };
}
export function shower(node: HTMLElement): (on: boolean) => void {
  let last = false;
  node.hidden = true;
  return (on) => { if (on !== last) node.hidden = !(last = on); };
}
function styler(node: HTMLElement, name: string): (value: string) => void {
  let last = '';
  return (value) => { if (value !== last) node.style.setProperty(name, (last = value)); };
}

/** One thing to press: its label with a ring for the wait, what it does, and a bar while it is being done. */
function makePrompt(place: string) {
  const key = el('span', { class: 'family-do-key' }), ring = el('span', { class: 'family-do-ring' }, key);
  const word = el('span', { class: 'family-do-word' }), hold = el('span', { class: 'family-do-hold' }, 'Hold');
  const fill = el('span', { class: 'family-do-fill' });
  const node = el('div', { class: `family-do family-do-${place}` }, fill, ring, hold, word);
  const show = shower(node), showKey = shower(ring), showHold = shower(hold);
  const setKey = keyer(key), setWord = texter(word), wait = styler(ring, '--wait'), done = styler(fill, 'width');
  const cooling = classer(node, 'family-waits'), mash = classer(node, 'family-mash');
  return {
    node,
    hide: () => show(false),
    /** `label` null: any button will do, as often as you can. */
    set(label: string | null, text: string, o: { hold?: boolean; wait?: number; done?: number }): void {
      showKey(label !== null);
      if (label !== null) setKey(label);
      mash(label === null);
      setWord(text);
      showHold(o.hold ?? false);
      // Never an empty ring while there is still something to wait for.
      const left = o.wait ?? 0;
      wait(left > 0 ? percent(Math.max(0.01, left)) : '0%');
      cooling(left > 0);
      done(percent(o.done ?? 0));
      show(true);
    },
  };
}

export function familyHud(): { node: HTMLElement; update(state: FamilyState, role: Role, labels: Labels): void } {
  const fill = el('div', { class: 'family-bar-fill' }), cover = styler(fill, 'left');
  const left = el('span', { class: 'family-side' }), right = el('span', { class: 'family-side' });
  const meter = el('div', { class: 'family-meter' },
    el('div', { class: 'family-end-of' }, el('span', { class: 'family-face' }, '\u{1F622}'), left),
    el('div', { class: 'family-bar' }, fill, el('div', { class: 'family-bar-mid' })),
    el('div', { class: 'family-end-of' }, el('span', { class: 'family-face' }, '\u{1F604}'), right));
  const time = el('div', { class: 'family-clock' });
  const rush = el('div', { class: 'family-rush-tag' }, 'Bedtime rush!');
  const saidWord = el('span'), saidPoints = el('span', { class: 'family-said-points' });
  const said = el('div', { class: 'family-said' }, saidWord, saidPoints);
  const lineWord = el('div'), lineFill = el('div', { class: 'family-line-fill' });
  const lineBar = el('div', { class: 'family-line-bar' }, lineFill);
  const line = el('div', { class: 'family-line' }, lineWord, lineBar);
  // Each has its own place, so that one that comes or goes does not push the others about.
  const side = makePrompt('left'), main = makePrompt('main'), extra = makePrompt('right');
  const bottom = el('div', { class: 'family-bottom' }, line, el('div', { class: 'family-dos' }, side.node, main.node, extra.node));
  const node = el('div', { class: 'family-hud' }, el('div', { class: 'family-top' }, rush, meter, time), said, bottom);

  const setLeft = texter(left), setRight = texter(right), setTime = texter(time), setSaid = texter(saidWord), setPoints = texter(saidPoints);
  const showRush = shower(rush), rushing = classer(time, 'family-rush'), showSaid = shower(said), sad = classer(said, 'family-bad');
  const showLine = shower(line), setLine = texter(lineWord), urgent = classer(line, 'family-urgent');
  const showBar = shower(lineBar), setBar = styler(lineFill, 'width'), showBottom = shower(bottom);

  let seconds = -1, before = 0, saidN = -1, saidAt = 0;
  /** Under what the baby is and since when, for the giggle that is coming. */
  let under: PieceName | null = null, underAt = 0;

  /** The one line above the buttons. `bar`: a share from 0 to 1, or below 0 for none. */
  function say(text: string, hurry = false, bar = -1): void {
    setLine(text);
    urgent(hurry);
    showBar(bar >= 0);
    if (bar >= 0) setBar(percent(bar));
    showLine(text !== '');
  }

  function forBaby(s: FamilyState, labels: Labels): void {
    const w = WORDS[s.parent], { does } = s.baby;
    const now = hiddenUnder(s.baby);
    // Each new hiding place starts the count anew, and so does the giggle itself.
    if (now !== under || does === 'giggle') { under = now; underAt = s.left; }

    if (does === 'caught') {
      say(w.has, true);
      side.hide();
      extra.hide();
      return main.set(null, 'Mash the buttons!', { done: s.progress.baby });
    }
    if (does === 'seated' || does === 'laugh') {
      side.hide();
      main.hide();
      extra.hide();
      return say(does === 'seated' ? 'Yum, yum! You can go soon.' : 'Hee hee! You have to laugh!');
    }
    side.set(labels.r, 'Scoot!', { wait: s.wait.scoot / WAITS.scoot });
    extra.set(labels.x, 'Throw the rattle', { wait: s.wait.rattle / WAITS.rattle });
    const mess = messNear(s, s.baby, false);
    if (does === 'mess') main.set(labels.a, 'Keep holding!', { done: s.progress.baby });
    else if (mess) main.set(labels.a, MAKE[mess], { hold: true });
    else main.hide();

    if (does === 'giggle') return say('Oops, you giggled! Crawl away!', true);
    if (now) {
      const hid = underAt - s.left, soon = GIGGLES_AFTER - hid < SOON;
      return say(soon ? 'A giggle is coming! Crawl away!' : 'You are hidden. Shhh!', soon, hid / GIGGLES_AFTER);
    }
    if (s.left > DURATION - HINT) return say(w.hint.baby);
    if (s.adult.does === 'slip') return say(w.fell);
    if (apart(s.baby, s.adult) < CLOSE) return say(w.near, true);
    say(mess || does === 'mess' ? '' : 'Find a place to make a mess!');
  }

  /** Nothing here may tell where a hidden baby is: its place counts only while it is out in the open. */
  function forParent(s: FamilyState, labels: Labels): void {
    const w = WORDS[s.parent], { does } = s.adult;
    const busy = does === 'carry' || s.baby.does === 'caught' || does === 'slip' || does === 'boo';
    // A giggle shows the baby too, but under there it can only be looked for: no button may measure the way to it.
    const seen = inSight(s), free = hiddenUnder(s.baby) === null && s.baby.does !== 'seated' && s.baby.does !== 'caught';
    const far = free ? apart(s.adult, s.baby) : Infinity;
    const piece = pieceNear(s.adult);

    if (does === 'peek') side.set(labels.b, 'Looking...', { done: s.progress.adult });
    else if (piece && !busy && does !== 'clean') side.set(labels.b, LOOK[piece], {});
    else side.hide();

    if (does === 'clean') main.set(labels.a, 'Keep holding!', { done: s.progress.adult });
    else if (busy || does === 'peek') main.hide();
    else if (far <= REACH.grab) main.set(labels.a, 'Grab the baby!', {});
    else if (messNear(s, s.adult, true)) main.set(labels.a, 'Clean it up', { hold: true });
    else main.hide();

    if (!busy && does !== 'peek' && does !== 'clean' && far <= REACH.boo && s.baby.does !== 'laugh')
      extra.set(labels.y, 'Peek-a-boo!', { wait: s.wait.boo / WAITS.boo });
    else extra.hide();

    if (does === 'carry' || s.baby.does === 'caught') {
      const loose = s.progress.baby > 0.5;
      return say(loose ? 'Hurry! The baby is getting loose!' : 'Bring the baby to the high chair!', loose, s.progress.baby);
    }
    if (does === 'slip') return say('Whoa! Slippery!');
    if (does === 'boo') return say('Peek-a-boo!');
    if (s.left > DURATION - HINT) return say(w.hint.parent);
    if (s.baby.does === 'seated') return say('The baby has a snack. Clean up now!');
    if (s.baby.does === 'giggle') return say('Hee hee! Did you hear that?', true);
    if (seen) return say('Catch that baby!');
    say(s.rattle ? 'Rattle, rattle! Is the baby there?' : 'Where is the baby? Look under things!');
  }

  return {
    node,
    update(state, role, labels) {
      // The clock went up: another game has begun.
      if (state.left > before + 0.6) { saidN = -1; under = null; }
      before = state.left;

      const w = WORDS[state.parent];
      cover(percent(state.happy / 100));
      setLeft(role === 'baby' ? 'You' : 'Baby');
      setRight(role === 'baby' ? w.who : 'You');
      const s = Math.max(0, Math.ceil(state.left));
      if (s !== seconds) setTime(clock((seconds = s)));
      const playing = state.winner === null;
      showRush(state.rush && playing);
      rushing(state.rush);

      const n = state.said?.n ?? -1;
      if (n !== saidN) {
        saidN = n;
        saidAt = state.left;
        if (state.said) {
          const { what } = state.said, mine = role === 'parent' ? POINTS[what] : -POINTS[what];
          setSaid(w.said[what][role]);
          // Counted for the one who reads it: plus pulls the meter to their own side.
          setPoints(mine > 0 ? `+${mine}` : `${mine}`);
          sad(mine < 0);
        }
      }
      showSaid(playing && state.said !== null && saidAt - state.left < SAID);

      showBottom(playing);
      if (!playing) return;
      if (role === 'baby') forBaby(state, labels);
      else forParent(state, labels);
    },
  };
}
