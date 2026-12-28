/** Ancient stone landmarks for Lost Temple: stepped pyramid, heads, columns, arches, serpent, waterfall and torches. */
import { ConeGeometry, Matrix4, SphereGeometry } from 'three';
import { Kit, type P3 } from '../kit.ts';
import type { Model } from '../places.ts';
import { noise2 } from '../rand.ts';

const STONE = 0x767a68;
const STONE_DARK = 0x565c4e;
const STONE_WARM = 0x87836c;
const MOSS = 0x3b662e;
const MOSS_BRIGHT = 0x4f7f38;
const VINE = 0x2a5422;
const CLIFF = 0x484d42;
const WATER_DEEP = 0x62b8c4;
const WATER_BRIGHT = 0xc8f2f8;
const FOAM = 0xe8ffff;
const FLAME = 0xff9826;
const FLAME_HOT = 0xffe46b;

const ball = (k: Kit, at: P3, scale: P3, w = 10, h = 7): void => {
  k.add(new SphereGeometry(1, w, h), new Matrix4().makeScale(...scale).setPosition(...at));
};

const cone = (k: Kit, r: number, h: number, at: P3, sides = 6, rotX = 0, rotZ = 0): void => {
  const m = new Matrix4().makeRotationZ(rotZ).multiply(new Matrix4().makeRotationX(rotX)).setPosition(...at);
  k.add(new ConeGeometry(r, h, sides, 1), m);
};

/** Stepped stone flight along +Z or rotated around Y. */
function stairFlight(k: Kit, width: number, steps: number, z0: number, z1: number, y0: number, y1: number, rotY: number): void {
  const s = new Kit();
  const dz = (z1 - z0) / steps;
  const dy = (y1 - y0) / steps;
  for (let i = 0; i < steps; i++) {
    const shade = 0.88 + 0.16 * noise2(i * 1.3, rotY, 4);
    const z = z0 + (i + 0.5) * dz;
    const top = y0 + (i + 1) * dy;
    s.color(STONE_WARM, shade).box([width, Math.max(0.5, dy + 0.6), Math.abs(dz) + 0.45], [0, top - Math.max(0.5, dy + 0.6) / 2, z]);
  }
  // Sloped stone balustrades flanking the flight.
  const len = Math.hypot(z1 - z0, y1 - y0);
  const pitch = Math.atan2(y1 - y0, z0 - z1);
  const mz = (z0 + z1) / 2;
  const my = (y0 + y1) / 2 + 0.45;
  for (const side of [-1, 1]) {
    s.color(STONE_DARK, 0.95).box([0.85, 1.05, len + 0.8], [side * (width / 2 + 0.42), my, mz], [pitch, 0, 0]);
    s.color(MOSS, 0.9).box([0.92, 0.22, len * 0.45], [side * (width / 2 + 0.42), my + 0.56, mz], [pitch, 0, 0]);
    // Carved footing block at the base of each balustrade.
    s.color(STONE, 0.92).box([1.25, 1.5, 1.45], [side * (width / 2 + 0.45), y0 + 0.55, z0 + 0.5]);
  }
  k.add(s.build(), rotY ? new Matrix4().makeRotationY(rotY) : undefined);
}

export const temple: Model = {
  view: 950,
  glow: true,
  build(k, variant) {
    const baseStone = variant % 2 ? STONE_WARM : STONE;
    const tiers: readonly (readonly [size: number, y0: number, y1: number])[] = [
      [32, -0.8, 3.0],
      [27.2, 3.0, 6.6],
      [22.6, 6.6, 10.1],
      [18.2, 10.1, 13.5],
      [14.0, 13.5, 16.7],
      [10.4, 16.7, 19.8],
      [7.8, 19.8, 21.6],
    ];
    for (let i = 0; i < tiers.length; i++) {
      const [w, y0, y1] = tiers[i]!;
      const h = y1 - y0;
      const cy = (y0 + y1) / 2;
      k.color(baseStone, 0.88 + 0.03 * i).box([w, h, w], [0, cy, 0]);
      // Overhanging cornice molding and moss rim.
      k.color(STONE_DARK, 0.95).box([w + 0.55, 0.42, w + 0.55], [0, y1 - 0.18, 0]);
      k.color(i % 2 ? MOSS : MOSS_BRIGHT, 0.92).box([w - 0.6, 0.24, w - 0.6], [0, y1 + 0.08, 0]);
      // Corner buttresses for strong silhouette from afar.
      const c = w / 2 - 0.35;
      for (const sx of [-1, 1]) for (const sz of [-1, 1])
        k.color(STONE_DARK, 0.9).box([1.35, h + 0.15, 1.35], [sx * c, cy, sz * c]);
    }
    // Grand front staircase (+Z) and three narrower ceremonial flights.
    stairFlight(k, 7.6, 18, 17.6, 4.0, -0.6, 21.6, 0);
    for (const rot of [Math.PI / 2, Math.PI, -Math.PI / 2])
      stairFlight(k, 4.8, 12, 16.6, 4.2, -0.5, 21.6, rot);

    // Summit sanctuary chamber and perforated roof comb reaching 28.5 m.
    k.color(baseStone, 0.96).box([6.6, 4.0, 5.8], [0, 23.6, -0.3]);
    k.color(0x161a14).box([2.2, 2.9, 0.35], [0, 23.1, 2.55]);
    k.color(STONE_WARM).box([3.2, 0.65, 0.8], [0, 24.85, 2.65]);
    k.color(STONE_DARK).box([7.3, 0.75, 6.5], [0, 25.8, -0.3]);
    k.color(MOSS).box([6.8, 0.3, 6.0], [0, 26.25, -0.3]);
    // Stepped roof comb (cresteria) visible over the canopy.
    k.color(baseStone, 1.02).box([5.0, 1.2, 1.3], [0, 26.8, -0.4]).box([3.4, 1.1, 1.1], [0, 27.95, -0.4]);
    for (const x of [-1.7, 0, 1.7]) k.color(STONE_WARM).box([0.75, 1.5, 0.9], [x, 27.4, -0.4]);
    // Glowing summit braziers flanking the sanctuary doorway.
    for (const x of [-2.7, 2.7]) {
      k.color(STONE_DARK).bar([x, 21.6, 3.1], [x, 22.9, 3.1], 0.42, 0.55, 6);
      cone(k.color(FLAME, 1.45), 0.48, 1.3, [x, 23.5, 3.1], 6);
      cone(k.color(FLAME_HOT, 1.6), 0.25, 0.9, [x, 23.6, 3.1], 5);
    }
  },
};

export const stoneHead: Model = {
  view: 340,
  build(k, variant) {
    const tone = [STONE, STONE_WARM, 0x6c7263][variant % 3]!;
    // Mossy base slab anchored into the ground.
    k.color(STONE_DARK).box([2.7, 0.75, 2.5], [0, 0.0, 0]);
    k.color(MOSS).box([2.5, 0.18, 2.3], [0, 0.42, 0]);
    // Sculpted monolithic head mass.
    ball(k.color(tone, 0.96), [0, 1.85, 0], [1.28, 1.48, 1.18], 12, 8);
    // Heavy flat jaw and chin block.
    k.color(tone, 0.92).box([1.85, 0.95, 1.65], [0, 0.92, 0.18]);
    // Carved ceremonial helmet / brow band.
    k.color(STONE_DARK, 0.95).box([2.55, 0.52, 2.25], [0, 2.68, 0.08]);
    k.color(MOSS_BRIGHT, 0.9).box([2.2, 0.28, 1.9], [0, 3.22, -0.05]);
    k.color(tone, 1.04).box([0.65, 0.65, 0.45], [0, 2.85, 1.12]);
    // Brow ridge, deep eye sockets, eyeballs.
    k.color(tone, 0.98).box([1.9, 0.34, 0.48], [0, 2.32, 1.04]);
    for (const s of [-1, 1]) {
      k.color(0x2d3228).box([0.56, 0.32, 0.24], [s * 0.5, 2.02, 1.04]);
      k.color(tone, 0.85).box([0.34, 0.2, 0.28], [s * 0.5, 2.02, 1.07]);
      // Ear spools.
      k.color(STONE_DARK).bar([s * 1.18, 1.72, -0.05], [s * 1.46, 1.72, -0.05], 0.38, 0.36, 8);
      k.color(tone, 0.9).bar([s * 1.42, 1.72, -0.05], [s * 1.5, 1.72, -0.05], 0.2, 0.2, 6);
    }
    // Broad nose and full carved lips.
    k.color(tone, 1.02).box([0.46, 0.72, 0.48], [0, 1.66, 1.14]).box([0.78, 0.32, 0.4], [0, 1.4, 1.15]);
    k.color(STONE_DARK).box([1.05, 0.26, 0.34], [0, 0.98, 1.08]);
    k.color(tone, 0.95).box([0.96, 0.14, 0.36], [0, 1.08, 1.1]).box([0.86, 0.14, 0.34], [0, 0.88, 1.09]);
    // Extra crest block on variant 1.
    if (variant % 3 === 1) k.color(STONE_WARM).box([1.3, 0.55, 0.9], [0, 3.45, 0.1]);
  },
};

function flutedDrum(k: Kit, a: P3, b: P3, r: number, tone: number): void {
  k.color(tone).bar(a, b, r, r * 0.97, 10);
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const upright = Math.abs(dy) > Math.hypot(dx, dz);
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const ox = upright ? Math.cos(ang) * r * 0.95 : 0;
    const oy = upright ? 0 : Math.sin(ang) * r * 0.95;
    const oz = upright ? Math.sin(ang) * r * 0.95 : Math.cos(ang) * r * 0.95;
    k.color(tone, 0.84).bar([a[0] + ox, a[1] + oy, a[2] + oz], [b[0] + ox, b[1] + oy, b[2] + oz], r * 0.16, r * 0.15, 4, true);
  }
}

export const column: Model = {
  view: 300,
  build(k, variant) {
    const v = variant % 3;
    if (v === 1) {
      // Fallen broken column drums lying along the ground.
      flutedDrum(k, [-0.08, 0.42, -2.1], [0.05, 0.46, -0.45], 0.56, STONE);
      flutedDrum(k, [0.12, 0.45, -0.15], [-0.06, 0.43, 1.35], 0.55, STONE_WARM);
      flutedDrum(k, [-0.28, 0.36, 1.55], [0.35, 0.38, 2.25], 0.5, STONE_DARK);
      k.color(MOSS).box([0.85, 0.18, 1.5], [0, 0.96, -1.2]).box([0.75, 0.16, 1.3], [0.04, 0.95, 0.6]);
      k.color(STONE_DARK).box([1.3, 0.35, 1.3], [0, 0.0, -2.25]);
      return;
    }
    if (v === 2) {
      // Ruined twin shafts on a weathered plinth with carved collars and fallen block.
      k.color(STONE_DARK).box([3.2, 0.65, 1.75], [0, 0.05, 0]).box([2.8, 0.25, 1.45], [0, 0.44, 0]);
      flutedDrum(k, [-0.85, 0.52, 0], [-0.82, 3.7, 0.05], 0.48, STONE);
      flutedDrum(k, [0.85, 0.52, 0], [0.9, 2.45, -0.05], 0.48, STONE_WARM);
      k.color(STONE_DARK).box([1.15, 0.24, 1.15], [-0.85, 0.64, 0]).box([1.15, 0.24, 1.15], [0.85, 0.64, 0]);
      k.color(STONE_WARM).box([0.9, 0.55, 0.85], [0.15, 0.22, 1.15], [0.1, 0.4, -0.08]);
      k.color(MOSS_BRIGHT).box([0.9, 0.24, 0.9], [-0.82, 3.75, 0.05]).box([0.85, 0.22, 0.85], [0.9, 2.5, -0.05]);
      return;
    }
    // Tall broken pillar with stepped pedestal, carved collar and a fallen drum beside it.
    k.color(STONE_DARK).box([1.95, 0.55, 1.95], [0, -0.05, 0]).box([1.55, 0.4, 1.55], [0, 0.42, 0]).box([1.3, 0.24, 1.3], [0, 0.72, 0]);
    flutedDrum(k, [0, 0.8, 0], [0, 4.75, 0], 0.6, STONE);
    // Jagged broken top stones and moss cap.
    k.color(STONE_WARM).box([0.75, 0.45, 0.6], [-0.18, 4.9, 0.12], [0.2, 0.3, -0.15]);
    k.color(MOSS).box([1.0, 0.2, 0.95], [0.08, 4.82, -0.05]);
    // Fallen drum and broken cap stone leaning beside the base.
    flutedDrum(k, [1.05, 0.32, 0.25], [2.25, 0.4, 0.85], 0.48, STONE_WARM);
    k.color(STONE_DARK).box([0.85, 0.48, 0.85], [-1.2, 0.18, 0.6], [0.15, 0.3, 0.2]);
  },
};

export const arch: Model = {
  view: 380,
  build(k, variant) {
    const tone = variant % 2 ? STONE_WARM : STONE;
    // Two heavy stepped piers with open 4.0 m span between them.
    for (const s of [-1, 1]) {
      k.color(STONE_DARK).box([2.1, 0.9, 2.3], [s * 2.9, 0.05, 0]);
      k.color(tone, 0.95).box([1.75, 4.2, 2.0], [s * 2.9, 2.55, 0]);
      // Stepped Mayan corbel shoulders.
      k.color(STONE_DARK, 0.92).box([2.1, 0.55, 2.15], [s * 2.6, 4.7, 0]);
      k.color(tone, 0.9).box([2.2, 0.5, 2.1], [s * 2.1, 5.15, 0]);
      // Carved relief band on each pier.
      k.color(STONE_WARM, 0.88).box([1.9, 0.38, 2.15], [s * 2.9, 3.3, 0]);
    }
    // Massive lintel and stepped roof cornice.
    k.color(tone, 1.0).box([7.8, 1.05, 2.25], [0, 5.75, 0]);
    k.color(STONE_DARK).box([8.2, 0.42, 2.45], [0, 6.42, 0]);
    k.color(MOSS).box([7.4, 0.26, 2.1], [0, 6.72, 0]);
    for (const x of [-2.4, -0.7, 1.1, 2.6])
      k.color(tone, 0.92).box([0.9, 0.55 + Math.abs(x) * 0.1, 0.9], [x, 6.9, 0]);
    // Hanging jungle vines draped across the arch opening and piers.
    for (let i = 0; i < 11; i++) {
      const x = -3.4 + i * 0.68;
      const drop = i > 2 && i < 8 ? 1.1 + (i % 3) * 0.35 : 2.8 + (i % 2) * 1.4;
      const z = (i % 2 ? 1 : -1) * 1.05;
      k.color(VINE, 0.9 + (i % 3) * 0.08).bar([x, 6.5, z], [x + (i % 2 ? 0.18 : -0.15), 6.5 - drop, z * 1.04], 0.055, 0.03, 4);
      k.color(MOSS_BRIGHT).box([0.28, 0.22, 0.14], [x + 0.08, 6.5 - drop * 0.55, z * 1.06], [0.2, i * 0.7, 0.3]);
      k.color(MOSS).box([0.24, 0.18, 0.12], [x - 0.06, 6.5 - drop * 0.85, z * 1.06], [-0.2, i * 0.9, -0.2]);
    }
  },
};

export const snakeStatue: Model = {
  view: 400,
  glow: true,
  build(k, variant) {
    const body = variant % 2 ? 0x67725c : STONE;
    // Terraced stone altar plinth.
    k.color(STONE_DARK).box([4.5, 0.75, 5.4], [0, 0.0, 0]).box([3.9, 0.45, 4.7], [0, 0.55, 0]);
    k.color(MOSS).box([3.7, 0.16, 4.5], [0, 0.82, 0]);
    // Coiled stone serpent body rising from tail to reared neck.
    const spine: readonly (readonly [x: number, y: number, z: number, r: number])[] = [
      [-1.1, 1.05, -1.8, 0.28], [0.4, 1.1, -1.9, 0.38], [1.45, 1.15, -1.0, 0.46],
      [1.35, 1.2, 0.55, 0.5], [0.1, 1.25, 1.4, 0.52], [-1.3, 1.35, 0.85, 0.52],
      [-1.4, 1.55, -0.55, 0.5], [-0.35, 1.75, -1.25, 0.5], [0.75, 1.95, -0.65, 0.48],
      [0.6, 2.25, 0.4, 0.46], [0.0, 2.65, 0.75, 0.46], [0.0, 3.1, 1.05, 0.44],
    ];
    for (let i = 0; i + 1 < spine.length; i++) {
      const a = spine[i]!, b = spine[i + 1]!;
      k.color(body, 0.86 + (i % 2) * 0.1).bar([a[0], a[1], a[2]], [b[0], b[1], b[2]], a[3], b[3], 8);
      // Carved stone dorsal scale ridge along the coil.
      k.color(STONE_WARM, 0.92).box([0.24, 0.28, 0.36], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + a[3] * 0.85, (a[2] + b[2]) / 2]);
    }
    // Feathered serpent stone collar/ruff around the raised neck.
    for (let i = 0; i < 9; i++) {
      const ang = -1.35 + (i / 8) * 2.7;
      k.color(i % 2 ? STONE_WARM : MOSS_BRIGHT)
        .box([0.28, 0.95, 0.16], [Math.sin(ang) * 0.72, 3.15 + Math.cos(ang) * 0.42, 0.85], [0.25, 0, -ang]);
    }
    // Sculpted open-jawed serpent head facing +Z.
    k.color(body, 1.02).box([1.15, 0.58, 1.45], [0, 3.35, 1.65], [-0.08, 0, 0]);
    k.color(STONE_DARK).box([0.92, 0.26, 1.25], [0, 2.78, 1.62], [0.28, 0, 0]);
    k.color(0x22261e).box([0.76, 0.34, 0.8], [0, 3.04, 1.55]);
    // Carved stone fangs and glowing emerald eyes.
    for (const s of [-1, 1]) {
      cone(k.color(0xe4e0cc), 0.08, 0.36, [s * 0.3, 3.02, 2.18], 4, Math.PI, 0);
      k.color(0x52ff92, 1.55).box([0.22, 0.18, 0.22], [s * 0.52, 3.42, 1.9]);
      k.color(STONE_DARK).box([0.32, 0.12, 0.42], [s * 0.46, 3.6, 1.88]);
    }
  },
};

export const waterfall: Model = {
  view: 680,
  glow: true,
  turns: {
    at: [0, 1.35, 2.2],
    axis: 'x',
    rate: 2.8,
    build(k) {
      // Churning whitewater spray & foam arcs rolling continuously at the plunge pool.
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const y = Math.cos(a) * 1.05;
        const z = Math.sin(a) * 1.05;
        const x = ((i % 3) - 1) * 3.1;
        k.color(i % 2 ? FOAM : WATER_BRIGHT, 1.18).box([3.4, 0.36, 0.55], [x, y, z], [a, 0, 0]);
        k.color(FOAM, 1.25).box([1.4, 0.22, 0.28], [x + (i % 2 ? 1.1 : -1.1), y * 1.18, z * 1.18], [a + 0.3, 0, 0]);
      }
    },
  },
  build(k, variant) {
    // Flanking dark mossy cliff rock shoulders framing the falling water curtain.
    for (const s of [-1, 1]) {
      k.color(CLIFF, 0.92).box([4.2, 21.2, 6.2], [s * 7.2, 9.8, -1.0]);
      k.color(CLIFF, 0.84).box([3.0, 14.5, 4.8], [s * 5.6, 6.6, 0.4]);
      k.color(MOSS, 0.95).box([3.8, 0.9, 5.4], [s * 7.0, 20.6, -0.8]);
      // Stepped cliff ledges with hanging moss.
      for (const h of [5.5, 11.2, 16.4]) {
        k.color(CLIFF, 1.04).box([2.6, 1.5, 3.2], [s * 5.2, h, 0.9]);
        k.color(MOSS_BRIGHT).box([2.4, 0.35, 2.8], [s * 5.2, h + 0.82, 0.95]);
      }
    }
    // Dark rock backing behind the water sheet and overhanging mossy crest lip.
    k.color(CLIFF, 0.72).box([11.4, 21.0, 3.0], [0, 9.7, -1.6]);
    k.color(STONE_DARK).box([13.6, 1.8, 3.6], [0, 20.2, 0.2]);
    k.color(MOSS).box([12.8, 0.5, 3.2], [0, 21.2, 0.1]);
    // Multi-layered falling water curtains (9.6 m wide, 20.2 m high).
    const cols = 7;
    for (let i = 0; i < cols; i++) {
      const x = -4.3 + (i / (cols - 1)) * 8.6;
      const w = 1.55 + (i % 2) * 0.25;
      const zOut = 0.8 + Math.sin(i * 1.4 + variant) * 0.22;
      k.color(i % 2 ? WATER_DEEP : WATER_BRIGHT, 1.05).box([w, 20.0, 0.45], [x, 9.8, zOut], [0.06, 0, 0]);
      // Bright foam streak ribbons along the fall.
      k.color(FOAM, 1.2).box([w * 0.42, 19.6, 0.22], [x + 0.12, 9.7, zOut + 0.32], [0.06, 0, 0]);
    }
    // Plunge pool splash boulders and white mist banks at the foot.
    for (let i = 0; i < 8; i++) {
      const x = -5.2 + i * 1.48;
      ball(k.color(FOAM, 1.15), [x, 0.35 + (i % 2) * 0.25, 1.8 + (i % 3) * 0.35], [1.15, 0.65, 0.95], 7, 5);
    }
    for (const [bx, bz, r] of [[-5.6, 2.2, 1.2], [5.8, 2.0, 1.3], [-4.2, 3.1, 0.85], [4.5, 3.0, 0.9]] as const) {
      ball(k.color(CLIFF, 0.88), [bx, 0.3, bz], [r, r * 0.72, r * 0.9], 7, 5);
    }
  },
};

export const torch: Model = {
  view: 280,
  glow: true,
  turns: {
    at: [0, 2.38, 0],
    axis: 'y',
    rate: 3.4,
    build(k) {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const r = 0.08 + (i % 2) * 0.06;
        const h = 0.52 + (i % 3) * 0.16;
        cone(k.color(i % 2 ? FLAME_HOT : FLAME, 1.55), 0.11, h, [Math.cos(a) * r, h * 0.32, Math.sin(a) * r], 5, 0.14 * Math.sin(a), -0.14 * Math.cos(a));
      }
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        k.color(FLAME_HOT, 1.7).box([0.06, 0.09, 0.06], [Math.cos(a) * 0.24, 0.55 + i * 0.14, Math.sin(a) * 0.24]);
      }
    },
  },
  build(k, variant) {
    // Mossy stone pedestal base.
    k.color(STONE_DARK).box([0.78, 0.48, 0.78], [0, 0.0, 0]).box([0.56, 0.28, 0.56], [0, 0.36, 0]);
    k.color(MOSS).box([0.62, 0.1, 0.62], [0, 0.52, 0]);
    // Four lashed wooden/stone tripod shafts rising to the fire basket.
    const shaft = variant % 2 ? 0x6a5032 : STONE;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      k.color(shaft, 0.92).bar([Math.cos(a) * 0.22, 0.35, Math.sin(a) * 0.22], [Math.cos(a) * 0.14, 2.05, Math.sin(a) * 0.14], 0.06, 0.05, 5);
    }
    // Iron/stone fire bowl and glowing ember bed.
    k.color(0x3a3d38).bar([0, 1.9, 0], [0, 2.18, 0], 0.18, 0.38, 8);
    k.color(0x22201e).bar([0, 2.14, 0], [0, 2.24, 0], 0.32, 0.32, 8);
    // Warm steady inner flame core.
    cone(k.color(FLAME, 1.5), 0.24, 0.62, [0, 2.48, 0], 6);
    cone(k.color(FLAME_HOT, 1.65), 0.13, 0.42, [0, 2.52, 0], 5);
  },
};
