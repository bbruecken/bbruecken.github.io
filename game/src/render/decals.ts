/** Printed graphics for one rider: number plates, stickers, seat cover, tire walls and the back of the jersey, on one small sheet. */
import { CanvasTexture, SRGBColorSpace, type Texture } from 'three';
import { solidTexture } from './shade.ts';
import { paintPad, paintSeat, paintSide, paintSticker, paintWall } from './stickers.ts';
import { STOCK, type Style } from './style.ts';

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
  /** What of the bike is not stock. */
  style?: Partial<Style>;
}

const WIDE = 1024, HIGH = 768;
/** Part of the sheet: left, top, width and height in its pixels. */
export type Page = readonly [x: number, y: number, w: number, h: number];
export const SHEET = {
  plate: [0, 0, 256, 256], side: [0, 256, 256, 256], jersey: [256, 0, 256, 512], seat: [0, 512, 512, 160], pad: [0, 672, 256, 64],
  shroudLeft: [512, 0, 512, 360], shroudRight: [512, 360, 512, 360], strip: [512, 720, 512, 48],
} as const satisfies Record<string, Page>;
/** A place on a page as the texture has it; `u` to the right and `v` up, 0 to 1. Kept off its edges, or the next page would show. */
export function onPage([x, y, w, h]: Page, u: number, v: number): [number, number] {
  const px = Math.min(w - 1.5, Math.max(1.5, u * w)), py = Math.min(h - 1.5, Math.max(1.5, (1 - v) * h));
  return [(x + px) / WIDE, 1 - (y + py) / HIGH];
}

export const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;
export const bright = (hex: number) => 0.3 * ((hex >> 16) & 255) + 0.59 * ((hex >> 8) & 255) + 0.11 * (hex & 255) > 140;

export function decalSheet(l: Livery): Texture {
  // Tests build bikes without a page to draw on.
  if (typeof document === 'undefined') return solidTexture(0, 0, 0, 0);
  const S = 512, H = S / 2, style = { ...STOCK, ...l.style };
  const canvas = document.createElement('canvas');
  canvas.width = WIDE;
  canvas.height = HIGH;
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

  /** Draws on one page only, from its corner. */
  const page = ([x, y, w, h]: Page, draw: (c: CanvasRenderingContext2D) => void) => {
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    c.translate(x, y);
    draw(c);
    c.restore();
  };
  page(SHEET.side, (c) => {
    c.fillStyle = l.plate === undefined ? '#f4f2ec' : css(l.plate);
    c.fillRect(0, 0, H, H);
    paintSide(c, style.stickers, l);
    text(number, H / 2, 119, 92, 112, l.plate === undefined || bright(l.plate) ? '#121315' : '#ffffff');
  });
  // The front of the bike is to the left on its left side; the other side is the same picture turned over, but for its letters.
  for (const [at, flip] of [[SHEET.shroudLeft, false], [SHEET.shroudRight, true]] as const)
    page(at, (c) => {
      c.scale(at[2] / H, at[3] / H);
      paintSticker(c, style.stickers, l, flip, () => text('MOTO', H * 0.5, H * 0.36, 46, 118, bright(l.plastic) ? '#101113' : '#ffffff'));
    });
  page(SHEET.seat, (c) => paintSeat(c, style, l, SHEET.seat[2], SHEET.seat[3]));
  page(SHEET.strip, (c) => paintWall(c, style, SHEET.strip[2], SHEET.strip[3]));
  page(SHEET.pad, (c) => paintPad(c, l, SHEET.pad[2], SHEET.pad[3]));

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
