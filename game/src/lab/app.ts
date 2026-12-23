import { SCORING, TRICKS } from '../tricks/catalog.ts';
import type { ScoreEvent } from '../tricks/scorer.ts';
import type { ScriptStep } from '../tricks/script.ts';
import { SAVE_KEY } from '../progression/save.ts';
import { levelForRep } from '../progression/levels.ts';
import { restingPose } from '../render/pose.ts';
import { WHEEL_RADIUS } from '../render/bike.ts';
import { World } from '../render/world.ts';
import { el, setText } from './dom.ts';
import { MOVES, type MoveGroup } from './moves.ts';
import { developerPanel, garagePanel, levelPanel, meter, rewardPanel } from './panels.ts';
import { LabRun } from './run.ts';
import { ProfileStore, type Notice } from './store.ts';
import { BANK_NAMES, landingWord, number } from './text.ts';

const NOTICES: Record<Notice, string> = {
  newer: 'A newer version of the game has saved here. Nothing you do in this tab will be saved over it.',
  unreadable: 'Your old save could not be read. It was set aside and you are starting fresh.',
  memory: 'This browser is blocking storage, so progress lasts only until you close the page.',
};
/** Spokes at true speed look as if they turn backwards on screen. */
const SPIN_SHOWN = 0.3;
const FEED_LENGTH = 6;
const FEED_OVERLAY = 46;

export function startLab(root: HTMLElement): void {
  const store = new ProfileStore(
    () => window.localStorage,
    () => crypto.getRandomValues(new Uint32Array(1))[0]!,
  );
  const run = new LabRun();

  const canvas = el('canvas', { 'aria-label': 'A rider on a dirt bike, showing the current move', role: 'img' });
  const stage = el('div', { class: 'stage' }, canvas);
  let world: World | null = null;
  try {
    world = new World(canvas);
  } catch {
    stage.append(el('p', { class: 'no-webgl' }, 'This browser cannot draw 3D graphics. The rep system still works.'));
  }

  // Heads-up display.
  const level = levelPanel();
  const pending = el('strong', { class: 'pending', 'data-test': 'pending' });
  const multiplier = el('span', { class: 'multiplier', 'data-test': 'multiplier' });
  const bankBar = meter('Time until the pot is banked');
  const bankNote = el('p', { class: 'small' });
  const active = el('p', { class: 'active', 'data-test': 'active' });
  const pot = el('section', { class: 'panel pot', 'aria-label': 'Current combo' },
    el('div', { class: 'split' }, el('div', {}, el('span', { class: 'small' }, 'At stake '), pending), multiplier),
    bankBar.node, bankNote, active);
  const feed = el('ol', { class: 'feed', 'aria-live': 'polite', 'aria-label': 'Recent events', 'data-test': 'feed' });

  const post = (text: string, tone = '') => {
    feed.prepend(el('li', { class: tone }, text));
    while (feed.childElementCount > FEED_LENGTH) feed.lastElementChild!.remove();
  };

  // Controls.
  const landing = el('input', { type: 'range', id: 'landing', min: '0', max: '100', step: '5', value: '0' });
  const landingValue = el('output', { for: 'landing' });
  const fault = () => Number(landing.value) / 100;
  const showLanding = () => {
    const quality = SCORING.landingMax - (SCORING.landingMax - SCORING.landingMin) * fault();
    const text = `${landingWord(quality)} ×${quality.toFixed(2)}`;
    setText(landingValue, text);
    landing.setAttribute('aria-valuetext', text);
  };
  landing.addEventListener('input', showLanding);
  showLanding();

  const moveButtons: HTMLButtonElement[] = [];
  const button = (id: string, label: string) => {
    const b = el('button', { type: 'button', 'data-move': id, click: () => void run.play(id, fault()) }, label);
    moveButtons.push(b);
    return b;
  };
  const group = (name: MoveGroup, title: string) =>
    el('div', { class: `group ${name}`, role: 'group', 'aria-label': title },
      el('span', { class: 'group-name' }, title),
      ...MOVES.filter((m) => m.group === name && m.id !== 'finish').map((m) => button(m.id, m.label)));

  const runButton = el('button', { type: 'button', class: 'run', 'data-move': 'finish' });
  runButton.addEventListener('click', () => {
    if (run.scorer.finished) {
      run.restart();
      newRun('New run. Repeat penalties are cleared.');
    } else run.play('finish', fault());
  });
  const abandonButton = el('button', { type: 'button', class: 'abandon', 'data-move': 'abandon' }, 'Abandon run');
  abandonButton.addEventListener('click', () => {
    if (run.scorer.finished) return;
    const dropped = run.scorer.pending;
    run.restart();
    newRun(`Run abandoned${dropped ? `, ${number(dropped)} rep dropped` : ''}. Repeat penalties carry over.`);
  });
  const queued = el('p', { class: 'small queued', 'data-test': 'queued' });
  const controls = el('section', { class: 'panel controls', 'aria-label': 'Moves' },
    group('ground', 'Ground'), group('air', 'Air'), group('event', 'Events'),
    el('div', { class: 'row foot' },
      el('div', { class: 'landing' }, el('label', { for: 'landing' }, 'Jump landings'), landing, landingValue),
      el('div', { class: 'row ends' }, runButton, abandonButton)),
    el('p', { class: 'small' }, 'Finish: bonus rep, repeat penalties clear. Abandon: no bonus, pot lost, penalties stay.'),
    queued);

  // Side column.
  const notices = el('div', { class: 'notices', role: 'status' });
  const rewards = rewardPanel((lvl, id) => {
    if (store.claim(lvl, id)) post('Reward added to your garage.', 'good');
    refresh();
    rewards.heading.focus({ preventScroll: true });
  });
  const garage = garagePanel();
  const developer = developerPanel(
    () => {
      earn(1000);
      post('Developer bonus: +1,000 rep', 'good');
    },
    () => {
      store.reset();
      run.wipe();
      feed.replaceChildren();
      newRun('Profile erased. Starting fresh.');
      refresh();
    },
  );
  const side = el('div', { class: 'side' }, notices, rewards.node, garage.node, developer.node);

  const hud = el('div', { class: 'hud' }, level.node, pot, feed);
  const view = el('div', { class: 'view' }, stage, hud);
  root.append(el('h1', { class: 'hidden' }, 'Moto rep lab'), view, controls, side);

  /** Redraws everything that depends on the saved profile. */
  function refresh(): void {
    level.update(store.profile);
    rewards.update(store.profile);
    garage.update(store.profile);
    const text = store.notices.map((n) => NOTICES[n]);
    if (notices.textContent !== text.join(''))
      notices.replaceChildren(...text.map((t) => el('p', { class: 'notice' }, t)));
  }

  function earn(rep: number): void {
    const before = levelForRep(store.profile.rep);
    store.award(rep);
    const after = levelForRep(store.profile.rep);
    if (after > before) post(`Level ${after} reached. A reward is waiting.`, 'level-up');
    refresh();
  }

  /** Puts the picture back on its wheels for the run that replaces this one. */
  function newRun(message: string): void {
    crashed = false;
    pose.roll = 0;
    post(message);
  }

  function report(e: ScoreEvent): void {
    switch (e.type) {
      case 'trick': {
        const percent = Math.round(e.repeat * 100);
        const again = e.repeat < 1 ? ` (repeat, worth ${percent || 'under 1'}%)` : '';
        post(`${TRICKS[e.id].name} +${number(e.points)}${again}`);
        if (e.id === 'near-miss') world?.nearMiss();
        break;
      }
      case 'landing':
        post(`${landingWord(e.quality)} landing ×${e.quality.toFixed(2)}`, e.quality >= 1 ? '' : 'warn');
        break;
      case 'banked':
        post(`${BANK_NAMES[e.reason]}: +${number(e.rep)} rep`, 'good');
        earn(e.rep);
        break;
      case 'lost':
        post(`Crashed. Lost ${number(e.rep)} rep from the pot.`, 'bad');
        break;
    }
  }

  // Drawing state carried between ticks.
  const pose = restingPose();
  let travelled = 0;
  let crashed = false;

  function onStep({ telemetry: t, view: v, events }: ScriptStep, scored: ScoreEvent[]): void {
    for (const e of events) {
      if (e.type === 'crash') {
        crashed = true;
        if (!scored.some((s) => s.type === 'lost')) post('Crashed. Nothing was at stake.', 'bad');
      }
      if (e.type === 'respawn') crashed = false;
      if (e.type === 'landing') {
        const squash = 0.07 + 0.09 * (Math.abs(e.slopeError) / (Math.PI / 4));
        pose.frontCompression = pose.rearCompression = squash;
      }
    }
    scored.forEach(report);

    const d = t.speed * t.dt;
    travelled += d;
    pose.height = v.height;
    pose.pitch = v.pitch;
    pose.yaw = v.yaw;
    // A fall takes a moment rather than a single frame.
    pose.roll = crashed ? pose.roll + (v.roll - pose.roll) * 0.05 : v.roll;
    pose.frontGrounded = t.frontGrounded;
    pose.rearGrounded = t.rearGrounded;
    pose.rider = t.pose;
    if (t.rearGrounded) pose.rearSpin += (d / WHEEL_RADIUS) * SPIN_SHOWN;
    if (t.frontGrounded || !t.rearGrounded) pose.frontSpin += (d / WHEEL_RADIUS) * SPIN_SHOWN;
    pose.frontCompression *= 0.98;
    pose.rearCompression *= 0.98;
  }

  function updateHud(): void {
    const { scorer } = run;
    setText(pending, number(scorer.pending));
    setText(multiplier, `×${scorer.multiplier}`);
    pot.classList.toggle('live', scorer.pending > 0);
    bankBar.set(scorer.bankProgress);
    setText(bankNote,
      scorer.finished ? 'Run finished. Start a new run to score again.'
        : scorer.pending === 0 ? (scorer.active.length ? 'Finish the trick to score it.' : 'Do a trick to start a combo.')
          : scorer.bankProgress > 0 ? 'Banking… ride clean.' : 'Land it and ride clean to bank.');
    setText(active, scorer.active.map(({ id, amount }) => {
      const def = TRICKS[id];
      if (def.per === 'second') return `${def.name} ${amount.toFixed(1)}s`;
      return def.per === 'rotation' && amount > 1 ? `${def.name} ×${amount}` : def.name;
    }).join(' + '));

    const closing = run.closing;
    for (const b of moveButtons) b.setAttribute('aria-disabled', String(closing));
    abandonButton.setAttribute('aria-disabled', String(scorer.finished));
    setText(runButton, scorer.finished ? 'Start new run' : closing ? 'Finishing…' : 'Finish run');
    runButton.setAttribute('aria-disabled', String(closing && !scorer.finished));
    const [now, ...next] = run.waiting;
    setText(queued,
      now ? `Now: ${now}${next.length ? `. Next: ${next.join(', ')}` : ''}`
        : scorer.finished ? 'Run over.' : 'Cruising. Pick a move.');
  }

  /** Centres the bike in the part of the picture that no panel covers. */
  function layout(): void {
    const wide = window.matchMedia('(min-width: 900px)').matches;
    root.style.setProperty('--controls-height', `${controls.offsetHeight}px`);
    if (!world) return;
    const { clientWidth: width, clientHeight: height } = stage;
    const frame = wide
      ? {
          x: hud.offsetWidth + 16,
          y: 0,
          width: width - hud.offsetWidth - side.offsetWidth - 48,
          height: height - controls.offsetHeight - 16,
        }
      // Narrow screens show the newest events over the top of the picture.
      : { x: 0, y: FEED_OVERLAY, width, height: height - FEED_OVERLAY };
    world.resize(width, height, window.devicePixelRatio, frame);
  }
  const watch = new ResizeObserver(layout);
  for (const node of [stage, controls, side]) watch.observe(node);

  window.addEventListener('storage', (e) => {
    if (e.key !== null && e.key !== SAVE_KEY) return;
    store.reload();
    refresh();
  });

  refresh();
  post('Welcome to the rep lab. Pick a move below.');

  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.max(0, (now - last) / 1000);
    last = now;
    travelled = 0;
    run.advance(dt, onStep);
    updateHud();
    world?.render(pose, travelled, Math.min(dt, 0.1));
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
