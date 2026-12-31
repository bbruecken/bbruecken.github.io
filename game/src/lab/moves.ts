import { RideScript, type ScriptStep } from '../tricks/script.ts';

export type MoveGroup = 'ground' | 'air' | 'event';

export interface Move {
  id: string;
  label: string;
  group: MoveGroup;
  /** `fault` is the chosen landing: 0 perfect, 1 barely saved. */
  script(s: RideScript, fault: number, nonce: number): void;
}

/** Long enough that two ground tricks in a row count as two. */
const LEAD = 0.25;
export const PAR_TIME = 60;

export const MOVES: readonly Move[] = [
  { id: 'wheelie', label: 'Wheelie', group: 'ground', script: (s) => s.wheelie(2.5) },
  { id: 'stoppie', label: 'Stoppie', group: 'ground', script: (s) => s.stoppie(1.5) },
  { id: 'drift', label: 'Drift', group: 'ground', script: (s) => s.drift(1.6) },
  { id: 'jump', label: 'Jump', group: 'air', script: (s, fault) => s.jump(1.1, { fault }) },
  { id: 'whip', label: 'Whip', group: 'air', script: (s, fault) => s.jump(1.2, { whip: 75, fault }) },
  { id: 'scrub', label: 'Scrub', group: 'air', script: (s, fault) => s.jump(1.2, { scrub: 65, fault }) },
  { id: 'backflip', label: 'Backflip', group: 'air', script: (s, fault) => s.jump(1.4, { flips: 1, fault }) },
  { id: 'frontflip', label: 'Frontflip', group: 'air', script: (s, fault) => s.jump(1.4, { flips: -1, fault }) },
  { id: 'spin-360', label: '360', group: 'air', script: (s, fault) => s.jump(1.3, { spins: 1, fault }) },
  { id: 'no-hander', label: 'No-hander', group: 'air', script: (s, fault) => s.jump(1.3, { pose: 'no-hander', fault }) },
  { id: 'no-footer', label: 'No-footer', group: 'air', script: (s, fault) => s.jump(1.3, { pose: 'no-footer', fault }) },
  { id: 'superman', label: 'Superman', group: 'air', script: (s, fault) => s.jump(1.5, { pose: 'superman', fault }) },
  { id: 'one-hander', label: 'One-hander', group: 'air', script: (s, fault) => s.jump(1.4, { pose: 'one-hander', fault }) },
  { id: 'nac-nac', label: 'Nac-nac', group: 'air', script: (s, fault) => s.jump(1.4, { pose: 'nac-nac', fault }) },
  { id: 'heel-clicker', label: 'Heel clicker', group: 'air', script: (s, fault) => s.jump(1.4, { pose: 'heel-clicker', fault }) },
  { id: 'can-can', label: 'Can-can', group: 'air', script: (s, fault) => s.jump(1.4, { pose: 'can-can', fault }) },
  { id: 'tail-whip', label: 'Tail whip', group: 'air', script: (s, fault) => s.jump(1.4, { pose: 'tail-whip', fault }) },
  {
    id: 'big-combo',
    label: 'Big combo',
    group: 'air',
    script: (s, fault) =>
      s.wheelie(1.6).ride(0.3)
        .jump(2, { flips: 1, pose: 'no-hander', fault }).ride(0.4)
        .jump(1.3, { whip: 75, fault }).ride(0.4)
        .jump(1.7, { spins: 1, pose: 'no-footer', fault }),
  },
  { id: 'near-miss', label: 'Near miss', group: 'event', script: (s) => s.event({ type: 'near-miss' }) },
  {
    id: 'objective',
    label: 'Objective',
    group: 'event',
    // A run pays each objective once, so every press is a new one.
    script: (s, _fault, nonce) => s.event({ type: 'objective', id: `lab-${nonce}` }),
  },
  { id: 'crash', label: 'Crash', group: 'event', script: (s) => s.crash() },
  { id: 'finish', label: 'Finish run', group: 'event', script: (s) => s.finish(PAR_TIME - 5, PAR_TIME) },
];

export function moveSteps(move: Move, fault: number, nonce = 0): ScriptStep[] {
  const s = new RideScript().ride(LEAD);
  move.script(s, fault, nonce);
  return s.steps;
}
