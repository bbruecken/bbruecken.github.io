import type { Ground, SolidKind, Vec3 } from '../contracts/bike.ts';
import { distanceTo } from '../sim/obstacles.ts';

export interface ChaseSubject {
  position: Vec3;
  velocity: Vec3;
  /** The way the bike points; only used when it is hardly moving. */
  forward: Vec3;
  /** On the ground and the right way up, so `forward` means something. */
  settled: boolean;
}

/** What it does not look through. */
const BLOCKS = new Set<SolidKind>(['building', 'wall', 'container', 'stand', 'car', 'skip']);
/** Closest the camera and its line of sight come to the ground, m. */
const CLEARANCE = 0.6;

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

  update(s: ChaseSubject, ground: Ground, dt: number, snap = false): void {
    const speed = Math.hypot(s.velocity.x, s.velocity.z);
    let wanted = this.heading;
    if (speed > 3) wanted = Math.atan2(s.velocity.x, s.velocity.z);
    else if (s.settled) wanted = Math.atan2(s.forward.x, s.forward.z);
    const ease = (rate: number) => (snap ? 1 : 1 - Math.exp(-dt * rate));
    this.heading = wrap(this.heading + wrap(wanted - this.heading) * ease(3.5));
    this.distance += (4.8 + Math.min(speed, 35) * 0.07 - this.distance) * ease(2);
    this.level += (s.position.y - this.level) * ease(9);

    const x = Math.sin(this.heading);
    const z = Math.cos(this.heading);
    const p = s.position;
    this.target = { x: p.x + x * 1.4, y: this.level + 0.25, z: p.z + z * 1.4 };
    const eye = { x: p.x - x * this.distance, y: this.level + 1.45, z: p.z - z * this.distance };
    // Raise the eye until neither it nor its view of the bike is in the ground.
    for (const t of [0.25, 0.5, 0.75, 1]) {
      const floor = ground.height(
        this.target.x + (eye.x - this.target.x) * t, this.target.z + (eye.z - this.target.z) * t) + CLEARANCE;
      eye.y = Math.max(eye.y, this.target.y + (floor - this.target.y) / t);
    }
    // Closer in when a wall, a roof or the like is in between.
    const near = ground.solids;
    if (near)
      for (let t = 0.1; t <= 1; t += 0.06) {
        const at = (from: number, to: number) => from + (to - from) * t;
        const [ex, ey, ez] = [at(this.target.x, eye.x), at(this.target.y + 0.4, eye.y), at(this.target.z, eye.z)];
        if (!near.near(ex, ez).some((s) => BLOCKS.has(s.kind) && distanceTo(s, ex, ey, ez) < 0.25)) continue;
        const k = Math.max(0.25, t - 0.06);
        for (const a of ['x', 'y', 'z'] as const) eye[a] = this.target[a] + (eye[a] - this.target[a]) * k;
        eye.y += (1 - k) * 0.9;
        break;
      }
    this.eye = eye;
  }
}
