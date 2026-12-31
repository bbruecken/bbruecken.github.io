/** Missouri puppy meadow bed, swinging grooved tongue, feathery golden retriever tail, workers' hammers and schnauzer head. */
import { BufferGeometry, Color, Float32BufferAttribute, Matrix4, SphereGeometry } from 'three';
import type { Swing } from '../../contracts/map.ts';
import { Kit, rotation, type P3 } from '../kit.ts';
import { WORKER } from '../../maps/places/missouri-sizes.ts';
import type { Model } from '../places.ts';

const GOLD = 0xdba04a;
const GOLD_LIGHT = 0xebc172;
const GOLD_DEEP = 0xb5752a;
const CREAM = 0xf4dfb2;
const NOSE = 0x1c1816;
const EYE = 0x18110c;
const GLINT = 0xfcfaf4;
const PINK = 0xe87386;
const PINK_GROOVE = 0xc24c62;
const PINK_TIP = 0xf496a6;

const GRASS_DARK = 0x4f782e;
const GRASS_MID = 0x628c38;
const GRASS_TIP = 0x82aa4c;
const DAISY = 0xf7f2e4;
const DAISY_CENTER = 0xe8b836;

/** Adds an ellipsoid centered at `at` with radii `scale` and optional Euler `turn`. */
function puff(k: Kit, at: P3, scale: P3, turn: P3 = [0, 0, 0], w = 10, h = 6): void {
  const m = new Matrix4()
    .makeRotationFromQuaternion(rotation(turn))
    .multiply(new Matrix4().makeScale(...scale))
    .setPosition(...at);
  k.add(new SphereGeometry(1, w, h), m);
}

/** Static meadow bed beneath the giant puppy: pressed grass tufts, soil rim and daisies framing flanks and paws. */
const puppy: Model = {
  view: 950,
  build: puppyBed,
};

function puppyBed(k: Kit): void {
  const tuft = (x: number, z: number, h: number, w: number, yaw: number, hex: number) => {
    // Soft splayed meadow grass blade cluster resting flush into ground (minY = -0.22).
    const m = new Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
    const g = new BufferGeometry();
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const baseCol = new Color(hex);
    const tipCol = new Color(GRASS_TIP);
    const blades = 3;
    for (let i = 0; i < blades; i++) {
      const a = (i / blades) * Math.PI * 2 + 0.3;
      const ca = Math.cos(a), sa = Math.sin(a);
      const tx = -sa, tz = ca;
      const lean = w * 0.55;
      const b = i * 3;
      pos.push(
        tx * w * 0.45, -0.22, tz * w * 0.45,
        -tx * w * 0.45, -0.22, -tz * w * 0.45,
        ca * lean, h, sa * lean,
      );
      col.push(
        baseCol.r, baseCol.g, baseCol.b,
        baseCol.r, baseCol.g, baseCol.b,
        tipCol.r, tipCol.g, tipCol.b,
      );
      idx.push(b, b + 1, b + 2, b, b + 2, b + 1);
    }
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    k.add(g, m);
  };

  // Pressed earth & clover rim around the torso flanks and haunches (never enters Paw Alley |x| < 7, z in [18..36]).
  const rimSpots: readonly (readonly [number, number, number])[] = [
    [-11.8, -22, 0.9], [11.8, -22, 0.9], [-14.2, -16, 1.1], [14.2, -16, 1.1],
    [-13.5, -9, 1.0], [13.5, -9, 1.0], [-11.5, -2, 0.95], [11.5, -2, 0.95],
    [-11.4, 5, 0.9], [11.4, 5, 0.9], [-13.4, 12, 0.85], [13.4, 12, 0.85],
    [-15.6, 19, 0.8], [15.6, 19, 0.8], [-16.2, 26, 0.78], [16.2, 26, 0.78],
    [-16.4, 32, 0.72], [16.4, 32, 0.72], [-10.2, 31, 0.65], [10.2, 31, 0.65],
    [-6.5, -25.8, 0.9], [6.5, -25.8, 0.9], [0, -27.2, 0.85],
  ];
  for (let i = 0; i < rimSpots.length; i++) {
    const [x, z, sc] = rimSpots[i]!;
    // Lush soft meadow grass tuft clusters nestled around flanks and paws (no dark brown blotches!).
    tuft(x, z, 0.85 * sc, 1.05 * sc, i * 1.13, i % 2 === 0 ? GRASS_DARK : GRASS_MID);
    tuft(x + Math.sign(x || 1) * 1.1, z + 0.7, 0.62 * sc, 0.88 * sc, i * 2.17, GRASS_MID);
    tuft(x - Math.sign(x || 1) * 0.5, z - 0.8, 0.54 * sc, 0.82 * sc, i * 3.05, GRASS_DARK);
  }

  // Scattered meadow daisies beside the paws and haunches for scale and Missouri charm.
  const flowers: readonly (readonly [number, number])[] = [
    [-16.8, 28.5], [17.1, 29.0], [-15.2, 33.4], [15.6, 33.1],
    [-15.4, -14.2], [15.8, -13.6], [-12.6, -24.0], [12.8, -23.5],
  ];
  for (const [fx, fz] of flowers) {
    puff(k.color(DAISY), [fx, 0.28, fz], [0.42, 0.16, 0.42], [0, 0, 0], 6, 4);
    puff(k.color(DAISY_CENTER), [fx, 0.36, fz], [0.18, 0.12, 0.18], [0, 0, 0], 5, 3);
  }
}

/** Swinging parts: broad wet grooved tongue, feathery golden retriever tail, and two workers' arms holding big hammers. */
export const SWINGING: Partial<Record<Swing['kind'], (k: Kit, reach: number, thick: number, n: number) => void>> = {
  tongue(k, reach, thick) {
    // Broad, fleshy, wet pink dog tongue: sculpted central groove, damp rounded edges, spatulate tip.
    const along = 26, around = 16;
    const at: number[] = [], col: number[] = [], index: number[] = [];
    const baseC = new Color(PINK), grooveC = new Color(PINK_GROOVE), tipC = new Color(PINK_TIP), tmp = new Color();

    for (let i = 0; i <= along; i++) {
      const t = i / along;
      const toTip = (1 - t) * reach;
      const wide = thick * 1.92;
      // Broadens slightly past the middle like a real dog tongue, then rounds smoothly into a spatulate tip.
      const shape = (0.76 + 0.30 * Math.sin(Math.pow(t, 0.85) * Math.PI * 0.92))
        * Math.sqrt(Math.max(0.0004, 1 - Math.max(0, 1 - toTip / (wide * 1.15)) ** 2));
      const half = wide * shape;
      // Plump fleshy dog tongue thickness tapering gently to the damp flexible spatulate tip.
      const deep = thick * 0.56 * (1 - 0.38 * t) * Math.min(1, 0.20 + half / wide);
      // Slight gentle curling scoop along the tip.
      const tipLift = 0.28 * thick * Math.sin(t * Math.PI * 0.85) - 0.35 * thick * t * t * t;

      for (let j = 0; j < around; j++) {
        const a = (j / around) * 2 * Math.PI;
        const cx = Math.cos(a), sy = Math.sin(a);
        const groove = sy > 0 ? Math.exp(-((cx / 0.26) ** 2)) * (1 - 0.35 * t) : 0;
        const px = cx * half;
        const py = sy * deep - 0.58 * deep * groove + 0.10 * deep + tipLift;
        const pz = t * reach;
        at.push(px, py, pz);

        // Rich wet pink shading: deeper rose in the central sulcus & base, brighter damp pink along edges & tip.
        const edge = Math.abs(cx) * 0.5 + t * 0.5;
        const papilla = 0.96 + 0.05 * Math.sin(pz * 3.5 + cx * 7.0);
        tmp.copy(baseC).lerp(grooveC, groove * 0.72 + (1 - t) * 0.18).lerp(tipC, edge * 0.42);
        col.push(Math.min(1, tmp.r * papilla), Math.min(1, tmp.g * papilla), Math.min(1, tmp.b * papilla));

        if (i < along) {
          const p = i * around + j;
          const q = i * around + ((j + 1) % around);
          const r = (i + 1) * around + j;
          const s = (i + 1) * around + ((j + 1) % around);
          index.push(p, q, r, q, s, r);
        }
      }
    }
    const ribbon = new BufferGeometry();
    ribbon.setAttribute('position', new Float32BufferAttribute(at, 3));
    ribbon.setAttribute('color', new Float32BufferAttribute(col, 3));
    ribbon.setIndex(index);
    ribbon.computeVertexNormals();
    k.add(ribbon);
  },

  tail(k, reach, thick) {
    // One smooth continuous lofted golden retriever tail with lush feathery cream-gold underside plume.
    const along = 22, around = 14;
    const at: number[] = [], col: number[] = [], index: number[] = [];
    const deepC = new Color(GOLD_DEEP), goldC = new Color(GOLD), lightC = new Color(GOLD_LIGHT), creamC = new Color(CREAM), tmp = new Color();

    // 1. Continuous muscular-furry tail shaft along +Z, thicker through mid-tail and tapering softly to a feathery tip.
    for (let i = 0; i <= along; i++) {
      const t = i / along;
      const z = t * reach;
      // Full bushy golden retriever tail tapering gracefully to a soft rounded feathery tip!
      const env = Math.pow(Math.max(0.002, 1 - t), 0.48) * (0.96 + 0.46 * Math.sin(t * Math.PI * 0.90));
      const rx = thick * (0.10 + 1.08 * env);
      const ryTop = thick * (0.10 + 1.00 * env);
      // Lush hanging golden-cream plume stretches smoothly underneath the shaft!
      const plume = Math.sin(Math.pow(t, 0.68) * Math.PI) * thick * 1.65;
      const ryBot = ryTop + plume;
      // Graceful happy golden retriever upward sweep toward the tip!
      const archY = 1.35 * thick * Math.sin(t * Math.PI * 0.78) + 0.55 * thick * t * t;

      for (let j = 0; j < around; j++) {
        const a = (j / around) * 2 * Math.PI;
        const cx = Math.cos(a), sy = Math.sin(a);
        // Narrower feathery keel at the bottom of the hanging plume, rounded muscular top.
        const plumeNarrow = sy < 0 ? 1 - 0.48 * Math.pow(-sy, 1.4) : 1;
        const wave = sy < -0.25 ? 0.14 * thick * Math.sin(t * 22.0 + cx * 3.0) * (-sy) : 0;
        const px = cx * rx * plumeNarrow + wave;
        const py = archY + (sy >= 0 ? sy * ryTop : sy * ryBot);
        at.push(px, py, z);

        // Honey-gold dorsal top, warm gold sides, lush cream feathery underside plume & tip.
        const dorsal = Math.max(0, sy);
        const under = Math.max(0, -sy);
        const streak = 0.94 + 0.09 * Math.sin(z * 1.6 + a * 4.0);
        tmp.copy(goldC)
          .lerp(deepC, dorsal * 0.52 * (1 - 0.4 * t))
          .lerp(lightC, (1 - dorsal) * 0.25)
          .lerp(creamC, under * 0.82 + t * 0.35);
        col.push(Math.min(1, tmp.r * streak), Math.min(1, tmp.g * streak), Math.min(1, tmp.b * streak));

        if (i < along) {
          const p = i * around + j;
          const q = i * around + ((j + 1) % around);
          const r = (i + 1) * around + j;
          const s = (i + 1) * around + ((j + 1) % around);
          index.push(p, q, r, q, s, r);
        }
      }
    }
    const shaft = new BufferGeometry();
    shaft.setAttribute('position', new Float32BufferAttribute(at, 3));
    shaft.setAttribute('color', new Float32BufferAttribute(col, 3));
    shaft.setIndex(index);
    shaft.computeVertexNormals();
    k.add(shaft);

    // 2. Smooth continuous waving feathery cream-gold tail flag following the exact same archY curve underneath the shaft!
    const fAlong = 20, fAround = 10;
    const fAt: number[] = [], fCol: number[] = [], fIdx: number[] = [];
    for (let i = 0; i <= fAlong; i++) {
      const t = i / fAlong;
      const uTail = 0.08 + t * 0.86;
      const z = uTail * reach;
      const archY = 1.35 * thick * Math.sin(uTail * Math.PI * 0.78) + 0.55 * thick * uTail * uTail;
      const env = Math.sin(Math.pow(t, 0.68) * Math.PI);
      const drop = thick * (0.28 + 2.05 * env);
      const halfX = thick * (0.14 + 0.64 * env);
      const swayX = 0.22 * thick * Math.sin(t * 10.5) * env;
      for (let j = 0; j < fAround; j++) {
        const a = (j / fAround) * 2 * Math.PI;
        const cx = Math.cos(a), sy = Math.sin(a);
        const taper = sy < 0 ? 1 - 0.55 * (-sy) : 1;
        const px = swayX + cx * halfX * taper;
        const py = archY - thick * 0.15 + (sy >= 0 ? sy * thick * 0.42 : sy * drop);
        const pz = z + (sy < 0 ? (-sy) * thick * 0.55 : 0);
        fAt.push(px, py, pz);
        const u = Math.max(0, -sy);
        const waveShade = 0.94 + 0.08 * Math.sin(z * 2.2 + a * 3.0);
        tmp.copy(goldC).lerp(lightC, 0.4 + 0.3 * u).lerp(creamC, 0.35 + 0.6 * u);
        fCol.push(Math.min(1, tmp.r * waveShade), Math.min(1, tmp.g * waveShade), Math.min(1, tmp.b * waveShade));
        if (i < fAlong) {
          const p = i * fAround + j, q = i * fAround + ((j + 1) % fAround);
          const r = (i + 1) * fAround + j, s = (i + 1) * fAround + ((j + 1) % fAround);
          fIdx.push(p, q, r, q, s, r);
        }
      }
    }
    const flag = new BufferGeometry();
    flag.setAttribute('position', new Float32BufferAttribute(fAt, 3));
    flag.setAttribute('color', new Float32BufferAttribute(fCol, 3));
    flag.setIndex(fIdx);
    flag.computeVertexNormals();
    k.add(flag);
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
