/** Fun Fair: violet dusk sky, bright warm dirt, fairground rides, lit stalls, haunted house, bumper cars, tents and festoon lights. */
import { ConeGeometry, Matrix4, SphereGeometry, TorusGeometry } from 'three';
import { Kit, type P3 } from '../kit.ts';
import type { Model, Place } from '../places.ts';
import { FUNPARK_RIDES } from './funpark-rides.ts';

const WARM = 0xffe08a;
const GOLD = 0xffc84a;
const CREAM = 0xc8c0b0;
const DARK = 0x2c303a;
const CRIMSON = 0xa82430;
const ROYAL = 0x224a98;
const TEAL = 0x1e888a;
const PINK = 0xd43c78;
const WOOD = 0x745034;

function ball(k: Kit, at: P3, r: P3, w = 8, h = 6): void {
  k.add(new SphereGeometry(1, w, h), new Matrix4().makeScale(...r).setPosition(...at));
}

function bulb(k: Kit, at: P3, r = 0.22, hex = WARM, power = 1.65): void {
  k.color(hex, power);
  ball(k, at, [r, r, r], 6, 4);
}

/** Grand 16-sided striped circus big top tent (2 color variants), with masts, flags, awning and glowing rim lights. */
const BIGTOP: Model = {
  view: 500,
  glow: true,
  build(k, variant) {
    const stripe = variant % 2 ? ROYAL : CRIMSON;
    const r = 10.8;
    // Striped canvas wall panels & scalloped overhang.
    for (let i = 0; i < 16; i++) {
      const a0 = (i / 16) * Math.PI * 2, a1 = ((i + 1) / 16) * Math.PI * 2, am = (a0 + a1) / 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      k.color(i % 2 ? stripe : CREAM)
        .quad([c0 * r, -0.4, s0 * r], [c1 * r, -0.4, s1 * r], [c1 * r, 5.2, s1 * r], [c0 * r, 5.2, s0 * r])
        .quad([c0 * (r + 0.5), 5.1, s0 * (r + 0.5)], [c1 * (r + 0.5), 5.1, s1 * (r + 0.5)], [0, 12.8, 0], [0, 12.8, 0]);
      bulb(k, [Math.cos(am) * (r + 0.65), 5.15, Math.sin(am) * (r + 0.65)], 0.24, WARM, 1.7);
    }
    // Entrance awning facing +Z.
    k.color(0x16121a).box([4.2, 3.8, 0.3], [0, 1.9, r - 0.1]);
    k.color(stripe).box([5.4, 0.35, 3.2], [0, 4.4, r + 1.4], [0.16, 0, 0]);
    for (const x of [-2.4, 2.4]) {
      k.color(GOLD, 1.2).bar([x, -0.3, r + 2.8], [x, 4.2, r + 2.8], 0.12, 0.1, 6);
      bulb(k, [x, 4.6, r + 2.8], 0.24, WARM, 1.75);
    }
    // Center king mast & fluttering golden pennant.
    k.color(GOLD, 1.35).bar([0, 12.2, 0], [0, 15.6, 0], 0.22, 0.08, 6);
    bulb(k, [0, 15.75, 0], 0.36, WARM, 1.8);
    k.color(variant % 2 ? 0xffbe38 : 0xff4c6a, 1.3)
      .quad([0, 14.1, 0], [0, 14.6, 2.4], [0, 15.2, 0], [0, 15.2, 0])
      .quad([0, 14.6, 2.4], [0, 14.1, 0], [0, 15.2, 0], [0, 15.2, 0]);
  },
};

/** Spooky Victorian Haunted House mansion with crooked turret, wrap-around porch, eerie glowing windows and iron crest. */
const HAUNTED: Model = {
  view: 480,
  glow: true,
  build(k) {
    const wall = 0x3a3444, trim = 0x221e28, roof = 0x262634;
    // Stone foundation & main 2-story body.
    k.color(0x4a4652).box([13.6, 1.4, 10.6], [0, 0.2, 0]);
    k.color(wall).box([13.0, 8.2, 10.0], [0, 5.0, 0]);
    // Steep gothic pitched gable roof.
    k.color(roof).box([9.2, 0.35, 11.2], [-3.2, 11.1, 0], [0, 0, 0.72]).box([9.2, 0.35, 11.2], [3.2, 11.1, 0], [0, 0, -0.72]);
    // Front gable triangle & spooky dormer.
    for (const z of [-5.0, 5.0]) {
      const s = Math.sign(z);
      k.color(wall).quad([-6.5 * s, 9.0, z], [6.5 * s, 9.0, z], [0, 14.2, z], [0, 14.2, z]);
    }
    // Crooked octagonal witch-hat turret on the left front corner.
    k.color(0x322c3c).bar([-5.8, 0.2, 3.8], [-6.0, 11.8, 3.9], 2.2, 2.0, 8);
    k.color(roof).add(new ConeGeometry(2.6, 5.6, 8), new Matrix4().makeRotationZ(0.06).premultiply(new Matrix4().makeTranslation(-6.2, 14.5, 3.9)));
    // Leaning brick chimney.
    k.color(0x523434).box([1.3, 4.4, 1.3], [4.2, 13.0, -2.2], [0.06, 0, -0.08]);
    // Wrap-around porch with leaning columns & balustrade.
    k.color(0x443a36).box([13.6, 0.4, 3.2], [0, 0.9, 6.4]);
    k.color(roof).box([14.0, 0.22, 3.6], [0, 4.4, 6.6], [0.16, 0, 0]);
    for (const x of [-6.0, -2.5, 2.5, 6.0]) k.color(trim).bar([x, 1.0, 7.8], [x, 4.2, 7.8], 0.13, 0.11, 5);
    k.color(trim).box([12.2, 0.14, 0.14], [0, 1.9, 7.8]).box([2.2, 3.1, 0.18], [0, 2.6, 5.05]);
    // Eerie glowing amber & spectral green windows!
    const wins: readonly (readonly [number, number, number, number])[] = [
      [-3.5, 2.8, 5.06, 0xffaa38], [3.5, 2.8, 5.06, 0x62ff90],
      [-3.5, 6.8, 5.06, 0x62ff90], [0, 6.8, 5.06, 0xffaa38], [3.5, 6.8, 5.06, 0xffaa38],
      [0, 10.6, 5.06, 0x62ff90], [-5.8, 8.8, 5.95, 0xffaa38],
    ];
    for (const [x, y, z, hex] of wins) {
      k.color(trim).box([1.45, 2.1, 0.12], [x, y, z]).color(hex, 1.65).box([1.1, 1.75, 0.16], [x, y, z + 0.03]);
      k.color(trim).box([1.15, 0.1, 0.2], [x, y, z + 0.05]).box([0.1, 1.8, 0.2], [x, y, z + 0.05]);
    }
    for (const x of [-6.54, 6.54]) for (const z of [-2.4, 1.8])
      k.color(0xffaa38, 1.55).box([0.16, 1.8, 1.15], [x, 6.6, z]);
    // Glowing porch lantern.
    bulb(k, [0, 3.85, 6.8], 0.26, 0x68ff98, 1.8);
  },
};

/** Neon Bumper Car Hall pavilion: checkered floor, open columns, glowing fascia, power grid, and 5 bumper cars. */
const BUMPER: Model = {
  view: 380,
  glow: true,
  build(k) {
    // Platform & perimeter bumper rail.
    k.color(0x3a3e48).box([16.0, 0.7, 12.0], [0, 0.1, 0]);
    for (let ix = 0; ix < 8; ix++) for (let iz = 0; iz < 6; iz++)
      k.color((ix + iz) % 2 ? 0x6a6e7a : 0x383c46).box([1.9, 0.1, 1.9], [-6.65 + ix * 1.9, 0.48, -4.75 + iz * 1.9]);
    // 6 columns & overhead neon marquee roof.
    for (const x of [-7.5, 0, 7.5]) for (const z of [-5.5, 5.5])
      k.color(0x9ca4b4).bar([x, 0.4, z], [x, 4.6, z], 0.18, 0.18, 6);
    k.color(ROYAL).box([16.4, 1.5, 12.4], [0, 5.3, 0]);
    k.color(0x222634).box([15.2, 0.3, 11.2], [0, 6.1, 0]);
    // Glowing neon pink & cyan fascia bars + bulbs.
    for (const z of [-6.26, 6.26]) {
      k.color(0xff5298, 1.65).box([16.2, 0.22, 0.14], [0, 5.75, z]);
      k.color(0x52e4ff, 1.65).box([16.2, 0.22, 0.14], [0, 4.85, z]);
      for (let x = -7.0; x <= 7.0; x += 2.0) bulb(k, [x, 5.3, z + Math.sign(z) * 0.08], 0.22, GOLD, 1.75);
    }
    for (const x of [-8.26, 8.26]) k.color(0xff5298, 1.65).box([0.14, 0.22, 12.2], [x, 5.3, 0]);
    // 5 colorful bumper cars with rubber rings and power poles!
    const cars: readonly (readonly [number, number, number, number])[] = [
      [-4.2, -1.8, 0.4, 0xe8384a], [3.6, 1.6, 2.3, 0x2690e8], [-0.4, 2.2, -1.1, 0xf0be26],
      [4.0, -2.4, -0.5, 0x24b882], [-3.8, 2.4, 1.7, 0xb846dc],
    ];
    for (const [cx, cz, h, hex] of cars) {
      k.color(0x202226).add(new TorusGeometry(0.92, 0.22, 5, 12), new Matrix4().makeRotationX(Math.PI / 2).premultiply(new Matrix4().makeTranslation(cx, 0.72, cz)));
      k.color(hex, 1.25).box([1.2, 0.65, 1.55], [cx, 1.05, cz], [0, h, 0]);
      k.color(0xc8ced8).bar([cx, 1.2, cz], [cx, 4.5, cz], 0.035, 0.035, 4, true);
    }
  },
};

/** 4 distinct fairground Game Stalls: Ring Toss, Milk-Can Toss, Duck Pond, and Balloon Darts. */
const STALL: Model = {
  view: 300,
  glow: true,
  build(k, variant) {
    const kind = variant % 4;
    const themes = [
      [CRIMSON, CREAM, 0xffd268],
      [ROYAL, GOLD, 0x62e2ff],
      [TEAL, CREAM, 0xffe478],
      [0x7c2a9e, PINK, 0xff80c0],
    ] as const;
    const [primary, secondary, neon] = themes[kind]!;
    // Base booth counter, back wall, side walls, and front corner posts.
    k.color(primary).box([5.2, 1.15, 3.2], [0, 0.45, 0]);
    k.color(WOOD).box([5.4, 0.16, 0.8], [0, 1.08, 1.35]);
    k.color(0x2a2434).box([5.1, 2.7, 0.2], [0, 2.35, -1.5]);
    for (const x of [-2.5, 2.5]) {
      k.color(primary).box([0.2, 2.7, 3.0], [x, 2.35, 0]);
      k.color(CREAM).bar([x, 1.1, 1.5], [x, 3.6, 1.5], 0.08, 0.08, 5);
    }
    // Striped pitched fairground awning + glowing marquee sign & bulbs.
    for (let i = 0; i < 6; i++) {
      const x = -2.3 + i * 0.92;
      k.color(i % 2 ? primary : secondary).box([0.9, 0.16, 4.0], [x, 3.85, 0.35], [0.22, 0, 0]);
    }
    k.color(DARK).box([4.8, 0.85, 0.24], [0, 4.35, 1.45]);
    k.color(neon, 1.65).box([4.3, 0.42, 0.28], [0, 4.35, 1.52]);
    for (let x = -2.2; x <= 2.2; x += 0.88) bulb(k, [x, 3.55, 2.15], 0.14, WARM, 1.75);
    // Distinct carnival game props inside each of the 4 kinds!
    if (kind === 0) {
      // Ring Toss: wooden crate & glowing colored bottles + rings.
      k.color(WOOD).box([3.2, 0.6, 1.0], [0, 1.35, -0.3]);
      for (let i = -3; i <= 3; i++) {
        k.color(i % 2 ? 0x44cc88 : 0xffaa30, 1.2).bar([i * 0.42, 1.65, -0.3], [i * 0.42, 2.25, -0.3], 0.08, 0.04, 6);
      }
      for (const x of [-0.9, 0.9]) k.color(0xff5288, 1.3).add(new TorusGeometry(0.18, 0.04, 4, 8), new Matrix4().makeRotationX(Math.PI / 2).premultiply(new Matrix4().makeTranslation(x, 1.22, 1.35)));
    } else if (kind === 1) {
      // Milk-Can Toss: pyramid of shiny silver cans + red balls.
      k.color(WOOD).box([2.6, 0.15, 0.8], [0, 1.7, -0.8]);
      for (let row = 0; row < 3; row++) for (let c = 0; c < 3 - row; c++) {
        const cx = (c - (2 - row) / 2) * 0.42, cy = 1.82 + row * 0.36;
        k.color(0xc8ced8).bar([cx, cy, -0.8], [cx, cy + 0.34, -0.8], 0.14, 0.12, 6);
      }
      for (const x of [-1.2, -0.8, 1.0]) bulb(k, [x, 1.28, 1.35], 0.12, 0xff4040, 1.3);
    } else if (kind === 2) {
      // Duck Pond: bright turquoise water trough with bobbing yellow ducks.
      k.color(0x28c8dc, 1.35).box([4.2, 0.2, 1.8], [0, 1.12, 0.2]);
      for (const [dx, dz] of [[-1.3, 0.3], [-0.4, -0.2], [0.5, 0.4], [1.4, -0.1], [0.0, 0.6]] as const) {
        k.color(0xffd82a, 1.4).box([0.24, 0.22, 0.32], [dx, 1.32, dz]);
        k.color(0xff6820, 1.3).box([0.1, 0.08, 0.14], [dx, 1.44, dz + 0.16]);
      }
    } else {
      // Balloon Darts: wooden target wall covered in bright glowing balloons!
      k.color(0x3a2c24).box([4.4, 2.0, 0.18], [0, 2.4, -1.25]);
      const cols = [0xff4468, 0x48e0ff, 0xffd238, 0x62ee68, 0xd858ff] as const;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
        bulb(k, [-1.75 + c * 0.7, 1.85 + r * 0.55, -1.08], 0.2, cols[(r * 3 + c) % cols.length]!, 1.35);
      }
    }
  },
};

/** Vintage octagonal striped fairground Ticket Booth with glowing bulb rim and dome finial. */
const TICKET: Model = {
  view: 280,
  glow: true,
  build(k) {
    k.color(CRIMSON).bar([0, -0.3, 0], [0, 1.2, 0], 1.45, 1.45, 8);
    k.color(GOLD, 1.25).bar([0, 1.15, 0], [0, 1.3, 0], 1.62, 1.62, 8);
    // Corner mullions + warm glowing booth interior.
    k.color(WARM, 1.45).bar([0, 1.3, 0], [0, 2.65, 0], 1.18, 1.18, 8, true);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      k.color(CREAM).bar([Math.cos(a) * 1.35, 1.25, Math.sin(a) * 1.35], [Math.cos(a) * 1.35, 2.75, Math.sin(a) * 1.35], 0.07, 0.07, 4);
      bulb(k, [Math.cos(a) * 1.56, 2.85, Math.sin(a) * 1.56], 0.12, WARM, 1.75);
    }
    k.color(ROYAL).bar([0, 2.7, 0], [0, 3.1, 0], 1.55, 1.55, 8);
    k.color(CRIMSON).add(new ConeGeometry(1.62, 1.25, 8), new Matrix4().makeTranslation(0, 3.72, 0));
    bulb(k, [0, 4.45, 0], 0.2, GOLD, 1.8);
  },
};

/** Classic red-and-gold wheeled Popcorn Cart with glowing popcorn box and striped canopy. */
const POPCORN: Model = {
  view: 240,
  glow: true,
  build(k) {
    // Cart body & spoked wheels.
    k.color(CRIMSON).box([1.1, 0.95, 1.75], [0, 0.78, 0]);
    k.color(GOLD, 1.3).box([1.16, 0.14, 1.8], [0, 1.22, 0]);
    for (const x of [-0.62, 0.62]) {
      k.color(GOLD, 1.1).add(new TorusGeometry(0.42, 0.05, 4, 12), new Matrix4().makeRotationY(Math.PI / 2).premultiply(new Matrix4().makeTranslation(x, 0.42, -0.35)));
      k.color(DARK).bar([x, 0.42, 0.68], [x, 0.0, 0.68], 0.05, 0.05, 4);
    }
    // Glass display box filled with warm glowing popcorn!
    k.color(0xffea88, 1.6).box([0.92, 0.72, 1.12], [0, 1.66, -0.1]);
    for (const x of [-0.5, 0.5]) for (const z of [-0.72, 0.52])
      k.color(GOLD, 1.2).bar([x, 1.25, z], [x, 2.45, z], 0.04, 0.04, 4);
    // Striped red & cream peaked canopy + push bar.
    for (let i = 0; i < 4; i++) {
      const z = -0.68 + i * 0.45;
      k.color(i % 2 ? CRIMSON : CREAM).box([1.45, 0.16, 0.44], [0, 2.55, z]);
    }
    k.color(DARK).bar([-0.45, 1.1, 0.9], [-0.45, 1.15, 1.22], 0.035, 0.035, 4).bar([0.45, 1.1, 0.9], [0.45, 1.15, 1.22], 0.035, 0.035, 4)
      .bar([-0.45, 1.15, 1.22], [0.45, 1.15, 1.22], 0.04, 0.04, 4);
  },
};

/**
 * Grand Art-Deco "FUN FAIR" Entrance Arch spanning Main Street!
 * Origin is at right tower (0,0,0), far tower at (-24,0,0), leaving 21 m clear across the lane.
 */
const ARCH: Model = {
  view: 520,
  glow: true,
  build(k) {
    const span = 24, mid = -span / 2;
    for (const x of [0, -span]) {
      k.color(0x524c62).box([3.0, 1.4, 3.0], [x, 0.3, 0]);
      k.color(CREAM).box([2.4, 9.6, 2.4], [x, 5.6, 0]);
      k.color(CRIMSON).box([2.65, 1.2, 2.65], [x, 10.6, 0]);
      k.color(GOLD, 1.5).add(new ConeGeometry(1.5, 2.6, 8), new Matrix4().makeTranslation(x, 12.5, 0));
      bulb(k, [x, 13.9, 0], 0.42, WARM, 1.85);
      for (const z of [-1.26, 1.26]) k.color(0xff6298, 1.65).box([0.28, 8.2, 0.12], [x, 5.6, z]);
    }
    // Sweeping overhead marquee beam + glowing starburst crest!
    k.color(ROYAL).box([span + 1.0, 2.4, 1.4], [mid, 10.2, 0]);
    k.color(GOLD, 1.55).box([span - 2.0, 0.3, 1.55], [mid, 11.45, 0]).box([span - 2.0, 0.3, 1.55], [mid, 8.95, 0]);
    for (let i = 1; i < 12; i++) {
      const x = -i * 2;
      for (const z of [-0.82, 0.82]) bulb(k, [x, 10.2, z], 0.24, i % 2 ? WARM : 0x62e8ff, 1.8);
    }
    // Central starburst medallion crest above the sign.
    k.color(CRIMSON).bar([mid, 12.6, -0.5], [mid, 12.6, 0.5], 2.2, 2.2, 12);
    bulb(k, [mid, 12.6, 0], 1.15, GOLD, 1.8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      k.color(GOLD, 1.6).bar([mid, 12.6, 0], [mid + Math.cos(a) * 3.4, 12.6 + Math.sin(a) * 3.4, 0], 0.16, 0.04, 4);
    }
  },
};

/**
 * Overhead string of warm festoon lights and carnival pennants on twin poles spanning 21 m!
 * Origin at right pole (0,0,0), far pole at (-21,0,0), leaving the lane wide open underneath.
 */
const STRINGLIGHTS: Model = {
  view: 340,
  glow: true,
  build(k) {
    const span = 21, poleH = 7.6;
    for (const x of [0, -span]) {
      k.color(DARK).bar([x, -0.4, 0], [x, poleH, 0], 0.16, 0.1, 6);
      bulb(k, [x, poleH + 0.25, 0], 0.26, WARM, 1.8);
    }
    const segs = 10;
    const penCols = [0xff4a72, 0xffd242, 0x48dcff, 0x68ee78] as const;
    const sag = (t: number) => poleH - 0.15 - 1.35 * 4 * t * (1 - t);
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs, tm = (t0 + t1) / 2;
      const x0 = -t0 * span, x1 = -t1 * span, xm = -tm * span;
      const y0 = sag(t0), y1 = sag(t1), ym = sag(tm);
      k.color(DARK).bar([x0, y0, 0], [x1, y1, 0], 0.035, 0.035, 4, true);
      bulb(k, [xm, ym - 0.18, 0], 0.22, i % 2 ? WARM : 0xffb868, 1.85);
      // Hanging triangular carnival pennant.
      k.color(penCols[i % penCols.length]!, 1.3)
        .quad([xm - 0.45, ym - 0.06, 0.03], [xm + 0.45, ym - 0.06, 0.03], [xm, ym - 0.85, 0.03], [xm, ym - 0.85, 0.03])
        .quad([xm + 0.45, ym - 0.06, -0.03], [xm - 0.45, ym - 0.06, -0.03], [xm, ym - 0.85, -0.03], [xm, ym - 0.85, -0.03]);
    }
  },
};

/** Swaying bouquet of 7 vibrant glossy fairground balloons tied to a striped carnival plinth. */
const BALLOONS: Model = {
  view: 260,
  glow: true,
  sways: 0.36,
  build(k) {
    k.color(CRIMSON).bar([0, -0.3, 0], [0, 0.55, 0], 0.42, 0.36, 8);
    k.color(GOLD, 1.3).bar([0, 0.5, 0], [0, 0.62, 0], 0.4, 0.4, 8);
    const bunch: readonly (readonly [number, number, number, number])[] = [
      [0, 4.7, 0, 0xff4268], [0.68, 4.1, 0.42, 0xffd238], [-0.65, 4.25, 0.35, 0x46dcff],
      [0.45, 3.65, -0.62, 0x62ec70], [-0.52, 3.8, -0.52, 0xe054ff], [0.82, 3.3, -0.1, 0xff7c30], [-0.82, 3.45, -0.15, 0x4890ff],
    ];
    for (const [bx, by, bz, hex] of bunch) {
      k.color(CREAM).bar([0, 0.55, 0], [bx, by - 0.55, bz], 0.02, 0.02, 3, true);
      k.color(hex, 1.35);
      ball(k, [bx, by, bz], [0.46, 0.56, 0.46], 8, 6);
    }
  },
};

/** Ornate fairground slatted wood & iron park bench paired beside a striped domed carnival trash can. */
const BENCHCAN: Model = {
  view: 220,
  build(k) {
    // Bench centered around x = -0.45.
    for (const x of [-1.25, 0.35]) {
      k.color(DARK).box([0.1, 0.52, 0.65], [x, 0.24, 0]).box([0.1, 0.62, 0.1], [x, 0.72, -0.26]);
    }
    for (const z of [-0.16, 0.02, 0.2]) k.color(WOOD).box([1.95, 0.07, 0.14], [-0.45, 0.48, z]);
    for (const y of [0.7, 0.92]) k.color(WOOD).box([1.95, 0.14, 0.07], [-0.45, y, -0.26], [-0.14, 0, 0]);
    // Striped carnival trash can at x = +1.15.
    k.color(CRIMSON).bar([1.15, -0.2, 0], [1.15, 0.78, 0], 0.34, 0.36, 10);
    k.color(CREAM).bar([1.15, 0.28, 0], [1.15, 0.52, 0], 0.365, 0.365, 10, true);
    k.color(ROYAL);
    ball(k, [1.15, 0.82, 0], [0.36, 0.32, 0.36], 10, 6);
    k.color(DARK).box([0.36, 0.18, 0.12], [1.15, 0.88, 0.32]);
  },
};

/** Warm vintage twin-globe dusk streetlamp with swaying carnival pennant, lighting the whole track. */
const LAMP: Model = {
  view: 300,
  glow: true,
  sways: 0.08,
  build(k) {
    k.color(DARK).bar([0, -0.4, 0], [0, 0.9, 0], 0.26, 0.15, 8);
    k.color(0x3a3e4c).bar([0, 0.85, 0], [0, 5.7, 0], 0.13, 0.08, 8);
    // Curved twin-arm crossbar, scroll braces, finial & warm glowing globe lanterns.
    k.color(0x3a3e4c).box([1.35, 0.1, 0.1], [0, 5.5, 0]);
    k.color(GOLD, 1.35).bar([0, 5.65, 0], [0, 6.25, 0], 0.12, 0.03, 6);
    for (const x of [-0.62, 0.62]) {
      k.color(0x3a3e4c).bar([0, 5.1, 0], [x, 5.5, 0], 0.04, 0.04, 4);
      k.color(GOLD, 1.3).bar([x, 5.5, 0], [x, 5.75, 0], 0.14, 0.09, 6);
      k.color(WARM, 1.85);
      ball(k, [x, 6.02, 0], [0.32, 0.32, 0.32], 8, 6);
    }
    // Bright triangular fairground banner pennant.
    k.color(0xff528c, 1.45)
      .quad([0.04, 4.1, 0], [0.04, 4.5, -1.15], [0.04, 4.95, 0], [0.04, 4.95, 0])
      .quad([-0.04, 4.5, -1.15], [-0.04, 4.1, 0], [-0.04, 4.95, 0], [-0.04, 4.95, 0]);
  },
};

export const FUNPARK: Place = {
  look: {
    sunHeading: 248, sunHeight: 16, sun: 0xffbe82, sunPower: 3.7, skyLight: 0x9484d0, bounce: 0x846250, skyPower: 1.5,
    exposure: 1.1, zenith: 0x241c54, horizon: 0x9c6c9c, glow: 0xffa86a, clouds: 0.42, cloud: 0xd89eb6, wisps: 0.5, haze: 0.0019,
    hills: [0x3c3054, 0x5c4674, 0x80608c], hillHeight: 0.06, hillKind: 3,
    // Light, warm, high-contrast dirt so the track reads effortlessly under dusk skies!
    soil: {
      hardpack: [0xa6947c, 0xd8c6aa],
      loam: [0x88684e, 0xbc9876],
      sand: [0xc8ab76, 0xf0d6a4],
      mud: [0x463830, 0x6c564a],
      grass: [0x344e2e, 0x587846],
      concrete: [0x9a9498, 0xc8c2c6],
    },
    grass: [0x344e28, 0x708c50], grassAmount: 0.65, leaves: [0x2c4a32, 0x3c603e, 0x507248],
    shafts: 0, indoors: false, snow: false, sea: false,
  },
  models: {
    ...FUNPARK_RIDES,
    bigtop: BIGTOP,
    haunted: HAUNTED,
    bumper: BUMPER,
    stall: STALL,
    ticket: TICKET,
    popcorn: POPCORN,
    arch: ARCH,
    stringlights: STRINGLIGHTS,
    balloons: BALLOONS,
    benchcan: BENCHCAN,
    lamp: LAMP,
  },
};
