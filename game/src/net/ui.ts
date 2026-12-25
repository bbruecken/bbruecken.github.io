/** The multiplayer panel in the menu, and what is shown over the ride. */
import { el, setText } from '../lab/dom.ts';
import type { Online, Row } from './online.ts';
import { getMap, MAPS } from '../maps/index.ts';
import type { Mode } from './protocol.ts';
import './styles.css';

const STORE = 'moto.net';
export const COLOURS: readonly (readonly [string, number])[] = [
  ['Red', 0xd9372c], ['Orange', 0xf07a13], ['Yellow', 0xe8c11c], ['Green', 0x2f9e44],
  ['Teal', 0x1f8a8b], ['Blue', 0x2463c9], ['Purple', 0x7b3fb5], ['Pink', 0xd6438c],
];
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

interface Remembered { name: string; colour: number; address: string }

function recall(): Remembered {
  const out = { name: '', colour: COLOURS[Math.floor(Math.random() * COLOURS.length)]![1], address: '' };
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Partial<Remembered>;
    if (typeof s.name === 'string') out.name = s.name.slice(0, 16);
    if (COLOURS.some((c) => c[1] === s.colour)) out.colour = s.colour!;
    if (typeof s.address === 'string') out.address = s.address.slice(0, 80);
  } catch {
    // Storage blocked: start fresh.
  }
  return out;
}

/**
 * Who this tab is: the same after a reload or a dropped line. The page the host
 * app opens (`#join`) is the same player in any tab, so opening the app again
 * does not add a second one.
 */
export function playerKey(): string {
  let key = '';
  const store = () => (location.hash === '#join' ? localStorage : sessionStorage);
  const at = location.hash === '#join' ? `${STORE}.key` : STORE;
  try {
    key = store().getItem(at) ?? '';
  } catch {
    // Blocked: a new one each time.
  }
  if (!key) {
    // Not `randomUUID`, which pages served over plain http do not have.
    key = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    try {
      store().setItem(at, key);
    } catch {
      // As above.
    }
  }
  return key;
}

export const clockText = (s: number): string => {
  const t = Math.max(0, s);
  return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
};
const signed = (s: number) => `${s > 0 ? '+' : '−'}${Math.abs(s).toFixed(1)} s`;

/** `onColour` is told the player's colour and name at once and whenever they change. */
export function onlineUi(net: Online, onColour: (who: { name: string; colour: number }) => void = () => {}) {
  const saved = recall();
  // The MotoX app serves the page as well, but has no room to join.
  const served = location.protocol.startsWith('http') && !document.querySelector('meta[name="moto-play"]');
  const name = el('input', { type: 'text', maxlength: '16', 'data-test': 'net-name', placeholder: 'Your name', autocomplete: 'off' });
  name.value = saved.name;
  const colour = el('select', { 'data-test': 'net-colour' },
    ...COLOURS.map(([label, value]) => el('option', { value: String(value) }, label)));
  colour.value = String(saved.colour);
  const address = el('input', { type: 'text', 'data-test': 'net-address', placeholder: '192.168.1.20:8000', autocomplete: 'off', spellcheck: 'false' });
  // "#join=192.168.1.20:8000" fills the address in; joining still takes a click.
  const linked = /^#join=([A-Za-z0-9.:-]{1,80})$/.exec(location.hash)?.[1] ?? '';
  address.value = served && location.host ? location.host : linked || saved.address;
  const who = () => ({ name: name.value.trim() || 'Rider', colour: Number(colour.value) });
  const remember = () => {
    try {
      localStorage.setItem(STORE, JSON.stringify({ ...who(), address: address.value.trim() }));
    } catch {
      // Lasts until the page is closed.
    }
  };
  for (const node of [name, colour])
    node.addEventListener('change', () => {
      remember();
      net.setProfile(who());
      onColour(who());
    });
  // A first colour is drawn at random: keep it, or it would change with every visit.
  remember();
  onColour(who());

  const button = (label: string, test: string, click: () => void) =>
    el('button', { type: 'button', 'data-test': test, click }, label);
  const join = button('Join', 'net-join', () => {
    remember();
    net.join(address.value, who());
    update(true);
  });
  /** They have left on purpose: riding on alone is what they want. */
  let alone = false;
  const leave = button('Leave', 'net-leave', () => {
    alone = true;
    net.leave();
  });
  address.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') join.click();
  });
  const status = el('p', { class: 'net-status', role: 'status', 'data-test': 'net-status' });
  const share = el('p', { class: 'net-share', 'data-test': 'net-share' });

  // ---- At the top of the menu ----
  // For the host: the address to give the others, too big to miss.
  const big = el('strong', { class: 'net-address-big', 'data-test': 'net-address-big' });
  const copied = button('Copy', 'net-copy', () => {
    const text = big.textContent ?? '';
    const done = () => (copied.textContent = 'Copied');
    if (navigator.clipboard) void navigator.clipboard.writeText(text).then(done, () => {});
  });
  const also = el('small', { 'data-test': 'net-also' });
  let sure = false;
  const stop = button('Stop hosting', 'net-stop', () => {
    if (sure) net.shutdown();
    sure = !sure;
    stop.textContent = sure ? 'Press again to stop for everyone' : 'Stop hosting';
  });
  const hostCard = el('div', { class: 'net-card', hidden: '', 'data-test': 'net-card' },
    el('span', {}, 'You are hosting. Others on your Wi-Fi: open this in Chrome'),
    el('div', { class: 'row' }, big, copied), also, el('div', { class: 'row' }, stop));
  const version = el('p', { class: 'net-card warn', hidden: '', role: 'status', 'data-test': 'net-version' });
  // Over plain http from another computer, a browser may hold back the controller.
  const open = el('a', { 'data-test': 'net-open-app' }, 'Open it in my MotoX app');
  const padHint = el('p', { class: 'net-card warn', hidden: '', 'data-test': 'net-pad-hint' },
    'Press a button on your controller. If nothing happens, this browser is holding the controller (and its ' +
    'vibration) back from this address: quit this tab, open your own MotoX app, and join ',
    el('strong', {}, location.host), ' there. ', open, ' (start the app first).');
  let padSeen = false;
  if (served && !window.isSecureContext) {
    open.href = `http://localhost:8137/#join=${location.host}`;
    padHint.hidden = false;
  }
  const top = el('div', {}, hostCard, version, padHint);
  const players = el('ul', { class: 'net-players', 'data-test': 'net-players' });

  // ---- The host's choices ----
  const mode = el('select', { 'data-test': 'net-mode' },
    el('option', { value: 'free' }, 'Free ride'), el('option', { value: 'race' }, 'Race'));
  const map = el('select', { 'data-test': 'net-map' }, ...MAPS.map((m) => el('option', { value: m.id }, m.name)));
  const laps = el('select', { 'data-test': 'net-laps' },
    ...Array.from({ length: 10 }, (_, i) => el('option', { value: String(i + 1) }, String(i + 1))));
  const choose = () => {
    net.setup(mode.value as Mode, map.value, getMap(map.value).route.closed ? Number(laps.value) : 1);
  };
  /** The number of laps the map is made for, to start from. */
  const usual = () => (laps.value = String(getMap(map.value).route.closed ? getMap(map.value).laps : 1));
  mode.addEventListener('change', () => {
    usual();
    choose();
  });
  laps.addEventListener('change', choose);
  map.addEventListener('change', () => {
    usual();
    choose();
  });
  const field = (label: string, node: HTMLElement) => el('label', { class: 'field' }, el('span', {}, label), node);
  const lapsField = field('Laps', laps);
  const bumps = el('input', { type: 'checkbox', 'data-test': 'net-bump' });
  bumps.addEventListener('change', () => {
    const room = net.room;
    if (room) net.setup(room.mode, room.map, room.laps, bumps.checked);
    bumps.blur();
  });
  const hostBox = el('div', {}, field('Mode', mode), field('Map', map), lapsField,
    el('label', { class: 'check' }, bumps, ' Bikes bump into each other'));
  const chosen = el('p', { 'data-test': 'net-chosen' });
  let amReady = false;
  const ready = button('Ready', 'net-ready', () => net.ready(!amReady));
  const start = button('Start now', 'net-start', () => net.start());
  const abort = button('Stop the race', 'net-abort', () => net.abort());

  const lobby = el('div', {}, share, players, hostBox, chosen, el('div', { class: 'row' }, ready, start, abort, leave));
  const offline = el('div', {}, el('p', { class: 'marking' }, served
    ? 'This page came from the host. Pick a name: Ride takes you into the room with the others.'
    : 'One computer runs "MotoX Host". Type the address it shows.'),
  el('p', { 'data-test': 'net-notice' },
    'The host saves your rides (controls, bike motion, name, controller and browser version) to improve the game.'),
  field('Host address', address), el('div', { class: 'row' }, join));
  const panel = el('details', { class: 'net', 'data-test': 'net' }, el('summary', {}, 'Multiplayer on this network'),
    offline, lobby, status);

  // ---- Over the ride ----
  const position = el('strong', { 'data-test': 'net-position' });
  const lapText = el('span', { 'data-test': 'net-lap' });
  const timer = el('span', { 'data-test': 'net-time' });
  const gaps = el('div', { 'data-test': 'net-gaps' });
  const bar = el('div', { class: 'panel net-bar', hidden: '' }, el('div', {}, position, lapText, timer), gaps);
  const list = el('ol', { class: 'panel net-list', hidden: '', 'data-test': 'net-list' });
  const count = el('div', { class: 'net-count', hidden: '', role: 'status', 'data-test': 'net-count' });
  const table = el('table', { class: 'controls' });
  const results = el('div', { class: 'panel net-results', hidden: '', 'data-test': 'net-results' },
    el('h2', {}, 'Results'), table,
    el('p', { class: 'marking' }, 'For another race: open the menu (Options or Esc) and press Ready.'),
    button('Close', 'net-close', () => (dismissed = net.room?.race?.n ?? 0)));
  let dismissed = 0;
  const hud = el('div', {}, bar, list, count, results);

  const swatch = (c: number) => el('i', { class: 'net-swatch', style: `background:${hex(c)}` });
  let drawn = '';
  /** Rebuilds only what has changed, so focus and open lists are left alone. */
  const changed = (() => {
    const last = new Map<HTMLElement, string>();
    return (node: HTMLElement, key: string, make: () => Node[]) => {
      if (last.get(node) === key) return;
      last.set(node, key);
      node.replaceChildren(...make());
    };
  })();

  function update(force = false): void {
    const room = net.room;
    const joined = !!room && net.status !== 'off';
    offline.hidden = joined || net.status === 'connecting' || net.status === 'retrying';
    lobby.hidden = net.status === 'off' || net.status === 'stopped';
    setText(status, net.why || (net.status === 'open' ? `Connected to ${net.host}.` : ''));
    hostCard.hidden = !(joined && net.local);
    version.hidden = !net.otherVersion;
    if (!version.hidden)
      setText(version, `Your game is a different version from the host's. For the same one, open http://${net.host} ` +
        'in Chrome, or close this and open your MotoX app again (and the host its MotoX Host app).');
    status.classList.toggle('bad', net.status !== 'open' && net.why !== '');
    if (net.status === 'off') amReady = false;
    for (const node of [hostBox, chosen, players, share, ready, start, abort]) node.hidden = !joined;
    if (!joined) return;
    const meNow = room.players.find((p) => p.id === net.me);
    amReady = meNow?.ready ?? false;
    const key = JSON.stringify([room.host, room.phase, room.mode, room.map, room.laps, net.me,
      room.players.map((p) => [p.name, p.colour, p.bike, p.ping, p.ready, p.online, p.away]), room.bump]);
    if (key === drawn && !force) return;
    drawn = key;
    const urls = net.addresses;
    setText(share, urls.length && !net.local ? `Others open: ${urls.join('  or  ')}` : '');
    setText(big, urls[0] ?? 'No network found: is Wi-Fi on?');
    setText(also, urls.length > 1 ? `If that does not work: ${urls.slice(1).join('  or  ')}` : '');
    copied.textContent = 'Copy';
    changed(players, key, () => room.players.map((p) => el('li', {}, swatch(p.colour),
      el('span', {}, `${p.name}${p.id === net.me ? ' (you)' : ''}${p.id === room.host ? ' · host' : ''}`),
      el('small', {}, p.bike.replace(/^bike-/, '').replace(/-/g, ' ')),
      el('small', {}, !p.online ? 'connection lost' : p.away ? 'away' : `${p.ping} ms`),
      el('small', {}, p.ready ? 'ready ✓' : ''))));
    const setting = room.phase === 'lobby' || room.phase === 'results';
    const track = MAPS.find((m) => m.id === room.map);
    hostBox.hidden = !net.isHost || !setting;
    mode.value = room.mode;
    bumps.checked = room.bump !== false;
    map.value = room.map;
    laps.value = String(room.laps);
    lapsField.hidden = room.mode !== 'race' || !track || !getMap(track.id).route.closed;
    chosen.hidden = net.isHost && setting;
    const racer = room.race?.racers.some((r) => r.id === net.me);
    setText(chosen, `${room.mode === 'race' ? 'Race' : 'Free ride'} · ${track?.name ?? room.map}` +
      (room.mode === 'race' ? ` · ${room.laps} lap${room.laps > 1 ? 's' : ''}` : '') +
      (room.bump === false ? ' · bikes pass through each other' : '') +
      (!setting && !racer ? ' · race in progress: ride freely, you are in the next one' : ''));
    ready.hidden = room.mode !== 'race' || !setting;
    ready.textContent = amReady ? 'Not ready' : 'Ready';
    ready.setAttribute('aria-pressed', String(amReady));
    start.hidden = !net.isHost || room.mode !== 'race' || !setting;
    abort.hidden = !net.isHost || room.phase === 'lobby';
    abort.textContent = room.phase === 'results' ? 'Back to the lobby' : 'Stop the race';
  }
  net.onChange = () => update();
  update();
  // From the host: show the panel. "MotoX Host" opens its own link with #join.
  panel.open = served || address.value !== '';
  if (served && location.hash === '#join') queueMicrotask(() => join.click());
  else if (linked) queueMicrotask(() => join.focus());

  const gapText = (row: Row | undefined, arrow: string) => {
    if (!row) return '';
    const value = row.gap !== null ? signed(row.gap) : row.time !== null ? 'finished' : '—';
    return `${arrow} ${row.name} ${value}`;
  };

  return {
    panel,
    /** Where joining is the likely next thing, the panel goes to the top of the menu. */
    first: panel.open,
    top,
    /** Name and colour count without a network too, so they stand on their own. */
    you: el('div', { class: 'net-you' }, field('Your name', name), field('Your colour', colour)),
    hud,
    /** On the way out of the menu: a page that came from the host is there to join its room. */
    ride(): void {
      if (served && !alone && net.status === 'off') join.click();
    },
    /** With a controller, one press of Cross readies up when the menu opens between races. */
    focusReady(): void {
      if (!amReady && !ready.hidden && ready.checkVisibility()) ready.focus();
    },
    /** Once a frame, over the ride. `menuOpen` keeps the overlays out of its way. */
    frame(menuOpen: boolean): void {
      if (!padSeen && !padHint.hidden && navigator.getGamepads?.().some((p) => p)) {
        padSeen = true;
        padHint.hidden = true;
      }
      const room = net.room;
      const on = !!room && net.active;
      bar.hidden = list.hidden = !on;
      count.hidden = results.hidden = true;
      if (!on) return;
      const rows = net.standings();
      const at = rows.findIndex((r) => r.me);
      const race = room.race;
      const t = net.raceTime;
      const inRace = net.racing && room.phase !== 'results';
      if (inRace) {
        setText(position, `P${at + 1} / ${rows.length}`);
        setText(lapText, room.laps > 1 ? `Lap ${net.lap}/${room.laps}` : '');
        setText(timer, clockText(net.myTime ?? t));
        setText(gaps, [gapText(rows[at - 1], '▲'), gapText(rows[at + 1], '▼')].filter(Boolean).join('   '));
        if (t < 0 || t < 1) {
          count.hidden = false;
          setText(count, t < 0 ? String(Math.ceil(-t)) : 'GO!');
        }
      } else {
        setText(position, room.phase === 'results' ? 'Race over'
          : room.phase === 'lobby' ? (room.mode === 'race' ? 'Waiting to race' : 'Free ride') : 'Race in progress');
        setText(lapText, '');
        setText(timer, '');
        const waiting = room.players.filter((p) => p.ready).length;
        setText(gaps, room.mode === 'race' && room.phase !== 'racing' && room.phase !== 'countdown'
          ? `Ready: ${waiting}/${room.players.filter((p) => p.online).length} (menu to ready up)` : '');
      }
      changed(list, JSON.stringify(rows.map((r) => [r.name, r.colour, r.me, r.time, inRace ? null : Math.round((r.away ?? -1) / 5)])),
        () => rows.map((r) => el('li', r.me ? { class: 'me' } : {}, swatch(r.colour), el('span', {}, r.name),
          el('small', {}, r.time !== null && room.phase !== 'lobby' ? clockText(r.time)
            : !inRace && r.away !== null ? `${Math.round(r.away / 5) * 5} m` : ''))));
      if (room.phase === 'results' && race && !menuOpen && dismissed !== race.n) {
        results.hidden = false;
        changed(table, `${race.n}:${race.results.length}`, () => race.results.map((r, i) => el('tr', {},
          el('td', {}, String(i + 1)), el('td', {}, swatch(r.colour), ` ${r.name}`),
          el('td', {}, r.time === null ? 'did not finish' : clockText(r.time / 1000)))));
      }
    },
  };
}
