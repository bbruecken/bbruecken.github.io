/** Ember Peak: fiery low sun through ash haze, black basalt, pale travertine terraces and 17 volcanic models. */
import type { Place } from '../places.ts';
import { CAMP_MODELS } from './volcano-camp.ts';
import { NATURE_MODELS } from './volcano-nature.ts';

export const VOLCANO: Place = {
  look: {
    sunHeading: 242, sunHeight: 27, sun: 0xffa070, sunPower: 5, skyLight: 0xd0a494, bounce: 0x8a5038, skyPower: 2,
    exposure: 1.15, zenith: 0x40242a, horizon: 0xa44e36, glow: 0xff7e3c, clouds: 0.6, cloud: 0x5c382e, wisps: 0.3, haze: 0.0017,
    hills: [0x261f20, 0x3e2c26, 0x663e2e], hillHeight: 0.14, hillKind: 4,
    soil: {
      hardpack: [0x3a3739, 0x6c676b],
      loam: [0x4a3931, 0x7c6254],
      sand: [0x716d72, 0xa8a3a8],
      mud: [0x3a221a, 0x683c2c],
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
