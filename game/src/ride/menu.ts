/** The setup panel, the feel sliders, and moving round them with a controller. */
import { TRICKS } from '../tricks/catalog.ts';
import {
  ANALOG_PARTS, DEFAULT_KEYS, DEFAULT_TUNING, PAD_PRESETS, TUNING_LIMITS,
  type AnalogPart, type PadPresetName, type StickTuning,
} from '../input/bindings.ts';
import type { Input } from '../input/input.ts';
import { standardFromRawDs4 } from '../input/pads.ts';
import type { Sound } from '../audio/sound.ts';
import type { RumbleSettings } from '../input/rumble.ts';
import type { StartSpot } from '../contracts/map.ts';
import { el } from '../lab/dom.ts';
import { MAPS } from '../maps/index.ts';
import { FEEL_SLIDERS, readTuning, RIDE_MODES } from '../sim/index.ts';
import { FEEL_KEYS, FEEL_NAMES, SLIDER_DEFAULTS, defaultFeel, settingsText, type RideConfig } from './setup.ts';
import type { FeatureId } from './track.ts';

type Change = (next: RideConfig) => void;

const percent = (v: number) => `${Math.round(v * 100)}%`;

function slider(
  label: string, min: number, max: number, value: number, change: (v: number) => void,
  step = 0.05, format = percent,
) {
  const input = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': label });
  input.value = String(value);
  const shown = el('output', {}, format(value));
  input.addEventListener('input', () => {
    shown.textContent = format(Number(input.value));
    change(Number(input.value));
  });
  // A focused slider swallows the arrow keys the bike needs, so let go of it.
  input.addEventListener('pointerup', () => input.blur());
  return {
    row: el('label', { class: 'field' }, el('span', {}, label), input, shown),
    input,
    set(v: number) {
      input.value = String(v);
      shown.textContent = format(Number(input.value));
    },
  };
}

/** Start line, or one feature to ride over and over. */
export function startButtons(pick: (feature: FeatureId | null) => void) {
  const node = el('div', { class: 'starts', role: 'group', 'aria-label': 'Start at' });
  const make = (spots: readonly StartSpot[]) => [{ id: null, name: 'Start' }, ...spots].map((f) => ({
    id: f.id,
    node: el('button', {
      type: 'button', 'data-start': f.id ?? 'line', 'aria-pressed': 'false',
      click: (e) => {
        (e.currentTarget as HTMLElement).blur();
        pick(f.id);
      },
    }, f.name),
  }));
  let buttons: ReturnType<typeof make> = [];
  return {
    node,
    /** The spots of the map being ridden. */
    show(spots: readonly StartSpot[]) {
      buttons = make(spots);
      node.replaceChildren(el('span', {}, 'Start at'), ...buttons.map((b) => b.node));
    },
    update(pinned: FeatureId | null) {
      for (const b of buttons) b.node.setAttribute('aria-pressed', String(b.id === pinned));
    },
  };
}

/** One button for each map, with its best lap if there is one and its challenges. */
export function mapPicker(pick: (id: string) => void) {
  const cards = MAPS.map((m) => {
    const best = el('small', { class: 'best' });
    const node = el('button', {
      type: 'button', class: 'map', 'data-map': m.id, 'aria-pressed': 'false', click: () => pick(m.id),
    }, el('strong', {}, m.name), el('span', {}, m.blurb), best);
    return { id: m.id, node, best };
  });
  const note = el('p', { class: 'map-note', 'data-test': 'map-note' });
  return {
    node: el('div', {}, el('div', { class: 'maps', role: 'group', 'aria-label': 'Map' }, ...cards.map((c) => c.node)), note),
    /** `about` is what holds for all of them, if there is anything to say. */
    update(chosen: string, best: (map: string) => string, challenges: (map: string) => HTMLElement[], about: string) {
      for (const c of cards) {
        c.node.setAttribute('aria-pressed', String(c.id === chosen));
        c.best.textContent = best(c.id);
        c.node.replaceChildren(...[...c.node.children].filter((n) => !n.classList.contains('challenges')), ...challenges(c.id));
      }
      note.textContent = about;
      note.hidden = !about;
    },
  };
}

/** How much the game helps: one button for each mode. The Assist slider can also be set in between. */
export function modePicker(get: () => RideConfig, change: Change) {
  const cards = RIDE_MODES.map((m) => ({
    assist: m.assist,
    node: el('button', {
      type: 'button', class: 'map', 'data-mode': m.id, 'aria-pressed': 'false', click: () => change({ ...get(), assist: m.assist }),
    }, el('strong', {}, m.name), el('span', {}, m.description)),
  }));
  return {
    node: el('div', { class: 'maps modes', role: 'group', 'aria-label': 'Mode' }, ...cards.map((c) => c.node)),
    update(): void {
      for (const c of cards) c.node.setAttribute('aria-pressed', String(Math.abs(c.assist - get().assist) < 0.005));
    },
  };
}

const keyName = (code: string) =>
  ({ Escape: 'Esc', Space: 'Space', ShiftLeft: 'Left Shift' } as Record<string, string>)[code] ??
  code.replace(/^Key/, '').replace(/^Arrow(\w+)/, '$1 arrow');

const PRESET_NAMES: Record<PadPresetName, string> = {
  'body-stick': 'Right stick moves rider', classic: 'Classic',
};
const STICK_AXES = ['Left stick ←→', 'Left stick ↑↓', 'Right stick ←→', 'Right stick ↑↓'];

function controlList(labels: readonly string[], preset: PadPresetName): HTMLElement {
  const P = PAD_PRESETS[preset];
  const K = DEFAULT_KEYS;
  const b = (...i: readonly number[]) => i.map((n) => labels[n]).join(' + ');
  const k = (...codes: readonly (readonly string[])[]) => codes.map((c) => keyName(c[0]!)).join(' / ');
  const rows: [string, string, string][] = [
    ['Throttle', b(P.throttle), k(K.throttle)],
    ['Front brake', b(P.frontBrake), k(K.frontBrake)],
    ['Rear brake', b(P.rearBrake), k(K.rearBrake)],
    ['Steer', STICK_AXES[P.steer]!, k(K.steerLeft, K.steerRight)],
    ['Rider forward / back', STICK_AXES[P.leanForward]!, k(K.leanForward, K.leanBack)],
    ['Rider side to side, whip', STICK_AXES[P.leanSide]!, k(K.leanLeft, K.leanRight)],
    ['Clutch', b(P.clutch), k(K.clutch)],
    ['Gear up / down', `${b(...P.shiftUp)} / ${b(...P.shiftDown)}`, k(K.shiftUp, K.shiftDown)],
    ...K.poses.map(({ pose, hold }): [string, string, string] => [
      TRICKS[pose].name,
      [...P.poses.filter((p) => p.pose === pose).map((p) => b(...p.hold)),
        ...P.tricks.flatMap((t) => Object.entries(t.ways).filter(([, p]) => p === pose).map(([way]) => `${b(t.hold)} in the air + left stick ${way}`))].join(', or '),
      k(hold),
    ]),
    ['Reset', b(...P.restart), k(K.restart)],
    ['Pause', b(...P.pause), k(K.pause)],
  ];
  return el('table', { class: 'controls' },
    el('tr', {}, el('th', {}, ''), el('th', {}, 'Pad'), el('th', {}, 'Keys')),
    ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', {}, c)))));
}

/** Strength, engine buzz and a test. `onChange` is told after `settings` has been written. */
export function vibrationPanel(settings: RumbleSettings, onChange: () => void, test: () => Promise<string>) {
  const strength = slider('Vibration', 0, 1, settings.strength, (v) => {
    settings.strength = v;
    onChange();
  });
  strength.input.dataset.test = 'vibration';
  const engine = el('input', { type: 'checkbox', 'data-test': 'engine-rumble' });
  engine.checked = settings.engine;
  engine.addEventListener('change', () => {
    settings.engine = engine.checked;
    onChange();
  });
  const result = el('p', { role: 'status', 'data-test': 'vibration-result' });
  const button = el('button', {
    type: 'button', 'data-test': 'test-vibration',
    click: () => void test().then((text) => (result.textContent = text)),
  }, 'Test vibration');
  return el('div', {}, strength.row,
    el('label', { class: 'field' }, el('span', {}, 'Engine rumble'), engine),
    el('div', { class: 'row' }, button), result);
}

/** Gearbox, vibration and the control list. How much help is the mode picker's; bikes are in the garage. */
export function setupPanel(
  get: () => RideConfig, change: Change, input: Input, onPreset: () => void, vibration: HTMLElement,
  helpers: { on: boolean; change(on: boolean): void },
) {
  const wheels = el('input', { type: 'checkbox', 'data-test': 'training-wheels' });
  wheels.checked = helpers.on;
  wheels.addEventListener('change', () => helpers.change(wheels.checked));
  const gearbox = el('input', { type: 'checkbox', 'data-test': 'auto' });
  const controls = el('div');
  const preset = el('select', { 'data-test': 'preset' },
    ...(Object.keys(PAD_PRESETS) as PadPresetName[]).map((id) => el('option', { value: id }, PRESET_NAMES[id])));
  preset.value = input.preset;
  preset.addEventListener('change', () => {
    input.setPreset(preset.value as PadPresetName);
    onPreset();
  });
  const pad = el('p', { class: 'pad', role: 'status', 'data-test': 'pad' });

  gearbox.addEventListener('change', () => change({ ...get(), autoGearbox: gearbox.checked }));
  gearbox.checked = get().autoGearbox;

  let shown = '';
  return {
    node: el('div', { class: 'setup' },
      el('div', {}, pad, el('label', { class: 'field' }, el('span', {}, 'Controls'), preset),
        el('label', { class: 'field' }, el('span', {}, 'Automatic gearbox'), gearbox),
        el('label', { class: 'field' }, el('span', {}, 'Training wheels in Training'), wheels), vibration),
      el('div', {}, controls)),
    update(detected: string | null, labels: readonly string[]) {
      const key = `${detected}|${labels.join()}|${input.preset}`;
      if (key === shown) return;
      shown = key;
      pad.textContent = detected ? `Controller detected: ${detected}` : 'No controller detected: press any button on it.';
      controls.replaceChildren(controlList(labels, input.preset));
    },
  };
}

/** What each of the sim's sliders does, in a rider's words. "No assist" marks the raw end of the assist scale. */
const SIM_NAMES: Record<string, string> = {
  'tyre.overall': 'Overall grip',
  'tyre.sideGrip': 'Sideways grip',
  'corner.pull': 'How hard it turns at full stick',
  'modes.bodyGain.0': 'Reward for body position in Pro',
  'modes.bodyGain.1': 'Reward for body position in Weekend',
  'corner.bodyMore': 'Extra body reward in fast corners',
  'corner.build': 'How fast it tips into turns',
  'corner.scrub': 'Speed lost by turning hard',
  'drift.angle': 'How far a slide hangs out',
  'air.trimAngle': 'Body tilt in the air',
  'air.levelTorque.0': 'Auto-levelling in air (no assist)',
  'air.throttleLift': 'Throttle lifts nose',
  'air.brakeDrop': 'Rear brake drops nose',
  'rider.limbs.y.stiffness': 'Leg stiffness',
  'rider.crouch': 'Crouch depth',
  'rider.reachForward': 'How far forward you move',
  'rider.reachBack': 'How far back you move',
  'steering.inputRate': 'Steering response',
  'tyre.latStiffness': 'Sharpness of the tires',
  'crash.stopSpeed.0': 'Hard landings survived (no assist)',
};
/** About 50 steps across a range, in round numbers. */
const niceStep = (range: number) => {
  const ten = 10 ** Math.floor(Math.log10(range / 50));
  return [1, 2, 5, 10].map((m) => m * ten).find((s) => s >= range / 80)!;
};

/** Collapsible live sliders, and a button that copies the numbers. */
export function feelPanel(
  get: () => RideConfig, change: Change, controller: Input, onTuning: () => void,
  tune: (path: string, value: number) => void,
) {
  const assist = slider('Assist', 0.25, 1, get().assist, (v) => change({ ...get(), assist: v }));
  assist.input.dataset.feel = 'assist';
  const feel = FEEL_KEYS.map((key) => {
    const s = slider(FEEL_NAMES[key], 0.5, 1.6, get().feel[key], (v) =>
      change({ ...get(), feel: { ...get().feel, [key]: v } }));
    s.input.dataset.feel = key;
    return { key, ...s };
  });
  const sim = FEEL_SLIDERS.map(({ path, name, min, max }) => {
    const step = niceStep(max - min);
    const format = (v: number) => v.toFixed(Math.max(0, -Math.floor(Math.log10(step) + 1e-9)));
    const s = slider(SIM_NAMES[path] ?? name, min, max, readTuning(path), (v) => {
      tune(path, v);
      mark();
    }, step, format);
    s.input.dataset.sim = path;
    const back = el('button', {
      type: 'button', title: 'Reset to default', 'data-reset': path,
      click: (e) => {
        e.preventDefault();
        restore();
      },
    }, '↺');
    const mark = () => (back.disabled = readTuning(path) === SLIDER_DEFAULTS.get(path));
    const restore = () => {
      back.blur();
      tune(path, SLIDER_DEFAULTS.get(path)!);
      s.set(SLIDER_DEFAULTS.get(path)!);
      mark();
    };
    mark();
    return { node: el('div', { class: 'tune' }, s.row, back), restore };
  });
  const PART_NAMES: Record<AnalogPart, string> = {
    leftStick: 'Left stick', rightStick: 'Right stick', leftTrigger: 'L2', rightTrigger: 'R2',
  };
  const FIELDS: Record<keyof StickTuning, [string, number, (v: number) => string]> = {
    deadZone: ['dead zone', 0.01, percent], saturation: ['full at', 0.01, percent],
    curve: ['curve', 0.05, (v) => v.toFixed(2)],
  };
  const tuning = ANALOG_PARTS.flatMap((part) =>
    (Object.keys(FIELDS) as (keyof StickTuning)[]).map((field) => {
      const [name, step, format] = FIELDS[field];
      const { min, max } = TUNING_LIMITS[field];
      const s = slider(`${PART_NAMES[part]} ${name}`, min, max, controller.tuning[part][field], (v) => {
        controller.setTuning(part, { [field]: v });
        onTuning();
      }, step, format);
      s.input.dataset.tuning = `${part}.${field}`;
      return { part, field, ...s };
    }));
  const resetTuning = el('button', {
    type: 'button',
    click: () => {
      resetTuning.blur();
      for (const t of tuning) {
        controller.setTuning(t.part, { [t.field]: DEFAULT_TUNING[t.part][t.field] });
        t.set(DEFAULT_TUNING[t.part][t.field]);
      }
      onTuning();
    },
  }, 'Default controller feel');
  const text = el('textarea', { readonly: '', rows: '8', hidden: '', 'data-test': 'settings' });
  const copied = el('span', { role: 'status' });
  const copy = el('button', { type: 'button', 'data-test': 'copy', click: () => void copyOut() }, 'Copy settings');
  async function copyOut(): Promise<void> {
    copy.blur();
    text.value = settingsText(get(), controller);
    text.hidden = false;
    try {
      await navigator.clipboard.writeText(text.value);
      copied.textContent = 'Copied.';
    } catch {
      // Pages opened from a file may not use the clipboard: leave it selected.
      text.select();
      copied.textContent = document.execCommand('copy') ? 'Copied.' : 'Press Ctrl+C to copy.';
      text.blur();
    }
  }
  const reset = el('button', {
    type: 'button',
    click: () => {
      reset.blur();
      for (const f of feel) f.set(1);
      change({ ...get(), feel: defaultFeel() });
      for (const s of sim) s.restore();
    },
  }, 'Reset to default');
  return {
    node: el('details', { class: 'feel panel' },
      el('summary', {}, 'Feel'), assist.row,
      el('h3', {}, 'Handling'), ...sim.map((s) => s.node),
      el('h3', {}, 'This bike'), ...feel.map((f) => f.row),
      el('details', { class: 'sticks' }, el('summary', {}, 'Controller'), ...tuning.map((t) => t.row), resetTuning),
      el('div', { class: 'row' }, copy, reset, copied), text),
    update() {
      assist.set(get().assist);
    },
  };
}

/** The first connected pad, converted to the standard layout where that is needed. */
export function connectedPad(): { id: string; buttons: number[]; axes: readonly number[] } | null {
  let list: (Gamepad | null)[] = [];
  try {
    list = [...(navigator.getGamepads?.() ?? [])];
  } catch {
    return null;
  }
  const pad = list.find((p) => p?.connected);
  if (!pad) return null;
  const raw = { axes: pad.axes, buttons: pad.buttons.map((b) => b.value) };
  const std = pad.mapping === 'standard' ? raw : standardFromRawDs4(pad.id, raw) ?? raw;
  return { id: pad.id, buttons: [...std.buttons], axes: std.axes };
}

export type Direction = 'up' | 'down' | 'left' | 'right';
export interface Rect { left: number; top: number; right: number; bottom: number }

const NAV_TOLERANCE = 4, SIDEWAYS = 90;

/** Index of the nearest rect in `dir` from `rects[from]`, or -1 if none lies that way. */
export function nearestInDirection(rects: readonly Rect[], from: number, dir: Direction): number {
  const a = rects[from];
  if (!a) return -1;
  const ax = (a.left + a.right) / 2, ay = (a.top + a.bottom) / 2;
  const vertical = dir === 'up' || dir === 'down';
  let best = -1, bestScore = Infinity;
  for (let i = 0; i < rects.length; i++) {
    if (i === from) continue;
    const b = rects[i]!;
    if (b.right - b.left <= 0 || b.bottom - b.top <= 0) continue;
    const bx = (b.left + b.right) / 2, by = (b.top + b.bottom) / 2;
    let primary: number;
    if (dir === 'down') {
      if (b.top < a.bottom - NAV_TOLERANCE || by <= ay + 1) continue;
      primary = Math.max(0, b.top - a.bottom);
    } else if (dir === 'up') {
      if (b.bottom > a.top + NAV_TOLERANCE || by >= ay - 1) continue;
      primary = Math.max(0, a.top - b.bottom);
    } else if (dir === 'right') {
      if (b.left < a.right - NAV_TOLERANCE || bx <= ax + 1) continue;
      primary = Math.max(0, b.left - a.right);
    } else {
      if (b.right > a.left + NAV_TOLERANCE || bx >= ax - 1) continue;
      primary = Math.max(0, a.left - b.right);
    }
    const crossGap = vertical
      ? Math.max(0, a.left - b.right, b.left - a.right)
      : Math.max(0, a.top - b.bottom, b.top - a.bottom);
    // Sideways means beside it, not somewhere up the page.
    if (!vertical && crossGap > SIDEWAYS) continue;
    const crossCenter = vertical ? Math.abs(bx - ax) : Math.abs(by - ay);
    const score = primary + crossGap * 3 + crossCenter * 0.15;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

const rectOf = (n: HTMLElement): Rect => (n instanceof HTMLButtonElement || n.tagName === 'SUMMARY' ? n : n.closest('label') ?? n).getBoundingClientRect();

/**
 * D-pad or left stick moves to the nearest control in that direction on screen
 * (or changes a focused list or slider with left/right); L1/R1 switch page tabs,
 * Cross presses, Circle goes back. Call once per frame while the menu is open.
 */
export function padNavigator(menu: HTMLElement) {
  let held: boolean[] = [true, true, true, true, true, true, true, true];
  return (pad: ReturnType<typeof connectedPad>) => {
    const b = pad?.buttons ?? [];
    const x = pad?.axes[0] ?? 0;
    const y = pad?.axes[1] ?? 0;
    const down = [
      (b[12] ?? 0) > 0.5 || y < -0.6, (b[13] ?? 0) > 0.5 || y > 0.6,
      (b[14] ?? 0) > 0.5 || x < -0.6, (b[15] ?? 0) > 0.5 || x > 0.6,
      (b[0] ?? 0) > 0.5, (b[1] ?? 0) > 0.5,
      (b[4] ?? 0) > 0.5, (b[5] ?? 0) > 0.5,
    ];
    const [up, dn, left, right, cross, circle, l1, r1] = down.map((v, i) => v && !held[i]);
    held = down;
    const items = [...menu.querySelectorAll<HTMLElement>('button, select, input, textarea, summary')]
      .filter((n) => n.checkVisibility());
    if (circle) return items.find((n) => n.dataset.back !== undefined)?.click();
    if (l1 || r1) {
      const tabs = [...menu.querySelectorAll<HTMLElement>('[data-pages] button')].filter((n) => n.checkVisibility());
      if (tabs.length > 1) {
        const i = tabs.findIndex((n) => n.getAttribute('aria-pressed') === 'true');
        tabs[(i < 0 ? 0 : i + (r1 ? 1 : -1) + tabs.length) % tabs.length]?.click();
        return;
      }
    }
    const now = items.indexOf(document.activeElement as HTMLElement);
    const at = items[now];
    if (at && (left || right)) {
      const step = right ? 1 : -1;
      if (at instanceof HTMLSelectElement) {
        at.selectedIndex = Math.min(at.length - 1, Math.max(0, at.selectedIndex + step));
        at.dispatchEvent(new Event('change'));
        return;
      }
      if (at instanceof HTMLInputElement && at.type === 'range') {
        if (step > 0) at.stepUp();
        else at.stepDown();
        at.dispatchEvent(new Event('input'));
        return;
      }
      if (at instanceof HTMLInputElement && at.type === 'text') return;
    }
    const dir: Direction | null = up ? 'up' : dn ? 'down' : left ? 'left' : right ? 'right' : null;
    if (dir) {
      if (now < 0) (up ? items[items.length - 1] : items[0])?.focus();
      else {
        const next = nearestInDirection(items.map(rectOf), now, dir);
        if (next >= 0) items[next]?.focus();
      }
    }
    if (cross) at?.click();
  };
}

/** Volume and mute, with a hint while the browser is still keeping sound back. */
export function soundPanel(sound: Sound, onChange: () => void) {
  const set = (next: Parameters<Sound['set']>[0]) => {
    sound.set(next);
    onChange();
  };
  const volume = slider('Volume', 0, 1, sound.volume, (v) => set({ volume: v }));
  volume.input.dataset.test = 'volume';
  const mute = el('input', { type: 'checkbox', 'data-test': 'mute' });
  mute.addEventListener('change', () => {
    set({ muted: mute.checked });
    mute.blur();
  });
  const hint = el('small', { class: 'sound-hint', 'data-test': 'sound-hint' }, 'Click or press a key for sound.');
  return {
    node: el('div', { class: 'sound' }, volume.row, el('label', { class: 'check' }, mute, ' Mute'), hint),
    update() {
      mute.checked = sound.muted;
      volume.set(sound.volume);
      hint.hidden = !sound.blocked;
    },
  };
}
