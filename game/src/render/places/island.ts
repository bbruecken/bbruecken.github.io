/** Palm Island: bright tropical noon, turquoise sea, lighthouse, marina, boardwalk, shipwreck and swaying palms. */
import type { Place } from '../places.ts';
import { ISLAND_NATURE_MODELS } from './island-models.ts';
import { ISLAND_STRUCTURE_MODELS } from './island-structures.ts';

export const ISLAND: Place = {
  look: {
    sunHeading: 195, sunHeight: 60, sun: 0xfff8e4, sunPower: 4.35, skyLight: 0x9ce4ff, bounce: 0xc8b482, skyPower: 1.48,
    exposure: 1.04, zenith: 0x0a7cc8, horizon: 0xb2eff4, glow: 0xfffbe0, clouds: 0.34, cloud: 0xffffff, wisps: 0.36, haze: 0.00125,
    hills: [], hillHeight: 0, hillKind: 0,
    soil: {
      // Wet sand / harbor road hardpack, rich grove loam, bright coral-white sand, wet sand at the waterline (the ground darkens it), lush hill grass, bleached boardwalk concrete.
      hardpack: [0x9a805c, 0xcab288],
      loam: [0x5e4228, 0x946a44],
      sand: [0xdec994, 0xf8ebbf],
      mud: [0x94825e, 0xc2ad84],
      grass: [0x387826, 0x76ae42],
      concrete: [0x9c8668, 0xcab490],
    },
    grass: [0x347020, 0x94c64e], grassAmount: 0.85, leaves: [0x2a7a28, 0x3f9034, 0x5aa63e],
    shafts: 0, indoors: false, snow: false, sea: true,
  },
  models: {
    ...ISLAND_NATURE_MODELS,
    ...ISLAND_STRUCTURE_MODELS,
  },
};
