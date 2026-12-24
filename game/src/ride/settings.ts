/**
 * What this page remembers between visits, under a key of its own. It never
 * reads or writes the rep profile.
 */
import { DEFAULT_SOUND, type SoundSettings } from '../audio/sound.ts';
import { BIKES } from '../garage/bikes.ts';
import {
  ANALOG_PARTS, DEFAULT_TUNING, PAD_PRESETS, TUNING_LIMITS,
  type PadPresetName, type StickTuning, type Tuning,
} from '../input/bindings.ts';
import { DEFAULT_RUMBLE, type RumbleSettings } from '../input/rumble.ts';
import type { KeyValueStore } from '../progression/save.ts';
import type { RideConfig } from './setup.ts';

/** Raised when the physics changes what a stored value means. */
export const SETTINGS_KEY = 'moto.ride.settings.v2';
/** From the old physics: its assist does not carry over, the rest does. */
export const OLD_SETTINGS_KEY = 'moto.ride.settings';

export interface Saved {
  config: Partial<Pick<RideConfig, 'bike' | 'assist'>>;
  preset?: PadPresetName;
  tuning?: Tuning;
  rumble?: RumbleSettings;
}

const browser = (): KeyValueStore => window.localStorage;

/** Anything missing, damaged or refused by the browser falls back to the default. */
export function loadSettings(open: () => KeyValueStore = browser): Saved {
  const out: Saved = { config: {} };
  try {
    const store = open();
    const now = store.getItem(SETTINGS_KEY);
    const data = JSON.parse(now ?? store.getItem(OLD_SETTINGS_KEY) ?? '{}') as Record<string, unknown>;
    const { bike, preset, tuning, rumble } = data;
    const assist = now === null ? undefined : data.assist;
    if (typeof bike === 'string' && BIKES.has(bike)) out.config.bike = bike;
    if (typeof assist === 'number' && assist >= 0 && assist <= 1) out.config.assist = assist;
    if (typeof preset === 'string' && Object.hasOwn(PAD_PRESETS, preset)) out.preset = preset as PadPresetName;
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
  controller: { preset: PadPresetName; tuning: Readonly<Tuning>; rumble?: Readonly<RumbleSettings> },
  open: () => KeyValueStore = browser,
): void {
  const tuning = Object.fromEntries(ANALOG_PARTS.map((part) => [part, controller.tuning[part]]));
  try {
    open().setItem(SETTINGS_KEY, JSON.stringify(
      { bike: config.bike, assist: config.assist, preset: controller.preset, tuning, rumble: controller.rumble }));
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
