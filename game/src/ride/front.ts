/** The front page: ride solo, ride together or development, and one clear step at a time after that. */
import { el, setText } from '../lab/dom.ts';
import { installButton } from './install.ts';
import { changePlayer, hostPlayer } from './player-store.ts';

export type View = 'home' | 'solo' | 'together' | 'paused' | 'settings' | 'tricks' | 'leaderboard' | 'tour' | 'feedback' | 'development';

export interface FrontActions {
  /** A ride is waiting behind the menu. */
  riding(): boolean;
  room(): 'none' | 'joining' | 'joined';
  /** There is something to do before riding: get ready for a race, or choose the game. */
  waits(): boolean;
  /** A race is being waited for. */
  race(): boolean;
  /** What joining comes to: starting a game where nobody rides, or joining the one that is on. */
  offer(): 'start' | 'join';
  join(): void;
  leave(): void;
  ride(): void;
  restart(): void;
  /** Ends the ride and puts the bike back on the line. */
  quit(): void;
  /** Moves to the Ready button, if there is one. */
  ready(): void;
  /** The leaderboard is opened. */
  leaders(): void;
  /** The Grand Tour is opened. */
  tour(): void;
  /** The page for feedback is opened. */
  feedback(): void;
}
type Piece = HTMLElement | '';
export interface FrontPieces {
  notes: Piece[]; career: HTMLElement; maps: HTMLElement; modes: HTMLElement; rival: HTMLElement;
  you: HTMLElement; room: HTMLElement; settings: Piece[]; tricks: Piece[]; leaderboard: HTMLElement; tour: HTMLElement; feedback: HTMLElement; development: Piece[];
}

const TITLES: Record<View, string> = {
  home: 'MotoX', solo: 'Ride solo', together: 'Ride together', paused: 'Paused', settings: 'Settings', tricks: 'Tricks', leaderboard: 'Leaderboard', tour: 'Grand Tour', feedback: 'Feedback and ideas', development: 'Development',
};

/** Pages one goes back from to wherever one was. */
const aside = (v: View) => v === 'settings' || v === 'tricks' || v === 'leaderboard' || v === 'tour' || v === 'feedback';

export function frontPage(act: FrontActions, pieces: FrontPieces) {
  let view: View = 'home';
  /** Where Back leads from the settings. */
  let before: View = 'home';
  /** Join was pressed: off they go as soon as they are in. */
  let joining = false;

  const button = (label: string, test: string, click: () => void, type = '') =>
    el('button', { type: 'button', class: type, 'data-test': test, click }, label);
  const door = (label: string, text: string, test: string, click: () => void, type = '') =>
    el('button', { type: 'button', class: `door ${type}`, 'data-test': test, click }, el('strong', {}, label), el('span', {}, text));

  const title = el('h2', {});
  const why = el('p', { class: 'why', role: 'status' });
  /** A browser keeps a controller back until a button is pressed, and Chrome on a Mac sometimes until it is restarted. */
  const noPad = el('p', { class: 'no-pad', role: 'status', hidden: '', 'data-test': 'no-pad' },
    el('strong', {}, 'No controller found.'), ' Turn it on, click here and press a button on it. Still nothing? Quit the browser completely ' +
    '(Cmd+Q on a Mac) and open the game again. The keyboard works too.');
  const tricks = button('Tricks', 'open-tricks', () => show('tricks'));
  const leaders = button('Leaderboard', 'open-leaderboard', () => {
    show('leaderboard');
    act.leaders();
  });
  const tour = button('Grand Tour', 'open-tour', () => {
    act.tour();
    show('tour');
  });
  const settings = button('Settings', 'open-settings', () => show('settings'));
  const back = button('Back', 'menu-back', () => goBack());
  back.dataset.back = '';

  const solo = door('Ride solo', 'Pick a track and ride. Beat your own best laps.', 'solo', () => {
    if (act.room() !== 'none') act.leave();
    show('solo');
  });
  const doors = el('div', { class: 'doors' }, solo,
    door('Ride together', 'Start a game or join the one at home: free ride or race.', 'together', () => show('together')),
    door('Development', 'Tuning, recordings, replays and what is new.', 'development', () => show('development'), 'quiet'));

  const go = button('Ride', 'go', () => {
    if (view !== 'together' || act.room() === 'joined') return act.ride();
    if (act.room() === 'joining') return;
    joining = true;
    act.join();
    refresh();
  }, 'go');
  const rest = el('div', { class: 'doors rest' },
    button('Start over', 'restart', () => act.restart()),
    button('Change track or help', 'change-track', () => show('solo')),
    button('Main menu', 'main-menu', () => {
      act.quit();
      show('home');
    }));
  const say = el('p', { class: 'install' }, button('Send feedback or an idea', 'open-feedback', () => {
    show('feedback');
    act.feedback();
  }));
  const heading = (text: string) => el('h3', {}, text);
  const track = el('div', {}, heading('Track'), pieces.maps);
  const help = el('div', {}, heading('How much help'), pieces.modes);
  const ride = el('div', { class: 'row' }, go, pieces.rival);
  const player = hostPlayer();
  const me = player && el('p', { class: 'install' }, button(`Riding as ${player.name}. Not you?`, 'change-player', changePlayer));
  const pages: [readonly View[], HTMLElement][] = [
    [['home'], doors], ...(me ? [[['home'], me] as [readonly View[], HTMLElement]] : []), [['home'], installButton()],
    [['together'], el('div', {}, pieces.you)], [['together'], pieces.room],
    [['solo'], track], [['solo', 'together'], help],
    [['solo', 'together', 'paused'], ride], [['paused'], rest],
    [['home', 'solo', 'together', 'paused'], pieces.career], ...(player ? [[['home', 'together', 'paused'], say] as [readonly View[], HTMLElement]] : []),
    [['settings'], el('div', { class: 'page' }, ...pieces.settings)],
    [['tricks'], el('div', { class: 'page' }, ...pieces.tricks)],
    [['leaderboard'], pieces.leaderboard],
    [['tour'], pieces.tour],
    [['feedback'], pieces.feedback],
    [['development'], el('div', { class: 'page' }, ...pieces.development)],
  ];
  const node = el('div', { class: 'panel sheet front' },
    el('div', { class: 'front-head' }, title, tour, leaders, tricks, settings, back), noPad, why, ...pieces.notes, ...pages.map((p) => p[1]));

  function refresh(): void {
    setText(title, TITLES[view]);
    const sub = aside(view) || view === 'development';
    tour.hidden = tricks.hidden = settings.hidden = sub;
    // Only a host that keeps players knows how the others do.
    leaders.hidden = sub || !player;
    // On these two there is nothing to go back to: the ride goes on, or the first page is this one.
    back.hidden = view === 'home' || view === 'paused';
    pieces.rival.hidden = view !== 'solo';
    ride.classList.toggle('stays', view === 'solo');
    const room = act.room();
    // Who you are is settled before riding; after that the menu is about the room.
    pieces.you.hidden = view !== 'together' || (room === 'joined' && act.riding());
    setText(go, view === 'together' && room !== 'joined' ? (room === 'joining' ? 'One moment…' : act.offer() === 'start' ? 'Start the game' : 'Join')
      : act.riding() ? 'Resume' : view === 'together' && act.race() ? 'Warm up' : 'Ride');
  }
  function focus(): void {
    // Solo, Ride is always in sight: the page stays at its top, where the tracks are.
    (view === 'home' ? solo : go.checkVisibility() ? go : back).focus({ preventScroll: view === 'solo' });
  }
  function show(next: View): void {
    if (aside(next)) before = view;
    joining = false;
    setText(why, '');
    view = next;
    for (const [views, page] of pages) page.hidden = !views.includes(view);
    refresh();
    node.scrollTop = 0;
    focus();
  }
  /** One step back. From a paused ride that is the ride itself; from the first page it is nothing. */
  function goBack(): void {
    if (view === 'home') return;
    if (aside(view)) return show(before);
    if (view === 'paused') return act.ride();
    show(act.riding() && act.room() === 'none' ? 'paused' : 'home');
  }

  return {
    node, show, focus, refresh,
    /** For Esc and Options, which also lead back to a ride with the others. */
    back(): void {
      if (view === 'together' && act.riding() && act.room() === 'joined') act.ride();
      else goBack();
    },
    /** The menu has opened over a ride. */
    paused(reason: string): void {
      show(act.room() === 'none' ? 'paused' : 'together');
      setText(why, reason);
      act.ready();
    },
    /** Once a frame while the menu is open: the room changes by itself. */
    frame(pad: boolean): void {
      refresh();
      // Over plain http the browser holds it back for good, and the page to ride together says what to do.
      noPad.hidden = pad || !window.isSecureContext || !(view === 'home' || view === 'solo' || view === 'together' || view === 'paused');
      if (!joining || act.room() === 'joining') return;
      joining = false;
      if (act.room() !== 'joined') return;
      if (act.waits()) act.ready();
      else act.ride();
    },
  };
}
