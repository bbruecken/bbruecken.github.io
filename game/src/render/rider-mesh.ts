/**
 * The rider's shape, modelled standing straight with the arms hanging, facing
 * +Z. Cloth is shared out between the bones on either side of a joint, so
 * elbows, knees and waist bend without a seam.
 */
import { Vector3 } from 'three';
import { BONE } from './bike-mesh.ts';
import { onPage, SHEET } from './decals.ts';
import type { P3 } from './kit.ts';
import type { HelmetShape } from './style.ts';
import { smooth, type Finish, type ModelKit, type Weights } from './model-kit.ts';

const B = BONE.rider;
/** Rider bones. Left and right (+X and -X) follow each other. */
export const R = {
  hips: B, chest: B + 1, head: B + 2, upperArm: B + 3, foreArm: B + 5, thigh: B + 7, shin: B + 9, hand: B + 11, foot: B + 13, count: B + 15,
} as const;

/** Joints of the standing figure, m. Limbs are straight down from hip and shoulder. */
export const REST = {
  hips: [0, 0.96, 0], chest: [0, 1.16, 0], neck: [0, 1.5, 0], shoulder: [0.18, 1.44, 0], hip: [0.095, 0.96, 0],
} as const satisfies Record<string, P3>;
export const ARM = [0.3, 0.27] as const;
export const LEG = [0.435, 0.425] as const;

const C = {
  jersey: { color: 0xffffff, rough: 0.88, tint: 'jersey' }, trousers: { color: 0xffffff, rough: 0.8, tint: 'trousers' },
  trim: { color: 0xffffff, rough: 0.5, tint: 'trim' }, black: { color: 0x131416, rough: 0.7 },
  shell: { color: 0xffffff, rough: 0.16, tint: 'helmet' }, mark: { color: 0xffffff, rough: 0.5, tint: 'helmetMark' }, white: { color: 0xffffff, rough: 0.42, tint: 'boots' },
  glove: { color: 0xffffff, rough: 0.7, tint: 'gloves' },
  sole: { color: 0x1c1c1d, rough: 0.9 }, lens: { color: 0xffffff, rough: 0.06, metal: 1, tint: 'lens' }, buckle: { color: 0xb4b8bd, rough: 0.35, metal: 0.8 },
} as const satisfies Record<string, Finish>;

/** Folds in loose cloth. */
const fold = (a: number, y: number, k: number) => 1 + k * (Math.sin(y * 61 + a * 2) + 0.7 * Math.sin(y * 37 - a * 3 + 1));

export function buildRider(k: ModelKit, fine: boolean): void {
  const n = fine ? 18 : 9;
  // ---- Body ----
  const spine = (p: Vector3): Weights => {
    const t = smooth(0.98, 1.24, p.y);
    return [[R.hips, 1 - t], [R.chest, t]];
  };
  /** Half width and depth up the body, and how far it is set back. */
  const body: readonly (readonly [y: number, w: number, d: number, z: number])[] = [
    [0.86, 0.1, 0.09, -0.005], [0.9, 0.155, 0.12, -0.012], [0.97, 0.168, 0.13, -0.014], [1.04, 0.155, 0.118, -0.006], [1.1, 0.15, 0.112, 0],
    [1.2, 0.165, 0.12, 0.002], [1.3, 0.182, 0.13, -0.002], [1.38, 0.19, 0.128, -0.008], [1.44, 0.176, 0.112, -0.012], [1.485, 0.12, 0.085, -0.008], [1.52, 0.066, 0.066, 0], [1.56, 0.058, 0.06, 0.006],
  ];
  const ring = (rows: typeof body, puff: number) => (i: number, j: number): P3 => {
    const [y, w, d, z] = rows[j]!, a = (i / n) * Math.PI * 2, f = fold(a, y, 0.012) * puff;
    return [Math.sin(a) * w * f, y, Math.cos(a) * d * f + z];
  };
  k.on(spine).use(C.trousers).dirt('back', (p) => 0.75 - 0.3 * smooth(0, 0.1, p.z));
  k.sheet(n, 4, ring(body.slice(0, 5), 1), true);
  k.use(C.jersey).dirt('back', (p) => 0.35 + 0.5 * smooth(1.45, 1.05, p.y) * smooth(0.08, -0.08, p.z) + 0.1);
  // The back takes the big print, the chest a smaller one, and the sides stay plain.
  const jersey = (u: number, v: number) => onPage(SHEET.jersey, u * 2 - 1, v);
  k.print((p) => {
    const across = p.x / 0.36, back = p.z < 0.004;
    if (Math.abs(across) > 0.47) return jersey(back ? 0.75 - Math.sign(across) * 0.247 : 0.75 + Math.sign(across) * 0.247, back ? 0.27 : 0.01);
    return back ? jersey(0.75 - across * 0.52, 0.255 + 0.74 * smoothLinear(1.03, 1.47, p.y)) : jersey(0.75 + across * 0.5, 0.01 + 0.235 * smoothLinear(1.16, 1.43, p.y));
  });
  k.sheet(n, body.length - 4, ring([[1.0, 0.166, 0.13, -0.008] as const, ...body.slice(4)], 1.035), true).print(null);
  k.use(C.black).dirt('back', 0.2).loft([{ at: [0, 1.5, 0], w: 0.074, d: 0.074 }, { at: [0, 1.545, 0.004], w: 0.07, d: 0.072 }], n);

  for (const [side, s] of [[0, 1], [1, -1]] as const) {
    // ---- Arm ----
    const [sx, sy] = REST.shoulder, x = s * sx, elbow = sy - ARM[0], wrist = elbow - ARM[1];
    k.on((p) => {
      const top = smooth(sy - 0.07, sy + 0.045, p.y + (s * p.x - sx) * -0.55);
      const low = smooth(elbow + 0.055, elbow - 0.055, p.y);
      return low > 0 ? [[R.upperArm + side, 1 - low], [R.foreArm + side, low]] : [[R.chest, top], [R.upperArm + side, 1 - top]];
    });
    k.use(C.jersey).dirt('back', 0.35);
    const sleeve: readonly (readonly [number, number, number])[] = [
      [sy + 0.052, 0.03, -0.05], [sy + 0.034, 0.062, -0.025], [sy, 0.076, 0], [sy - 0.08, 0.069, 0.004], [sy - 0.18, 0.058, 0.004], [elbow + 0.05, 0.055, 0],
      [elbow, 0.056, 0], [elbow - 0.05, 0.053, 0], [elbow - 0.12, 0.049, 0], [elbow - 0.2, 0.041, 0], [wrist + 0.02, 0.034, 0],
    ];
    k.sheet(n, sleeve.length - 1, (i, j) => {
      const [y, r, dx] = sleeve[j]!, a = (i / n) * Math.PI * 2, f = r * fold(a, y * 1.3, 0.022);
      return [x + s * dx + Math.sin(a) * f, y, Math.cos(a) * f];
    }, true);
    // A stripe round the forearm.
    k.use(C.trim).loft([{ at: [x, elbow - 0.105, 0], w: 0.0525, d: 0.0525 }, { at: [x, elbow - 0.135, 0], w: 0.0505, d: 0.0505 }], n, 'y', false);

    // ---- Hand: from the wrist, knuckles towards +Z, closed round a bar across X ----
    k.on(R.hand + side).use(C.glove).dirt('back', 0.45);
    k.loft([{ at: [0, 0.004, -0.045], w: 0.036, d: 0.032 }, { at: [0, 0.002, 0.0], w: 0.034, d: 0.026 }, { at: [0, 0, 0.045], w: 0.045, d: 0.021, square: 3 }, { at: [0, -0.004, 0.085], w: 0.046, d: 0.019, square: 3 }], fine ? 12 : 8, 'z');
    if (fine)
      for (let i = 0; i < 4; i++) {
        const fx = -0.034 + i * 0.0225;
        k.use(i % 2 ? C.glove : C.trim).pipe([[fx, 0.004, 0.078], [fx, -0.002, 0.112], [fx, -0.032, 0.118], [fx, -0.052, 0.094], [fx, -0.046, 0.07]], 0.0105, 6, 3);
      }
    else k.loft([{ at: [0, -0.012, 0.085], w: 0.044, d: 0.03 }, { at: [0, -0.02, 0.118], w: 0.042, d: 0.026 }], 8, 'z');
    k.use(C.glove).pipe([[-s * 0.034, -0.006, 0.02], [-s * 0.05, -0.03, 0.055], [-s * 0.04, -0.052, 0.082]], 0.012, 6, 3);

    // ---- Leg ----
    const lx = s * REST.hip[0], top = REST.hip[1], knee = top - LEG[0], ankle = knee - LEG[1];
    k.on((p) => {
      const up = smooth(top - 0.13, top + 0.05, p.y);
      const low = smooth(knee + 0.06, knee - 0.06, p.y);
      return low > 0 ? [[R.thigh + side, 1 - low], [R.shin + side, low]] : [[R.hips, up], [R.thigh + side, 1 - up]];
    });
    k.use(C.trousers).dirt('legs', (p) => 0.45 + 0.4 * smooth(top, knee, p.y));
    const leg: readonly (readonly [number, number, number, number])[] = [
      [top + 0.05, 0.05, 0.07, -0.01], [top, 0.088, 0.108, -0.012], [top - 0.1, 0.088, 0.102, -0.006], [top - 0.22, 0.08, 0.09, 0.002], [top - 0.34, 0.07, 0.077, 0.006],
      [knee + 0.03, 0.066, 0.072, 0.008], [knee - 0.03, 0.065, 0.07, 0.004], [knee - 0.1, 0.062, 0.068, -0.006], [knee - 0.18, 0.058, 0.062, -0.01],
    ];
    k.sheet(n, leg.length - 1, (i, j) => {
      const [y, w, d, z] = leg[j]!, a = (i / n) * Math.PI * 2, f = fold(a, y, 0.014);
      return [lx + Math.sin(a) * w * f, y, Math.cos(a) * d * f + z];
    }, true);
    // Knee cup, riding on the shin.
    k.on((p) => {
      const low = smooth(knee + 0.08, knee - 0.02, p.y);
      return [[R.thigh + side, 1 - low], [R.shin + side, low]];
    }).use(C.trim).dirt('legs', 0.8);
    k.sheet(6, 5, (i, j) => {
      const t = -1 + (2 * i) / 6, v = j / 5;
      const bulge = Math.cos(t * 1.1) * (0.012 + 0.012 * Math.sin(v * Math.PI));
      return [lx + Math.sin(t) * 0.07, knee + 0.075 - v * 0.17, Math.cos(t) * 0.075 + bulge + 0.004];
    }, false, new Vector3(0, 0, 1));

    // ---- Boot ----
    k.on(R.shin + side).use(C.white).dirt('legs', (p) => 0.75 + 0.25 * smooth(knee - 0.1, ankle, p.y));
    k.loft([
      { at: [lx, ankle - 0.03, -0.004], w: 0.05, d: 0.062, square: 2.4 }, { at: [lx, ankle + 0.05, -0.004], w: 0.052, d: 0.062, square: 2.4 },
      { at: [lx, ankle + 0.14, -0.008], w: 0.058, d: 0.068, square: 2.5 }, { at: [lx, knee - 0.13, -0.012], w: 0.068, d: 0.078, square: 2.5 }, { at: [lx, knee - 0.115, -0.012], w: 0.064, d: 0.074, square: 2.5 },
    ], n);
    k.use(C.trim).loft([{ at: [lx, ankle + 0.08, 0.03], w: 0.046, d: 0.044, square: 4 }, { at: [lx, knee - 0.15, 0.03], w: 0.055, d: 0.05, square: 4 }], fine ? 12 : 8);
    if (fine)
      for (let i = 0; i < 3; i++) {
        const y = ankle + 0.06 + i * 0.085;
        k.use(C.black).loft([{ at: [lx, y, -0.006], w: 0.064 + i * 0.004, d: 0.076 + i * 0.004, square: 2.6 }, { at: [lx, y + 0.02, -0.006], w: 0.065 + i * 0.004, d: 0.077 + i * 0.004, square: 2.6 }], n, 'y', false);
        k.use(C.buckle).box([0.012, 0.026, 0.034], [lx + s * (0.066 + i * 0.004), y + 0.01, 0.005]);
      }
    // The foot from the ankle: toes along +Z, sole 9 cm down.
    k.on(R.foot + side).use(C.white).dirt('legs', 1);
    k.loft([
      { at: [0, -0.04, -0.085], w: 0.036, d: 0.036, square: 2.6 }, { at: [0, -0.03, -0.05], w: 0.047, d: 0.052, square: 2.8 }, { at: [0, -0.026, 0.0], w: 0.05, d: 0.056, square: 2.8 },
      { at: [0, -0.04, 0.06], w: 0.049, d: 0.042, square: 2.8 }, { at: [0, -0.05, 0.12], w: 0.052, d: 0.031, square: 3 }, { at: [0, -0.054, 0.17], w: 0.046, d: 0.026, square: 3 }, { at: [0, -0.056, 0.195], w: 0.03, d: 0.018, square: 2.6 },
    ], fine ? 16 : 8, 'z');
    k.use(C.sole).loft([
      { at: [0, -0.08, -0.092], w: 0.034, d: 0.012, square: 3 }, { at: [0, -0.08, -0.04], w: 0.048, d: 0.013, square: 4 }, { at: [0, -0.08, 0.05], w: 0.048, d: 0.012, square: 4 },
      { at: [0, -0.082, 0.13], w: 0.053, d: 0.012, square: 4 }, { at: [0, -0.078, 0.2], w: 0.032, d: 0.011, square: 3 },
    ], fine ? 14 : 8, 'z');
    k.use(C.trim).loft([{ at: [0, -0.03, 0.055], w: 0.051, d: 0.038, square: 3 }, { at: [0, -0.04, 0.09], w: 0.0535, d: 0.036, square: 3 }], fine ? 14 : 8, 'z', false);
  }

}

/** The head: from the base of the skull, looking along +Z. */
export function buildHelmet(k: ModelKit, shape: HelmetShape, fine: boolean): void {
  k.on(R.head).dirt('head', (p) => 0.45 + 0.3 * smooth(0.05, 0.16, p.z));
  const m = fine ? 28 : 14, rows = fine ? 16 : 9;
  const shell = (i: number, j: number, grow = 0): P3 => {
    const a = (i / m) * Math.PI * 2, v = 0.02 + (j / rows) * 0.98, t = v * Math.PI * 0.78;
    const y = Math.cos(t), r = Math.sin(t);
    const back = Math.cos(a) < 0 ? 1.12 : 1.02;
    // Cheeks run down into the chin; the back of the shell is cut higher.
    const w = 0.122 + grow, d = 0.132 + grow;
    return [Math.sin(a) * r * w, 0.105 + y * (0.132 + grow), Math.cos(a) * r * d * back - 0.005];
  };
  // Printed the same on both sides, from the brow back to the middle.
  k.use(C.shell).print((p) => onPage(SHEET.helmet, Math.abs(Math.atan2(p.x, p.z + 0.005)) / Math.PI, (p.y - 0.01) / 0.23))
    .sheet(m, rows, (i, j) => shell(i, j), true).print(null);
  // A band of the trim colour over the top.
  k.use(C.mark);
  const band = (off: number, wide: number) => k.sheet(2, 14, (i, j) => {
    const t = -1.0 + (j / 14) * 2.75, x = off + (i - 1) * wide;
    const q = Math.sqrt(Math.max(0, 1 - (x / 0.122) ** 2));
    const back = Math.sin(t) > 0 ? 1.12 : 1.02;
    return [x, 0.105 + Math.cos(t) * 0.1335 * q + 0.0012, -Math.sin(t) * 0.1335 * q * back - 0.005];
  }, false, new Vector3(0, 1, -0.4));
  band(0.036, 0.013);
  band(-0.036, 0.013);
  // Chin guard: a bar from cheek to cheek, with vents.
  k.use(C.shell);
  const chin = (t: number, u: number, grow: number): P3 => {
    const a = t * 1.5, r = 0.02 + 0.012 * Math.cos(a);
    const cx = Math.sin(a) * 0.114, cz = 0.045 + Math.cos(a) * 0.128;
    const h = 0.036 - 0.008 * Math.cos(a);
    return [cx + Math.sin(a) * Math.cos(u) * (r + grow) * 0.8, 0.02 - 0.02 * Math.cos(a) + Math.sin(u) * (h + grow), cz + Math.cos(a) * Math.cos(u) * (r + grow)];
  };
  k.sheet(fine ? 10 : 6, fine ? 16 : 8, (i, j) => chin(-1 + (j / (fine ? 16 : 8)) * 2, (i / (fine ? 10 : 6)) * Math.PI * 2, 0), true);
  k.use(C.black).box([0.07, 0.024, 0.02], [0, 0.0, 0.196]);
  if (fine) for (const s of [-1, 1]) k.box([0.03, 0.018, 0.02], [s * 0.066, 0.006, 0.176], [0, s * 0.6, 0]);
  // Eye port, goggles and strap.
  const front = (t: number, y: number, grow: number): P3 => {
    const q = Math.sqrt(Math.max(0, 1 - ((y - 0.105) / 0.14) ** 2));
    return [Math.sin(t) * (0.122 + grow) * q, y, Math.cos(t) * (0.134 + grow) * q * 1.02 - 0.005];
  };
  const patch = (y0: number, y1: number, reach: number, grow: number) =>
    k.sheet(12, 4, (i, j) => front(-reach + (i / 12) * reach * 2, y0 + ((y1 - y0) * j) / 4, grow * (1 - (i / 6 - 1) ** 4) * (1 - 0.8 * (j / 2 - 1) ** 4)), false, new Vector3(0, 0, 1));
  k.use(C.black);
  patch(0.052, 0.142, 0.98, 0.004);
  k.use(C.sole);
  patch(0.057, 0.137, 0.8, 0.012);
  k.use(C.lens).dirt('head', 0.12);
  patch(0.066, 0.128, 0.7, 0.017);
  k.use(C.black).dirt('head', 0.4).sheet(m, 1, (i, j) => {
    const a = (i / m) * Math.PI * 2;
    const back = Math.cos(a) < 0 ? 1.12 : 1.02;
    return [Math.sin(a) * 0.1245, 0.08 + j * 0.034, Math.cos(a) * 0.1345 * back - 0.005];
  }, true);
  // Peak.
  k.use(C.mark).dirt('head', 0.55);
  if (shape === 'retro') {
    // Long and flat, on three studs.
    k.shell([{ z: 0.05, y: 0.214, half: 0.086, droop: 0.03 }, { z: 0.13, y: 0.212, half: 0.1, droop: 0.022 }, { z: 0.23, y: 0.205, half: 0.102, droop: 0.012 }, { z: 0.3, y: 0.198, half: 0.092, droop: 0.006 }, { z: 0.315, y: 0.196, half: 0.07, droop: 0.003 }], fine ? 8 : 4, 0.005);
    if (fine) for (const x of [-0.06, 0, 0.06]) k.use(C.buckle).bar([x, 0.205 - 2.2 * x * x, 0.085], [x, 0.223 - 2.2 * x * x, 0.088], 0.008, 0.007, 8);
  } else k.shell([{ z: 0.02, y: 0.226, half: 0.07, droop: 0.022 }, { z: 0.09, y: 0.222, half: 0.09, droop: 0.034 }, { z: 0.16, y: 0.216, half: 0.094, droop: 0.026 }, { z: 0.235, y: 0.2, half: 0.082, droop: 0.012 }, { z: 0.255, y: 0.194, half: 0.05, droop: 0.004 }], fine ? 8 : 4, 0.004);
  if (shape === 'aero') {
    // A tail that carries the line of the shell on, with a keel along it.
    k.use(C.shell).shell([{ z: 0.0, y: 0.234, half: 0.04, droop: 0.02, ridge: 0.002 }, { z: -0.07, y: 0.222, half: 0.07, droop: 0.04, ridge: 0.012 }, { z: -0.135, y: 0.196, half: 0.082, droop: 0.05, ridge: 0.02 }, { z: -0.185, y: 0.172, half: 0.074, droop: 0.04, ridge: 0.022 }, { z: -0.225, y: 0.158, half: 0.05, droop: 0.016, ridge: 0.014 }, { z: -0.24, y: 0.154, half: 0.024, droop: 0.004, ridge: 0.004 }], fine ? 12 : 6, 0.006);
    k.use(C.mark);
    for (const s of [-1, 1]) k.pipe([[s * 0.066, 0.19, -0.08], [s * 0.081, 0.15, -0.14], [s * 0.05, 0.144, -0.226]], 0.004, 5, fine ? 4 : 2);
  }
}

function smoothLinear(a: number, b: number, x: number): number {
  return Math.min(1, Math.max(0, (x - a) / (b - a)));
}
