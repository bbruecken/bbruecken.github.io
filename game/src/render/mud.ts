/**
 * How dirty a bike and its rider are. It builds up with riding, faster from
 * soft and wet ground, wheelspin and landings; it dries, and tyres fling it off
 * at speed. No Three and no DOM, and it has no part in the ride.
 */
import type { Surface } from '../contracts/bike.ts';
import { ZONES, type Zone } from './zones.ts';

export interface MudWheel {
  grounded: boolean;
  surface: Surface;
  /** How hard it is slipping, 0 to 1. */
  slip: number;
}
export interface MudInput {
  /** m/s. */
  speed: number;
  front: MudWheel;
  rear: MudWheel;
  /** 0 = none this time, 1 = a very hard landing. */
  landing: number;
}

interface Dirt {
  /** Share of a bare part covered in a second of hard spinning. */
  sticks: number;
  /** Dirtiest it can make anything. */
  most: number;
  wet: number;
}
const DIRT: Record<Surface, Dirt> = {
  hardpack: { sticks: 0.09, most: 0.34, wet: 0.05 },
  loam: { sticks: 0.4, most: 0.78, wet: 0.45 },
  sand: { sticks: 0.3, most: 0.45, wet: 0 },
  mud: { sticks: 2, most: 1, wet: 1 },
  grass: { sticks: 0.1, most: 0.36, wet: 0.3 },
  concrete: { sticks: 0.01, most: 0.12, wet: 0 },
};

/** Where each wheel throws it. */
const FRONT: Record<Zone, number> = { frontWheel: 1, rearWheel: 0, under: 0.32, front: 0.42, rear: 0, legs: 0.2, back: 0.02, head: 0.05 };
const REAR: Record<Zone, number> = { frontWheel: 0, rearWheel: 1, under: 0.36, front: 0, rear: 0.36, legs: 0.16, back: 0.24, head: 0.03 };
const SPLASH: Record<Zone, number> = { frontWheel: 0.9, rearWheel: 0.9, under: 0.6, front: 0.45, rear: 0.3, legs: 0.5, back: 0.12, head: 0.08 };

/** Seconds for mud to dry. */
const DRYING = 45;
const N = ZONES.length;

export class Mud {
  /** Per zone: red, green, blue (screen values, 0 to 1) and how much there is. */
  readonly cover = new Float32Array(N * 4);
  /** Per zone, 0 dry to 1 dripping. */
  readonly wet = new Float32Array(N);

  /** Per zone, how much new dirt came on since it was last asked for, and the dirtiest that ground makes anything. */
  readonly fresh = new Float32Array(N);
  readonly most = new Float32Array(N).fill(1);

  /** Told when all of it is washed off. */
  onWash: (() => void) | null = null;

  constructor(private tones: Record<Surface, number>) {}

  /** For a new place, whose dirt has its own colours. */
  use(tones: Record<Surface, number>): void {
    this.tones = tones;
  }

  amount(zone: Zone): number {
    return this.cover[ZONES.indexOf(zone) * 4 + 3]!;
  }

  wash(): void {
    this.cover.fill(0);
    this.wet.fill(0);
    this.fresh.fill(0);
    this.onWash?.();
  }

  private put(share: Record<Zone, number>, surface: Surface, much: number): void {
    const d = DIRT[surface];
    for (let i = 0; i < N; i++) this.lay(i, surface, much * d.sticks * share[ZONES[i]!], d.most);
  }

  private lay(i: number, surface: Surface, much: number, most: number): void {
    const tone = this.tones[surface], at = i * 4 + 3, had = this.cover[at]!;
    if (much > 0) {
      this.fresh[i] = this.fresh[i]! + much;
      this.most[i] = most;
    }
    const room = most - had;
    const got = room > 0 ? room * (1 - Math.exp(-much)) : 0;
    // A little of the new always shows on top of the old.
    const fresh = Math.min(1, (got + 0.12 * much) / Math.max(0.02, had + got));
    if (!(fresh > 0)) return;
    this.cover[at] = had + got;
    for (let c = 0; c < 3; c++) {
      const to = ((tone >> (16 - c * 8)) & 255) / 255;
      const k = i * 4 + c;
      this.cover[k] = had === 0 ? to : this.cover[k]! + (to - this.cover[k]!) * fresh;
    }
    this.wet[i] = this.wet[i]! + (DIRT[surface].wet - this.wet[i]!) * fresh;
  }

  /** Rubbed straight into one part by sliding along on it: `much` of 1 is about a second of that. */
  rub(zone: Zone, surface: Surface, much: number): void {
    // Under grass there is earth.
    const from = surface === 'grass' ? 'loam' : surface, d = DIRT[from];
    this.lay(ZONES.indexOf(zone), from, much * (0.3 + 0.7 * d.sticks), surface === 'concrete' ? 0.15 : surface === 'grass' ? 0.34 : Math.max(0.42, d.most * 0.8));
  }

  update(m: MudInput, dt: number): void {
    if (!(dt > 0)) return;
    const rolling = Math.min(1, Math.abs(m.speed) / 16);
    if (m.front.grounded) this.put(FRONT, m.front.surface, (0.3 * rolling + 0.8 * m.front.slip) * dt);
    if (m.rear.grounded) this.put(REAR, m.rear.surface, (0.25 * rolling + 1.1 * m.rear.slip) * dt);
    if (m.landing > 0) this.put(SPLASH, m.rear.surface, 0.9 * Math.min(1, m.landing));

    const fast = Math.max(0, Math.abs(m.speed) - 8) / 20;
    for (let i = 0; i < N; i++) {
      this.wet[i] = this.wet[i]! * Math.exp(-dt / DRYING);
      const at = i * 4 + 3, wheel = i < 2;
      // Tyres clean themselves at speed; the rest only sheds its thickest lumps.
      const least = wheel ? 0.18 : 0.5;
      const over = this.cover[at]! - least;
      if (over > 0) this.cover[at] = least + over * Math.exp(-dt * fast * (wheel ? 0.5 : 0.02));
    }
  }
}
