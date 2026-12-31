/** Grounded anatomy, fur-ready base coat, layered 3D fur locks and glossy details for the Missouri golden retriever. */
import { BufferGeometry } from 'three';
import { BONE } from './missouri-dog-rig.ts';
import {
  buildFurLocks, clamp, coatColor, coatFlowAt, C_COLLAR, C_GLINT, C_GUM, C_IRIS_IN, C_IRIS_OUT, C_LIP, C_NOSE,
  C_NOSTRIL, C_PALATE, C_PUPIL, C_SCLERA, C_TAG, C_THROAT, C_TOOTH, lerp, SkinBuilder, smoothstep, spineWeights, TAU,
  type CoatRegion, type LoftVert, type TorsoSample, type WeightList,
} from './missouri-dog-fur.ts';

// ---- 1. Continuous Grounded Torso -> Broad Deep Chest -> Neck -> Skull -> Muzzle ----

interface BodySection {
  z: number;
  cy: number;
  rx: number;
  ryTop: number;
  ryBot: number;
  region: CoatRegion;
  fur: number;
  grounded?: boolean;
  shape?: 'rump' | 'waist' | 'ribs' | 'chest' | 'neck' | 'skull' | 'brow' | 'stop' | 'muzzle' | 'noseTip';
}

const BODY_SECTIONS: readonly BodySection[] = [
  // Smooth rounded rump & tail dock seamlessly enclosing tail root at (0, 3.4, -26.0)
  { z: -27.6, cy: 3.6, rx: 2.5, ryTop: 2.3, ryBot: 1.9, region: 'body', fur: 0.72, shape: 'rump' },
  { z: -26.0, cy: 4.5, rx: 5.2, ryTop: 4.8, ryBot: 3.4, region: 'body', fur: 0.80, shape: 'rump' },
  { z: -23.5, cy: 6.4, rx: 8.2, ryTop: 6.5, ryBot: 6.2, region: 'body', fur: 0.85, grounded: true, shape: 'rump' },
  { z: -20.0, cy: 7.4, rx: 9.6, ryTop: 7.0, ryBot: 7.3, region: 'body', fur: 0.86, grounded: true, shape: 'rump' },
  { z: -16.5, cy: 7.4, rx: 9.8, ryTop: 6.8, ryBot: 7.3, region: 'body', fur: 0.86, grounded: true, shape: 'rump' },
  // Natural canine loin/waist resting heavily on the meadow grass
  { z: -12.5, cy: 7.0, rx: 9.0, ryTop: 6.2, ryBot: 6.9, region: 'body', fur: 0.84, grounded: true, shape: 'waist' },
  { z: -8.5,  cy: 7.1, rx: 9.0, ryTop: 6.2, ryBot: 7.0, region: 'body', fur: 0.84, grounded: true, shape: 'waist' },
  { z: -4.5,  cy: 7.6, rx: 9.6, ryTop: 6.8, ryBot: 7.5, region: 'body', fur: 0.86, grounded: true, shape: 'ribs' },
  // Deep, broad golden retriever ribcage resting with full weight on the grass
  { z: -0.5,  cy: 8.2, rx: 10.3, ryTop: 7.3, ryBot: 8.1, region: 'body', fur: 0.88, grounded: true, shape: 'ribs' },
  { z: 3.4,   cy: 8.6, rx: 10.5, ryTop: 7.5, ryBot: 8.5, region: 'body', fur: 0.90, grounded: true, shape: 'ribs' },
  // Broad, deep forechest down to the ground between the elbows (stays behind Paw Alley z = 18!)
  { z: 7.0,   cy: 8.5, rx: 10.3, ryTop: 7.4, ryBot: 8.4, region: 'chest', fur: 0.72, grounded: true, shape: 'chest' },
  { z: 10.2,  cy: 8.3, rx: 9.6,  ryTop: 6.9, ryBot: 8.2, region: 'chest', fur: 0.68, grounded: true, shape: 'chest' },
  { z: 12.8,  cy: 8.4, rx: 8.6,  ryTop: 6.4, ryBot: 8.1, region: 'chest', fur: 0.64, grounded: true, shape: 'chest' },
  { z: 14.3,  cy: 9.8, rx: 7.2,  ryTop: 5.8, ryBot: 6.8, region: 'chest', fur: 0.64, shape: 'chest' },
  // Muscular arched golden retriever neck rising into broad cranium
  { z: 15.2,  cy: 13.4, rx: 6.1, ryTop: 5.5, ryBot: 5.0, region: 'neck', fur: 0.85, shape: 'neck' },
  // Broad cranium, occiput & plush golden retriever cheeks
  { z: 16.0,  cy: 16.6, rx: 6.4, ryTop: 5.6, ryBot: 5.1, region: 'head', fur: 0.68, shape: 'skull' },
  { z: 17.2,  cy: 17.3, rx: 6.8, ryTop: 5.5, ryBot: 5.2, region: 'head', fur: 0.64, shape: 'skull' },
  { z: 18.4,  cy: 17.0, rx: 6.5, ryTop: 5.3, ryBot: 4.8, region: 'head', fur: 0.56, shape: 'skull' },
  { z: 19.3,  cy: 16.7, rx: 5.9, ryTop: 5.0, ryBot: 4.4, region: 'head', fur: 0.46, shape: 'brow' },
  // Forehead, expressive brow arches & recessed eye orbits
  { z: 20.1,  cy: 16.3, rx: 5.2, ryTop: 4.5, ryBot: 3.8, region: 'head', fur: 0.34, shape: 'brow' },
  { z: 20.8,  cy: 15.8, rx: 4.65, ryTop: 3.8, ryBot: 3.35, region: 'head', fur: 0.24, shape: 'brow' },
  // Distinct golden retriever stop
  { z: 21.5,  cy: 15.1, rx: 4.25, ryTop: 2.65, ryBot: 2.75, region: 'muzzle', fur: 0.22, shape: 'stop' },
  // Broad soft golden retriever muzzle with plump whisker pads & hanging upper flews
  { z: 22.9,  cy: 14.8, rx: 4.05, ryTop: 2.45, ryBot: 2.65, region: 'muzzle', fur: 0.20, shape: 'muzzle' },
  { z: 24.5,  cy: 14.7, rx: 3.70, ryTop: 2.25, ryBot: 2.45, region: 'muzzle', fur: 0.16, shape: 'muzzle' },
  { z: 25.9,  cy: 14.8, rx: 3.20, ryTop: 1.95, ryBot: 2.02, region: 'muzzle', fur: 0.10, shape: 'muzzle' },
  { z: 26.9,  cy: 15.2, rx: 2.40, ryTop: 1.50, ryBot: 1.32, region: 'muzzle', fur: 0.0, shape: 'noseTip' },
  { z: 27.5,  cy: 15.7, rx: 1.35, ryTop: 0.88, ryBot: 0.70, region: 'muzzle', fur: 0.0, shape: 'noseTip' },
];

/** Evaluates the exact torso surface point & approximate outward normal at `(z, angle)` for flush fur-lock placement. */
function sampleTorsoSurface(z: number, a: number): TorsoSample {
  let i0 = 0;
  for (let i = 0; i < BODY_SECTIONS.length - 1; i++) {
    if (z >= BODY_SECTIONS[i]!.z) i0 = i;
  }
  const s0 = BODY_SECTIONS[i0]!;
  const s1 = BODY_SECTIONS[Math.min(BODY_SECTIONS.length - 1, i0 + 1)]!;
  const t = s1.z === s0.z ? 0 : clamp((z - s0.z) / (s1.z - s0.z), 0, 1);
  const cy = lerp(s0.cy, s1.cy, t);
  const rx = lerp(s0.rx, s1.rx, t);
  const ryTop = lerp(s0.ryTop, s1.ryTop, t);
  const ryBot = lerp(s0.ryBot, s1.ryBot, t);
  const grounded = Boolean(s0.grounded || s1.grounded);
  const ca = Math.cos(a), sa = Math.sin(a);
  let x = ca * rx;
  let y: number;
  if (grounded && sa < 0) {
    const flat = -Math.pow(-sa, 0.50);
    y = cy + flat * ryBot;
    const bulge = Math.sin(Math.min(1, (-sa) * 1.45) * Math.PI) * 0.10;
    x *= 1 + bulge;
  } else {
    y = cy + (sa >= 0 ? sa * ryTop : sa * ryBot);
  }
  const upperSide = Math.max(0, sa) * (1 - Math.abs(sa));
  x *= 1 + 0.08 * upperSide;
  if (y < 0.08) y = 0.08;
  const nx = ca / Math.max(1, rx);
  const ny = sa / Math.max(1, sa >= 0 ? ryTop : ryBot);
  const nl = Math.hypot(nx, ny) || 1;
  return { x, y, z, nx: nx / nl, ny: ny / nl, nz: 0 };
}

function buildBodyNeckHead(coat: SkinBuilder): void {
  const N = 28;
  const rings: LoftVert[][] = [];
  for (const sec of BODY_SECTIONS) {
    const ring: LoftVert[] = [];
    for (let j = 0; j < N; j++) {
      const a = (j / N) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      let x = ca * sec.rx;
      // Gravity-settled flat-bottom profile on grounded torso/chest sections so the belly never floats!
      let y: number;
      if (sec.grounded && sa < 0) {
        const flat = -Math.pow(-sa, 0.50);
        y = sec.cy + flat * sec.ryBot;
        // Soft heavy weight bulge along lower flanks resting on the grass.
        const bulge = Math.sin(Math.min(1, (-sa) * 1.45) * Math.PI) * 0.10;
        x *= 1 + bulge;
      } else {
        y = sec.cy + (sa >= 0 ? sa * sec.ryTop : sa * sec.ryBot);
      }
      const z = sec.z;

      if (sec.shape === 'rump' || sec.shape === 'waist' || sec.shape === 'ribs') {
        const upperSide = Math.max(0, sa) * (1 - Math.abs(sa));
        x *= 1 + 0.08 * upperSide;
        if (sec.shape === 'ribs' && sa > 0.68) y += 0.36 * (sa - 0.68);
        if (y < 0.08) y = 0.08 + (y - 0.08) * 0.04;
      } else if (sec.shape === 'chest') {
        if (sec.grounded && y < 0.08) y = 0.08 + (y - 0.08) * 0.04;
        // Soft wavy brisket contour along front chest.
        if (sa < -0.10 && sec.z > 9.5) {
          const curl = 0.28 * Math.sin(ca * 7.5 + z * 1.2) * (-sa);
          x += Math.sign(ca) * 0.18 * (-sa);
          y = Math.max(0.08, y - curl * 0.45);
        }
      } else if (sec.shape === 'skull') {
        if (sa > 0.45) {
          const mid = Math.exp(-((ca / 0.28) ** 2));
          y -= 0.24 * mid * (sa - 0.45);
        }
        if (sa < 0.15 && sa > -0.60) x *= 1.14; // Plush feathered cheeks
      } else if (sec.shape === 'brow') {
        const browPeak = Math.exp(-(((Math.abs(ca) - 0.45) / 0.20) ** 2)) * smoothstep(0.40, 0.86, sa);
        y += 0.78 * browPeak;
        const furrow = Math.exp(-((ca / 0.20) ** 2)) * smoothstep(0.45, 0.90, sa);
        y -= 0.42 * furrow;
        const orbit = Math.exp(-(((Math.abs(ca) - 0.65) / 0.22) ** 2)) * Math.exp(-(((sa - 0.30) / 0.24) ** 2));
        x *= 1 - 0.15 * orbit;
        if (sa < -0.52) y += 0.48 * Math.pow((-sa - 0.52) / 0.48, 1.3);
      } else if (sec.shape === 'stop' || sec.shape === 'muzzle' || sec.shape === 'noseTip') {
        if (sa > 0.30) {
          const bridge = smoothstep(0.30, 0.95, sa);
          y -= 0.18 * bridge * (1 - Math.abs(ca));
          x *= 1 - 0.14 * bridge;
        }
        if (sec.shape === 'muzzle' && sa < 0.25 && sa > -0.65) {
          const pad = Math.exp(-(((Math.abs(ca) - 0.72) / 0.28) ** 2)) * Math.exp(-(((sa + 0.18) / 0.38) ** 2));
          x += Math.sign(ca) * 0.36 * pad;
        }
        if (sa < 0) {
          const centerArch = Math.exp(-((ca / 0.42) ** 2)) * Math.pow(-sa, 1.25);
          const flew = Math.exp(-(((Math.abs(ca) - 0.66) / 0.28) ** 2)) * (-sa);
          y += 0.74 * centerArch * (sec.shape === 'noseTip' ? 0.35 : 1);
          y -= 0.76 * flew * (sec.shape === 'noseTip' ? 0.25 : 1);
          x *= 1 + 0.12 * flew;
        }
      }

      const [r, g, b] = coatColor(x, y, z, sec.region, a);
      const [fx, fy, fz] = coatFlowAt(x, y, z, sec.region);
      // Zero fur on ground contact bottom, eye sockets, and lip/mouth interior so shells never clip or blur details!
      let fur = sec.fur;
      if (sec.grounded && y < 0.45 && sa < -0.20) fur = 0;
      if (sec.shape === 'brow' && Math.abs(ca) > 0.38 && Math.abs(ca) < 0.85 && sa > 0.05 && sa < 0.58) fur = 0;
      if ((sec.shape === 'muzzle' || sec.shape === 'stop') && sa < -0.25) fur = 0;

      ring.push({ x, y, z, r, g, b, w: spineWeights(x, y, z), fur, fx, fy, fz });
    }
    rings.push(ring);
  }
  coat.loft(rings, true, true, false);
}

// ---- 2. Hinged Fur-Colored Lower Jaw Closed to Cheeks with Dark Lips ----

function buildLowerJaw(coat: SkinBuilder): void {
  const N = 18;
  // Rear widens & rises right into the cheeks so there is NEVER a detached scoop look!
  const sections: readonly { z: number; cy: number; rx: number; ryTop: number; ryBot: number; jawW: number }[] = [
    { z: 15.8, cy: 13.0, rx: 5.5, ryTop: 2.2, ryBot: 2.2, jawW: 0.12 },
    { z: 17.6, cy: 12.4, rx: 4.8, ryTop: 1.85, ryBot: 1.95, jawW: 0.46 },
    { z: 19.4, cy: 11.75, rx: 4.05, ryTop: 1.40, ryBot: 1.68, jawW: 0.84 },
    { z: 21.2, cy: 11.25, rx: 3.35, ryTop: 1.05, ryBot: 1.48, jawW: 1.0 },
    { z: 23.0, cy: 11.00, rx: 2.75, ryTop: 0.88, ryBot: 1.30, jawW: 1.0 },
    { z: 24.6, cy: 11.05, rx: 2.08, ryTop: 0.72, ryBot: 1.08, jawW: 1.0 },
    { z: 25.5, cy: 11.20, rx: 1.25, ryTop: 0.48, ryBot: 0.75, jawW: 1.0 },
  ];
  const rings: LoftVert[][] = [];
  for (const s of sections) {
    const ring: LoftVert[] = [];
    const w: WeightList = s.jawW >= 0.99 ? [[BONE.jaw, 1]] : [[BONE.head, 1 - s.jawW], [BONE.jaw, s.jawW]];
    for (let j = 0; j < N; j++) {
      const a = (j / N) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const x = ca * s.rx;
      let y = s.cy + (sa >= 0 ? sa * s.ryTop : sa * s.ryBot);
      if (sa > 0.22 && s.z > 18.6) {
        const trough = Math.exp(-((ca / 0.54) ** 2)) * (sa - 0.22);
        y -= 0.72 * trough;
      }
      const isInner = sa > 0.24 && Math.abs(ca) < 0.64 && s.z > 18.4;
      let r: number, g: number, b: number;
      if (isInner) {
        const mix = smoothstep(0.24, 0.58, sa) * smoothstep(0.66, 0.36, Math.abs(ca));
        const depth = smoothstep(23.5, 19.0, s.z);
        const [cr, cg, cb] = coatColor(x, y, s.z, 'jaw', a);
        const ir = lerp(C_GUM.r, C_THROAT.r, depth * 0.72);
        const ig = lerp(C_GUM.g, C_THROAT.g, depth * 0.72);
        const ib = lerp(C_GUM.b, C_THROAT.b, depth * 0.72);
        r = lerp(cr, ir, mix);
        g = lerp(cg, ig, mix);
        b = lerp(cb, ib, mix);
      } else {
        [r, g, b] = coatColor(x, y, s.z, 'jaw', a);
      }
      // Crisp dark brown-black canine lip margin along the upper edge of the lower jaw!
      const sideLip = smoothstep(-0.08, 0.32, sa) * smoothstep(0.82, 0.42, sa) * smoothstep(0.42, 0.76, Math.abs(ca)) * smoothstep(18.6, 21.0, s.z);
      const frontLip = smoothstep(0.0, 0.42, sa) * smoothstep(23.0, 25.0, s.z);
      const lipMix = Math.max(sideLip, frontLip * 0.88);
      if (lipMix > 0.03) {
        r = lerp(r, C_LIP.r, lipMix * 0.88);
        g = lerp(g, C_LIP.g, lipMix * 0.88);
        b = lerp(b, C_LIP.b, lipMix * 0.88);
      }
      const [fx, fy, fz] = coatFlowAt(x, y, s.z, 'jaw');
      const fur = (sa < 0.02 && s.z < 24.8) ? 0.24 : 0.0;
      ring.push({ x, y, z: s.z, r, g, b, w, fur, fx, fy, fz });
    }
    rings.push(ring);
  }
  coat.loft(rings, true, true, false);
}

// ---- 3. Darker Golden-Fawn Wavy Folded Retriever Ears ----

function buildEars(coat: SkinBuilder): void {
  const N = 16;
  for (const side of [1, -1] as const) {
    const upper = side > 0 ? BONE.earUpperL : BONE.earUpperR;
    const lower = side > 0 ? BONE.earLowerL : BONE.earLowerR;
    const secs: readonly { cx: number; cy: number; cz: number; wideZ: number; thickX: number; tilt: number; lowW: number }[] = [
      { cx: side * 4.0, cy: 20.4, cz: 15.6, wideZ: 2.6, thickX: 1.45, tilt: 0.62, lowW: 0.0 },
      { cx: side * 5.0, cy: 20.5, cz: 15.7, wideZ: 3.15, thickX: 1.35, tilt: 0.56, lowW: 0.0 },
      { cx: side * 6.0, cy: 20.1, cz: 15.8, wideZ: 3.55, thickX: 1.25, tilt: 0.42, lowW: 0.04 },
      { cx: side * 6.9, cy: 19.1, cz: 16.0, wideZ: 3.85, thickX: 1.18, tilt: 0.24, lowW: 0.14 },
      { cx: side * 7.5, cy: 17.3, cz: 16.2, wideZ: 3.95, thickX: 1.10, tilt: 0.10, lowW: 0.36 },
      { cx: side * 7.7, cy: 15.1, cz: 16.5, wideZ: 3.70, thickX: 1.00, tilt: 0.03, lowW: 0.66 },
      { cx: side * 7.5, cy: 13.0, cz: 16.9, wideZ: 3.05, thickX: 0.88, tilt: -0.04, lowW: 0.90 },
      { cx: side * 7.1, cy: 11.4, cz: 17.2, wideZ: 2.10, thickX: 0.70, tilt: -0.08, lowW: 1.0 },
      { cx: side * 6.7, cy: 10.3, cz: 17.5, wideZ: 1.02, thickX: 0.42, tilt: -0.10, lowW: 1.0 },
    ];
    const rings: LoftVert[][] = [];
    for (let si = 0; si < secs.length; si++) {
      const s = secs[si]!;
      const ring: LoftVert[] = [];
      const w: WeightList = si === 0
        ? [[BONE.head, 0.75], [upper, 0.25]]
        : s.lowW <= 0.01
          ? [[upper, 1]]
          : s.lowW >= 0.99
            ? [[lower, 1]]
            : [[upper, 1 - s.lowW], [lower, s.lowW]];
      for (let j = 0; j < N; j++) {
        const a = (j / N) * TAU;
        const ca = Math.cos(a), sa = Math.sin(a);
        const crimp = (0.28 * Math.sin(si * 1.45 + sa * 2.5) + 0.14 * Math.sin(si * 2.8 - sa * 3.0)) * smoothstep(2, 5, si);
        const backFeather = sa < -0.15 ? 0.56 * Math.pow(-sa, 1.3) * smoothstep(2, 6, si) : 0;
        const lx = ca * s.thickX + (ca * side > 0 ? 0.22 * s.thickX : 0) + side * crimp;
        const lz = sa * s.wideZ - backFeather;
        const x = s.cx + lx;
        const y = s.cy + lx * side * s.tilt;
        const z = s.cz + lz;
        const [r, g, b] = coatColor(x, y, z, 'ear');
        const [fx, fy, fz] = coatFlowAt(x, y, z, 'ear');
        const edgeGlow = backFeather > 0.1 ? 1.06 : 1.0;
        ring.push({ x, y, z, r: clamp(r * edgeGlow, 0, 1), g: clamp(g * edgeGlow, 0, 1), b: clamp(b * edgeGlow, 0, 1), w, fur: 0.72, fx, fy, fz });
      }
      rings.push(ring);
    }
    coat.loft(rings, true, true, false);
  }
}

// ---- 4. Grounded Front Legs, Resting Elbows, Broad Paws, 4 Plump Toes + Claws & Pads ----

function buildFrontLegs(coat: SkinBuilder, gloss: SkinBuilder): void {
  const N = 14;
  for (const side of [1, -1] as const) {
    const sh = side > 0 ? BONE.shoulderL : BONE.shoulderR;
    const el = side > 0 ? BONE.elbowL : BONE.elbowR;
    const pw = side > 0 ? BONE.pawL : BONE.pawR;

    // Smooth muscular shoulder blending seamlessly from ribcage into heavy grounded elbow & forearm!
    const secs: readonly { cx: number; cy: number; cz: number; rx: number; ryTop: number; ryBot: number; tilt: number; w: WeightList; reg: CoatRegion; fur: number; grounded?: boolean }[] = [
      { cx: side * 5.0,  cy: 11.2, cz: 5.0,  rx: 4.4, ryTop: 3.8, ryBot: 3.6, tilt: 1.18, w: [[BONE.chest, 0.94], [sh, 0.06]], reg: 'body', fur: 0.85 },
      { cx: side * 7.2,  cy: 9.2,  cz: 7.2,  rx: 4.1, ryTop: 3.8, ryBot: 3.8, tilt: 0.92, w: [[BONE.chest, 0.58], [sh, 0.42]], reg: 'body', fur: 0.85 },
      { cx: side * 9.3,  cy: 6.2,  cz: 9.2,  rx: 3.6, ryTop: 3.3, ryBot: 3.5, tilt: 0.48, w: [[BONE.chest, 0.16], [sh, 0.60], [el, 0.24]], reg: 'leg', fur: 0.82 },
      { cx: side * 11.0, cy: 3.0,  cz: 11.5, rx: 3.4, ryTop: 2.95, ryBot: 2.9, tilt: 0.12, w: [[sh, 0.18], [el, 0.68], [BONE.root, 0.14]], reg: 'leg', fur: 0.78, grounded: true },
      { cx: side * 11.8, cy: 2.55, cz: 14.6, rx: 3.05, ryTop: 2.65, ryBot: 2.45, tilt: 0.02, w: [[el, 0.80], [pw, 0.08], [BONE.root, 0.12]], reg: 'leg', fur: 0.68, grounded: true },
      { cx: side * 12.2, cy: 2.35, cz: 18.2, rx: 2.82, ryTop: 2.35, ryBot: 2.25, tilt: 0.0, w: [[el, 0.68], [pw, 0.22], [BONE.root, 0.10]], reg: 'leg', fur: 0.56, grounded: true },
      { cx: side * 12.6, cy: 2.15, cz: 21.8, rx: 2.62, ryTop: 2.08, ryBot: 2.05, tilt: 0.0, w: [[el, 0.42], [pw, 0.50], [BONE.root, 0.08]], reg: 'leg', fur: 0.46, grounded: true },
      { cx: side * 13.0, cy: 1.95, cz: 25.0, rx: 2.48, ryTop: 1.82, ryBot: 1.85, tilt: 0.0, w: [[el, 0.14], [pw, 0.80], [BONE.root, 0.06]], reg: 'leg', fur: 0.36, grounded: true },
      { cx: side * 13.4, cy: 1.85, cz: 27.3, rx: 3.05, ryTop: 1.90, ryBot: 1.75, tilt: 0.0, w: [[pw, 1]], reg: 'paw', fur: 0.24, grounded: true },
      { cx: side * 13.5, cy: 1.70, cz: 29.5, rx: 3.55, ryTop: 1.75, ryBot: 1.60, tilt: 0.0, w: [[pw, 1]], reg: 'paw', fur: 0.18, grounded: true },
      { cx: side * 13.5, cy: 1.25, cz: 31.1, rx: 3.08, ryTop: 1.25, ryBot: 1.15, tilt: 0.0, w: [[pw, 1]], reg: 'paw', fur: 0.12, grounded: true },
    ];

    const rings: LoftVert[][] = [];
    for (let si = 0; si < secs.length; si++) {
      const s = secs[si]!;
      const ct = Math.cos(s.tilt), st = Math.sin(s.tilt);
      const ring: LoftVert[] = [];
      for (let j = 0; j < N; j++) {
        const a = (j / N) * TAU;
        const ca = Math.cos(a), sa = Math.sin(a);
        const ly = sa >= 0 ? sa * s.ryTop : (s.grounded ? -Math.pow(-sa, 0.52) * s.ryBot : sa * s.ryBot);
        const x = s.cx + ca * s.rx * (s.grounded && sa < -0.1 ? 1.05 : 1.0);
        let y = s.cy + ly * ct;
        const z = s.cz + ly * st;
        if (si >= 3 && y < 0.08) y = 0.08 + (y - 0.08) * 0.04;
        const [r, g, b] = coatColor(x, y, z, s.reg, a);
        const [fx, fy, fz] = coatFlowAt(x, y, z, s.reg);
        const fur = (s.grounded && y < 0.40 && sa < -0.20) ? 0 : s.fur;
        ring.push({ x, y, z, r, g, b, w: s.w, fur, fx, fy, fz });
      }
      rings.push(ring);
    }
    coat.loft(rings, true, true, false);

    // 4 plump arched golden retriever toes per front paw + neat curved dark claws + tucked pads.
    const pawW: WeightList = [[pw, 1]];
    const toes: readonly { dx: number; len: number; r: number; yaw: number }[] = [
      { dx: -2.2, len: 2.25, r: 0.92, yaw: -0.18 },
      { dx: -0.76, len: 2.8, r: 1.02, yaw: -0.05 },
      { dx: 0.76,  len: 2.8, r: 1.02, yaw: 0.05 },
      { dx: 2.2,  len: 2.25, r: 0.92, yaw: 0.18 },
    ];
    for (const toe of toes) {
      const bx = side * 13.5 + side * toe.dx;
      const bz = 30.4;
      const tx = bx + side * Math.sin(toe.yaw) * toe.len;
      const tz = bz + Math.cos(toe.yaw) * toe.len;
      const tRings: LoftVert[][] = [];
      for (let ti = 0; ti <= 3; ti++) {
        const t = ti / 3;
        const cx = lerp(bx, tx, t);
        const cz = lerp(bz, tz, t);
        const cy = 0.92 + 0.40 * Math.sin(t * Math.PI) - 0.24 * t;
        const radX = toe.r * (1.0 - 0.28 * t);
        const radY = toe.r * (1.00 - 0.34 * t);
        const ring: LoftVert[] = [];
        for (let j = 0; j < 8; j++) {
          const a = (j / 8) * TAU;
          const x = cx + Math.cos(a) * radX;
          let y = cy + Math.sin(a) * radY;
          if (y < 0.08) y = 0.08;
          const [r, g, b] = coatColor(x, y, cz, 'paw');
          ring.push({ x, y, z: cz, r, g, b, w: pawW, fur: 0 });
        }
        tRings.push(ring);
      }
      coat.loft(tRings, true, true, false);

      const clawX = tx + side * Math.sin(toe.yaw) * 0.25;
      const clawZ = tz + Math.cos(toe.yaw) * 0.25;
      gloss.ellipsoid(
        clawX, 0.34, clawZ,
        0.18, 0.20, 0.42,
        6, 4, pawW,
        (_ux, uy) => [C_LIP.r * (0.9 + 0.2 * uy), C_LIP.g * (0.9 + 0.2 * uy), C_LIP.b * (0.9 + 0.2 * uy)],
        0.44, side * toe.yaw, 0,
      );
      gloss.ellipsoid(
        lerp(bx, tx, 0.65), 0.14, lerp(bz, tz, 0.65),
        toe.r * 0.46, 0.10, toe.r * 0.58,
        5, 3, pawW,
        () => [C_LIP.r, C_LIP.g, C_LIP.b],
      );
    }
    gloss.ellipsoid(
      side * 13.5, 0.14, 29.0,
      1.6, 0.11, 1.4,
      6, 4, pawW,
      () => [C_LIP.r, C_LIP.g, C_LIP.b],
    );
  }
}

// ---- 5. Big Round Grounded Haunches & Long Flat Forward-Pointing Hind Feet (as big as front paws!) ----

function buildHindLegs(coat: SkinBuilder, gloss: SkinBuilder): void {
  const N = 16;
  for (const side of [1, -1] as const) {
    const haunch = side > 0 ? BONE.haunchL : BONE.haunchR;

    // 5a. Big, broad, muscular round thigh resting heavily & flat on the grass on each side of the rump!
    const thighSecs: readonly { cx: number; cy: number; cz: number; rx: number; ryTop: number; ryBot: number; w: WeightList }[] = [
      { cx: side * 7.6,  cy: 5.8, cz: -23.4, rx: 3.4, ryTop: 4.5, ryBot: 5.2, w: [[BONE.pelvis, 0.68], [haunch, 0.32]] },
      { cx: side * 9.8,  cy: 5.8, cz: -20.6, rx: 4.4, ryTop: 5.3, ryBot: 5.7, w: [[BONE.pelvis, 0.35], [haunch, 0.50], [BONE.root, 0.15]] },
      { cx: side * 10.8, cy: 5.6, cz: -17.4, rx: 4.8, ryTop: 5.6, ryBot: 5.5, w: [[BONE.pelvis, 0.18], [haunch, 0.62], [BONE.root, 0.20]] },
      { cx: side * 11.2, cy: 5.2, cz: -14.2, rx: 4.6, ryTop: 5.1, ryBot: 5.1, w: [[haunch, 0.68], [BONE.root, 0.32]] },
      { cx: side * 11.4, cy: 4.4, cz: -11.5, rx: 3.8, ryTop: 4.0, ryBot: 4.3, w: [[haunch, 0.55], [BONE.root, 0.45]] },
      { cx: side * 11.4, cy: 3.2, cz: -9.6,  rx: 2.6, ryTop: 2.5, ryBot: 3.1, w: [[haunch, 0.38], [BONE.root, 0.62]] },
    ];
    const tRings: LoftVert[][] = [];
    for (const s of thighSecs) {
      const ring: LoftVert[] = [];
      for (let j = 0; j < N; j++) {
        const a = (j / N) * TAU;
        const ca = Math.cos(a), sa = Math.sin(a);
        const ly = sa >= 0 ? sa * s.ryTop : -Math.pow(-sa, 0.48) * s.ryBot;
        const x = s.cx + ca * s.rx * (sa < -0.1 ? 1.07 : 1.0);
        let y = s.cy + ly;
        if (y < 0.08) y = 0.08 + (y - 0.08) * 0.04;
        const [r, g, b] = coatColor(x, y, s.cz, 'haunch', a);
        const [fx, fy, fz] = coatFlowAt(x, y, s.cz, 'haunch');
        const fur = (y < 0.45 && sa < -0.20) ? 0 : 0.86;
        // Anchor vertices right along the ground firmly to root so thighs flatten onto the grass cleanly.
        const w: WeightList = y < 1.8 ? [[haunch, 0.25], [BONE.root, 0.75]] : s.w;
        ring.push({ x, y, z: s.cz, r, g, b, w, fur, fx, fy, fz });
      }
      tRings.push(ring);
    }
    coat.loft(tRings, true, true, false);

    // 5b. Long, sturdy hind foot lying FLAT on the ground pointing straight forward, with big broad 4-toed hind paw!
    const fN = 14;
    const footSecs: readonly { cx: number; cy: number; cz: number; rx: number; ryTop: number; ryBot: number; w: WeightList; reg: CoatRegion; fur: number }[] = [
      // Hock tucked cleanly into lower back thigh resting on the ground
      { cx: side * 12.2, cy: 2.35, cz: -17.6, rx: 2.35, ryTop: 2.2, ryBot: 2.25, w: [[haunch, 0.35], [BONE.root, 0.65]], reg: 'haunch', fur: 0.68 },
      { cx: side * 12.5, cy: 2.15, cz: -14.8, rx: 2.65, ryTop: 2.05, ryBot: 2.05, w: [[haunch, 0.22], [BONE.root, 0.78]], reg: 'haunch', fur: 0.56 },
      { cx: side * 12.4, cy: 2.00, cz: -11.6, rx: 2.62, ryTop: 1.92, ryBot: 1.90, w: [[haunch, 0.10], [BONE.root, 0.90]], reg: 'leg', fur: 0.48 },
      { cx: side * 12.2, cy: 1.90, cz: -8.6,  rx: 2.68, ryTop: 1.82, ryBot: 1.80, w: [[BONE.root, 1]], reg: 'leg', fur: 0.38 },
      // Broad hind paw matching the size and width of the front paws!
      { cx: side * 12.1, cy: 1.82, cz: -6.0,  rx: 3.10, ryTop: 1.82, ryBot: 1.72, w: [[BONE.root, 1]], reg: 'paw', fur: 0.24 },
      { cx: side * 12.0, cy: 1.68, cz: -3.8,  rx: 3.48, ryTop: 1.70, ryBot: 1.58, w: [[BONE.root, 1]], reg: 'paw', fur: 0.18 },
      { cx: side * 12.0, cy: 1.24, cz: -2.2,  rx: 3.00, ryTop: 1.22, ryBot: 1.14, w: [[BONE.root, 1]], reg: 'paw', fur: 0.10 },
    ];
    const fRings: LoftVert[][] = [];
    for (const s of footSecs) {
      const ring: LoftVert[] = [];
      for (let j = 0; j < fN; j++) {
        const a = (j / fN) * TAU;
        const ca = Math.cos(a), sa = Math.sin(a);
        const ly = sa >= 0 ? sa * s.ryTop : -Math.pow(-sa, 0.50) * s.ryBot;
        const x = s.cx + ca * s.rx * (sa < -0.1 ? 1.05 : 1.0);
        let y = s.cy + ly;
        if (y < 0.08) y = 0.08 + (y - 0.08) * 0.04;
        const [r, g, b] = coatColor(x, y, s.cz, s.reg, a);
        const [fx, fy, fz] = coatFlowAt(x, y, s.cz, s.reg);
        const fur = (y < 0.40 && sa < -0.20) ? 0 : s.fur;
        ring.push({ x, y, z: s.cz, r, g, b, w: s.w, fur, fx, fy, fz });
      }
      fRings.push(ring);
    }
    coat.loft(fRings, true, true, false);

    // 4 big plump forward-pointing hind toes (matching front paw toes!) + curved dark claws + pads.
    const footW: WeightList = [[BONE.root, 1]];
    const hToes: readonly { dx: number; len: number; r: number; yaw: number }[] = [
      { dx: -2.15, len: 2.25, r: 0.90, yaw: -0.14 },
      { dx: -0.74, len: 2.80, r: 1.00, yaw: -0.04 },
      { dx: 0.74,  len: 2.80, r: 1.00, yaw: 0.04 },
      { dx: 2.15,  len: 2.25, r: 0.90, yaw: 0.14 },
    ];
    for (const toe of hToes) {
      const bx = side * 12.0 + side * toe.dx;
      const bz = -2.8;
      const tx = bx + side * Math.sin(toe.yaw) * toe.len;
      const tz = bz + Math.cos(toe.yaw) * toe.len;
      const toeRings: LoftVert[][] = [];
      for (let ti = 0; ti <= 3; ti++) {
        const t = ti / 3;
        const cx = lerp(bx, tx, t);
        const cz = lerp(bz, tz, t);
        const cy = 0.90 + 0.38 * Math.sin(t * Math.PI) - 0.24 * t;
        const radX = toe.r * (1.0 - 0.28 * t);
        const radY = toe.r * (0.98 - 0.34 * t);
        const ring: LoftVert[] = [];
        for (let j = 0; j < 8; j++) {
          const a = (j / 8) * TAU;
          const x = cx + Math.cos(a) * radX;
          let y = cy + Math.sin(a) * radY;
          if (y < 0.08) y = 0.08;
          const [r, g, b] = coatColor(x, y, cz, 'paw');
          ring.push({ x, y, z: cz, r, g, b, w: footW, fur: 0 });
        }
        toeRings.push(ring);
      }
      coat.loft(toeRings, true, true, false);

      gloss.ellipsoid(
        tx + side * Math.sin(toe.yaw) * 0.24, 0.33, tz + Math.cos(toe.yaw) * 0.24,
        0.17, 0.19, 0.40,
        6, 4, footW,
        () => [C_LIP.r, C_LIP.g, C_LIP.b],
        0.44, side * toe.yaw, 0,
      );
    }
  }
}

// ---- 6. Soulful Glossy Eyes, Blinking Eyelids, Wet Nose, Subtle Teeth/Gums & Snug Collar ----

function buildFaceAndAccessories(coat: SkinBuilder, gloss: SkinBuilder): void {
  for (const side of [1, -1] as const) {
    const eyeBone = side > 0 ? BONE.eyeL : BONE.eyeR;
    const lidBone = side > 0 ? BONE.lidL : BONE.lidR;
    const ex = side * 3.18, ey = 17.85, ez = 20.48;
    const yaw = side * 0.28;

    gloss.ellipsoid(
      ex, ey, ez,
      1.16, 1.18, 1.08,
      20, 14, [[eyeBone, 1]],
      (ux, uy, uz) => {
        const fz = uz * Math.cos(yaw) + ux * Math.sin(yaw);
        const fx = ux * Math.cos(yaw) - uz * Math.sin(yaw);
        const fy = uy;
        const g1 = Math.hypot(fx - 0.24, fy - 0.30, fz - 0.92);
        const g2 = Math.hypot(fx + 0.24, fy + 0.22, fz - 0.94);
        if (g1 < 0.16 || g2 < 0.08) return [C_GLINT.r, C_GLINT.g, C_GLINT.b];
        if (fz > 0.89) return [C_PUPIL.r, C_PUPIL.g, C_PUPIL.b];
        if (fz > 0.56) {
          const t = smoothstep(0.56, 0.88, fz);
          const ang = Math.atan2(fy, fx);
          const ray = 0.88 + 0.18 * Math.sin(ang * 16);
          const r = lerp(C_IRIS_OUT.r, C_IRIS_IN.r, t * (1 - 0.45 * t)) * ray;
          const g = lerp(C_IRIS_OUT.g, C_IRIS_IN.g, t * (1 - 0.45 * t)) * ray;
          const b = lerp(C_IRIS_OUT.b, C_IRIS_IN.b, t * (1 - 0.45 * t)) * ray;
          return [clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1)];
        }
        return [C_SCLERA.r, C_SCLERA.g, C_SCLERA.b];
      },
    );

    // Crisp almond dark eye liner hugging the socket (aFur = 0).
    coat.ellipsoid(
      ex, ey - 0.04, ez - 0.18,
      1.32, 1.24, 1.12,
      14, 8, [[BONE.head, 1]],
      (_ux, _uy, uz) => (uz > 0.35 ? [C_LIP.r, C_LIP.g, C_LIP.b] : coatColor(ex, ey, ez, 'head')),
      0, 0, 0, 0,
    );

    // Alert upper furry eyelid (aFur = 0 so fur shells don't cover the eye).
    const lidRings: LoftVert[][] = [];
    const segU = 12;
    for (let iv = 0; iv <= 3; iv++) {
      const phi = lerp(0.06, Math.PI * 0.27, iv / 3);
      const sp = Math.sin(phi), cp = Math.cos(phi);
      const ring: LoftVert[] = [];
      for (let iu = 0; iu < segU; iu++) {
        const th = (iu / segU) * TAU;
        const ux = sp * Math.cos(th), uy = cp, uz = sp * Math.sin(th);
        const vx = ex + ux * 1.29, vy = ey + uy * 1.30, vz = ez + uz * 1.22;
        const lash = iv === 3 && uz > 0.15;
        const [r, g, b] = lash ? [C_LIP.r, C_LIP.g, C_LIP.b] : coatColor(vx, vy, vz, 'head');
        ring.push({ x: vx, y: vy, z: vz, r, g, b, w: [[lidBone, 1]], fur: 0 });
      }
      lidRings.push(ring);
    }
    coat.loft(lidRings, true, false, false);
  }

  // Sculpted wet canine nose with recessed pitch-black comma nostrils & philtrum groove!
  const noseW: WeightList = [[BONE.head, 1]];
  const noseRings: LoftVert[][] = [];
  const nU = 20;
  const nSecs: readonly { z: number; cy: number; rx: number; ryTop: number; ryBot: number }[] = [
    { z: 26.5, cy: 15.9, rx: 1.50, ryTop: 0.96, ryBot: 0.88 },
    { z: 27.1, cy: 15.95, rx: 1.95, ryTop: 1.16, ryBot: 1.05 },
    { z: 27.65, cy: 16.0, rx: 1.90, ryTop: 1.10, ryBot: 0.98 },
    { z: 28.05, cy: 16.05, rx: 1.44, ryTop: 0.84, ryBot: 0.72 },
    { z: 28.30, cy: 16.1, rx: 0.72, ryTop: 0.44, ryBot: 0.35 },
  ];
  for (let si = 0; si < nSecs.length; si++) {
    const s = nSecs[si]!;
    const ring: LoftVert[] = [];
    for (let j = 0; j < nU; j++) {
      const a = (j / nU) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      let x = ca * s.rx;
      if (sa < 0) x *= 1 + 0.28 * sa;
      let y = s.cy + (sa >= 0 ? sa * s.ryTop : sa * s.ryBot);
      let z = s.z;
      const philtrum = Math.exp(-((ca / 0.16) ** 2)) * smoothstep(0.2, -0.8, sa);
      z -= 0.25 * philtrum * smoothstep(0, 3, si);
      const nostril = Math.exp(-(((Math.abs(ca) - 0.54) / 0.19) ** 2)) * Math.exp(-(((sa - 0.04) / 0.30) ** 2)) * smoothstep(1, 3.2, si);
      z -= 0.42 * nostril;
      y -= 0.08 * nostril;
      const r = lerp(C_NOSE.r, C_NOSTRIL.r, nostril);
      const g = lerp(C_NOSE.g, C_NOSTRIL.g, nostril);
      const b = lerp(C_NOSE.b, C_NOSTRIL.b, nostril);
      ring.push({ x, y, z, r, g, b, w: noseW });
    }
    noseRings.push(ring);
  }
  gloss.loft(noseRings, true, true, false);

  // Inner mouth palate, pink gums & FEWER, SMALLER subtle warm-ivory teeth!
  const headW: WeightList = [[BONE.head, 1]];
  const jawW: WeightList = [[BONE.jaw, 1]];

  gloss.ellipsoid(
    0, 13.38, 22.6,
    2.15, 0.38, 2.95,
    10, 5, headW,
    (_ux, uy, uz) => {
      const back = smoothstep(0.2, -0.8, uz);
      const baseR = lerp(C_GUM.r, C_PALATE.r, smoothstep(0.4, -0.3, uy));
      const baseG = lerp(C_GUM.g, C_PALATE.g, smoothstep(0.4, -0.3, uy));
      const baseB = lerp(C_GUM.b, C_PALATE.b, smoothstep(0.4, -0.3, uy));
      return [lerp(baseR, C_THROAT.r, back * 0.58), lerp(baseG, C_THROAT.g, back * 0.58), lerp(baseB, C_THROAT.b, back * 0.58)];
    },
  );

  for (const upper of [true, false] as const) {
    const w = upper ? headW : jawW;
    const baseY = upper ? 13.06 : 11.42;
    const dirY = upper ? -1 : 1;
    const archZ = upper ? 24.65 : 24.30;
    const archW = upper ? 1.92 : 1.72;

    // Only 4 small subtle front incisors tucked inside the dark lips.
    for (const i of [-1.5, -0.5, 0.5, 1.5]) {
      const t = i / 2.2;
      const tx = t * (archW * 0.52);
      const tz = archZ - t * t * 0.38;
      gloss.ellipsoid(
        tx, baseY + dirY * 0.12, tz,
        0.11, 0.15, 0.10,
        5, 4, w,
        () => [C_TOOTH.r, C_TOOTH.g, C_TOOTH.b],
      );
    }
    // 2 neat moderate canines + 2 tiny low premolars per side + moist pink gum ridge.
    for (const side of [1, -1] as const) {
      const cx = side * (archW * 0.76);
      const cz = archZ - 0.68;
      gloss.ellipsoid(
        cx, baseY + dirY * 0.28, cz,
        0.15, 0.31, 0.15,
        6, 4, w,
        () => [C_TOOTH.r, C_TOOTH.g, C_TOOTH.b],
        upper ? 0.10 : -0.10, 0, side * (upper ? -0.06 : 0.06),
      );
      for (let p = 0; p < 2; p++) {
        const px = side * (archW * (0.88 + p * 0.08));
        const pz = cz - 1.15 - p * 1.15;
        gloss.ellipsoid(
          px, baseY + dirY * 0.13, pz,
          0.12, 0.17, 0.22,
          5, 3, w,
          () => [C_TOOTH.r, C_TOOTH.g, C_TOOTH.b],
        );
      }
      gloss.ellipsoid(
        side * (archW * 0.80), baseY - dirY * 0.05, cz - 1.25,
        0.28, 0.22, 2.0,
        6, 4, w,
        () => [C_GUM.r, C_GUM.g, C_GUM.b],
      );
    }
  }

  // Snug crimson leather collar nestled cleanly into the neck fur.
  const collarRings: LoftVert[][] = [];
  const cSegs = 22;
  const cTube = 7;
  const centerY = 13.3, centerZ = 13.6, rx = 5.65, ry = 4.42, tilt = 0.52;
  const tubeR = 0.42;
  const collarW: WeightList = [[BONE.neckLower, 0.76], [BONE.neckUpper, 0.24]];
  for (let i = 0; i <= cSegs; i++) {
    const u = (i / cSegs) * TAU;
    const cu = Math.cos(u), su = Math.sin(u);
    const px = cu * rx;
    const py = centerY + su * ry * Math.cos(tilt);
    const pz = centerZ - su * ry * Math.sin(tilt);
    const nx = cu, ny = su * Math.cos(tilt), nz = -su * Math.sin(tilt);
    const ax = 0, ay = Math.sin(tilt), az = Math.cos(tilt);
    const ring: LoftVert[] = [];
    for (let j = 0; j < cTube; j++) {
      const v = (j / cTube) * TAU;
      const cv = Math.cos(v), sv = Math.sin(v);
      const vx = px + nx * cv * tubeR + ax * sv * tubeR * 1.25;
      const vy = py + ny * cv * tubeR + ay * sv * tubeR * 1.25;
      const vz = pz + nz * cv * tubeR + az * sv * tubeR * 1.25;
      const shade = 0.90 + 0.14 * cv;
      ring.push({ x: vx, y: vy, z: vz, r: clamp(C_COLLAR.r * shade, 0, 1), g: clamp(C_COLLAR.g * shade, 0, 1), b: clamp(C_COLLAR.b * shade, 0, 1), w: collarW });
    }
    collarRings.push(ring);
  }
  gloss.loft(collarRings, false, false, true);

  // Gleaming brass-gold name tag hanging from front of collar.
  gloss.ellipsoid(
    0, 8.85, 16.0,
    0.92, 1.00, 0.22,
    10, 6, collarW,
    (_ux, uy) => [
      clamp(C_TAG.r * (0.94 + 0.12 * uy), 0, 1),
      clamp(C_TAG.g * (0.94 + 0.12 * uy), 0, 1),
      clamp(C_TAG.b * (0.94 + 0.12 * uy), 0, 1),
    ],
    0.20, 0, 0,
  );
}

export interface DogGeometries {
  readonly coat: BufferGeometry;
  readonly locks: BufferGeometry;
  readonly gloss: BufferGeometry;
  readonly triangles: number;
}

/** Builds fur-ready base coat, layered overlapping 3D fur locks, and glossy facial/detail elements. */
export function buildDogGeometries(): DogGeometries {
  const coat = new SkinBuilder(true);
  const locks = new SkinBuilder(true);
  const gloss = new SkinBuilder(false);

  buildBodyNeckHead(coat);
  buildLowerJaw(coat);
  buildEars(coat);
  buildFrontLegs(coat, gloss);
  buildHindLegs(coat, gloss);
  buildFaceAndAccessories(coat, gloss);
  buildFurLocks(locks, sampleTorsoSurface);

  return {
    coat: coat.build(),
    locks: locks.build(),
    gloss: gloss.build(),
    triangles: coat.triangles + locks.triangles + gloss.triangles,
  };
}
