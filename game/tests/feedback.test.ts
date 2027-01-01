/** Messages sent from the menu: nothing said is lost, whoever else is writing. */
import { describe, expect, it } from 'vitest';
import { FEEDBACK_KEY, keepWith, MOST, withOne, type Feedback } from '../src/ride/feedback.ts';
import { HostStore, type Ask, type Player } from '../src/ride/player-store.ts';

const say = (text: string): Feedback => ({ at: '2026-01-01T00:00:00Z', kind: 'idea', text, where: { map: 'iowa' } });
const texts = (s: string | null | undefined) => (JSON.parse(s ?? '[]') as Feedback[]).map((f) => f.text);

describe('feedback', () => {
  it('adds to what is there, survives nonsense, and lets the oldest go when full', () => {
    expect(texts(withOne(withOne(null, say('a')), say('b')))).toEqual(['a', 'b']);
    expect(texts(withOne('{nonsense', say('a')))).toEqual(['a']);
    let all: string | null = null;
    for (let i = 0; i < 200; i++) all = withOne(all, say(`${i} ${'ü'.repeat(900)}`));
    expect(new TextEncoder().encode(all!).length).toBeLessThanOrEqual(MOST);
    expect(texts(all).at(-1)).toMatch(/^199 /);
  });

  it('keeps both when two pages of one player write, and says so when the host is away', async () => {
    const data: Record<string, string> = {};
    let down = false;
    const ask: Ask = async (_, body) => {
      if (down) throw new Error('down');
      const b = body as { key: string; text: string; was: string | null };
      if ((data[b.key] ?? null) !== b.was) return { status: 200, body: { saved: false, now: data[b.key] ?? null } };
      data[b.key] = b.text;
      return { status: 200, body: { saved: true } };
    };
    const page = () => keepWith(new HostStore({ id: 'a', name: 'Ann', born: 'b', data: {} } as Player, ask, () => {}));
    const one = page(), two = page();
    await one(say('first'));
    await two(say('second'));
    await one(say('third'));
    expect(texts(data[FEEDBACK_KEY])).toEqual(['first', 'second', 'third']);
    down = true;
    await expect(two(say('lost'))).rejects.toThrow();
    down = false;
    await two(say('again'));
    expect(texts(data[FEEDBACK_KEY])).toEqual(['first', 'second', 'third', 'again']);
  });
});
