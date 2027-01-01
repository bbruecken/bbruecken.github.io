/** The look of each kind of place: light, air, sky and the colours of its dirt. */
import { Color, Vector3 } from 'three';
import type { Surface } from '../contracts/bike.ts';
import type { Theme } from '../contracts/map.ts';
import { FUNPARK } from './places/funpark.ts';
import { MISSOURI } from './places/missouri.ts';
import { RIDGE } from './places/ridge.ts';
import { ISLAND } from './places/island.ts';
import { JUNGLE } from './places/jungle.ts';
import { MINE } from './places/mine.ts';
import { VOLCANO } from './places/volcano.ts';

/** Damp and dry shades of a surface, 0xRRGGBB. */
export type Tone = readonly [dark: number, light: number];

export interface Look {
  /** Where the sun is: degrees from +Z towards +X, and above the horizon. */
  sunHeading: number;
  sunHeight: number;
  sun: number;
  sunPower: number;
  skyLight: number;
  bounce: number;
  skyPower: number;
  exposure: number;
  /** Sky as shown on screen. */
  zenith: number;
  horizon: number;
  glow: number;
  /** 0 clear to 1 overcast. */
  clouds: number;
  cloud: number;
  /** Thin ice clouds high up, 0 to 1. */
  wisps: number;
  /** 1 / metres: how quickly the distance goes pale. */
  haze: number;
  /** Far hills, nearest first, and how high they stand. */
  hills: readonly number[];
  hillHeight: number;
  /** 0 fields and woods, 1 forest, 2 flat-topped rock, 3 a town, 4 high peaks with snow on them. */
  hillKind: 0 | 1 | 2 | 3 | 4;
  soil: Record<Surface, Tone>;
  /** Grass blades: at the root and at the tip. */
  grass: readonly [number, number];
  /** Share of full grass that grows. */
  grassAmount: number;
  leaves: readonly number[];
  /** Strength of the beams between the trees; 0 for none. */
  shafts: number;
  indoors: boolean;
  /** Loam here is snow: earth under the grass is hardpack instead. */
  snow: boolean;
  sea: boolean;
}

const CONCRETE: Tone = [0x77756f, 0xa9a69e];
const SOIL: Record<Surface, Tone> = {
  hardpack: [0x7d5f42, 0xb8946c],
  loam: [0x5d3e28, 0x966645],
  sand: [0xb2925e, 0xdcc390],
  mud: [0x4a3423, 0x7a5a3e],
  grass: [0x4c5c28, 0x7d8a45],
  concrete: CONCRETE,
};

const BASE: Look = {
  sunHeading: 208, sunHeight: 34, sun: 0xffdfb0, sunPower: 4.1, skyLight: 0xb0cffc, bounce: 0x8a7050, skyPower: 1.02,
  exposure: 1.0, zenith: 0x2468b8, horizon: 0xcfdfe6, glow: 0xfff0d0, clouds: 0.5, cloud: 0xfffdf8, wisps: 0.5, haze: 0.0026,
  hills: [0x5f7a52, 0x7d9a86, 0xa3bbbb], hillHeight: 0.085, hillKind: 0,
  soil: SOIL, grass: [0x47571f, 0xa3ad58], grassAmount: 1, leaves: [0x4c6230, 0x5c7038, 0x707d42],
  shafts: 0, indoors: false, snow: false, sea: false,
};

/** Sets the light of a place in its own look, so that the place and `LOOKS` never tell of two different ones. */
const lit = (look: Look, light: Partial<Look>): Look => Object.assign(look, light);

export const LOOKS: Record<Theme, Look> = {
  training: BASE,
  forest: {
    ...BASE,
    sunHeading: 222, sunHeight: 34, sun: 0xffd08c, sunPower: 5, skyLight: 0xa4c6f4, bounce: 0x7a6c48, skyPower: 1.5, exposure: 1.06, shafts: 0.42,
    zenith: 0x2c6cb4, horizon: 0xd9dfd2, glow: 0xffdc98, clouds: 0.55, haze: 0.0031,
    hills: [0x33482f, 0x546d56, 0x8aa199], hillHeight: 0.1, hillKind: 1,
    soil: {
      hardpack: [0x6d4e35, 0xa27a55], loam: [0x533a29, 0x7c573c], sand: [0xa88a5c, 0xd0b685],
      mud: [0x2a1c13, 0x4c3626], grass: [0x3a4a1f, 0x667638], concrete: CONCRETE,
    },
    grass: [0x36481a, 0x8a9c48], leaves: [0x33502a, 0x3d5c30, 0x4d6a38],
  },
  desert: {
    ...BASE,
    sunHeading: 236, sunHeight: 30, sun: 0xffd092, sunPower: 4.6, skyLight: 0xb0c8ea, bounce: 0xb07c50, skyPower: 0.92,
    zenith: 0x1f62b4, horizon: 0xf0d9b8, glow: 0xffe0a8, clouds: 0.22, wisps: 0.9, haze: 0.0022,
    hills: [0xa8623e, 0xc08a66, 0xd8b498], hillHeight: 0.09, hillKind: 2,
    soil: {
      hardpack: [0xa06a42, 0xd29a68], loam: [0x84502f, 0xb67a4c], sand: [0xc89a60, 0xecc792],
      mud: [0x5a3824, 0x84583a], grass: [0xa88650, 0xc8a870], concrete: CONCRETE,
    },
    grass: [0x8a7434, 0xd8bc74], grassAmount: 0.22, leaves: [0x66783c, 0x7d8a48, 0x8f8a50],
  },
  coast: {
    ...BASE,
    sunHeading: 215, sunHeight: 42, sun: 0xfff0d6, sunPower: 3.8, skyLight: 0xb0d8ff, bounce: 0xa89468, skyPower: 1.35,
    zenith: 0x2a78c8, horizon: 0xd2ecf4, glow: 0xfff4da, clouds: 0.42, haze: 0.0022,
    hills: [0x5c8054, 0x86a894, 0xaccac8], hillHeight: 0.08, hillKind: 0, sea: true,
    soil: {
      hardpack: [0x8a6c4c, 0xc2a27a], loam: [0x5e4229, 0x8e6642], sand: [0xc8ac76, 0xf0daa8],
      mud: [0x3c2c20, 0x66503a], grass: [0x546a2c, 0x8c9a4c], concrete: CONCRETE,
    },
    grass: [0x526a26, 0xb4bc64], leaves: [0x3c6630, 0x4d7838, 0x688a44],
  },
  stadium: {
    ...BASE,
    // Not a sun but the bank of floodlights that throws the clearest shadow.
    sunHeading: 215, sunHeight: 56, sun: 0xfff6ea, sunPower: 4.3, skyLight: 0xd4deff, bounce: 0x6e5a48, skyPower: 1.05,
    exposure: 0.95, zenith: 0x0b0e15, horizon: 0x2b3040, glow: 0x3a4258, clouds: 0, cloud: 0x000000, wisps: 0, haze: 0.0026,
    hills: [], hillHeight: 0, indoors: true,
    soil: {
      hardpack: [0x7a5234, 0xb07c50], loam: [0x70452a, 0xac7047], sand: [0xb08c58, 0xdabc88],
      mud: [0x38261a, 0x5e4430], grass: [0x3c3e42, 0x55585c], concrete: CONCRETE,
    },
    grassAmount: 0,
  },
  city: {
    ...BASE,
    sunHeading: 226, sunHeight: 36, sun: 0xffe6c4, sunPower: 3.7, skyLight: 0xb8d0f0, bounce: 0x8a8680, skyPower: 1.3,
    zenith: 0x2f70bc, horizon: 0xd6dcde, clouds: 0.45, haze: 0.0032,
    hills: [0x767c86, 0x949ca6, 0xb4bcc4], hillHeight: 0.07, hillKind: 3,
    // Its hard ground is paved.
    soil: { ...SOIL, hardpack: [0x6e6d69, 0x9e9b94] },
    grass: [0x466024, 0x9cac56], grassAmount: 0.6,
  },
  farm: {
    ...BASE,
    sunHeading: 214, sunHeight: 38, sun: 0xffe0aa, sunPower: 4.9, skyLight: 0xacd0f8, bounce: 0x8c7c50, skyPower: 1.75, exposure: 1.08,
    zenith: 0x2a72c0, horizon: 0xd2e2e4, glow: 0xffefc8, clouds: 0.62, wisps: 0.35, haze: 0.00125,
    hills: [0x5d7a3c, 0x86a05c, 0xa8bda0], hillHeight: 0.03, hillKind: 0,
    // Black prairie soil; hard ground is crushed limestone, and sand here is a tilled field.
    soil: {
      hardpack: [0x857a68, 0xbfb49e], loam: [0x33231a, 0x644631], sand: [0x34251b, 0x604834],
      mud: [0x241a13, 0x4a3828], grass: [0x47662a, 0x7f9a45], concrete: CONCRETE,
    },
    grass: [0x44661f, 0xa6b858], leaves: [0x3f6428, 0x4c7030, 0x5e7c38],
  },
  alpine: {
    ...BASE,
    sunHeading: 62, sunHeight: 33, sun: 0xfff0d4, sunPower: 4.7, skyLight: 0x98c0fa, bounce: 0x8f98a4, skyPower: 1.05,
    zenith: 0x124c9c, horizon: 0xc0d9ee, glow: 0xfff3dc, clouds: 0.3, wisps: 0.55, haze: 0.00095,
    hills: [0x59636f, 0xe6eef6, 0x8094a2], hillHeight: 0.15, hillKind: 4, snow: true,
    soil: {
      hardpack: [0x6a5641, 0xa58d6e], loam: [0xaabdd6, 0xf6f9fc], sand: [0x8f8878, 0xc0b8a6],
      mud: [0x2c2a28, 0x55504a], grass: [0x44562a, 0x788846], concrete: CONCRETE,
    },
    grass: [0x40541f, 0xa2ac58], grassAmount: 0.8, leaves: [0x2f4a34, 0x3a573c, 0x486444],
  },
  // Places with a page of their own; here only what gives each its own light.
  island: lit(ISLAND.look, { sun: 0xfff3d8, sunPower: 4.25, skyPower: 1.28, skyLight: 0x94dcff, horizon: 0xb6ecf2 }),
  volcano: lit(VOLCANO.look, {
    sun: 0xffb184, sunPower: 5.2, skyLight: 0xa8a6c4, bounce: 0x8e5a44, skyPower: 2.5,
    zenith: 0x29242f, horizon: 0x94604f, glow: 0xff9048, cloud: 0x80584a,
  }),
  jungle: JUNGLE.look,
  mine: lit(MINE.look, { sun: 0xfff2dc, sunPower: 4.4, skyLight: 0xb4d2fa, zenith: 0x3672b4, horizon: 0xecdcc4, glow: 0xffecc8 }),
  funpark: lit(FUNPARK.look, { sun: 0xffc48c, sunPower: 4.2, skyLight: 0xa49cd6, skyPower: 2.1 }),
  missouri: MISSOURI.look,
  ridge: RIDGE.look,
};

export function sunDirection(look: Look): Vector3 {
  const a = (look.sunHeading * Math.PI) / 180, h = (look.sunHeight * Math.PI) / 180;
  return new Vector3(Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h));
}

const c1 = new Color(), c2 = new Color();
/** One typical colour for each surface, for dust, clods and mud, and for the earth under grass. */
export function tonesOf(look: Look): Record<Surface, number> & { earth: number } {
  const mix = (s: Surface) => c1.setHex(look.soil[s][0]).lerp(c2.setHex(look.soil[s][1]), 0.45).getHex();
  return { hardpack: mix('hardpack'), loam: mix('loam'), sand: mix('sand'), mud: mix('mud'), grass: mix('grass'), concrete: mix('concrete'), earth: mix(look.snow ? 'hardpack' : 'loam') };
}
