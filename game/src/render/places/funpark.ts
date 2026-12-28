/** Fun Fair: violet dusk sky, warm fairground lamps, Ferris wheel and big top tents. */
import { ConeGeometry, Matrix4, SphereGeometry, TorusGeometry } from 'three';
import type { Place } from '../places.ts';

export const FUNPARK: Place = {
  look: {
    sunHeading: 248, sunHeight: 15, sun: 0xffb878, sunPower: 3.6, skyLight: 0x8e7ec8, bounce: 0x7c5848, skyPower: 1.45,
    exposure: 1.08, zenith: 0x261e56, horizon: 0x986898, glow: 0xffa668, clouds: 0.42, cloud: 0xd49cb2, wisps: 0.5, haze: 0.0022,
    hills: [0x3c3054, 0x5c4674, 0x80608c], hillHeight: 0.06, hillKind: 3,
    soil: {
      hardpack: [0x847668, 0xb8a894], loam: [0x6a503c, 0x9c7a5e], sand: [0xb4986e, 0xdcc498],
      mud: [0x46362c, 0x6c5446], grass: [0x3a5430, 0x62804a], concrete: [0x888488, 0xb6b0b6],
    },
    grass: [0x38542a, 0x789454], grassAmount: 0.7, leaves: [0x2e4e34, 0x3e6240, 0x52744a],
    shafts: 0, indoors: false, snow: false, sea: false,
  },
  models: {
    wheel: {
      view: 500,
      glow: true,
      build(k) {
        k.color(0x585c66).box([7.2, 0.5, 4.4], [0, 0.1, 0]);
        for (const z of [-1.4, 1.4]) for (const x of [-3.1, 3.1])
          k.color(0x8890a0).bar([x, 0.1, z], [0, 11, z * 0.65], 0.22, 0.16, 6);
        k.color(0xffd27a, 1.6).bar([0, 11, -1.6], [0, 11, 1.6], 0.45, 0.45, 10);
      },
      turns: {
        at: [0, 11, 0],
        axis: 'z',
        rate: 0.35,
        build(k) {
          k.color(0xf4efe8).add(new TorusGeometry(8.2, 0.18, 6, 24));
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2, x = Math.cos(a) * 8.2, y = Math.sin(a) * 8.2;
            k.color(0xc8ccd6).bar([0, 0, 0], [x, y, 0], 0.07, 0.07, 4);
            k.color(i % 2 ? 0xff4c6a : 0xffd044, 1.5).box([1.1, 1.1, 1.4], [x, y, 0]);
          }
        },
      },
    },
    bigtop: {
      view: 360,
      glow: true,
      build(k, variant) {
        const stripe = variant % 2 ? 0x2468c8 : 0xd63434;
        k.color(0xede8dc).bar([0, -0.3, 0], [0, 3.2, 0], 5.4, 5.4, 16, true);
        k.color(stripe).add(new ConeGeometry(5.8, 4.6, 16), new Matrix4().makeTranslation(0, 5.5, 0));
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          k.color(0xffe48c, 1.7).add(new SphereGeometry(0.18, 6, 5), new Matrix4().makeTranslation(Math.cos(a) * 5.65, 3.25, Math.sin(a) * 5.65));
        }
      },
    },
    lamp: {
      view: 260,
      glow: true,
      sways: 0.12,
      build(k) {
        k.color(0x3a3e48).bar([0, -0.3, 0], [0, 5.0, 0], 0.12, 0.07, 8);
        k.color(0xffdf88, 1.8).add(new SphereGeometry(0.32, 8, 6), new Matrix4().makeTranslation(0, 5.2, 0));
        k.color(0xff5288, 1.4)
          .quad([0.04, 4.2, 0], [0.04, 4.5, -0.95], [0.04, 4.85, 0], [0.04, 4.85, 0])
          .quad([-0.04, 4.5, -0.95], [-0.04, 4.2, 0], [-0.04, 4.85, 0], [-0.04, 4.85, 0]);
      },
    },
  },
};
