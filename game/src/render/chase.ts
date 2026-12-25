import type { Ground, SolidKind, Solids, Vec3 } from '../contracts/bike.ts';
import { distanceTo } from '../sim/obstacles.ts';

export interface ChaseSubject {
  position: Vec3;
  velocity: Vec3;
  /** The way the bike points; only used when it is hardly moving. */
  forward: Vec3;
  /** On the ground and the right way up, so `forward` means something. */
  settled: boolean;
  /** After a crash `position` is the rider's, off the bike, and this is where that is. */
  bike?: Vec3 | null;
  /** From `feel.ts`: closer or lower, and how far to the left of the bike to look, m. */
  back?: number;
  rise?: number;
  swing?: number;
}

/** What it does not look through. */
const BLOCKS = new Set<SolidKind>(['building', 'wall', 'container', 'stand', 'car', 'skip']);
/** After a fall there is time to look for a clear view, so these count as well; not what one sees through or over. */
const HIDES = new Set<SolidKind>([...BLOCKS, 'tree', 'rock', 'pole', 'gate', 'tent', 'sign', 'bale', 'tyres', 'barrier', 'planter']);
/** Ways round a fallen rider to look from, rad from behind. */
const AROUND = [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2, Math.PI] as const;
/** Closest the camera and its line of sight come to the ground, m. */
const CLEARANCE = 0.6;

const AXES = ['x', 'y', 'z'] as const;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Chase camera. It follows where the bike is going, never how the bike is
 * turned, so a flip or a whip happens in front of a steady picture.
 */
export class ChaseCamera {
  eye: Vec3 = { x: 0, y: 3, z: -6 };
  target: Vec3 = { x: 0, y: 1, z: 0 };
  private heading = 0;
  private distance = 5;
  private nearer = 0;
  private rise = 0;
  /** Height of the point being watched, smoothed to take the bumps out. */
  private level = 0;
  /** 0 to 1: how far it has gone over to watching a fallen rider, and the look towards the bike. */
  private fall = 0;
  private towards: Vec3 = { x: 0, y: 0, z: 0 };
  /** Share of its distance it can use for walls. */
  private room = 1;
  /** Around a fallen rider: how far from behind it looks, how far down it has come (0 to 1), and where both are going. */
  private round = 0;
  private low = 0;
  private toRound = 0;
  private toLow = 0;
  /** Seconds that something has been in the way, and until it may choose again. */
  private hidden = 0;
  private rest = 0;

  update(s: ChaseSubject, ground: Ground, dt: number, snap = false): void {
    const speed = Math.hypot(s.velocity.x, s.velocity.z);
    let wanted = this.heading;
    if (speed > 3) wanted = Math.atan2(s.velocity.x, s.velocity.z);
    else if (s.settled) wanted = Math.atan2(s.forward.x, s.forward.z);
    const fallen = s.bike ?? null;
    const ease = (rate: number) => (snap ? 1 : 1 - Math.exp(-dt * rate));
    this.heading = wrap(this.heading + wrap(wanted - this.heading) * ease(fallen ? 1.5 : 3.5));
    this.distance += (4.8 + Math.min(speed, 35) * 0.07 + (fallen ? 0.7 : 0) - this.distance) * ease(2);
    this.level += (s.position.y - this.level) * ease(9);

    this.nearer = s.back ?? 0;
    this.rise = s.rise ?? 0;
    const x = Math.sin(this.heading);
    const z = Math.cos(this.heading);
    const p = s.position;
    // Looking ahead of the bike; or at a fallen rider, a little towards a bike that is near.
    this.fall += ((fallen ? 1 : 0) - this.fall) * ease(3);
    const f = this.fall, ahead = 1.4 * (1 - f), swing = (s.swing ?? 0) * (1 - f);
    let tx = 0, tz = 0;
    if (fallen) {
      const far = Math.hypot(fallen.x - p.x, fallen.z - p.z);
      const k = 0.4 * Math.max(0, Math.min(1, (9 - far) / 5));
      tx = (fallen.x - p.x) * k;
      tz = (fallen.z - p.z) * k;
    }
    const slow = ease(4);
    this.towards = { x: this.towards.x + (tx - this.towards.x) * slow, y: 0, z: this.towards.z + (tz - this.towards.z) * slow };
    this.target = { x: p.x + x * ahead + z * swing + this.towards.x, y: this.level + 0.25 + 0.15 * f, z: p.z + z * ahead - x * swing + this.towards.z };
    if (fallen) {
      this.watch(p, fallen, ground, dt, snap);
    } else this.round = this.low = this.toRound = this.toLow = this.hidden = this.rest = 0;
    const eye = this.seat(p, this.round, this.low);
    // Raise the eye until neither it nor its view of the bike is in the ground.
    for (const t of [0.25, 0.5, 0.75, 1]) {
      const floor = ground.height(
        this.target.x + (eye.x - this.target.x) * t, this.target.z + (eye.z - this.target.z) * t) + CLEARANCE;
      eye.y = Math.max(eye.y, this.target.y + (floor - this.target.y) / t);
    }
    // Closer in when a wall, a roof or the like is in between: in a few frames, never in one, and out again
    // slowly. Walls are not drawn from inside, so passing through one on the way hides nothing.
    const free = ground.solids ? this.free(ground.solids, eye) : 1;
    this.room = snap ? free : free < this.room ? Math.max(free, this.room - dt * 9) : this.room + (free - this.room) * ease(2.5);
    if (this.room < 0.999) {
      const k = this.room;
      for (const a of AXES) eye[a] = this.target[a] + (eye[a] - this.target[a]) * k;
      eye.y += (1 - k) * 0.9;
    }
    this.eye = eye;
  }
  private seat(p: Vec3, round: number, low: number): Vec3 {
    const way = this.heading + round, off = this.distance + this.nearer * (1 - this.fall);
    return {
      x: p.x - Math.sin(way) * off, y: this.level + 1.45 + this.rise * (1 - this.fall) + 0.75 * this.fall - 1.35 * low, z: p.z - Math.cos(way) * off,
    };
  }

  /** Goes round a fallen rider, or down, to where nothing stands in between. */
  private watch(p: Vec3, bike: Vec3, ground: Ground, dt: number, snap: boolean): void {
    const { solids } = ground, { target } = this;
    // Not looking from inside a wall that the rider lies against.
    const by = solids?.near(target.x, target.z) ?? [];
    for (let i = 0; i < by.length; i++) {
      if (!BLOCKS.has(by[i]!.kind) || distanceTo(by[i]!, target.x, target.y, target.z) > 0.15) continue;
      target.x = p.x;
      target.z = p.z;
      this.towards = { x: 0, y: 0, z: 0 };
      break;
    }
    this.rest -= dt;
    /** 1 with nothing in the way; the bike lying in front counts too. */
    const clear = (eye: Vec3) => {
      const dx = eye.x - p.x, dy = eye.y - p.y, dz = eye.z - p.z, bx = bike.x - p.x, by = bike.y - p.y, bz = bike.z - p.z;
      const t = Math.max(0, Math.min(1, (bx * dx + by * dy + bz * dz) / (dx * dx + dy * dy + dz * dz)));
      const covered = t > 0.12 && Math.hypot(bx - dx * t, by - dy * t, bz - dz * t) < 0.8;
      return (solids ? this.free(solids, eye, HIDES) : 1) - (covered ? 0.3 : 0);
    };
    const now = clear(this.seat(p, this.toRound, this.toLow));
    this.hidden = now < 0.98 ? this.hidden + dt : 0;
    if (this.rest <= 0 && (this.hidden > 0.2 || (snap && this.hidden > 0))) {
      // Only for something clearly better, or it would wander about.
      let best = snap ? -1 : now + 0.06 - 0.06 * Math.abs(wrap(this.toRound - this.round));
      for (const low of [0, 1]) {
        for (const round of AROUND) {
          const eye = this.seat(p, round, low);
          let score = clear(eye) - 0.06 * Math.abs(wrap(round - this.round)) - 0.01 * low;
          // A hill would lift it over the top.
          if (ground.height(eye.x, eye.z) + CLEARANCE > eye.y + 1.2) score -= 0.4;
          if (score <= best) continue;
          best = score;
          this.toRound = round;
          this.toLow = low;
        }
      }
      this.rest = 0.7;
    }
    const k = snap ? 1 : 1 - Math.exp(-dt * 4), most = snap ? Infinity : dt * 3;
    this.round = wrap(this.round + Math.max(-most, Math.min(most, wrap(this.toRound - this.round) * k)));
    this.low += (this.toLow - this.low) * k;
  }

  /** How much of the way back to the eye is clear of `kinds`, 0.25 to 1. */
  private free(solids: Solids, eye: Vec3, kinds: ReadonlySet<SolidKind> = BLOCKS): number {
    const { x, y, z } = this.target;
    const hit = (t: number) => {
      const ex = x + (eye.x - x) * t, ey = y + 0.4 + (eye.y - y - 0.4) * t, ez = z + (eye.z - z) * t;
      const near = solids.near(ex, ez);
      for (let i = 0; i < near.length; i++) {
        // Trees have branches, further out than their trunks.
        const { kind } = near[i]!, room = kind === 'tree' && t > 0.4 ? 0.8 : 0.25;
        if (kinds.has(kind) && distanceTo(near[i]!, ex, ey, ez) < room) return true;
      }
      return false;
    };
    for (let t = 0.1; t < 1.05; t += 0.06) {
      if (!hit(Math.min(1, t))) continue;
      let clear = Math.max(0, t - 0.06), shut = Math.min(1, t);
      for (let i = 0; i < 5; i++) {
        const half = (clear + shut) / 2;
        if (hit(half)) shut = half;
        else clear = half;
      }
      return Math.max(0.25, clear);
    }
    return 1;
  }
}
