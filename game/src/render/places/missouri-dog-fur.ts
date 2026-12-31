/** Natural pale golden retriever palette, procedural wavy fur texture, SkinBuilder, and layered curved 3D fur locks. */
import {
  BufferGeometry, Color, DataTexture, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter,
  RepeatWrapping, RGBAFormat, Uint16BufferAttribute, UnsignedByteType,
} from 'three';
import { BONE, type BoneId } from './missouri-dog-rig.ts';

export const TAU = Math.PI * 2;
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

// Natural pale golden retriever palette (~0xc99a5b back, ~0xe6c794 flanks, ~0xf3e3c3 cream, darker ears).
export const C_ROOT = new Color(0x845c33);      // Warm earthy shadow at fur roots & deep undercoat
export const C_EAR = new Color(0x9b6e39);       // Darker warm toasted-gold ears
export const C_BACK = new Color(0xc99a5b);      // Natural pale golden back, crown & upper tail
export const C_SADDLE = new Color(0xbc8b4a);    // Subtle warm golden ridge along spine & neck top
export const C_FLANK = new Color(0xe6c794);     // Soft pale sunlit flanks, legs, cheeks & muzzle
export const C_CREAM = new Color(0xf3e3c3);     // Curly cream chest, throat, belly & tail feathering
export const C_CREAM_LO = new Color(0xd8bf94);  // Shaded warm cream roots & underbelly folds
export const C_LIP = new Color(0x1b1410);       // Crisp dark brown-black lips, eye rims, claws & pads
export const C_NOSE = new Color(0x26201e);      // Wet charcoal nose leather
export const C_NOSTRIL = new Color(0x040303);   // Deep recessed pitch-black nostrils
export const C_IRIS_OUT = new Color(0x45240e);  // Rich chestnut outer iris
export const C_IRIS_IN = new Color(0x72441e);   // Warm golden-brown inner iris
export const C_PUPIL = new Color(0x080605);     // Deep glossy pupil
export const C_SCLERA = new Color(0x261912);    // Dark canine eye corner
export const C_GLINT = new Color(0xffffff);     // Crisp cornea catchlight
export const C_GUM = new Color(0xc66275);       // Moist pink gums
export const C_PALATE = new Color(0x983f52);    // Deeper pink inner roof of mouth
export const C_THROAT = new Color(0x5e2330);    // Shadowed inner mouth cavity
export const C_TOOTH = new Color(0xeee7d8);     // Natural warm ivory teeth
export const C_COLLAR = new Color(0x9e251e);    // Rich warm crimson leather collar
export const C_TAG = new Color(0xe4b946);       // Brass-gold name tag

export type WeightList = readonly (readonly [BoneId, number])[];

export type CoatRegion =
  | 'body' | 'chest' | 'neck' | 'head' | 'muzzle' | 'ear'
  | 'leg' | 'paw' | 'haunch' | 'jaw' | 'ruff' | 'fringe';

export interface LoftVert {
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
  w: WeightList;
  fur?: number;
  fx?: number;
  fy?: number;
  fz?: number;
}

/** Deterministic pseudo-random in [0, 1) without Math.random. */
export function hash1(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/** Deterministic multi-frequency directional fur streaks in [-1, 1]. */
export function furStreak(x: number, y: number, z: number): number {
  const s1 = Math.sin(x * 3.1 + y * 1.4 + z * 0.55);
  const s2 = Math.sin(x * 7.4 - z * 0.92 + Math.cos(y * 2.5) * 1.4);
  const s3 = Math.cos(y * 5.8 + x * 4.2 - z * 0.78);
  return s1 * 0.42 + s2 * 0.36 + s3 * 0.22;
}

/** Unit coat-flow direction in rest space (back along spine, down-back on flanks, down on chest/ears/legs). */
export function coatFlowAt(x: number, y: number, z: number, region: CoatRegion): readonly [number, number, number] {
  let fx = 0, fy = -0.35, fz = -0.94;
  if (region === 'ruff' || region === 'chest') {
    fx = Math.sign(x) * 0.14 * smoothstep(1.0, 7.0, Math.abs(x));
    fy = -0.94;
    fz = -0.26;
  } else if (region === 'ear') {
    fx = Math.sign(x) * 0.14;
    fy = -0.95;
    fz = -0.26;
  } else if (region === 'muzzle') {
    fx = Math.sign(x) * 0.35;
    fy = -0.20;
    fz = -0.91;
  } else if (region === 'jaw') {
    fx = Math.sign(x) * 0.20;
    fy = -0.36;
    fz = -0.91;
  } else if (region === 'head') {
    const cheek = smoothstep(3.5, 6.2, Math.abs(x)) * smoothstep(18.5, 14.0, y);
    fx = Math.sign(x) * 0.20 * cheek;
    fy = lerp(-0.16, -0.78, cheek);
    fz = lerp(-0.98, -0.58, cheek);
  } else if (region === 'leg' || region === 'paw') {
    fx = Math.sign(x) * 0.08;
    fy = -0.76;
    fz = z > 15 ? 0.56 : -0.62;
  } else if (region === 'haunch') {
    fx = Math.sign(x) * 0.12;
    fy = -0.66;
    fz = -0.74;
  } else {
    const side = smoothstep(2.5, 9.5, Math.abs(x));
    fx = Math.sign(x) * 0.06 * side;
    fy = lerp(-0.14, -0.74, side);
    fz = lerp(-0.98, -0.66, side);
  }
  const l = Math.hypot(fx, fy, fz) || 1;
  return [fx / l, fy / l, fz / l];
}

const tmpCol = new Color();

/** Natural pale golden retriever coat colors: ~0xc99a5b back, ~0xe6c794 flanks, ~0xf3e3c3 cream, darker ears. */
export function coatColor(
  x: number, y: number, z: number,
  region: CoatRegion,
  radialAngle = 0,
): readonly [number, number, number] {
  const ax = Math.abs(x);
  const streak = furStreak(x, y, z);

  if (region === 'ruff') {
    tmpCol.copy(C_CREAM).lerp(C_FLANK, 0.18 + 0.08 * streak).lerp(C_CREAM_LO, 0.12 * (1 - streak));
  } else if (region === 'fringe') {
    const low = smoothstep(5.5, 1.0, y);
    tmpCol.copy(C_FLANK).lerp(C_BACK, 0.22 * (1 - low)).lerp(C_CREAM, 0.34 + 0.48 * low);
  } else if (region === 'ear') {
    const tip = smoothstep(18.5, 10.5, y);
    tmpCol.copy(C_EAR).lerp(C_BACK, 0.22 + 0.46 * tip).lerp(C_FLANK, tip * 0.20);
  } else if (region === 'muzzle') {
    const top = smoothstep(14.6, 17.2, y);
    const bridge = smoothstep(26.4, 20.0, z) * smoothstep(2.9, 0.2, ax);
    const pad = smoothstep(15.6, 13.6, y) * smoothstep(20.6, 25.2, z);
    tmpCol.copy(C_FLANK).lerp(C_CREAM, 0.30 * pad).lerp(C_BACK, 0.56 * top * bridge + 0.22 * top);
    // Clean, narrow dark lip margin strictly along the outer upper-lip edge (zero under-nose smudge!).
    const sa = Math.sin(radialAngle), ca = Math.cos(radialAngle);
    const flewLip = smoothstep(-0.30, -0.62, sa) * smoothstep(-0.90, -0.70, sa) * smoothstep(0.42, 0.72, Math.abs(ca)) * smoothstep(19.8, 22.0, z) * smoothstep(25.8, 24.0, z);
    if (flewLip > 0.03) tmpCol.lerp(C_LIP, flewLip * 0.80);
  } else if (region === 'jaw') {
    const chin = smoothstep(11.0, 9.6, y) * smoothstep(21.2, 24.6, z);
    const cheekBack = smoothstep(21.8, 16.5, z);
    tmpCol.copy(C_FLANK).lerp(C_BACK, 0.40 * cheekBack).lerp(C_CREAM, 0.22 * chin);
  } else if (region === 'head') {
    const crown = smoothstep(17.2, 22.5, y);
    const cheek = smoothstep(3.6, 6.4, ax) * smoothstep(18.2, 13.6, y);
    const brow = smoothstep(18.8, 21.4, z) * smoothstep(17.6, 20.8, y);
    tmpCol.copy(C_BACK)
      .lerp(C_EAR, 0.24 * crown)
      .lerp(C_FLANK, 0.44 * brow + 0.38 * (1 - crown))
      .lerp(C_CREAM, 0.22 * cheek);
  } else if (region === 'chest' || region === 'neck') {
    const front = smoothstep(5.5, 14.5, z) * smoothstep(15.2, 2.0, y);
    const top = smoothstep(12.2, 17.2, y);
    tmpCol.copy(C_FLANK)
      .lerp(C_BACK, 0.78 * top + 0.34 * smoothstep(4.5, 9.8, ax))
      .lerp(C_CREAM, 0.84 * front * smoothstep(8.8, 1.8, ax));
  } else if (region === 'leg') {
    const low = smoothstep(3.6, 0.7, y);
    const top = smoothstep(3.6, 9.0, y);
    tmpCol.copy(C_FLANK)
      .lerp(C_BACK, 0.65 * top)
      .lerp(C_CREAM, 0.42 * low);
  } else if (region === 'paw') {
    const low = smoothstep(2.2, 0.5, y);
    tmpCol.copy(C_FLANK).lerp(C_CREAM, 0.46 * low);
  } else if (region === 'haunch') {
    const topOuter = smoothstep(2.2, 8.8, y);
    const low = smoothstep(2.8, 0.7, y);
    tmpCol.copy(C_FLANK).lerp(C_BACK, 0.78 * topOuter).lerp(C_CREAM, 0.38 * low);
  } else {
    const dorsal = smoothstep(-0.04, 0.72, Math.sin(radialAngle));
    const ridge = smoothstep(0.55, 0.96, Math.sin(radialAngle));
    const belly = smoothstep(-0.24, -0.78, Math.sin(radialAngle));
    const fore = smoothstep(4.0, 13.8, z) * smoothstep(0.25, -0.45, Math.sin(radialAngle));
    tmpCol.copy(C_FLANK)
      .lerp(C_BACK, 0.96 * dorsal)
      .lerp(C_SADDLE, 0.48 * ridge)
      .lerp(C_CREAM_LO, 0.52 * belly)
      .lerp(C_CREAM, 0.74 * fore);
  }

  const shade = (0.91 + 0.11 * streak) * (0.84 + 0.16 * smoothstep(0.0, 2.2, y));
  return [
    clamp(tmpCol.r * shade, 0, 1),
    clamp(tmpCol.g * shade, 0, 1),
    clamp(tmpCol.b * shade, 0, 1),
  ];
}

/** Smooth anatomical spine-to-head weights for torso, chest, neck, head & fur locks. */
export function spineWeights(x: number, y: number, z: number): WeightList {
  if (z <= -24.0) {
    const t = smoothstep(-26.8, -24.0, z);
    return [[BONE.tailDock, 1 - t * 0.25], [BONE.pelvis, t * 0.25]];
  }
  if (z <= -16.5) {
    const t = smoothstep(-24.0, -16.5, z);
    const ground = smoothstep(2.4, 0.15, y) * 0.82;
    const s = 1 - ground;
    return [[BONE.tailDock, 0.72 * (1 - t) * s], [BONE.pelvis, (0.28 + 0.72 * t) * s], [BONE.root, ground]];
  }
  if (z <= -4.5) {
    const t = smoothstep(-16.5, -4.5, z);
    const ground = smoothstep(2.6, 0.15, y) * 0.86;
    const s = 1 - ground;
    return [[BONE.pelvis, (1 - t) * s], [BONE.spineMid, t * s], [BONE.root, ground]];
  }
  if (z <= 6.2) {
    const t = smoothstep(-4.5, 6.2, z);
    const ground = smoothstep(2.8, 0.15, y) * 0.80;
    const s = 1 - ground;
    return [[BONE.spineMid, (1 - t) * s], [BONE.chest, t * s], [BONE.root, ground]];
  }
  if (z <= 12.2) {
    const t = smoothstep(6.2, 12.2, z);
    const lowChest = smoothstep(8.5, 4.5, y);
    const ground = smoothstep(3.2, 0.2, y) * 0.45 * (1 - t * 0.45);
    const s = 1 - ground;
    const nt = t * (1 - lowChest);
    return [[BONE.chest, (1 - nt) * s], [BONE.neckLower, nt * s], [BONE.root, ground]];
  }
  if (z <= 15.2) {
    const t = smoothstep(12.2, 15.2, z);
    const low = smoothstep(8.2, 2.2, y);
    if (low > 0.02) {
      const s = 1 - low;
      const g = smoothstep(2.8, 0.2, y) * 0.45;
      return [[BONE.neckLower, (1 - t) * s], [BONE.neckUpper, t * s], [BONE.chest, low * (1 - g)], [BONE.root, low * g]];
    }
    return [[BONE.neckLower, 1 - t], [BONE.neckUpper, t]];
  }
  if (z <= 17.6) {
    const t = smoothstep(15.2, 17.6, z);
    return [[BONE.neckUpper, 1 - t], [BONE.head, t]];
  }
  if (z > 18.8 && z < 21.6 && y > 18.8 && y < 21.8 && Math.abs(x) > 1.0 && Math.abs(x) < 5.0) {
    const bw = smoothstep(18.8, 20.0, z) * smoothstep(21.6, 20.6, z) * smoothstep(18.8, 19.7, y) * smoothstep(21.8, 20.4, y) * 0.80;
    if (bw > 0.02) {
      return [[BONE.head, 1 - bw], [x > 0 ? BONE.browL : BONE.browR, bw]];
    }
  }
  return [[BONE.head, 1]];
}

/**
 * Generates a tileable 256x256 procedural directional wavy fur texture:
 * R = layered soft wavy teardrop fur-tuft density (for alpha-tested fur shells)
 * G = fine combed directional hair strands (for rich shader streaks)
 * B = soft layered lock-clump shading (darker root -> lighter tip waves visible at 25-80 m)
 */
export function createFurTexture(): DataTexture {
  const N = 256;
  const tuft = new Float32Array(N * N);
  const strand = new Float32Array(N * N);
  const clump = new Float32Array(N * N);

  const LOCKS = 2100;
  for (let i = 0; i < LOCKS; i++) {
    const cx = hash1(i * 3.1 + 1.7) * N;
    const cy = hash1(i * 5.7 + 9.3) * N;
    const rx = 2.6 + hash1(i * 7.3 + 2.1) * 5.0;
    const ry = rx * (2.6 + hash1(i * 11.1 + 4.5) * 1.7);
    const curl = (hash1(i * 17.3 + 3.7) - 0.5) * rx * 1.25;
    const peak = 0.72 + hash1(i * 13.7 + 6.9) * 0.34;
    const x0 = Math.floor(cx - rx - Math.abs(curl) - 1);
    const x1 = Math.ceil(cx + rx + Math.abs(curl) + 1);
    const y0 = Math.floor(cy - ry - 1), y1 = Math.ceil(cy + ry + 1);
    for (let y = y0; y <= y1; y++) {
      const dy = (y - cy) / ry; // -1 root -> +1 tip
      if (dy < -1 || dy > 1) continue;
      const halfW = Math.sqrt(Math.max(0, 1 - dy * dy)) * (1 - 0.42 * Math.max(0, dy));
      if (halfW <= 0.02) continue;
      const py = ((y % N) + N) % N;
      const sway = curl * Math.sin((dy + 1) * Math.PI * 0.78);
      const tipTaper = 1 - 0.36 * Math.max(0, dy);
      // Darker root (-1) -> lighter tip (+1) baked into clump channel for layered lock depth!
      const lockGrad = 0.32 + 0.68 * ((dy + 1) * 0.5);
      for (let x = x0; x <= x1; x++) {
        const dx = (x - (cx + sway)) / (rx * halfW);
        const r2 = dx * dx;
        if (r2 >= 1) continue;
        const val = peak * Math.pow(1 - r2, 0.70) * tipTaper;
        const px = ((x % N) + N) % N;
        const idx = py * N + px;
        if (val > tuft[idx]!) {
          tuft[idx] = val;
          clump[idx] = lockGrad * (0.85 + 0.25 * (1 - r2));
        }
      }
    }
  }

  for (let y = 0; y < N; y++) {
    const v = (y / N) * TAU;
    for (let x = 0; x < N; x++) {
      const u = (x / N) * TAU;
      const wave = 0.48 * Math.sin(v * 3.0 + Math.sin(u * 2.0) * 1.5);
      const s1 = Math.sin(u * 24.0 + wave * 3.2 + Math.sin(v * 5.0) * 0.9);
      const s2 = Math.sin(u * 50.0 - wave * 2.4 + Math.cos(v * 10.0 + u * 3.0) * 1.0);
      const s3 = Math.cos(u * 12.0 + v * 2.0 + Math.sin(u * 4.0) * 1.3);
      const idx = y * N + x;
      strand[idx] = clamp(0.5 + 0.28 * s1 + 0.18 * s2 + 0.14 * s3, 0, 1);
      tuft[idx] = clamp(tuft[idx]! * (0.72 + 0.36 * strand[idx]!), 0, 1);
      clump[idx] = clamp(clump[idx]! * 0.78 + 0.22 * strand[idx]!, 0, 1);
    }
  }

  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    data[i * 4] = Math.round(tuft[i]! * 255);
    data[i * 4 + 1] = Math.round(strand[i]! * 255);
    data[i * 4 + 2] = Math.round(clump[i]! * 255);
    data[i * 4 + 3] = 255;
  }

  const tex = new DataTexture(data, N, N, RGBAFormat, UnsignedByteType);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** Collects smooth skinned geometry with vertex colors, bone weights, and optional fur shell attributes (`aFur`, `aFlow`). */
export class SkinBuilder {
  private pos: number[] = [];
  private col: number[] = [];
  private sIdx: number[] = [];
  private sWgt: number[] = [];
  private fur: number[] = [];
  private flow: number[] = [];
  private idx: number[] = [];
  private readonly withFur: boolean;

  constructor(withFur = false) {
    this.withFur = withFur;
  }

  get vertices(): number { return this.pos.length / 3; }
  get triangles(): number { return this.idx.length / 3; }

  private pushVert(v: LoftVert): number {
    const id = this.vertices;
    this.pos.push(v.x, v.y, v.z);
    this.col.push(v.r, v.g, v.b);
    if (this.withFur) {
      this.fur.push(v.fur ?? 0);
      this.flow.push(v.fx ?? 0, v.fy ?? -0.4, v.fz ?? -0.92);
    }
    let i0 = 0, i1 = 0, i2 = 0, i3 = 0;
    let w0 = 0, w1 = 0, w2 = 0, w3 = 0;
    let sum = 0;
    const n = Math.min(4, v.w.length);
    for (let k = 0; k < n; k++) {
      const pair = v.w[k]!;
      const wt = Math.max(0, pair[1]);
      sum += wt;
      if (k === 0) { i0 = pair[0]; w0 = wt; }
      else if (k === 1) { i1 = pair[0]; w1 = wt; }
      else if (k === 2) { i2 = pair[0]; w2 = wt; }
      else { i3 = pair[0]; w3 = wt; }
    }
    if (sum > 1e-6) {
      const inv = 1 / sum;
      w0 *= inv; w1 *= inv; w2 *= inv; w3 *= inv;
    } else {
      w0 = 1;
    }
    this.sIdx.push(i0, i1, i2, i3);
    this.sWgt.push(w0, w1, w2, w3);
    return id;
  }

  /** Lofts closed cross-section rings into one smooth outward-facing manifold tube. */
  loft(rings: readonly (readonly LoftVert[])[], capStart = false, capEnd = false, flip = false): void {
    const m = rings.length;
    if (m < 2) return;
    const n = rings[0]!.length;
    const base = this.vertices;
    for (let i = 0; i < m; i++) {
      const ring = rings[i]!;
      for (let j = 0; j < n; j++) this.pushVert(ring[j]!);
    }
    for (let i = 0; i < m - 1; i++) {
      const r0 = base + i * n;
      const r1 = base + (i + 1) * n;
      for (let j = 0; j < n; j++) {
        const jn = (j + 1) % n;
        const a = r0 + j, b = r0 + jn, c = r1 + j, d = r1 + jn;
        if (flip) this.idx.push(a, c, b, b, c, d);
        else this.idx.push(a, b, c, b, d, c);
      }
    }
    if (capStart) {
      const ring = rings[0]!;
      const cid = this.pushVert(this.averageVert(ring));
      for (let j = 0; j < n; j++) {
        const a = base + j, b = base + ((j + 1) % n);
        if (flip) this.idx.push(cid, a, b);
        else this.idx.push(cid, b, a);
      }
    }
    if (capEnd) {
      const ring = rings[m - 1]!;
      const cid = this.pushVert(this.averageVert(ring));
      const off = base + (m - 1) * n;
      for (let j = 0; j < n; j++) {
        const a = off + j, b = off + ((j + 1) % n);
        if (flip) this.idx.push(cid, b, a);
        else this.idx.push(cid, a, b);
      }
    }
  }

  private averageVert(ring: readonly LoftVert[]): LoftVert {
    let x = 0, y = 0, z = 0, r = 0, g = 0, b = 0, fur = 0, fx = 0, fy = 0, fz = 0;
    const inv = 1 / ring.length;
    for (const v of ring) {
      x += v.x; y += v.y; z += v.z;
      r += v.r; g += v.g; b += v.b;
      fur += v.fur ?? 0;
      fx += v.fx ?? 0; fy += v.fy ?? -0.4; fz += v.fz ?? -0.92;
    }
    const fl = Math.hypot(fx, fy, fz) || 1;
    return {
      x: x * inv, y: y * inv, z: z * inv,
      r: r * inv, g: g * inv, b: b * inv,
      w: ring[0]!.w,
      fur: fur * inv,
      fx: fx / fl, fy: fy / fl, fz: fz / fl,
    };
  }

  /** Adds a smooth outward-facing ellipsoid. */
  ellipsoid(
    cx: number, cy: number, cz: number,
    rx: number, ry: number, rz: number,
    segU: number, segV: number,
    w: WeightList,
    colorAt: (ux: number, uy: number, uz: number) => readonly [number, number, number],
    rotX = 0, rotY = 0, rotZ = 0,
    furAmt = 0,
  ): void {
    const cxR = Math.cos(rotX), sxR = Math.sin(rotX);
    const cyR = Math.cos(rotY), syR = Math.sin(rotY);
    const czR = Math.cos(rotZ), szR = Math.sin(rotZ);
    const xform = (px: number, py: number, pz: number): readonly [number, number, number] => {
      const y1 = py * cxR - pz * sxR, z1 = py * sxR + pz * cxR;
      const x2 = px * czR - y1 * szR, y2 = px * szR + y1 * czR;
      const x3 = x2 * cyR + z1 * syR, z3 = -x2 * syR + z1 * cyR;
      return [cx + x3, cy + y2, cz + z3];
    };

    const rings: LoftVert[][] = [];
    for (let iv = 1; iv < segV; iv++) {
      const phi = (iv / segV) * Math.PI;
      const sp = Math.sin(phi), cp = Math.cos(phi);
      const ring: LoftVert[] = [];
      for (let iu = 0; iu < segU; iu++) {
        const th = (iu / segU) * TAU;
        const ux = sp * Math.cos(th), uy = cp, uz = sp * Math.sin(th);
        const [vx, vy, vz] = xform(ux * rx, uy * ry, uz * rz);
        const [r, g, b] = colorAt(ux, uy, uz);
        ring.push({ x: vx, y: vy, z: vz, r, g, b, w, fur: furAmt });
      }
      rings.push(ring);
    }

    const [tr, tg, tb] = colorAt(0, 1, 0);
    const [br, bg, bb] = colorAt(0, -1, 0);
    const [tx, ty, tz] = xform(0, ry, 0);
    const [bx, by, bz] = xform(0, -ry, 0);
    const topId = this.pushVert({ x: tx, y: ty, z: tz, r: tr, g: tg, b: tb, w, fur: furAmt });
    const botId = this.pushVert({ x: bx, y: by, z: bz, r: br, g: bg, b: bb, w, fur: furAmt });

    const ringBase = this.vertices;
    for (const ring of rings) for (const v of ring) this.pushVert(v);
    const m = rings.length;
    for (let j = 0; j < segU; j++) {
      const jn = (j + 1) % segU;
      this.idx.push(topId, ringBase + jn, ringBase + j);
    }
    for (let i = 0; i < m - 1; i++) {
      const r0 = ringBase + i * segU;
      const r1 = ringBase + (i + 1) * segU;
      for (let j = 0; j < segU; j++) {
        const jn = (j + 1) % segU;
        this.idx.push(r0 + j, r0 + jn, r1 + j, r0 + jn, r1 + jn, r1 + j);
      }
    }
    const last = ringBase + (m - 1) * segU;
    for (let j = 0; j < segU; j++) {
      const jn = (j + 1) % segU;
      this.idx.push(botId, last + j, last + jn);
    }
  }

  /**
   * Adds one soft, softly rounded, curved 3D fur curl/lock (NO sharp cone points, NO faceted scales!).
   * Uses a broad, smooth-arched cross section whose tip tapers gently and curls back softly toward the coat.
   */
  furLock(opts: {
    x: number; y: number; z: number;
    dx: number; dy: number; dz: number;
    nx: number; ny: number; nz: number;
    len: number; width: number; thick: number;
    outOffset?: number; lift?: number; tipHug?: number; droop?: number; curl?: number; curlPhase?: number;
    segs?: number;
    rootCol: Color; tipCol: Color;
    w: WeightList;
    minY?: number;
  }): void {
    let nx = opts.nx, ny = opts.ny, nz = opts.nz;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;

    let dx = opts.dx, dy = opts.dy, dz = opts.dz;
    const dn = dx * nx + dy * ny + dz * nz;
    dx -= nx * dn; dy -= ny * dn; dz -= nz * dn;
    const dl = Math.hypot(dx, dy, dz) || 1;
    dx /= dl; dy /= dl; dz /= dl;

    const sx = ny * dz - nz * dy;
    const sy = nz * dx - nx * dz;
    const sz = nx * dy - ny * dx;

    const segs = opts.segs ?? 4;
    const outOff = opts.outOffset ?? 0.35;
    const lift = opts.lift ?? opts.thick * 0.50;
    const tipHug = opts.tipHug ?? -0.06;
    const droop = opts.droop ?? opts.len * 0.12;
    const curl = opts.curl ?? 0;
    const phase = opts.curlPhase ?? 0;
    const minY = opts.minY ?? 0.08;

    const weightAtY = (vy: number): WeightList => {
      if (vy >= 2.2) return opts.w;
      const g = smoothstep(2.2, 0.15, vy) * 0.84;
      const s = 1 - g;
      const out: [BoneId, number][] = [];
      let hasRoot = false;
      for (const [b, wt] of opts.w) {
        if (b === BONE.root) { out.push([b, wt * s + g]); hasRoot = true; }
        else out.push([b, wt * s]);
      }
      if (!hasRoot) out.push([BONE.root, g]);
      return out;
    };

    const rings: LoftVert[][] = [];
    const base = this.vertices;

    for (let i = 0; i < segs; i++) {
      const t = i / segs;
      // Soft rounded-feather taper: broad soft curl mid-body, tapering smoothly into a gentle rounded end.
      const wScale = i === 0 ? 0.80 : Math.pow(Math.cos(t * Math.PI * 0.44), 0.72) * (0.85 + 0.25 * Math.sin(t * Math.PI));
      const tScale = i === 0 ? 0.58 : Math.pow(1 - t * 0.78, 0.90);
      const halfW = opts.width * 0.5 * wScale;
      const halfT = opts.thick * 0.5 * tScale;

      const outArch = outOff + lerp(-opts.thick * 0.85, tipHug, t * t) + Math.sin(t * Math.PI) * lift;
      const sideCurl = curl * Math.sin(t * Math.PI * 1.6 + phase) * smoothstep(0.05, 0.45, t);
      const gravityY = -droop * t * t;

      const cx = opts.x + dx * (t * opts.len) + nx * outArch + sx * sideCurl;
      const cy = Math.max(minY + halfT * 0.3, opts.y + dy * (t * opts.len) + ny * outArch + sy * sideCurl + gravityY);
      const cz = opts.z + dz * (t * opts.len) + nz * outArch + sz * sideCurl;

      const cMix = smoothstep(0.0, 0.92, t);
      const shade = lerp(0.82, 1.04, cMix);
      const rr = clamp(lerp(opts.rootCol.r, opts.tipCol.r, cMix) * shade, 0, 1);
      const rg = clamp(lerp(opts.rootCol.g, opts.tipCol.g, cMix) * shade, 0, 1);
      const rb = clamp(lerp(opts.rootCol.b, opts.tipCol.b, cMix) * shade, 0, 1);

      const y0 = Math.max(minY, cy + sy * halfW - ny * halfT * 0.15);
      const y1 = Math.max(minY, cy + ny * halfT * 0.85);
      const y2 = Math.max(minY, cy - sy * halfW - ny * halfT * 0.15);
      const y3 = Math.max(minY, cy - ny * halfT * 0.40);

      const ring: LoftVert[] = [
        { x: cx + sx * halfW - nx * halfT * 0.15, y: y0, z: cz + sz * halfW - nz * halfT * 0.15, r: rr * 0.98, g: rg * 0.98, b: rb * 0.98, w: weightAtY(y0), fx: dx, fy: dy, fz: dz },
        { x: cx + nx * halfT * 0.85, y: y1, z: cz + nz * halfT * 0.85, r: clamp(rr * 1.03, 0, 1), g: clamp(rg * 1.03, 0, 1), b: clamp(rb * 1.03, 0, 1), w: weightAtY(y1), fx: dx, fy: dy, fz: dz },
        { x: cx - sx * halfW - nx * halfT * 0.15, y: y2, z: cz - sz * halfW - nz * halfT * 0.15, r: rr * 0.98, g: rg * 0.98, b: rb * 0.98, w: weightAtY(y2), fx: dx, fy: dy, fz: dz },
        { x: cx - nx * halfT * 0.40, y: y3, z: cz - nz * halfT * 0.40, r: rr * 0.88, g: rg * 0.88, b: rb * 0.88, w: weightAtY(y3), fx: dx, fy: dy, fz: dz },
      ];
      rings.push(ring);
    }

    for (const ring of rings) for (const v of ring) this.pushVert(v);
    for (let i = 0; i < segs - 1; i++) {
      const r0 = base + i * 4;
      const r1 = base + (i + 1) * 4;
      for (let j = 0; j < 4; j++) {
        const jn = (j + 1) % 4;
        this.idx.push(r0 + j, r0 + jn, r1 + j, r0 + jn, r1 + jn, r1 + j);
      }
    }

    // Soft tucked tip curving back into the coat (blunt/soft curl, NEVER a stiff protruding spike!).
    const tipOut = outOff + tipHug;
    const tipCurl = curl * Math.sin(Math.PI * 1.6 + phase);
    const tipX = opts.x + dx * opts.len + nx * tipOut + sx * tipCurl;
    const tipY = Math.max(minY, opts.y + dy * opts.len + ny * tipOut + sy * tipCurl - droop);
    const tipZ = opts.z + dz * opts.len + nz * tipOut + sz * tipCurl;
    const tipId = this.pushVert({
      x: tipX, y: tipY, z: tipZ,
      r: clamp(opts.tipCol.r * 1.05, 0, 1),
      g: clamp(opts.tipCol.g * 1.05, 0, 1),
      b: clamp(opts.tipCol.b * 1.05, 0, 1),
      w: weightAtY(tipY),
      fx: dx, fy: dy, fz: dz,
    });
    const last = base + (segs - 1) * 4;
    for (let j = 0; j < 4; j++) {
      const jn = (j + 1) % 4;
      this.idx.push(last + j, last + jn, tipId);
    }
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.setAttribute('skinIndex', new Uint16BufferAttribute(this.sIdx, 4));
    g.setAttribute('skinWeight', new Float32BufferAttribute(this.sWgt, 4));
    if (this.withFur) {
      g.setAttribute('aFur', new Float32BufferAttribute(this.fur, 1));
      g.setAttribute('aFlow', new Float32BufferAttribute(this.flow, 3));
    }
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

export interface TorsoSample {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}

/**
 * Builds ~580 DENSE, TIGHTLY SHINGLED, SOFTLY CURVED 3D fur locks in all the long-feathering zones of a golden retriever:
 * broad curly cream chest & throat down to the grass, silky wavy ears, neck ruff, elbow & back-of-leg feathering,
 * belly-line skirt, and lush breech & rump-to-tail collar — while the 4 wavy fur shells give the short/medium body coat
 * seamless soft fur with ZERO isolated scales or spikes!
 */
export function buildFurLocks(
  locks: SkinBuilder,
  sampleTorso: (z: number, angle: number) => TorsoSample,
): void {
  let seed = 47;
  const rnd = () => hash1(seed++ * 1.6180339);
  const rootC = new Color();
  const tipC = new Color();

  const tint = (base: Color, tipTarget: Color, rootDark = 0.28, tipLight = 0.45): void => {
    const j = (rnd() - 0.5) * 0.10;
    rootC.copy(base).lerp(C_ROOT, clamp(rootDark - j * 0.30, 0.10, 0.58));
    tipC.copy(base).lerp(tipTarget, clamp(tipLight + j * 0.42, 0.1, 0.9));
  };

  // ---- 1. BROAD DEEP CURLY CREAM CHEST & THROAT (175 densely shingled soft curls down to the meadow grass!) ----
  const chestRows: readonly { y: number; z: number; spanX: number; count: number; len: number; width: number }[] = [
    { y: 12.8, z: 14.3, spanX: 4.5, count: 13, len: 3.4, width: 1.65 },
    { y: 11.2, z: 14.8, spanX: 6.1, count: 17, len: 3.8, width: 1.75 },
    { y: 9.6,  z: 15.0, spanX: 7.4, count: 20, len: 4.1, width: 1.85 },
    { y: 8.0,  z: 14.9, spanX: 8.3, count: 22, len: 4.2, width: 1.90 },
    { y: 6.4,  z: 14.5, spanX: 8.9, count: 22, len: 4.2, width: 1.90 },
    { y: 4.8,  z: 14.0, spanX: 9.1, count: 22, len: 4.0, width: 1.88 },
    { y: 3.3,  z: 13.4, spanX: 9.1, count: 21, len: 3.3, width: 1.82 },
    { y: 2.0,  z: 12.8, spanX: 8.7, count: 19, len: 2.3, width: 1.72 },
    { y: 1.1,  z: 12.2, spanX: 8.1, count: 17, len: 1.4, width: 1.60 },
  ];
  for (let ri = 0; ri < chestRows.length; ri++) {
    const row = chestRows[ri]!;
    for (let i = 0; i < row.count; i++) {
      const u = row.count > 1 ? (i / (row.count - 1)) * 2 - 1 : 0;
      const uu = clamp(u + (rnd() - 0.5) * (0.7 / row.count), -1, 1);
      const x = uu * row.spanX;
      const curveBack = uu * uu * 3.4;
      const z = row.z - curveBack + (rnd() - 0.5) * 0.18;
      const y = row.y + (rnd() - 0.5) * 0.25;
      const outX = uu * 0.56;
      const outZ = Math.sqrt(Math.max(0.15, 1 - outX * outX));
      const curlSign = (i + ri) % 2 === 0 ? 1 : -1;
      const outer = smoothstep(0.48, 0.98, Math.abs(uu));
      // Warm soft cream-gold curls (gentler root/tip contrast so they merge into lush fluffy curly fur!).
      rootC.copy(C_CREAM_LO).lerp(C_BACK, 0.10 + outer * 0.45);
      tipC.copy(C_CREAM).lerp(C_FLANK, outer * 0.34);
      locks.furLock({
        x, y, z,
        dx: uu * 0.24, dy: -0.95, dz: 0.04 * (1 - Math.abs(uu)) - 0.24 * Math.abs(uu),
        nx: outX, ny: 0.04, nz: outZ,
        len: row.len * (0.90 + 0.20 * rnd()),
        width: row.width * (0.92 + 0.16 * rnd()),
        thick: 0.54,
        outOffset: 0.68,
        lift: 0.34 + 0.12 * rnd(),
        tipHug: -0.02,
        droop: 0.20,
        curl: curlSign * (0.62 + 0.38 * rnd()),
        curlPhase: rnd() * 3.0,
        segs: 4,
        rootCol: rootC,
        tipCol: tipC,
        w: spineWeights(x, Math.max(0.4, y - 0.5), z),
        minY: 0.10,
      });
    }
  }

  // ---- 2. FLOPPY WAVY DARKER-GOLD EARS (dense silky waves hugging the ear, soft feathered tips!) ----
  for (const side of [1, -1] as const) {
    const upper = side > 0 ? BONE.earUpperL : BONE.earUpperR;
    const lower = side > 0 ? BONE.earLowerL : BONE.earLowerR;
    const earRows: readonly { y: number; x: number; zMid: number; spanZ: number; count: number; len: number; lowW: number }[] = [
      { y: 19.2, x: 6.2, zMid: 15.9, spanZ: 2.1, count: 6, len: 3.0, lowW: 0.08 },
      { y: 17.2, x: 7.3, zMid: 16.2, spanZ: 2.7, count: 8, len: 3.4, lowW: 0.34 },
      { y: 15.0, x: 7.5, zMid: 16.5, spanZ: 2.7, count: 8, len: 3.5, lowW: 0.68 },
      { y: 13.0, x: 7.3, zMid: 16.9, spanZ: 2.1, count: 7, len: 2.8, lowW: 0.92 },
    ];
    for (let ri = 0; ri < earRows.length; ri++) {
      const r = earRows[ri]!;
      const w: WeightList = r.lowW <= 0.05 ? [[upper, 1]] : r.lowW >= 0.98 ? [[lower, 1]] : [[upper, 1 - r.lowW], [lower, r.lowW]];
      for (let i = 0; i < r.count; i++) {
        const u = r.count > 1 ? (i / (r.count - 1)) * 2 - 1 : 0;
        const z = r.zMid + u * r.spanZ + (rnd() - 0.5) * 0.16;
        const y = r.y + (rnd() - 0.5) * 0.20;
        const x = side * (r.x + 0.24 * (1 - u * u));
        const isLower = ri >= 3;
        tint(isLower ? C_BACK : C_EAR, isLower ? C_FLANK : C_BACK, 0.30, 0.38);
        locks.furLock({
          x, y, z,
          dx: -side * 0.08, dy: -0.96, dz: -0.20 + u * 0.08,
          nx: side * 0.94, ny: 0.04, nz: u * 0.26,
          len: r.len * (0.90 + 0.18 * rnd()),
          width: 1.38 + 0.20 * rnd(),
          thick: 0.34,
          outOffset: 0.38,
          lift: 0.18,
          tipHug: -0.10,
          droop: 0.16,
          curl: side * ((i + ri) % 2 === 0 ? 0.32 : -0.28),
          curlPhase: rnd() * 2.5,
          segs: 4,
          rootCol: rootC,
          tipCol: tipC,
          w,
        });
      }
    }
  }

  // ---- 3. CONTINUOUS WAVY BELLY-LINE SKIRT (densely shingled right along the grass edge, zero isolated thorns!) ----
  for (const side of [1, -1] as const) {
    const count = 20;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const z = lerp(7.8, -10.4, t) + (rnd() - 0.5) * 0.25;
      const a = side > 0 ? (-30 * Math.PI) / 180 : Math.PI + (30 * Math.PI) / 180;
      const p = sampleTorso(z, a);
      const y = lerp(3.4, 2.6, (i % 2) * 0.7);
      tint(C_FLANK, C_CREAM, 0.20, 0.70);
      locks.furLock({
        x: p.x, y, z,
        dx: side * 0.06, dy: -0.88, dz: -0.46,
        nx: side * 0.96, ny: -0.06, nz: 0.0,
        len: 3.3 + 0.6 * rnd(),
        width: 2.15 + 0.30 * rnd(),
        thick: 0.44,
        outOffset: 0.38,
        lift: 0.20,
        tipHug: -0.04,
        droop: 0.22,
        curl: side * ((i % 2 === 0 ? 1 : -1) * 0.35),
        segs: 4,
        rootCol: rootC,
        tipCol: tipC,
        w: spineWeights(p.x, y, z),
        minY: 0.08,
      });
    }
  }

  // ---- 4. DENSE SILKY ELBOW & BACK-OF-FRONT-LEG FEATHERING (continuous golden-cream cascade, zero spikes!) ----
  for (const side of [1, -1] as const) {
    const sh = side > 0 ? BONE.shoulderL : BONE.shoulderR;
    const el = side > 0 ? BONE.elbowL : BONE.elbowR;
    const pw = side > 0 ? BONE.pawL : BONE.pawR;

    // Dense staggered feathering wrapping smoothly down the back of the elbow and trailing along the forearm!
    for (let row = 0; row < 2; row++) {
      const count = 18;
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const z = lerp(8.8, 25.2, t) + (rnd() - 0.5) * 0.25;
        const x = side * (lerp(13.2, 14.9, t) - row * 0.45);
        const y = lerp(5.2, 1.9, Math.pow(t, 0.72)) - row * 0.95;
        const w: WeightList = t < 0.24
          ? [[sh, 0.38 * (1 - t / 0.24)], [el, 0.62 + 0.38 * (t / 0.24)]]
          : [[el, clamp(1 - (t - 0.24) * 1.15, 0, 1)], [pw, clamp((t - 0.24) * 1.15, 0, 1)]];
        tint(C_FLANK, C_CREAM, 0.20, 0.72);
        locks.furLock({
          x, y: Math.max(1.2, y), z,
          dx: side * 0.08, dy: -0.76, dz: -0.64,
          nx: side * 0.92, ny: 0.04, nz: -0.36,
          len: lerp(4.2, 2.2, t) * (0.90 + 0.18 * rnd()),
          width: lerp(1.95, 1.25, t),
          thick: 0.40,
          outOffset: 0.36,
          lift: 0.18,
          tipHug: -0.05,
          droop: 0.24,
          curl: side * ((i + row) % 2 === 0 ? 0.34 : -0.30),
          segs: 4,
          rootCol: rootC,
          tipCol: tipC,
          w,
          minY: 0.08,
        });
      }
    }
  }

  // ---- 5. DENSE LUSH HAUNCH BREECH FEATHERING & RUMP-TO-TAIL COLLAR (organically staggered, zero vertical stripes!) ----
  for (const side of [1, -1] as const) {
    const haunch = side > 0 ? BONE.haunchL : BONE.haunchR;

    // 4 staggered horizontal rows fanning seamlessly across the whole rear haunch from inner rump to outer thigh!
    const breechRows: readonly { y: number; count: number; len: number; zPush: number }[] = [
      { y: 7.4, count: 8,  len: 3.6, zPush: 0.0 },
      { y: 5.5, count: 10, len: 4.0, zPush: 0.55 },
      { y: 3.7, count: 10, len: 3.8, zPush: 0.70 },
      { y: 2.1, count: 9,  len: 2.8, zPush: 0.45 },
    ];
    for (let ri = 0; ri < breechRows.length; ri++) {
      const row = breechRows[ri]!;
      for (let i = 0; i < row.count; i++) {
        const u = clamp(i / (row.count - 1) + (rnd() - 0.5) * 0.09, 0, 1); // 0 inner rump -> 1 outer rear thigh
        const x = side * lerp(5.2, 13.6, u);
        const z = lerp(-25.4, -22.2, u * u * 0.75 + u * 0.25) - row.zPush + (rnd() - 0.5) * 0.30;
        const y = row.y + (rnd() - 0.5) * 0.45 - u * 0.6;
        // Blend smoothly from warm golden flank at upper/outer thigh to silky cream along lower inner breech.
        const creamShare = smoothstep(7.8, 2.2, y) * 0.65 + (1 - u) * 0.22;
        tint(ri === 0 && u > 0.5 ? C_BACK : C_FLANK, C_CREAM, 0.22, clamp(creamShare, 0.25, 0.80));
        locks.furLock({
          x, y, z,
          dx: side * (0.04 + 0.14 * u), dy: -0.86, dz: -0.48,
          nx: side * lerp(0.18, 0.76, u), ny: 0.05, nz: -lerp(0.98, 0.64, u),
          len: row.len * (0.86 + 0.26 * rnd()),
          width: 2.25 + 0.35 * rnd(),
          thick: 0.40,
          outOffset: 0.30,
          lift: 0.16,
          tipHug: -0.08,
          droop: 0.22,
          curl: side * ((i + ri) % 2 === 0 ? 0.36 : -0.32),
          segs: 4,
          rootCol: rootC,
          tipCol: tipC,
          w: ri >= 3 ? [[haunch, 0.42], [BONE.root, 0.58]] : [[BONE.pelvis, 0.54 * (1 - u * 0.4)], [haunch, 0.46 + 0.4 * 0.54 * u]],
          minY: 0.08,
        });
      }
    }
  }

  // Soft dense golden-to-cream rump collar wrapping smoothly around the tail dock (0, 3.4, -26)!
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU;
    const ca = Math.cos(a), sa = Math.sin(a);
    const x = ca * 4.3;
    const y = Math.max(1.4, 4.1 + sa * 3.1);
    const z = -25.2 - Math.max(0, sa) * 0.5;
    const isTop = sa > 0.05;
    tint(isTop ? C_BACK : C_FLANK, isTop ? C_FLANK : C_CREAM, 0.26, isTop ? 0.38 : 0.72);
    locks.furLock({
      x, y, z,
      dx: ca * 0.05, dy: sa > 0 ? -0.06 : -0.40, dz: -0.95,
      nx: ca * 0.56, ny: sa * 0.56, nz: -0.60,
      len: 4.4 + 0.7 * rnd(),
      width: 2.1 + 0.30 * rnd(),
      thick: 0.46,
      outOffset: 0.38,
      lift: 0.18,
      tipHug: -0.06,
      droop: 0.18,
      curl: (rnd() - 0.5) * 0.24,
      segs: 4,
      rootCol: rootC,
      tipCol: tipC,
      w: [[BONE.tailDock, 0.84], [BONE.pelvis, 0.16]],
      minY: 0.12,
    });
  }
}
