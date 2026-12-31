/**
 * What this page remembers between visits, under a key of its own. It never
 * reads or writes the career.
 */
import { DEFAULT_SOUND, type SoundSettings } from '../audio/sound.ts';
import { BIKES } from '../garage/bikes.ts';
import {
  ANALOG_PARTS, DEFAULT_TUNING, PAD_PRESETS, TUNING_LIMITS,
  type PadPresetName, type StickTuning, type Tuning,
} from '../input/bindings.ts';
import { DEFAULT_RUMBLE, type RumbleSettings } from '../input/rumble.ts';
import { MAPS } from '../maps/index.ts';
import type { KeyValueStore } from '../progression/save.ts';
import { playerStore } from './player-store.ts';
import { defaultConfig, type RideConfig } from './setup.ts';

/** Raised when the physics changes what a stored value means. */
export const SETTINGS_KEY = 'moto.ride.settings.v2';
/** From the old physics: its assist does not carry over, the rest does. */
export const OLD_SETTINGS_KEY = 'moto.ride.settings';

export interface Saved {
  config: Partial<Pick<RideConfig, 'bike' | 'assist'>>;
  preset?: PadPresetName;
  tuning?: Tuning;
  rumble?: RumbleSettings;
  /** The id of the map last ridden. */
  map?: string;
}

const browser = playerStore;

/** Anything missing, damaged or refused by the browser falls back to the default. */
export function loadSettings(open: () => KeyValueStore = browser): Saved {
  const out: Saved = { config: {} };
  try {
    const store = open();
    const now = store.getItem(SETTINGS_KEY);
    const data = JSON.parse(now ?? store.getItem(OLD_SETTINGS_KEY) ?? '{}') as Record<string, unknown>;
    const { bike, preset, tuning, rumble, map } = data;
    const assist = now === null ? undefined : data.assist;
    if (typeof bike === 'string' && BIKES.has(bike)) out.config.bike = bike;
    if (typeof assist === 'number' && assist >= 0 && assist <= 1) out.config.assist = assist;
    if (typeof preset === 'string' && Object.hasOwn(PAD_PRESETS, preset)) out.preset = preset as PadPresetName;
    if (MAPS.some((m) => m.id === map)) out.map = map as string;
    if (typeof tuning === 'object' && tuning !== null) {
      const next = structuredClone(DEFAULT_TUNING);
      for (const part of ANALOG_PARTS) {
        const stored = (tuning as Record<string, Partial<StickTuning> | undefined>)[part];
        for (const key of ['deadZone', 'saturation', 'curve'] as const) {
          const v = stored?.[key];
          const { min, max } = TUNING_LIMITS[key];
          if (typeof v === 'number' && v >= min && v <= max) next[part][key] = v;
        }
      }
      out.tuning = next;
    }
    if (typeof rumble === 'object' && rumble !== null) {
      const { strength, engine } = rumble as Partial<Record<keyof RumbleSettings, unknown>>;
      out.rumble = { ...DEFAULT_RUMBLE };
      if (typeof strength === 'number' && strength >= 0 && strength <= 1) out.rumble.strength = strength;
      if (typeof engine === 'boolean') out.rumble.engine = engine;
    }
  } catch {
    // Storage blocked or text unreadable: start from the defaults.
  }
  return out;
}

export function saveSettings(
  config: RideConfig,
  controller: { preset: PadPresetName; tuning: Readonly<Tuning>; rumble?: Readonly<RumbleSettings>; map?: string },
  open: () => KeyValueStore = browser,
): void {
  const tuning = Object.fromEntries(ANALOG_PARTS.map((part) => [part, controller.tuning[part]]));
  try {
    open().setItem(SETTINGS_KEY, JSON.stringify(
      { bike: config.bike, assist: config.assist, preset: controller.preset, tuning, rumble: controller.rumble, map: controller.map }));
  } catch {
    // Nothing to do: the settings last until the page is closed.
  }
}

// ---- Sound, under a key of its own: older saves simply have none ----

export const SOUND_KEY = 'moto.ride.sound';

export function loadSound(open: () => KeyValueStore = browser): SoundSettings {
  const out = { ...DEFAULT_SOUND };
  try {
    const { volume, muted } = JSON.parse(open().getItem(SOUND_KEY) ?? '{}') as Record<string, unknown>;
    if (typeof volume === 'number' && volume >= 0 && volume <= 1) out.volume = volume;
    if (typeof muted === 'boolean') out.muted = muted;
  } catch {
    // Blocked or unreadable: the defaults.
  }
  return out;
}

export function saveSound({ volume, muted }: SoundSettings, open: () => KeyValueStore = browser): void {
  try {
    open().setItem(SOUND_KEY, JSON.stringify({ volume, muted }));
  } catch {
    // Lasts until the page is closed.
  }
}

// ---- Best laps, for each map and bike ----

export const BEST_KEY = 'moto.ride.best';

function bests(open: () => KeyValueStore): Record<string, number> {
  try {
    return readBests(open().getItem(BEST_KEY));
  } catch {
    return {};
  }
}

/** Best laps as kept, by map and `lapClass`. */
export function readBests(text: string | null): Record<string, number> {
  try {
    const data = JSON.parse(text || '{}') as Record<string, unknown>;
    return Object.fromEntries(Object.entries(data).filter(([, v]) => typeof v === 'number' && v > 0)) as Record<string, number>;
  } catch {
    return {};
  }
}

/** The bike of someone who has played here before, or null for a new player. */
export function rodeBefore(open: () => KeyValueStore = browser): string | null {
  try {
    const store = open();
    if (![SETTINGS_KEY, OLD_SETTINGS_KEY, BEST_KEY].some((k) => store.getItem(k) !== null)) return null;
  } catch {
    return null;
  }
  return loadSettings(open).config.bike ?? defaultConfig().bike;
}

/** `bike` is a `lapClass`. Seconds, or null if there is no lap yet. */
export const bestLap = (map: string, bike: string, open: () => KeyValueStore = browser): number | null =>
  bests(open)[`${map}/${bike}`] ?? null;

/** Keeps a lap if it is the best so far, and says whether it was. */
export function noteLap(map: string, bike: string, time: number, open: () => KeyValueStore = browser): boolean {
  const all = bests(open);
  const key = `${map}/${bike}`;
  if (time >= (all[key] ?? Infinity)) return false;
  try {
    open().setItem(BEST_KEY, JSON.stringify({ ...all, [key]: time }));
  } catch {
    // Still a best, just not one that lasts.
  }
  return true;
}

// ---- Whether to race the best lap ----

export const RIVAL_KEY = 'moto.ride.ghost';

export function loadRival(open: () => KeyValueStore = browser): boolean {
  try {
    return open().getItem(RIVAL_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function saveRival(on: boolean, open: () => KeyValueStore = browser): void {
  try {
    open().setItem(RIVAL_KEY, on ? 'on' : 'off');
  } catch {
    // Lasts until the page is closed.
  }
}

/** Whether the bike has real training wheels in Training. */
export const STABILIZERS_KEY = 'moto.ride.training-wheels';

export function loadStabilizers(open: () => KeyValueStore = browser): boolean {
  try {
    return open().getItem(STABILIZERS_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function saveStabilizers(on: boolean, open: () => KeyValueStore = browser): void {
  try {
    open().setItem(STABILIZERS_KEY, on ? 'on' : 'off');
  } catch {
    // Lasts until the page is closed.
  }
}

export const TOOLS_KEY = 'moto.ride.tools';

/** Whether the development tools are shown while riding. Off for everyone who has not asked for them. */
export function loadTools(open: () => KeyValueStore = browser): boolean {
  try {
    return open().getItem(TOOLS_KEY) === 'on';
  } catch {
    return false;
  }
}

export function saveTools(on: boolean, open: () => KeyValueStore = browser): void {
  try {
    open().setItem(TOOLS_KEY, on ? 'on' : 'off');
  } catch {
    // Lasts until the page is closed.
  }
}
