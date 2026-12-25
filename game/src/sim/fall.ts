/**
 * After a crash: rider and bike, each on its own. Made on the tick they come apart, from
 * what each was doing right then, so the way it goes shows how it happened.
 *
 * The rider is fourteen joints held at fixed distances, moved by position and corrected
 * until every bone, joint limit and contact is satisfied. The bike is one rigid body on
 * a set of points. Nothing here puts energy in: what the corrections would add is taken
 * out again at the end of every tick. Once still, both are left alone altogether.
 */
import {
  JOINT as J, type BikeSpec, type FallenView, type FallKind, type Ground, type Quat, type Solid, type Vec3,
} from '../contracts/bike.ts';
import { TICK_HZ } from '../contracts/sim.ts';
import {
  add, addScaled, clamp, cross, dot, length, lerp, multiply, normalizeQuat, quatFromVector, rotate, scale, smoothstep, sub, unit, unrotate, vec,
} from './math.ts';
import { BODY, comeTo, frameOf, mirrored, POSED, POSES, type Pose } from './fall-pose.ts';
import { distanceTo, OBSTACLES, outwards } from './obstacles.ts';
import type { Breakage } from '../contracts/bike.ts';
import { smash } from './breaks.ts';
import { TUNING } from './tuning.ts';

const DT = 1 / TICK_HZ;
const G = TUNING.gravity;
const N = J.count;
const PASSES = 10;
const UP = vec(0, 1, 0);

// ---- The rider --------------------------------------------------------------

type P3 = readonly [number, number, number];
/** Standing on the pegs, in the bike's own space with the origin on the ground: left side, x mirrored for the right. */
const STANCE: readonly P3[] = [
  [0, 1.68, 0.16], [0, 1.33, -0.22],
  [0.18, 1.5, 0.0], [0.095, 1.2, -0.4], [0.45, 1.36, 0.14], [0.33, 1.17, 0.3], [0.24, 0.92, 0.0], [0.19, 0.5, -0.12],
];
/** How much of the body's movement on the bike each follows. */
const FOLLOW = [1.5, 1.15, 1.3, 1, 0.6, 0, 0.35, 0] as const;
/** Share of the weight, and thickness, m. */
const MASS = [0.08, 0.2, 0.12, 0.12, 0.03, 0.02, 0.045, 0.025] as const;
const RADIUS = [0.135, 0.11, 0.085, 0.1, 0.055, 0.05, 0.07, 0.08] as const;

/** Bones: from, to, length. */
const BONES: (readonly [number, number, number])[] = [];
/** No nearer and no further than this. */
const RANGES: (readonly [number, number, number, number])[] = [];
{
  const L = BODY;
  BONES.push([J.shoulder, J.shoulder + 1, 2 * L.shoulder], [J.hip, J.hip + 1, 2 * L.hip]);
  for (const s of [0, 1]) {
    const o = 1 - s;
    BONES.push(
      [J.waist, J.shoulder + s, Math.hypot(L.shoulder, L.chest)], [J.waist, J.hip + s, Math.hypot(L.hip, L.spine)],
      [J.head, J.shoulder + s, Math.hypot(L.shoulder, L.neck - L.chest)],
      [J.shoulder + s, J.elbow + s, L.upperArm], [J.elbow + s, J.hand + s, L.foreArm],
      [J.hip + s, J.knee + s, L.thigh], [J.knee + s, J.foot + s, L.shin],
    );
    RANGES.push(
      // The spine bends about 35 degrees and twists about 20.
      [J.shoulder + s, J.hip + s, 0.43, 0.505], [J.shoulder + s, J.hip + o, 0.495, 0.565],
      [J.shoulder + s, J.hand + s, 0.17, 0.56], [J.hip + s, J.foot + s, 0.3, 0.85],
      [J.waist, J.elbow + s, 0.2, 9], [J.waist, J.hand + s, 0.17, 9], [J.head, J.hand + s, 0.19, 9], [J.head, J.elbow + s, 0.2, 9],
      [J.hand + s, J.hip + o, 0.14, 9], [J.hand + s, J.knee + o, 0.12, 9], [J.waist, J.knee + s, 0.3, 9],
      [J.elbow + s, J.hip + s, 0.14, 9], [J.foot + s, J.hip + o, 0.25, 9], [J.foot + s, J.knee + o, 0.15, 9],
    );
  }
  RANGES.push([J.head, J.waist, 0.41, 0.47], [J.knee, J.knee + 1, 0.15, 0.62], [J.foot, J.foot + 1, 0.16, 0.8],
    [J.hand, J.hand + 1, 0.11, 9], [J.elbow, J.elbow + 1, 0.2, 9]);
}

/** One side of something solid that a joint may not pass this tick. */
interface Wall {
  i: number;
  nx: number; ny: number; nz: number;
  /** Least it may be along the normal. */
  at: number;
  friction: number;
  /** Most it can be pushed this tick, m; soft things give. */
  most: number;
  pushed: number;
  /** How fast it came, m/s. */
  closing: number;
  /** Part of the bike, which moves this fast and takes the push. */
  bike: Vec3 | null;
}

/** Boxes the bike is made of to a rider bumping into it, in the space of STANCE: middle and half sizes, rounded. */
const HULL: readonly (readonly [P3, P3])[] = [[[0, 0.64, -0.08], [0.09, 0.24, 0.6]]];
const ROUND = 0.05;

export interface Separation {
  spec: BikeSpec;
  ground: Ground;
  kind: FallKind;
  /** Of the bike's own centre of mass, and what turns it into the point under the seat on the ground. */
  bikePosition: Vec3;
  bikeVelocity: Vec3;
  orientation: Quat;
  /** World axes. */
  spin: Vec3;
  riderVelocity: Vec3;
  /** Body movement on the bike, in bike axes. */
  riderOffset: Vec3;
  /** Seated centre of mass of both, from the bike's own, in bike axes. */
  seat: Vec3;
  front: WheelPlace;
  rear: WheelPlace;
  /** For somebody else's fall, the side it was seen to go to, where their lean did not settle it: 1 left, -1 right. */
  side?: number;
}
export interface WheelPlace { mount: Vec3; axis: Vec3; compression: number; radius: number; /** rad/s. */ omega: number }

/** The same from what is known of somebody else's bike: `position` is where bike and seated rider balance. */
export function separationOf(
  spec: BikeSpec, ground: Ground, kind: FallKind,
  s: { position: Vec3; velocity: Vec3; orientation: Quat; spin: Vec3; rider: Vec3 },
): Separation {
  const home = vec(0, TUNING.rider.height - spec.comHeight, -TUNING.rider.behind);
  const seat = scale(home, spec.riderMass / spec.mass);
  const share = spec.riderMass / (spec.mass + spec.riderMass);
  const middle = sub(s.position, rotate(s.orientation, scale(s.rider, share)));
  const z = -spec.comForward * spec.wheelbase;
  const wheel = (part: BikeSpec['front'], at: number): WheelPlace =>
    ({ mount: vec(0, part.wheel.radius - spec.comHeight, at), axis: UP, compression: 0, radius: part.wheel.radius, omega: 0 });
  return {
    spec, ground, kind, orientation: s.orientation, spin: s.spin, riderOffset: s.rider, seat,
    bikePosition: sub(middle, rotate(s.orientation, seat)), bikeVelocity: s.velocity, riderVelocity: s.velocity,
    front: wheel(spec.front, z + spec.wheelbase), rear: wheel(spec.rear, z),
  };
}

/** Names a fall from what the bike was doing as it was decided. `nose` up and `lean` left in rad, `skew` how far it
 * pointed left of its way lately and `leant` how far left it lay over the last half second, rad. */
export function fallKind(reason: string, nose: number, noseRate: number, lean: number, skew: number, leant: number): FallKind {
  if (reason.startsWith('hit ')) return 'hit something';
  if (reason === 'loop-out' && nose > 0) return 'off the back';
  if (nose < -0.5 || (nose < -0.2 && noseRate < -1.5)) return 'over the bars';
  if (nose > 0.9) return 'off the back';
  // Thrown the way it was sliding, over tyres that bit; not lying down into its turn with the tyres gone from under.
  if (reason === 'sideways' || (Math.abs(skew) > 0.3 && lean * skew < 0 && leant * Math.sign(lean) < 0.6)) return 'high side';
  if (reason === 'rider' && nose < 0 && Math.abs(lean) < 0.7) return 'over the bars';
  return 'low side';
}

export class Fall {
  readonly kind: FallKind;
  readonly body: BikeBody;
  time = 0;
  still = 0;
  hits = 0;
  impact = 0;
  private sinceHit = 1;
  private readonly p = new Float64Array(3 * N);
  private readonly old = new Float64Array(3 * N);
  private readonly v = new Float64Array(3 * N);
  private readonly m = new Float64Array(N);
  private readonly w = new Float64Array(N);
  private readonly r = new Float64Array(N);
  /** Height above the ground that is surely left, m, so that it need not be asked every tick. */
  private readonly clear = new Float64Array(N);
  /** Joints that have been outside the bike since: before that they do not touch it. */
  private readonly off = new Uint8Array(N);
  private readonly walls: Wall[] = [];
  private riderStill = 0;
  /** Which way out from under the bike, while at it. */
  private crawling: Vec3 | null = null;
  /** Turning that bending the limbs back has given the whole, kg m2. */
  private readonly twist = new Float64Array(3);
  /** What the muscles move each joint by in a tick, m. */
  private readonly by = new Float64Array(3 * N);
  /** 0 while moving, towards 1 as the rider stops anywhere: the limbs go to rest too. */
  private spent = 0;
  /** Seconds since anything of the rider touched the ground, and how fast the body turns, rad/s. */
  private loose = 0;
  private turns = 0;
  /** The hardest the rider came down, m/s, and seconds since they lay still and came to. */
  private worst = 0;
  private awake = 0;
  /** Top of what the rider is thrown over, world m: legs and hips come up over its edge. */
  private overTop = -Infinity;
  /** Left or right first, for this rider in this fall; and a little of their own in every pose, m. */
  private readonly way: 1 | -1;
  private readonly own: readonly number[];
  /** Where the muscles hold the limbs now, seen from the body, m: a pose is gone over into, not jumped to. */
  private readonly held = new Float64Array(3 * POSED.length);
  private readonly weight: number;
  /** Only the rider, for a bike that is moved by somebody else. */
  private readonly alone: boolean;
  private readonly ground: Ground;

  constructor(s: Separation, alone = false) {
    this.kind = s.kind;
    this.alone = alone;
    this.ground = s.ground;
    this.weight = s.spec.riderMass;
    const fast = length(s.spin), most = TUNING.fall.spin;
    if (fast > most) s = { ...s, spin: scale(s.spin, most / fast) };
    const inWay = s.kind === 'hit something' || s.kind === 'over the bars' ? this.inTheWay(s) : null;
    const stopped = s.kind === 'hit something' || inWay !== null;
    let quickest = TUNING.fall.spin, rise = Infinity;
    if (stopped) {
      // The frame bends and the wheel digs in: a bike does not wheel round on the spot in front of a wall.
      const H = TUNING.fall.hit, low = inWay === null ? 1 : 1 - smoothstep(H.low[0]!, H.low[1]!, inWay);
      const turning = length(s.spin), turn = lerp(H.turn[0]!, H.turn[1]!, low);
      [quickest, rise] = [turn, H.rise];
      const flat = vec(s.bikeVelocity.x, 0, s.bikeVelocity.z), keep = lerp(H.keep, 1, low);
      s = { ...s, spin: scale(s.spin, Math.min(1, turn / Math.max(turning, 1e-6))),
        bikeVelocity: add(scale(flat, keep), vec(0, Math.min(s.bikeVelocity.y, H.rise), 0)) };
    }
    this.body = new BikeBody(s, quickest, rise);
    // Nobody goes down perfectly straight: a little roll and twist, to the side it leans to
    // or else to one that depends on the place, or both would balance on their noses.
    const lean = rotate(s.orientation, vec(1, 0, 0)).y;
    const side = Math.abs(lean) > 0.03 ? -Math.sign(lean) : s.side ? s.side : Math.floor(10 * s.bikePosition.z + 7 * s.bikePosition.x) % 2 === 0 ? 1 : -1;
    this.way = side > 0 ? 1 : -1;
    // From the very numbers of the crash: the same fall is the same again, and no two are alike.
    this.own = Array.from(this.held, (_, k) => 0.05 * Math.sin(91.7 * k + 37 * s.bikePosition.x + 53 * s.bikePosition.z + 11 * s.spin.z));
    const lurch = (roll: number, yaw: number) => rotate(s.orientation, vec(0, side * yaw, -side * roll));
    // Stopped dead it has only that to fall over by.
    const more = stopped ? TUNING.fall.hit.lurch : 1;
    if (!alone) this.body.spin = add(s.spin, lurch(more * TUNING.fall.lurch[0]!, more * TUNING.fall.lurch[1]!));
    // Going down with the bike, a rider lets go and lies down on hip and shoulder.
    const turns = add(scale(s.spin, s.kind === 'low side' ? TUNING.fall.layDown : 1), lurch(1.5 * TUNING.fall.lurch[0]!, 1.5 * TUNING.fall.lurch[1]!));
    for (let k = 0, i = 0; k < STANCE.length; k++)
      for (let side = 0; side < (k < 2 ? 1 : 2); side++, i++) {
        const [x, y, z] = STANCE[k]!;
        const f = FOLLOW[k]!;
        const at = vec((side ? -x : x) + s.riderOffset.x * f, y + s.riderOffset.y * f, z + s.riderOffset.z * f);
        const arm = this.body.arm(at);
        this.set(this.p, i, add(s.bikePosition, arm));
        this.m[i] = MASS[k]! * s.spec.riderMass;
        this.w[i] = 1 / this.m[i]!;
        this.r[i] = RADIUS[k]!;
      }
    // Settle the figure into shape first; that is not movement.
    for (let n = 0; n < 40; n++) {
      this.shape();
      this.comeOut();
    }
    this.hold(1);
    // Turning as one with the bike, about the rider's own middle.
    const middle = this.middle(this.p);
    const thrown = this.letGo(s, side, inWay);
    // Held back by the hands on the bars, a rider goes over them head first; with time to, on to the
    // shoulders and into a roll, and in a short flight no further than hands and chest.
    const across = rotate(s.orientation, vec(1, 0, 0));
    const high = Math.max(0, middle.y - this.ground.height(middle.x, middle.z) - 0.4);
    const flight = (thrown.y + Math.sqrt(thrown.y * thrown.y + 2 * G * high)) / G;
    const O = TUNING.fall.over;
    const over = s.kind === 'over the bars' || (inWay !== null && inWay < middle.y - this.ground.height(middle.x, middle.z) + TUNING.fall.hit.over) ? smoothstep(3, 9, length(thrown)) * lerp(O.slow, clamp(O.turn / flight, O.slow, O.fast), smoothstep(0.4, 0.6, flight)) : 0;
    const spin = addScaled(turns, across, Math.max(0, over - dot(turns, across)));
    for (let i = 0; i < N; i++) this.set(this.v, i, add(thrown, cross(spin, sub(this.get(this.p, i), middle))));
  }

  /**
   * Rider and bike push off each other the way this kind of fall goes, harder with speed. The bike
   * takes the push back, and where its wheel digs in it stands still under it; what the rider rises
   * with comes out of the bike's own movement, so both together never have more than before.
   */
  private letGo(s: Separation, side: number, inWay: number | null): Vec3 {
    const F = TUNING.fall;
    const [along, up, out, by, dig] = F.throw[s.kind] as [number, number, number, number, number];
    const v = s.bikeVelocity, flat = Math.hypot(v.x, v.z);
    const { body } = this;
    // The way it goes, and the side it falls to.
    const ahead = flat > 1 ? vec(v.x / flat, 0, v.z / flat) : unit(((f) => vec(f.x, 0, f.z))(rotate(s.orientation, vec(0, 0, 1))), vec(0, 0, 1));
    const left = vec(ahead.z, 0, -ahead.x);
    const share = smoothstep(0, 2.5, flat);
    let hard = Math.min(1, flat / F.fast);
    // How hard the rear bit shows in how fast it slid across, or in how fast it whips over already.
    if (s.kind === 'high side')
      hard = Math.min(1, Math.max(Math.abs(unrotate(s.orientation, v).x) / F.across, Math.abs(unrotate(s.orientation, s.spin).z) / F.whip));
    const { mass, riderMass } = s.spec;
    const from = s.riderVelocity;
    let caught = 0;
    let first = along, stop = dig, lift = up * (1 + by * hard);
    if (s.kind === 'over the bars') {
      // Decided late, the bike is upside down over the rider, who swung under it backwards: there the way
      // out is ahead, as fast as both went, while bars and seat plough in.
      const over = smoothstep(0.3, -0.5, dot(rotate(s.orientation, vec(0, 0, 1)), ahead));
      first += Math.max(0, (mass / (mass + riderMass)) * dot(sub(v, from), ahead));
      stop = lerp(dig, F.plough, over);
      lift *= lerp(1, 0.85, over);
    }
    // Over something no higher than the seat a rider goes on, with legs drawn over the edge.
    if (inWay !== null) {
      const c = this.middle(this.p), high = c.y - this.ground.height(c.x, c.z), short = inWay + TUNING.fall.hit.clear - high;
      if (inWay < high + TUNING.fall.hit.over && short > 0) lift = Math.max(lift, Math.min(TUNING.fall.hit.lift, Math.sqrt(2 * G * short)));
      if (inWay < high + TUNING.fall.hit.over) {
        this.overTop = this.ground.height(c.x, c.z) + inWay;
        caught = TUNING.fall.hit.caught * smoothstep(high - 0.7, high, inWay);
      }
    }
    const push = add(scale(ahead, first * share), scale(left, out * side * share));
    const rise = up > 0 ? Math.max(from.y, lerp(from.y, lift, share)) : from.y;
    const rider = vec((from.x + push.x) * (1 - caught), rise, (from.z + push.z) * (1 - caught));
    // For somebody else's rider the same sums are done, on a bike that is then put where theirs is:
    // the throw is no more than their bike had to give either.
    const before = body.energy + 0.5 * riderMass * dot(from, from);
    const taken = riderMass / mass;
    body.velocity = sub(addScaled(body.velocity, push, -taken), scale(ahead, stop * share * flat));
    const owed = body.energy + 0.5 * riderMass * dot(rider, rider) - before;
    if (owed > 0) body.lose(owed);
    // Less of a throw if the bike has not got that much.
    const over = body.energy + 0.5 * riderMass * dot(rider, rider) - before;
    if (over > 1e-6) return scale(rider, Math.sqrt(Math.max(0, 1 - over / (0.5 * riderMass * dot(rider, rider)))));
    return rider;
  }

  /** How high what stopped the front of the bike stands above the ground, m; null if it is not there any more. */
  private inTheWay(s: Separation): number | null {
    const { solids } = this.ground;
    if (!solids) return null;
    const ahead = rotate(s.orientation, vec(0, 0, 1)), at = addScaled(s.bikePosition, unit(vec(ahead.x, 0, ahead.z), ahead), 0.75);
    // The highest of what is there: a planter, not the kerb before it.
    let top: number | null = null;
    for (const o of solids.near(at.x, at.z)) {
      if (o.thing !== undefined && solids.breakage && solids.breakage.stage(o.thing) === 2) continue;
      const floor = this.ground.height(at.x, at.z);
      const d = distanceTo(o, at.x, Math.min(at.y, Math.max(floor + 0.1, o.top - 0.05)), at.z);
      if (d < 0.7) top = Math.max(top ?? 0, o.top - floor);
    }
    return top;
  }

  private get(a: Float64Array, i: number): Vec3 {
    return vec(a[3 * i]!, a[3 * i + 1]!, a[3 * i + 2]!);
  }
  private set(a: Float64Array, i: number, v: Vec3): void {
    a[3 * i] = v.x;
    a[3 * i + 1] = v.y;
    a[3 * i + 2] = v.z;
  }
  private middle(a: Float64Array): Vec3 {
    let x = 0, y = 0, z = 0, all = 0;
    for (let i = 0; i < N; i++) {
      const m = this.m[i]!;
      x += m * a[3 * i]!;
      y += m * a[3 * i + 1]!;
      z += m * a[3 * i + 2]!;
      all += m;
    }
    return vec(x / all, y / all, z / all);
  }

  /** For a bike that is moved by somebody else: where it is now. */
  follow(s: Separation): void {
    this.body.position = s.bikePosition;
    this.body.orientation = s.orientation;
    this.body.velocity = s.bikeVelocity;
    this.body.spin = s.spin;
  }

  get view(): FallenView {
    const joints: Vec3[] = [];
    for (let i = 0; i < N; i++) joints.push(this.get(this.p, i));
    return {
      kind: this.kind, joints: this.awake > 0 ? comeTo(joints, this.awake, this.way, this.ground) : joints, awake: this.awake, velocity: this.riderStill >= REST ? vec(0, 0, 0) : this.middle(this.v),
      time: this.time, still: this.still, hits: this.hits, impact: this.impact,
    };
  }

  private riderEnergy(): number {
    let e = 0;
    for (let i = 0; i < N; i++) {
      const x = this.v[3 * i]!, y = this.v[3 * i + 1]!, z = this.v[3 * i + 2]!;
      e += this.m[i]! * (0.5 * (x * x + y * y + z * z) + G * this.p[3 * i + 1]!);
    }
    return e;
  }
  get energy(): number {
    return this.riderEnergy() + this.body.energy;
  }

  step(): void {
    this.time += DT;
    this.sinceHit += DT;
    let hit = 0;
    if (!this.alone && !this.body.resting) hit = this.body.step(this.ground);
    this.crawl();
    if (this.riderStill < REST || this.bikeNear()) hit = Math.max(hit, this.move());
    // They come to where they lie, later and slower after a hard one; pushed on by the bike they lie down again.
    const W = TUNING.fall.wake, dazed = smoothstep(W.hard[0]!, W.hard[1]!, this.worst);
    if (this.riderStill >= REST || (this.spent > 0.5 && this.loose === 0 && length(this.middle(this.v)) < 0.3)) this.awake += lerp(1, W.slow, dazed) * DT;
    else this.awake = Math.max(0, this.awake - 3 * DT);
    if (hit > 2.2 && this.sinceHit > 0.1) {
      this.hits++;
      this.impact = hit;
      this.sinceHit = 0;
    }
    this.still = this.riderStill >= REST && (this.alone || this.body.resting) ? this.still + DT : 0;
  }

  /** A rider left lying under the bike works their way out from under it, to the side that is free. */
  private crawl(): void {
    const { p, body } = this;
    const F = TUNING.fall.crawl;
    const u = this.middle(this.v);
    if (this.time < F.after || this.time > F.until || u.x * u.x + u.y * u.y + u.z * u.z > 1) {
      this.crawling = null;
      return;
    }
    const c = this.middle(p);
    if (length(sub(c, body.position)) > 2.2) return;
    let under = 0;
    for (let i = 0; i < N; i++) {
      const at = this.get(p, i);
      if (at.y > body.position.y) continue;
      const l = body.local(sub(at, body.position));
      if (Math.abs(l.x) < 0.33 && l.y > 0.1 && l.y < 1.05 && Math.abs(l.z) < 0.9) under++;
    }
    if (under < (this.crawling ? 1 : 2)) {
      this.crawling = null;
      return;
    }
    this.crawling ??= this.wayOut(c);
    const by = scale(this.crawling, F.speed * DT);
    for (let i = 0; i < N; i++) {
      p[3 * i]! += by.x;
      p[3 * i + 1]! += by.y;
      p[3 * i + 2]! += by.z;
      this.clear[i] = 0;
    }
    this.riderStill = 0;
  }

  private wayOut(c: Vec3): Vec3 {
    const { solids } = this.ground;
    const { body } = this;
    // Across the bike on the ground, whichever way it lies, the nearer side first.
    const long = rotate(body.orientation, vec(0, 0, 1));
    const over = unit(vec(long.z, 0, -long.x), vec(1, 0, 0));
    const near = dot(sub(c, body.position), over) < 0 ? -1 : 1;
    const ways = [scale(over, near), scale(over, -near), unit(vec(long.x, 0, long.z), vec(0, 0, 1)), unit(vec(-long.x, 0, -long.z), vec(0, 0, -1))];
    let best = ways[0]!, most = -Infinity;
    for (const way of ways) {
      const at = addScaled(c, way, 1);
      let room = 0.7;
      if (solids) for (const s of solids.near(at.x, at.z)) room = Math.min(room, distanceTo(s, at.x, at.y, at.z), distanceTo(s, c.x + 0.5 * way.x, c.y, c.z + 0.5 * way.z));
      if (room > most + 0.05) {
        most = room;
        best = way;
      }
    }
    const n = this.ground.normal(c.x, c.z);
    return unit(addScaled(best, n, -dot(best, n)), best);
  }

  /** The bike slides up to a rider at rest. */
  private bikeNear(): boolean {
    return !this.body.resting && length(sub(this.middle(this.p), this.body.position)) < 1.9 && length(this.body.velocity) > 0.3;
  }

  /** One tick of the rider; returns the hardest knock, m/s. */
  private move(): number {
    const { p, v, old, m, walls } = this;
    const F = TUNING.fall;
    const before = this.riderEnergy() + this.body.energy;
    old.set(p);
    walls.length = 0;
    for (let i = 0; i < N; i++) v[3 * i + 1]! -= G * DT;
    this.meetBike();
    this.meetGround();
    this.meetSolids();
    const came = this.middle(v);
    for (let k = 0; k < 3 * N; k++) p[k]! += v[k]! * DT;

    const limp = smoothstep(0.15, F.limp, this.time);
    this.muscles();
    for (let pass = 0; pass < PASSES; pass++) {
      this.shape();
      this.keepOut();
    }
    this.steady(came);

    for (let k = 0; k < 3 * N; k++) v[k] = (p[k]! - old[k]!) / DT;
    for (let i = 0; i < N; i++) this.clear[i]! -= 2 * DT * Math.hypot(v[3 * i]!, v[3 * i + 1]!, v[3 * i + 2]!);
    // Out before friction as well, or what it takes would be made up for.
    const held0 = walls.length > 0;
    this.bound(before + (held0 ? 0 : F.muscle.power * DT));
    let hardest = 0, load = 0;
    for (const c of walls) if (!c.bike) load += (m[c.i]! * c.pushed) / DT;
    for (const c of walls) {
      if (c.pushed <= 0) continue;
      hardest = Math.max(hardest, c.closing);
      // Limbs pressed together press on the ground too, but the ground carries no more than the body.
      const landing = -(came.x * c.nx + came.y * c.ny + came.z * c.nz);
      this.rub(c, c.bike ? 1 : Math.min(1, (this.weight * (1.5 * Math.max(0, landing) + G * DT)) / load));
    }
    const held = walls.some((c) => c.pushed > 0);
    this.loose = held ? 0 : this.loose + DT;
    this.worst = Math.max(this.worst, hardest);
    this.settle(came);
    this.calm(1 - Math.exp(-lerp(F.brace[0]!, F.brace[1]!, limp) * lerp(1, F.muscle.free, smoothstep(0.03, 0.15, this.loose)) * DT), held ? Math.exp(-F.tumble * DT) : 1);

    // Whatever the corrections put in comes out again.
    const moving = this.bound(before + (held0 ? 0 : F.muscle.power * DT));
    const u = this.middle(v);
    const stopped = held && u.x * u.x + u.y * u.y + u.z * u.z < 0.4 && this.time > 0.6;
    this.spent = clamp(this.spent + (stopped ? 1.2 : -4) * DT, 0, 1);
    // Wedged somewhere it may never lie quite still by itself.
    const slow = lerp(SLOW, 0.45, smoothstep(2, 3.5, this.time));
    let falling = 0;
    for (let i = 0; i < N; i++) falling = Math.max(falling, -v[3 * i + 1]!);
    this.riderStill = held && falling < 0.5 && moving < 0.5 * this.weight * slow * slow ? this.riderStill + DT : 0;
    if (this.riderStill >= REST) v.fill(0);
    return hardest;
  }

  // ---- Muscles ----

  /** Goes over into the pose for what is happening, `share` of the way. */
  private hold(share: number): void {
    const { held, own, p } = this;
    const c = this.middle(p), u = this.middle(this.v);
    const { left, up, front } = frameOf((i) => this.get(p, i));
    const n = this.ground.normal(c.x, c.z);
    const high = Math.max(0, c.y - this.ground.height(c.x, c.z) - 0.3);
    // Seconds until they are down.
    const left_ = (u.y + Math.sqrt(u.y * u.y + 2 * G * high)) / G;
    const air = smoothstep(0.02, 0.12, this.loose) * smoothstep(0.1, 0.35, high);
    const far = smoothstep(0.3, 0.6, left_) * smoothstep(0.1, 0.3, this.time);
    const speed = Math.sqrt(u.x * u.x + u.y * u.y + u.z * u.z);
    const rolling = Math.max(smoothstep(2, 4.5, this.turns), 0.7 * (1 - smoothstep(0.12, 0.4, this.sinceHit))) * smoothstep(0.8, 2.5, speed);
    const facing = dot(front, n), onBack = smoothstep(0.15, 0.6, facing), onFront = smoothstep(0.15, 0.6, -facing);
    const onLeft = smoothstep(-0.3, 0.3, -dot(left, n));
    const lies = (1 - air) * (1 - rolling), side = lies * (1 - onBack - onFront);
    const mix: [Pose, number][] = [
      [POSES.flail, air * far], [POSES.brace, air * (1 - far)], [POSES.curl, (1 - air) * rolling],
      [this.way > 0 ? POSES.back : BACK, lies * onBack], [this.way > 0 ? POSES.front : FRONT, lies * onFront],
      [POSES.side, side * onLeft], [SIDE, side * (1 - onLeft)],
    ];
    for (let k = 0; k < held.length; k++) {
      let want = own[k]! * (k < 3 ? 0.3 : 1);
      for (const [pose, w] of mix) if (w > 0) want += w * pose[(k / 3) | 0]![k % 3]!;
      held[k]! += share * (want - held[k]!);
    }
    if (far * air > 0) {
      // Arms go round and legs run, for as long as there is time to.
      const t = 10 * this.time, w = share * air * far;
      for (const [joint, phase, size] of FLAILS) {
        held[3 * joint + 1]! += w * size * Math.sin(t + phase);
        held[3 * joint + 2]! += w * size * Math.cos(t + phase);
      }
    }
    // Sliding they work against it: push off, look for a hold, kick a little.
    const busy = share * lies * smoothstep(1.5, 5, speed);
    if (busy > 0)
      for (const [joint, phase, size] of FLAILS) {
        held[3 * joint + 1]! += busy * 0.7 * size * Math.sin(6 * this.time + phase);
        held[3 * joint + 2]! += busy * 0.7 * size * Math.cos(4.3 * this.time + phase);
      }
    // Hands go to where the ground comes up, whichever way they face, and the head away from it.
    const meet = share * air * (1 - far);
    const to = unit(sub(scale(unit(u, UP), 0.5), n), UP);
    const local = [dot(to, left), dot(to, up), dot(to, front)];
    for (let s = 0; s < 2; s++) {
      const way = s ? -1 : 1, near = 0.35 + 0.35 * smoothstep(-0.3, 0.5, way * local[0]!);
      for (const [joint, reach] of [[1 + s, 0.27], [3 + s, 0.5]] as const) {
        held[3 * joint]! += meet * near * (way * local[0]! * reach + 0.08 - held[3 * joint]!);
        held[3 * joint + 1]! += meet * near * (local[1]! * reach - held[3 * joint + 1]!);
        held[3 * joint + 2]! += meet * near * (Math.max(-0.1, local[2]! * reach) - held[3 * joint + 2]!);
      }
    }
    // Feet go down to the ground however the back is bent.
    const down = (1 - air) * (1 - 0.6 * smoothstep(3.5, 6, this.turns));
    for (let s = 0; s < 2 && down > 0; s++) {
      const foot = this.get(p, J.foot + s), sinks = share * down * Math.max(0, foot.y - this.ground.height(foot.x, foot.z) - 0.1);
      held[3 * (7 + s)]! -= sinks * (s ? -1 : 1) * dot(n, left);
      held[3 * (7 + s) + 1]! -= sinks * dot(n, up);
      held[3 * (7 + s) + 2]! -= sinks * dot(n, front);
    }
    const head = this.get(p, J.head), room = head.y - this.ground.height(head.x, head.z);
    const off = share * 0.08 * (1 - smoothstep(0.16, 0.4, room)) * (1 - this.spent);
    held[0]! += off * dot(n, left);
    held[2]! += off * dot(n, front);
  }

  /** Pulls head, arms and legs towards the pose, without moving or turning the whole. */
  private muscles(): void {
    const { p, m, held } = this;
    const M = TUNING.fall.muscle;
    this.hold(1 - Math.exp(-M.quick * DT));
    const { left, up, front, chest } = frameOf((i) => this.get(p, i));
    // Tight until the first hits are over, easing then, and never gone: only at rest do they let be.
    const tight = lerp(lerp(M.tight, M.easy, smoothstep(0.6, 1.8, this.time)), M.rest, this.spent);
    const { by } = this;
    by.fill(0);
    let mx = 0, my = 0, mz = 0;
    for (let k = 0; k < POSED.length; k++) {
      const j = POSED[k]!, right = k > 0 && k % 2 === 0;
      const from = k === 0 ? chest : this.get(p, (k < 5 ? J.shoulder : J.hip) + (right ? 1 : 0));
      const x = (right ? -1 : 1) * held[3 * k]!, y = held[3 * k + 1]!, z = held[3 * k + 2]!;
      const share = tight * (k === 0 ? 2 : 1);
      const dx = share * (from.x + x * left.x + y * up.x + z * front.x - p[3 * j]!);
      const dy = share * (from.y + x * left.y + y * up.y + z * front.y - p[3 * j + 1]!);
      const dz = share * (from.z + x * left.z + y * up.z + z * front.z - p[3 * j + 2]!);
      by[3 * j] = dx;
      by[3 * j + 1] = dy;
      by[3 * j + 2] = dz;
      mx += m[j]! * dx;
      my += m[j]! * dy;
      mz += m[j]! * dz;
    }
    const all = this.weight, c = this.middle(p);
    let lx = 0, ly = 0, lz = 0;
    for (let i = 0; i < N; i++) {
      const dx = (by[3 * i]! -= mx / all), dy = (by[3 * i + 1]! -= my / all), dz = (by[3 * i + 2]! -= mz / all);
      const x = p[3 * i]! - c.x, y = p[3 * i + 1]! - c.y, z = p[3 * i + 2]! - c.z;
      lx += m[i]! * (y * dz - z * dy);
      ly += m[i]! * (z * dx - x * dz);
      lz += m[i]! * (x * dy - y * dx);
    }
    const w = this.turning(c, lx, ly, lz);
    for (let i = 0; i < 3 * N; i += 3) {
      const x = p[i]! - c.x, y = p[i + 1]! - c.y, z = p[i + 2]! - c.z;
      p[i]! += by[i]! - (w.y * z - w.z * y);
      p[i + 1]! += by[i + 1]! - (w.z * x - w.x * z);
      p[i + 2]! += by[i + 2]! - (w.x * y - w.y * x);
    }
  }

  /** An arm folded the wrong way comes right quickly, not at once. */
  private steady(came: Vec3): void {
    const { p, old } = this;
    const most = lerp(FLAIL[0]!, FLAIL[1]!, this.spent) * DT;
    let any = false;
    for (let i = 0; i < 3 * N; i += 3) {
      const x = p[i]! - old[i]! - came.x * DT, y = p[i + 1]! - old[i + 1]! - came.y * DT, z = p[i + 2]! - old[i + 2]! - came.z * DT;
      // Down it may always go: a leg in the air still falls.
      const d = Math.sqrt(x * x + z * z + (y > 0 ? y * y : 0));
      if (d <= most && y >= -FLAIL[0]! * DT) continue;
      const back = Math.max(0, 1 - most / d);
      p[i]! -= back * x;
      p[i + 1]! -= y > 0 ? back * y : Math.min(0, y + FLAIL[0]! * DT);
      p[i + 2]! -= back * z;
      any = true;
    }
    if (any) this.keepOut();
  }

  /** A body gives when it hits: it stops, bounces a little or rolls over a limb, but is not vaulted up off one. */
  private settle(came: Vec3): void {
    const { v, walls } = this;
    for (const c of walls) {
      if (c.pushed <= 0 || c.bike) continue;
      const u = this.middle(v);
      const goes = u.x * c.nx + u.y * c.ny + u.z * c.nz, had = came.x * c.nx + came.y * c.ny + came.z * c.nz;
      const over = goes - Math.max(had, TUNING.fall.vault + TUNING.fall.bounce * Math.max(0, -had));
      if (over <= 0) continue;
      for (let k = 0; k < N; k++) {
        v[3 * k]! -= over * c.nx;
        v[3 * k + 1]! -= over * c.ny;
        v[3 * k + 2]! -= over * c.nz;
      }
    }
  }

  /** Slows the rider, then the bike, until there is no more energy than before; returns how much the rider moves with, J. */
  private bound(before: number): number {
    const { v, m } = this;
    let moving = 0;
    for (let i = 0; i < N; i++) moving += 0.5 * m[i]! * (v[3 * i]! ** 2 + v[3 * i + 1]! ** 2 + v[3 * i + 2]! ** 2);
    const extra = this.riderEnergy() + this.body.energy - before;
    if (extra <= 0) return moving;
    // Out of the limbs' own movement first, then out of the tumbling: what muscles do must not slow the flight of the whole.
    const { p } = this;
    const c = this.middle(p), u = this.middle(v), w = this.tumbling(c, u);
    const whole = 0.5 * this.weight * (u.x * u.x + u.y * u.y + u.z * u.z);
    let turns = 0;
    for (let i = 0; i < N; i++) {
      const x = p[3 * i]! - c.x, y = p[3 * i + 1]! - c.y, z = p[3 * i + 2]! - c.z;
      turns += 0.5 * m[i]! * ((w.y * z - w.z * y) ** 2 + (w.z * x - w.x * z) ** 2 + (w.x * y - w.y * x) ** 2);
    }
    const limbs = Math.max(0, moving - whole - turns);
    const left = (had: number, less: number) => (had > 1e-9 ? Math.sqrt(clamp(1 - less / had, 0, 1)) : 0);
    const quiet = left(limbs, extra), roll = left(turns, Math.max(0, extra - limbs)), keep = left(whole, Math.max(0, extra - limbs - turns));
    for (let i = 0; i < 3 * N; i += 3) {
      const x = p[i]! - c.x, y = p[i + 1]! - c.y, z = p[i + 2]! - c.z;
      const a = w.y * z - w.z * y, b = w.z * x - w.x * z, d = w.x * y - w.y * x;
      v[i] = keep * u.x + roll * a + quiet * (v[i]! - u.x - a);
      v[i + 1] = keep * u.y + roll * b + quiet * (v[i + 1]! - u.y - b);
      v[i + 2] = keep * u.z + roll * d + quiet * (v[i + 2]! - u.z - d);
    }
    if (extra > moving) this.body.lose(extra - moving);
    return Math.max(0, moving - extra);
  }

  /** How fast the body as it now is turns with this angular momentum about its middle. */
  private turning(c: Vec3, lx: number, ly: number, lz: number): Vec3 {
    const { p, m } = this;
    let xx = 0, yy = 0, zz = 0, xy = 0, xz = 0, yz = 0;
    for (let i = 0; i < N; i++) {
      const x = p[3 * i]! - c.x, y = p[3 * i + 1]! - c.y, z = p[3 * i + 2]! - c.z, k = m[i]!;
      xx += k * (y * y + z * z);
      yy += k * (x * x + z * z);
      zz += k * (x * x + y * y);
      xy -= k * x * y;
      xz -= k * x * z;
      yz -= k * y * z;
    }
    const A = yy * zz - yz * yz, B = xz * yz - xy * zz, C = xy * yz - xz * yy;
    const det = xx * A + xy * B + xz * C;
    if (!(det > 1e-9)) return vec(0, 0, 0);
    return vec(
      (A * lx + B * ly + C * lz) / det,
      (B * lx + (xx * zz - xz * xz) * ly + (xy * xz - xx * yz) * lz) / det,
      (C * lx + (xy * xz - xx * yz) * ly + (xx * yy - xy * xy) * lz) / det);
  }

  /** How fast it turns as a whole about its middle, which moves at `u`. */
  private tumbling(c: Vec3, u: Vec3): Vec3 {
    const { p, v, m } = this;
    let lx = 0, ly = 0, lz = 0;
    for (let i = 0; i < N; i++) {
      const x = p[3 * i]! - c.x, y = p[3 * i + 1]! - c.y, z = p[3 * i + 2]! - c.z, k = m[i]!;
      const a = v[3 * i]! - u.x, b = v[3 * i + 1]! - u.y, d = v[3 * i + 2]! - u.z;
      lx += k * (y * d - z * b);
      ly += k * (z * a - x * d);
      lz += k * (x * b - y * a);
    }
    return this.turning(c, lx, ly, lz);
  }

  /** Slowed as by joints and flesh: towards moving all as one, which changes neither its flight nor, but for `roll`, its turning. */
  private calm(share: number, roll: number): void {
    const { p, v } = this;
    const c = this.middle(p), u = this.middle(v);
    const { x: wx, y: wy, z: wz } = this.tumbling(c, u);
    this.turns = Math.sqrt(wx * wx + wy * wy + wz * wz);
    const less = 1 - roll;
    for (let i = 0; i < N; i++) {
      const x = p[3 * i]! - c.x, y = p[3 * i + 1]! - c.y, z = p[3 * i + 2]! - c.z;
      v[3 * i]! += share * (u.x + wy * z - wz * y - v[3 * i]!) - less * (wy * z - wz * y);
      v[3 * i + 1]! += share * (u.y + wz * x - wx * z - v[3 * i + 1]!) - less * (wz * x - wx * z);
      v[3 * i + 2]! += share * (u.z + wx * y - wy * x - v[3 * i + 2]!) - less * (wx * y - wy * x);
    }
  }

  // ---- Shape ----

  /** Brings two joints `share` of the way to this distance. */
  private pull(i: number, j: number, want: number, share: number): void {
    const { p, w } = this;
    const x = p[3 * j]! - p[3 * i]!, y = p[3 * j + 1]! - p[3 * i + 1]!, z = p[3 * j + 2]! - p[3 * i + 2]!;
    const d = Math.sqrt(x * x + y * y + z * z);
    if (d < 1e-6) return;
    const k = (share * (d - want)) / (d * (w[i]! + w[j]!));
    const a = k * w[i]!, b = k * w[j]!;
    p[3 * i]! += a * x;
    p[3 * i + 1]! += a * y;
    p[3 * i + 2]! += a * z;
    p[3 * j]! -= b * x;
    p[3 * j + 1]! -= b * y;
    p[3 * j + 2]! -= b * z;
  }

  private shape(): void {
    const { p } = this;
    const give = lerp(0.6, 0.05, this.spent);
    for (const [i, j, lo, hi] of RANGES) {
      const x = p[3 * j]! - p[3 * i]!, y = p[3 * j + 1]! - p[3 * i + 1]!, z = p[3 * j + 2]! - p[3 * i + 2]!;
      const d2 = x * x + y * y + z * z;
      if (d2 < lo * lo) this.pull(i, j, lo, give);
      else if (d2 > hi * hi) this.pull(i, j, hi, give);
    }
    // A limb bent straight by the body turns the body the other way, and not both out of nothing.
    this.twist.fill(0);
    this.joints();
    const [tx, ty, tz] = this.twist as unknown as [number, number, number];
    if (Math.abs(tx) + Math.abs(ty) + Math.abs(tz) > 1e-5) {
      const c = this.middle(p), w = this.turning(c, tx, ty, tz);
      for (let i = 0; i < 3 * N; i += 3) {
        const x = p[i]! - c.x, y = p[i + 1]! - c.y, z = p[i + 2]! - c.z;
        p[i]! -= w.y * z - w.z * y;
        p[i + 1]! -= w.z * x - w.x * z;
        p[i + 2]! -= w.x * y - w.y * x;
      }
    }
    for (const [i, j, want] of BONES) this.pull(i, j, want, 1);
  }

  /** Moves joint `j` along a direction against joint `i`. */
  private shift(i: number, j: number, x: number, y: number, z: number, by: number): void {
    const { p, w, twist } = this;
    const k = by / (w[i]! + w[j]!);
    const ax = p[3 * j]! - p[3 * i]!, ay = p[3 * j + 1]! - p[3 * i + 1]!, az = p[3 * j + 2]! - p[3 * i + 2]!;
    twist[0]! += k * (ay * z - az * y);
    twist[1]! += k * (az * x - ax * z);
    twist[2]! += k * (ax * y - ay * x);
    const all = w[i]! + w[j]!, a = (-by * w[i]!) / all, b = (by * w[j]!) / all;
    p[3 * i]! += a * x;
    p[3 * i + 1]! += a * y;
    p[3 * i + 2]! += a * z;
    p[3 * j]! += b * x;
    p[3 * j + 1]! += b * y;
    p[3 * j + 2]! += b * z;
  }

  /** Limits that depend on which way the body faces: knees and elbows bend one way, thighs do not go far back. */
  private joints(): void {
    const { p } = this;
    // Lying there nothing pushes back: a leg caught at an odd angle stays so, quietly.
    const ease = 1 - this.spent;
    if (ease === 0) return;
    for (const [top, mid, end, sign, back, L] of LIMBS) {
      // To the rider's left, across hips or shoulders, and forward from there.
      let lx = p[3 * top]! - p[3 * top + 3]!, ly = p[3 * top + 1]! - p[3 * top + 4]!, lz = p[3 * top + 2]! - p[3 * top + 5]!;
      const l = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1;
      lx /= l;
      ly /= l;
      lz /= l;
      const mx = (p[3 * top]! + p[3 * top + 3]!) / 2, my = (p[3 * top + 1]! + p[3 * top + 4]!) / 2, mz = (p[3 * top + 2]! + p[3 * top + 5]!) / 2;
      // Up the spine: away from the waist for shoulders, towards it for hips.
      const u = top === J.hip ? 1 : -1;
      const ux = u * (p[3]! - mx), uy = u * (p[4]! - my), uz = u * (p[5]! - mz);
      let fx = ly * uz - lz * uy, fy = lz * ux - lx * uz, fz = lx * uy - ly * ux;
      const f = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1;
      fx /= f;
      fy /= f;
      fz /= f;
      for (let s = 0; s < 2; s++) {
        const a = 3 * (top + s), b = 3 * (mid + s), c = 3 * (end + s);
        const behind = (p[b]! - p[a]!) * fx + (p[b + 1]! - p[a + 1]!) * fy + (p[b + 2]! - p[a + 2]!) * fz;
        if (behind < back) this.shift(top + s, mid + s, fx, fy, fz, 0.1 * ease * (back - behind));
        const way = s ? -1 : 1;
        const inward = way * ((p[b]! - p[a]!) * lx + (p[b + 1]! - p[a + 1]!) * ly + (p[b + 2]! - p[a + 2]!) * lz);
        if (inward < -0.35 * L) this.shift(top + s, mid + s, way * lx, way * ly, way * lz, 0.1 * ease * (-0.35 * L - inward));
        // The front of a limb: at right angles to it and to the line across.
        const dx = (p[c]! - p[a]!) / L, dy = (p[c + 1]! - p[a + 1]!) / L, dz = (p[c + 2]! - p[a + 2]!) / L;
        const gx = sign * (dy * lz - dz * ly), gy = sign * (dz * lx - dx * lz), gz = sign * (dx * ly - dy * lx);
        const g = Math.sqrt(gx * gx + gy * gy + gz * gz);
        if (g < 0.3) continue;
        const bent = ((p[b]! - (p[a]! + p[c]!) / 2) * gx + (p[b + 1]! - (p[a + 1]! + p[c + 1]!) / 2) * gy + (p[b + 2]! - (p[a + 2]! + p[c + 2]!) / 2) * gz) / g;
        if (bent < 0) {
          const by = -0.4 * ease * bent * Math.min(1, (g - 0.3) * 2);
          this.shift(end + s, mid + s, gx / g, gy / g, gz / g, by);
          this.shift(top + s, mid + s, gx / g, gy / g, gz / g, by);
        }
      }
    }
  }

  // ---- Contacts ----

  private wall(i: number, n: Vec3, at: number, friction: number, most: number, bike: Vec3 | null = null): void {
    const { v } = this;
    const closing = -((v[3 * i]! - (bike?.x ?? 0)) * n.x + (v[3 * i + 1]! - (bike?.y ?? 0)) * n.y + (v[3 * i + 2]! - (bike?.z ?? 0)) * n.z);
    this.walls.push({ i, nx: n.x, ny: n.y, nz: n.z, at, friction, most, pushed: 0, closing, bike });
  }

  private meetGround(): void {
    const { p, v, r, clear, ground } = this;
    for (let i = 0; i < N; i++) {
      const x = p[3 * i]!, y = p[3 * i + 1]!, z = p[3 * i + 2]!;
      const vx = v[3 * i]!, vy = v[3 * i + 1]!, vz = v[3 * i + 2]!;
      const far = Math.sqrt(vx * vx + vy * vy + vz * vz) * DT;
      if (clear[i]! > 0) {
        // Ground rises no steeper than about one to one.
        if (clear[i]! > 2 * far) continue;
      }
      const nx = x + vx * DT, nz = z + vz * DT;
      const h = ground.height(nx, nz);
      const gap = y - h - r[i]!;
      if (gap > 0.3 + far) {
        clear[i] = gap - 0.2;
        continue;
      }
      clear[i] = 0;
      const n = ground.normal(nx, nz);
      const level = nx * n.x + h * n.y + nz * n.z + r[i]!;
      const now = x * n.x + y * n.y + z * n.z;
      if (now + (vx * n.x + vy * n.y + vz * n.z) * DT > level + 0.02) continue;
      // Already in the ground, as after a clumsy start: out again gently.
      this.wall(i, n, Math.min(level, Math.max(now + 0.004, level - 0.08)), TUNING.fall.friction[ground.surface(nx, nz)], Infinity);
    }
  }

  /** A rider pressed against a wall as they come off has arms reaching into it: folds them up in front of it. */
  private comeOut(): void {
    const { solids } = this.ground;
    if (!solids) return;
    const { p, r } = this;
    const c = this.middle(p);
    for (const s of solids.near(c.x, c.z)) {
      if (OBSTACLES.materials[s.kind].hold < Infinity || distanceTo(s, c.x, c.y, c.z) > 1.3) continue;
      for (let i = 0; i < N; i++) {
        const deep = r[i]! - distanceTo(s, p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!);
        if (deep <= 0) continue;
        const n = outwards(), by = Math.min(0.05, deep);
        p[3 * i]! += by * n.x;
        p[3 * i + 1]! += by * n.y;
        p[3 * i + 2]! += by * n.z;
      }
    }
  }

  /** A body flung into something light goes through it, and is slower for it. */
  private breaks(s: Solid, breakage: Breakage): boolean {
    if (breakage.stage(s.thing!) === 2) return true;
    for (let i = 0; i < N; i++) {
      const way = this.get(this.v, i);
      const hit = sweep(s, this.get(this.p, i), way, this.r[i]!);
      const lost = hit && smash(breakage, s, way, hit.normal, 0.6 * this.weight);
      if (!lost) continue;
      const slower = clamp(-dot(this.middle(this.v), hit.normal), 0, lost);
      for (let j = 0; j < N; j++) {
        this.v[3 * j]! += slower * hit.normal.x;
        this.v[3 * j + 1]! += slower * hit.normal.y;
        this.v[3 * j + 2]! += slower * hit.normal.z;
      }
      return true;
    }
    return false;
  }

  private meetSolids(): void {
    const { solids } = this.ground;
    if (!solids) return;
    const { p, v, r } = this;
    const c = this.middle(p), u = this.middle(v);
    const reach = 1.3 + 2 * length(u) * DT;
    const near = solids.near(c.x, c.z);
    for (let k = 0; k < near.length; k++) {
      const s = near[k]!;
      if (distanceTo(s, c.x, c.y, c.z) > reach) continue;
      if (s.thing !== undefined && solids.breakage && this.breaks(s, solids.breakage)) continue;
      const material = OBSTACLES.materials[s.kind];
      const soft = material.hold < Infinity;
      let touching = 0;
      const from = this.walls.length;
      for (let i = 0; i < N; i++) {
        const at = this.get(p, i), way = this.get(v, i);
        const hit = sweep(s, at, way, r[i]!);
        if (!hit) continue;
        if (s.glass !== undefined && hit.normal.y < 0.5) solids.breakage?.shatter?.(s, at, -dot(way, hit.normal));
        if (this.time < 0.4 && s.top < this.overTop + 0.1 && hit.normal.y < 0.7) {
          const climb = Math.min(s.top + r[i]! - at.y, TUNING.fall.hit.climb * DT);
          if (climb > 0) this.wall(i, UP, at.y + climb, 0.1, Infinity);
          continue;
        }
        const now = dot(at, hit.normal);
        const level = hit.start < 0 ? now + Math.min(soft ? 0 : 0.005, -hit.start) : now + dot(way, hit.normal) * hit.t;
        const deep = Math.max(0, -hit.start);
        this.wall(i, hit.normal, level, material.friction + 0.2, soft ? (material.hold + material.harder * deep) * DT * DT * this.w[i]! : Infinity);
        touching++;
      }
      // The strength of something soft is shared by all that lean on it.
      if (soft) for (let i = from; i < this.walls.length; i++) this.walls[i]!.most /= touching;
      // The middles of arms and legs, against edges.
      for (const [i, j, thick] of BETWEEN) {
        const a = this.get(p, i), b = this.get(p, j);
        const at = scale(add(a, b), 0.5);
        const d = distanceTo(s, at.x, at.y, at.z) - thick;
        if (d > 0 || soft) continue;
        const n = outwards();
        const by = Math.min(0.005, -d);
        this.wall(i, n, dot(a, n) + by, material.friction, 0.01);
        this.wall(j, n, dot(b, n) + by, material.friction, 0.01);
      }
    }
  }

  private meetBike(): void {
    const { p, v, r, off, body } = this;
    const c = this.middle(p);
    if (this.crawling) return;
    const thrown = (this.kind === 'over the bars' || this.kind === 'high side') && this.time < 0.8;
    if (length(sub(c, body.position)) > 2.2) {
      off.fill(1);
      return;
    }
    for (let i = 0; i < N; i++) {
      const at = this.get(p, i);
      const arm = sub(at, body.position);
      const l = body.local(arm);
      let near = Infinity;
      let n = UP;
      for (const [mid, half] of HULL) {
        const x = l.x - mid[0], y = l.y - mid[1], z = l.z - mid[2];
        const a = Math.abs(x) - half[0], b = Math.abs(y) - half[1], e = Math.abs(z) - half[2];
        const ox = Math.max(0, a), oy = Math.max(0, b), oz = Math.max(0, e);
        const out = Math.sqrt(ox * ox + oy * oy + oz * oz);
        const d = (out > 0 ? out : Math.max(a, b, e)) - ROUND - r[i]!;
        if (d >= near) continue;
        near = d;
        n = out > 0 ? vec((ox / out) * Math.sign(x), (oy / out) * Math.sign(y), (oz / out) * Math.sign(z))
          : a >= b && a >= e ? vec(Math.sign(x) || 1, 0, 0) : b >= e ? vec(0, Math.sign(y) || 1, 0) : vec(0, 0, Math.sign(z) || 1);
      }
      for (const w of body.wheels) {
        // A wheel is a disc: round the axle, and thin.
        const x = l.x - w.at.x, y = l.y - w.at.y, z = l.z - w.at.z;
        const d2 = Math.sqrt(y * y + z * z), a = d2 - w.radius + 0.05, b = Math.abs(x) - 0.01;
        const oa = Math.max(0, a), ob = Math.max(0, b), out = Math.sqrt(oa * oa + ob * ob);
        const d = (out > 0 ? out : Math.max(a, b)) - 0.05 - r[i]!;
        if (d >= near) continue;
        near = d;
        const [ra, rb] = out > 0 ? [oa / out, ob / out] : a > b ? [1, 0] : [0, 1];
        n = vec(rb * (Math.sign(x) || 1), (ra * y) / (d2 || 1), (ra * z) / (d2 || 1));
      }
      if (!off[i]) {
        // Legs come out from under it first, and one thrown clear of it is clear of all of it.
        if (near > (thrown || i >= J.knee || i === J.hip || i === J.hip + 1 ? 0.3 : 0.05)) off[i] = 1;
        continue;
      }
      if (near > 0.1) continue;
      const world = rotate(body.orientation, n);
      const speed = body.speedAt(arm);
      const now = dot(at, world);
      const moved = dot(speed, world) * DT;
      if (now + dot(this.get(v, i), world) * DT > now - near + moved) continue;
      this.wall(i, world, near > 0 ? now - near + moved : now + moved + Math.min(0.004, -near), 0.35, SQUEEZE * DT * DT * this.w[i]!, speed);
    }
  }

  private keepOut(): void {
    const { p, walls } = this;
    for (let k = 0; k < walls.length; k++) {
      const c = walls[k]!, i = 3 * c.i;
      const short = c.at - (p[i]! * c.nx + p[i + 1]! * c.ny + p[i + 2]! * c.nz);
      const by = clamp(short, -c.pushed, c.most - c.pushed);
      if (by === 0) continue;
      c.pushed += by;
      p[i]! += by * c.nx;
      p[i + 1]! += by * c.ny;
      p[i + 2]! += by * c.nz;
    }
  }

  /** Speed after a contact: none of it from being put right, and what friction leaves along it. */
  private rub(c: Wall, carried: number): void {
    const { v, m, body } = this;
    const i = 3 * c.i;
    const b = c.bike;
    let x = v[i]! - (b?.x ?? 0), y = v[i + 1]! - (b?.y ?? 0), z = v[i + 2]! - (b?.z ?? 0);
    let vn = x * c.nx + y * c.ny + z * c.nz;
    x -= vn * c.nx;
    y -= vn * c.ny;
    z -= vn * c.nz;
    const back = c.closing > 1.5 && c.most === Infinity ? TUNING.fall.bounce * c.closing : 0;
    vn = c.most === Infinity ? clamp(vn, Math.min(vn, 0), back) : vn;
    if (back > vn) vn = back;
    const slide = Math.sqrt(x * x + y * y + z * z);
    const keep = slide > 1e-9 ? Math.max(0, 1 - (carried * c.friction * c.pushed) / DT / slide) : 0;
    const nx = x * keep + vn * c.nx + (b?.x ?? 0), ny = y * keep + vn * c.ny + (b?.y ?? 0), nz = z * keep + vn * c.nz + (b?.z ?? 0);
    if (b && !this.alone) {
      const push = scale(vec(c.nx, c.ny, c.nz), (-c.pushed / DT) * m[c.i]!);
      body.kick(sub(this.get(this.p, c.i), body.position), add(push, scale(vec(x * (1 - keep), y * (1 - keep), z * (1 - keep)), m[c.i]!)));
    }
    v[i] = nx;
    v[i + 1] = ny;
    v[i + 2] = nz;
    // Sliding along, the whole body is slowed and not just the part that touches: it lies down rather than trips.
    const flat = b ? 0 : TUNING.fall.lie[this.kind === 'low side' ? 0 : 1]! * smoothstep(0.3, 2, slide) * (1 - keep);
    if (flat === 0) return;
    const part = (flat * m[c.i]!) / this.weight;
    v[i]! += flat * x;
    v[i + 1]! += flat * y;
    v[i + 2]! += flat * z;
    for (let k = 0; k < N; k++) {
      v[3 * k]! -= part * x;
      v[3 * k + 1]! -= part * y;
      v[3 * k + 2]! -= part * z;
    }
  }
}

/** Fastest a joint moves against the whole rider, m/s: flying about, and lying there. */
const FLAIL = [14, 0.25];

/** Most force between the bike and one joint, N: a rider caught between bike and ground is not a jack. */
const SQUEEZE = 6000;

/** Slower than this all over, m/s, for this long, s, is lying still. */
const SLOW = 0.12;
const BACK = mirrored(POSES.back), FRONT = mirrored(POSES.front), SIDE = mirrored(POSES.side);
/** Places in a pose that go round in a long flight, when in the round, rad, and how far, m. */
const FLAILS = [[1, 0, 0.05], [3, 0.4, 0.13], [2, 2.6, 0.05], [4, 3, 0.13], [5, 1, 0.05], [7, 0.2, 0.09], [6, 4.1, 0.05], [8, 3.3, 0.09]] as const;
const REST = 0.25;

/** Top, middle and end joint, which way the middle one bends (1 = forward), how far back the first bone goes, m, and the length of both. */
const LIMBS: readonly (readonly [number, number, number, number, number, number])[] = [
  [J.hip, J.knee, J.foot, 1, -0.12, BODY.thigh + BODY.shin],
  [J.shoulder, J.elbow, J.hand, -1, -0.2, BODY.upperArm + BODY.foreArm],
];
const BETWEEN: readonly (readonly [number, number, number])[] = [0, 1].flatMap((s) => [
  [J.hip + s, J.knee + s, 0.07], [J.knee + s, J.foot + s, 0.055], [J.shoulder + s, J.elbow + s, 0.05], [J.elbow + s, J.hand + s, 0.045],
] as const);

/** Follows a ball through the tick: where it first touches, or null. `start` is the room it has now. */
function sweep(s: Solid, at: Vec3, v: Vec3, radius: number): { normal: Vec3; t: number; start: number } | null {
  let d = distanceTo(s, at.x, at.y, at.z) - radius;
  const fast = length(v);
  if (d > fast * DT) return null;
  const start = d;
  let t = 0;
  for (let i = 0; i < 12 && d > 0.001; i++) {
    t += Math.max(d, 0.002) / fast;
    if (t >= DT) return null;
    d = distanceTo(s, at.x + v.x * t, at.y + v.y * t, at.z + v.z * t) - radius;
  }
  return { normal: outwards(), t, start };
}

// ---- The bike ---------------------------------------------------------------

interface Point { at: Vec3; radius: number; wheel: number }
interface Touch {
  arm: Vec3;
  n: Vec3;
  room: number;
  depth: number;
  friction: number;
  /** Along this it rolls. */
  roll: Vec3 | null;
  rolls: number;
  bounce: number;
  push: number;
  rub: Vec3;
  most: number;
}

/** A bike without its rider: one rigid body. */
export class BikeBody {
  position: Vec3;
  velocity: Vec3;
  orientation: Quat;
  /** World axes. */
  spin: Vec3;
  resting = false;
  readonly wheels: { at: Vec3; radius: number; omega: number; angle: number; compression: number; grounded: boolean; touching: boolean; axis: Vec3; mount: Vec3 }[];
  private readonly mass: number;
  private readonly inertia: Vec3;
  /** From the point on the ground under the seat to the bike's centre of mass, in bike axes. */
  private readonly centre: Vec3;
  private readonly points: Point[] = [];
  /** From that point up to the seated centre of mass, which wheels are given from. */
  private readonly high: Vec3;
  private slow = 0;
  private nudges = 0;

  /** It never turns faster than `most`, rad/s, nor is it thrown up faster than `rise`, m/s. */
  constructor(s: Separation, private readonly most = TUNING.fall.spin, private readonly rise = Infinity) {
    this.position = s.bikePosition;
    this.velocity = s.bikeVelocity;
    this.orientation = s.orientation;
    this.spin = s.spin;
    this.mass = s.spec.mass;
    this.high = vec(0, s.spec.comHeight, 0);
    this.centre = sub(this.high, s.seat);
    const g = TUNING.chassis.gyration, wb = s.spec.wheelbase;
    this.inertia = vec(this.mass * (g.pitch * wb) ** 2, this.mass * (g.yaw * wb) ** 2, this.mass * (g.roll * wb) ** 2);
    this.wheels = [s.front, s.rear].map((w) => ({
      radius: w.radius, omega: w.omega, angle: 0, compression: w.compression, grounded: false, touching: false, axis: w.axis, mount: w.mount, at: vec(0, 0, 0),
    }));
    this.placeWheels();
    const on = (x: number, y: number, z: number, radius: number) => this.points.push({ at: sub(vec(x, y, z), this.centre), radius, wheel: -1 });
    for (const x of [-1, 1]) {
      on(0.38 * x, 1.12, 0.36, 0.04);
      on(0.24 * x, 0.36, -0.1, 0.03);
      on(0.13 * x, 0.82, 0.25, 0.07);
      on(0.1 * x, 0.85, -0.6, 0.06);
    }
    on(0, 0.94, -0.85, 0.05);
    on(0, 0.98, 0.52, 0.09);
    on(0, 0.95, -0.2, 0.07);
    on(0, 0.33, 0.1, 0.07);
    for (let w = 0; w < 2; w++) for (let k = 0; k < 9; k++) this.points.push({ at: vec(0, 0, 0), radius: TUBE, wheel: w });
  }

  private placeWheels(): void {
    for (const w of this.wheels) w.at = add(addScaled(w.mount, w.axis, w.compression), this.high);
  }

  /** From the bike's centre of mass to a point of the bike, given as in STANCE; world axes. */
  arm(at: Vec3): Vec3 {
    return rotate(this.orientation, sub(at, this.centre));
  }
  local(arm: Vec3): Vec3 {
    return add(unrotate(this.orientation, arm), this.centre);
  }
  speedAt(arm: Vec3): Vec3 {
    return add(this.velocity, cross(this.spin, arm));
  }
  private turned(v: Vec3): Vec3 {
    const l = unrotate(this.orientation, v), I = this.inertia;
    return rotate(this.orientation, vec(l.x / I.x, l.y / I.y, l.z / I.z));
  }
  kick(arm: Vec3, impulse: Vec3): void {
    if (this.resting) {
      if (length(impulse) < 12) return;
      this.resting = false;
      this.slow = 0;
    }
    this.velocity = addScaled(this.velocity, impulse, 1 / this.mass);
    this.spin = add(this.spin, this.turned(cross(arm, impulse)));
  }
  /** Takes this much out of its movement, J. */
  lose(energy: number): void {
    const moving = 0.5 * this.mass * dot(this.velocity, this.velocity) + this.turningEnergy;
    const keep = moving > 0 ? Math.sqrt(Math.max(0, 1 - energy / moving)) : 0;
    this.velocity = scale(this.velocity, keep);
    this.spin = scale(this.spin, keep);
  }
  get turningEnergy(): number {
    const s = unrotate(this.orientation, this.spin), I = this.inertia;
    return 0.5 * (I.x * s.x ** 2 + I.y * s.y ** 2 + I.z * s.z ** 2);
  }
  get energy(): number {
    return this.mass * (0.5 * dot(this.velocity, this.velocity) + G * this.position.y) + this.turningEnergy;
  }

  /** One tick; returns the hardest knock, m/s. */
  step(ground: Ground): number {
    const F = TUNING.fall;
    const before = this.energy;
    this.velocity = addScaled(this.velocity, UP, -G * DT);
    this.tumble();
    for (const w of this.wheels) w.grounded = w.touching = false;
    const touches = this.touching(ground);
    let hardest = 0;
    for (const t of touches) {
      const closing = -dot(this.speedAt(t.arm), t.n) - t.room;
      hardest = Math.max(hardest, closing);
      t.bounce = closing > 1.5 && t.most === Infinity ? F.bounce * closing : 0;
    }
    if (touches.length > 0) {
      const eased = touches.map((t) => this.response(t.arm, t.n));
      for (let pass = 0; pass < 10; pass++)
        for (let k = 0; k < touches.length; k++) {
          const t = touches[k]!;
          const v = this.speedAt(t.arm);
          const vn = dot(v, t.n);
          const total = clamp(t.push + (t.bounce - t.room - vn) / eased[k]!, 0, t.most);
          if (total !== t.push) this.kick(t.arm, scale(t.n, total - t.push));
          t.push = total;
          if (total === 0 && t.rub.x === 0 && t.rub.y === 0 && t.rub.z === 0) continue;
          const now = this.speedAt(t.arm);
          const slide = addScaled(now, t.n, -dot(now, t.n));
          const fast = length(slide);
          if (fast < 1e-7) continue;
          let rub = addScaled(t.rub, slide, -1 / this.response(t.arm, scale(slide, 1 / fast)));
          if (t.roll) {
            // A wheel holds sideways and gives way along.
            const along = dot(rub, t.roll), most = t.friction * t.rolls * total;
            rub = addScaled(rub, t.roll, clamp(along, -most, most) - along);
          }
          const size = length(rub), most = t.friction * total;
          if (size > most) rub = scale(rub, most / size);
          this.kick(t.arm, sub(rub, t.rub));
          t.rub = rub;
        }
      this.spin = scale(this.spin, Math.exp(-F.tumble * DT));
    }
    const rate = length(this.spin);
    if (rate > this.most) this.spin = scale(this.spin, this.most / rate);
    if (this.velocity.y > this.rise) this.velocity = vec(this.velocity.x, this.rise, this.velocity.z);
    this.position = addScaled(this.position, this.velocity, DT);
    this.orientation = normalizeQuat(multiply(quatFromVector(scale(this.spin, DT)), this.orientation));
    this.roll(touches);

    let deepest: Touch | null = null;
    for (const t of touches) if (t.most === Infinity && t.depth > (deepest?.depth ?? 0.004)) deepest = t;
    if (deepest) this.position = addScaled(this.position, deepest.n, Math.min(0.005, 0.2 * (deepest.depth - 0.004)));
    const extra = this.energy - before;
    if (extra > 0) this.lose(extra);
    const quiet = touches.length > 1 && length(this.velocity) < 0.1 && length(this.spin) < 0.2;
    this.slow = quiet ? this.slow + DT : 0;
    const up = rotate(this.orientation, UP), leans = rotate(this.orientation, vec(1, 0, 0));
    if (this.slow > REST && up.y > 0.8 && this.nudges < 4) {
      // Nobody holds it: caught standing against something, it falls to the side it leans to.
      this.nudges++;
      this.slow = 0;
      this.spin = add(this.spin, scale(rotate(this.orientation, vec(0, 0, 1)), leans.y < 0 ? -TUNING.fall.hit.nudge : TUNING.fall.hit.nudge));
    }
    if (this.slow > REST) {
      this.resting = true;
      this.velocity = this.spin = vec(0, 0, 0);
      for (const w of this.wheels) w.omega = 0;
    }
    return hardest;
  }

  private response(arm: Vec3, dir: Vec3): number {
    return 1 / this.mass + dot(cross(this.turned(cross(arm, dir)), arm), dir);
  }

  /** A body that is not round turns unevenly, but never gains from it. */
  private tumble(): void {
    const s = unrotate(this.orientation, this.spin), I = this.inertia;
    const next = vec(
      s.x - (DT * (I.z - I.y) * s.y * s.z) / I.x, s.y - (DT * (I.x - I.z) * s.z * s.x) / I.y, s.z - (DT * (I.y - I.x) * s.x * s.y) / I.z);
    const had = I.x * s.x ** 2 + I.y * s.y ** 2 + I.z * s.z ** 2, has = I.x * next.x ** 2 + I.y * next.y ** 2 + I.z * next.z ** 2;
    const k = has > had ? Math.sqrt(had / has) : 1;
    this.spin = rotate(this.orientation, scale(next, k));
  }

  /** Wheels run on, are taken along by the ground and wind down; the springs let go. */
  private roll(touches: Touch[]): void {
    const ahead = rotate(this.orientation, vec(0, 0, 1));
    for (const w of this.wheels) {
      if (w.grounded) w.omega += (dot(this.velocity, ahead) / w.radius - w.omega) * (1 - Math.exp(-12 * DT));
      else w.omega *= Math.exp(-(w.touching ? 3 : 0.35) * DT);
      w.angle = (w.angle + w.omega * DT) % (2 * Math.PI);
      if (!w.touching && touches.length === 0) w.compression = Math.max(0, w.compression - 1.2 * DT);
    }
    this.placeWheels();
  }

  private touching(ground: Ground): Touch[] {
    const out: Touch[] = [];
    const { position: c, orientation: q } = this;
    const F = TUNING.fall;
    const speed = length(this.velocity) + 1.2 * length(this.spin);
    const axle = rotate(q, vec(1, 0, 0));
    const floor = c.y - ground.height(c.x, c.z);
    const low = floor < 1.6 + 3 * speed * DT;
    const { solids } = ground;
    const near: Solid[] = [];
    if (solids) for (const s of solids.near(c.x, c.z)) if (distanceTo(s, c.x, c.y, c.z) < 1.5 + speed * DT) near.push(s);
    if (!low && near.length === 0) return out;
    const flat = low ? ground.normal(c.x, c.z) : UP;
    // Round each rim: the lowest point first, then evenly.
    const rim = this.wheels.map((w) => {
      const down = addScaled(scale(flat, -1), axle, dot(flat, axle));
      const first = unit(down, rotate(q, vec(0, -1, 0)));
      return { w, first, second: cross(axle, first), hub: this.arm(w.at) };
    });
    // Upside down it does not stand on both bar ends: they turn and give, and it goes over to its side.
    const over = clamp(1 + rotate(q, UP).y, 0.1, 1);
    let n = 0;
    for (const pt of this.points) {
      let arm: Vec3;
      if (pt.wheel < 0) arm = rotate(q, pt.at.y > 0 ? vec(pt.at.x * over, pt.at.y, pt.at.z) : pt.at);
      else {
        const r = rim[pt.wheel]!, [cos, sin] = ROUND_RIM[n++ % ROUND_RIM.length]!;
        arm = add(r.hub, add(scale(r.first, cos * (r.w.radius - TUBE)), scale(r.second, sin * (r.w.radius - TUBE))));
      }
      const p = add(c, arm);
      const v = this.speedAt(arm);
      const wheel = pt.wheel < 0 ? null : this.wheels[pt.wheel]!;
      const touch = (normal: Vec3, gap: number, friction: number, most: number) => {
        const side = Math.abs(dot(axle, normal));
        if (wheel) {
          wheel.touching = true;
          // One that lies on its side does not carry anything.
          if (side < 0.6) wheel.grounded = true;
        }
        out.push({
          arm: addScaled(arm, normal, -pt.radius), n: normal, room: Math.max(0, gap) / DT, depth: -gap, friction,
          roll: wheel ? unit(cross(axle, normal), vec(0, 0, 0)) : null, rolls: lerp(F.rolling, 1, smoothstep(0.55, 0.95, side)),
          bounce: 0, push: 0, rub: vec(0, 0, 0), most,
        });
      };
      if (low && p.y - pt.radius - (c.y - floor) < 0.9 + speed * DT) {
        const h = ground.height(p.x, p.z);
        if (p.y - pt.radius - h < 0.06 + 2 * length(v) * DT) {
          const nn = ground.normal(p.x, p.z);
          const gap = (p.y - h) * nn.y - pt.radius;
          if (gap < -dot(v, nn) * DT + 0.002) touch(nn, gap, F.bikeFriction[ground.surface(p.x, p.z)], Infinity);
        }
      }
      for (const s of near) {
        const hit = sweep(s, p, v, pt.radius);
        if (!hit) continue;
        const m = OBSTACLES.materials[s.kind];
        if (s.glass !== undefined && hit.normal.y < 0.5) solids!.breakage?.shatter?.(s, p, -dot(v, hit.normal));
        if (s.thing !== undefined && solids!.breakage) {
          if (solids!.breakage.stage(s.thing) === 2) continue;
          const lost = smash(solids!.breakage, s, v, hit.normal, 0.7 * this.mass);
          if (lost) {
            // No more than it was going as a whole: spin is left alone.
            this.velocity = addScaled(this.velocity, hit.normal, clamp(-dot(this.velocity, hit.normal), 0, lost));
            continue;
          }
        }
        touch(hit.normal, hit.start > 0 ? -dot(v, hit.normal) * hit.t : hit.start, m.friction, (m.hold + m.harder * Math.max(0, -hit.start)) * DT);
      }
    }
    return out;
  }
}

const TUBE = 0.05;
const ROUND_RIM: readonly (readonly [number, number])[] = [
  [1, 0], [0.9239, 0.3827], [0.9239, -0.3827], [0.5, 0.866], [0.5, -0.866], [-0.2588, 0.9659], [-0.2588, -0.9659], [-0.866, 0.5], [-0.866, -0.5],
];
