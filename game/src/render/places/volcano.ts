/** Ember Peak: dark red low sun through haze, black basalt rock, gray ash and glowing vents. */
import { ConeGeometry, Matrix4 } from 'three';
import type { Place } from '../places.ts';

export const VOLCANO: Place = {
  look: {
    sunHeading: 245, sunHeight: 16, sun: 0xff6b3d, sunPower: 4.4, skyLight: 0x8a5248, bounce: 0x5a2c1c, skyPower: 1.05,
    exposure: 1.05, zenith: 0x261518, horizon: 0x9a4630, glow: 0xff7838, clouds: 0.65, cloud: 0x5a352c, wisps: 0.3, haze: 0.0032,
    hills: [0x262020, 0x3e2c26, 0x623a2c], hillHeight: 0.14, hillKind: 4,
    soil: {
      hardpack: [0x1c1b1d, 0x363438], loam: [0x2c2320, 0x4b3b34], sand: [0x5a585c, 0x8e8a8e],
      mud: [0x1a1414, 0x342622], grass: [0x363428, 0x544e3a], concrete: [0x464448, 0x6c686e],
    },
    grass: [0x3c3424, 0x6a5c3c], grassAmount: 0.1, leaves: [0x342c28, 0x463a34, 0x56463c],
    shafts: 0, indoors: false, snow: false, sea: false,
  },
  models: {
    vent: {
      view: 340,
      glow: true,
      build(k) {
        k.color(0x282426).bar([0, -0.4, 0], [0, 3.8, 0], 2.2, 1.05, 9);
        k.color(0x3a3234).bar([0.9, -0.3, 0.6], [0.5, 2.2, 0.3], 1.1, 0.5, 7);
        k.color(0xff5518, 1.7).bar([0, 3.55, 0], [0, 3.9, 0], 0.85, 0.9, 9);
      },
    },
    basalt: {
      view: 300,
      build(k, variant) {
        const tall = 3.8 + (variant % 3) * 0.9;
        k.color(0x2a282c).bar([0, -0.4, 0], [0, tall, 0], 0.72, 0.66, 6);
        k.color(0x363236).bar([0.85, -0.4, 0.3], [0.85, tall * 0.68, 0.3], 0.58, 0.54, 6);
        k.color(0x232024).bar([-0.75, -0.4, -0.45], [-0.75, tall * 0.54, -0.45], 0.6, 0.55, 6);
      },
    },
    beacon: {
      view: 280,
      glow: true,
      build(k) {
        for (const [x, z] of [[-0.55, -0.55], [0.55, -0.55], [0.55, 0.55], [-0.55, 0.55]] as const)
          k.color(0x524c4a).bar([x, -0.3, z], [x * 0.35, 4.8, z * 0.35], 0.05, 0.035, 5);
        k.color(0xd87c24).box([0.65, 0.45, 0.65], [0, 4.8, 0]);
        k.color(0xff6622, 1.8).add(new ConeGeometry(0.24, 0.4, 8), new Matrix4().makeTranslation(0, 5.25, 0));
      },
      turns: {
        at: [0, 5.5, 0],
        axis: 'y',
        rate: 2.2,
        build(k) {
          k.color(0x7c7470).box([1.3, 0.05, 0.06], [0, 0, 0]).box([0.06, 0.05, 1.3], [0, 0, 0]);
          k.color(0xffaa38, 1.5).box([0.16, 0.16, 0.16], [0.65, 0, 0]).box([0.16, 0.16, 0.16], [-0.65, 0, 0]);
        },
      },
    },
  },
};
