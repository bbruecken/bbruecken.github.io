/** TV-readable HUD for Baby and Mommy; writes to the DOM only when values actually change. */
import { el, setText } from '../lab/dom.ts';
import { ACTS, RUSH_COOLDOWN_SCALE, type Act, type FamilyButton, type FamilyState, type Role } from './rules.ts';
import './family.css';

const ACT_ORDER: readonly Act[] = ['cry', 'diaper', 'food', 'toy'];

/** Warm prompts shown to mommy during an act; never reveals which button to press. */
const MOMMY_PROMPT: Record<Act, { title: string; sub: string }> = {
  cry: { title: 'Baby is crying!', sub: 'Soothe the baby' },
  diaper: { title: 'Stinky diaper!', sub: 'Hold to change' },
  food: { title: 'Food splat!', sub: 'Clean it up' },
  toy: { title: 'Flying toy!', sub: 'Catch and play' },
};

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function formatSaid(said: NonNullable<FamilyState['said']>): { text: string; bad: boolean } {
  const sign = said.points >= 0 ? `+${said.points}` : `${said.points}`;
  switch (said.what) {
    case 'hit': return { text: `Nice! ${sign}`, bad: false };
    case 'quick': return { text: `Quick! ${sign}`, bad: false };
    case 'streak': return { text: `3 in a row! ${sign}`, bad: false };
    case 'peek': return { text: `Peek-a-boo! ${sign}`, bad: false };
    case 'sleepy': return { text: `Sleepy nap! ${sign}`, bad: false };
    case 'fooled': return { text: `Fooled you! ${sign}`, bad: true };
    case 'wrong': return { text: `Wrong button! ${sign}`, bad: true };
    case 'miss': return { text: `Oops! ${sign}`, bad: true };
  }
}

interface ButtonSlot {
  root: HTMLElement;
  ring: HTMLElement;
  keyEl: HTMLElement;
  wordEl: HTMLElement;
  hintEl: HTMLElement;
  lastKey: string;
  lastWord: string;
  lastHint: string;
  lastCd: string;
  lastCooling: boolean;
}

function makeButtonSlot(extra = false): ButtonSlot {
  const ring = el('div', { class: 'family-ring' });
  const keyEl = el('span', { class: 'family-btn-key' });
  const wordEl = el('span', { class: 'family-btn-word' });
  const hintEl = el('span', { class: 'family-btn-hint' });
  hintEl.hidden = true;
  const root = el(
    'div',
    { class: extra ? 'family-btn family-btn-extra' : 'family-btn' },
    ring,
    keyEl,
    wordEl,
    hintEl,
  );
  return {
    root, ring, keyEl, wordEl, hintEl,
    lastKey: '', lastWord: '', lastHint: '', lastCd: '', lastCooling: false,
  };
}

/** Creates the Baby and Mommy HUD root node and a frame-friendly update function. */
export function familyHud(): {
  node: HTMLElement;
  update(state: FamilyState, role: Role, labels: Readonly<Record<FamilyButton, string>>): void;
} {
  // ---- Top bar: happiness meter & countdown clock ----
  const barFill = el('div', { class: 'family-bar-fill' });
  const bar = el('div', { class: 'family-bar' }, barFill, el('div', { class: 'family-bar-mid' }));
  const scoreEl = el('span', { class: 'family-score' }, '50');
  const meter = el(
    'div',
    { class: 'family-meter' },
    el('span', { class: 'family-face', 'aria-label': 'Crying' }, '\u{1F622}'),
    bar,
    el('span', { class: 'family-face', 'aria-label': 'Laughing' }, '\u{1F604}'),
    scoreEl,
  );
  const clockEl = el('div', { class: 'family-clock' }, '2:00');
  const rushTag = el('div', { class: 'family-rush-tag' }, 'Bedtime rush!');
  rushTag.hidden = true;
  const top = el('div', { class: 'family-top' }, meter, clockEl, rushTag);

  // ---- Center: mommy act prompt, status chip, feedback toast, winner card ----
  const promptText = el('div', { class: 'family-prompt-text' });
  const promptSub = el('div', { class: 'family-prompt-sub' });
  const promptFill = el('div', { class: 'family-prompt-fill' });
  const promptBar = el('div', { class: 'family-prompt-bar' }, promptFill);
  const holdFill = el('div', { class: 'family-hold-fill' });
  const holdBar = el('div', { class: 'family-hold-bar' }, holdFill);
  holdBar.hidden = true;
  const promptBox = el('div', { class: 'family-prompt' }, promptText, promptSub, promptBar, holdBar);
  promptBox.hidden = true;

  const statusEl = el('div', { class: 'family-status' });
  statusEl.hidden = true;

  const saidEl = el('div', { class: 'family-said' });
  saidEl.hidden = true;

  const winnerTitle = el('div', { class: 'family-winner-title' });
  const winnerSub = el('div', { class: 'family-winner-sub' });
  const winnerBox = el('div', { class: 'family-winner' }, winnerTitle, winnerSub);
  winnerBox.hidden = true;

  const center = el('div', { class: 'family-center' }, winnerBox, promptBox, statusEl, saidEl);

  // ---- Bottom: four big round act buttons + role extra button ----
  const actSlots = ACT_ORDER.map(() => makeButtonSlot(false));
  const extraSlot = makeButtonSlot(true);
  const pad = el('div', { class: 'family-pad' }, ...actSlots.map((s) => s.root), extraSlot.root);

  const node = el('div', { class: 'family-hud' }, top, center, pad);

  // Cached values so unchanged DOM nodes are never touched.
  let prevHappyPct = '50%';
  let prevScore = '50';
  let prevClock = '2:00';
  let prevRush = false;
  let prevPromptVisible = false;
  let prevPromptTitle = '';
  let prevPromptSub = '';
  let prevPromptWidth = '';
  let prevHoldVisible = false;
  let prevHoldWidth = '';
  let prevStatus = '';
  let prevSaidN = -1;
  let prevSaidBad = false;
  let prevWinner: Role | null = null;

  function updateSlot(
    slot: ButtonSlot,
    keyText: string,
    wordText: string,
    hintText: string,
    cdRem: number,
    cdMax: number,
  ): void {
    if (slot.lastKey !== keyText) {
      slot.lastKey = keyText;
      setText(slot.keyEl, keyText);
    }
    if (slot.lastWord !== wordText) {
      slot.lastWord = wordText;
      setText(slot.wordEl, wordText);
    }
    if (slot.lastHint !== hintText) {
      slot.lastHint = hintText;
      setText(slot.hintEl, hintText);
      slot.hintEl.hidden = hintText === '';
    }
    const pct = cdRem > 0 && cdMax > 0 ? Math.min(100, Math.round((cdRem / cdMax) * 100)) : 0;
    const cdVal = `${pct}%`;
    if (slot.lastCd !== cdVal) {
      slot.lastCd = cdVal;
      slot.ring.style.setProperty('--cd', cdVal);
    }
    const cooling = pct > 0;
    if (slot.lastCooling !== cooling) {
      slot.lastCooling = cooling;
      slot.root.classList.toggle('family-cooling', cooling);
    }
  }

  return {
    node,
    update(state: FamilyState, role: Role, labels: Readonly<Record<FamilyButton, string>>): void {
      // Happiness meter.
      const happyRound = Math.round(state.happy);
      const happyPct = `${happyRound}%`;
      if (happyPct !== prevHappyPct) {
        prevHappyPct = happyPct;
        barFill.style.width = happyPct;
      }
      const scoreText = `${happyRound}`;
      if (scoreText !== prevScore) {
        prevScore = scoreText;
        setText(scoreEl, scoreText);
      }

      // Countdown clock and bedtime rush indicator.
      const clockText = formatClock(state.left);
      if (clockText !== prevClock) {
        prevClock = clockText;
        setText(clockEl, clockText);
      }
      if (state.rush !== prevRush) {
        prevRush = state.rush;
        clockEl.classList.toggle('family-rush', state.rush);
        rushTag.hidden = !state.rush;
      }

      // Winner card.
      if (state.winner !== prevWinner) {
        prevWinner = state.winner;
        if (state.winner !== null) {
          winnerBox.hidden = false;
          setText(winnerTitle, state.winner === 'mommy' ? 'Mommy wins!' : 'Baby wins!');
          setText(winnerSub, `Final happiness: ${happyRound}`);
        } else {
          winnerBox.hidden = true;
        }
      }

      // Mommy active act prompt (never names which button; shows Hold for diaper).
      const showPrompt = state.winner === null && role === 'mommy' && state.act !== null;
      if (showPrompt !== prevPromptVisible) {
        prevPromptVisible = showPrompt;
        promptBox.hidden = !showPrompt;
      }
      if (showPrompt && state.act !== null) {
        const copy = MOMMY_PROMPT[state.act.kind];
        if (copy.title !== prevPromptTitle) {
          prevPromptTitle = copy.title;
          setText(promptText, copy.title);
        }
        if (copy.sub !== prevPromptSub) {
          prevPromptSub = copy.sub;
          setText(promptSub, copy.sub);
        }
        const leftPct = state.act.total > 0
          ? `${Math.max(0, Math.min(100, Math.round((state.act.left / state.act.total) * 100)))}%`
          : '0%';
        if (leftPct !== prevPromptWidth) {
          prevPromptWidth = leftPct;
          promptFill.style.width = leftPct;
        }
        const isDiaper = state.act.kind === 'diaper';
        if (isDiaper !== prevHoldVisible) {
          prevHoldVisible = isDiaper;
          holdBar.hidden = !isDiaper;
        }
        if (isDiaper) {
          const holdPct = `${Math.max(0, Math.min(100, Math.round((state.act.held / 0.6) * 100)))}%`;
          if (holdPct !== prevHoldWidth) {
            prevHoldWidth = holdPct;
            holdFill.style.width = holdPct;
          }
        }
      }

      // Short live status chip.
      let status = '';
      if (state.winner === null) {
        if (role === 'mommy' && state.locked > 0) status = 'Hold on...';
        else if (state.peek > 0) status = 'Peek-a-boo!';
        else if (state.fake > 0) status = role === 'baby' ? 'Wiggle fake-out!' : 'Watch out!';
        else if (state.sleepy) status = 'Baby is getting sleepy...';
        else if (role === 'baby' && state.act !== null) status = `${ACTS[state.act.kind].baby}!`;
      }
      if (status !== prevStatus) {
        prevStatus = status;
        setText(statusEl, status);
        statusEl.hidden = status === '';
      }

      // Latest feedback text from `state.said`.
      const nextSaidN = state.said?.n ?? -1;
      if (nextSaidN !== prevSaidN) {
        prevSaidN = nextSaidN;
        if (state.said !== null) {
          const msg = formatSaid(state.said);
          setText(saidEl, msg.text);
          if (msg.bad !== prevSaidBad) {
            prevSaidBad = msg.bad;
            saidEl.classList.toggle('family-bad', msg.bad);
          }
          saidEl.hidden = false;
        } else {
          saidEl.hidden = true;
        }
      }

      // Four main act buttons.
      const rushScale = state.rush ? RUSH_COOLDOWN_SCALE : 1;
      for (let i = 0; i < ACT_ORDER.length; i++) {
        const kind = ACT_ORDER[i]!;
        const spec = ACTS[kind];
        const slot = actSlots[i]!;
        const word = role === 'baby' ? spec.baby : spec.mommy;
        const hint = role === 'mommy' && kind === 'diaper' ? 'Hold' : '';
        const cdRem = role === 'baby' ? state.cooldown[kind] : 0;
        updateSlot(slot, labels[spec.button], word, hint, cdRem, spec.cooldown * rushScale);
      }

      // Role extra button (l = Peek-a-boo for mommy, r = Fake-out for baby).
      if (role === 'mommy') {
        updateSlot(extraSlot, labels.l, 'Peek-a-boo', '', state.cooldown.peek, 6 * rushScale);
      } else {
        updateSlot(extraSlot, labels.r, 'Fake-out', '', state.cooldown.fake, 8 * rushScale);
      }
    },
  };
}
