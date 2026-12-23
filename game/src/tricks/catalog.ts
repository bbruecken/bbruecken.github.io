import tricks from '../../data/tricks.json';
import scoring from '../../data/scoring.json';

export type TrickId = keyof typeof tricks;
export interface TrickDef {
  name: string;
  points: number;
  per: string;
  /** Largest amount that still pays, so one endless wheelie has a ceiling. */
  max: number;
}
export const TRICKS: Record<TrickId, TrickDef> = tricks;
export const SCORING = scoring;
