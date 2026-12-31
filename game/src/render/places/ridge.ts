/** Razorback: late light over red desert cliffs and ridges. */
import type { Place } from '../places.ts';

export const RIDGE: Place = {
  look: {
    sunHeading: 236, sunHeight: 34, sun: 0xffd9a4, sunPower: 4.9, skyLight: 0xbcd0e6, bounce: 0xa8623c, skyPower: 1.7,
    exposure: 1.03, zenith: 0x2f6fbc, horizon: 0xdfd3c2, glow: 0xffc98a, clouds: 0.24, cloud: 0xfff4e6, wisps: 0.4, haze: 0.0011,
    hills: [0x8f4e30, 0xab6a42, 0xc8926a], hillHeight: 0.13, hillKind: 2,
    soil: {
      hardpack: [0x8e4f32, 0xc07a50],
      loam: [0x7c4028, 0xa8623e],
      sand: [0xb9764a, 0xe0a878],
      mud: [0x5c3424, 0x80503a],
      grass: [0x7d6a3e, 0xa89258],
      concrete: [0x9a6a50, 0xc4977a],
    },
    grass: [0x7d7444, 0xb0a468], grassAmount: 0.25, leaves: [0x5a6a38, 0x6c7c44, 0x82905a],
    shafts: 0, indoors: false, snow: false, sea: false,
  },
  models: {},
};
