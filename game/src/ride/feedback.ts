/** The page to send feedback or an idea from: kept by the host with the player's other things, for the game's makers to read. */
import { el, setText } from '../lab/dom.ts';

export const FEEDBACK_KEY = 'moto.feedback';
export const KINDS = [['idea', 'I have an idea'], ['wrong', 'Something is wrong'], ['good', 'I like this']] as const;
export type FeedbackKind = (typeof KINDS)[number][0];
/** Where they were when they wrote it: enough to find the ride again. */
export type Whereabouts = Record<string, string | number>;
export interface Feedback { at: string; kind: FeedbackKind; text: string; where: Whereabouts }

/** Longest message, and most kept for one player, in bytes: the host takes 200 KB. */
export const LONGEST = 1000, MOST = 150_000;

/** What is there already and one more; the oldest make room. Anything unreadable is left behind. */
export function withOne(before: string | null, one: Feedback): string {
  let all: unknown = [];
  try {
    all = JSON.parse(before ?? '[]');
  } catch {
    // Starts a new list.
  }
  const list = [...(Array.isArray(all) ? all : []), one];
  while (list.length > 1 && new TextEncoder().encode(JSON.stringify(list)).length > MOST) list.shift();
  return JSON.stringify(list);
}

/** Keeps one more message. The promise fails if it did not get there. */
export type Keep = (one: Feedback) => Promise<void>;
/** Without a host there is nobody to send it to, and the menu does not offer it. */
export const keepWith = (store: { change(key: string, next: (now: string | null) => string): Promise<void> } | null): Keep =>
  async (one) => {
    if (!store) throw new Error('no host');
    await store.change(FEEDBACK_KEY, (now) => withOne(now, one));
  };

export function feedbackPage(keep: Keep, where: () => Whereabouts) {
  let kind: FeedbackKind = 'idea', sending = false;
  const status = el('p', { class: 'feedback-status', role: 'status', 'data-test': 'feedback-status' });
  const box = el('textarea', {
    rows: '5', maxlength: String(LONGEST), 'data-test': 'feedback-text', 'aria-label': 'Your message', placeholder: 'Type it here',
  });
  box.addEventListener('input', () => setText(status, ''));
  const kinds = KINDS.map(([id, label]) => el('button', {
    type: 'button', 'data-test': `feedback-${id}`, click: () => {
      kind = id;
      refresh();
    },
  }, label));
  const send = el('button', { type: 'button', class: 'go', 'data-test': 'feedback-send', click: () => void submit() }, 'Send');

  function refresh(): void {
    kinds.forEach((b, i) => b.setAttribute('aria-pressed', String(KINDS[i]![0] === kind)));
    setText(send, sending ? 'Sending…' : 'Send');
  }
  async function submit(): Promise<void> {
    const text = box.value.trim();
    if (sending) return;
    if (!text) {
      setText(status, 'Type something first.');
      return box.focus();
    }
    sending = true;
    setText(status, '');
    refresh();
    try {
      await keep({ at: new Date().toISOString(), kind, text: text.slice(0, LONGEST), where: where() });
      // What was typed meanwhile is the next message.
      if (box.value.trim() === text) box.value = '';
      setText(status, 'Sent. Thank you!');
    } catch {
      setText(status, 'That did not get through. Your message is still here: try again in a moment.');
    }
    sending = false;
    refresh();
  }
  refresh();
  return {
    node: el('div', { class: 'page feedback', 'data-test': 'feedback' },
      el('p', { class: 'marking' }, 'An idea, a problem, or something you like: say it in your own words. Your name, the track and your last ride go with it.'),
      el('div', { class: 'row', role: 'group', 'aria-label': 'What is it?' }, ...kinds), box, el('div', { class: 'row' }, send), status),
    /** The page is opened: what was typed before is still there. */
    open(): void {
      setText(status, '');
      box.focus();
    },
  };
}
