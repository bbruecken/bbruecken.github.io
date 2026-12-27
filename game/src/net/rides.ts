/**
 * Sends this player's recorded rides to the host, which saves them. Each file
 * waits here until the host has it, so a lost line or a restarted host loses
 * nothing while the page stays open. A later version of a file takes the place
 * of one still waiting.
 */
export interface UploadTarget {
  /** `http://host:port/ride` */
  url: string;
  /** Proves to the host that this is a player in its room. */
  token: string;
}

export interface RideFiles {
  /** When this page was opened, and the first attempt in the file: together they name it. */
  sitting: string;
  first: number;
  recording: Blob;
  report: string;
}

/** Most that waits, in bytes; beyond it the oldest is given up. */
const LIMIT = 200 * 1024 * 1024;

export interface UploaderOptions {
  fetch?: (url: string, init: RequestInit) => Promise<{ status: number }>;
  /** ms before trying again. */
  wait?: number;
  say?: (text: string) => void;
}

/** Where rides ridden alone go: to the host this page came from. Null if it takes none now. */
export async function soloTarget(base: string, who: { key: string; name: string; build: string }, get: typeof fetch = fetch): Promise<UploadTarget | null> {
  const reply = await get(`${base}/solo`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(who), signal: AbortSignal.timeout(8000),
  });
  const { upload } = reply.ok ? (await reply.json()) as { upload?: unknown } : {};
  return typeof upload === 'string' ? { url: `${base}/ride`, token: upload } : null;
}

export function createUploader(options: UploaderOptions = {}) {
  const send = options.fetch ?? ((url, init) => fetch(url, init));
  const wait = options.wait ?? 2000;
  const waiting = new Map<string, Blob>();
  let target: UploadTarget | null = null;
  /** Asks the host for a target, for someone who is in no room. */
  let ask: (() => Promise<UploadTarget | null>) | null = null;
  let busy = false;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let told = false;

  function later(): void {
    retry ??= setTimeout(() => {
      retry = null;
      void pump();
    }, wait);
  }

  async function pump(): Promise<void> {
    if (busy || retry) return;
    busy = true;
    while (target || ask) {
      const next = waiting.entries().next().value;
      if (!next) break;
      if (!target) {
        const asked = ask;
        const got = await asked!().catch(() => null);
        // Joined a room, or left one, in the meantime.
        if (target || ask !== asked) continue;
        if (!got) {
          later();
          break;
        }
        target = got;
      }
      const [query, body] = next;
      const to = target;
      let status = 0;
      try {
        status = (await send(`${to.url}?${query}`, {
          method: 'POST', body, mode: 'cors', headers: { 'X-Moto-Token': to.token, 'Content-Type': 'application/octet-stream' },
        })).status;
      } catch {
        // The host is out of reach: kept.
      }
      // Refused for good: trying again would only be refused again.
      if (status === 200 || status === 400 || status === 413 || status === 507) {
        if (waiting.get(query) === body) waiting.delete(query);
        if (status === 507 && !told) {
          told = true;
          options.say?.('The host has no room for more rides.');
        }
      } else {
        // 403: the host does not know this token (yet). Anything else: trouble for now.
        if (target !== to) continue;
        if ((status === 403 || status === 0) && ask) target = null;
        later();
        break;
      }
    }
    busy = false;
  }

  return {
    /** Where to send, from the host's welcome. The last one is kept while cut off. */
    to(next: UploadTarget): void {
      const fresh = next.token !== target?.token || next.url !== target.url;
      target = next;
      ask = null;
      if (!fresh) return;
      if (retry) clearTimeout(retry);
      retry = null;
      void pump();
    },
    /** In no room: whom to ask where to send. Asked when there is a ride to send, and again when the host has forgotten. */
    alone(next: () => Promise<UploadTarget | null>): void {
      if (ask === next) return;
      ask = next;
      target = null;
      void pump();
    },
    add(files: RideFiles): void {
      const query = (kind: string) => `sitting=${files.sitting}&first=${files.first}&kind=${kind}`;
      waiting.set(query('gz'), files.recording);
      waiting.set(query('txt'), new Blob([files.report]));
      let size = [...waiting.values()].reduce((n, b) => n + b.size, 0);
      for (const [key, blob] of waiting) {
        if (size <= LIMIT) break;
        size -= blob.size;
        waiting.delete(key);
      }
      void pump();
    },
    get waiting(): number {
      return waiting.size;
    },
  };
}
