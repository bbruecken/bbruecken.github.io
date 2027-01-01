/**
 * The ride itself, with no DOM and no graphics: sim, gearbox, scorer, respawns
 * and the state to draw. One call to `tick` is one sim step.
 */
import type { BikeSpec, BikeView, Break, RiderInput, Vec3 } from '../contracts/bike.ts';
import type { MapDef, Swing } from '../contracts/map.ts';
import type { SimStep } from '../contracts/sim.ts';
import { createBumps, type Bumps, type Other } from '../sim/bump.ts';
import { pack, PACKED, World } from '../sim/breaks.ts';
import { blowOf, harm, type Stuff } from '../sim/stuff.ts';
import { createDecks } from '../sim/obstacles.ts';
import { createAutoShift } from '../sim/autoshift.ts';
import type { CrashReason, MotoSim } from '../sim/index.ts';
import { clamp, rotate } from '../sim/math.ts';
import { Damage } from '../render/damage.ts';
import { TUNING, writeTuning } from '../sim/tuning.ts';
import { modePays, RunScorer, type ScoreEvent } from '../tricks/scorer.ts';
import { RidingStyle } from '../tricks/style.ts';
import type { Controller, Recorder } from './record.ts';
import { BURN, burns, Crossing } from './lava.ts';
import { Swings } from './swings.ts';
import { LONG_AGO, mapHash } from './rerun.ts';
import { DT, quantise, Rig, simTuning, type Snapshot } from './rig.ts';
import { applyFeel, buildSpec, changedSliders, lapClass, type RideConfig } from './setup.ts';
import { Progress, type FeatureId } from './track.ts';

export { DT, type Snapshot } from './rig.ts';
/** Most time caught up in one frame, s. */
export const MAX_CATCH_UP = 0.1;
/** How far beyond the drawn ground a bike may go before it counts as lost, m. */
const BEYOND = 12;

export type RideEvent =
  | ScoreEvent
  | { type: 'crash'; reason: CrashReason | null }
  | { type: 'reset' }
  /** Something of the map's own swung into the rider. */
  | { type: 'swat'; by: Swing['kind'] }
  /** `full` when timed from the start line. */
  /** `assist`: the most help there was on the way. */
  | { type: 'lap'; time: number; rep: number; falls: number; full: boolean; assist: number };

/** What the bike broke in the last tick, and the marks that leaves on it. A bike lying down is hurt enough by the fall. */
export function scars(damage: Damage, world: World, view: BikeView): Break[] {
  if (world.fresh.length === 0) return world.fresh;
  const broke = world.fresh.splice(0);
  if (!view.crashed)
    for (const b of broke) {
      const h = harm(b, world.partsOf(b.n)[0]!, view.position, view.orientation);
      if (h) damage.strike(h.size, h.push);
    }
  return broke;
}

export class RideSession {
  config: RideConfig;
  private rig!: Rig;
  sim!: MotoSim;
  spec!: BikeSpec;
  private base!: BikeSpec;
  scorer = new RunScorer();
  /** The most help since the lap began. */
  private helped = 0;
  private style = new RidingStyle();
  /** Whether this lap began at or before the line, on a grid too: only then does ending it earn rep. */
  private whole = true;
  progress: Progress;
  private auto!: ReturnType<typeof createAutoShift>;
  previous!: Snapshot;
  current!: Snapshot;
  telemetry: SimStep['telemetry'] | null = null;
  /** The controls as given to the sim on the last tick. */
  input: RiderInput | null = null;
  crashReason: CrashReason | null = null;
  private downFor = 0;
  lapTime = 0;
  /** Whether this lap began at the start line rather than at a practice spot. */
  fromLine = true;
  /** Counts respawns, so a camera knows to jump rather than glide. */
  respawns = 0;
  private accumulator = 0;
  /** The clock eruptions go by, s: a room's, which all riders share, or the time ridden here. */
  sharedClock: number | null = null;
  private ridden = 0;
  get clock(): number { return this.sharedClock ?? this.ridden; }
  private crossing = new Crossing();
  readonly swings = new Swings();
  /** Knocks from other riders, made anew wherever the bike is put. */
  private bumps!: Bumps;
  private others: readonly Other[] = [];
  /** Who this is in a room, to settle which way two on top of each other part. */
  me = 0;
  /** Knocks so far, and how hard the last one was, 0 to 1. */
  knocks = 0;
  knock = 0;
  private metBefore = 0;
  /** Marks left on the bike, for the eye only. They outlast a restart; a new bike, a new map or a run from the start line begins with none. */
  readonly damage = new Damage();
  /** What is broken on this map. It outlasts restarts; the start button, a race and a new map set it all up again. */
  world: World;
  /** Things ridden into so far, and what the last one was like. */
  smashes = 0;
  smash: { strength: number; stuff: Stuff } = { strength: 0, stuff: 'wood' };
  /** Told of whatever this rider breaks. */
  onBreak: ((b: Break) => void) | null = null;

  constructor(
    public map: MapDef, config: RideConfig,
    /** Keeps what the sim is fed, if given. */
    private recorder: Recorder | null = null,
    private controller: () => Controller | null = () => null,
  ) {
    this.config = config;
    this.scorer.setPays(modePays(config.assist), true);
    this.progress = new Progress(map);
    this.world = new World(map.ground);
    this.build();
    this.respawn();
  }

  private build(): void {
    const { spec, base } = buildSpec(this.config);
    this.spec = spec;
    this.base = base;
  }

  /** Stands the bike at a point, at rest or already moving, on a fresh sim. */
  private place(x: number, z: number, heading: number, launch: Vec3 | null = null, above = 0): void {
    const { ground } = this.world;
    this.world.settle();
    // On a roof or a ledge, if it is over one.
    const y = (above && ground.solids ? createDecks(ground, ground.solids)(above) : ground).height(x, z);
    const start = { x, y, z, heading };
    this.rig = new Rig(this.spec, ground, this.config.assist, start, launch, this.world);
    this.sim = this.rig.sim;
    this.damage.jump();
    const damage = this.damage.save();
    const controller = this.controller();
    if (this.recorder && controller) {
      this.recorder.begin({
        config: this.config, spec: this.spec, assist: this.config.assist, tuning: simTuning(),
        ground: { id: this.map.id, hash: mapHash(this.map) }, controller, feature: this.progress.pinned, start, launch,
        sliders: changedSliders(), broken: pack(this.world.list), ...(damage.some((v) => v !== 0) ? { damage } : {}),
      });
    }
    this.style.placed(x, z);
    this.crossing.reset();
    this.swings.reset();
    this.bumps = createBumps({ id: () => this.me, mass: this.spec.mass + this.spec.riderMass, assist: this.config.assist });
    this.metBefore = 0;
    this.bumps.set(this.others);
    this.auto = createAutoShift(this.spec);
    this.downFor = 0;
    this.crashReason = null;
    this.telemetry = null;
    this.input = null;
    this.respawns++;
    this.previous = this.current = this.rig.snapshot('seated');
  }

  /** Back to the last safe spot, at once. The pot is lost, as the scorer sees a respawn. */
  respawn(): void {
    if (this.sim) this.recorder?.finalCheck(this.sim);
    const { x, z, heading } = this.progress.spot;
    this.place(x, z, heading);
    this.progress.placed();
    if (this.progress.index === 0 && this.progress.pinned === null) {
      // Back on the start line: the lap has not begun.
      this.whole = true;
      this.lapTime = 0;
      this.fromLine = true;
      this.scorer.startOver();
      this.helped = this.config.assist;
    }
  }

  /** Nothing of a lap yet: no falls, no rep, no help. */
  private fresh(): void {
    this.scorer = new RunScorer(this.scorer.carry, modePays(this.config.assist));
    this.helped = this.config.assist;
  }

  /** Goes to the start line of another map. */
  setMap(map: MapDef): void {
    this.recorder?.finalCheck(this.sim);
    this.damage.mend();
    this.map = map;
    this.world = new World(map.ground);
    this.progress = new Progress(map);
    this.fresh();
    this.lapTime = 0;
    this.respawn();
  }

  /**
   * Stands the bike at a point, at rest, as on a starting grid. `passed` is how
   * far round the route it has already come. The lap from here is not a timed one.
   */
  placeAt(x: number, z: number, heading: number, passed?: number): void {
    if (this.sim) this.recorder?.finalCheck(this.sim);
    if (passed !== undefined) this.progress.resume(passed);
    this.lapTime = 0;
    this.fromLine = false;
    this.whole = this.progress.index === 0;
    this.place(x, z, heading);
  }

  /** Practise one feature (resets return to it), or `null` for a run from the start line. */
  startAt(feature: FeatureId | null): void {
    if (feature === null) {
      this.damage.mend();
      if (!this.shared) this.world.restore();
    } else if (!this.shared) {
      // To practise one thing over and over, without the bale shoved into the lane last time.
      const { route } = this.map;
      this.world.clear((x, z) => {
        const { s, off } = route.locate(x, z);
        return off < route.halfWidth(s) + 0.6;
      });
    }
    this.fresh();
    this.progress.startAt(feature);
    this.lapTime = 0;
    this.fromLine = this.whole = feature === null;
    this.respawn();
  }

  /** Standing on the start line, about to go. */
  get onLine(): boolean {
    const { x, z } = this.progress.spot, { position: p, velocity: v } = this.sim.view;
    return this.fromLine && this.progress.index === 0 && Math.hypot(p.x - x, p.z - z) < 3 && Math.hypot(v.x, v.z) < 1;
  }

  /** The other riders that can be bumped into, as seen now. Empty in single player. */
  meet(others: readonly Other[]): void {
    this.others = others;
    this.bumps.set(others);
  }

  /** In a room everyone sees the same mess, so one player's start button does not clear it. */
  shared = false;

  /** All that is broken here, as everyone in the room has it. A new attempt, as a recording cannot take back a break. */
  adopt(packed: readonly number[]): void {
    const things = (list: readonly number[]) => list.reduce<string[]>((all, _, i) => (i % PACKED ? all : [...all, list.slice(i, i + PACKED).join()]), []).sort().join(' ');
    if (things(packed) === things(pack(this.world.list))) return;
    this.again(() => this.world.load(packed, LONG_AGO));
  }

  /** Another player broke something. */
  wrecked(b: Break): void {
    if (this.world.set(b, true)) this.recorder?.wreck(b);
  }

  /** Changes one of the sim's numbers, for every bike from the next tick. */
  setTuning(path: string, value: number): void {
    writeTuning(path, value);
    this.recorder?.change({ tuning: { [path]: value } });
  }

  /**
   * Takes new choices. Feel sliders other than weight change the bike under the
   * rider; anything else needs a new sim, which keeps position and speed.
   */
  configure(next: RideConfig): void {
    const old = this.config;
    const rebuild = next.bike !== old.bike || next.assist !== old.assist || next.feel.mass !== old.feel.mass ||
      JSON.stringify(next.parts) !== JSON.stringify(old.parts);
    const other = lapClass(next) !== lapClass(old) || JSON.stringify(next.parts) !== JSON.stringify(old.parts);
    if (next.bike !== old.bike) this.damage.mend();
    this.config = next;
    if (next.assist !== old.assist) {
      const fresh = this.lapTime === 0 || this.progress.index === 0;
      this.scorer.setPays(modePays(next.assist), fresh);
      this.helped = fresh ? next.assist : Math.max(this.helped, next.assist);
    }
    if (!rebuild) {
      applyFeel(this.spec, this.base, next.feel);
      this.recorder?.change({ config: next, spec: this.spec });
      return;
    }
    this.again(() => this.build());
    // A lap begun on something else is no lap to keep; hardly under way, it begins again.
    if (!other || this.lapTime === 0) return;
    const { x, z } = this.progress.spot, at = this.sim.view.position;
    if (this.fromLine && this.progress.index === 0 && Math.hypot(at.x - x, at.z - z) < 3) this.respawn();
    else this.fromLine = false;
  }

  /** Puts a new sim where the bike is, at the speed it has, after a change that needs one. */
  private again(change: () => void): void {
    const { position, velocity, orientation, crashed } = this.sim.view;
    const riding = !crashed && this.current.rearGrounded;
    this.recorder?.finalCheck(this.sim);
    this.recorder?.close('rebuild');
    change();
    if (!riding) return this.respawn();
    const forward = rotate(orientation, { x: 0, y: 0, z: 1 });
    this.place(position.x, position.z, Math.atan2(forward.x, forward.z), { x: velocity.x, y: 0, z: velocity.z }, position.y);
  }

  tick(raw: RiderInput): RideEvent[] {
    const input = quantise(this.config.autoGearbox ? this.auto(raw, this.sim.view, DT) : raw);
    this.input = input;
    const push = this.others.length ? this.bumps.step(this.sim.view, DT) : null;
    if (this.bumps.knocks !== this.metBefore) {
      this.metBefore = this.bumps.knocks;
      this.knocks++;
      this.knock = this.bumps.strength;
    }
    this.ridden += DT;
    const burnt = !this.sim.view.crashed && burns(this.map, this.sim.view.position, this.clock);
    const before = this.swings.hits;
    const swat = this.swings.step(this.map.swings, this.map.ground, this.sim.view, this.clock, this.config.assist, DT, this.others);
    const given = burnt ? BURN : swat ?? push;
    const step = this.rig.step(input, given ?? undefined);
    this.recorder?.tick(input, this.sim, given);
    this.previous = this.current;
    this.current = this.rig.snapshot(step.telemetry.pose);
    this.telemetry = step.telemetry;
    for (const b of scars(this.damage, this.world, this.sim.view)) {
      const s = this.world.partsOf(b.n)[0]!;
      this.smashes++;
      this.smash = blowOf(s.kind, b.hard / 4, b.stage === 2, s.x, s.z);
      this.onBreak?.(b);
    }
    this.damage.look(this.sim.view, DT);
    this.lapTime += DT;

    const out: RideEvent[] = [];
    if (this.swings.hits !== before) {
      this.knocks++;
      this.knock = this.swings.strength;
      out.push({ type: 'swat', by: this.swings.by });
    }
    const { view } = this.sim;
    for (const e of step.events)
      if (e.type === 'crash') {
        this.crashReason = this.sim.crashReason;
        this.recorder?.crashed(this.crashReason);
        out.push({ type: 'crash', reason: this.crashReason });
      }

    const riding = !view.crashed && view.rear.grounded;
    const lapDone = riding && this.progress.update(view.position.x, view.position.z, this.world.touched(view.position.x, view.position.z));
    const scored: SimStep = lapDone && this.whole
      ? { ...step, events: [...step.events, { type: 'finish', time: this.lapTime, parTime: this.map.parTime }] }
      : step;
    const { position: p, velocity: v } = view;
    const styled = this.style.step(step.telemetry, {
      x: p.x, z: p.z, vx: v.x, vz: v.z, body: this.sim.bodyRight, moving: Math.hypot(input.leanForward, input.leanSide),
    }, step.events);
    if (this.crossing.step(this.map.volcano, p, !view.front.grounded && !view.rear.grounded, view.crashed)) styled.tricks.push({ id: 'volcano', amount: 1, air: false });
    out.push(...this.scorer.step(scored, styled));
    if (lapDone) {
      out.push({ type: 'lap', time: this.lapTime, rep: this.scorer.banked, falls: this.scorer.crashes, full: this.fromLine, assist: this.helped });
      if (this.whole) this.style.lap();
      this.fresh();
      this.lapTime = 0;
      // On an open route the next lap begins with a reset to the line.
      this.fromLine = this.whole = this.map.route.closed;
    }

    this.downFor = view.crashed ? this.downFor + DT : 0;
    const { x, y, z } = view.position;
    const { region, ground } = this.map;
    const lost = y < ground.height(x, z) - 5 || x < region.x0 - BEYOND || x > region.x1 + BEYOND ||
      z < region.z0 - BEYOND || z > region.z1 + BEYOND;
    // Long enough to see how it went, less when nothing moves any more.
    const { wait } = TUNING.fall;
    const seen = this.downFor >= wait.most || (this.downFor >= wait.least && (view.fallen?.still ?? 0) >= wait.still);
    if (seen || lost) {
      this.respawn();
      out.push({ type: 'reset' });
    }
    return out;
  }

  /**
   * Runs the whole ticks that fit into `seconds`, reading input once for each.
   * Returns how far to blend from `previous` to `current`, 0 to 1.
   */
  advance(seconds: number, read: (dt: number) => RiderInput, listen: (e: RideEvent) => void): number {
    this.accumulator += Math.min(MAX_CATCH_UP, Math.max(0, seconds));
    while (this.accumulator >= DT - 1e-9) {
      this.accumulator -= DT;
      for (const e of this.tick(read(DT))) listen(e);
    }
    return clamp(this.accumulator / DT, 0, 1);
  }
}
