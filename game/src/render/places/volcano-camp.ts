/** Research camp and telemetry models for Ember Peak. Each stands on the origin and faces +Z. */
import { ConeGeometry, Matrix4, SphereGeometry, TorusGeometry } from 'three';
import { Kit, type P3 } from '../kit.ts';
import type { Model } from '../places.ts';

const STEEL = 0x42464c;
const DARK = 0x222428;
const PANEL = 0x8e9296;
const ORANGE = 0xc85218;
const YELLOW = 0xd29c1c;
const GLASS = 0x283640;
const CONCRETE = 0x5c5a5e;
const RUBBER = 0x1b1c1e;

const sphere = (k: Kit, at: P3, scale: P3, w = 10, h = 6) =>
  k.add(new SphereGeometry(1, w, h), new Matrix4().makeScale(...scale).setPosition(...at));

/** Heavy off-road wheel standing across X. */
function wheel(k: Kit, x: number, z: number, r: number, wide: number): void {
  k.color(RUBBER).bar([x - wide / 2, r, z], [x + wide / 2, r, z], r, r, 12);
  k.color(0x7c8086).bar([x - wide / 2 - 0.02, r, z], [x + wide / 2 + 0.02, r, z], r * 0.52, r * 0.52, 8);
  k.color(DARK).bar([x - wide / 2 - 0.04, r, z], [x + wide / 2 + 0.04, r, z], r * 0.2, r * 0.2, 6);
}

/** Geodesic research dome with airlock, warm lit windows, ribs and roof beacon. */
const dome: Model = {
  view: 420,
  glow: true,
  build(k, variant) {
    const r = 5.1;
    const accent = variant % 2 === 0 ? ORANGE : YELLOW;
    k.color(CONCRETE).bar([0, -0.6, 0], [0, 0.45, 0], r + 0.35, r + 0.25, 16);
    k.color(PANEL).add(
      new SphereGeometry(r, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2),
      new Matrix4().makeScale(1, 0.88, 1).setPosition(0, 0.4, 0),
    );
    // Meridian ribs and equatorial rings.
    k.color(STEEL);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI;
      for (let s = 0; s < 6; s++) {
        const t0 = (s / 6) * Math.PI, t1 = ((s + 1) / 6) * Math.PI;
        const p0: P3 = [Math.cos(a) * Math.cos(t0) * (r + 0.06), 0.4 + Math.sin(t0) * r * 0.88, Math.sin(a) * Math.cos(t0) * (r + 0.06)];
        const p1: P3 = [Math.cos(a) * Math.cos(t1) * (r + 0.06), 0.4 + Math.sin(t1) * r * 0.88, Math.sin(a) * Math.cos(t1) * (r + 0.06)];
        k.bar(p0, p1, 0.065, 0.065, 4, true);
      }
    }
    for (const [y, rr] of [[1.7, r * 0.96], [3.2, r * 0.78]] as const) {
      k.add(new TorusGeometry(rr, 0.06, 4, 16), new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, y, 0));
    }
    // Warm observation windows around the shell.
    for (const a of [0.85, 2.25, -0.85, -2.25]) {
      const wx = Math.sin(a) * (r - 0.15), wz = Math.cos(a) * (r - 0.15);
      k.color(DARK).box([1.3, 0.85, 0.24], [wx, 1.9, wz], [0, a, 0]);
      k.color(0xffb848, 1.45).box([1.05, 0.62, 0.28], [wx, 1.9, wz], [0, a, 0]);
    }
    // Entry airlock vestibule facing +Z.
    k.color(0x6e7278).box([2.8, 2.6, 2.3], [0, 1.6, 5.1]);
    k.color(accent).box([2.92, 0.28, 2.4], [0, 2.75, 5.1]).box([1.3, 2.15, 0.14], [0, 1.45, 6.26]);
    k.color(0xffc45c, 1.4).box([0.55, 0.55, 0.18], [0, 1.9, 6.28]);
    k.color(CONCRETE).box([2.4, 0.35, 0.9], [0, 0.15, 6.6]);
    // Roof cupola, solar panel and warning beacon.
    k.color(STEEL).bar([0, 4.75, 0], [0, 5.4, 0], 1.15, 0.95, 10);
    k.color(accent).bar([0, 5.4, 0], [0, 5.7, 0], 0.35, 0.25, 8);
    k.color(0xff5a1a, 1.85).add(new ConeGeometry(0.24, 0.45, 8), new Matrix4().makeTranslation(0, 5.95, 0));
    k.color(STEEL).bar([-2.2, 4.3, -1.5], [-2.2, 5.2, -1.5], 0.08, 0.08, 5);
    k.color(0x283e54).box([2.2, 0.08, 1.2], [-2.2, 5.25, -1.5], [0.42, 0.2, 0]);
  },
};

/** Tall steel lattice antenna mast visible from across the map, with a spinning scanner. */
const mast: Model = {
  view: 540,
  glow: true,
  build(k) {
    const high = 20;
    const wide = (y: number) => 1.25 * (1 - (y / high) * 0.72);
    k.color(CONCRETE).box([3.0, 0.9, 3.0], [0, -0.1, 0]);
    k.color(0x5a5e64).box([1.4, 1.4, 1.3], [0, 1.0, -0.3]);
    k.color(ORANGE).box([1.44, 0.22, 1.34], [0, 1.55, -0.3]);
    // Four tapered steel legs.
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      k.color(STEEL).bar([sx * wide(0), -0.4, sz * wide(0)], [sx * wide(high), high, sz * wide(high)], 0.075, 0.055, 5, true);
    }
    // Seven lattice bays of cross-braces and rings.
    const bays = 7;
    for (let i = 0; i < bays; i++) {
      const y0 = 0.4 + (i * (high - 0.4)) / bays;
      const y1 = 0.4 + ((i + 1) * (high - 0.4)) / bays;
      const a = wide(y0), b = wide(y1);
      k.color(i % 2 === 0 ? ORANGE : 0x868a90);
      for (const s of [-1, 1]) {
        k.bar([-a, y0, s * a], [b, y1, s * b], 0.03, 0.03, 3, true);
        k.bar([s * a, y0, -a], [s * b, y1, b], 0.03, 0.03, 3, true);
        k.bar([-b, y1, s * b], [b, y1, s * b], 0.038, 0.038, 3, true);
        k.bar([s * b, y1, -b], [s * b, y1, b], 0.038, 0.038, 3, true);
      }
    }
    // Platforms, side microwave drums and warning lamps.
    for (const y of [11.5, 19.6]) {
      const w = wide(y) * 2.4;
      k.color(STEEL).box([w, 0.14, w], [0, y, 0]);
    }
    k.color(PANEL).bar([0.85, 14.5, 0.2], [1.45, 14.5, 0.55], 0.65, 0.65, 10);
    k.color(PANEL).bar([-0.85, 16.5, -0.2], [-1.35, 16.5, -0.45], 0.52, 0.52, 10);
    k.color(STEEL).bar([0, high, 0], [0, high + 2.2, 0], 0.05, 0.025, 5);
    k.color(0xff3a18, 1.9).add(new SphereGeometry(0.24, 8, 6), new Matrix4().makeTranslation(0, high + 2.25, 0));
    k.color(0xff4a1a, 1.75).add(new SphereGeometry(0.18, 8, 6), new Matrix4().makeTranslation(0.95, 11.9, 0.95));
  },
  turns: {
    at: [0, 20.4, 0],
    axis: 'y',
    rate: 1.5,
    build(k) {
      k.color(0x8c9096).box([2.8, 0.22, 0.16], [0, 0, 0]);
      k.color(ORANGE).box([0.28, 0.34, 0.24], [1.35, 0, 0]).box([0.28, 0.34, 0.24], [-1.35, 0, 0]);
      k.color(0xffaa30, 1.7).box([0.18, 0.18, 0.28], [1.35, 0.22, 0]);
    },
  },
};

/** 6x6 expedition lab truck with cab, mobile lab box, roof gear and warm lights. */
const truck: Model = {
  view: 340,
  glow: true,
  build(k, variant) {
    const body = variant % 2 === 0 ? ORANGE : 0x3b6e82;
    for (const sx of [-1.15, 1.15]) {
      for (const z of [-2.45, -1.1, 2.35]) wheel(k, sx, z, 0.56, 0.38);
    }
    // Steel chassis, bumpers and fuel tanks.
    k.color(DARK).box([1.85, 0.34, 7.2], [0, 0.72, -0.1]).box([2.45, 0.28, 0.35], [0, 0.72, 3.65]).box([2.45, 0.25, 0.28], [0, 0.72, -3.72]);
    for (const sx of [-0.95, 0.95]) k.color(STEEL).bar([sx, 0.68, 0.3], [sx, 0.68, 1.35], 0.24, 0.24, 8);
    // Forward cab, windshield, grille and headlights.
    k.color(body).box([2.35, 1.45, 2.0], [0, 1.65, 2.45]).box([2.25, 0.55, 0.8], [0, 1.25, 3.25]);
    k.color(GLASS).box([2.1, 0.68, 0.08], [0, 2.02, 3.44], [-0.24, 0, 0]).box([2.38, 0.62, 0.9], [0, 1.96, 2.55]);
    k.color(DARK).box([1.6, 0.42, 0.08], [0, 1.22, 3.66]);
    k.color(0xffe8b0, 1.65).box([0.34, 0.2, 0.08], [-0.88, 1.15, 3.66]).box([0.34, 0.2, 0.08], [0.88, 1.15, 3.66]);
    // Roof lightbar and snorkel exhaust.
    k.color(STEEL).box([1.7, 0.14, 0.24], [0, 2.48, 2.85]).bar([-1.22, 1.2, 1.55], [-1.22, 2.95, 1.55], 0.06, 0.055, 6);
    k.color(0xffaa28, 1.75).box([0.45, 0.16, 0.18], [-0.52, 2.56, 2.85]).box([0.45, 0.16, 0.18], [0.52, 2.56, 2.85]);
    // Mobile lab box with ribs, stripe, lit windows and roof dish.
    k.color(PANEL).box([2.45, 2.15, 4.75], [0, 2.08, -1.2]);
    k.color(body).box([2.5, 0.34, 4.8], [0, 1.55, -1.2]);
    for (let i = 0; i < 6; i++) {
      const z = -3.3 + i * 0.85;
      k.color(0x70747a).box([2.52, 2.1, 0.08], [0, 2.08, z]);
    }
    for (const z of [-2.4, -0.7]) {
      k.color(DARK).box([2.5, 0.62, 0.95], [0, 2.38, z]);
      k.color(0xffc258, 1.45).box([2.53, 0.48, 0.8], [0, 2.38, z]);
    }
    // Roof rack, crate and folded dish.
    k.color(STEEL).box([2.2, 0.14, 3.6], [0, 3.24, -1.3]).box([0.9, 0.45, 1.1], [-0.45, 3.5, -2.2]);
    k.color(0x888c92).add(new ConeGeometry(0.65, 0.24, 10), new Matrix4().makeRotationX(0.55).setPosition(0.4, 3.62, -0.3));
    // Rear ladder.
    k.color(STEEL);
    for (const x of [-0.65, -0.2]) k.bar([x, 0.7, -3.66], [x, 3.25, -3.66], 0.025, 0.025, 4);
    for (let y = 1.0; y <= 3.1; y += 0.42) k.bar([-0.65, y, -3.66], [-0.2, y, -3.66], 0.02, 0.02, 4);
  },
};

/** Geothermal core drill rig with A-frame derrick and rotating drill string. */
const drill: Model = {
  view: 380,
  glow: true,
  build(k) {
    // Heavy crawler tracks and steel skid deck.
    for (const sx of [-1.45, 1.45]) {
      k.color(DARK).box([0.65, 0.72, 4.3], [sx, 0.32, 0]);
      for (const z of [-1.75, 1.75]) k.color(STEEL).bar([sx - 0.35, 0.32, z], [sx + 0.35, 0.32, z], 0.36, 0.36, 8);
    }
    k.color(STEEL).box([3.2, 0.45, 4.5], [0, 0.85, 0]).color(CONCRETE).box([3.5, 0.35, 4.8], [0, -0.15, 0]);
    // Power pack, mud tank and control console.
    k.color(YELLOW).box([1.7, 1.45, 2.2], [-0.5, 1.8, -0.9]);
    k.color(DARK).box([0.6, 1.1, 0.14], [-0.5, 1.8, -2.02]).bar([-0.9, 2.5, -1.5], [-0.9, 3.6, -1.5], 0.09, 0.09, 6);
    k.color(0x526470).bar([0.95, 1.1, -0.9], [0.95, 2.55, -0.9], 0.62, 0.62, 10);
    k.color(STEEL).box([0.75, 1.25, 0.65], [1.1, 1.65, 0.85]);
    k.color(0xffaa2a, 1.6).box([0.55, 0.32, 0.1], [1.1, 2.0, 1.2]);
    // Tall A-frame lattice derrick at z = 1.45.
    const top = 11.0;
    for (const sx of [-1.05, 1.05]) {
      k.color(YELLOW).bar([sx, 1.0, 1.95], [sx * 0.42, top, 1.45], 0.095, 0.07, 5, true);
      k.bar([sx, 1.0, 0.85], [sx * 0.42, top, 1.45], 0.08, 0.06, 5, true);
    }
    for (let i = 1; i <= 6; i++) {
      const t = i / 6, y = 1.0 + t * (top - 1.0), w = 1.05 * (1 - 0.58 * t), z = 1.95 - 0.5 * t;
      k.color(STEEL).bar([-w, y, z], [w, y, z], 0.045, 0.045, 4, true);
      k.bar([-w, y, z], [w * 0.85, y - 1.3, z + 0.08], 0.03, 0.03, 3, true);
    }
    k.color(ORANGE).box([1.2, 0.5, 0.9], [0, top + 0.15, 1.45]);
    k.color(0xff4c18, 1.85).add(new SphereGeometry(0.22, 8, 6), new Matrix4().makeTranslation(0, top + 0.62, 1.45));
    // Spare drill pipe rack on side.
    for (let i = 0; i < 4; i++) k.color(0x767c82).bar([-1.52, 1.25 + i * 0.14, -1.9], [-1.52, 1.25 + i * 0.14, 1.7], 0.055, 0.055, 6);
  },
  turns: {
    at: [0, 1.05, 1.45],
    axis: 'y',
    rate: 4.4,
    build(k) {
      k.color(0x7a8088).bar([0, -1.2, 0], [0, 8.6, 0], 0.14, 0.12, 8);
      k.color(ORANGE).bar([0, 0.15, 0], [0, 0.45, 0], 0.58, 0.58, 10);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        k.color(DARK).box([0.14, 0.16, 0.45], [Math.sin(a) * 0.48, 0.3, Math.cos(a) * 0.48], [0, a, 0]);
      }
      for (let i = 0; i < 5; i++) {
        const y = 1.2 + i * 1.4, a = i * 1.1;
        k.color(YELLOW).box([0.42, 0.12, 0.12], [0, y, 0], [0, a, 0]);
      }
    },
  },
};

/** Tripod seismic station with solar panel, pelican case, geophone drum and beacon LED. */
const seismometer: Model = {
  view: 240,
  glow: true,
  build(k) {
    // Ground-buried geophone sensor drum.
    k.color(ORANGE).bar([0, -0.35, 0.55], [0, 0.28, 0.55], 0.26, 0.24, 12);
    k.color(DARK).bar([0, 0.26, 0.55], [0, 0.36, 0.55], 0.18, 0.18, 8);
    // Tripod legs and central mast.
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      k.color(0x7c8086).bar([Math.cos(a) * 0.85, -0.3, Math.sin(a) * 0.85], [Math.cos(a) * 0.12, 1.55, Math.sin(a) * 0.12], 0.04, 0.035, 6);
      k.color(STEEL).bar([Math.cos(a) * 0.5, 0.55, Math.sin(a) * 0.5], [0, 0.55, 0], 0.025, 0.025, 4);
    }
    k.color(0x7c8086).bar([0, -0.2, 0], [0, 2.55, 0], 0.045, 0.03, 6);
    // Waterproof yellow telemetry box and coiled cable.
    k.color(YELLOW).box([0.56, 0.42, 0.42], [0, 1.08, 0.18]);
    k.color(DARK).box([0.6, 0.07, 0.46], [0, 1.28, 0.18]).bar([0, 0.88, 0.24], [0, 0.26, 0.52], 0.025, 0.025, 5);
    // Tilted solar panel.
    k.color(STEEL).box([0.84, 0.06, 0.62], [0, 1.78, -0.22], [0.55, 0, 0]);
    k.color(0x1f3850).box([0.74, 0.07, 0.52], [0, 1.81, -0.21], [0.55, 0, 0]);
    // Top Yagi antenna elements and glowing status beacon.
    k.color(0x888c90).bar([0, 2.38, -0.45], [0, 2.38, 0.55], 0.022, 0.022, 4);
    for (const [z, w] of [[-0.32, 0.72], [0.05, 0.58], [0.4, 0.44]] as const) k.box([w, 0.024, 0.024], [0, 2.38, z]);
    k.color(0xff5a18, 1.85).add(new SphereGeometry(0.09, 8, 6), new Matrix4().makeTranslation(0, 2.6, 0));
  },
};

/** Small research helicopter sitting on its helipad with a turning main rotor. */
const heli: Model = {
  view: 480,
  glow: true,
  build(k) {
    // Octagonal concrete helipad deck with painted circle, H mark and corner lights.
    k.color(CONCRETE).bar([0, -0.5, 0], [0, 0.28, 0], 4.5, 4.35, 8);
    k.color(0x3a3c40).bar([0, 0.28, 0], [0, 0.34, 0], 3.9, 3.9, 8);
    k.color(YELLOW).add(new TorusGeometry(3.25, 0.1, 4, 20), new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0.35, 0));
    k.color(0xd8d6cc).box([0.28, 0.04, 2.4], [-0.95, 0.36, 0]).box([0.28, 0.04, 2.4], [0.95, 0.36, 0]).box([1.9, 0.04, 0.28], [0, 0.36, 0]);
    for (const [x, z] of [[-2.9, -2.9], [2.9, -2.9], [2.9, 2.9], [-2.9, 2.9]] as const) {
      k.color(DARK).bar([x, 0.28, z], [x, 0.48, z], 0.14, 0.12, 6);
      k.color(0xffaa24, 1.75).add(new SphereGeometry(0.11, 6, 5), new Matrix4().makeTranslation(x, 0.54, z));
    }
    // Helicopter skids and struts.
    for (const sx of [-1.05, 1.05]) {
      k.color(STEEL).bar([sx, 0.44, -1.65], [sx, 0.44, 1.85], 0.06, 0.06, 6);
      k.bar([sx, 0.44, 1.85], [sx, 0.68, 2.25], 0.055, 0.05, 6);
      for (const z of [-0.85, 0.95]) k.bar([sx, 0.44, z], [sx * 0.68, 1.25, z], 0.05, 0.045, 6);
    }
    // Fuselage cabin, nose canopy, engine cowling and rotor mast.
    sphere(k.color(ORANGE), [0, 1.75, 0.35], [1.05, 0.85, 2.05], 12, 8);
    k.color(0x9a9ea2).box([1.95, 0.26, 2.3], [0, 1.55, 0.25]);
    sphere(k.color(GLASS), [0, 1.85, 1.38], [0.92, 0.64, 1.08], 10, 6);
    k.color(DARK).box([1.15, 0.56, 1.7], [0, 2.58, -0.05]).bar([0.36, 2.55, -0.9], [0.36, 2.55, -1.35], 0.14, 0.12, 6);
    k.color(STEEL).bar([0, 2.65, 0.25], [0, 3.35, 0.25], 0.13, 0.1, 8);
    // Tail boom, stabilizers and tail rotor.
    k.color(ORANGE).bar([0, 2.0, -1.1], [0, 2.05, -4.65], 0.38, 0.14, 8);
    k.color(DARK).box([1.55, 0.08, 0.45], [0, 2.02, -3.55]);
    k.color(ORANGE).box([0.14, 1.35, 0.72], [0, 2.35, -4.65], [-0.28, 0, 0]);
    k.color(YELLOW).box([0.16, 0.24, 0.66], [0, 2.85, -4.78], [-0.28, 0, 0]);
    k.color(STEEL).bar([0.08, 2.1, -4.65], [0.3, 2.1, -4.65], 0.08, 0.06, 6);
    k.color(DARK).box([0.04, 1.05, 0.12], [0.32, 2.1, -4.65]).box([0.04, 0.12, 1.05], [0.32, 2.1, -4.65]);
  },
  turns: {
    at: [0, 3.38, 0.25],
    axis: 'y',
    rate: 9.5,
    build(k) {
      k.color(DARK).bar([0, -0.14, 0], [0, 0.16, 0], 0.28, 0.22, 8);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const m = new Matrix4().makeRotationY(a);
        const blade = new Kit();
        blade.color(0x282b30).box([0.24, 0.04, 3.55], [0, 0.02, 2.05]);
        blade.color(YELLOW).box([0.24, 0.045, 0.5], [0, 0.02, 4.05]);
        k.add(blade.build(), m);
      }
    },
  },
};

/** Volcanic hazard warning sign on steel frame with glowing top strobe. */
const warn: Model = {
  view: 240,
  glow: true,
  build(k, variant) {
    for (const sx of [-0.62, 0.62]) {
      k.color(CONCRETE).box([0.42, 0.55, 0.42], [sx, -0.12, 0]);
      k.color(STEEL).bar([sx, 0, 0], [sx, 2.55, 0], 0.05, 0.045, 6);
      k.bar([sx, 0.15, -0.6], [sx, 1.75, 0], 0.035, 0.035, 5);
    }
    k.color(STEEL).box([1.45, 0.08, 0.08], [0, 1.05, 0]).box([1.45, 0.08, 0.08], [0, 2.35, 0]);
    // Main hazard diamond and lower rectangular stripe board.
    k.color(DARK).box([1.18, 1.18, 0.09], [0, 1.88, 0.06], [0, 0, Math.PI / 4]);
    k.color(YELLOW).box([1.02, 1.02, 0.1], [0, 1.88, 0.07], [0, 0, Math.PI / 4]);
    // Inner volcano / hazard icon.
    k.color(variant % 2 === 0 ? 0xb82414 : DARK)
      .add(new ConeGeometry(0.32, 0.46, 4), new Matrix4().makeRotationY(Math.PI / 4).setPosition(0, 1.82, 0.12));
    k.color(ORANGE).box([1.42, 0.36, 0.08], [0, 0.88, 0.06]);
    for (const x of [-0.45, 0, 0.45]) k.color(DARK).box([0.16, 0.38, 0.09], [x, 0.88, 0.07], [0, 0, 0.38]);
    // Flashing amber beacon on top.
    k.color(STEEL).bar([0, 2.55, 0], [0, 2.72, 0], 0.08, 0.08, 6);
    k.color(0xff8418, 1.85).add(new SphereGeometry(0.14, 8, 6), new Matrix4().makeTranslation(0, 2.86, 0));
  },
};

/** Volcanic telemetry beacon tower with a turning spotlight head. */
const beacon: Model = {
  view: 380,
  glow: true,
  build(k) {
    k.color(CONCRETE).bar([0, -0.4, 0], [0, 0.35, 0], 0.95, 0.85, 8);
    for (const [x, z] of [[-0.62, -0.62], [0.62, -0.62], [0.62, 0.62], [-0.62, 0.62]] as const) {
      k.color(STEEL).bar([x, 0, z], [x * 0.36, 5.2, z * 0.36], 0.055, 0.04, 5, true);
    }
    for (let i = 1; i <= 4; i++) {
      const y = i * 1.15, w = 0.62 * (1 - 0.64 * (y / 5.2));
      k.color(i % 2 === 0 ? ORANGE : 0x767a80);
      for (const s of [-1, 1]) {
        k.bar([-w, y, s * w], [w, y, s * w], 0.028, 0.028, 3, true);
        k.bar([s * w, y, -w], [s * w, y, w], 0.028, 0.028, 3, true);
      }
    }
    k.color(ORANGE).box([0.75, 0.55, 0.75], [0, 5.2, 0]);
    k.color(DARK).box([0.85, 0.1, 0.85], [0, 5.5, 0]);
    k.color(0x243b52).box([0.8, 0.06, 0.5], [0, 3.6, 0.58], [0.55, 0, 0]);
  },
  turns: {
    at: [0, 5.82, 0],
    axis: 'y',
    rate: 2.6,
    build(k) {
      k.color(STEEL).bar([0, -0.25, 0], [0, 0.28, 0], 0.22, 0.22, 8);
      k.color(0x7a7470).box([1.4, 0.06, 0.08], [0, 0.06, 0]).box([0.08, 0.06, 1.4], [0, 0.06, 0]);
      k.color(0xff7e22, 1.85).box([0.24, 0.26, 0.24], [0.68, 0.08, 0]).box([0.24, 0.26, 0.24], [-0.68, 0.08, 0]);
      k.color(0xffaa38, 1.7).add(new ConeGeometry(0.22, 0.38, 8), new Matrix4().makeTranslation(0, 0.42, 0));
    },
  },
};

export const CAMP_MODELS: Record<string, Model> = {
  dome, mast, truck, drill, seismometer, heli, warn, beacon,
};
