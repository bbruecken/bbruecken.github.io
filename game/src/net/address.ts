/** Turns what was typed into the room's address, and only ever a local one. */
export const DEFAULT_PORT = 8000;

export function isLocalHost(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  if (h === 'localhost' || h.endsWith('.local')) return true;
  const ip = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
  if (!ip) return /^[a-z][a-z0-9-]*$/.test(h); // a bare computer name
  const [a, b, c, d] = ip.slice(1).map(Number) as [number, number, number, number];
  if (Math.max(a, b, c, d) > 255) return false;
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 169 && b === 254)
    || (a === 100 && b >= 64 && b < 128); // Tailscale
}

/** `web` is where the same computer serves its page and takes rides. */
export type Address = { url: string; host: string; web: string } | { error: string };
/** Where this page came from, as `location` has it. */
export interface From { protocol: string; host: string }

export function parseAddress(typed: string, page?: From): Address {
  const text = typed.trim().replace(/^[a-z]+:\/\//i, '').replace(/[/#?].*$/, '');
  if (!text) return { error: 'Type the address the hosting computer shows, for example 192.168.1.20:8000.' };
  // The host that served this page is reached the same way, whatever it is called.
  if (page && /^https?:$/.test(page.protocol) && page.host && text.toLowerCase() === page.host.toLowerCase())
    return { url: `${page.protocol === 'https:' ? 'wss' : 'ws'}://${page.host}/ws`, host: page.host, web: `${page.protocol}//${page.host}` };
  if (page?.protocol === 'https:') return { error: `From this page you can only join ${page.host}.` };
  const m = /^([A-Za-z0-9.-]+?)(?::(\d{1,5}))?$/.exec(text);
  const port = m?.[2] ? Number(m[2]) : DEFAULT_PORT;
  if (!m || port < 1 || port > 65535) return { error: `"${typed.trim()}" is not an address. It looks like 192.168.1.20:8000.` };
  if (!isLocalHost(m[1]!))
    return { error: `"${m[1]}" is not on your local network. The game only connects to computers at home.` };
  const host = `${m[1]!.toLowerCase()}:${port}`;
  return { url: `ws://${host}/ws`, host, web: `http://${host}` };
}
