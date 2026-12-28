/** Palm Island nature, shore and beach models: swaying palms, rock arch, crabs, seagulls, torches, umbrellas, surfboards, rowboat, buoy. */
import { ConeGeometry, IcosahedronGeometry, Matrix4, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { Kit, type P3 } from '../kit.ts';
import type { Model } from '../places.ts';
import { noise2, seeded } from '../rand.ts';

const WOOD = 0x8f6b46;
const DARK_WOOD = 0x5c422a;
const WHITE = 0xf2eee4;
const CORAL = 0xe85a38;
const TEAL = 0x1da2b4;
const GOLD = 0xf0be2e;
const LEAF_A = 0x3b8c32;
const LEAF_B = 0x4da03a;
const LEAF_DARK = 0x2a6e24;
const TRUNK = 0x8c7050;
const TRUNK_RING = 0x6b5238;

const ball = (k: Kit, at: P3, r: P3, w = 8, h = 6): Kit =>
  k.add(new SphereGeometry(1, w, h), new Matrix4().makeScale(...r).setPosition(...at));

/** One curved ringed palm trunk plus coconuts and arching leafy fronds (~320-480 tris). */
function addPalmStem(
  k: Kit, seed: number, base: P3, height: number, lean: number, leanAngle: number,
  fronds: number, r0: number, r1: number,
): void {
  const next = seeded(seed);
  const segs = 7;
  const lx = Math.cos(leanAngle) * lean;
  const lz = Math.sin(leanAngle) * lean;
  let prev: P3 = [base[0], base[1] - 0.35, base[2]];
  let pr = r0 * 1.15;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const curve = t * t;
    const cur: P3 = [base[0] + lx * curve, base[1] + height * t, base[2] + lz * curve];
    const r = r0 + (r1 - r0) * t;
    k.color(i % 2 ? TRUNK : TRUNK_RING, 0.92 + 0.14 * next()).bar(prev, cur, pr, r, 8, true);
    prev = cur;
    pr = r;
  }
  const crown = new Vector3(prev[0], prev[1], prev[2]);
  // Coconuts tucked right under the fronds.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + next() * 0.5;
    ball(k.color(0x5d4420), [crown.x + Math.cos(a) * 0.24, crown.y - 0.18, crown.z + Math.sin(a) * 0.24], [0.15, 0.17, 0.15], 6, 5);
  }
  // Arching V-folded fronds: each has 4 double-sided leaflet segments.
  for (let i = 0; i < fronds; i++) {
    const upper = i < Math.ceil(fronds * 0.35);
    const a = (i / fronds) * Math.PI * 2 + (next() - 0.5) * 0.28;
    const reach = (upper ? 2.4 : 3.2) * (0.85 + 0.28 * next()) * (height / 8.5 + 0.25);
    const dirX = Math.cos(a), dirZ = Math.sin(a);
    const sideX = -dirZ, sideZ = dirX;
    const spine: P3[] = [0, 0.3, 0.62, 0.86, 1].map((t) => {
      const lift = upper ? 0.95 * t - 0.68 * t * t : 0.42 * t - 1.15 * t * t;
      return [crown.x + dirX * reach * t, crown.y + lift * reach * 0.55, crown.z + dirZ * reach * t];
    });
    const tone = i % 3 === 0 ? LEAF_DARK : i % 2 === 0 ? LEAF_A : LEAF_B;
    for (let s = 0; s < 4; s++) {
      const p0 = spine[s]!, p1 = spine[s + 1]!;
      const w0 = (0.14 + 0.48 * Math.sin(((s + 0.2) / 4.2) * Math.PI)) * (reach / 2.8);
      const w1 = (0.14 + 0.48 * Math.sin(((s + 1.2) / 4.2) * Math.PI)) * (reach / 2.8);
      const d0 = w0 * 0.34, d1 = w1 * 0.34;
      k.color(tone, 0.88 + 0.18 * (s / 4));
      for (const side of [-1, 1] as const) {
        const e0: P3 = [p0[0] + side * sideX * w0, p0[1] - d0, p0[2] + side * sideZ * w0];
        const e1: P3 = [p1[0] + side * sideX * w1, p1[1] - d1, p1[2] + side * sideZ * w1];
        if (side > 0) k.quad(p0, e0, e1, p1).quad(e0, p0, p1, e1);
        else k.quad(e0, p0, p1, e1).quad(p0, e0, e1, p1);
      }
    }
  }
}

const palmTall: Model = {
  view: 420,
  sways: 0.85,
  build(k, variant) {
    addPalmStem(k, 101 + variant * 13, [0, 0, 0], 9.4 + (variant % 3) * 0.7, 1.35, 0.8 + variant * 2.1, 11, 0.28, 0.13);
  },
};

const palmBent: Model = {
  view: 400,
  sways: 1.0,
  build(k, variant) {
    addPalmStem(k, 211 + variant * 17, [0, 0, 0], 6.4 + (variant % 3) * 0.4, 3.6, 0.15 + variant * 0.4, 10, 0.31, 0.14);
  },
};

const palmCluster: Model = {
  view: 380,
  sways: 0.65,
  build(k, variant) {
    addPalmStem(k, 311 + variant * 19, [0, 0, 0], 7.4, 1.5, 0.3 + variant, 8, 0.24, 0.12);
    addPalmStem(k, 331 + variant * 19, [0.35, 0, -0.25], 5.6, 2.2, 2.3 + variant, 7, 0.2, 0.1);
    addPalmStem(k, 351 + variant * 19, [-0.3, 0, 0.32], 4.5, 2.0, 4.4 + variant, 6, 0.18, 0.1);
  },
};

/** Natural coastal stone arch: open 6.8 m wide x 5.8 m high ride-through span matching ROCK_ARCH_PARTS. */
const rockArch: Model = {
  view: 520,
  build(k, variant) {
    const next = seeded(409 + variant * 29);
    const stone = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, tint: number) => {
      const g = new IcosahedronGeometry(1, 1);
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
        const bump = 0.84 + 0.28 * noise2(vx * 3.1 + cx, vz * 3.1 + cy, 7 + variant);
        pos.setXYZ(i, vx * sx * bump, vy * sy * bump, vz * sz * bump);
      }
      g.computeVertexNormals();
      k.color(tint, 0.9 + 0.16 * next()).add(g, new Matrix4().makeTranslation(cx, cy, cz));
    };
    const rockA = 0x8e8676, rockB = 0x7a7365, moss = 0x4a7634;
    // Left and right pillars standing at x = +-5.4.
    for (const s of [-1, 1] as const) {
      stone(s * 5.6, 1.1, 0, 2.2, 1.9, 2.1, rockB);
      stone(s * 5.3, 3.4, 0.2 * s, 1.9, 2.1, 1.9, rockA);
      stone(s * 5.0, 5.7, -0.15 * s, 2.0, 1.9, 1.95, rockA);
      stone(s * 3.7, 7.2, 0, 2.1, 1.6, 1.9, rockB);
    }
    // Arch bridge lintel spanning x = -4..+4 above y = 5.8.
    stone(-1.6, 7.6, 0.1, 2.4, 1.5, 1.95, rockA);
    stone(0.2, 7.8, -0.1, 2.5, 1.55, 2.0, rockB);
    stone(1.9, 7.5, 0.15, 2.3, 1.5, 1.9, rockA);
    // Coastal greenery crowning the top of the arch.
    for (const [mx, my, mz] of [[-2.6, 8.9, 0.2], [0, 9.2, -0.1], [2.4, 8.8, 0.1]] as const)
      stone(mx, my, mz, 1.5, 0.48, 1.2, moss);
  },
};

/** Cluster of 3 articulated bright tropical beach crabs around a weathered tide-rock. */
const crab: Model = {
  view: 160,
  build(k, variant) {
    // Low tide-rock anchor so minY <= 0 and cluster reads clearly on sand.
    const rock = new IcosahedronGeometry(0.42, 1);
    k.color(0x888172).add(rock, new Matrix4().makeScale(1.3, 0.45, 1.1).setPosition(0, 0.12, 0));
    const oneCrab = (ox: number, oy: number, oz: number, rot: number, s: number, shell: number) => {
      const c = new Kit();
      ball(c.color(shell), [0, 0.14, 0], [0.24, 0.1, 0.19], 8, 6);
      ball(c.color(shell, 0.8), [0, 0.17, 0.02], [0.18, 0.08, 0.14], 6, 5);
      // Stalked eyes.
      for (const side of [-1, 1]) {
        c.color(shell, 0.9).bar([side * 0.07, 0.18, 0.15], [side * 0.09, 0.27, 0.2], 0.016, 0.014, 5);
        ball(c.color(0x16181a), [side * 0.09, 0.28, 0.2], [0.022, 0.022, 0.022], 5, 4);
      }
      // Two raised pincer claws.
      for (const side of [-1, 1]) {
        c.color(shell, 1.1).bar([side * 0.18, 0.14, 0.1], [side * 0.3, 0.2, 0.24], 0.032, 0.038, 6);
        ball(c.color(CORAL, 1.1), [side * 0.27, 0.25, 0.31], [0.075, 0.055, 0.1], 6, 5);
        c.color(0xf8dcc8).bar([side * 0.23, 0.26, 0.33], [side * 0.18, 0.29, 0.4], 0.022, 0.01, 5);
      }
      // 6 jointed walking legs (3 per side).
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const z = -0.09 + i * 0.09;
          const knee: P3 = [side * 0.34, 0.15, z * 1.3];
          const foot: P3 = [side * 0.44, 0.0, z * 1.6];
          c.color(shell, 0.82).bar([side * 0.2, 0.11, z], knee, 0.02, 0.016, 4).bar(knee, foot, 0.016, 0.008, 4);
        }
      }
      k.add(c.build(), new Matrix4().makeRotationY(rot).scale(new Vector3(s, s, s)).setPosition(ox, oy, oz));
    };
    oneCrab(0.05, 0.26, 0.02, 0.4 + variant, 0.95, 0xd94426);
    oneCrab(-0.52, 0.0, 0.34, -0.8 + variant, 0.85, 0xe86c2a);
    oneCrab(0.46, 0.0, -0.32, 2.2 + variant, 0.82, 0xc83a22);
  },
};

/** One stylized seagull with swept gull-wings and dark wingtips (~135 tris). */
function addGull(k: Kit, ox: number, oy: number, oz: number, heading: number, wingLift: number): void {
  const g = new Kit();
  ball(g.color(WHITE), [0, 0, 0], [0.13, 0.12, 0.36], 8, 6);
  ball(g.color(WHITE), [0, 0.06, 0.34], [0.09, 0.085, 0.11], 6, 5);
  g.color(GOLD).add(new ConeGeometry(0.032, 0.14, 5), new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0.05, 0.48));
  g.color(WHITE).quad([-0.08, 0.01, -0.32], [0.08, 0.01, -0.32], [0.14, 0.02, -0.54], [-0.14, 0.02, -0.54]);
  g.quad([0.08, 0.01, -0.32], [-0.08, 0.01, -0.32], [-0.14, 0.02, -0.54], [0.14, 0.02, -0.54]);
  for (const s of [-1, 1] as const) {
    const mid: P3 = [s * 0.56, 0.16 + wingLift * 0.15, 0.06];
    const tip: P3 = [s * 1.05, 0.04 + wingLift * 0.28, -0.14];
    g.color(0xd8dde2);
    g.quad([s * 0.1, 0.04, 0.14], [s * 0.1, 0.04, -0.1], [mid[0], mid[1], mid[2] - 0.16], [mid[0], mid[1], mid[2] + 0.1]);
    g.quad([s * 0.1, 0.04, -0.1], [s * 0.1, 0.04, 0.14], [mid[0], mid[1], mid[2] + 0.1], [mid[0], mid[1], mid[2] - 0.16]);
    g.color(0x282d34);
    g.quad([mid[0], mid[1], mid[2] + 0.1], [mid[0], mid[1], mid[2] - 0.16], [tip[0], tip[1], tip[2] - 0.06], [tip[0], tip[1], tip[2] + 0.04]);
    g.quad([mid[0], mid[1], mid[2] - 0.16], [mid[0], mid[1], mid[2] + 0.1], [tip[0], tip[1], tip[2] + 0.04], [tip[0], tip[1], tip[2] - 0.06]);
  }
  k.add(g.build(), new Matrix4().makeRotationY(heading).setPosition(ox, oy, oz));
}

/** Mooring piling with a perched gull on top, plus 4 seagulls circling smoothly overhead. */
const seagulls: Model = {
  view: 420,
  build(k) {
    k.color(0x745d44).bar([0, -0.45, 0], [0, 2.35, 0], 0.17, 0.15, 10);
    // Coiled mooring rope around the piling.
    for (let i = 0; i < 4; i++)
      k.color(0xcbb486).add(new TorusGeometry(0.18, 0.032, 6, 12), new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 1.55 + i * 0.075, 0));
    // Perched gull resting on top of the post.
    ball(k.color(WHITE), [0, 2.52, -0.02], [0.12, 0.13, 0.24], 8, 6);
    ball(k.color(0xb8c0c8), [0, 2.54, -0.08], [0.13, 0.09, 0.2], 6, 5);
    ball(k.color(WHITE), [0, 2.68, 0.12], [0.08, 0.08, 0.09], 6, 5);
    k.color(GOLD).add(new ConeGeometry(0.025, 0.11, 5), new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 2.66, 0.23));
    for (const x of [-0.04, 0.04]) k.color(0xd88824).bar([x, 2.35, 0], [x, 2.44, 0], 0.012, 0.012, 4);
  },
  turns: {
    at: [0, 12.5, 0],
    axis: 'y',
    rate: 0.42,
    build(k) {
      const orbit: readonly (readonly [r: number, a: number, y: number, lift: number])[] = [
        [8.5, 0.0, 0.0, 0.6],
        [10.2, 1.55, 1.4, -0.3],
        [7.4, 3.25, -0.9, 0.8],
        [11.5, 4.7, 2.2, 0.1],
      ];
      for (const [r, a, y, lift] of orbit) {
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        // Tangent heading for counterclockwise +Y rotation: (-sin(a), cos(a)).
        addGull(k, x, y, z, Math.atan2(-Math.sin(a), Math.cos(a)), lift);
      }
    },
  },
};

/** Carved bamboo tiki torch with glowing flame. */
const tikiTorch: Model = {
  view: 240,
  glow: true,
  sways: 0.12,
  build(k, variant) {
    // Segmented bamboo shaft.
    for (let i = 0; i < 4; i++) {
      const y0 = -0.25 + i * 0.56, y1 = y0 + 0.56;
      k.color(i % 2 ? 0x9b7e48 : 0x8a6d3c).bar([0, y0, 0], [0, y1, 0], 0.068, 0.062, 8);
      k.color(0x5c4624).add(new TorusGeometry(0.066, 0.014, 5, 10), new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, y1, 0));
    }
    // Carved tiki mask collar near top.
    k.color(DARK_WOOD).bar([0, 1.45, 0], [0, 1.98, 0], 0.11, 0.12, 8);
    for (const s of [-1, 1]) k.color(variant % 2 ? CORAL : TEAL).box([0.05, 0.04, 0.04], [s * 0.05, 1.8, 0.1]);
    k.color(0xe8d4a4).box([0.12, 0.06, 0.04], [0, 1.62, 0.1]);
    // Woven torch basket & oil cup.
    k.color(0xb89658).bar([0, 1.98, 0], [0, 2.34, 0], 0.09, 0.16, 10);
    k.color(0x282624).bar([0, 2.32, 0], [0, 2.4, 0], 0.12, 0.1, 8);
    // Glowing layered flame.
    k.color(0xff7218, 1.6).add(new ConeGeometry(0.12, 0.36, 8), new Matrix4().makeTranslation(0, 2.56, 0));
    k.color(0xffd23a, 1.8).add(new ConeGeometry(0.08, 0.28, 7), new Matrix4().makeTranslation(0, 2.54, 0));
    ball(k.color(0xfff6c0, 1.95), [0, 2.46, 0], [0.065, 0.09, 0.065], 6, 5);
  },
};

/** Beach umbrella with striped 8-gore canopy, wooden lounger and towel beside it. */
const umbrella: Model = {
  view: 240,
  sways: 0.08,
  build(k, variant) {
    const accent = [CORAL, TEAL, GOLD][variant % 3]!;
    // Tilted wooden pole & base stand.
    k.color(WOOD).bar([0, -0.25, 0], [0.16, 2.48, 0], 0.042, 0.036, 8);
    k.color(0xc8b48c).bar([0, 0, 0], [0, 0.09, 0], 0.24, 0.2, 10);
    // 8-gore striped scalloped canopy.
    const top: P3 = [0.18, 2.52, 0];
    const r = 1.48, rimY = 2.02, skirtY = 1.86;
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * Math.PI * 2, a1 = ((i + 1) / 8) * Math.PI * 2;
      const p0: P3 = [0.16 + Math.cos(a0) * r, rimY, Math.sin(a0) * r];
      const p1: P3 = [0.16 + Math.cos(a1) * r, rimY, Math.sin(a1) * r];
      const s0: P3 = [p0[0], skirtY, p0[2]], s1: P3 = [p1[0], skirtY, p1[2]];
      k.color(i % 2 === 0 ? accent : WHITE);
      k.quad(p0, p1, top, top).quad(p1, p0, top, top);
      k.quad(s0, s1, p1, p0).quad(s1, s0, p0, p1);
      k.color(WOOD).bar([0.16, 2.1, 0], p0, 0.012, 0.01, 4);
    }
    ball(k.color(WOOD), [0.18, 2.58, 0], [0.05, 0.07, 0.05], 6, 5);
    // Slatted beach lounge chair & striped towel beside the umbrella.
    k.color(WOOD);
    for (const x of [0.65, 1.35]) {
      k.box([0.06, 0.06, 1.75], [x, 0.34, 0]);
      for (const z of [-0.7, 0.65]) k.box([0.06, 0.36, 0.06], [x, 0.17, z]);
    }
    for (let i = 0; i < 7; i++) k.color(0xdcc69c).box([0.66, 0.035, 0.14], [1.0, 0.38, -0.58 + i * 0.19]);
    // Angled backrest & colorful beach towel.
    k.color(WOOD).box([0.74, 0.05, 0.65], [1.0, 0.58, -0.82], [-0.55, 0, 0]);
    k.color(accent).box([0.62, 0.04, 1.15], [1.0, 0.42, 0.05]);
    k.color(WHITE).box([0.63, 0.042, 0.18], [1.0, 0.425, 0.35]).box([0.63, 0.042, 0.18], [1.0, 0.425, -0.25]);
  },
};

/** Timber beach rack holding 5 shaped, striped surfboards. */
const surfboardRack: Model = {
  view: 240,
  build(k, variant) {
    // Timber A-frame stand.
    k.color(WOOD);
    for (const x of [-1.25, 1.25]) {
      k.box([0.1, 0.1, 0.85], [x, 0.05, 0]);
      k.bar([x, 0.05, -0.35], [x, 1.25, -0.1], 0.045, 0.04, 6);
      k.bar([x, 0.05, 0.35], [x, 1.25, -0.1], 0.045, 0.04, 6);
    }
    k.box([2.65, 0.08, 0.09], [0, 0.25, 0.2]).box([2.65, 0.08, 0.09], [0, 1.18, -0.12]);
    // 5 colorful surfboards leaning upright in the rack slots.
    const palette = [CORAL, TEAL, GOLD, 0x34a85a, 0xe84878] as const;
    for (let i = 0; i < 5; i++) {
      const bx = -0.96 + i * 0.48;
      const c = palette[(i + variant) % palette.length]!;
      const board = new Kit();
      const rows = [
        [0.0, 0.14], [0.22, 0.22], [0.55, 0.26], [0.82, 0.22], [1.0, 0.03],
      ] as const;
      const h = 1.95 + (i % 2) * 0.18;
      for (let j = 0; j + 1 < rows.length; j++) {
        const [t0, w0] = rows[j]!, [t1, w1] = rows[j + 1]!;
        const y0 = t0 * h, y1 = t1 * h;
        board.color(c);
        board.quad([-w0, y0, 0.035], [w0, y0, 0.035], [w1, y1, 0.035], [-w1, y1, 0.035]);
        board.quad([w0, y0, -0.035], [-w0, y0, -0.035], [-w1, y1, -0.035], [w1, y1, -0.035]);
        board.color(WHITE);
        board.quad([-w0, y0, -0.035], [-w0, y0, 0.035], [-w1, y1, 0.035], [-w1, y1, -0.035]);
        board.quad([w0, y0, 0.035], [w0, y0, -0.035], [w1, y1, -0.035], [w1, y1, 0.035]);
      }
      // Racing stripe and tail fin.
      board.color(WHITE).box([0.07, h * 0.78, 0.08], [0, h * 0.48, 0]);
      board.color(DARK_WOOD).box([0.02, 0.18, 0.14], [0, 0.18, -0.09]);
      k.add(board.build(), new Matrix4().makeRotationX(-0.18).setPosition(bx, 0.08, 0.16));
    }
  },
};

/** Beached wooden island rowboat with curved planked hull, benches and oars. */
const rowboat: Model = {
  view: 260,
  build(k, variant) {
    const hullColor = [TEAL, CORAL, 0x3b6ea5][variant % 3]!;
    const rows = 8;
    const pt = (i: number, side: number, y: number): P3 => {
      const t = i / rows;
      const w = 0.72 * Math.pow(Math.sin(Math.PI * (0.14 + 0.86 * (1 - t))), 0.55);
      return [side * w * (y > 0.35 ? 1 : 0.66), y + 0.22 * t * t, -1.7 + 3.4 * t];
    };
    for (let i = 0; i < rows; i++) {
      for (const s of [-1, 1] as const) {
        const a = pt(i, s, 0.02), b = pt(i + 1, s, 0.02), c = pt(i + 1, s, 0.66), d = pt(i, s, 0.66);
        k.color(hullColor).quad(...(s < 0 ? [a, b, c, d] as const : [b, a, d, c] as const));
        k.color(0xc8ad82).quad(...(s > 0 ? [a, b, c, d] as const : [b, a, d, c] as const));
        k.color(WHITE).bar(d, c, 0.038, 0.038, 5);
      }
      const b0 = pt(i, -1, 0.12), b1 = pt(i, 1, 0.12), b2 = pt(i + 1, 1, 0.12), b3 = pt(i + 1, -1, 0.12);
      k.color(0x9a805c).quad(b3, b2, b1, b0).quad(b0, b1, b2, b3);
    }
    // Transom & three wooden thwarts.
    k.color(hullColor).box([1.05, 0.62, 0.06], [0, 0.34, -1.7]);
    k.color(0xc8ad82);
    for (const z of [-1.05, -0.05, 0.92]) k.box([1.22 - Math.abs(z) * 0.2, 0.055, 0.28], [0, 0.44, z]);
    // Crossed wooden oars resting inside.
    for (const s of [-1, 1]) {
      k.color(WOOD).bar([s * 0.35, 0.52, -1.2], [-s * 0.38, 0.64, 1.05], 0.024, 0.024, 5);
      k.color(WHITE).box([0.16, 0.03, 0.56], [-s * 0.42, 0.65, 1.25], [0, s * 0.28, 0]);
    }
  },
};

/** Steel harbor channel buoy with lattice cage, bell and glowing beacon top. */
const buoy: Model = {
  view: 280,
  glow: true,
  sways: 0.35,
  build(k, variant) {
    const paint = variant % 2 === 0 ? 0xd43828 : 0x249658;
    // Broad floating drum base.
    k.color(paint).bar([0, -0.35, 0], [0, 0.85, 0], 0.78, 0.84, 14);
    k.color(WHITE).bar([0, 0.85, 0], [0, 1.02, 0], 0.86, 0.78, 14);
    // 4-legged tapered lattice cage.
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const b = ((i + 1) / 4) * Math.PI * 2 + Math.PI / 4;
      const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      k.color(paint).bar([ca * 0.56, 0.95, sa * 0.56], [ca * 0.24, 2.85, sa * 0.24], 0.04, 0.032, 6);
      k.bar([ca * 0.44, 1.65, sa * 0.44], [cb * 0.44, 1.65, sb * 0.44], 0.025, 0.025, 4);
      k.bar([ca * 0.32, 2.35, sa * 0.32], [cb * 0.32, 2.35, sb * 0.32], 0.025, 0.025, 4);
    }
    // Hanging brass bell and top platform.
    k.color(0xd8a832).add(new ConeGeometry(0.18, 0.26, 10), new Matrix4().makeTranslation(0, 2.05, 0));
    k.color(paint).bar([0, 2.82, 0], [0, 2.94, 0], 0.32, 0.32, 10);
    // Glowing beacon lens.
    k.color(variant % 2 === 0 ? 0xffaa44 : 0x88ffaa, 1.75).bar([0, 2.94, 0], [0, 3.26, 0], 0.14, 0.14, 10);
    k.color(paint).add(new ConeGeometry(0.2, 0.16, 10), new Matrix4().makeTranslation(0, 3.34, 0));
  },
};

export const ISLAND_NATURE_MODELS: Record<string, Model> = {
  palm_tall: palmTall,
  palm_bent: palmBent,
  palm_cluster: palmCluster,
  rock_arch: rockArch,
  crab,
  seagulls,
  tiki_torch: tikiTorch,
  umbrella,
  surfboard_rack: surfboardRack,
  rowboat,
  buoy,
};
