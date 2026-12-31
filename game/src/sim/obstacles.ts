/**
 * Trees, fences, bales: what the bike and the rider do on meeting something that
 * stands on the ground. Called once a tick, next to the collisions with the ground.
 *
 * Bike and rider are a few balls each, followed along their path through the tick,
 * so nothing is passed through at any speed. A touch only ever takes away the speed
 * towards the thing and rubs along it; nothing bounces, so it cannot add energy.
 * Soft things push with limited force: what is fast enough goes through or over.
 *
 * Some have a top to ride on. To a wheel above it that top is ground like any other
 * (`under`); to a wheel below it the same thing is a wall.
 */
import type { Ground, Litter, Quat, RiderInput, Solid, SolidKind, Solids, Vec3 } from '../contracts/bike.ts';
import { TICK_HZ } from '../contracts/sim.ts';
import { BREAKING, BREAKS } from './breaks.ts';
import { add, addScaled, clamp, cross, dot, length, rotate, scale, sub, unrotate, vec } from './math.ts';
import type { RiderBody } from './rider.ts';

const DT = 1 / TICK_HZ;
const ZERO = vec(0, 0, 0);

interface Material {
  name: string;
  friction: number;
  /** Most force it holds against: at a touch, and more for every metre pressed in. N, N/m. */
  hold: number;
  harder: number;
  /** Speed into it, m/s, that ends the ride: with a wheel or the frame, the bars, the rider. */
  wheel: number;
  bars: number;
  rider: number;
}
const hard = (name: string, friction: number): Material =>
  ({ name, friction, hold: Infinity, harder: 0, wheel: 6.5, bars: 5, rider: 3.5 });

const light = (name: string, hold: number): Material => ({ name, friction: 0.2, hold, harder: 0, wheel: 99, bars: 99, rider: 99 });

export const OBSTACLES = {
  /** What gives way, and how. */
  breaks: BREAKS,
  breaking: BREAKING,
  materials: {
    tree: hard('a tree', 0.4),
    rock: { ...hard('a rock', 0.45), wheel: 8 },
    pole: hard('a light pole', 0.25),
    stand: hard('a stand', 0.25),
    tent: hard('a tent', 0.25),
    // Padded legs.
    gate: { ...hard('a gate', 0.3), wheel: 7.5, bars: 6, rider: 4.5 },
    // Rails and barriers bend a little and are smooth along their length.
    fence: { ...hard('a fence', 0.14), wheel: 8, bars: 7, rider: 5 },
    // Thin legs and a light board: they give before a rider does.
    sign: { name: 'a sign', friction: 0.2, hold: 2200, harder: 0, wheel: 16, bars: 13, rider: 9 },
    bale: { name: 'a hay bale', friction: 0.35, hold: 1800, harder: 7000, wheel: 17, bars: 16, rider: 13 },
    building: hard('a building', 0.3),
    wall: { ...hard('a wall', 0.3), wheel: 7.5 },
    car: { ...hard('a car', 0.2), wheel: 8, bars: 7, rider: 5 },
    container: hard('a container', 0.2),
    barrier: { ...hard('a barrier', 0.2), wheel: 8, bars: 7, rider: 5 },
    bench: hard('a bench', 0.3),
    planter: hard('a planter', 0.3),
    skip: hard('a skip', 0.2),
    plank: hard('a plank', 0.3),
    rail: { ...hard('a rail', 0.12), wheel: 8, bars: 7, rider: 5 },
    tyres: { name: 'a tire stack', friction: 0.45, hold: 2600, harder: 12_000, wheel: 15, bars: 14, rider: 11 },
    // Light things: these hold only what does not break them.
    cone: light('a cone', 40),
    post: light('a marker post', 500),
    flag: light('a flag', 150),
    banner: light('a banner', 600),
    cactus: { ...hard('a cactus', 0.4), wheel: 8 },
    bush: light('a bush', 160),
    branch: light('a branch', 130),
    crate: light('a crate', 500),
    pallet: light('a pallet', 700),
    bin: light('a bin', 180),
    carton: light('a box', 30),
    barrel: light('a barrel', 300),
    pot: light('a plant pot', 500),
    machine: { ...hard('a farm machine', 0.25), wheel: 7.5 },
    roundbale: { ...hard('a round bale', 0.4), wheel: 9, bars: 8, rider: 7 },
    // The wall round it is what is hit.
    glass: light('a shop window', 0),
  } satisfies Record<SolidKind, Material> as Record<SolidKind, Material>,
  /** A wheel turns with what it rubs on, so it grips that much less. */
  wheelFriction: 0.25,
  /** Share of the overlap put right each tick, for hard things and for soft. */
  putRight: 0.2,
  putRightSoft: 0.02,
  /** Never faster than this, m a tick. */
  putRightMost: 0.006,
  /** A wheel this far above a top, from its middle, rides on it: it climbs what is lower than its radius less this. */
  climbs: 0.12,
  /** Rounding of the edge of a top, m. */
  edge: 0.03,
  /** 1/s, slows tumbling while something is touched. */
  tumbleDamping: 2.5,
  /**
   * Getting away again. Nose against something, and slower than `speed`, the rider
   * walks the bike back with the body held back and turns it with the bars. Hung up
   * on an edge, gas or the body forward shoves it over.
   */
  walk: { speed: 1.4, back: 0.8, push: 2.5, turn: 1.1, twist: 6, time: 2.5 },
  /** Tipping over an edge nose or tail first, slower than `speed`: from this sine of its angle it is let down by hand. rad/s, rad/s². */
  setDown: { speed: 2.2, from: 0.45, rate: 1.5, twist: 14 },
  /** What a crash takes, as a share of the speeds above: in Pro, from the default assist, and with all of it. */
  modes: [0.85, 1, 1.4],
  /** A fall this soon, s, after meeting something at this speed, m/s, is named after it. */
  blame: { time: 1, speed: 2.5 },
};

/** No part of bike or rider is further than this from the middle of the bike, m. */
const AROUND = 1.7;

export type HitReason =
  | 'hit a tree' | 'hit a rock' | 'hit a light pole' | 'hit a stand' | 'hit a tent' | 'hit a gate' | 'hit a fence'
  | 'hit a sign' | 'hit a hay bale' | 'hit a tire stack' | 'hit a building' | 'hit a wall' | 'hit a car'
  | 'hit a cone' | 'hit a marker post' | 'hit a flag' | 'hit a banner' | 'hit a cactus' | 'hit a bush' | 'hit a branch'
  | 'hit a crate' | 'hit a pallet' | 'hit a bin' | 'hit a box' | 'hit a barrel' | 'hit a plant pot'
  | 'hit a container' | 'hit a barrier' | 'hit a bench' | 'hit a planter' | 'hit a skip' | 'hit a plank' | 'hit a rail'
  | 'hit a farm machine' | 'hit a round bale';

interface Ball {
  /** Moves with the suspension: which wheel. */
  end?: 'front' | 'rear';
  part: 'wheel' | 'frame' | 'bars' | 'rider';
  /** From the bike's centre of mass, or the rider's, in bike axes. */
  at: Vec3;
  radius: number;
  /** Turns with the bars. */
  steers: boolean;
}

interface WheelPlace { at: Vec3; radius: number; axis: Vec3; sag: number }

export interface ObstacleSetup {
  mass: number;
  riderMass: number;
  inertia: Vec3;
  /** Times the speeds that end the ride. */
  forgiving: number;
  /** Of `BREAKING`, for this assist. */
  strength: number;
  loss: number;
  upset: number;
  /** Wheel centres at rest and their radii, from the bike's own centre of mass. */
  front: WheelPlace;
  rear: WheelPlace;
  /** Points on the bike given by height above the ground at rest, and from its middle; the rider's from the rider. */
  bikePoint(x: number, height: number, z: number): Vec3;
  riderPoint(x: number, height: number, z: number): Vec3;
}

/** Read and written by `step`. */
export interface Moving { position: Vec3; velocity: Vec3; /** In bike axes. */ spin: Vec3; /** Suspension compression, m. */ front: number; rear: number }

interface Touch {
  ball: Ball;
  solid: Solid;
  arm: Vec3;
  normal: Vec3;
  /** Speed at which it may still go towards the thing this tick, m/s. */
  room: number;
  depth: number;
  push: number;
}

/** Last answer of `distanceTo`: a direction out of the solid. */
const out = { x: 0, y: 0, z: 0 };
/** That direction, to keep. */
export const outwards = (): Vec3 => vec(out.x, out.y, out.z);
/** Height of the top of a box over a point, wherever that is along it. */
export function topOver(s: Solid, x: number, z: number): number {
  if (!s.rise) return s.top;
  const w = (x - s.x) * Math.sin(s.heading) + (z - s.z) * Math.cos(s.heading);
  return s.top + s.rise * clamp(w / (2 * s.half), -0.5, 0.5);
}

/** From a point to the outside of a solid, negative inside. */
export function distanceTo(s: Solid, x: number, y: number, z: number): number {
  const rx = x - s.x;
  const rz = z - s.z;
  if (s.shape === 'ball') {
    const ry = y - (s.top - s.radius);
    const d = Math.sqrt(rx * rx + ry * ry + rz * rz);
    const by = d > 1e-9 ? 1 / d : 0;
    out.x = rx * by;
    out.y = d > 1e-9 ? ry * by : 1;
    out.z = rz * by;
    return d - s.radius;
  }
  // How far outside the sides, and which way that is.
  let side: number;
  let nx: number;
  let nz: number;
  if (s.shape === 'round') {
    const d = Math.sqrt(rx * rx + rz * rz);
    side = d - s.radius;
    nx = d > 1e-9 ? rx / d : 1;
    nz = d > 1e-9 ? rz / d : 0;
  } else {
    const sin = Math.sin(s.heading);
    const cos = Math.cos(s.heading);
    const u = rx * cos - rz * sin;
    const w = rx * sin + rz * cos;
    const a = Math.abs(u) - s.radius;
    const b = Math.abs(w) - s.half;
    let lu: number;
    let lw: number;
    if (a > 0 && b > 0) {
      side = Math.sqrt(a * a + b * b);
      lu = (a / side) * (u < 0 ? -1 : 1);
      lw = (b / side) * (w < 0 ? -1 : 1);
    } else if (a > b) {
      side = a;
      lu = u < 0 ? -1 : 1;
      lw = 0;
    } else {
      side = b;
      lu = 0;
      lw = w < 0 ? -1 : 1;
    }
    nx = lu * cos + lw * sin;
    nz = lw * cos - lu * sin;
  }
  const slope = s.rise ? s.rise / (2 * s.half) : 0;
  const level = slope ? 1 / Math.sqrt(1 + slope * slope) : 1;
  const over = (y - topOver(s, x, z)) * level;
  const under = s.bottom - y;
  const tall = Math.max(over, under);
  const ny = over > under ? 1 : -1;
  if (side > 0 && tall > 0) {
    const d = Math.sqrt(side * side + tall * tall);
    out.x = (nx * side) / d;
    out.y = (ny * tall) / d;
    out.z = (nz * side) / d;
    return d;
  }
  if (side > tall) {
    out.x = nx;
    out.y = 0;
    out.z = nz;
    return side;
  }
  out.x = 0;
  out.y = ny;
  out.z = 0;
  if (slope && ny > 0) {
    out.x = -slope * level * Math.sin(s.heading);
    out.y = level;
    out.z = -slope * level * Math.cos(s.heading);
  }
  return tall;
}

/**
 * The ground as seen from height `y`: with the tops below it that wheels ride on.
 * One object that is reused, so ask it at once and do not keep it.
 */
export function createDecks(ground: Ground, solids: Solids): (y: number) => Ground {
  if (!solids.all.some((s) => s.deck)) return () => ground;
  const R = OBSTACLES.edge;
  let from = 0;
  const top = { on: null as Solid | null, height: 0, normal: vec(0, 1, 0) };
  function find(x: number, z: number): typeof top {
    top.on = null;
    top.height = ground.height(x, z);
    for (const s of solids.near(x, z)) {
      if (!s.deck) continue;
      const sin = Math.sin(s.heading);
      const cos = Math.cos(s.heading);
      const u = (x - s.x) * cos - (z - s.z) * sin;
      const w = (x - s.x) * sin + (z - s.z) * cos;
      const a = s.radius - Math.abs(u);
      const b = s.half - Math.abs(w);
      if (a <= 0 || b <= 0) continue;
      const slope = (s.rise ?? 0) / (2 * s.half);
      let h = s.top + slope * w;
      if (h > from) continue;
      const inside = Math.min(a, b);
      // A quarter round at the edge, no steeper than wheels can feel.
      const e = inside < R ? 1 - inside / R : 0;
      h -= 0.4 * R * e * e;
      if (h <= top.height) continue;
      const tilt = 0.8 * e;
      const lu = a < b ? tilt * (u < 0 ? -1 : 1) : 0;
      const lw = (a < b ? 0 : tilt * (w < 0 ? -1 : 1)) - slope;
      const size = 1 / Math.sqrt(1 + lu * lu + lw * lw);
      top.on = s;
      top.height = h;
      top.normal = vec((lu * cos + lw * sin) * size, size, (lw * cos - lu * sin) * size);
    }
    return top;
  }
  const seen: Ground = {
    height: (x, z) => find(x, z).height,
    normal: (x, z) => (find(x, z).on ? top.normal : ground.normal(x, z)),
    surface: (x, z) => (find(x, z).on ? 'concrete' : ground.surface(x, z)),
  };
  return (y) => {
    from = y - OBSTACLES.climbs;
    return seen;
  };
}

export function createObstacles(solids: Solids, setup: ObstacleSetup) {
  const { mass, riderMass, inertia, forgiving } = setup;
  const { breakage } = solids;
  const balls: Ball[] = [];
  const TUBE = 0.06;
  for (const end of ['front', 'rear'] as const) {
    const wheel = setup[end];
    const steers = end === 'front';
    const r = wheel.radius - TUBE;
    // Hub, and round the rim but for the bottom, which the ground takes care of.
    balls.push({ part: 'wheel', end, at: wheel.at, radius: 0.1, steers });
    for (const angle of [-45, -30, -15, 0, 45, 90, 180, 195, 210, 225]) {
      const a = (angle * Math.PI) / 180;
      balls.push({
        part: 'wheel', end, radius: TUBE, steers,
        at: add(wheel.at, vec(0, r * Math.sin(a), r * Math.cos(a))),
      });
    }
  }
  const onBike = (part: Ball['part'], x: number, y: number, z: number, radius: number, steers = false) =>
    balls.push({ part, at: setup.bikePoint(x, y, z), radius, steers });
  for (const x of [-1, 1]) {
    onBike('bars', 0.4 * x, 1.14, 0.36, 0.05, true);
    onBike('bars', 0.2 * x, 1.12, 0.4, 0.06, true);
    onBike('frame', 0.24 * x, 0.42, -0.12, 0.05);
    onBike('frame', 0.16 * x, 0.8, 0.28, 0.1);
  }
  onBike('frame', 0, 0.45, 0.12, 0.12);
  onBike('frame', 0, 0.98, -0.8, 0.09);
  onBike('frame', 0, 0.98, 0.5, 0.09, true);
  const onRider = (x: number, y: number, z: number, radius: number) =>
    balls.push({ part: 'rider', at: setup.riderPoint(x, y, z), radius, steers: false });
  onRider(0, 1.72, 0.1, 0.14);
  onRider(0.2, 1.42, 0, 0.11);
  onRider(-0.2, 1.42, 0, 0.11);
  onRider(0, 1.2, -0.25, 0.15);

  /** Seconds left in which the rider may still walk away from what was touched, and which way that is. */
  let walking = 0;
  /** What was last run into, and for how long that explains a fall. */
  let met: HitReason | null = null;
  let explains = 0;
  /** Litter under a wheel is felt once, until the wheel has left it. */
  const over: { front: Litter | null; rear: Litter | null } = { front: null, rear: null };
  /** What something soft still takes from the bike or the rider: a push a tick, N·s, for so many ticks. `arm` in bike axes. */
  let shoves: { isRider: boolean; arm: Vec3; normal: Vec3; push: number; ticks: number }[] = [];

  /** Soft and heavy things slow a bike over a moment, not at a blow; never more than they were met with. */
  function shoved(body: Moving, rider: RiderBody, q: Quat): void {
    for (const s of shoves) {
      s.ticks--;
      if (s.isRider) {
        const into = -dot(rider.velocity, s.normal);
        if (into > 0) rider.velocity = addScaled(rider.velocity, s.normal, Math.min(into, s.push / riderMass));
        continue;
      }
      const arm = rotate(q, s.arm);
      const into = -dot(add(body.velocity, cross(rotate(q, body.spin), arm)), s.normal);
      if (into <= 0) continue;
      const turn = unrotate(q, cross(arm, s.normal));
      const by = vec(turn.x / inertia.x, turn.y / inertia.y, turn.z / inertia.z);
      const push = Math.min(s.push, into / (1 / mass + dot(turn, by)));
      body.velocity = addScaled(body.velocity, s.normal, push / mass);
      body.spin = add(body.spin, scale(by, push));
    }
    shoves = shoves.filter((s) => s.ticks > 0);
  }

  /** A wheel rolling over a piece on the ground: a light jolt, paid for with speed. */
  function rolls(body: Moving, rider: RiderBody, q: Quat): boolean {
    const lying = breakage!.litter(body.position.x, body.position.z);
    let changed = false;
    for (const end of ['front', 'rear'] as const) {
      const w = setup[end];
      const arm = rotate(q, addScaled(w.at, w.axis, body[end] - w.sag));
      const at = add(body.position, arm);
      const piece = lying.find((l) => Math.hypot(at.x - l.x, at.z - l.z) < l.radius && at.y - w.radius < l.y + l.height + 0.05 && at.y > l.y) ?? null;
      const had = over[end];
      over[end] = piece;
      if (piece?.soft) {
        const v = body.velocity, level = Math.hypot(v.x, v.z);
        const slower = 1 - Math.min(1, (BREAKING.straw * DT) / Math.max(level, 0.3)) * Math.min(1, level / 2);
        body.velocity = vec(v.x * slower, v.y, v.z * slower);
        rider.velocity = vec(rider.velocity.x * slower, rider.velocity.y, rider.velocity.z * slower);
        changed = true;
        continue;
      }
      if (!piece || had === piece) continue;
      const O = BREAKING.over;
      const speed = Math.hypot(body.velocity.x, body.velocity.z);
      if (speed < O.from) continue;
      const up = Math.min(O.most, O.kick * speed) * Math.min(1, piece.height / 0.1) * (0.4 + 0.6 * setup.upset / BREAKING.upset[1]!);
      const energy = () => {
        const v = body.velocity, u = rider.velocity, s = body.spin;
        return mass * dot(v, v) + riderMass * dot(u, u) + inertia.x * s.x * s.x + inertia.y * s.y * s.y + inertia.z * s.z * s.z;
      };
      const before = energy();
      const lift = vec(0, 1, 0);
      const turn = unrotate(q, cross(arm, lift));
      const push = up / (1 / mass + turn.x * turn.x / inertia.x + turn.y * turn.y / inertia.y + turn.z * turn.z / inertia.z);
      body.velocity = addScaled(body.velocity, lift, push / mass);
      body.spin = add(body.spin, scale(vec(turn.x / inertia.x, turn.y / inertia.y, turn.z / inertia.z), push));
      const more = energy() - before;
      if (more > 0) {
        // d/dk of (mass + riderMass) (k v)², near enough, and a little over.
        const drag = Math.min(0.2, (0.6 * more) / ((mass + riderMass) * speed * speed));
        const slower = (v: Vec3) => vec(v.x * (1 - drag), v.y, v.z * (1 - drag));
        body.velocity = slower(body.velocity);
        rider.velocity = slower(rider.velocity);
      }
      changed = true;
    }
    return changed;
  }

  return {
    reset(): void {
      walking = 0;
      met = null;
      explains = 0;
      over.front = over.rear = null;
      shoves = [];
    },

    /** What a fall right now comes from, if it is something just run into. */
    blame: (): HitReason | null => (explains > 0 ? met : null),

    /** True when `body` was changed. */
    step(
      body: Moving, rider: RiderBody, q: Quat, steer: number, input: RiderInput, crashed: boolean,
      crash: (why: HitReason) => void,
    ): boolean {
      explains -= DT;
      const slowed = shoves.length > 0;
      if (slowed) shoved(body, rider, q);
      const jolted = (breakage !== undefined && !crashed && rolls(body, rider, q)) || slowed;
      const { x, y, z } = body.position;
      let close = solids.near(x, z);
      if (close.length > 0) {
        const reach = AROUND + length(body.velocity) * DT;
        close = close.filter((solid) => distanceTo(solid, x, y, z) < reach);
      }
      if (close.length === 0) {
        walking = 0;
        return jolted;
      }
      let spin = rotate(q, body.spin);
      const sin = Math.sin(steer);
      const cos = Math.cos(steer);
      const pivot = setup.front.at.z;
      const touches: Touch[] = [];
      const moved = { front: ZERO, rear: ZERO };
      const middle = { front: 0, rear: 0 };
      for (const end of ['front', 'rear'] as const) {
        const w = setup[end];
        moved[end] = scale(w.axis, body[end] - w.sag);
        middle[end] = body.position.y + rotate(q, add(w.at, moved[end])).y;
      }
      for (const ball of balls) {
        let { at } = ball;
        const { end } = ball;
        if (end) at = add(at, moved[end]);
        if (ball.steers && steer !== 0) {
          // About an upright line through the front wheel: near enough for the bars too.
          const z = at.z - (ball.part === 'wheel' ? pivot : pivot - 0.4);
          at = vec(at.x * cos + z * sin, at.y, at.z - z + z * cos - at.x * sin);
        }
        const isRider = ball.part === 'rider';
        const arm = rotate(q, at);
        const p = add(isRider ? rider.position : body.position, arm);
        const v = add(isRider ? rider.velocity : body.velocity, cross(spin, arm));
        const fast = length(v);
        for (const solid of close) {
          // It rides on that: the suspension deals with it.
          if (end && solid.deck && topOver(solid, p.x, p.z) < middle[end] - OBSTACLES.climbs) continue;
          let d = distanceTo(solid, p.x, p.y, p.z) - ball.radius;
          if (d > fast * DT) continue;
          const start = d;
          // Ahead by as much as there surely is room, until it touches or the tick is over.
          let t = 0;
          for (let i = 0; i < 12 && d > 0.001; i++) {
            t += Math.max(d, 0.002) / fast;
            if (t >= DT) break;
            d = distanceTo(solid, p.x + v.x * t, p.y + v.y * t, p.z + v.z * t) - ball.radius;
          }
          if (t >= DT) continue;
          const normal = vec(out.x, out.y, out.z);
          const towards = -dot(v, normal);
          touches.push({
            ball, solid, normal, arm: addScaled(arm, normal, -ball.radius), depth: Math.max(0, -start),
            room: start > 0 ? Math.max(0, towards) * (t / DT) : 0, push: 0,
          });
        }
      }

      const W = OBSTACLES.walk;
      const ahead = rotate(q, vec(0, 0, 1));
      const slow = !crashed && Math.hypot(body.velocity.x, body.velocity.z) < W.speed;
      if (touches.some((t) => dot(t.normal, ahead) < -0.3)) walking = W.time;
      // Resting on the frame with a wheel over the edge.
      const hung = touches.some((t) => t.ball.part === 'frame' && t.normal.y > 0.5);
      if (hung) walking = W.time;
      const walks = walking > 0 && slow;
      const letsDown = !crashed && walking > 0 && Math.hypot(body.velocity.x, body.velocity.z) < OBSTACLES.setDown.speed;
      walking -= DT;
      if (touches.length === 0 && !walks && !letsDown) return jolted;

      const invInertia = (v: Vec3) => {
        const l = unrotate(q, v);
        return rotate(q, vec(l.x / inertia.x, l.y / inertia.y, l.z / inertia.z));
      };
      const speedAt = (t: Touch) =>
        (t.ball.part === 'rider' ? add(rider.velocity, cross(spin, t.arm)) : add(body.velocity, cross(spin, t.arm)));
      const response = (t: Touch, dir: Vec3) =>
        (t.ball.part === 'rider' ? 1 / riderMass : 1 / mass + dot(cross(invInertia(cross(t.arm, dir)), t.arm), dir));
      const kick = (t: Touch, impulse: Vec3) => {
        if (t.ball.part === 'rider') {
          rider.velocity = addScaled(rider.velocity, impulse, 1 / riderMass);
          return;
        }
        body.velocity = addScaled(body.velocity, impulse, 1 / mass);
        spin = add(spin, invInertia(cross(t.arm, impulse)));
      };

      if (breakage) {
        for (const t of touches) {
          const { thing, kind } = t.solid;
          const s = BREAKS[kind];
          // What is stood on or slid along on top never gives.
          if (thing === undefined || !s || t.normal.y > 0.6) continue;
          const stage = breakage.stage(thing);
          const gone = stage === 2;
          if (gone) continue;
          const v = speedAt(t);
          const closing = -dot(v, t.normal);
          if (closing <= 0.3) {
            // Leant on, a bale gives and then slides on a little.
            const { deep, by } = BREAKING.lean;
            if (s.whole && t.depth > deep) breakage.hit(thing, 1, vec(-t.normal.x, 0, -t.normal.z), by, add(t.ball.part === 'rider' ? rider.position : body.position, t.arm));
            continue;
          }
          const isRider = t.ball.part === 'rider';
          const energy = (closing * closing) / (2 * response(t, t.normal));
          const need = (s.whole ? breakage.holds!(thing) : s.energy * (stage === 1 ? BREAKING.bent : 1)) * setup.strength;
          const breaks = energy >= need;
          if (!breaks && ((stage === 1 && !s.whole) || !s.first || energy < s.first * setup.strength)) continue;
          const level = Math.hypot(v.x, v.z), way = level > 0.5 ? v : vec(-t.normal.x, 0, -t.normal.z);
          if (s.whole) {
            const from = add(isRider ? rider.position : body.position, t.arm);
            // Moved as often as it can be, it only gives.
            if (!breakage.hit(thing, breaks ? 2 : 1, way, Math.max(closing, 0.7 * level), from)) continue;
          }
          // Felt mostly in the middle: how much it turns the bike is a matter of help.
          const felt: Touch = isRider ? t : { ...t, arm: scale(t.arm, setup.upset) };
          const into = -dot(speedAt(felt), t.normal);
          const r = response(felt, t.normal);
          let shock = 0;
          if (into > 0) {
            const spent = s.whole ? Math.min(breaks ? s.whole.takes : 120, energy * 0.15) : breaks ? need : energy * 0.5;
            // First what it takes to break it, then what it takes to bring it to the same speed.
            const left = Math.sqrt(Math.max(0, into * into - 2 * r * spent));
            const push = ((into - left) / r + (breaks || s.whole ? left / (r + 1 / s.mass) : 0)) * setup.loss;
            shock = push * r;
            if (s.whole) {
              const ticks = Math.round(BREAKING.shove * TICK_HZ);
              shoves.push({ isRider, arm: unrotate(q, felt.arm), normal: t.normal, push: push / ticks, ticks });
            } else kick(felt, scale(t.normal, push));
          }
          if (closing > OBSTACLES.blame.speed) {
            met = `hit ${OBSTACLES.materials[kind].name}` as HitReason;
            explains = OBSTACLES.blame.time;
          }
          if (!s.whole) breakage.hit(thing, breaks ? 2 : 1, way, Math.max(closing, 0.7 * level));
          const hurts = BREAKING.rider.speed * setup.forgiving / Math.sqrt(Math.max(0.2, 1 + (s.mass / 10 - 1) * BREAKING.rider.mass));
          if (breaks && isRider && closing > hurts * (s.whole ? 1.5 : 1)) crash(`hit ${OBSTACLES.materials[kind].name}` as HitReason);
          if (breaks && s.heavy && shock > OBSTACLES.materials[kind][t.ball.part === 'frame' ? 'wheel' : t.ball.part] * forgiving)
            crash(`hit ${OBSTACLES.materials[kind].name}` as HitReason);
        }
        // Gone, or moved out of the way.
        for (let i = touches.length - 1; i >= 0; i--) {
          const { thing } = touches[i]!.solid;
          if (thing !== undefined && breakage.stage(thing) !== 0 && !solids.near(x, z).includes(touches[i]!.solid)) touches.splice(i, 1);
        }
      }

      const down = OBSTACLES.setDown;
      if (letsDown && Math.abs(ahead.y) > down.from) {
        const level = Math.hypot(ahead.x, ahead.z) || 1;
        // About the line across the bike: the hands bring the end that is up back down.
        const across = vec(-ahead.z / level, 0, ahead.x / level);
        const wanted = ahead.y < 0 ? down.rate : -down.rate;
        const more = clamp(wanted - dot(spin, across), -down.twist * DT, down.twist * DT);
        if (more * wanted > 0) {
          rider.work += inertia.x * Math.abs(more * wanted);
          spin = addScaled(spin, across, more);
        }
      }
      if (walks) {
        // Feet on the ground: a push back, and the nose swung round to where the bars point.
        const level = Math.hypot(ahead.x, ahead.z) || 1;
        const forward = vec(ahead.x / level, 0, ahead.z / level);
        if (input.leanForward < -0.4 && input.throttle < 0.1) {
          const more = clamp(-W.back - dot(body.velocity, forward), -W.push * DT, 0);
          rider.work += (mass + riderMass) * Math.abs(more) * W.back;
          body.velocity = addScaled(body.velocity, forward, more);
          rider.velocity = addScaled(rider.velocity, forward, more);
        } else if (hung && (input.throttle > 0.2 || input.leanForward > 0.4)) {
          const more = clamp(W.back - dot(body.velocity, forward), 0, W.push * DT);
          rider.work += (mass + riderMass) * more * W.back;
          body.velocity = addScaled(body.velocity, forward, more);
          rider.velocity = addScaled(rider.velocity, forward, more);
        }
        if (Math.abs(input.steer) > 0.2) {
          const wanted = W.turn * input.steer;
          const more = clamp(wanted - spin.y, -W.twist * DT, W.twist * DT);
          if (more * wanted > 0) {
            rider.work += inertia.y * Math.abs(more * wanted);
            spin = vec(spin.x, spin.y + more, spin.z);
          }
        }
      }

      // The force a soft thing has is shared by everything that touches it.
      const deepest = new Map<Solid, Touch>();
      for (const t of touches) {
        const material = OBSTACLES.materials[t.solid.kind];
        const before = deepest.get(t.solid);
        if (!before || t.depth > before.depth) deepest.set(t.solid, t);
        const closing = -dot(speedAt(t), t.normal);
        const { part } = t.ball;
        const name = `hit ${material.name}` as HitReason;
        if (t.solid.glass !== undefined && t.normal.y < 0.5) breakage?.shatter?.(t.solid, add(t.ball.part === 'rider' ? rider.position : body.position, t.arm), closing);
        // Coming down on top of something is a landing.
        if (breakage && closing > OBSTACLES.blame.speed && explains <= 0 && t.normal.y < 0.7) {
          const arm = add(t.ball.part === 'rider' ? rider.position : body.position, t.arm);
          breakage.thud(t.solid, closing, arm);
        }
        if ((closing > OBSTACLES.blame.speed || (explains > 0 && met === name)) && t.normal.y < 0.7) {
          met = name;
          explains = OBSTACLES.blame.time;
        }
        if (closing > material[part === 'frame' ? 'wheel' : part] * forgiving) crash(name);
      }
      const spent = new Map<Solid, number>();
      for (let pass = 0; pass < 6; pass++)
        for (const t of touches) {
          const material = OBSTACLES.materials[t.solid.kind];
          const free = breakage && t.solid.thing !== undefined && BREAKS[t.solid.kind]?.whole;
          const most = ((free ? BREAKING.lean.hold : material.hold) + material.harder * deepest.get(t.solid)!.depth) * DT;
          const used = (spent.get(t.solid) ?? 0) - t.push;
          const vn = dot(speedAt(t), t.normal);
          const total = clamp(t.push + (-t.room - vn) / response(t, t.normal), 0, Math.max(0, most - used));
          kick(t, scale(t.normal, total - t.push));
          t.push = total;
          spent.set(t.solid, used + total);
          const after = speedAt(t);
          const slide = addScaled(after, t.normal, -dot(after, t.normal));
          const rub = length(slide);
          if (rub < 1e-6) continue;
          const dir = scale(slide, 1 / rub);
          const mu = material.friction * (t.ball.part === 'wheel' ? OBSTACLES.wheelFriction : 1);
          kick(t, scale(dir, -Math.min((mu * t.push) / 6, rub / response(t, dir))));
        }
      if (crashed && touches.length > 0) spin = scale(spin, Math.exp(-OBSTACLES.tumbleDamping * DT));
      body.spin = unrotate(q, spin);
      // What overlaps is moved apart, not pushed: that adds no speed.
      for (const t of deepest.values()) {
        if (t.depth < 0.003) continue;
        const soft = OBSTACLES.materials[t.solid.kind].hold < Infinity;
        const share = Math.min(OBSTACLES.putRightMost, (soft ? OBSTACLES.putRightSoft : OBSTACLES.putRight) * (t.depth - 0.003));
        const move = scale(vec(t.normal.x, Math.max(0, t.normal.y), t.normal.z), share);
        body.position = add(body.position, move);
        rider.position = add(rider.position, move);
      }
      return true;
    },
  };
}

/** The set-up, from what the sim knows of the bike it built. */
export function obstacleSetup(o: {
  assist: number; mass: number; riderMass: number; inertia: Vec3; comHeight: number; bikeCentre: Vec3; riderHome: Vec3;
  front: { mount: Vec3; axis: Vec3; sag: number; radius: number }; rear: { mount: Vec3; axis: Vec3; sag: number; radius: number };
}): ObstacleSetup {
  const wheel = (w: typeof o.front) => ({ at: sub(addScaled(w.mount, w.axis, w.sag), o.bikeCentre), radius: w.radius, axis: w.axis, sag: w.sag });
  const mode = ([pro, usual, most]: readonly number[]) => (o.assist < 0.5
    ? pro! + (usual! - pro!) * clamp(o.assist * 4 - 1, 0, 1)
    : usual! + (most! - usual!) * clamp(o.assist * 2 - 1, 0, 1));
  return {
    forgiving: mode(OBSTACLES.modes), strength: mode(BREAKING.strength), loss: mode(BREAKING.loss), upset: mode(BREAKING.upset),
    mass: o.mass, riderMass: o.riderMass, inertia: o.inertia, front: wheel(o.front), rear: wheel(o.rear),
    bikePoint: (x, height, z) => sub(vec(x, height - o.comHeight, z), o.bikeCentre),
    riderPoint: (x, height, z) => sub(vec(x, height - o.comHeight, z), o.riderHome),
  };
}
