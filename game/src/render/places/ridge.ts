/** Razorback: late golden desert light over layered red sandstone cliffs, ridges and dry washes. */
import type { Place } from '../places.ts';
import { RIDGE_CAMP } from './ridge-camp.ts';
import { RIDGE_ROCKS } from './ridge-rocks.ts';

export const RIDGE: Place = {
  look: {
    sunHeading: 236, sunHeight: 32, sun: 0xffd59c, sunPower: 4.9, skyLight: 0xbcd0e6, bounce: 0xb2623c, skyPower: 1.65,
    exposure: 1.03, zenith: 0x2664b6, horizon: 0xe6d4be, glow: 0xffc684, clouds: 0.22, cloud: 0xfff3e2, wisps: 0.42, haze: 0.00105,
    hills: [0x8f482c, 0xb26840, 0xd0966c], hillHeight: 0.14, hillKind: 2,
    soil: {
      hardpack: [0x924a2e, 0xc6784c],
      loam: [0x6e3a24, 0x9b5a3a],
      sand: [0xc27e4e, 0xe8b280],
      mud: [0x502f20, 0x744934],
      grass: [0x826c40, 0xb09660],
      concrete: [0x9c6b50, 0xc6987a],
    },
    grass: [0x7c7040, 0xb2a266], grassAmount: 0.2, leaves: [0x586a38, 0x6c7c44, 0x869458],
    shafts: 0, indoors: false, snow: false, sea: false,
  },
  models: {
    ...RIDGE_ROCKS,
    ...RIDGE_CAMP,
  },
};
