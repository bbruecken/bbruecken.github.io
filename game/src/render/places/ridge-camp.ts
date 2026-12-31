/** Built freeride structures, vehicles, camera crane, helicopter and crowd stand for Razorback. */
import { ConeGeometry, CylinderGeometry, Matrix4, SphereGeometry } from 'three';
import type { Model } from '../places.ts';

const TIMBER = 0x7b5638;
const TIMBER_DARK = 0x573b26;
const PLANK = 0x9b724a;
const STEEL = 0x565e66;
const STEEL_DARK = 0x2f343a;
const IRON = 0x1e2126;
const CANVAS = 0xe8dfd0;
const ACCENT = 0xc84824;
const OCHRE = 0xd99b2e;
const TEAL = 0x2f7c86;
const GLASS = 0x233846;
const WHITE = 0xf0ebe2;
const RUBBER = 0x1a1c1e;

/** Summit start hut on tall timber stilts with lookout deck, railing and sloped corrugated shade roof. */
const startHut: Model = {
  view: 560,
  build(k) {
    // Four deep timber stilt legs sunk into the ridge slope plus cross-bracing.
    for (const x of [-2.8, 2.8]) {
      for (const z of [-2.4, 2.4]) {
        k.color(TIMBER_DARK).bar([x, -1.4, z], [x, 3.4, z], 0.19, 0.17, 7);
      }
      k.color(TIMBER).bar([x, 0.1, -2.4], [x, 3.1, 2.4], 0.09, 0.09, 5);
      k.color(TIMBER).bar([x, 0.1, 2.4], [x, 3.1, -2.4], 0.09, 0.09, 5);
    }
    for (const z of [-2.4, 2.4]) {
      k.color(TIMBER).bar([-2.8, 0.2, z], [2.8, 3.1, z], 0.09, 0.09, 5);
      k.color(TIMBER).bar([2.8, 0.2, z], [-2.8, 3.1, z], 0.09, 0.09, 5);
    }
    // Plank floor platform at y = 3.4 m with front drop-in porch.
    k.color(TIMBER_DARK).box([6.6, 0.34, 6.2], [0, 3.35, 0.3]);
    for (let i = -5; i <= 5; i++) {
      k.color(PLANK, i % 2 ? 0.94 : 1.04).box([6.4, 0.12, 0.48], [0, 3.58, i * 0.56 + 0.3]);
    }
    // Timber start shack walls (open front viewing window facing +Z).
    k.color(TIMBER).box([5.2, 2.7, 0.26], [0, 4.95, -2.3]);
    for (const s of [-1, 1]) {
      k.color(TIMBER, 0.95).box([0.26, 2.7, 4.2], [s * 2.55, 4.95, -0.3]);
      k.color(TIMBER_DARK).bar([s * 2.55, 3.5, 2.8], [s * 2.55, 6.4, 2.8], 0.14, 0.13, 6);
    }
    // Front timer counter and lookout handrail.
    k.color(PLANK).box([5.0, 1.05, 0.45], [0, 4.15, 1.6]);
    k.color(ACCENT).box([4.2, 0.45, 0.16], [0, 6.05, 2.82]);
    // Sloped corrugated metal shade roof with overhang.
    k.color(STEEL).box([6.8, 0.22, 6.8], [0, 6.65, 0.3], [0.14, 0, 0]);
    for (let i = -4; i <= 4; i++) {
      k.color(STEEL_DARK, i % 2 ? 0.92 : 1.06).box([0.26, 0.14, 6.7], [i * 0.76, 6.78, 0.3], [0.14, 0, 0]);
    }
    // Side access ladder down to the ridge.
    for (const dz of [-0.28, 0.28]) k.color(TIMBER_DARK).bar([3.3, -0.4, dz], [3.3, 3.6, dz], 0.055, 0.055, 5);
    for (let i = 0; i < 8; i++) k.color(PLANK).bar([3.3, 0.1 + i * 0.46, -0.28], [3.3, 0.1 + i * 0.46, 0.28], 0.035, 0.035, 4);
    // Two fluttering start flags on the roof corners.
    for (const s of [-1, 1]) {
      k.color(STEEL_DARK).bar([s * 2.9, 6.3, 2.9], [s * 2.9, 8.6, 2.9], 0.04, 0.03, 5);
      k.color(s > 0 ? ACCENT : OCHRE).box([0.08, 0.55, 1.1], [s * 2.9, 8.2, 2.35]);
    }
  },
};

/**
 * Rideable freeride wooden plank bridge spanning a dry canyon wash:
 * 24 m total length along Z (approach ramp -12..-7, level deck -7..+7, exit ramp +7..+12), 4.2 m wide.
 */
const plankBridge: Model = {
  view: 380,
  build(k) {
    const deckY = 1.65;
    // Heavy log trestle bents sunk deep into the canyon floor.
    for (const z of [-6.8, -2.2, 2.2, 6.8]) {
      for (const s of [-1, 1]) {
        k.color(TIMBER_DARK).bar([s * 1.65, -1.4, z], [s * 1.5, deckY - 0.15, z], 0.22, 0.19, 7);
      }
      k.color(TIMBER).bar([-1.95, deckY - 0.22, z], [1.95, deckY - 0.22, z], 0.18, 0.18, 7);
      k.color(TIMBER_DARK).bar([-1.6, -0.4, z], [1.5, deckY - 0.35, z], 0.1, 0.1, 5);
      k.color(TIMBER_DARK).bar([1.6, -0.4, z], [-1.5, deckY - 0.35, z], 0.1, 0.1, 5);
    }
    // Longitudinal twin log stringers across the main span and both entry/exit ramps.
    for (const x of [-1.45, 0, 1.45]) {
      k.color(TIMBER).bar([x, deckY - 0.16, -7.2], [x, deckY - 0.16, 7.2], 0.15, 0.15, 6);
      k.color(TIMBER).bar([x, 0.0, -12.0], [x, deckY - 0.16, -7.0], 0.14, 0.14, 6);
      k.color(TIMBER).bar([x, deckY - 0.16, 7.0], [x, 0.0, 12.0], 0.14, 0.14, 6);
    }
    // Individual cross-planks across the 14 m level deck.
    for (let i = -14; i <= 14; i++) {
      k.color(PLANK, i % 2 ? 0.92 : 1.04).box([4.2, 0.14, 0.42], [0, deckY, i * 0.48]);
    }
    // Sloped entry and exit plank ramps.
    const tilt = Math.atan2(deckY, 5.0);
    for (let i = 0; i < 10; i++) {
      const t = (i + 0.5) / 10;
      const y = t * deckY;
      k.color(PLANK, i % 2 ? 0.9 : 1.02).box([4.2, 0.14, 0.46], [0, y, -12.0 + t * 5.0], [-tilt, 0, 0]);
      k.color(PLANK, i % 2 ? 0.9 : 1.02).box([4.2, 0.14, 0.46], [0, y, 12.0 - t * 5.0], [tilt, 0, 0]);
    }
    // Low side wheel-guide curbs (safe low height so bars never catch).
    for (const s of [-1, 1]) {
      k.color(TIMBER_DARK).box([0.2, 0.22, 14.2], [s * 2.02, deckY + 0.14, 0]);
      k.color(OCHRE).box([0.22, 0.12, 1.4], [s * 2.02, deckY + 0.22, -6.2]);
      k.color(OCHRE).box([0.22, 0.12, 1.4], [s * 2.02, deckY + 0.22, 6.2]);
    }
  },
};

/** Desert rescue / media helicopter parked on a timber-and-stone helipad, with turning main rotor. */
const helicopter: Model = {
  view: 580,
  build(k) {
    // Raised octagonal helipad with painted white circle and H marking.
    k.color(0x6e6a62).add(new CylinderGeometry(5.6, 6.0, 0.65, 10), new Matrix4().setPosition(0, 0.02, 0));
    k.color(WHITE).box([0.36, 0.06, 3.6], [-1.1, 0.36, 0]).box([0.36, 0.06, 3.6], [1.1, 0.36, 0]).box([2.2, 0.06, 0.36], [0, 0.36, 0]);
    // Landing skids and cross-tubes standing on the pad.
    for (const s of [-1, 1]) {
      k.color(STEEL_DARK).bar([s * 1.15, 0.55, -2.1], [s * 1.15, 0.55, 2.3], 0.075, 0.075, 6);
      k.color(STEEL_DARK).bar([s * 1.15, 0.55, 2.3], [s * 1.15, 0.85, 2.75], 0.07, 0.06, 6);
      for (const z of [-0.95, 1.15]) k.color(STEEL).bar([s * 1.15, 0.58, z], [s * 0.72, 1.25, z], 0.065, 0.065, 6);
    }
    // Streamlined cabin fuselage, cockpit bubble and turbine cowling.
    k.color(WHITE).box([2.0, 1.45, 3.4], [0, 1.9, 0.25]);
    k.color(ACCENT).box([2.06, 0.45, 3.55], [0, 1.42, 0.25]);
    k.color(GLASS).add(new SphereGeometry(1, 10, 7), new Matrix4().makeScale(0.98, 0.76, 1.55).setPosition(0, 1.96, 1.95));
    k.color(STEEL).box([1.2, 0.65, 2.35], [0, 2.9, -0.25]);
    k.color(STEEL_DARK).bar([0, 3.15, 0.2], [0, 3.72, 0.2], 0.14, 0.12, 8);
    // Tapered tail boom, horizontal stabilizer, vertical tail fin and tail rotor shroud.
    k.color(WHITE).bar([0, 2.15, -1.3], [0, 2.25, -6.2], 0.42, 0.16, 8);
    k.color(ACCENT).box([1.85, 0.1, 0.52], [0, 2.25, -4.8]);
    k.color(ACCENT).box([0.14, 1.75, 0.85], [0, 2.75, -6.1], [0.22, 0, 0]);
    k.color(STEEL_DARK).bar([0.12, 2.55, -6.2], [0.32, 2.55, -6.2], 0.12, 0.12, 6);
    for (const a of [0, Math.PI / 2]) {
      k.color(IRON).box([0.04, 1.05, 0.12], [0.3, 2.55, -6.2], [a, 0, 0]);
    }
  },
  turns: {
    at: [0, 3.72, 0.2],
    axis: 'y',
    rate: 8.5,
    build(k) {
      k.color(STEEL_DARK).bar([0, -0.1, 0], [0, 0.18, 0], 0.26, 0.22, 8);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const dx = Math.sin(a), dz = Math.cos(a);
        k.color(IRON).box([0.22, 0.04, 4.6], [dx * 2.35, 0.06, dz * 2.35], [0, a, 0]);
        k.color(OCHRE).box([0.24, 0.045, 0.55], [dx * 4.45, 0.065, dz * 4.45], [0, a, 0]);
      }
    },
  },
};

/** Broadcast camera jib crane on a scaffold platform, with slow-sweeping turning boom and camera head. */
const cameraCrane: Model = {
  view: 380,
  build(k) {
    // Timber & steel scaffold base tower.
    for (const x of [-1.2, 1.2]) {
      for (const z of [-1.2, 1.2]) {
        k.color(STEEL_DARK).bar([x, -0.8, z], [x, 3.2, z], 0.09, 0.08, 6);
      }
      k.color(STEEL).bar([x, 0.2, -1.2], [x, 3.0, 1.2], 0.05, 0.05, 4);
      k.color(STEEL).bar([x, 0.2, 1.2], [x, 3.0, -1.2], 0.05, 0.05, 4);
    }
    k.color(PLANK).box([2.8, 0.22, 2.8], [0, 3.2, 0]);
    for (const s of [-1.3, 1.3]) {
      k.color(OCHRE).bar([-1.3, 4.15, s], [1.3, 4.15, s], 0.04, 0.04, 4);
      k.color(OCHRE).bar([s, 4.15, -1.3], [s, 4.15, 1.3], 0.04, 0.04, 4);
    }
    // Central swivel pedestal and equipment crate.
    k.color(STEEL_DARK).bar([0, 3.25, 0], [0, 4.85, 0], 0.22, 0.18, 8);
    k.color(IRON).box([0.85, 0.65, 0.65], [0.75, 3.62, -0.65]);
  },
  turns: {
    at: [0, 4.85, 0],
    axis: 'y',
    rate: 0.36,
    build(k) {
      // Pivoting triangular truss jib boom reaching 8 m out with counterweight and cinema camera.
      k.color(STEEL_DARK).box([0.55, 0.55, 0.9], [0, 0.15, 0]);
      for (const s of [-0.22, 0.22]) {
        k.color(STEEL).bar([s, 0.0, -2.8], [s * 0.65, 2.8, 7.6], 0.055, 0.045, 5);
      }
      k.color(STEEL).bar([0, 0.42, -2.8], [0, 3.15, 7.6], 0.055, 0.045, 5);
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        const z = -2.2 + 9.2 * t, y = 0.15 + 2.65 * t;
        k.color(STEEL_DARK).bar([-0.2, y, z], [0.2, y, z], 0.03, 0.03, 4);
        k.color(STEEL_DARK).bar([-0.2, y, z], [0, y + 0.38, z], 0.03, 0.03, 4);
        k.color(STEEL_DARK).bar([0.2, y, z], [0, y + 0.38, z], 0.03, 0.03, 4);
      }
      // Rear ballast plates.
      k.color(IRON).box([0.85, 0.55, 0.95], [0, -0.05, -2.85]);
      k.color(OCHRE).box([0.88, 0.14, 0.98], [0, 0.18, -2.85]);
      // Gimbal head, broadcast camera body and matte lens hood at boom tip.
      k.color(IRON).box([0.45, 0.45, 0.72], [0, 2.45, 7.65]);
      k.color(STEEL_DARK).bar([0, 2.45, 8.0], [0, 2.45, 8.45], 0.14, 0.18, 8);
      k.color(ACCENT).box([0.16, 0.12, 0.16], [0, 2.75, 7.65]);
    },
  },
};

/**
 * Sponsor-free freeride timber-and-truss finish arch:
 * Origin at left leg (x = 0), far leg at x = -22 m, overhead truss beam at y = 5.8..8.2 m.
 */
const finishArch: Model = {
  view: 620,
  build(k) {
    const span = 22;
    for (const ax of [0, -span]) {
      // Heavy stacked timber tower base & 4 corner truss posts.
      k.color(TIMBER_DARK).box([2.2, 1.4, 2.2], [ax, 0.3, 0]);
      for (const dx of [-0.75, 0.75]) {
        for (const dz of [-0.75, 0.75]) {
          k.color(TIMBER).bar([ax + dx, 0.8, dz], [ax + dx, 7.8, dz], 0.13, 0.11, 6);
        }
      }
      for (const y of [2.4, 4.4, 6.4]) {
        k.color(STEEL_DARK).bar([ax - 0.75, y, -0.75], [ax + 0.75, y, -0.75], 0.06, 0.06, 4);
        k.color(STEEL_DARK).bar([ax - 0.75, y, 0.75], [ax + 0.75, y, 0.75], 0.06, 0.06, 4);
        k.color(STEEL_DARK).bar([ax - 0.75, y, -0.75], [ax - 0.75, y, 0.75], 0.06, 0.06, 4);
        k.color(STEEL_DARK).bar([ax + 0.75, y, -0.75], [ax + 0.75, y, 0.75], 0.06, 0.06, 4);
      }
      // Corner desert flagpoles atop each tower.
      k.color(STEEL).bar([ax, 7.8, 0], [ax, 10.6, 0], 0.05, 0.035, 5);
      k.color(ACCENT).box([1.4, 0.65, 0.08], [ax + (ax === 0 ? 0.7 : -0.7), 10.1, 0]);
    }
    // Overhead steel & timber truss spanning x = 0..-22 m at y = 6.0..8.2 m.
    const mid = -span / 2;
    for (const dz of [-0.65, 0.65]) {
      k.color(STEEL_DARK).bar([0.5, 6.0, dz], [-span - 0.5, 6.0, dz], 0.11, 0.11, 6);
      k.color(STEEL_DARK).bar([0.5, 8.0, dz], [-span - 0.5, 8.0, dz], 0.11, 0.11, 6);
      for (let i = 0; i < 10; i++) {
        const x0 = -i * (span / 10), x1 = -(i + 1) * (span / 10);
        k.color(STEEL).bar([x0, 6.0, dz], [x1, 8.0, dz], 0.055, 0.055, 4);
        k.color(STEEL).bar([x0, 8.0, dz], [x1, 6.0, dz], 0.055, 0.055, 4);
      }
    }
    // Clean geometric desert-band banner (no brand logos or real event names).
    k.color(CANVAS).box([span - 2.4, 1.5, 0.18], [mid, 7.0, 0.72]);
    k.color(CANVAS).box([span - 2.4, 1.5, 0.18], [mid, 7.0, -0.72]);
    k.color(ACCENT).box([span - 2.6, 0.34, 0.24], [mid, 7.52, 0.72]).box([span - 2.6, 0.34, 0.24], [mid, 7.52, -0.72]);
    k.color(OCHRE).box([span - 2.6, 0.26, 0.24], [mid, 6.46, 0.72]).box([span - 2.6, 0.26, 0.24], [mid, 6.46, -0.72]);
    // Checkerboard finish tiles along the center band.
    for (let i = -7; i <= 7; i++) {
      k.color(i % 2 === 0 ? IRON : WHITE).box([1.15, 0.52, 0.24], [mid + i * 1.18, 7.0, 0.73]);
      k.color(i % 2 === 0 ? IRON : WHITE).box([1.15, 0.52, 0.24], [mid + i * 1.18, 7.0, -0.73]);
    }
  },
};

/** Freeride paddock canopy tent with work bench, bike stand and tall corner flags. */
const riderTent: Model = {
  view: 320,
  build(k, variant) {
    const canopy = variant % 2 === 0 ? ACCENT : TEAL;
    for (const x of [-2.1, 2.1]) {
      for (const z of [-2.1, 2.1]) {
        k.color(STEEL_DARK).bar([x, -0.5, z], [x, 2.55, z], 0.055, 0.05, 5);
      }
    }
    // Pyramidal canopy roof and valance skirt.
    k.color(canopy).add(new ConeGeometry(3.25, 1.35, 4), new Matrix4().makeRotationY(Math.PI / 4).setPosition(0, 3.22, 0));
    k.color(CANVAS).box([4.45, 0.34, 4.45], [0, 2.55, 0]);
    k.color(canopy).box([4.4, 2.25, 0.12], [0, 1.32, -2.12]);
    // Tool bench, cooler and spare wheel rack inside.
    k.color(TIMBER).box([2.8, 0.12, 0.85], [0, 0.92, -1.55]);
    for (const x of [-1.25, 1.25]) for (const z of [-1.9, -1.2]) k.color(STEEL_DARK).bar([x, 0, z], [x, 0.9, z], 0.04, 0.04, 4);
    k.color(OCHRE).box([0.75, 0.52, 0.48], [-1.45, 0.26, 0.3]);
    k.color(RUBBER).add(new CylinderGeometry(0.36, 0.36, 0.14, 10), new Matrix4().makeRotationZ(Math.PI / 2).setPosition(1.5, 0.38, -0.6));
    // Two tall paddock flags flanking the front posts.
    for (const s of [-1, 1]) {
      k.color(STEEL).bar([s * 2.25, -0.2, 2.2], [s * 2.25, 4.6, 2.2], 0.035, 0.025, 5);
      k.color(s > 0 ? OCHRE : canopy).box([0.06, 1.25, 0.52], [s * 2.25, 3.85, 2.48]);
    }
  },
};

/** Desert freeride camper van with high roof, solar rack, side awning and rear spare tyre. */
const camperVan: Model = {
  view: 360,
  build(k, variant) {
    const body = variant % 2 === 0 ? CANVAS : 0xc49c70;
    const stripe = variant % 2 === 0 ? ACCENT : TEAL;
    // Four chunky all-terrain tyres with steel rims.
    for (const s of [-1, 1]) {
      for (const z of [-1.65, 1.75]) {
        k.color(RUBBER).bar([s * 1.02 - 0.16, 0.44, z], [s * 1.02 + 0.16, 0.44, z], 0.44, 0.44, 12);
        k.color(STEEL).bar([s * 1.02 - 0.18, 0.44, z], [s * 1.02 + 0.18, 0.44, z], 0.22, 0.22, 8);
      }
    }
    // Chassis, van body, tapered nose hood and high camper roof.
    k.color(IRON).box([1.85, 0.3, 5.4], [0, 0.45, 0]);
    k.color(body).box([2.15, 1.65, 4.4], [0, 1.4, -0.45]);
    k.color(body).box([2.05, 0.95, 1.45], [0, 1.05, 2.25]);
    k.color(WHITE).box([2.0, 0.55, 4.1], [0, 2.45, -0.45]);
    // Desert stripe, bumpers and headlights.
    k.color(stripe).box([2.2, 0.3, 4.46], [0, 1.08, -0.45]);
    k.color(STEEL_DARK).box([2.18, 0.24, 0.28], [0, 0.62, 2.98]).box([2.18, 0.24, 0.28], [0, 0.62, -2.72]);
    for (const s of [-0.72, 0.72]) k.color(0xfff0c0).box([0.36, 0.24, 0.12], [s, 1.05, 2.98]);
    // Windshield and side windows.
    k.color(GLASS).box([1.88, 0.76, 0.18], [0, 1.82, 1.74], [-0.34, 0, 0]);
    for (const s of [-1, 1]) {
      k.color(GLASS).box([0.08, 0.65, 1.15], [s * 1.08, 1.8, 0.85]);
      k.color(GLASS).box([0.08, 0.58, 1.45], [s * 1.08, 1.8, -0.85]);
    }
    // Roof rack, cargo box, rolled side awning and rear spare tyre.
    k.color(STEEL_DARK).box([1.8, 0.12, 3.6], [0, 2.8, -0.45]);
    k.color(IRON).box([0.85, 0.36, 1.65], [-0.35, 3.02, -0.95]);
    k.color(OCHRE).bar([1.14, 2.25, -2.1], [1.14, 2.25, 1.1], 0.12, 0.12, 8);
    k.color(RUBBER).bar([0.45, 1.35, -2.78], [0.45, 1.35, -2.58], 0.42, 0.42, 10);
  },
};

/** Crowd bleacher stand built of stacked desert logs and heavy timber planks, populated with cheering spectators. */
const logStand: Model = {
  view: 420,
  build(k, variant) {
    const shirts = [ACCENT, OCHRE, TEAL, WHITE, 0x4e6c44, 0x8c3a3a] as const;
    // Stacked horizontal log crib walls supporting three stepped seating tiers.
    for (const x of [-5.2, -1.8, 1.8, 5.2]) {
      for (let t = 0; t < 4; t++) {
        k.color(TIMBER_DARK).bar([x, -0.6, -2.1 + t * 1.2], [x, 0.6 + t * 0.78, -2.1 + t * 1.2], 0.22, 0.2, 7);
      }
      k.color(TIMBER).bar([x, 0.4, -2.2], [x, 2.8, 1.8], 0.18, 0.18, 7);
    }
    // Back log wall and side log rails.
    for (let i = 0; i < 6; i++) {
      k.color(TIMBER, i % 2 ? 0.9 : 1.02).bar([-5.6, 0.25 + i * 0.56, 2.15], [5.6, 0.25 + i * 0.56, 2.15], 0.24, 0.24, 8);
    }
    // Four stepped heavy timber bench rows.
    for (let row = 0; row < 4; row++) {
      const y = 0.62 + row * 0.72, z = -1.9 + row * 1.15;
      k.color(PLANK, row % 2 ? 0.94 : 1.04).box([11.2, 0.18, 0.68], [0, y, z]);
      k.color(TIMBER_DARK).box([11.2, 0.14, 0.55], [0, y - 0.34, z - 0.42]);
      // Stylized crowd spectators seated & standing along the log bleachers.
      for (let s = -4; s <= 4; s++) {
        if ((s + row + variant) % 3 === 0) continue;
        const sx = s * 1.12 + (row % 2 ? 0.22 : -0.18);
        const col = shirts[Math.abs(s * 3 + row * 5 + variant) % shirts.length]!;
        k.color(col).box([0.42, 0.62, 0.28], [sx, y + 0.44, z + 0.04]);
        k.color(0xd8a882).add(new SphereGeometry(0.18, 6, 5), new Matrix4().setPosition(sx, y + 0.92, z + 0.04));
      }
    }
    // Overhead sun-shade timber pergola posts and slatted roof over the back half.
    for (const x of [-5.2, 0, 5.2]) {
      k.color(TIMBER_DARK).bar([x, 2.8, 2.05], [x, 5.1, 2.05], 0.14, 0.13, 6);
      k.color(TIMBER_DARK).bar([x, 2.1, -0.3], [x, 4.7, -0.3], 0.12, 0.11, 6);
    }
    k.color(CANVAS).box([11.6, 0.16, 3.1], [0, 4.95, 0.9], [0.16, 0, 0]);
  },
};

export const RIDGE_CAMP: Record<string, Model> = {
  start_hut: startHut,
  plank_bridge: plankBridge,
  helicopter,
  camera_crane: cameraCrane,
  finish_arch: finishArch,
  rider_tent: riderTent,
  camper_van: camperVan,
  log_stand: logStand,
};
