import {
  BoxGeometry, CapsuleGeometry, CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, SphereGeometry,
  TorusGeometry, Vector3, type BufferGeometry, type Material, type Object3D,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { RiderPose } from '../contracts/sim.ts';
import type { BikePose } from './pose.ts';

export const WHEEL_RADIUS = 0.34;
/** Radius of the tyre's rounded cross-section, as the physics has it. */
export const TYRE_SECTION = 0.05;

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

type V = readonly [number, number, number];
const v = ([x, y, z]: V) => new Vector3(x, y, z);
const UP = new Vector3(0, 1, 0);

const mat = (color: number, roughness = 0.6, metalness = 0.1) =>
  new MeshStandardMaterial({ color, roughness, metalness });

const RUBBER = mat(0x17181a, 0.95, 0);
const METAL = mat(0xc4c9cf, 0.35, 0.7);
const DARK = mat(0x34373c, 0.5, 0.5);
const PLASTIC = mat(0xf2541b, 0.45);
const WHITE = mat(0xf4f1ea, 0.5);
const KIT = mat(0x1f6f8b, 0.8, 0);
const PANTS = mat(0x23303f, 0.85, 0);
const GLOVE = mat(0x141414, 0.8, 0);
const VISOR = mat(0x0c1a26, 0.15, 0.4);

function mesh(geometry: BufferGeometry, material: Material, parent: Object3D, at?: V): Mesh {
  const m = new Mesh(geometry, material);
  if (at) m.position.set(...at);
  m.castShadow = true;
  parent.add(m);
  return m;
}

const unitTube = new CylinderGeometry(1, 1, 1, 12);

/** Stretches a mesh of length 1 along +Y so that it joins two points. */
function span(m: Mesh, a: Vector3, b: Vector3, radius: number): void {
  const d = b.clone().sub(a);
  const length = d.length();
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  m.scale.set(radius, length, radius);
}

function tube(parent: Object3D, a: V, b: V, radius: number, material: Material): Mesh {
  const m = mesh(unitTube, material, parent);
  span(m, v(a), v(b), radius);
  return m;
}

function block(parent: Object3D, size: V, at: V, tilt: number, material: Material): Mesh {
  const m = mesh(new BoxGeometry(...size), material, parent, at);
  m.rotation.x = tilt;
  return m;
}

function wheel(radius: number): Group {
  const g = new Group();
  const tyre = mesh(new TorusGeometry(radius - TYRE_SECTION, TYRE_SECTION, 12, 48), RUBBER, g);
  tyre.rotation.y = Math.PI / 2;
  const rim = mesh(new TorusGeometry(radius - 0.135, 0.016, 8, 40), METAL, g);
  rim.rotation.y = Math.PI / 2;
  // Knobs and spokes are one mesh each, to keep the number of draw calls down.
  const knobs: BufferGeometry[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r = radius - 0.0175;
    knobs.push(new BoxGeometry(0.085, 0.035, 0.045)
      .applyMatrix4(new Matrix4().makeRotationX(a).setPosition(0, Math.cos(a) * r, Math.sin(a) * r)));
  }
  mesh(mergeGeometries(knobs), RUBBER, g);
  const spokes: BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const length = radius - 0.13;
    spokes.push(new CylinderGeometry(0.008, 0.008, length, 5)
      .translate(0, length / 2, 0).applyMatrix4(new Matrix4().makeRotationX((i / 9) * Math.PI * 2)));
  }
  mesh(mergeGeometries(spokes), METAL, g);
  tube(g, [-0.07, 0, 0], [0.07, 0, 0], 0.045, DARK);
  return g;
}

/** Joint positions for one side; x is mirrored for the other. */
interface Stance { hip: V; shoulder: V; head: V; elbow: V; hand: V; knee: V; foot: V }

const HAND: V = [0.31, 1.14, 0.39];
const PEG: V = [0.19, 0.44, -0.08];
const SEATED: Stance = {
  hip: [0.11, 0.99, -0.27], shoulder: [0.19, 1.42, -0.01], head: [0, 1.64, 0.1],
  elbow: [0.34, 1.24, 0.14], hand: HAND, knee: [0.2, 0.92, 0.15], foot: PEG,
};
const STANCES: Record<RiderPose, Stance> = {
  seated: SEATED,
  'no-hander': {
    ...SEATED, shoulder: [0.2, 1.5, -0.14], head: [0, 1.75, -0.1],
    elbow: [0.52, 1.6, -0.12], hand: [0.82, 1.82, -0.06],
  },
  'no-footer': { ...SEATED, knee: [0.4, 1.14, 0.22], foot: [0.62, 1.04, 0.66] },
  superman: {
    hip: [0.11, 1.34, -0.66], shoulder: [0.19, 1.42, -0.14], head: [0, 1.62, 0.04],
    elbow: [0.3, 1.3, 0.14], hand: HAND, knee: [0.14, 1.37, -1.08], foot: [0.15, 1.4, -1.52],
  },
};
const JOINTS = Object.keys(SEATED) as (keyof Stance)[];

/** How much of the rider's movement each joint follows. */
const FOLLOW: Record<keyof Stance, number> = {
  hip: 1, shoulder: 1.3, head: 1.5, elbow: 0.6, hand: 0, knee: 0.35, foot: 0,
};

class Rider {
  readonly group = new Group();
  private joints = Object.fromEntries(JOINTS.map((k) => [k, v(SEATED[k])])) as Record<keyof Stance, Vector3>;
  private limbs: { mesh: Mesh; from: keyof Stance; to: keyof Stance; side: number; radius: number }[] = [];
  private kit = KIT.clone();
  private torso = mesh(new CapsuleGeometry(0.15, 0.3, 6, 12), this.kit, this.group);
  private hips = mesh(new SphereGeometry(0.14, 16, 12), PANTS, this.group);
  private head = new Group();
  private hands: Mesh[] = [];
  private boots: Mesh[] = [];
  private lean = new Vector3();
  private turn = 0;

  constructor(private barPivot: Vector3, private barAxis: Vector3) {
    const limb = (from: keyof Stance, to: keyof Stance, radius: number, material: Material) => {
      for (const side of [-1, 1])
        this.limbs.push({ mesh: mesh(unitTube, material, this.group), from, to, side, radius });
    };
    limb('shoulder', 'elbow', 0.062, this.kit);
    limb('elbow', 'hand', 0.05, this.kit);
    limb('hip', 'knee', 0.085, PANTS);
    limb('knee', 'foot', 0.062, PANTS);
    for (const side of [-1, 1]) {
      this.hands[side + 1] = mesh(new SphereGeometry(0.06, 10, 8), GLOVE, this.group);
      this.boots[side + 1] = mesh(new BoxGeometry(0.13, 0.13, 0.23), WHITE, this.group);
    }
    this.group.add(this.head);
    mesh(new SphereGeometry(0.155, 24, 18), WHITE, this.head);
    mesh(new TorusGeometry(0.15, 0.022, 8, 32), PLASTIC, this.head).rotation.y = Math.PI / 2;
    mesh(new BoxGeometry(0.21, 0.08, 0.06), VISOR, this.head, [0, 0.005, 0.135]);
    block(this.head, [0.19, 0.025, 0.15], [0, 0.11, 0.15], -0.15, PLASTIC);
    block(this.head, [0.17, 0.08, 0.11], [0, -0.09, 0.11], 0.1, PLASTIC);
    this.apply();
  }

  setColour(hex: number): void {
    this.kit.color.setHex(hex);
  }

  update(p: BikeParts, dt: number): void {
    const k = 1 - Math.exp(-dt * 16);
    const target = STANCES[p.rider];
    for (const j of JOINTS) this.joints[j].lerp(v(target[j]), k);
    this.lean.set(p.leanSide, p.leanUp, p.leanForward);
    this.turn = p.steer;
    this.apply();
  }

  private point(joint: keyof Stance, side: number): Vector3 {
    const p = this.joints[joint].clone();
    p.x *= side;
    // Hands stay on the bars as they turn.
    if (joint === 'hand' && p.y < 1.3) p.sub(this.barPivot).applyAxisAngle(this.barAxis, this.turn).add(this.barPivot);
    return p.addScaledVector(this.lean, FOLLOW[joint]);
  }

  private apply(): void {
    for (const l of this.limbs) span(l.mesh, this.point(l.from, l.side), this.point(l.to, l.side), l.radius);
    const hip = this.point('hip', 0);
    const chest = this.point('shoulder', 0);
    this.torso.position.copy(hip).lerp(chest, 0.55);
    this.torso.quaternion.setFromUnitVectors(UP, chest.clone().sub(hip).normalize());
    this.torso.scale.set(1.2, chest.distanceTo(hip) / 0.5, 0.85);
    this.hips.position.copy(hip);
    this.head.position.copy(this.point('head', 0));
    for (const side of [-1, 1]) {
      this.hands[side + 1]!.position.copy(this.point('hand', side));
      this.boots[side + 1]!.position.copy(this.point('foot', side)).z += 0.04;
    }
  }
}

/** Placeholder dirt bike and rider built from primitives. */
export class BikeModel {
  readonly root = new Group();
  /** Sits at the pivot point and carries the rotation. */
  private body = new Group();
  private inner = new Group();
  readonly rearWheel: Group;
  readonly frontWheel: Group;
  private steering = new Group();
  private frontEnd = new Group();
  private forkAxis: Vector3;
  private forkHead: Vector3;
  private forkLength: number;
  private swingTubes: Mesh[] = [];
  private shock: Mesh[] = [];
  private rider: Rider;

  constructor(readonly geometry: BikeGeometry = PLACEHOLDER) {
    const { rake, frontZ, frontRadius } = geometry;
    this.forkAxis = new Vector3(0, Math.cos(rake), -Math.sin(rake));
    this.forkLength = (1.0 - frontRadius) / Math.cos(rake);
    this.forkHead = new Vector3(0, frontRadius, frontZ).addScaledVector(this.forkAxis, this.forkLength);
    this.rearWheel = wheel(geometry.rearRadius);
    this.frontWheel = wheel(frontRadius);
    this.rider = new Rider(this.forkHead, this.forkAxis);
    this.root.add(this.body);
    this.body.add(this.inner);
    this.body.rotation.order = 'YXZ';
    this.buildFrame();
    this.buildFront();
    this.buildRear();
    this.inner.add(this.rider.group);
  }

  private buildFrame(): void {
    const g = this.inner;
    const y = this.forkHead.y - 0.04;
    const z = this.forkHead.z - 0.04;
    for (const x of [-0.09, 0.09]) {
      tube(g, [x, y, z], [x, 0.4, 0.2], 0.025, DARK);
      tube(g, [x, 0.4, 0.2], [x, 0.38, -0.14], 0.025, DARK);
      tube(g, [x, 0.38, -0.14], [x, 0.8, -0.24], 0.025, DARK);
      tube(g, [x, y, z], [x, 0.8, -0.24], 0.028, PLASTIC);
      tube(g, [x, 0.8, -0.24], [x, 0.88, -0.7], 0.018, DARK);
      tube(g, [x * 1.4, 0.43, -0.08], [x * 2.6, 0.43, -0.08], 0.018, METAL);
    }
    block(g, [0.24, 0.24, 0.34], [0, 0.5, 0.02], 0.1, DARK); // engine
    block(g, [0.18, 0.2, 0.18], [0, 0.7, 0.1], -0.25, METAL);
    block(g, [0.3, 0.22, 0.34], [0, 0.89, 0.14], 0.2, PLASTIC); // tank
    block(g, [0.19, 0.09, 0.66], [0, 0.93, -0.33], -0.07, RUBBER); // seat
    block(g, [0.22, 0.05, 0.42], [0, 0.95, -0.76], 0.24, PLASTIC); // rear fender
    for (const x of [-0.14, 0.14]) {
      block(g, [0.03, 0.22, 0.34], [x, 0.78, -0.42], 0.3, WHITE); // side plate
      block(g, [0.04, 0.3, 0.2], [x * 1.1, 0.79, 0.27], -0.5, PLASTIC); // radiator shroud
    }
    tube(g, [0.12, 0.62, 0.2], [0.16, 0.66, -0.3], 0.035, METAL); // exhaust
    tube(g, [0.16, 0.66, -0.3], [0.17, 0.82, -0.82], 0.058, DARK);
  }

  private buildFront(): void {
    this.steering.position.copy(this.forkHead);
    this.inner.add(this.steering);
    const g = this.steering;
    const u = this.forkAxis;
    const along = (x: number, d: number): V => [x, u.y * d, u.z * d];
    for (const x of [-0.1, 0.1]) {
      tube(g, along(x, 0.06), along(x, -0.34), 0.03, METAL);
      tube(this.frontEnd, along(x, 0), along(x, 0.42), 0.042, WHITE);
      tube(g, along(x, 0.06), [x, 0.14, 0.02], 0.015, DARK);
      tube(g, [x * 2.4, 0.15, 0.02], [x * 3.6, 0.14, 0.02], 0.028, RUBBER);
    }
    tube(g, [-0.36, 0.14, 0.02], [0.36, 0.14, 0.02], 0.016, DARK);
    tube(g, [-0.12, 0.05, -0.02], [0.12, 0.05, -0.02], 0.03, DARK);
    block(g, [0.22, 0.19, 0.03], [0, -0.01, 0.1], -0.3, WHITE); // number plate
    const rest = u.clone().multiplyScalar(-this.forkLength);
    block(g, [0.17, 0.035, 0.44], [0, rest.y + 0.56, rest.z - 0.06], -0.12, PLASTIC); // fender
    this.frontEnd.add(this.frontWheel);
    g.add(this.frontEnd);
  }

  private buildRear(): void {
    for (let i = 0; i < 2; i++) this.swingTubes.push(mesh(unitTube, METAL, this.inner));
    this.shock = [mesh(unitTube, METAL, this.inner), mesh(unitTube, PLASTIC, this.inner)];
    this.inner.add(this.rearWheel);
  }

  setRiderColour(hex: number): void {
    this.rider.setColour(hex);
  }

  /** Moves wheels, suspension, bars and rider. Placing the whole bike is the caller's job. */
  animate(p: BikeParts, dt: number): void {
    const g = this.geometry;
    this.steering.quaternion.setFromAxisAngle(this.forkAxis, p.steer);
    this.frontEnd.position.copy(this.forkAxis).multiplyScalar(p.frontTravel - this.forkLength);
    this.frontWheel.rotation.x = p.frontSpin;
    const axle = new Vector3(0, g.rearRadius + p.rearTravel, g.rearZ);
    this.rearWheel.position.copy(axle);
    this.rearWheel.rotation.x = p.rearSpin;
    const pivot = new Vector3(0, 0.46, -0.14);
    this.swingTubes.forEach((m, i) => {
      const side = new Vector3(i ? 0.1 : -0.1, 0, 0);
      span(m, pivot.clone().add(side), axle.clone().add(side), 0.032);
    });
    const low = pivot.clone().lerp(axle, 0.35);
    const top = new Vector3(0, 0.82, -0.2);
    span(this.shock[0]!, low, top, 0.028);
    span(this.shock[1]!, low.clone().lerp(top, 0.25), low.clone().lerp(top, 0.8), 0.055);
    this.rider.update(p, dt);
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
