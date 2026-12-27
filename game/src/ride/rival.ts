/** "Race your best lap": keeps the fastest lap of each map and bike, and says where it is now. */
import { store } from './folder.ts';
import { gapTo, ghostAt, LapTape, packGhost, readGhost, type Ghost, type GhostMoment } from './ghost.ts';
import { ownerMark } from './player-store.ts';
import { mapHash } from './rerun.ts';
import { DT } from './rig.ts';
import type { RideSession } from './session.ts';
import { lapClass } from './setup.ts';

/** How often the gap is worked out anew, s. */
const CALM = 0.25;

export interface GhostStore {
  load(key: string): Promise<unknown>;
  save(key: string, value: unknown): Promise<unknown>;
}

const browser: GhostStore = {
  load: (key) => store('readonly', (s) => s.get(ownerMark() + key), 'moto-ghosts', 'laps'),
  save: (key, value) => store('readwrite', (s) => s.put(value, ownerMark() + key), 'moto-ghosts', 'laps'),
};

export class Rival {
  /** The lap to beat, if there is one. */
  ghost: Ghost | null = null;
  private tape = new LapTape();
  private key = '';
  private ready: Promise<void> = Promise.resolve();
  private gap: number | null = null;
  private gapAt = -1;

  constructor(public on: boolean, private kept: GhostStore = browser) {}

  /** Looks up the ghost of the session's map and bike, if they have changed. */
  private choose({ map, config }: RideSession): void {
    const key = `${map.id}/${lapClass(config)}`;
    if (key === this.key) return;
    this.key = key;
    this.ghost = null;
    const load = async () => {
      const found = readGhost(await this.kept.load(key), mapHash(map));
      // A lap ridden in the meantime may be faster.
      if (found && this.key === key && found.time < (this.ghost?.time ?? Infinity)) this.ghost = found;
    };
    this.ready = load().catch(() => {});
  }

  /** Call before every tick of the ride. */
  tick(session: RideSession): void {
    this.choose(session);
    this.tape.tick(session);
  }

  /** Call when a lap has ended. The fastest is kept, whether or not the ghost is switched on. */
  lap(session: RideSession, time: number): void {
    this.choose(session);
    const ghost = this.tape.finish(session, time);
    if (!ghost || ghost.time >= (this.ghost?.time ?? Infinity)) return;
    this.ghost = ghost;
    const { key, ready } = this;
    void ready.then(() => {
      if (this.key !== key || this.ghost === ghost) return this.kept.save(key, packGhost(ghost));
    }).catch(() => {});
  }

  /** The ghost at the moment being drawn, `blend` of the way into the last tick. Null when there is none to race. */
  now(session: RideSession, blend: number): GhostMoment | null {
    this.choose(session);
    if (!this.on || !this.ghost || !session.fromLine) return null;
    return ghostAt(this.ghost, session.lapTime - (1 - blend) * DT);
  }

  /** Seconds behind (+) or ahead (-), changing only a few times a second. Null if there is nothing to compare. */
  behind(session: RideSession): number | null {
    const { last } = this.tape;
    if (!this.on || !this.ghost || !session.fromLine || !last || session.lapTime === 0) return (this.gapAt = -1, this.gap = null);
    const at = Math.floor(session.lapTime / CALM);
    if (at !== this.gapAt) {
      this.gapAt = at;
      this.gap = gapTo(this.ghost, last.distance, last.time);
    }
    return this.gap;
  }
}
