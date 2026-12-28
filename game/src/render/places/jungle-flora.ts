/** Tropical jungle flora and wildlife: giant buttressed trees, ferns, bamboo, hanging vines, parrots, monkeys and butterflies. */
import { ConeGeometry, Matrix4, SphereGeometry } from 'three';
import { Kit, type P3 } from '../kit.ts';
import type { Model } from '../places.ts';
import { seeded } from '../rand.ts';

const BARK_A = 0x5c4a38;
const BARK_B = 0x453528;
const CANOPY_DARK = 0x1e4c1e;
const CANOPY_MID = 0x2d6826;
const CANOPY_LIGHT = 0x448530;
const BAMBOO_GREEN = 0x528232;
const BAMBOO_NODE = 0x8ea858;
const VINE = 0x2c5c24;
const STONE = 0x747a66;
const MOSS = 0x3f6e30;
const MOSS_BRIGHT = 0x4f7f38;

const dome = (k: Kit, at: P3, scale: P3, w = 8, h = 6): void => {
  k.add(new SphereGeometry(1, w, h), new Matrix4().makeScale(...scale).setPosition(...at));
};

const tip = (k: Kit, r: number, h: number, at: P3, rotX = 0, rotY = 0, rotZ = 0, sides = 5): void => {
  const m = new Matrix4().makeRotationY(rotY).multiply(new Matrix4().makeRotationZ(rotZ)).multiply(new Matrix4().makeRotationX(rotX)).setPosition(...at);
  k.add(new ConeGeometry(r, h, sides, 1), m);
};

/** Double-sided curved leaf quad pair. */
function leafQuad(k: Kit, a: P3, b: P3, c: P3, d: P3): void {
  k.quad(a, b, c, d).quad(b, a, d, c);
}

export const giantTreeA: Model = {
  view: 520,
  sways: 0.32,
  build(k, variant) {
    const pick = seeded(301 + variant * 17);
    // Tall pale-barked Kapok trunk.
    k.color(BARK_A, 0.96).bar([0, -0.6, 0], [0.25, 10.5, -0.2], 1.25, 0.92, 9);
    k.color(BARK_A, 0.92).bar([0.25, 10.3, -0.2], [0.45, 19.5, 0.15], 0.92, 0.56, 8);
    // Six broad flaring buttress roots gripping the ground.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + (pick() - 0.5) * 0.28;
      const reach = 3.1 + pick() * 1.1;
      const topH = 4.2 + pick() * 1.4;
      const ca = Math.cos(a), sa = Math.sin(a);
      k.color(BARK_A, 0.82 + (i % 2) * 0.08)
        .bar([ca * 0.65, topH, sa * 0.65], [ca * reach, -0.55, sa * reach], 0.34, 0.52, 5)
        .bar([ca * 0.45, topH * 0.55, sa * 0.45], [ca * (reach * 0.8), -0.55, sa * (reach * 0.8)], 0.36, 0.46, 5);
    }
    // Spreading umbrella limbs and wide layered rainforest crown (25 m tall).
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + pick() * 0.35;
      const len = 5.4 + pick() * 2.4;
      const by = 16.0 + pick() * 3.2;
      const ex = 0.4 + Math.cos(a) * len, ey = by + 2.6 + pick() * 1.8, ez = Math.sin(a) * len;
      k.color(BARK_A, 0.88).bar([0.35, by, 0], [ex, ey, ez], 0.42, 0.16, 6, true);
      const shade = [CANOPY_DARK, CANOPY_MID, CANOPY_LIGHT][i % 3]!;
      dome(k.color(shade, 0.94 + pick() * 0.14), [ex, ey + 1.1, ez], [3.6 + pick() * 1.1, 1.85 + pick() * 0.55, 3.6 + pick() * 1.1], 8, 5);
    }
    // Central emergent crown domes up to 25.5 m.
    dome(k.color(CANOPY_MID, 0.98), [0.3, 21.8, 0.1], [5.8, 2.4, 5.6], 9, 6);
    dome(k.color(CANOPY_LIGHT, 1.04), [-0.6, 23.4, 0.5], [4.4, 2.1, 4.3], 8, 5);
    dome(k.color(CANOPY_LIGHT, 1.08), [1.4, 22.8, -1.2], [3.6, 1.7, 3.5], 7, 5);
  },
};

export const giantTreeB: Model = {
  view: 520,
  sways: 0.28,
  build(k, variant) {
    const pick = seeded(409 + variant * 23);
    // Braided strangler-fig trunk core up to 21 m.
    k.color(BARK_B, 0.95).bar([0, -0.6, 0], [-0.2, 12.0, 0.2], 1.4, 1.05, 9);
    k.color(BARK_B, 0.9).bar([-0.2, 11.8, 0.2], [0.1, 22.0, -0.1], 1.05, 0.6, 8);
    // Flaring buttresses and braided outer trunk ribs.
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + pick() * 0.3;
      const reach = 3.5 + pick() * 1.0;
      const ca = Math.cos(a), sa = Math.sin(a);
      k.color(BARK_B, 0.85 + (i % 2) * 0.1)
        .bar([ca * 0.75, 5.6, sa * 0.75], [ca * reach, -0.55, sa * reach], 0.38, 0.56, 5)
        .bar([ca * 0.95, 11.0, sa * 0.95], [ca * 1.15, 3.2, sa * 1.15], 0.26, 0.32, 5, true);
    }
    // Spreading limbs with hanging aerial prop roots dropping to the floor.
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.2;
      const len = 5.6 + pick() * 2.5;
      const by = 14.5 + (i % 3) * 2.4;
      const ex = Math.cos(a) * len, ey = by + 2.8 + pick() * 1.4, ez = Math.sin(a) * len;
      k.color(BARK_B, 0.9).bar([0, by, 0], [ex, ey, ez], 0.44, 0.18, 6, true);
      if (i % 2 === 0) {
        const px = Math.cos(a) * (2.6 + pick() * 1.2), pz = Math.sin(a) * (2.6 + pick() * 1.2);
        k.color(BARK_B, 0.78).bar([px * 1.1, by + 1.2, pz * 1.1], [px, -0.5, pz], 0.14, 0.18, 5, true);
      }
      dome(k.color(i % 2 ? CANOPY_DARK : CANOPY_MID, 0.95 + pick() * 0.12), [ex, ey + 1.2, ez], [3.8 + pick(), 2.2 + pick() * 0.6, 3.8 + pick()], 8, 5);
    }
    // Towering double-tiered crown reaching 28 m.
    dome(k.color(CANOPY_DARK, 0.96), [0, 22.8, 0], [6.4, 2.9, 6.2], 9, 6);
    dome(k.color(CANOPY_MID, 1.02), [0.8, 25.4, -0.6], [5.0, 2.5, 4.8], 8, 5);
    dome(k.color(CANOPY_LIGHT, 1.06), [-0.9, 26.2, 0.9], [3.6, 2.0, 3.5], 7, 5);
  },
};

export const fern: Model = {
  view: 220,
  sways: 0.25,
  build(k, variant) {
    const pick = seeded(511 + variant * 13);
    // Fibrous central fern crown.
    k.color(0x3a2c1c).bar([0, -0.2, 0], [0, 0.48, 0], 0.24, 0.18, 6);
    // Twelve curved 3-segment arching fern fronds.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + (pick() - 0.5) * 0.22;
      const reach = 1.25 + pick() * 0.55;
      const lift = 0.72 + (i % 3) * 0.22;
      const cx = Math.cos(a), cz = Math.sin(a), sx = -cz, sz = cx;
      const pts: P3[] = [
        [cx * 0.12, 0.35, cz * 0.12],
        [cx * reach * 0.45, 0.35 + lift * 0.85, cz * reach * 0.45],
        [cx * reach * 0.82, 0.35 + lift * 0.95, cz * reach * 0.82],
        [cx * reach, 0.35 + lift * 0.45, cz * reach],
      ];
      const w = [0.1, 0.32, 0.24, 0.04];
      k.color(i % 2 ? 0x3a7a2c : 0x2c6422, 0.94 + pick() * 0.14);
      for (let s = 0; s < 3; s++) {
        const p0 = pts[s]!, p1 = pts[s + 1]!, w0 = w[s]!, w1 = w[s + 1]!;
        leafQuad(
          k,
          [p0[0] - sx * w0, p0[1], p0[2] - sz * w0], [p0[0] + sx * w0, p0[1], p0[2] + sz * w0],
          [p1[0] + sx * w1, p1[1], p1[2] + sz * w1], [p1[0] - sx * w1, p1[1], p1[2] - sz * w1],
        );
      }
    }
    // Six broad tropical elephant-ear leaves rising from the clump.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      const cx = Math.cos(a), cz = Math.sin(a), sx = -cz, sz = cx;
      const h = 1.15 + pick() * 0.55;
      const bx = cx * 0.58, bz = cz * 0.58;
      k.color(0x366c26).bar([cx * 0.12, 0.1, cz * 0.12], [bx, h, bz], 0.04, 0.025, 4, true);
      k.color(i % 2 ? 0x468830 : 0x357228);
      const mid: P3 = [bx + cx * 0.45, h + 0.14, bz + cz * 0.45];
      const end: P3 = [bx + cx * 0.95, h - 0.18, bz + cz * 0.95];
      leafQuad(k, [bx - sx * 0.18, h, bz - sz * 0.18], [bx + sx * 0.18, h, bz + sz * 0.18], [mid[0] + sx * 0.42, mid[1], mid[2] + sz * 0.42], [mid[0] - sx * 0.42, mid[1], mid[2] - sz * 0.42]);
      leafQuad(k, [mid[0] - sx * 0.42, mid[1], mid[2] - sz * 0.42], [mid[0] + sx * 0.42, mid[1], mid[2] + sz * 0.42], [end[0] + sx * 0.06, end[1], end[2] + sz * 0.06], [end[0] - sx * 0.06, end[1], end[2] - sz * 0.06]);
    }
  },
};

export const bamboo: Model = {
  view: 280,
  sways: 0.45,
  build(k, variant) {
    const pick = seeded(613 + variant * 19);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + pick() * 0.4;
      const dist = i === 0 ? 0.05 : 0.25 + pick() * 0.52;
      const bx = Math.cos(a) * dist, bz = Math.sin(a) * dist;
      const totalH = 8.4 + pick() * 3.4;
      const leanX = Math.cos(a) * (0.6 + pick() * 0.9), leanZ = Math.sin(a) * (0.6 + pick() * 0.9);
      let prev: P3 = [bx, -0.35, bz];
      const segs = 4;
      for (let s = 1; s <= segs; s++) {
        const t = s / segs;
        const cur: P3 = [bx + leanX * t * t, -0.35 + (totalH + 0.35) * t, bz + leanZ * t * t];
        const r0 = 0.095 - (s - 1) * 0.015, r1 = 0.095 - s * 0.015;
        k.color(BAMBOO_GREEN, 0.88 + pick() * 0.22).bar(prev, cur, r0, r1, 5, true);
        if (s < segs) k.color(BAMBOO_NODE).bar([cur[0], cur[1] - 0.05, cur[2]], [cur[0], cur[1] + 0.05, cur[2]], r1 + 0.018, r1 + 0.018, 5, true);
        // Feathery leaf sprays on the upper half of each stalk.
        if (s >= 2) {
          for (let j = 0; j < 3; j++) {
            const la = a + (j - 1) * 1.6 + s;
            const lx = Math.cos(la), lz = Math.sin(la), sx = -lz * 0.16, sz = lx * 0.16;
            const tipP: P3 = [cur[0] + lx * 1.15, cur[1] - 0.28, cur[2] + lz * 1.15];
            k.color(j % 2 ? CANOPY_LIGHT : CANOPY_MID);
            leafQuad(k, [cur[0] - sx * 0.4, cur[1], cur[2] - sz * 0.4], [cur[0] + sx * 0.4, cur[1], cur[2] + sz * 0.4], [tipP[0] + sx, tipP[1], tipP[2] + sz], [tipP[0] - sx, tipP[1], tipP[2] - sz]);
          }
        }
        prev = cur;
      }
    }
  },
};

export const hangingVine: Model = {
  view: 260,
  sways: 0.35,
  build(k, variant) {
    const pick = seeded(719 + variant * 11);
    // Rooted mossy jungle tree-limb arching out overhead.
    k.color(BARK_B, 0.92).bar([-1.6, -0.35, 0], [-1.35, 3.6, 0.1], 0.32, 0.24, 6);
    k.color(BARK_B, 0.9).bar([-1.35, 3.5, 0.1], [-0.4, 6.2, 0.0], 0.24, 0.2, 6);
    k.color(BARK_B, 0.88).bar([-0.4, 6.2, 0.0], [1.9, 6.6, -0.1], 0.2, 0.12, 6);
    k.color(MOSS).box([1.8, 0.22, 0.45], [0.6, 6.5, -0.05], [0, 0, 0.16]);
    // Cascading curtain of leafy hanging vines.
    for (let i = 0; i < 10; i++) {
      const t = i / 9;
      const x = -0.8 + t * 2.6;
      const topY = 5.8 + t * 0.8;
      const len = 2.6 + pick() * 2.4;
      const z = (pick() - 0.5) * 0.45;
      let prev: P3 = [x, topY, z];
      for (let s = 1; s <= 3; s++) {
        const cur: P3 = [x + Math.sin(s * 1.9 + i) * 0.14, topY - (len * s) / 3, z + Math.cos(s * 1.7 + i) * 0.1];
        k.color(VINE, 0.88 + (i % 3) * 0.08).bar(prev, cur, 0.042, 0.03, 4, true);
        const side = s % 2 ? 1 : -1;
        k.color(s % 2 ? CANOPY_LIGHT : CANOPY_MID);
        leafQuad(
          k,
          [cur[0], cur[1] + 0.08, cur[2]], [cur[0], cur[1] - 0.08, cur[2]],
          [cur[0] + side * 0.34, cur[1] - 0.22, cur[2] + 0.12], [cur[0] + side * 0.28, cur[1] + 0.02, cur[2] - 0.08],
        );
        prev = cur;
      }
    }
  },
};

function flyingParrot(k: Kit, radius: number, y: number, ang: number, bodyHex: number, wingHex: number, accentHex: number): void {
  const b = new Kit();
  // Streamlined body facing +Z (tangent to orbit).
  dome(b.color(bodyHex), [0, 0, 0], [0.16, 0.15, 0.38], 7, 5);
  dome(b.color(bodyHex, 1.06), [0, 0.08, 0.38], [0.12, 0.12, 0.14], 6, 4);
  tip(b.color(0x282420), 0.06, 0.18, [0, 0.03, 0.56], Math.PI / 2 + 0.3, 0, 0, 5);
  // Long macaw tail feathers.
  b.color(wingHex).box([0.1, 0.03, 0.85], [0, -0.04, -0.68], [-0.08, 0, 0]);
  b.color(accentHex).box([0.06, 0.03, 0.65], [0, -0.02, -0.58], [-0.06, 0, 0]);
  // Broad swept wings (double-sided).
  for (const s of [-1, 1]) {
    b.color(bodyHex);
    leafQuad(b, [s * 0.12, 0.04, 0.2], [s * 0.12, 0.04, -0.18], [s * 0.62, 0.18, -0.14], [s * 0.58, 0.22, 0.14]);
    b.color(wingHex);
    leafQuad(b, [s * 0.58, 0.22, 0.14], [s * 0.62, 0.18, -0.14], [s * 1.08, 0.05, -0.26], [s * 1.02, 0.08, -0.02]);
    b.color(accentHex);
    leafQuad(b, [s * 0.42, 0.16, 0.16], [s * 0.44, 0.14, -0.15], [s * 0.64, 0.19, -0.13], [s * 0.6, 0.23, 0.13]);
  }
  const m = new Matrix4().makeRotationY(ang).multiply(new Matrix4().makeTranslation(radius, y, 0)).multiply(new Matrix4().makeRotationZ(-0.22));
  k.add(b.build(), m);
}

export const parrot: Model = {
  view: 420,
  turns: {
    at: [0, 12.5, 0],
    axis: 'y',
    rate: 0.68,
    build(k) {
      flyingParrot(k, 6.8, -0.8, 0.0, 0xd9281e, 0x1e58c8, 0xf2c824);
      flyingParrot(k, 9.6, 0.9, 2.2, 0x1c7ad4, 0x1852a4, 0xf6c218);
      flyingParrot(k, 11.4, 2.1, 4.3, 0xe03224, 0x268c3a, 0xf8d22e);
    },
  },
  build(k, variant) {
    // Grounded mossy deadwood snag perch with a perched parrot watching the track.
    k.color(BARK_B).bar([0, -0.35, 0], [0.15, 2.35, -0.1], 0.24, 0.14, 6);
    k.color(BARK_B, 0.9).bar([0.1, 1.5, -0.05], [0.95, 2.15, 0.25], 0.12, 0.06, 5);
    k.color(MOSS_BRIGHT).box([0.48, 0.2, 0.48], [0, 0.1, 0]);
    const body = variant % 2 ? 0x1c7ad4 : 0xd9281e;
    const wing = variant % 2 ? 0xf6c218 : 0x1e58c8;
    dome(k.color(body), [0.85, 2.38, 0.25], [0.13, 0.24, 0.14], 7, 5);
    dome(k.color(body, 1.08), [0.85, 2.66, 0.3], [0.1, 0.11, 0.11], 6, 4);
    tip(k.color(0x282420), 0.045, 0.12, [0.85, 2.64, 0.44], Math.PI / 2 + 0.35, 0, 0, 4);
    k.color(wing).box([0.28, 0.26, 0.1], [0.85, 2.36, 0.16]).box([0.08, 0.52, 0.04], [0.85, 1.94, 0.15], [-0.25, 0, 0]);
  },
};

function sittingMonkey(k: Kit, ox: number, oy: number, oz: number, rotY: number, scale: number, fur: number): void {
  const m = new Kit();
  const face = 0xd6b492;
  // Rounded seated torso and haunches.
  dome(m.color(fur), [0, 0.28, 0], [0.16, 0.22, 0.15], 7, 5);
  dome(m.color(face, 0.88), [0, 0.26, 0.09], [0.11, 0.15, 0.09], 6, 4);
  // Head, muzzle and ears.
  dome(m.color(fur, 1.05), [0, 0.56, 0.04], [0.13, 0.13, 0.13], 7, 5);
  dome(m.color(face), [0, 0.53, 0.14], [0.085, 0.07, 0.075], 6, 4);
  for (const s of [-1, 1]) {
    dome(m.color(face, 0.9), [s * 0.14, 0.57, 0.02], [0.045, 0.055, 0.025], 5, 4);
    // Bent legs and resting arms.
    m.color(fur, 0.92).bar([s * 0.11, 0.14, 0.04], [s * 0.14, 0.2, 0.22], 0.055, 0.045, 5);
    m.color(fur, 0.86).bar([s * 0.14, 0.2, 0.22], [s * 0.11, 0.02, 0.18], 0.045, 0.04, 5);
    m.color(fur, 0.96).bar([s * 0.14, 0.42, 0.03], [s * 0.16, 0.22, 0.18], 0.042, 0.036, 5);
  }
  // Long curled tail looping up behind.
  const tail: P3[] = [[0, 0.14, -0.14], [0.04, 0.18, -0.34], [0.1, 0.36, -0.44], [0.12, 0.58, -0.36], [0.08, 0.64, -0.24]];
  for (let i = 0; i + 1 < tail.length; i++) m.color(fur, 0.9).bar(tail[i]!, tail[i + 1]!, 0.032, 0.026, 4);
  const xform = new Matrix4().makeRotationY(rotY).multiply(new Matrix4().makeScale(scale, scale, scale)).setPosition(ox, oy, oz);
  k.add(m.build(), xform);
}

export const monkey: Model = {
  view: 220,
  build(k, variant) {
    // Mossy carved stone ruin block they sit upon.
    k.color(STONE).box([1.45, 0.95, 1.15], [0, 0.22, 0]);
    k.color(STONE, 0.88).box([0.85, 0.58, 0.8], [0.55, 0.08, 0.35], [0, 0.25, 0]);
    k.color(MOSS).box([1.32, 0.14, 1.04], [0, 0.72, 0]);
    const furA = variant % 2 ? 0x6e4a2b : 0x563922;
    const furB = variant % 2 ? 0x8a6034 : 0x734e2c;
    sittingMonkey(k, -0.22, 0.76, 0.05, 0.25, 1.15, furA);
    sittingMonkey(k, 0.58, 0.36, 0.38, -0.55, 0.85, furB);
  },
};

export const butterfly: Model = {
  view: 180,
  glow: true,
  turns: {
    at: [0, 1.75, 0],
    axis: 'y',
    rate: 1.5,
    build(k) {
      const cols = [0x38c8ff, 0xffd238, 0x48e0ff, 0xffa832, 0x38b4ff, 0xffe454];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const r = 0.75 + (i % 3) * 0.65;
        const y = -0.5 + (i % 4) * 0.42;
        const b = new Kit();
        b.color(0x201c1a).box([0.03, 0.03, 0.18], [0, 0, 0]);
        b.color(cols[i]!, 1.38);
        for (const s of [-1, 1]) {
          leafQuad(b, [0, 0, 0.07], [0, 0, -0.05], [s * 0.26, 0.14, -0.06], [s * 0.28, 0.18, 0.12]);
          leafQuad(b, [0, 0, -0.02], [0, 0, -0.1], [s * 0.18, 0.09, -0.16], [s * 0.2, 0.11, -0.02]);
        }
        const m = new Matrix4().makeRotationY(a).multiply(new Matrix4().makeTranslation(r, y, 0));
        k.add(b.build(), m);
      }
    },
  },
  build(k, variant) {
    // Grounded clump of bright tropical heliconia flowers and lush leaves.
    const flower = variant % 2 ? 0xf25828 : 0xe83226;
    k.color(0x285420).bar([0, -0.15, 0], [0, 0.25, 0], 0.22, 0.16, 6);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const cx = Math.cos(a), cz = Math.sin(a), sx = -cz * 0.22, sz = cx * 0.22;
      k.color(i % 2 ? CANOPY_LIGHT : CANOPY_MID);
      leafQuad(k, [cx * 0.1, 0.15, cz * 0.1], [cx * 0.1 + sx * 0.5, 0.15, cz * 0.1 + sz * 0.5], [cx * 0.95 + sx, 0.65, cz * 0.95 + sz], [cx * 0.95 - sx, 0.65, cz * 0.95 - sz]);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.3;
      const x = Math.cos(a) * 0.25, z = Math.sin(a) * 0.25, h = 0.72 + (i % 2) * 0.22;
      k.color(0x3a7028).bar([x * 0.4, 0.05, z * 0.4], [x, h, z], 0.025, 0.02, 4, true);
      tip(k.color(flower, 1.15), 0.1, 0.26, [x, h + 0.12, z], 0, a, 0.2, 5);
      tip(k.color(0xf8ce28, 1.2), 0.06, 0.14, [x + Math.cos(a) * 0.05, h + 0.22, z + Math.sin(a) * 0.05], 0, a, 0.2, 4);
    }
  },
};
