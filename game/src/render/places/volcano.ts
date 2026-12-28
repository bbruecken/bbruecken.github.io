/** Ember Peak: fiery low sun through ash haze, black basalt, pale travertine terraces and 17 volcanic models. */
import type { Place } from '../places.ts';
import { CAMP_MODELS } from './volcano-camp.ts';
import { NATURE_MODELS } from './volcano-nature.ts';

export const VOLCANO: Place = {
  look: {
    sunHeading: 242, sunHeight: 18, sun: 0xff7444, sunPower: 4.5, skyLight: 0x945c52, bounce: 0x623424, skyPower: 1.15,
    exposure: 1.08, zenith: 0x241418, horizon: 0xa44e36, glow: 0xff7e3c, clouds: 0.6, cloud: 0x5c382e, wisps: 0.3, haze: 0.0017,
    hills: [0x261f20, 0x3e2c26, 0x663e2e], hillHeight: 0.14, hillKind: 4,
    soil: {
      hardpack: [0x1c1b1e, 0x38363c],
      loam: [0x2e231e, 0x523e34],
      sand: [0x545258, 0x8a868e],
      mud: [0x201310, 0x42241a],
      // Pale mineral travertine stone for the hot-spring terraces.
      grass: [0x928c7c, 0xd4cec0],
      concrete: [0x504e52, 0x7c787e],
    },
    grass: [0x6e6854, 0xa29a80], grassAmount: 0.04, leaves: [0x342c28, 0x463a34, 0x56463c],
    shafts: 0, indoors: false, snow: false, sea: false,
  },
  models: {
    ...CAMP_MODELS,
    ...NATURE_MODELS,
  },
};
