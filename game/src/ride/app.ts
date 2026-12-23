import { createInput } from '../input/input.ts';
import { el, setText } from '../lab/dom.ts';
import { number } from '../lab/text.ts';
import { createTestTrack } from '../sim/ground.ts';
import { wheelGaps } from './gaps.ts';
import { connectedPad, feelPanel, padNavigator, setupPanel, startButtons } from './menu.ts';
import { RideScene } from './scene.ts';
import { loadSettings, saveSettings } from './settings.ts';
import { RideSession, type RideEvent } from './session.ts';
import { defaultConfig, type RideConfig } from './setup.ts';
import { telemetryPanel } from './telemetry.ts';
import type { FeatureId } from './track.ts';

const CRASHES: Record<string, string> = {
  rider: 'the rider hit the ground',
  bars: 'the handlebars hit the ground',
  frame: 'the frame hit hard',
  impact: 'too hard a landing for the suspension',
  pose: 'landed before getting back on the bike',
  sideways: 'landed sideways',
  'tip-over': 'fell over',
  'loop-out': 'looped out or went over the bars',
};

export function startRide(root: HTMLElement): void {
  const ground = createTestTrack();
  const saved = loadSettings();
  const session = new RideSession(ground, { ...defaultConfig(), ...saved.config });
  const input = createInput({ preset: saved.preset, tuning: saved.tuning });

  const canvas = el('canvas', { 'aria-label': 'Test track', role: 'img' });
  root.append(el('h1', { class: 'hidden' }, 'Moto test track'), canvas);
  let scene: RideScene;
  try {
    scene = new RideScene(canvas, ground);
  } catch {
    root.append(el('p', { class: 'fatal' }, 'This browser cannot draw 3D graphics.'));
    return;
  }

  // ---- Heads-up display ----------------------------------------------------
  const speed = el('strong', { class: 'speed', 'data-test': 'speed' });
  const gear = el('div', { 'data-test': 'gear' });
  const engine = el('div', { class: 'bar' }, el('span'));
  const rep = el('small', { 'data-test': 'rep' });
  const drive = el('div', { class: 'panel drive' }, el('div', {}, speed, el('small', {}, ' km/h')), gear, engine, rep);
  const banner = el('div', { class: 'banner', role: 'status', hidden: '', 'data-test': 'banner' });
  const readout = telemetryPanel();
  const toggle = (label: string, on: boolean, test: string, set: (on: boolean) => void) => {
    const box = el('input', { type: 'checkbox', 'data-test': test });
    box.checked = on;
    set(on);
    box.addEventListener('change', () => {
      set(box.checked);
      box.blur();
    });
    return el('label', { class: 'check' }, box, ` ${label}`);
  };

  // ---- Menu and feel -------------------------------------------------------
  let config = session.config;
  const remember = () => saveSettings(config, input);
  const change = (next: RideConfig) => {
    config = next;
    session.configure(next);
    remember();
  };
  const setup = setupPanel(() => config, change, input, remember);
  const feel = feelPanel(() => config, change, input, remember);
  const startAt = (feature: FeatureId | null) => {
    session.startAt(feature);
    resume();
  };
  const menuStarts = startButtons(startAt);
  const sideStarts = startButtons(startAt);
  const go = el('button', { type: 'button', class: 'go', 'data-test': 'go', click: () => resume() }, 'Ride');
  const title = el('h2', {}, 'Test track');
  const why = el('p', { class: 'why' });
  const menu = el('div', { class: 'menu', role: 'dialog', 'aria-label': 'Setup', 'data-test': 'menu' },
    el('div', { class: 'panel sheet' }, title, why, el('div', { class: 'row' }, go, menuStarts.node), setup.node));
  const side = el('div', { class: 'side' }, el('div', { class: 'panel' }, sideStarts.node), feel.node,
    el('div', { class: 'panel row' },
      toggle('Telemetry', false, 'show-telemetry', (on) => (readout.node.hidden = !on)),
      toggle('Rep', true, 'show-rep', (on) => (rep.hidden = !on))),
    readout.node);
  const pauseButton = el('button', { type: 'button', class: 'pause', click: () => pause('') }, 'Pause');
  root.append(drive, banner, side, pauseButton, menu);
  const navigate = padNavigator(menu);

  let paused = true;
  let started = false;
  function pause(reason: string): void {
    setText(why, reason);
    if (paused) return;
    paused = true;
    menu.hidden = false;
    pauseButton.hidden = true;
    setText(title, 'Paused');
    go.textContent = 'Resume';
    go.focus();
  }
  function resume(): void {
    // Presses made in the menu are not for the bike. Cross, which pressed
    // "Ride", is also gear up: reading a few times empties the queued shifts.
    while (input.takeRestart());
    for (let i = 0; i < 3; i++) input.read(0);
    paused = false;
    started = true;
    menu.hidden = true;
    pauseButton.hidden = false;
    (document.activeElement as HTMLElement | null)?.blur();
  }
  pauseButton.hidden = true;
  go.focus();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && started) pause('Paused while the tab was hidden.');
  });
  // The input layer ignores keys while a list or slider has focus; still let Esc close.
  window.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.code === 'Escape' && paused && (t.tagName === 'SELECT' || (t as HTMLInputElement).type === 'range')) resume();
  });

  // ---- Events --------------------------------------------------------------
  let bannerUntil = 0;
  const show = (text: string, tone: string, seconds: number) => {
    banner.textContent = text;
    banner.className = `banner ${tone}`;
    banner.hidden = false;
    bannerUntil = performance.now() + seconds * 1000;
  };
  const log: RideEvent[] = [];
  function report(e: RideEvent): void {
    log.push(e);
    if (log.length > 500) log.shift();
    if (e.type === 'crash') show(`CRASHED: ${CRASHES[e.reason ?? ''] ?? 'down'}`, 'bad', 1.5);
    if (e.type === 'lap') show(`Finished in ${e.time.toFixed(1)} s`, 'good', 4);
  }

  // ---- Frame ---------------------------------------------------------------
  const size = () => scene.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
  window.addEventListener('resize', size);
  size();

  let hadPad = false;
  let last = performance.now();
  /** Milliseconds per frame, newest last. */
  const times = { sim: [] as number[], render: [] as number[] };
  const note = (list: number[], v: number) => {
    list.push(v);
    if (list.length > 600) list.shift();
  };

  function updateHud(now: number): void {
    const t = session.telemetry;
    const p = session.sim.view.powertrain;
    setText(speed, String(Math.round((t?.speed ?? 0) * 3.6)));
    const spec = session.spec.powertrain;
    let share = p.charge;
    if (p.kind === 'gas' && spec.kind === 'gas') {
      setText(gear, `Gear ${p.gear} · ${p.stalled ? 'stalled: clutch + throttle' : `${Math.round(p.rpm / 100) * 100} rpm`}`);
      share = p.rpm / spec.limitRpm;
    } else setText(gear, `Charge ${Math.round(p.charge * 100)}% · heat ${Math.round(p.heat * 100)}%`);
    (engine.firstElementChild as HTMLElement).style.width = `${Math.round(Math.min(1, share) * 100)}%`;
    const { scorer } = session;
    setText(rep, `Rep ${number(scorer.banked)} · at stake ${number(scorer.pending)} ×${scorer.multiplier}`);
    menuStarts.update(session.progress.pinned);
    sideStarts.update(session.progress.pinned);
    readout.update(session, now);
  }

  function frame(now: number): void {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    const device = input.device;
    input.poll();
    const pad = connectedPad();
    if (hadPad && !pad && device === 'gamepad') pause('Controller disconnected.');
    hadPad = pad !== null;

    if (input.takePause()) {
      if (paused) resume();
      else pause('');
    }
    let blend = 1;
    if (!paused) {
      // Instant, and before this frame's ticks.
      if (input.takeRestart()) session.respawn();
      const from = performance.now();
      blend = session.advance(dt, (step) => input.read(step), report);
      note(times.sim, performance.now() - from);
    } else {
      setup.update(pad?.id ?? null, input.buttonLabels);
      feel.update();
      navigate(pad);
    }
    updateHud(now);
    if (now > bannerUntil) banner.hidden = true;
    const from = performance.now();
    scene.render(session, blend, paused ? 0 : dt);
    note(times.render, performance.now() - from);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // For checks from the browser console and automated tests.
  Object.assign(window, {
    moto: {
      session, ground, log, times,
      get paused() { return paused; },
      get info() { return scene.info; },
      get camera() { return scene.chase; },
      gaps: () => (scene.bike ? wheelGaps(scene.bike, ground) : null),
    },
  });
}
