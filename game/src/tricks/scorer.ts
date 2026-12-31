import type { SimEvent, SimStep, Telemetry } from '../contracts/sim.ts';
import { SCORING, TRICKS, type TrickId } from './catalog.ts';
import { TrickDetector, type DetectedTrick } from './detector.ts';
import type { Styled } from './style.ts';

export type BankReason = 'combo' | 'objective' | 'finish' | 'speed' | 'no-crash';

export type ScoreEvent =
  | { type: 'trick'; id: TrickId; points: number; repeat: number }
  | { type: 'landing'; quality: number }
  /** Rep now belongs to the player. Always a whole number above zero. */
  | { type: 'banked'; rep: number; reason: BankReason }
  /** A combo was ridden away cleanly: its tricks, each with its largest amount, whatever they paid. */
  | { type: 'kept'; tricks: ReadonlyMap<TrickId, number> }
  | { type: 'lost'; rep: number };

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** 0.5 (barely saved) to 1.5 (perfect). The worst of the three faults decides. */
export function landingQuality(e: Extract<SimEvent, { type: 'landing' }>): number {
  const fault = Math.max(
    Math.abs(e.slopeError) / (Math.PI / 4),
    Math.abs(e.slip) / (Math.PI / 4),
    e.bottomOut,
  );
  const { landingMin, landingMax } = SCORING;
  // An unusable reading counts as the worst landing rather than spoiling the run.
  return landingMax - (landingMax - landingMin) * (Number.isNaN(fault) ? 1 : clamp(fault, 0, 1));
}

/** Rep comes in fives, trick by trick, so that what is shown adds up. The nudge stops summed tick times from turning a half into just under one. */
export const roundRep = (rep: number): number => Math.round(rep / SCORING.roundTo + 1e-6) * SCORING.roundTo;

/** The less help, the more everything pays. In between the modes, for the Assist slider, it goes evenly. */
export function modePays(assist: number): number {
  const { pro, weekend, training } = SCORING.modePays;
  return assist >= 0.5
    ? weekend + (training - weekend) * clamp((assist - 0.5) / 0.5, 0, 1)
    : pro + (weekend - pro) * clamp((assist - 0.25) / 0.25, 0, 1);
}

const usable = (t: Telemetry) =>
  t.dt > 0 &&
  [t.dt, t.speed, t.pitchRate, t.yawRate, t.roll, t.yawOffset].every(Number.isFinite);

/** How often each trick has been done. */
export type TrickCounts = ReadonlyMap<TrickId, number>;

/** Full value first, then fading towards nothing, so no loop pays forever. */
export function repeatFactor(timesDone: number): number {
  const { repeatFactors: f, repeatTail } = SCORING;
  return timesDone < f.length ? f[timesDone]! : f.at(-1)! * repeatTail ** (timesDone - f.length + 1);
}

/**
 * Scores one run. Feed it every sim step in order. Pass the previous run's
 * `carry`, or restarting after one big trick would pay better than riding on.
 */
export class RunScorer {
  private detector = new TrickDetector();
  private potPoints = 0;
  /** With the largest amount of each. */
  private potTricks = new Map<TrickId, number>();
  private readonly timesDone: Map<TrickId, number>;
  private objectives = new Set<string>();
  private cleanTime = 0;
  private down = false;
  /** Falls since the lap began. */
  crashes = 0;
  private over = false;
  private total = 0;
  /** What tricks pay now, and the least since the lap began, which is what finishing it pays. */
  private pays: number;
  private lapPays: number;

  constructor(carry: TrickCounts = new Map(), pays = 1) {
    this.timesDone = new Map(carry);
    this.pays = this.lapPays = pays;
  }

  /** Another mode from here on. `fresh`: the lap has not really begun, so all of it counts as ridden in this one. */
  setPays(pays: number, fresh = false): void {
    this.pays = pays;
    this.lapPays = fresh ? pays : Math.min(this.lapPays, pays);
  }

  /** Back at the line before the lap got going: its falls, rep and mode are forgotten, what was done and is at stake is not. */
  startOver(): void {
    this.crashes = this.total = 0;
    this.lapPays = this.pays;
  }

  /** Trick counts for the next run: cleared by finishing, kept by abandoning. */
  get carry(): TrickCounts {
    return this.over ? new Map() : new Map(this.timesDone);
  }

  get multiplier(): number {
    const { comboStep, comboMax, volcanoPays } = SCORING;
    if (this.potTricks.size === 0) return 1;
    // Over the volcano, all that is at stake counts more often.
    return Math.min(comboMax, 1 + comboStep * (this.potTricks.size - 1)) * (this.potTricks.has('volcano') ? volcanoPays : 1);
  }
  /** Rep at stake right now. */
  get pending(): number {
    return roundRep(this.potPoints * this.multiplier);
  }
  /** 0 to 1: how close the pot is to banking. */
  get bankProgress(): number {
    return this.potTricks.size === 0 ? 0 : clamp(this.cleanTime / SCORING.bankDelay, 0, 1);
  }
  get active(): DetectedTrick[] {
    return this.detector.active;
  }
  get banked(): number {
    return this.total;
  }
  get finished(): boolean {
    return this.over;
  }

  /** `style` is what `RidingStyle` made of the same step. */
  step(step: SimStep, style?: Styled): ScoreEvent[] {
    if (this.over) return [];
    const out: ScoreEvent[] = [];
    const { events, telemetry } = step;

    // A crash beats anything else that happened in the same tick.
    if (events.some((e) => e.type === 'crash') && !this.down) {
      this.down = true;
      this.crashes++;
      this.losePot(out);
    } else if (events.some((e) => e.type === 'respawn') && !this.down) {
      // Resetting by hand must not rescue a jump that was going wrong.
      this.losePot(out);
    }

    if (!this.down) {
      let quality = 1;
      for (const e of events) if (e.type === 'landing') quality = landingQuality(e);
      if (style?.ease) this.ease();
      // These are held back by place, not by how often they are done.
      for (const t of style?.tricks ?? []) this.add(t, 1, out, true);
      if (usable(telemetry)) this.ride(step, quality, out);
      for (const e of events)
        if (e.type === 'near-miss') this.add({ id: 'near-miss', amount: 1, air: false }, 1, out);
    }

    for (const e of events)
      if (e.type === 'objective' && !this.objectives.has(e.id)) {
        this.objectives.add(e.id);
        this.bank(roundRep(SCORING.objectiveRep * this.pays), 'objective', out);
      }
    const finish = events.find((e) => e.type === 'finish');
    if (finish) {
      this.finish(finish, out);
      return out;
    }
    if (events.some((e) => e.type === 'respawn')) this.down = false;
    return out;
  }

  private ride(step: SimStep, quality: number, out: ScoreEvent[]): void {
    const tricks = this.detector.step(step);
    if (tricks.some((t) => t.air)) out.push({ type: 'landing', quality });
    for (const t of tricks) this.add(t, quality, out);

    // Bumps and new tricks pause the timer; only a finished trick restarts it.
    // Restarting on every bump would make a pot impossible to bank in whoops.
    if (this.potTricks.size > 0 && !this.detector.busy) {
      this.cleanTime += step.telemetry.dt;
      if (this.cleanTime >= SCORING.bankDelay) this.bankPot(out);
    }
  }

  /** Every trick done before counts once less. */
  private ease(): void {
    for (const [id, done] of this.timesDone) if (done > 0) this.timesDone.set(id, done - 1);
  }

  private add(t: DetectedTrick, quality: number, out: ScoreEvent[], full = false): void {
    const def = TRICKS[t.id];
    const done = full ? 0 : this.timesDone.get(t.id) ?? 0;
    if (!full) this.timesDone.set(t.id, done + 1);
    const repeat = repeatFactor(done);
    const points = roundRep(def.points * Math.min(t.amount, def.max) * repeat * (t.air ? quality : 1) * this.pays);
    this.potPoints += points;
    this.potTricks.set(t.id, Math.max(t.amount, this.potTricks.get(t.id) ?? 0));
    this.cleanTime = 0;
    out.push({ type: 'trick', id: t.id, points, repeat });
  }

  private finish(e: Extract<SimEvent, { type: 'finish' }>, out: ScoreEvent[]): void {
    if (!this.down) {
      for (const t of this.detector.finish()) this.add(t, 1, out);
      this.bankPot(out);
    }
    this.bank(roundRep(SCORING.finishRep * this.lapPays), 'finish', out);
    // Full bonus at 25% under par, nothing at 25% over.
    if (e.time > 0 && e.parTime > 0) {
      const share = clamp((1.25 - e.time / e.parTime) / 0.5, 0, 1);
      this.bank(roundRep(SCORING.speedRep * share * this.lapPays), 'speed', out);
    }
    if (this.crashes === 0) this.bank(roundRep(SCORING.noCrashRep * this.lapPays), 'no-crash', out);
    this.over = true;
  }

  private bankPot(out: ScoreEvent[]): void {
    if (this.potTricks.size > 0) out.push({ type: 'kept', tricks: new Map(this.potTricks) });
    this.bank(this.pending, 'combo', out);
    this.clearPot();
  }
  private losePot(out: ScoreEvent[]): void {
    if (this.pending > 0) out.push({ type: 'lost', rep: this.pending });
    this.clearPot();
    this.detector.reset();
  }
  private clearPot(): void {
    this.potPoints = 0;
    this.potTricks.clear();
    this.cleanTime = 0;
  }
  private bank(rep: number, reason: BankReason, out: ScoreEvent[]): void {
    if (rep <= 0) return;
    this.total += rep;
    out.push({ type: 'banked', rep, reason });
  }
}
