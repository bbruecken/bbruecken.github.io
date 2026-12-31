/** Cozy Midwestern farmhouse kitchen-living room, mommy character, baby in high chair, wall clock, and playful act effects. */
import {
  BufferGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PointLight, SphereGeometry,
} from 'three';
import { Kit, type P3 } from '../render/kit.ts';
import { Baby, type BabyMood } from './baby.ts';
import type { FamilyState } from './rules.ts';

const ROOM_W = 5.4;
const ROOM_D = 4.6;
const ROOM_H = 2.6;
const HALF_W = ROOM_W / 2; // 2.7
const HALF_D = ROOM_D / 2; // 2.3

// Window hole in wall z = +2.3: 2.6 m wide (-1.3..1.3), 1.25 m tall, sill at 0.95 m (0.95..2.20).
const WIN_HALF_W = 1.3;
const WIN_SILL = 0.95;
const WIN_TOP = 2.2;

// Baby sits in high chair left of center; mommy stands right of baby.
const CHAIR_AT: P3 = [-0.78, 0, 0.55];
const BABY_SEAT_Y = 0.62;
const MOMMY_AT: P3 = [0.58, 0, 0.48];
const CLOCK_AT: P3 = [1.96, 1.82, 2.24];

function ball(k: Kit, at: P3, r: P3, w = 8, h = 6): void {
  k.add(new SphereGeometry(1, w, h), new Matrix4().makeScale(...r).setPosition(...at));
}

/** Builds the entire static farmhouse room and furniture as one merged vertex-colored geometry. */
function buildRoomStatic(): BufferGeometry {
  const k = new Kit();

  // ---- Wood plank floor (warm honey oak, alternating subtle tones) ----
  const planks = 12;
  const plankW = ROOM_W / planks;
  for (let i = 0; i < planks; i++) {
    const x = -HALF_W + (i + 0.5) * plankW;
    const tone = i % 3 === 0 ? 0xb98550 : i % 3 === 1 ? 0xc5915b : 0xad7a47;
    k.color(tone).box([plankW - 0.008, 0.04, ROOM_D], [x, -0.02, 0]);
  }

  // ---- Cozy woven oval/layered farmhouse rug ----
  k.color(0x9b4d3a).box([2.85, 0.014, 1.85], [-0.1, 0.007, 0.3]);
  k.color(0xe7d6b5).box([2.55, 0.016, 1.58], [-0.1, 0.008, 0.3]);
  k.color(0x6f8b66).box([2.15, 0.018, 1.24], [-0.1, 0.009, 0.3]);
  k.color(0xe8be6b).box([1.65, 0.02, 0.86], [-0.1, 0.01, 0.3]);

  // ---- Walls, wainscoting, baseboards, and ceiling (baked warm hemisphere tones) ----
  const WALL_UPPER = 0xf4ead2;
  const WAINSCOT = 0xe5d6b8;
  const TRIM = 0x7a5130;
  const CEIL = 0xfaf4e6;

  // Ceiling (bright top) and warm rafters.
  k.color(CEIL, 1.04).box([ROOM_W + 0.2, 0.08, ROOM_D + 0.2], [0, ROOM_H + 0.04, 0]);
  for (const z of [-1.4, 0, 1.4]) {
    k.color(TRIM, 0.92).box([ROOM_W, 0.09, 0.1], [0, ROOM_H - 0.045, z]);
  }

  // Back wall at z = +2.3 with the REAL window hole [-1.3..1.3] x [0.95..2.20].
  const backZ = HALF_D + 0.06;
  k.color(WAINSCOT, 0.96).box([ROOM_W, WIN_SILL, 0.12], [0, WIN_SILL / 2, backZ]);
  k.color(WALL_UPPER, 1.02).box([ROOM_W, ROOM_H - WIN_TOP, 0.12], [0, WIN_TOP + (ROOM_H - WIN_TOP) / 2, backZ]);
  const sideSpan = HALF_W - WIN_HALF_W; // 1.4
  const winMidY = (WIN_SILL + WIN_TOP) / 2;
  const winH = WIN_TOP - WIN_SILL;
  for (const s of [-1, 1] as const) {
    k.color(WALL_UPPER).box([sideSpan, winH, 0.12], [s * (WIN_HALF_W + sideSpan / 2), winMidY, backZ]);
  }

  // Side walls (x = -2.7 and x = +2.7) and front wall behind camera (z = -2.3).
  for (const s of [-1, 1] as const) {
    const wx = s * (HALF_W + 0.06);
    k.color(WAINSCOT, 0.94).box([0.12, 0.95, ROOM_D], [wx, 0.475, 0]);
    k.color(WALL_UPPER, 0.98).box([0.12, ROOM_H - 0.95, ROOM_D], [wx, 0.95 + (ROOM_H - 0.95) / 2, 0]);
    k.color(TRIM).box([0.04, 0.1, ROOM_D], [s * (HALF_W - 0.02), 0.05, 0]);
    k.color(TRIM, 1.08).box([0.03, 0.05, ROOM_D], [s * (HALF_W - 0.015), 0.96, 0]);
  }
  // Front wall behind camera.
  k.color(WALL_UPPER, 0.92).box([ROOM_W, ROOM_H, 0.12], [0, ROOM_H / 2, -(HALF_D + 0.06)]);
  // Back wall baseboard.
  k.color(TRIM).box([ROOM_W, 0.1, 0.04], [0, 0.05, HALF_D - 0.02]);

  // ---- Window wooden sill, outer frame, curtain rod, and gathered curtains ----
  // Kept strictly outside [-1.14..+1.14] so the middle 70% (-0.91..+0.91) is 100% clear.
  k.color(TRIM, 1.05)
    .box([WIN_HALF_W * 2 + 0.24, 0.04, 0.18], [0, WIN_SILL - 0.02, HALF_D + 0.01])
    .box([WIN_HALF_W * 2 + 0.24, 0.06, 0.16], [0, WIN_TOP + 0.03, HALF_D + 0.01])
    .box([0.07, winH, 0.16], [-(WIN_HALF_W + 0.035), winMidY, HALF_D + 0.01])
    .box([0.07, winH, 0.16], [WIN_HALF_W + 0.035, winMidY, HALF_D + 0.01]);
  // Curtain rod above window opening.
  k.color(0x4a382c).bar([-1.68, 2.31, 2.22], [1.68, 2.31, 2.22], 0.018, 0.018, 6);
  for (const s of [-1, 1] as const) {
    ball(k, [s * 1.71, 2.31, 2.22], [0.032, 0.032, 0.032], 6, 4);
    // Warm red-and-cream farmhouse curtains gathered neatly on outer sides (|x| >= 1.18).
    for (let fold = 0; fold < 3; fold++) {
      const cx = s * (1.24 + fold * 0.14);
      k.color(fold % 2 === 0 ? 0xc24a3e : 0xf2dfc2)
        .bar([cx, 0.84, 2.22], [cx, 2.28, 2.22], 0.055, 0.048, 6);
    }
    // Tieback ribbon.
    k.color(0xe2b24a).box([0.4, 0.05, 0.12], [s * 1.38, 1.35, 2.22]);
  }

  // ---- High chair left of center, with tray and puree bowl ----
  const [hx, , hz] = CHAIR_AT;
  k.color(0x9a6536);
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      k.bar(
        [hx + sx * 0.24, 0, hz + sz * 0.24],
        [hx + sx * 0.16, BABY_SEAT_Y, hz + sz * 0.16],
        0.02, 0.018, 6,
      );
    }
    // Side armrests & seat frame.
    k.box([0.035, 0.19, 0.34], [hx + sx * 0.175, BABY_SEAT_Y + 0.095, hz]);
  }
  // Footrest, seat, backrest (below y = 1.03 so it stays clear of window rays).
  k.box([0.42, 0.03, 0.12], [hx, 0.32, hz - 0.2]);
  k.box([0.38, 0.04, 0.36], [hx, BABY_SEAT_Y - 0.02, hz]);
  k.box([0.38, 0.4, 0.04], [hx, BABY_SEAT_Y + 0.19, hz + 0.17]);
  // Soft seat cushion.
  k.color(0xdf825f).box([0.33, 0.03, 0.31], [hx, BABY_SEAT_Y + 0.005, hz]);
  // Tray facing toward camera (-Z) with a colorful puree bowl.
  k.color(0xf7f2e8).box([0.48, 0.032, 0.24], [hx, 0.8, hz - 0.24]);
  k.color(0x4ba3c3).bar([hx + 0.09, 0.816, hz - 0.24], [hx + 0.09, 0.87, hz - 0.24], 0.055, 0.072, 10);
  k.color(0x8bc34a).bar([hx + 0.09, 0.855, hz - 0.24], [hx + 0.09, 0.872, hz - 0.24], 0.062, 0.062, 10);
  k.color(0xe7b84b).bar([hx + 0.13, 0.87, hz - 0.24], [hx + 0.2, 0.91, hz - 0.22], 0.008, 0.008, 4);

  // ---- Crib in the back-left corner ----
  const cribX = -2.02;
  const cribZ = 1.58;
  k.color(0x9b6b3e);
  for (const sx of [-0.52, 0.52]) {
    for (const sz of [-0.34, 0.34]) {
      k.box([0.05, 0.95, 0.05], [cribX + sx, 0.475, cribZ + sz]);
    }
  }
  k.box([1.08, 0.06, 0.72], [cribX, 0.32, cribZ]);
  for (const sz of [-0.34, 0.34]) {
    k.box([1.06, 0.04, 0.04], [cribX, 0.92, cribZ + sz]);
    for (let i = -4; i <= 4; i++) {
      k.box([0.022, 0.56, 0.022], [cribX + i * 0.11, 0.63, cribZ + sz]);
    }
  }
  for (const sx of [-0.52, 0.52]) {
    k.box([0.04, 0.04, 0.7], [cribX + sx, 0.92, cribZ]);
    for (let i = -2; i <= 2; i++) {
      k.box([0.022, 0.56, 0.022], [cribX + sx, 0.63, cribZ + i * 0.12]);
    }
  }
  // Mattress, quilt, and pillow.
  k.color(0xf7f5ef).box([0.98, 0.1, 0.62], [cribX, 0.4, cribZ]);
  k.color(0x88b8d6).box([0.62, 0.04, 0.6], [cribX + 0.16, 0.46, cribZ]);
  k.color(0xf2d176).box([0.24, 0.07, 0.42], [cribX - 0.32, 0.475, cribZ]);

  // ---- Changing table along the left wall ----
  const chX = -2.26;
  const chZ = 0.25;
  k.color(0xa87645);
  k.box([0.76, 0.88, 1.04], [chX, 0.44, chZ]);
  k.color(0x8b5c34).box([0.04, 0.18, 0.88], [chX + 0.39, 0.65, chZ]);
  k.box([0.04, 0.18, 0.88], [chX + 0.39, 0.38, chZ]);
  k.color(0xf4eee0).box([0.68, 0.08, 0.94], [chX, 0.92, chZ]);
  k.color(0x7fb48c).box([0.24, 0.12, 0.32], [chX + 0.12, 0.98, chZ + 0.32]); // folded cloth stack

  // ---- Toy box on the left-front ----
  const tbX = -2.18;
  const tbZ = -0.92;
  k.color(0xd88c42).box([0.62, 0.46, 0.86], [tbX, 0.23, tbZ]);
  k.color(0xb86d2a).box([0.66, 0.05, 0.9], [tbX, 0.48, tbZ]);
  // Colorful blocks and ball peeking out on top.
  k.color(0xe04f4f).box([0.12, 0.12, 0.12], [tbX + 0.06, 0.56, tbZ - 0.18], [0, 0.3, 0]);
  k.color(0x4b93d8).box([0.11, 0.11, 0.11], [tbX - 0.08, 0.555, tbZ + 0.04], [0, -0.4, 0]);
  k.color(0xf2c94c);
  ball(k, [tbX + 0.08, 0.58, tbZ + 0.22], [0.09, 0.09, 0.09], 7, 5);

  // ---- Cozy farmhouse sofa along the right-front wall ----
  const sfX = 2.12;
  const sfZ = -0.78;
  k.color(0x5d7a5a);
  k.box([0.84, 0.36, 1.56], [sfX, 0.24, sfZ]); // seat base
  k.box([0.24, 0.62, 1.56], [sfX + 0.3, 0.64, sfZ]); // backrest
  k.box([0.84, 0.42, 0.2], [sfX, 0.44, sfZ - 0.72]); // arms
  k.box([0.84, 0.42, 0.2], [sfX, 0.44, sfZ + 0.72]);
  k.color(0x6d8c69);
  for (const dz of [-0.34, 0.34]) {
    k.box([0.62, 0.14, 0.62], [sfX - 0.08, 0.46, sfZ + dz]);
  }
  // Warm plaid throw pillow.
  k.color(0xd15a42).box([0.16, 0.28, 0.3], [sfX + 0.08, 0.62, sfZ - 0.44], [0, 0.2, 0.25]);
  k.color(0x6d482a);
  for (const sx of [-0.34, 0.34]) {
    for (const sz of [-0.68, 0.68]) {
      k.box([0.06, 0.1, 0.06], [sfX + sx, 0.05, sfZ + sz]);
    }
  }

  // ---- Kitchen counter with farmhouse stove and whistling kettle (right-back) ----
  const kcX = 2.24;
  const kcZ = 1.15;
  // Lower cabinet & butcher block counter.
  k.color(0xded5c1).box([0.84, 0.86, 1.88], [kcX, 0.43, kcZ]);
  k.color(0xb07c49).box([0.9, 0.06, 1.94], [kcX - 0.02, 0.89, kcZ]);
  // Stove embedded in the counter at z = 1.12.
  const stZ = 1.12;
  k.color(0x3a3e46).box([0.88, 0.88, 0.76], [kcX - 0.01, 0.44, stZ]);
  k.color(0x262930).box([0.05, 0.46, 0.56], [kcX - 0.45, 0.42, stZ]); // oven door
  k.color(0xc8ccd2).box([0.04, 0.03, 0.48], [kcX - 0.48, 0.68, stZ]); // oven handle
  k.color(0x2b2e36).box([0.74, 0.03, 0.72], [kcX - 0.02, 0.9, stZ]); // stovetop
  for (const [bx, bz] of [[-0.16, -0.16], [-0.16, 0.16], [0.16, -0.16], [0.16, 0.16]] as const) {
    k.color(0x1b1d22).bar([kcX + bx, 0.91, stZ + bz], [kcX + bx, 0.93, stZ + bz], 0.1, 0.1, 8);
  }
  // Cheerful red kettle on the front burner!
  const ktX = kcX - 0.16;
  const ktZ = stZ - 0.16;
  k.color(0xd93c36);
  ball(k, [ktX, 1.01, ktZ], [0.105, 0.09, 0.105], 10, 6);
  k.color(0x2a2d34);
  k.bar([ktX, 1.09, ktZ], [ktX, 1.13, ktZ], 0.032, 0.024, 6); // lid knob
  k.bar([ktX, 1.08, ktZ - 0.07], [ktX, 1.16, ktZ], 0.014, 0.014, 5); // handle arc
  k.bar([ktX, 1.16, ktZ], [ktX, 1.08, ktZ + 0.07], 0.014, 0.014, 5);
  k.color(0xd93c36).bar([ktX - 0.08, 1.01, ktZ], [ktX - 0.16, 1.08, ktZ], 0.022, 0.013, 6); // spout
  // Upper spice shelf above kitchen counter.
  k.color(0x9a6536).box([0.24, 0.04, 1.2], [2.56, 1.65, 1.2]);
  k.color(0xe7c258).bar([2.54, 1.67, 0.86], [2.54, 1.82, 0.86], 0.045, 0.045, 6);
  k.color(0x6fa86d).bar([2.54, 1.67, 1.02], [2.54, 1.8, 1.02], 0.042, 0.042, 6);
  k.color(0xd95f48).bar([2.54, 1.67, 1.18], [2.54, 1.84, 1.18], 0.046, 0.046, 6);

  // ---- Framed pictures of tractors and dirt bikes ----
  // 1) Tractor picture on back wall left of window.
  buildTractorPicture(k, [-1.98, 1.72, 2.27], 0);
  // 2) Dirt bike picture on left wall.
  buildBikePicture(k, [-2.66, 1.64, 0.25], Math.PI / 2);
  // 3) Second dirt bike picture on right wall near sofa.
  buildBikePicture(k, [2.66, 1.62, -0.78], -Math.PI / 2);

  // ---- Standing floor lamp base & stem in back-left corner (clear of window!) ----
  const lpX = -2.42;
  const lpZ = 2.04;
  k.color(0x6b472b);
  k.bar([lpX, 0, lpZ], [lpX, 0.06, lpZ], 0.17, 0.15, 10);
  k.bar([lpX, 0.06, lpZ], [lpX, 1.56, lpZ], 0.025, 0.02, 8);

  // ---- Wall clock casing & face on back wall right of window ----
  const [cx, cy, cz] = CLOCK_AT;
  k.color(0x6d4526).bar([cx, cy, cz + 0.04], [cx, cy, cz - 0.015], 0.27, 0.27, 16);
  k.color(0xfbf7ee, 1.06).bar([cx, cy, cz - 0.015], [cx, cy, cz - 0.024], 0.23, 0.23, 16);
  // 12 hour tick marks around the face.
  k.color(0x3a2a1e);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const major = i % 3 === 0;
    k.box(
      [major ? 0.02 : 0.012, major ? 0.045 : 0.026, 0.01],
      [cx + Math.sin(a) * 0.185, cy + Math.cos(a) * 0.185, cz - 0.028],
      [0, 0, -a],
    );
  }

  return k.build();
}

/** Framed wall picture showing a cheerful green farm tractor on a sunny field. */
function buildTractorPicture(k: Kit, at: P3, rotY: number): void {
  const local = new Kit();
  local.color(0x6f4728).box([0.62, 0.48, 0.04], [0, 0, 0]);
  local.color(0xa9d6f2).box([0.52, 0.24, 0.014], [0, 0.07, -0.02]); // sky
  local.color(0x88b959).box([0.52, 0.14, 0.014], [0, -0.12, -0.02]); // field
  // Little green tractor silhouette.
  local.color(0x2f8a3c).box([0.2, 0.1, 0.018], [-0.02, -0.04, -0.026]);
  local.color(0x2f8a3c).box([0.1, 0.1, 0.018], [0.06, 0.05, -0.026]);
  local.color(0x25272b).bar([0.07, -0.08, -0.022], [0.07, -0.08, -0.038], 0.075, 0.075, 8); // big rear wheel
  local.color(0x25272b).bar([-0.11, -0.11, -0.022], [-0.11, -0.11, -0.038], 0.042, 0.042, 8); // front wheel
  local.color(0xf4cf4e).bar([0.07, -0.08, -0.03], [0.07, -0.08, -0.04], 0.036, 0.036, 6);
  const g = local.build();
  const m = new Matrix4().makeRotationY(rotY).setPosition(...at);
  k.add(g, m);
}

/** Framed wall picture showing a bright dirt bike jumping a hill. */
function buildBikePicture(k: Kit, at: P3, rotY: number): void {
  const local = new Kit();
  local.color(0x6f4728).box([0.62, 0.48, 0.04], [0, 0, 0]);
  local.color(0xf7c98a).box([0.52, 0.24, 0.014], [0, 0.07, -0.02]); // warm sunset sky
  local.color(0xb07c4b).box([0.52, 0.14, 0.014], [0, -0.12, -0.02]); // dirt track hill
  // Bright red dirt bike angled in a cheerful jump.
  local.color(0x25272b).bar([-0.11, -0.07, -0.022], [-0.11, -0.07, -0.038], 0.055, 0.055, 8);
  local.color(0x25272b).bar([0.12, -0.02, -0.022], [0.12, -0.02, -0.038], 0.055, 0.055, 8);
  local.color(0xd83b36).box([0.22, 0.06, 0.018], [0.0, 0.01, -0.028], [0, 0, 0.24]);
  local.color(0xf6f3ea).box([0.07, 0.06, 0.018], [0.08, 0.07, -0.03], [0, 0, 0.24]);
  const g = local.build();
  const m = new Matrix4().makeRotationY(rotY).setPosition(...at);
  k.add(g, m);
}

/** Warm self-lit lamp shade (uses MeshBasicMaterial for soft glow). */
function buildLampGlow(): BufferGeometry {
  const k = new Kit();
  const lpX = -2.42;
  const lpZ = 2.04;
  k.color(0xfff1c4).bar([lpX, 1.5, lpZ], [lpX, 1.82, lpZ], 0.2, 0.12, 10);
  return k.build();
}

/** Clock hand pivoting at origin (pointing straight up at angle 0). */
function buildClockHand(): BufferGeometry {
  const k = new Kit();
  k.color(0xc93b32).box([0.022, 0.18, 0.012], [0, 0.075, 0]);
  k.color(0x3a2a1e).bar([0, 0, -0.008], [0, 0, 0.008], 0.024, 0.024, 8);
  return k.build();
}

interface MommyRig {
  root: Group;
  legs: Mesh;
  torso: Mesh;
  head: Mesh;
  leftUpperArm: Mesh;
  leftForearm: Mesh;
  rightUpperArm: Mesh;
  rightForearm: Mesh;
  geometries: BufferGeometry[];
  material: MeshLambertMaterial;
}

/** Builds a friendly ~1.68 m cartoon mommy in blue jeans, checked flannel shirt, and hair bun. */
function buildMommy(): MommyRig {
  const SKIN = 0xffd7ba;
  const CHEEK = 0xf799a2;
  const HAIR = 0x5c361e;
  const JEANS = 0x3b638f;
  const BOOT = 0x6b4326;
  const SHIRT_A = 0xc9423a;
  const SHIRT_B = 0xf4e8d2;
  const SHIRT_C = 0x8d2b28;

  const material = new MeshLambertMaterial({ vertexColors: true, emissive: 0x221a14 });
  const geometries: BufferGeometry[] = [];
  const make = (g: BufferGeometry, name: string): Mesh => {
    geometries.push(g);
    const m = new Mesh(g, material);
    m.name = name;
    return m;
  };

  // 1. Legs: blue jeans & comfy boots (y = 0..0.86).
  const kLegs = new Kit();
  for (const s of [-1, 1] as const) {
    kLegs.color(BOOT).box([0.105, 0.11, 0.19], [s * 0.1, 0.055, 0.025]);
    kLegs.color(JEANS).bar([s * 0.1, 0.1, 0], [s * 0.095, 0.84, 0], 0.072, 0.088, 9);
  }
  kLegs.color(JEANS).box([0.34, 0.16, 0.2], [0, 0.82, 0]);
  const legs = make(kLegs.build(), 'mommy-legs');

  // 2. Torso: checked flannel shirt (origin at waist y = 0.86, top at y = 0.52).
  const kTorso = new Kit();
  const rows = 4;
  const cols = 4;
  const cellW = 0.36 / cols;
  const cellH = 0.48 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const col = (r + c) % 2 === 0 ? SHIRT_A : r % 2 === 0 ? SHIRT_B : SHIRT_C;
      kTorso.color(col).box(
        [cellW, cellH, 0.21],
        [-0.18 + (c + 0.5) * cellW, 0.04 + (r + 0.5) * cellH, 0],
      );
    }
  }
  // Collar and neck.
  kTorso.color(SHIRT_B).box([0.16, 0.05, 0.16], [0, 0.52, 0.01]);
  kTorso.color(SKIN).bar([0, 0.52, 0], [0, 0.61, 0], 0.052, 0.05, 8);
  const torso = make(kTorso.build(), 'mommy-torso');
  torso.position.set(0, 0.86, 0);

  // 3. Head: warm face, friendly eyes, smile, and hair in a bun (~1.68 m top).
  const kHead = new Kit();
  kHead.color(SKIN);
  ball(kHead, [0, 0.13, 0], [0.12, 0.135, 0.12], 10, 8);
  // Nose & pink cheeks.
  kHead.color(SKIN, 0.94);
  ball(kHead, [0, 0.12, 0.12], [0.016, 0.014, 0.016], 5, 4);
  kHead.color(CHEEK);
  ball(kHead, [0.064, 0.105, 0.098], [0.024, 0.016, 0.012], 6, 4);
  ball(kHead, [-0.064, 0.105, 0.098], [0.024, 0.016, 0.012], 6, 4);
  // Eyes & smile facing +Z.
  for (const s of [-1, 1] as const) {
    kHead.color(0xfafafa);
    ball(kHead, [s * 0.044, 0.145, 0.105], [0.022, 0.022, 0.012], 6, 4);
    kHead.color(0x281c14);
    ball(kHead, [s * 0.044, 0.145, 0.114], [0.013, 0.014, 0.008], 6, 4);
  }
  kHead.color(0xc8555c);
  ball(kHead, [0, 0.078, 0.112], [0.032, 0.012, 0.01], 6, 4);
  // Hair cap and bun at top-back of head (total world y reaches ~1.68 m).
  kHead.color(HAIR);
  ball(kHead, [0, 0.165, -0.022], [0.128, 0.118, 0.126], 10, 7);
  ball(kHead, [0, 0.275, -0.055], [0.072, 0.068, 0.072], 8, 6); // bun
  kHead.color(0xe2b24a).bar([0, 0.242, -0.055], [0, 0.26, -0.055], 0.068, 0.068, 8); // hair tie
  const head = make(kHead.build(), 'mommy-head');
  head.position.set(0, 0.56, 0);
  torso.add(head);

  // 4 & 5. Upper arms and forearms (origin at shoulder / elbow).
  const buildUpperArm = (side: 1 | -1): BufferGeometry => {
    const k = new Kit();
    k.color(SHIRT_A).bar([0, 0, 0], [side * 0.03, -0.14, 0], 0.056, 0.048, 8);
    k.color(SHIRT_B).bar([side * 0.03, -0.14, 0], [side * 0.04, -0.26, 0], 0.048, 0.044, 8);
    return k.build();
  };
  const buildForearm = (): BufferGeometry => {
    const k = new Kit();
    k.color(SKIN).bar([0, 0, 0], [0, -0.22, 0], 0.038, 0.03, 7);
    ball(k, [0, -0.25, 0.012], [0.036, 0.04, 0.032], 6, 4);
    return k.build();
  };

  const leftUpperArm = make(buildUpperArm(1), 'mommy-left-upper-arm');
  leftUpperArm.position.set(0.21, 0.46, 0);
  const leftForearm = make(buildForearm(), 'mommy-left-forearm');
  leftForearm.position.set(0.04, -0.26, 0);
  leftUpperArm.add(leftForearm);

  const rightUpperArm = make(buildUpperArm(-1), 'mommy-right-upper-arm');
  rightUpperArm.position.set(-0.21, 0.46, 0);
  const rightForearm = make(buildForearm(), 'mommy-right-forearm');
  rightForearm.position.set(-0.04, -0.26, 0);
  rightUpperArm.add(rightForearm);

  torso.add(leftUpperArm, rightUpperArm);

  const root = new Group();
  root.name = 'mommy-root';
  root.add(legs, torso);
  return {
    root, legs, torso, head, leftUpperArm, leftForearm, rightUpperArm, rightForearm, geometries, material,
  };
}

/** Small blue teardrops spraying out from the baby's eyes. */
function buildTears(): BufferGeometry {
  const k = new Kit();
  k.color(0x52b6f5, 1.15);
  const drops: readonly P3[] = [
    [-0.1, 0.06, -0.08], [-0.17, -0.02, -0.11], [-0.22, -0.12, -0.1],
    [0.1, 0.06, -0.08], [0.17, -0.02, -0.11], [0.22, -0.12, -0.1],
  ];
  for (const p of drops) {
    ball(k, p, [0.022, 0.032, 0.022], 6, 4);
  }
  return k.build();
}

/** Wavy green cartoon stink cloud rising above the high chair. */
function buildStinkCloud(): BufferGeometry {
  const k = new Kit();
  const puffs: readonly (readonly [P3, number, number])[] = [
    [[0, 0.05, 0], 0.12, 0x7cb342],
    [[-0.11, 0.16, 0.04], 0.1, 0x9ccc65],
    [[0.12, 0.2, -0.03], 0.11, 0x8bc34a],
    [[-0.04, 0.31, 0.02], 0.095, 0xaed581],
    [[0.08, 0.38, -0.02], 0.08, 0x9ccc65],
  ];
  for (const [at, r, hex] of puffs) {
    k.color(hex, 1.05);
    ball(k, at, [r, r * 0.85, r], 7, 5);
  }
  // Two wavy rising squiggle bars.
  k.color(0x689f38);
  k.bar([-0.14, -0.06, 0], [-0.1, 0.06, 0.03], 0.014, 0.012, 5);
  k.bar([-0.1, 0.06, 0.03], [-0.15, 0.18, -0.02], 0.012, 0.01, 5);
  k.bar([0.14, -0.04, 0], [0.1, 0.08, -0.03], 0.014, 0.012, 5);
  k.bar([0.1, 0.08, -0.03], [0.15, 0.2, 0.02], 0.012, 0.01, 5);
  return k.build();
}

/** Puree splats on the high chair tray and nearby floor; scales down when wiped away. */
function buildSplats(): BufferGeometry {
  const k = new Kit();
  const [hx, , hz] = CHAIR_AT;
  // Tray splats (bright pea green & carrot orange).
  k.color(0x7cb342).bar([hx - 0.1, 0.816, hz - 0.23], [hx - 0.1, 0.83, hz - 0.23], 0.075, 0.065, 8);
  k.color(0xf28c28).bar([hx - 0.02, 0.816, hz - 0.28], [hx - 0.02, 0.83, hz - 0.28], 0.055, 0.05, 8);
  k.color(0x8bc34a).bar([hx + 0.02, 0.816, hz - 0.18], [hx + 0.02, 0.828, hz - 0.18], 0.045, 0.04, 7);
  // Floor splats right in front of the high chair.
  k.color(0x7cb342).bar([hx - 0.16, 0.012, hz - 0.45], [hx - 0.16, 0.024, hz - 0.45], 0.095, 0.085, 8);
  k.color(0xf28c28).bar([hx + 0.08, 0.012, hz - 0.52], [hx + 0.08, 0.024, hz - 0.52], 0.08, 0.072, 8);
  return k.build();
}

/** Bright baby rattle that arcs through the air during the toy act. */
function buildRattle(): BufferGeometry {
  const k = new Kit();
  k.color(0xf5f2eb).bar([0, -0.09, 0], [0, 0.09, 0], 0.016, 0.016, 6);
  k.color(0xff595e, 1.1);
  ball(k, [0, 0.11, 0], [0.055, 0.055, 0.055], 8, 6);
  k.color(0xffca3a, 1.1);
  ball(k, [0, -0.1, 0], [0.036, 0.036, 0.036], 7, 5);
  return k.build();
}

/** The interactive farmhouse room scene for Baby and Mommy. */
export class FamilyRoom {
  readonly group = new Group();
  readonly view = {
    eye: [0, 1.65, -1.9] as [number, number, number],
    look: [0, 1.15, 1.8] as [number, number, number],
    fov: 56,
  };

  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: (MeshLambertMaterial | MeshBasicMaterial)[] = [];
  private readonly baby: Baby;
  private readonly mommy: MommyRig;
  private readonly clockHand: Mesh;
  private readonly tears: Mesh;
  private readonly stink: Mesh;
  private readonly splats: Mesh;
  private readonly rattle: Mesh;

  private lastSaidN = 0;
  private ohNoTimer = 0;
  private wipeTimer = 0;
  private splatShown = false;

  constructor() {
    this.group.name = 'family-room';

    const roomMat = new MeshLambertMaterial({ vertexColors: true, emissive: 0x342a20 });
    const glowMat = new MeshBasicMaterial({ vertexColors: true });
    this.materials.push(roomMat, glowMat);

    const staticGeo = buildRoomStatic();
    const glowGeo = buildLampGlow();
    const handGeo = buildClockHand();
    const tearsGeo = buildTears();
    const stinkGeo = buildStinkCloud();
    const splatsGeo = buildSplats();
    const rattleGeo = buildRattle();
    this.geometries.push(staticGeo, glowGeo, handGeo, tearsGeo, stinkGeo, splatsGeo, rattleGeo);

    const staticMesh = new Mesh(staticGeo, roomMat);
    staticMesh.name = 'room-static';

    const lampGlow = new Mesh(glowGeo, glowMat);
    lampGlow.name = 'room-lamp-glow';

    this.clockHand = new Mesh(handGeo, roomMat);
    this.clockHand.name = 'room-clock-hand';
    this.clockHand.position.set(CLOCK_AT[0], CLOCK_AT[1], CLOCK_AT[2] - 0.032);

    this.baby = new Baby({ helmet: false });
    this.baby.group.name = 'baby-root';
    this.baby.group.position.set(CHAIR_AT[0], BABY_SEAT_Y, CHAIR_AT[2]);
    // Face toward camera (-Z) and slightly toward mommy (+X).
    this.baby.group.rotation.y = Math.PI - 0.25;

    this.mommy = buildMommy();
    this.mommy.root.position.set(...MOMMY_AT);
    // Face toward camera (-Z) and angled warmly toward the baby (-X).
    this.mommy.root.rotation.y = Math.PI + 0.34;

    this.tears = new Mesh(tearsGeo, glowMat);
    this.tears.name = 'fx-tears';
    this.tears.visible = false;

    this.stink = new Mesh(stinkGeo, roomMat);
    this.stink.name = 'fx-stink';
    this.stink.visible = false;

    this.splats = new Mesh(splatsGeo, roomMat);
    this.splats.name = 'fx-splats';
    this.splats.visible = false;

    this.rattle = new Mesh(rattleGeo, roomMat);
    this.rattle.name = 'fx-rattle';
    this.rattle.visible = false;

    // One gentle warm PointLight inside the room, with no shadow casting.
    const lamp = new PointLight(0xffe4b8, 3.6, 9, 1.4);
    lamp.castShadow = false;
    lamp.position.set(0, 2.25, 0.2);

    this.group.add(
      staticMesh,
      lampGlow,
      this.clockHand,
      this.baby.group,
      this.mommy.root,
      this.tears,
      this.stink,
      this.splats,
      this.rattle,
      lamp,
    );
  }

  /** Animates baby, mommy, wall clock, and act effects from the current game state. */
  update(state: FamilyState, t: number, dt: number): void {
    const step = Math.max(0, dt);

    // Track new events so mommy reacts with an "oh no" pose or wiping animation.
    if (state.said !== null && state.said.n !== this.lastSaidN) {
      this.lastSaidN = state.said.n;
      const w = state.said.what;
      if (w === 'miss' || w === 'wrong' || w === 'fooled') {
        this.ohNoTimer = 1.1;
      } else if (state.said.act === 'food' && (w === 'hit' || w === 'quick' || w === 'streak')) {
        this.wipeTimer = 0.55;
      }
    }
    if (this.ohNoTimer > 0) this.ohNoTimer = Math.max(0, this.ohNoTimer - step);
    if (this.wipeTimer > 0) this.wipeTimer = Math.max(0, this.wipeTimer - step);

    // Wall clock hand sweeps clockwise as the 120 s match counts down.
    const frac = Math.max(0, Math.min(1, (120 - state.left) / 120));
    this.clockHand.rotation.z = frac * Math.PI * 2;

    // Baby mood & pose.
    const babyMood: BabyMood = state.act !== null
      ? state.act.kind
      : state.fake > 0
        ? 'fake'
        : state.sleepy
          ? 'sleepy'
          : 'happy';
    this.baby.pose(babyMood, t, step);

    // Act visual effects.
    this.updateEffects(state, t);

    // Mommy pose.
    this.poseMommy(state, t);
  }

  private updateEffects(state: FamilyState, t: number): void {
    const [hx, , hz] = CHAIR_AT;

    // Tears: blue drops arcing outward from the baby's face during cry.
    if (state.act?.kind === 'cry') {
      this.tears.visible = true;
      const fall = (t * 2.4) % 1;
      this.tears.position.set(hx, BABY_SEAT_Y + 0.43 - fall * 0.14, hz - 0.04);
      this.tears.scale.setScalar(0.85 + Math.sin(fall * Math.PI) * 0.3);
    } else {
      this.tears.visible = false;
    }

    // Green wavy stink cloud rising during diaper act.
    if (state.act?.kind === 'diaper') {
      this.stink.visible = true;
      this.stink.position.set(
        hx + Math.sin(t * 4.2) * 0.05,
        BABY_SEAT_Y + 0.56 + Math.sin(t * 2.8) * 0.05,
        hz,
      );
      this.stink.rotation.y = Math.sin(t * 2.2) * 0.35;
      this.stink.rotation.z = Math.sin(t * 3.8) * 0.14;
    } else {
      this.stink.visible = false;
    }

    // Puree splats on tray & floor during food act; shrink away when wiped.
    if (state.act?.kind === 'food') {
      this.splatShown = true;
      this.splats.visible = true;
      this.splats.scale.set(1, 1, 1);
    } else if (this.wipeTimer > 0 && this.splatShown) {
      this.splats.visible = true;
      const s = Math.max(0.01, this.wipeTimer / 0.55);
      this.splats.scale.set(s, s, s);
    } else {
      this.splatShown = false;
      this.splats.visible = false;
    }

    // Rattle flying in a playful parabolic arc from baby toward mommy during toy act.
    if (state.act?.kind === 'toy') {
      this.rattle.visible = true;
      const progress = state.act.total > 0 ? 1 - state.act.left / state.act.total : (t % 1);
      const u = Math.max(0, Math.min(1, progress));
      const rx = hx + 0.1 + (MOMMY_AT[0] - 0.15 - (hx + 0.1)) * u;
      const ry = BABY_SEAT_Y + 0.48 + Math.sin(u * Math.PI) * 0.72;
      const rz = hz - 0.14 + (MOMMY_AT[2] - 0.18 - (hz - 0.14)) * u;
      this.rattle.position.set(rx, ry, rz);
      this.rattle.rotation.set(t * 8, t * 5, t * 7);
    } else {
      this.rattle.visible = false;
    }
  }

  private poseMommy(state: FamilyState, t: number): void {
    const m = this.mommy;
    let rootX = MOMMY_AT[0];
    let rootY = 0;
    let torsoRx = 0;
    let torsoRy = 0;
    let torsoRz = 0;
    let headRx = 0;
    let headRy = 0.22; // gently looking toward baby
    let headRz = 0;
    let luaRx = 0;
    let luaRz = 0.12;
    let lfaRx = -0.22;
    let ruaRx = 0;
    let ruaRz = -0.12;
    let rfaRx = -0.22;

    if (state.winner === 'mommy') {
      // Celebratory little victory dance!
      rootY = Math.abs(Math.sin(t * 7.5)) * 0.08;
      torsoRy = Math.sin(t * 5) * 0.25;
      torsoRz = Math.sin(t * 7.5) * 0.12;
      headRy = Math.sin(t * 7.5) * 0.2;
      luaRx = -2.2 + Math.sin(t * 10) * 0.35;
      luaRz = 0.45;
      lfaRx = -0.5;
      ruaRx = -2.2 - Math.sin(t * 10) * 0.35;
      ruaRz = -0.45;
      rfaRx = -0.5;
    } else if (state.winner === 'baby') {
      // Good-natured laugh & hands-on-hips shrug.
      torsoRz = Math.sin(t * 2.5) * 0.06;
      headRy = Math.sin(t * 4.5) * 0.24;
      luaRz = 0.55;
      lfaRx = -1.1;
      ruaRz = -0.55;
      rfaRx = -1.1;
    } else if (state.peek > 0) {
      // Hands up covering face for peek-a-boo, popping open at the end!
      const open = state.peek < 0.22 ? 1 - state.peek / 0.22 : 0;
      torsoRx = 0.14;
      headRx = 0.08;
      headRy = 0.18;
      luaRx = -1.95;
      luaRz = -0.25 + open * 0.9;
      lfaRx = -1.35 + open * 0.7;
      ruaRx = -1.95;
      ruaRz = 0.25 - open * 0.9;
      rfaRx = -1.35 + open * 0.7;
    } else if (this.ohNoTimer > 0 || state.locked > 0) {
      // Funny "oh no!" reaction with hands near cheeks.
      torsoRx = -0.14;
      headRy = Math.sin(t * 14) * 0.28;
      headRz = Math.sin(t * 10) * 0.1;
      luaRx = -2.1;
      luaRz = 0.22;
      lfaRx = -1.3;
      ruaRx = -2.1;
      ruaRz = -0.22;
      rfaRx = -1.3;
    } else if (state.act?.kind === 'cry') {
      // Leaning in toward baby, rocking gently with soothing arms.
      rootX = MOMMY_AT[0] - 0.14;
      torsoRx = 0.22;
      torsoRz = 0.14 + Math.sin(t * 6.5) * 0.1;
      headRx = 0.15;
      headRy = 0.38;
      luaRx = -1.15 + Math.sin(t * 6.5) * 0.18;
      luaRz = -0.12;
      lfaRx = -0.95;
      ruaRx = -1.15 - Math.sin(t * 6.5) * 0.18;
      ruaRz = 0.12;
      rfaRx = -0.95;
    } else if (state.act?.kind === 'diaper') {
      // Leaning in briskly, hands working fast (speeding up as hold progresses).
      const speed = state.act.held > 0 ? 15 : 8;
      rootX = MOMMY_AT[0] - 0.16;
      torsoRx = 0.32;
      torsoRz = 0.12;
      headRx = 0.24;
      headRy = 0.42;
      luaRx = -1.2 + Math.sin(t * speed) * 0.25;
      lfaRx = -0.95 + Math.cos(t * speed) * 0.35;
      ruaRx = -1.2 - Math.sin(t * speed) * 0.25;
      rfaRx = -0.95 - Math.cos(t * speed) * 0.35;
    } else if (state.act?.kind === 'food' || this.wipeTimer > 0) {
      // Leaning over tray, sweeping right arm side to side to wipe puree.
      rootX = MOMMY_AT[0] - 0.15;
      torsoRx = 0.28;
      torsoRz = 0.1;
      headRx = 0.2;
      headRy = 0.4;
      luaRx = -0.6;
      lfaRx = -0.8;
      ruaRx = -1.35;
      ruaRz = -0.25 + Math.sin(t * 14) * 0.45;
      rfaRx = -0.85;
    } else if (state.act?.kind === 'toy') {
      // Reaching up and across playfully to catch the flying rattle!
      rootY = Math.abs(Math.sin(t * 6)) * 0.03;
      torsoRx = -0.06;
      torsoRz = 0.12;
      headRx = -0.26;
      headRy = 0.32;
      luaRx = -2.25 + Math.sin(t * 9) * 0.2;
      luaRz = 0.2;
      lfaRx = -0.45;
      ruaRx = -2.25 - Math.sin(t * 9) * 0.2;
      ruaRz = -0.2;
      rfaRx = -0.45;
    } else {
      // Warm relaxed idle sway.
      torsoRz = Math.sin(t * 1.7) * 0.045;
      torsoRx = 0.04 + Math.sin(t * 2.2) * 0.02;
      headRy = 0.26 + Math.sin(t * 1.2) * 0.12;
      headRz = Math.sin(t * 1.7) * 0.05;
      luaRx = -0.25 + Math.sin(t * 1.7) * 0.08;
      luaRz = 0.14;
      lfaRx = -0.45;
      ruaRx = -0.25 - Math.sin(t * 1.7) * 0.08;
      ruaRz = -0.14;
      rfaRx = -0.45;
    }

    m.root.position.set(rootX, rootY, MOMMY_AT[2]);
    m.torso.rotation.set(torsoRx, torsoRy, torsoRz);
    m.head.rotation.set(headRx, headRy, headRz);
    m.leftUpperArm.rotation.set(luaRx, 0, luaRz);
    m.leftForearm.rotation.set(lfaRx, 0, 0);
    m.rightUpperArm.rotation.set(ruaRx, 0, ruaRz);
    m.rightForearm.rotation.set(rfaRx, 0, 0);
  }

  dispose(): void {
    this.baby.dispose();
    for (const g of this.geometries) g.dispose();
    for (const g of this.mommy.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.mommy.material.dispose();
  }
}
