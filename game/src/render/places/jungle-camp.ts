/** Explorers' camp and river crossing models: log bridge, safari tent, expedition jeep, dugout canoe and roped crates. */
import { Matrix4 } from 'three';
import { Kit, type P3 } from '../kit.ts';
import type { Model } from '../places.ts';
import { noise2 } from '../rand.ts';

const WOOD = 0x76593a;
const WOOD_DARK = 0x4f3a24;
const ROPE = 0xc2a672;
const CANVAS = 0xcab98e;
const OLIVE = 0x52603c;
const METAL = 0x363a3e;
const RUBBER = 0x1d1e20;
const GLASS = 0x30424c;

/** Deck height of the log bridge above the gully floor at its center, m. */
export const BRIDGE_DECK_Y = 2.6;

export const logBridge: Model = {
  view: 380,
  build(k) {
    const deckTop = BRIDGE_DECK_Y;
    const halfLen = 12.2;
    const halfWide = 6.0;
    // Four heavy longitudinal bearer logs under the deck.
    for (const x of [-4.6, -1.6, 1.6, 4.6]) {
      k.color(WOOD_DARK, 0.94).bar([x, deckTop - 0.44, -halfLen], [x, deckTop - 0.44, halfLen], 0.24, 0.24, 6);
    }
    // Twenty-eight round weathered cross-logs forming the rideable surface flush at deckTop.
    const count = 28;
    const logR = 0.22;
    for (let i = 0; i < count; i++) {
      const z = -11.4 + (i / (count - 1)) * 22.8;
      const shade = 0.84 + 0.26 * noise2(i * 1.9, 2.3, 9);
      k.color(WOOD, shade).bar([-halfWide, deckTop - logR, z], [halfWide, deckTop - logR, z], logR, logR, 6);
    }
    // Timber edge curbs, handrail posts and sagged rope railings outside the lane.
    for (const s of [-1, 1]) {
      const ex = s * (halfWide + 0.18);
      k.color(WOOD_DARK, 1.02).bar([ex, deckTop + 0.14, -11.5], [ex, deckTop + 0.14, 11.5], 0.16, 0.16, 6);
      const posts = [-10.5, -6.3, -2.1, 2.1, 6.3, 10.5];
      for (const z of posts) {
        k.color(WOOD_DARK).bar([ex + s * 0.18, deckTop - 0.4, z], [ex + s * 0.18, deckTop + 1.18, z], 0.11, 0.09, 5);
        k.color(ROPE).bar([ex + s * 0.18, deckTop + 0.96, z], [ex + s * 0.18, deckTop + 1.06, z], 0.13, 0.13, 5);
      }
      for (let i = 0; i + 1 < posts.length; i++) {
        const z0 = posts[i]!, z1 = posts[i + 1]!, zm = (z0 + z1) / 2;
        k.color(ROPE, 0.95)
          .bar([ex + s * 0.18, deckTop + 1.02, z0], [ex + s * 0.18, deckTop + 0.88, zm], 0.045, 0.045, 4, true)
          .bar([ex + s * 0.18, deckTop + 0.88, zm], [ex + s * 0.18, deckTop + 1.02, z1], 0.045, 0.045, 4, true)
          .bar([ex + s * 0.18, deckTop + 0.56, z0], [ex + s * 0.18, deckTop + 0.48, zm], 0.035, 0.035, 4, true)
          .bar([ex + s * 0.18, deckTop + 0.48, zm], [ex + s * 0.18, deckTop + 0.56, z1], 0.035, 0.035, 4, true);
      }
    }
    // Timber support bents and stone footings at the gully shoulders (leaving the middle gully clear underneath).
    for (const sz of [-1, 1]) {
      const z = sz * 8.6;
      k.color(WOOD_DARK, 0.88).bar([-5.6, deckTop - 0.65, z], [5.6, deckTop - 0.65, z], 0.22, 0.22, 6);
      for (const x of [-5.2, -2.6, 2.6, 5.2]) {
        k.color(WOOD_DARK, 0.92).bar([x, -0.6, z], [x, deckTop - 0.5, z], 0.22, 0.19, 6);
      }
      // Diagonal X-bracing between outer pairs of pilings.
      for (const sx of [-1, 1]) {
        k.color(WOOD, 0.85)
          .bar([sx * 5.2, 0.1, z], [sx * 2.6, deckTop - 0.7, z], 0.1, 0.1, 4, true)
          .bar([sx * 2.6, 0.1, z], [sx * 5.2, deckTop - 0.7, z], 0.1, 0.1, 4, true);
      }
      k.color(0x646a5a).box([12.6, 0.9, 1.5], [0, -0.15, sz * 11.4]);
    }
  },
};

export const campTent: Model = {
  view: 300,
  glow: true,
  build(k, variant) {
    const cloth = [CANVAS, 0x7e8a62, 0xd4c6a4][variant % 3]!;
    const trim = 0x5c4c34;
    // Groundsheet base.
    k.color(0x464838).box([3.65, 0.18, 5.1], [0, 0.0, 0]);
    // Side walls (double-sided) and back wall.
    for (const s of [-1, 1]) {
      k.color(cloth, 0.92)
        .box([0.1, 1.48, 4.9], [s * 1.78, 0.78, 0])
        .box([0.12, 0.65, 1.4], [s * 1.82, 0.92, 0]);
      // Sloped pitched roof panels + extended sun-fly overhang.
      k.color(cloth, 1.02).box([2.25, 0.09, 5.6], [s * 1.02, 2.08, 0.1], [0, 0, -s * 0.56]);
      // Rolled-back front entry flaps.
      k.color(cloth, 0.86).bar([s * 1.55, 0.1, 2.48], [s * 1.05, 2.02, 2.48], 0.18, 0.14, 6);
      // Guy ropes and ground stakes.
      for (const z of [-2.3, 0, 2.3]) {
        k.color(ROPE).bar([s * 1.98, 1.48, z], [s * 2.85, -0.15, z], 0.022, 0.022, 3, true);
        k.color(WOOD_DARK).bar([s * 2.85, -0.15, z], [s * 2.9, 0.25, z], 0.035, 0.025, 4);
      }
    }
    // Back gable and dark open interior.
    k.color(cloth, 0.85).box([3.55, 1.5, 0.1], [0, 0.78, -2.45]);
    k.color(cloth, 0.9).quad([-1.78, 1.48, -2.45], [1.78, 1.48, -2.45], [0, 2.7, -2.45], [0, 2.7, -2.45]);
    k.color(cloth, 0.65).quad([1.78, 1.48, -2.43], [-1.78, 1.48, -2.43], [0, 2.7, -2.43], [0, 2.7, -2.43]);
    // Wooden ridge pole and upright awning poles.
    k.color(WOOD_DARK).bar([0, 2.66, -2.65], [0, 2.66, 2.9], 0.065, 0.065, 6);
    for (const z of [-2.55, 2.8]) k.color(WOOD_DARK).bar([0, -0.15, z], [0, 2.72, z], 0.06, 0.055, 6);
    // Expedition field cot, wooden map table, and glowing warm lantern inside.
    k.color(trim).box([0.85, 0.42, 1.95], [-1.05, 0.34, -0.8]);
    k.color(WOOD).box([1.15, 0.08, 0.8], [0.85, 0.78, 0.2]);
    for (const dx of [-0.5, 0.5]) for (const dz of [-0.32, 0.32])
      k.color(WOOD_DARK).bar([0.85 + dx, 0.05, 0.2 + dz], [0.85 + dx, 0.78, 0.2 + dz], 0.03, 0.03, 4);
    k.color(0xffe078, 1.55).bar([0, 2.15, 1.4], [0, 2.48, 1.4], 0.12, 0.1, 7);
    k.color(METAL).bar([0, 2.48, 1.4], [0, 2.68, 1.4], 0.03, 0.03, 4);
  },
};

function knobbyWheel(k: Kit, x: number, y: number, z: number, r: number, w: number, rotY = 0): void {
  const g = new Kit();
  g.color(RUBBER).bar([-w / 2, 0, 0], [w / 2, 0, 0], r, r, 14);
  g.color(0x888c82).bar([-w / 2 - 0.02, 0, 0], [w / 2 + 0.02, 0, 0], r * 0.55, r * 0.55, 10);
  g.color(METAL).bar([-w / 2 - 0.04, 0, 0], [w / 2 + 0.04, 0, 0], r * 0.2, r * 0.2, 6);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    g.color(0x282a2c).box([w * 0.94, 0.06, 0.09], [0, Math.sin(a) * r, Math.cos(a) * r], [-a, 0, 0]);
  }
  k.add(g.build(), new Matrix4().makeRotationY(rotY).setPosition(x, y, z));
}

export const jeep: Model = {
  view: 320,
  glow: true,
  build(k, variant) {
    const paint = [OLIVE, 0xb88b48, 0x566c74][variant % 3]!;
    // Four off-road tires and rear spare wheel.
    for (const s of [-1, 1]) for (const z of [-1.35, 1.38]) knobbyWheel(k, s * 0.86, 0.42, z, 0.44, 0.3);
    knobbyWheel(k, 0, 0.95, -2.26, 0.4, 0.26, Math.PI / 2);
    // Undercarriage chassis and axles.
    k.color(METAL).box([1.3, 0.22, 3.9], [0, 0.56, 0]);
    for (const z of [-1.35, 1.38]) k.color(METAL).bar([-0.85, 0.42, z], [0.85, 0.42, z], 0.065, 0.065, 6);
    // Lower body tub, hood, flared fenders.
    k.color(paint).box([1.74, 0.58, 4.12], [0, 0.94, 0.02]);
    k.color(paint, 1.04).box([1.36, 0.36, 1.48], [0, 1.32, 1.32]);
    for (const s of [-1, 1]) {
      k.color(paint, 0.88).box([0.32, 0.14, 1.05], [s * 0.86, 1.02, 1.38]).box([0.32, 0.14, 1.05], [s * 0.86, 1.02, -1.35]);
      // Side steps.
      k.color(METAL).box([0.22, 0.06, 1.45], [s * 0.94, 0.52, 0.0]);
    }
    // Radiator grille, bullbar, winch and glowing round headlights.
    k.color(paint, 0.8).box([1.38, 0.55, 0.08], [0, 1.15, 2.08]);
    for (let i = -2; i <= 2; i++) k.color(0x1e2022).box([0.08, 0.4, 0.1], [i * 0.18, 1.15, 2.09]);
    for (const s of [-1, 1]) k.color(0xfff4d0, 1.5).bar([s * 0.54, 1.2, 2.06], [s * 0.54, 1.2, 2.16], 0.11, 0.11, 8);
    k.color(METAL).box([1.88, 0.16, 0.16], [0, 0.72, 2.22]).box([1.2, 0.1, 0.1], [0, 1.32, 2.28]);
    for (const s of [-1, 1]) k.color(METAL).bar([s * 0.58, 0.72, 2.24], [s * 0.58, 1.34, 2.26], 0.045, 0.045, 5);
    k.color(0x666a6e).bar([-0.24, 0.84, 2.22], [0.24, 0.84, 2.22], 0.1, 0.1, 8);
    // Windshield frame, glass, roll cage and canvas safari top.
    k.color(paint, 0.96).box([1.62, 0.66, 0.08], [0, 1.62, 0.54], [-0.22, 0, 0]);
    k.color(GLASS).box([1.42, 0.5, 0.1], [0, 1.62, 0.55], [-0.22, 0, 0]);
    for (const s of [-1, 1]) {
      k.color(METAL).bar([s * 0.76, 1.22, -0.45], [s * 0.72, 1.94, -0.45], 0.04, 0.04, 5)
        .bar([s * 0.76, 1.22, -1.9], [s * 0.72, 1.94, -1.9], 0.04, 0.04, 5)
        .bar([s * 0.72, 1.94, 0.45], [s * 0.72, 1.94, -1.9], 0.04, 0.04, 5);
    }
    k.color(CANVAS, 0.96).box([1.56, 0.1, 2.45], [0, 1.98, -0.72]);
    // Seats, steering wheel, rear cargo crate and red fuel jerrycan.
    for (const s of [-1, 1]) k.color(0x5a4834).box([0.52, 0.56, 0.48], [s * 0.42, 1.28, -0.18]);
    k.color(0xa82820).box([0.36, 0.48, 0.22], [0.58, 1.22, -1.92]);
    k.color(WOOD).box([0.85, 0.42, 0.72], [-0.22, 1.38, -1.35]);
  },
};

export const canoe: Model = {
  view: 260,
  build(k, variant) {
    const hull = variant % 2 ? 0x6c4c2c : 0x5c3e24;
    const inner = 0x866642;
    const rows = 8;
    const pt = (i: number, s: number, y: number): P3 => {
      const t = i / rows;
      const arch = Math.sin(t * Math.PI);
      const w = 0.52 * Math.sqrt(Math.max(0.01, arch)) * (y > 0.25 ? 1 : 0.62);
      const rocker = 0.22 * (2 * t - 1) * (2 * t - 1);
      return [s * w, y - 0.06 + rocker, -2.45 + 4.9 * t];
    };
    for (let i = 0; i < rows; i++) {
      for (const s of [-1, 1]) {
        const out = [pt(i, s, 0.04), pt(i + 1, s, 0.04), pt(i + 1, s, 0.48), pt(i, s, 0.48)] as const;
        k.color(hull, 0.9 + (i % 2) * 0.08).quad(...(s < 0 ? out : [out[1], out[0], out[3], out[2]] as const));
        k.color(inner, 0.9).quad(...(s > 0 ? out : [out[1], out[0], out[3], out[2]] as const));
        // Gunwale rim rails.
        k.color(WOOD_DARK).bar(pt(i, s, 0.48), pt(i + 1, s, 0.48), 0.036, 0.036, 4);
      }
      const fl = [pt(i, -1, 0.1), pt(i, 1, 0.1), pt(i + 1, 1, 0.1), pt(i + 1, -1, 0.1)] as const;
      k.color(inner, 0.82).quad(fl[3], fl[2], fl[1], fl[0]);
      k.color(hull, 0.78).quad(fl[0], fl[1], fl[2], fl[3]);
    }
    // Three carved wooden seat thwarts.
    for (const z of [-1.15, 0.0, 1.15]) {
      const w = z === 0 ? 0.96 : 0.78;
      k.color(WOOD).box([w, 0.055, 0.24], [0, 0.36, z]);
    }
    // Resting carved paddle and coiled rope inside the dugout.
    k.color(0x9e7d52).bar([-0.34, 0.52, -0.95], [0.22, 0.56, 0.95], 0.025, 0.025, 5);
    k.color(WOOD).box([0.18, 0.03, 0.58], [0.3, 0.56, 1.24], [0, 0.28, 0]);
    k.color(ROPE).bar([0, 0.14, -1.62], [0, 0.25, -1.62], 0.18, 0.16, 8);
  },
};

function woodCrate(k: Kit, x: number, y: number, z: number, sx: number, sy: number, sz: number, rotY: number, shade: number): void {
  const c = new Kit();
  c.color(WOOD, shade).box([sx, sy, sz], [0, 0, 0]);
  // Corner framing battens.
  for (const dx of [-1, 1]) for (const dz of [-1, 1])
    c.color(WOOD_DARK, shade).box([0.09, sy + 0.02, 0.09], [dx * (sx / 2 - 0.03), 0, dz * (sz / 2 - 0.03)]);
  for (const dy of [-1, 1]) {
    c.color(WOOD_DARK, shade).box([sx + 0.03, 0.08, 0.08], [0, dy * (sy / 2 - 0.03), sz / 2])
      .box([sx + 0.03, 0.08, 0.08], [0, dy * (sy / 2 - 0.03), -sz / 2]);
  }
  // Criss-crossed binding ropes around the crate.
  c.color(ROPE).box([sx + 0.06, 0.055, 0.055], [0, 0, sz / 2 + 0.01]).box([sx + 0.06, 0.055, 0.055], [0, 0, -sz / 2 - 0.01]);
  c.color(ROPE).box([0.055, sy + 0.06, sz + 0.06], [0, 0, 0]);
  k.add(c.build(), new Matrix4().makeRotationY(rotY).setPosition(x, y, z));
}

export const crates: Model = {
  view: 240,
  build(k, variant) {
    // Low pallet base so it sits cleanly on uneven jungle ground.
    k.color(WOOD_DARK).box([2.25, 0.24, 1.85], [0, 0.0, 0]);
    // Three stacked expedition crates with rope lashings.
    woodCrate(k, -0.45, 0.56, 0.12, 1.05, 0.88, 0.92, 0.08, 1.0);
    woodCrate(k, 0.58, 0.48, -0.15, 0.86, 0.72, 0.82, -0.14, 0.92);
    woodCrate(k, -0.12, 1.24, 0.04, 0.76, 0.58, 0.7, 0.24 + variant * 0.18, 1.06);
    // Steel expedition supply drum and draped canvas tarp corner.
    k.color(variant % 2 ? 0x3b6644 : 0x8e3b26).bar([0.74, 0.1, 0.56], [0.74, 1.02, 0.56], 0.3, 0.3, 10);
    k.color(METAL).bar([0.74, 0.42, 0.56], [0.74, 0.47, 0.56], 0.315, 0.315, 10);
    k.color(CANVAS, 0.92).box([0.95, 0.08, 0.85], [-0.42, 1.03, 0.16], [0.06, 0.12, -0.05]);
    // Coiled climbing rope resting beside the top crate.
    k.color(ROPE, 1.05).bar([0.52, 0.84, -0.18], [0.52, 0.98, -0.18], 0.24, 0.22, 8);
  },
};
