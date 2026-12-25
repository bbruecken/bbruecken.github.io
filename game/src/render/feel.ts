/** The feeling of speed: what the camera does on top of following the bike. Read from how the bike moves, never the other way. No Three. */
export type Rush = 'off' | 'normal' | 'strong';
const STRENGTH: Record<Rush, number> = { off: 0, normal: 1, strong: 1.45 };

export interface CameraFeel {
  /** Degrees to add to the field of view. */
  widen: number;
  /** Extra height, m, and tilt, rad, + = up. */
  drop: number;
  tilt: number;
  /** Rolled to the left, rad. */
  bank: number;
  /** To add to the camera's distance and height behind the bike, m. */
  back: number;
  rise: number;
  /** How far to the left of the bike it looks, into the turn, m. */
  swing: number;
  /** 0 below about 25 km/h, 1 at 90, a little more beyond: how strongly the ground rushes by. */
  rush: number;
}

export interface Motion {
  /** m/s. */
  velocity: { x: number; z: number };
  grounded: boolean;
  /** 0 to 1 on the frame of a landing. */
  landing: number;
  /** 0 to 1, how hard the wheels are being shaken. */
  rough: number;
  /** 0 to 1, how well the body hangs into the turn. */
  poised?: number;
}

const G = 9.81;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
/** Nothing at a walk, half way at 60 km/h, all of it at 90. */
export const rushAt = (speed: number): number => clamp((Math.abs(speed) - 6) / 19, 0, 1.18) ** 1.25;

export function createFeel() {
  const out: CameraFeel = { widen: 0, drop: 0, tilt: 0, bank: 0, back: 0, rise: 0, swing: 0, rush: 0 };
  let fresh = true, vx = 0, vz = 0;
  /** Smoothed: speed, m/s; push along and to the left, g; turning to the left, rad/s. */
  let speed = 0, gas = 0, side = 0, turn = 0;
  let knock = 0, since = 9, clock = 0, shiver = 0;
  return {
    reset(): void {
      fresh = true;
      speed = gas = side = turn = knock = shiver = 0;
      since = 9;
      for (const k of Object.keys(out) as (keyof CameraFeel)[]) out[k] = 0;
    },
    update(m: Motion, dt: number, options: { rush: Rush; shake: boolean }): CameraFeel {
      if (!(dt > 0)) return out;
      const { x, z } = m.velocity, v = Math.hypot(x, z), k = STRENGTH[options.rush];
      const ease = (rate: number) => 1 - Math.exp(-dt * rate);
      let ax = 0, az = 0;
      if (!fresh) {
        ax = (x - vx) / dt;
        az = (z - vz) / dt;
      }
      const jump = fresh;
      fresh = false;
      vx = x;
      vz = z;
      // Along the way it goes, and to the left of that. A blow against a wall is not a corner.
      const on = v > 1.5 && m.grounded ? 1 / v : 0;
      const along = clamp(((ax * x + az * z) * on) / G, -1.5, 1.5), left = clamp(((ax * z - az * x) * on) / G, -2, 2);
      speed = jump ? v : speed + (v - speed) * ease(2.6);
      gas += (along - gas) * ease(3.5);
      side += (left - side) * ease(3.8);
      turn += (clamp(left * G * on, -2.5, 2.5) - turn) * ease(3.2);

      const rush = rushAt(speed);
      out.rush = rush * Math.min(1.25, k);
      out.widen = Math.min(27, k * (17.5 * rush + 2 * clamp(gas, -0.7, 0.7) * Math.min(1, rush * 2)));
      out.bank = clamp(side * 0.062 * (1 + 0.25 * (m.poised ?? 0)), -0.105, 0.105) * k * clamp(speed / 8, 0, 1);
      out.swing = clamp(turn * 0.8, -1.05, 1.05) * k * clamp(speed / 6, 0, 1);
      // Falls back on hard gas, comes up close on the brakes.
      out.back = k * (-0.25 - 1.4 * Math.min(1, rush) + clamp(gas * 0.5, -0.45, 0.4));
      out.rise = -k * (0.08 + 0.24 * Math.min(1, rush));

      if (m.landing > 0.12) {
        knock = Math.min(1, m.landing);
        since = 0;
      }
      since += dt;
      // One heavy dip and a small rebound, gone in less than half a second.
      const ring = options.shake ? knock * Math.exp(-since * (11 - 2.5 * Math.min(1, k))) * Math.sin(since * (34 - 9 * Math.min(1, k))) : 0;
      const heavy = 1 + 0.9 * k;
      // At speed over rough ground the view hums a little: a few millimetres, never enough to blur a line.
      clock += dt;
      shiver += (Math.min(1, m.rough + 0.25 * k * (m.grounded ? 1 : 0)) * Math.min(1, rush) - shiver) * ease(4);
      const hum = options.shake ? 0.6 * shiver * (1 + 0.4 * k) : 0;
      out.drop = -0.07 * heavy * ring + 0.007 * hum * (Math.sin(clock * 47) + 0.6 * Math.sin(clock * 71 + 1));
      out.tilt = 0.011 * heavy * ring + 0.0011 * hum * Math.sin(clock * 59 + 2) + k * 0.02 * clamp(gas, -1, 0.4);
      return out;
    },
  };
}
