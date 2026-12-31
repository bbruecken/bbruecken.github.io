/** A dirt bike and its rider as one skinned mesh: a single draw, however many parts move. */
import { Bone, Group, Matrix4, Object3D, Quaternion, Skeleton, SkinnedMesh, Vector3, type BufferGeometry } from 'three';
import { JOINT, type FallenView } from '../contracts/bike.ts';
import type { RiderPose } from '../contracts/sim.ts';
import { BONE, buildBars, buildBike, buildCalipers, buildDamper, buildFenders, buildGuards, buildPack, buildPipe, buildReservoir, buildSeat, buildWheels, chainOffset, hingesOf, type Engine, type Layout } from './bike-mesh.ts';
import { bikeMaterial, paint, type BikeUniforms } from './bike-material.ts';
import { Damage } from './damage.ts';
import { decalSheet, type Livery } from './decals.ts';
import { ExhaustShow } from './exhaust.ts';
import { bendJoint, face, hang } from './ik.ts';
import { joinShapes, ModelKit } from './model-kit.ts';
import { Mud } from './mud.ts';
import type { BikePose } from './pose.ts';
import { Passenger } from '../family/passenger.ts';
import { Stabilizers } from './stabilizers.ts';
import { TUNING } from '../sim/tuning.ts';
import { ARM, buildHelmet, buildRider, LEG, R, REST } from './rider-mesh.ts';
import { createShared, type Shared } from './shade.ts';
import { GRIP_AT, STOCK, type Style } from './style.ts';
import { LOOKS, tonesOf } from './theme.ts';

export { TYRE_SECTION } from './bike-mesh.ts';
export const WHEEL_RADIUS = 0.34;

/**
 * Where the wheels are on the model at rest. The origin is on the ground under
 * the seated centre of mass.
 */
export interface BikeGeometry {
  rearZ: number;
  frontZ: number;
  rearRadius: number;
  frontRadius: number;
  /** Fork angle from vertical, rad. */
  rake: number;
  engine?: Engine;
}

export const PLACEHOLDER: BikeGeometry = {
  rearZ: -0.72, frontZ: 0.73, rearRadius: WHEEL_RADIUS, frontRadius: WHEEL_RADIUS, rake: (26 * Math.PI) / 180,
};

/** The moving parts, relative to the bike itself. */
export interface BikeParts {
  /** Wheel movement up the fork / straight up from where it sits at rest, m. */
  frontTravel: number;
  rearTravel: number;
  frontSpin: number;
  rearSpin: number;
  /** Handlebar angle, + = left. */
  steer: number;
  rider: RiderPose;
  /** How far the rider's body has moved from the seated position, m. */
  leanSide: number;
  leanForward: number;
  leanUp: number;
}

export const DEFAULT_LIVERY: Livery = { plastic: 0xe8491d, trim: 0xf0eee8, jersey: 0x1f5f8b, trousers: 0x22303f, number: 27, name: 'Rider' };

type V = readonly [number, number, number];
const v = ([x, y, z]: V) => new Vector3(x, y, z);

// ---- Shapes, shared by every bike that has the same measurements ----

function layoutOf(g: BikeGeometry): Layout {
  const axis = new Vector3(0, Math.cos(g.rake), -Math.sin(g.rake));
  const forkLength = (1.0 - g.frontRadius) / Math.cos(g.rake);
  const frontAxle = new Vector3(0, g.frontRadius, g.frontZ), rearAxle = new Vector3(0, g.rearRadius, g.rearZ);
  const pivot = new Vector3(0, 0.46, -0.14);
  return {
    axis, forkLength, frontAxle, rearAxle, pivot, head: frontAxle.clone().addScaledVector(axis, forkLength),
    shockLow: pivot.clone().lerp(rearAxle, 0.3).add(new Vector3(0, 0.03, 0)), shockTop: new Vector3(0, 0.82, -0.2),
  };
}

/** What of the looks is built and not just painted. */
const SHAPES = ['bars', 'guards', 'tread', 'fender', 'seatShape', 'pipeShape', 'pipeCap', 'helmet', 'rotors', 'reservoir', 'spokeSet', 'damper', 'pack'] as const satisfies readonly (keyof Style)[];
type Forms = Pick<Style, (typeof SHAPES)[number]>;
/** What a bike is put together from. Kept, as they take long to build and there are few: a new look only joins them anew. */
const pieces = new Map<string, BufferGeometry>();
function piece(key: string, build: (k: ModelKit) => void): BufferGeometry {
  let made = pieces.get(key);
  if (!made) {
    const kit = new ModelKit();
    build(kit);
    pieces.set(key, (made = kit.build()));
  }
  return made;
}

/** Whole bikes, for all that have the same measurements and shapes; the last few are kept when nobody rides them any more. */
const shapes = new Map<string, { geometry: BufferGeometry; users: number }>();
const SPARE = 10;
const keyOf = (g: BikeGeometry, f: Forms, fine: boolean): string =>
  JSON.stringify([g.rearZ, g.frontZ, g.rearRadius, g.frontRadius, g.rake, g.engine, fine, ...SHAPES.map((s) => f[s])].map((n) => (typeof n === 'number' ? Math.round(n * 1e4) : n)));

function hold(g: BikeGeometry, f: Forms, fine: boolean): BufferGeometry {
  const key = keyOf(g, f, fine);
  let made = shapes.get(key);
  if (made) shapes.delete(key);
  else {
    const engine = g.engine ?? 'two-stroke', electric = engine === 'electric', bare = keyOf(g, STOCK, fine);
    const cap = f.pipeCap && (f.pipeShape === 'stock' || f.pipeShape === 'torque' || f.pipeShape === 'screamer');
    made = {
      users: 0,
      geometry: joinShapes([
        piece(bare, (k) => {
          buildBike(k, layoutOf(g), engine, fine);
          buildRider(k, fine);
        }),
        piece(`bars ${f.bars} ${electric} ${fine}`, (k) => buildBars(k, f.bars, electric, fine)),
        piece(`seat ${f.seatShape} ${fine}`, (k) => buildSeat(k, f.seatShape, fine)),
        piece(`fenders ${f.fender} ${bare}`, (k) => buildFenders(k, layoutOf(g), f.fender, fine)),
        ...(electric
          ? [piece(`pack ${f.pack} ${fine}`, (k) => buildPack(k, f.pack, fine))]
          : [piece(`pipe ${f.pipeShape} ${cap} ${engine} ${fine}`, (k) => buildPipe(k, engine, f.pipeShape, fine, cap))]),
        piece(`helmet ${f.helmet} ${fine}`, (k) => buildHelmet(k, f.helmet, fine)),
        ...(f.guards === 'none' ? [] : [piece(`guards ${f.guards} ${f.bars} ${fine}`, (k) => buildGuards(k, f.guards, f.bars, fine))]),
        piece(`wheels ${f.tread} ${f.rotors} ${f.spokeSet} ${g.frontRadius} ${g.rearRadius} ${fine}`, (k) => buildWheels(k, g.frontRadius, g.rearRadius, f.tread, fine, f.rotors, f.spokeSet)),
        piece(`calipers ${f.rotors === 'wave'} ${bare}`, (k) => buildCalipers(k, layoutOf(g), f.rotors === 'wave')),
        ...(f.reservoir && fine ? [piece('reservoir', (k) => buildReservoir(k, true))] : []),
        ...(f.damper && fine ? [piece(`damper ${bare}`, (k) => buildDamper(k, layoutOf(g)))] : []),
      ]),
    };
  }
  made.users++;
  shapes.set(key, made); // now the newest
  return made.geometry;
}

function letGo(geometry: BufferGeometry): void {
  for (const made of shapes.values()) if (made.geometry === geometry) made.users--;
  const idle = [...shapes].filter(([, made]) => made.users <= 0);
  for (const [key, made] of idle.slice(0, Math.max(0, idle.length - SPARE))) {
    made.geometry.dispose();
    shapes.delete(key);
  }
}

// ---- How the rider sits ----

/** Joint positions for the left side; x is mirrored for the right, where below 0 is across the bike. */
interface Stance { hip: V; shoulder: V; head: V; elbow: V; hand: V; knee: V; foot: V }
/** `right`: what that side does otherwise. Hips further out on one side than on the other lean the body over that way. */
type Posed = Stance & { right?: Partial<Stance> };

const HAND: V = [0.325, 1.147, 0.387];
const PEG: V = [0.19, 0.42, -0.085];
const SEATED: Stance = {
  hip: [0.11, 1.03, -0.27], shoulder: [0.19, 1.44, 0.0], head: [0, 1.55, 0.07],
  elbow: [0.5, 1.36, 0.12], hand: HAND, knee: [0.2, 0.92, 0.15], foot: PEG,
};
const STANCES: Record<RiderPose, Posed> = {
  seated: SEATED,
  'no-hander': {
    ...SEATED, shoulder: [0.2, 1.51, -0.16], head: [0, 1.66, -0.13],
    elbow: [0.52, 1.6, -0.12], hand: [0.72, 1.84, -0.06],
  },
  'no-footer': { ...SEATED, knee: [0.4, 1.14, 0.22], foot: [0.62, 1.04, 0.66] },
  superman: {
    hip: [0.11, 1.34, -0.66], shoulder: [0.19, 1.42, -0.14], head: [0, 1.5, 0.0],
    elbow: [0.4, 1.3, 0.14], hand: HAND, knee: [0.14, 1.37, -1.08], foot: [0.15, 1.4, -1.52],
  },
  // The left hand waves.
  'one-hander': {
    ...SEATED, hip: [0.11, 1.12, -0.3], shoulder: [0.19, 1.5, -0.06], head: [0, 1.63, 0.0], elbow: [0.55, 1.58, -0.06], hand: [0.8, 1.82, 0.02],
    right: { hand: HAND, elbow: [0.5, 1.36, 0.12] },
  },
  // The right leg goes over the back of the bike to the left, and the body looks back with it.
  'nac-nac': {
    ...SEATED, hip: [0.24, 1.24, -0.42], shoulder: [0.19, 1.5, -0.05], head: [0, 1.62, 0.02], knee: [0.26, 0.92, 0.1],
    right: { hip: [0.02, 1.24, -0.42], knee: [-0.24, 1.1, -0.78], foot: [-0.6, 0.98, -1.02] },
  },
  // Both legs up outside the arms, boots together in front of the bars.
  'heel-clicker': {
    hip: [0.11, 1.2, -0.16], shoulder: [0.19, 1.52, -0.22], head: [0, 1.66, -0.14],
    elbow: [0.34, 1.26, 0.1], hand: HAND, knee: [0.56, 1.42, 0.22], foot: [0.07, 1.42, 0.62],
  },
  // The right leg comes over the tank to the left.
  'can-can': {
    ...SEATED, hip: [0.2, 1.2, -0.36], shoulder: [0.19, 1.52, -0.16], head: [0, 1.66, -0.1], knee: [0.24, 0.92, 0.14],
    right: { hip: [0.03, 1.2, -0.36], knee: [-0.1, 1.36, 0.02], foot: [-0.48, 1.2, 0.3] },
  },
  // Up over the bars with the legs tucked in, while the bike goes round below.
  'tail-whip': {
    hip: [0.11, 1.68, -0.24], shoulder: [0.19, 1.74, 0.16], head: [0, 1.84, 0.28],
    elbow: [0.46, 1.5, 0.2], hand: HAND, knee: [0.24, 1.56, 0.12], foot: [0.16, 1.3, -0.16],
  },
};
/** Up on the pegs with bent arms and legs, ready for whatever comes. */
const ATTACK: Stance = {
  hip: [0.11, 1.2, -0.4], shoulder: [0.19, 1.5, 0.03], head: [0, 1.62, 0.12],
  elbow: [0.6, 1.42, 0.12], hand: HAND, knee: [0.27, 0.9, 0.16], foot: PEG,
};
/** The inside leg in a corner: out and forward, skimming the ground. */
const OUT_FOOT: V = [0.42, 0.47, 0.5], OUT_KNEE: V = [0.4, 0.95, 0.4];
/** Standing still: one foot down beside the bike. */
const REST_FOOT: V = [0.37, 0.15, -0.02], REST_KNEE: V = [0.46, 0.72, 0.3];
const JOINTS = Object.keys(SEATED) as (keyof Stance)[];
type Joints = Record<keyof Stance, Vector3>;
const jointsOf = (s: Stance) => Object.fromEntries(JOINTS.map((j) => [j, v(s[j])])) as Joints;
/** Left, then right. */
const TARGETS = Object.fromEntries(Object.entries(STANCES).map(([pose, s]) =>
  [pose, [jointsOf(s), jointsOf({ ...s, ...s.right })]])) as unknown as Record<RiderPose, readonly [Joints, Joints]>;
/** How fast the bike goes round under the rider in a tail whip, and to finish the turn when they come back down, rad/s. */
const WHIRL = { on: (2 * Math.PI) / 0.75, back: (2 * Math.PI) / 0.4 };

const ATTACK_AT = jointsOf(ATTACK);
const outFoot = v(OUT_FOOT), outKnee = v(OUT_KNEE), restFoot = v(REST_FOOT), restKnee = v(REST_KNEE);

/** How much of the rider's movement each joint follows. */
const FOLLOW: Record<keyof Stance, number> = {
  hip: 1, shoulder: 1.3, head: 1.5, elbow: 0.6, hand: 0, knee: 0.35, foot: 0,
};
const GRIP = v(HAND), REST_PEG = v(PEG);
/** The ankle and wrist from the points that touch the peg and the grip. */
const ANKLE = new Vector3(0, 0.095, -0.045), WRIST = new Vector3(0, 0.022, -0.092);
const SPINE = REST.shoulder[1] - REST.hips[1];

const ZERO = new Vector3(), UP = new Vector3(0, 1, 0), FRONT = new Vector3(0, 0, 1);
// Scratch, so that a frame makes no garbage.
const hipMid = new Vector3(), chestMid = new Vector3(), lean = new Vector3(), a = new Vector3(), b = new Vector3(), c = new Vector3();
const spine = new Vector3(), pull = new Vector3(), look = new Vector3(), hint = new Vector3(), joint = new Vector3(), end = new Vector3();
/** Which way the front of a bone looks that folds about the axis in `c`. */
const facing = (from: Vector3, to: Vector3) => look.crossVectors(c, look.copy(to).sub(from));
const qTwist = new Quaternion(), q = new Quaternion(), q2 = new Quaternion(), qSpine = new Quaternion(), grips = [new Vector3(), new Vector3()] as const;
const ankles = [new Vector3(), new Vector3()] as const;
const legs = [0, 0];
const limp = Array.from({ length: JOINT.count }, () => new Vector3());
const left = new Vector3(), high = new Vector3(), front = new Vector3(), turned = new Matrix4(), inverse = new Quaternion();
/** Seconds in which the rider goes over from the riding pose to where a fall has the joints. */
const LET_GO = 0.14;
const fade = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** How far `limb` is turned about its own length against `body`, rad. */
function twistOf(body: Quaternion, limb: Quaternion): number {
  qTwist.copy(body).invert().multiply(limb);
  const t = 2 * Math.atan2(qTwist.y, qTwist.w);
  return t > Math.PI ? t - 2 * Math.PI : t < -Math.PI ? t + 2 * Math.PI : t;
}

const MODELS = new WeakMap<Object3D, BikeModel>();
/** The model that owns a root group, for views that only hold its scene node. */
export const bikeModelOf = (root: Object3D): BikeModel | undefined => MODELS.get(root);

export class BikeModel {
  readonly root = new Group();
  /** Sits at the pivot point and carries the rotation. */
  private body = new Group();
  private inner = new Group();
  readonly rearWheel: Object3D;
  readonly frontWheel: Object3D;
  readonly mesh: SkinnedMesh;
  readonly mud: Mud;
  readonly uniforms: BikeUniforms;
  /** Fire from the exhaust, or the light strip. */
  readonly show = new ExhaustShow(this);
  /** Another player's marks are worked out here, from what is seen of their ride. The rider's own come from the session, tick by tick. */
  private seen = new Damage();
  private marks = this.seen;
  private bones: Bone[] = [];
  private layout: Layout;
  private joints = [jointsOf(SEATED), jointsOf(SEATED)] as const;
  /** How far round the bike is in a tail whip, rad. */
  private whirl = 0;
  private livery: Livery = DEFAULT_LIVERY;
  private forms: Forms = STOCK;
  /** Of the left hand, from where a stock bar has it. */
  private gripAt = new Vector3();
  /** Nobody on it, to look at the bike alone. */
  empty = false;
  private fine = true;
  private stabilizers: Stabilizers | null = null;
  private passenger: Passenger | null = null;
  private animated = 0;
  /** For the training wheels: how far it leans to the left, rad, and whether it rolls on the ground. */
  private tilt = 0;
  private rolls = true;
  /** How far the rider has stood up, 0 to 1, and hangs a leg out: + left, - right. */
  private stand = 0;
  private corner = 0;
  private over = 0;
  private bumpy = 0;
  /** 0 to 1: at a standstill, a foot on the ground. */
  private down = 0;
  /** -1 braking hard to 1 pulling away hard, and how fast the bike is coming round, rad/s, + = left. */
  private push = 0;
  private round = 0;
  private lastAhead = 0;
  private lastHeading = 0;
  /** Which way the inside of each limb looked last in a fall, arms then legs, and when. */
  private inside = [0, 1, 2, 3].map(() => new Vector3());
  private wound = [0, 0, 0, 0];
  private fellFor = -1;
  private lastFront = 0;
  private lastRear = 0;

  constructor(readonly geometry: BikeGeometry = PLACEHOLDER, shared: Shared = createShared()) {
    const l = (this.layout = layoutOf(geometry));
    this.mud = new Mud(tonesOf(LOOKS.training));
    const { material, uniforms } = bikeMaterial(this.mud, shared);
    this.uniforms = uniforms;
    this.damage = this.seen;
    // A clean bike is a mended one.
    this.mud.onWash = () => this.seen.mend();

    for (let i = 0; i < R.count; i++) this.bones.push(new Bone());
    const B = this.bones;
    // The bike's bones: wheels hang from the parts that carry them.
    this.inner.add(...B.filter((_, i) => i !== BONE.fork && i !== BONE.frontWheel));
    B[BONE.steering]!.add(B[BONE.fork]!);
    B[BONE.fork]!.add(B[BONE.frontWheel]!);
    B[BONE.steering]!.position.copy(l.head);
    this.frontWheel = B[BONE.frontWheel]!;
    this.rearWheel = B[BONE.rearWheel]!;

    // Bike pieces are written in their bone's own space; the rider is written standing up.
    const rest = B.map(() => new Matrix4());
    const from = (bone: number, x: number, y: number, z = 0) => rest[bone]!.makeTranslation(-x, -y, -z);
    from(R.hips, ...REST.hips);
    from(R.chest, ...REST.chest);
    for (const [side, s] of [[0, 1], [1, -1]] as const) {
      from(R.upperArm + side, s * REST.shoulder[0], REST.shoulder[1]);
      from(R.foreArm + side, s * REST.shoulder[0], REST.shoulder[1] - ARM[0]);
      from(R.thigh + side, s * REST.hip[0], REST.hip[1]);
      from(R.shin + side, s * REST.hip[0], REST.hip[1] - LEG[0]);
    }
    this.mesh = new SkinnedMesh(hold(geometry, STOCK, true), material);
    this.mesh.bind(new Skeleton(B, rest), new Matrix4());
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    // Always near the middle of the bike, and never worth measuring.
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -3000; // in front of nearly everything
    this.inner.add(this.mesh);
    this.body.add(this.inner);
    this.body.rotation.order = 'YXZ';
    this.root.add(this.body);
    MODELS.set(this.root, this);
    this.setLivery(DEFAULT_LIVERY);
    this.placeRider(0, ZERO);
  }

  /** How hard the ground is shaking the wheels, 0 to 1. */
  get rough(): number {
    return this.bumpy;
  }

  get damage(): Damage {
    return this.marks;
  }
  set damage(d: Damage) {
    this.marks = d;
    this.uniforms.uHurt.value = d.values;
  }

  /** Where smoke comes from, in the world. */
  hot(out: Vector3): Vector3 {
    return out.set(0, 0.7, 0.2).applyQuaternion(this.root.quaternion).add(this.root.position);
  }

  private hinge(): void {
    hingesOf(this.layout, this.forms.bars).forEach((h, i) => this.uniforms.uHinges.value[i]!.copy(h));
  }

  private reshape(forms: Forms, fine: boolean): void {
    const old = this.mesh.geometry;
    this.forms = forms;
    this.fine = fine;
    this.mesh.geometry = hold(this.geometry, forms, fine);
    letGo(old);
  }

  /** Updates only the built shapes, without repainting or redrawing decals. */
  setShapes(given?: Partial<Style>): void {
    const style = { ...STOCK, ...given }, was = this.forms;
    if (SHAPES.some((s) => style[s] !== was[s])) this.reshape(Object.fromEntries(SHAPES.map((s) => [s, style[s]])) as unknown as Forms, this.fine);
    this.gripAt.set(...GRIP_AT[style.bars]);
    this.hinge();
  }

  setLivery(l: Livery): void {
    this.livery = { ...l };
    const style = { ...STOCK, ...l.style };
    this.setShapes(l.style);
    if (!!style.stabilizers !== !!this.stabilizers) {
      this.stabilizers?.group.removeFromParent();
      this.stabilizers = style.stabilizers ? new Stabilizers() : null;
      if (this.stabilizers) this.bones[BONE.body]!.add(this.stabilizers.group);
    }
    if (!!style.passenger !== !!this.passenger) {
      this.passenger?.dispose();
      this.passenger = style.passenger ? new Passenger() : null;
      if (this.passenger) this.inner.add(this.passenger.group);
    }
    paint(this.uniforms, l, this.geometry.engine === 'electric');
    this.show.use(style);
    this.uniforms.uDecals.value.dispose();
    this.uniforms.uDecals.value = decalSheet(l);
  }

  setRiderColour(hex: number): void {
    if (this.livery.jersey !== hex) this.setLivery({ ...this.livery, jersey: hex });
  }

  /** A plainer shape for bikes far away. */
  setDetail(fine: boolean): void {
    if (fine !== this.fine) this.reshape(this.forms, fine);
  }

  /** Gives back what belongs to this bike alone; shapes are shared. */
  dispose(): void {
    this.root.removeFromParent();
    this.passenger?.dispose();
    letGo(this.mesh.geometry);
    (this.mesh.material as { dispose(): void }).dispose();
    this.uniforms.uDecals.value.dispose();
    this.mesh.skeleton.dispose();
  }

  /**
   * How a rider would carry themselves here: standing over rough ground, at speed
   * and in the air; sitting with the inside leg out in a corner. Looks only: the
   * sim's own rider moves on top of it. Call before `animate`.
   */
  carry(o: { x: number; y: number; z: number; w: number }, velocity: { x: number; y: number; z: number }, grounded: boolean, front: number, rear: number, dt: number): void {
    if (!(dt > 0)) return;
    if (this.marks === this.seen) {
      if (dt >= 1) this.seen.jump();
      this.seen.step(o, velocity, grounded, dt);
    }
    if (dt >= 1) this.stand = this.over = this.corner = this.bumpy = this.push = this.round = this.down = 0;
    const rate = (Math.abs(front - this.lastFront) + Math.abs(rear - this.lastRear)) / dt;
    this.lastFront = front;
    this.lastRear = rear;
    this.bumpy += (fade(0.35, 1.1, rate) - this.bumpy) * (1 - Math.exp(-dt * (rate > 0.7 ? 7 : 1.6)));
    const speed = Math.hypot(velocity.x, velocity.z);
    // The bike's left side dips as it leans left.
    const lean = -2 * (o.x * o.y + o.w * o.z), upright = 1 - 2 * (o.x * o.x + o.z * o.z);
    this.tilt = Math.atan2(lean, Math.max(0.05, upright));
    this.rolls = grounded && upright > 0.2;
    const deep = fade(0.24, 0.5, Math.abs(lean));
    const corner = grounded && upright > 0.35 ? Math.sign(lean) * deep * fade(2, 5, speed) * (1 - fade(16, 22, speed)) * (1 - 0.7 * this.bumpy) : 0;
    const stand = upright < 0.35 ? 0 : !grounded ? 1 : Math.max(this.bumpy, fade(8, 13, speed) * 0.85) * (1 - deep) * fade(1.5, 4, speed);
    // Forwards along the bike, and which way that is.
    const fx = 2 * (o.x * o.z + o.w * o.y), fz = 1 - 2 * (o.x * o.x + o.y * o.y);
    const ahead = velocity.x * fx + velocity.z * fz, heading = Math.atan2(fx, fz);
    let came = heading - this.lastHeading;
    if (came > Math.PI) came -= 2 * Math.PI;
    else if (came < -Math.PI) came += 2 * Math.PI;
    const jumped = dt >= 1;
    const push = jumped || upright < 0.35 ? 0 : Math.max(-1, Math.min(1, (ahead - this.lastAhead) / dt / 8)) * (grounded ? 1 : 0.2);
    const round = jumped || !grounded || upright < 0.35 ? 0 : Math.max(-2, Math.min(2, came / dt)) * fade(1, 4, speed);
    this.lastAhead = ahead;
    this.lastHeading = heading;
    this.push += (push - this.push) * (1 - Math.exp(-dt * 5));
    this.round += (round - this.round) * (1 - Math.exp(-dt * 5));
    const down = grounded && speed < 0.7 && upright > 0.85 ? 1 : 0;
    this.down = jumped ? down : this.down + (down - this.down) * (1 - Math.exp(-dt * (down ? 4 : 9)));
    this.corner += (corner - this.corner) * (1 - Math.exp(-dt * 7));
    // Which side it lies over to, + = left, on the ground at any speed.
    const over = grounded && upright > 0 ? Math.sign(lean) * fade(0.2, 0.6, Math.abs(lean)) * fade(2, 5, speed) : 0;
    this.over += (over - this.over) * (1 - Math.exp(-dt * 7));
    this.stand += (stand - this.stand) * (1 - Math.exp(-dt * 6));
  }

  /** Moves wheels, suspension, bars and rider. Placing the whole bike is the caller's job. */
  animate(p: BikeParts, dt: number): void {
    const g = this.geometry, l = this.layout, B = this.bones;
    B[BONE.steering]!.quaternion.setFromAxisAngle(l.axis, p.steer);
    B[BONE.fork]!.position.copy(l.axis).multiplyScalar(p.frontTravel - l.forkLength);
    this.frontWheel.rotation.x = p.frontSpin;
    const axle = this.rearWheel.position.set(0, g.rearRadius + p.rearTravel, g.rearZ);
    this.rearWheel.rotation.set(p.rearSpin, 0, 0);
    this.uniforms.uChain.value = chainOffset(p.rearSpin);
    const arm = B[BONE.swingarm]!;
    arm.position.copy(l.pivot);
    a.copy(l.pivot).sub(axle);
    face(a, UP, arm.quaternion);
    // The shock's lower eye rides on the swingarm.
    const shock = B[BONE.shock]!;
    a.copy(l.pivot).lerp(axle, 0.3);
    a.y += 0.03;
    shock.position.copy(a);
    b.copy(l.shockTop).sub(a);
    shock.scale.y = b.length();
    shock.quaternion.setFromUnitVectors(UP, b.normalize());

    const k = 1 - Math.exp(-dt * 16);
    const target = TARGETS[p.rider];
    for (const j of JOINTS) {
      for (const side of [0, 1] as const) {
        a.copy(target[side][j]);
        if (p.rider === 'seated') a.lerp(ATTACK_AT[j], this.stand);
        this.joints[side][j].lerp(a, k);
      }
    }
    this.stabilizers?.group.position.copy(axle);
    this.stabilizers?.update(this.tilt, g.rearRadius, this.rolls, p.rearSpin, dt);
    this.spinUnder(p.rider === 'tail-whip', dt);
    this.animated = Math.min(dt, 0.1);
    if (this.passenger) {
      this.passenger.group.visible = this.fine;
      this.passenger.sit(this.whirl === 0 ? null : { q: qTwist.setFromAxisAngle(l.axis, this.whirl), head: l.head }, this.animated);
    }
    lean.set(p.leanSide, p.leanUp, p.leanForward);
    // Bent bars are held where they are.
    for (let i = R.hips; i < R.count; i++) B[i]!.scale.setScalar(1);
    this.placeRider(p.steer + this.marks.get('barTurn'), lean);
    if (!this.empty) return;
    // Shrunk to nothing, all in one spot: else the skin between two bones would still be there as a line.
    for (let i = R.hips; i < R.count; i++) {
      B[i]!.scale.setScalar(0);
      B[i]!.position.copy(l.pivot);
    }
  }

  /** Tail whip: all but the bars, fork and front wheel goes round the steering, always on to a whole turn. */
  private spinUnder(on: boolean, dt: number): void {
    const B = this.bones, body = B[BONE.body]!, whole = 2 * Math.PI;
    if (on) this.whirl = (this.whirl + WHIRL.on * dt) % whole;
    else if (this.whirl > 0) this.whirl = this.whirl + WHIRL.back * dt >= whole ? 0 : this.whirl + WHIRL.back * dt;
    body.position.set(0, 0, 0);
    body.quaternion.identity();
    if (this.whirl === 0) return;
    q.setFromAxisAngle(this.layout.axis, this.whirl);
    for (const i of [BONE.body, BONE.swingarm, BONE.shock, BONE.rearWheel]) {
      const o = B[i]!;
      o.position.sub(this.layout.head).applyQuaternion(q).add(this.layout.head);
      o.quaternion.premultiply(q);
    }
  }

  private placeRider(steer: number, moved: Vector3): void {
    const B = this.bones, l = this.layout, both = this.joints, J = both[0];
    const barOf = both.map((j) => 1 - fade(0.04, 0.22, j.hand.distanceTo(GRIP))), pegOf = both.map((j) => 1 - fade(0.04, 0.22, j.foot.distanceTo(REST_PEG)));
    // Riding as usual only with both hands and both feet where they belong.
    const onBar = Math.min(barOf[0]!, barOf[1]!), onPeg = Math.min(pegOf[0]!, pegOf[1]!);

    // The leg on the inside of a corner is off its peg, higher the further the bike leans over it.
    const out = this.corner * onPeg * onBar;
    legs[0] = Math.max(0, out);
    legs[1] = Math.max(0, -out);
    const rest = this.down * onPeg * onBar * (1 - Math.abs(out));

    // Where the hands and ankles have to be.
    for (const side of [0, 1] as const) {
      const s = side ? -1 : 1, J = both[side], onBar = barOf[side]!, onPeg = pegOf[side]!;
      q.setFromAxisAngle(l.axis, steer * onBar);
      const grip = grips[side].copy(J.hand).addScaledVector(this.gripAt, onBar);
      grip.x *= s;
      grip.sub(l.head).applyQuaternion(q).add(l.head).addScaledVector(moved, FOLLOW.hand * (1 - onBar));
      const ankle = ankles[side].copy(J.foot);
      ankle.x *= s;
      ankle.addScaledVector(ANKLE, onPeg);
      if (legs[side]! > 0) ankle.lerp(a.set(outFoot.x * s, outFoot.y + 0.14 * legs[side]!, outFoot.z), legs[side]!);
      if (side === 0 && rest > 0) ankle.lerp(restFoot, rest);
    }

    hipMid.set((J.hip.x - both[1].hip.x) / 2, J.hip.y, J.hip.z).addScaledVector(moved, FOLLOW.hip);
    chestMid.set(0, J.shoulder.y, J.shoulder.z).addScaledVector(moved, FOLLOW.shoulder);
    // Weight: back under braking, forwards under power, the hips to the outside of a corner and off to one side over a foot on the ground.
    const seated = onBar * onPeg;
    hipMid.z += seated * (this.push > 0 ? 0.03 : 0.1) * this.push;
    hipMid.x += seated * (0.05 * rest - 0.05 * this.corner);
    chestMid.z += seated * (this.push > 0 ? 0.09 : 0.05) * this.push;
    chestMid.y -= seated * 0.05 * Math.abs(this.push);
    chestMid.x += seated * (0.03 * rest - 0.07 * this.corner);
    // Out over the side the right stick asks for: hips off the seat, chest low on that side.
    const slung = Math.max(-1, Math.min(1, moved.x / TUNING.rider.reachSide)) * seated, far = Math.abs(slung);
    hipMid.x += 0.1 * slung + 0.05 * this.corner * far * seated;
    hipMid.y -= 0.05 * far;
    // Over the high side the chest stays above the bars, or the low arm would hang straight down.
    const high_ = Math.max(0, -this.over * Math.sign(slung));
    chestMid.x += (0.24 - 0.2 * high_) * slung + 0.07 * this.corner * far * seated;
    chestMid.y -= (0.13 - 0.04 * high_) * far;
    chestMid.z += (0.05 + 0.07 * high_) * far;
    // A spine does not stretch: the chest sits its own length from the hips.
    spine.copy(chestMid).sub(hipMid).normalize();
    chestMid.copy(hipMid).addScaledVector(spine, SPINE);
    // Arms and legs only reach so far; beyond that they pull the body along.
    const reach = (from: Vector3, x: number, to: Vector3, most: number) => {
      a.set(x, 0, 0).add(from);
      pull.copy(to).sub(a);
      const over = pull.length() - most;
      return over > 0 ? pull.multiplyScalar(over / (over + most)) : pull.set(0, 0, 0);
    };
    for (let pass = 0; pass < 3; pass++) {
      for (const side of [0, 1] as const) {
        reach(chestMid, (side ? -1 : 1) * REST.shoulder[0], grips[side], ARM[0] + ARM[1] + 0.03);
        chestMid.addScaledVector(pull, 0.6);
        hipMid.addScaledVector(pull, 0.45);
      }
      for (const side of [0, 1] as const) {
        reach(hipMid, (side ? -1 : 1) * REST.hip[0], ankles[side], (LEG[0] + LEG[1]) * 0.985);
        hipMid.addScaledVector(pull, 0.6);
        chestMid.addScaledVector(pull, 0.45);
      }
    }
    // However far back or down they go, they do not pass through the seat or the fender.
    const over = 1.055 + Math.max(0, -0.55 - hipMid.z) * 0.22 - Math.max(0, Math.abs(hipMid.x) - 0.08) * 0.9;
    if (hipMid.y < over) {
      chestMid.y += (over - hipMid.y) * 0.5;
      hipMid.y = over;
    }
    spine.copy(chestMid).sub(hipMid).normalize();

    // Body: the chest turns a little with the bars, the hips stay with the bike.
    a.copy(spine).negate();
    hang(a, FRONT, qSpine);
    b.set(0, 1, 0).lerp(spine, 0.65).normalize().negate();
    hang(b, FRONT, B[R.hips]!.quaternion);
    B[R.hips]!.position.copy(hipMid);
    q2.setFromAxisAngle(UP, steer * 0.3 * onBar + 0.1 * this.round * seated + 0.22 * slung * (1 - high_));
    B[R.chest]!.quaternion.copy(q2).multiply(qSpine);
    const chestAt = B[R.chest]!.position.copy(hipMid).addScaledVector(spine, REST.chest[1] - REST.hips[1]);
    // Now that the shoulders are turned: whatever an arm still lacks, the upper body gives.
    for (let pass = 0; pass < 2; pass++)
      for (const side of [0, 1] as const) {
        a.set((side ? -1 : 1) * REST.shoulder[0], REST.shoulder[1] - REST.chest[1], 0).applyQuaternion(B[R.chest]!.quaternion).add(chestAt);
        pull.copy(grips[side]).sub(a);
        const lacks = pull.length() - (ARM[0] + ARM[1] + 0.04);
        if (lacks > 0 && far > 0) chestAt.addScaledVector(pull.normalize(), lacks);
      }

    // Head: on the neck, eyes ahead and level with the horizon as far as a neck allows.
    const chestQ = B[R.chest]!.quaternion;
    const head = B[R.head]!;
    head.position.set(0, REST.neck[1] - REST.chest[1] + 0.015, 0.012).applyQuaternion(chestQ).add(B[R.chest]!.position);
    q.copy(this.root.quaternion).multiply(this.body.quaternion).invert();
    c.copy(UP).applyQuaternion(q);
    const roll = c.y > 0.2 ? Math.max(-0.55, Math.min(0.55, Math.atan2(c.x, c.y) * 0.65)) : 0;
    const nod = Math.max(-0.1, Math.min(0.32, (J.shoulder.y - J.hip.y < 0.25 ? -0.1 : 0.08)));
    head.quaternion.setFromAxisAngle(UP, Math.max(-0.95, Math.min(0.95, steer * 0.7 + this.corner * 0.3 + this.round * 0.3))).multiply(q2.setFromAxisAngle(FRONT, -roll)).multiply(q2.setFromAxisAngle(a.set(1, 0, 0), nod));

    for (const side of [0, 1] as const) {
      const s = side ? -1 : 1, J = both[side], onBar = barOf[side]!, onPeg = pegOf[side]!;
      // ---- Arm: hand on the grip, or held out at the end of the forearm ----
      const hand = B[R.hand + side]!;
      q.setFromAxisAngle(l.axis, steer).multiply(q2.setFromAxisAngle(a.set(1, 0, 0), 0.3));
      end.copy(grips[side]).addScaledVector(a.copy(WRIST).applyQuaternion(q), onBar);
      a.set(s * REST.shoulder[0], REST.shoulder[1] - REST.chest[1], 0).applyQuaternion(chestQ).add(B[R.chest]!.position);
      hint.copy(J.elbow);
      hint.x *= s;
      hint.addScaledVector(moved, FOLLOW.elbow);
      // The outside elbow comes up and pushes the bar down into the corner.
      // The low arm stays bent with its elbow out.
      hint.x += s * 0.12 * high_ * far * (s * slung < 0 ? 1 : 0);
      hint.y += seated * (0.2 * Math.max(0, -s * this.corner) - 0.1 * Math.max(0, s * this.corner) - 0.12 * rest);
      let stretch = bendJoint(a, end, ARM[0], ARM[1], hint, joint);
      this.limb(R.upperArm + side, a, joint, b.set(-s * 0.2, 0.2, 1), stretch);
      this.limb(R.foreArm + side, joint, end, b.set(0, 0.6, 1), stretch);
      hand.position.copy(end);
      b.copy(end).sub(joint);
      face(b, UP, hand.quaternion).slerp(q, onBar);

      // ---- Leg: foot flat on the peg, or pointing on from the shin ----
      const foot = B[R.foot + side]!;
      a.set(s * REST.hip[0], REST.hip[1] - REST.hips[1], 0).applyQuaternion(B[R.hips]!.quaternion).add(hipMid);
      hint.copy(J.knee);
      hint.x *= s;
      hint.addScaledVector(moved, FOLLOW.knee);
      // The knee on that side opens out, the other holds on to the tank.
      hint.x += Math.max(0, s * slung) * s * (0.3 - 0.26 * high_) - Math.max(0, -s * slung) * s * 0.06;
      if (legs[side]! > 0) hint.lerp(a.set(outKnee.x * s, outKnee.y, outKnee.z), legs[side]!);
      if (side === 0 && rest > 0) hint.lerp(restKnee, rest);
      a.set(s * REST.hip[0], REST.hip[1] - REST.hips[1], 0).applyQuaternion(B[R.hips]!.quaternion).add(hipMid);
      stretch = bendJoint(a, ankles[side], LEG[0], LEG[1], hint, joint);
      c.copy(joint).sub(a).add(b.copy(joint).sub(ankles[side])).normalize(); // out over the knee
      this.limb(R.thigh + side, a, joint, c, stretch);
      this.limb(R.shin + side, joint, ankles[side], c, stretch);
      foot.position.copy(ankles[side]);
      b.set(s * 0.2, 0.06, 1);
      face(b, UP, q);
      foot.quaternion.copy(B[R.shin + side]!.quaternion).multiply(q2.setFromAxisAngle(a.set(1, 0, 0), 0.7 - 0.9 * legs[side]!)).slerp(q, side === 0 && rest > 0.5 ? 1 : onPeg * (1 - legs[side]!));
    }
  }

  /**
   * Puts the rider where a fall has them, off the bike: `animate` first, for the bike and for
   * the pose let go of. The joints are world positions, `t` of the way from `from` to `to`.
   */
  fall(from: FallenView, to: FallenView, t: number): void {
    const B = this.bones, L = limp;
    inverse.copy(this.root.quaternion).invert();
    for (let i = 0; i < L.length; i++) {
      const p = from.joints[i]!, n = to.joints[i]!;
      L[i]!.set(p.x + (n.x - p.x) * t, p.y + (n.y - p.y) * t, p.z + (n.z - p.z) * t).sub(this.root.position).applyQuaternion(inverse);
    }
    const time = from.time + (to.time - from.time) * t;
    this.passenger?.float(time, this.root, 0);
    const awake = Math.max(0, from.awake + (to.awake - from.awake) * t);
    // The first moments still have the hands and feet near where the drawn rider held on.
    const held = 1 - fade(0, LET_GO, time);
    if (held > 0) {
      const keep = (i: number, bone: number, x = 0, y = 0) => L[i]!.lerp(a.set(x, y, 0).applyQuaternion(B[bone]!.quaternion).add(B[bone]!.position), held);
      keep(JOINT.head, R.head, 0, 0.11);
      keep(JOINT.waist, R.chest);
      for (const [side, s] of [[0, 1], [1, -1]] as const) {
        keep(JOINT.shoulder + side, R.chest, s * REST.shoulder[0], REST.shoulder[1] - REST.chest[1]);
        keep(JOINT.hip + side, R.hips, s * REST.hip[0]);
        keep(JOINT.elbow + side, R.foreArm + side);
        keep(JOINT.hand + side, R.hand + side);
        keep(JOINT.knee + side, R.shin + side);
        keep(JOINT.foot + side, R.foot + side);
      }
    }

    const waist = L[JOINT.waist]!;
    /** Turns a bone by the line across the body, left, and the one up it. */
    const turn = (l: Vector3, r: Vector3, up: Vector3, out: Quaternion) => {
      high.copy(up).normalize();
      left.copy(l).sub(r);
      left.addScaledVector(high, -left.dot(high)).normalize();
      front.crossVectors(left, high);
      out.setFromRotationMatrix(turned.makeBasis(left, high, front));
    };
    const hips = B[R.hips]!, chest = B[R.chest]!, head = B[R.head]!;
    const since = time - this.fellFor, fresh = !(since >= 0 && since < 0.12);
    this.fellFor = time;
    if (fresh) this.wound.fill(0);
    hips.position.copy(L[JOINT.hip]!).add(L[JOINT.hip + 1]!).multiplyScalar(0.5);
    turn(L[JOINT.hip]!, L[JOINT.hip + 1]!, a.copy(waist).sub(hips.position), hips.quaternion);
    chest.position.copy(waist);
    b.copy(L[JOINT.shoulder]!).add(L[JOINT.shoulder + 1]!).multiplyScalar(0.5);
    turn(L[JOINT.shoulder]!, L[JOINT.shoulder + 1]!, a.copy(b).sub(waist), chest.quaternion);
    // A back only twists so far: the rest of the turn is taken by the hips.
    const twisted = twistOf(hips.quaternion, chest.quaternion), over = Math.abs(twisted) - 0.6;
    if (over > 0) hips.quaternion.multiply(q2.setFromAxisAngle(UP, Math.sign(twisted) * over * 0.6));
    head.position.set(0, REST.neck[1] - REST.chest[1] + 0.015, 0.012).applyQuaternion(chest.quaternion).add(waist);
    turn(L[JOINT.shoulder]!, L[JOINT.shoulder + 1]!, a.copy(L[JOINT.head]!).sub(head.position), head.quaternion);
    if (awake > 0) {
      // Come to: breathing hard, and looking round to where the bike lies.
      const wake = fade(0.1, 0.8, awake);
      a.set(0, 0.5, 0).sub(head.position).normalize();
      left.set(1, 0, 0).applyQuaternion(head.quaternion);
      front.copy(FRONT).applyQuaternion(head.quaternion);
      const to = Math.atan2(a.dot(left), a.dot(front));
      head.quaternion.multiply(q2.setFromAxisAngle(UP, wake * (0.6 * Math.max(-1.2, Math.min(1.2, to)) + 0.12 * Math.sin(awake * 1.7))));
      chest.quaternion.multiply(q2.setFromAxisAngle(a.set(1, 0, 0), 0.025 * wake * Math.sin(awake * 5)));
    }

    // A sleeve or leg wound up too far goes back at this rate, slowly in one who lies there.
    const unwind = fresh ? Infinity : since * (awake > 0 ? 2 : 40);
    for (const side of [0, 1] as const) {
      const shoulder = L[JOINT.shoulder + side]!, elbow = L[JOINT.elbow + side]!, wrist = L[JOINT.hand + side]!;
      const hip = L[JOINT.hip + side]!, knee = L[JOINT.knee + side]!, ankle = L[JOINT.foot + side]!;
      this.fold(side, shoulder, elbow, wrist, 1, chest.quaternion, fresh ? -1 : since, unwind);
      this.roll(side, R.upperArm + side, chest.quaternion, shoulder, elbow, ARM[0], unwind);
      this.limb(R.foreArm + side, elbow, wrist, facing(elbow, wrist), wrist.distanceTo(elbow) / ARM[1]);
      const hand = B[R.hand + side]!;
      hand.position.copy(wrist);
      face(b.copy(wrist).sub(elbow), high.crossVectors(b, c), hand.quaternion);
      this.fold(2 + side, hip, knee, ankle, -1, hips.quaternion, fresh ? -1 : since, unwind);
      this.roll(2 + side, R.thigh + side, hips.quaternion, hip, knee, LEG[0], unwind);
      this.limb(R.shin + side, knee, ankle, facing(knee, ankle), ankle.distanceTo(knee) / LEG[1]);
      const foot = B[R.foot + side]!;
      foot.position.copy(ankle);
      // Feet move a little when the rider comes to.
      const stir = 0.1 * fade(0.2, 0.9, awake) * Math.sin(awake * 2.6 + side * 2);
      foot.quaternion.copy(B[R.shin + side]!.quaternion).multiply(q2.setFromAxisAngle(a.set(1, 0, 0), 0.45 + stir));
    }
  }

  /**
   * Leaves in `c` the axis a limb folds about, from which way its front looks: by its bend, or when it is all but straight by the
   * body that carries it. It comes round to that in the time since the last frame, so that a leg
   * that goes straight and bends again does not spin; `since` below 0 starts anew.
   */
  private fold(limb: number, from: Vector3, middle: Vector3, to: Vector3, way: number, body: Quaternion, since: number, most: number): void {
    b.copy(middle).sub(from).normalize();
    // The body's front, swung with the limb.
    front.copy(FRONT).applyQuaternion(body);
    a.set(0, -1, 0).applyQuaternion(body);
    front.applyQuaternion(q2.setFromUnitVectors(a, b));
    c.copy(from).add(to).multiplyScalar(0.5).sub(middle).multiplyScalar(way * 8);
    // Square to the line from end to end, so that it serves both halves however far they are folded.
    b.copy(to).sub(from).normalize();
    c.addScaledVector(b, -c.dot(b));
    const bent = Math.min(1, c.length());
    c.addScaledVector(front, 0.3 * (1 - bent) + 0.02).normalize();
    // Kept in the world's axes: the bike turns on its own.
    const kept = this.inside[limb]!;
    q2.copy(inverse).invert();
    if (since < 0) kept.copy(c).applyQuaternion(q2);
    else {
      a.copy(c).applyQuaternion(q2);
      // Round the limb the shorter way, never through it in one go.
      b.applyQuaternion(q2);
      const off = kept.angleTo(a);
      const round = front.crossVectors(kept, a).dot(b) < 0 ? -1 : 1;
      if (off > 2.8) front.copy(b).multiplyScalar(round);
      if (front.lengthSq() > 1e-12)
        kept.applyAxisAngle(front.normalize(), Math.min(most, off * (1 - Math.exp(-since * (5 + 45 * bent * bent))))).normalize();
    }
    // As the axis it folds about, which stays square to both halves.
    c.copy(kept).applyQuaternion(inverse);
    b.copy(to).sub(from);
    c.crossVectors(b, a.copy(c)).normalize();
  }

  /** The upper half of a limb takes half of the turn between body and lower half, so that no sleeve is wrung at one end. */
  private roll(limb: number, bone: number, body: Quaternion, from: Vector3, to: Vector3, length: number, most: number): void {
    this.limb(bone, from, to, facing(from, to), from.distanceTo(to) / length);
    const o = this.bones[bone]!;
    // Past half way round it goes on the way it was turning, not back the other.
    const last = this.wound[limb]!;
    let t = twistOf(body, o.quaternion);
    if (Math.abs(last) > 2 && t * last < 0) t += Math.sign(last) * 2 * Math.PI;
    if (Math.abs(t) > 4.4) t -= Math.sign(t) * 2 * Math.PI;
    t = last + Math.max(-most, Math.min(most, t - last));
    this.wound[limb] = t;
    o.quaternion.multiply(q2.setFromAxisAngle(UP, -0.5 * t));
  }

  private limb(bone: number, from: Vector3, to: Vector3, front: Vector3, stretch: number): void {
    const o = this.bones[bone]!;
    o.position.copy(from);
    o.scale.y = stretch;
    pull.copy(to).sub(from);
    hang(pull, front, o.quaternion);
  }

  /** The scripted rep lab's way of posing the bike. */
  update(p: BikePose, dt: number): void {
    // Rotate about whatever is holding the bike up.
    const pivotY = p.frontGrounded || p.rearGrounded ? 0 : 0.8;
    const pivotZ =
      p.rearGrounded === p.frontGrounded ? 0 : p.rearGrounded ? this.geometry.rearZ : this.geometry.frontZ;
    this.body.position.set(0, p.height + pivotY, pivotZ);
    this.inner.position.set(0, -pivotY, -pivotZ);
    this.body.rotation.set(-p.pitch, p.yaw, p.roll);
    this.animate({
      frontTravel: p.frontCompression, rearTravel: p.rearCompression,
      frontSpin: p.frontSpin, rearSpin: p.rearSpin, steer: p.steer, rider: p.rider,
      leanSide: 0, leanForward: 0, leanUp: 0,
    }, dt);
  }
}
