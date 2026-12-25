/** Runs a recorded attempt through the sim again, tick by tick. No DOM. */
import type { Push } from '../sim/bump.ts';
import type { BikeSpec, BikeView, Ground, RiderInput } from '../contracts/bike.ts';
import type { MapDef } from '../contracts/map.ts';
import type { SimStep } from '../contracts/sim.ts';
import { createBikeSim, DEFAULT_ASSIST, FEEL_SLIDERS, writeTuning } from '../sim/index.ts';
import { PACKED, unpack, World } from '../sim/breaks.ts';
import { createTestTrack } from '../sim/ground.ts';
import { OBSTACLES } from '../sim/obstacles.ts';
import { createPowertrain } from '../sim/powertrain/index.ts';
import { resolveSpec } from '../garage/resolve.ts';
import { CHECK, CHECK_FIELDS, decodeInputs, stateOf, type Attempt, type Change } from './record.ts';
import { Rig, simTuning, useTuning } from './rig.ts';
import { buildSpec } from './setup.ts';

/** When a thing broke that was so already at the start of an attempt: its pieces lie still. */
export const LONG_AGO = -1e6;

/** FNV-1a. */
export function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Tells versions of the terrain apart: heights and surfaces at many points. */
export function groundHash(ground: Ground): string {
  let text = '';
  for (let z = -20; z <= 400; z += 1.3)
    for (const x of [-3.1, 0, 2.2, 11, 22, 33, 44, 47.3]) text += `${ground.height(x, z).toFixed(4)}${ground.surface(x, z)[0]!}`;
  return hash(text);
}

const hashes = new WeakMap<MapDef, string>();
/** The same for a whole map: all round its route, and a coarse net over the rest. */
export function mapHash(map: MapDef): string {
  let found = hashes.get(map);
  if (found) return found;
  const { ground, route, region } = map;
  const solids = ground.solids?.all ?? [];
  if (map.id === 'test-track') found = groundHash(ground);
  else {
    let text = '';
    const add = (x: number, z: number) => (text += `${ground.height(x, z).toFixed(4)}${ground.surface(x, z)[0]!}`);
    for (let s = 0; s < route.length; s += 1.3) {
      const p = route.at(s);
      for (const side of [-0.8, -0.3, 0, 0.5, 1.3]) {
        const off = side * route.halfWidth(s);
        add(p.x + off * Math.cos(p.heading), p.z - off * Math.sin(p.heading));
      }
    }
    for (let x = region.x0; x <= region.x1; x += 7.3) for (let z = region.z0; z <= region.z1; z += 7.3) add(x, z);
    found = hash(text);
  }
  // Sizes and places to the centimetre; a map without any keeps the hash it had.
  if (solids.length > 0)
    found = hash(found + solids.map((s) => [s.kind, s.shape, ...[s.x, s.z, s.heading, s.radius, s.half, s.bottom, s.top, s.rise ?? 0]
      .map((v) => v.toFixed(2))].join()).join(';'));
  hashes.set(map, found);
  return found;
}

let build = '';
/**
 * Tells builds of the sim apart, the same in the page and in Node: the sim's
 * numbers and the track, and where a fixed ride over it with jumps, braking and
 * air control ends up. Call once before any slider is moved; it is kept.
 */
export function simBuild(ground: Ground = createTestTrack()): string {
  if (build) return build;
  const states: string[] = [];
  for (const bike of ['bike-gas-125', 'bike-electric-mx']) {
    const spec = resolveSpec(bike, []);
    const sim = createBikeSim({ spec, ground, powertrain: createPowertrain(spec.powertrain), assist: DEFAULT_ASSIST });
    sim.reset({ x: 0, y: ground.height(0, 138), z: 138 }, 0);
    sim.launch({ x: 0, y: 0, z: 14 });
    for (let i = 0; i < 720; i++) {
      sim.step({
        throttle: i < 200 || i > 500 ? 0.6 : 0, frontBrake: i > 600 ? 0.8 : 0, rearBrake: i > 300 && i < 400 ? 1 : 0,
        clutch: 0, steer: i > 480 ? 0.4 : 0, leanForward: i > 100 && i < 250 ? -1 : 0.2, leanSide: i > 350 && i < 450 ? 0.5 : 0,
        shiftUp: i === 120, shiftDown: false, pose: 'seated',
      });
      if (i % 120 === 119) states.push(stateOf(sim, i).map((v) => v.toPrecision(10)).join());
    }
  }
  build = hash([JSON.stringify(simTuning()), JSON.stringify(OBSTACLES), groundHash(ground), ...states].join(';'));
  return build;
}

/** Copies values into `target` without replacing its objects, which the sim holds on to. */
export function assignSpec(target: object, from: object): void {
  const to = target as Record<string, unknown>;
  for (const [key, value] of Object.entries(from)) {
    const old = to[key];
    if (value && typeof value === 'object' && !Array.isArray(value) && old && typeof old === 'object')
      assignSpec(old, value as object);
    else to[key] = value;
  }
}

export interface Mismatch {
  /** Tick of the first checkpoint that differs. */
  tick: number;
  field: string;
  recorded: number;
  replayed: number;
}

export interface Tick {
  /** 1 for the first. */
  tick: number;
  input: RiderInput;
  step: SimStep;
  rig: Rig;
  view: BikeView;
}

export interface Check {
  /** False if the recording is from another build: then nothing is compared. */
  sameBuild: boolean;
  checked: number;
  mismatch: Mismatch | null;
  worstPosition: number;
}

/** A bike other than the recorded one, at the start and after each change. */
export interface Override { start: BikeSpec; after(change: Change): BikeSpec | undefined }

/**
 * Re-simulates an attempt, giving each tick to `visit`. On the build it was
 * recorded with, the recorded tuning is restored and the state is compared with
 * the checkpoints. On another build, or with `bike` overriding the recorded one,
 * it shows what the same controls and slider changes do now. The sim's tuning
 * is left as it was found.
 */
export function rerun(
  attempt: Attempt, ground: Ground, visit: (t: Tick) => void, recordedBuild: string, bike?: Override,
): Check {
  const fresh = <T>(v: T) => JSON.parse(JSON.stringify(v)) as T;
  const sameBuild = recordedBuild === simBuild();
  const exact = sameBuild && !bike;
  const restore = useTuning(exact ? attempt.tuning : simTuning());
  try {
    if (!exact) for (const [path, value] of Object.entries(attempt.sliders ?? {})) tryTuning(path, value, sameBuild);
    const own = fresh(bike?.start ?? (sameBuild ? attempt.spec : buildSpec(attempt.config).spec));
    // A recording from before things broke is ridden in a world where nothing does.
    const world = new World(ground, attempt.broken !== undefined);
    world.load(attempt.broken, LONG_AGO);
    const rig = new Rig(own, world.ground, attempt.assist, attempt.start, attempt.launch, world);
    const result: Check = { sameBuild, checked: 0, mismatch: null, worstPosition: 0 };
    const points = exact ? attempt.checkpoints : [];
    let next = 0;
    let change = 0;
    let tick = 0;
    let knock = 0;
    let wreck = 0;
    const wrecks = attempt.wrecks ?? [];
    for (const input of decodeInputs(attempt.inputs)) {
      for (; change < attempt.changes.length && attempt.changes[change]!.tick <= tick; change++) {
        const made = attempt.changes[change]!;
        const s = bike ? bike.after(made) : sameBuild ? made.spec : made.config && buildSpec(made.config).spec;
        if (s) assignSpec(own, fresh(s));
        for (const [path, value] of Object.entries(made.tuning ?? {})) tryTuning(path, value, sameBuild);
      }
      // What other riders did to this bike is part of what it was given.
      const bumps = attempt.bumps;
      const push = bumps?.[knock] === tick ? (bumps.slice(knock + 1, knock + 8) as unknown as Push) : undefined;
      if (push) knock += 8;
      for (; wreck < wrecks.length && wrecks[wreck]! <= tick; wreck += PACKED + 1) world.set(unpack(wrecks, wreck + 1, tick), true);
      const step = rig.step(input, push);
      tick++;
      if (next < points.length && points[next] === tick) {
        const now = stateOf(rig.sim, tick);
        result.checked++;
        result.worstPosition = Math.max(result.worstPosition,
          Math.hypot(now[1]! - points[next + 1]!, now[2]! - points[next + 2]!, now[3]! - points[next + 3]!));
        for (let i = 1; i < CHECK && !result.mismatch; i++)
          if (now[i] !== points[next + i]! && !(now[i] === 0 && points[next + i] === 0))
            result.mismatch = { tick, field: CHECK_FIELDS[i]!, recorded: points[next + i]!, replayed: now[i]! };
        next += CHECK;
      }
      visit({ tick, input, step, rig, view: rig.sim.view });
    }
    return result;
  } finally {
    restore();
  }
}

/** A slider this build no longer has, or whose numbers mean something else by now, is simply not applied. */
function tryTuning(path: string, value: number, sameBuild: boolean): void {
  const slider = FEEL_SLIDERS.find((s) => s.path === path);
  if (!sameBuild && slider && (value < slider.min || value > slider.max)) return;
  try {
    writeTuning(path, value);
  } catch {
    // Gone from the sim.
  }
}
