/** Smooth continuous lofted anatomy, plush layered golden fur and glossy facial details for the Missouri golden retriever. */
import { BufferGeometry, Color, Float32BufferAttribute, Uint16BufferAttribute } from 'three';
import { BONE, type BoneId } from './missouri-dog-rig.ts';

const TAU = Math.PI * 2;
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

// Natural sunlit golden retriever / doodle palette.
const C_DEEP = new Color(0xa8681f);     // Rich honey-gold along spine, ear backs, upper thighs
const C_GOLD = new Color(0xd89b42);     // Classic warm golden retriever coat
const C_LIGHT = new Color(0xe9be70);    // Sunlit golden shoulders, cheeks, feathering
const C_CREAM = new Color(0xf4e1b6);    // Curly cream chest ruff, belly, muzzle, feathering
const C_CREAM_LO = new Color(0xdec28b); // Warm shaded cream folds & underbelly
const C_DARK = new Color(0x1f1510);     // Crisp dark pigment lip/eye rims, claws, paw pads
const C_NOSE = new Color(0x282220);     // Wet dark charcoal nose leather (lets pitch-black nostrils read clearly!)
const C_NOSTRIL = new Color(0x030202);  // Deep recessed pitch-black nostrils
const C_IRIS_OUT = new Color(0x47250e); // Rich dark chestnut outer iris
const C_IRIS_IN = new Color(0x74431b);  // Warm golden-brown inner iris glow
const C_PUPIL = new Color(0x080605);    // Deep glossy pupil
const C_SCLERA = new Color(0x281a12);   // Dark brown canine eye corner
const C_GLINT = new Color(0xffffff);    // Crisp cornea catchlight
const C_GUM = new Color(0xc85d72);      // Healthy moist pink gums
const C_PALATE = new Color(0x9a3a4e);   // Deeper pink inner roof of mouth
const C_THROAT = new Color(0x632130);   // Matte shadowed inner mouth cavity
const C_TOOTH = new Color(0xf7f2e6);    // Clean ivory teeth
const C_COLLAR = new Color(0xb2241f);   // Rich crimson leather collar
const C_TAG = new Color(0xf0c240);      // Brass-gold name tag

type WeightList = readonly (readonly [BoneId, number])[];

interface LoftVert {
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
  w: WeightList;
}

/** Deterministic multi-frequency directional fur streaks in [-1, 1]. */
function furStreak(x: number, y: number, z: number): number {
  const s1 = Math.sin(x * 3.5 + y * 1.45 + z * 0.55);
  const s2 = Math.sin(x * 8.1 - z * 0.98 + Math.cos(y * 2.8) * 1.5);
  const s3 = Math.cos(y * 6.4 + x * 4.5 - z * 0.80);
  return s1 * 0.42 + s2 * 0.36 + s3 * 0.22;
}

const tmpCol = new Color();

/** Evaluates realistic golden retriever coat colors with dorsal richness, cream feathering & fine fur streaks. */
function coatColor(
  x: number, y: number, z: number,
  region: 'body' | 'chest' | 'neck' | 'head' | 'muzzle' | 'ear' | 'leg' | 'paw' | 'haunch' | 'jaw' | 'ruff' | 'fringe',
  radialAngle = 0,
): readonly [number, number, number] {
  const ax = Math.abs(x);
  const streak = furStreak(x, y, z);

  if (region === 'ruff') {
    // Plush curly cream chest ruff with subtle warm gold depth inside the curly waves.
    tmpCol.copy(C_CREAM).lerp(C_LIGHT, 0.20 + 0.14 * streak).lerp(C_CREAM_LO, 0.14 * (1 - streak));
  } else if (region === 'fringe') {
    // Silky golden-to-cream leg & breech feathering blending seamlessly into the coat.
    const low = smoothstep(4.5, 1.2, y);
    tmpCol.copy(C_GOLD).lerp(C_LIGHT, 0.45 + 0.12 * streak).lerp(C_CREAM, 0.46 * low);
  } else if (region === 'ear') {
    // Darker honey-gold golden retriever ears, gently lightening to sunlit gold along wavy tips.
    const tip = smoothstep(18.0, 10.2, y);
    tmpCol.copy(C_DEEP).lerp(C_GOLD, 0.28 + 0.46 * tip).lerp(C_LIGHT, tip * 0.32);
  } else if (region === 'muzzle') {
    // Warm golden bridge fading into soft cream whisker pads, with a crisp thin dark lip line ONLY along the lip edge!
    const top = smoothstep(14.8, 17.3, y);
    const bridge = smoothstep(26.2, 20.4, z) * smoothstep(2.8, 0.3, ax);
    tmpCol.copy(C_CREAM).lerp(C_LIGHT, 0.42 * top).lerp(C_GOLD, 0.52 * top * bridge);
    const lipEdge = smoothstep(12.85, 12.15, y) * smoothstep(1.3, 2.5, ax) * smoothstep(19.6, 21.8, z);
    if (lipEdge > 0.04) tmpCol.lerp(C_DARK, lipEdge * 0.80);
  } else if (region === 'jaw') {
    tmpCol.copy(C_CREAM).lerp(C_LIGHT, 0.22);
    const lipRim = smoothstep(11.15, 11.65, y) * smoothstep(1.3, 2.3, ax) * smoothstep(19.8, 22.0, z);
    if (lipRim > 0.04) tmpCol.lerp(C_DARK, lipRim * 0.72);
  } else if (region === 'head') {
    const crown = smoothstep(17.5, 23.0, y);
    const cheek = smoothstep(3.8, 6.4, ax) * smoothstep(18.0, 13.8, y);
    const brow = smoothstep(18.8, 21.4, z) * smoothstep(17.8, 20.8, y);
    tmpCol.copy(C_GOLD)
      .lerp(C_DEEP, 0.34 * crown)
      .lerp(C_LIGHT, 0.38 * brow)
      .lerp(C_CREAM, 0.42 * cheek);
  } else if (region === 'chest' || region === 'neck') {
    const front = smoothstep(8.0, 14.2, z) * smoothstep(14.8, 5.8, y);
    const top = smoothstep(13.2, 17.8, y);
    tmpCol.copy(C_GOLD)
      .lerp(C_DEEP, 0.38 * top)
      .lerp(C_CREAM, 0.86 * front * smoothstep(7.4, 1.4, ax));
  } else if (region === 'leg') {
    const low = smoothstep(3.4, 0.7, y);
    const top = smoothstep(4.5, 9.8, y);
    tmpCol.copy(C_GOLD)
      .lerp(C_DEEP, 0.20 * top)
      .lerp(C_LIGHT, 0.26 * (1 - top))
      .lerp(C_CREAM, 0.46 * low);
  } else if (region === 'paw') {
    const low = smoothstep(2.3, 0.5, y);
    tmpCol.copy(C_LIGHT).lerp(C_CREAM, 0.55 * low);
  } else if (region === 'haunch') {
    const outer = smoothstep(7.2, 12.2, ax) * smoothstep(2.5, 8.2, y);
    const low = smoothstep(3.0, 0.7, y);
    tmpCol.copy(C_GOLD).lerp(C_DEEP, 0.36 * outer).lerp(C_CREAM, 0.48 * low);
  } else {
    // Main torso: rich honey-gold dorsal saddle, warm sunlit flanks, soft cream belly & forechest.
    const dorsal = smoothstep(0.16, 0.86, Math.sin(radialAngle));
    const belly = smoothstep(-0.18, -0.78, Math.sin(radialAngle));
    const fore = smoothstep(5.0, 13.5, z) * smoothstep(0.25, -0.5, Math.sin(radialAngle));
    tmpCol.copy(C_GOLD)
      .lerp(C_DEEP, 0.50 * dorsal)
      .lerp(C_LIGHT, 0.22 * (1 - dorsal) * (1 - belly))
      .lerp(C_CREAM_LO, 0.65 * belly)
      .lerp(C_CREAM, 0.76 * fore);
  }

  const shade = (0.91 + 0.125 * streak) * (0.85 + 0.15 * smoothstep(0.0, 2.4, y));
  return [
    clamp(tmpCol.r * shade, 0, 1),
    clamp(tmpCol.g * shade, 0, 1),
    clamp(tmpCol.b * shade, 0, 1),
  ];
}

/** Collects smooth skinned geometry with vertex colors, outward smooth normals, and 4-bone skin weights. */
class SkinBuilder {
  private pos: number[] = [];
  private col: number[] = [];
  private sIdx: number[] = [];
  private sWgt: number[] = [];
  private idx: number[] = [];

  get vertices(): number { return this.pos.length / 3; }
  get triangles(): number { return this.idx.length / 3; }

  private pushVert(v: LoftVert): number {
    const id = this.vertices;
    this.pos.push(v.x, v.y, v.z);
    this.col.push(v.r, v.g, v.b);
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
    let x = 0, y = 0, z = 0, r = 0, g = 0, b = 0;
    const inv = 1 / ring.length;
    for (const v of ring) {
      x += v.x; y += v.y; z += v.z;
      r += v.r; g += v.g; b += v.b;
    }
    return { x: x * inv, y: y * inv, z: z * inv, r: r * inv, g: g * inv, b: b * inv, w: ring[0]!.w };
  }

  /** Adds a smooth outward-facing ellipsoid (used for eyes, teeth, pads, claws, collar tag, plush fur puffs). */
  ellipsoid(
    cx: number, cy: number, cz: number,
    rx: number, ry: number, rz: number,
    segU: number, segV: number,
    w: WeightList,
    colorAt: (ux: number, uy: number, uz: number) => readonly [number, number, number],
    rotX = 0, rotY = 0, rotZ = 0,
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
        ring.push({ x: vx, y: vy, z: vz, r, g, b, w });
      }
      rings.push(ring);
    }

    const [tr, tg, tb] = colorAt(0, 1, 0);
    const [br, bg, bb] = colorAt(0, -1, 0);
    const [tx, ty, tz] = xform(0, ry, 0);
    const [bx, by, bz] = xform(0, -ry, 0);
    const topId = this.pushVert({ x: tx, y: ty, z: tz, r: tr, g: tg, b: tb, w });
    const botId = this.pushVert({ x: bx, y: by, z: bz, r: br, g: bg, b: bb, w });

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
   * Lofts a smooth, thick, outward-wound fur fringe along any 3D curve using proper Frenet/up frames so
   * winding is GUARANTEED outward on both left and right sides regardless of curve direction!
   */
  furFringe(
    pts: readonly { x: number; y: number; z: number; thick: number; drop: number; sweepX: number; sweepY: number; sweepZ: number; w: WeightList }[],
    region: 'ruff' | 'fringe',
    scallopFreq: number,
  ): void {
    const N = 12;
    const rings: LoftVert[][] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!;
      const prev = pts[Math.max(0, i - 1)]!;
      const next = pts[Math.min(pts.length - 1, i + 1)]!;
      // Tangent along curve (+T).
      let tx = next.x - prev.x, ty = next.y - prev.y, tz = next.z - prev.z;
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl; ty /= tl; tz /= tl;
      // Hang direction (+D, roughly sweep vector orthogonalized against T).
      let dx = p.sweepX, dy = p.sweepY, dz = p.sweepZ;
      const dotTD = tx * dx + ty * dy + tz * dz;
      dx -= tx * dotTD; dy -= ty * dotTD; dz -= tz * dotTD;
      const dl = Math.hypot(dx, dy, dz) || 1;
      dx /= dl; dy /= dl; dz /= dl;
      // Side thickness vector (+S = D x T so S x D = T -> CCW ring (S*cos + D*sin) advancing along +T ALWAYS faces OUTWARD!).
      const sx = dy * tz - dz * ty, sy = dz * tx - dx * tz, sz = dx * ty - dy * tx;

      const t = i / Math.max(1, pts.length - 1);
      const endFade = Math.sin(t * Math.PI);
      const wave = 1 + 0.14 * Math.sin(t * Math.PI * scallopFreq);
      const drop = p.drop * endFade * wave;
      const thick = p.thick * (0.28 + 0.72 * endFade);

      const ring: LoftVert[] = [];
      for (let j = 0; j < N; j++) {
        const a = (j / N) * TAU;
        const ca = Math.cos(a), sa = Math.sin(a);
        // Rounded plumper root inside the coat (sa <= 0), softly tapering silky fringe out along +D (sa > 0)!
        const narrow = sa > 0 ? 1 - 0.50 * Math.pow(sa, 1.35) : 1;
        const ruffle = sa > 0.15 ? 0.16 * thick * Math.sin(t * Math.PI * scallopFreq * 1.4 + ca * 2.0) * sa : 0;
        const alongD = sa > 0 ? sa * drop : sa * thick * 0.55;
        const alongS = ca * thick * narrow + ruffle;
        const vx = p.x + sx * alongS + dx * alongD;
        const vy = p.y + sy * alongS + dy * alongD;
        const vz = p.z + sz * alongS + dz * alongD;
        const [r, g, b] = coatColor(vx, vy, vz, region);
        const edgeGlow = 0.92 + 0.12 * Math.max(0, sa);
        ring.push({ x: vx, y: vy, z: vz, r: clamp(r * edgeGlow, 0, 1), g: clamp(g * edgeGlow, 0, 1), b: clamp(b * edgeGlow, 0, 1), w: p.w });
      }
      rings.push(ring);
    }
    this.loft(rings, true, true, false);
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.setAttribute('skinIndex', new Uint16BufferAttribute(this.sIdx, 4));
    g.setAttribute('skinWeight', new Float32BufferAttribute(this.sWgt, 4));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

/** Smooth anatomical spine-to-head weights for any point along the torso, neck and head. */
function spineWeights(x: number, y: number, z: number): WeightList {
  if (z <= -24.0) {
    const t = smoothstep(-26.8, -24.0, z);
    return [[BONE.tailDock, 1 - t * 0.25], [BONE.pelvis, t * 0.25]];
  }
  if (z <= -16.5) {
    const t = smoothstep(-24.0, -16.5, z);
    return [[BONE.tailDock, 0.75 * (1 - t)], [BONE.pelvis, 0.25 + 0.75 * t]];
  }
  if (z <= -4.5) {
    const t = smoothstep(-16.5, -4.5, z);
    const ground = smoothstep(2.6, 0.2, y) * 0.65;
    const s = 1 - ground;
    return [[BONE.pelvis, (1 - t) * s], [BONE.spineMid, t * s], [BONE.root, ground]];
  }
  if (z <= 6.2) {
    const t = smoothstep(-4.5, 6.2, z);
    const ground = smoothstep(3.2, 0.2, y) * 0.78;
    const s = 1 - ground;
    return [[BONE.spineMid, (1 - t) * s], [BONE.chest, t * s], [BONE.root, ground]];
  }
  if (z <= 11.4) {
    const t = smoothstep(6.2, 11.4, z);
    const ground = smoothstep(3.8, 0.4, y) * 0.68 * (1 - t * 0.55);
    const s = 1 - ground;
    return [[BONE.chest, (1 - t) * s], [BONE.neckLower, t * s], [BONE.root, ground]];
  }
  if (z <= 14.8) {
    const t = smoothstep(11.4, 14.8, z);
    const low = smoothstep(6.2, 2.0, y) * 0.65;
    if (low > 0.02) {
      const s = 1 - low;
      return [[BONE.neckLower, (1 - t) * s], [BONE.neckUpper, t * s], [BONE.chest, low * 0.55], [BONE.root, low * 0.45]];
    }
    return [[BONE.neckLower, 1 - t], [BONE.neckUpper, t]];
  }
  if (z <= 17.6) {
    const t = smoothstep(14.8, 17.6, z);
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

// ---- 1. Continuous Torso -> Neck -> Skull -> Muzzle loft ----

interface BodySection {
  z: number;
  cy: number;
  rx: number;
  ryTop: number;
  ryBot: number;
  region: Parameters<typeof coatColor>[3];
  shape?: 'rump' | 'waist' | 'ribs' | 'chest' | 'neck' | 'skull' | 'brow' | 'stop' | 'muzzle' | 'noseTip';
}

const BODY_SECTIONS: readonly BodySection[] = [
  // Rounded muscular rump & tail dock (smoothly encloses tail root at (0, 3.4, -26.0))
  { z: -27.7, cy: 3.6, rx: 2.3, ryTop: 2.1, ryBot: 1.7, region: 'body', shape: 'rump' },
  { z: -26.2, cy: 4.8, rx: 4.8, ryTop: 4.5, ryBot: 3.2, region: 'body', shape: 'rump' },
  { z: -23.8, cy: 6.9, rx: 7.7, ryTop: 6.4, ryBot: 5.5, region: 'body', shape: 'rump' },
  { z: -20.5, cy: 8.0, rx: 9.2, ryTop: 7.0, ryBot: 7.2, region: 'body', shape: 'rump' },
  { z: -17.0, cy: 8.0, rx: 9.4, ryTop: 6.9, ryBot: 7.5, region: 'body', shape: 'rump' },
  // Natural canine loin/waist (gentle topline dip & subtle abdominal taper)
  { z: -13.0, cy: 7.6, rx: 8.5, ryTop: 6.0, ryBot: 7.1, region: 'body', shape: 'waist' },
  { z: -9.0,  cy: 7.7, rx: 8.4, ryTop: 5.9, ryBot: 7.2, region: 'body', shape: 'waist' },
  { z: -5.0,  cy: 8.3, rx: 9.1, ryTop: 6.5, ryBot: 7.8, region: 'body', shape: 'ribs' },
  // Deep broad golden retriever ribcage rising proudly to furry withers
  { z: -1.0,  cy: 9.0, rx: 9.8, ryTop: 7.1, ryBot: 8.3, region: 'body', shape: 'ribs' },
  { z: 3.2,   cy: 9.7, rx: 10.0, ryTop: 7.4, ryBot: 8.4, region: 'body', shape: 'ribs' },
  { z: 6.8,   cy: 10.2, rx: 9.5, ryTop: 6.9, ryBot: 7.6, region: 'chest', shape: 'chest' },
  // Proud fluffy forechest / brisket sloping cleanly up above Paw Alley
  { z: 9.6,   cy: 10.6, rx: 8.4, ryTop: 6.3, ryBot: 6.3, region: 'chest', shape: 'chest' },
  { z: 11.7,  cy: 11.8, rx: 7.0, ryTop: 5.9, ryBot: 5.3, region: 'chest', shape: 'chest' },
  // Muscular arched golden retriever neck rising into broad cranium
  { z: 13.1,  cy: 13.6, rx: 6.0, ryTop: 5.7, ryBot: 4.9, region: 'neck', shape: 'neck' },
  { z: 14.4,  cy: 15.5, rx: 5.8, ryTop: 5.6, ryBot: 4.7, region: 'neck', shape: 'neck' },
  // Broad cranium, occiput & plush golden retriever cheeks
  { z: 15.6,  cy: 17.0, rx: 6.3, ryTop: 5.7, ryBot: 5.0, region: 'head', shape: 'skull' },
  { z: 16.9,  cy: 17.5, rx: 6.8, ryTop: 5.6, ryBot: 5.2, region: 'head', shape: 'skull' },
  { z: 18.2,  cy: 17.2, rx: 6.5, ryTop: 5.4, ryBot: 4.9, region: 'head', shape: 'skull' },
  { z: 19.2,  cy: 16.9, rx: 5.9, ryTop: 5.1, ryBot: 4.5, region: 'head', shape: 'brow' },
  // Forehead, sculpted expressive brow arches & recessed eye orbits
  { z: 20.1,  cy: 16.4, rx: 5.2, ryTop: 4.6, ryBot: 3.9, region: 'head', shape: 'brow' },
  { z: 20.8,  cy: 15.9, rx: 4.65, ryTop: 3.8, ryBot: 3.4, region: 'head', shape: 'brow' },
  // Distinct golden retriever stop
  { z: 21.5,  cy: 15.1, rx: 4.25, ryTop: 2.65, ryBot: 2.75, region: 'muzzle', shape: 'stop' },
  // Broad, soft golden retriever muzzle with plump whisker pads & hanging upper flews
  { z: 22.9,  cy: 14.8, rx: 4.05, ryTop: 2.45, ryBot: 2.65, region: 'muzzle', shape: 'muzzle' },
  { z: 24.5,  cy: 14.7, rx: 3.72, ryTop: 2.25, ryBot: 2.45, region: 'muzzle', shape: 'muzzle' },
  { z: 25.9,  cy: 14.8, rx: 3.22, ryTop: 1.95, ryBot: 2.05, region: 'muzzle', shape: 'muzzle' },
  { z: 26.9,  cy: 15.2, rx: 2.42, ryTop: 1.5, ryBot: 1.35, region: 'muzzle', shape: 'noseTip' },
  { z: 27.5,  cy: 15.7, rx: 1.38, ryTop: 0.9, ryBot: 0.72, region: 'muzzle', shape: 'noseTip' },
];

function buildBodyNeckHead(coat: SkinBuilder): void {
  const N = 34;
  const rings: LoftVert[][] = [];
  for (const sec of BODY_SECTIONS) {
    const ring: LoftVert[] = [];
    for (let j = 0; j < N; j++) {
      const a = (j / N) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      let x = ca * sec.rx;
      let y = sec.cy + (sa >= 0 ? sa * sec.ryTop : sa * sec.ryBot);
      const z = sec.z;

      if (sec.shape === 'rump' || sec.shape === 'waist' || sec.shape === 'ribs') {
        const upperSide = Math.max(0, sa) * (1 - Math.abs(sa));
        x *= 1 + 0.09 * upperSide;
        if (sec.shape === 'ribs' && sa > 0.68) {
          y += 0.42 * (sa - 0.68);
        }
        // Soft natural golden-retriever wavy coat drape along the lower flanks (no protruding fin!).
        if (sa < -0.05 && sa > -0.78) {
          const drape = Math.sin(((-sa - 0.05) / 0.73) * Math.PI);
          const furWave = (0.36 * Math.sin(z * 1.15 + sa * 4.5) + 0.20 * Math.cos(z * 2.3)) * drape;
          x += Math.sign(ca) * (0.28 * drape + furWave);
          y -= 0.18 * drape * (0.5 + 0.5 * Math.sin(z * 1.4));
        }
        if (y < 0.24) y = 0.24 + (y - 0.24) * 0.08;
      } else if (sec.shape === 'chest') {
        // Soft billowing curly cream chest contour sculpted right into the brisket!
        if (sa < -0.10) {
          const keel = Math.pow(-sa, 1.2);
          const curl = 0.35 * Math.sin(ca * 8.5 + z * 1.4) * keel * smoothstep(6.5, 11.5, z);
          x *= 1 - 0.06 * keel;
          y -= (0.45 * keel + curl) * smoothstep(12.2, 6.8, z);
        }
        if (y < 0.35) y = 0.35;
      } else if (sec.shape === 'skull') {
        if (sa > 0.45) {
          const mid = Math.exp(-((ca / 0.28) ** 2));
          y -= 0.26 * mid * (sa - 0.45);
        }
        if (sa < 0.15 && sa > -0.58) {
          x *= 1.13; // Plush feathered golden retriever cheeks
        }
      } else if (sec.shape === 'brow') {
        const browPeak = Math.exp(-(((Math.abs(ca) - 0.45) / 0.20) ** 2)) * smoothstep(0.40, 0.86, sa);
        y += 0.82 * browPeak;
        const furrow = Math.exp(-((ca / 0.20) ** 2)) * smoothstep(0.45, 0.90, sa);
        y -= 0.45 * furrow;
        const orbit = Math.exp(-(((Math.abs(ca) - 0.65) / 0.22) ** 2)) * Math.exp(-(((sa - 0.30) / 0.24) ** 2));
        x *= 1 - 0.15 * orbit;
        if (sa < -0.52) {
          y += 0.52 * Math.pow((-sa - 0.52) / 0.48, 1.3);
        }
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
          y += 0.78 * centerArch * (sec.shape === 'noseTip' ? 0.35 : 1);
          y -= 0.56 * flew * (sec.shape === 'noseTip' ? 0.25 : 1);
          x *= 1 + 0.10 * flew;
        }
      }

      const [r, g, b] = coatColor(x, y, z, sec.region, a);
      ring.push({ x, y, z, r, g, b, w: spineWeights(x, y, z) });
    }
    rings.push(ring);
  }
  coat.loft(rings, true, true, false);
}

// ---- 2. Hinged Lower Jaw & Soft Cream Chin ----

function buildLowerJaw(coat: SkinBuilder): void {
  const N = 22;
  const sections: readonly { z: number; cy: number; rx: number; ryTop: number; ryBot: number; jawW: number }[] = [
    { z: 15.6, cy: 12.2, rx: 4.8, ryTop: 1.65, ryBot: 2.0, jawW: 0.15 },
    { z: 17.5, cy: 11.8, rx: 4.3, ryTop: 1.4, ryBot: 1.85, jawW: 0.52 },
    { z: 19.4, cy: 11.35, rx: 3.7, ryTop: 1.05, ryBot: 1.6, jawW: 0.88 },
    { z: 21.4, cy: 11.0, rx: 3.15, ryTop: 0.88, ryBot: 1.45, jawW: 1.0 },
    { z: 23.4, cy: 10.85, rx: 2.65, ryTop: 0.80, ryBot: 1.28, jawW: 1.0 },
    { z: 24.9, cy: 10.95, rx: 2.0, ryTop: 0.65, ryBot: 1.05, jawW: 1.0 },
    { z: 25.8, cy: 11.15, rx: 1.18, ryTop: 0.45, ryBot: 0.72, jawW: 1.0 },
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
      if (sa > 0.25 && s.z > 18.6) {
        const trough = Math.exp(-((ca / 0.56) ** 2)) * (sa - 0.25);
        y -= 0.78 * trough;
      }
      let r: number, g: number, b: number;
      if (sa > 0.22 && Math.abs(ca) < 0.66 && s.z > 18.4) {
        const mix = smoothstep(0.22, 0.58, sa) * smoothstep(0.70, 0.40, Math.abs(ca));
        const depth = smoothstep(23.5, 19.0, s.z);
        const [cr, cg, cb] = coatColor(x, y, s.z, 'jaw');
        const ir = lerp(C_GUM.r, C_THROAT.r, depth * 0.68);
        const ig = lerp(C_GUM.g, C_THROAT.g, depth * 0.68);
        const ib = lerp(C_GUM.b, C_THROAT.b, depth * 0.68);
        r = lerp(cr, ir, mix);
        g = lerp(cg, ig, mix);
        b = lerp(cb, ib, mix);
      } else {
        [r, g, b] = coatColor(x, y, s.z, 'jaw');
      }
      ring.push({ x, y, z: s.z, r, g, b, w });
    }
    rings.push(ring);
  }
  coat.loft(rings, true, true, false);
}

// ---- 3. Long Soft Velvety Wavy Folded Golden Retriever Ears ----

function buildEars(coat: SkinBuilder): void {
  const N = 20;
  for (const side of [1, -1] as const) {
    const upper = side > 0 ? BONE.earUpperL : BONE.earUpperR;
    const lower = side > 0 ? BONE.earLowerL : BONE.earLowerR;
    // Extra transition rings across the fold create a silky, soft, natural golden retriever ear drape!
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
        const backFeather = sa < -0.15 ? 0.58 * Math.pow(-sa, 1.3) * smoothstep(2, 6, si) * (1 + 0.22 * Math.sin(si * 2.1)) : 0;
        const lx = ca * s.thickX + (ca * side > 0 ? 0.22 * s.thickX : 0) + side * crimp;
        const lz = sa * s.wideZ - backFeather;
        const x = s.cx + lx;
        const y = s.cy + lx * side * s.tilt;
        const z = s.cz + lz;
        const [r, g, b] = coatColor(x, y, z, 'ear');
        const edgeGlow = backFeather > 0.1 ? 1.09 : 1.0;
        ring.push({ x, y, z, r: clamp(r * edgeGlow, 0, 1), g: clamp(g * edgeGlow, 0, 1), b: clamp(b * edgeGlow, 0, 1), w });
      }
      rings.push(ring);
    }
    coat.loft(rings, true, true, false);
  }
}

// ---- 4. Seamless Front Legs, Smooth Muscular Shoulders, Wrists, Paws, 4 Toes + Claws & Pads ----

function buildFrontLegs(coat: SkinBuilder, gloss: SkinBuilder): void {
  const N = 18;
  for (const side of [1, -1] as const) {
    const sh = side > 0 ? BONE.shoulderL : BONE.shoulderR;
    const el = side > 0 ? BONE.elbowL : BONE.elbowR;
    const pw = side > 0 ? BONE.pawL : BONE.pawR;

    const secs: readonly { cx: number; cy: number; cz: number; rx: number; ry: number; tilt: number; w: WeightList; reg: 'body' | 'leg' | 'paw' }[] = [
      // Broad smooth shoulder blade flare nestled deeply inside ribcage wall for completely organic shoulder contour.
      { cx: side * 5.0,  cy: 11.4, cz: 5.8,  rx: 3.9, ry: 3.3, tilt: 1.12, w: [[BONE.chest, 0.96], [sh, 0.04]], reg: 'body' },
      { cx: side * 7.2,  cy: 9.8,  cz: 7.7,  rx: 3.7, ry: 3.4, tilt: 0.92, w: [[BONE.chest, 0.62], [sh, 0.38]], reg: 'body' },
      { cx: side * 9.3,  cy: 7.3,  cz: 9.4,  rx: 3.3, ry: 3.2, tilt: 0.62, w: [[BONE.chest, 0.18], [sh, 0.62], [el, 0.20]], reg: 'leg' },
      { cx: side * 10.6, cy: 4.9,  cz: 11.5, rx: 3.1, ry: 3.05, tilt: 0.26, w: [[sh, 0.22], [el, 0.78]], reg: 'leg' },
      { cx: side * 11.4, cy: 3.55, cz: 14.6, rx: 2.88, ry: 2.72, tilt: 0.07, w: [[el, 0.92], [pw, 0.08]], reg: 'leg' },
      { cx: side * 12.0, cy: 2.95, cz: 18.0, rx: 2.7, ry: 2.48, tilt: 0.02, w: [[el, 0.78], [pw, 0.22]], reg: 'leg' },
      { cx: side * 12.5, cy: 2.55, cz: 21.6, rx: 2.5, ry: 2.18, tilt: 0.0, w: [[el, 0.48], [pw, 0.52]], reg: 'leg' },
      { cx: side * 13.0, cy: 2.2,  cz: 24.8, rx: 2.35, ry: 1.88, tilt: 0.0, w: [[el, 0.16], [pw, 0.84]], reg: 'leg' },
      { cx: side * 13.4, cy: 2.05, cz: 27.2, rx: 3.0, ry: 1.95, tilt: 0.0, w: [[pw, 1]], reg: 'paw' },
      { cx: side * 13.5, cy: 1.85, cz: 29.5, rx: 3.55, ry: 1.8, tilt: 0.0, w: [[pw, 1]], reg: 'paw' },
      { cx: side * 13.5, cy: 1.4,  cz: 31.1, rx: 3.1, ry: 1.32, tilt: 0.0, w: [[pw, 1]], reg: 'paw' },
    ];

    const rings: LoftVert[][] = [];
    for (let si = 0; si < secs.length; si++) {
      const s = secs[si]!;
      const ct = Math.cos(s.tilt), st = Math.sin(s.tilt);
      const ring: LoftVert[] = [];
      for (let j = 0; j < N; j++) {
        const a = (j / N) * TAU;
        const ca = Math.cos(a), sa = Math.sin(a);
        const ly = sa * s.ry;
        const x = s.cx + ca * s.rx;
        let y = s.cy + ly * ct;
        const z = s.cz + ly * st;
        if (si >= 3 && y < 0.14) y = 0.14 + (y - 0.14) * 0.06;
        const [r, g, b] = coatColor(x, y, z, s.reg, a);
        ring.push({ x, y, z, r, g, b, w: s.w });
      }
      rings.push(ring);
    }
    coat.loft(rings, true, true, false);

    // 4 plump arched golden retriever toes per front paw + neat curved dark claws + tucked paw pads.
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
      for (let ti = 0; ti <= 4; ti++) {
        const t = ti / 4;
        const cx = lerp(bx, tx, t);
        const cz = lerp(bz, tz, t);
        const cy = 0.96 + 0.42 * Math.sin(t * Math.PI) - 0.24 * t;
        const radX = toe.r * (1.0 - 0.28 * t);
        const radY = toe.r * (1.02 - 0.34 * t);
        const ring: LoftVert[] = [];
        for (let j = 0; j < 10; j++) {
          const a = (j / 10) * TAU;
          const x = cx + Math.cos(a) * radX;
          let y = cy + Math.sin(a) * radY;
          if (y < 0.08) y = 0.08;
          const [r, g, b] = coatColor(x, y, cz, 'paw');
          ring.push({ x, y, z: cz, r, g, b, w: pawW });
        }
        tRings.push(ring);
      }
      coat.loft(tRings, true, true, false);

      const clawX = tx + side * Math.sin(toe.yaw) * 0.26;
      const clawZ = tz + Math.cos(toe.yaw) * 0.26;
      gloss.ellipsoid(
        clawX, 0.35, clawZ,
        0.18, 0.20, 0.44,
        7, 5, pawW,
        (_ux, uy) => [C_DARK.r * (0.9 + 0.2 * uy), C_DARK.g * (0.9 + 0.2 * uy), C_DARK.b * (0.9 + 0.2 * uy)],
        0.44, side * toe.yaw, 0,
      );

      gloss.ellipsoid(
        lerp(bx, tx, 0.65), 0.14, lerp(bz, tz, 0.65),
        toe.r * 0.48, 0.10, toe.r * 0.60,
        6, 4, pawW,
        () => [C_DARK.r, C_DARK.g, C_DARK.b],
      );
    }
    gloss.ellipsoid(
      side * 13.5, 0.15, 29.0,
      1.6, 0.12, 1.4,
      8, 4, pawW,
      () => [C_DARK.r, C_DARK.g, C_DARK.b],
    );
  }
}

// ---- 5. Smooth Muscular Tucked Hind Legs / Haunches & Hind Paws ----

function buildHindLegs(coat: SkinBuilder, gloss: SkinBuilder): void {
  const N = 16;
  for (const side of [1, -1] as const) {
    const haunch = side > 0 ? BONE.haunchL : BONE.haunchR;
    const secs: readonly { cx: number; cy: number; cz: number; rx: number; ry: number; tilt: number; w: WeightList; reg: 'haunch' | 'paw' }[] = [
      { cx: side * 5.8,  cy: 7.8, cz: -19.0, rx: 3.7, ry: 3.5, tilt: 0.96, w: [[BONE.pelvis, 0.92], [haunch, 0.08]], reg: 'haunch' },
      { cx: side * 8.9,  cy: 6.5, cz: -16.4, rx: 4.2, ry: 3.9, tilt: 0.72, w: [[BONE.pelvis, 0.25], [haunch, 0.75]], reg: 'haunch' },
      { cx: side * 10.9, cy: 4.5, cz: -13.8, rx: 3.6, ry: 3.2, tilt: 0.38, w: [[haunch, 0.80], [BONE.root, 0.20]], reg: 'haunch' },
      { cx: side * 11.4, cy: 2.6, cz: -11.2, rx: 3.0, ry: 2.3, tilt: 0.12, w: [[haunch, 0.42], [BONE.root, 0.58]], reg: 'haunch' },
      { cx: side * 11.3, cy: 1.65, cz: -8.5, rx: 2.65, ry: 1.55, tilt: 0.0, w: [[haunch, 0.14], [BONE.root, 0.86]], reg: 'paw' },
      { cx: side * 11.1, cy: 1.15, cz: -6.5, rx: 2.05, ry: 1.0, tilt: 0.0, w: [[BONE.root, 1]], reg: 'paw' },
    ];
    const rings: LoftVert[][] = [];
    for (let si = 0; si < secs.length; si++) {
      const s = secs[si]!;
      const ct = Math.cos(s.tilt), st = Math.sin(s.tilt);
      const ring: LoftVert[] = [];
      for (let j = 0; j < N; j++) {
        const a = (j / N) * TAU;
        const ca = Math.cos(a), sa = Math.sin(a);
        const ly = sa * s.ry;
        const x = s.cx + ca * s.rx;
        let y = s.cy + ly * ct;
        const z = s.cz + ly * st;
        if (y < 0.14) y = 0.14 + (y - 0.14) * 0.05;
        const [r, g, b] = coatColor(x, y, z, s.reg, a);
        ring.push({ x, y, z, r, g, b, w: s.w });
      }
      rings.push(ring);
    }
    coat.loft(rings, true, true, false);

    for (const dx of [-1.2, 0, 1.2]) {
      const tx = side * 11.1 + dx;
      const tz = -5.7 - Math.abs(dx) * 0.25;
      coat.ellipsoid(
        tx, 0.72, tz, 0.72, 0.62, 1.1, 7, 5, [[BONE.root, 1]],
        (ux, uy, uz) => coatColor(tx + ux, 0.72 + uy * 0.5, tz + uz, 'paw'),
      );
      gloss.ellipsoid(
        tx, 0.30, tz + 0.92, 0.16, 0.18, 0.38, 6, 4, [[BONE.root, 1]],
        () => [C_DARK.r, C_DARK.g, C_DARK.b], 0.38, 0, 0,
      );
    }
  }
}

// ---- 6. Plush Curly Cream Chest Bib & Silky Leg/Haunch Feathering ----

function buildFurFeathering(coat: SkinBuilder): void {
  // 1. Plush, sculpted curly cream chest mane/bib tapering smoothly up under the collar with rich doodle curls!
  const bibRings: LoftVert[][] = [];
  const bN = 24;
  const bibSecs: readonly { y: number; z: number; rx: number; rz: number; curlAmp: number }[] = [
    { y: 13.0, z: 13.3, rx: 2.4, rz: 0.9, curlAmp: 0.12 },
    { y: 11.8, z: 14.0, rx: 4.1, rz: 1.7, curlAmp: 0.36 },
    { y: 10.3, z: 14.4, rx: 5.1, rz: 2.25, curlAmp: 0.58 },
    { y: 8.6,  z: 14.2, rx: 5.6, rz: 2.4, curlAmp: 0.68 },
    { y: 6.9,  z: 13.5, rx: 5.0, rz: 2.1, curlAmp: 0.56 },
    { y: 5.6,  z: 12.4, rx: 3.6, rz: 1.45, curlAmp: 0.34 },
    { y: 4.7,  z: 11.4, rx: 1.6, rz: 0.75, curlAmp: 0.14 },
  ];
  for (let si = 0; si < bibSecs.length; si++) {
    const s = bibSecs[si]!;
    const ring: LoftVert[] = [];
    for (let j = 0; j < bN; j++) {
      const a = (j / bN) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const front = Math.max(0, sa);
      // Multi-lobe curly doodle waves across the plush cream chest!
      const curl = s.curlAmp * (0.52 * Math.sin(ca * 11.5 + si * 1.55) + 0.48 * Math.cos(ca * 6.5 - si * 1.25)) * front;
      const x = ca * (s.rx + curl * 0.65);
      const z = s.z + (sa >= 0 ? sa * (s.rz + curl) : sa * s.rz * 0.45) - Math.abs(ca) * 1.25;
      const y = s.y + 0.34 * Math.sin(ca * 10.0 + si * 1.2) * front;
      const [r, g, b] = coatColor(x, y, z, 'ruff');
      const valley = 0.90 + 0.13 * (curl / Math.max(0.15, s.curlAmp));
      ring.push({ x, y, z, r: clamp(r * valley, 0, 1), g: clamp(g * valley, 0, 1), b: clamp(b * valley, 0, 1), w: spineWeights(x, y - 0.6, z) });
    }
    bibRings.push(ring);
  }
  coat.loft(bibRings, true, true, false);

  // 2. Silky flowing elbow/forearm feathering & haunch breech feathering (guaranteed outward normals on both sides!).
  for (const side of [1, -1] as const) {
    const sh = side > 0 ? BONE.shoulderL : BONE.shoulderR;
    const el = side > 0 ? BONE.elbowL : BONE.elbowR;
    const pw = side > 0 ? BONE.pawL : BONE.pawR;

    // Elbow & outer-back forearm silky golden-cream feather fringe sweeping cleanly behind the front leg.
    const legPts: Parameters<SkinBuilder['furFringe']>[0][number][] = [];
    const segs = 14;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const z = lerp(9.0, 24.4, t);
      const x = side * lerp(11.1, 14.1, t);
      const y = lerp(6.1, 1.9, Math.pow(t, 0.72));
      const w: WeightList = t < 0.25
        ? [[sh, 0.5 * (1 - t / 0.25)], [el, 0.5 + 0.5 * (t / 0.25)]]
        : [[el, 1 - (t - 0.25) * 1.05], [pw, Math.min(1, (t - 0.25) * 1.05)]];
      legPts.push({
        x, y, z,
        thick: lerp(1.25, 0.78, t),
        drop: lerp(2.55, 1.25, t),
        sweepX: side * 0.75,
        sweepY: -0.40,
        sweepZ: -1.15,
        w,
      });
    }
    coat.furFringe(legPts, 'fringe', 7);

    // Lush golden retriever breech feathering flowing smoothly from the back of each thigh into the rump!
    const haunch = side > 0 ? BONE.haunchL : BONE.haunchR;
    const breechPts: Parameters<SkinBuilder['furFringe']>[0][number][] = [];
    const bSegs = 12;
    for (let i = 0; i <= bSegs; i++) {
      const t = i / bSegs;
      const y = lerp(8.4, 2.2, t);
      const z = lerp(-18.0, -21.0, t);
      const x = side * lerp(9.2, 7.6, t);
      breechPts.push({
        x, y, z,
        thick: 1.45,
        drop: 2.35,
        sweepX: side * 0.28,
        sweepY: -0.42,
        sweepZ: -1.25,
        w: [[BONE.pelvis, 0.50], [haunch, 0.50]],
      });
    }
    coat.furFringe(breechPts, 'fringe', 5);
  }
}

// ---- 7. Soulful Glossy Eyes, Blinking Eyelids, Wet Nose with Nostrils, Teeth/Gums & Snug Collar ----

function buildFaceAndAccessories(coat: SkinBuilder, gloss: SkinBuilder): void {
  // Eyes & alert blinkable eyelids!
  for (const side of [1, -1] as const) {
    const eyeBone = side > 0 ? BONE.eyeL : BONE.eyeR;
    const lidBone = side > 0 ? BONE.lidL : BONE.lidR;
    const ex = side * 3.18, ey = 17.85, ez = 20.48;
    const yaw = side * 0.28;

    gloss.ellipsoid(
      ex, ey, ez,
      1.16, 1.18, 1.08,
      24, 16, [[eyeBone, 1]],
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

    // Crisp almond dark eye liner hugging the socket.
    coat.ellipsoid(
      ex, ey - 0.04, ez - 0.18,
      1.32, 1.24, 1.12,
      16, 10, [[BONE.head, 1]],
      (_ux, _uy, uz) => (uz > 0.35 ? [C_DARK.r, C_DARK.g, C_DARK.b] : coatColor(ex, ey, ez, 'head')),
    );

    // Alert upper furry eyelid: cleanly open at rest, smoothly closes on blink!
    const lidRings: LoftVert[][] = [];
    const segU = 14;
    for (let iv = 0; iv <= 4; iv++) {
      const phi = lerp(0.06, Math.PI * 0.27, iv / 4);
      const sp = Math.sin(phi), cp = Math.cos(phi);
      const ring: LoftVert[] = [];
      for (let iu = 0; iu < segU; iu++) {
        const th = (iu / segU) * TAU;
        const ux = sp * Math.cos(th), uy = cp, uz = sp * Math.sin(th);
        const vx = ex + ux * 1.29, vy = ey + uy * 1.30, vz = ez + uz * 1.22;
        const lash = iv === 4 && uz > 0.15;
        const [r, g, b] = lash ? [C_DARK.r, C_DARK.g, C_DARK.b] : coatColor(vx, vy, vz, 'head');
        ring.push({ x: vx, y: vy, z: vz, r, g, b, w: [[lidBone, 1]] });
      }
      lidRings.push(ring);
    }
    coat.loft(lidRings, true, false, false);
  }

  // Sculpted wet canine nose with distinct recessed pitch-black comma nostrils & philtrum groove!
  const noseW: WeightList = [[BONE.head, 1]];
  const noseRings: LoftVert[][] = [];
  const nU = 24;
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

  // Inner mouth palate, matte shadowed back-of-mouth cavity (NO shiny marble!), pink gums & neat teeth!
  const headW: WeightList = [[BONE.head, 1]];
  const jawW: WeightList = [[BONE.jaw, 1]];

  // Upper palate tucked cleanly inside the muzzle roof.
  gloss.ellipsoid(
    0, 13.38, 22.6,
    2.20, 0.40, 3.0,
    10, 5, headW,
    (_ux, uy, uz) => {
      const back = smoothstep(0.2, -0.8, uz);
      const baseR = lerp(C_GUM.r, C_PALATE.r, smoothstep(0.4, -0.3, uy));
      const baseG = lerp(C_GUM.g, C_PALATE.g, smoothstep(0.4, -0.3, uy));
      const baseB = lerp(C_GUM.b, C_PALATE.b, smoothstep(0.4, -0.3, uy));
      return [lerp(baseR, C_THROAT.r, back * 0.55), lerp(baseG, C_THROAT.g, back * 0.55), lerp(baseB, C_THROAT.b, back * 0.55)];
    },
  );

  // Upper & lower dental arches (neat canine teeth tucked inside the lips).
  for (const upper of [true, false] as const) {
    const w = upper ? headW : jawW;
    const baseY = upper ? 13.08 : 11.40;
    const dirY = upper ? -1 : 1;
    const archZ = upper ? 24.80 : 24.42;
    const archW = upper ? 2.08 : 1.85;

    for (let i = -2.5; i <= 2.5; i += 1) {
      const t = i / 2.5;
      const tx = t * (archW * 0.52);
      const tz = archZ - t * t * 0.46;
      gloss.ellipsoid(
        tx, baseY + dirY * 0.20, tz,
        0.15, 0.24, 0.13,
        6, 4, w,
        () => [C_TOOTH.r, C_TOOTH.g, C_TOOTH.b],
      );
    }
    for (const side of [1, -1] as const) {
      const cx = side * (archW * 0.78);
      const cz = archZ - 0.72;
      gloss.ellipsoid(
        cx, baseY + dirY * 0.42, cz,
        0.21, 0.48, 0.21,
        7, 5, w,
        () => [C_TOOTH.r, C_TOOTH.g, C_TOOTH.b],
        upper ? 0.12 : -0.12, 0, side * (upper ? -0.08 : 0.08),
      );
      for (let p = 0; p < 3; p++) {
        const px = side * (archW * (0.90 + p * 0.07));
        const pz = cz - 1.02 - p * 0.96;
        gloss.ellipsoid(
          px, baseY + dirY * 0.20, pz,
          0.17, 0.26, 0.32,
          6, 4, w,
          () => [C_TOOTH.r, C_TOOTH.g, C_TOOTH.b],
        );
      }
      gloss.ellipsoid(
        side * (archW * 0.82), baseY - dirY * 0.05, cz - 1.35,
        0.32, 0.24, 2.15,
        7, 4, w,
        () => [C_GUM.r, C_GUM.g, C_GUM.b],
      );
    }
  }

  // Snug crimson leather collar nestled cleanly into the neck fur.
  const collarRings: LoftVert[][] = [];
  const cSegs = 24;
  const cTube = 8;
  const centerY = 13.5, centerZ = 13.2, rx = 5.75, ry = 4.72, tilt = 0.54;
  const tubeR = 0.48;
  const collarW: WeightList = [[BONE.neckLower, 0.78], [BONE.neckUpper, 0.22]];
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

  // Gleaming brass-gold medallion tag hanging cleanly from the front bottom of the collar.
  gloss.ellipsoid(
    0, 8.75, 15.75,
    0.96, 1.04, 0.22,
    12, 8, collarW,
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
  readonly gloss: BufferGeometry;
  readonly triangles: number;
}

/** Builds both smooth skinned geometries (coat + glossy facial/detail elements) sharing the same 27-bone skeleton. */
export function buildDogGeometries(): DogGeometries {
  const coat = new SkinBuilder();
  const gloss = new SkinBuilder();

  buildBodyNeckHead(coat);
  buildLowerJaw(coat);
  buildEars(coat);
  buildFrontLegs(coat, gloss);
  buildHindLegs(coat, gloss);
  buildFurFeathering(coat);
  buildFaceAndAccessories(coat, gloss);

  return {
    coat: coat.build(),
    gloss: gloss.build(),
    triangles: coat.triangles + gloss.triangles,
  };
}
