import { describe, expect, it } from 'vitest';
import {
  ACTS, FamilyGame, type Act, type FamilyButton, type FamilyState, type Hands,
} from '../src/family/rules.ts';

const NONE: Hands = { pressed: [], held: [] };

/** Deterministic Mulberry32 PRNG so tests never depend on Math.random. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function advance(
  game: FamilyGame,
  seconds: number,
  dt = 1 / 60,
  baby: Hands = NONE,
  mommy: Hands = NONE,
): void {
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) {
    game.step(dt, i === 0 ? baby : { pressed: [], held: baby.held }, i === 0 ? mommy : { pressed: [], held: mommy.held });
  }
}

/** Time goes by with nobody getting ahead. */
function level(game: FamilyGame, seconds: number, dt: number): void {
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    game.state.happy = 50;
    game.step(dt, NONE, NONE);
  }
}

describe('FamilyGame rules', () => {
  it('starts at 120 s, 50 happiness, plain JSON state, and who is ahead wins when time runs out', () => {
    const game = new FamilyGame({ random: mulberry32(1), baby: 'player', mommy: 'player', hard: false });
    expect(game.state.left).toBe(120);
    expect(game.state.happy).toBe(50);
    expect(game.state.rush).toBe(false);
    expect(game.state.winner).toBeNull();
    expect(JSON.parse(JSON.stringify(game.state))).toEqual(game.state);

    // A baby that does nothing falls asleep, which would end it early.
    level(game, 120, 1 / 20);
    expect(game.state.left).toBe(0);
    expect(game.state.winner).toBe('mommy');
    expect(JSON.parse(JSON.stringify(game.state))).toEqual(game.state);
  });

  it('is over at once when the meter is all the way down or up', () => {
    for (const [happy, winner] of [[1, 'baby'], [99, 'mommy']] as const) {
      const game = new FamilyGame({ random: mulberry32(2), baby: 'player', mommy: 'player', hard: false });
      game.state.happy = happy;
      // Down: a cry nobody answers. Up: a baby that sleeps.
      if (winner === 'baby') game.step(0.1, { pressed: ['a'], held: [] }, NONE);
      advance(game, 12, 0.1);
      expect(game.state.winner).toBe(winner);
      expect(game.state.happy).toBe(winner === 'baby' ? 0 : 100);
      expect(game.state.left).toBeGreaterThan(100);
    }
    const game = new FamilyGame({ random: mulberry32(2), baby: 'player', mommy: 'player', hard: false });
    level(game, 119.9, 0.1);
    game.state.happy = 49;
    advance(game, 0.2, 0.1);
    expect(game.state.winner).toBe('baby');
  });

  it('enforces one act at a time, 1.0 s quiet after each, and exact act stats', () => {
    const game = new FamilyGame({ random: mulberry32(3), baby: 'player', mommy: 'player', hard: false });
    // Trigger cry ('a').
    game.step(0.1, { pressed: ['a'], held: [] }, NONE);
    expect(game.state.act?.kind).toBe('cry');
    expect(game.state.act?.total).toBeCloseTo(2.5, 6);
    expect(game.state.cooldown.cry).toBeCloseTo(3.0, 6);

    // Another act cannot start while cry is active.
    game.step(0.1, { pressed: ['x'], held: [] }, NONE);
    expect(game.state.act?.kind).toBe('cry');

    // Wait into the second half (> 1.25 s elapsed) then answer cleanly -> +8 (hit, no quick bonus).
    advance(game, 1.4, 0.1);
    game.step(0.1, NONE, { pressed: ['a'], held: [] });
    expect(game.state.act).toBeNull();
    expect(game.state.happy).toBe(58);
    expect(game.state.said?.what).toBe('hit');
    expect(game.state.said?.points).toBe(8);

    // During 1.0 s quiet after act, baby cannot start food ('x').
    advance(game, 0.8, 0.1);
    game.step(0.1, { pressed: ['x'], held: [] }, NONE);
    expect(game.state.act).toBeNull();

    // After 1.0 s quiet passes, food starts cleanly.
    game.step(0.1, NONE, NONE);
    game.step(0.1, { pressed: ['x'], held: [] }, NONE);
    expect(game.state.act?.kind).toBe('food');
    expect(game.state.act?.total).toBeCloseTo(2.2, 6);
    expect(game.state.cooldown.food).toBeCloseTo(4.0, 6);
  });

  it('requires holding b for 0.6 s on diaper and resets if released early', () => {
    const game = new FamilyGame({ random: mulberry32(4), baby: 'player', mommy: 'player', hard: false });
    game.step(0.1, { pressed: ['b'], held: [] }, NONE);
    expect(game.state.act?.kind).toBe('diaper');
    expect(game.state.act?.total).toBeCloseTo(3.0, 6);

    // Hold for 0.4 s -> not finished yet.
    for (let i = 0; i < 4; i++) game.step(0.1, NONE, { pressed: [], held: ['b'] });
    expect(game.state.act?.kind).toBe('diaper');
    expect(game.state.act?.held).toBeCloseTo(0.4, 5);

    // Letting go resets held progress to 0.
    game.step(0.1, NONE, NONE);
    expect(game.state.act?.held).toBe(0);

    // Holding for 0.6 s completes diaper (finished at 1.1 s <= 1.5 s -> quick +12!).
    for (let i = 0; i < 6; i++) game.step(0.1, NONE, { pressed: [], held: ['b'] });
    expect(game.state.act).toBeNull();
    expect(game.state.happy).toBe(62);
    expect(game.state.said?.what).toBe('quick');
    expect(game.state.said?.points).toBe(12);
  });

  it('penalizes wrong button immediately and locks mommy for 0.5 s', () => {
    const game = new FamilyGame({ random: mulberry32(5), baby: 'player', mommy: 'player', hard: false });
    game.step(0.1, { pressed: ['y'], held: [] }, NONE);
    expect(game.state.act?.kind).toBe('toy');

    // Mommy presses wrong button 'a' -> immediate -6 miss and 0.5 s lock.
    game.step(0.1, NONE, { pressed: ['a'], held: [] });
    expect(game.state.act).toBeNull();
    expect(game.state.happy).toBe(44);
    expect(game.state.locked).toBeCloseTo(0.5, 5);
    expect(game.state.said?.what).toBe('wrong');
    expect(game.state.said?.points).toBe(-6);

    // While locked, mommy cannot start peek-a-boo.
    game.step(0.1, NONE, { pressed: ['l'], held: [] });
    expect(game.state.peek).toBe(0);

    // After lock expires, peek-a-boo works.
    advance(game, 0.5, 0.1);
    expect(game.state.locked).toBe(0);
    game.step(0.1, NONE, { pressed: ['l'], held: [] });
    expect(game.state.peek).toBeGreaterThan(0);
  });

  it('marks timeout as a miss and breaks streak', () => {
    const game = new FamilyGame({ random: mulberry32(6), baby: 'player', mommy: 'player', hard: false });
    game.step(0.1, { pressed: ['x'], held: [] }, NONE);
    advance(game, 2.3, 0.1);
    expect(game.state.act).toBeNull();
    expect(game.state.happy).toBe(40);
    expect(game.state.said?.what).toBe('miss');
    expect(game.state.said?.points).toBe(-10);
  });

  it('handles fake-out wiggle: -6 if mommy presses a/b/x/y, safe if ignored', () => {
    const game = new FamilyGame({ random: mulberry32(7), baby: 'player', mommy: 'player', hard: false });
    game.step(0.1, { pressed: ['r'], held: [] }, NONE);
    expect(game.state.fake).toBeCloseTo(0.6, 5);
    expect(game.state.cooldown.fake).toBeCloseTo(8.0, 5);

    // Mommy bites on the fake-out.
    game.step(0.1, NONE, { pressed: ['a'], held: [] });
    expect(game.state.fake).toBe(0);
    expect(game.state.happy).toBe(44);
    expect(game.state.said?.what).toBe('fooled');
    expect(game.state.said?.points).toBe(-6);

    // Wait for fake cooldown (8 s) and trigger another fake-out, but mommy ignores it.
    advance(game, 8.2, 0.1);
    const before = game.state.happy;
    game.step(0.1, { pressed: ['r'], held: [] }, NONE);
    expect(game.state.fake).toBeCloseTo(0.6, 5);
    advance(game, 0.7, 0.1);
    expect(game.state.fake).toBe(0);
    expect(game.state.happy).toBe(before);
  });

  it('makes idle baby sleepy after 5 s and adds +4 every 3 s until baby acts', () => {
    const game = new FamilyGame({ random: mulberry32(8), baby: 'player', mommy: 'player', hard: false });
    advance(game, 4.9, 0.1);
    expect(game.state.sleepy).toBe(false);
    expect(game.state.happy).toBe(50);

    game.step(0.1, NONE, NONE); // 5.0 s
    expect(game.state.sleepy).toBe(true);
    expect(game.state.happy).toBe(50);

    advance(game, 3.0, 0.1); // 8.0 s -> +4
    expect(game.state.happy).toBe(54);
    expect(game.state.said?.what).toBe('sleepy');
    expect(game.state.said?.points).toBe(4);

    advance(game, 3.0, 0.1); // 11.0 s -> +4
    expect(game.state.happy).toBe(58);

    // Starting an act wakes the baby up.
    game.step(0.1, { pressed: ['a'], held: [] }, NONE);
    expect(game.state.sleepy).toBe(false);
  });

  it('awards +5 streak bonus and +1 s on baby next cooldown after 3 in a row', () => {
    const game = new FamilyGame({ random: mulberry32(9), baby: 'player', mommy: 'player', hard: false });
    const seq: readonly Act[] = ['cry', 'food', 'toy'];
    for (const kind of seq) {
      const btn = ACTS[kind].button;
      game.step(0.1, { pressed: [btn], held: [] }, NONE);
      // Answer in second half to isolate base + streak cleanly.
      advance(game, ACTS[kind].react * 0.6, 0.1);
      game.step(0.1, NONE, { pressed: [btn], held: [] });
      advance(game, 1.1, 0.1);
    }
    // Base points: 8 + 8 + 12 = 28, plus +5 streak = 33 -> happy 83.
    expect(game.state.streak).toBe(3);
    expect(game.state.happy).toBe(83);
    expect(game.state.said?.what).toBe('streak');
    expect(game.state.said?.points).toBe(17);

    // Baby's very next cooldown gets +1 s (cry base 3 s -> 4 s).
    game.step(0.1, { pressed: ['a'], held: [] }, NONE);
    expect(game.state.cooldown.cry).toBeCloseTo(4.0, 5);
  });

  it('handles peek-a-boo (+3 after 0.8 s) and cancels on cry or food but not diaper or toy', () => {
    const game = new FamilyGame({ random: mulberry32(10), baby: 'player', mommy: 'player', hard: false });
    // Uninterrupted peek-a-boo -> +3.
    game.step(0.1, NONE, { pressed: ['l'], held: [] });
    expect(game.state.peek).toBeCloseTo(0.8, 5);
    expect(game.state.cooldown.peek).toBeCloseTo(6.0, 5);
    advance(game, 0.8, 0.1);
    expect(game.state.peek).toBe(0);
    expect(game.state.happy).toBe(53);
    expect(game.state.said?.what).toBe('peek');

    // Wait for cooldown and interrupt with cry -> cancelled, no +3.
    advance(game, 5.5, 0.1);
    const happyBeforeCry = game.state.happy;
    game.step(0.1, NONE, { pressed: ['l'], held: [] });
    game.step(0.1, { pressed: ['a'], held: [] }, NONE);
    expect(game.state.peek).toBe(0);
    // Answer cry quickly to clean up.
    game.step(0.1, NONE, { pressed: ['a'], held: [] });
    expect(game.state.happy).toBe(happyBeforeCry + 10); // only cry quick hit, no peek

    // Wait for peek cooldown and interrupt with food -> cancelled too.
    advance(game, 6.2, 0.1);
    game.step(0.1, NONE, { pressed: ['l'], held: [] });
    game.step(0.1, { pressed: ['x'], held: [] }, NONE);
    expect(game.state.peek).toBe(0);
    game.step(0.1, NONE, { pressed: ['x'], held: [] });

    // Wait for peek cooldown and start toy during peek -> peek STILL completes!
    advance(game, 6.2, 0.1);
    game.step(0.1, NONE, { pressed: ['l'], held: [] });
    game.step(0.1, { pressed: ['y'], held: [] }, NONE);
    expect(game.state.peek).toBeGreaterThan(0);
  });

  it('activates bedtime rush in the last 30 s with 30% shorter cooldowns and 0.4 s shorter react', () => {
    const game = new FamilyGame({ random: mulberry32(11), baby: 'player', mommy: 'player', hard: false });
    level(game, 89.5, 0.1);
    expect(game.state.rush).toBe(false);
    advance(game, 0.6, 0.1); // elapsed 90.1 s -> left 29.9 s
    expect(game.state.rush).toBe(true);

    game.step(0.1, { pressed: ['b'], held: [] }, NONE);
    expect(game.state.act?.kind).toBe('diaper');
    expect(game.state.act?.total).toBeCloseTo(2.6, 5); // 3.0 - 0.4
    expect(game.state.cooldown.diaper).toBeCloseTo(3.5, 5); // 5 * 0.7
  });

  it('supports switching seats mid-game with seat()', () => {
    const game = new FamilyGame({ random: mulberry32(12), baby: 'player', mommy: 'player', hard: true });
    advance(game, 2.0, 0.1);
    expect(game.state.act).toBeNull();

    // Hand both seats to the computer; acts and answers should start happening on their own.
    game.seat('baby', 'computer');
    game.seat('mommy', 'computer');
    let sawAct = false;
    let sawSaid = false;
    for (let i = 0; i < 120; i++) {
      game.step(0.1, NONE, NONE);
      if (game.state.act !== null) sawAct = true;
      if (game.state.said !== null) sawSaid = true;
    }
    expect(sawAct).toBe(true);
    expect(sawSaid).toBe(true);
  });

  it('counts clock accurately across dt from 1/240 to 1/10', () => {
    for (const dt of [1 / 240, 1 / 60, 1 / 30, 1 / 10]) {
      const game = new FamilyGame({ random: mulberry32(13), baby: 'player', mommy: 'player', hard: false });
      const totalSteps = Math.round(120 / dt);
      level(game, (totalSteps - 1) * dt, dt);
      game.state.happy = 50;
      expect(game.state.winner).toBeNull();
      expect(game.state.left).toBeCloseTo(dt, 4);
      game.step(dt, NONE, NONE);
      expect(game.state.left).toBe(0);
      expect(game.state.winner).toBe('mommy');
    }
  });
});

describe('Computer behaviors and human win-rate tuning', () => {
  it('easy computer baby avoids fake-outs and mostly picks cry or diaper', () => {
    let cryDiaper = 0;
    let foodToy = 0;
    let fakes = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const game = new FamilyGame({ random: mulberry32(seed), baby: 'computer', mommy: 'computer', hard: false });
      let lastAct: Act | null = null;
      for (let i = 0; i < 1200; i++) {
        game.step(0.1, NONE, NONE);
        if (game.state.fake > 0) fakes += 1;
        if (game.state.act !== null && game.state.act.kind !== lastAct) {
          lastAct = game.state.act.kind;
          if (lastAct === 'cry' || lastAct === 'diaper') cryDiaper += 1;
          else foodToy += 1;
        } else if (game.state.act === null) {
          lastAct = null;
        }
      }
    }
    expect(fakes).toBe(0);
    expect(cryDiaper).toBeGreaterThan(foodToy * 2);
  });

  it('hard computer baby uses fake-outs and hard computer mommy uses peek-a-boo', () => {
    let sawFake = false;
    const gBaby = new FamilyGame({ random: mulberry32(42), baby: 'computer', mommy: 'player', hard: true });
    for (let i = 0; i < 600; i++) {
      gBaby.step(0.1, NONE, NONE);
      if (gBaby.state.fake > 0) sawFake = true;
    }
    expect(sawFake).toBe(true);

    // Easy mommy never uses peek-a-boo during quiet; hard mommy uses it after 3 s quiet.
    const gEasyMom = new FamilyGame({ random: mulberry32(43), baby: 'player', mommy: 'computer', hard: false });
    const gHardMom = new FamilyGame({ random: mulberry32(43), baby: 'player', mommy: 'computer', hard: true });
    let easyPeek = false;
    let hardPeek = false;
    for (let i = 0; i < 60; i++) {
      gEasyMom.step(0.1, NONE, NONE);
      gHardMom.step(0.1, NONE, NONE);
      if (gEasyMom.state.peek > 0) easyPeek = true;
      if (gHardMom.state.peek > 0) hardPeek = true;
    }
    expect(easyPeek).toBe(false);
    expect(hardPeek).toBe(true);
  });

  /**
   * Simulated decent human mommy (playing from a couch 3 m away, reading prompts without button labels):
   * - Reacts after 1.57..2.59 s (uniform), starts holding on diaper for 0.6 s.
   * - Presses a wrong button 15% of the time.
   * - Falls for 28% of fake-outs.
   * - Does not proactively spam peek-a-boo.
   */
  function playHumanMommy(hard: boolean, trials: number): number {
    let wins = 0;
    const dt = 0.05;
    for (let seed = 100; seed < 100 + trials; seed++) {
      const gameRng = mulberry32(seed);
      const humanRng = mulberry32(seed + 50_000);
      const game = new FamilyGame({ random: gameRng, baby: 'computer', mommy: 'player', hard });

      let plannedAct: FamilyState['act'] = null;
      let reactWait = 0;
      let chosenBtn: FamilyButton = 'a';
      let holding = false;
      let fakeChecked = false;
      let fakeWait = Infinity;

      while (game.state.winner === null) {
        const st = game.state;
        const pressed: FamilyButton[] = [];
        const held: FamilyButton[] = [];

        if (st.fake > 0) {
          if (!fakeChecked) {
            fakeChecked = true;
            fakeWait = humanRng() < 0.28 ? 0.15 + humanRng() * 0.35 : Infinity;
          }
          if (fakeWait < Infinity) {
            fakeWait -= dt;
            if (fakeWait <= 0) {
              pressed.push('a');
              fakeWait = Infinity;
            }
          }
        } else {
          fakeChecked = false;
          fakeWait = Infinity;
        }

        if (st.act !== null) {
          if (st.act !== plannedAct) {
            plannedAct = st.act;
            reactWait = 1.57 + humanRng() * 1.02;
            holding = false;
            const correct = ACTS[st.act.kind].button;
            if (humanRng() < 0.15) {
              const others = (['a', 'b', 'x', 'y'] as const).filter((b) => b !== correct);
              chosenBtn = others[Math.floor(humanRng() * others.length)] ?? others[0]!;
            } else {
              chosenBtn = correct;
            }
          }
          reactWait -= dt;
          if (reactWait <= 0) {
            if (!holding) {
              pressed.push(chosenBtn);
              holding = true;
            }
            if (st.act.kind === 'diaper' && chosenBtn === 'b') {
              held.push('b');
            }
          }
        } else {
          plannedAct = null;
        }

        game.step(dt, NONE, { pressed, held });
      }
      if (game.state.winner === 'mommy') wins += 1;
    }
    return wins / trials;
  }

  /**
   * Simulated decent human baby:
   * - Waits 0.4..1.2 s after quiet gap ends before firing the next act (never falls asleep).
   * - Uses fake-out ('r') about 45% of the time when off cooldown.
   * - Prefers faster acts (toy > food > diaper > cry) to pressure mommy.
   */
  function playHumanBaby(hard: boolean, trials: number): number {
    let wins = 0;
    const dt = 0.05;
    for (let seed = 200; seed < 200 + trials; seed++) {
      const gameRng = mulberry32(seed);
      const humanRng = mulberry32(seed + 80_000);
      const game = new FamilyGame({ random: gameRng, baby: 'player', mommy: 'computer', hard });
      let thinkWait = 0.5;

      while (game.state.winner === null) {
        const st = game.state;
        const pressed: FamilyButton[] = [];
        if (st.act === null && st.fake === 0) {
          thinkWait -= dt;
          if (thinkWait <= 0) {
            if (st.cooldown.fake === 0 && humanRng() < 0.45) {
              pressed.push('r');
              thinkWait = 0.4 + humanRng() * 0.8;
            } else {
              const order: readonly Act[] = ['toy', 'food', 'diaper', 'cry'];
              const ready = order.filter((k) => st.cooldown[k] === 0);
              if (ready.length > 0) {
                const pick = humanRng() < 0.65 ? ready[0]! : ready[Math.floor(humanRng() * ready.length)]!;
                pressed.push(ACTS[pick].button);
                thinkWait = 0.4 + humanRng() * 0.8;
              }
            }
          }
        }
        game.step(dt, { pressed, held: [] }, NONE);
      }
      if (game.state.winner === 'baby') wins += 1;
    }
    return wins / trials;
  }

  it('tunes computers so a decent human mommy wins ~60% on easy and ~40% on hard', () => {
    const easyWin = playHumanMommy(false, 120);
    const hardWin = playHumanMommy(true, 120);
    const tag = `mommy easy=${easyWin.toFixed(3)} hard=${hardWin.toFixed(3)}`;
    expect(easyWin, tag).toBeGreaterThanOrEqual(0.48);
    expect(easyWin, tag).toBeLessThanOrEqual(0.75);
    expect(hardWin, tag).toBeGreaterThanOrEqual(0.25);
    expect(hardWin, tag).toBeLessThanOrEqual(0.52);
    expect(easyWin, tag).toBeGreaterThan(hardWin + 0.1);
  });

  it('tunes computers so a decent human baby wins ~60% on easy and ~40% on hard', () => {
    const easyWin = playHumanBaby(false, 120);
    const hardWin = playHumanBaby(true, 120);
    const tag = `baby easy=${easyWin.toFixed(3)} hard=${hardWin.toFixed(3)}`;
    expect(easyWin, tag).toBeGreaterThanOrEqual(0.48);
    expect(easyWin, tag).toBeLessThanOrEqual(0.75);
    expect(hardWin, tag).toBeGreaterThanOrEqual(0.25);
    expect(hardWin, tag).toBeLessThanOrEqual(0.52);
    expect(easyWin, tag).toBeGreaterThan(hardWin + 0.1);
  });
});
