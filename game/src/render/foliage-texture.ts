/** Leaves and needles, drawn once: a 2 x 1 sheet, hanging needles on the left and a spray of leaves on the right. */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import { seeded } from './rand.ts';

const S = 256;
let made: DataTexture | null = null;

export function foliageTexture(): DataTexture {
  if (made) return made;
  const canvas = document.createElement('canvas');
  canvas.width = S * 2;
  canvas.height = S;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  const next = seeded(8);
  c.lineCap = 'round';
  const shade = (from: number, to: number) => {
    const g = Math.round(from + (to - from) * next());
    return `rgb(${Math.round(g * 0.93)},${g},${Math.round(g * 0.8)})`;
  };
  // Needles: twigs falling from the top edge, wrapping at the sides.
  c.save();
  c.beginPath();
  c.rect(0, 0, S, S);
  c.clip();
  for (let i = 0; i < 120; i++) {
    const x = next() * S, length = S * (0.5 + 0.48 * next()), lean = (next() - 0.5) * 46;
    const late = i / 120;
    for (const wrap of [-S, 0, S])
      for (let t = 0; t < 1; t += 0.045) {
        const px = x + wrap + lean * t, py = t * length;
        const spike = 24 * (1 - t * 0.72);
        c.strokeStyle = shade(95 + 70 * late, 150 + 95 * late);
        c.lineWidth = 3.2;
        c.beginPath();
        c.moveTo(px - spike * 0.8, py + spike);
        c.lineTo(px, py);
        c.lineTo(px + spike * 0.8, py + spike);
        c.stroke();
      }
  }
  c.restore();
  // Leaves: thick in the middle, thinning outwards.
  for (let i = 0; i < 560; i++) {
    const a = next() * Math.PI * 2, r = Math.sqrt(next()) * S * 0.44;
    const x = S * 1.5 + Math.cos(a) * r, y = S * 0.5 + Math.sin(a) * r;
    c.fillStyle = shade(100 + (i / 560) * 80, 160 + (i / 560) * 95);
    c.save();
    c.translate(x, y);
    c.rotate(next() * 7);
    c.beginPath();
    c.ellipse(0, 0, 13, 6.5, 0, 0, 7);
    c.fill();
    c.restore();
  }
  const pixels = c.getImageData(0, 0, S * 2, S).data;
  const data = new Uint8Array(pixels);
  // Clear parts keep a leaf colour, so edges do not go black when seen small.
  for (let i = 0; i < data.length; i += 4)
    if (data[i + 3]! < 40) data.set([150, 162, 130, data[i + 3]!], i);
  made = new DataTexture(data, S * 2, S);
  made.colorSpace = SRGBColorSpace;
  made.flipY = true;
  made.generateMipmaps = true;
  made.magFilter = LinearFilter;
  made.minFilter = LinearMipmapLinearFilter;
  made.anisotropy = 4;
  made.needsUpdate = true;
  return made;
}
