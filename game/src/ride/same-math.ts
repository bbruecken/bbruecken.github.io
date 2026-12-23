/**
 * Replaces the Math functions the sim leans on with ones that give the same
 * last bit everywhere. JavaScript lets each engine choose: Chrome and Node
 * already differ on sin, atan2 and exp, which alone stops a replay matching.
 * These use only operations every machine rounds the same way (+ - * / sqrt).
 * Import this before anything from src/sim, so that tables built on load use it.
 * The `**` operator cannot be replaced; keep non-integer powers out of the sim.
 */
const { round, sqrt, abs, PI } = Math;

const PIO2_HI = 1.5707963267341256;
const PIO2_LO = 6.077100506506192e-11;

// Polynomials for |r| <= pi/4, from fdlibm.
function kernelSin(r: number): number {
  const z = r * r;
  return r + r * z * (-1.66666666666666324348e-1 + z * (8.33333333332248946124e-3 + z * (-1.98412698298579493134e-4 +
    z * (2.75573137070700676789e-6 + z * (-2.50507602534068634195e-8 + z * 1.58969099521155010221e-10)))));
}
function kernelCos(r: number): number {
  const z = r * r;
  return 1 - 0.5 * z + z * z * (4.16666666666666019037e-2 + z * (-1.38888888888741095749e-3 + z * (2.48015872894767294178e-5 +
    z * (-2.75573143513906633035e-7 + z * (2.08757232129817482790e-9 + z * -1.13596475577881948265e-11)))));
}

/** sin of x + `turn` quarter turns. */
function wave(x: number, turn: number): number {
  const k = round(x / (PI / 2));
  const r = x - k * PIO2_HI - k * PIO2_LO;
  const q = (((k + turn) % 4) + 4) % 4;
  return q === 0 ? kernelSin(r) : q === 1 ? kernelCos(r) : q === 2 ? -kernelSin(r) : -kernelCos(r);
}
const sin = (x: number) => (x === 0 ? x : wave(x, 0));
const cos = (x: number) => wave(x, 1);
const tan = (x: number) => (x === 0 ? x : wave(x, 0) / wave(x, 1));

function atan(x: number): number {
  if (x !== x || x === 0) return x;
  const a = abs(x);
  if (a > 1e18) return x < 0 ? -PI / 2 : PI / 2;
  // Halve the angle twice, then a short series: atan(a) = 4 atan(t).
  let t = a > 1 ? 1 / a : a;
  t /= 1 + sqrt(1 + t * t);
  t /= 1 + sqrt(1 + t * t);
  const z = t * t;
  let sum = 0;
  for (let n = 23; n >= 3; n -= 2) sum = z * ((n % 4 === 1 ? 1 : -1) / n + sum);
  let out = 4 * (t + t * sum);
  if (a > 1) out = PI / 2 - out;
  return x < 0 ? -out : out;
}

function atan2(y: number, x: number): number {
  if (x !== x || y !== y) return NaN;
  const down = y < 0 || Object.is(y, -0);
  if (y === 0) return x > 0 || Object.is(x, 0) ? y : down ? -PI : PI;
  if (x === 0) return down ? -PI / 2 : PI / 2;
  if (abs(x) === Infinity && abs(y) === Infinity) return (down ? -1 : 1) * (x > 0 ? PI / 4 : (3 * PI) / 4);
  const a = atan(y / x);
  return x > 0 ? a : down ? a - PI : a + PI;
}
const asin = (x: number) => (x === 0 ? x : atan2(x, sqrt((1 - x) * (1 + x))));
const acos = (x: number) => atan2(sqrt((1 - x) * (1 + x)), x);

const bits = new DataView(new ArrayBuffer(8));
/** 2 to a whole power, -1022 to 1023. */
const twoTo = (k: number) => {
  bits.setUint32(0, (k + 1023) << 20);
  bits.setUint32(4, 0);
  return bits.getFloat64(0);
};
const LN2_HI = 6.93147180369123816490e-1;
const LN2_LO = 1.90821492927058770002e-10;

function exp(x: number): number {
  if (x !== x) return x;
  if (x > 709) return Infinity;
  if (x < -708) return 0;
  const k = round(x / Math.LN2);
  const r = x - k * LN2_HI - k * LN2_LO;
  let sum = 1;
  for (let n = 13; n >= 1; n--) sum = 1 + (r * sum) / n;
  return sum * twoTo(k);
}

function hypot(...v: number[]): number {
  let sum = 0;
  for (const n of v) sum += n * n;
  return sqrt(sum);
}

export const sameMath = { sin, cos, tan, asin, acos, atan, atan2, exp, hypot };
Object.assign(Math, sameMath);
