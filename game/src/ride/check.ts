/**
 * Graphics check: rides the same stretch again and again, each time with one
 * thing left out, and times the drawing. What is saved without a thing is what
 * it costs on this computer.
 */
import { getMap } from '../maps/index.ts';
import type { RiderInput } from '../contracts/bike.ts';
import type { QualityName } from '../render/quality.ts';
import type { RideScene } from './scene.ts';
import { RideSession } from './session.ts';
import { defaultConfig } from './setup.ts';

/** What can be left out of the picture, and how the report calls it. */
export const PARTS = {
  ground: 'ground, plain colour instead', grass: 'grass and stones', leaves: 'leaves', edges: 'soft edges of leaves', props: 'things by the track',
  people: 'spectators', far: 'far country', sky: 'sky and clouds', bike: 'bike and rider', shadow: 'shadow of the bike, redrawing it', dust: 'dust, motes and streaks',
  tracks: 'tracks pressed into the ground', rush: 'camera and lines at speed, calm camera instead', slant: 'fine ground at flat angles, 2 instead of 8 samples', pixels: 'half of all pixels', post: 'all of Ultra\'s finishing', corners: 'shade in corners', glow: 'glow', rays: 'rays of the sun', blur: 'blur at speed',
} as const;
export type Part = keyof typeof PARTS;
/** High and Ultra; High once more right after Ultra; and High on a canvas that cannot be seen through, as builds 809b1c3 to 2cec5d2 had it. */
export type Level = 'high' | 'ultra' | 'after' | 'opaque';
export const LEVELS: readonly Level[] = ['high', 'ultra', 'after', 'opaque'];
const TITLES: Record<Level, string> = { high: 'HIGH', ultra: 'ULTRA', after: 'HIGH AGAIN, RIGHT AFTER ULTRA', opaque: 'HIGH ON AN OPAQUE CANVAS' };
export interface Case { level: Level; without: Part | null }

const HIGH: readonly Part[] = ['ground', 'grass', 'leaves', 'edges', 'props', 'people', 'far', 'sky', 'bike', 'shadow', 'dust', 'tracks', 'rush', 'slant', 'pixels'];
const ULTRA: readonly Part[] = ['post', 'corners', 'glow', 'rays', 'blur', 'grass', 'ground', 'pixels'];
/** The full picture is timed again after so many, as a computer gets slower while it warms up. */
const AGAIN = 3;

export function planned(): Case[] {
  const out: Case[] = [];
  for (const [level, parts] of [['high', HIGH], ['ultra', ULTRA]] as const) {
    parts.forEach((without, i) => {
      if (i % AGAIN === 0) out.push({ level, without: null });
      out.push({ level, without });
    });
    out.push({ level, without: null });
  }
  for (const level of ['after', 'after', 'opaque', 'opaque'] as const) out.push({ level, without: null });
  return out;
}

export const median = (list: readonly number[]): number => {
  const sorted = Array.from(list).sort((a, b) => a - b), n = sorted.length;
  return n === 0 ? NaN : (sorted[(n - 1) >> 1]! + sorted[n >> 1]!) / 2;
};

export interface Timed extends Case { ms: number; slow: number; calls: number; triangles: number; width: number; height: number }

/** What each thing costs: the time saved without it, against the full pictures timed just before and after. */
export function costs(list: readonly Timed[]): { level: Case['level']; part: Part; ms: number; share: number }[] {
  return list.flatMap((t, i) => {
    if (!t.without) return [];
    const full = (step: number) => {
      for (let k = i; k >= 0 && k < list.length; k += step) if (!list[k]!.without && list[k]!.level === t.level) return list[k]!.ms;
      return NaN;
    };
    const around = [full(-1), full(1)].filter((v) => !Number.isNaN(v));
    const all = around.reduce((a, b) => a + b, 0) / around.length;
    return [{ level: t.level, part: t.without, ms: all - t.ms, share: (all - t.ms) / all }];
  });
}

export function checkText(list: readonly Timed[], build: string, browser: string, exact: boolean): string {
  const lines = [`Graphics check, build ${build}, ${browser}`,
    exact ? 'Time on the graphics chip per frame, one frame at a time.' : 'This browser does not tell the time on the graphics chip: time between frames instead.', ''];
  for (const level of LEVELS) {
    const full = list.filter((t) => t.level === level && !t.without);
    if (!full.length) continue;
    const { width, height, calls, triangles } = full[0]!;
    lines.push(`${TITLES[level]} ${width}x${height}, ${calls} draws, ${Math.round(triangles / 1000)}k triangles`,
      `  everything, from first to last: ${full.map((t) => `${t.ms.toFixed(2)} (95% ${t.slow.toFixed(1)})`).join('  ')} ms`);
    for (const c of costs(list).filter((c) => c.level === level).sort((a, b) => b.ms - a.ms))
      lines.push(`  ${c.ms.toFixed(2).padStart(7)} ms ${`${Math.round(c.share * 100)}%`.padStart(5)}  ${PARTS[c.part]}`);
    lines.push('');
  }
  return lines.join('\n');
}

const NOTHING: RiderInput = {
  throttle: 0, frontBrake: 0, rearBrake: 0, clutch: 0, steer: 0, leanForward: 0, leanSide: 0, shiftUp: false, shiftDown: false, pose: 'seated',
};
const MAP = 'pine-ridge', FROM = 0.03, SPEED = 16;
/** Seconds ridden unseen first, to be up to speed with dust in the air; frames drawn, and how many of those are not timed yet. */
const RUN_UP = 2.6, FRAMES = 32, WARM = 7;
/** A case takes no longer than this, ms, however slow the computer. */
const LONGEST = 3500;
/** Without a single time after this long, ms, there will be none: shaders are made ready in far less. */
const STUCK = 40000;

export interface Timer { begin(): void; end(): void; results(): readonly number[]; readonly exact: boolean }

/** Where the pictures are drawn, and what times them. */
export interface Stage { scene: RideScene; timer: Timer; canvas: HTMLCanvasElement }

export class GraphicsCheck {
  private session = new RideSession(getMap(MAP), defaultConfig());
  private cases = planned();
  private index = -1;
  private drawn = 0;
  private began = 0;
  private last = 0;
  private waiting = false;
  private times: number[] = [];
  private done: Timed[] = [];
  private along = 0;

  private spare: Stage | null = null;
  private first: RideScene;

  /** `opaque` makes a second one of what is given, on an opaque canvas over the first. */
  constructor(private stage: Stage, private opaque: () => Stage) {
    this.first = stage.scene;
  }

  get progress(): string {
    return `Graphics check: ${Math.min(this.cases.length, this.index + 1)} of ${this.cases.length}. Esc stops it.`;
  }

  private ride(): void {
    const { session } = this, { route } = session.map, { position: p, orientation: o } = session.sim.view;
    for (let i = 0; i < 4; i++) {
      const q = route.at(this.along + 0.5);
      if ((p.x - q.x) * Math.sin(q.heading) + (p.z - q.z) * Math.cos(q.heading) > 0) this.along += 0.5;
    }
    const speed = session.telemetry?.speed ?? 0, to = route.at(this.along + 3 + speed * 0.55);
    const off = Math.atan2(to.x - p.x, to.z - p.z) - Math.atan2(2 * (o.x * o.z + o.w * o.y), 1 - 2 * (o.x * o.x + o.y * o.y));
    session.tick({ ...NOTHING, throttle: speed < SPEED ? 0.8 : 0.05, steer: Math.max(-1, Math.min(1, -Math.atan2(Math.sin(off), Math.cos(off)) * 2.4)) });
  }

  /** The next case, from the same spot, with the same riding. */
  private begin(): void {
    const { session } = this, c = this.cases[this.index]!;
    if (c.level === 'opaque') this.stage = this.spare ??= this.opaque();
    const { scene } = this.stage, quality: QualityName = c.level === 'ultra' ? 'ultra' : 'high';
    scene.setGraphics({ quality, rush: c.without === 'rush' ? 'off' : 'normal', shake: true, blur: true });
    scene.finish();
    scene.leave(c.without);
    const { route } = session.map, at = route.at(this.along = route.length * FROM);
    session.startAt(null);
    session.placeAt(at.x, at.z, at.heading);
    scene.roost.clear();
    scene.wash();
    scene.unseen = true;
    for (let i = 0; i < RUN_UP * 30; i++) {
      for (let k = 0; k < 8; k++) this.ride();
      scene.render(session, 1, 1 / 30);
    }
    scene.unseen = false;
    this.times = [];
    this.drawn = 0;
    this.waiting = false;
    // Not from `now`: building a scene and riding up to speed took a while.
    this.began = performance.now();
  }

  /** Called for every frame of the screen. The list of times once all is done. */
  frame(now: number): Timed[] | null {
    const { timer } = this.stage, late = now - this.last;
    this.last = now;
    const got = timer.results();
    if (this.waiting) {
      // One at a time: a frame that queues behind another seems to take longer than it does.
      if (timer.exact && got.length === 0 && now - this.began < LONGEST) return null;
      const ms = timer.exact ? got[0] : late;
      if (ms !== undefined && this.drawn > WARM) this.times.push(ms);
      this.waiting = false;
    }
    if (this.index < 0 || this.drawn >= FRAMES || (now - this.began > LONGEST && this.times.length > 2) || now - this.began > STUCK) {
      if (this.index >= 0) {
        const sorted = Array.from(this.times).sort((a, b) => a - b), { calls, triangles } = this.stage.scene.info;
        this.done.push({
          ...this.cases[this.index]!, ms: median(sorted), slow: sorted[Math.floor(sorted.length * 0.95)] ?? NaN,
          calls, triangles, width: this.stage.canvas.width, height: this.stage.canvas.height,
        });
      }
      if (++this.index >= this.cases.length) return this.done;
      this.begin();
      return null;
    }
    // Always the same step, however long the last frame took: every case draws the very same frames.
    for (let k = 0; k < 4; k++) this.ride();
    timer.begin();
    this.stage.scene.render(this.session, 1, 1 / 60);
    timer.end();
    // The first one may have to wait for shaders: that is not held against it.
    if (this.drawn++ <= WARM) this.began = now;
    this.waiting = true;
    return null;
  }

  /** Gives back the second canvas; the first scene is as it was, but for its level. */
  stop(): void {
    if (this.spare) {
      this.spare.scene.dispose();
      this.spare.scene.renderer.forceContextLoss();
      this.spare.canvas.remove();
    }
    this.first.unseen = false;
    this.first.leave(null);
  }
}
