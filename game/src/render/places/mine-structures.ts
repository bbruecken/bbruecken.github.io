/** Industrial buildings, conveyors, tanks, rail wagons, props and dust plumes for Copper Pit. */
import { ConeGeometry, Matrix4, SphereGeometry, TorusGeometry } from 'three';
import type { P3 } from '../kit.ts';
import type { Model } from '../places.ts';
import { noise2, seeded } from '../rand.ts';

const STEEL = 0x6c737a;
const STEEL_LIGHT = 0x9aa2a8;
const STEEL_DARK = 0x363b42;
const IRON = 0x22252a;
const CONCRETE = 0x8d887e;
const RUST = 0x8f4326;
const COPPER = 0x488878;
const ORE = 0xa2542e;
const CAT = 0xe2a41e;
const CAT_DARK = 0xb87e12;
const RED = 0xb43020;
const WHITE = 0xece8de;
const GLASS = 0x2a3d4a;
const WOOD = 0x6f553c;

/** Sloped mining conveyor belt on braced steel trestle legs (18 m long) with turning head pulley. */
const conveyor: Model = {
  view: 420,
  build(k) {
    const legAt = [[-7.2, 1.7], [-2.4, 3.3], [2.4, 4.9], [7.2, 6.5]] as const;
    for (const [z, h] of legAt) {
      for (const s of [-1, 1]) k.color(STEEL).bar([s * 1.15, -0.8, z], [s * 0.95, h, z], 0.11, 0.09, 6);
      k.color(STEEL_DARK).bar([-1.05, h * 0.5, z], [1.05, h * 0.5, z], 0.06, 0.06, 4);
      k.color(STEEL_DARK).bar([-1.1, 0.2, z], [0.98, h - 0.3, z], 0.055, 0.055, 4);
      k.color(CONCRETE).box([2.8, 0.55, 0.8], [0, -0.2, z]);
    }
    // Sloped truss frame, rubber belt, side skirts, walkway rail and ore lumps.
    const tilt = -0.322;
    k.color(STEEL_LIGHT).box([2.3, 0.48, 17.6], [0, 4.2, 0], [tilt, 0, 0]);
    k.color(IRON).box([1.65, 0.14, 17.5], [0, 4.48, 0], [tilt, 0, 0]);
    for (const s of [-1, 1]) {
      k.color(CAT).box([0.14, 0.38, 17.4], [s * 0.98, 4.62, 0], [tilt, 0, 0]);
      k.color(STEEL).bar([s * 1.38, 2.4, -8.2], [s * 1.38, 7.6, 8.2], 0.045, 0.045, 4);
    }
    for (let i = -3; i <= 3; i++) {
      const z = i * 2.3, y = 4.55 + z * 0.33;
      k.color(i % 2 === 0 ? ORE : RUST).add(new SphereGeometry(0.55, 7, 5), new Matrix4().makeScale(1.1, 0.55, 1.3).setPosition(0, y, z));
    }
    // Tail hopper chute at z = -8.4.
    k.color(STEEL_DARK).box([2.6, 1.5, 2.2], [0, 2.1, -8.4]);
  },
  turns: {
    at: [0, 6.95, 8.75],
    axis: 'x',
    rate: 3.1,
    build(k) {
      k.color(CAT).bar([-1.05, 0, 0], [1.05, 0, 0], 0.48, 0.48, 12);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        k.color(IRON).box([2.12, 0.1, 0.14], [0, Math.sin(a) * 0.48, Math.cos(a) * 0.48], [-a, 0, 0]);
      }
    },
  },
};

/** Elevated 24 m conveyor bridge spanning over the racing lane; origin is at the near tower (z=0), far tower at z=24. */
const conveyorBridge: Model = {
  view: 540,
  build(k) {
    // Twin heavy 4-leg steel support towers at z = 0 and z = 24 m.
    for (const tz of [0, 24]) {
      k.color(CONCRETE).box([3.0, 0.9, 3.0], [0, -0.35, tz]);
      for (const x of [-1.15, 1.15]) for (const dz of [-1.15, 1.15]) {
        k.color(STEEL_DARK).bar([x, -0.7, tz + dz], [x, 6.2, tz + dz], 0.13, 0.12, 6);
      }
      for (const y of [2.0, 4.0, 6.0]) {
        k.color(STEEL).bar([-1.15, y, tz - 1.15], [1.15, y, tz - 1.15], 0.07, 0.07, 4);
        k.color(STEEL).bar([-1.15, y, tz + 1.15], [1.15, y, tz + 1.15], 0.07, 0.07, 4);
        k.color(STEEL).bar([-1.15, y, tz - 1.15], [-1.15, y, tz + 1.15], 0.07, 0.07, 4);
        k.color(STEEL).bar([1.15, y, tz - 1.15], [1.15, y, tz + 1.15], 0.07, 0.07, 4);
      }
      for (const x of [-1.15, 1.15]) {
        k.color(STEEL).bar([x, 0.2, tz - 1.15], [x, 3.8, tz + 1.15], 0.06, 0.06, 4);
        k.color(STEEL).bar([x, 3.8, tz - 1.15], [x, 6.0, tz + 1.15], 0.06, 0.06, 4);
      }
    }
    // Elevated overhead gallery (bottom at y = 5.75 m so bikes pass freely beneath).
    k.color(STEEL_DARK).box([2.8, 0.4, 27.6], [0, 6.0, 12]);
    k.color(IRON).box([1.8, 0.16, 27.2], [0, 6.32, 12]);
    // Arched corrugated hood + truss diagonals along the 24 m span.
    k.color(STEEL_LIGHT).box([2.6, 1.35, 26.8], [0, 7.15, 12]);
    k.color(RUST, 0.9).box([2.85, 0.28, 27.2], [0, 7.95, 12]);
    for (let i = 0; i < 8; i++) {
      const z0 = 0.5 + i * 2.9, z1 = z0 + 2.9;
      for (const s of [-1, 1]) {
        k.color(CAT).bar([s * 1.42, 6.0, z0], [s * 1.42, 7.8, z1], 0.07, 0.07, 4);
        k.color(STEEL_DARK).bar([s * 1.42, 6.0, z0], [s * 1.42, 7.8, z0], 0.07, 0.07, 4);
      }
    }
    // Yellow-and-black clearance hazard stripes across the bottom girders on both sides.
    for (let i = 0; i < 10; i++) {
      const z = 5.5 + i * 1.4;
      k.color(i % 2 === 0 ? CAT : IRON).box([2.92, 0.34, 1.38], [0, 5.95, z]);
    }
    // Side inspection catwalk and railing.
    k.color(STEEL).box([0.75, 0.1, 26.4], [1.85, 6.15, 12]);
    k.color(CAT).bar([2.2, 7.15, -1], [2.2, 7.15, 25], 0.05, 0.05, 4);
  },
  turns: {
    at: [0, 6.5, 25.4],
    axis: 'x',
    rate: 3.4,
    build(k) {
      k.color(CAT).bar([-1.05, 0, 0], [1.05, 0, 0], 0.52, 0.52, 12);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        k.color(IRON).box([2.15, 0.12, 0.14], [0, Math.sin(a) * 0.52, Math.cos(a) * 0.52], [-a, 0, 0]);
      }
    },
  },
};

/** Primary gyratory crusher tower (~14 x 12 x 19 m) with dump hopper, stairs and jib crane. */
const crusher: Model = {
  view: 820,
  build(k) {
    // Battered concrete primary foundation & retaining pocket.
    k.color(CONCRETE).box([14.0, 7.8, 12.0], [0, 3.3, 0]);
    k.color(CONCRETE, 0.85).box([14.4, 1.2, 12.4], [0, 7.3, 0]);
    // Upper steel crusher house with ribbed cladding panels.
    k.color(STEEL).box([11.8, 7.8, 10.2], [0, 11.4, 0]);
    for (let i = -5; i <= 5; i++) {
      k.color(STEEL_DARK, i % 2 ? 0.9 : 1.05).box([0.22, 7.6, 10.32], [i * 1.12, 11.4, 0]);
    }
    k.color(RUST).box([12.2, 1.1, 10.6], [0, 14.9, 0]);
    // Open steel dump hopper funnel at top.
    k.color(STEEL_DARK).box([8.4, 2.2, 7.6], [0, 16.4, 0]).color(ORE).box([6.8, 0.8, 6.2], [0, 17.2, 0]);
    // Glazed operator booth jutting out on the front.
    k.color(CAT).box([4.2, 2.8, 2.8], [0, 12.6, 6.2]).color(GLASS).box([3.7, 1.4, 2.9], [0, 12.9, 6.2]);
    // Exterior steel zig-zag stair flights up the +X wall.
    for (let f = 0; f < 3; f++) {
      const y0 = 0.2 + f * 4.4, y1 = y0 + 4.4;
      const z0 = f % 2 === 0 ? -4.2 : 4.2, z1 = -z0;
      k.color(STEEL_DARK).bar([7.3, y0, z0], [7.3, y1, z1], 0.14, 0.14, 5);
      k.color(CAT).bar([7.7, y0 + 1.0, z0], [7.7, y1 + 1.0, z1], 0.05, 0.05, 4);
      k.color(STEEL).box([1.3, 0.2, 2.2], [7.3, y1, z1]);
    }
    // Roof service jib crane.
    k.color(CAT).bar([-4.2, 15.2, -3.5], [-4.2, 20.6, -3.5], 0.34, 0.28, 8);
    k.color(CAT).bar([-4.2, 20.1, -3.5], [3.5, 20.1, 1.8], 0.24, 0.2, 6);
    k.color(IRON).bar([2.4, 19.9, 1.1], [2.4, 17.5, 1.1], 0.06, 0.06, 4);
    // Hazard stripes at ground base.
    for (let i = -3; i <= 3; i++) k.color(i % 2 === 0 ? CAT : IRON).box([1.8, 0.7, 0.16], [i * 1.9, 1.2, 6.08]);
  },
};

/** Large copper sorting & processing plant with twin 30 m smokestacks and glowing windows. */
const plant: Model = {
  view: 960,
  glow: true,
  build(k) {
    // Concrete base plinth.
    k.color(CONCRETE).box([28.4, 1.6, 18.4], [0, 0.2, 0]);
    // Main mill hall and taller stepped clerestory bay.
    k.color(STEEL).box([27.6, 11.5, 17.6], [0, 6.5, 0]);
    k.color(STEEL_LIGHT).box([19.2, 5.2, 11.8], [-2.5, 14.5, 0]);
    k.color(RUST).box([28.4, 0.55, 18.4], [0, 12.4, 0]).box([20.0, 0.5, 12.5], [-2.5, 17.3, 0]);
    // Vertical corrugated siding ribs along front & back walls.
    for (let i = -8; i <= 8; i++) {
      k.color(STEEL_DARK, i % 2 ? 0.92 : 1.04).box([0.26, 11.2, 17.8], [i * 1.65, 6.5, 0]);
    }
    // Warm glowing factory window strips (bright > 0.85 triggers WORN_GLOW).
    for (const s of [-1, 1]) {
      for (const x of [-9.5, -3.2, 3.2, 9.5]) {
        k.color(0xfff0c2).box([4.2, 1.6, 0.16], [x, 8.8, s * 8.88]);
      }
      k.color(0xffeeb8).box([15.4, 1.3, 0.16], [-2.5, 14.8, s * 5.98]);
    }
    // Three conical ore cyclone bins along the +X end.
    for (const z of [-5.2, 0, 5.2]) {
      k.color(STEEL_LIGHT).bar([15.2, 4.5, z], [15.2, 11.2, z], 2.1, 2.1, 12);
      k.color(STEEL_DARK).add(new ConeGeometry(2.1, 3.2, 12), new Matrix4().makeRotationX(Math.PI).setPosition(15.2, 2.9, z));
      k.color(RUST).bar([15.2, 11.2, z], [15.2, 12.2, z], 2.15, 1.2, 12);
    }
    // Twin towering 30 m industrial chimneys with red-and-white warning bands & glowing tips.
    for (const z of [-4.2, 4.2]) {
      k.color(STEEL_DARK).bar([9.5, 0.5, z], [9.5, 22.5, z], 1.7, 1.25, 12);
      k.color(RED).bar([9.5, 22.5, z], [9.5, 25.0, z], 1.25, 1.15, 12);
      k.color(WHITE).bar([9.5, 25.0, z], [9.5, 27.5, z], 1.15, 1.05, 12);
      k.color(RED).bar([9.5, 27.5, z], [9.5, 29.8, z], 1.05, 0.98, 12);
      k.color(0xffd088).bar([9.5, 29.8, z], [9.5, 30.3, z], 0.65, 0.65, 8);
    }
    // Loading bay dark doorway and steel canopy.
    k.color(IRON).box([6.2, 4.6, 0.2], [-9.5, 3.1, 8.84]).color(CAT).box([7.2, 0.35, 3.2], [-9.5, 5.7, 10.2]);
  },
};

/** Portable mine site office cabins (stacked two-story or single wide). */
const cabin: Model = {
  view: 340,
  build(k, variant) {
    const stacked = variant % 2 === 0;
    const wall = variant % 3 === 1 ? 0xd4cbb8 : WHITE;
    // Concrete pier blocks.
    for (const x of [-1.4, 1.4]) for (const z of [-3.8, 0, 3.8]) k.color(CONCRETE).box([0.6, 0.7, 0.6], [x, 0.05, z]);
    const floor = (y: number) => {
      k.color(wall).box([3.6, 2.65, 9.0], [0, y + 1.35, 0]);
      k.color(RUST).box([3.7, 0.25, 9.1], [0, y + 2.68, 0]).box([3.7, 0.22, 9.1], [0, y + 0.14, 0]);
      // Corrugation ribs & framed windows on both flanks.
      for (let i = -3; i <= 3; i++) k.color(wall, 0.88).box([3.66, 2.3, 0.12], [0, y + 1.38, i * 1.3]);
      for (const s of [-1, 1]) {
        for (const z of [-2.4, 0.4, 2.8]) {
          k.color(STEEL_DARK).box([0.1, 1.1, 1.25], [s * 1.82, y + 1.55, z]).color(GLASS).box([0.14, 0.9, 1.05], [s * 1.83, y + 1.55, z]);
        }
      }
      // Door and AC unit on the ends.
      k.color(STEEL_DARK).box([1.05, 2.1, 0.14], [0.55, y + 1.1, 4.52]).color(STEEL_LIGHT).box([0.85, 0.6, 0.6], [-0.9, y + 1.9, -4.75]);
    };
    floor(0.35);
    if (stacked) {
      floor(3.05);
      // Exterior steel access stair to upper cabin.
      k.color(STEEL_DARK).bar([2.15, 0.2, 1.2], [2.15, 3.1, 4.6], 0.12, 0.12, 5);
      k.color(CAT).bar([2.45, 1.1, 1.2], [2.45, 4.0, 4.6], 0.045, 0.045, 4);
      k.color(STEEL).box([1.3, 0.16, 1.8], [2.05, 3.1, 4.6]);
      k.color(CAT).bar([-1.8, 6.45, -4.4], [-1.8, 6.45, 4.4], 0.045, 0.045, 4).bar([1.8, 6.45, -4.4], [1.8, 6.45, 4.4], 0.045, 0.045, 4);
    } else {
      // Wide safety sign board on roof for single dispatch trailer.
      k.color(CAT).box([0.2, 1.1, 5.2], [1.5, 3.65, 0]).color(IRON).box([0.26, 0.72, 4.7], [1.5, 3.65, 0]);
    }
  },
};

/** Portable 14 m mine floodlight mast with generator trailer and glowing lamps. */
const lightMast: Model = {
  view: 480,
  glow: true,
  build(k) {
    // Towable diesel generator trailer base with 2 wheels and 4 outriggers.
    k.color(IRON).box([1.9, 0.35, 3.0], [0, 0.65, 0]).color(CAT).box([1.65, 1.15, 2.35], [0, 1.35, -0.15]);
    for (const s of [-1, 1]) {
      k.color(0x1b1c1e).bar([s * 1.05 - 0.16, 0.45, -0.2], [s * 1.05 + 0.16, 0.45, -0.2], 0.45, 0.45, 10);
      k.color(CAT).bar([s * 1.05 - 0.18, 0.45, -0.2], [s * 1.05 + 0.18, 0.45, -0.2], 0.22, 0.22, 8);
      for (const z of [-1.45, 1.45]) {
        k.color(STEEL).bar([s * 0.9, 0.65, z], [s * 1.45, 0.05, z], 0.07, 0.07, 5);
        k.color(IRON).box([0.36, 0.1, 0.36], [s * 1.45, 0.05, z]);
      }
    }
    // Tapered 4-chord steel lattice mast rising to y = 13.6 m.
    const w0 = 0.42, w1 = 0.16;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      k.color(STEEL_LIGHT).bar([sx * w0, 1.8, sz * w0], [sx * w1, 13.5, sz * w1], 0.055, 0.04, 5);
    }
    for (let i = 0; i < 6; i++) {
      const t0 = i / 6, t1 = (i + 1) / 6;
      const y0 = 1.9 + 11.5 * t0, y1 = 1.9 + 11.5 * t1;
      const a = w0 + (w1 - w0) * t0, b = w0 + (w1 - w0) * t1;
      k.color(STEEL).bar([-a, y0, a], [b, y1, b], 0.03, 0.03, 4).bar([a, y0, -a], [-b, y1, -b], 0.03, 0.03, 4);
      k.color(STEEL).bar([-b, y1, b], [b, y1, b], 0.035, 0.035, 4).bar([-b, y1, -b], [b, y1, -b], 0.035, 0.035, 4);
    }
    // Crossbar and 4 bright glowing floodlight fixtures.
    k.color(STEEL_DARK).box([3.4, 0.2, 0.22], [0, 13.6, 0]);
    for (const x of [-1.35, -0.45, 0.45, 1.35]) {
      k.color(STEEL_DARK).box([0.65, 0.55, 0.35], [x, 14.0, 0], [0.35, 0, 0]);
      k.color(0xfffbe6).box([0.56, 0.44, 0.12], [x, 13.92, 0.18], [0.35, 0, 0]);
    }
  },
};

/** Large bolted steel mine water tank (9 m diameter x 8.5 m high) with caged ladder and piping. */
const waterTank: Model = {
  view: 420,
  build(k, variant) {
    const body = variant % 2 === 0 ? 0x9aa4aa : 0xb2aa9a;
    const r = 4.4;
    k.color(CONCRETE).bar([0, -0.6, 0], [0, 0.55, 0], r + 0.35, r + 0.35, 16);
    for (let i = 0; i < 6; i++) {
      const y0 = 0.5 + i * 1.12;
      k.color(body, i % 2 ? 0.92 : 1.0).bar([0, y0, 0], [0, y0 + 1.12, 0], r, r, 18, true);
      k.color(STEEL_DARK).bar([0, y0 + 1.08, 0], [0, y0 + 1.16, 0], r + 0.06, r + 0.06, 18, true);
    }
    k.color(STEEL_LIGHT).add(new ConeGeometry(r + 0.2, 1.5, 18), new Matrix4().makeTranslation(0, 7.95, 0));
    k.color(STEEL_DARK).bar([0, 8.6, 0], [0, 9.15, 0], 0.55, 0.45, 8);
    // Side ladder and outlet pipe.
    for (const x of [-0.26, 0.26]) k.color(CAT).bar([x, 0.5, r + 0.22], [x, 7.6, r + 0.22], 0.04, 0.04, 4);
    for (let i = 0; i < 12; i++) k.color(CAT).bar([-0.26, 0.9 + i * 0.56, r + 0.22], [0.26, 0.9 + i * 0.56, r + 0.22], 0.025, 0.025, 4);
    k.color(0x2d7490).bar([r - 0.1, 1.2, 0], [r + 1.3, 1.2, 0], 0.24, 0.24, 8).bar([r + 1.2, 0.0, 0], [r + 1.2, 1.3, 0], 0.24, 0.24, 8);
  },
};

/** Horizontal diesel fuel storage tank on concrete saddles inside a containment bund. */
const fuelTank: Model = {
  view: 340,
  build(k) {
    // Containment concrete bund walls & floor.
    k.color(CONCRETE).box([3.6, 0.4, 8.2], [0, 0.0, 0]);
    for (const s of [-1, 1]) {
      k.color(CONCRETE, 0.92).box([0.28, 0.85, 8.2], [s * 1.66, 0.42, 0]);
      k.color(CONCRETE, 0.88).box([3.6, 0.85, 0.28], [0, 0.42, s * 3.96]);
    }
    // Concrete saddles supporting the tank.
    for (const z of [-2.2, 0, 2.2]) k.color(CONCRETE, 0.8).box([2.2, 1.2, 0.45], [0, 0.8, z]);
    // Main horizontal white steel tank with red-orange hazard stripe.
    k.color(WHITE).bar([0, 2.2, -3.2], [0, 2.2, 3.2], 1.28, 1.28, 16);
    k.color(RED).bar([0, 2.2, -0.75], [0, 2.2, 0.75], 1.31, 1.31, 16, true);
    k.color(STEEL_DARK).bar([0, 2.2, -3.22], [0, 2.2, -3.15], 1.22, 1.22, 14).bar([0, 2.2, 3.15], [0, 2.2, 3.22], 1.22, 1.22, 14);
    // Top fill hatches, vent stack, catwalk and side pump cabinet.
    for (const z of [-1.6, 1.6]) k.color(STEEL_DARK).bar([0, 3.4, z], [0, 3.72, z], 0.32, 0.32, 8);
    k.color(STEEL).bar([0, 3.4, -2.5], [0, 4.45, -2.5], 0.08, 0.08, 6);
    k.color(CAT).box([0.75, 0.1, 5.2], [0, 3.58, 0]);
    k.color(RED).box([0.75, 1.55, 1.2], [1.45, 1.15, 2.4]).color(IRON).box([0.16, 0.55, 0.55], [1.85, 1.45, 2.4]);
  },
};

/** Twin heavy steel slurry/dewatering pipes on concrete-and-steel trestles (16 m long). */
const pipeRun: Model = {
  view: 340,
  build(k) {
    for (const z of [-7.0, -3.5, 0, 3.5, 7.0]) {
      k.color(CONCRETE).box([2.2, 0.7, 0.65], [0, 0.15, z]);
      for (const s of [-0.75, 0.75]) k.color(STEEL_DARK).bar([s, 0.4, z], [s, 1.55, z], 0.08, 0.08, 5);
      k.color(STEEL).box([1.85, 0.16, 0.22], [0, 1.45, z]);
    }
    // Main large slurry pipe & parallel return line.
    k.color(RUST, 0.92).bar([-0.42, 1.9, -8.0], [-0.42, 1.9, 8.0], 0.38, 0.38, 12);
    k.color(STEEL_LIGHT).bar([0.46, 1.82, -8.0], [0.46, 1.82, 8.0], 0.28, 0.28, 10);
    // Bolted flange collars every 4 m.
    for (const z of [-6, -2, 2, 6]) {
      k.color(STEEL_DARK).bar([-0.42, 1.9, z - 0.1], [-0.42, 1.9, z + 0.1], 0.48, 0.48, 12);
      k.color(STEEL_DARK).bar([0.46, 1.82, z - 0.09], [0.46, 1.82, z + 0.09], 0.37, 0.37, 10);
    }
    // Red gate valve wheel assembly in the middle.
    k.color(RED).bar([-0.42, 2.25, 0], [-0.42, 2.75, 0], 0.06, 0.06, 6);
    k.color(RED).add(new TorusGeometry(0.32, 0.045, 5, 12), new Matrix4().makeRotationX(Math.PI / 2).setPosition(-0.42, 2.75, 0));
  },
};

/** Reinforced explosives / dynamite magazine shed with blast door and hazard diamonds. */
const dynamiteShed: Model = {
  view: 340,
  build(k) {
    // Thick battered concrete bunker walls and red steel roof.
    k.color(CONCRETE).box([6.4, 3.1, 7.4], [0, 1.35, 0]);
    k.color(CONCRETE, 0.85).box([6.8, 0.65, 7.8], [0, 0.1, 0]);
    k.color(RED).box([6.8, 0.35, 7.8], [0, 3.05, 0]);
    k.color(RED, 0.85).box([6.2, 0.45, 7.2], [0, 3.42, 0]);
    // Recessed heavy steel blast door with locking crossbars.
    k.color(STEEL_DARK).box([2.2, 2.45, 0.22], [0, 1.25, 3.72]);
    for (const y of [0.65, 1.85]) k.color(CAT).box([2.0, 0.14, 0.3], [0, y, 3.78]);
    // Diamond explosive hazard placards on all 4 sides.
    for (const s of [-1, 1]) {
      k.color(0xf07018).box([0.95, 0.95, 0.12], [s * 2.1, 2.0, 3.74], [0, 0, Math.PI / 4]);
      k.color(0xf07018).box([0.12, 0.95, 0.95], [s * 3.24, 2.0, 0], [Math.PI / 4, 0, 0]);
    }
    // Roof ventilation cowls and lightning mast.
    for (const z of [-1.8, 1.8]) {
      k.color(STEEL).bar([0, 3.55, z], [0, 4.35, z], 0.22, 0.22, 8);
      k.color(STEEL_DARK).add(new ConeGeometry(0.45, 0.32, 8), new Matrix4().makeTranslation(0, 4.5, z));
    }
    k.color(STEEL_LIGHT).bar([-2.7, 3.2, -3.2], [-2.7, 5.6, -3.2], 0.045, 0.02, 5);
  },
};

/** Stack of three giant 3.5 m haul-truck tires (two stacked flat, one leaning upright). */
const giantTires: Model = {
  view: 340,
  build(k, variant) {
    const flatTire = (x: number, y: number, z: number) => {
      k.color(0x1b1c1e).add(new TorusGeometry(1.25, 0.56, 8, 16), new Matrix4().makeRotationX(Math.PI / 2).setPosition(x, y, z));
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        k.color(0x282a2e).box([0.24, 0.85, 0.18], [x + Math.cos(a) * 1.78, y, z + Math.sin(a) * 1.78], [0, -a, 0]);
      }
    };
    flatTire(0, 0.52, 0);
    flatTire(0.2, 1.56, -0.1);
    if (variant % 2 === 0) flatTire(-0.1, 2.6, 0.05);
    // Upright leaning giant tire beside the stack.
    k.color(0x1b1c1e).add(new TorusGeometry(1.22, 0.52, 8, 16), new Matrix4().makeRotationY(0.42).premultiply(new Matrix4().makeRotationZ(-0.22)).setPosition(2.15, 1.68, 0.85));
    k.color(CAT_DARK).bar([1.8, 1.6, 0.7], [2.5, 1.76, 1.0], 0.72, 0.72, 10);
  },
};

/** Heavy iron ore hopper rail wagon sitting on gravel ballast, wooden ties and steel rails (12 m long). */
const railWagon: Model = {
  view: 420,
  build(k, variant) {
    const body = variant % 2 === 0 ? RUST : 0x5d4438;
    // Gravel ballast bed, wooden sleepers and twin continuous steel rails.
    k.color(0x6e6a64).box([3.2, 0.35, 12.6], [0, 0.0, 0]);
    for (let i = -7; i <= 7; i++) k.color(WOOD).box([2.5, 0.16, 0.24], [0, 0.2, i * 0.84]);
    for (const s of [-0.76, 0.76]) k.color(STEEL_LIGHT).box([0.12, 0.18, 12.6], [s, 0.35, 0]);
    // Twin wheel bogies (4 axles, 8 flanged steel wheels) and couplers.
    for (const bz of [-3.6, 3.6]) {
      k.color(IRON).box([1.95, 0.42, 2.35], [0, 0.88, bz]);
      for (const dz of [-0.75, 0.75]) {
        k.color(STEEL_DARK).bar([-0.88, 0.78, bz + dz], [0.88, 0.78, bz + dz], 0.1, 0.1, 6);
        for (const s of [-0.76, 0.76]) k.color(STEEL).bar([s - 0.08, 0.78, bz + dz], [s + 0.08, 0.78, bz + dz], 0.42, 0.42, 10);
      }
    }
    k.color(IRON).box([2.2, 0.35, 11.4], [0, 1.22, 0]).box([0.45, 0.35, 12.4], [0, 1.15, 0]);
    // Ribbed ore hopper body & heaped copper ore load.
    k.color(body).box([2.95, 1.85, 10.6], [0, 2.3, 0]);
    for (let i = -4; i <= 4; i++) {
      for (const s of [-1, 1]) k.color(body, 0.78).box([0.16, 1.82, 0.22], [s * 1.52, 2.3, i * 1.2]);
    }
    k.color(WHITE).box([3.02, 0.22, 3.2], [0, 2.35, 0]);
    k.color(ORE).add(new SphereGeometry(1, 8, 5), new Matrix4().makeScale(1.3, 0.62, 4.8).setPosition(0, 3.25, 0));
    k.color(COPPER).add(new SphereGeometry(1, 6, 4), new Matrix4().makeScale(0.9, 0.48, 2.1).setPosition(0.25, 3.35, 1.4));
    // End brake wheel and ladder.
    k.color(CAT).add(new TorusGeometry(0.26, 0.04, 4, 10), new Matrix4().makeTranslation(0.65, 2.1, 5.45));
  },
};

/** Yellow-and-black striped steel/concrete mine warning barrier (4.6 m long x 1.2 m high). */
const barrier: Model = {
  view: 260,
  build(k) {
    for (const z of [-1.85, 0, 1.85]) {
      k.color(CONCRETE).box([0.72, 0.42, 0.65], [0, 0.15, z]);
      k.color(STEEL_DARK).bar([0, 0.3, z], [0, 1.28, z], 0.06, 0.06, 6);
    }
    // Alternating yellow and black hazard plank segments along two horizontal rails.
    for (const y of [0.68, 1.08]) {
      for (let i = -3; i <= 3; i++) {
        k.color(i % 2 === 0 ? CAT : IRON).box([0.14, 0.26, 0.64], [0, y, i * 0.64]);
      }
    }
    // End reflector posts and red/amber beacon caps.
    for (const z of [-2.25, 2.25]) {
      k.color(WHITE).bar([0, 0.0, z], [0, 1.38, z], 0.055, 0.055, 6);
      k.color(0xf04418).bar([0, 1.35, z], [0, 1.54, z], 0.09, 0.08, 6);
    }
  },
};

/** Stratified copper and malachite ore stockpile (~10 m wide x 4.2 m high). */
const orepile: Model = {
  view: 360,
  build(k, variant) {
    const pick = seeded(91 + variant * 17);
    const main = variant % 2 === 0 ? ORE : 0xb26a3e;
    k.color(main).add(new ConeGeometry(4.6, 3.8, 11), new Matrix4().makeTranslation(0, 1.75, 0));
    k.color(RUST).add(new ConeGeometry(3.4, 2.9, 9), new Matrix4().makeTranslation(-1.9, 1.25, 1.1));
    k.color(COPPER).add(new ConeGeometry(2.6, 2.3, 9), new Matrix4().makeTranslation(1.85, 0.95, -0.9));
    k.color(0xc89a6a).add(new ConeGeometry(2.8, 1.9, 8), new Matrix4().makeTranslation(1.2, 0.75, 1.9));
    // Scattered angular boulders round the toe.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + pick() * 0.4, r = 2.8 + pick() * 1.9;
      const sx = 0.45 + pick() * 0.55, sy = 0.35 + pick() * 0.45, sz = 0.45 + pick() * 0.55;
      k.color(i % 3 === 0 ? COPPER : main, 0.82 + 0.25 * noise2(i, variant, 4))
        .add(new SphereGeometry(1, 6, 4), new Matrix4().makeScale(sx, sy, sz).setPosition(Math.cos(a) * r, sy * 0.45, Math.sin(a) * r));
    }
  },
};

/** Wind-drifting layered dust plumes swaying across the spoil heaps and pit rim (non-solid). */
const dustPlume: Model = {
  view: 380,
  sways: 2.2,
  build(k, variant) {
    const pick = seeded(303 + variant * 29);
    const tones = [0xd8b88c, 0xcba070, 0xdec49c, 0xc29264] as const;
    // Ground-level anchor puff so the model rests cleanly on y = 0.
    k.color(tones[0]).add(new SphereGeometry(0.4, 6, 4), new Matrix4().makeScale(1.8, 0.25, 1.4).setPosition(0, 0.05, 0));
    // Thin drifting angled haze wisps rising & trailing downwind.
    const puff = (at: P3, rx: number, ry: number, rz: number, hex: number) =>
      k.color(hex).add(new SphereGeometry(1, 6, 4), new Matrix4().makeScale(rx, ry, rz).setPosition(...at));
    for (let i = 0; i < 10; i++) {
      const t = i / 9;
      const x = (pick() - 0.5) * 4.5 + t * 5.2;
      const y = 0.5 + t * 5.6 + pick() * 0.8;
      const z = (pick() - 0.5) * 3.2;
      puff([x, y, z], 1.1 + t * 1.4 + pick() * 0.6, 0.24 + pick() * 0.28, 0.7 + t * 0.9 + pick() * 0.4, tones[i % tones.length]!);
    }
  },
};

export const MINE_STRUCTURES: Record<string, Model> = {
  conveyor,
  conveyor_bridge: conveyorBridge,
  crusher,
  plant,
  cabin,
  light_mast: lightMast,
  water_tank: waterTank,
  fuel_tank: fuelTank,
  pipe_run: pipeRun,
  dynamite_shed: dynamiteShed,
  giant_tires: giantTires,
  rail_wagon: railWagon,
  barrier,
  orepile,
  dust_plume: dustPlume,
};
