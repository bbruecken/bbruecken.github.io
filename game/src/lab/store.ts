import { awardRep, claimReward, newProfile, nextReward, type Profile } from '../progression/profile.ts';
import { loadProfile, SAVE_KEY, saveProfile, type KeyValueStore } from '../progression/save.ts';

export type Notice = 'memory' | 'newer' | 'unreadable';

function memoryStore(initial: string | null): KeyValueStore {
  const data = new Map<string, string>(initial === null ? [] : [[SAVE_KEY, initial]]);
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, value) => void data.set(k, value) };
}

/** Holds the profile and keeps it in step with the save. */
export class ProfileStore {
  profile: Profile;
  private store: KeyValueStore;
  private memory = false;
  /** The save belongs to a later version of the game: never write to it. */
  private newer = false;
  private unreadable = false;

  /** `open` may throw, as `localStorage` does in a sandboxed preview. */
  constructor(open: () => KeyValueStore, private freshSeed: () => number) {
    try {
      this.store = open();
      this.store.getItem(SAVE_KEY);
    } catch {
      this.store = memoryStore(null);
      this.memory = true;
    }
    this.profile = newProfile(freshSeed());
    try {
      const loaded = loadProfile(this.store, this.profile.seed);
      if (loaded.status === 'newer') this.newer = true;
      else {
        this.profile = loaded.profile;
        this.unreadable = loaded.status === 'unreadable';
        // Saved at once so the seed, and so the reward offers, survive a reload.
        if (loaded.status !== 'ok') this.save();
      }
    } catch {
      this.fallBack();
    }
  }

  get notices(): Notice[] {
    const out: Notice[] = [];
    if (this.newer) out.push('newer');
    if (this.unreadable) out.push('unreadable');
    if (this.memory) out.push('memory');
    return out;
  }

  /** Picks up what another tab wrote. */
  reload(): void {
    try {
      const loaded = loadProfile(this.store, this.profile.seed);
      this.newer = loaded.status === 'newer';
      // A missing or damaged save never replaces the profile in use.
      if (loaded.status === 'ok') this.profile = loaded.profile;
    } catch {
      this.fallBack();
    }
  }

  award(rep: number): void {
    this.reload();
    this.profile = awardRep(this.profile, rep);
    this.save();
  }

  /** Returns false if that reward was already taken, for instance in another tab. */
  claim(level: number, itemId?: string): boolean {
    this.reload();
    const reward = nextReward(this.profile);
    if (reward?.level !== level) return false;
    this.profile = claimReward(this.profile, itemId);
    this.save();
    return true;
  }

  reset(): void {
    this.reload();
    this.profile = newProfile(this.freshSeed());
    this.unreadable = false;
    this.save();
  }

  private save(): void {
    if (this.newer) return;
    try {
      saveProfile(this.store, this.profile);
    } catch {
      this.fallBack();
    }
  }

  private fallBack(): void {
    this.store = memoryStore(null);
    this.memory = true;
    if (!this.newer) saveProfile(this.store, this.profile);
  }
}
