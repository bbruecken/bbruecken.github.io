/** Layered red sandstone formations, desert flora and circling hawk for Razorback. */
import { ConeGeometry, CylinderGeometry, Matrix4, SphereGeometry, Vector3 } from 'three';
import { Kit, type P3 } from '../kit.ts';
import type { Model } from '../places.ts';
import { seeded } from '../rand.ts';

/** Horizontal red sandstone strata palette: deep rust, ochre, terracotta, pale buff, dark ironstone. */
const STRATA: readonly number[] = [
  0x96492d, 0xa75735, 0xb56a44, 0x9c4f31, 0xad6140, 0x87402a, 0xbf7a52, 0xa25534,
];
const CAPROCK = 0x7c3622;
const TALUS = 0xa9623c;
const BARK_CW = 0x6b5a46;
const BARK_JN = 0x5c4738;
const LEAF_CW = 0x7ea042;
const LEAF_CW_GOLD = 0xb8a63c;
const LEAF_JN = 0x48623a;
const AGAVE_BASE = 0x4e7458;
const AGAVE_TIP = 0x6f9474;
const HAWK_BODY = 0x4e3524;
const HAWK_TAIL = 0xa64428;

/** Adds one horizontal sandstone rock slab with slight wobble, coloured by its band index. */
function stratum(
  k: Kit, x: number, y0: number, y1: number, rx: number, rz: number,
  sides: number, band: number, angle = 0, topScale = 0.96,
): void {
  const h = y1 - y0;
  const g = new CylinderGeometry(topScale, 1, h, sides, 1);
  const m = new Matrix4().makeRotationY(angle).multiply(new Matrix4().makeScale(rx, 1, rz)).setPosition(x, y0 + h / 2, 0);
  k.color(STRATA[band % STRATA.length]!).add(g, m);
}

/** Adds one horizontal sandstone box stratum at `(x, y0..y1, z)`. */
function boxBand(k: Kit, size: P3, at: P3, band: number, turn: P3 = [0, 0, 0]): void {
  k.color(STRATA[band % STRATA.length]!).box(size, at, turn);
}

/** Tall layered red sandstone butte with sloping talus skirt and flat horizontal banded cliff walls. */
const butte: Model = {
  view: 950,
  build(k, variant) {
    const pick = seeded(101 + variant * 29);
    const wide = variant % 2 === 0 ? 11.5 : 9.8;
    const deep = variant % 2 === 0 ? 8.6 : 10.4;
    const layers = 9;
    // Broad sloping scree apron resting solidly into the slope.
    k.color(TALUS).add(
      new CylinderGeometry(wide * 0.72, wide * 1.18, 6.2, 11),
      new Matrix4().makeScale(1, 1, deep / wide).setPosition(0, 2.3, 0),
    );
    // Horizontal banded cliff tiers stepping inward gently toward the mesa cap.
    let y = 4.6;
    for (let i = 0; i < layers; i++) {
      const t = i / (layers - 1);
      const h = 1.6 + 1.1 * pick();
      const shrink = 0.74 - 0.16 * t + (i % 3 === 1 ? -0.05 : 0.03);
      const rx = wide * shrink;
      const rz = deep * shrink;
      const ox = (pick() - 0.5) * 1.2;
      stratum(k, ox, y, y + h, rx, rz, 10, i + variant * 2, pick() * 0.4, 0.97);
      y += h;
    }
    // Thick overhanging dark caprock plateau and side buttress shoulder.
    stratum(k, 0, y - 0.1, y + 1.8, wide * 0.62, deep * 0.62, 10, 5, 0.15, 0.94);
    for (const s of [-1, 1]) {
      const bx = s * wide * 0.58;
      let by = 2.0;
      for (let j = 0; j < 5; j++) {
        const bh = 1.9 + 0.6 * pick();
        const r = wide * (0.34 - 0.04 * j);
        k.color(STRATA[(j + 3) % STRATA.length]!).add(
          new CylinderGeometry(r * 0.88, r, bh, 8),
          new Matrix4().setPosition(bx, by + bh / 2, s * 1.4),
        );
        by += bh;
      }
    }
    // Rim boulders on the talus foot.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + pick() * 0.4;
      const rx = wide * (0.95 + 0.15 * pick()), rz = deep * (0.95 + 0.15 * pick());
      k.color(STRATA[(i + 1) % STRATA.length]!).add(
        new SphereGeometry(1.1 + 0.7 * pick(), 6, 4),
        new Matrix4().makeScale(1.2, 0.7, 1.0).setPosition(Math.cos(a) * rx, 0.3, Math.sin(a) * rz),
      );
    }
  },
};

/** Tall slender red sandstone spire / monolith needle recognizable from 300 m away. */
const spire: Model = {
  view: 950,
  build(k, variant) {
    const pick = seeded(211 + variant * 31);
    const total = variant % 2 === 0 ? 27 : 23;
    const baseR = variant % 2 === 0 ? 4.8 : 4.2;
    // Flared apron buried slightly for steep desert faces.
    k.color(TALUS).add(new CylinderGeometry(baseR * 0.68, baseR * 1.25, 4.4, 9), new Matrix4().setPosition(0, 1.4, 0));
    const bands = 11;
    let y = 3.2;
    for (let i = 0; i < bands; i++) {
      const t = i / (bands - 1);
      const h = (total - 3.2) / bands;
      const r0 = baseR * (0.68 * (1 - t) + 0.16);
      const r1 = baseR * (0.68 * (1 - (i + 1) / bands) + 0.14);
      const jx = Math.sin(i * 1.4 + variant) * 0.38;
      const jz = Math.cos(i * 1.1 + variant) * 0.32;
      k.color(STRATA[(i + variant) % STRATA.length]!).add(
        new CylinderGeometry(r1, r0, h + 0.1, 8),
        new Matrix4().makeScale(1.12, 1, 0.86).setPosition(jx, y + h / 2, jz),
      );
      y += h;
    }
    // Companion secondary pinnacle beside the main needle.
    let sy = 1.0;
    for (let i = 0; i < 6; i++) {
      const h = 2.1;
      const r = (2.1 - i * 0.26) * (0.9 + 0.2 * pick());
      k.color(STRATA[(i + 4) % STRATA.length]!).add(
        new CylinderGeometry(r * 0.84, r, h + 0.1, 7),
        new Matrix4().setPosition(baseR * 0.65, sy + h / 2, 0.9),
      );
      sy += h;
    }
    k.color(CAPROCK).add(new ConeGeometry(baseR * 0.22, 2.6, 7), new Matrix4().setPosition(0, y + 1.1, 0));
  },
};

/**
 * Monumental natural red sandstone arch: origin sits at the left abutment (x = 0),
 * far abutment stands at x = -34 m, leaving a clear 26 m wide x 15 m high span overhead.
 */
const stoneArch: Model = {
  view: 1100,
  build(k) {
    const span = 34;
    // Left (x = 0) and right (x = -span) layered sandstone abutments.
    for (const ax of [0, -span]) {
      k.color(TALUS).add(new CylinderGeometry(4.2, 6.2, 4.0, 9), new Matrix4().setPosition(ax, 1.0, 0));
      for (let i = 0; i < 7; i++) {
        const y = 2.6 + i * 2.0;
        const r = 4.4 - i * 0.2 + (i % 2 ? 0.25 : -0.15);
        k.color(STRATA[i % STRATA.length]!).add(
          new CylinderGeometry(r * 0.95, r, 2.1, 9),
          new Matrix4().makeScale(1.05, 1, 0.82).setPosition(ax, y + 1.0, 0),
        );
      }
    }
    // Sweeping segmented natural rock arch rib connecting x = 0 to x = -34 m, cresting at y = 21 m.
    const segs = 13;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs, tm = (t0 + t1) / 2;
      const x0 = -span * t0, x1 = -span * t1, xm = -span * tm;
      const y0 = 14.2 + 6.4 * Math.sin(t0 * Math.PI);
      const y1 = 14.2 + 6.4 * Math.sin(t1 * Math.PI);
      const ym = (y0 + y1) / 2;
      const len = Math.hypot(x1 - x0, y1 - y0) + 0.55;
      const pitch = Math.atan2(y1 - y0, x0 - x1);
      const thick = 2.4 + 1.5 * Math.pow(Math.cos((tm - 0.5) * Math.PI), 2);
      const depth = 3.6 + 1.2 * Math.abs(tm - 0.5);
      // Lower, mid and upper horizontal colour strata across each arch voussoir.
      boxBand(k, [len, thick * 0.42, depth * 0.96], [xm, ym - thick * 0.28, 0], i % 4, [0, 0, pitch]);
      boxBand(k, [len * 1.02, thick * 0.36, depth], [xm, ym + thick * 0.1, 0], (i + 2) % 6, [0, 0, pitch]);
      boxBand(k, [len * 0.98, thick * 0.32, depth * 0.88], [xm, ym + thick * 0.42, 0], (i + 5) % 8, [0, 0, pitch]);
    }
  },
};

/** Sculpted desert hoodoo: flared base, narrow eroded neck, wide overhanging banded caprock. */
const hoodoo: Model = {
  view: 520,
  build(k, variant) {
    const pick = seeded(307 + variant * 19);
    const scale = variant % 2 === 0 ? 1.0 : 0.84;
    const rings: readonly (readonly [y0: number, y1: number, r0: number, r1: number])[] = [
      [-0.8, 1.4, 2.3, 1.5],
      [1.4, 3.0, 1.5, 1.1],
      [3.0, 4.6, 1.1, 0.72],
      [4.6, 6.0, 0.72, 0.62],
      [6.0, 7.1, 0.65, 1.45],
      [7.1, 8.2, 1.55, 2.05],
      [8.2, 9.1, 2.05, 1.75],
      [9.1, 9.8, 1.65, 0.95],
    ];
    rings.forEach(([y0, y1, r0, r1], i) => {
      const ox = (pick() - 0.5) * 0.18;
      k.color(STRATA[(i + variant * 3) % STRATA.length]!).add(
        new CylinderGeometry(r1 * scale, r0 * scale, (y1 - y0) * scale + 0.04, 10),
        new Matrix4().makeScale(1.08, 1, 0.92).setPosition(ox, ((y0 + y1) / 2) * scale, 0),
      );
    });
    // Eroded toe pebbles around the plinth.
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + variant;
      k.color(STRATA[i % STRATA.length]!).add(
        new SphereGeometry(0.45 * scale, 6, 4),
        new Matrix4().makeScale(1.3, 0.65, 1.1).setPosition(Math.cos(a) * 1.9 * scale, 0.15, Math.sin(a) * 1.7 * scale),
      );
    }
  },
};

/** Giant layered sandstone boulder balanced precariously atop a tapered desert pedestal. */
const balancedRock: Model = {
  view: 640,
  build(k) {
    // Tapered banded rock pedestal.
    const ped: readonly (readonly [number, number, number, number])[] = [
      [-0.8, 1.5, 3.2, 2.3],
      [1.5, 3.4, 2.3, 1.55],
      [3.4, 5.2, 1.55, 1.05],
      [5.2, 6.4, 1.05, 0.92],
    ];
    ped.forEach(([y0, y1, r0, r1], i) => {
      k.color(STRATA[(i + 1) % STRATA.length]!).add(
        new CylinderGeometry(r1, r0, y1 - y0 + 0.05, 10),
        new Matrix4().setPosition(0, (y0 + y1) / 2, 0),
      );
    });
    // Massive perched stratified boulder leaning slightly off-center.
    const bands: readonly (readonly [number, number, number, number])[] = [
      [6.2, 7.3, 1.2, 2.7],
      [7.3, 8.6, 2.7, 3.6],
      [8.6, 10.1, 3.6, 3.8],
      [10.1, 11.4, 3.8, 3.1],
      [11.4, 12.5, 3.1, 1.9],
      [12.5, 13.3, 1.9, 0.8],
    ];
    bands.forEach(([y0, y1, r0, r1], i) => {
      k.color(STRATA[(i + 4) % STRATA.length]!).add(
        new CylinderGeometry(r1, r0, y1 - y0 + 0.06, 11),
        new Matrix4().makeScale(1.18, 1, 0.88).setPosition(0.35, (y0 + y1) / 2, 0.1),
      );
    });
  },
};

/** Layered red sandstone cliff wall section (12 m long along Z, 3.6 m thick, 8 m high) for flanking the steep chute. */
const chuteWall: Model = {
  view: 420,
  build(k, variant) {
    const pick = seeded(409 + variant * 23);
    // Buried base plinth so steep 30-degree chute slopes never show a gap underneath.
    boxBand(k, [4.2, 3.2, 12.8], [0, 0.2, 0], 5);
    // Horizontal layered sandstone courses with staggered ledges and fractured faces.
    const courses: readonly (readonly [y: number, h: number, w: number, zOff: number])[] = [
      [2.3, 1.35, 3.7, 0],
      [3.55, 1.2, 3.4, 0.25],
      [4.7, 1.25, 3.55, -0.2],
      [5.85, 1.15, 3.15, 0.15],
      [6.9, 1.1, 2.85, -0.15],
      [7.8, 0.85, 2.3, 0.1],
    ];
    courses.forEach(([y, h, w, zo], i) => {
      const tilt = (pick() - 0.5) * 0.04;
      boxBand(k, [w, h, 12.2 - i * 0.25], [(pick() - 0.5) * 0.2, y, zo], i + variant, [0, tilt, 0]);
      // Worn, rounded buttresses of the same layer, so that the bands run on along the face.
      for (const [n, z] of [-5, -3, -0.9, 1.2, 3.2, 5.1].entries()) {
        const out = 0.5 + 0.22 * Math.sin(n * 2.3 + variant) + 0.12 * pick(), long = 1.35 + 0.4 * pick();
        k.color(STRATA[(i + variant) % STRATA.length]!, 0.93 + 0.12 * pick()).add(
          new CylinderGeometry(0.95, 1.03, h * 1.02, 8),
          new Matrix4().makeScale(w / 2 + out, 1, long).setPosition(0, y, z + zo),
        );
      }
    });
  },
};

/** Desert cottonwood tree for the dry wash: gnarled pale-grey trunk, spreading boughs and sunlit yellow-green canopy. */
const cottonwood: Model = {
  view: 380,
  sways: 0.34,
  build(k, variant) {
    const pick = seeded(521 + variant * 41);
    const h = variant % 2 === 0 ? 11.5 : 9.8;
    // Root flare and main gnarled trunk.
    k.color(BARK_CW).bar([0, -0.6, 0], [0.15, 2.4, -0.1], 0.58, 0.42, 8);
    k.color(BARK_CW, 0.94).bar([0.15, 2.3, -0.1], [-0.1, 4.8, 0.18], 0.42, 0.3, 7);
    const limbs: readonly P3[] = [
      [-2.8, h * 0.76, 1.8], [2.6, h * 0.78, 1.5], [0.4, h * 0.86, -2.6],
      [-2.2, h * 0.72, -2.0], [2.4, h * 0.7, -1.9], [0.1, h * 0.92, 0.4],
    ];
    for (const [lx, ly, lz] of limbs) {
      k.color(BARK_CW, 0.88).bar([-0.05, 4.3, 0.1], [lx * 0.65, ly * 0.84, lz * 0.65], 0.24, 0.13, 6);
      k.color(BARK_CW, 0.82).bar([lx * 0.65, ly * 0.84, lz * 0.65], [lx, ly, lz], 0.13, 0.06, 5);
      // Clustered sunlit cottonwood leaf puffs on each spreading bough.
      for (let j = 0; j < 3; j++) {
        const px = lx + (pick() - 0.5) * 2.1;
        const py = ly + (pick() - 0.3) * 1.4;
        const pz = lz + (pick() - 0.5) * 2.1;
        const r = 1.45 + 0.65 * pick();
        const col = j === 0 && pick() > 0.45 ? LEAF_CW_GOLD : LEAF_CW;
        k.color(col, 0.86 + 0.24 * pick()).add(
          new SphereGeometry(r, 7, 5),
          new Matrix4().makeScale(1.22, 0.78, 1.15).setPosition(px, py, pz),
        );
      }
    }
  },
};

/** Twisted red-rock desert juniper with shredded bark trunk and tufted sage-green foliage pads. */
const juniper: Model = {
  view: 280,
  sways: 0.12,
  build(k, variant) {
    const pick = seeded(613 + variant * 17);
    // Multi-stemmed gnarled trunk.
    const stems: readonly (readonly [P3, P3, number])[] = [
      [[0, -0.4, 0], [0.55, 1.6, 0.35], 0.22],
      [[0, -0.4, 0], [-0.5, 1.4, -0.3], 0.19],
      [[0.55, 1.5, 0.35], [1.25, 2.7, 0.7], 0.13],
      [[-0.5, 1.35, -0.3], [-1.1, 2.5, -0.65], 0.12],
      [[0.15, 1.1, 0.05], [0.1, 2.9, -0.25], 0.14],
    ];
    for (const [a, b, r] of stems) k.color(BARK_JN).bar(a, b, r, r * 0.55, 6);
    const pads: readonly (readonly [P3, number])[] = [
      [[1.3, 2.75, 0.75], 0.95],
      [[-1.15, 2.55, -0.65], 0.9],
      [[0.1, 3.1, -0.2], 1.15],
      [[0.7, 2.1, -0.8], 0.82],
      [[-0.75, 2.0, 0.75], 0.85],
      [[0.2, 3.55, 0.25], 0.78],
      [[-0.4, 3.1, 0.6], 0.76],
    ];
    for (const [[x, y, z], r] of pads) {
      k.color(LEAF_JN, 0.85 + 0.25 * pick()).add(
        new SphereGeometry(r, 7, 5),
        new Matrix4().makeScale(1.25, 0.62, 1.18).setPosition(x, y, z),
      );
    }
  },
};

/** Spiky desert agave rosette with radiating curved leaves and a tall central flower stalk. */
/** The top of a worn rock that sits in the lane, to be seen, not felt: what the wheels feel is the ground itself. */
const gardenStone: Model = {
  view: 160,
  build(k, variant) {
    const pick = seeded(633 + variant * 17), R = 1.5 + 0.35 * variant, up = 0.07;
    const g = new SphereGeometry(R, 14, 5, 0, Math.PI * 2, 0, Math.acos(1 - (up * 3.4) / R));
    k.color([0xa87350, 0x966042, 0xb58260][variant % 3]!, 0.95 + 0.1 * pick()).add(g, new Matrix4().makeRotationY(pick() * 3).scale(new Vector3(1.15, 1, 0.8)).setPosition(0, up - R, 0));
  },
};

const agave: Model = {
  view: 220,
  sways: 0.08,
  build(k, variant) {
    // Low base mound anchoring cleanly into sloping dirt.
    k.color(TALUS).add(new CylinderGeometry(0.45, 0.62, 0.35, 8), new Matrix4().setPosition(0, -0.02, 0));
    const rings = [
      { n: 10, pitch: 0.95, len: 1.15, r: 0.16, y: 0.18, col: AGAVE_BASE },
      { n: 8, pitch: 0.58, len: 1.05, r: 0.14, y: 0.26, col: AGAVE_TIP },
      { n: 6, pitch: 0.28, len: 0.88, r: 0.11, y: 0.32, col: AGAVE_TIP },
    ] as const;
    for (const ring of rings) {
      for (let i = 0; i < ring.n; i++) {
        const a = (i / ring.n) * Math.PI * 2 + ring.pitch + variant * 0.4;
        const g = new ConeGeometry(ring.r, ring.len, 5);
        const m = new Matrix4()
          .makeRotationY(a)
          .multiply(new Matrix4().makeRotationX(ring.pitch))
          .multiply(new Matrix4().makeTranslation(0, ring.len * 0.5, 0));
        m.elements[13]! += ring.y;
        k.color(ring.col, i % 2 ? 0.92 : 1.04).add(g, m);
      }
    }
    // Tall desert century-plant bloom stalk on variant 0 (or shorter bud on variant 1).
    const stalkH = variant % 2 === 0 ? 3.2 : 2.2;
    k.color(0x8a7d48).bar([0, 0.2, 0], [0, stalkH, 0], 0.06, 0.03, 6);
    for (let i = 0; i < 4; i++) {
      const y = stalkH * (0.64 + i * 0.1), a = i * 1.6;
      const sx = Math.cos(a) * 0.36, sz = Math.sin(a) * 0.36;
      k.color(0x8a7d48).bar([0, y, 0], [sx, y + 0.12, sz], 0.025, 0.015, 4);
      k.color(0xc8b246).add(new SphereGeometry(0.14, 5, 4), new Matrix4().makeScale(1.2, 0.6, 1.2).setPosition(sx, y + 0.16, sz));
    }
  },
};

/** Circling desert red-tailed hawk: rock cairn perch on the ground, soaring hawk banking high overhead. */
const hawk: Model = {
  view: 480,
  build(k) {
    // Small stacked red-rock trail cairn anchoring the prop cleanly on the ground.
    k.color(STRATA[0]!).add(new CylinderGeometry(0.45, 0.68, 0.55, 7), new Matrix4().setPosition(0, 0.15, 0));
    k.color(STRATA[2]!).add(new CylinderGeometry(0.32, 0.44, 0.35, 7), new Matrix4().setPosition(0.05, 0.58, -0.04));
    k.color(STRATA[4]!).add(new SphereGeometry(0.24, 6, 4), new Matrix4().makeScale(1.2, 0.7, 1.0).setPosition(0, 0.86, 0));
    // Weathered dead desert snag sticking out of the cairn.
    k.color(BARK_JN).bar([0.1, 0.2, 0.05], [0.22, 1.9, 0.12], 0.07, 0.035, 5);
    k.color(BARK_JN).bar([0.17, 1.35, 0.09], [0.58, 1.72, -0.1], 0.035, 0.015, 4);
  },
  turns: {
    at: [0, 24, 0],
    axis: 'y',
    rate: 0.42,
    build(k) {
      // Hawk banking in a 15 m radius thermal circle (facing tangent +Z at x = +15 m).
      const r = 15;
      const bank = -0.24;
      // Torso, head and hooked beak.
      k.color(HAWK_BODY).add(new SphereGeometry(0.38, 7, 5), new Matrix4().makeScale(0.75, 0.6, 1.9).setPosition(r, 0, 0));
      k.color(0x5d412c).add(new SphereGeometry(0.2, 6, 4), new Matrix4().setPosition(r, 0.08, 0.72));
      k.color(0xd8a836).add(new ConeGeometry(0.08, 0.22, 5), new Matrix4().makeRotationX(Math.PI / 2).setPosition(r, 0.04, 0.96));
      // Broad fanned rust-red tail.
      k.color(HAWK_TAIL).box([0.62, 0.05, 0.65], [r, 0.02, -0.82], [0.06, 0, bank]);
      // Wide soaring wings with slotted dark primary feathers.
      for (const s of [-1, 1]) {
        k.color(HAWK_BODY).box([1.35, 0.07, 0.62], [r + s * 0.72, -s * 0.18, 0.05], [0, -s * 0.08, bank + s * 0.1]);
        k.color(0x3a261a).box([1.15, 0.05, 0.48], [r + s * 1.85, -s * 0.34, -0.08], [0, -s * 0.16, bank + s * 0.22]);
        for (let f = 0; f < 4; f++) {
          k.color(0x281b12).box([0.42, 0.03, 0.1], [r + s * (2.48 + f * 0.05), -s * (0.42 + f * 0.03), 0.12 - f * 0.14], [0, -s * (0.2 + f * 0.08), bank + s * 0.28]);
        }
      }
    },
  },
};

export const RIDGE_ROCKS: Record<string, Model> = {
  butte,
  spire,
  stone_arch: stoneArch,
  hoodoo,
  balanced_rock: balancedRock,
  chute_wall: chuteWall,
  cottonwood,
  juniper,
  agave,
  hawk,
  garden_stone: gardenStone,
};
