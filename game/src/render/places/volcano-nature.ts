/** Volcanic geology, burnt flora and structures for Ember Peak. Each stands on the origin and faces +Z. */
import { ConeGeometry, IcosahedronGeometry, Matrix4, SphereGeometry } from 'three';
import { Kit, type P3 } from '../kit.ts';
import type { Model } from '../places.ts';

const BASALT = 0x242226;
const BASALT_LIGHT = 0x38343a;
const DARK = 0x1e2024;
const CHAR = 0x1d1919;
const ASH_WOOD = 0x484240;
const STEEL = 0x484c52;
const WOOD = 0x765c42;
const SINTER = 0xc6beb0;
const SINTER_LIGHT = 0xdad4c6;

const blob = (k: Kit, at: P3, scale: P3, detail = 1) =>
  k.add(new IcosahedronGeometry(1, detail), new Matrix4().makeScale(...scale).setPosition(...at));

/** Three distinct burnt volcanic trunks: tall shattered snag, gnarled leaner, and split stump with fallen log. */
const trunk: Model = {
  view: 300,
  build(k, variant) {
    const v = ((variant % 3) + 3) % 3;
    // Buttress roots grounded deep on slopes.
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + v * 0.6;
      k.color(CHAR).bar([Math.cos(a) * 0.72, -0.5, Math.sin(a) * 0.72], [Math.cos(a) * 0.16, 0.75, Math.sin(a) * 0.16], 0.16, 0.1, 6);
    }
    if (v === 0) {
      // Tall lightning-shattered volcanic snag.
      k.color(CHAR).bar([0, -0.5, 0], [0.12, 2.6, 0.08], 0.42, 0.34, 8)
        .bar([0.12, 2.6, 0.08], [-0.15, 5.4, 0.22], 0.34, 0.22, 8)
        .bar([-0.15, 5.4, 0.22], [-0.08, 7.4, 0.15], 0.22, 0.05, 7);
      k.color(ASH_WOOD).bar([-0.08, 7.1, 0.15], [0.12, 7.8, 0.04], 0.07, 0.015, 5);
      for (const [y, a, len, up] of [[2.8, 0.6, 1.5, 0.7], [4.1, 2.7, 1.7, 0.9], [5.1, 4.6, 1.3, 0.8], [6.0, 1.4, 0.9, 0.55]] as const) {
        const bx = Math.cos(a) * len, bz = Math.sin(a) * len;
        k.color(CHAR).bar([0, y, 0.1], [bx, y + up, bz], 0.13, 0.045, 6);
        k.color(ASH_WOOD).bar([bx * 0.65, y + up * 0.65, bz * 0.65], [bx * 0.95 + 0.25, y + up + 0.35, bz * 0.95], 0.055, 0.02, 5);
      }
      return;
    }
    if (v === 1) {
      // Gnarled wind-blasted deadwood leaning hard off the crater winds.
      k.color(CHAR).bar([0, -0.5, 0], [0.35, 1.9, 0.28], 0.44, 0.34, 8)
        .bar([0.35, 1.9, 0.28], [0.95, 4.1, 0.65], 0.34, 0.23, 8)
        .bar([0.95, 4.1, 0.65], [1.45, 5.9, 0.9], 0.23, 0.07, 7);
      k.color(0x2c2424).bar([0.55, 2.7, 0.42], [-0.75, 4.6, -0.25], 0.22, 0.08, 7);
      k.color(ASH_WOOD).bar([-0.75, 4.6, -0.25], [-1.25, 5.2, -0.55], 0.08, 0.02, 5);
      for (const [p, q, r] of [
        [[0.95, 4.1, 0.65], [2.1, 4.8, 0.1], 0.11],
        [[0.95, 4.1, 0.65], [0.7, 5.2, 1.8], 0.1],
        [[-0.3, 3.8, 0.05], [-0.9, 4.1, 0.9], 0.08],
      ] as const) k.color(CHAR).bar(p, q, r, 0.025, 5);
      return;
    }
    // Split hollow charred stump with a fallen blackened trunk lying beside it.
    k.color(CHAR).bar([0, -0.5, 0], [0.05, 2.3, 0], 0.56, 0.44, 9);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      k.color(i % 2 === 0 ? CHAR : ASH_WOOD)
        .bar([Math.cos(a) * 0.3, 2.0, Math.sin(a) * 0.3], [Math.cos(a) * 0.24, 2.7 + (i % 3) * 0.45, Math.sin(a) * 0.24], 0.14, 0.03, 5);
    }
    k.color(CHAR).bar([0.65, 0.28, 0.2], [3.6, 0.2, 1.4], 0.32, 0.2, 8);
    k.color(ASH_WOOD).bar([3.6, 0.2, 1.4], [4.35, 0.32, 1.72], 0.18, 0.04, 6);
    k.color(CHAR).bar([2.1, 0.28, 0.8], [2.45, 1.05, 0.15], 0.11, 0.03, 5)
      .bar([2.7, 0.25, 1.05], [3.0, 0.85, 1.75], 0.09, 0.025, 5);
  },
};

/** Hexagonal organ-pipe basalt column clusters, 3 stepped variants. */
const basalt: Model = {
  view: 360,
  build(k, variant) {
    const v = ((variant % 3) + 3) % 3;
    const cols: readonly (readonly [number, number, number, number])[] = [
      [0, 0, 6.2 + v * 1.1, 0.68],
      [0.98, 0.32, 4.9 + v * 0.6, 0.62],
      [-0.95, 0.45, 4.4 + ((v + 1) % 3) * 0.7, 0.6],
      [0.42, -0.96, 3.8 + v * 0.5, 0.58],
      [-0.55, -0.88, 3.2 + ((v + 2) % 3) * 0.6, 0.56],
      [1.48, -0.62, 2.5 + v * 0.35, 0.5],
      [-1.42, -0.35, 2.2 + ((v + 1) % 3) * 0.4, 0.48],
      [0.12, 1.12, 3.4 + v * 0.4, 0.54],
      [-0.25, 1.55, 1.65, 0.44],
    ];
    cols.forEach(([x, z, h, r], i) => {
      const shade = i % 3 === 0 ? BASALT : i % 3 === 1 ? BASALT_LIGHT : 0x1c1a1e;
      k.color(shade).bar([x, -0.65, z], [x, h - 0.18, z], r, r * 0.96, 6);
      k.color(shade, 1.18).bar([x, h - 0.18, z], [x, h, z], r * 0.96, r * 0.78, 6);
      // Horizontal cooling joint band.
      if (h > 3.2) k.color(0x161418).bar([x, h * 0.52, z], [x, h * 0.52 + 0.08, z], r + 0.02, r + 0.02, 6, true);
    });
  },
};

/** Aerodynamic lava bomb boulder with crusted lobes and glowing magma fissures. */
const bomb: Model = {
  view: 260,
  glow: true,
  build(k, variant) {
    const tilt = (variant % 3 - 1) * 0.22;
    // Impact rim of scoria rubble.
    k.color(0x282325).bar([0, -0.4, 0], [0, 0.26, 0], 1.55, 1.25, 10);
    // Glowing molten interior peeking through cracks.
    k.color(0xff4a12, 1.85);
    blob(k, [0, 0.68, 0], [0.88, 0.62, 1.22], 1);
    // Outer black basalt crust shells slightly parted over the glowing core.
    const crust = new Kit();
    crust.color(BASALT);
    blob(crust, [0.16, 0.76, 0.18], [0.82, 0.58, 1.08], 1);
    crust.color(BASALT_LIGHT);
    blob(crust, [-0.18, 0.72, -0.18], [0.78, 0.56, 1.05], 1);
    crust.color(0x1d1b1f);
    blob(crust, [0, 0.56, 0.95], [0.46, 0.36, 0.55], 1);
    blob(crust, [0, 0.6, -0.95], [0.48, 0.38, 0.52], 1);
    k.add(crust.build(), new Matrix4().makeRotationZ(tilt));
  },
};

/** Smoking fumarole steam vent: sulfur-crusted basalt mound with glowing throat and swaying steam plume. */
const vent: Model = {
  view: 540,
  glow: true,
  sways: 1.5,
  build(k, variant) {
    const tall = 15.5 + (variant % 3) * 1.8;
    // Basalt and yellow-sulfur vent cone (low Y so sway barely moves the rock).
    k.color(BASALT).bar([0, -0.6, 0], [0, 2.5, 0], 2.55, 1.55, 10);
    k.color(BASALT_LIGHT).bar([0, 2.4, 0], [0, 3.6, 0], 1.58, 1.05, 10);
    k.color(0x787028).bar([0, 3.35, 0], [0, 3.72, 0], 1.15, 0.98, 10);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      k.color(0x2f292b).bar([Math.cos(a) * 1.5, -0.45, Math.sin(a) * 1.5], [Math.cos(a) * 0.85, 2.1, Math.sin(a) * 0.85], 0.95, 0.45, 7);
    }
    // Glowing volcanic throat.
    k.color(0xff5216, 1.85).bar([0, 3.45, 0], [0, 3.85, 0], 0.78, 0.84, 9);
    // Layered rising smoke/steam puffs (kept below glow threshold so they catch sunlight naturally).
    const puffs: readonly (readonly [number, number, number, number])[] = [
      [0, 4.9, 0, 1.05],
      [0.35, 6.6, -0.25, 1.38],
      [-0.3, 8.5, 0.35, 1.72],
      [0.45, 10.7, 0.15, 2.05],
      [-0.4, 13.0, -0.35, 2.35],
      [0.25, tall, 0.2, 2.6],
    ];
    puffs.forEach(([x, y, z, r], i) => {
      const tone = i < 2 ? 0x6c5852 : i < 4 ? 0x625a58 : 0x585252;
      k.color(tone).add(new IcosahedronGeometry(r, 1), new Matrix4().makeScale(1.05, 0.82, 1.05).setPosition(x, y, z));
    });
  },
};

/** Glowing magma ground fissure with jagged basalt lips and bright molten seam. */
const crack: Model = {
  view: 300,
  glow: true,
  build(k, variant) {
    const zig = (z: number) => Math.sin(z * 0.85 + variant) * 0.38;
    const segs = 8;
    const half = 3.6;
    for (let i = 0; i < segs; i++) {
      const z0 = -half + (i / segs) * (2 * half);
      const z1 = -half + ((i + 1) / segs) * (2 * half);
      const x0 = zig(z0), x1 = zig(z1);
      const end = Math.min(i + 0.5, segs - i - 0.5) / 2;
      const w = 0.22 + 0.32 * Math.min(1, end);
      // Hot inner yellow-orange core and outer red-orange magma edge.
      k.color(0xffaa28, 1.9).bar([x0, 0.06, z0], [x1, 0.06, z1], w * 0.45, w * 0.45, 5);
      k.color(0xff4c10, 1.65).bar([x0, 0.0, z0], [x1, 0.0, z1], w * 0.85, w * 0.85, 5);
      // Raised jagged black crust lips on both sides.
      for (const s of [-1, 1]) {
        const h = 0.22 + ((i + (s > 0 ? 1 : 0)) % 3) * 0.08;
        k.color(BASALT).bar([x0 + s * (w + 0.24), -0.35, z0], [x1 + s * (w + 0.22), h, z1], 0.32, 0.24, 5);
      }
    }
  },
};

/** Monolithic tilted volcanic crater rim crags, 3 dramatic variants. */
const rimrock: Model = {
  view: 560,
  glow: true,
  build(k, variant) {
    const v = ((variant % 3) + 3) % 3;
    const h = 9.2 + v * 1.9;
    // Main angular tilted volcanic spire in stepped basalt strata.
    k.color(BASALT).bar([0, -0.8, 0], [0.45, h * 0.48, -0.2], 2.75, 1.85, 8)
      .bar([0.45, h * 0.45, -0.2], [0.95, h, -0.45], 1.85, 0.55, 8);
    // Flanking crag buttresses and fractured basalt slabs.
    k.color(BASALT_LIGHT).bar([-1.35, -0.8, 0.75], [-0.55, h * 0.72, 0.45], 1.9, 0.52, 7)
      .bar([-2.0, -0.7, -0.4], [-1.55, h * 0.42, -0.25], 1.35, 0.48, 6);
    k.color(0x1b191d).bar([1.3, -0.8, -0.85], [1.85, h * 0.58, -1.15], 1.7, 0.44, 7)
      .bar([1.95, -0.7, 0.55], [2.15, h * 0.36, 0.45], 1.25, 0.45, 6);
    k.color(0x2e282a).bar([0.2, -0.7, 1.45], [0.55, h * 0.46, 1.25], 1.45, 0.45, 6)
      .bar([-0.4, -0.7, -1.55], [-0.15, h * 0.38, -1.35], 1.35, 0.48, 6);
    // Warm glowing magma veins at the foot of the spire.
    k.color(0xff4e14, 1.65).bar([-0.65, 0.15, 1.7], [0.55, 2.1, 1.25], 0.15, 0.07, 6);
    k.color(0xff6418, 1.6).bar([1.25, 0.1, 0.55], [1.0, 2.5, -0.35], 0.13, 0.06, 6);
    k.color(0xff5814, 1.6).bar([-1.1, 0.2, -1.2], [-0.35, 1.85, -1.45], 0.12, 0.06, 6);
    // Jagged crown shards.
    k.color(BASALT_LIGHT).add(new ConeGeometry(1.15, 2.8, 6), new Matrix4().makeRotationZ(-0.18).setPosition(0.95, h + 0.6, -0.45));
    k.color(BASALT).add(new ConeGeometry(0.75, 2.0, 6), new Matrix4().makeRotationZ(0.22).setPosition(-0.55, h * 0.72 + 0.45, 0.45));
  },
};

/**
 * Lava tunnel arch rib: origin sits on the left outer pier (+X side of track),
 * arching 21 m across the track to the right pier at x = -21 m with 10 m overhead clearance.
 */
const rib: Model = {
  view: 380,
  glow: true,
  build(k) {
    const span = 21;
    const half = span / 2;
    const crown = 9.6;
    const segs = 12;
    // Grounded outer basalt piers at x = 0 and x = -21.
    for (const px of [0, -span]) {
      k.color(BASALT).box([2.8, 4.6, 2.8], [px, 1.1, 0]);
      k.color(BASALT_LIGHT).bar([px, -1.2, 0], [px, 3.6, 0], 1.65, 1.35, 7);
    }
    // Segmented volcanic rock arch + inner reinforced steel I-beam rib.
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI;
      const a1 = ((i + 1) / segs) * Math.PI;
      const p0: P3 = [-half + Math.cos(a0) * half, 2.4 + Math.sin(a0) * (crown - 2.4), 0];
      const p1: P3 = [-half + Math.cos(a1) * half, 2.4 + Math.sin(a1) * (crown - 2.4), 0];
      const q0: P3 = [-half + Math.cos(a0) * (half - 0.9), 2.4 + Math.sin(a0) * (crown - 3.3), 0];
      const q1: P3 = [-half + Math.cos(a1) * (half - 0.9), 2.4 + Math.sin(a1) * (crown - 3.3), 0];
      k.color(i % 2 === 0 ? BASALT : BASALT_LIGHT).bar(p0, p1, 1.15, 1.15, 6);
      k.color(STEEL).bar(q0, q1, 0.24, 0.24, 5);
      // Connecting rock-steel web struts.
      k.color(0x36383e).bar(p0, q0, 0.14, 0.14, 4);
      // Jagged stalactite/basalt teeth along the outer top ridge.
      if (i > 1 && i < segs - 1) {
        const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2;
        k.color(0x1f1d22).add(new ConeGeometry(0.75, 1.8, 5), new Matrix4().setPosition(mx, my + 1.1, (i % 2 ? 0.35 : -0.35)));
      }
    }
    // Warm industrial tunnel lamps on both upper shoulders.
    for (const a of [0.55, Math.PI - 0.55]) {
      const lx = -half + Math.cos(a) * (half - 1.15);
      const ly = 2.4 + Math.sin(a) * (crown - 3.55);
      k.color(DARK).box([0.45, 0.26, 0.55], [lx, ly, 0]);
      k.color(0xff9a2a, 1.85).box([0.34, 0.16, 0.42], [lx, ly - 0.1, 0]);
    }
  },
};

/** Scenic suspension rope bridge spanning 26 m along Z across a volcanic ravine. */
const bridge: Model = {
  view: 420,
  build(k) {
    const half = 12.5;
    const towerY = 6.2;
    // Two timber-and-steel A-frame towers.
    for (const tz of [-half, half]) {
      for (const sx of [-1.25, 1.25]) {
        k.color(WOOD).bar([sx * 1.15, -1.2, tz], [sx * 0.9, towerY, tz], 0.18, 0.14, 6);
        // Backstay anchor cables into the ground.
        k.color(STEEL).bar([sx * 0.9, towerY - 0.2, tz], [sx * 1.1, -0.5, tz + Math.sign(tz) * 4.2], 0.045, 0.045, 4);
      }
      k.color(WOOD).bar([-1.05, towerY - 0.3, tz], [1.05, towerY - 0.3, tz], 0.14, 0.14, 6)
        .bar([-1.2, 2.3, tz], [1.2, 2.3, tz], 0.15, 0.15, 6);
    }
    // Catenary main cables, handrails, suspenders and weathered wooden planks.
    const deckY = (z: number) => 2.15 + 0.55 * (z / half) * (z / half);
    const cableY = (z: number) => 3.35 + (towerY - 3.35) * (z / half) * (z / half);
    const steps = 16;
    for (let i = 0; i < steps; i++) {
      const z0 = -half + (i / steps) * (2 * half);
      const z1 = -half + ((i + 1) / steps) * (2 * half);
      for (const sx of [-1.05, 1.05]) {
        k.color(0x5a5046).bar([sx, cableY(z0), z0], [sx, cableY(z1), z1], 0.055, 0.055, 5, true);
        k.color(0x6e6252).bar([sx, deckY(z0) + 1.05, z0], [sx, deckY(z1) + 1.05, z1], 0.032, 0.032, 4, true);
        if (i > 0) k.color(0x7c7060).bar([sx, deckY(z0), z0], [sx, cableY(z0), z0], 0.024, 0.024, 4, true);
      }
    }
    for (let i = 0; i < 24; i++) {
      const z = -half + 0.5 + (i / 23) * (2 * half - 1);
      k.color(i % 2 === 0 ? WOOD : 0x624c36).box([2.25, 0.09, 0.72], [0, deckY(z), z]);
    }
  },
};

/** Pale travertine hot-spring geyser with stepped sinter cone and swaying water-steam plume. */
const geyser: Model = {
  view: 360,
  sways: 0.9,
  build(k, variant) {
    const h = 9.5 + (variant % 3) * 1.4;
    // Stepped pale travertine sinter terraces.
    k.color(SINTER).bar([0, -0.5, 0], [0, 0.45, 0], 2.45, 2.25, 12);
    k.color(SINTER_LIGHT).bar([0, 0.42, 0], [0, 0.95, 0], 1.85, 1.62, 12);
    k.color(0xb8b2a2).bar([0, 0.92, 0], [0, 1.48, 0], 1.32, 0.95, 10);
    // Mineral turquoise hot pool rim.
    k.color(0x3ba6ae).bar([0, 1.38, 0], [0, 1.56, 0], 0.76, 0.72, 10);
    // Rising geyser jet and billowing pale steam crown.
    k.color(0xc8e4e6).bar([0, 1.5, 0], [0, h * 0.62, 0], 0.42, 0.75, 9, true);
    k.color(0xdbeaea).bar([0, h * 0.55, 0], [0, h * 0.92, 0], 0.68, 1.25, 9, true);
    const puffs: readonly (readonly [number, number, number, number])[] = [
      [0, h * 0.72, 0, 1.15],
      [0.45, h * 0.88, -0.3, 1.45],
      [-0.4, h * 0.95, 0.35, 1.55],
      [0.15, h * 1.06, 0.1, 1.7],
    ];
    for (const [x, y, z, r] of puffs) {
      k.color(0xdce6e8).add(new SphereGeometry(r, 9, 6), new Matrix4().makeScale(1.05, 0.78, 1.05).setPosition(x, y, z));
    }
  },
};

/** The small one to jump over: its foot stands in lava, 0.3 m under the sheet. */
const smallVolcano: Model = {
  view: 620,
  glow: true,
  build(k) {
    const rings: readonly (readonly [number, number])[] = [[-0.6, 7.6], [1.1, 5.7], [2.8, 3.9], [4.3, 2.6], [5.4, 2]];
    rings.slice(1).forEach(([y, r], i) => {
      const [low, wide] = rings[i]!;
      k.color(i % 2 ? BASALT_LIGHT : BASALT, 1.25).bar([0, low, 0], [0, y, 0], wide, r, 14);
    });
    k.color(0xe84008, 1).bar([0, 5.2, 0], [0, 5.48, 0], 1.55, 1.45, 12);
    // Lava running down its sides.
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.5, at = (r: number, y: number): [number, number, number] => [Math.cos(a) * r, y, Math.sin(a) * r];
      for (let j = 1; j < rings.length; j++) k.color(j % 2 ? 0xf04808 : 0xd83408, 1).bar(at(rings[j - 1]![1] * 0.97, rings[j - 1]![0]), at(rings[j]![1] * 0.97, rings[j]![0]), 0.42, 0.3, 6);
    }
  },
};

export const NATURE_MODELS: Record<string, Model> = {
  smallVolcano,
  trunk, basalt, bomb, vent, crack, rimrock, rib, bridge, geyser,
};
