/** Giant golden puppy, swinging tongue/tail/hammers and glaring miniature schnauzer head for Missouri. */
import { BufferGeometry, Float32BufferAttribute, Matrix4, SphereGeometry, TorusGeometry } from 'three';
import type { Swing } from '../../contracts/map.ts';
import { Kit, rotation, type P3 } from '../kit.ts';
import { WORKER } from '../../maps/places/missouri-sizes.ts';
import type { Model } from '../places.ts';

const GOLD = 0xdca44e;
const GOLD_LIGHT = 0xedc474;
const GOLD_DEEP = 0xb87b2e;
const CREAM = 0xf4e0b4;
const CREAM_DARK = 0xe4ca96;
const NOSE = 0x1c1816;
const EYE = 0x18110c;
const GLINT = 0xfcfaf4;
const PINK = 0xe87a8c;
const PINK_DARK = 0xc95a6e;
const COLLAR = 0xc42d26;
const TAG = 0xf2c642;

/** Adds an ellipsoid centered at `at` with radii `scale` and optional Euler `turn`. */
function puff(k: Kit, at: P3, scale: P3, turn: P3 = [0, 0, 0], w = 10, h = 6): void {
  const m = new Matrix4()
    .makeRotationFromQuaternion(rotation(turn))
    .multiply(new Matrix4().makeScale(...scale))
    .setPosition(...at);
  k.add(new SphereGeometry(1, w, h), m);
}

/** What of it never moves: the paws and thighs on the ground. */
const puppy: Model = {
  view: 950,
  build: puppyPaws,
};

/** Giant golden puppy body: sphinx pose on its belly, outstretched front legs & paws, fluffy cream chest. */
export function puppyBody(k: Kit): void {
    // Grounded belly cushion, main torso, broad shoulders and round rump (minY ~ -0.4, maxY ~ 16.6).
    puff(k.color(CREAM_DARK), [0, 3.6, -4], [10.4, 4.0, 17.5], [0, 0, 0], 10, 6);
    puff(k.color(GOLD), [0, 7.6, -4.5], [10.5, 8.2, 17.8], [0, 0, 0], 14, 8);
    puff(k.color(GOLD_LIGHT), [0, 9.4, 5.5], [10.0, 7.2, 10.2], [0, 0, 0], 12, 7);
    puff(k.color(GOLD), [0, 7.8, -18.0], [9.5, 7.8, 9.0], [0, 0, 0], 12, 7);

    // Layered golden coat tufts along the spine, flanks and hips.
    puff(k.color(GOLD_LIGHT), [0, 14.8, -1.5], [6.6, 2.2, 12.0], [0, 0, 0], 8, 5);
    puff(k.color(GOLD_LIGHT), [0, 14.2, -14.0], [6.0, 2.2, 6.8], [0.1, 0, 0], 8, 5);
    for (const s of [-1, 1]) {
      puff(k.color(GOLD_DEEP), [s * 9.0, 6.5, -5.0], [3.4, 4.8, 12.5], [0, 0, s * 0.14], 8, 5);
      puff(k.color(GOLD_LIGHT), [s * 7.8, 10.8, 2.5], [3.6, 3.2, 7.5], [0, 0, -s * 0.25], 8, 5);
    }

    // Fluffy cream chest ruff cascading down the front chest.
    puff(k.color(CREAM), [0, 6.6, 12.4], [7.8, 6.4, 5.4], [0, 0, 0], 10, 6);
    puff(k.color(CREAM), [0, 10.4, 13.8], [5.8, 4.2, 4.0], [0.15, 0, 0], 8, 5);
    puff(k.color(CREAM_DARK), [0, 2.4, 13.2], [6.8, 2.8, 4.2], [0, 0, 0], 8, 5);
    for (const s of [-1, 1]) {
      puff(k.color(CREAM), [s * 4.8, 7.2, 12.2], [3.6, 4.4, 3.8], [0, s * 0.25, 0], 8, 5);
    }

}

function puppyPaws(k: Kit): void {
    // Tucked hind thighs and soft hind paws resting beside the rump.
    for (const s of [-1, 1]) {
      puff(k.color(GOLD_DEEP), [s * 9.6, 5.2, -16.2], [4.6, 5.0, 7.8], [0, s * 0.2, 0], 10, 6);
      puff(k.color(CREAM), [s * 11.4, 2.0, -8.5], [3.0, 2.2, 4.4], [0, s * 0.15, 0], 8, 5);
    }

    // Stretched-out sphinx front legs, feathery cream leg fringes and big round paws with toes.
    for (const s of [-1, 1]) {
      puff(k.color(GOLD), [s * 9.8, 6.0, 9.2], [4.0, 4.8, 5.6], [0, s * 0.16, 0], 8, 5);
      puff(k.color(GOLD), [s * 12.2, 3.1, 19.2], [3.6, 3.4, 9.4], [0, s * 0.18, 0], 10, 6);
      puff(k.color(CREAM), [s * 13.8, 2.1, 17.5], [2.4, 2.0, 6.8], [0, s * 0.18, 0], 6, 4);
      // Big round front paw reaching to z = +33.6 m.
      puff(k.color(GOLD_LIGHT), [s * 13.5, 2.3, 29.2], [3.9, 2.6, 4.4], [0, s * 0.08, 0], 10, 6);
      puff(k.color(CREAM), [s * 13.5, 1.4, 30.8], [3.6, 1.6, 3.4], [0, s * 0.08, 0], 6, 4);
      // Three plump rounded puppy toes per front paw.
      for (const [dx, dz] of [[-1.9, 32.2], [0, 33.1], [1.9, 32.2]] as const) {
        puff(k.color(GOLD_LIGHT), [s * 13.5 + dx, 1.5, dz], [1.25, 1.35, 1.55], [0, 0, 0], 6, 4);
      }
    }
}

/** Giant golden puppy head, red collar, big glossy eyes, black button nose, happy open mouth and floppy ears. */
export function puppyHead(k: Kit): void {
    // Hidden inner neck core grounding the split piece at y = -0.4 inside the torso.
    k.color(GOLD_DEEP).bar([0, -0.4, 8.5], [0, 12.2, 11.5], 3.2, 4.0, 8);

    // Thick golden neck, bright red leather collar and hanging gold name tag.
    puff(k.color(GOLD), [0, 12.8, 12.0], [6.2, 6.0, 6.0], [-0.15, 0, 0], 10, 6);
    k.color(COLLAR).add(
      new TorusGeometry(6.1, 0.72, 6, 16),
      new Matrix4().makeRotationX(Math.PI / 2 + 0.28).setPosition(0, 11.8, 13.2),
    );
    puff(k.color(TAG), [0, 9.8, 19.2], [1.1, 1.2, 0.32], [0.2, 0, 0], 8, 5);

    // Big adorable round cranium (top at y = 24.2 m), forehead tuft and chubby cheeks.
    puff(k.color(GOLD), [0, 17.6, 15.8], [7.8, 6.6, 7.6], [0, 0, 0], 14, 9);
    puff(k.color(GOLD_LIGHT), [0, 23.2, 16.4], [4.4, 1.8, 4.6], [0, 0, 0], 8, 5);
    for (const s of [-1, 1]) {
      puff(k.color(GOLD_LIGHT), [s * 5.8, 15.6, 16.8], [3.8, 3.3, 4.2], [0, s * 0.2, 0], 8, 5);
      puff(k.color(GOLD_LIGHT), [s * 3.1, 21.0, 20.6], [2.2, 1.2, 2.0], [0.2, s * 0.25, -s * 0.2], 8, 5);
    }

    // Soft cream muzzle, smiling jowl puffs and glossy black button nose with highlight.
    puff(k.color(CREAM), [0, 15.6, 21.8], [4.4, 2.7, 4.6], [0.06, 0, 0], 10, 6);
    for (const s of [-1, 1]) {
      puff(k.color(CREAM), [s * 2.6, 14.3, 22.8], [2.4, 1.8, 2.7], [0, s * 0.25, 0], 8, 5);
    }
    puff(k.color(NOSE), [0, 16.5, 26.2], [1.8, 1.35, 1.45], [0, 0, 0], 10, 6);
    puff(k.color(GLINT), [0.55, 17.1, 27.35], [0.42, 0.28, 0.22], [0, 0, 0], 6, 4);

    // Wide happy open mouth (pink roof, lower jaw with chin around y = 10 m).
    puff(k.color(PINK_DARK), [0, 13.0, 21.2], [3.2, 2.1, 3.5], [0, 0, 0], 8, 5);
    puff(k.color(PINK), [0, 12.1, 22.2], [2.8, 1.1, 3.0], [0.1, 0, 0], 8, 5);
    puff(k.color(CREAM_DARK), [0, 11.2, 21.2], [3.6, 1.4, 4.1], [0.18, 0, 0], 10, 6);

    // Big shiny dark puppy eyes with bright double white catchlights!
    for (const s of [-1, 1]) {
      puff(k.color(EYE), [s * 3.7, 18.6, 21.8], [1.65, 1.85, 1.35], [0, s * 0.22, 0], 10, 6);
      puff(k.color(GLINT), [s * 3.7 + 0.55, 19.35, 22.9], [0.54, 0.64, 0.38], [0, 0, 0], 6, 4);
      puff(k.color(GLINT), [s * 3.7 - 0.45, 17.85, 22.95], [0.26, 0.26, 0.22], [0, 0, 0], 6, 4);
      puff(k.color(CREAM), [s * 3.7, 16.9, 21.9], [1.5, 0.65, 1.0], [0, s * 0.22, 0], 6, 4);
    }

    // Long feathery floppy golden ears hanging down on both sides.
    for (const s of [-1, 1]) {
      puff(k.color(GOLD_DEEP), [s * 7.6, 19.2, 14.6], [2.4, 3.6, 3.8], [0, 0, s * 0.35], 8, 5);
      puff(k.color(GOLD), [s * 8.8, 15.2, 14.8], [2.1, 4.4, 3.6], [0.05, 0, s * 0.14], 8, 5);
      puff(k.color(GOLD_DEEP), [s * 8.9, 11.4, 15.4], [1.8, 3.2, 3.2], [0.1, 0, -s * 0.06], 8, 5);
      puff(k.color(GOLD_LIGHT), [s * 9.3, 10.2, 16.4], [1.3, 2.2, 2.0], [0.1, 0, 0], 6, 4);
      puff(k.color(CREAM), [s * 8.6, 9.4, 14.4], [1.1, 1.8, 1.8], [0, 0, 0], 6, 4);
    }
}


/** Swinging parts: pink grooved tongue, golden feathery tail, and two workers' arms holding big hammers. */
export const SWINGING: Partial<Record<Swing['kind'], (k: Kit, reach: number, thick: number, n: number) => void>> = {
  tongue(k, reach, thick) {
    // One smooth wet ribbon: wide where it leaves the mouth, a groove down the middle, a round tip.
    const along = 22, around = 14, at: number[] = [], index: number[] = [];
    for (let i = 0; i <= along; i++) {
      const t = i / along, toTip = (1 - t) * reach, wide = thick * 1.75;
      const half = wide * (0.8 + 0.2 * Math.sin(t * Math.PI)) * Math.sqrt(Math.max(0.0004, 1 - Math.max(0, 1 - toTip / wide) ** 2));
      const deep = thick * 0.42 * (1 - 0.35 * t) * Math.min(1, 0.15 + half / wide);
      for (let j = 0; j < around; j++) {
        const a = (j / around) * 2 * Math.PI, x = Math.cos(a), y = Math.sin(a);
        at.push(x * half, y * deep - (y > 0 ? 0.55 * deep * Math.exp(-((x / 0.22) ** 2)) : 0) + 0.12 * deep, t * reach);
        if (i < along) {
          const [p, q, r, s] = [i * around + j, i * around + ((j + 1) % around), (i + 1) * around + j, (i + 1) * around + ((j + 1) % around)];
          index.push(p, q, r, q, s, r);
        }
      }
    }
    const ribbon = new BufferGeometry();
    ribbon.setAttribute('position', new Float32BufferAttribute(at, 3));
    ribbon.setIndex(index);
    ribbon.computeVertexNormals();
    k.color(PINK).add(ribbon);
  },

  tail(k, reach, thick) {
    // Bushy golden retriever tail thicker in the middle with feathery cream underside along +Z.
    const segs = 9;
    for (let i = 0; i < segs; i++) {
      const t = (i + 0.5) / segs;
      const z = t * reach;
      const swell = 0.78 + 0.58 * Math.sin(t * Math.PI * 0.92);
      const rx = thick * swell * 1.15;
      const ry = thick * swell * 1.05;
      const rz = (reach / segs) * 0.78;
      puff(k.color(i % 2 === 0 ? GOLD : GOLD_LIGHT), [0, 0.12 * ry, z], [rx, ry, rz], [0, 0, 0], 8, 5);
      // Feathery cream plume hanging beneath the golden shaft.
      puff(k.color(CREAM), [0, -ry * 0.72, z + 0.25], [rx * 0.72, ry * 0.78, rz * 0.92], [0.15, 0, 0], 6, 4);
    }
    puff(k.color(CREAM), [0, 0, reach - thick * 0.5], [thick * 0.72, thick * 0.72, thick * 1.2], [0, 0, 0], 8, 5);
  },

  hammer(out, reach, thick, n) {
    const k = new Kit();
    // Two cartoon worker arms in rolled-up sleeves reaching from shoulders (origin) to the hammer handle along +Z.
    const woman = n % 2 === 0;
    const shirt = woman ? 0x2c8c88 : 0xb8382c;
    const skin = woman ? 0xefc2a2 : 0xd69b74;
    const metal = woman ? 0x5c646e : 0xb08a38;
    const trim = woman ? 0xdca428 : 0x3a3e44;
    const gripZ = 2.0;
    // Built for a worker of life size and a hammer in proportion, made as big as the ones that stand there.
    const big = WORKER;
    reach /= big;
    thick /= big;

    // Two shoulders, rolled-up sleeves, forearms and gloved hands meeting on the handle.
    for (const s of [-1, 1]) {
      const shX = s * 0.62;
      puff(k.color(shirt), [shX, 0, 0.05], [0.3, 0.28, 0.34], [0, 0, 0], 8, 5);
      k.color(shirt).bar([shX, 0, 0.1], [shX * 0.76, -0.04, 0.95], 0.23, 0.2, 8);
      // Rolled sleeve cuff.
      k.color(shirt, 1.15).bar([shX * 0.78, -0.04, 0.85], [shX * 0.72, -0.05, 1.04], 0.25, 0.25, 8);
      // Forearm reaching into grip.
      k.color(skin).bar([shX * 0.72, -0.05, 1.0], [s * 0.18, -0.02, gripZ - (s > 0 ? 0.15 : -0.15)], 0.17, 0.14, 8);
      // Work glove gripping the wooden handle.
      puff(k.color(0xd8a846), [s * 0.14, -0.02, gripZ + (s > 0 ? -0.18 : 0.22)], [0.22, 0.22, 0.26], [0, 0, 0], 8, 5);
    }

    // Long ash-wood sledgehammer handle from hands out to the heavy head.
    k.color(0x9a7246).bar([0, 0, 1.4], [0, 0, reach - thick * 0.4], 0.13, 0.15, 8);
    k.color(0x6e4e2e).bar([0, 0, 1.4], [0, 0, 2.45], 0.155, 0.155, 8);

    // Heavy iron / brass mallet head centered near z = reach - thick * 0.55.
    const headZ = reach - thick * 0.55;
    k.color(metal).box([thick * 1.45, thick * 2.1, thick * 1.3], [0, 0, headZ]);
    // Beveled striking faces top and bottom + decorative band.
    k.color(trim).box([thick * 1.56, thick * 0.34, thick * 1.42], [0, 0, headZ]);
    k.color(metal, 1.18)
      .bar([0, thick * 0.95, headZ], [0, thick * 1.22, headZ], thick * 0.68, thick * 0.56, 10)
      .bar([0, -thick * 0.95, headZ], [0, -thick * 1.22, headZ], thick * 0.68, thick * 0.56, 10);
    out.add(k.build(), new Matrix4().makeScale(big, big, big));
  },
};

/** Glaring miniature schnauzer head (1.6x life size): neck at origin, looking along +Z. */
export function schnauzerHead(k: Kit): void {
  const s = 1.6;
  const GRAY = 0x62666c;
  const DARK_GRAY = 0x42464c;
  const WHITE = 0xeceae2;
  const BEARD = 0xdad7ce;

  // Salt-and-pepper rectangular terrier skull.
  puff(k.color(GRAY), [0, 0.14 * s, 0.04 * s], [0.12 * s, 0.12 * s, 0.15 * s], [0, 0, 0], 10, 6);
  // Square bearded muzzle projecting along +Z.
  k.color(GRAY).box([0.15 * s, 0.12 * s, 0.19 * s], [0, 0.1 * s, 0.21 * s]);
  // Long bushy salt-and-pepper & white schnauzer beard and mustache tufts.
  puff(k.color(BEARD), [0, 0.02 * s, 0.22 * s], [0.1 * s, 0.1 * s, 0.11 * s], [0.15, 0, 0], 8, 5);
  for (const side of [-1, 1]) {
    puff(k.color(WHITE), [side * 0.075 * s, 0.05 * s, 0.23 * s], [0.055 * s, 0.075 * s, 0.095 * s], [0.1, side * 0.2, 0], 8, 5);
  }
  // Black button nose.
  puff(k.color(NOSE), [0, 0.145 * s, 0.315 * s], [0.042 * s, 0.032 * s, 0.032 * s], [0, 0, 0], 8, 5);

  // Iconic bushy white eyebrows angled down toward the bridge for a stern glare!
  for (const side of [-1, 1]) {
    k.color(WHITE).box(
      [0.105 * s, 0.042 * s, 0.095 * s],
      [side * 0.068 * s, 0.21 * s, 0.175 * s],
      [0.18, side * 0.12, -side * 0.38],
    );
    // Deep-set glaring dark eyes peeking under the brows.
    puff(k.color(EYE), [side * 0.062 * s, 0.175 * s, 0.165 * s], [0.026 * s, 0.024 * s, 0.024 * s], [0, 0, 0], 6, 4);
    puff(k.color(GLINT), [side * 0.062 * s + 0.008 * s, 0.183 * s, 0.186 * s], [0.008 * s, 0.008 * s, 0.006 * s], [0, 0, 0], 5, 4);
    // Folded V-shaped schnauzer ears.
    k.color(DARK_GRAY)
      .box([0.04 * s, 0.09 * s, 0.08 * s], [side * 0.115 * s, 0.24 * s, 0.02 * s], [0.15, 0, -side * 0.35])
      .box([0.038 * s, 0.09 * s, 0.085 * s], [side * 0.135 * s, 0.185 * s, 0.065 * s], [0.55, 0, side * 0.28]);
  }
}

export const PUPPY_MODELS: Record<string, Model> = {
  puppy,
};
