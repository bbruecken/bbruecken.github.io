/** Missouri: warm late summer afternoon light over green hills, limestone bluffs, brown river and a giant golden puppy. */
import type { Place } from '../places.ts';
import { BUILDING_MODELS } from './missouri-buildings.ts';
import { PROP_MODELS } from './missouri-props.ts';
import { createDog } from './missouri-dog.ts';
import { PUPPY_MODELS, schnauzerHead, SWINGING } from './missouri-puppy.ts';

export const MISSOURI: Place = {
  look: {
    sunHeading: 210, sunHeight: 37, sun: 0xffe2b4, sunPower: 4.7, skyLight: 0xb6d2ee, bounce: 0x7c8654, skyPower: 1.75,
    exposure: 1.06, zenith: 0x3b7bc2, horizon: 0xc8dae2, glow: 0xffd89e, clouds: 0.42, cloud: 0xfbf5ea, wisps: 0.32, haze: 0.00125,
    hills: [0x4c6a32, 0x668448, 0x86a06a], hillHeight: 0.09, hillKind: 1,
    soil: {
      hardpack: [0x7e644a, 0xaa8e6e],
      loam: [0x5a3e2e, 0x886448],
      sand: [0xb49c74, 0xd8c49a],
      mud: [0x48362a, 0x6c5240],
      grass: [0x4a6c2c, 0x7a9c48],
      concrete: [0x9a968c, 0xc8c4b8],
    },
    grass: [0x4c742c, 0x8aac50], grassAmount: 1, leaves: [0x3c6a28, 0x4c7c34, 0x628e40],
    shafts: 0, indoors: false, snow: false, sea: false,
  },
  models: {
    ...PUPPY_MODELS,
    ...BUILDING_MODELS,
    ...PROP_MODELS,
  },
  swinging: SWINGING,
  dog: createDog,
  head: schnauzerHead,
};
