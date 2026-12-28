/** Major Fun Fair rides and skyline landmarks: 45 m Ferris wheel, carousel, coaster, drop tower, pirate ship, log flume, teacups, rocket and rainbow slide. */
import { ConeGeometry, Matrix4, SphereGeometry, TorusGeometry } from 'three';
import { Kit, type P3 } from '../kit.ts';
import type { Model } from '../places.ts';

const WARM = 0xffe08a;
const GOLD = 0xffc84a;
const CREAM = 0xc8c0b0;
const STEEL = 0x626a78;
const DARK = 0x2c303a;
const CRIMSON = 0xa82430;
const ROYAL = 0x224a98;
const TEAL = 0x1e888a;
const PINK = 0xd43c78;
const WOOD = 0x745034;

const GONDOLA = [0xd83048, 0x2674c8, 0xe8a820, 0x22a078, 0x9838c4, 0xe05c22] as const;

function ball(k: Kit, at: P3, r: P3, w = 8, h = 6): void {
  k.add(new SphereGeometry(1, w, h), new Matrix4().makeScale(...r).setPosition(...at));
}

function bulb(k: Kit, at: P3, r = 0.24, hex = WARM, power = 1.65): void {
  k.color(hex, power);
  ball(k, at, [r, r, r], 6, 4);
}

/** Vertical steel truss mast from y0 to y1, `half` wide on each axis. */
function truss(k: Kit, x: number, z: number, half: number, y0: number, y1: number, bays: number, hex = STEEL): void {
  const step = (y1 - y0) / bays;
  k.color(hex);
  for (const sx of [-1, 1]) for (const sz of [-1, 1])
    k.bar([x + sx * half, y0, z + sz * half], [x + sx * half, y1, z + sz * half], 0.14, 0.12, 5, true);
  for (let i = 0; i < bays; i++) {
    const a = y0 + i * step, b = a + step;
    for (const s of [-1, 1]) {
      k.bar([x - half, a, z + s * half], [x + half, b, z + s * half], 0.06, 0.06, 4, true);
      k.bar([x + s * half, a, z - half], [x + s * half, b, z + half], 0.06, 0.06, 4, true);
      k.bar([x - half, b, z + s * half], [x + half, b, z + s * half], 0.07, 0.07, 4, true);
      k.bar([x + s * half, b, z - half], [x + s * half, b, z + half], 0.07, 0.07, 4, true);
    }
  }
}

/** 45 m lit Ferris wheel: twin A-frame towers, boarded deck, and turning 20 m radius rim with 16 gondolas. */
const WHEEL: Model = {
  view: 700,
  glow: true,
  build(k) {
    // Deck and steps.
    k.color(0x4a4e58).box([16, 1.0, 10], [0, 0.1, 0]);
    k.color(WOOD).box([14.4, 0.18, 8.6], [0, 0.65, 0]);
    k.color(CRIMSON).box([5.0, 0.4, 2.2], [0, 0.35, 5.6]).box([5.0, 0.25, 1.2], [0, 0.12, 6.8]);
    // Twin A-frame support legs up to the hub at y = 24 m.
    for (const z of [-2.8, 2.8]) {
      for (const x of [-6.8, 6.8]) {
        k.color(0x7c8698).bar([x, 0.4, z * 1.35], [0, 24, z * 0.85], 0.45, 0.32, 6);
        k.color(STEEL).bar([x * 0.62, 10, z * 1.15], [-x * 0.62, 10, z * 1.15], 0.16, 0.16, 5, true);
      }
      k.color(STEEL).bar([-3.2, 16, z * 1.0], [3.2, 16, z * 1.0], 0.14, 0.14, 5, true);
    }
    for (const x of [-6.8, 6.8]) k.color(STEEL).bar([x, 0.6, -3.7], [x, 0.6, 3.7], 0.25, 0.25, 5);
    // Hub axle and glowing star medallion.
    k.color(GOLD, 1.45).bar([0, 24, -3.1], [0, 24, 3.1], 1.1, 1.1, 12);
    for (const z of [-3.2, 3.2]) bulb(k, [0, 24, z], 0.9, WARM, 1.65);
    // Warm deck post lamps.
    for (const x of [-6.8, 6.8]) for (const z of [-4.0, 4.0]) {
      k.color(DARK).bar([x, 0.7, z], [x, 3.2, z], 0.08, 0.06, 5);
      bulb(k, [x, 3.35, z], 0.26, WARM, 1.7);
    }
  },
  turns: {
    at: [0, 24, 0],
    axis: 'z',
    rate: 0.22,
    build(k) {
      const r = 20;
      for (const z of [-1.6, 1.6]) {
        k.color(0xbac2ce).add(new TorusGeometry(r, 0.26, 4, 24), new Matrix4().makeTranslation(0, 0, z));
        k.color(0x9ea6b4).add(new TorusGeometry(r * 0.62, 0.14, 4, 16), new Matrix4().makeTranslation(0, 0, z));
      }
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        const x = c * r, y = s * r;
        for (const z of [-1.6, 1.6]) k.color(0x9aa2b0).bar([0, 0, z], [x, y, z], 0.1, 0.09, 3, true);
        k.color(STEEL).bar([x, y, -1.7], [x, y, 1.7], 0.11, 0.11, 4, true);
        // Lit rim lanterns halfway up on both sides.
        k.color(i % 2 ? 0xff6492 : WARM, 1.65)
          .box([0.55, 0.55, 0.55], [c * r * 0.62, s * r * 0.62, 1.85])
          .box([0.55, 0.55, 0.55], [c * r * 0.62, s * r * 0.62, -1.85]);
        // Gondola cabin.
        const paint = GONDOLA[i % GONDOLA.length]!;
        k.color(paint, 1.25).box([2.2, 2.0, 2.4], [x, y, 0]);
        k.color(WARM, 1.6).box([1.8, 0.75, 2.48], [x, y + 0.25, 0]);
      }
    },
  },
};

/** Ornate fairground carousel with striped canopy, rim lights, and turning horse deck. */
const CAROUSEL: Model = {
  view: 420,
  glow: true,
  build(k) {
    // Stepped round platform.
    k.color(0x5a4c42).bar([0, -0.4, 0], [0, 0.45, 0], 8.6, 8.6, 24);
    k.color(WOOD).bar([0, 0.45, 0], [0, 0.85, 0], 8.1, 8.1, 24);
    // Ornate central mirror column.
    k.color(0xa88240).bar([0, 0.85, 0], [0, 6.2, 0], 2.1, 1.8, 12, true);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      bulb(k, [Math.cos(a) * 2.05, 3.6, Math.sin(a) * 2.05], 0.22, WARM, 1.7);
    }
    // Scalloped marquee frieze & striped conical tent roof.
    k.color(CRIMSON).bar([0, 5.9, 0], [0, 6.8, 0], 8.4, 8.4, 16, true);
    k.color(GOLD, 1.35).bar([0, 5.82, 0], [0, 5.96, 0], 8.48, 8.48, 16, true);
    for (let i = 0; i < 16; i++) {
      const a0 = (i / 16) * Math.PI * 2, a1 = ((i + 1) / 16) * Math.PI * 2, am = (a0 + a1) / 2;
      k.color(i % 2 ? CRIMSON : CREAM)
        .quad([Math.cos(a0) * 8.5, 6.75, Math.sin(a0) * 8.5], [Math.cos(a1) * 8.5, 6.75, Math.sin(a1) * 8.5], [0, 10.6, 0], [0, 10.6, 0]);
      bulb(k, [Math.cos(am) * 8.55, 6.35, Math.sin(am) * 8.55], 0.24, i % 2 ? WARM : 0xff7098, 1.7);
    }
    // Top spire & pennant.
    k.color(GOLD, 1.5).bar([0, 10.4, 0], [0, 12.2, 0], 0.22, 0.08, 6);
    bulb(k, [0, 12.3, 0], 0.35, WARM, 1.8);
  },
  turns: {
    at: [0, 0.85, 0],
    axis: 'y',
    rate: 0.48,
    build(k) {
      k.color(0x8c6844).bar([0, 0, 0], [0, 0.14, 0], 7.8, 7.8, 20);
      const coats = [0xd4c8b8, 0x8a5434, 0x3a3234, 0xc89852, 0xb83848] as const;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2, r = i % 2 ? 6.2 : 4.6;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        const y = 1.35 + (i % 2) * 0.45;
        // Brass pole.
        k.color(GOLD, 1.2).bar([x, 0.1, z], [x, 5.1, z], 0.06, 0.06, 5, true);
        // Sculpted carousel horse facing tangent to the circle.
        const h = a + Math.PI / 2;
        const tx = Math.cos(h), tz = Math.sin(h);
        const coat = coats[i % coats.length]!;
        k.color(coat).box([0.42, 0.52, 1.35], [x, y, z], [0, -h + Math.PI / 2, 0]);
        k.color(coat).bar([x + tx * 0.48, y + 0.15, z + tz * 0.48], [x + tx * 0.72, y + 0.82, z + tz * 0.72], 0.18, 0.12, 5);
        k.color(GONDOLA[i % GONDOLA.length]!).box([0.46, 0.18, 0.45], [x, y + 0.28, z], [0, -h + Math.PI / 2, 0]);
        k.color(coat).bar([x - tx * 0.58, y + 0.15, z - tz * 0.58], [x - tx * 0.82, y - 0.35, z - tz * 0.82], 0.08, 0.04, 4);
      }
    },
  },
};

/**
 * Giant vertical roller coaster loop straddling the track!
 * Origin is at the right support tower (0,0,0), far tower at (-28,0,0), leaving 24 m open across the lane.
 */
const COASTER_LOOP: Model = {
  view: 620,
  glow: true,
  build(k) {
    const span = 28, deckY = 10.5, loopR = 9.5, midX = -span / 2;
    // Two solid steel A-frame towers well outside the track.
    for (const x of [0, -span]) {
      k.color(0x4c525e).box([3.6, 2.0, 3.6], [x, -0.4, 0]);
      truss(k, x, 0, 1.35, 0.3, deckY, 4, STEEL);
      for (const z of [-1.4, 1.4]) k.color(CRIMSON).bar([x, deckY, z], [x, deckY + 2.4, z * 0.5], 0.2, 0.16, 5);
    }
    // Horizontal cross-bridge girder carrying the track across the road.
    for (const z of [-1.2, 1.2]) {
      k.color(ROYAL).bar([0, deckY, z], [-span, deckY, z], 0.22, 0.22, 6);
      k.color(0xd8e0ec).bar([0, deckY + 0.6, z * 0.75], [-span, deckY + 0.6, z * 0.75], 0.14, 0.14, 6);
    }
    for (let i = 0; i <= 14; i++) {
      const x = -i * 2;
      k.color(STEEL).box([0.22, 0.22, 2.5], [x, deckY + 0.2, 0]);
      if (i % 2 === 0) k.color(WARM, 1.7).box([0.36, 0.36, 0.36], [x, deckY - 0.25, 1.35]);
    }
    // Soaring 20 m diameter circular loop above the bridge (in the XY plane).
    const cy = deckY + loopR + 0.6;
    const segs = 20;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const x0 = midX + Math.cos(a0) * loopR, y0 = cy + Math.sin(a0) * loopR;
      const x1 = midX + Math.cos(a1) * loopR, y1 = cy + Math.sin(a1) * loopR;
      k.color(CRIMSON).bar([x0, y0, 0], [x1, y1, 0], 0.32, 0.32, 5, true);
      for (const z of [-0.75, 0.75])
        k.color(0xe4e8f0).bar([x0, y0, z], [x1, y1, z], 0.12, 0.12, 4, true);
      if (i % 2 === 0) {
        k.color(CRIMSON).bar([x0, y0, -0.8], [x0, y0, 0.8], 0.09, 0.09, 4, true);
        k.color(i % 4 === 0 ? 0x58e4ff : GOLD, 1.7)
          .box([0.42, 0.42, 0.42], [x0, y0, 1.05])
          .box([0.42, 0.42, 0.42], [x0, y0, -1.05]);
      }
    }
    // Diagonal bracing from towers up to the loop flanks.
    k.color(STEEL).bar([0, deckY, 0], [midX + loopR * 0.92, cy - loopR * 0.35, 0], 0.24, 0.2, 5, true);
    k.color(STEEL).bar([-span, deckY, 0], [midX - loopR * 0.92, cy - loopR * 0.35, 0], 0.24, 0.2, 5, true);
    // 3-car bright coaster train climbing the loop!
    for (let c = 0; c < 3; c++) {
      const a = 0.65 + c * 0.24;
      const tx = midX + Math.cos(a) * (loopR - 0.75), ty = cy + Math.sin(a) * (loopR - 0.75);
      k.color(c === 0 ? 0xff3c58 : 0xffbe28, 1.2).box([1.7, 1.1, 1.7], [tx, ty, 0], [0, 0, a + Math.PI / 2]);
      if (c === 0) bulb(k, [tx - Math.sin(a) * 0.9, ty + Math.cos(a) * 0.9, 0], 0.28, WARM, 1.9);
    }
  },
};

/** Elevated roller coaster trestle section running along Z; variant 1 adds a standing 4-car train. */
const COASTER_RAIL: Model = {
  view: 520,
  glow: true,
  build(k, variant) {
    const h = 11.5;
    for (const z of [-12, -6, 0, 6, 12]) {
      for (const s of [-1, 1]) {
        k.color(0x6e543a).bar([s * 2.5, -0.5, z], [s * 1.1, h, z], 0.2, 0.16, 5, true);
        if (z < 12) k.color(0x5e4630).bar([s * 2.1, 2.5, z], [s * 1.5, 8.0, z + 6], 0.1, 0.1, 4, true);
      }
      for (const y of [3.5, 7.5, h]) k.color(0x6e543a).bar([-2.2, y, z], [2.2, y, z], 0.12, 0.12, 4, true);
    }
    // Dual rails + spine + glowing side lamps.
    k.color(CRIMSON).bar([0, h + 0.1, -14], [0, h + 0.1, 14], 0.26, 0.26, 6);
    for (const x of [-0.9, 0.9]) k.color(0xd8dfe8).bar([x, h + 0.55, -14], [x, h + 0.55, 14], 0.12, 0.12, 5);
    for (let z = -13; z <= 13; z += 2.6) {
      k.color(DARK).box([2.1, 0.14, 0.24], [0, h + 0.35, z]);
      if (Math.abs(z) % 5.2 < 2.6) bulb(k, [1.25, h + 0.45, z], 0.2, WARM, 1.65);
    }
    if (variant % 2 === 1) {
      for (let i = 0; i < 4; i++) {
        const z = -4.5 + i * 3.1;
        k.color(GONDOLA[i % GONDOLA.length]!, 1.2).box([1.8, 1.1, 2.5], [0, h + 1.2, z]);
        k.color(0x28303c).box([1.4, 0.45, 1.6], [0, h + 1.85, z]);
      }
      bulb(k, [0, h + 1.25, 6.2], 0.3, WARM, 1.9);
    }
  },
};

/** 48 m skyline Drop Tower with steel truss, glowing light rails, hoisted rider ring, and starburst crown. */
const DROPTOWER: Model = {
  view: 700,
  glow: true,
  build(k) {
    // Octagonal loading base.
    k.color(0x464a54).bar([0, -0.5, 0], [0, 1.1, 0], 4.2, 4.0, 8);
    k.color(CRIMSON).bar([0, 1.1, 0], [0, 1.5, 0], 4.1, 4.1, 8);
    // 44 m tall truss shaft.
    truss(k, 0, 0, 1.45, 1.0, 45, 12, 0x768092);
    // Vertical glowing neon strips up all 4 corners.
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      k.color(sx * sz > 0 ? 0xff6a9a : 0x56d8ff, 1.55).box([0.14, 42, 0.14], [sx * 1.58, 23, sz * 1.58]);
    // Rider gondola carriage hoisted high up at y = 34 m!
    k.color(GOLD, 1.35).bar([0, 33.4, 0], [0, 35.0, 0], 3.1, 3.1, 12);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      k.color(CRIMSON).box([0.85, 1.25, 0.75], [Math.cos(a) * 3.1, 33.8, Math.sin(a) * 3.1], [0, -a, 0]);
      bulb(k, [Math.cos(a) * 3.25, 35.2, Math.sin(a) * 3.25], 0.24, WARM, 1.8);
    }
    // Glowing crown & beacon spire at y = 45..49 m.
    k.color(ROYAL).bar([0, 44.6, 0], [0, 46.2, 0], 2.5, 1.9, 8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      bulb(k, [Math.cos(a) * 2.5, 45.4, Math.sin(a) * 2.5], 0.34, GOLD, 1.8);
    }
    k.color(GOLD, 1.6).bar([0, 46.2, 0], [0, 49.5, 0], 0.24, 0.06, 6);
    bulb(k, [0, 49.8, 0], 0.55, 0xff5078, 1.9);
  },
};

/** Giant Viking Pirate Ship ride: twin A-frame towers, pendulum arms, and ornate galleon tilted mid-swing. */
const PIRATE: Model = {
  view: 500,
  glow: true,
  build(k) {
    // Timber boarding deck.
    k.color(0x4c443c).box([18, 0.9, 10], [0, 0.1, 0]);
    k.color(WOOD).box([16.5, 0.2, 8.8], [0, 0.6, 0]);
    // Twin A-frame towers at x = ±7.2 m up to y = 18.5 m.
    for (const x of [-7.2, 7.2]) {
      for (const z of [-3.6, 3.6])
        k.color(0x7c8492).bar([x, 0.4, z], [x * 0.85, 18.5, z * 0.16], 0.36, 0.26, 6);
      k.color(STEEL).bar([x, 9.5, -1.9], [x, 9.5, 1.9], 0.16, 0.16, 5);
    }
    // Top pivot axle + glowing crest.
    k.color(GOLD, 1.4).bar([-6.6, 18.5, 0], [6.6, 18.5, 0], 0.45, 0.45, 8);
    for (let x = -5.5; x <= 5.5; x += 2.2) bulb(k, [x, 19.2, 0], 0.28, WARM, 1.75);
    // Swung ship assembly tilted 26 deg around Z!
    const ship = new Kit();
    for (const z of [-1.9, 1.9]) {
      ship.color(0x98a0ae).bar([-2.2, 0, z * 0.4], [-3.4, -13.2, z], 0.18, 0.16, 5);
      ship.color(0x98a0ae).bar([2.2, 0, z * 0.4], [3.4, -13.2, z], 0.18, 0.16, 5);
    }
    // Hull body + upturned prow & stern castle.
    ship.color(0x6e3a1e).box([11.5, 2.4, 3.6], [0, -13.4, 0]);
    ship.color(0x5a2e16).box([4.0, 2.8, 3.4], [-6.8, -12.4, 0], [0, 0, -0.38]);
    ship.color(0x5a2e16).box([4.2, 3.2, 3.4], [6.8, -12.1, 0], [0, 0, 0.42]);
    // Gold trim & round Viking shields along both sides.
    ship.color(GOLD, 1.35).box([11.8, 0.28, 3.8], [0, -12.1, 0]);
    for (let x = -4.5; x <= 4.5; x += 1.8) for (const z of [-1.92, 1.92]) {
      ship.color(x % 3.6 === 0 ? CRIMSON : ROYAL).bar([x, -12.8, z], [x, -12.8, z + Math.sign(z) * 0.14], 0.55, 0.55, 8);
      bulb(ship, [x, -11.9, z], 0.18, WARM, 1.7);
    }
    // Central mast & billowing red-and-cream striped sail.
    ship.color(WOOD).bar([0, -12.4, 0], [0, -3.5, 0], 0.18, 0.12, 6);
    ship.color(WOOD).bar([0, -5.2, -2.5], [0, -5.2, 2.5], 0.1, 0.1, 5);
    for (let i = 0; i < 4; i++) {
      const y0 = -10.0 + i * 1.2, y1 = y0 + 1.2;
      ship.color(i % 2 ? CRIMSON : CREAM).box([0.16, 1.18, 4.4], [0.4, (y0 + y1) / 2, 0]);
    }
    k.add(ship.build(), new Matrix4().makeRotationZ(0.45).premultiply(new Matrix4().makeTranslation(0, 18.5, 0)));
  },
};

/** Log Flume trestle tower & steep splash chute descending along +Z with hollow log boats. */
const FLUME: Model = {
  view: 520,
  glow: true,
  build(k) {
    // Upper tower trestle (z = -14 to -4, height = 11.5 m).
    for (const z of [-13, -9, -5]) {
      for (const x of [-3.4, 3.4]) k.color(WOOD).bar([x, -0.5, z], [x * 0.72, 11.5, z], 0.26, 0.22, 5, true);
      for (const y of [3.8, 7.6, 11.2]) k.color(0x5e422a).bar([-3.2, y, z], [3.2, y, z], 0.16, 0.16, 4);
    }
    // Lower chute supports (z = 0 to +12, descending).
    const chuteY = (z: number) => (z <= -4 ? 11.5 : 11.5 - (10.5 * (z + 4)) / 18);
    for (const z of [0, 5, 10]) {
      const y = chuteY(z);
      for (const x of [-2.8, 2.8]) k.color(WOOD).bar([x, -0.5, z], [x * 0.8, y, z], 0.22, 0.18, 5, true);
      k.color(0x5e422a).bar([-2.5, y * 0.55, z], [2.5, y * 0.55, z], 0.14, 0.14, 4);
    }
    // Top flume trough + steep chute trough with bright turquoise water ribbon.
    k.color(0x5c3e26).box([3.8, 0.6, 11], [0, 11.3, -9.5]);
    k.color(0x36c8d4, 1.3).box([2.8, 0.25, 10.6], [0, 11.65, -9.5]);
    for (const x of [-1.75, 1.75]) k.color(0x885c38).box([0.3, 1.1, 11], [x, 11.95, -9.5]);
    // Sloped drop chute (z = -4 to +14, dy = -10.5 -> length = 20.84, pitch = 0.528 rad).
    const slopeM = new Matrix4().makeRotationX(0.528).premultiply(new Matrix4().makeTranslation(0, 6.25, 5));
    const chute = new Kit();
    chute.color(0x5c3e26).box([3.8, 0.6, 21.2], [0, -0.2, 0]);
    chute.color(0x36d4e2, 1.35).box([2.8, 0.24, 21.0], [0, 0.16, 0]);
    for (const x of [-1.75, 1.75]) chute.color(0x885c38).box([0.3, 1.15, 21.2], [x, 0.45, 0]);
    // Hollow log boat sliding down the drop!
    chute.color(0x965828).bar([0, 0.65, -1.6], [0, 0.65, 2.0], 0.72, 0.66, 8);
    chute.color(0xff5240, 1.3).box([1.0, 0.5, 2.2], [0, 1.1, 0.2]);
    k.add(chute.build(), slopeM);
    // Warm timber mast lamps along top and chute.
    for (const z of [-13, -5, 5, 13]) {
      const y = chuteY(z);
      k.color(DARK).bar([2.4, y, z], [2.4, y + 2.8, z], 0.08, 0.06, 5);
      bulb(k, [2.4, y + 2.95, z], 0.28, WARM, 1.75);
    }
  },
};

/** Spinning Teacups ride: pastel scalloped deck, central giant teapot, and turning floor with 6 cups. */
const TEACUPS: Model = {
  view: 340,
  glow: true,
  build(k) {
    k.color(0x625a72).bar([0, -0.4, 0], [0, 0.55, 0], 7.6, 7.6, 24);
    k.color(PINK).bar([0, 0.45, 0], [0, 0.72, 0], 7.75, 7.75, 24, true);
    // Perimeter decorative posts with festoon bulbs.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, x = Math.cos(a) * 7.45, z = Math.sin(a) * 7.45;
      k.color(CREAM).bar([x, 0.5, z], [x, 3.6, z], 0.1, 0.08, 5);
      bulb(k, [x, 3.75, z], 0.24, i % 2 ? WARM : 0x6ce8ff, 1.7);
      k.color(0x4a4458).bar([x, 3.55, z], [0, 5.4, 0], 0.03, 0.03, 3, true);
    }
    // Giant central porcelain teapot!
    k.color(0xdc5a98);
    ball(k, [0, 2.2, 0], [1.65, 1.45, 1.65], 12, 8);
    k.color(GOLD, 1.4).bar([0, 3.55, 0], [0, 4.1, 0], 0.85, 0.6, 10);
    bulb(k, [0, 4.3, 0], 0.36, WARM, 1.8);
    k.color(0xdc5a98).bar([1.4, 2.2, 0], [2.4, 3.1, 0], 0.28, 0.16, 6);
    k.color(GOLD, 1.25).add(new TorusGeometry(0.75, 0.14, 5, 12), new Matrix4().makeTranslation(-1.55, 2.35, 0));
  },
  turns: {
    at: [0, 0.58, 0],
    axis: 'y',
    rate: 0.72,
    build(k) {
      k.color(0x4a829a).bar([0, 0, 0], [0, 0.12, 0], 6.8, 6.8, 20);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2, x = Math.cos(a) * 4.5, z = Math.sin(a) * 4.5;
        const c = GONDOLA[i % GONDOLA.length]!;
        // Saucer + flared cup + handle.
        k.color(CREAM).bar([x, 0.12, z], [x, 0.26, z], 1.35, 1.5, 12);
        k.color(c, 1.15).bar([x, 0.26, z], [x, 1.35, z], 0.92, 1.28, 12, true);
        k.color(GOLD, 1.4).bar([x, 1.28, z], [x, 1.4, z], 1.28, 1.32, 12, true);
        k.color(c).add(new TorusGeometry(0.38, 0.1, 5, 10), new Matrix4().makeRotationY(-a).premultiply(new Matrix4().makeTranslation(x + Math.cos(a) * 1.25, 0.85, z + Math.sin(a) * 1.25)));
      }
    },
  },
};

/** Giant 36 m Retro Fairground Rocket Landmark standing atop the Spiral Hill. */
const ROCKET: Model = {
  view: 760,
  glow: true,
  build(k) {
    // Launchpad plinth.
    k.color(0x525866).bar([0, -0.8, 0], [0, 1.2, 0], 5.6, 4.9, 12);
    k.color(0xff7c2e, 1.75).bar([0, 1.2, 0], [0, 3.2, 0], 2.2, 1.5, 10);
    // Main fuselage stages.
    k.color(0xc8ced8).bar([0, 3.0, 0], [0, 15.0, 0], 2.9, 3.3, 16, true);
    k.color(CRIMSON).bar([0, 15.0, 0], [0, 18.0, 0], 3.3, 3.2, 16, true);
    k.color(0xc8ced8).bar([0, 18.0, 0], [0, 26.0, 0], 3.2, 2.3, 16, true);
    k.color(CRIMSON).add(new ConeGeometry(2.3, 6.2, 16), new Matrix4().makeTranslation(0, 29.1, 0));
    // Spire & glowing beacon.
    k.color(GOLD, 1.5).bar([0, 32.0, 0], [0, 36.2, 0], 0.22, 0.06, 6);
    bulb(k, [0, 36.5, 0], 0.58, WARM, 1.9);
    // 3 dramatic swept fins with glowing pod tips.
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const fin = new Kit();
      fin.color(CRIMSON).box([0.45, 9.5, 3.2], [0, 7.4, 3.7], [0.22, 0, 0]);
      fin.color(0xb0b8c4).bar([0, 1.4, 5.4], [0, 6.2, 5.4], 0.52, 0.38, 8);
      bulb(fin, [0, 6.4, 5.4], 0.42, 0x58e4ff, 1.8);
      k.add(fin.build(), new Matrix4().makeRotationY(a));
    }
    // Glowing circular portholes & mid-body light ring.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      bulb(k, [Math.cos(a) * 3.18, 20.5, Math.sin(a) * 3.18], 0.65, 0x74e8ff, 1.75);
      bulb(k, [Math.cos(a) * 3.34, 15.0, Math.sin(a) * 3.34], 0.3, WARM, 1.7);
    }
  },
};

/** Giant 5-lane Rainbow Carnival Fun Slide: stair tower, wavy colorful lanes, and glowing marquee arch. */
const SLIDE: Model = {
  view: 460,
  glow: true,
  build(k) {
    // Rear stair tower (z = -12 to -7, height = 10.5 m).
    k.color(0x4c5260).box([10.0, 10.5, 5.2], [0, 5.0, -9.5]);
    k.color(CREAM).box([10.4, 1.1, 5.6], [0, 10.7, -9.5]);
    // Glowing crest marquee arch.
    k.color(ROYAL).box([10.4, 2.4, 0.9], [0, 12.4, -6.9]);
    for (let x = -4.5; x <= 4.5; x += 1.5) bulb(k, [x, 13.3, -6.4], 0.25, GOLD, 1.75);
    // 5 colorful wavy descending lanes from z = -7 to z = +12.
    const lanes = [0xd8323e, 0xe87824, 0xe8c426, 0x26a89a, 0x2a68c8] as const;
    const pts: readonly (readonly [number, number])[] = [
      [-7.0, 10.2], [-3.0, 7.6], [0.5, 6.2], [4.0, 4.0], [7.8, 2.6], [12.0, 0.2],
    ];
    for (let s = 0; s + 1 < pts.length; s++) {
      const [z0, y0] = pts[s]!, [z1, y1] = pts[s + 1]!;
      const len = Math.hypot(z1 - z0, y1 - y0), pitch = Math.atan2(y0 - y1, z1 - z0);
      const zm = (z0 + z1) / 2, ym = (y0 + y1) / 2;
      for (let i = 0; i < 5; i++) {
        const x = -3.8 + i * 1.9;
        k.color(lanes[i]!).box([1.82, 0.28, len + 0.15], [x, ym, zm], [pitch, 0, 0]);
      }
      // Side safety walls + under-deck support columns.
      for (const x of [-4.85, 4.85]) {
        k.color(CREAM).box([0.32, 1.1, len + 0.15], [x, ym + 0.45, zm], [pitch, 0, 0]);
        if (y0 > 1.5) k.color(STEEL).bar([x, -0.5, z0], [x, y0, z0], 0.2, 0.18, 5, true);
      }
      if (s % 2 === 0) for (const x of [-4.85, 4.85]) bulb(k, [x, y0 + 1.1, z0], 0.22, WARM, 1.7);
    }
    // Landing pad mat.
    k.color(TEAL).box([10.0, 0.18, 2.8], [0, 0.08, 13.0]);
  },
};

export const FUNPARK_RIDES: Record<string, Model> = {
  wheel: WHEEL,
  carousel: CAROUSEL,
  coaster_loop: COASTER_LOOP,
  coaster_rail: COASTER_RAIL,
  droptower: DROPTOWER,
  pirate: PIRATE,
  flume: FLUME,
  teacups: TEACUPS,
  rocket: ROCKET,
  slide: SLIDE,
};
