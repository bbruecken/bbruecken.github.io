import { TICK_HZ } from '../contracts/sim.ts';
import { RunScorer, type ScoreEvent } from '../tricks/scorer.ts';
import { RideScript, type ScriptStep } from '../tricks/script.ts';
import { MOVES, moveSteps } from './moves.ts';

/** Most time caught up in one go, e.g. after the tab was hidden. */
export const MAX_CATCH_UP = 0.1;
const DT = 1 / TICK_HZ;
const CRUISE: ScriptStep = new RideScript().ride(DT).steps[0]!;

interface Queued { id: string; label: string; steps: ScriptStep[]; next: number }

export type StepListener = (step: ScriptStep, events: ScoreEvent[]) => void;

/** One run: queued moves played in real time into one scorer. */
export class LabRun {
  scorer = new RunScorer();
  private queue: Queued[] = [];
  private time = 0;
  private nonce = 0;

  /** Labels of the move playing now and those waiting. */
  get waiting(): string[] {
    return this.queue.map((q) => q.label);
  }
  /** The run is over, or about to be. */
  get closing(): boolean {
    return this.scorer.finished || this.queue.some((q) => q.id === 'finish');
  }

  play(id: string, fault: number): boolean {
    const move = MOVES.find((m) => m.id === id);
    if (!move || this.closing) return false;
    this.queue.push({ id, label: move.label, steps: moveSteps(move, fault, ++this.nonce), next: 0 });
    return true;
  }

  /**
   * Starts another run, leaving this one finished or abandoned. The scorer's
   * `carry` goes with it, so abandoning does not clear repeat penalties.
   */
  restart(): void {
    this.begin(new RunScorer(this.scorer.carry));
  }

  /** A clean slate, for a profile that has just been erased. */
  wipe(): void {
    this.begin(new RunScorer());
  }

  private begin(scorer: RunScorer): void {
    this.scorer = scorer;
    this.queue = [];
    this.time = 0;
  }

  /** Plays the whole ticks that fit into `seconds`. Queued steps are never skipped. */
  advance(seconds: number, listen: StepListener): void {
    this.time += Math.min(MAX_CATCH_UP, Math.max(0, seconds));
    // The nudge stops float error from costing a tick.
    while (this.time >= DT - 1e-9) {
      this.time -= DT;
      const step = this.take();
      listen(step, this.scorer.step(step));
    }
  }

  private take(): ScriptStep {
    const head = this.queue[0];
    if (!head) return CRUISE;
    const step = head.steps[head.next++]!;
    if (head.next >= head.steps.length) this.queue.shift();
    return step;
  }
}
