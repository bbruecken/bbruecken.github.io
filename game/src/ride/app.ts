import { createSound } from '../audio/sound.ts';
import { createInput } from '../input/input.ts';
import { createMixer, sampleBike } from '../input/rumble-mix.ts';
import { createRumble, DEFAULT_RUMBLE, type ActuatorPad } from '../input/rumble.ts';
import { el, setText } from '../lab/dom.ts';
import { number } from '../lab/text.ts';
import { createTestTrack } from '../sim/ground.ts';
import { createCapture } from './capture.ts';
import { wheelGaps } from './gaps.ts';
import { connectedPad, feelPanel, padNavigator, setupPanel, soundPanel, startButtons, vibrationPanel } from './menu.ts';
import { Recorder } from './record.ts';
import { replayView } from './replay-view.ts';
import { RideScene } from './scene.ts';
import { loadSettings, loadSound, saveSettings, saveSound } from './settings.ts';
import { DT, RideSession, type RideEvent } from './session.ts';
import { defaultConfig, type RideConfig } from './setup.ts';
import { telemetryPanel, type Readable } from './telemetry.ts';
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

/** Shown on the start screen. */
const CHANGES = [
  'Full stick and full gas slides the rear out and holds it, from standstill to about 50 km/h. Ease the gas and it grips again.',
  'Lock the rear brake and steer to swing the rear out either way. Letting go hooks it up gently.',
  'Full front brake with full stick turns in much more. Braking out of a wheelie sets the front down with the wheel still rolling.',
  'Throwing the stick from side to side no longer drops the bike.',
  'Wheelies stay upright when the stick is not pulled quite straight, and warn you longer before they loop.',
  'Backflips come right round: body fully back and full gas off a big jump. Let go as the wheels come under; body forward gets you out.',
];

export function startRide(root: HTMLElement): void {
  const ground = createTestTrack();
  const saved = loadSettings();
  const input = createInput({ preset: saved.preset, tuning: saved.tuning });
  const recorder = new Recorder();
  const controller = () => ({ preset: input.preset, tuning: structuredClone(input.tuning) });
  const session = new RideSession(ground, { ...defaultConfig(), ...saved.config }, recorder, controller);
  const capture = createCapture(recorder, () => recorder.finalCheck(session.sim), (text) => say(text));
  // Vibration only reads the sim: it has no part in what is ridden or recorded.
  const vibration = { ...DEFAULT_RUMBLE, ...saved.rumble };
  const mixer = createMixer({ engine: () => vibration.engine });
  const rumble = createRumble(() =>
    input.padIndex === null ? null : (navigator.getGamepads?.()[input.padIndex] ?? null) as ActuatorPad | null);
  rumble.strength = vibration.strength;
  let rumbleRespawns = -1;
  /** After the frame's ticks: `seconds` is the time they simulated. */
  function vibrate(seconds: number): void {
    if (session.respawns !== rumbleRespawns) {
      rumbleRespawns = session.respawns;
      mixer.reset();
      rumble.stop();
    }
    if (input.device !== 'gamepad') return rumble.stop();
    if (seconds > 0)
      rumble.play(mixer.update(sampleBike(
        session.sim.view, session.sim.tyres, session.spec, ground, session.input?.throttle ?? 0,
      ), seconds));
  }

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
  const build = el('small', { class: 'build', 'data-test': 'build' }, `build ${capture.build}`);
  const drive = el('div', { class: 'panel drive' }, el('div', {}, speed, el('small', {}, ' km/h')), gear, engine, rep);
  const banner = el('div', { class: 'banner', role: 'status', hidden: '', 'data-test': 'banner' });
  const readout = telemetryPanel();
  let repWanted = true;
  const toast = el('div', { class: 'toast', role: 'status', hidden: '', 'data-test': 'toast' });
  let toastUntil = 0;
  const say = (text: string) => {
    toast.textContent = text;
    toast.hidden = false;
    toastUntil = performance.now() + 1500;
  };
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
  const remember = () => {
    recorder.change({ controller: controller() });
    saveSettings(config, { preset: input.preset, tuning: input.tuning, rumble: vibration });
  };
  const change = (next: RideConfig) => {
    config = next;
    session.configure(next);
    remember();
  };
  const setup = setupPanel(() => config, change, input, remember, vibrationPanel(vibration, () => {
    rumble.strength = vibration.strength;
    remember();
  }, () => rumble.test()));
  const feel = feelPanel(() => config, change, input, remember, (path, value) => session.setTuning(path, value));
  const startAt = (feature: FeatureId | null) => {
    session.startAt(feature);
    resume();
  };
  const menuStarts = startButtons(startAt);
  const sideStarts = startButtons(startAt);
  const go = el('button', { type: 'button', class: 'go', 'data-test': 'go', click: () => resume() }, 'Ride');
  const title = el('h2', {}, 'Test track');
  const why = el('p', { class: 'why' });
  let telemetryWanted = false;
  const replay = replayView(ground, () => {
    pause('');
    rumble.stop();
    for (const node of [menu, side, pauseButton, rep, banner, capture.dialog]) node.hidden = true;
    side.after(readout.node);
    readout.node.classList.add('floating');
    readout.node.hidden = false;
  }, () => {
    side.append(readout.node);
    readout.node.classList.remove('floating');
    banner.hidden = true;
    readout.node.hidden = !telemetryWanted;
    // The same Esc press is waiting in the input layer: it must not also resume.
    while (input.takePause());
    rep.hidden = !repWanted;
    side.hidden = menu.hidden = false;
    go.focus();
  });
  // ---- Sound ---------------------------------------------------------------
  const sound = createSound(ground, loadSound());
  const soundControls = () => soundPanel(sound, () => saveSound(sound));
  const menuSound = soundControls();
  const sideSound = soundControls();
  const soundFrame = (src: Parameters<typeof sound.frame>[0], count: number, dt: number) => {
    sound.pad(connectedPad()?.buttons);
    sound.frame(src, count, dt);
    menuSound.update();
    sideSound.update();
  };

  const saveButtons = () => [
    el('button', { type: 'button', 'data-test': 'save', click: (e) => {
      (e.currentTarget as HTMLElement).blur();
      pause('');
      capture.openDialog();
    } }, 'Save session (F2)'),
    el('button', { type: 'button', 'data-test': 'watch', click: (e) => {
      (e.currentTarget as HTMLElement).blur();
      pause('');
      replay.file.click();
    } }, 'Watch a replay'),
  ];
  const menu = el('div', { class: 'menu', role: 'dialog', 'aria-label': 'Setup', 'data-test': 'menu' },
    el('div', { class: 'panel sheet' }, title, why, el('div', { class: 'row' }, go, menuStarts.node),
      el('div', { class: 'changes', 'data-test': 'changes' },
        el('strong', {}, `New in this build (${capture.build})`),
        el('ul', {}, ...CHANGES.map((c) => el('li', {}, c)))),
      setup.node,
      menuSound.node,
      capture.folderControls ?? '', el('div', { class: 'row' }, ...saveButtons()),
      el('p', { class: 'marking' }, 'While riding, mark the last few seconds: M or Triangle = felt wrong, ' +
        'N or Circle = felt good (Classic layout: R3 and L3).'),
      capture.status, replay.message));
  const side = el('div', { class: 'side' }, el('div', { class: 'panel' }, sideStarts.node), feel.node,
    el('div', { class: 'panel row' },
      toggle('Telemetry', false, 'show-telemetry', (on) => (readout.node.hidden = !(telemetryWanted = on))),
      toggle('Rep', true, 'show-rep', (on) => (rep.hidden = !(repWanted = on))),
      toggle('Dirt spray', true, 'show-dirt', (on) => (scene.roost.on = on))),
    el('div', { class: 'panel row' }, ...saveButtons()),
    el('div', { class: 'panel' }, sideSound.node),
    readout.node);
  const pauseButton = el('button', { type: 'button', class: 'pause', click: () => pause('') }, 'Pause');
  root.append(drive, banner, toast, side, pauseButton, build, menu, replay.node, replay.file, capture.dialog);
  const navigate = padNavigator(menu);

  let paused = true;
  let started = false;
  function pause(reason: string): void {
    setText(why, reason);
    if (paused) return;
    paused = true;
    rumble.stop();
    menu.hidden = false;
    pauseButton.hidden = true;
    setText(title, 'Paused');
    go.textContent = 'Resume';
    go.focus();
    capture.flush();
  }
  function resume(): void {
    capture.dialog.hidden = true;
    // Presses made in the menu are not for the bike. Cross, which pressed
    // "Ride", is also gear up: reading a few times empties the queued shifts.
    while (input.takeRestart());
    for (let i = 0; i < 3; i++) input.read(0);
    while (input.takeMark());
    rumble.stop();
    mixer.reset();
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
    if (e.code !== 'Escape') return;
    if (replay.active) return replay.close();
    if (paused && (t.tagName === 'SELECT' || (t as HTMLInputElement).type === 'range')) resume();
  });

  window.addEventListener('keydown', (e) => {
    if (e.code !== 'F2' || e.repeat || replay.active) return;
    e.preventDefault();
    // Straight to files, with no questions: the dialog is there for notes.
    void capture.save();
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
  const times = { sim: [] as number[], render: [] as number[], record: [] as number[], sound: [] as number[] };
  const note = (list: number[], v: number) => {
    list.push(v);
    if (list.length > 600) list.shift();
  };

  function updateHud(from: Readable, now: number): void {
    const t = from.telemetry;
    const p = from.sim.view.powertrain;
    setText(speed, String(Math.round((t?.speed ?? 0) * 3.6)));
    const spec = from.spec.powertrain;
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
    readout.update(from, now);
  }

  function frame(now: number): void {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    const device = input.device;
    input.poll();
    const pad = connectedPad();
    if (hadPad && !pad && device === 'gamepad') pause('Controller disconnected.');
    hadPad = pad !== null;

    const playback = replay.active ? replay.frame(dt) : null;
    if (playback) {
      // Options or Esc leaves the replay. Nothing is recorded meanwhile.
      if (input.takePause()) replay.close();
      while (input.takeRestart());
      while (input.takeMark());
      updateHud(playback, playback.time * 1000);
      banner.hidden = !playback.sim.view.crashed;
      if (playback.sim.view.crashed) {
        banner.textContent = `CRASHED: ${CRASHES[playback.reason ?? ''] ?? 'down'}`;
        banner.className = 'banner bad';
      }
      scene.render(playback, playback.blend, playback.dt);
      soundFrame(playback.dt > 0 ? playback : null, playback.respawns, playback.dt);
      requestAnimationFrame(frame);
      return;
    }
    if (input.takePause()) {
      if (paused) resume();
      else pause('');
    }
    let blend = 1;
    if (!paused) {
      // Instant, and before this frame's ticks.
      if (input.takeRestart()) session.respawn();
      const marked = input.takeMark();
      if (marked && recorder.mark(marked)) say(`Marked: felt ${marked === 'bad' ? 'wrong' : 'good'}`);
      const before = performance.now();
      recorder.frame(dt * 1000, connectedPad());
      note(times.record, performance.now() - before);
      const from = performance.now();
      let ticks = 0;
      blend = session.advance(dt, (step) => {
        ticks++;
        return input.read(step);
      }, report);
      note(times.sim, performance.now() - from);
      vibrate(ticks * DT);
    } else {
      setup.update(pad?.id ?? null, input.buttonLabels);
      feel.update();
      if (capture.dialog.hidden) navigate(pad);
      while (input.takeMark());
    }
    updateHud(session, now);
    if (now > bannerUntil) banner.hidden = true;
    if (now > toastUntil) toast.hidden = true;
    const from = performance.now();
    scene.render(session, blend, paused ? 0 : dt);
    note(times.render, performance.now() - from);
    const heard = performance.now();
    soundFrame(paused ? null : session, session.respawns, dt);
    note(times.sound, performance.now() - heard);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // For checks from the browser console and automated tests.
  Object.assign(window, {
    replay: {
      load: replay.load, select: replay.select, seek: replay.seek, play: replay.play,
      attempts: replay.attempts, state: replay.state, close: replay.close,
    },
    moto: {
      session, ground, log, times, recorder,
      sound,
      get paused() { return paused; },
      get info() { return scene.info; },
      get camera() { return scene.chase; },
      get roost() { return scene.roost.state; },
      gaps: () => (scene.bike ? wheelGaps(scene.bike, ground) : null),
    },
  });
}
