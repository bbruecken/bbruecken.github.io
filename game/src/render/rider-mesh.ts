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
import { refine, smooth, type Finish, type ModelKit, type Weights } from './model-kit.ts';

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
  const n = fine ? 20 : 9;
  /** Rows of a limb: near by, more of them, so that it bends and swells without corners. */
  const rows = <T extends readonly number[]>(r: readonly T[]): readonly T[] => (fine ? refine(r, 2) : r);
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
    if (!fine) return [Math.sin(a) * w * f, y, Math.cos(a) * d * f + z];
    // Shoulder blades either side of the spine, a chest, and a seat.
    const back = Math.max(0, -Math.cos(a)), side = Math.sin(a);
    const blades = 0.016 * Math.exp(-(((y - 1.36) / 0.085) ** 2)) * back * Math.exp(-(((Math.abs(side) - 0.55) / 0.28) ** 2));
    const spine = 0.007 * smooth(1.05, 1.14, y) * smooth(1.46, 1.4, y) * back * Math.exp(-((side / 0.16) ** 2));
    const seat = 0.014 * Math.exp(-(((y - 0.925) / 0.05) ** 2)) * back * Math.exp(-(((Math.abs(side) - 0.5) / 0.35) ** 2));
    const chest = 0.01 * Math.exp(-(((y - 1.33) / 0.07) ** 2)) * Math.max(0, Math.cos(a));
    return [side * w * f, y, Math.cos(a) * d * f + z - blades + spine - seat + chest];
  };
  k.on(spine).use(C.trousers).dirt('back', (p) => 0.75 - 0.3 * smooth(0, 0.1, p.z));
  const low = rows(body.slice(0, 5));
  k.sheet(n, low.length - 1, ring(low, 1), true);
  k.use(C.jersey).dirt('back', (p) => 0.35 + 0.5 * smooth(1.45, 1.05, p.y) * smooth(0.08, -0.08, p.z) + 0.1);
  // The back takes the big print, the chest a smaller one, and the sides stay plain.
  const jersey = (u: number, v: number) => onPage(SHEET.jersey, u * 2 - 1, v);
  k.print((p) => {
    const across = p.x / 0.36, back = p.z < 0.004;
    if (Math.abs(across) > 0.47) return jersey(back ? 0.75 - Math.sign(across) * 0.247 : 0.75 + Math.sign(across) * 0.247, back ? 0.27 : 0.01);
    return back ? jersey(0.75 - across * 0.52, 0.255 + 0.74 * smoothLinear(1.03, 1.47, p.y)) : jersey(0.75 + across * 0.5, 0.01 + 0.235 * smoothLinear(1.16, 1.43, p.y));
  });
  const top = rows([[1.0, 0.166, 0.13, -0.008] as const, ...body.slice(4)]);
  // It hangs loose over the belt, and its hem turns in.
  k.sheet(n, top.length + (fine ? 1 : -1), fine ? (i, j) => ring([[1.004, 0.15, 0.114, -0.008], [0.985, 0.167, 0.131, -0.009], ...top], 1.045)(i, j) : ring(top, 1.035), true).print(null);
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
    const sleeve = rows<readonly [number, number, number]>([
      [sy + 0.052, 0.03, -0.05], [sy + 0.034, 0.062, -0.025], [sy, 0.076, 0], [sy - 0.08, 0.07, 0.004], [sy - 0.18, 0.06, 0.004], [elbow + 0.05, 0.056, 0],
      [elbow, 0.056, 0], [elbow - 0.05, 0.053, 0], [elbow - 0.12, 0.049, 0], [elbow - 0.2, 0.041, 0], [wrist + 0.02, 0.034, 0],
    ]);
    k.sheet(n, sleeve.length - 1, (i, j) => {
      const [y, r, dx] = sleeve[j]!, a = (i / n) * Math.PI * 2, f = r * fold(a, y * 1.3, 0.022);
      return [x + s * dx + Math.sin(a) * f, y, Math.cos(a) * f];
    }, true);
    // A stripe round the forearm, and a guard over the elbow.
    if (fine) k.use(C.black).pad((a, y, grow) => {
      const r = 0.056 + grow - 0.03 * Math.max(0, elbow - y - 0.05);
      return [x + Math.sin(a) * r, y, Math.cos(a) * r];
    }, [Math.PI - 0.85, Math.PI + 0.85], [elbow - 0.085, elbow + 0.06], 0.0085, new Vector3(0, 0, -1), 7, 6);
    k.use(C.trim).loft([{ at: [x, elbow - 0.105, 0], w: 0.0525, d: 0.0525 }, { at: [x, elbow - 0.135, 0], w: 0.0505, d: 0.0505 }], n, 'y', false);

    // ---- Hand: from the wrist, knuckles towards +Z, closed round a bar across X ----
    k.on(R.hand + side).use(C.glove).dirt('back', 0.45);
    k.loft([{ at: [0, 0.004, -0.045], w: 0.036, d: 0.032 }, { at: [0, 0.002, 0.0], w: 0.034, d: 0.026 }, { at: [0, 0, 0.045], w: 0.045, d: 0.021, square: 3 }, { at: [0, -0.004, 0.085], w: 0.046, d: 0.019, square: 3 }], fine ? 12 : 8, 'z');
    if (fine) {
      // A cuff with its strap, and armor over the knuckles.
      k.loft([{ at: [0, 0.004, -0.058], w: 0.037, d: 0.035 }, { at: [0, 0.004, -0.05], w: 0.041, d: 0.038 }, { at: [0, 0.004, -0.022], w: 0.039, d: 0.033 }, { at: [0, 0.003, -0.016], w: 0.034, d: 0.027 }], 12, 'z', false);
      k.use(C.trim).pad((px, z, grow) => [px, 0.021 + grow - 22 * px * px * 0.25, z], [-0.036, 0.036], [0.028, 0.074], 0.006, new Vector3(0, 1, 0), 6, 4);
      for (let i = 0; i < 4; i++) {
        const fx = -0.034 + i * 0.0225;
        k.use(i % 2 ? C.glove : C.trim).pipe([[fx, 0.004, 0.078], [fx, -0.002, 0.112], [fx, -0.032, 0.118], [fx, -0.052, 0.094], [fx, -0.046, 0.07]], 0.0105, 6, 2);
      }
    } else k.loft([{ at: [0, -0.012, 0.085], w: 0.044, d: 0.03 }, { at: [0, -0.02, 0.118], w: 0.042, d: 0.026 }], 8, 'z');
    k.use(C.glove).pipe([[-s * 0.034, -0.006, 0.02], [-s * 0.05, -0.03, 0.055], [-s * 0.04, -0.052, 0.082]], 0.012, 6, 3);

    // ---- Leg ----
    const lx = s * REST.hip[0], top = REST.hip[1], knee = top - LEG[0], ankle = knee - LEG[1];
    k.on((p) => {
      const up = smooth(top - 0.13, top + 0.05, p.y);
      const low = smooth(knee + 0.06, knee - 0.06, p.y);
      return low > 0 ? [[R.thigh + side, 1 - low], [R.shin + side, low]] : [[R.hips, up], [R.thigh + side, 1 - up]];
    });
    k.use(C.trousers).dirt('legs', (p) => 0.45 + 0.4 * smooth(top, knee, p.y));
    const leg = rows<readonly [number, number, number, number]>([
      [top + 0.05, 0.05, 0.07, -0.01], [top, 0.088, 0.108, -0.012], [top - 0.1, 0.088, 0.102, -0.006], [top - 0.22, 0.08, 0.09, 0.002], [top - 0.34, 0.07, 0.077, 0.006],
      [knee + 0.03, 0.066, 0.072, 0.008], [knee - 0.03, 0.065, 0.07, 0.004], [knee - 0.1, 0.062, 0.068, -0.006], [knee - 0.18, 0.058, 0.062, -0.01],
    ]);
    k.sheet(n, leg.length - 1, (i, j) => {
      const [y, w, d, z] = leg[j]!, a = (i / n) * Math.PI * 2, f = fold(a, y, 0.014);
      return [lx + Math.sin(a) * w * f, y, Math.cos(a) * d * f + z];
    }, true);
    if (fine) {
      // A guard under the cloth of the knee: it bends where the leg does.
      k.use(C.trim).dirt('legs', 0.8).pad((a, y, grow) => [lx + Math.sin(a) * (0.066 + grow), y, Math.cos(a) * (0.072 + grow) + 0.006], [-0.85, 0.85], [knee - 0.13, knee + 0.085], 0.012, new Vector3(0, 0, 1), 8, 8);
      k.use(C.black).pad((a, y, grow) => [lx + Math.sin(a) * (0.078 + grow), y, Math.cos(a) * (0.084 + grow) + 0.006], [-0.5, 0.5], [knee - 0.06, knee + 0.035], 0.005, new Vector3(0, 0, 1), 5, 4);
    } else {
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
    }

    // ---- Boot ----
    k.on(R.shin + side).use(C.white).dirt('legs', (p) => 0.75 + 0.25 * smooth(knee - 0.1, ankle, p.y));
    if (fine) {
      // Narrow at the ankle, full at the calf, and higher in front than behind.
      const shaft = refine<readonly [number, number, number, number]>([
        [-0.038, 0.046, 0.055, 0.002], [0.01, 0.05, 0.059, 0], [0.06, 0.05, 0.057, -0.003], [0.12, 0.055, 0.064, -0.009], [0.19, 0.063, 0.074, -0.014], [0.25, 0.067, 0.079, -0.015], [0.295, 0.066, 0.077, -0.012],
      ], 2);
      const boot = (a: number, h: number, grow: number): P3 => {
        let j = 0;
        while (j < shaft.length - 2 && shaft[j + 1]![0] < h) j++;
        const p = shaft[j]!, q = shaft[j + 1]!, t = (h - p[0]) / (q[0] - p[0]), m = (i: number) => p[i]! + (q[i]! - p[i]!) * t, e = 2 / 2.35;
        const sin = Math.sin(a), cos = Math.cos(a);
        return [lx + s * Math.sign(sin) * Math.abs(sin) ** e * (m(1) + grow), ankle + h + 0.028 * smooth(0.2, 0.3, h) * Math.max(0, cos), Math.sign(cos) * Math.abs(cos) ** e * (m(2) + grow) + m(3)];
      };
      const last = shaft.length - 1;
      k.sheet(n, last + 2, (i, j) => boot((i / n) * Math.PI * 2, shaft[Math.min(j, last)]![0], j > last ? (j === last + 1 ? 0.004 : -0.014) : 0), true);
      const ahead = new Vector3(0, 0, 1), behind = new Vector3(0, 0, -1), outside = new Vector3(s, 0, 0);
      // A plate down the shin, soft leather up the back with ribs where it folds, and a hinge at the ankle.
      k.use(C.trim).pad(boot, [-0.72, 0.72], [0.085, 0.285], 0.008, ahead, 7, 6);
      k.use(C.black).pad(boot, [Math.PI - 0.62, Math.PI + 0.62], [0.1, 0.285], 0.0055, behind, 6, 4);
      for (let i = 0; i < 4; i++) k.pad(boot, [Math.PI - 1, Math.PI + 1], [0.004 + i * 0.022, 0.02 + i * 0.022], 0.005, behind, 6, 3);
      for (const e of [1, -1]) k.use(C.white).bar([lx + e * 0.044, ankle + 0.012, -0.002], [lx + e * 0.06, ankle + 0.012, -0.002], 0.025, 0.021, 12).use(C.buckle).bar([lx + e * 0.06, ankle + 0.012, -0.002], [lx + e * 0.0625, ankle + 0.012, -0.002], 0.008, undefined, 8);
      // Straps over the front, each with its buckle on the outside.
      for (let i = 0; i < 3; i++) {
        const h = 0.075 + i * 0.07;
        k.use(C.black).pad(boot, [-1.2, 1.75], [h, h + 0.022], 0.0115, new Vector3(s * 0.3, 0, 1), 10, 3);
        k.use(C.buckle).pad(boot, [1.0, 1.62], [h - 0.006, h + 0.028], 0.0165, outside, 4, 4);
      }
    } else {
      k.loft([
        { at: [lx, ankle - 0.03, -0.004], w: 0.05, d: 0.062, square: 2.4 }, { at: [lx, ankle + 0.05, -0.004], w: 0.052, d: 0.062, square: 2.4 },
        { at: [lx, ankle + 0.14, -0.008], w: 0.058, d: 0.068, square: 2.5 }, { at: [lx, knee - 0.13, -0.012], w: 0.068, d: 0.078, square: 2.5 }, { at: [lx, knee - 0.115, -0.012], w: 0.064, d: 0.074, square: 2.5 },
      ], n);
      k.use(C.trim).loft([{ at: [lx, ankle + 0.08, 0.03], w: 0.046, d: 0.044, square: 4 }, { at: [lx, knee - 0.15, 0.03], w: 0.055, d: 0.05, square: 4 }], fine ? 12 : 8);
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
    if (fine) {
      // The welt all round over the sole, a cap on the toe, blocks under it, and a cup round the heel.
      k.use(C.black).loft([
        { at: [0, -0.066, -0.097], w: 0.036, d: 0.006, square: 3 }, { at: [0, -0.066, -0.04], w: 0.0515, d: 0.006, square: 4 }, { at: [0, -0.066, 0.05], w: 0.0525, d: 0.006, square: 4 },
        { at: [0, -0.068, 0.13], w: 0.0565, d: 0.006, square: 4 }, { at: [0, -0.066, 0.206], w: 0.033, d: 0.006, square: 3 },
      ], 12, 'z');
      for (const z of [-0.065, 0.03, 0.065, 0.1, 0.135]) k.use(C.sole).box([z > 0.14 ? 0.07 : z < -0.06 ? 0.06 : 0.088, 0.01, 0.014], [0, -0.094, z]);
      k.use(C.black).loft([{ at: [0, -0.052, 0.14], w: 0.052, d: 0.031, square: 3 }, { at: [0, -0.053, 0.17], w: 0.0485, d: 0.0285, square: 3 }, { at: [0, -0.055, 0.196], w: 0.034, d: 0.021, square: 2.7 }, { at: [0, -0.056, 0.203], w: 0.022, d: 0.013, square: 2.5 }], 14, 'z');
      k.loft([{ at: [0, -0.042, -0.091], w: 0.032, d: 0.026, square: 2.6 }, { at: [0, -0.044, -0.082], w: 0.041, d: 0.031, square: 2.7 }, { at: [0, -0.046, -0.048], w: 0.0505, d: 0.03, square: 2.8 }], 14, 'z');
      // The shift pad on top, and the strap over the instep.
      k.pad((px, z, grow) => [px, -0.021 - (z - 0.1) * 0.14 + grow - 14 * px * px * 0.5, z], [-0.036, 0.036], [0.088, 0.14], 0.007, new Vector3(0, 1, 0), 6, 5);
    }
    k.use(C.trim).loft([{ at: [0, -0.03, 0.055], w: 0.051, d: 0.038, square: 3 }, { at: [0, -0.04, 0.09], w: 0.0535, d: 0.036, square: 3 }], fine ? 14 : 8, 'z', false);
  }

}

type Surface = (a: number, y: number, grow: number) => P3;

/** Jaw, eye port, goggles and what is at the back of the helmet, as seen from near by. */
function face(k: ModelKit, round: Surface): void {
  const ahead = new Vector3(0, 0, 1), behind = new Vector3(0, 0, -1);
  // The opening, dark as far down as the chin guard.
  k.use(C.black).pad(round, [-1.02, 1.02], [0.012, 0.15], 0.002, ahead, 14, 7);
  // The jaw grows out of the shell at the cheeks and comes to a blunt point.
  const jaw = (t: number, u: number, grow = 0): P3 => {
    const a = t * 1.72, front = Math.max(0, Math.cos(a)), tip = front ** 3;
    const far = 1 - 0.13 * smooth(0.8, 1, Math.abs(t));
    const top = 0.1 - 0.068 * smooth(0.95, 0.35, Math.abs(t)), low = 0.004 - 0.024 * front;
    const deep = (0.013 + 0.006 * front) + grow, high = (top - low) / 2 + grow;
    const c = Math.cos(u), q = Math.sin(u);
    const out = Math.sign(c) * Math.abs(c) ** 0.75 * deep, lean = 0.01 * front * -q;
    return [Math.sin(a) * (0.113 * far + out), (top + low) / 2 + Math.sign(q) * Math.abs(q) ** 0.8 * high, 0.012 + Math.cos(a) * (0.137 * far + out) + 0.022 * tip + lean];
  };
  k.use(C.shell).sheet(12, 20, (i, j) => jaw(-1 + (j / 20) * 2, (i / 12) * Math.PI * 2), true);
  // Its mouth: a grille in the middle and a slot on either side; a line of color along the cheeks.
  const on = (t: number, v: number, grow: number) => jaw(t, v, grow);
  k.use(C.black).pad(on, [-0.15, 0.15], [-0.62, 0.62], 0.0015, ahead, 6, 4);
  for (const x of [-0.07, 0, 0.07]) k.use(C.buckle).pad(on, [x - 0.008, x + 0.008], [-0.5, 0.5], 0.003, ahead, 2, 3);
  for (const s of [-1, 1]) {
    k.use(C.black).pad(on, [s * 0.24, s * 0.42], [-0.3, 0.42], 0.0015, new Vector3(s * 0.5, 0, 1), 5, 3);
    k.use(C.mark).pad(on, [s * 0.5, s * 0.86], [-0.62, -0.3], 0.0015, new Vector3(s, 0, 0.2), 6, 3);
  }
  // Goggles: a frame that stands off the face, notched for the nose, and a lens bowed out of it.
  const ring = (i: number, rho: number, grow: number): P3 => {
    const t = (i / 32) * Math.PI * 2, c = Math.cos(t), q = Math.sin(t);
    const a = Math.sign(c) * Math.abs(c) ** 0.6 * 0.86 * rho;
    const nose = q < 0 ? 0.013 * Math.exp(-((a / 0.17) ** 2)) * rho : 0;
    return round(a, 0.1 + Math.sign(q) * Math.abs(q) ** 0.7 * 0.041 * rho + nose, grow);
  };
  const bands = (list: readonly (readonly [number, number])[]) => k.sheet(32, list.length - 1, (i, j) => ring(i, list[j]![0], list[j]![1]), true, ahead);
  k.use(C.sole);
  bands([[1, -0.002], [0.99, 0.012], [0.95, 0.018], [0.85, 0.018], [0.82, 0.011]]);
  k.use(C.lens).dirt('head', 0.12);
  bands([[0.83, 0.011], [0.7, 0.0155], [0.4, 0.018], [0.001, 0.0185]]);
  // The strap: rubber with a printed line, and an outrigger that holds it to the frame.
  k.use(C.black).dirt('head', 0.4);
  const strap = (wide: number, grow: number) => k.sheet(28, 3, (i, j) => round(0.86 + (i / 28) * (Math.PI * 2 - 1.72), 0.1 + (j / 1.5 - 1) * wide, j === 0 || j === 3 ? 0.0005 : grow), false, behind);
  strap(0.0185, 0.0035);
  k.use(C.mark);
  strap(0.0055, 0.0048);
  for (const s of [-1, 1]) k.use(C.sole).pad(round, [s * 0.78, s * 1.06], [0.078, 0.122], 0.011, new Vector3(s, 0, 0.5), 4, 4);
  // Air leaves at the back, over a lip along the neck.
  k.use(C.black).pad(round, [Math.PI - 0.17, Math.PI + 0.17], [0.15, 0.168], 0.002, behind, 4, 3).pad(round, [Math.PI - 0.17, Math.PI + 0.17], [0.177, 0.19], 0.002, behind, 4, 3);
  for (const s of [-1, 1]) {
    k.pad(round, [Math.PI + s * 0.2, Math.PI + s * 0.62], [0.05, 0.066], 0.0012, behind, 5, 3);
  }
  k.use(C.mark).pad(round, [Math.PI - 1.15, Math.PI + 1.15], [0.027, 0.042], 0.007, behind, 14, 4);
}

/** The head: from the base of the skull, looking along +Z. */
export function buildHelmet(k: ModelKit, shape: HelmetShape, fine: boolean): void {
  k.on(R.head).dirt('head', (p) => 0.45 + 0.3 * smooth(0.05, 0.16, p.z));
  const m = fine ? 30 : 14, rows = fine ? 18 : 9;
  const LOW = Math.PI * 0.78;
  /** On the shell, `a` round from the front and `t` down from the crown. Below its widest it falls straight to the jaw, cut higher at the neck. */
  const around = (a: number, t: number, grow = 0): P3 => {
    const below = Math.max(0, (t - Math.PI / 2) / (LOW - Math.PI / 2)), behind = Math.max(0, -Math.cos(a));
    const r = below > 0 ? 1 - (fine ? 0.2 : 0.36) * below ** 2 : Math.sin(t);
    const y = Math.cos(t) * (1 - (fine ? 0.2 : 0) * below * behind);
    return [Math.sin(a) * r * (0.122 + grow), 0.105 + y * (0.132 + grow), Math.cos(a) * r * (0.132 + grow) * (Math.cos(a) < 0 ? 1.12 : 1.02) - 0.005];
  };
  const shell = (i: number, j: number): P3 => around((i / m) * Math.PI * 2, (0.02 + (j / rows) * 0.98) * LOW);
  const round = (a: number, y: number, grow: number): P3 => around(a, Math.acos(Math.max(-1, Math.min(1, (y - 0.105) / 0.132))), grow);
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
  if (fine) face(k, round);
  else {
    // Chin guard: a bar from cheek to cheek, with vents.
    k.use(C.shell);
    const chin = (t: number, u: number, grow: number): P3 => {
      const a = t * 1.5, r = 0.02 + 0.012 * Math.cos(a);
      const cx = Math.sin(a) * 0.114, cz = 0.045 + Math.cos(a) * 0.128;
      const h = 0.036 - 0.008 * Math.cos(a);
      return [cx + Math.sin(a) * Math.cos(u) * (r + grow) * 0.8, 0.02 - 0.02 * Math.cos(a) + Math.sin(u) * (h + grow), cz + Math.cos(a) * Math.cos(u) * (r + grow)];
    };
    k.sheet(6, 8, (i, j) => chin(-1 + (j / (8)) * 2, (i / (6)) * Math.PI * 2, 0), true);
    k.use(C.black).box([0.07, 0.024, 0.02], [0, 0.0, 0.196]);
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
  }
  // Peak.
  k.use(C.mark).dirt('head', 0.55);
  if (shape === 'retro') {
    // Long and flat, on three studs.
    k.shell([{ z: 0.05, y: 0.214, half: 0.086, droop: 0.03 }, { z: 0.13, y: 0.212, half: 0.1, droop: 0.022 }, { z: 0.23, y: 0.205, half: 0.102, droop: 0.012 }, { z: 0.3, y: 0.198, half: 0.092, droop: 0.006 }, { z: 0.315, y: 0.196, half: 0.07, droop: 0.003 }], fine ? 8 : 4, 0.005, fine ? 2 : 1);
    if (fine) for (const x of [-0.06, 0, 0.06]) k.use(C.buckle).bar([x, 0.205 - 2.2 * x * x, 0.085], [x, 0.223 - 2.2 * x * x, 0.088], 0.008, 0.007, 8);
  } else k.shell([{ z: 0.02, y: 0.226, half: 0.07, droop: 0.022, ridge: fine ? 0.003 : 0 }, { z: 0.09, y: 0.222, half: 0.09, droop: 0.034, ridge: fine ? 0.007 : 0 }, { z: 0.16, y: 0.216, half: 0.094, droop: 0.026, ridge: fine ? 0.006 : 0 }, { z: 0.235, y: 0.2, half: 0.082, droop: 0.012 }, { z: 0.255, y: 0.194, half: 0.05, droop: 0.004 }], fine ? 8 : 4, 0.004, fine ? 3 : 1);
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
