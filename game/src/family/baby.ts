/** Cute cartoon sitting baby (~0.62 m tall, facing +Z), with optional mini motocross helmet for dirt-bike rides. */
import {
  BufferGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, SphereGeometry,
} from 'three';
import { bake } from './bake.ts';
import { Kit, type P3 } from '../render/kit.ts';

export type BabyMood = 'happy' | 'cry' | 'diaper' | 'food' | 'toy' | 'fake' | 'sleepy' | 'ride';

export interface BabyOptions {
  helmet: boolean;
  /** Light painted in, for the room; else it is lit as the world is. */
  baked?: boolean;
  /** The one that crawls through the house: painted with this, and in a big diaper that is seen from above. */
  house?: MeshBasicMaterial;
}

/** Every joint of the baby, m and rad: how the one in the house is posed. `lid` 1 is asleep; the mouth is a share of its size. */
export interface BabyPose {
  x: number; y: number; z: number; rx: number; ry: number; rz: number;
  /** The head further along the body, and towards the belly. */
  neck: number; headZ: number;
  headX: number; headY: number; headR: number;
  /** Arms and legs: forward and back, and out to the side; l is the left, on +x. */
  la: number; laOut: number; ra: number; raOut: number;
  ll: number; llOut: number; rl: number; rlOut: number;
  lid: number; wide: number; open: number;
}

const SKIN = 0xffd5b8;
const SKIN_SHADE = 0xf0be9c;
const CHEEK = 0xff94a2;
const HAIR = 0x7b4c2a;
const EYE_WHITE = 0xfafafa;
const EYE_DARK = 0x241914;
const ONESIE = 0x72bef2;
const ONESIE_TRIM = 0xf6f4ee;
const STAR_GOLD = 0xffd23f;
const DIAPER = 0xf9f7f2;
const BOOTIE = 0xffc857;
const MOUTH_RED = 0xc94f5d;
const HELMET_RED = 0xd9383a;
const HELMET_STRIPE = 0xf9f7f2;
const HELMET_DARK = 0x2a2d34;
const GOGGLE_LENS = 0x4fc3f7;
const GOGGLE_FRAME = 0xffb703;

function ball(k: Kit, at: P3, r: P3, w = 8, h = 6): void {
  k.add(new SphereGeometry(1, w, h), new Matrix4().makeScale(...r).setPosition(...at));
}

function buildTorso(house: boolean): BufferGeometry {
  const k = new Kit();
  // Diaper seat resting on y = 0.
  k.color(DIAPER);
  ball(k, [0, 0.085, 0], [0.132, 0.085, 0.118], 10, 6);
  if (house) {
    ball(k, [0, 0.085, -0.02], [0.158, 0.108, 0.138], 12, 8);
    for (const s of [1, -1]) k.color(HELMET_RED).box([0.02, 0.05, 0.05], [s * 0.148, 0.12, 0.02]);
  }
  // Onesie belly and chest.
  k.color(ONESIE);
  ball(k, [0, 0.185, 0.005], [0.125, 0.125, 0.108], 10, 6);
  k.color(ONESIE_TRIM);
  k.bar([0, 0.275, 0], [0, 0.305, 0], 0.068, 0.062, 10);
  // Bright five-point star on the chest (+Z).
  k.color(STAR_GOLD, 1.08);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    k.box([0.022, 0.048, 0.014], [Math.sin(a) * 0.017, 0.195 + Math.cos(a) * 0.017, 0.112], [0, 0, -a]);
  }
  return k.build();
}

function buildHead(helmet: boolean): BufferGeometry {
  const k = new Kit();
  // Big cartoon baby head centered above the neck pivot (y = 0 at neck).
  k.color(SKIN);
  ball(k, [0, 0.145, 0], [0.152, 0.145, 0.144], 12, 8);
  // Little ears and button nose.
  k.color(SKIN_SHADE);
  ball(k, [0.148, 0.142, -0.005], [0.028, 0.032, 0.02], 6, 4);
  ball(k, [-0.148, 0.142, -0.005], [0.028, 0.032, 0.02], 6, 4);
  k.color(SKIN, 0.96);
  ball(k, [0, 0.132, 0.145], [0.018, 0.014, 0.016], 5, 4);
  // Rosy pink cheeks.
  k.color(CHEEK);
  ball(k, [0.078, 0.112, 0.122], [0.03, 0.02, 0.014], 6, 4);
  ball(k, [-0.078, 0.112, 0.122], [0.03, 0.02, 0.014], 6, 4);
  // Large shiny eyes facing +Z.
  for (const s of [1, -1] as const) {
    k.color(EYE_WHITE);
    ball(k, [s * 0.054, 0.158, 0.126], [0.031, 0.034, 0.018], 8, 5);
    k.color(EYE_DARK);
    ball(k, [s * 0.052, 0.158, 0.139], [0.02, 0.023, 0.012], 6, 4);
    k.color(EYE_WHITE, 1.2);
    ball(k, [s * 0.059, 0.168, 0.148], [0.007, 0.008, 0.005], 4, 3);
  }
  // Cute curl of hair peeking out on the forehead / crown.
  k.color(HAIR);
  if (!helmet) {
    ball(k, [0, 0.292, 0.035], [0.034, 0.032, 0.032], 6, 4);
    ball(k, [0.024, 0.312, 0.058], [0.022, 0.022, 0.022], 6, 4);
    ball(k, [-0.018, 0.282, 0.062], [0.022, 0.018, 0.02], 5, 4);
  } else {
    // Small lock of hair peeking from under the helmet brow.
    ball(k, [0.022, 0.236, 0.132], [0.024, 0.016, 0.016], 5, 4);
    // Tiny open-face motocross helmet shell (sits around top and back, leaving face open).
    k.color(HELMET_RED);
    ball(k, [0, 0.172, -0.014], [0.166, 0.148, 0.158], 12, 7);
    k.color(HELMET_STRIPE);
    k.box([0.044, 0.03, 0.22], [0, 0.315, -0.01]);
    // Open-face cheek guards and peak visor.
    k.color(HELMET_DARK);
    k.box([0.036, 0.095, 0.11], [0.148, 0.115, 0.045]);
    k.box([0.036, 0.095, 0.11], [-0.148, 0.115, 0.045]);
    k.color(HELMET_RED);
    k.box([0.19, 0.022, 0.12], [0, 0.258, 0.148], [0.18, 0, 0]);
    // Goggles pushed up onto the helmet brow with strap around the shell.
    k.color(HELMET_DARK);
    k.box([0.335, 0.026, 0.024], [0, 0.235, -0.158]);
    k.box([0.024, 0.026, 0.28], [0.164, 0.235, -0.015]);
    k.box([0.024, 0.026, 0.28], [-0.164, 0.235, -0.015]);
    k.color(GOGGLE_FRAME);
    k.box([0.17, 0.056, 0.042], [0, 0.242, 0.142], [-0.22, 0, 0]);
    k.color(GOGGLE_LENS, 1.15);
    k.box([0.064, 0.036, 0.018], [0.04, 0.244, 0.162], [-0.22, 0, 0]);
    k.box([0.064, 0.036, 0.018], [-0.04, 0.244, 0.162], [-0.22, 0, 0]);
  }
  return k.build();
}

function buildEyelids(house: boolean): BufferGeometry {
  const k = new Kit();
  k.color(SKIN_SHADE);
  for (const s of [1, -1] as const) {
    // Pivot sits at the top of the eye so scaling Y lowers the lids cleanly.
    if (house) ball(k, [s * 0.054, -0.036, -0.004], [0.036, 0.038, 0.022], 8, 6); // round: seen from the side too
    else k.box([0.068, 0.068, 0.024], [s * 0.054, -0.034, 0]);
  }
  return k.build();
}

function buildMouth(): BufferGeometry {
  const k = new Kit();
  k.color(MOUTH_RED);
  ball(k, [0, 0, 0], [0.032, 0.018, 0.012], 6, 4);
  return k.build();
}

function buildArm(side: 1 | -1): BufferGeometry {
  const k = new Kit();
  // Origin at shoulder; arm points slightly out and down in neutral pose.
  k.color(ONESIE);
  k.bar([0, 0, 0], [side * 0.055, -0.105, 0.045], 0.036, 0.03, 7);
  k.color(SKIN);
  ball(k, [side * 0.062, -0.118, 0.054], [0.032, 0.03, 0.032], 6, 4);
  return k.build();
}

function buildLeg(side: 1 | -1): BufferGeometry {
  const k = new Kit();
  // Origin at hip; sitting leg stretches forward (+Z) with a cozy bootie.
  k.color(ONESIE);
  k.bar([0, 0, 0], [side * 0.03, -0.02, 0.135], 0.042, 0.034, 7);
  k.color(BOOTIE);
  ball(k, [side * 0.034, -0.025, 0.16], [0.038, 0.034, 0.048], 6, 4);
  return k.build();
}

/** Animated cartoon baby using a single shared Lambert vertex-color material. */
export class Baby {
  readonly group = new Group();

  private readonly material: MeshLambertMaterial | MeshBasicMaterial;
  private readonly geometries: BufferGeometry[] = [];
  private readonly body = new Group();
  private readonly torso: Mesh;
  private readonly head: Mesh;
  private readonly eyelids: Mesh;
  private readonly mouth: Mesh;
  private readonly leftArm: Mesh;
  private readonly rightArm: Mesh;
  private readonly leftLeg: Mesh;
  private readonly rightLeg: Mesh;

  private smoothBounce = 0;

  constructor(options: BabyOptions = { helmet: false }) {
    this.material = options.house ?? (options.baked ? new MeshBasicMaterial({ vertexColors: true }) : new MeshLambertMaterial({ vertexColors: true, emissive: 0x1e1814 }));

    const make = (g: BufferGeometry, name: string): Mesh => {
      this.geometries.push(options.baked ? bake(g) : g);
      const m = new Mesh(g, this.material);
      m.name = name;
      return m;
    };

    this.torso = make(buildTorso(!!options.house), 'baby-torso');
    this.head = make(buildHead(options.helmet), 'baby-head');
    this.head.position.set(0, 0.285, 0);

    this.eyelids = make(buildEyelids(!!options.house), 'baby-eyelids');
    this.eyelids.position.set(0, 0.194, 0.145);
    this.eyelids.scale.set(1, 0.08, 1);

    this.mouth = make(buildMouth(), 'baby-mouth');
    this.mouth.position.set(0, 0.086, 0.138);

    this.head.add(this.eyelids, this.mouth);

    this.leftArm = make(buildArm(1), 'baby-left-arm');
    this.leftArm.position.set(0.115, 0.245, 0.01);

    this.rightArm = make(buildArm(-1), 'baby-right-arm');
    this.rightArm.position.set(-0.115, 0.245, 0.01);

    this.leftLeg = make(buildLeg(1), 'baby-left-leg');
    this.leftLeg.position.set(0.068, 0.06, 0.045);

    this.rightLeg = make(buildLeg(-1), 'baby-right-leg');
    this.rightLeg.position.set(-0.068, 0.06, 0.045);

    this.body.add(this.torso, this.head, this.leftArm, this.rightArm, this.leftLeg, this.rightLeg);
    this.group.add(this.body);
  }

  /** Poses the baby for the current mood; `t` is total time in seconds and `dt` is step size. */
  pose(mood: BabyMood, t: number, dt: number): void {
    // Periodic natural blink every ~3.2 s.
    const blinkCycle = t % 3.2;
    const blink = blinkCycle > 3.06 ? 1 : 0.08;

    let bodyY = 0;
    let bodyRx = 0;
    let bodyRz = 0;
    let headRx = 0;
    let headRy = 0;
    let headRz = 0;
    let laRx = 0;
    let laRz = 0;
    let raRx = 0;
    let raRz = 0;
    let llRx = 0;
    let rlRx = 0;
    let lidClose = blink;
    let mouthSx = 1;
    let mouthSy = 0.7;

    switch (mood) {
      case 'happy':
        bodyY = Math.abs(Math.sin(t * 3.4)) * 0.016;
        bodyRz = Math.sin(t * 2.1) * 0.05;
        headRx = -0.04 + Math.sin(t * 3.4) * 0.05;
        headRy = Math.sin(t * 1.4) * 0.14;
        laRx = -0.45 - Math.sin(t * 4.2) * 0.25;
        laRz = 0.35 + Math.sin(t * 3.2) * 0.2;
        raRx = -0.45 - Math.cos(t * 4.2) * 0.25;
        raRz = -0.35 - Math.cos(t * 3.2) * 0.2;
        llRx = Math.sin(t * 5.0) * 0.18;
        rlRx = -Math.sin(t * 5.0) * 0.18;
        mouthSx = 1.15;
        mouthSy = 0.75;
        break;

      case 'cry':
        bodyY = Math.abs(Math.sin(t * 11)) * 0.014;
        bodyRx = -0.08;
        headRx = -0.26 + Math.sin(t * 14) * 0.08;
        headRy = Math.sin(t * 18) * 0.22;
        headRz = Math.cos(t * 13) * 0.12;
        laRx = -1.6 + Math.sin(t * 16) * 0.45;
        laRz = 0.55;
        raRx = -1.6 - Math.sin(t * 16) * 0.45;
        raRz = -0.55;
        llRx = Math.sin(t * 15) * 0.38;
        rlRx = -Math.sin(t * 15) * 0.38;
        lidClose = 0.85;
        mouthSx = 1.2;
        mouthSy = 2.0 + Math.sin(t * 18) * 0.3;
        break;

      case 'diaper':
        bodyRz = Math.sin(t * 7.5) * 0.16;
        bodyRx = 0.08;
        headRx = 0.12;
        headRz = -Math.sin(t * 7.5) * 0.18;
        laRx = -0.3 + Math.sin(t * 8) * 0.2;
        laRz = 0.85;
        raRx = -0.3 - Math.sin(t * 8) * 0.2;
        raRz = -0.85;
        llRx = 0.2 + Math.sin(t * 9.5) * 0.3;
        rlRx = 0.2 - Math.sin(t * 9.5) * 0.3;
        lidClose = 0.42;
        mouthSx = 0.72;
        mouthSy = 0.5;
        break;

      case 'food':
        bodyRx = 0.18 + Math.sin(t * 9) * 0.06;
        headRx = -0.08 + Math.sin(t * 9) * 0.1;
        laRx = -0.85 + Math.sin(t * 12) * 0.55;
        laRz = 0.2;
        raRx = -0.85 - Math.sin(t * 12) * 0.55;
        raRz = -0.2;
        llRx = Math.sin(t * 7) * 0.22;
        rlRx = -Math.sin(t * 7) * 0.22;
        mouthSx = 1.1;
        mouthSy = 1.65 + Math.sin(t * 10) * 0.25;
        break;

      case 'toy':
        bodyY = Math.abs(Math.sin(t * 8)) * 0.025;
        bodyRz = Math.sin(t * 6) * 0.1;
        headRx = -0.22 + Math.sin(t * 6) * 0.12;
        headRy = Math.sin(t * 5) * 0.25;
        laRx = -1.2 + Math.sin(t * 8) * 0.35;
        laRz = 0.5;
        raRx = -2.1 + Math.sin(t * 11) * 0.75;
        raRz = -0.35;
        llRx = Math.sin(t * 9) * 0.26;
        rlRx = -Math.sin(t * 9) * 0.26;
        mouthSx = 1.3;
        mouthSy = 1.25;
        break;

      case 'fake':
        // Cheeky side-to-side decoy wiggle.
        bodyRz = Math.sin(t * 15) * 0.22;
        headRy = Math.sin(t * 12) * 0.32;
        headRz = -Math.sin(t * 15) * 0.2;
        laRx = -1.1 + Math.cos(t * 15) * 0.5;
        laRz = 0.75;
        raRx = -1.1 - Math.cos(t * 15) * 0.5;
        raRz = -0.75;
        llRx = Math.sin(t * 12) * 0.25;
        rlRx = -Math.sin(t * 12) * 0.25;
        lidClose = 0.28;
        mouthSx = 1.35;
        mouthSy = 0.65;
        break;

      case 'sleepy':
        bodyRz = Math.sin(t * 1.1) * 0.06;
        bodyRx = 0.09 + Math.sin(t * 1.4) * 0.03;
        headRx = 0.32 + Math.sin(t * 1.4) * 0.09;
        headRz = 0.14 + Math.sin(t * 0.9) * 0.06;
        laRx = 0.15;
        laRz = 0.1;
        raRx = 0.15;
        raRz = -0.1;
        llRx = 0.06;
        rlRx = 0.06;
        lidClose = 0.95;
        mouthSx = 0.65;
        mouthSy = 0.95 + Math.max(0, Math.sin(t * 0.8)) * 0.45;
        break;

      case 'ride':
        // Bouncing cheerfully on the back of a dirt bike, waving and looking around.
        bodyY = Math.abs(Math.sin(t * 7.5)) * 0.032;
        bodyRx = 0.12 + Math.sin(t * 7.5) * 0.05;
        bodyRz = Math.sin(t * 3.1) * 0.08;
        headRx = -0.08 + Math.sin(t * 4.5) * 0.06;
        headRy = Math.sin(t * 1.9) * 0.45;
        // Left arm holds on; right arm waves high!
        laRx = -0.65;
        laRz = 0.18;
        raRx = -2.35;
        raRz = -0.35 + Math.sin(t * 10.5) * 0.45;
        llRx = 0.18 + Math.sin(t * 7.5) * 0.12;
        rlRx = 0.18 - Math.sin(t * 7.5) * 0.12;
        mouthSx = 1.25;
        mouthSy = 1.15;
        break;
    }

    const blend = dt > 0 ? Math.min(1, dt * 16) : 1;
    this.smoothBounce += (bodyY - this.smoothBounce) * blend;

    this.body.position.set(0, this.smoothBounce, 0);
    this.body.rotation.set(bodyRx, 0, bodyRz);
    this.head.rotation.set(headRx, headRy, headRz);
    this.leftArm.rotation.set(laRx, 0, laRz);
    this.rightArm.rotation.set(raRx, 0, raRz);
    this.leftLeg.rotation.set(llRx, 0, 0);
    this.rightLeg.rotation.set(rlRx, 0, 0);
    this.eyelids.scale.set(1, lidClose, 1);
    this.mouth.scale.set(mouthSx, mouthSy, 1);
  }

  /** Each joint as told. */
  set(p: Readonly<BabyPose>): void {
    this.body.position.set(p.x, p.y, p.z);
    this.body.rotation.set(p.rx, p.ry, p.rz);
    this.head.position.set(0, 0.285 + p.neck, p.headZ);
    this.head.rotation.set(p.headX, p.headY, p.headR);
    this.leftArm.rotation.set(p.la, 0, p.laOut);
    this.rightArm.rotation.set(p.ra, 0, -p.raOut);
    // Out to the side is about the upright axis for a leg that points ahead.
    this.leftLeg.rotation.set(p.ll, p.llOut, 0);
    this.rightLeg.rotation.set(p.rl, -p.rlOut, 0);
    this.eyelids.scale.y = p.lid;
    this.mouth.scale.set(p.wide, p.open, 1);
  }

  /** All that can get dirty; the eyelids and the mouth stay as they are. */
  get skin(): readonly Mesh[] {
    return [this.torso, this.head, this.leftArm, this.rightArm, this.leftLeg, this.rightLeg];
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    this.material.dispose();
  }
}
