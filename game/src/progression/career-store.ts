/**
 * The career being played, kept in step with its keeper. It can be used at once: rep earned
 * before the keeper has answered, or while it cannot be reached, is added when it does.
 */
import { tourPrizes, tourWin, type TourFeat, type TourWin } from './tour.ts';
import { joinCareers, newCareer, profileOf, readCareer, writeCareer, type Career, type GarageChoice } from './career.ts';
import { mastered, win, type Feat, type Won } from './challenges.ts';
import type { CareerKeeper } from './keeper.ts';
import { claimReward, nextReward, type Profile } from './profile.ts';

/** `offline`: the keeper cannot be reached; it is tried again now and then. */
export type CareerStatus = 'loading' | 'kept' | 'offline' | 'newer';

export interface CareerOptions {
  /** The bike of someone who played before there were careers. */
  rode?: string | null;
  random?: () => number;
  /** Calls back later, as `setTimeout`. */
  later: (again: () => void, ms: number) => void;
}

/** Between tries when the keeper cannot be reached, ms. */
const RETRY = 15_000;

export class CareerStore {
  career: Career;
  status: CareerStatus = 'loading';
  /** A career that could not be read was set aside, and this is a new one. */
  replaced = false;
  /** Told after every change, whoever made it; `garage` if that is what changed. */
  onChange: ((garage: boolean) => void) | null = null;
  /** This visit's name for the rep it earns. Never used again after it. */
  private readonly visit: string;
  private readonly later: (again: () => void, ms: number) => void;
  /** What the keeper has, as far as known: undefined before it has answered. */
  private was: string | null | undefined;
  private dirty = false;
  private busy: Promise<void> | null = null;
  private waiting = false;

  constructor(private keeper: CareerKeeper, { rode = null, random = Math.random, later }: CareerOptions) {
    this.later = later;
    this.visit = Array.from({ length: 2 }, () => Math.floor(random() * 36 ** 5).toString(36).padStart(5, '0')).join('');
    this.career = newCareer(Math.floor(random() * 2 ** 32), rode);
    this.keeper.watch?.(() => void this.refresh());
    void this.refresh();
  }

  get profile(): Profile {
    return profileOf(this.career);
  }

  /** Before the answer there may be other rewards than these to pick from. */
  get claimable(): boolean {
    return this.status !== 'loading';
  }

  award(rep: number): void {
    if (!Number.isSafeInteger(rep) || rep <= 0) return;
    const { rep: all } = this.career;
    this.change({ ...this.career, rep: { ...all, [this.visit]: (all[this.visit] ?? 0) + rep } });
  }

  /** False if that reward is no longer there to take. */
  claim(level: number, itemId?: string): boolean {
    const { profile } = this;
    if (!this.claimable || nextReward(profile)?.level !== level) return false;
    const { claimedLevel, owned } = claimReward(profile, itemId);
    this.change({ ...this.career, claimedLevel, owned });
    return true;
  }

  /** Something done on a track with a bike of the career: what it earned, or null if it was nothing new. */
  achieve(bike: string, map: string, feat: Feat): Won | null {
    const won = win(this.career.owned, bike, map, feat);
    if (won) this.change({ ...this.career, owned: [...this.career.owned, ...won.ids] });
    return won;
  }

  /** Something done for the Grand Tour, on any bike. */
  tour(map: string, assist: number, feat: TourFeat): TourWin | null {
    const won = tourWin(this.career.owned, map, assist, feat);
    if (won) this.change({ ...this.career, owned: [...this.career.owned, ...won.ids] });
    return won;
  }

  /** A look that is won outright. False if it was there already. */
  give(id: string): boolean {
    if (this.career.owned.includes(id)) return false;
    this.change({ ...this.career, owned: [...this.career.owned, id] });
    return true;
  }

  choose(garage: Omit<GarageChoice, 'rev'>): void {
    this.change({ ...this.career, garage: { ...garage, rev: this.career.garage.rev + 1 } });
  }

  private change(next: Career): void {
    const garage = next.garage !== this.career.garage;
    this.career = next;
    this.dirty = true;
    this.onChange?.(garage);
    void this.sync();
  }

  /** Looks up what the keeper has and joins it. */
  refresh(): Promise<void> {
    this.was = undefined;
    return this.sync();
  }

  /** Loads if need be, then saves until there is nothing left to save. One at a time. */
  sync(): Promise<void> {
    return (this.busy ??= this.run().catch(() => this.failed()).finally(() => (this.busy = null)));
  }

  private async run(): Promise<void> {
    while (this.status !== 'newer') {
      if (this.was === undefined) {
        const mark = (this.was = null);
        let found: string | null;
        try {
          found = await this.keeper.load();
        } catch (e) {
          this.was = undefined;
          throw e;
        }
        // Someone else saved while this was on its way: look again.
        if (this.was !== mark) continue;
        await this.take(found);
        continue;
      }
      if (this.status !== 'kept') {
        this.status = 'kept';
        this.onChange?.(false);
      }
      if (!this.dirty) return;
      this.dirty = false;
      const text = writeCareer(this.career), { was } = this;
      if (text === was) continue;
      try {
        const answer = await this.keeper.save(text, was);
        if (this.was === undefined) this.dirty = true;
        else if (answer.saved) this.was = text;
        else {
          this.dirty = true;
          await this.take(answer.now);
        }
      } catch (e) {
        // It may have been kept all the same: only looking tells.
        this.dirty = true;
        this.was = undefined;
        throw e;
      }
    }
  }

  /** Joins what the keeper has with what is here. */
  private async take(text: string | null): Promise<void> {
    if (text === null) this.dirty = true;
    else {
      const read = readCareer(text);
      if (read.status === 'newer') {
        this.status = 'newer';
        this.onChange?.(false);
        return;
      }
      if (read.status === 'unreadable') {
        await this.keeper.setAside(text);
        this.replaced = this.dirty = true;
      } else {
        const joined = joinCareers(read.career, this.career, this.visit), looks = [...mastered(joined.owned), ...tourPrizes(joined.owned)];
        // Done before there was a look for it, or half here and half there.
        const next = looks.length ? { ...joined, owned: [...joined.owned, ...looks].sort() } : joined;
        const garage = JSON.stringify(next.garage) !== JSON.stringify(this.career.garage);
        this.dirty = JSON.stringify(next) !== JSON.stringify(read.career);
        this.career = next;
        this.onChange?.(garage);
      }
    }
    this.was = text;
  }

  private failed(): void {
    if (this.status !== 'offline') {
      this.status = 'offline';
      this.onChange?.(false);
    }
    if (this.waiting) return;
    this.waiting = true;
    this.later(() => {
      this.waiting = false;
      void this.sync();
    }, RETRY);
  }
}
