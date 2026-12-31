/** Missouri puppy meadow bed, swinging grooved tongue, feathery golden retriever tail plume, workers' hammers and schnauzer head. */
import { BufferGeometry, Color, Float32BufferAttribute, Matrix4, SphereGeometry } from 'three';
import type { Swing } from '../../contracts/map.ts';
import { Kit, rotation, type P3 } from '../kit.ts';
import { WORKER } from '../../maps/places/missouri-sizes.ts';
import type { Model } from '../places.ts';

// Matching natural pale golden retriever palette (~0xc99a5b back, ~0xe6c794 flanks, ~0xf3e3c3 cream).
const GOLD_ROOT = 0x8f693e;
const GOLD_BACK = 0xc99a5b;
const GOLD_FLANK = 0xe6c794;
const CREAM = 0xf3e3c3;
const NOSE = 0x1c1816;
const EYE = 0x18110c;
const GLINT = 0xfcfaf4;
const PINK = 0xe67688;
const PINK_GROOVE = 0xc04f64;
const PINK_TIP = 0xf398a8;

const GRASS_DARK = 0x4f782e;
const GRASS_MID = 0x628c38;
const GRASS_TIP = 0x82aa4c;
const DAISY = 0xf7f2e4;
const DAISY_CENTER = 0xe8b836;

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const hash1 = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
};

/** Adds an ellipsoid centered at `at` with radii `scale` and optional Euler `turn`. */
function puff(k: Kit, at: P3, scale: P3, turn: P3 = [0, 0, 0], w = 10, h = 6): void {
  const m = new Matrix4()
    .makeRotationFromQuaternion(rotation(turn))
    .multiply(new Matrix4().makeScale(...scale))
    .setPosition(...at);
  k.add(new SphereGeometry(1, w, h), m);
}

/** Static meadow bed beneath the giant puppy: pressed grass tufts and daisies framing grounded flanks, thighs and paws. */
const puppy: Model = {
  view: 950,
  build: puppyBed,
};

function puppyBed(k: Kit): void {
  const tuft = (x: number, z: number, h: number, w: number, yaw: number, hex: number) => {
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

  // Soft grass tufts nestled right along the grounded flanks, big thighs, hind feet and front paws (never inside Paw Alley).
  const rimSpots: readonly (readonly [number, number, number])[] = [
    [-12.6, -23, 0.9], [12.6, -23, 0.9], [-16.2, -17, 1.1], [16.2, -17, 1.1],
    [-15.8, -10, 1.0], [15.8, -10, 1.0], [-15.8, -3, 0.95], [15.8, -3, 0.95],
    [-13.0, 4, 0.95], [13.0, 4, 0.95], [-15.4, 12, 0.90], [15.4, 12, 0.90],
    [-16.0, 19, 0.82], [16.0, 19, 0.82], [-16.6, 26, 0.78], [16.6, 26, 0.78],
    [-16.8, 32, 0.72], [16.8, 32, 0.72], [-10.0, 31.5, 0.65], [10.0, 31.5, 0.65],
    [-7.5, -26.2, 0.9], [7.5, -26.2, 0.9],
  ];
  for (let i = 0; i < rimSpots.length; i++) {
    const [x, z, sc] = rimSpots[i]!;
    tuft(x, z, 0.88 * sc, 1.08 * sc, i * 1.13, i % 2 === 0 ? GRASS_DARK : GRASS_MID);
    tuft(x + Math.sign(x || 1) * 1.15, z + 0.7, 0.64 * sc, 0.90 * sc, i * 2.17, GRASS_MID);
    tuft(x - Math.sign(x || 1) * 0.45, z - 0.8, 0.56 * sc, 0.84 * sc, i * 3.05, GRASS_DARK);
  }

  // Scattered meadow daisies beside the paws and haunches.
  const flowers: readonly (readonly [number, number])[] = [
    [-17.2, 28.5], [17.4, 29.0], [-15.6, 33.6], [15.8, 33.2],
    [-16.8, -14.2], [17.0, -13.6], [-13.4, -24.4], [13.6, -24.0],
  ];
  for (const [fx, fz] of flowers) {
    puff(k.color(DAISY), [fx, 0.28, fz], [0.42, 0.16, 0.42], [0, 0, 0], 6, 4);
    puff(k.color(DAISY_CENTER), [fx, 0.36, fz], [0.18, 0.12, 0.18], [0, 0, 0], 5, 3);
  }
}

/** Appends one softly curved, plump 4-sided 3D feather lock with darker root and lighter tip into raw buffers. */
function pushTailLock(
  at: number[], col: number[], idx: number[],
  x: number, y: number, z: number,
  dx: number, dy: number, dz: number,
  nx: number, ny: number, nz: number,
  len: number, width: number, thick: number,
  lift: number, curl: number, phase: number,
  rootC: Color, tipC: Color,
  segs = 3,
): void {
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl; ny /= nl; nz /= nl;
  const dn = dx * nx + dy * ny + dz * nz;
  dx -= nx * dn; dy -= ny * dn; dz -= nz * dn;
  const dl = Math.hypot(dx, dy, dz) || 1;
  dx /= dl; dy /= dl; dz /= dl;
  // S = N x D -> S x N = D, guaranteeing outward winding along +D.
  const sx = ny * dz - nz * dy, sy = nz * dx - nx * dz, sz = nx * dy - ny * dx;

  const base = at.length / 3;
  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const wSc = i === 0 ? 0.72 : Math.sin((0.18 + t * 0.80) * Math.PI);
    const tSc = i === 0 ? 0.62 : Math.pow(1 - t * 0.70, 0.85);
    const hw = width * 0.5 * wSc;
    const ht = thick * 0.5 * tSc;
    const arch = Math.sin(t * Math.PI * 0.88) * lift - (i === 0 ? thick * 0.35 : 0);
    const sw = curl * Math.sin(t * Math.PI * 1.45 + phase) * Math.min(1, t * 2.0);
    const cx = x + dx * (t * len) + nx * arch + sx * sw;
    const cy = y + dy * (t * len) + ny * arch + sy * sw;
    const cz = z + dz * (t * len) + nz * arch + sz * sw;

    const cMix = t * t * (3 - 2 * t);
    const shade = lerp(0.74, 1.08, cMix);
    const rr = clamp(lerp(rootC.r, tipC.r, cMix) * shade, 0, 1);
    const rg = clamp(lerp(rootC.g, tipC.g, cMix) * shade, 0, 1);
    const rb = clamp(lerp(rootC.b, tipC.b, cMix) * shade, 0, 1);

    at.push(
      cx + sx * hw, cy + sy * hw, cz + sz * hw,
      cx + nx * ht * 1.2, cy + ny * ht * 1.2, cz + nz * ht * 1.2,
      cx - sx * hw, cy - sy * hw, cz - sz * hw,
      cx - nx * ht * 0.6, cy - ny * ht * 0.6, cz - nz * ht * 0.6,
    );
    col.push(
      rr * 0.96, rg * 0.96, rb * 0.96,
      clamp(rr * 1.07, 0, 1), clamp(rg * 1.07, 0, 1), clamp(rb * 1.07, 0, 1),
      rr * 0.96, rg * 0.96, rb * 0.96,
      rr * 0.82, rg * 0.82, rb * 0.82,
    );
  }
  for (let i = 0; i < segs - 1; i++) {
    const r0 = base + i * 4, r1 = base + (i + 1) * 4;
    for (let j = 0; j < 4; j++) {
      const jn = (j + 1) % 4;
      idx.push(r0 + j, r0 + jn, r1 + j, r0 + jn, r1 + jn, r1 + j);
    }
  }
  const tipId = at.length / 3;
  const tipArch = Math.sin(0.95 * Math.PI * 0.88) * lift * 0.4;
  const tipSw = curl * Math.sin(Math.PI * 1.45 + phase);
  at.push(
    x + dx * len + nx * tipArch + sx * tipSw,
    y + dy * len + ny * tipArch + sy * tipSw,
    z + dz * len + nz * tipArch + sz * tipSw,
  );
  col.push(clamp(tipC.r * 1.12, 0, 1), clamp(tipC.g * 1.12, 0, 1), clamp(tipC.b * 1.12, 0, 1));
  const last = base + (segs - 1) * 4;
  for (let j = 0; j < 4; j++) idx.push(last + j, last + ((j + 1) % 4), tipId);
}

/** Swinging parts: broad wet grooved tongue, thick feathery golden retriever tail plume, and two workers' hammers. */
export const SWINGING: Partial<Record<Swing['kind'], (k: Kit, reach: number, thick: number, n: number) => void>> = {
  tongue(k, reach, thick) {
    const along = 26, around = 16;
    const at: number[] = [], col: number[] = [], index: number[] = [];
    const baseC = new Color(PINK), grooveC = new Color(PINK_GROOVE), tipC = new Color(PINK_TIP), tmp = new Color();

    for (let i = 0; i <= along; i++) {
      const t = i / along;
      const toTip = (1 - t) * reach;
      const wide = thick * 1.92;
      const shape = (0.76 + 0.30 * Math.sin(Math.pow(t, 0.85) * Math.PI * 0.92))
        * Math.sqrt(Math.max(0.0004, 1 - Math.max(0, 1 - toTip / (wide * 1.15)) ** 2));
      const half = wide * shape;
      const deep = thick * 0.56 * (1 - 0.38 * t) * Math.min(1, 0.20 + half / wide);
      const tipLift = 0.28 * thick * Math.sin(t * Math.PI * 0.85) - 0.35 * thick * t * t * t;

      for (let j = 0; j < around; j++) {
        const a = (j / around) * 2 * Math.PI;
        const cx = Math.cos(a), sy = Math.sin(a);
        const groove = sy > 0 ? Math.exp(-((cx / 0.26) ** 2)) * (1 - 0.35 * t) : 0;
        const px = cx * half;
        const py = sy * deep - 0.58 * deep * groove + 0.10 * deep + tipLift;
        const pz = t * reach;
        at.push(px, py, pz);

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
    // Thick, lush golden retriever plume: rich golden top (0xc99a5b), long silky scalloped cream feathering (0xf3e3c3)
    // hanging along its ENTIRE length, soft pointed feathery end (zero needles!), and seamless join into the rump!
    const rootC = new Color(GOLD_ROOT);
    const backC = new Color(GOLD_BACK);
    const flankC = new Color(GOLD_FLANK);
    const creamC = new Color(CREAM);
    const tmp = new Color();
    const lockRoot = new Color();
    const lockTip = new Color();

    const archAt = (z: number): number => {
      if (z <= 0) return 0;
      const t = clamp(z / reach, 0, 1);
      return thick * (1.28 * Math.sin(t * Math.PI * 0.72) + 0.85 * t * t);
    };

    const at: number[] = [], col: number[] = [], index: number[] = [];

    // 1. Thick, velvety golden-topped shaft + deep, smoothly scalloped silky cream feathering banner underneath!
    const along = 34, around = 20;
    for (let i = 0; i <= along; i++) {
      const u = i / along;
      const z = lerp(-4.2, reach + 0.6, u);
      const t = clamp(z / reach, 0, 1);
      const archY = archAt(z);
      // Generous rounded root flaring smoothly into the rump dock so there is zero seam, hole, or kink!
      const shaftEnv = z < 0
        ? 1.24 + 0.62 * (-z / 4.2)
        : Math.pow(Math.max(0.002, 1 - t * 0.99), 0.50) * (1.04 + 0.24 * Math.sin(t * Math.PI * 0.80));
      const rx = thick * (0.08 + 1.56 * shaftEnv);
      const ryTop = thick * (0.08 + 1.32 * shaftEnv);
      // Deep, silky, softly scalloped golden-retriever hanging feather banner along the WHOLE tail!
      const banner = z < 0
        ? 0.42 * Math.max(0, 1 + z / 3.0)
        : Math.sin(Math.pow(t, 0.56) * Math.PI * 0.98);
      const ryBot = ryTop + thick * (0.30 + 4.85 * banner);

      for (let j = 0; j < around; j++) {
        const a = (j / around) * 2 * Math.PI;
        const cx = Math.cos(a), sy = Math.sin(a);
        const curtainThin = sy < 0 ? 1 - 0.52 * Math.pow(-sy, 1.15) : 1;
        const waveX = sy < -0.15 ? 0.44 * thick * Math.sin(z * 0.72 + sy * 2.5) * Math.pow(-sy, 1.1) : 0;
        // Multi-frequency soft feathery scallop waves along the hanging bottom edge of the plume!
        const scallopY = sy < -0.40
          ? thick * (0.58 * Math.sin(z * 0.95) + 0.34 * Math.sin(z * 2.15 + Math.abs(cx) * 1.8)) * Math.pow(-sy, 1.2) * banner
          : 0;
        const px = cx * rx * curtainThin + waveX;
        const py = archY + (sy >= 0 ? sy * ryTop : sy * ryBot - scallopY);
        const pz = z + (sy < -0.15 ? (-sy) * thick * 1.45 * banner : 0);
        at.push(px, py, pz);

        // Rich pale gold (0xc99a5b) on top & upper flanks -> silky cream (0xf3e3c3) hanging plume!
        const dorsal = smoothstep(-0.18, 0.55, sy);
        const under = smoothstep(0.08, 0.76, -sy);
        const streak = 0.85 + 0.16 * Math.sin(z * 1.7 + a * 7.0) + 0.08 * Math.cos(z * 3.8 - a * 5.0);
        tmp.copy(flankC)
          .lerp(backC, dorsal * 0.98 + (1 - under) * 0.46)
          .lerp(rootC, dorsal * 0.28 * (1 - 0.4 * t))
          .lerp(creamC, under * 0.95 + t * 0.22);
        col.push(clamp(tmp.r * streak, 0, 1), clamp(tmp.g * streak, 0, 1), clamp(tmp.b * streak, 0, 1));

        if (i < along) {
          const p = i * around + j;
          const q = i * around + ((j + 1) % around);
          const r = (i + 1) * around + j;
          const s = (i + 1) * around + ((j + 1) % around);
          index.push(p, q, r, q, s, r);
        }
      }
    }

    // 2. Soft, long, flowing cream feathering waves embedded cleanly inside the shaft & draping gracefully down!
    let seed = 419;
    const rnd = () => hash1(seed++ * 1.6180339);

    for (const side of [-1, 0, 1] as const) {
      const count = side === 0 ? 22 : 18;
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const z = lerp(-0.8, reach * 0.84, t);
        const archY = archAt(z);
        const banner = Math.sin(Math.pow(clamp(t, 0.03, 0.97), 0.56) * Math.PI * 0.98);
        const shaftEnv = Math.pow(Math.max(0.08, 1 - t * 0.94), 0.50);
        const rx = thick * (0.14 + 1.38 * shaftEnv);
        const ry = thick * (0.14 + 1.15 * shaftEnv);

        // Roots tucked cleanly INSIDE the shaft/curtain so there is ZERO jagged seam along the flank!
        const lx = side * rx * 0.34 + (rnd() - 0.5) * 0.14;
        const ly = archY - (side === 0 ? ry * 1.40 : ry * 0.32);

        const sweepZ = lerp(0.52, 0.90, Math.pow(t, 1.35));
        const hangY = -lerp(0.85, 0.42, Math.pow(t, 1.35));
        const len = thick * (2.6 + 4.3 * banner) * (side === 0 ? 1.05 : 0.94) * (0.90 + 0.18 * rnd());
        const width = thick * (1.50 + 1.15 * banner) * (0.92 + 0.14 * rnd());
        const thk = thick * 0.19;

        lockRoot.copy(flankC).lerp(backC, side === 0 ? 0.22 : 0.48).lerp(rootC, 0.12);
        lockTip.copy(creamC);
        const curlSign = (i + (side === 0 ? 0 : 1)) % 2 === 0 ? 1 : -1;

        pushTailLock(
          at, col, index,
          lx, ly, z,
          side * 0.05, hangY, sweepZ,
          side * 0.92 + (side === 0 ? 0.10 * curlSign : 0), -0.38, 0.03,
          len, width, thk,
          0.04, curlSign * (0.40 + 0.32 * banner), rnd() * 3.0,
          lockRoot, lockTip, 4,
        );
      }
    }

    const tailGeo = new BufferGeometry();
    tailGeo.setAttribute('position', new Float32BufferAttribute(at, 3));
    tailGeo.setAttribute('color', new Float32BufferAttribute(col, 3));
    tailGeo.setIndex(index);
    tailGeo.computeVertexNormals();
    k.add(tailGeo);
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
