/**
 * What a fallen rider does with their body: the poses muscles pull towards while they fly,
 * tumble and slide, and how they come to and prop themselves up once at rest. Joints are
 * numbered by `JOINT`; every pose is given for the left side and may differ on the right.
 */
import { JOINT as J, type Ground, type Vec3 } from '../contracts/bike.ts';
import { distanceTo, outwards } from './obstacles.ts';
import { add, addScaled, clamp, cross, dot, lerp, scale, smoothstep, sub, unit, vec } from './math.ts';

type P3 = readonly [left: number, up: number, front: number];

/** Lengths of the body, m; the same as those of the figure that is drawn. */
export const BODY = { shoulder: 0.18, hip: 0.095, spine: 0.2, chest: 0.28, neck: 0.46, upperArm: 0.3, foreArm: 0.27, thigh: 0.435, shin: 0.425 } as const;

/** Joints that a pose places. The head is seen from between the shoulders, arms from the shoulder, legs from the hip. */
export const POSED = [J.head, J.elbow, J.elbow + 1, J.hand, J.hand + 1, J.knee, J.knee + 1, J.foot, J.foot + 1] as const;
export type Pose = readonly P3[];

/** Left and right arm: elbow and hand; left and right leg: knee and foot. */
const pose = (head: P3, la: [P3, P3], ra: [P3, P3], ll: [P3, P3], rl: [P3, P3]): Pose =>
  [head, la[0], ra[0], la[1], ra[1], ll[0], rl[0], ll[1], rl[1]];
const both = (elbow: P3, hand: P3): [P3, P3] => [elbow, hand];

export const POSES = {
  /** In the air for long: arms out for balance, legs running a little. */
  flail: pose([0, 0.18, 0.03], both([0.23, 0.02, 0.17], [0.4, 0.14, 0.32]), both([0.24, -0.02, 0.15], [0.4, 0.08, 0.32]),
    both([0.08, -0.3, 0.3], [0.1, -0.65, 0.1]), both([0.09, -0.39, 0.16], [0.11, -0.72, -0.08])),
  /** About to land: arms at the ground in front, legs bent to take it. */
  brace: pose([0, 0.17, 0.06], both([0.14, -0.02, 0.26], [0.14, 0.12, 0.47]), both([0.14, -0.02, 0.26], [0.14, 0.12, 0.47]),
    both([0.09, -0.31, 0.29], [0.11, -0.7, 0.18]), both([0.08, -0.35, 0.24], [0.1, -0.73, 0.08])),
  /** Rolling: chin on the chest, arms before the face, knees up. */
  curl: pose([0, 0.135, 0.12], both([0.06, -0.14, 0.255], [-0.06, 0.06, 0.29]), both([0.04, -0.16, 0.25], [-0.04, 0.03, 0.26]),
    both([0.07, 0.03, 0.42], [0.05, -0.3, 0.17]), both([0.05, -0.06, 0.42], [0.06, -0.38, 0.14])),
  /** On the back: one hand on the belly, the other arm beside it, one knee up. */
  back: pose([0, 0.165, 0.075], both([0.2, -0.2, 0.0], [0.0, -0.3, 0.15]), both([0.23, -0.17, -0.02], [0.36, -0.39, 0.04]),
    both([0.08, -0.29, 0.31], [0.1, -0.57, -0.01]), both([0.12, -0.42, 0.06], [0.16, -0.83, -0.02])),
  /** On the front: forearms before the head, legs a little apart. */
  front: pose([0, 0.17, 0.0], both([0.2, 0.17, 0.12], [0.03, 0.38, 0.08]), both([0.24, 0.05, 0.14], [0.17, 0.3, 0.1]),
    both([0.12, -0.41, 0.03], [0.16, -0.83, -0.02]), both([0.2, -0.35, 0.16], [0.17, -0.72, -0.02])),
  /** On the side, the left one down: that arm ahead under the head, knees drawn up. */
  side: pose([0, 0.17, 0.055], both([0.02, 0.1, 0.28], [-0.02, 0.33, 0.38]), both([0.02, -0.18, 0.24], [-0.1, -0.08, 0.48]),
    both([0.03, -0.24, 0.36], [0.02, -0.62, 0.16]), both([0.0, -0.35, 0.26], [0.02, -0.73, 0.06])),
} satisfies Record<string, Pose>;

/** The same with left and right swapped. */
export const mirrored = (p: Pose): Pose => [p[0]!, p[2]!, p[1]!, p[4]!, p[3]!, p[6]!, p[5]!, p[8]!, p[7]!];

/** The way a body points: to its left, up its spine, and out of its chest. */
export interface Frame { left: Vec3; up: Vec3; front: Vec3; hips: Vec3; chest: Vec3 }
export function frameOf(at: (joint: number) => Vec3): Frame {
  const hl = at(J.hip), hr = at(J.hip + 1), sl = at(J.shoulder), sr = at(J.shoulder + 1);
  const hips = scale(add(hl, hr), 0.5), chest = scale(add(sl, sr), 0.5);
  const up = unit(sub(chest, hips), vec(0, 1, 0));
  const across = add(sub(sl, sr), sub(hl, hr));
  const left = unit(addScaled(across, up, -dot(across, up)), vec(1, 0, 0));
  return { left, up, front: cross(left, up), hips, chest };
}

// ---- Coming to ---------------------------------------------------------------

const UP = vec(0, 1, 0);
const about = (v: Vec3, axis: Vec3, angle: number): Vec3 => {
  const c = Math.cos(angle), s = Math.sin(angle);
  return add(add(scale(v, c), scale(cross(axis, v), s)), scale(axis, dot(axis, v) * (1 - c)));
};
/** Turns a direction part of the way towards another, evenly also when they are far apart. */
const towards = (from: Vec3, to: Vec3, share: number): Vec3 => {
  const a = unit(from, UP), b = unit(to, UP), turn = cross(a, b);
  // Opposite ways it goes over the top.
  const axis = unit(addScaled(turn, cross(a, UP), 0.05), vec(1, 0, 0));
  const flat = unit(addScaled(b, axis, -dot(axis, b)), b), start = unit(addScaled(a, axis, -dot(axis, a)), a);
  // Never under, which a hair's breadth would otherwise decide, from one tick to the next.
  let angle = Math.atan2(dot(cross(start, flat), axis), dot(start, flat));
  if (angle < -Math.PI / 2) angle += 2 * Math.PI;
  const turned = about(a, axis, share * angle);
  // What the shifted axis leaves over.
  return unit(addScaled(turned, sub(b, about(a, axis, angle)), share), b);
};

/** How high above the ground a joint lies, m. */
const LYING = { elbow: 0.055, hand: 0.05, foot: 0.08 };

/**
 * A rider at rest as `joints` have them, `awake` seconds after they came to: lifts the head, props
 * the chest up on an elbow or on both, draws a knee up, and sits up if there is time. Every bone
 * keeps its length. `way` is what one rider does with the left and another with the right.
 */
export function comeTo(joints: readonly Vec3[], awake: number, way: 1 | -1, ground: Ground): Vec3[] {
  const out = joints.slice();
  const look = smoothstep(0, 0.45, awake), prop = smoothstep(0.2, 1.3, awake), sit = smoothstep(1.4, 2.6, awake);
  if (look === 0) return out;
  const { left, up, front, hips } = frameOf((i) => joints[i]!);
  const floor = (at: Vec3, over: number): Vec3 => vec(at.x, ground.height(at.x, at.z) + over, at.z);
  const spine = unit(vec(up.x, 0, up.z), vec(0, 0, 1));
  const facing = front.y, onBack = smoothstep(0.1, 0.5, facing), onFront = smoothstep(0.1, 0.5, -facing);
  const down: 0 | 1 = Math.abs(left.y) > 0.25 ? (left.y < 0 ? 0 : 1) : way > 0 ? 0 : 1;

  // The chest comes up about the hips, from the back a little over to the elbow it leans on.
  const tilt = Math.asin(clamp(up.y, -1, 1));
  const rise = Math.max(0, prop * lerp(lerp(0.42, 0.62, onBack), 0.36, onFront) + sit * lerp(0.2, 0.55, onBack) * (1 - onFront) - Math.max(0, tilt));
  const hinge = unit(cross(spine, UP), left);
  const over = 0.3 * prop * onBack * (down ? 1 : -1);
  const swing = (v: Vec3, share: number) => about(about(v, up, over * share), hinge, rise * share);
  const lift = (i: number, share: number) => { out[i] = add(hips, swing(sub(joints[i]!, hips), share)); };
  lift(J.waist, 0.6);
  // The upper back goes on from the waist, so that the spine keeps its length.
  const low = sub(joints[J.waist]!, hips);
  const waist = add(hips, swing(low, 0.6));
  out[J.waist] = waist;
  for (const i of [J.shoulder, J.shoulder + 1, J.head]) out[i] = add(waist, swing(sub(joints[i]!, joints[J.waist]!), 1));
  const chest = scale(add(out[J.shoulder]!, out[J.shoulder + 1]!), 0.5);

  // The head leaves the ground first, and comes level.
  const neck = sub(out[J.head]!, chest);
  const long = Math.hypot(neck.x, neck.y, neck.z);
  out[J.head] = addScaled(chest, towards(neck, add(neck, scale(UP, 0.13 + 0.1 * prop)), look), long);
  const least = floor(out[J.head]!, 0.135 + 0.05 * look).y;
  if (out[J.head]!.y < least) out[J.head] = vec(out[J.head]!.x, least, out[J.head]!.z);

  // Arms: the one it leans on stands on its elbow under the shoulder, the other hand rests in front.
  const ahead = unit(vec(front.x, 0, front.z), spine);
  const lean = (side: number) => (side === down ? prop : prop * onFront);
  for (const side of [0, 1]) {
    const s = side ? -1 : 1;
    const from = out[J.shoulder + side]!, was = joints[J.shoulder + side]!;
    const elbowWas = sub(joints[J.elbow + side]!, was), handWas = sub(joints[J.hand + side]!, joints[J.elbow + side]!);
    const away = unit(vec(left.x * s, 0, left.z * s), hinge);
    let elbow: Vec3, hand: Vec3;
    if (side === down || onFront > 0.5) {
      const to = floor(add(from, add(scale(away, 0.05), scale(spine, lerp(0.02, -0.1, onBack)))), LYING.elbow);
      elbow = towards(elbowWas, sub(to, from), lean(side));
      const at = addScaled(from, elbow, BODY.upperArm);
      const flat = add(scale(spine, lerp(0.7, 0.1, onBack)), add(scale(ahead, 1 - onBack), scale(away, 0.5 * onBack)));
      hand = towards(handWas, sub(floor(addScaled(at, unit(flat, spine), BODY.foreArm), LYING.hand), at), lean(side));
    } else {
      // Over the raised knee when sitting up, else on the ground before the chest or on the belly.
      const rest = add(chest, add(scale(ahead, 0.3 * (1 - onBack)), add(scale(spine, -0.22), scale(UP, 0.12 * onBack))));
      const to = sit > 0 ? add(scale(rest, 1 - 0.6 * sit), scale(add(out[J.knee + side]!, scale(UP, 0.12)), 0.6 * sit)) : rest;
      const whole = sub(to, from), far = clamp(Math.hypot(whole.x, whole.y, whole.z), 0.16, 0.54), along = unit(whole, ahead);
      const there = (BODY.upperArm ** 2 - BODY.foreArm ** 2 + far ** 2) / (2 * far);
      const aside = add(scale(away, 0.35), scale(UP, -0.3)), bow = unit(addScaled(aside, along, -dot(aside, along)), away);
      const bend = add(scale(along, there), scale(bow, Math.sqrt(Math.max(0, BODY.upperArm ** 2 - there ** 2))));
      elbow = towards(elbowWas, bend, prop);
      hand = towards(handWas, sub(scale(along, far), bend), prop);
    }
    out[J.elbow + side] = clearOf(ground, from, addScaled(from, elbow, BODY.upperArm), BODY.upperArm, LYING.elbow);
    out[J.hand + side] = clearOf(ground, out[J.elbow + side]!, addScaled(out[J.elbow + side]!, hand, BODY.foreArm), BODY.foreArm, LYING.hand);
  }

  // The leg away from the elbow draws up with its foot on the ground, unless they lie on the front.
  const leg = 1 - down, legs = unit(sub(vec(0, 0, 0), spine), spine);
  const draw = prop * (1 - onFront);
  if (draw > 0) {
    const from = joints[J.hip + leg]!;
    const foot = floor(addScaled(from, legs, 0.52), LYING.foot);
    const high = add(scale(legs, 0.26), scale(add(scale(UP, onBack), scale(ahead, 1 - onBack)), 0.35));
    const knee = towards(sub(joints[J.knee + leg]!, from), high, draw);
    out[J.knee + leg] = clearOf(ground, from, addScaled(from, knee, BODY.thigh), BODY.thigh, 0.07);
    const shin = towards(sub(joints[J.foot + leg]!, joints[J.knee + leg]!), sub(foot, out[J.knee + leg]!), draw);
    out[J.foot + leg] = clearOf(ground, out[J.knee + leg]!, addScaled(out[J.knee + leg]!, shin, BODY.shin), BODY.shin, LYING.foot);
  }
  // A foot still hanging in the air comes down.
  for (const side of [0, 1]) {
    if (side === leg && draw > 0) continue;
    const knee = joints[J.knee + side]!, foot = joints[J.foot + side]!;
    const shin = towards(sub(foot, knee), sub(floor(addScaled(foot, legs, 0.05), LYING.foot), knee), prop);
    out[J.foot + side] = clearOf(ground, knee, addScaled(knee, shin, BODY.shin), BODY.shin, LYING.foot);
  }
  return out;
}

/** A joint at the end of a bone, lifted out of the ground and kept out of walls about the other end of it. */
function clearOf(ground: Ground, from: Vec3, at: Vec3, long: number, over: number): Vec3 {
  const near = ground.solids?.near(at.x, at.z) ?? [];
  for (let n = 0; n < 6; n++) {
    let to = at;
    const low = ground.height(at.x, at.z) + over;
    if (at.y < low - 1e-4) to = vec(at.x, low, at.z);
    for (const s of near) {
      if (s.thing !== undefined) continue;
      const deep = over - distanceTo(s, to.x, to.y, to.z);
      if (deep > 1e-4) to = addScaled(to, outwards(), deep);
    }
    if (to === at) return at;
    at = addScaled(from, unit(sub(to, from), UP), long);
  }
  return at;
}
