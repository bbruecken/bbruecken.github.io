/** Copper Pit: bright dusty air, banded orange/tan/gray/rust earth, giant mine machines and processing plant. */
import type { Place } from '../places.ts';
import { MINE_MACHINES } from './mine-models.ts';
import { MINE_STRUCTURES } from './mine-structures.ts';

export const MINE: Place = {
  look: {
    sunHeading: 224, sunHeight: 44, sun: 0xfff5e4, sunPower: 4.6, skyLight: 0xcad8e6, bounce: 0xba8254, skyPower: 1.22,
    exposure: 0.98, zenith: 0x4f7ca6, horizon: 0xe8dac8, glow: 0xfff4e2, clouds: 0.26, cloud: 0xfbf6ee, wisps: 0.62, haze: 0.0018,
    hills: [0x9b5632, 0xc08a5e, 0xd9bea4], hillHeight: 0.11, hillKind: 2,
    // Banded mine strata: hardpack = orange, sand = tan, grass = gray bedrock, loam = rust, mud = wet pit floor.
    soil: {
      hardpack: [0xb25c2c, 0xdc8c50],
      loam: [0x82391f, 0xb45c34],
      sand: [0xc2a274, 0xe4caa0],
      mud: [0x463a34, 0x6e5e54],
      grass: [0x76746e, 0x9c9a92],
      concrete: [0x86827c, 0xb0aca4],
    },
    grass: [0x7c745c, 0xa89c7c], grassAmount: 0.06, leaves: [0x3c5232, 0x4e643e, 0x647448],
    shafts: 0, indoors: false, snow: false, sea: false,
  },
  models: {
    ...MINE_MACHINES,
    ...MINE_STRUCTURES,
  },
};
