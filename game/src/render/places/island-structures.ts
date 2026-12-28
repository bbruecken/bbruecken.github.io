/** Palm Island hero landmarks, boats and structures: lighthouse, sailboat, shipwreck, beach hut, cabana, lifeguard tower, pier, fish market, seaplane. */
import { ConeGeometry, Matrix4, SphereGeometry, TorusGeometry } from 'three';
import { Kit, type P3 } from '../kit.ts';
import type { Model } from '../places.ts';
import { noise2 } from '../rand.ts';

const WHITE = 0xf2eee4;
const RED = 0xc83428;
const CORAL = 0xe85a38;
const NAVY = 0x224a78;
const TEAL = 0x1ea4b8;
const GOLD = 0xf0be2e;
const WOOD = 0x94704a;
const WEATHERED = 0x7a6550;
const DARK_WOOD = 0x523b26;
const THATCH = 0xc9a45c;
const THATCH_DARK = 0xa88442;
const IRON = 0x262b30;
const GLASS = 0x2a4558;

const ball = (k: Kit, at: P3, r: P3, w = 8, h = 6): Kit =>
  k.add(new SphereGeometry(1, w, h), new Matrix4().makeScale(...r).setPosition(...at));

/** Iconic 25 m striped coastal lighthouse with keeper's cottage and rotating lantern beam. */
const lighthouse: Model = {
  view: 950,
  glow: true,
  build(k) {
    // Stone plinth & base ring.
    k.color(0x8a867c).bar([0, -1.2, 0], [0, 1.6, 0], 3.55, 3.35, 18);
    // 8 bold red-and-white tapered tower bands up to y = 20.8.
    for (let i = 0; i < 8; i++) {
      const y0 = 1.6 + i * 2.4, y1 = y0 + 2.4;
      const r0 = 3.25 - i * 0.145, r1 = r0 - 0.145;
      k.color(i % 2 === 0 ? WHITE : RED).bar([0, y0, 0], [0, y1, 0], r0, r1, 18, true);
    }
    // Small deep-set tower windows spiralling up the shaft.
    for (let i = 0; i < 4; i++) {
      const a = 0.4 + i * 1.4, y = 5.4 + i * 3.8, r = 2.95 - i * 0.22;
      k.color(IRON).box([0.52, 0.85, 0.16], [Math.sin(a) * r, y, Math.cos(a) * r], [0, a, 0]);
      k.color(0xfff0b0, 1.3).box([0.36, 0.65, 0.18], [Math.sin(a) * (r + 0.02), y, Math.cos(a) * (r + 0.02)], [0, a, 0]);
    }
    // Corbelled stone gallery & iron balcony railing.
    k.color(0x7c7a74).bar([0, 20.6, 0], [0, 21.3, 0], 2.1, 2.55, 18);
    k.color(IRON).bar([0, 21.3, 0], [0, 21.65, 0], 2.6, 2.6, 18);
    k.add(new TorusGeometry(2.5, 0.055, 6, 20), new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 22.55, 0));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      k.color(IRON).bar([Math.cos(a) * 2.5, 21.6, Math.sin(a) * 2.5], [Math.cos(a) * 2.5, 22.58, Math.sin(a) * 2.5], 0.035, 0.035, 5);
    }
    // Glass lantern room with glowing core and red cupola dome.
    k.color(0xfff6be, 1.65).bar([0, 21.65, 0], [0, 23.95, 0], 1.55, 1.55, 14);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      k.color(IRON).bar([Math.cos(a) * 1.62, 21.65, Math.sin(a) * 1.62], [Math.cos(a) * 1.62, 24.0, Math.sin(a) * 1.62], 0.05, 0.05, 5);
    }
    k.color(RED).add(new ConeGeometry(2.05, 2.1, 14), new Matrix4().makeTranslation(0, 25.0, 0));
    ball(k.color(GOLD), [0, 26.2, 0], [0.24, 0.24, 0.24], 8, 6);
    k.color(IRON).bar([0, 26.2, 0], [0, 27.3, 0], 0.04, 0.015, 5);

    // Keeper's cottage attached on -Z side (matches LIGHTHOUSE_PARTS at z = -5.2).
    k.color(0x88847a).box([6.2, 1.0, 5.0], [0, 0.1, -5.2]);
    k.color(WHITE).box([6.0, 3.0, 4.8], [0, 2.0, -5.2]);
    k.color(RED).box([6.6, 0.24, 2.9], [0, 4.15, -6.4], [0.46, 0, 0]).box([6.6, 0.24, 2.9], [0, 4.15, -4.0], [-0.46, 0, 0]);
    k.color(RED).box([6.0, 1.15, 0.3], [0, 4.1, -7.55]).box([0.65, 2.1, 0.65], [1.9, 4.6, -5.8]);
    // Door and lighted windows.
    k.color(RED).box([1.05, 2.1, 0.12], [0, 1.55, -7.62]);
    for (const x of [-1.8, 1.8]) k.color(0xfff0b0, 1.25).box([0.95, 1.05, 0.12], [x, 2.2, -7.62]);
    for (const x of [-3.02, 3.02]) k.color(0xfff0b0, 1.25).box([0.12, 1.05, 1.1], [x, 2.2, -5.2]);
  },
  turns: {
    at: [0, 22.8, 0],
    axis: 'y',
    rate: 1.25,
    build(k) {
      // Fresnel lens block plus twin sweeping light cones.
      k.color(0xfffce0, 2.0).box([1.1, 1.15, 2.6], [0, 0, 0]);
      k.color(0xfff8c8, 1.7).add(new ConeGeometry(1.15, 7.5, 10, 1, true), new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0, 5.0));
      k.color(0xfff8c8, 1.7).add(new ConeGeometry(1.15, 7.5, 10, 1, true), new Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, 0, -5.0));
    },
  },
};

/** Tropical sloop sailboat with shaped hull, cabin, mast, boom, billowing mainsail and jib; sways gently in the harbor. */
const sailboat: Model = {
  view: 440,
  sways: 0.55,
  build(k, variant) {
    const stripe = [NAVY, RED, TEAL][variant % 3]!;
    const rows = 9;
    const pt = (i: number, side: number, y: number): P3 => {
      const t = i / rows;
      const beam = 1.32 * Math.pow(Math.sin(Math.PI * (0.12 + 0.88 * (1 - t))), 0.6);
      const flare = y > 0.7 ? 1 : 0.62;
      return [side * beam * flare, y + 0.35 * t * t, -4.0 + 8.2 * t];
    };
    for (let i = 0; i < rows; i++) {
      for (const s of [-1, 1] as const) {
        const a = pt(i, s, 0.0), b = pt(i + 1, s, 0.0), c = pt(i + 1, s, 1.15), d = pt(i, s, 1.15);
        k.color(WHITE).quad(...(s < 0 ? [a, b, c, d] as const : [b, a, d, c] as const));
        k.color(stripe).quad(...(s < 0
          ? [pt(i, s, 0.78), pt(i + 1, s, 0.78), pt(i + 1, s, 1.02), pt(i, s, 1.02)] as const
          : [pt(i + 1, s, 0.78), pt(i, s, 0.78), pt(i, s, 1.02), pt(i + 1, s, 1.02)] as const));
      }
      const d0 = pt(i, -1, 1.12), d1 = pt(i, 1, 1.12), d2 = pt(i + 1, 1, 1.12), d3 = pt(i + 1, -1, 1.12);
      k.color(0xdcc69c).quad(d3, d2, d1, d0);
    }
    // Transom, cabin coachroof, portholes and stern helm wheel.
    k.color(WHITE).box([1.75, 1.1, 0.14], [0, 0.56, -4.0]);
    k.color(WHITE).box([1.45, 0.62, 2.7], [0, 1.42, 0.3]);
    k.color(GLASS).box([1.5, 0.24, 1.9], [0, 1.48, 0.4]);
    k.color(0x523b26).bar([0, 1.1, -2.7], [0, 1.68, -2.7], 0.08, 0.07, 6);
    k.color(GOLD).add(new TorusGeometry(0.32, 0.03, 5, 12), new Matrix4().setPosition(0, 1.65, -2.8));
    for (const s of [-1, 1]) {
      k.color(WHITE).bar([s * 1.1, 1.15, -3.6], [s * 1.1, 1.65, -3.6], 0.025, 0.025, 4);
      k.bar([s * 1.22, 1.15, -1.6], [s * 1.22, 1.65, -1.6], 0.025, 0.025, 4);
      k.bar([s * 1.1, 1.62, -3.6], [s * 1.22, 1.62, -1.6], 0.02, 0.02, 4);
    }
    // Aluminum mast, spreaders, boom & stays.
    k.color(0xd4d8dc).bar([0, 1.1, 0.65], [0, 10.6, 0.45], 0.085, 0.05, 8);
    k.bar([0, 2.35, 0.65], [0.22, 2.42, -3.15], 0.055, 0.045, 6);
    k.bar([-1.05, 6.6, 0.55], [1.05, 6.6, 0.55], 0.025, 0.025, 5);
    k.color(0x646a70).bar([0, 10.4, 0.45], [0, 1.45, 4.15], 0.014, 0.014, 4).bar([0, 10.4, 0.45], [0, 1.25, -3.95], 0.014, 0.014, 4);
    // Billowing curved mainsail (5 horizontal strips).
    const mTop: P3 = [0, 10.2, 0.45];
    for (let i = 0; i < 5; i++) {
      const t0 = i / 5, t1 = (i + 1) / 5;
      const y0 = 2.45 + (mTop[1] - 2.45) * t0, y1 = 2.45 + (mTop[1] - 2.45) * t1;
      const z0 = -3.0 + (mTop[2] + 3.0) * t0, z1 = -3.0 + (mTop[2] + 3.0) * t1;
      const b0 = 0.52 * Math.sin(t0 * Math.PI), b1 = 0.52 * Math.sin(t1 * Math.PI);
      const c = i === 2 ? stripe : 0xfbf8f0;
      k.color(c);
      k.quad([0, y0, 0.62 - 0.15 * t0], [b0, y0, z0], [b1, y1, z1], [0, y1, 0.62 - 0.15 * t1]);
      k.quad([b0, y0, z0], [0, y0, 0.62 - 0.15 * t0], [0, y1, 0.62 - 0.15 * t1], [b1, y1, z1]);
    }
    // Forward jib sail.
    for (let i = 0; i < 4; i++) {
      const t0 = i / 4, t1 = (i + 1) / 4;
      const y0 = 1.65 + 8.3 * t0, y1 = 1.65 + 8.3 * t1;
      const fz0 = 4.05 - 3.6 * t0, fz1 = 4.05 - 3.6 * t1;
      const az0 = 1.05 - 0.6 * t0, az1 = 1.05 - 0.6 * t1;
      const b0 = 0.38 * Math.sin(t0 * Math.PI), b1 = 0.38 * Math.sin(t1 * Math.PI);
      k.color(i === 1 ? GOLD : 0xf6f3ea);
      k.quad([0, y0, fz0], [b0, y0, az0], [b1, y1, az1], [0, y1, fz1]);
      k.quad([b0, y0, az0], [0, y0, fz0], [0, y1, fz1], [b1, y1, az1]);
    }
  },
};

/**
 * Weathered 20 m schooner shipwreck in Wreck Bay.
 * Flat rideable deck at y = 1.5 m across x in [-2.3, +2.0], z in [-8, +8]; broken mast & cabin sit on +X side to keep ride corridor open.
 */
const shipwreck: Model = {
  view: 520,
  build(k) {
    const rows = 10;
    const pt = (i: number, side: number, y: number): P3 => {
      const t = i / rows;
      const beam = 2.95 * (t < 0.72 ? 0.92 + 0.08 * Math.sin((t / 0.72) * Math.PI) : Math.max(0.18, 1 - (t - 0.72) / 0.32));
      const flare = y > 1.2 ? 1 : 0.74;
      return [side * beam * flare, y + (t > 0.78 ? (t - 0.78) * 1.4 : 0), -8.4 + 17.8 * t];
    };
    // Weathered planked hull sides with broken gunwale gaps.
    for (let i = 0; i < rows; i++) {
      for (const s of [-1, 1] as const) {
        const topH = s > 0 ? 2.25 : 1.72 + (i % 3 === 1 ? -0.15 : 0.08);
        const a = pt(i, s, -0.35), b = pt(i + 1, s, -0.35), c = pt(i + 1, s, topH), d = pt(i, s, topH);
        const tone = i % 2 === 0 ? WEATHERED : DARK_WOOD;
        k.color(tone, 0.85 + 0.2 * noise2(i * 1.7, s, 4)).quad(...(s < 0 ? [a, b, c, d] as const : [b, a, d, c] as const));
        k.color(DARK_WOOD, 0.8).quad(...(s > 0 ? [a, b, c, d] as const : [b, a, d, c] as const));
        // Exposed hull ribs protruding along broken gunwale.
        k.color(DARK_WOOD).bar([d[0] * 0.96, 0.2, d[2]], [d[0] * 0.96, topH + 0.35, d[2]], 0.1, 0.08, 5);
      }
    }
    // Flat, solid rideable timber deck planks at y = 1.50 m (matches SHIPWRECK_PARTS deck: true!).
    for (let i = 0; i < 24; i++) {
      const z = -7.85 + i * 0.68;
      k.color(WOOD, 0.78 + 0.26 * noise2(i * 2.1, 3, 9)).box([5.35, 0.16, 0.62], [0, 1.42, z]);
    }
    // Heavy keel & transom.
    k.color(DARK_WOOD).box([5.0, 1.5, 0.28], [0, 0.72, -8.3]);
    // Dramatic bowsprit jutting forward & upward off the bow (to the side of the bow jump exit).
    k.color(WEATHERED).bar([1.3, 1.85, 7.6], [2.4, 3.9, 13.6], 0.22, 0.1, 7);
    // Shattered stern cabin wall on +X side (matches SHIPWRECK_PARTS at x = +2.45, z = -5.0).
    k.color(DARK_WOOD).box([0.65, 1.8, 4.4], [2.45, 2.35, -5.0]);
    k.color(WEATHERED).box([1.15, 0.16, 4.6], [2.35, 3.25, -5.0], [0, 0, 0.2]);
    // Broken mainmast & tilted yardarm on +X side (matches SHIPWRECK_PARTS at x = +2.45, z = +1.5).
    k.color(DARK_WOOD).bar([2.45, 0.0, 1.5], [2.45, 9.8, 1.5], 0.34, 0.24, 9);
    k.color(WEATHERED).bar([2.45, 6.8, 1.5], [5.8, 5.4, 2.8], 0.15, 0.1, 6);
    k.bar([2.45, 6.8, 1.5], [1.4, 7.6, 0.4], 0.15, 0.1, 6);
    // Tattered sail hanging off the yardarm.
    k.color(0xd8ceb8);
    k.quad([2.5, 6.7, 1.5], [5.5, 5.5, 2.7], [5.1, 3.0, 3.1], [2.8, 4.1, 1.9]);
    k.quad([5.5, 5.5, 2.7], [2.5, 6.7, 1.5], [2.8, 4.1, 1.9], [5.1, 3.0, 3.1]);
    // Rusted anchor & barrels near the cabin.
    k.color(0x5a3e2e).bar([-2.3, 1.5, -6.5], [-2.3, 2.25, -6.5], 0.28, 0.28, 8);
    k.bar([1.9, 1.5, -2.1], [1.9, 2.2, -2.1], 0.26, 0.26, 8);
  },
};

/** Tropical beach hut on stilts with porch, ladder, woven bamboo walls and stepped palapa thatch roof. */
const beachHut: Model = {
  view: 380,
  build(k, variant) {
    const trim = [TEAL, CORAL, GOLD][variant % 3]!;
    // 9 timber stilts with X-bracing.
    for (const x of [-2.3, 0, 2.3]) for (const z of [-2.8, 0, 2.8])
      k.color(DARK_WOOD).bar([x, -0.6, z], [x, 1.7, z], 0.15, 0.13, 7);
    for (const z of [-2.8, 2.8]) {
      k.color(WOOD).bar([-2.3, 0.1, z], [0, 1.6, z], 0.06, 0.06, 5).bar([0, 0.1, z], [2.3, 1.6, z], 0.06, 0.06, 5);
    }
    // Raised timber deck & wrap-around front porch railing.
    k.color(WOOD).box([5.2, 0.24, 6.4], [0, 1.72, 0]);
    for (const x of [-2.45, -1.2, 1.2, 2.45]) k.color(WOOD).bar([x, 1.8, 3.05], [x, 2.75, 3.05], 0.065, 0.06, 6);
    k.color(WOOD).box([1.35, 0.07, 0.07], [-1.82, 2.7, 3.05]).box([1.35, 0.07, 0.07], [1.82, 2.7, 3.05]);
    // Front wooden stairs.
    for (let i = 0; i < 6; i++) k.color(0xa8845a).box([1.45, 0.09, 0.28], [0, 0.2 + i * 0.28, 4.1 - i * 0.2]);
    // Bamboo cabin walls (set back to leave front porch).
    k.color(0xd8c092).box([4.4, 2.3, 4.2], [0, 2.95, -0.75]);
    for (let i = 0; i < 9; i++) {
      const x = -2.1 + i * 0.525;
      k.color(0xb89c6a).bar([x, 1.85, 1.37], [x, 4.05, 1.37], 0.032, 0.032, 4);
    }
    // Doorway & shuttered windows with colorful trim.
    k.color(0x281e16).box([1.1, 1.95, 0.1], [0, 2.8, 1.38]);
    k.color(trim).box([1.26, 0.12, 0.14], [0, 3.82, 1.39]);
    for (const s of [-1, 1]) {
      k.color(GLASS).box([0.1, 0.95, 1.15], [s * 2.22, 3.05, -0.7]);
      k.color(trim).box([0.14, 1.05, 0.38], [s * 2.24, 3.05, -1.42]).box([0.14, 1.05, 0.38], [s * 2.24, 3.05, 0.02]);
    }
    // Stepped double-tier palapa thatch roof.
    k.color(THATCH).add(new ConeGeometry(4.5, 1.75, 4), new Matrix4().makeRotationY(Math.PI / 4).setPosition(0, 4.95, -0.2));
    k.color(THATCH_DARK).add(new ConeGeometry(3.2, 1.3, 4), new Matrix4().makeRotationY(Math.PI / 4).setPosition(0, 5.75, -0.2));
    k.color(DARK_WOOD).bar([0, 6.2, -0.2], [0, 6.75, -0.2], 0.07, 0.03, 6);
  },
};

/** Shaded beach palapa cabana with woven thatch dome, timber deck and beach bar. */
const cabana: Model = {
  view: 300,
  build(k, variant) {
    const accent = [TEAL, CORAL, GOLD][variant % 3]!;
    k.color(WOOD).box([4.4, 0.28, 3.8], [0, 0.18, 0]);
    for (const x of [-1.95, 1.95]) for (const z of [-1.65, 1.65])
      k.color(DARK_WOOD).bar([x, -0.35, z], [x, 2.55, z], 0.13, 0.11, 7);
    // Bamboo bar counter and 3 round stools.
    k.color(0xb89660).box([2.5, 0.95, 0.68], [0, 0.78, -0.85]);
    k.color(accent).box([2.62, 0.1, 0.82], [0, 1.28, -0.85]);
    for (const x of [-0.85, 0, 0.85]) {
      k.color(DARK_WOOD).bar([x, 0.3, 0.15], [x, 0.82, 0.15], 0.05, 0.05, 6);
      k.color(accent).bar([x, 0.82, 0.15], [x, 0.9, 0.15], 0.22, 0.22, 8);
    }
    // Layered thatch roof.
    k.color(THATCH).add(new ConeGeometry(3.55, 1.55, 6), new Matrix4().setPosition(0, 3.3, 0));
    k.color(THATCH_DARK).add(new ConeGeometry(2.3, 1.05, 6), new Matrix4().setPosition(0, 3.95, 0));
  },
};

/** Coastal lifeguard rescue tower on X-braced stilts with stairs, blue-and-white cabin, rescue buoy and surfboard. */
const lifeguardTower: Model = {
  view: 360,
  build(k) {
    // 4 battered timber stilts with X-bracing.
    for (const x of [-1, 1]) for (const z of [-1, 1])
      k.color(WOOD).bar([x * 1.55, -0.5, z * 1.55], [x * 1.25, 3.1, z * 1.25], 0.13, 0.11, 7);
    for (const s of [-1, 1]) {
      k.color(WOOD).bar([-1.45, 0.4, s * 1.45], [1.28, 2.9, s * 1.28], 0.06, 0.06, 5);
      k.bar([1.45, 0.4, s * 1.45], [-1.28, 2.9, s * 1.28], 0.06, 0.06, 5);
      k.bar([s * 1.45, 0.4, -1.45], [s * 1.28, 2.9, 1.28], 0.06, 0.06, 5);
    }
    // Elevated deck, railings and access stairs.
    k.color(0xb08c62).box([3.4, 0.2, 3.4], [0, 3.1, 0]);
    for (const x of [-1.6, 0, 1.6]) k.color(WHITE).bar([x, 3.2, 1.6], [x, 4.1, 1.6], 0.045, 0.045, 5);
    k.color(WHITE).box([3.3, 0.07, 0.07], [0, 4.08, 1.6]).box([0.07, 0.07, 3.3], [-1.6, 4.08, 0]).box([0.07, 0.07, 3.3], [1.6, 4.08, 0]);
    for (let i = 0; i < 8; i++) k.color(0xb08c62).box([0.95, 0.08, 0.24], [0, 0.25 + i * 0.38, -2.85 + i * 0.18]);
    // Blue-and-white lookout cabin with sloped roof.
    k.color(WHITE).box([2.25, 2.1, 2.1], [0, 4.25, -0.25]);
    k.color(TEAL).box([2.32, 0.85, 2.16], [0, 3.68, -0.25]);
    k.color(GLASS).box([1.85, 0.78, 2.16], [0, 4.65, -0.25]).box([2.32, 0.78, 1.6], [0, 4.65, -0.25]);
    // Sloped sun-shade roof.
    k.color(TEAL).box([3.0, 0.16, 3.1], [0, 5.65, -0.05], [-0.22, 0, 0]);
    // Orange rescue buoy and red rescue surfboard on the railing.
    ball(k.color(0xf85a1c), [1.35, 3.85, 1.68], [0.12, 0.34, 0.1], 7, 5);
    k.color(RED).box([0.46, 2.1, 0.08], [-1.72, 1.9, 0.3], [0, 0, -0.15]);
    k.color(GOLD).box([0.14, 1.6, 0.09], [-1.72, 1.9, 0.3], [0, 0, -0.15]);
  },
};

/** 18 m x 4 m weathered timber harbor pier (deck top y = 1.20 m matches PIER_PARTS deck: true!). */
const pier: Model = {
  view: 400,
  glow: true,
  build(k) {
    // 10 pairs of heavy pilings & stringers.
    for (let i = 0; i < 6; i++) {
      const z = -8.2 + i * 3.28;
      for (const x of [-1.75, 1.75]) k.color(DARK_WOOD).bar([x, -1.2, z], [x, 1.55, z], 0.17, 0.15, 8);
      k.color(WEATHERED).box([3.8, 0.16, 0.18], [0, 0.96, z]);
    }
    for (const x of [-1.6, 0, 1.6]) k.color(DARK_WOOD).box([0.16, 0.2, 17.8], [x, 0.98, 0]);
    // Individual weathered timber deck planks at y = 1.20 m.
    for (let i = 0; i < 36; i++) {
      const z = -8.75 + i * 0.5;
      k.color(WOOD, 0.8 + 0.26 * noise2(i * 1.9, 1, 5)).box([4.0, 0.1, 0.44], [0, 1.15, z]);
    }
    // Mooring bollards with coiled rope and glowing end lantern post.
    for (const [x, z] of [[-1.72, -5.0], [1.72, -5.0], [-1.72, 5.0], [1.72, 5.0], [-1.72, 8.2], [1.72, 8.2]] as const) {
      k.color(0x3a3e44).bar([x, 1.2, z], [x, 1.68, z], 0.12, 0.1, 8);
      k.color(0xc8b282).add(new TorusGeometry(0.14, 0.03, 5, 10), new Matrix4().makeRotationX(Math.PI / 2).setPosition(x, 1.32, z));
    }
    // Harbor lantern post at the pier head.
    k.color(DARK_WOOD).bar([1.72, 1.2, 8.2], [1.72, 3.65, 8.2], 0.08, 0.06, 7);
    k.color(0xfff2a8, 1.8).box([0.28, 0.38, 0.28], [1.72, 3.78, 8.2]);
    k.color(IRON).add(new ConeGeometry(0.28, 0.22, 6), new Matrix4().makeTranslation(1.72, 4.08, 8.2));
  },
};

/** Open-air harbor fish market pavilion with striped awning, display ice counters, crates and hanging sign. */
const fishMarket: Model = {
  view: 380,
  build(k) {
    // Timber deck base (12 m x 7 m matches FISH_MARKET_PARTS).
    k.color(WEATHERED).box([12.0, 0.34, 7.0], [0, 0.12, 0]);
    // 8 timber columns.
    for (const x of [-5.5, -1.85, 1.85, 5.5]) for (const z of [-3.1, 3.1])
      k.color(DARK_WOOD).bar([x, -0.3, z], [x, 3.25, z], 0.15, 0.13, 7);
    // Corrugated pitched roof with red-and-white striped market awning along front.
    for (let i = 0; i < 12; i++) {
      const x = -5.5 + i * 1.0;
      k.color(i % 2 ? 0x7c8a92 : 0x6a7880).box([0.98, 0.12, 4.1], [x, 3.9, -1.7], [0.34, 0, 0]);
      k.color(i % 2 ? RED : WHITE).box([0.98, 0.12, 4.1], [x, 3.9, 1.7], [-0.34, 0, 0]);
    }
    // Market display counters with crushed ice & colorful fresh fish!
    for (const cx of [-3.4, 1.6]) {
      k.color(WOOD).box([3.8, 0.95, 1.5], [cx, 0.72, 1.3]);
      k.color(0xd8eef6).box([3.5, 0.12, 1.25], [cx, 1.22, 1.3]);
      for (let f = 0; f < 5; f++) {
        const fx = cx - 1.3 + f * 0.65;
        ball(k.color(f % 2 ? 0x4698c4 : 0xe87a42), [fx, 1.32, 1.3], [0.1, 0.08, 0.34], 6, 5);
      }
    }
    // Back timber stall wall, hanging chalkboard sign, and stacked fish crates.
    k.color(0xb08f64).box([11.2, 2.7, 0.2], [0, 1.65, -3.1]);
    k.color(0x1f282e).box([3.8, 1.05, 0.12], [0, 2.35, -2.92]);
    k.color(WHITE).box([3.95, 0.08, 0.14], [0, 2.88, -2.92]).box([3.95, 0.08, 0.14], [0, 1.82, -2.92]);
    for (const [x, y, z] of [[-4.8, 0.62, -1.6], [-4.8, 1.26, -1.6], [-3.8, 0.62, -1.7], [4.6, 0.62, -1.5], [4.7, 0.62, 1.4]] as const)
      k.color(0xc6985e).box([0.78, 0.62, 0.78], [x, y, z]);
  },
};

/** Classic yellow-and-white tropical floatplane moored in Harbor Bay, with spinning nose propeller! */
const seaplane: Model = {
  view: 480,
  build(k, variant) {
    const body = [GOLD, CORAL, TEAL][variant % 3]!;
    // Twin aluminum floats resting on the bay floor/waterline.
    for (const s of [-1, 1] as const) {
      k.color(0xd8dde0).box([0.62, 0.56, 4.9], [s * 1.25, 0.28, 0.3]);
      k.add(new ConeGeometry(0.4, 1.35, 6), new Matrix4().makeRotationX(Math.PI / 2).setPosition(s * 1.25, 0.32, 3.42));
      k.color(RED).box([0.66, 0.12, 4.6], [s * 1.25, 0.4, 0.3]);
      // Float struts up to fuselage.
      k.color(IRON).bar([s * 1.25, 0.58, 1.6], [s * 0.55, 1.85, 1.4], 0.05, 0.05, 5);
      k.bar([s * 1.25, 0.58, -0.8], [s * 0.55, 1.85, -0.6], 0.05, 0.05, 5);
      k.bar([-1.25, 0.65, 1.2], [1.25, 0.65, 1.2], 0.04, 0.04, 5);
    }
    // Tapered fuselage & cowling.
    k.color(body).box([1.32, 1.28, 3.4], [0, 2.35, 0.7]);
    k.color(WHITE).box([1.36, 0.24, 3.42], [0, 2.25, 0.7]);
    k.color(body).bar([0, 2.35, -1.0], [0, 2.45, -4.3], 0.62, 0.22, 8);
    k.color(IRON).bar([0, 2.35, 2.4], [0, 2.35, 3.55], 0.62, 0.46, 10);
    // Cockpit windshield & side windows.
    k.color(GLASS).box([1.18, 0.52, 0.7], [0, 2.86, 1.8], [-0.45, 0, 0]).box([1.35, 0.48, 1.85], [0, 2.68, 0.65]);
    // High strut-braced wing (11.2 m span) with wingtip floats.
    k.color(WHITE).box([11.2, 0.22, 1.75], [0, 3.12, 0.85]);
    k.color(body).box([11.25, 0.24, 0.38], [0, 3.12, 1.56]);
    for (const s of [-1, 1] as const) {
      k.color(IRON).bar([s * 0.62, 1.75, 0.85], [s * 3.4, 3.05, 0.85], 0.045, 0.045, 5);
      // Wingtip stabilizing floats.
      k.color(body).bar([s * 5.2, 2.25, 0.2], [s * 5.2, 2.25, 1.5], 0.16, 0.14, 7);
      k.color(IRON).bar([s * 5.2, 2.35, 0.85], [s * 5.2, 3.08, 0.85], 0.035, 0.035, 4);
    }
    // Tail fin, rudder & horizontal stabilizer.
    k.color(body).box([0.16, 1.55, 1.2], [0, 3.25, -4.05]).box([3.2, 0.14, 0.85], [0, 2.6, -4.1]);
    k.color(WHITE).box([0.18, 1.1, 0.4], [0, 3.3, -4.5]);
  },
  turns: {
    at: [0, 2.35, 3.65],
    axis: 'z',
    rate: 16,
    build(k) {
      k.color(RED).add(new ConeGeometry(0.18, 0.38, 8), new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0, 0.15));
      k.color(0x22262a).box([0.16, 2.15, 0.05], [0, 0, 0.04]);
      k.color(GOLD).box([0.17, 0.22, 0.06], [0, 0.96, 0.04]).box([0.17, 0.22, 0.06], [0, -0.96, 0.04]);
    },
  },
};

export const ISLAND_STRUCTURE_MODELS: Record<string, Model> = {
  lighthouse,
  sailboat,
  shipwreck,
  beach_hut: beachHut,
  cabana,
  lifeguard_tower: lifeguardTower,
  pier,
  fish_market: fishMarket,
  seaplane,
};
