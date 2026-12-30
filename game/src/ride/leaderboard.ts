/** The leaderboard: everyone the host keeps, by rep, and the fastest laps on each track. */
import { el, setText } from '../lab/dom.ts';
import { lapText, number } from '../lab/text.ts';
import { MAPS } from '../maps/index.ts';
import { CAREER_KEY } from './browser-keeper.ts';
import { readCareer, repOf } from '../progression/career.ts';
import { levelForRep } from '../progression/levels.ts';
import { askHost, hostPlayer, playerStore, type Ask, type Listed, type Player } from './player-store.ts';
import { BEST_KEY, readBests } from './settings.ts';
import { bikeName } from './upgrades-view.ts';
import { BIKES } from '../garage/bikes.ts';

type Kept = Listed & { data: Readonly<Record<string, string>> };
export interface RiderRow { id: string; name: string; rep: number; level: number; records: number }
/** A rider's fastest lap of a track, on whichever bike it was. */
export interface LapRow { id: string; name: string; time: number; bike: string; upgraded: boolean }
export interface Board { riders: RiderRow[]; tracks: Record<string, LapRow[]> }

const byName = (a: Listed, b: Listed) => a.name.localeCompare(b.name);
/** Those who are equal share a place. */
export const placeOf = <T>(rows: readonly T[], i: number, value: (row: T) => number): number =>
  rows.findIndex((r) => value(r) === value(rows[i]!)) + 1;

export function board(players: readonly Kept[], tracks: readonly string[] = MAPS.map((m) => m.id)): Board {
  const laps: Record<string, LapRow[]> = Object.fromEntries(tracks.map((t) => [t, []]));
  for (const { id, name, data } of players) {
    const fastest = new Map<string, LapRow>();
    for (const [key, time] of Object.entries(readBests(data[BEST_KEY] ?? null))) {
      const [track = '', on = ''] = key.split('/'), [bike = '', parts] = on.split('+');
      if (!laps[track] || !BIKES.has(bike) || time >= (fastest.get(track)?.time ?? Infinity)) continue;
      fastest.set(track, { id, name, time, bike, upgraded: parts !== undefined });
    }
    for (const [track, row] of fastest) laps[track]!.push(row);
  }
  for (const rows of Object.values(laps)) rows.sort((a, b) => a.time - b.time || byName(a, b));
  const riders = players.map(({ id, name, data }) => {
    const read = readCareer(data[CAREER_KEY] ?? ''), rep = read.status === 'ok' ? repOf(read.career) : 0;
    return { id, name, rep, level: levelForRep(rep), records: Object.values(laps).filter((rows) => rows.some((r) => r.id === id && r.time === rows[0]!.time)).length };
  });
  return { riders: riders.sort((a, b) => b.rep - a.rep || b.records - a.records || byName(a, b)), tracks: laps };
}

/** Everyone there is. Someone who cannot be read, or was just taken off the list, is left out. */
export async function everyone(ask: Ask = askHost): Promise<Kept[]> {
  const { status, body } = await ask('/players');
  if (status !== 200) throw new Error(`the host said ${status}`);
  const found = await Promise.all((body as Listed[]).map(async ({ id }) => {
    const reply = await ask(`/player?id=${id}`);
    return reply.status === 200 ? [reply.body as Player] : [];
  }));
  return found.flat();
}

export function leaderboardPage(ask: Ask = askHost) {
  const say = el('p', { role: 'status', 'data-test': 'board-say' });
  const table = el('table', { class: 'controls board', 'data-test': 'board' });
  /** A track, or '' for the riders by rep. */
  let shown = '', now: Board | null = null, asked = 0;
  const tabs = [{ id: '', name: 'Most rep' }, ...MAPS].map(({ id, name }) => ({
    id,
    node: el('button', { type: 'button', 'data-board': id || 'rep', click: () => pick(id) }, name),
  }));
  const node = el('div', { class: 'page', 'data-test': 'leaderboard' },
    el('div', { class: 'row board-tabs', role: 'group', 'aria-label': 'Leaderboard' }, ...tabs.map((t) => t.node)), say, table);

  const row = (place: number, id: string, cells: string[]) =>
    el('tr', { class: id === hostPlayer()?.id ? 'me' : '' }, el('td', {}, String(place)), ...cells.map((c) => el('td', {}, c)));
  const head = (...names: string[]) => el('tr', {}, ...names.map((n) => el('th', {}, n)));
  function draw(): void {
    for (const t of tabs) t.node.setAttribute('aria-pressed', String(t.id === shown));
    if (!now) return;
    const laps = now.tracks[shown];
    setText(say, !laps ? 'Records are the tracks where a rider has the fastest lap.'
      : laps.length ? 'Each rider\'s fastest lap here, on any bike.' : 'Nobody has finished a lap here yet. The record is yours to take!');
    if (laps) table.replaceChildren(...(laps.length ? [head('', 'Rider', 'Lap', 'Behind', 'Bike')] : []), ...laps.map((r, i) => row(placeOf(laps, i, (l) => l.time), r.id,
      [r.name, lapText(r.time), i ? `+${(r.time - laps[0]!.time).toFixed(2)} s` : '', `${bikeName(r.bike)}${r.upgraded ? ', upgraded' : ''}`])));
    else table.replaceChildren(head('', 'Rider', 'Rep', 'Level', 'Records'), ...now.riders.map((r, i) => row(placeOf(now!.riders, i, (l) => l.rep), r.id,
      [r.name, number(r.rep), String(r.level), String(r.records)])));
  }
  function pick(id: string): void {
    shown = id;
    draw();
  }
  return {
    node,
    /** The page is opened: asks the host how things stand. */
    async open(track = ''): Promise<void> {
      const mine = ++asked;
      pick(track);
      if (!now) setText(say, 'One moment…');
      try {
        const all = await everyone(ask);
        if (mine !== asked) return;
        // What was just earned here may still be on its way to the host.
        const store = playerStore(), me = hostPlayer()?.id;
        now = board(all.map((p) => (p.id !== me ? p : {
          ...p, data: Object.fromEntries([CAREER_KEY, BEST_KEY].map((k) => [k, k === BEST_KEY ? store.getItem(k) ?? p.data[k] ?? '' : p.data[k] ?? ''])),
        })));
        draw();
      } catch {
        if (mine === asked) setText(say, 'The server does not answer. Try again in a moment.');
      }
    },
  };
}
