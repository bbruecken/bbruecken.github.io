/** Pure rules and computer players for the "Baby and Mommy" two-minute mini-game. */

export type Role = 'baby' | 'mommy';
export type Act = 'cry' | 'diaper' | 'food' | 'toy';
export type FamilyButton = 'a' | 'b' | 'x' | 'y' | 'l' | 'r';

/** Buttons that went down since the last step, and those held now. */
export interface Hands {
  pressed: readonly FamilyButton[];
  held: readonly FamilyButton[];
}

export type SaidWhat = 'hit' | 'quick' | 'streak' | 'miss' | 'wrong' | 'fooled' | 'peek' | 'sleepy';

export interface FamilyState {
  left: number;
  happy: number;
  rush: boolean;
  act: { kind: Act; left: number; total: number; held: number } | null;
  fake: number;
  peek: number;
  locked: number;
  sleepy: boolean;
  streak: number;
  cooldown: Record<Act | 'fake' | 'peek', number>;
  /** The last thing worth saying, with a number that goes up each time. */
  said: { n: number; what: SaidWhat; act?: Act; points: number } | null;
  winner: Role | null;
}

export interface FamilyOptions {
  random: () => number;
  baby: 'player' | 'computer';
  mommy: 'player' | 'computer';
  hard: boolean;
}

export interface ActSpec {
  button: FamilyButton;
  baby: string;
  mommy: string;
  react: number;
  /** Happiness change when answered in time. */
  hit: number;
  /** Happiness change when missed or answered with the wrong button (negative). */
  miss: number;
  cooldown: number;
}

export const ACTS: Record<Act, ActSpec> = {
  cry: { button: 'a', baby: 'Cry', mommy: 'Rock', react: 2.5, hit: 8, miss: -10, cooldown: 3 },
  diaper: { button: 'b', baby: 'Diaper', mommy: 'Change', react: 3.0, hit: 10, miss: -12, cooldown: 5 },
  food: { button: 'x', baby: 'Food', mommy: 'Wipe', react: 2.2, hit: 8, miss: -10, cooldown: 4 },
  toy: { button: 'y', baby: 'Toy', mommy: 'Catch', react: 1.8, hit: 12, miss: -6, cooldown: 3 },
};

const ACT_LIST: readonly Act[] = ['cry', 'diaper', 'food', 'toy'];
const ACT_BUTTONS: readonly FamilyButton[] = ['a', 'b', 'x', 'y'];

const DURATION = 120;
const RUSH_AT = 30;
export const RUSH_COOLDOWN_SCALE = 0.7;
const RUSH_REACT_REDUCE = 0.4;
const ACT_QUIET = 1.0;
const LOCK_TIME = 0.5;
const DIAPER_HOLD = 0.6;
const FAKE_DURATION = 0.6;
const FAKE_COOLDOWN = 8;
const FAKE_PENALTY = -6;
const PEEK_DURATION = 0.8;
const PEEK_COOLDOWN = 6;
const PEEK_BONUS = 3;
const QUICK_BONUS = 2;
const STREAK_BONUS = 5;
const STREAK_LENGTH = 3;
const STREAK_EXTRA_COOLDOWN = 1.0;
const SLEEPY_AFTER = 5.0;
const SLEEPY_EVERY = 3.0;
const SLEEPY_BONUS = 4;
const EPS = 1e-7;

const EMPTY_HANDS: Hands = { pressed: [], held: [] };

function clampHappy(v: number): number {
  return Math.max(0, Math.min(100, v));
}

function range(rng: () => number, lo: number, hi: number): number {
  return lo + rng() * (hi - lo);
}

/**
 * Tuning tables for computer players.
 * Kept close to the design targets while tuned so a decent human wins ~60% on easy and ~40% on hard.
 */
const MOMMY_AI = {
  easy: {
    delayMin: 1.46,
    delayMax: 2.36,
    wrongChance: 0.19,
    fooledChance: 0.5,
    peekAfter: Infinity,
  },
  hard: {
    delayMin: 1.4,
    delayMax: 2.3,
    wrongChance: 0.18,
    fooledChance: 0.42,
    peekAfter: 3.0,
  },
} as const;

const BABY_AI = {
  easy: {
    paceMin: 2.4,
    paceMax: 3.9,
    fakeMin: Infinity,
    fakeMax: Infinity,
    rushPace: false,
  },
  hard: {
    paceMin: 1.5,
    paceMax: 2.5,
    fakeMin: 10.0,
    fakeMax: 12.0,
    rushPace: true,
  },
} as const;

interface MommyPlan {
  actId: number;
  wait: number;
  button: FamilyButton;
  holding: boolean;
}

/** Runs one match of Baby and Mommy deterministically from caller-supplied time steps and randomness. */
export class FamilyGame {
  readonly state: FamilyState;

  private readonly rng: () => number;
  private readonly hard: boolean;
  private babySeat: 'player' | 'computer';
  private mommySeat: 'player' | 'computer';

  private elapsed = 0;
  private actGap = 0;
  private nextBabyExtraCd = 0;
  private idleTime = 0;
  private sleepyTimer = 0;
  private saidCount = 0;
  private actSeq = 0;
  private fakeSeq = 0;

  // Computer baby internal timers.
  private babyWait = 0;
  private babyFakeWait = 0;
  private lastBabyAct: Act | null = null;

  // Computer mommy internal state.
  private mommyPlan: MommyPlan | null = null;
  private mommyFakeChecked = 0;
  private mommyFakeWait = Infinity;
  private mommyQuiet = 0;

  constructor(o: FamilyOptions) {
    this.rng = o.random;
    this.babySeat = o.baby;
    this.mommySeat = o.mommy;
    this.hard = o.hard;
    this.state = {
      left: DURATION,
      happy: 50,
      rush: false,
      act: null,
      fake: 0,
      peek: 0,
      locked: 0,
      sleepy: false,
      streak: 0,
      cooldown: { cry: 0, diaper: 0, food: 0, toy: 0, fake: 0, peek: 0 },
      said: null,
      winner: null,
    };
    this.resetBabyAi();
    this.resetMommyAi();
  }

  /** Somebody left or joined. */
  seat(role: Role, by: 'player' | 'computer'): void {
    if (role === 'baby') {
      if (this.babySeat !== by) {
        this.babySeat = by;
        if (by === 'computer') this.resetBabyAi();
      }
    } else if (this.mommySeat !== by) {
      this.mommySeat = by;
      if (by === 'computer') this.resetMommyAi();
    }
  }

  step(dt: number, baby: Hands, mommy: Hands): void {
    if (dt <= 0 || this.state.winner !== null) return;

    this.elapsed += dt;
    const rawLeft = DURATION - this.elapsed;
    this.state.left = rawLeft <= EPS ? 0 : rawLeft;
    this.state.rush = this.state.left <= RUSH_AT + EPS;

    // Tick down lock, quiet gap, and cooldowns.
    this.state.locked = Math.max(0, this.state.locked - dt);
    if (this.state.locked <= EPS) this.state.locked = 0;
    this.actGap = Math.max(0, this.actGap - dt);
    if (this.actGap <= EPS) this.actGap = 0;
    for (const k of ['cry', 'diaper', 'food', 'toy', 'fake', 'peek'] as const) {
      const next = Math.max(0, this.state.cooldown[k] - dt);
      this.state.cooldown[k] = next <= EPS ? 0 : next;
    }

    const babyHands = this.babySeat === 'computer' ? this.stepBabyAi(dt) : baby;
    const mommyHands = this.mommySeat === 'computer' ? this.stepMommyAi(dt) : mommy;

    // 1. Resolve ongoing fake-out.
    if (this.state.fake > 0) {
      const pressedAct = this.state.locked === 0 && mommyHands.pressed.some((b) => ACT_BUTTONS.includes(b));
      if (pressedAct) {
        this.applyPoints(FAKE_PENALTY);
        this.state.streak = 0;
        this.state.locked = LOCK_TIME;
        this.state.fake = 0;
        this.say('fooled', FAKE_PENALTY);
      } else {
        this.state.fake = Math.max(0, this.state.fake - dt);
        if (this.state.fake <= EPS) this.state.fake = 0;
      }
    }

    // 2. Resolve ongoing baby act.
    if (this.state.act !== null) {
      const act = this.state.act;
      const spec = ACTS[act.kind];
      act.left = Math.max(0, act.left - dt);

      if (this.state.locked === 0) {
        const wrong = mommyHands.pressed.find((b) => ACT_BUTTONS.includes(b) && b !== spec.button);
        if (wrong !== undefined) {
          this.applyPoints(spec.miss);
          this.state.streak = 0;
          this.state.locked = LOCK_TIME;
          this.say('wrong', spec.miss, act.kind);
          this.state.act = null;
          this.actGap = ACT_QUIET;
        } else if (act.kind === 'diaper') {
          if (mommyHands.held.includes(spec.button)) {
            act.held += dt;
            if (act.held >= DIAPER_HOLD - EPS) {
              this.resolveHit(act);
            }
          } else {
            act.held = 0;
          }
        } else if (mommyHands.pressed.includes(spec.button)) {
          this.resolveHit(act);
        }
      } else if (act.kind === 'diaper') {
        act.held = 0;
      }

      if (this.state.act !== null && this.state.act.left <= EPS) {
        this.applyPoints(spec.miss);
        this.state.streak = 0;
        this.say('miss', spec.miss, act.kind);
        this.state.act = null;
        this.actGap = ACT_QUIET;
      }
    }

    // 3. Start a new baby act or fake-out (cancels peek-a-boo if cry or food starts).
    if (this.state.act === null && this.state.fake === 0 && this.actGap === 0) {
      if (babyHands.pressed.includes('r') && this.state.cooldown.fake === 0) {
        this.state.fake = FAKE_DURATION;
        this.fakeSeq += 1;
        this.state.cooldown.fake = this.computeBabyCooldown(FAKE_COOLDOWN);
        this.wakeBaby();
      } else {
        for (const kind of ACT_LIST) {
          if (babyHands.pressed.includes(ACTS[kind].button) && this.state.cooldown[kind] === 0) {
            const total = ACTS[kind].react - (this.state.rush ? RUSH_REACT_REDUCE : 0);
            this.state.act = { kind, left: total, total, held: 0 };
            this.actSeq += 1;
            this.lastBabyAct = kind;
            this.state.cooldown[kind] = this.computeBabyCooldown(ACTS[kind].cooldown);
            this.wakeBaby();
            if (this.state.peek > 0 && (kind === 'cry' || kind === 'food')) {
              this.state.peek = 0;
            }
            break;
          }
        }
      }
    }

    // 4. Advance or complete peek-a-boo.
    if (this.state.peek > 0) {
      this.state.peek = Math.max(0, this.state.peek - dt);
      if (this.state.peek <= EPS) {
        this.state.peek = 0;
        this.applyPoints(PEEK_BONUS);
        this.say('peek', PEEK_BONUS);
      }
    } else if (
      this.state.locked === 0
      && this.state.act === null
      && this.state.fake === 0
      && this.state.cooldown.peek === 0
      && mommyHands.pressed.includes('l')
    ) {
      this.state.peek = PEEK_DURATION;
      this.state.cooldown.peek = this.state.rush ? PEEK_COOLDOWN * RUSH_COOLDOWN_SCALE : PEEK_COOLDOWN;
    }

    // 5. Sleepy baby if idle for 5 s (+4 every 3 s while still sleepy).
    if (this.state.act === null && this.state.fake === 0) {
      this.idleTime += dt;
      if (!this.state.sleepy && this.idleTime >= SLEEPY_AFTER - EPS) {
        this.state.sleepy = true;
        this.sleepyTimer = Math.max(0, this.idleTime - SLEEPY_AFTER);
      } else if (this.state.sleepy) {
        this.sleepyTimer += dt;
      }
      while (this.state.sleepy && this.sleepyTimer >= SLEEPY_EVERY - EPS) {
        this.sleepyTimer -= SLEEPY_EVERY;
        if (this.sleepyTimer < 0) this.sleepyTimer = 0;
        this.applyPoints(SLEEPY_BONUS);
        this.say('sleepy', SLEEPY_BONUS);
      }
    } else {
      this.wakeBaby();
    }

    // 6. All the way down or up and it is over; else who is ahead when time runs out.
    if (this.state.happy <= 0) this.state.winner = 'baby';
    else if (this.state.happy >= 100) this.state.winner = 'mommy';
    else if (this.state.left === 0) {
      this.state.winner = this.state.happy >= 50 ? 'mommy' : 'baby';
    }
  }

  private resolveHit(act: { kind: Act; left: number; total: number }): void {
    const spec = ACTS[act.kind];
    const quick = act.left >= act.total * 0.5 - EPS;
    this.state.streak += 1;
    const gotStreak = this.state.streak % STREAK_LENGTH === 0;
    let points = spec.hit;
    if (quick) points += QUICK_BONUS;
    if (gotStreak) {
      points += STREAK_BONUS;
      this.nextBabyExtraCd += STREAK_EXTRA_COOLDOWN;
    }
    this.applyPoints(points);
    const what: SaidWhat = gotStreak ? 'streak' : quick ? 'quick' : 'hit';
    this.say(what, points, act.kind);
    this.state.act = null;
    this.actGap = ACT_QUIET;
  }

  private computeBabyCooldown(base: number): number {
    let cd = this.state.rush ? base * RUSH_COOLDOWN_SCALE : base;
    if (this.nextBabyExtraCd > 0) {
      cd += this.nextBabyExtraCd;
      this.nextBabyExtraCd = 0;
    }
    return cd;
  }

  private applyPoints(delta: number): void {
    this.state.happy = clampHappy(this.state.happy + delta);
  }

  private say(what: SaidWhat, points: number, act?: Act): void {
    this.saidCount += 1;
    this.state.said = act !== undefined
      ? { n: this.saidCount, what, act, points }
      : { n: this.saidCount, what, points };
  }

  private wakeBaby(): void {
    this.idleTime = 0;
    this.state.sleepy = false;
    this.sleepyTimer = 0;
  }

  private resetBabyAi(): void {
    const cfg = this.hard ? BABY_AI.hard : BABY_AI.easy;
    this.babyWait = range(this.rng, cfg.paceMin * 0.5, cfg.paceMax * 0.7);
    this.babyFakeWait = this.hard ? range(this.rng, cfg.fakeMin, cfg.fakeMax) : Infinity;
  }

  private resetMommyAi(): void {
    this.mommyPlan = null;
    this.mommyFakeChecked = 0;
    this.mommyFakeWait = Infinity;
    this.mommyQuiet = 0;
  }

  private stepBabyAi(dt: number): Hands {
    const cfg = this.hard ? BABY_AI.hard : BABY_AI.easy;

    if (this.hard && this.babyFakeWait < Infinity) {
      this.babyFakeWait = Math.max(0, this.babyFakeWait - dt);
    }

    // Wait while an act or fake-out is active; pace timer still ticks during the 1.0 s quiet gap.
    if (this.state.act !== null || this.state.fake > 0) {
      return EMPTY_HANDS;
    }

    const paceMult = cfg.rushPace && this.state.rush ? RUSH_COOLDOWN_SCALE : 1;
    this.babyWait -= dt;

    if (this.actGap > 0) {
      return EMPTY_HANDS;
    }

    // Hard baby fires a fake-out on schedule when ready.
    if (this.hard && this.babyFakeWait <= EPS && this.state.cooldown.fake === 0) {
      this.babyFakeWait = range(this.rng, cfg.fakeMin, cfg.fakeMax);
      return { pressed: ['r'], held: [] };
    }

    if (this.babyWait > EPS) return EMPTY_HANDS;

    const chosen = this.pickBabyAct();
    if (chosen === null) return EMPTY_HANDS;

    this.babyWait = range(this.rng, cfg.paceMin, cfg.paceMax) * paceMult;
    return { pressed: [ACTS[chosen].button], held: [] };
  }

  private pickBabyAct(): Act | null {
    const ready = ACT_LIST.filter((k) => this.state.cooldown[k] === 0);
    if (ready.length === 0) return null;

    if (!this.hard) {
      // Easy baby mostly chooses cry and diaper.
      const weighted: { kind: Act; w: number }[] = ready.map((kind) => ({
        kind,
        w: kind === 'cry' || kind === 'diaper' ? 3 : 1,
      }));
      return this.pickWeighted(weighted);
    }

    // Hard baby follows a diaper with toy or food when available.
    if (this.lastBabyAct === 'diaper') {
      const follow = ready.filter((k) => k === 'toy' || k === 'food');
      if (follow.length > 0) {
        return follow[Math.floor(this.rng() * follow.length)] ?? follow[0]!;
      }
    }

    const weighted: { kind: Act; w: number }[] = ready.map((kind) => ({
      kind,
      w: kind === 'cry' ? 3 : kind === 'diaper' ? 2.5 : kind === 'food' ? 1.5 : 1.2,
    }));
    return this.pickWeighted(weighted);
  }

  private pickWeighted(items: readonly { kind: Act; w: number }[]): Act {
    let total = 0;
    for (const item of items) total += item.w;
    let pick = this.rng() * total;
    for (const item of items) {
      pick -= item.w;
      if (pick <= 0) return item.kind;
    }
    return items[items.length - 1]!.kind;
  }

  private stepMommyAi(dt: number): Hands {
    const cfg = this.hard ? MOMMY_AI.hard : MOMMY_AI.easy;
    const pressed: FamilyButton[] = [];
    const held: FamilyButton[] = [];

    if (this.state.locked > 0) {
      this.mommyQuiet = 0;
      return EMPTY_HANDS;
    }

    // React to fake-outs.
    if (this.state.fake > 0) {
      this.mommyQuiet = 0;
      if (this.mommyFakeChecked !== this.fakeSeq) {
        this.mommyFakeChecked = this.fakeSeq;
        this.mommyFakeWait = this.rng() < cfg.fooledChance ? range(this.rng, 0.12, 0.45) : Infinity;
      }
      if (this.mommyFakeWait < Infinity) {
        this.mommyFakeWait -= dt;
        if (this.mommyFakeWait <= EPS) {
          this.mommyFakeWait = Infinity;
          const btn = ACT_BUTTONS[Math.floor(this.rng() * ACT_BUTTONS.length)] ?? 'a';
          pressed.push(btn);
        }
      }
      return { pressed, held };
    }

    // React to active baby acts.
    if (this.state.act !== null) {
      this.mommyQuiet = 0;
      const act = this.state.act;
      if (this.mommyPlan === null || this.mommyPlan.actId !== this.actSeq) {
        const correct = ACTS[act.kind].button;
        let button = correct;
        if (this.rng() < cfg.wrongChance) {
          const others = ACT_BUTTONS.filter((b) => b !== correct);
          button = others[Math.floor(this.rng() * others.length)] ?? others[0]!;
        }
        this.mommyPlan = {
          actId: this.actSeq,
          wait: range(this.rng, cfg.delayMin, cfg.delayMax),
          button,
          holding: false,
        };
      }

      this.mommyPlan.wait -= dt;
      if (this.mommyPlan.wait <= EPS) {
        if (!this.mommyPlan.holding) {
          pressed.push(this.mommyPlan.button);
          this.mommyPlan.holding = true;
        }
        if (act.kind === 'diaper' && this.mommyPlan.button === ACTS.diaper.button) {
          held.push(this.mommyPlan.button);
        }
      }
      return { pressed, held };
    }

    this.mommyPlan = null;

    // Hard mommy uses peek-a-boo after 3 s of quiet.
    if (this.state.peek === 0) {
      this.mommyQuiet += dt;
      if (this.mommyQuiet >= cfg.peekAfter - EPS && this.state.cooldown.peek === 0) {
        this.mommyQuiet = 0;
        pressed.push('l');
      }
    } else {
      this.mommyQuiet = 0;
    }

    return { pressed, held };
  }
}
