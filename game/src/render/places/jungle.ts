/** Lost Temple: humid filtered green sunlight, dark jungle mud, ancient stepped temple, ruins and wildlife. */
import type { Place } from '../places.ts';
import { campTent, canoe, crates, jeep, logBridge } from './jungle-camp.ts';
import { bamboo, butterfly, fern, giantTreeA, giantTreeB, hangingVine, monkey, parrot } from './jungle-flora.ts';
import { arch, column, snakeStatue, stoneHead, temple, torch, waterfall } from './jungle-ruins.ts';

export const JUNGLE: Place = {
  look: {
    sunHeading: 204, sunHeight: 46, sun: 0xe4f3bc, sunPower: 4.1, skyLight: 0xa4c8b4, bounce: 0x5a6b40, skyPower: 1.6,
    exposure: 1.03, zenith: 0x2c78a2, horizon: 0xb4d4c2, glow: 0xdff2b8, clouds: 0.64, cloud: 0xdfe9de, wisps: 0.28, haze: 0.0028,
    hills: [0x1c3d22, 0x2f5935, 0x567e60], hillHeight: 0.13, hillKind: 1,
    soil: {
      hardpack: [0x584a36, 0x826e52], loam: [0x4c3423, 0x7e593c], sand: [0x907c58, 0xba9f74],
      mud: [0x3a2819, 0x684a30], grass: [0x1d4518, 0x416f28], concrete: [0x606856, 0x868e78],
    },
    grass: [0x1b4614, 0x548c2d], grassAmount: 1.15, leaves: [0x1b4d1f, 0x286328, 0x3b7b30],
    shafts: 0.6, indoors: false, snow: false, sea: false,
  },
  models: {
    temple,
    stoneHead,
    column,
    arch,
    snakeStatue,
    waterfall,
    torch,
    giantTreeA,
    giantTreeB,
    fern,
    bamboo,
    hangingVine,
    parrot,
    monkey,
    butterfly,
    logBridge,
    campTent,
    jeep,
    canoe,
    crates,
  },
};
