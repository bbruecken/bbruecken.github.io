/** Landmarks and buildings for Missouri: Silver Arch, paddle-wheel riverboat, red barn, windmill, water tower, silo, covered bridge, farmhouse, doghouse and caboose. */
import { ConeGeometry, Matrix4, SphereGeometry, TorusGeometry } from 'three';
import { Kit, type P3 } from '../kit.ts';
import type { Model } from '../places.ts';

const RED = 0xa22c20;
const WHITE = 0xeeeae0;
const CREAM = 0xe2d9c4;
const WOOD = 0x8a6d4b;
const WOOD_DARK = 0x5c4630;
const SLATE = 0x4b4f56;
const TIN = 0xb8c0c6;
const STEEL = 0x707880;
const DARK = 0x24272b;
const GLASS = 0x2d3f4e;
const STONE = 0x8e8b82;
const BRICK = 0x8e4232;

const ball = (k: Kit, at: P3, r: P3, w = 10, h = 6) =>
  k.add(new SphereGeometry(1, w, h), new Matrix4().makeScale(...r).setPosition(...at));

/** Iconic 60 m stainless-steel catenary arch on the far skyline with plaza base. */
const silverArch: Model = {
  view: 1100,
  build(k) {
    // Broad concrete plaza pedestal grounding the legs.
    k.color(STONE).box([64, 1.4, 14], [0, -0.1, 0]);
    k.color(0x9e9b92).box([58, 0.4, 10], [0, 0.75, 0]);

    // Inverted catenary profile: span 56 m (-28..+28), peak 60 m, triangular-ribbed steel tube.
    const segs = 28;
    const span = 28;
    const high = 60;
    const at = (t: number): [number, number, number] => {
      const u = (t - 0.5) * 2; // -1..+1
      const x = u * span;
      // Smooth catenary-like curve using cosh approximation via exp.
      const kC = 2.05;
      const ch = (v: number) => 0.5 * (Math.exp(v) + Math.exp(-v));
      const y = high * (1 - (ch(kC * u) - 1) / (ch(kC) - 1));
      const r = 1.65 + 2.4 * u * u; // wider at footings, sleeker at apex
      return [x, y, r];
    };
    for (let i = 0; i < segs; i++) {
      const [x0, y0, r0] = at(i / segs);
      const [x1, y1, r1] = at((i + 1) / segs);
      const bright = i % 2 === 0 ? 0xdde3e8 : 0xc6ced6;
      k.color(bright).bar([x0, y0, 0], [x1, y1, 0], r0, r1, 6);
      // Inner gleam ridge for crisp silhouette at 500 m.
      k.color(0xf0f4f8).bar([x0, y0 - 0.4, 0.55], [x1, y1 - 0.4, 0.55], r0 * 0.45, r1 * 0.45, 4);
    }
    // Viewing windows slit right at the apex.
    k.color(DARK).box([4.2, 0.55, 3.6], [0, high - 0.2, 0]);
  },
};

/** Classic Missouri sternwheeler paddle-wheel riverboat with turning red paddle wheel. */
const riverboat: Model = {
  view: 560,
  build(k) {
    // Broad flat-bottomed river hull (length 26 m, beam 8 m).
    k.color(0x3a2a22).box([8.0, 1.8, 22.0], [0, 0.5, 1.0]);
    k.color(0x4c362a)
      .add(new ConeGeometry(4.4, 5.5, 4, 1), new Matrix4().makeRotationY(Math.PI / 4).premultiply(new Matrix4().makeRotationX(Math.PI / 2)).premultiply(new Matrix4().makeScale(1.25, 0.32, 1)).setPosition(0, 0.7, 14.5));
    // Main white timber deck with red trim rail.
    k.color(WHITE).box([8.6, 0.35, 25.0], [0, 1.55, 1.0]);
    k.color(RED).box([8.7, 0.22, 25.2], [0, 1.8, 1.0]);
    // Lower cargo cabin & colonnade posts.
    k.color(CREAM).box([6.6, 2.5, 17.5], [0, 2.95, 1.2]);
    for (const s of [-1, 1]) {
      for (let z = -8; z <= 10; z += 3.0) {
        k.color(WHITE).bar([s * 4.1, 1.7, z], [s * 4.1, 4.3, z], 0.09, 0.09, 6);
      }
      for (let z = -6; z <= 8; z += 2.8) {
        k.color(GLASS).box([0.1, 1.1, 1.3], [s * 3.33, 3.1, z]);
      }
    }
    // Second passenger deck & ornate upper salon.
    k.color(WHITE).box([8.2, 0.32, 22.0], [0, 4.35, 1.2]);
    k.color(RED).box([8.3, 0.18, 22.2], [0, 4.6, 1.2]);
    k.color(WHITE).box([5.8, 2.4, 14.5], [0, 5.7, 1.4]);
    for (const s of [-1, 1]) {
      for (let z = -6.5; z <= 8.5; z += 2.5) {
        k.color(WHITE).bar([s * 3.85, 4.5, z], [s * 3.85, 6.95, z], 0.08, 0.08, 5);
      }
      for (let z = -4.5; z <= 6.5; z += 2.2) {
        k.color(0xf8cf68).box([0.1, 1.0, 1.1], [s * 2.94, 5.8, z]);
      }
    }
    // Hurricane deck & elevated Texas pilot house.
    k.color(WHITE).box([7.4, 0.28, 17.5], [0, 7.05, 1.4]);
    k.color(RED).box([7.5, 0.16, 17.7], [0, 7.26, 1.4]);
    k.color(WHITE).box([3.4, 2.3, 4.2], [0, 8.35, 4.6]);
    k.color(GLASS).box([3.48, 0.95, 3.4], [0, 8.7, 4.8]);
    k.color(SLATE).box([3.9, 0.24, 4.7], [0, 9.6, 4.6]);
    // Twin tall black smokestacks with gilded feathered crowns.
    for (const sx of [-1.85, 1.85]) {
      k.color(DARK).bar([sx, 6.8, 7.4], [sx, 14.2, 7.4], 0.44, 0.38, 10);
      k.color(0xd8a832).bar([sx, 13.7, 7.4], [sx, 14.5, 7.4], 0.42, 0.62, 10);
    }
    // Stern paddle-wheel support arms reaching aft to z = -12.6.
    for (const sx of [-3.4, 3.4]) {
      k.color(WOOD_DARK).bar([sx, 1.6, -9.5], [sx, 2.8, -12.8], 0.22, 0.18, 6);
    }
    // Bow gangplank & bunting flagstaff.
    k.color(WOOD).box([1.8, 0.16, 5.2], [0, 2.4, 14.0], [-0.28, 0, 0]);
    k.color(WHITE).bar([0, 1.7, 15.8], [0, 6.0, 15.8], 0.06, 0.04, 6);
    k.color(RED).box([0.08, 0.85, 1.5], [0, 5.4, 15.0]);
  },
  turns: {
    at: [0, 2.8, -12.8],
    axis: 'x',
    rate: 2.2,
    build(k) {
      // Big red stern paddle wheel rotating around X.
      k.color(DARK).bar([-3.4, 0, 0], [3.4, 0, 0], 0.24, 0.24, 8);
      for (const sx of [-2.8, 0, 2.8]) {
        k.color(RED).add(new TorusGeometry(2.35, 0.11, 5, 16), new Matrix4().makeRotationY(Math.PI / 2).setPosition(sx, 0, 0));
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const y = Math.sin(a) * 2.4;
        const z = Math.cos(a) * 2.4;
        k.color(RED).box([6.2, 0.44, 0.12], [0, y, z], [a, 0, 0]);
        for (const sx of [-2.8, 2.8]) {
          k.color(WOOD_DARK).bar([sx, 0, 0], [sx, y, z], 0.07, 0.07, 5);
        }
      }
    },
  },
};

/** Classic Missouri gambrel-roof red barn with white X-braced doors and twin cupolas. */
const redBarn: Model = {
  view: 460,
  build(k) {
    // Stone foundation, main walls and gambrel gable walls.
    k.color(STONE).box([11.4, 1.0, 17.4], [0, 0.0, 0]);
    k.color(RED).box([11.0, 4.8, 17.0], [0, 2.8, 0]);
    // Gambrel upper body & pitched slate roof slopes.
    k.color(RED).box([8.4, 2.6, 16.9], [0, 6.4, 0]).box([4.2, 1.8, 16.8], [0, 8.2, 0]);
    for (const s of [-1, 1]) {
      k.color(SLATE)
        .box([3.9, 0.22, 18.0], [s * 4.85, 6.2, 0], [0, 0, -s * 0.96])
        .box([4.6, 0.22, 18.0], [s * 2.1, 8.55, 0], [0, 0, -s * 0.42]);
      // White corner trim & side windows.
      for (const z of [-8.5, 8.5]) k.color(WHITE).box([0.28, 5.0, 0.28], [s * 5.5, 2.8, z]);
      for (let z = -6; z <= 6; z += 3.0) {
        k.color(WHITE).box([0.12, 1.05, 1.05], [s * 5.54, 2.7, z]);
        k.color(GLASS).box([0.15, 0.82, 0.82], [s * 5.55, 2.7, z]);
      }
    }
    // Front & back X-braced sliding barn doors + hayloft doors.
    for (const s of [-1, 1]) {
      const z = s * 8.56;
      k.color(RED, 0.82).box([4.4, 3.8, 0.12], [0, 2.2, z]);
      k.color(WHITE);
      for (const x of [-2.2, 0, 2.2]) k.box([0.18, 3.8, 0.18], [x, 2.2, z]);
      for (const y of [0.35, 4.05]) k.box([4.5, 0.18, 0.18], [0, y, z]);
      for (const x of [-1.1, 1.1]) for (const d of [-1, 1]) k.box([0.14, 4.0, 0.16], [x, 2.2, z], [0, 0, d * 0.52]);
      // Hayloft window & overhanging hay hood.
      k.color(WHITE).box([1.9, 1.9, 0.14], [0, 6.4, z]);
      k.color(DARK).box([1.55, 1.55, 0.18], [0, 6.4, z]);
    }
    // Twin roof cupolas & weathervane.
    for (const z of [-4.0, 4.0]) {
      k.color(WHITE).box([1.4, 1.4, 1.4], [0, 9.8, z]);
      k.color(DARK).box([1.46, 0.72, 0.76], [0, 9.9, z]).box([0.76, 0.72, 1.46], [0, 9.9, z]);
      k.color(SLATE).add(new ConeGeometry(1.25, 0.95, 4, 1), new Matrix4().makeRotationY(Math.PI / 4).setPosition(0, 10.95, z));
    }
    k.color(DARK).bar([0, 11.4, 4.0], [0, 12.5, 4.0], 0.04, 0.03, 5).box([1.0, 0.08, 0.08], [0, 12.1, 4.0]);
  },
};

/** Steel lattice farm windmill with wooden deck, red tail vane and spinning wheel. */
const windmill: Model = {
  view: 420,
  build(k) {
    const h = 11.2;
    const w = (y: number) => 1.35 * (1 - y / h) + 0.15;
    k.color(STONE).box([3.2, 0.6, 3.2], [0, -0.1, 0]);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      k.color(STEEL).bar([sx * w(0), -0.3, sz * w(0)], [sx * 0.16, h, sz * 0.16], 0.06, 0.04, 5, true);
    }
    for (let i = 0; i < 6; i++) {
      const y0 = 0.4 + i * 1.75;
      const y1 = y0 + 1.75;
      const a = w(y0), b = w(y1);
      k.color(0x8a9298);
      for (const s of [-1, 1]) {
        k.bar([-a, y0, s * a], [b, y1, s * b], 0.025, 0.025, 4, true);
        k.bar([s * a, y0, -a], [s * b, y1, b], 0.025, 0.025, 4, true);
        k.bar([-b, y1, s * b], [b, y1, s * b], 0.03, 0.03, 4, true);
        k.bar([s * b, y1, -b], [s * b, y1, b], 0.03, 0.03, 4, true);
      }
    }
    k.color(WOOD).box([1.6, 0.12, 1.6], [0, h - 1.0, 0]);
    k.color(STEEL).bar([0, 0, 0], [0, h, 0], 0.045, 0.045, 5, true).box([0.45, 0.45, 1.2], [0, h + 0.1, 0.1]);
    k.bar([0, h + 0.1, -0.4], [0, h + 0.1, -2.7], 0.045, 0.04, 5);
    k.color(RED).box([0.08, 1.25, 1.4], [0, h + 0.15, -2.4]);
  },
  turns: {
    at: [0, 11.3, 0.78],
    axis: 'z',
    rate: 1.9,
    build(k) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const m = new Matrix4().makeRotationZ(a);
        const blade = new Kit();
        blade.color(i % 4 === 0 ? RED : TIN).box([0.34, 1.55, 0.05], [0, 1.15, 0], [0, 0.3, 0]);
        k.add(blade.build(), m);
      }
      k.color(STEEL)
        .add(new TorusGeometry(0.7, 0.03, 4, 16))
        .add(new TorusGeometry(1.65, 0.035, 4, 20));
      ball(k.color(RED), [0, 0, 0.06], [0.22, 0.22, 0.22], 8, 5);
    },
  },
};

/** Tall steel-legged Missouri town water tower visible from across the fairground. */
const waterTower: Model = {
  view: 560,
  build(k) {
    const y = 18.5;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const b = ((i + 1) / 6) * Math.PI * 2;
      const cx = Math.cos(a), cz = Math.sin(a);
      k.color(STONE).box([1.1, 0.9, 1.1], [cx * 5.2, -0.2, cz * 5.2]);
      k.color(0xc8d4dc).bar([cx * 5.2, 0, cz * 5.2], [cx * 4.2, y, cz * 4.2], 0.28, 0.24, 6);
      for (const h of [6.5, 13.0]) {
        const r = 5.2 - (h / y) * 1.0;
        k.color(STEEL).bar([cx * r, h, cz * r], [Math.cos(b) * r, h, Math.sin(b) * r], 0.1, 0.1, 4, true);
      }
    }
    // Central riser pipe & rounded cylindrical tank.
    k.color(0xb8c6ce).bar([0, -0.5, 0], [0, y, 0], 0.72, 0.72, 8);
    k.color(0xd8e2e8).bar([0, y, 0], [0, y + 6.2, 0], 4.8, 4.8, 18);
    ball(k.color(0xcad6de), [0, y, 0], [4.8, 2.2, 4.8], 16, 6);
    k.color(0x285680).bar([0, y + 2.3, 0], [0, y + 3.5, 0], 4.86, 4.86, 18, true);
    k.color(0x98aebc).add(new ConeGeometry(5.05, 3.2, 18), new Matrix4().makeTranslation(0, y + 7.8, 0));
    k.color(STEEL).add(new TorusGeometry(5.35, 0.08, 4, 18), new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, y + 0.5, 0));
    k.bar([0, y + 9.2, 0], [0, y + 10.6, 0], 0.06, 0.03, 5);
  },
};

/** Ribbed farm grain silo with domed silver cap, side unloader chute and ladder. */
const grainSilo: Model = {
  view: 420,
  build(k) {
    const r = 2.8, high = 16.0;
    k.color(STONE).bar([0, -0.5, 0], [0, 0.5, 0], r + 0.25, r + 0.2, 14);
    for (let i = 0; i < 10; i++) {
      const y = 0.4 + i * 1.56;
      k.color(0xbeb9ad, i % 2 === 0 ? 1.0 : 0.94).bar([0, y, 0], [0, y + 1.56, 0], r, r, 16, true);
      k.color(STEEL).bar([0, y + 1.48, 0], [0, y + 1.56, 0], r + 0.05, r + 0.05, 16, true);
    }
    k.color(TIN).add(
      new SphereGeometry(r + 0.06, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2),
      new Matrix4().makeScale(1, 0.85, 1).setPosition(0, high, 0),
    );
    k.color(0x9a9890).box([1.1, high + 0.4, 0.8], [0, high / 2, r + 0.12]);
    k.color(DARK).box([0.6, 0.6, 0.14], [0, high - 0.8, r + 0.56]);
    for (const sx of [-0.24, 0.24]) k.color(STEEL).bar([sx, 0.2, r + 0.6], [sx, high, r + 0.6], 0.03, 0.03, 4);
    for (let y = 1.0; y < high; y += 0.9) k.bar([-0.24, y, r + 0.6], [0.24, y, r + 0.6], 0.022, 0.022, 3);
  },
};

/** Old weathered-red wooden covered bridge spanning a 21 m clear lane: origin sits at +10.5 m beside the lane. */
const coveredBridge: Model = {
  view: 420,
  build(k) {
    // Two stone abutments & timber side walls at x = 0 and x = -21; lane rides between x = -2.5 and -18.5.
    const span = 21;
    const long = 26;
    for (const x of [0, -span]) {
      k.color(STONE).box([2.8, 1.4, long + 1.2], [x, 0.2, 0]);
      // Heavy timber vertical posts & horizontal plates along the side walls.
      k.color(WOOD_DARK).box([0.55, 0.45, long], [x, 1.1, 0]).box([0.55, 0.45, long], [x, 6.9, 0]);
      // Weathered red exterior barn-board siding with open viewing windows along mid-height.
      k.color(RED, 0.9).box([0.36, 3.0, long], [x, 2.5, 0]).box([0.36, 1.4, long], [x, 6.3, 0]);
      for (let i = -3; i <= 3; i++) {
        const z = i * 4.0;
        k.color(WOOD_DARK).box([0.48, 6.2, 0.48], [x, 3.9, z]);
        if (i < 3) {
          k.color(WOOD).bar([x, 1.2, z], [x, 6.8, z + 4.0], 0.14, 0.14, 5);
          k.bar([x, 6.8, z], [x, 1.2, z + 4.0], 0.14, 0.14, 5);
        }
      }
    }
    // Overhead heavy timber cross-beams at y = 7.0 m (well above bike & rider!).
    for (let i = -3; i <= 3; i++) {
      const z = i * 4.0;
      k.color(WOOD_DARK).box([span + 1.2, 0.48, 0.42], [-span / 2, 7.05, z]);
      for (const [sx, s] of [[0, -1], [-span, 1]] as const) {
        k.bar([sx, 5.4, z], [sx + s * 1.9, 7.0, z], 0.14, 0.14, 5);
      }
    }
    // Pitched shingle roof & classic red gable portals at both ends.
    const midX = -span / 2;
    k.color(SLATE)
      .box([12.2, 0.28, long + 1.8], [midX + 5.6, 8.7, 0], [0, 0, -0.32])
      .box([12.2, 0.28, long + 1.8], [midX - 5.6, 8.7, 0], [0, 0, 0.32]);
    k.color(WOOD_DARK).box([0.5, 0.5, long + 2.0], [midX, 10.55, 0]);
    for (const z of [-long / 2, long / 2]) {
      k.color(RED).box([span + 0.6, 1.5, 0.36], [midX, 7.85, z]).box([12.0, 1.4, 0.36], [midX, 9.2, z]);
      k.color(WHITE).box([span + 1.2, 0.26, 0.42], [midX, 7.0, z]);
    }
  },
};

/** Classic Missouri white clapboard farmhouse with full front porch and green shutters. */
const farmhouse: Model = {
  view: 400,
  build(k) {
    const GREEN = 0x2f5a38;
    k.color(STONE).box([8.4, 1.0, 10.0], [0, 0.0, 0]);
    k.color(WHITE).box([8.0, 5.4, 9.6], [0, 3.1, 0]);
    // Pitched gable roof & upper gable triangles.
    k.color(WHITE).box([5.4, 1.6, 9.5], [0, 6.4, 0]).box([2.6, 1.1, 9.4], [0, 7.6, 0]);
    for (const s of [-1, 1]) {
      k.color(SLATE).box([5.4, 0.2, 10.4], [s * 2.3, 6.95, 0], [0, 0, -s * 0.58]);
      // Side windows with green shutters.
      for (const z of [-2.6, 0, 2.6]) {
        for (const y of [2.0, 4.4]) {
          k.color(GLASS).box([0.1, 1.2, 0.9], [s * 4.04, y, z]);
          k.color(GREEN).box([0.08, 1.24, 0.32], [s * 4.05, y, z - 0.62]).box([0.08, 1.24, 0.32], [s * 4.05, y, z + 0.62]);
        }
      }
    }
    // Front door & upstairs windows.
    k.color(RED).box([1.1, 2.1, 0.14], [0, 1.55, 4.84]);
    for (const x of [-2.4, 2.4]) {
      for (const y of [1.9, 4.4]) {
        k.color(GLASS).box([0.95, 1.25, 0.1], [x, y, 4.84]);
        k.color(GREEN).box([0.32, 1.28, 0.08], [x - 0.65, y, 4.85]).box([0.32, 1.28, 0.08], [x + 0.65, y, 4.85]);
      }
    }
    // Wrap-around front porch deck, posts, rail, steps and sloped roof.
    k.color(WOOD).box([8.4, 0.38, 2.8], [0, 0.45, 6.2]).box([2.4, 0.24, 0.9], [0, 0.14, 7.9]);
    for (const x of [-3.9, -1.4, 1.4, 3.9]) k.color(WHITE).box([0.18, 2.6, 0.18], [x, 1.85, 7.4]);
    for (const x of [-2.65, 2.65]) {
      k.color(WHITE).box([2.5, 0.1, 0.1], [x, 1.3, 7.4]).box([2.5, 0.1, 0.1], [x, 0.85, 7.4]);
    }
    k.color(SLATE).box([8.8, 0.16, 3.2], [0, 3.3, 6.3], [0.2, 0, 0]);
    // Brick chimney.
    k.color(BRICK).box([0.85, 3.0, 0.85], [1.9, 8.2, -1.8]);
    k.color(STONE).box([0.98, 0.18, 0.98], [1.9, 9.75, -1.8]);
  },
};

/** Barn-sized giant wooden doghouse for the giant puppy, with arched doorway and giant bone plaque. */
const doghouse: Model = {
  view: 460,
  build(k) {
    // Timber floor deck (12 m wide x 15 m long).
    k.color(WOOD_DARK).box([12.6, 0.9, 15.6], [0, 0.05, 0]);
    // Warm cedar side walls and rear wall.
    k.color(WOOD)
      .box([1.2, 6.2, 14.6], [-5.4, 3.5, 0])
      .box([1.2, 6.2, 14.6], [5.4, 3.5, 0])
      .box([11.8, 6.2, 1.0], [0, 3.5, -6.8]);
    // Front wall framing a huge arched dark doorway.
    k.color(WOOD)
      .box([3.2, 6.2, 1.0], [-4.4, 3.5, 6.8])
      .box([3.2, 6.2, 1.0], [4.4, 3.5, 6.8])
      .box([11.8, 2.2, 1.0], [0, 7.2, 6.8]);
    k.color(DARK).box([8.8, 6.2, 12.6], [0, 3.5, -0.2]);
    // Decorative white arched doorway trim.
    k.color(WHITE)
      .box([0.45, 5.2, 1.15], [-2.85, 3.0, 6.85])
      .box([0.45, 5.2, 1.15], [2.85, 3.0, 6.85])
      .add(new TorusGeometry(2.85, 0.28, 5, 14, Math.PI), new Matrix4().makeTranslation(0, 5.2, 7.28));
    // Pitched red-shingle roof + front gable.
    k.color(WOOD).box([8.0, 2.2, 14.4], [0, 7.8, 0]).box([3.8, 1.5, 14.2], [0, 9.4, 0]);
    for (const s of [-1, 1]) {
      k.color(RED, 0.92).box([8.0, 0.34, 16.6], [s * 3.5, 8.4, 0], [0, 0, -s * 0.62]);
      k.color(WHITE).box([8.1, 0.22, 0.34], [s * 3.5, 8.2, 8.3], [0, 0, -s * 0.62]);
    }
    k.color(RED, 0.78).box([0.7, 0.55, 16.8], [0, 10.95, 0]);
    // Giant cream bone plaque mounted over the doorway.
    k.color(CREAM).box([4.2, 0.85, 0.36], [0, 8.6, 7.42]);
    for (const sx of [-2.1, 2.1]) for (const sy of [-0.4, 0.4]) {
      ball(k.color(CREAM), [sx, 8.6 + sy, 7.42], [0.58, 0.55, 0.32], 8, 5);
    }
  },
};

/** Vintage red railway caboose on timber ties & steel rails with raised lookout cupola. */
const caboose: Model = {
  view: 380,
  build(k) {
    // Timber railway ties and parallel steel rails underneath.
    for (let z = -6.8; z <= 6.8; z += 1.1) k.color(WOOD_DARK).box([2.8, 0.16, 0.24], [0, -0.02, z]);
    for (const sx of [-0.78, 0.78]) k.color(STEEL).box([0.1, 0.16, 15.0], [sx, 0.12, 0]);
    // Twin 4-wheel bogie trucks.
    for (const tz of [-3.6, 3.6]) {
      k.color(DARK).box([2.1, 0.42, 2.4], [0, 0.62, tz]);
      for (const sx of [-0.88, 0.88]) {
        for (const dz of [-0.85, 0.85]) {
          k.color(STEEL).bar([sx - 0.1, 0.52, tz + dz], [sx + 0.1, 0.52, tz + dz], 0.4, 0.4, 10);
        }
      }
    }
    // Underframe & end platforms with iron handrails.
    k.color(DARK).box([2.9, 0.28, 12.2], [0, 1.05, 0]);
    for (const sz of [-5.8, 5.8]) {
      k.color(DARK).box([2.8, 0.12, 0.12], [0, 2.1, sz]);
      for (const sx of [-1.32, -0.45, 0.45, 1.32]) k.bar([sx, 1.1, sz], [sx, 2.12, sz], 0.035, 0.035, 5);
    }
    // Classic red wooden caboose body with cream stripe and windows.
    k.color(RED).box([2.95, 2.55, 9.4], [0, 2.45, 0]);
    k.color(CREAM).box([3.0, 0.22, 9.45], [0, 1.75, 0]);
    for (const s of [-1, 1]) {
      for (const z of [-3.0, 0, 3.0]) {
        k.color(WHITE).box([0.08, 0.92, 0.88], [s * 1.49, 2.65, z]);
        k.color(GLASS).box([0.11, 0.74, 0.7], [s * 1.5, 2.65, z]);
      }
    }
    // Arched overhang roof + raised lookout cupola + stove stack.
    k.color(SLATE).box([3.2, 0.26, 11.6], [0, 3.82, 0]);
    k.color(RED).box([2.7, 1.15, 3.4], [0, 4.48, -0.2]);
    k.color(SLATE).box([3.0, 0.22, 3.8], [0, 5.15, -0.2]);
    for (const z of [-1.92, 1.52]) {
      for (const sx of [-0.6, 0.6]) k.color(GLASS).box([0.62, 0.56, 0.08], [sx, 4.55, z]);
    }
    for (const s of [-1, 1]) k.color(GLASS).box([0.08, 0.56, 1.4], [s * 1.37, 4.55, -0.2]);
    k.color(DARK).bar([0.6, 3.8, 3.2], [0.6, 5.3, 3.2], 0.12, 0.1, 7);
  },
};

export const BUILDING_MODELS: Record<string, Model> = {
  silverArch,
  riverboat,
  redBarn,
  windmill,
  waterTower,
  grainSilo,
  coveredBridge,
  farmhouse,
  doghouse,
  caboose,
};
