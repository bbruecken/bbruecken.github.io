/**
 * Bikes bumping into each other. Every computer simulates only its own bike, so
 * each works out the knocks on its own bike from where the others are seen, and
 * the others do the same for themselves. What comes out is a `Push`: whole
 * numbers, given to the sim with the controls and kept in the recording, so a
 * replay is exact without knowing anything about the others.
 *
 * Seen positions are late and jump about, which a plain spring would turn into
 * energy from nowhere. So a push stops once the two part at `out`, and all that
 * one meeting can give is what the two bikes' speeds and weights account for,
 * plus a slow allowance for leaning on each other.
 */
import type { BikeView, Quat, Vec3 } from '../contracts/bike.ts';
import { add, addScaled, clamp, cross, dot, length, rotate, scale, sub, unit, unrotate, vec } from './math.ts';

/** Change of velocity (world, m/s) and of spin (bike axes, rad/s), in units of `UNIT`; then 0, 1 (to blame), 2 (down), 3 (on fire, from `ride/lava.ts`) or 4 (swatted, from `ride/swings.ts`). */
export type Push = readonly [number, number, number, number, number, number, number];
export const UNIT = 1e-4;

export const BUMP = {
  /** Springiness and damping of a touch, 1/s and as a share of critical. */
  stiffness: 26, damping: 0.8,
  /** Fastest a push drives the two apart, m/s. */
  out: 1.2,
  /** Bounce counted in what one meeting may give. */
  bounce: 0.25,
  /** For leaning on each other: given back, m/s each second, and the most saved up, m/s. */
  refill: 6, saved: 1.2,
  /** Most change of speed of one bike, m/s², and of spin in one tick, rad/s. */
  most: 90, mostSpin: 0.12,
  /** Nothing pushes a bike upwards faster than this, m/s. */
  lift: 2.5,
  /** Rubbing past each other, and speed lost leaning on each other, as shares of the push. */
  rub: 0.25, drag: 0.15,
  /** Closing speed, weighted, that puts a rider down: Pro, Weekend rider, Training wheels, m/s. */
  down: [4.5, 6.5, 9.5],
  /** How long a touch takes to come to full strength after two bikes that overlapped have parted, s. */
  fadeIn: 0.5,
  /** A fallen bike is only nudged: how hard, and the most it gives, m/s² and m/s. */
  fallen: { stiffness: 12, most: 15, saved: 0.8, refill: 3 },
} as const;

interface Ball { x: number; y: number; z: number; r: number; rider?: boolean }
/** A bike and its rider, from where they balance, in bike axes. */
const BIKE: readonly Ball[] = [
  { x: 0, y: -0.25, z: 0.62, r: 0.3 },
  { x: 0, y: -0.1, z: 0, r: 0.3 },
  { x: 0, y: -0.25, z: -0.6, r: 0.3 },
  { x: 0, y: 0.42, z: -0.05, r: 0.26, rider: true },
];
const DOWNED: readonly Ball[] = [{ x: 0, y: -0.2, z: 0, r: 0.45 }];
/** The one who came off it, m. */
const BODY = 0.34;
/** Further apart than this nothing can touch, m. */
const REACH = 2.8;

/** Another rider as seen at one moment. */
export interface Other {
  id: number;
  position: Vec3;
  velocity: Vec3;
  orientation: Quat;
  /** The rider's movement on the bike, bike axes. */
  rider: Vec3;
  crashed: boolean;
  /** Where the rider lies who has come off. */
  lying?: Vec3;
  /** Changes when they are put somewhere else. */
  respawns: number;
  /** Bike and rider, kg. */
  mass: number;
}

interface Meeting {
  other: Other;
  /** Seconds since `other` was set. */
  age: number;
  /** False until they have been seen apart: two that start inside each other pass through. */
  armed: boolean;
  fade: number;
  touching: boolean;
  /** What this meeting may still give this bike, m/s. */
  budget: number;
}

export interface Bumps {
  /** The others as seen now, once a frame or whenever they are known. */
  set(others: readonly Other[]): void;
  /** Forget everything: this bike has been put somewhere else. */
  reset(): void;
  /** The push for this tick, or null when nobody is touching. */
  step(view: BikeView, dt: number): Push | null;
  /** Meetings so far, and how hard the last one was, 0 to 1: for sound and vibration. */
  readonly knocks: number;
  readonly strength: number;
}

export interface BumpOptions {
  /** This rider's number, and weight of bike and rider, kg. */
  id: () => number;
  mass: number;
  /** As the sim's: 0 = Sim, 1 = Assisted. */
  assist: number;
}

export function createBumps(options: BumpOptions): Bumps {
  const meetings = new Map<number, Meeting>();
  const { mass, assist } = options;
  const [pro, usual, training] = BUMP.down;
  const down = assist < 0.5 ? pro + (usual - pro) * clamp(assist * 4 - 1, 0, 1) : usual + (training - usual) * clamp(assist * 2 - 1, 0, 1);
  /** How much a knock turns the bike. */
  const turned = 0.6 + 0.4 * clamp((1 - assist) / 0.75, 0, 1);
  // Roughly a bike with its rider, about each of the bike's axes.
  const inertia = vec(mass * 0.22, mass * 0.2, mass * 0.12);
  let knocks = 0;
  let strength = 0;

  const balls = (position: Vec3, q: Quat, rider: Vec3, set: readonly Ball[]) => set.map((b) => ({
    at: add(position, rotate(q, b.rider ? vec(b.x + rider.x, b.y + rider.y, b.z + rider.z) : vec(b.x, b.y, b.z))), r: b.r,
  }));

  return {
    get knocks() { return knocks; },
    get strength() { return strength; },
    reset(): void {
      meetings.clear();
    },
    set(others): void {
      for (const id of meetings.keys()) if (!others.some((o) => o.id === id)) meetings.delete(id);
      for (const other of others) {
        const m = meetings.get(other.id);
        // Put somewhere else, or seen to jump: as if new.
        const jumped = m && (m.other.respawns !== other.respawns ||
          length(sub(other.position, addScaled(m.other.position, m.other.velocity, m.age))) > 3);
        if (!m || jumped) meetings.set(other.id, { other, age: 0, armed: false, fade: 0, touching: false, budget: 0 });
        else {
          m.other = other;
          m.age = 0;
        }
      }
    },
    step(view, dt): Push | null {
      if (view.crashed || meetings.size === 0) return null;
      let dv = vec(0, 0, 0);
      let dw = vec(0, 0, 0);
      let blame = 0;
      let mine: { at: Vec3; r: number }[] | null = null;
      for (const m of meetings.values()) {
        const o = m.other;
        m.age += dt;
        const there = addScaled(o.position, o.velocity, m.age);
        const gap = sub(view.position, there), lying = o.crashed && o.lying;
        if (dot(gap, gap) > REACH * REACH && !(lying && length(sub(view.position, lying)) < REACH)) {
          m.armed = true;
          m.touching = false;
          m.fade = 1;
          continue;
        }
        mine ??= balls(view.position, view.orientation, view.rider, BIKE);
        const theirs = balls(there, o.orientation, o.rider, o.crashed ? DOWNED : BIKE);
        if (lying) theirs.push({ at: lying, r: BODY });
        let depth = -Infinity;
        let apart = vec(0, 0, 0);
        let at = view.position;
        let r = 0;
        for (const a of mine)
          for (const b of theirs) {
            const d = sub(a.at, b.at);
            const deep = a.r + b.r - length(d);
            if (deep > depth) [depth, apart, at, r] = [deep, d, a.at, a.r];
          }
        if (!m.armed) {
          if (depth < -0.15) m.armed = true;
          continue;
        }
        m.fade = Math.min(1, m.fade + dt / BUMP.fadeIn);
        if (depth <= 0) {
          m.touching = false;
          continue;
        }

        // The way out: mostly along the ground, so nobody is flung into the air.
        // Right on top of one another, the two are sent to opposite sides.
        const side = scale(rotate(view.orientation, vec(1, 0, 0)), options.id() < o.id ? 1 : -1);
        const raw = unit(apart, side);
        const up = clamp(raw.y, -0.35, 0.5);
        const level = Math.hypot(raw.x, raw.z);
        const flat = level > 0.15 ? vec(raw.x / level, 0, raw.z / level) : unit(vec(side.x, 0, side.z), vec(1, 0, 0));
        const n = add(scale(flat, Math.sqrt(1 - up * up)), vec(0, up, 0));

        const relative = sub(view.velocity, o.velocity);
        const parting = dot(relative, n);
        const closing = Math.max(0, -parting);
        const share = o.mass / (mass + o.mass);
        if (!m.touching) {
          m.touching = true;
          m.budget = share * closing * (1 + BUMP.bounce) + 0.4;
          knocks++;
          strength = clamp(closing / 8, 0.1, 1);
          if (!o.crashed && m.fade >= 1) {
            // Where the other one is, from this bike: its side and its back are where it is easily upset.
            const from = unrotate(view.orientation, scale(n, -1));
            const way = Math.abs(from.x) > 0.7 ? 1 : from.z < -0.7 ? 0.9 : from.y > 0.6 || from.y < -0.6 ? 0.8 : 0.65;
            const hard = closing * way * Math.sqrt(clamp(o.mass / mass, 0.6, 1.6));
            if (hard >= down) blame = 2;
            else if (hard >= down / 2) blame = Math.max(blame, 1);
          }
        }
        const F = BUMP.fallen;
        const soft = o.crashed;
        m.budget = Math.min(Math.max(m.budget, soft ? F.saved : BUMP.saved), m.budget + (soft ? F.refill : BUMP.refill) * dt);
        const w = soft ? F.stiffness : BUMP.stiffness;
        const spring = share * (w * w * depth + 2 * BUMP.damping * w * closing) * m.fade;
        const push = clamp(Math.min(spring, soft ? F.most : BUMP.most) * dt, 0, Math.max(0, Math.min(BUMP.out - parting, m.budget)));
        if (push <= 0) continue;
        m.budget -= push;

        let change = scale(n, push);
        const past = addScaled(relative, n, -parting);
        const fast = length(past);
        if (fast > 0.1) change = addScaled(change, past, -Math.min(BUMP.rub * push, share * fast) / fast);
        const speed = length(view.velocity);
        if (speed > 1) change = addScaled(change, view.velocity, (-BUMP.drag * push) / speed);
        dv = add(dv, change);
        // Off the middle, so it turns the bike as well.
        const arm = sub(addScaled(at, n, -r), view.position);
        const turn = unrotate(view.orientation, scale(cross(arm, scale(n, push)), mass * turned * (soft ? 0.3 : 1)));
        dw = add(dw, vec((0.25 * turn.x) / inertia.x, (0.6 * turn.y) / inertia.y, (0.5 * turn.z) / inertia.z));
      }

      const most = BUMP.most * 1.5 * dt;
      const size = length(dv);
      if (size > most) dv = scale(dv, most / size);
      if (dv.y > 0) dv = vec(dv.x, Math.min(dv.y, Math.max(0, BUMP.lift - view.velocity.y)), dv.z);
      const spin = length(dw);
      if (spin > BUMP.mostSpin) dw = scale(dw, BUMP.mostSpin / spin);
      const whole = (v: number) => (Number.isFinite(v) ? Math.round(v / UNIT) || 0 : 0);
      const out: Push = [whole(dv.x), whole(dv.y), whole(dv.z), whole(dw.x), whole(dw.y), whole(dw.z), blame];
      return out.some((v) => v !== 0) ? out : null;
    },
  };
}
