/** Where a career is kept. Today that is the browser; it may as well be a computer that takes its time or is not there. */

export interface CareerKeeper {
  /** The document as kept, or null if there is none. Rejects if it cannot be told. */
  load(): Promise<string | null>;
  /**
   * Keeps `text`, but only if what is kept is still `was`. Otherwise nothing is
   * changed and the answer is what is kept now. Rejects if it could not be done.
   */
  save(text: string, was: string | null): Promise<{ saved: true } | { saved: false; now: string | null }>;
  /** Puts a document that cannot be read out of the way, without losing it. */
  setAside(text: string): Promise<void>;
  /** Calls back when someone else has saved. */
  watch?(changed: () => void): void;
}
