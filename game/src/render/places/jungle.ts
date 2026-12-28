/** Lost Temple: green filtered sunlight, dark mud, mossy stone ruins and giant ferns. */
import type { Place } from '../places.ts';

export const JUNGLE: Place = {
  look: {
    sunHeading: 204, sunHeight: 48, sun: 0xdff2b8, sunPower: 4.0, skyLight: 0x88b88c, bounce: 0x465a30, skyPower: 1.25,
    exposure: 1.02, zenith: 0x266c5c, horizon: 0x9ac0a2, glow: 0xdcf0b8, clouds: 0.62, cloud: 0xdde8dc, wisps: 0.25, haze: 0.0036,
    hills: [0x1c3c22, 0x305836, 0x588062], hillHeight: 0.11, hillKind: 1,
    soil: {
      hardpack: [0x524230, 0x7a644a], loam: [0x362418, 0x5c3e2a], sand: [0x887654, 0xb29e76],
      mud: [0x1c120b, 0x3a2618], grass: [0x1e4418, 0x426e28], concrete: [0x5e6454, 0x848c78],
    },
    grass: [0x1c4614, 0x568c2e], grassAmount: 1.1, leaves: [0x1c4e20, 0x286228, 0x3c7a30],
    shafts: 0.55, indoors: false, snow: false, sea: false,
  },
  models: {
    ruin: {
      view: 320,
      build(k, variant) {
        const stone = variant % 2 ? 0x6b7260 : 0x7a7c6a;
        k.color(stone).box([4.4, 0.7, 2.8], [0, 0.2, 0]);
        for (const x of [-1.5, 1.5]) k.color(stone, 0.92).box([0.95, 3.6, 1.0], [x, 2.3, 0]);
        k.color(0x526842).box([4.5, 0.75, 1.3], [0, 4.35, 0]);
      },
    },
    totem: {
      view: 260,
      glow: true,
      build(k) {
        k.color(0x646a5a).box([1.6, 0.6, 1.6], [0, 0.15, 0]);
        k.color(0x747a66).box([1.25, 3.4, 1.2], [0, 2.1, 0]);
        k.color(0x4b6a38).box([1.35, 0.45, 1.35], [0, 3.95, 0]);
        k.color(0x68ff9a, 1.5).box([0.24, 0.18, 0.08], [-0.32, 2.95, 0.62]).box([0.24, 0.18, 0.08], [0.32, 2.95, 0.62]);
      },
    },
    fern: {
      view: 200,
      sways: 0.25,
      build(k) {
        k.color(0x2c5c22).bar([0, -0.2, 0], [0, 0.6, 0], 0.2, 0.14, 6);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const x1 = Math.cos(a) * 1.4, z1 = Math.sin(a) * 1.4;
          const sx = -Math.sin(a) * 0.26, sz = Math.cos(a) * 0.26;
          k.color(i % 2 ? 0x38782c : 0x2a6424)
            .quad([-sx * 0.5, 0.35, -sz * 0.5], [sx * 0.5, 0.35, sz * 0.5], [x1 + sx, 1.35, z1 + sz], [x1 - sx, 1.35, z1 - sz])
            .quad([sx * 0.5, 0.35, sz * 0.5], [-sx * 0.5, 0.35, -sz * 0.5], [x1 - sx, 1.35, z1 - sz], [x1 + sx, 1.35, z1 + sz]);
        }
      },
    },
  },
};
