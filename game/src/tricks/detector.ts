import type { RiderPose, SimStep, Telemetry } from '../contracts/sim.ts';
import type { TrickId } from './catalog.ts';

export interface DetectedTrick {
  id: TrickId;
  /** In the trick's own unit: seconds, rotations, multiples of 45 degrees. */
  amount: number;
  /** True when it was done in the air, so landing quality applies. */
  air: boolean;
}

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

const MIN_AIR = 0.4;
/** Air shorter than this can carry a trick but is not one itself, so bumps do not
 * use up the full-value repeats. */
const MIN_AIR_TIME_TRICK = 0.6;
const MIN_POSE = 0.25;
/** A bunny hop flies this long, s; longer, it only helped over a jump. */
const HOP_AIR = [0.2, 1] as const;
/** A flip or spin still counts when it lands this much short of a full turn. */
const ROTATION_TOLERANCE = 50 * DEG;
const MIN_WHIP = 35 * DEG;
const WHIP_RETURN = 25 * DEG;
const MIN_SCRUB = 40 * DEG;
/**
 * Contact may drop out this long (bumps) without ending a ground trick. Lifted
 * time wins the allowance back at half rate, so skimming whoops, where a wheel is
 * up only about half the time, runs out of it before anything counts.
 */
const GRACE = 0.15;
/** A wheel up this long is on purpose: hold the combo while the trick builds. */
const INTENT = 0.3;

type GroundTrick = 'wheelie' | 'stoppie' | 'drift';
const GROUND_TRICKS: Record<GroundTrick, { min: number; test: (t: Telemetry) => boolean }> = {
  wheelie: { min: 1, test: (t) => t.rearGrounded && !t.frontGrounded && t.speed > 3 },
  stoppie: { min: 0.5, test: (t) => t.frontGrounded && !t.rearGrounded && t.speed > 1 },
  drift: {
    min: 0.7,
    test: (t) =>
      t.rearGrounded && t.frontGrounded && t.speed > 5 && 
      // Beyond 100 degrees the bike is rolling backwards, not sliding.
      Math.abs(t.yawOffset) > 15 * DEG && Math.abs(t.yawOffset) < 100 * DEG,
  },
};
const GROUND_IDS = Object.keys(GROUND_TRICKS) as GroundTrick[];

interface Jump {
  time: number;
  pitch: number;
  yaw: number;
  /** The same by where it points, and where that was a moment ago. */
  round: number;
  pointed: number | null;
  peakYawOffset: number;
  peakRoll: number;
  poses: Partial<Record<Exclude<RiderPose, 'seated'>, number>>;
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const newJump = (): Jump => ({
  time: 0, pitch: 0, yaw: 0, round: 0, pointed: null, peakYawOffset: 0, peakRoll: 0, poses: {},
});

/** Turns raw telemetry into tricks. Air tricks only count once landed. */
export class TrickDetector {
  private jump: Jump | null = null;
  private hopped = false;
  private held: Record<GroundTrick, { time: number; gap: number }> = {
    wheelie: { time: 0, gap: 0 },
    stoppie: { time: 0, gap: 0 },
    drift: { time: 0, gap: 0 },
  };

  reset(): void {
    this.jump = null;
    this.hopped = false;
    for (const id of GROUND_IDS) this.held[id] = { time: 0, gap: 0 };
  }

  /** In the air, or a ground trick is under way or clearly being started. */
  get busy(): boolean {
    return this.jump !== null || GROUND_IDS.some((id) => this.held[id].time >= INTENT);
  }

  /** What the rider is doing now, for the HUD. Not yet earned. */
  get active(): DetectedTrick[] {
    const ground = GROUND_IDS.filter((id) => this.held[id].time >= GROUND_TRICKS[id].min).map(
      (id) => ({ id, amount: this.held[id].time, air: false }),
    );
    return this.jump ? [...ground, ...airTricks(this.jump)] : ground;
  }

  step({ telemetry: t, events }: SimStep): DetectedTrick[] {
    const done: DetectedTrick[] = [];
    if (events.some((e) => e.type === 'hop')) this.hopped = true;

    for (const id of GROUND_IDS) {
      const h = this.held[id];
      if (GROUND_TRICKS[id].test(t)) {
        h.time += t.dt;
        h.gap = Math.max(0, h.gap - t.dt / 2);
      } else if (h.time > 0) {
        h.gap += t.dt;
        if (h.gap > GRACE) this.endGround(id, done);
      }
    }

    if (!t.frontGrounded && !t.rearGrounded) {
      const j = (this.jump ??= newJump());
      j.time += t.dt;
      j.pitch += t.pitchRate * t.dt;
      j.yaw += t.yawRate * t.dt;
      // Heading and lean are meaningless while the bike is upside down.
      if (Math.cos(j.pitch) > 0.5) {
        j.peakYawOffset = Math.max(j.peakYawOffset, Math.abs(t.yawOffset));
        j.peakRoll = Math.max(j.peakRoll, Math.abs(t.roll));
        // Leaned over, the bike's own axis misses part of the way round: where it points does not.
        if (j.pointed !== null) j.round += wrap(t.yawOffset - j.pointed);
        j.pointed = t.yawOffset;
      } else j.pointed = null;
      if (t.pose !== 'seated') j.poses[t.pose] = (j.poses[t.pose] ?? 0) + t.dt;
    } else if (this.jump) {
      const j = this.jump;
      this.jump = null;
      if (this.hopped && j.time >= HOP_AIR[0]) {
        if (j.time <= HOP_AIR[1]) done.push({ id: 'bunny-hop', amount: 1, air: true });
        this.hopped = false;
      }
      const returned = Math.abs(t.yawOffset) <= WHIP_RETURN;
      for (const trick of airTricks(j)) {
        if (trick.id === 'whip' && !returned) continue;
        if (trick.id === t.pose) continue; // never got back on the bike
        done.push(trick);
      }
    }
    return done;
  }

  /** The run is over: count ground tricks in progress, drop unlanded ones. */
  finish(): DetectedTrick[] {
    const done: DetectedTrick[] = [];
    for (const id of GROUND_IDS) this.endGround(id, done);
    this.reset();
    return done;
  }

  private endGround(id: GroundTrick, out: DetectedTrick[]): void {
    const { time } = this.held[id];
    if (time >= GROUND_TRICKS[id].min) out.push({ id, amount: time, air: false });
    this.held[id] = { time: 0, gap: 0 };
  }
}

function airTricks(j: Jump): DetectedTrick[] {
  if (j.time < MIN_AIR) return [];
  const out: DetectedTrick[] = [];
  if (j.time >= MIN_AIR_TIME_TRICK) out.push({ id: 'air-time', amount: j.time, air: true });
  const turns = (angle: number) => Math.floor((Math.abs(angle) + ROTATION_TOLERANCE) / TAU);

  const flips = turns(j.pitch);
  const spins = Math.max(turns(j.yaw), turns(j.round));
  if (flips > 0) out.push({ id: j.pitch > 0 ? 'backflip' : 'frontflip', amount: flips, air: true });
  if (spins > 0) out.push({ id: 'spin-360', amount: spins, air: true });
  // One sideways trick per jump: a 360 passes through every whip angle.
  else if (j.peakYawOffset >= MIN_WHIP)
    out.push({ id: 'whip', amount: j.peakYawOffset / (45 * DEG), air: true });
  else if (j.peakRoll >= MIN_SCRUB)
    out.push({ id: 'scrub', amount: j.peakRoll / (45 * DEG), air: true });

  for (const [pose, time] of Object.entries(j.poses))
    if (time >= MIN_POSE) out.push({ id: pose as TrickId, amount: time, air: true });
  return out;
}
