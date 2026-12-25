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
}

/** What it does not look through. */
const BLOCKS = new Set<SolidKind>(['building', 'wall', 'container', 'stand', 'car', 'skip']);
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
  /** Height of the point being watched, smoothed to take the bumps out. */
  private level = 0;
  /** 0 to 1: how far it has gone over to watching a fallen rider, and the look towards the bike. */
  private fall = 0;
  private towards: Vec3 = { x: 0, y: 0, z: 0 };
  /** Share of its distance it can use for walls. */
  private room = 1;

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

    const x = Math.sin(this.heading);
    const z = Math.cos(this.heading);
    const p = s.position;
    // Looking ahead of the bike; or at a fallen rider, a little towards a bike that is near.
    this.fall += ((fallen ? 1 : 0) - this.fall) * ease(3);
    const f = this.fall, ahead = 1.4 * (1 - f);
    let tx = 0, tz = 0;
    if (fallen) {
      const far = Math.hypot(fallen.x - p.x, fallen.z - p.z);
      const k = 0.4 * Math.max(0, Math.min(1, (9 - far) / 5));
      tx = (fallen.x - p.x) * k;
      tz = (fallen.z - p.z) * k;
    }
    const slow = ease(4);
    this.towards = { x: this.towards.x + (tx - this.towards.x) * slow, y: 0, z: this.towards.z + (tz - this.towards.z) * slow };
    this.target = { x: p.x + x * ahead + this.towards.x, y: this.level + 0.25 + 0.15 * f, z: p.z + z * ahead + this.towards.z };
    const eye = { x: p.x - x * this.distance, y: this.level + 1.45 + 0.75 * f, z: p.z - z * this.distance };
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
  /** How much of the way back to the eye is clear, 0.25 to 1. */
  private free(solids: Solids, eye: Vec3): number {
    const { x, y, z } = this.target;
    const hit = (t: number) => {
      const ex = x + (eye.x - x) * t, ey = y + 0.4 + (eye.y - y - 0.4) * t, ez = z + (eye.z - z) * t;
      const near = solids.near(ex, ez);
      for (let i = 0; i < near.length; i++) if (BLOCKS.has(near[i]!.kind) && distanceTo(near[i]!, ex, ey, ez) < 0.25) return true;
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
