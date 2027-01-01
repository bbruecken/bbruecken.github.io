/**
 * Where what belongs to a player is kept: with the host the page came from, which knows each player by an
 * id that is all the browser remembers, or in this browser when there is no such host.
 */
import type { CareerKeeper } from '../progression/keeper.ts';
import type { KeyValueStore } from '../progression/save.ts';
import { browserKeeper, CAREER_KEY, ASIDE_KEY } from './browser-keeper.ts';

export const ID_KEY = 'moto.player';
/** Name and color, see `net/ui.ts`: a new name there is the player's new name in the list. */
export const WHO_KEY = 'moto.net';

export interface Listed { id: string; name: string }
/** `born` changes when someone starts from zero: nothing from before may be saved after that. */
export interface Player extends Listed { born: string; data: Record<string, string> }

export type Ask = (path: string, body?: unknown) => Promise<{ status: number; body: unknown }>;

export const askHost: Ask = async (path, body) => {
  const text = body === undefined ? undefined : JSON.stringify(body);
  const reply = await fetch(path, {
    cache: 'no-store', signal: AbortSignal.timeout(10_000),
    // Small ones go through even while the page is closing.
    ...(text === undefined ? {} : { method: 'POST', body: text, headers: { 'Content-Type': 'application/json' }, keepalive: text.length < 30_000 }),
  });
  // Another kind of server answers any address with its page.
  if (reply.ok && !reply.headers.get('Content-Type')?.includes('json')) return { status: 404, body: null };
  return { status: reply.status, body: reply.ok ? await reply.json() : null };
};

/** One player's texts, all here from the start, and sent off as they change. */
export class HostStore implements KeyValueStore {
  private readonly data: Map<string, string>;
  private readonly unsent = new Set<string>();
  private sending = false;
  private stopped = false;

  /** `begin`: this player was reset or removed; what is here is worth nothing any more. */
  constructor(readonly player: Player, private ask: Ask, private begin: () => void,
    private later: (again: () => void, ms: number) => void = (again, ms) => void setTimeout(again, ms)) {
    this.data = new Map(Object.entries(player.data));
  }

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.data.get(key) === value) return;
    this.data.set(key, value);
    this.unsent.add(key);
    void this.send();
  }

  private over(): Promise<never> {
    if (!this.stopped) this.begin();
    this.stopped = true;
    // Nobody is to go on with what is no longer theirs while the page loads again.
    return new Promise(() => {});
  }

  /** What the host says to one text. */
  private async post(key: string, text: string, was?: { was: string | null }): Promise<{ saved: boolean; now?: string | null }> {
    if (this.stopped) return this.over();
    const { id, born } = this.player;
    let name: unknown;
    if (key === WHO_KEY)
      try {
        ({ name } = JSON.parse(text) as { name?: unknown });
      } catch {
        // Then it stays as it was.
      }
    const { status, body } = await this.ask('/player', { id, born, key, text, ...was, ...(typeof name === 'string' && name !== 'Rider' ? { name } : {}) });
    if (status === 410 || status === 404) return this.over();
    if (status !== 200) throw new Error(`the host said ${status}`);
    return body as { saved: boolean; now?: string | null };
  }

  /** One at a time, the newest of each; tried again until it is there. */
  private async send(): Promise<void> {
    if (this.sending) return;
    this.sending = true;
    try {
      for (const key of this.unsent) {
        this.unsent.delete(key);
        try {
          await this.post(key, this.data.get(key)!);
        } catch (e) {
          this.unsent.add(key);
          throw e;
        }
      }
      this.sending = false;
    } catch {
      this.later(() => {
        this.sending = false;
        void this.send();
      }, 10_000);
    }
  }

  /** Changes one text here and now, also when another page has added to it meanwhile. Fails if the host is away. */
  async change(key: string, next: (now: string | null) => string): Promise<void> {
    for (let was = this.getItem(key), tries = 0; tries < 5; tries++) {
      const text = next(was), answer = await this.post(key, text, { was });
      if (answer.saved) return void this.data.set(key, text);
      was = answer.now ?? null;
    }
    throw new Error('it kept changing');
  }

  /** For the career, which several pages may be adding to. */
  keeper(): CareerKeeper {
    let first = true;
    return {
      load: async () => {
        // It came with everything else a moment ago.
        if (first) {
          first = false;
          return this.getItem(CAREER_KEY);
        }
        const { status, body } = await this.ask(`/player?id=${this.player.id}`);
        if (status === 404) return this.over();
        if (status !== 200) throw new Error(`the host said ${status}`);
        const now = body as Player;
        return now.born === this.player.born ? now.data[CAREER_KEY] ?? null : this.over();
      },
      save: async (text, was) => {
        const answer = await this.post(CAREER_KEY, text, { was });
        return answer.saved ? { saved: true } : { saved: false, now: answer.now ?? null };
      },
      setAside: async (text) => void await this.post(ASIDE_KEY, text),
    };
  }
}

let host: HostStore | null = null;

/** Where the player's settings, best laps and name are kept. */
export const playerStore = (): KeyValueStore => host ?? window.localStorage;
/** The host's store itself, or null when the browser keeps everything. */
export const hostStore = (): HostStore | null => host;
export const careerKeeper = (): CareerKeeper => host?.keeper() ?? browserKeeper();
/** Who this is to the host, or null when the browser keeps everything. */
export const hostPlayer = (): Player | null => host?.player ?? null;
/** For what stays in the browser because it is big: tells players apart, and those from before a reset. */
export const ownerMark = (): string => (host ? `${host.player.born}/` : '');

/** Forgets who plays here; the next start asks. */
export function changePlayer(): void {
  try {
    window.localStorage.removeItem(ID_KEY);
  } catch {
    // Then it asks at every start anyway.
  }
  location.reload();
}

/**
 * Finds out who plays before anything starts. `choose` asks the person: with the list of players, it answers
 * with one of their ids or makes a new one. Without a host that keeps players nothing changes.
 */
export async function findPlayer(choose: (there: Listed[], ask: Ask) => Promise<string>, { ask = askHost, remembered = () => window.localStorage as KeyValueStore,
  begin = () => location.reload(), wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)) } = {}): Promise<HostStore | null> {
  const patient = async (path: string) => {
    for (let tries = 0; ; tries++) {
      try {
        const reply = await ask(path);
        if (reply.status < 500 || tries >= 4) return reply;
      } catch (e) {
        if (tries >= 4) throw e;
      }
      await wait(1000);
    }
  };
  let id = '';
  try {
    id = remembered().getItem(ID_KEY) ?? '';
  } catch {
    // Blocked: it has to be asked each time.
  }
  for (;;) {
    if (!id) {
      const { status, body } = await patient('/players');
      if (status === 404) return (host = null);
      if (status !== 200) throw new Error(`the host said ${status}`);
      id = await choose(body as Listed[], ask);
    }
    const { status, body } = await patient(`/player?id=${id}`);
    if (status === 200) {
      try {
        remembered().setItem(ID_KEY, id);
      } catch {
        // As above.
      }
      return (host = new HostStore(body as Player, ask, begin));
    }
    if (status !== 404) throw new Error(`the host said ${status}`);
    // Taken off the list, or a host that keeps no players: the list tells.
    id = '';
  }
}
