/** Copper Pit: bright dusty air, orange and tan earth, heavy diggers and conveyors. */
import { ConeGeometry, Matrix4 } from 'three';
import type { Place } from '../places.ts';

export const MINE: Place = {
  look: {
    sunHeading: 228, sunHeight: 46, sun: 0xfff7ec, sunPower: 4.5, skyLight: 0xd0dce6, bounce: 0xb8865c, skyPower: 1.25,
    exposure: 0.98, zenith: 0x5882a8, horizon: 0xe6dcd0, glow: 0xfff8ee, clouds: 0.28, cloud: 0xfaf7f2, wisps: 0.65, haze: 0.0029,
    hills: [0x9e5e3a, 0xbe8860, 0xd8bca4], hillHeight: 0.1, hillKind: 2,
    soil: {
      hardpack: [0xa86438, 0xd49464], loam: [0x8c4c2a, 0xc07246], sand: [0xc49c6e, 0xe4c49a],
      mud: [0x5e341e, 0x864c2e], grass: [0x787644, 0xa29c64], concrete: [0x8a8278, 0xb4aca2],
    },
    grass: [0x74703c, 0xb4aa68], grassAmount: 0.2, leaves: [0x3c5232, 0x4c623c, 0x627248],
    shafts: 0, indoors: false, snow: false, sea: false,
  },
  models: {
    digger: {
      view: 340,
      build(k) {
        for (const x of [-1.25, 1.25]) k.color(0x282a2e).box([0.75, 0.9, 4.4], [x, 0.45, 0]);
        k.color(0xdc9c1e).box([2.8, 1.35, 3.6], [0, 1.55, -0.3]).box([1.3, 1.2, 1.5], [-0.65, 2.75, 0.35]);
        k.color(0x2c3c46).box([1.15, 0.85, 1.25], [-0.65, 2.8, 0.45]);
        k.color(0xc88a18).bar([0.5, 2.0, 0.8], [0.5, 4.6, 3.2], 0.26, 0.2, 6).bar([0.5, 4.6, 3.2], [0.5, 2.3, 4.9], 0.2, 0.16, 6);
        k.color(0x3a3e44).box([1.2, 0.9, 1.1], [0.5, 1.85, 5.2]);
      },
    },
    conveyor: {
      view: 320,
      build(k) {
        for (const [z, h] of [[-3.2, 1.4], [0, 2.6], [3.2, 3.8]] as const)
          for (const x of [-0.9, 0.9]) k.color(0x5c6268).bar([x, -0.3, z], [x, h, z], 0.09, 0.08, 6);
        k.color(0x7c8288).box([2.0, 0.35, 7.6], [0, 2.6, 0], [-0.34, 0, 0]);
        k.color(0x26282a).box([1.5, 0.12, 7.5], [0, 2.8, 0], [-0.34, 0, 0]);
      },
      turns: {
        at: [0, 4.0, 3.6],
        axis: 'x',
        rate: 2.6,
        build(k) {
          k.color(0xd87c24).bar([-0.95, 0, 0], [0.95, 0, 0], 0.42, 0.42, 12);
          k.color(0x2a2c30).box([1.95, 0.12, 0.88], [0, 0, 0]);
        },
      },
    },
    orepile: {
      view: 280,
      build(k, variant) {
        const tint = variant % 2 ? 0x9c5a38 : 0xb26e44;
        k.color(tint).add(new ConeGeometry(3.2, 2.4, 8), new Matrix4().makeTranslation(0, 1.0, 0));
        k.color(0x528876).add(new ConeGeometry(1.5, 1.2, 7), new Matrix4().makeTranslation(1.2, 0.45, 0.7));
      },
    },
  },
};
