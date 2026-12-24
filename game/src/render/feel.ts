/** Small camera movements on top of the chase camera: a wider view at speed, a nudge on landing. No Three. */
export interface CameraFeel {
  /** Degrees to add to the field of view. */
  widen: number;
  /** Extra height, m, and tilt, rad. */
  drop: number;
  tilt: number;
}

const MOST = 6;

export function createFeel() {
  const out: CameraFeel = { widen: 0, drop: 0, tilt: 0 };
  let speed = 0, knock = 0, since = 9;
  return {
    reset(): void {
      speed = knock = 0;
      since = 9;
      out.widen = out.drop = out.tilt = 0;
    },
    /** `landing` 0 to 1 on the frame of a landing. */
    update(v: number, landing: number, dt: number, options: { widen: boolean; shake: boolean }): CameraFeel {
      speed += (Math.abs(v) - speed) * (1 - Math.exp(-dt * 1.6));
      if (landing > 0.12) {
        knock = Math.min(1, landing);
        since = 0;
      }
      since += dt;
      const t = Math.min(1, Math.max(0, (speed - 9) / 19));
      out.widen = options.widen ? MOST * t * t * (3 - 2 * t) : 0;
      // One dip and a small rebound, gone in a third of a second.
      const ring = options.shake ? knock * Math.exp(-since * 11) * Math.sin(since * 34) : 0;
      out.drop = -0.07 * ring;
      out.tilt = 0.011 * ring;
      return out;
    },
  };
}
