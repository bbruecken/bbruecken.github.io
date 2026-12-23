import type { Quat, RiderInput, Vec3 } from '../contracts/bike.ts';
import { add, addScaled, clamp, cross, dot, rotate, scale, sub, unrotate, vec } from './math.ts';
import { TUNING } from './tuning.ts';

type Axis = 'x' | 'y' | 'z';
const AXES: readonly Axis[] = ['x', 'y', 'z'];
const T = TUNING.rider;
const G = TUNING.gravity;

/**
 * The rider: a mass held to the bike by springy, damped arms and legs of
 * limited strength and reach. Whatever pushes the rider pushes back on the bike
 * at the same point, so preload, pop, soaked-up landings and weight transfer
 * follow from the motion. Muscles act only by moving `aim`, the place the limbs
 * pull towards, and that motion is limited in speed and in power.
 *
 * Offsets are in bike axes, from the resting attack position.
 */
export class RiderBody {
  position: Vec3 = vec(0, 0, 0);
  velocity: Vec3 = vec(0, 0, 0);
  offset: Vec3 = vec(0, 0, 0);
  /** Total energy the muscles have put in since the last reset, J. */
  work = 0;
  private aim: Vec3 = vec(0, 0, 0);
  private limp = false;
  private readonly mass: number;
  /** Resting place, from the bike's own centre of mass. */
  private readonly home: Vec3;

  constructor(mass: number, home: Vec3) {
    this.mass = mass;
    this.home = home;
  }

  reset(bikePosition: Vec3, q: Quat): void {
    this.position = add(bikePosition, rotate(q, this.home));
    this.velocity = vec(0, 0, 0);
    this.offset = vec(0, 0, 0);
    this.aim = vec(0, 0, 0);
    this.work = 0;
    this.limp = false;
  }

  /** Knocked off balance: the limbs hold on only loosely and do no more work. */
  goLimp(): void {
    this.limp = true;
  }

  /** Force on the rider, in world axes. The bike gets the opposite at the rider's position. */
  step(input: RiderInput, dt: number, q: Quat, bikePosition: Vec3, bikeVelocity: Vec3, spinWorld: Vec3): Vec3 {
    const arm = sub(this.position, bikePosition);
    this.offset = sub(unrotate(q, arm), this.home);
    const rate = unrotate(q, sub(sub(this.velocity, bikeVelocity), cross(spinWorld, arm)));
    if (!this.limp) this.moveAim(input, dt);

    const force = vec(0, 0, 0);
    for (const i of AXES) {
      const limb = T.limbs[i];
      const spring = this.spring(i, this.offset[i]);
      const [down, up] = this.limits(i);
      force[i] = clamp(spring - this.hold * limb.damping * rate[i], down, up) + this.stop(i, this.offset[i], rate[i]);
    }
    return rotate(q, force);
  }

  integrate(force: Vec3, dt: number, airborne: boolean): void {
    this.velocity = addScaled(this.velocity, force, dt / this.mass);
    this.position = addScaled(this.position, this.velocity, dt);
    if (airborne) this.position = add(this.position, vec(0, 0.5 * G * dt * dt, 0));
  }

  /** Energy stored in the limbs, J. */
  get stored(): number {
    let e = 0;
    for (const i of AXES) {
      const limb = T.limbs[i];
      const s = this.offset[i];
      const k = limb.stiffness * this.hold;
      const [down, up] = this.limits(i);
      const support = this.support(i);
      // The spring's pull is linear until it reaches the limit of strength.
      const middle = this.aim[i] + support / k;
      const pull = k * (middle - s);
      const limit = pull > 0 ? up : -down;
      e += Math.abs(pull) <= limit ? pull ** 2 / (2 * k) : (limit * Math.abs(pull)) / k - limit ** 2 / (2 * k);
      const [lo, hi] = limb.reach;
      e += 0.5 * T.stopStiffness * Math.max(0, lo - s, s - hi) ** 2;
    }
    return e;
  }

  private get hold(): number {
    return this.limp ? T.limpHold : 1;
  }
  /** The legs carry the rider's weight without being asked. */
  private support(i: Axis): number {
    return i === 'y' && !this.limp ? this.mass * G : 0;
  }
  private limits(i: Axis): readonly [number, number] {
    const [down, up] = T.limbs[i].strength;
    return [down * this.hold, up * this.hold];
  }
  private spring(i: Axis, s: number): number {
    const [down, up] = this.limits(i);
    return clamp(this.support(i) + T.limbs[i].stiffness * this.hold * (this.aim[i] - s), down, up);
  }
  /** End of reach: seat, tank, straight arms. Pushes back but never pulls. */
  private stop(i: Axis, s: number, rate: number): number {
    const [lo, hi] = T.limbs[i].reach;
    if (s < lo) return Math.max(0, T.stopStiffness * (lo - s) - T.stopDamping * rate);
    if (s > hi) return Math.min(0, T.stopStiffness * (hi - s) - T.stopDamping * rate);
    return 0;
  }

  private moveAim(input: RiderInput, dt: number): void {
    const { leanForward: lean, leanSide } = input;
    const wanted = vec(
      leanSide * T.reachSide,
      lean < 0 ? lean * T.crouch : lean * T.rise,
      lean * (lean < 0 ? T.reachBack : T.reachForward),
    );
    const move = vec(0, 0, 0);
    let power = 0;
    for (const i of AXES) {
      const speed = clamp((wanted[i] - this.aim[i]) * T.quickness, -T.limbs[i].speed, T.limbs[i].speed);
      move[i] = speed;
      power += this.spring(i, this.offset[i]) * speed;
    }
    const share = power > T.maxPower ? T.maxPower / power : 1;
    this.work += Math.max(0, power * share) * dt;
    this.aim = addScaled(this.aim, scale(move, share), dt);
  }

  kinetic(): number {
    return 0.5 * this.mass * dot(this.velocity, this.velocity);
  }
}
