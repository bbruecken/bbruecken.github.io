/** Missouri character figures, schnauzer body, giant dog toys, hay, bluffs, picnic tables, BBQ pit, dogwood and crossing sign. */
import { ConeGeometry, Matrix4, SphereGeometry, TorusGeometry } from 'three';
import { Kit, rotation, type P3 } from '../kit.ts';
import type { Model } from '../places.ts';

const puff = (k: Kit, at: P3, scale: P3, turn: P3 = [0, 0, 0], w = 10, h = 6) => {
  const m = new Matrix4()
    .makeRotationFromQuaternion(rotation(turn))
    .multiply(new Matrix4().makeScale(...scale))
    .setPosition(...at);
  k.add(new SphereGeometry(1, w, h), m);
};

/** Shared 2.4x cartoon worker body (no arms; swinging hammer draws the arms at y = 2.2 m). */
function workerBody(k: Kit, opts: {
  overalls: number; shirt: number; skin: number; hair: number; hat: number; ponytail: boolean;
}): void {
  const { overalls, shirt, skin, hair, hat, ponytail } = opts;
  // Heavy laced work boots grounded at y = -0.15.
  for (const s of [-1, 1]) {
    k.color(0x3a2618).box([0.36, 0.34, 0.56], [s * 0.28, 0.08, 0.08]);
    k.color(0x221812).box([0.38, 0.1, 0.6], [s * 0.28, -0.1, 0.08]);
    // Sturdy overall trouser legs.
    k.color(overalls).bar([s * 0.28, 0.24, 0], [s * 0.25, 1.38, 0], 0.22, 0.24, 10);
  }
  // Hips, waist, utility belt and bib overalls.
  puff(k.color(overalls), [0, 1.4, 0], [0.56, 0.34, 0.38], [0, 0, 0], 10, 6);
  k.color(0x4a301a).box([1.14, 0.14, 0.78], [0, 1.56, 0]);
  k.color(0xd8a82e).box([0.24, 0.18, 0.12], [0, 1.56, 0.4]);
  // Broad torso with shoulders centered at y = 2.2 m.
  puff(k.color(shirt), [0, 2.04, 0], [0.62, 0.54, 0.38], [0, 0, 0], 12, 7);
  // Bib chest panel & straps with brass buttons.
  k.color(overalls)
    .box([0.66, 0.62, 0.14], [0, 1.9, 0.33])
    .box([0.14, 0.54, 0.58], [-0.26, 2.18, 0.04])
    .box([0.14, 0.54, 0.58], [0.26, 2.18, 0.04]);
  for (const sx of [-0.26, 0.26]) puff(k.color(0xe4b838), [sx, 2.14, 0.41], [0.055, 0.055, 0.04], [0, 0, 0], 6, 4);

  // Neck and friendly round cartoon head.
  k.color(skin).bar([0, 2.42, 0], [0, 2.66, 0], 0.18, 0.16, 8);
  puff(k.color(skin), [0, 2.86, 0.03], [0.36, 0.38, 0.36], [0, 0, 0], 12, 8);
  // Friendly eyes, rosy cheeks, nose and smile.
  for (const s of [-1, 1]) {
    puff(k.color(0x1a1512), [s * 0.13, 2.9, 0.34], [0.05, 0.058, 0.04], [0, 0, 0], 6, 4);
    puff(k.color(0xfcfaf4), [s * 0.13 + 0.015, 2.92, 0.375], [0.018, 0.02, 0.015], [0, 0, 0], 5, 4);
    puff(k.color(0xe48a7c), [s * 0.22, 2.79, 0.28], [0.07, 0.048, 0.04], [0, 0, 0], 6, 4);
  }
  puff(k.color(skin, 0.92), [0, 2.83, 0.38], [0.065, 0.055, 0.065], [0, 0, 0], 6, 4);
  if (ponytail) {
    // Cheerful smile & flowing ponytail tucked out the back of the hard hat.
    k.color(0xb03a3a).box([0.18, 0.045, 0.05], [0, 2.7, 0.36]);
    puff(k.color(hair), [0, 2.84, -0.35], [0.16, 0.22, 0.2], [0.35, 0, 0], 8, 5);
    puff(k.color(hair), [0, 2.58, -0.44], [0.14, 0.26, 0.15], [0.2, 0, 0], 8, 5);
  } else {
    // Friendly bushy cartoon mustache & short side hair.
    puff(k.color(hair), [-0.1, 2.73, 0.37], [0.13, 0.055, 0.06], [0, 0, 0.18], 6, 4);
    puff(k.color(hair), [0.1, 2.73, 0.37], [0.13, 0.055, 0.06], [0, 0, -0.18], 6, 4);
    puff(k.color(hair), [0, 2.88, -0.16], [0.34, 0.26, 0.26], [0, 0, 0], 8, 5);
  }

  // Bright hard hat with brim and top ridge.
  k.color(hat).add(
    new SphereGeometry(0.41, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.56),
    new Matrix4().makeTranslation(0, 2.94, 0.02),
  );
  k.color(hat, 0.92).bar([0, 2.92, 0.06], [0, 2.97, 0.06], 0.48, 0.48, 12);
  k.color(hat, 1.12).box([0.12, 0.1, 0.62], [0, 3.32, 0.02]);
}

const hammerWoman: Model = {
  view: 340,
  build(k) {
    workerBody(k, { overalls: 0x355884, shirt: 0x2c8c88, skin: 0xefc2a2, hair: 0x5c361e, hat: 0xf0be26, ponytail: true });
  },
};

const hammerMan: Model = {
  view: 340,
  build(k) {
    workerBody(k, { overalls: 0x7c5a38, shirt: 0xb8382c, skin: 0xd69b74, hair: 0x3a2a1e, hat: 0xe66a1e, ponytail: false });
  },
};

/** Sitting miniature schnauzer body (1.6x life size) on a wooden porch pedestal; neck meets `head` at y = 1.28 m. */
const schnauzer: Model = {
  view: 260,
  build(k) {
    const s = 1.6;
    const GRAY = 0x62666c;
    const DARK = 0x3c4046;
    const WHITE = 0xe8e4da;
    const WOOD = 0x8d6e4a;
    const BASE = 0.55;

    // Rustic wooden porch step / pedestal grounding the sitting schnauzer.
    k.color(WOOD).box([1.3, 0.6, 1.4], [0, 0.25, 0]);
    k.color(0x6b5236).box([1.38, 0.1, 1.48], [0, 0.53, 0]);
    for (const sx of [-0.56, 0.56]) for (const sz of [-0.6, 0.6]) {
      k.color(0x5a442c).bar([sx, -0.2, sz], [sx, 0.52, sz], 0.07, 0.07, 6);
    }

    // Upright sitting terrier torso and chest.
    puff(k.color(GRAY), [0, BASE + 0.22 * s, -0.06 * s], [0.16 * s, 0.22 * s, 0.18 * s], [0.22, 0, 0], 10, 6);
    puff(k.color(DARK), [0, BASE + 0.34 * s, 0.02 * s], [0.14 * s, 0.18 * s, 0.15 * s], [0.1, 0, 0], 10, 6);
    puff(k.color(WHITE), [0, BASE + 0.32 * s, 0.12 * s], [0.11 * s, 0.14 * s, 0.08 * s], [0, 0, 0], 8, 5);
    // Red terrier collar right below neck pivot (y = 1.28 m).
    k.color(0xb8261e).add(
      new TorusGeometry(0.115 * s, 0.024 * s, 5, 12),
      new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, BASE + 0.44 * s, 0.04 * s),
    );
    // Fluffy white furnished front legs, tucked haunches and paws.
    for (const side of [-1, 1]) {
      k.color(WHITE).bar([side * 0.1 * s, BASE + 0.03, 0.13 * s], [side * 0.1 * s, BASE + 0.34 * s, 0.09 * s], 0.052 * s, 0.045 * s, 8);
      puff(k.color(WHITE), [side * 0.1 * s, BASE + 0.03 * s, 0.17 * s], [0.055 * s, 0.038 * s, 0.075 * s], [0, 0, 0], 6, 4);
      puff(k.color(GRAY), [side * 0.15 * s, BASE + 0.12 * s, -0.1 * s], [0.085 * s, 0.12 * s, 0.12 * s], [0, 0, 0], 8, 5);
      puff(k.color(WHITE), [side * 0.15 * s, BASE + 0.03 * s, -0.02 * s], [0.055 * s, 0.038 * s, 0.085 * s], [0, 0, 0], 6, 4);
    }
    // Stubby docked upright schnauzer tail.
    k.color(DARK).bar([0, BASE + 0.14 * s, -0.2 * s], [0, BASE + 0.3 * s, -0.27 * s], 0.038 * s, 0.028 * s, 6);
  },
};

/** Giant dog water bowl (v0) or heaped kibble food bowl (v1). */
const dogBowl: Model = {
  view: 360,
  build(k, variant) {
    const food = variant % 2 === 1;
    const outer = food ? 0xc03226 : 0x3b76a8;
    const inner = food ? 0x9c281e : 0xa6b4be;
    // Rubber non-slip base ring & flared sloped metal bowl wall.
    k.color(0x24262a).bar([0, -0.25, 0], [0, 0.22, 0], 4.2, 4.15, 22);
    k.color(outer).bar([0, 0.2, 0], [0, 1.85, 0], 4.1, 3.45, 22, true);
    k.color(inner).bar([0, 1.85, 0], [0, 0.5, 0], 3.32, 3.6, 22, true);
    k.color(0xd8dfe4).add(new TorusGeometry(3.4, 0.14, 6, 22), new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 1.86, 0));
    if (food) {
      // Heaped crunchy brown kibble mound inside the bowl.
      puff(k.color(0x6e4422), [0, 1.3, 0], [3.1, 0.72, 3.1], [0, 0, 0], 12, 6);
      for (let i = 0; i < 12; i++) {
        const a = i * 2.399;
        const r = 0.5 + (i / 12) * 2.0;
        puff(k.color(i % 2 === 0 ? 0x7c4e28 : 0x5c381a), [Math.cos(a) * r, 1.7 + (1 - r / 3) * 0.45, Math.sin(a) * r], [0.46, 0.34, 0.46], [0, a, 0], 6, 4);
      }
    } else {
      // Clear shimmering blue water surface with subtle center ripple.
      k.color(0x3a98c4).bar([0, 1.38, 0], [0, 1.48, 0], 3.42, 3.42, 22);
      k.color(0x74c6e4).add(new TorusGeometry(1.4, 0.05, 4, 18), new Matrix4().makeRotationX(Math.PI / 2).setPosition(0.3, 1.5, -0.2));
    }
  },
};

/** Giant fuzzy neon-yellow-green tennis ball with iconic curved white rubber seam. */
const tennisBall: Model = {
  view: 340,
  build(k) {
    const R = 2.35;
    const cy = R - 0.15;
    puff(k.color(0xbce032), [0, cy, 0], [R, R, R], [0, 0, 0], 16, 10);
    // Classic 3D baseball/tennis seam curve wrapping around the sphere.
    const steps = 28;
    const r = R + 0.03;
    const pt = (i: number): P3 => {
      const t = (i / steps) * Math.PI * 2;
      const x = r * (0.62 * Math.cos(t) + 0.38 * Math.cos(3 * t));
      const y = cy + r * (0.62 * Math.sin(t) - 0.38 * Math.sin(3 * t));
      const z = r * (0.74 * Math.sin(2 * t));
      const len = Math.hypot(x, y - cy, z) || 1;
      return [(x / len) * r, cy + ((y - cy) / len) * r, (z / len) * r];
    };
    k.color(0xf4f4ec);
    for (let i = 0; i < steps; i++) k.bar(pt(i), pt(i + 1), 0.11, 0.11, 5);
  },
};

/** Giant cream dog chew bone lying on the ground as a playful fence or jump landmark. */
const giantBone: Model = {
  view: 360,
  build(k) {
    const BONE = 0xf0e8d4;
    const SHADE = 0xd8ceb4;
    // Slightly tapered central shaft along X (-5.2 to +5.2).
    k.color(BONE).bar([-5.2, 1.05, 0], [0, 1.0, 0], 1.12, 0.88, 12).bar([0, 1.0, 0], [5.2, 1.05, 0], 0.88, 1.12, 12);
    k.color(SHADE).box([9.2, 0.55, 1.3], [0, 0.12, 0]);
    // Four big rounded knuckle bulbs at both ends.
    for (const sx of [-5.5, 5.5]) {
      for (const sz of [-1.05, 1.05]) {
        puff(k.color(BONE), [sx, 1.18, sz], [1.45, 1.35, 1.32], [0, 0, 0], 10, 6);
      }
      puff(k.color(SHADE), [sx, 0.65, 0], [1.2, 0.8, 1.6], [0, 0, 0], 8, 5);
    }
  },
};

/** Big golden Missouri round hay bale with spiral rings and dark twine wraps. */
const hayBale: Model = {
  view: 280,
  build(k) {
    const STRAW = 0xd0b05c;
    const r = 0.85;
    k.color(STRAW).bar([-0.74, r - 0.08, 0], [0.74, r - 0.08, 0], r, r, 16, true);
    for (let i = 0; i < 4; i++) {
      const x = -0.68 + i * 0.42;
      k.color(STRAW, i % 2 === 0 ? 1.06 : 0.86).bar([x, r - 0.08, 0], [x + 0.24, r - 0.08, 0], r + 0.02, r + 0.02, 16, true);
    }
    for (const x of [-0.46, 0, 0.46]) {
      k.color(0x5c4424).bar([x - 0.03, r - 0.08, 0], [x + 0.03, r - 0.08, 0], r + 0.035, r + 0.035, 16, true);
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const rr = r * (1 - i * 0.22);
        k.color(STRAW, i % 2 === 0 ? 0.92 : 0.72).bar([s * 0.7, r - 0.08, 0], [s * (0.75 + i * 0.01), r - 0.08, 0], rr, rr, 14);
      }
    }
  },
};

/** Layered pale cream-and-gray horizontal-bedded Missouri limestone bluff outcrop. */
const limestoneBluff: Model = {
  view: 460,
  build(k) {
    const layers: readonly (readonly [number, number, number, number, number, number])[] = [
      [0, 0.6, 0, 9.6, 2.2, 6.2],
      [-0.4, 2.3, -0.3, 8.6, 1.5, 5.4],
      [0.5, 3.6, -0.5, 7.2, 1.4, 4.6],
      [-0.2, 4.8, -0.7, 5.4, 1.2, 3.6],
      [0.3, 5.7, -0.9, 3.6, 0.9, 2.5],
    ];
    const tones = [0xb6b0a0, 0xc8c2b0, 0xa8a294, 0xd2ccb8, 0x9c988a] as const;
    layers.forEach(([x, y, z, w, h, d], i) => {
      k.color(tones[i % tones.length]!).box([w, h, d], [x, y, z], [0, (i % 2 ? 0.08 : -0.06), 0]);
    });
    // Rounded limestone talus boulders nestled at the foot of the bluff.
    puff(k.color(0xb0aa9a), [-4.2, 0.8, 2.8], [1.8, 1.2, 1.5], [0, 0.4, 0], 10, 6);
    puff(k.color(0xc6c0ae), [3.8, 0.7, 2.9], [1.6, 1.0, 1.4], [0, -0.3, 0], 10, 6);
    puff(k.color(0x9a9486), [0.2, 0.6, 3.3], [1.5, 0.9, 1.2], [0, 0.2, 0], 8, 5);
    puff(k.color(0xbcb6a4), [-2.4, 1.2, -3.0], [1.7, 1.1, 1.4], [0, 0.5, 0], 8, 5);
  },
};

/** Classic wooden Missouri park picnic table with benches and checkered cloth. */
const picnicTable: Model = {
  view: 240,
  build(k) {
    const WOOD = 0x9c7b52;
    const DARK = 0x6e5436;
    for (const sz of [-0.9, 0.9]) {
      k.color(DARK)
        .bar([-0.75, -0.1, sz], [-0.28, 0.78, sz], 0.06, 0.06, 8)
        .bar([0.75, -0.1, sz], [0.28, 0.78, sz], 0.06, 0.06, 8)
        .box([1.75, 0.09, 0.09], [0, 0.44, sz]);
    }
    // Slatted tabletop and side benches.
    for (const sx of [-0.36, -0.12, 0.12, 0.36]) k.color(WOOD).box([0.2, 0.06, 2.3], [sx, 0.8, 0]);
    for (const sx of [-0.78, 0.78]) k.color(WOOD, 0.94).box([0.3, 0.06, 2.3], [sx, 0.48, 0]);
    // Checkered picnic cloth, wicker basket and plates on top.
    k.color(0xc83228).box([0.96, 0.04, 1.1], [0, 0.85, 0.1]);
    k.color(0xf4f0e8).box([0.34, 0.045, 1.12], [0, 0.855, 0.1]).box([0.98, 0.045, 0.34], [0, 0.855, 0.1]);
    k.color(0xb48446).box([0.46, 0.32, 0.34], [0.1, 1.03, -0.35]);
    k.color(0xf4f0e6).bar([-0.24, 0.87, 0.35], [-0.24, 0.9, 0.35], 0.14, 0.14, 10)
      .bar([0.24, 0.87, 0.35], [0.24, 0.9, 0.35], 0.14, 0.14, 10);
  },
};

/** Brick & iron smoking Missouri barbecue pit with glowing coals and swaying smoke puffs. */
const bbqPit: Model = {
  view: 300,
  glow: true,
  sways: 0.45,
  build(k) {
    // Brick smoker base, firebox and stone counter.
    k.color(0x8e3e2e).box([2.6, 1.25, 1.6], [0, 0.48, 0]);
    k.color(0x9a968c).box([2.8, 0.14, 1.8], [0, 1.15, 0]);
    // Black iron barrel smoker & propped-open lid revealing glowing orange embers!
    k.color(0x24262a).bar([-1.05, 1.42, 0], [1.05, 1.42, 0], 0.56, 0.56, 12);
    k.color(0x2e3036).box([2.0, 0.14, 0.95], [0, 2.02, -0.38], [-0.75, 0, 0]);
    k.color(0xff6818, 1.85).box([1.75, 0.16, 0.72], [0, 1.56, 0.12]);
    // Tall smokestack chimney.
    k.color(0x24262a).bar([0.9, 1.6, -0.2], [0.9, 3.2, -0.2], 0.12, 0.11, 8);
    // Curling gray-white barbecue smoke puffs drifting up to y = 6.8 m.
    const puffs: readonly (readonly [number, number, number, number])[] = [
      [0.9, 3.55, -0.2, 0.34], [0.8, 4.1, -0.1, 0.46], [1.05, 4.75, 0.05, 0.58],
      [0.85, 5.45, 0.15, 0.68], [1.15, 6.2, 0.28, 0.78], [0.1, 2.6, 0.1, 0.36],
    ];
    for (const [x, y, z, r] of puffs) puff(k.color(0xc8cac6), [x, y, z], [r, r * 0.85, r], [0, 0, 0], 7, 5);
  },
};

/** Missouri flowering dogwood bush/small tree with cream-white blossoms swaying in the breeze. */
const dogwood: Model = {
  view: 260,
  sways: 0.25,
  build(k) {
    // Multi-stemmed gnarled dark bark trunk and spreading branches.
    const BARK = 0x564232;
    k.color(BARK)
      .bar([0, -0.3, 0], [-0.2, 1.5, 0.1], 0.18, 0.12, 6)
      .bar([0, -0.2, 0], [0.35, 1.4, -0.15], 0.15, 0.1, 6)
      .bar([-0.2, 1.4, 0.1], [-1.1, 2.5, 0.5], 0.1, 0.05, 5)
      .bar([-0.2, 1.4, 0.1], [0.2, 2.7, 0.9], 0.09, 0.05, 5)
      .bar([0.35, 1.3, -0.15], [1.2, 2.4, -0.4], 0.1, 0.05, 5)
      .bar([0.35, 1.3, -0.15], [-0.3, 2.6, -0.9], 0.09, 0.05, 5);
    // Layered green leaf cushions.
    const greens: readonly (readonly [number, number, number, number])[] = [
      [-1.05, 2.55, 0.5, 1.05], [0.25, 2.85, 0.85, 1.1], [1.15, 2.45, -0.4, 1.05],
      [-0.35, 2.7, -0.85, 1.0], [0.05, 3.25, 0.0, 1.2], [0.8, 2.1, 0.6, 0.85],
    ];
    for (const [x, y, z, r] of greens) puff(k.color(0x42722c), [x, y, z], [r, r * 0.68, r], [0, 0, 0], 7, 5);
    // Bright cream-white dogwood blossom clusters over the crown.
    const blooms: readonly P3[] = [
      [-1.4, 2.95, 0.7], [-0.7, 3.1, 0.9], [0.3, 3.4, 1.1], [0.95, 3.15, 0.6],
      [1.5, 2.85, -0.2], [1.0, 3.0, -0.9], [0.1, 3.7, 0.2], [-0.5, 3.55, -0.3],
      [-0.9, 3.1, -1.0], [0.4, 3.2, -1.1], [-1.5, 2.5, -0.1], [1.3, 2.4, 0.5],
    ];
    for (const [x, y, z] of blooms) {
      puff(k.color(0xf8f4e8), [x, y, z], [0.36, 0.2, 0.36], [0, 0, 0], 6, 4);
    }
  },
};

/** Timber & steel railway crossing crossbuck post with glowing twin red warning lamps. */
const crossingSign: Model = {
  view: 260,
  glow: true,
  build(k) {
    k.color(0x8c8a84).box([0.65, 0.55, 0.65], [0, -0.05, 0]);
    k.color(0xc8c8c4).bar([0, 0.1, 0], [0, 4.4, 0], 0.11, 0.095, 8);
    // White-and-black X crossbuck boards.
    for (const a of [0.72, -0.72]) {
      k.color(0xf2f0e8).box([2.2, 0.32, 0.08], [0, 3.7, 0.12], [0, 0, a]);
      k.color(0x202226).box([1.85, 0.1, 0.1], [0, 3.7, 0.13], [0, 0, a]);
    }
    // Crossbar & twin hooded glowing red warning lamps.
    k.color(0x282a2e).bar([-0.75, 2.65, 0.14], [0.75, 2.65, 0.14], 0.05, 0.05, 6);
    for (const sx of [-0.62, 0.62]) {
      k.color(0x202226).bar([sx, 2.65, 0.08], [sx, 2.65, 0.24], 0.24, 0.24, 10);
      k.color(0xff2a18, 1.9).add(new SphereGeometry(0.16, 8, 6), new Matrix4().makeTranslation(sx, 2.65, 0.25));
      k.color(0x202226).add(new ConeGeometry(0.24, 0.22, 8, 1, true), new Matrix4().makeRotationX(-Math.PI / 2).setPosition(sx, 2.75, 0.28));
    }
  },
};

export const PROP_MODELS: Record<string, Model> = {
  hammerWoman,
  hammerMan,
  schnauzer,
  dogBowl,
  tennisBall,
  giantBone,
  hayBale,
  limestoneBluff,
  picnicTable,
  bbqPit,
  dogwood,
  crossingSign,
};
