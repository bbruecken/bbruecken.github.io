import { TICK_HZ, type RiderPose, type SimEvent, type SimStep, type Telemetry } from '../contracts/sim.ts';

/** Bike placement for drawing a scripted step; the real sim replaces this. */
export interface ScriptView { height: number; pitch: number; yaw: number; roll: number }
export interface ScriptStep extends SimStep { view: ScriptView }

export interface JumpOptions {
  /** Full turns; + = backflip. */
  flips?: number;
  spins?: number;
  /** Peak angles in degrees, reached mid-air and brought back. */
  whip?: number;
  scrub?: number;
  pose?: Exclude<RiderPose, 'seated'>;
  /** 0 = perfect, 1 = worst landing that is not a crash. */
  fault?: number;
  /** Hit the ground crashing. */
  crash?: boolean;
}

const DT = 1 / TICK_HZ;
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

/** Builds fake rides, standing in for the physics in tests and the rep lab. */
export class RideScript {
  readonly steps: ScriptStep[] = [];

  private push(t: Partial<Telemetry> = {}, view: Partial<ScriptView> = {}, events: SimEvent[] = []): this {
    this.steps.push({
      telemetry: {
        dt: DT, speed: 15, frontGrounded: true, rearGrounded: true,
        pitchRate: 0, yawRate: 0, roll: 0, yawOffset: 0, pose: 'seated', ...t,
      },
      events,
      view: { height: 0, pitch: 0, yaw: 0, roll: 0, ...view },
    });
    return this;
  }
  private hold(seconds: number, make: (phase: number) => [Partial<Telemetry>, Partial<ScriptView>]): this {
    const n = Math.round(seconds * TICK_HZ);
    for (let i = 0; i < n; i++) this.push(...make((i + 1) / n));
    return this;
  }

  ride(seconds: number): this {
    return this.hold(seconds, () => [{}, {}]);
  }
  wheelie(seconds: number): this {
    return this.hold(seconds, (p) => [
      { frontGrounded: false }, { pitch: 0.6 * Math.min(1, Math.sin(p * Math.PI) * 3) },
    ]);
  }
  stoppie(seconds: number): this {
    return this.hold(seconds, (p) => [
      { rearGrounded: false, speed: 6 }, { pitch: -0.5 * Math.min(1, Math.sin(p * Math.PI) * 3) },
    ]);
  }
  drift(seconds: number, degrees = 30): this {
    return this.hold(seconds, (p) => [
      { yawOffset: degrees * DEG },
      { yaw: degrees * DEG * Math.min(1, Math.sin(p * Math.PI) * 3), roll: -0.25 },
    ]);
  }
  jump(seconds: number, o: JumpOptions = {}): this {
    const { flips = 0, spins = 0, whip = 0, scrub = 0, pose, fault = 0, crash = false } = o;
    this.hold(seconds, (p) => {
      const bump = Math.sin(p * Math.PI);
      const yawOffset = whip * DEG * bump;
      const roll = scrub * DEG * bump;
      return [
        {
          frontGrounded: false, rearGrounded: false,
          pitchRate: (flips * TAU) / seconds, yawRate: (spins * TAU) / seconds,
          yawOffset, roll, pose: pose && p > 0.2 && p < 0.8 ? pose : 'seated',
        },
        {
          height: 0.5 * 9.81 * (seconds * p) * (seconds * (1 - p)),
          pitch: flips * TAU * p, yaw: spins * TAU * p + yawOffset, roll,
        },
      ];
    });
    if (crash) return this.crash();
    return this.push({}, {}, [
      { type: 'landing', slopeError: (fault * Math.PI) / 4, slip: 0, bottomOut: 0 },
    ]);
  }
  crash(): this {
    this.push({ speed: 0 }, { roll: 1.4 }, [{ type: 'crash' }]);
    this.hold(0.8, () => [{ speed: 0 }, { roll: 1.4 }]);
    return this.event({ type: 'respawn' });
  }
  event(e: SimEvent): this {
    return this.push({}, {}, [e]);
  }
  finish(time = 60, parTime = 60): this {
    return this.event({ type: 'finish', time, parTime });
  }
}
