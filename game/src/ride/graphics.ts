/** The graphics settings: what is kept, and the block for the menu. */
import { el } from '../lab/dom.ts';
import type { KeyValueStore } from '../progression/save.ts';
import type { QualityName } from '../render/quality.ts';

export interface GraphicsSettings {
  quality: QualityName;
  /** The view opens up a little at speed. */
  widen: boolean;
  /** The camera takes a small knock on hard landings. */
  shake: boolean;
}

export const DEFAULT_GRAPHICS: GraphicsSettings = { quality: 'auto', widen: true, shake: true };
export const GRAPHICS_KEY = 'moto.ride.graphics';
const NAMES: Record<QualityName, string> = { auto: 'Auto', low: 'Low', medium: 'Medium', high: 'High' };

/** Anything missing, damaged or refused by the browser falls back to the default. */
export function loadGraphics(open: () => KeyValueStore = () => window.localStorage): GraphicsSettings {
  const out = { ...DEFAULT_GRAPHICS };
  try {
    const { quality, widen, shake } = JSON.parse(open().getItem(GRAPHICS_KEY) ?? '{}') as Record<string, unknown>;
    if (typeof quality === 'string' && Object.hasOwn(NAMES, quality)) out.quality = quality as QualityName;
    if (typeof widen === 'boolean') out.widen = widen;
    if (typeof shake === 'boolean') out.shake = shake;
  } catch {
    // Blocked or unreadable: the defaults.
  }
  return out;
}

export function saveGraphics(g: GraphicsSettings, open: () => KeyValueStore = () => window.localStorage): void {
  try {
    open().setItem(GRAPHICS_KEY, JSON.stringify(g));
  } catch {
    // Lasts until the page is closed.
  }
}

/** Writes into `settings` and tells `onChange`. */
export function graphicsPanel(settings: GraphicsSettings, onChange: () => void): HTMLElement {
  const quality = el('select', { 'data-test': 'quality' },
    ...(['auto', 'low', 'medium', 'high'] as const).map((q) => el('option', { value: q }, NAMES[q])));
  quality.value = settings.quality;
  quality.addEventListener('change', () => {
    settings.quality = quality.value as QualityName;
    onChange();
  });
  const box = (label: string, key: 'widen' | 'shake') => {
    const input = el('input', { type: 'checkbox', 'data-test': key });
    input.checked = settings[key];
    input.addEventListener('change', () => {
      settings[key] = input.checked;
      onChange();
    });
    return el('label', { class: 'field' }, el('span', {}, label), input);
  };
  return el('div', { class: 'graphics' },
    el('label', { class: 'field' }, el('span', {}, 'Graphics'), quality),
    box('Wider view at speed', 'widen'), box('Landing shake', 'shake'));
}
