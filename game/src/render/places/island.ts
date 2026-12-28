/** Palm Island: bright tropical noon, turquoise sea, lighthouse and beach huts. */
import { ConeGeometry, Matrix4, SphereGeometry } from 'three';
import type { Place } from '../places.ts';

export const ISLAND: Place = {
  look: {
    sunHeading: 195, sunHeight: 62, sun: 0xfff8e6, sunPower: 4.3, skyLight: 0x9ce2ff, bounce: 0xc2b280, skyPower: 1.45,
    exposure: 1.04, zenith: 0x0b7ec8, horizon: 0xaeeef2, glow: 0xfffbe0, clouds: 0.32, cloud: 0xffffff, wisps: 0.35, haze: 0.0014,
    hills: [], hillHeight: 0, hillKind: 0,
    soil: {
      hardpack: [0x9a8260, 0xcbb38b], loam: [0x6b4e30, 0x9e744c], sand: [0xdcc692, 0xf7e8be],
      mud: [0x4c3c28, 0x765f42], grass: [0x3c7628, 0x74aa42], concrete: [0x9e9c94, 0xcac6bc],
    },
    grass: [0x366e22, 0x92c24e], grassAmount: 0.85, leaves: [0x2e7a2c, 0x3f8f34, 0x58a23e],
    shafts: 0, indoors: false, snow: false, sea: true,
  },
  models: {
    lighthouse: {
      view: 600,
      glow: true,
      build(k) {
        k.color(0x8a867c).bar([0, -0.4, 0], [0, 1.2, 0], 2.45, 2.35, 16);
        for (let i = 0; i < 6; i++) {
          const y0 = 1.2 + i * 1.9, y1 = y0 + 1.9;
          const r0 = 2.25 - i * 0.14, r1 = r0 - 0.14;
          k.color(i % 2 === 0 ? 0xeae6dc : 0xc63428).bar([0, y0, 0], [0, y1, 0], r0, r1, 16, true);
        }
        k.color(0x282d32).bar([0, 12.6, 0], [0, 13.1, 0], 1.75, 1.75, 16);
        k.color(0xfff4b0, 1.5).bar([0, 13.1, 0], [0, 14.9, 0], 1.15, 1.15, 12);
        k.color(0xc63428).add(new ConeGeometry(1.55, 1.6, 12), new Matrix4().makeTranslation(0, 15.7, 0));
      },
      turns: {
        at: [0, 14, 0],
        axis: 'y',
        rate: 1.4,
        build(k) {
          k.color(0xfff8cc, 1.8).box([0.55, 0.7, 2.5], [0, 0, 0]);
        },
      },
    },
    cabana: {
      view: 260,
      build(k, variant) {
        k.color(0x8c6d4a).box([4.2, 0.24, 3.4], [0, 0.25, 0]);
        for (const x of [-1.8, 1.8]) for (const z of [-1.4, 1.4])
          k.color(0x6e5236).bar([x, -0.3, z], [x, 2.3, z], 0.11, 0.1, 8);
        k.color(variant % 2 ? 0xc8a464 : 0xb89652)
          .add(new ConeGeometry(3.2, 1.8, 4), new Matrix4().makeRotationY(Math.PI / 4).setPosition(0, 3.15, 0));
        k.color(0x3098b8).box([1.8, 0.12, 0.7], [0, 0.55, 0.4]);
      },
    },
    buoy: {
      view: 220,
      sways: 0.35,
      build(k, variant) {
        k.color(0x8c704c).bar([0, -0.2, 0], [0, 3.2, 0], 0.08, 0.05, 8);
        k.color(variant % 2 ? 0xf26422 : 0x1ea8b8)
          .quad([0.04, 1.8, 0], [0.04, 1.8, -1.2], [0.04, 3.1, -0.9], [0.04, 3.1, 0])
          .quad([-0.04, 1.8, -1.2], [-0.04, 1.8, 0], [-0.04, 3.1, 0], [-0.04, 3.1, -0.9]);
        k.color(0xf4eee2).add(new SphereGeometry(0.14, 8, 6), new Matrix4().makeTranslation(0, 3.3, 0));
      },
    },
  },
};
