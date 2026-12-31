/** Missouri: warm late summer light over green hills. */
import type { Place } from '../places.ts';

export const MISSOURI: Place = {
  look: {
    sunHeading: 205, sunHeight: 42, sun: 0xffe8c0, sunPower: 4.6, skyLight: 0xb4d0ee, bounce: 0x7a8452, skyPower: 1.7,
    exposure: 1.05, zenith: 0x3f7fc4, horizon: 0xc4d8e2, glow: 0xffe2ae, clouds: 0.4, cloud: 0xfbf7ee, wisps: 0.3, haze: 0.0013,
    hills: [0x4d6b34, 0x66854a, 0x86a06a], hillHeight: 0.09, hillKind: 3,
    soil: {
      hardpack: [0x7c6248, 0xa88c6c], loam: [0x5c4030, 0x8a664a], sand: [0xb49a70, 0xd8c298],
      mud: [0x46342a, 0x6a5040], grass: [0x4a6c2c, 0x7a9c48], concrete: [0x8c8a86, 0xb8b6b0],
    },
    grass: [0x4c742c, 0x8aac50], grassAmount: 1, leaves: [0x3c6a28, 0x4c7c34, 0x628e40],
    shafts: 0, indoors: false, snow: false, sea: false,
  },
  models: {
    puppy: { view: 900, build(k) { k.color(0xd9a860).box([10, 20, 12], [0, 10, 0]); } },
  },
  swinging: {
    tongue(k, reach, thick) { k.color(0xe07a8a).box([thick * 4, thick, reach], [0, 0, reach / 2]); },
    tail(k, reach, thick) { k.color(0xe6c88a).bar([0, 0, 0], [0, 0, reach], thick, thick * 0.7); },
    hammer(k, reach, thick) { k.color(0x8a6a48).bar([0, 0, 0], [0, 0, reach], 0.12).color(0x70767e).box([thick * 1.6, thick * 2, thick * 2], [0, 0, reach - thick * 0.5]); },
  },
  head(k) { k.color(0x6c6c70).box([0.24, 0.24, 0.4], [0, 0.1, 0.15]); },
};
