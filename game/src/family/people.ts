/**
 * The baby and the grown-up who run about the house: where they are, which way they face and what they do, all worked out
 * from the state of the game. Big heads, strong colors and broad movements: they are seen from high up, 5 to 9 m away.
 */
import {
  Bone, BufferAttribute, BufferGeometry, CircleGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshBasicMaterial,
  Skeleton, SkinnedMesh, SphereGeometry, Uint16BufferAttribute,
} from 'three';
import { Kit, type P3 } from '../render/kit.ts';
import { Baby, type BabyPose } from './baby.ts';
import {
  HIDES, hiddenUnder, inSight, MESS_LIST, MESSES, PIECES, type BabyDoes, type FamilyState, type Parent, type ParentDoes, type Spot,
} from './house.ts';

/** The seat of the high chair, m above the floor. */
export const SEAT_Y = 0.62;
/** Somebody who is further away than this has been put there: no gliding across the room. */
const SNAP = 1.5;
/** Nobody in the house is faster, m/s: a sudden shift is not taken for speed. */
const FASTEST = 5;
const AHEAD = Math.PI;

const away = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
/** From 0 to 1 and back, gently. */
const wave = (a: number): number => 0.5 - 0.5 * Math.cos(a);
const ease = (u: number): number => u * u * (3 - 2 * u);

/**
 * Follows a place that may be told only 20 times a second. It learns how often news comes and how fast the other is, and
 * goes on at that speed in between, so it glides without trailing behind.
 */
export class Walker {
  x = 0;
  z = 0;
  /** 0 looks towards +z, a quarter turn towards +x. At first towards the camera. */
  heading = AHEAD;
  speed = 0;
  /** Of the steps, rad. */
  gait = 0;
  private vx = 0;
  private vz = 0;
  private toldX = 0;
  private toldZ = 0;
  private age = 0;
  private every = 1 / 30;
  private placed = false;

  /** `face` is where to look; without it, where the way leads. Null keeps the heading. */
  follow(to: Spot, dt: number, face?: Spot | null): void {
    if (!this.placed || Math.hypot(to.x - this.x, to.z - this.z) > SNAP) {
      this.placed = true;
      this.x = this.toldX = to.x;
      this.z = this.toldZ = to.z;
      this.vx = this.vz = this.age = 0;
    }
    this.age += dt;
    if (to.x !== this.toldX || to.z !== this.toldZ) {
      // After a pause the time since the last news says nothing about how fast.
      if (this.age < 0.12) this.every += (Math.max(0.004, this.age) - this.every) * 0.3;
      let vx = (to.x - this.toldX) / this.every, vz = (to.z - this.toldZ) / this.every;
      const over = Math.hypot(vx, vz) / FASTEST;
      if (over > 1) { vx /= over; vz /= over; }
      this.vx += (vx - this.vx) * 0.5;
      this.vz += (vz - this.vz) * 0.5;
      this.toldX = to.x;
      this.toldZ = to.z;
      this.age = 0;
    } else if (this.age > this.every * 1.3 + 0.004) {
      const keep = 1 - away(25, dt);
      this.vx *= keep;
      this.vz *= keep;
    }
    // Not all the way ahead, or it would run on past the place where they stop.
    const lead = Math.min(this.age, this.every) * 0.6, k = away(14, dt);
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.x += (this.toldX + this.vx * lead - this.x) * k;
    this.z += (this.toldZ + this.vz * lead - this.z) * k;
    this.speed = Math.hypot(this.vx, this.vz);
    this.gait += Math.min(24, this.speed * 9) * dt;

    let want = this.heading;
    if (face) {
      if (Math.hypot(face.x - this.x, face.z - this.z) > 0.08) want = Math.atan2(face.x - this.x, face.z - this.z);
    } else if (face === undefined && this.speed > 0.3) want = Math.atan2(this.vx, this.vz);
    const turn = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading));
    this.heading += turn * away(13, dt);
  }
}

const CAMERA: Spot = { x: 0, z: -9 };
const edge = { x: 0, z: 0 };

/** The nearest point of the furniture one can look under. */
function nearestHide(p: Spot): Spot {
  let least = Infinity, ex = 0, ez = 0;
  for (const n of HIDES) {
    const s = PIECES[n];
    const x = Math.min(s.x + s.w / 2, Math.max(s.x - s.w / 2, p.x)), z = Math.min(s.z + s.d / 2, Math.max(s.z - s.d / 2, p.z));
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < least) { least = d; ex = x; ez = z; }
  }
  edge.x = ex;
  edge.z = ez;
  return edge;
}

function nearestMess(p: Spot): Spot {
  let best: Spot = MESSES.toys, least = Infinity;
  for (const m of MESS_LIST) {
    const d = Math.hypot(MESSES[m].x - p.x, MESSES[m].z - p.z);
    if (d < least) { least = d; best = MESSES[m]; }
  }
  return best;
}

/** What the grown-up looks at. It never turns towards a baby that is hidden: that would give it away. */
function parentLooksAt(s: FamilyState): Spot | null | undefined {
  if (s.winner) return CAMERA;
  switch (s.adult.does) {
    case 'grab': return s.baby;
    case 'boo': return inSight(s) ? s.baby : null;
    case 'clean': return nearestMess(s.adult);
    case 'peek': return nearestHide(s.adult);
    case 'slip': return null;
    default: return undefined;
  }
}

/** Where a carried baby is and how it is turned: on the left shoulder, looking back, so that both are seen from behind too. */
export interface Held { x: number; y: number; z: number; heading: number }
export function inArms(w: Readonly<Pick<Walker, 'x' | 'z' | 'heading' | 'gait'>>, parent: Parent, out: Held): Held {
  const side = parent === 'daddy' ? 0.21 : 0.17, front = parent === 'daddy' ? 0.27 : 0.22;
  const s = Math.sin(w.heading), c = Math.cos(w.heading);
  out.x = w.x + side * c + front * s;
  out.z = w.z - side * s + front * c;
  out.y = (parent === 'daddy' ? 1.08 : 0.99) + 0.03 * Math.abs(Math.sin(w.gait * 0.5));
  out.heading = w.heading + Math.PI - 0.35;
  return out;
}

/** Moves one place a share of the way to another, turning the short way round. */
function mix(at: Held, to: Readonly<Held>, u: number): void {
  at.x += (to.x - at.x) * u;
  at.y += (to.y - at.y) * u;
  at.z += (to.z - at.z) * u;
  at.heading += Math.atan2(Math.sin(to.heading - at.heading), Math.cos(to.heading - at.heading)) * u;
}

/**
 * Light in the paint, as in the room, but worked out as they turn and bend: one who crawls is bright on the back, not on
 * the head. From above, and a little from the camera's side, so that faces and backs both stand out from the floor.
 */
function paint(): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ vertexColors: true });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec3 facing = normal;
      #ifdef USE_SKINNING
        facing = (skinMatrix * vec4(normal, 0.0)).xyz;
      #endif
      facing = normalize(mat3(modelMatrix) * facing);
      vColor.rgb *= 0.78 + 0.26 * facing.y - 0.1 * facing.z + 0.06 * facing.x;`);
  };
  m.customProgramCacheKey = () => 'family-people';
  return m;
}

/** A soft dark spot on the floor, so that they stand on it. */
function shadow(r: number): Mesh<CircleGeometry, MeshBasicMaterial> {
  const g = new CircleGeometry(r, 20).rotateX(-Math.PI / 2), n = g.getAttribute('position').count;
  const c = new Float32Array(n * 4);
  c[3] = 0.42;
  g.setAttribute('color', new BufferAttribute(c, 4));
  const m = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  m.position.y = 0.025;
  m.name = 'shadow';
  return m;
}

/** All joints a step nearer to where they should be. */
function blend<T extends object>(now: T, to: Readonly<T>, k: number): void {
  for (const key in now) (now[key] as number) += ((to[key] as number) - (now[key] as number)) * k;
}
/** Soft into something new, then close behind it, or quick movements would come out small. */
const pace = (since: number): number => 14 + 46 * Math.min(1, since / 0.3);

// ---- The baby ----

const SITS: Readonly<BabyPose> = {
  x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, neck: 0, headZ: 0, headX: 0, headY: 0, headR: 0,
  la: -0.4, laOut: 0.35, ra: -0.4, raOut: 0.35, ll: 0, llOut: 0.3, rl: 0, rlOut: 0.3, lid: 0.08, wide: 1.1, open: 0.7,
};
/** On hands and knees, low enough for the lowest piece of furniture. */
const CRAWLS: Readonly<BabyPose> = {
  ...SITS, y: 0.145, z: -0.16, rx: 1.68, neck: 0.05, headZ: 0.03, headX: -1.86, la: -1.55, laOut: 0.1, ra: -1.55, raOut: 0.1,
  ll: 0.72, llOut: 0.12, rl: 0.72, rlOut: 0.12,
};

/** Under furniture, or with the head just out of it: no sitting up there. */
function isLow(p: Spot): boolean {
  if (hiddenUnder(p)) return true;
  const e = nearestHide(p);
  return Math.hypot(e.x - p.x, e.z - p.z) < 0.34;
}

export class BabyFigure {
  readonly group = new Group();
  private material = paint();
  private baby = new Baby({ helmet: false, house: this.material });
  private blob = shadow(0.36);
  private walk = new Walker();
  /** Goes where the grown-up's figure goes, which it is told of in the same way. */
  private carrier = new Walker();
  private held: Held = { x: 0, y: 0, z: 0, heading: 0 };
  private at: Held = { x: 0, y: 0, z: 0, heading: 0 };
  private arms = 0;
  private seat = 0;
  private does: BabyDoes | null = null;
  private since = 0;
  private pose: BabyPose = { ...CRAWLS };
  private aim: BabyPose = { ...CRAWLS };

  constructor() {
    this.group.name = 'family-baby';
    this.group.add(this.baby.group, this.blob);
  }

  update(state: FamilyState, t: number, dt: number): void {
    const { baby, adult } = state;
    if (baby.does !== this.does) {
      // Already so when first seen: no flying up from the floor.
      if (this.does === null) {
        this.arms = baby.does === 'caught' ? 1 : 0;
        this.seat = baby.does === 'seated' ? 1 : 0;
      }
      this.does = baby.does;
      this.since = 0;
    }
    this.since += dt;
    this.carrier.follow(adult, dt, parentLooksAt(state));
    this.walk.follow(baby, dt, state.winner ? CAMERA : baby.does === 'laugh' ? adult : undefined);

    // From the floor into the arms and from there into the chair, never by way of the floor.
    const seated = baby.does === 'seated', caught = baby.does === 'caught';
    this.seat = Math.min(1, Math.max(0, this.seat + (seated ? dt : -dt) / 0.25));
    if (caught) this.arms = Math.min(1, this.arms + dt / 0.2);
    else if (!seated || this.seat === 1) this.arms = Math.max(0, this.arms - dt / 0.2);
    const at = this.at;
    at.x = this.walk.x;
    at.y = 0;
    at.z = this.walk.z;
    at.heading = this.walk.heading;
    if (this.arms > 0) mix(at, inArms(this.carrier, state.parent, this.held), ease(this.arms));
    if (this.seat > 0) mix(at, CHAIR, ease(this.seat));
    this.group.position.set(at.x, at.y, at.z);
    this.group.rotation.y = at.heading;
    this.blob.visible = at.y < 0.05;

    Object.assign(this.aim, CRAWLS);
    this.strike(state, t);
    if (t % 3.1 > 2.97) this.aim.lid = 1;
    blend(this.pose, this.aim, dt > 0 ? away(pace(this.since), dt) : 1);
    this.baby.set(this.pose);
  }

  private strike(s: FamilyState, t: number): void {
    const p = this.aim, does = s.baby.does, low = isLow(s.baby);
    if (does === 'caught') {
      // Dangles and kicks, the more the nearer it is to being free.
      const hard = 0.5 + 0.7 * s.progress.baby, a = t * (11 + 9 * s.progress.baby);
      Object.assign(p, SITS);
      p.rx = 0.12;
      p.rz = 0.3 * hard * Math.sin(a * 0.7);
      p.ry = 0.25 * hard * Math.sin(a * 0.5);
      p.headX = -0.15;
      p.headY = 0.4 * Math.sin(a * 0.45);
      p.la = -2.2 + 0.8 * hard * Math.sin(a);
      p.ra = -2.2 - 0.8 * hard * Math.sin(a);
      p.laOut = p.raOut = 0.7;
      p.ll = 1 + 0.75 * hard * Math.sin(a);
      p.rl = 1 - 0.75 * hard * Math.sin(a);
      p.open = 1.3 + 0.4 * Math.sin(a);
      if (s.winner === 'parent') this.sleepy(t, 1);
      return;
    }
    if (does === 'seated') {
      // Bangs on the tray, and is rather pleased with itself.
      Object.assign(p, SITS);
      const a = t * 13;
      p.rz = 0.08 * Math.sin(a / 2);
      p.la = -1.2 - 0.55 * Math.sin(a);
      p.ra = -1.2 + 0.55 * Math.sin(a);
      p.laOut = p.raOut = 0.15;
      p.ll = 0.95 + 0.3 * Math.sin(t * 7);
      p.rl = 0.95 - 0.3 * Math.sin(t * 7);
      p.headR = 0.16 * Math.sin(a / 2);
      if (s.winner === 'parent') this.sleepy(t, 0.9);
      else if (s.winner === 'baby') this.cheer(t, 0);
      return;
    }
    if (s.winner && !low) {
      Object.assign(p, SITS);
      if (s.winner === 'baby') this.cheer(t, 1);
      else this.sleepy(t, 0);
      return;
    }
    if (does === 'mess' && !low) {
      // Throws it about with both hands, all of it moving.
      Object.assign(p, SITS);
      const a = t * 12;
      p.y = 0.03 * Math.abs(Math.sin(a / 2));
      p.rx = 0.16 + 0.12 * Math.sin(a);
      p.rz = 0.14 * Math.sin(a / 2);
      p.la = -1.5 - 1.15 * Math.sin(a);
      p.ra = -1.5 + 1.15 * Math.sin(a);
      p.laOut = p.raOut = 0.55;
      p.ll = 0.3 * Math.sin(a);
      p.rl = -p.ll;
      p.headX = -0.2;
      p.headR = -0.2 * Math.sin(a / 2);
      p.open = 1.7;
      p.wide = 1.3;
      return;
    }
    if (does === 'laugh' && !low) {
      // Rolls back with its feet in the air.
      Object.assign(p, SITS);
      const a = t * 17;
      p.y = 0.05 + 0.015 * Math.sin(a);
      p.rx = -0.75 + 0.1 * Math.sin(a);
      p.rz = 0.2 * Math.sin(t * 6);
      p.headX = 0.1 + 0.12 * Math.sin(a);
      p.la = -0.9 + 0.3 * Math.sin(a);
      p.ra = -0.9 - 0.3 * Math.sin(a);
      p.laOut = p.raOut = -0.1;
      p.ll = -0.55 + 0.45 * Math.sin(t * 14);
      p.rl = -0.55 - 0.45 * Math.sin(t * 14);
      p.llOut = p.rlOut = 0.5;
      p.lid = 0.7;
      p.wide = 1.5;
      p.open = 2 + 0.5 * Math.sin(a);
      return;
    }
    if (does === 'giggle' || does === 'mess' || does === 'laugh' || (s.winner && low)) {
      // Down on its front, a hand before the mouth, and shaking all over.
      const a = t * 26;
      p.y = 0.13 + 0.008 * Math.sin(a);
      p.x = 0.022 * Math.sin(a);
      p.rz = 0.07 * Math.sin(a);
      p.ry = 0.12 * Math.sin(t * 9);
      p.headX = -1.72 + 0.07 * Math.sin(a);
      p.headR = 0.22 * Math.sin(t * 9);
      p.ra = -2.75;
      p.raOut = -0.45;
      p.ll = 0.95 + 0.3 * Math.sin(t * 12);
      p.rl = 0.95 - 0.3 * Math.sin(t * 12);
      p.lid = 0.65;
      p.wide = 1.4;
      p.open = 1.3;
      return;
    }
    if (does === 'still' && !low && this.since > 1.2 && this.walk.speed < 0.2) {
      // Nothing to do: it sits down and looks about.
      Object.assign(p, SITS);
      p.rz = 0.05 * Math.sin(t * 2.1);
      p.headY = 0.5 * Math.sin(t * 1.3);
      p.la = -0.6 - 0.4 * wave(t * 4);
      p.ra = -0.4;
      p.ll = 0.15 * Math.sin(t * 4);
      p.rl = -p.ll;
      return;
    }
    // On all fours, hand and far knee together, and the diaper swings.
    const quick = does === 'scoot' ? 1 : 0, a = quick ? t * 26 : this.walk.gait, go = quick || Math.min(1, this.walk.speed / 0.8);
    const idle = 1 - go, step = Math.sin(a) * go, big = 0.5 + 0.1 * quick;
    p.x = 0.04 * step * (1 + 0.5 * quick) + 0.02 * idle * Math.sin(t * 5);
    p.y += 0.012 * go * Math.abs(Math.cos(a)) + 0.015 * quick;
    p.rz = -0.2 * step * (1 + 0.3 * quick) - 0.1 * idle * Math.sin(t * 5);
    p.ry = (0.16 - 0.08 * quick) * step;
    p.la += big * step;
    p.ra -= big * step;
    p.ll += big * step;
    p.rl -= big * step;
    p.headR = -0.12 * step;
    p.headY = idle * 0.5 * Math.sin(t * 1.7);
    p.headX += 0.05 * quick;
    p.wide = 1.1 + 0.3 * quick;
    p.open = 0.7 + 0.9 * quick;
  }

  private cheer(t: number, hop: number): void {
    const p = this.aim, a = t * 9;
    p.y = 0.11 * hop * Math.abs(Math.sin(a));
    p.rz = 0.12 * Math.sin(a / 2);
    p.la = -2.7 + 0.35 * Math.sin(a * 2);
    p.ra = -2.7 - 0.35 * Math.sin(a * 2);
    p.laOut = p.raOut = 0.45;
    p.ll = -0.2 + 0.3 * Math.sin(a);
    p.rl = -0.2 - 0.3 * Math.sin(a);
    p.headX = -0.2;
    p.wide = 1.5;
    p.open = 1.9;
  }

  private sleepy(t: number, legs: number): void {
    const p = this.aim;
    p.rx = 0.14 + 0.05 * Math.sin(t * 1.6);
    p.ry = 0;
    p.rz = 0.14 * Math.sin(t * 0.9);
    p.headX = 0.3 + 0.12 * Math.sin(t * 1.6);
    p.headR = 0.3;
    p.headY = 0;
    // One hand rubs an eye.
    p.la = 0.1;
    p.laOut = 0.15;
    p.ra = -2.5 + 0.12 * Math.sin(t * 7);
    p.raOut = -0.5;
    p.ll = p.rl = legs;
    p.lid = 0.95;
    p.wide = 0.8;
    p.open = 0.6 + 1.6 * wave(t * 1.1);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.baby.dispose();
    this.blob.geometry.dispose();
    this.blob.material.dispose();
  }
}

/** In the high chair, towards the camera. */
const CHAIR: Held = { x: PIECES.highchair.x, y: SEAT_Y, z: PIECES.highchair.z, heading: AHEAD };

// ---- The grown-up ----

const BONES = ['hips', 'spine', 'head', 'lids', 'mouth', 'la', 'lf', 'ra', 'rf', 'cloth', 'll', 'lk', 'rl', 'rk'] as const;
type BoneName = (typeof BONES)[number];
const THIGH = 0.38, SHIN = 0.42, UPPER = 0.24, FORE = 0.25;

/** A body painted bone by bone, each piece in the space of its own bone, so that all of it is one mesh. */
class Doll extends Kit {
  private bones: number[] = [];
  private bone = 0;

  on(b: BoneName): this {
    this.bone = BONES.indexOf(b);
    return this;
  }
  protected override extra(): void {
    this.bones.push(this.bone, 0, 0, 0);
  }
  ball(at: P3, r: P3, w = 8, h = 6): this {
    return this.add(new SphereGeometry(1, w, h), new Matrix4().makeScale(...r).setPosition(...at));
  }
  /** Round and upright, as [height, half width, half depth] from below; `color` tells the paint of each patch. */
  trunk(rows: readonly P3[], color: (row: number, side: number) => number, sides = 14): this {
    for (let r = 0; r + 1 < rows.length; r++) {
      const [y0, w0, d0] = rows[r]!, [y1, w1, d1] = rows[r + 1]!, slope = (w0 - w1) / (y1 - y0);
      for (let i = 0; i < sides; i++) {
        const at: number[] = [], out: number[] = [];
        for (const [j, y, w, d] of [[i, y0, w0, d0], [i + 1, y0, w0, d0], [i + 1, y1, w1, d1], [i, y1, w1, d1]] as const) {
          const a = (j / sides) * Math.PI * 2, n = Math.hypot(1, slope);
          at.push(Math.sin(a) * w, y, Math.cos(a) * d);
          out.push(Math.sin(a) / n, slope / n, Math.cos(a) / n);
        }
        const g = new BufferGeometry();
        g.setAttribute('position', new Float32BufferAttribute(at, 3));
        g.setAttribute('normal', new Float32BufferAttribute(out, 3));
        g.setIndex([0, 1, 2, 0, 2, 3]);
        this.color(color(r, i)).add(g);
      }
    }
    return this;
  }
  override build(): BufferGeometry {
    const g = super.build(), n = this.bones.length, w = new Float32Array(n);
    for (let i = 0; i < n; i += 4) w[i] = 1;
    g.setAttribute('skinIndex', new Uint16BufferAttribute(this.bones, 4));
    g.setAttribute('skinWeight', new BufferAttribute(w, 4));
    return g;
  }
}

interface Build { shoulder: number; shoulderY: number; neck: number; hip: number; size: number }
const BUILDS: Record<Parent, Build> = {
  mommy: { shoulder: 0.19, shoulderY: 0.4, neck: 0.47, hip: 0.09, size: 0.97 },
  daddy: { shoulder: 0.27, shoulderY: 0.42, neck: 0.48, hip: 0.115, size: 1.06 },
};

const SKIN = 0xffd2b0, CHEEK = 0xf58f98, WHITE = 0xfafafa, DARK = 0x281c14;

function face(k: Doll, brows: number): void {
  k.on('head').color(SKIN).ball([0, 0.15, 0], [0.158, 0.16, 0.15], 14, 10);
  k.color(0xf7bd98).ball([0, 0.135, 0.15], [0.024, 0.021, 0.024], 6, 4);
  for (const s of [-1, 1]) {
    k.color(CHEEK).ball([s * 0.085, 0.108, 0.119], [0.032, 0.022, 0.016], 6, 4);
    k.color(WHITE).ball([s * 0.056, 0.172, 0.128], [0.033, 0.037, 0.018], 8, 5);
    k.color(DARK).ball([s * 0.053, 0.172, 0.142], [0.018, 0.022, 0.01], 6, 4);
    k.color(brows).box([0.056, 0.014, 0.014], [s * 0.058, 0.226, 0.134], [0, 0, -s * 0.16]);
    k.color(SKIN, 0.97).ball([s * 0.156, 0.145, 0], [0.024, 0.036, 0.026], 6, 4);
  }
  // Hinged at the top of the eyes and in the middle of the mouth, which open and close.
  k.on('lids').color(0xf3b992);
  for (const s of [-1, 1]) k.ball([s * 0.056, -0.039, -0.006], [0.037, 0.041, 0.024], 8, 6);
  k.on('mouth').color(0xb8434e).ball([0, 0, 0], [0.042, 0.022, 0.014], 8, 5);
}

function limbs(k: Doll, who: Parent, c: { sleeve: number; cuff: number; leg: number; shoe: number; sole: number; turnup: number }): void {
  const fat = who === 'daddy' ? 1.22 : 1;
  for (const [up, low, s] of [['la', 'lf', 1], ['ra', 'rf', -1]] as const) {
    k.on(up).color(c.sleeve).ball([0, 0, 0], [0.068 * fat, 0.066 * fat, 0.068 * fat], 8, 6).bar([0, 0, 0], [0, -UPPER, 0], 0.062 * fat, 0.052 * fat, 9);
    k.on(low).color(c.sleeve).ball([0, 0, 0], [0.052 * fat, 0.052 * fat, 0.052 * fat], 7, 5);
    k.color(c.cuff).bar([0, 0.01, 0], [0, -0.07, 0], 0.056 * fat, 0.056 * fat, 9);
    k.color(SKIN).bar([0, -0.06, 0], [0, -FORE + 0.03, 0], 0.042 * fat, 0.036 * fat, 8);
    k.ball([0, -FORE, 0], [0.05 * fat, 0.058 * fat, 0.036 * fat], 8, 6).ball([-s * 0.042 * fat, -FORE + 0.02, 0.018], [0.018, 0.03, 0.018], 5, 4);
  }
  for (const [up, low] of [['ll', 'lk'], ['rl', 'rk']] as const) {
    k.on(up).color(c.leg).bar([0, 0.02, 0], [0, -THIGH, 0], 0.095 * fat, 0.07 * fat, 10);
    k.on(low).ball([0, 0, 0], [0.071 * fat, 0.071 * fat, 0.071 * fat], 8, 6).bar([0, 0, 0], [0, -SHIN + 0.1, 0], 0.069 * fat, 0.062 * fat, 10);
    k.color(c.turnup).bar([0, -SHIN + 0.14, 0], [0, -SHIN + 0.09, 0], 0.072 * fat, 0.072 * fat, 10);
    k.color(c.shoe).ball([0, -SHIN + 0.065, 0.045], [0.066 * fat, 0.056, 0.125 * fat], 9, 6);
    k.color(c.sole).box([0.118 * fat, 0.03, 0.23 * fat], [0, -SHIN + 0.015, 0.045]);
  }
  // The cleaning cloth, in the right hand.
  k.on('cloth').color(0xffe45c).box([0.2, 0.03, 0.17], [0, 0, 0.02], [0, 0.2, 0]).color(0xfff6c2).box([0.15, 0.03, 0.12], [0.015, 0.014, 0.03], [0, -0.3, 0.1]);
}

/** Red checked shirt, blue jeans, a big bun and a yellow band in her hair. */
function mommy(): BufferGeometry {
  const k = new Doll(), hair = 0x6b3a1e, jeans = 0x3c6fae;
  k.on('hips').color(jeans).ball([0, 0.01, -0.01], [0.182, 0.13, 0.15], 12, 7);
  k.on('spine').trunk(
    [[0, 0.165, 0.128], [0.09, 0.138, 0.108], [0.18, 0.142, 0.112], [0.27, 0.168, 0.13], [0.36, 0.182, 0.124], [0.42, 0.15, 0.1], [0.46, 0.06, 0.06]],
    (r, i) => ((r + (i >> 1)) % 2 ? 0xd8342f : r % 2 ? 0xfff0dc : 0xf08a6c), 16);
  k.color(SKIN).bar([0, 0.43, 0], [0, 0.52, 0.01], 0.052, 0.05, 8);
  face(k, hair);
  k.on('head').color(hair).ball([0, 0.185, -0.03], [0.172, 0.15, 0.158], 14, 9);
  for (const s of [-1, 1]) k.ball([s * 0.145, 0.13, 0.005], [0.034, 0.085, 0.06], 7, 5);
  k.ball([0.05, 0.268, 0.088], [0.08, 0.042, 0.052], 7, 5).ball([-0.062, 0.262, 0.088], [0.066, 0.04, 0.05], 7, 5);
  k.ball([0, 0.37, -0.075], [0.098, 0.088, 0.098], 10, 7).ball([0.03, 0.44, -0.07], [0.03, 0.026, 0.03], 5, 4);
  k.color(0xffc928).bar([0, 0.298, -0.055], [0, 0.325, -0.062], 0.085, 0.08, 10);
  // The band goes over the head from ear to ear.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI, b = ((i + 1) / 8) * Math.PI;
    k.bar([0.172 * Math.cos(a), 0.185 + 0.153 * Math.sin(a), 0.01], [0.172 * Math.cos(b), 0.185 + 0.153 * Math.sin(b), 0.01], 0.017, 0.017, 5);
  }
  limbs(k, 'mommy', { sleeve: 0xd8342f, cuff: 0xfff0dc, leg: jeans, shoe: 0xff7fa5, sole: WHITE, turnup: 0x9cc3ea });
  return k.build();
}

/** Broad and round in the middle: green shirt, mustard braces, brown trousers, an orange cap and a full beard. */
function daddy(): BufferGeometry {
  const k = new Doll(), beard = 0x3b2415, trousers = 0x7a5233, shirt = 0x2f9e63, braces = 0xffc22e, cap = 0xf2711c;
  k.on('hips').color(trousers).ball([0, 0, -0.005], [0.225, 0.14, 0.19], 12, 7);
  k.on('spine').trunk(
    [[-0.02, 0.222, 0.185], [0.08, 0.242, 0.212], [0.18, 0.246, 0.208], [0.28, 0.25, 0.178], [0.37, 0.25, 0.155], [0.44, 0.19, 0.12], [0.48, 0.07, 0.07]],
    (r, i) => (i % 16 === 2 || i % 16 === 13 || i % 16 === 5 || i % 16 === 10 ? braces : r === 0 ? 0x4a2f1b : shirt), 16);
  k.color(SKIN).bar([0, 0.45, 0], [0, 0.53, 0.01], 0.068, 0.064, 8);
  face(k, beard);
  k.on('head').color(beard).ball([0, 0.072, 0.03], [0.15, 0.1, 0.132], 12, 8);
  for (const s of [-1, 1]) {
    k.ball([s * 0.135, 0.13, 0.03], [0.034, 0.075, 0.05], 6, 5);
    k.ball([s * 0.034, 0.112, 0.15], [0.042, 0.017, 0.02], 6, 4); // mustache
  }
  k.ball([0, 0.16, -0.05], [0.162, 0.125, 0.132], 10, 7);
  k.color(cap).ball([0, 0.215, -0.012], [0.178, 0.135, 0.172], 14, 8);
  k.color(0xfff3df).ball([0, 0.348, -0.012], [0.026, 0.014, 0.026], 6, 4).ball([0, 0.27, 0.137], [0.052, 0.04, 0.02], 8, 5);
  // The peak: flat, round in front.
  k.color(cap, 0.85).ball([0, 0.243, 0.175], [0.135, 0.017, 0.125], 12, 5);
  limbs(k, 'daddy', { sleeve: shirt, cuff: 0x237a4b, leg: trousers, shoe: 0x33415c, sole: 0xe8e0d0, turnup: 0x9a6c46 });
  return k.build();
}

/** Every joint of a grown-up, rad and m. A limb swings forward with less, a knee bends with more; "out" is away from the body. */
interface ParentPose {
  y: number; z: number; rx: number; rz: number;
  bend: number; twist: number; lean: number;
  headX: number; headY: number; headR: number;
  la: number; laOut: number; lf: number; lfOut: number; ra: number; raOut: number; rf: number; rfOut: number;
  ll: number; llOut: number; lk: number; rl: number; rlOut: number; rk: number;
  cloth: number; lid: number; wide: number; open: number;
}
const STANDS: Readonly<ParentPose> = {
  y: THIGH + SHIN, z: 0, rx: 0, rz: 0, bend: 0, twist: 0, lean: 0, headX: 0, headY: 0, headR: 0,
  la: 0, laOut: 0.16, lf: -0.3, lfOut: 0, ra: 0, raOut: 0.16, rf: -0.3, rfOut: 0,
  ll: 0, llOut: 0.04, lk: 0, rl: 0, rlOut: 0.04, rk: 0, cloth: 0, lid: 0.06, wide: 1, open: 0.7,
};

export class ParentFigure {
  readonly group = new Group();
  private material = paint();
  private mesh: SkinnedMesh;
  private bones = {} as Record<BoneName, Bone>;
  private blob = shadow(0.46);
  private walk = new Walker();
  private does: ParentDoes | null = null;
  private since = 0;
  private pose: ParentPose = { ...STANDS };
  private aim: ParentPose = { ...STANDS };

  constructor(readonly who: Parent) {
    const b = BUILDS[who], all = BONES.map((n) => {
      const bone = (this.bones[n] = new Bone());
      bone.name = n;
      return bone;
    });
    const hang = (on: BoneName, n: BoneName, x: number, y: number, z: number): void => {
      this.bones[n].position.set(x, y, z);
      this.bones[on].add(this.bones[n]);
    };
    hang('hips', 'spine', 0, 0.06, 0);
    hang('spine', 'head', 0, b.neck, 0.01);
    hang('head', 'lids', 0, 0.211, 0.15);
    hang('head', 'mouth', 0, 0.082, who === 'daddy' ? 0.158 : 0.14);
    hang('spine', 'la', b.shoulder, b.shoulderY, 0);
    hang('spine', 'ra', -b.shoulder, b.shoulderY, 0);
    hang('la', 'lf', 0, -UPPER, 0);
    hang('ra', 'rf', 0, -UPPER, 0);
    hang('rf', 'cloth', 0, -FORE - 0.045, 0);
    hang('hips', 'll', b.hip, 0, 0);
    hang('hips', 'rl', -b.hip, 0, 0);
    hang('ll', 'lk', 0, -THIGH, 0);
    hang('rl', 'rk', 0, -THIGH, 0);

    this.mesh = new SkinnedMesh(who === 'daddy' ? daddy() : mommy(), this.material);
    this.mesh.name = `family-${who}`;
    // Its bounds are those of the pieces, not of the body they make up.
    this.mesh.frustumCulled = false;
    this.mesh.add(this.bones.hips);
    this.mesh.scale.setScalar(b.size);
    // Each piece is painted in its bone's own space, so there is nothing to undo.
    this.mesh.bind(new Skeleton(all, all.map(() => new Matrix4())), new Matrix4());
    this.group.name = 'family-parent';
    this.group.add(this.mesh, this.blob);
  }

  update(state: FamilyState, t: number, dt: number): void {
    if (state.adult.does !== this.does) {
      this.does = state.adult.does;
      this.since = 0;
    }
    this.since += dt;
    this.walk.follow(state.adult, dt, parentLooksAt(state));
    this.group.position.set(this.walk.x, 0, this.walk.z);
    this.group.rotation.y = this.walk.heading;
    Object.assign(this.aim, STANDS);
    this.strike(state, t);
    if (t % 3.7 > 3.58) this.aim.lid = 1;
    blend(this.pose, this.aim, dt > 0 ? away(pace(this.since), dt) : 1);
    this.apply();
  }

  /** Legs and the swing of the body; the arms too, if they are free. */
  private steps(t: number, arms: boolean): void {
    const p = this.aim, go = Math.min(1, this.walk.speed / 1.2), a = this.walk.gait * 0.5, s = Math.sin(a) * go, c = Math.cos(a) * go;
    p.ll = -0.62 * s;
    p.rl = 0.62 * s;
    p.lk = 0.1 * go + 0.85 * Math.max(0, c);
    p.rk = 0.1 * go + 0.85 * Math.max(0, -c);
    p.y += 0.035 * Math.abs(c) - 0.05 * go;
    p.rz = 0.05 * c;
    p.twist = 0.16 * s;
    p.lean = -0.07 * c;
    p.bend = 0.1 * go;
    p.headY = -0.1 * s + (1 - go) * 0.45 * Math.sin(t * 0.9);
    if (!arms) return;
    p.la = 0.75 * s;
    p.ra = -0.75 * s;
    p.lf = p.rf = -0.3 - 0.6 * go;
    p.bend += (1 - go) * 0.02 * Math.sin(t * 2.2);
  }

  private strike(s: FamilyState, t: number): void {
    const p = this.aim, does = s.adult.does, u = this.since;
    if (does === 'carry') {
      // One arm under the baby, the other around its back, leaning against the weight.
      this.steps(t, false);
      const kick = s.progress.baby * 0.12 * Math.sin(t * 17);
      if (s.winner === 'parent') p.y += 0.06 * Math.abs(Math.sin(t * 7));
      p.bend -= 0.12;
      p.lean += -0.06 + kick;
      p.la = -0.75;
      p.laOut = 0.12;
      p.lf = -1.25;
      p.lfOut = -0.15;
      p.ra = -1;
      p.raOut = -0.25;
      p.rf = -0.95;
      p.rfOut = -0.75;
      p.headY = -0.3;
      p.headR = -0.14 + kick;
      p.wide = 1.3;
      return;
    }
    if (s.winner === 'parent') {
      // Hops with both fists up.
      const a = t * 7;
      p.y += 0.11 * Math.abs(Math.sin(a)) - 0.03;
      p.ll = p.rl = -0.3 * Math.abs(Math.cos(a));
      p.lk = p.rk = 0.6 * Math.abs(Math.cos(a));
      p.lean = 0.12 * Math.sin(a);
      p.twist = 0.2 * Math.sin(a / 2);
      p.la = -2.75 + 0.3 * Math.sin(a * 2);
      p.ra = -2.75 - 0.3 * Math.sin(a * 2);
      p.laOut = p.raOut = 0.5;
      p.lf = p.rf = -0.35;
      p.headX = -0.2;
      p.wide = 1.5;
      p.open = 1.7;
      return;
    }
    if (s.winner === 'baby') {
      // Worn out: sagging knees, arms thrown out in a shrug, shaking the head, but not cross.
      const shrug = ease(wave(t * 2.4));
      p.y -= 0.07;
      p.ll = p.rl = -0.5;
      p.lk = p.rk = 0.85;
      p.llOut = p.rlOut = 0.14;
      p.bend = 0.32;
      p.headX = -0.35;
      p.headY = 0.5 * Math.sin(t * 4.8);
      p.headR = 0.2;
      p.la = p.ra = -0.25;
      p.laOut = p.raOut = 0.3 + 0.45 * shrug;
      p.lf = p.rf = -1.25;
      p.lfOut = p.rfOut = 0.9 * shrug;
      p.lid = 0.5;
      p.wide = 0.9;
      return;
    }
    switch (does) {
      case 'clean': {
        // On the knees, scrubbing in quick circles with a yellow cloth.
        const a = t * 13;
        p.y = THIGH + 0.06;
        p.z = -0.12;
        p.ll = p.rl = 0;
        p.llOut = p.rlOut = 0.12;
        p.lk = p.rk = 1.8; // the toes on the floor
        p.bend = 1.22 + 0.05 * Math.sin(a);
        p.twist = 0.12 * Math.sin(a);
        p.headX = -0.8;
        p.ra = -1.6 + 0.3 * Math.sin(a);
        p.raOut = 0.3 + 0.3 * Math.cos(a);
        p.rf = -0.1;
        p.la = -1.15;
        p.laOut = 0.3;
        p.lf = -0.1;
        p.cloth = 1;
        p.open = 0.5;
        return;
      }
      case 'grab': {
        // A lunge: arms wide open first, then snapping shut.
        const shut = ease(Math.min(1, u / 0.28));
        p.y = 0.58;
        p.z = 0.12;
        p.ll = -1.25;
        p.lk = 1.3;
        p.rl = 0.75;
        p.rk = 0.35;
        p.bend = 0.95;
        p.headX = -0.6;
        p.la = p.ra = -1.75;
        p.laOut = p.raOut = 0.95 - 1.05 * shut;
        p.lf = p.rf = -0.2 - 0.25 * shut;
        p.wide = 1.3;
        p.open = 1.8;
        return;
      }
      case 'peek':
        // Head down to the floor and the seat in the air, a hand above the eyes.
        p.y = THIGH + 0.09;
        p.z = -0.3;
        p.ll = p.rl = 0.1;
        p.llOut = p.rlOut = 0.14;
        p.lk = p.rk = 1.7;
        p.rz = 0.1 * Math.sin(t * 9);
        p.bend = 1.72;
        p.twist = 0.1 * Math.sin(t * 7);
        p.headX = -1.35;
        p.headR = 0.3 * Math.sin(t * 7);
        p.la = -1.3;
        p.laOut = 0.55;
        p.lf = -0.9;
        p.ra = -2.2;
        p.raOut = 0.5;
        p.rf = -1.7;
        p.rfOut = -0.9;
        p.open = 1;
        return;
      case 'boo': {
        // Hands before the face, then wide open with a big mouth.
        const open = ease(Math.min(1, Math.max(0, (u - 0.42) / 0.14)));
        const jump = Math.max(0, Math.sin(Math.min(1, Math.max(0, (u - 0.42) / 0.35)) * Math.PI));
        p.ll = p.rl = -0.45;
        p.lk = p.rk = 0.8;
        p.llOut = p.rlOut = 0.14;
        p.y += -0.06 + 0.12 * jump;
        p.bend = 0.18 + 0.2 * open;
        p.headX = -0.08 - 0.27 * open;
        p.headR = 0.16 * Math.sin(t * 8) * open;
        p.la = p.ra = -1.72 + 0.3 * open;
        p.laOut = p.raOut = -0.12 + 1.05 * open;
        p.lf = p.rf = -1.72 + 0.35 * open;
        p.lfOut = p.rfOut = -0.28 + 0.6 * open;
        p.lid = 1 - 0.94 * open;
        p.wide = 1 + 0.6 * open;
        p.open = 0.7 + 1.7 * open;
        return;
      }
      case 'slip': {
        p.la = p.ra = -1.3;
        p.laOut = p.raOut = 1.3;
        p.lf = p.rf = -0.2;
        p.llOut = p.rlOut = 0.35;
        p.wide = 1.1;
        p.open = 2.2;
        if (u < 0.24) {
          // Both feet fly up in front.
          p.y = 0.72;
          p.rx = -0.75;
          p.ll = -1.2;
          p.rl = -0.8;
          p.lk = p.rk = 0.25;
          p.headX = 0.3;
          return;
        }
        // And there they sit, legs apart, the head going round; at the end they gather themselves up.
        const up = ease(Math.min(1, Math.max(0, (u - 0.85) / 0.25))), a = t * 10;
        p.y = 0.15 + 0.3 * up;
        p.z = -0.1;
        p.rx = -0.12;
        p.ll = p.rl = -1.42;
        p.lk = p.rk = 0.12 + 1.5 * up;
        p.bend = 0.05 + 0.5 * up;
        p.la = p.ra = 0.45;
        p.laOut = p.raOut = 0.6;
        p.headX = 0.2 * Math.cos(a);
        p.headR = 0.3 * Math.sin(a);
        p.lid = 0.55;
        p.open = 1.2;
        return;
      }
      default:
        this.steps(t, true);
    }
  }

  private apply(): void {
    const p = this.pose, b = this.bones;
    b.hips.position.set(0, p.y, p.z);
    b.hips.rotation.set(p.rx, 0, p.rz);
    b.spine.rotation.set(p.bend, p.twist, p.lean);
    b.head.rotation.set(p.headX, p.headY, p.headR);
    b.la.rotation.set(p.la, 0, p.laOut);
    b.ra.rotation.set(p.ra, 0, -p.raOut);
    b.lf.rotation.set(p.lf, 0, p.lfOut);
    b.rf.rotation.set(p.rf, 0, -p.rfOut);
    b.ll.rotation.set(p.ll, 0, p.llOut);
    b.rl.rotation.set(p.rl, 0, -p.rlOut);
    b.lk.rotation.x = p.lk;
    b.rk.rotation.x = p.rk;
    b.cloth.scale.setScalar(Math.max(0.001, p.cloth));
    b.lids.scale.y = p.lid;
    b.mouth.scale.set(p.wide, p.open, 1);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.skeleton.dispose();
    this.material.dispose();
    this.blob.geometry.dispose();
    this.blob.material.dispose();
  }
}
