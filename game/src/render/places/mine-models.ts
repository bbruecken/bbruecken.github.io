/** Heavy mining machines for Copper Pit: haul trucks, loaders, excavators, BWE, dozer and drill rig. */
import { ConeGeometry, Matrix4, SphereGeometry } from 'three';
import { Kit, type P3 } from '../kit.ts';
import type { Model } from '../places.ts';

const CAT = 0xe0a21c;
const CAT_DARK = 0xb87e12;
const RUST_ORANGE = 0xc86424;
const WHITE = 0xeae6dc;
const STEEL = 0x5c636b;
const STEEL_DARK = 0x343940;
const IRON = 0x24272c;
const RUBBER = 0x1b1c1e;
const GLASS = 0x263844;
const ORE = 0x9c502c;
const COPPER = 0x4b8a78;
const RED = 0xb23020;

const ball = (k: Kit, at: P3, r: P3, sides = 8) =>
  k.add(new SphereGeometry(1, sides, Math.max(4, Math.ceil(sides * 0.55))), new Matrix4().makeScale(...r).setPosition(...at));

/** A massive mining tire standing across X, with rim hub and blocky tread lugs. */
function mineWheel(k: Kit, x: number, z: number, r: number, wide: number, rim: number, lugs = 12): void {
  k.color(RUBBER).bar([x - wide / 2, r, z], [x + wide / 2, r, z], r, r, 14);
  k.color(rim).bar([x - wide / 2 - 0.04, r, z], [x + wide / 2 + 0.04, r, z], r * 0.54, r * 0.54, 10);
  k.color(STEEL_DARK).bar([x - wide / 2 - 0.09, r, z], [x + wide / 2 + 0.09, r, z], r * 0.24, r * 0.24, 8);
  for (let i = 0; i < lugs; i++) {
    const a = (i / lugs) * Math.PI * 2;
    k.color(0x25272a).box([wide * 0.96, r * 0.09, r * 0.14], [x, r + Math.sin(a) * r, z + Math.cos(a) * r], [-a, 0, 0]);
  }
}

/** A crawler track assembly along Z, standing on y = 0. */
function crawler(k: Kit, x: number, z0: number, z1: number, wide: number, high: number, pads = 8): void {
  const len = z1 - z0, mid = (z0 + z1) / 2, r = high / 2;
  k.color(IRON).box([wide, high * 0.88, len - high], [x, r, mid]);
  for (const z of [z0 + r, z1 - r]) k.color(IRON).bar([x - wide / 2, r, z], [x + wide / 2, r, z], r, r, 10);
  k.color(STEEL).box([wide * 0.72, high * 0.5, len - high * 0.9], [x, r, mid]);
  for (let i = 0; i < pads; i++) {
    const z = z0 + r + ((len - high) * i) / Math.max(1, pads - 1);
    k.color(STEEL_DARK).box([wide * 1.06, 0.12, 0.28], [x, high - 0.02, z]).box([wide * 1.06, 0.12, 0.28], [x, 0.06, z]);
  }
}

/** Shared 9 m wide x 7 m high rigid mining haul truck chassis, wheels, deck, stairs and cab. */
function haulChassis(k: Kit, paint: number): void {
  const rim = paint === WHITE ? 0xc29224 : CAT;
  // Front single tires and dual rear tires (3.4 m tall).
  for (const s of [-1, 1]) {
    mineWheel(k, s * 3.3, 4.1, 1.72, 1.15, rim, 12);
    mineWheel(k, s * 2.55, -3.5, 1.72, 1.05, rim, 10);
    mineWheel(k, s * 3.72, -3.5, 1.72, 1.05, rim, 10);
    // Mudflaps and deck rails.
    k.color(IRON).box([1.3, 0.18, 2.2], [s * 3.4, 3.75, 4.1]);
  }
  // Frame rails, engine bay, radiator grille and front bumper.
  k.color(IRON).box([4.2, 1.3, 12.2], [0, 2.15, 0.3]).box([7.8, 0.65, 0.9], [0, 1.65, 6.75]);
  k.color(paint).box([5.2, 2.1, 3.8], [0, 3.2, 4.3]).box([8.4, 0.28, 3.8], [0, 4.35, 4.5]);
  // Radiator grille and headlights.
  k.color(STEEL_DARK).box([3.8, 1.65, 0.2], [0, 3.25, 6.25]);
  for (let i = -3; i <= 3; i++) k.color(IRON).box([0.12, 1.55, 0.26], [i * 0.5, 3.25, 6.28]);
  for (const x of [-2.9, -2.3, 2.3, 2.9]) k.color(0xfff4cc).box([0.42, 0.34, 0.16], [x, 2.95, 6.25]);
  // Diagonal access stairs across the front.
  k.color(STEEL).bar([-2.8, 1.7, 6.95], [2.4, 4.3, 6.45], 0.08, 0.08, 5).bar([-2.8, 2.5, 6.95], [2.4, 5.1, 6.45], 0.06, 0.06, 5);
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    k.color(STEEL_DARK).box([0.9, 0.08, 0.26], [-2.5 + 4.7 * t, 1.9 + 2.3 * t, 6.85 - 0.35 * t]);
  }
  // High operator cab on left side (+X) of upper deck.
  k.color(paint).box([2.6, 1.95, 2.8], [2.3, 5.42, 4.3]).color(GLASS).box([2.42, 1.05, 2.86], [2.3, 5.65, 4.3]).box([2.66, 1.05, 2.3], [2.3, 5.65, 4.3]);
  k.color(paint, 0.9).box([2.9, 0.22, 3.2], [2.3, 6.46, 4.3]);
  // Deck safety handrails.
  k.color(0xf0c028);
  for (const [a, b] of [
    [[-4.1, 5.35, 6.3], [4.1, 5.35, 6.3]],
    [[-4.1, 5.35, 6.3], [-4.1, 5.35, 2.7]],
    [[4.1, 5.35, 6.3], [4.1, 5.35, 2.7]],
  ] as const) k.bar(a, b, 0.05, 0.05, 4);
  for (const x of [-4.1, -1.5, 1.0, 4.1]) k.bar([x, 4.45, 6.3], [x, 5.4, 6.3], 0.05, 0.05, 4);
  // Hydraulic hoist cylinders.
  for (const s of [-1, 1]) k.color(STEEL).bar([s * 1.6, 2.4, 1.0], [s * 1.6, 4.4, -0.5], 0.22, 0.18, 6);
}

/** Giant 9 m wide x 7 m high loaded rigid haul truck. */
const haulTruck: Model = {
  view: 520,
  build(k, variant) {
    const paint = variant % 2 === 0 ? CAT : RUST_ORANGE;
    haulChassis(k, paint);
    // Massive sloped dump body with canopy visor over the cab.
    k.color(paint, 0.96).box([8.8, 2.6, 8.8], [0, 5.1, -2.0]).box([8.6, 0.45, 4.2], [0, 6.72, 4.1], [-0.14, 0, 0]);
    k.color(paint, 0.82).box([8.5, 0.55, 2.8], [0, 4.15, -6.9], [0.28, 0, 0]);
    // Structural vertical stiffening ribs along both dump walls.
    for (let i = -3; i <= 3; i++) {
      const z = -2.0 + i * 1.25;
      for (const s of [-1, 1]) k.color(paint, 0.78).box([0.28, 2.5, 0.34], [s * 4.46, 5.1, z]);
    }
    // Heaped copper ore load.
    k.color(ORE);
    ball(k, [0, 6.35, -1.6], [3.6, 1.35, 3.8], 8);
    k.color(ORE, 0.78);
    ball(k, [-1.4, 6.3, -3.5], [2.1, 0.95, 2.0], 7);
    k.color(COPPER);
    ball(k, [1.5, 6.55, -0.4], [1.7, 0.85, 1.6], 7);
  },
};

/** Second kind of giant haul truck: empty open ribbed rock-bed or water-tanker hauler (9 m wide, 7 m high). */
const haulEmpty: Model = {
  view: 520,
  build(k, variant) {
    const tanker = variant % 2 === 1;
    const paint = tanker ? WHITE : CAT_DARK;
    haulChassis(k, paint);
    if (tanker) {
      // Giant mine dust-suppression water tank on the haul chassis.
      k.color(WHITE).box([7.8, 3.0, 8.6], [0, 5.3, -1.8]);
      k.color(0x287696).box([7.92, 0.7, 8.64], [0, 5.3, -1.8]);
      for (const s of [-1, 1]) k.color(STEEL).bar([s * 3.8, 6.8, -5.8], [s * 3.8, 6.8, 2.2], 0.14, 0.14, 6);
      k.color(STEEL_DARK).bar([-4.0, 2.5, -6.6], [4.0, 2.5, -6.6], 0.16, 0.16, 8);
      for (let i = -2; i <= 2; i++) k.color(STEEL).box([0.22, 0.22, 0.5], [i * 1.5, 2.5, -6.9]);
    } else {
      // Hollow open dump bed with visible steel floor and side walls.
      k.color(STEEL_DARK).box([8.2, 0.45, 9.2], [0, 4.1, -2.0]);
      k.color(paint).box([8.8, 0.45, 3.8], [0, 6.72, 4.0], [-0.12, 0, 0]);
      k.color(paint, 0.92).box([8.8, 2.5, 0.45], [0, 5.35, 2.35]);
      for (const s of [-1, 1]) {
        k.color(paint, 0.95).box([0.45, 2.5, 9.2], [s * 4.2, 5.35, -2.0]);
        for (let i = -3; i <= 3; i++) k.color(paint, 0.74).box([0.26, 2.4, 0.3], [s * 4.48, 5.35, -2.0 + i * 1.25]);
      }
      for (let i = -3; i <= 3; i++) k.color(STEEL).box([7.8, 0.16, 0.25], [0, 4.36, -2.0 + i * 1.2]);
    }
  },
};

/** Giant mining front-end wheel loader (~5.2 m wide, 5.0 m high, 12.5 m long). */
const wheelLoader: Model = {
  view: 420,
  build(k, variant) {
    const paint = variant % 2 === 0 ? CAT : RUST_ORANGE;
    for (const s of [-1, 1]) {
      mineWheel(k, s * 1.95, 2.2, 1.35, 0.95, paint, 10);
      mineWheel(k, s * 1.95, -2.6, 1.35, 0.95, paint, 10);
    }
    // Articulated frame and heavy rear engine hood + counterweight.
    k.color(IRON).box([2.2, 0.9, 6.2], [0, 1.45, -0.3]);
    k.color(paint).box([3.0, 1.9, 4.2], [0, 2.75, -2.8]).color(STEEL_DARK).box([2.8, 1.3, 0.2], [0, 2.75, -4.95]);
    k.color(IRON).box([3.2, 0.85, 0.9], [0, 1.65, -4.9]);
    // Exhaust stack and air cleaner.
    k.color(STEEL_DARK).bar([0.85, 3.6, -2.4], [0.85, 4.95, -2.4], 0.14, 0.12, 7).bar([-0.85, 3.6, -2.7], [-0.85, 4.5, -2.7], 0.22, 0.22, 7);
    // High glazed ROPS cab.
    k.color(paint).box([2.3, 0.55, 2.4], [0, 3.1, 0.2]).color(GLASS).box([2.1, 1.35, 2.2], [0, 4.0, 0.2]);
    k.color(paint).box([2.5, 0.2, 2.6], [0, 4.78, 0.2]);
    for (const x of [-1.05, 1.05]) for (const z of [-0.88, 1.28]) k.color(IRON).box([0.12, 1.45, 0.12], [x, 4.0, z]);
    // Front lift arms, cross tube, hydraulic pistons and massive toothed bucket.
    for (const s of [-1, 1]) {
      k.color(paint, 0.92).bar([s * 1.05, 2.6, 1.4], [s * 1.15, 2.1, 4.8], 0.24, 0.22, 6);
      k.color(STEEL).bar([s * 0.95, 1.6, 1.6], [s * 1.05, 2.35, 3.6], 0.14, 0.12, 6);
    }
    k.color(paint, 0.85).bar([-1.2, 2.45, 3.3], [1.2, 2.45, 3.3], 0.22, 0.22, 6);
    k.color(STEEL_DARK).box([5.1, 1.85, 0.28], [0, 1.55, 4.85], [-0.25, 0, 0]).box([5.1, 0.24, 1.75], [0, 0.72, 5.55], [0.08, 0, 0]);
    for (const s of [-1, 1]) k.color(STEEL_DARK).box([0.24, 1.6, 1.55], [s * 2.45, 1.4, 5.4]);
    for (let i = -3; i <= 3; i++) k.color(STEEL).box([0.2, 0.16, 0.55], [i * 0.72, 0.64, 6.55]);
    k.color(ORE);
    ball(k, [0, 1.5, 5.45], [2.1, 0.75, 0.75], 7);
  },
};

/** Mining rope/hydraulic shovel excavator with turning cab and front shovel boom. */
const shovel: Model = {
  view: 550,
  build(k) {
    crawler(k, -2.55, -4.4, 4.4, 1.55, 1.65, 9);
    crawler(k, 2.55, -4.4, 4.4, 1.55, 1.65, 9);
    k.color(IRON).box([5.2, 0.9, 5.2], [0, 1.25, 0]).color(STEEL_DARK).bar([0, 1.6, 0], [0, 2.25, 0], 2.2, 2.2, 14);
  },
  turns: {
    at: [0, 2.2, 0],
    axis: 'y',
    rate: 0.24,
    build(k) {
      // Machinery house, louvers, counterweight and raised operator cab.
      k.color(CAT).box([5.4, 3.1, 7.6], [0, 1.65, -0.8]).color(CAT_DARK).box([5.5, 1.9, 1.6], [0, 1.2, -4.8]);
      for (let i = -2; i <= 2; i++) k.color(STEEL_DARK).box([5.5, 0.22, 0.9], [0, 2.1, -0.8 + i * 1.1]);
      k.color(WHITE).box([5.52, 0.32, 7.2], [0, 2.85, -0.8]);
      k.color(CAT).box([2.2, 2.2, 2.6], [1.75, 3.85, 1.9]).color(GLASS).box([2.05, 1.35, 2.66], [1.75, 4.05, 1.9]).box([2.26, 1.35, 2.05], [1.75, 4.05, 1.9]);
      // A-frame gantry and heavy boom + dipper stick + shovel bucket.
      for (const s of [-1, 1]) {
        k.color(STEEL).bar([s * 1.5, 3.1, -2.6], [s * 0.9, 7.2, -0.4], 0.2, 0.16, 6);
        k.color(STEEL).bar([s * 1.5, 3.1, 1.6], [s * 0.9, 7.2, -0.4], 0.2, 0.16, 6);
        k.color(CAT_DARK).bar([s * 1.0, 1.8, 2.6], [s * 0.85, 10.6, 8.6], 0.36, 0.3, 6);
        k.color(IRON).bar([s * 0.9, 7.2, -0.4], [s * 0.85, 10.5, 8.5], 0.08, 0.08, 4);
      }
      k.color(CAT_DARK).bar([-0.9, 10.6, 8.6], [0.9, 10.6, 8.6], 0.36, 0.36, 8);
      k.color(CAT).bar([0, 6.2, 5.4], [0, 3.4, 10.2], 0.34, 0.3, 6);
      k.color(STEEL_DARK).box([3.2, 2.4, 2.8], [0, 2.8, 11.4], [-0.25, 0, 0]);
      for (let i = -2; i <= 2; i++) k.color(STEEL).box([0.24, 0.22, 0.7], [i * 0.62, 1.85, 12.8]);
    },
  },
};

/** Giant hydraulic pit digger with a high-arched boom reaching over the track so riders blast under its arm. */
const digger: Model = {
  view: 460,
  build(k, variant) {
    const paint = variant % 2 === 0 ? CAT : RUST_ORANGE;
    crawler(k, -2.05, -3.7, 3.7, 1.25, 1.35, 8);
    crawler(k, 2.05, -3.7, 3.7, 1.25, 1.35, 8);
    k.color(IRON).box([4.2, 0.75, 4.4], [0, 1.05, 0]).color(STEEL_DARK).bar([0, 1.4, 0], [0, 1.9, 0], 1.75, 1.75, 12);
    // Upper house, counterweight, exhausts and cab.
    k.color(paint).box([4.6, 2.3, 6.2], [0, 3.05, -0.7]).color(paint, 0.76).box([4.7, 1.7, 1.3], [0, 2.75, -3.8]);
    k.color(WHITE).box([4.66, 0.25, 5.4], [0, 3.85, -0.6]);
    k.color(paint).box([1.85, 2.1, 2.4], [-1.35, 4.5, 1.35]).color(GLASS).box([1.68, 1.25, 2.46], [-1.35, 4.65, 1.35]).box([1.92, 1.25, 1.8], [-1.35, 4.65, 1.35]);
    for (const x of [-0.6, 0.6]) k.color(STEEL_DARK).bar([x, 4.1, -2.4], [x, 5.5, -2.4], 0.14, 0.12, 6);
    // Giant arched overhead boom + stick + bucket suspended 6 to 11.5 m above the lane at z = 6..17 m.
    k.color(paint, 0.94).bar([0.75, 3.2, 1.4], [0.75, 10.6, 6.4], 0.52, 0.44, 8);
    k.color(paint, 0.88).bar([0.75, 10.6, 6.4], [0.75, 11.4, 10.8], 0.44, 0.36, 8);
    k.color(paint, 0.92).bar([0.75, 11.4, 10.8], [0.75, 8.2, 15.6], 0.34, 0.28, 8);
    // Twin hydraulic boom & stick cylinders.
    for (const dx of [-0.48, 0.48]) k.color(STEEL).bar([0.75 + dx, 2.6, 2.5], [0.75 + dx, 7.6, 5.4], 0.15, 0.12, 6);
    k.color(STEEL).bar([0.75, 11.2, 7.2], [0.75, 12.1, 11.5], 0.14, 0.12, 6);
    // Massive toothed excavator bucket hanging at y = 6.2..8.3 m.
    k.color(STEEL_DARK).box([2.5, 1.85, 2.2], [0.75, 7.2, 16.2], [0.38, 0, 0]);
    for (let i = -2; i <= 2; i++) k.color(STEEL).box([0.2, 0.2, 0.62], [0.75 + i * 0.5, 6.25, 17.2], [0.38, 0, 0]);
  },
};

/** Colossal 25 m Bucket-Wheel Excavator — the Copper Pit landmark, with an 11 m turning bucket wheel. */
const bwe: Model = {
  view: 960,
  build(k) {
    // Four pairs of giant crawlers forming a 16 m wide base.
    for (const [x, z] of [[-5.8, -5.5], [5.8, -5.5], [-5.8, 5.5], [5.8, 5.5]] as const) {
      crawler(k, x, z - 3.6, z + 3.6, 2.4, 2.2, 4);
    }
    // Heavy lower undercarriage beams & circular slewing ring.
    k.color(STEEL_DARK).box([13.2, 1.3, 13.4], [0, 2.45, 0]);
    k.color(STEEL).bar([0, 3.0, 0], [0, 4.4, 0], 5.6, 5.6, 12, true);
    // Main upper machinery deck & control houses.
    k.color(0xd4d8dc).box([9.2, 3.8, 12.6], [0, 6.3, 0]);
    k.color(0x285a82).box([9.35, 1.1, 12.75], [0, 6.4, 0]);
    k.color(GLASS).box([3.2, 1.8, 3.4], [3.6, 9.1, 4.2]);
    k.color(CAT).box([3.5, 0.35, 3.7], [3.6, 10.1, 4.2]);
    // Towering 25.5 m steel A-frame mast.
    for (const s of [-1, 1]) {
      k.color(0x285a82).bar([s * 3.8, 8.0, -3.2], [s * 1.4, 25.4, 1.2], 0.45, 0.34, 5, true);
      k.color(0x285a82).bar([s * 3.8, 8.0, 4.6], [s * 1.4, 25.4, 1.2], 0.45, 0.34, 5, true);
    }
    for (const y of [13, 18.5, 25.2]) {
      const t = (y - 8) / 17.4, w = 3.8 * (1 - t) + 1.4 * t, zf = 4.6 * (1 - t) + 1.2 * t, zb = -3.2 * (1 - t) + 1.2 * t;
      k.color(STEEL).bar([-w, y, zf], [w, y, zf], 0.24, 0.24, 4, true).bar([-w, y, zb], [w, y, zb], 0.24, 0.24, 4, true);
    }
    // Front lattice wheel boom reaching out to z = +26.5, y = 12.0 m.
    const bx0 = 2.4, bx1 = 1.6;
    for (const s of [-1, 1]) {
      k.color(CAT).bar([s * bx0, 7.2, 5.5], [s * bx1, 11.4, 26.2], 0.34, 0.28, 5, true);
      k.color(CAT).bar([s * bx0, 10.4, 5.5], [s * bx1, 13.6, 25.4], 0.3, 0.26, 5, true);
      // Suspension cables from mast peak to boom tip.
      k.color(IRON).bar([s * 1.4, 25.2, 1.2], [s * bx1, 13.6, 25.2], 0.11, 0.11, 4, true);
      k.color(IRON).bar([s * 1.4, 25.2, 1.2], [s * 2.0, 12.1, 16.5], 0.09, 0.09, 4, true);
    }
    for (let i = 0; i < 4; i++) {
      const t0 = i / 4, t1 = (i + 1) / 4;
      const z0 = 5.5 + 20 * t0, z1 = 5.5 + 20 * t1;
      const w0 = bx0 + (bx1 - bx0) * t0, w1 = bx0 + (bx1 - bx0) * t1;
      const yb0 = 7.2 + 4.2 * t0, yb1 = 7.2 + 4.2 * t1, yt0 = 10.4 + 3.2 * t0, yt1 = 10.4 + 3.2 * t1;
      for (const s of [-1, 1]) {
        k.color(CAT_DARK).bar([s * w0, yb0, z0], [s * w1, yt1, z1], 0.14, 0.14, 4, true);
        k.color(CAT_DARK).bar([s * w0, yt0, z0], [s * w0, yb0, z0], 0.16, 0.16, 4, true);
      }
      k.color(STEEL).bar([-w1, yb1, z1], [w1, yb1, z1], 0.16, 0.16, 4, true);
    }
    // Internal conveyor belt along the front boom.
    k.color(IRON).box([1.8, 0.25, 20.5], [0, 9.7, 15.8], [-0.19, 0, 0]);
    // Rear counterweight boom with concrete ballast block.
    for (const s of [-1, 1]) {
      k.color(0x285a82).bar([s * 2.4, 7.6, -5.5], [s * 2.2, 11.4, -21.5], 0.34, 0.3, 5, true);
      k.color(0x285a82).bar([s * 2.4, 10.6, -5.5], [s * 2.2, 13.8, -21.5], 0.28, 0.26, 5, true);
      k.color(IRON).bar([s * 1.4, 25.2, 1.2], [s * 2.2, 13.8, -21.2], 0.12, 0.12, 4, true);
    }
    k.color(0x888682).box([6.4, 4.0, 5.2], [0, 11.2, -21.0]);
    k.color(RED).box([6.5, 0.55, 5.3], [0, 12.6, -21.0]);
    // Side discharge conveyor arm.
    k.color(STEEL).bar([-4.2, 6.2, -2.5], [-16.5, 9.4, -10.5], 0.32, 0.24, 5, true);
    k.color(IRON).box([1.4, 0.3, 14.5], [-10.4, 8.0, -6.5], [-0.22, 0.98, 0]);
  },
  turns: {
    at: [0, 12.0, 26.5],
    axis: 'x',
    rate: 0.45,
    build(k) {
      const r = 5.4, buckets = 12;
      // Central heavy drive hub and shaft.
      k.color(STEEL_DARK).bar([-1.9, 0, 0], [1.9, 0, 0], 1.15, 1.15, 10);
      k.color(CAT).bar([-1.3, 0, 0], [1.3, 0, 0], 1.55, 1.55, 10);
      // Spokes, rim segments, and 12 giant toothed digging buckets.
      for (let i = 0; i < buckets; i++) {
        const a0 = (i / buckets) * Math.PI * 2;
        const a1 = ((i + 1) / buckets) * Math.PI * 2;
        const y0 = Math.sin(a0) * r, z0 = Math.cos(a0) * r;
        const y1 = Math.sin(a1) * r, z1 = Math.cos(a1) * r;
        for (const s of [-0.72, 0.72]) {
          k.color(CAT).bar([s, 0, 0], [s, y0, z0], 0.16, 0.14, 4, true);
          k.color(CAT_DARK).bar([s, y0, z0], [s, y1, z1], 0.24, 0.24, 4, true);
        }
        // Digging bucket at the rim.
        const ym = Math.sin(a0 + 0.14) * (r + 0.55), zm = Math.cos(a0 + 0.14) * (r + 0.55);
        k.color(STEEL_DARK).box([1.75, 1.1, 1.35], [0, ym, zm], [-a0 - 0.14, 0, 0]);
        k.color(RED).box([1.82, 0.22, 0.45], [0, Math.sin(a0 + 0.28) * (r + 0.95), Math.cos(a0 + 0.28) * (r + 0.95)], [-a0 - 0.28, 0, 0]);
      }
    },
  },
};

/** Heavy mining track bulldozer with wide curved blade and rear rock ripper. */
const bulldozer: Model = {
  view: 380,
  build(k, variant) {
    const paint = variant % 2 === 0 ? CAT : RUST_ORANGE;
    crawler(k, -1.6, -2.5, 2.3, 0.92, 1.25, 7);
    crawler(k, 1.6, -2.5, 2.3, 0.92, 1.25, 7);
    // Main chassis, engine hood, nose grille, intake & exhaust stacks.
    k.color(IRON).box([2.6, 0.9, 4.4], [0, 1.25, -0.1]);
    k.color(paint).box([2.1, 1.35, 3.0], [0, 2.2, 0.8]).color(STEEL_DARK).box([1.95, 1.1, 0.18], [0, 2.2, 2.35]);
    k.color(STEEL_DARK).bar([0.45, 2.85, 0.9], [0.45, 3.95, 0.9], 0.11, 0.1, 6).bar([-0.45, 2.85, 1.2], [-0.45, 3.55, 1.2], 0.16, 0.16, 6);
    // Glazed ROPS cab.
    k.color(paint).box([2.2, 0.65, 2.0], [0, 2.25, -1.15]).color(GLASS).box([1.95, 1.2, 1.75], [0, 3.05, -1.15]);
    k.color(paint).box([2.45, 0.2, 2.25], [0, 3.74, -1.15]);
    for (const x of [-1.02, 1.02]) for (const z of [-2.05, -0.25]) k.color(IRON).box([0.12, 1.35, 0.12], [x, 3.05, z]);
    // Push arms, tilt cylinders and massive curved dozer blade.
    for (const s of [-1, 1]) {
      k.color(paint, 0.86).bar([s * 2.1, 0.65, -1.2], [s * 2.1, 0.65, 3.3], 0.16, 0.16, 6);
      k.color(STEEL).bar([s * 1.15, 2.55, 2.1], [s * 1.15, 1.65, 3.35], 0.12, 0.1, 6);
    }
    k.color(paint, 0.92).box([4.8, 1.15, 0.24], [0, 0.65, 3.45], [-0.22, 0, 0]).box([4.8, 0.95, 0.24], [0, 1.6, 3.22], [0.24, 0, 0]);
    for (const s of [-1, 1]) k.color(STEEL_DARK).box([0.2, 1.9, 0.9], [s * 2.35, 1.05, 3.55]);
    k.color(STEEL_DARK).box([4.85, 0.22, 0.22], [0, 0.12, 3.6]);
    // Heavy rear single-shank rock ripper.
    k.color(IRON).box([2.2, 0.65, 0.85], [0, 1.35, -2.9]).color(CAT_DARK).bar([0, 1.5, -3.1], [0, 0.2, -3.65], 0.22, 0.12, 6);
    k.color(STEEL).bar([0, 2.1, -2.5], [0, 1.4, -3.2], 0.12, 0.1, 6);
  },
};

/** Rotary blast-hole drill rig with crawler base, tall 15 m lattice mast and spinning drill stem. */
const drillRig: Model = {
  view: 480,
  build(k) {
    crawler(k, -1.65, -3.1, 3.1, 0.85, 1.15, 7);
    crawler(k, 1.65, -3.1, 3.1, 0.85, 1.15, 7);
    k.color(IRON).box([3.9, 0.55, 6.8], [0, 1.35, 0]);
    // Four hydraulic leveling jacks planted on the ground.
    for (const x of [-1.85, 1.85]) for (const z of [-3.15, 3.15]) {
      k.color(STEEL).bar([x, 0.02, z], [x, 1.5, z], 0.16, 0.16, 6);
      k.color(IRON).box([0.65, 0.16, 0.65], [x, 0.08, z]);
    }
    // Compressor house, dust collector box and glazed drill cab.
    k.color(CAT).box([3.4, 2.2, 4.0], [0, 2.7, -1.2]).color(WHITE).box([3.46, 0.3, 3.8], [0, 3.45, -1.2]);
    k.color(STEEL).box([1.4, 2.1, 1.4], [-1.05, 2.65, 1.65]).color(CAT).box([1.6, 2.3, 1.8], [1.05, 2.75, 1.65]);
    k.color(GLASS).box([1.45, 1.3, 1.86], [1.05, 2.95, 1.65]).box([1.66, 1.3, 1.35], [1.05, 2.95, 1.65]);
    // 15 m tall vertical steel lattice drill mast at z = +2.5 m.
    const mx = 0.72, mz0 = 1.9, mz1 = 3.1;
    for (const x of [-mx, mx]) for (const z of [mz0, mz1]) k.color(CAT_DARK).bar([x, 1.4, z], [x, 15.2, z], 0.1, 0.09, 5);
    for (let i = 0; i < 8; i++) {
      const y0 = 1.8 + i * 1.65, y1 = y0 + 1.65;
      k.color(STEEL).bar([-mx, y0, mz0], [mx, y1, mz0], 0.055, 0.055, 4).bar([mx, y0, mz1], [-mx, y1, mz1], 0.055, 0.055, 4);
      k.color(STEEL).bar([-mx, y0, mz0], [-mx, y1, mz1], 0.055, 0.055, 4).bar([mx, y0, mz1], [mx, y1, mz0], 0.055, 0.055, 4);
      k.color(CAT).bar([-mx, y1, mz0], [mx, y1, mz0], 0.07, 0.07, 4).bar([-mx, y1, mz1], [mx, y1, mz1], 0.07, 0.07, 4);
    }
    k.color(RED).box([1.75, 0.45, 1.5], [0, 15.35, 2.5]);
  },
  turns: {
    at: [0, 7.6, 2.5],
    axis: 'y',
    rate: 4.8,
    build(k) {
      // Spinning rotary head, steel drill pipe, auger flighting and tri-cone bit near the ground.
      k.color(STEEL).bar([0, -7.2, 0], [0, 6.8, 0], 0.16, 0.16, 8);
      k.color(CAT).box([0.85, 1.2, 0.85], [0, 2.4, 0]);
      for (let i = 0; i < 6; i++) {
        const y = -6.4 + i * 1.1;
        k.color(STEEL_DARK).box([0.52, 0.14, 0.24], [0, y, 0], [0, i * 0.9, 0.25]);
      }
      k.color(IRON).add(new ConeGeometry(0.32, 0.75, 8), new Matrix4().makeRotationX(Math.PI).setPosition(0, -7.1, 0));
    },
  },
};

export const MINE_MACHINES: Record<string, Model> = {
  haul_truck: haulTruck,
  haul_empty: haulEmpty,
  wheel_loader: wheelLoader,
  shovel,
  digger,
  bwe,
  bulldozer,
  drill_rig: drillRig,
};
