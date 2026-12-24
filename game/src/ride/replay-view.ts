/** Watching a saved session in the page. */
import type { MapDef } from '../contracts/map.ts';
import { el, setText } from '../lab/dom.ts';
import { getMap } from '../maps/index.ts';
import { prepare, type Playback } from './player.ts';
import { readSession, SessionError, type Session } from './record.ts';
import { simBuild } from './rerun.ts';

const SPEEDS = [1, 0.5, 0.25, 0.1];

export function replayView(
  /** Shows the place an attempt was ridden in. */
  showMap: (map: MapDef) => void, onOpen: () => void, onClose: () => void,
) {
  let session: Session | null = null;
  let playback: Playback | null = null;
  let time = 0;
  let speed = 1;
  let playing = false;
  let jumps = 0;
  let problems: string[] = [];

  const message = el('p', { class: 'why', role: 'status', 'data-test': 'replay-message' });
  const file = el('input', { type: 'file', accept: '.gz,.json', hidden: '', 'data-test': 'replay-file' });
  const pick = el('select', { 'data-test': 'replay-attempt', 'aria-label': 'Attempt' });
  const playButton = el('button', { type: 'button', 'data-test': 'replay-play', click: () => play(!playing) }, 'Play');
  const scrub = el('input', { type: 'range', min: '0', step: '0.001', 'data-test': 'replay-scrub', 'aria-label': 'Time' });
  const clock = el('output', { 'data-test': 'replay-clock' });
  const rate = el('select', { 'data-test': 'replay-speed', 'aria-label': 'Speed' },
    ...SPEEDS.map((s) => el('option', { value: String(s) }, `${s}×`)));
  const marks = el('div', { class: 'row', 'data-test': 'replay-marks' });
  const info = el('p', { 'data-test': 'replay-info' });
  const node = el('div', { class: 'replay panel', hidden: '', 'data-test': 'replay' },
    info, marks,
    el('div', { class: 'row' }, pick, playButton, rate, clock,
      el('button', { type: 'button', 'data-test': 'replay-close', click: () => close() }, 'Close replay')),
    scrub);

  function play(on: boolean): void {
    if (on && playback && time >= playback.length) seek(0);
    playing = on;
    playButton.textContent = on ? 'Pause' : 'Play';
    playButton.blur();
  }

  function seek(to: number): void {
    if (!playback) return;
    time = Math.min(playback.length, Math.max(0, to));
    jumps++;
    show();
  }

  function show(): void {
    if (!playback) return;
    scrub.value = String(time);
    setText(clock, `${time.toFixed(2)} / ${playback.length.toFixed(2)} s`);
  }

  function select(index: number): void {
    if (!session?.attempts[index]) return;
    play(false);
    const map = getMap(session.attempts[index].ground?.id);
    showMap(map);
    playback = prepare(session.attempts[index], map.ground, session.build.sim);
    pick.value = String(index);
    scrub.max = String(playback.length);
    const { attempt: a, check } = playback;
    info.textContent = [
      map.name,
      `${a.config.bike}, assist ${Math.round(a.assist * 100)}%`,
      a.crash ? `crashed: ${a.crash.reason}` : 'no crash',
      !check.sameBuild
        ? `Recorded on another build (${session.build.sim}; this is ${simBuild()}): you see what this build does with those controls, not what was ridden.`
        : check.mismatch
          ? `This replay drifts from what was ridden from ${(check.mismatch.tick / 240).toFixed(2)} s.`
          : 'Matches the recording.',
      ...problems,
    ].join(' · ');
    marks.replaceChildren(...session.marks.filter((m) => m.attempt === a.n).map((m) => el('button', {
      type: 'button', 'data-mark': m.kind, title: m.note,
      // Start where the few seconds in question start.
      click: () => seek(m.tick / 240 - 3),
    }, `${m.kind === 'bad' ? '✗' : '✓'} ${(m.tick / 240).toFixed(1)} s${m.note ? `: ${m.note}` : ''}`)));
    seek(0);
  }

  function close(): void {
    if (node.hidden) return;
    play(false);
    node.hidden = true;
    session = playback = null;
    onClose();
  }

  async function load(bytes: ArrayBuffer): Promise<boolean> {
    try {
      const opened = await readSession(bytes);
      if (opened.session.attempts.length === 0)
        throw new SessionError(['This file has no attempt that can be replayed.', ...opened.problems].join(' '));
      session = opened.session;
      problems = opened.problems;
      pick.replaceChildren(...session.attempts.map((a, i) =>
        el('option', { value: String(i) }, `Attempt ${a.n}: ${(a.ticks / 240).toFixed(1)} s${a.crash ? ', crash' : ''}`)));
      message.textContent = '';
      onOpen();
      node.hidden = false;
      select(0);
      return true;
    } catch (e) {
      message.textContent = e instanceof SessionError ? e.message : 'This file could not be replayed.';
      return false;
    }
  }

  file.addEventListener('change', () => {
    const chosen = file.files?.[0];
    if (chosen) void chosen.arrayBuffer().then(load);
    file.value = '';
  });
  pick.addEventListener('change', () => select(Number(pick.value)));
  rate.addEventListener('change', () => (speed = Number(rate.value)));
  scrub.addEventListener('input', () => seek(Number(scrub.value)));
  scrub.addEventListener('pointerup', () => scrub.blur());

  return {
    node,
    file,
    message,
    close,
    load,
    select,
    seek,
    play,
    get active() {
      return !node.hidden;
    },
    attempts: () => session?.attempts.map((a) => ({ n: a.n, ticks: a.ticks, crash: a.crash })) ?? [],
    state: () => playback && {
      time, playing, speed, length: playback.length, sameBuild: playback.check.sameBuild,
      exact: playback.check.sameBuild && !playback.check.mismatch, checked: playback.check.checked,
    },
    /** Moves playback on by a frame and says what to draw. */
    frame(dt: number) {
      if (!playback) return null;
      if (playing) {
        time = Math.min(playback.length, time + dt * speed);
        if (time >= playback.length) play(false);
        show();
      }
      // A new number after every seek makes the camera jump rather than glide.
      return { ...playback.at(time), respawns: -jumps, time, dt: playing ? dt * speed : 0 };
    },
  };
}
