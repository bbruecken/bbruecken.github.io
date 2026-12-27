/** The connection to the host: connect, keep the clock, notice silence, come back. */
import { ClockSync } from './clock.ts';
import { decodeBatch, parseMessage, stateMessage, type HostMessage, type Sample } from './protocol.ts';

export type Status = 'connecting' | 'open' | 'retrying' | 'stopped';

/** Just what is used of a WebSocket, so tests can stand one in. */
export interface SocketLike {
  binaryType: string;
  readyState: number;
  bufferedAmount: number;
  send(data: string | Uint8Array<ArrayBuffer>): void;
  close(code?: number): void;
  onopen: ((e: unknown) => void) | null;
  onclose: ((e: { code: number }) => void) | null;
  onerror: ((e: unknown) => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
}

export interface ClientOptions {
  url: string;
  hello: () => Record<string, unknown>;
  message: (m: HostMessage) => void;
  samples: (batch: { id: number; sample: Sample }[], arrived: number) => void;
  status: (status: Status, why: string) => void;
  socket?: (url: string) => SocketLike;
  now?: () => number;
}

const SILENT = 5000;

export function explain(url: string, code: number, wasOpen: boolean, everOpen: boolean): string {
  const host = url.replace(/^wss?:\/\/|\/ws$/g, '');
  if (code === 4001) return 'The host has a different version of the game. Reload the page from the host, or copy the same file to both.';
  if (code === 4002) return 'The room is full (8 players).';
  if (code === 4003) return 'This player joined again from another tab or window, so this one has left.';
  if (wasOpen || everOpen) return `Lost the host at ${host}. Trying again...`;
  return `No answer from ${host}. Check that "MotoX Host" is still running there, both computers are on the same ` +
    'Wi-Fi (not a guest network), the address is right, and the Mac\'s firewall allowed Python. ' +
    'On a Mac that is joining: System Settings, Privacy & Security, Local Network, allow your browser. Trying again...';
}

export function createClient(options: ClientOptions) {
  const now = options.now ?? (() => performance.now());
  const open = options.socket ?? ((url: string) => new WebSocket(url) as unknown as SocketLike);
  const clock = new ClockSync();
  let socket: SocketLike | null = null;
  let stopped = false;
  let everOpen = false;
  let tries = 0;
  let heard = 0;
  let pinged = 0;
  let pings = 0;
  let retry: ReturnType<typeof setTimeout> | null = null;

  const json = (m: Record<string, unknown>) => {
    if (socket?.readyState === 1) socket.send(JSON.stringify(m));
  };

  function connect(): void {
    retry = null;
    let wasOpen = false;
    options.status(everOpen ? 'retrying' : 'connecting', everOpen ? 'Reconnecting...' : 'Connecting...');
    const s = (socket = open(options.url));
    s.binaryType = 'arraybuffer';
    const started = (heard = now());
    s.onopen = () => {
      wasOpen = true;
      heard = now();
      pings = 0;
      pinged = 0;
      json({ t: 'hello', ...options.hello() });
    };
    s.onmessage = (e) => {
      if (s !== socket) return;
      heard = now();
      if (typeof e.data !== 'string') {
        options.samples(decodeBatch(new Uint8Array(e.data as ArrayBuffer)), clock.now(heard));
        return;
      }
      const m = parseMessage(e.data);
      if (!m) return;
      if (m.t === 'sync') return clock.sample(m.c, m.s, heard);
      if (m.t === 'welcome') {
        everOpen = true;
        tries = 0;
        clock.seed(m.now, heard);
        options.status('open', '');
      }
      options.message(m);
    };
    s.onerror = () => {};
    s.onclose = (e) => end(s, e.code, wasOpen);
    // A wrong address can otherwise hang for a minute or more.
    setTimeout(() => {
      if (s === socket && s.readyState === 0 && now() - started >= 4900) end(s, 1006, false);
    }, 5000);
  }

  function end(s: SocketLike, code: number, wasOpen: boolean): void {
    if (s !== socket) return;
    socket = null;
    s.onclose = s.onmessage = s.onopen = null;
    try {
      s.close();
    } catch {
      // Already closed.
    }
    if (stopped) return;
    const why = explain(options.url, code, wasOpen, everOpen);
    if (code === 4001 || code === 4003) {
      stopped = true;
      return options.status('stopped', why);
    }
    options.status('retrying', why);
    retry = setTimeout(connect, Math.min(3000, 500 * 2 ** tries++));
  }

  /** Clock pings and the silence watch. A timer, so it runs when frames do not. */
  const timer = setInterval(() => {
    if (!socket || socket.readyState !== 1) return;
    const t = now();
    if (t - heard > SILENT) return end(socket, 1006, true);
    // A quick few to set the clock, then one a second.
    if (t - pinged >= (pings < 6 ? 100 : 1000)) {
      pinged = t;
      pings++;
      json({ t: 'sync', c: t });
    }
  }, 100);

  connect();
  return {
    send: json,
    /** Skipped, not queued, when the line is backed up. */
    sendState(sample: Sample): boolean {
      if (socket?.readyState !== 1 || socket.bufferedAmount > 600) return false;
      socket.send(stateMessage(sample));
      return true;
    },
    /** The host's time now. */
    now: () => clock.now(now()),
    stop(): void {
      json({ t: 'bye' });
      stopped = true;
      clearInterval(timer);
      if (retry) clearTimeout(retry);
      socket?.close(1000);
      socket = null;
      options.status('stopped', '');
    },
  };
}
export type Client = ReturnType<typeof createClient>;
