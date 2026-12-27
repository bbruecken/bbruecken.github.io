/** Printed graphics for one rider: number plate, shroud stripes and the back of the jersey, on one small sheet. */
import { CanvasTexture, SRGBColorSpace, type Texture } from 'three';
import { solidTexture } from './shade.ts';

export interface Livery {
  /** 0xRRGGBB each. */
  plastic: number;
  trim: number;
  jersey: number;
  trousers: number;
  number: number;
  name: string;
  /** Ground of the number plate, if not white. */
  plate?: number;
}

const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;
const bright = (hex: number) => 0.3 * ((hex >> 16) & 255) + 0.59 * ((hex >> 8) & 255) + 0.11 * (hex & 255) > 140;

export function decalSheet(l: Livery): Texture {
  // Tests build bikes without a page to draw on.
  if (typeof document === 'undefined') return solidTexture(0, 0, 0, 0);
  const S = 512, H = S / 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const c = canvas.getContext('2d')!;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const text = (t: string, x: number, y: number, size: number, width: number, fill: string, edge?: string) => {
    c.font = `italic 900 ${size}px system-ui, "Arial Black", sans-serif`;
    c.fillStyle = fill;
    if (edge) {
      c.strokeStyle = edge;
      c.lineWidth = size * 0.14;
      c.lineJoin = 'round';
      c.strokeText(t, x, y, width);
    }
    c.fillText(t, x, y, width);
  };
  const number = String(l.number);

  // Number plate, top left.
  c.fillStyle = l.plate === undefined ? '#f4f2ec' : css(l.plate);
  c.fillRect(0, 0, H, H);
  c.fillStyle = css(l.plastic);
  c.fillRect(0, 0, H, 34);
  c.fillRect(0, H - 22, H, 22);
  text(number, H / 2, H / 2 + 8, 128, 170, l.plate === undefined || bright(l.plate) ? '#121315' : '#ffffff');

  // Shroud, bottom left: slashes that follow the bodywork, the rest clear.
  c.save();
  c.beginPath();
  c.rect(0, H, H, H);
  c.clip();
  const slash = (x: number, w: number, fill: string) => {
    c.fillStyle = fill;
    c.beginPath();
    c.moveTo(x, S);
    c.lineTo(x + w, S);
    c.lineTo(x + w + 120, H);
    c.lineTo(x + 120, H);
    c.fill();
  };
  slash(-50, 40, css(l.trim));
  slash(4, 12, '#101113');
  slash(176, 30, css(l.trim));
  text('MOTO', H * 0.5, H + H * 0.36, 46, 118, bright(l.plastic) ? '#101113' : '#ffffff');
  c.restore();

  // Back of the jersey, right.
  const light = bright(l.jersey);
  c.save();
  c.beginPath();
  c.rect(H, 0, H, S * 0.75);
  c.clip();
  c.fillStyle = css(l.trim);
  c.beginPath();
  c.moveTo(H, 250);
  c.lineTo(H + 128, 330);
  c.lineTo(S, 250);
  c.lineTo(S, 292);
  c.lineTo(H + 128, 372);
  c.lineTo(H, 292);
  c.fill();
  text(l.name.toUpperCase().slice(0, 12), H * 1.5, 70, 40, 190, light ? '#121315' : '#ffffff');
  text(number, H * 1.5, 180, 150, 200, light ? '#121315' : '#ffffff', light ? undefined : '#101113');
  c.restore();

  // Its front, below that: the maker's name and a small number over a thin line.
  const ink = light ? '#121315' : '#ffffff';
  text('MOTO', H * 1.5, 424, 50, 150, ink, light ? undefined : '#101113');
  c.fillStyle = css(l.trim);
  c.fillRect(H * 1.5 - 70, 456, 140, 5);
  text(number, H * 1.5 + 74, 486, 34, 60, ink);

  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
