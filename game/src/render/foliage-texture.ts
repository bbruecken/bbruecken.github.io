/**
 * Leaves, needles and bark, drawn once: one sheet with a spruce branch from above on the left (root at the
 * bottom), a leafy twig in the middle and a strip of bark on the right.
 */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import { seeded } from './rand.ts';

const W = 1024, H = 512;
/** u0, v0, u1, v1 of each picture. */
export const NEEDLES = [0.004, 0.004, 0.41, 0.996] as const;
export const LEAVES = [0.424, 0.004, 0.888, 0.996] as const;
export const BARK = [0.905, 0.02, 0.995, 0.98] as const;
let made: DataTexture | null = null;

export function foliageTexture(): DataTexture {
  if (made) return made;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  const next = seeded(8);
  c.lineCap = 'round';
  /** A grey leaf green; the tint of each tree does the rest. `sun` pulls it to yellow. */
  const shade = (g: number, sun = 0) => `rgb(${Math.round(g * (0.9 + sun * 0.14))},${Math.round(g)},${Math.round(g * (0.78 - sun * 0.2))})`;
  const line = (x0: number, y0: number, x1: number, y1: number, wide: number, colour: string) => {
    c.strokeStyle = colour;
    c.lineWidth = wide;
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
    c.stroke();
  };

  // ---- A branch of needles: side twigs swept forward, longest a third of the way out ----
  const mid = 208, root = 506, tip = 14;
  const twig = (x: number, y: number, angle: number, length: number, bright: number) => {
    const dx = Math.sin(angle), dy = -Math.cos(angle), n = Math.ceil(length / 3.6);
    line(x, y, x + dx * length * 0.9, y + dy * length * 0.9, 2.6, 'rgb(118,96,76)');
    for (let i = 0; i <= n; i++) {
      const t = i / n, px = x + dx * length * t, py = y + dy * length * t, l = (13 - 5 * t) * (0.7 + 0.6 * next());
      for (const s of [-1, 1]) {
        const a = angle + s * (0.8 - 0.3 * t + (next() - 0.5) * 0.3);
        line(px, py, px + Math.sin(a) * l, py - Math.cos(a) * l, 1.9, shade((bright + 45 * t) * (0.78 + 0.44 * next()), 0.5 * t));
      }
    }
  };
  // Darker twigs beneath, then the bright ones on top.
  for (const [pass, bright] of [[0, 92], [1, 136]] as const)
    for (let i = 0; i < 12; i++) {
      const t = (i + 0.5 * pass) / 12, y = root + (tip - root) * t * 0.93;
      const long = 192 * Math.sin(Math.min(1, t * 2.4 + 0.2) * Math.PI * 0.5) * (1 - t) ** 0.72 * (0.62 + 0.55 * next());
      for (const s of [-1, 1]) twig(mid, y, s * (0.86 - 0.36 * t + (next() - 0.5) * 0.2), long, bright * (0.85 + 0.3 * next()));
    }
  line(mid, root + 6, mid, tip + 60, 5, 'rgb(112,90,70)');
  twig(mid, tip + 78, 0, 66, 150);

  // ---- A leafy twig: branching stems, leaves in a loose fan with gaps between ----
  c.save();
  c.beginPath();
  c.rect(LEAVES[0] * W + 2, 0, (LEAVES[2] - LEAVES[0]) * W - 4, H);
  c.clip();
  const cx = ((LEAVES[0] + LEAVES[2]) / 2) * W, cy = H / 2;
  const leaf = (x: number, y: number, turn: number, size: number, g: number, sun: number) => {
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    // Seen more or less from the side.
    c.scale(1, 0.55 + 0.45 * next());
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(size * 0.35, -size * 0.42, size, 0);
    c.quadraticCurveTo(size * 0.35, size * 0.42, 0, 0);
    c.fillStyle = shade(g, sun);
    c.fill();
    // One half of a leaf always catches less light.
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(size * 0.35, size * 0.42, size, 0);
    c.fillStyle = shade(g * 0.8, sun);
    c.fill();
    c.restore();
  };
  const arms = 15;
  for (const [pass, bright] of [[0, 96], [1, 124], [2, 160]] as const)
    for (let i = 0; i < arms; i++) {
      const a = (i / arms) * Math.PI * 2 + next() * 0.5 + pass, reach = (176 + 54 * next()) * (1 - 0.16 * pass);
      let x = cx, y = cy, h = a;
      const steps = 11;
      for (let k = 0; k < steps; k++) {
        h += (next() - 0.5) * 0.55;
        const nx = x + Math.cos(h) * (reach / steps), ny = y + Math.sin(h) * (reach / steps);
        line(x, y, nx, ny, 3.2 - k * 0.2, 'rgb(104,86,66)');
        x = nx;
        y = ny;
        if (k > 1) for (const s of [-1, 1])
          leaf(x, y, h + s * (0.5 + 0.6 * next()), 24 + 13 * next(), bright * (0.76 + 0.46 * next()) * (0.86 + 0.02 * k), next() * 0.8);
      }
      leaf(x, y, h, 30, bright * 1.15, 0.5);
    }
  c.restore();

  // ---- Bark: long plates with dark cracks between ----
  const bx = Math.floor(0.896 * W);
  c.fillStyle = 'rgb(128,128,126)';
  c.fillRect(bx, 0, W - bx, H);
  for (let i = 0; i < 520; i++) {
    const x = bx + next() * (W - bx), y = next() * H, l = 14 + 50 * next(), g = Math.round(i % 3 ? 70 + 40 * next() : 150 + 50 * next());
    for (const wrap of [-H, 0, H]) line(x, y + wrap, x + (next() - 0.5) * 5, y + wrap + l, 1 + 2.4 * next(), `rgb(${g},${g},${g})`);
  }

  const data = new Uint8Array(c.getImageData(0, 0, W, H).data);
  // Clear parts keep a leaf colour, so edges do not go black when seen small.
  for (let i = 0; i < data.length; i += 4)
    if (data[i + 3]! < 40) data.set([112, 124, 94, data[i + 3]!], i);
  // Rows from the bottom up, as the pictures of leaves are used.
  for (let y = 0; y < H / 2; y++) {
    const a = y * W * 4, b = (H - 1 - y) * W * 4, row = data.slice(a, a + W * 4);
    data.copyWithin(a, b, b + W * 4);
    data.set(row, b);
  }
  made = new DataTexture(data, W, H);
  made.colorSpace = SRGBColorSpace;
  made.generateMipmaps = true;
  made.magFilter = LinearFilter;
  made.minFilter = LinearMipmapLinearFilter;
  made.anisotropy = 4;
  made.needsUpdate = true;
  return made;
}
