/** Lets the game be installed as an app: its manifest and icons, and the browser's own offer, held until asked for. */
import { el } from '../lab/dom.ts';

interface Offer extends Event {
  prompt(): Promise<unknown>;
}
let offer: Offer | null = null;
const listeners: (() => void)[] = [];
const changed = () => listeners.forEach((f) => f());

// The browser says this once, early: keep it from the moment this file is loaded.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  offer = e as Offer;
  changed();
});
window.addEventListener('appinstalled', () => {
  offer = null;
  changed();
});

/** Only a page the host serves has these; opened as a file there is nothing to ask for. */
export function linkAppFiles(): void {
  if (!location.protocol.startsWith('http')) return;
  const add = (tag: 'link' | 'meta', attrs: Record<string, string>) => document.head.append(el(tag, attrs));
  add('link', { rel: 'manifest', href: '/manifest.webmanifest' });
  add('link', { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' });
  add('meta', { name: 'theme-color', content: '#c9d6de' });
  add('meta', { name: 'mobile-web-app-capable', content: 'yes' });
  add('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' });
  add('meta', { name: 'apple-mobile-web-app-title', content: 'MotoX' });
}

/** A quiet button that shows only while the browser offers to install the game. */
export function installButton(): HTMLElement {
  const button = el('button', { type: 'button', 'data-test': 'install', click: () => void ask() }, 'Install MotoX on this computer');
  const show = () => (button.hidden = offer === null);
  listeners.push(show);
  show();
  return el('p', { class: 'install' }, button);
}

async function ask(): Promise<void> {
  const now = offer;
  // An offer can be used once.
  offer = null;
  changed();
  await now?.prompt();
}
