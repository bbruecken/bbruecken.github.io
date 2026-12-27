import { describe, expect, test } from 'vitest';
import type { RideEvent } from '../src/ride/session.ts';
import { TrickFeed } from '../src/ride/trick-feed.ts';

const trick = (id: Extract<RideEvent, { type: 'trick' }>['id'], points: number, repeat = 1): RideEvent => ({ type: 'trick', id, points, repeat });
const pot = (pending: number, multiplier = 1) => ({ pending, multiplier });

describe('the tricks named on screen', () => {
  test('names what was done, builds the combo up, then says what was kept and goes', () => {
    const f = new TrickFeed();
    expect(f.view(pot(0), 0)).toBeNull();
    f.on(trick('backflip', 250), 0);
    expect(f.view(pot(250), 0)).toEqual({ tricks: [{ name: 'Backflip', points: 250, again: false }], total: 'At stake 250', tone: '' });
    f.on(trick('wheelie', 1200, 0.7), 500);
    expect(f.view(pot(2175, 1.5), 500)).toMatchObject({ tricks: [{}, { name: 'Wheelie', again: true }], total: 'At stake 2,175 · combo ×1.5' });
    f.on({ type: 'banked', rep: 2175, reason: 'combo' }, 2000);
    expect(f.view(pot(0), 2001)).toMatchObject({ total: '+2,175 rep', tone: 'good' });
    expect(f.view(pot(0), 4300)).toBeNull();
  });

  test('says what a crash cost, and the next trick starts afresh at once', () => {
    const f = new TrickFeed();
    f.on(trick('whip', 120), 0);
    f.on({ type: 'lost', rep: 120 }, 100);
    expect(f.view(pot(0), 101)).toMatchObject({ total: 'Lost 120 rep', tone: 'bad' });
    // Worth nothing any more: it does not wipe the message.
    f.on(trick('drift', 0), 200);
    expect(f.view(pot(0), 201)).toMatchObject({ total: 'Lost 120 rep' });
    f.on(trick('drift', 40), 300);
    expect(f.view(pot(40), 301)).toEqual({ tricks: [{ name: 'Drift', points: 40, again: false }], total: 'At stake 40', tone: '' });
  });

  test('shows the newest four, nothing worthless, and no combo that vanished; lap rep is not its business', () => {
    const f = new TrickFeed();
    f.on(trick('drift', 0), 0);
    f.on({ type: 'banked', rep: 200, reason: 'finish' }, 0);
    expect(f.view(pot(0), 0)).toBeNull();
    for (const n of [1, 2, 3, 4, 5]) f.on(trick('corner', n), n);
    expect(f.view(pot(15), 6)!.tricks.map((t) => t.points)).toEqual([2, 3, 4, 5]);
    expect(f.view(pot(0), 7)).toBeNull();
  });
});
