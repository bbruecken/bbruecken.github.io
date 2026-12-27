/**
 * What a crash throws up and leaves behind: rider and bike each strike the ground and slide
 * over it. Worked out from where they are from one frame to the next, so replays and other
 * players' falls get the same. It only looks; nothing comes back to the ride.
 */
import { JOINT as J, type Ground, type Quat, type Surface, type Vec3 } from '../contracts/bike.ts';
import { rotate } from '../sim/math.ts';
import type { Mud } from './mud.ts';
import { shade, type Stream, type Tones } from './roost.ts';
import { under } from './under.ts';
import type { Zone } from './zones.ts';

/** The last point of a track. */
export interface Trail { on: boolean; x: number; z: number; lx: number; lz: number; rx: number; rz: number; far: number }
export const newTrail = (): Trail => ({ on: false, x: 0, z: 0, lx: 0, lz: 0, rx: 0, rz: 0, far: 0 });

export interface DustTools {
  random(): number;
  tones(): Tones;
  /** `glow` above 1 shines by itself. */
  spawn(s: Stream, x: number, y: number, z: number, fx: number, fz: number, dt: number, glow?: number): void;
  /** A smooth scrape, not a tyre's print. */
  scrape(t: Trail, x: number, z: number, ground: Ground, dark: number, tint: number, wide: number): void;
}

interface Point { at: Vec3; reach: number; zone: Zone; metal: boolean; joint: number }
const point = (at: Vec3, reach: number, zone: Zone, metal = false, joint = -1): Point => ({ at, reach, zone, metal, joint });
const none: Vec3 = { x: 0, y: 0, z: 0 };
const BODY: readonly Point[] = ([
  [J.waist, 0.13, 'back'], [J.hip, 0.12, 'legs'], [J.hip + 1, 0.12, 'legs'], [J.shoulder, 0.11, 'back'], [J.shoulder + 1, 0.11, 'back'], [J.head, 0.15, 'head'],
  [J.knee, 0.08, 'legs'], [J.knee + 1, 0.08, 'legs'], [J.elbow, 0.07, 'back'], [J.elbow + 1, 0.07, 'back'], [J.foot, 0.09, 'legs'], [J.foot + 1, 0.09, 'legs'],
] as const).map(([j, r, zone]) => point(none, r, zone, false, j));
/** On the bike, from the ground under the middle of it. */
const BIKE: readonly Point[] = ([
  [0.2, 0.42, -0.09, 'under', true], [-0.2, 0.42, -0.09, 'under', true], [0.39, 1.14, 0.38, 'front', true], [-0.39, 1.14, 0.38, 'front', true],
  [0, 1.04, -1.0, 'rear', false], [0, 0.87, 1.1, 'front', false], [0, 0.95, -0.4, 'rear', false], [0.18, 0.8, 0.4, 'front', false], [-0.18, 0.8, 0.4, 'front', false],
  [0.06, 0.05, 0.75, 'frontWheel', false], [0.06, 0.05, -0.68, 'rearWheel', false],
] as const).map(([x, y, z, zone, metal]) => point({ x, y, z }, 0.07, zone, metal));

/** `dust` and `lumps` thrown for each strike, how big a cloud is, and how dark a scrape is. */
const KICK: Record<Surface, { dust: number; lumps: number; cloud: number; alpha: number; lump: number; mark: number }> = {
  hardpack: { dust: 0.9, lumps: 0.35, cloud: 0.42, alpha: 0.36, lump: 0.05, mark: 0.4 },
  loam: { dust: 0.8, lumps: 1.1, cloud: 0.45, alpha: 0.42, lump: 0.08, mark: 0.55 },
  sand: { dust: 1.3, lumps: 0.7, cloud: 0.55, alpha: 0.42, lump: 0.035, mark: 0.45 },
  mud: { dust: 0, lumps: 2.4, cloud: 0.3, alpha: 0.2, lump: 0.1, mark: 0.65 },
  grass: { dust: 0.35, lumps: 1.3, cloud: 0.36, alpha: 0.3, lump: 0.07, mark: 0.4 },
  concrete: { dust: 0.8, lumps: 0, cloud: 0.36, alpha: 0.32, lump: 0.02, mark: 0.5 },
};
const SPARK: Stream = { rate: 0, back: 0, right: 0, up: 1.4, spread: 0.7, size: 0.075, grow: -0.09, life: 0.5, gravity: 8, drag: 0.6, alpha: 1, soft: 0, colour: 0xffb24a, speck: 0xffe2a0 };

/** One of the two that slide. */
function createSlider(points: readonly Point[], tools: DustTools) {
  const last = points.map(() => ({ x: 0, y: 0, z: 0, off: true, down: 0 }));
  const trail = newTrail();
  const puff: Stream = { rate: 0, back: 0, right: 0, up: 0, spread: 0.2, size: 0, grow: 0, life: 1, gravity: 0, drag: 0, alpha: 0, soft: 1, colour: 0, speck: 0 };
  let guide = -1;
  let known = false, owed = 0, sparks = 0, rested = 1, away = 0;

  function throwUp(surface: Surface, n: number, strength: number, x: number, y: number, z: number, vx: number, vz: number, dt: number): void {
    const k = KICK[surface], tone = tools.tones()[surface], earth = surface === 'grass' ? tools.tones().earth : tone;
    for (let some = n * (k.dust + k.lumps) + tools.random(); some >= 1; some--) {
      const lump = tools.random() * (k.dust + k.lumps) < k.lumps, a = tools.random() * Math.PI * 2, out = (0.4 + 2 * strength) * (0.4 + tools.random());
      const goes = lump ? 0.55 : 0.3;
      puff.right = -vx * goes + Math.cos(a) * out;
      puff.back = -vz * goes + Math.sin(a) * out;
      puff.up = lump ? 0.8 + 2.6 * strength * tools.random() : 0.35 + 0.6 * strength;
      puff.size = lump ? k.lump : k.cloud * (0.6 + 0.6 * strength);
      puff.grow = lump ? 0 : 0.8;
      puff.life = lump ? 0.8 : 1.4;
      puff.gravity = lump ? 9.8 : 0.2;
      puff.drag = lump ? 0.5 : 2.2;
      puff.alpha = lump ? 1 : k.alpha;
      puff.soft = lump ? 0 : 1;
      puff.colour = shade(lump ? earth : tone, lump ? 0.55 : 1.2);
      puff.speck = shade(tone, lump ? 1.05 : 1.35);
      tools.spawn(puff, x, y, z, 0, 1, dt);
    }
  }

  return {
    reset(): void {
      known = trail.on = false;
      owed = sparks = 0;
      rested = 1;
    },
    /** `place` gives where a point is in the world. */
    step(place: (p: Point) => Vec3, bare: Ground, dt: number, much: number, mud: Mud): void {
      const bike = points === BIKE;
      let down = 0, hard = 0, hx = 0, hy = 0, hz = 0, hvx = 0, hvz = 0, fast = 0, metal = 0, vx = 0, vz = 0;
      let pick: Point | null = null, px = 0, py = 0, pz = 0;
      let struck: Surface = 'loam', surface: Surface = 'loam';
      rested += dt;
      for (let i = 0; i < points.length; i++) {
        const p = points[i]!, at = place(p), l = last[i]!;
        const mx = (at.x - l.x) / dt, my = (at.y - l.y) / dt, mz = (at.z - l.z) / dt;
        l.x = at.x;
        l.y = at.y;
        l.z = at.z;
        const sane = known && mx * mx + my * my + mz * mz < 1600;
        const ground = under(bare, at.y);
        const floor = ground.height(at.x, at.z), touching = at.y - floor < p.reach + 0.04;
        if (sane && touching) {
          const flat = Math.hypot(mx, mz);
          if (l.off && l.down > hard) {
            hard = l.down;
            struck = ground.surface(at.x, at.z);
            hx = at.x;
            hy = floor;
            hz = at.z;
            hvx = mx;
            hvz = mz;
          }
          if (flat > 0.8) {
            down++;
            fast += flat;
            if (p.metal) metal += flat;
            vx += mx;
            vz += mz;
            // Any of those that touch, each as likely as the next.
            if (tools.random() * down < 1) {
              pick = p;
              px = at.x;
              py = floor;
              pz = at.z;
              surface = ground.surface(at.x, at.z);
            }
            mud.rub(p.zone, ground.surface(at.x, at.z), Math.min(1, flat / 6) * dt * (p.zone === 'legs' ? 0.4 : 1.1));
          }
        }
        l.off = !touching;
        l.down = sane ? Math.max(0, -my) : 0;
      }
      known = true;
      const strength = Math.min(1, (hard - 1) / 6);
      if (strength > 0 && rested > 0.1) {
        rested = 0;
        for (const zone of bike ? (['front', 'rear'] as const) : (['back', 'legs'] as const)) mud.rub(zone, struck, 0.4 * strength);
        if (much > 0) throwUp(struck, (5 + 20 * strength) * much, strength, hx, hy, hz, hvx, hvz, dt);
        if (much > 0 && bike && struck === 'concrete') sparks += 6 + 24 * strength;
      }
      away = pick ? 0 : away + dt;
      if (away > 0.15 || much <= 0) trail.on = false;
      if (!pick || much <= 0) return;
      const speed = fast / down;
      vx /= down;
      vz /= down;
      owed += Math.min(speed, 14) * 2.6 * dt * much;
      if (owed >= 1) {
        throwUp(surface, Math.floor(owed), Math.min(0.5, speed / 24), px, py, pz, vx, vz, dt);
        owed %= 1;
      }
      if (surface === 'concrete') {
        // Steel on stone.
        if (metal > 2.5) sparks += Math.min(20, metal) * 7 * dt * much;
        SPARK.right = -vx * 0.7;
        SPARK.back = -vz * 0.7;
        for (; sparks >= 1; sparks--) tools.spawn(SPARK, px, py, pz, 0, 1, dt, 9);
      } else sparks = 0;
      // One mark for the rider, where the middle of the body goes; one for whatever of the bike digs in.
      const mark = KICK[surface].mark * Math.min(1, speed / 4), tone = tools.tones()[surface];
      if (!bike) guide = 0;
      else if (guide < 0 || last[guide]!.off) {
        // Another handlebar or peg now, if there is one; a short hop does not break the mark.
        for (let i = 0; i < points.length; i++) {
          if (!points[i]!.metal || last[i]!.off) continue;
          guide = i;
          trail.on = false;
          break;
        }
      }
      if (guide < 0) return;
      const g = last[guide]!;
      tools.scrape(trail, g.x, g.z, under(bare, g.y), mark, shade(tone, surface === 'concrete' ? (bike ? 0.3 : 0.5) : 0.55), bike ? 0.045 : 0.14);
    },
  };
}

export interface Fallen { joints: readonly Vec3[]; origin: Vec3; orientation: Quat }

export function createTumbleDust(tools: DustTools) {
  const rider = createSlider(BODY, tools), bike = createSlider(BIKE, tools);
  let now: Fallen, active = false;
  const world = { x: 0, y: 0, z: 0 };
  const ofRider = (p: Point) => now.joints[p.joint]!;
  const ofBike = (p: Point) => {
    const r = rotate(now.orientation, p.at);
    world.x = now.origin.x + r.x;
    world.y = now.origin.y + r.y;
    world.z = now.origin.z + r.z;
    return world;
  };
  return {
    /** Every frame; null while nobody has fallen. */
    step(f: Fallen | null, ground: Ground, dt: number, much: number, mud: Mud): void {
      if (!f || !(dt > 0)) {
        if (!f && active) {
          rider.reset();
          bike.reset();
          active = false;
        }
        return;
      }
      active = true;
      now = f;
      rider.step(ofRider, ground, dt, much, mud);
      bike.step(ofBike, ground, dt, much, mud);
    },
  };
}
export type TumbleDust = ReturnType<typeof createTumbleDust>;
