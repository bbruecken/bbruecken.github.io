/** Skeleton and zero-allocation per-frame pose solver for the giant Missouri golden retriever. */
import { Bone, Euler, Matrix4, Quaternion, Skeleton, Vector3 } from 'three';
import type { DogPose } from '../../contracts/map.ts';

export const BONE = {
  root: 0,
  tailDock: 1,
  pelvis: 2,
  spineMid: 3,
  chest: 4,
  neckLower: 5,
  neckUpper: 6,
  head: 7,
  jaw: 8,
  earUpperL: 9,
  earLowerL: 10,
  earUpperR: 11,
  earLowerR: 12,
  eyeL: 13,
  eyeR: 14,
  lidL: 15,
  lidR: 16,
  browL: 17,
  browR: 18,
  shoulderL: 19,
  elbowL: 20,
  pawL: 21,
  shoulderR: 22,
  elbowR: 23,
  pawR: 24,
  haunchL: 25,
  haunchR: 26,
  count: 27,
} as const;

export type BoneId = (typeof BONE)[Exclude<keyof typeof BONE, 'count'>];

/** Exact rest positions in dog-local metres (origin at dog centre on ground, +Z forward, +X left). */
export const REST: readonly (readonly [number, number, number])[] = [
  [0, 0, 0],           // 0  root
  [0, 3.8, -25.6],     // 1  tailDock (encloses tail root at 0, 3.4, -26)
  [0, 7.6, -16.8],     // 2  pelvis
  [0, 8.0, -4.5],      // 3  spineMid
  [0, 9.2, 6.2],       // 4  chest
  [0, 11.4, 11.4],     // 5  neckLower
  [0, 13.6, 14.8],     // 6  neckUpper
  [0, 15.2, 17.6],     // 7  head
  [0, 12.2, 17.8],     // 8  jaw (child of head)
  [5.4, 19.6, 15.2],   // 9  earUpperL (child of head)
  [7.2, 14.4, 15.6],   // 10 earLowerL (child of earUpperL)
  [-5.4, 19.6, 15.2],  // 11 earUpperR (child of head)
  [-7.2, 14.4, 15.6],  // 12 earLowerR (child of earUpperR)
  [3.45, 18.0, 20.9],  // 13 eyeL (child of head)
  [-3.45, 18.0, 20.9], // 14 eyeR (child of head)
  [3.45, 18.0, 20.9],  // 15 lidL (child of head)
  [-3.45, 18.0, 20.9], // 16 lidR (child of head)
  [3.2, 19.7, 20.5],   // 17 browL (child of head)
  [-3.2, 19.7, 20.5],  // 18 browR (child of head)
  [8.8, 8.8, 8.8],     // 19 shoulderL
  [11.0, 4.0, 11.0],   // 20 elbowL
  [13.5, 1.8, 29.0],   // 21 pawL
  [-8.8, 8.8, 8.8],    // 22 shoulderR
  [-11.0, 4.0, 11.0],  // 23 elbowR
  [-13.5, 1.8, 29.0],  // 24 pawR
  [10.0, 5.4, -15.5],  // 25 haunchL
  [-10.0, 5.4, -15.5], // 26 haunchR
];

/** Parent index for hierarchical bones; -1 means direct child of root. */
const PARENT: readonly number[] = [
  -1, // root
  0, 0, 0, 0, 0, 0, 0, // spine + neck + head (positioned analytically in dog space)
  BONE.head,           // jaw
  BONE.head,           // earUpperL
  BONE.earUpperL,      // earLowerL
  BONE.head,           // earUpperR
  BONE.earUpperR,      // earLowerR
  BONE.head,           // eyeL
  BONE.head,           // eyeR
  BONE.head,           // lidL
  BONE.head,           // lidR
  BONE.head,           // browL
  BONE.head,           // browR
  0, 0, 0,             // front leg L
  0, 0, 0,             // front leg R
  0, 0,                // haunches
];

/** Rest position of the back of the mouth (tongue start) in dog-local space. */
export const MOUTH_REST = [0, 10.5, 20.5] as const;
const NECK_AXIS_Z = 9.0;
const MOUTH_LOCAL_X = MOUTH_REST[0] - REST[BONE.head]![0];
const MOUTH_LOCAL_Y = MOUTH_REST[1] - REST[BONE.head]![1];
const MOUTH_LOCAL_Z = MOUTH_REST[2] - REST[BONE.head]![2];

/** Pre-computed rest bone aim vectors for front legs. */
const REST_UPPER_L = new Vector3(
  REST[BONE.elbowL]![0] - REST[BONE.shoulderL]![0],
  REST[BONE.elbowL]![1] - REST[BONE.shoulderL]![1],
  REST[BONE.elbowL]![2] - REST[BONE.shoulderL]![2],
).normalize();
const REST_FORE_L = new Vector3(
  REST[BONE.pawL]![0] - REST[BONE.elbowL]![0],
  REST[BONE.pawL]![1] - REST[BONE.elbowL]![1],
  REST[BONE.pawL]![2] - REST[BONE.elbowL]![2],
).normalize();
const REST_UPPER_R = new Vector3(-REST_UPPER_L.x, REST_UPPER_L.y, REST_UPPER_L.z);
const REST_FORE_R = new Vector3(-REST_FORE_L.x, REST_FORE_L.y, REST_FORE_L.z);

export interface DogRig {
  readonly root: Bone;
  readonly bones: readonly Bone[];
  readonly skeleton: Skeleton;
  update(pose: DogPose, clock: number): void;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Deterministic eye blink curve (0 open, 1 closed) every ~4.3 s using clock. */
function blinkAmount(clock: number): number {
  const period = 4.35;
  const phase = ((clock % period) + period) % period;
  // Occasional double-blink pattern every second cycle.
  const d = phase < 0.17 ? phase / 0.17 : (clock % (period * 2) > period && phase > 0.24 && phase < 0.40) ? (phase - 0.24) / 0.16 : -1;
  if (d < 0) return 0;
  return Math.sin(d * Math.PI);
}

/** Creates the 27-bone skeleton and zero-allocation pose updater. */
export function createDogRig(): DogRig {
  const bones: Bone[] = [];
  const inverses: Matrix4[] = [];
  for (let i = 0; i < BONE.count; i++) {
    const b = new Bone();
    const p = REST[i]!;
    const parent = PARENT[i]!;
    if (parent >= 0) {
      const pp = REST[parent]!;
      b.position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]);
    } else {
      b.position.set(p[0], p[1], p[2]);
    }
    bones.push(b);
    inverses.push(new Matrix4().makeTranslation(-p[0], -p[1], -p[2]));
  }
  for (let i = 1; i < BONE.count; i++) {
    bones[PARENT[i]!]!.add(bones[i]!);
  }
  const skeleton = new Skeleton(bones, inverses);

  // Pre-allocated scratch objects so update() never allocates.
  const eul = new Euler(0, 0, 0, 'YXZ');
  const headQuat = new Quaternion();
  const mouthOff = new Vector3();
  const chestPos = new Vector3();
  const chestQuat = new Quaternion();
  const vA = new Vector3();
  const vB = new Vector3();
  const vC = new Vector3();
  const qA = new Quaternion();

  function setAim(bone: Bone, from: Vector3, to: Vector3, restDir: Vector3): void {
    vC.subVectors(to, from);
    const len = vC.length();
    if (len > 1e-4) {
      vC.multiplyScalar(1 / len);
      bone.quaternion.setFromUnitVectors(restDir, vC);
    } else {
      bone.quaternion.identity();
    }
  }

  function update(pose: DogPose, clock: number): void {
    const turn = clamp(pose.turn, -1.35, 1.35);
    const eager = clamp(pose.eager, 0, 1);
    const crouch = clamp(pose.crouch, 0, 1);
    const lunge = clamp(pose.lunge, 0, 1);
    const mouth = clamp(pose.mouth, 0, 1);
    const tail = clamp(pose.tail, 0, 1);

    const calm = (1 - eager) * (1 - crouch) * (1 - lunge);
    // Breathing speeds up when eager; steady gentle belly/rib swell at rest.
    const breathPhase = clock * (1.7 + 2.4 * eager);
    const breath = Math.sin(breathPhase) * (0.22 + 0.14 * eager);
    const wagWave = Math.sin(clock * 5.4) * eager + 0.55 * Math.sin(tail * Math.PI * 2);

    // Exact mouth target (tongue root) mandated by armAt in ride/swings.ts.
    const reachDist = 11.5 - 2.5 * crouch + 5.0 * lunge;
    const mouthX = Math.sin(turn) * reachDist;
    const mouthZ = NECK_AXIS_Z + Math.cos(turn) * reachDist;
    const mouthY = 10.5 - 1.5 * crouch - 4.0 * lunge;

    // 1. Head orientation & exact placement locking mouth-back to (mouthX, mouthY, mouthZ).
    const idleYaw = calm * 0.085 * Math.sin(clock * 0.52);
    const idlePitch = calm * 0.045 * Math.sin(clock * 0.37 + 1.1);
    const idleRoll = calm * 0.04 * Math.sin(clock * 0.43 + 2.3);
    const eagerTilt = eager * (1 - lunge * 0.7) * (0.12 * Math.sin(clock * 1.05 + 0.4) + 0.06 * Math.sign(turn || 1));
    const headYaw = turn + idleYaw;
    // Negative X pitches nose up; positive X pitches nose down.
    const headPitch = -0.07 * eager - 0.10 * crouch + 0.11 * lunge + idlePitch;
    const headRoll = eagerTilt - 0.05 * turn * (0.4 + 0.6 * lunge) + idleRoll;
    eul.set(headPitch, headYaw, headRoll, 'YXZ');
    headQuat.setFromEuler(eul);

    mouthOff.set(MOUTH_LOCAL_X, MOUTH_LOCAL_Y, MOUTH_LOCAL_Z).applyQuaternion(headQuat);
    const headBone = bones[BONE.head]!;
    headBone.position.set(mouthX - mouthOff.x, mouthY - mouthOff.y, mouthZ - mouthOff.z);
    headBone.quaternion.copy(headQuat);

    // 2. Pelvis & haunches: gather up/back on crouch, drive powerfully forward on lunge, wiggle with eager & tail.
    const pelvis = bones[BONE.pelvis]!;
    const pelvisX = 0.85 * wagWave + 0.35 * Math.sin(turn) * (0.4 + 0.6 * lunge);
    const pelvisY = REST[BONE.pelvis]![1] + 1.65 * crouch + 0.45 * lunge + 0.55 * tail + 0.12 * breath;
    const pelvisZ = REST[BONE.pelvis]![2] - 1.35 * crouch + 2.15 * lunge;
    pelvis.position.set(pelvisX, pelvisY, pelvisZ);
    eul.set(0.11 * crouch + 0.07 * lunge - 0.04 * tail, 0.06 * turn + 0.07 * wagWave, -0.05 * wagWave, 'YXZ');
    pelvis.quaternion.setFromEuler(eul);

    // Tail dock stays anchored close to (0, 3.4, -26) so the rump always covers the tail root cleanly.
    const tailDock = bones[BONE.tailDock]!;
    tailDock.position.set(
      REST[BONE.tailDock]![0] + 0.32 * wagWave,
      REST[BONE.tailDock]![1] + 0.55 * crouch + 0.25 * lunge + 0.35 * tail,
      REST[BONE.tailDock]![2] - 0.35 * crouch + 0.55 * lunge,
    );
    eul.set(0.06 * crouch - 0.05 * tail, 0.08 * wagWave, 0, 'YXZ');
    tailDock.quaternion.setFromEuler(eul);

    // 3. Mid-spine (waist / ribcage): curves smoothly toward turn, surges forward on lunge, bows slightly on crouch.
    const spineMid = bones[BONE.spineMid]!;
    const midX = 0.95 * Math.sin(turn) + 0.32 * wagWave;
    const midY = REST[BONE.spineMid]![1] + 0.55 * crouch - 0.18 * lunge + 0.24 * breath;
    const midZ = REST[BONE.spineMid]![2] - 1.55 * crouch + 2.85 * lunge;
    spineMid.position.set(midX, midY, midZ);
    eul.set(0.12 * crouch + 0.08 * lunge, 0.18 * turn + 0.03 * wagWave, -0.04 * turn, 'YXZ');
    spineMid.quaternion.setFromEuler(eul);
    // Gentle ribcage breathing expansion.
    const ribScale = 1 + 0.022 * breath;
    spineMid.scale.set(ribScale, 1 + 0.015 * breath, 1);

    // 4. Chest / shoulders: drops low and pulls back on crouch, throws itself forward on lunge, follows turn.
    const chest = bones[BONE.chest]!;
    const chestX = 1.65 * Math.sin(turn) * (0.85 + 0.25 * lunge);
    const chestY = REST[BONE.chest]![1] - 1.55 * crouch - 1.85 * lunge + 0.28 * breath;
    const chestZ = REST[BONE.chest]![2] - 2.15 * crouch + 3.65 * lunge - 0.45 * (1 - Math.cos(turn));
    chestPos.set(chestX, chestY, chestZ);
    chest.position.copy(chestPos);
    eul.set(0.11 * crouch + 0.14 * lunge, 0.34 * turn, -0.045 * turn, 'YXZ');
    chestQuat.setFromEuler(eul);
    chest.quaternion.copy(chestQuat);
    chest.scale.set(1 + 0.025 * breath, 1 + 0.018 * breath, 1);

    // 5. Neck chain smoothly bridges chest to head along a natural arched S-curve.
    const neckLower = bones[BONE.neckLower]!;
    const neckUpper = bones[BONE.neckUpper]!;
    // Interpolate along curved path from chest anchor to head base.
    vA.set(0, 1.5, 4.2).applyQuaternion(chestQuat).add(chestPos); // chest-neck junction
    vB.set(0, -1.0, -2.6).applyQuaternion(headQuat).add(headBone.position); // head-neck base
    neckLower.position.lerpVectors(vA, vB, 0.34);
    neckLower.position.y += 0.35 * (1 - lunge * 0.5);
    neckUpper.position.lerpVectors(vA, vB, 0.72);
    neckUpper.position.y += 0.20 * (1 - lunge * 0.5);
    qA.copy(chestQuat).slerp(headQuat, 0.42);
    neckLower.quaternion.copy(qA);
    qA.copy(chestQuat).slerp(headQuat, 0.76);
    neckUpper.quaternion.copy(qA);

    // 6. Lower jaw opens naturally with `mouth`, plus tiny panting bounce when eager.
    const jaw = bones[BONE.jaw]!;
    const pant = eager * (1 - crouch) * (1 - lunge) * 0.03 * (0.5 + 0.5 * Math.sin(clock * 8.5));
    // Positive X rotation opens the lower jaw downward!
    const jawOpen = 0.06 + 0.46 * mouth + pant;
    jaw.rotation.set(jawOpen, 0, 0);

    // 7. Floppy ears: droop calmly at rest, perk/lift when eager, fly back dramatically on lunge.
    const earFlop = 0.03 * Math.sin(clock * 2.2) * (0.3 + 0.7 * eager);
    for (const [side, upperIdx, lowerIdx] of [
      [1, BONE.earUpperL, BONE.earLowerL],
      [-1, BONE.earUpperR, BONE.earLowerR],
    ] as const) {
      const upper = bones[upperIdx]!;
      const lower = bones[lowerIdx]!;
      // Turning toward side +1 drags left ear slightly back and swings right ear slightly forward.
      const turnSwing = side * turn * 0.12;
      const liftZ = side * (0.28 * eager + 0.18 * lunge - 0.08 * crouch + earFlop);
      const backX = -0.14 * eager + 0.52 * lunge + 0.16 * crouch;
      const yawY = -side * (0.22 * eager + 0.42 * lunge + turnSwing);
      upper.rotation.set(backX, yawY, liftZ, 'YXZ');
      lower.rotation.set(0.28 * lunge + 0.08 * crouch, -side * 0.18 * lunge, side * (0.14 * eager + 0.12 * lunge + earFlop * 1.4), 'YXZ');
    }

    // 8. Eyes track smoothly toward turn/idle gaze; eyelids blink periodically; brows lift when eager.
    const gazeYaw = clamp(turn * 0.18 + calm * 0.14 * Math.sin(clock * 0.65 + 0.7), -0.32, 0.32);
    const gazePitch = clamp(-0.08 * crouch + 0.10 * lunge - 0.04 * eager, -0.22, 0.22);
    bones[BONE.eyeL]!.rotation.set(gazePitch, gazeYaw, 0, 'YXZ');
    bones[BONE.eyeR]!.rotation.set(gazePitch, gazeYaw, 0, 'YXZ');

    const blink = blinkAmount(clock);
    // Closing lid rotates forward/down over eye (+X rotation).
    const lidRot = blink * 0.72;
    bones[BONE.lidL]!.rotation.set(lidRot, 0, 0);
    bones[BONE.lidR]!.rotation.set(lidRot, 0, 0);

    // Expressive brows lift up and tilt slightly when eager or crouching intently.
    const browLift = 0.52 * eager + 0.24 * crouch - 0.10 * lunge;
    for (const [side, idx] of [[1, BONE.browL], [-1, BONE.browR]] as const) {
      const brow = bones[idx]!;
      const rp = REST[idx]!;
      const hp = REST[BONE.head]!;
      brow.position.set(rp[0] - hp[0], rp[1] - hp[1] + browLift, rp[2] - hp[2] + 0.12 * eager);
      brow.rotation.set(-0.18 * eager, 0, side * 0.16 * eager);
    }

    // 9. Front legs: shoulders ride with chest, paws stay planted solidly, elbows bend & brace cleanly.
    for (const [side, shIdx, elIdx, pwIdx, restUpper, restFore] of [
      [1, BONE.shoulderL, BONE.elbowL, BONE.pawL, REST_UPPER_L, REST_FORE_L],
      [-1, BONE.shoulderR, BONE.elbowR, BONE.pawR, REST_UPPER_R, REST_FORE_R],
    ] as const) {
      const sh = bones[shIdx]!;
      const el = bones[elIdx]!;
      const pw = bones[pwIdx]!;
      // Weight shifts slightly onto the side the dog turns toward.
      const toward = clamp(side * turn, -1, 1);

      // Shoulder socket follows chest transform.
      const shRest = REST[shIdx]!;
      const chRest = REST[BONE.chest]!;
      vA.set(shRest[0] - chRest[0], shRest[1] - chRest[1], shRest[2] - chRest[2])
        .applyQuaternion(chestQuat)
        .add(chestPos);
      // Keep shoulder cleanly above ground.
      if (vA.y < 4.5) vA.y = 4.5;
      sh.position.copy(vA);

      // Paw stays firmly planted at its solid position (tiny subtle weight-press, never under ground).
      const pwRest = REST[pwIdx]!;
      const pawLift = 0.22 * crouch * Math.max(0, -toward) * (1 - lunge);
      vB.set(
        pwRest[0] + side * 0.18 * lunge,
        pwRest[1] + pawLift,
        pwRest[2] + 0.25 * lunge - 0.15 * crouch,
      );
      pw.position.copy(vB);
      pw.rotation.set(-0.04 * crouch + 0.03 * lunge, side * 0.04 * toward, 0, 'YXZ');

      // Elbow bends outward/up/back on crouch, drives forward and braces on lunge.
      const elRest = REST[elIdx]!;
      el.position.set(
        elRest[0] + side * (1.25 * crouch + 0.55 * lunge + 0.35 * toward) + 0.55 * Math.sin(turn),
        Math.max(3.85, elRest[1] + 0.90 * crouch - 0.12 * lunge - 0.08 * toward),
        elRest[2] - 1.55 * crouch + 2.35 * lunge + 0.35 * side * Math.sin(turn),
      );

      setAim(sh, sh.position, el.position, restUpper);
      setAim(el, el.position, pw.position, restFore);
    }

    // 10. Haunches / hind thighs move dynamically with pelvis while hind paws stay grounded.
    for (const [side, hIdx] of [[1, BONE.haunchL], [-1, BONE.haunchR]] as const) {
      const h = bones[hIdx]!;
      const hRest = REST[hIdx]!;
      const pRest = REST[BONE.pelvis]!;
      const toward = clamp(side * turn, -1, 1);
      h.position.set(
        hRest[0] + (pelvis.position.x - pRest[0]) * 0.85 + side * (0.45 * crouch + 0.25 * lunge),
        Math.max(4.4, hRest[1] + (pelvis.position.y - pRest[1]) * 0.72),
        hRest[2] + (pelvis.position.z - pRest[2]) * 0.85 + 0.35 * toward,
      );
      eul.set(0.14 * crouch - 0.12 * lunge, 0.06 * wagWave + 0.05 * turn, -side * 0.06 * crouch, 'YXZ');
      h.quaternion.setFromEuler(eul);
    }
  }

  // Initialize to rest pose.
  update({ turn: 0, eager: 0, crouch: 0, lunge: 0, mouth: 0.25, tail: 0 }, 0);
  return { root: bones[BONE.root]!, bones, skeleton, update };
}
