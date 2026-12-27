/** The graphics settings: what is kept, and the block for the menu. */
import { el, setText } from '../lab/dom.ts';
import type { KeyValueStore } from '../progression/save.ts';
import type { Rush } from '../render/feel.ts';
import { AUTO, PLAINER, type QualityName } from '../render/quality.ts';
import { playerStore } from './player-store.ts';

export interface GraphicsSettings {
  quality: QualityName;
  /** How strongly the camera shows speed, turning, gas and brakes. */
  rush: Rush;
  /** The camera takes a knock on hard landings and hums over rough ground. */
  shake: boolean;
  /** What rushes by is smeared a little. Only drawn on Ultra. */
  blur: boolean;
}

export const DEFAULT_GRAPHICS: GraphicsSettings = { quality: 'auto', rush: 'normal', shake: true, blur: true };
export const GRAPHICS_KEY = 'moto.ride.graphics';
const NAMES: Record<QualityName, string> = { auto: 'Auto', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };
const RUSHES: Record<Rush, string> = { off: 'Off', normal: 'Normal', strong: 'Strong' };

/** Anything missing, damaged or refused by the browser falls back to the default. */
export function loadGraphics(open: () => KeyValueStore = playerStore): GraphicsSettings {
  const out = { ...DEFAULT_GRAPHICS };
  try {
    const { quality, rush, widen, shake, blur } = JSON.parse(open().getItem(GRAPHICS_KEY) ?? '{}') as Record<string, unknown>;
    if (typeof quality === 'string' && Object.hasOwn(NAMES, quality)) out.quality = quality as QualityName;
    if (typeof rush === 'string' && Object.hasOwn(RUSHES, rush)) out.rush = rush as Rush;
    // Until now there was only a switch.
    else if (widen === false) out.rush = 'off';
    if (typeof shake === 'boolean') out.shake = shake;
    if (typeof blur === 'boolean') out.blur = blur;
  } catch {
    // Blocked or unreadable: the defaults.
  }
  return out;
}

export function saveGraphics(g: GraphicsSettings, open: () => KeyValueStore = playerStore): void {
  try {
    open().setItem(GRAPHICS_KEY, JSON.stringify(g));
  } catch {
    // Lasts until the page is closed.
  }
}

/** Writes into `settings` and tells `onChange`. */
export function graphicsPanel(settings: GraphicsSettings, onChange: () => void, onCheck: () => void = () => {}): { say(text: string): void; node: HTMLElement; tools: HTMLElement; show(drawn: { width: number; height: number; step: number }): void } {
  const quality = el('select', { 'data-test': 'quality' },
    ...(['auto', 'low', 'medium', 'high', 'ultra'] as const).map((q) => el('option', { value: q }, NAMES[q])));
  quality.value = settings.quality;
  quality.addEventListener('change', () => {
    settings.quality = quality.value as QualityName;
    onChange();
  });
  const rush = el('select', { 'data-test': 'rush' }, ...(['off', 'normal', 'strong'] as const).map((r) => el('option', { value: r }, RUSHES[r])));
  rush.value = settings.rush;
  rush.addEventListener('change', () => {
    settings.rush = rush.value as Rush;
    onChange();
  });
  const box = (label: string, key: 'shake' | 'blur') => {
    const input = el('input', { type: 'checkbox', 'data-test': key });
    input.checked = settings[key];
    input.addEventListener('change', () => {
      settings[key] = input.checked;
      onChange();
    });
    return el('label', { class: 'field' }, el('span', {}, label), input);
  };
  const inUse = el('p', { class: 'marking', 'data-test': 'graphics-in-use' });
  const result = el('pre', { class: 'marking', hidden: '', 'data-test': 'check-result' });
  const check = el('button', { type: 'button', 'data-test': 'graphics-check', click: onCheck }, 'Graphics check (1 minute)');
  const node = el('div', { class: 'graphics' },
    el('label', { class: 'field' }, el('span', {}, 'Graphics'), quality), inUse,
    el('label', { class: 'field' }, el('span', {}, 'Feeling of speed'), rush), box('Camera shake', 'shake'), box('Motion blur (Ultra only)', 'blur'),
    el('p', { class: 'marking' }, 'Ultra adds soft shading, glow and denser grass, and needs a strong graphics card. Auto never picks it.'));
  const tools = el('div', { class: 'graphics' },
    el('div', { class: 'row' }, check),
    el('p', { class: 'marking' }, 'The check rides by itself, leaves out one thing after another and saves what each costs on this computer with your rides. Keep this window in front.'), result);
  return {
    node,
    /** The check, for the development page. */
    tools,
    /** What the check found. */
    say(text) {
      result.hidden = false;
      setText(result, text);
    },
    /** What is on screen right now: Auto may have turned things down. */
    show({ width, height, step }) {
      setText(inUse, inUseText(settings.quality, width, height, step));
    },
  };
}

export function inUseText(quality: QualityName, width: number, height: number, step: number): string {
  const level = quality !== 'auto' ? NAMES[quality]
    : step < PLAINER ? 'Auto, full detail' : `Auto, detail turned down ${step - PLAINER + 1} of ${AUTO.length - PLAINER} steps to keep up`;
  return `In use: ${level}, ${width} × ${height} pixels`;
}
