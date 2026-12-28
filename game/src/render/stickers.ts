/** The designs printed on a bike: stickers, seat covers and tire walls. Drawn from scratch, a page of the sheet at a time. */
import { bright, css, type Livery } from './decals.ts';
import { seeded } from './rand.ts';
import type { Digits, StickerDesign, Style } from './style.ts';

type Pen = CanvasRenderingContext2D;
type XY = readonly [number, number];
const DARK = '#101113', WHITE = '#f4f2ec';

function shape(c: Pen, points: readonly XY[], fill: string, edge?: string, wide = 5): void {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  if (edge) {
    c.strokeStyle = edge;
    c.lineWidth = wide;
    c.lineJoin = 'round';
    c.stroke();
  }
  c.fillStyle = fill;
  c.fill();
}

/** Tongues of fire that lick to the right from x = 0, about `y` high in the middle. */
function flames(c: Pen, y: number, long: number, high: number): void {
  for (const [k, fill] of [[1, '#c8181a'], [0.8, '#f0661a'], [0.55, '#f9c22e']] as const) {
    c.fillStyle = fill;
    c.beginPath();
    c.moveTo(-10, y - high * 0.62 * k);
    const tips: readonly XY[] = [[0.72, -0.72], [1, -0.28], [0.66, 0.12], [0.92, 0.46], [0.5, 0.9]];
    let [px, py] = [-10, y - high * 0.62 * k];
    for (const [tx, ty] of tips) {
      const x = tx * long * k, top = y + ty * high * k, notch = 0.24 * long * k, next = top + 0.2 * high * k;
      c.bezierCurveTo(px + (x - px) * 0.45, py - high * 0.1, x * 0.7, top + high * 0.1, x, top);
      c.bezierCurveTo(x * 0.75, top + high * 0.16 * k, notch * 1.4, next - high * 0.1 * k, notch, next);
      [px, py] = [notch, next];
    }
    c.lineTo(-10, y + high * 1.1 * k);
    c.fill();
  }
}

const bolt = (x: number, y: number, k: number): XY[] =>
  ([[0, 14], [58, 0], [50, 17], [112, 6], [98, 25], [176, 18], [84, 52], [92, 35], [30, 48], [44, 29]] as const).map(([a, b]) => [x + a * k, y + b * k]);

/** On a shroud, 256 by 256 with the front of the bike to the left. `flip`: turned over. `name` writes the maker's name where there is room for it. */
export function paintSticker(c: Pen, design: StickerDesign, l: Livery, flip: boolean, name: () => void): void {
  const trim = css(l.trim);
  if (design === 'slashes') {
    const slash = (x: number, w: number, fill: string) => shape(c, [[x, 256], [x + w, 256], [x + w + 120, 0], [x + 120, 0]], fill);
    slash(-50, 40, trim);
    slash(4, 12, DARK);
    slash(176, 30, trim);
    return name();
  }
  c.save();
  if (flip) {
    c.translate(256, 0);
    c.scale(-1, 1);
  }
  if (design === 'bolts') {
    const ink = bright(l.plastic) ? DARK : WHITE, light = Math.abs((l.trim & 255) - (l.plastic & 255)) + Math.abs((l.trim >> 16) - (l.plastic >> 16)) > 80 ? trim : ink;
    shape(c, bolt(44, 62, 1.12), light, DARK, 9);
    shape(c, bolt(36, 138, 0.6), light, DARK, 7);
    shape(c, bolt(56, 186, 0.42), light, DARK, 6);
  } else if (design === 'retro') {
    // Three bands that sweep up from the point of the shroud and back along its top.
    c.lineWidth = 17;
    for (const [i, fill] of ['#7a2b1c', '#d9622b', '#f2b441', WHITE].entries()) {
      c.strokeStyle = fill;
      c.beginPath();
      c.moveTo(52 + i * 15, 262);
      c.bezierCurveTo(62 + i * 14, 150 + i * 10, 120 + i * 12, 78 + i * 15, 262, 50 + i * 16);
      c.stroke();
    }
  } else if (design === 'flames') {
    flames(c, 118, 236, 74);
  } else if (design === 'shark') {
    // A grin along the front edge, an eye over it and gills behind.
    c.fillStyle = '#8f1118';
    c.beginPath();
    c.moveTo(6, 104);
    c.quadraticCurveTo(92, 156, 186, 104);
    c.quadraticCurveTo(150, 196, 78, 214);
    c.quadraticCurveTo(26, 180, 6, 104);
    c.fill();
    c.strokeStyle = DARK;
    c.lineWidth = 5;
    c.stroke();
    const upper = (t: number): XY => [6 + 180 * t, 104 + 104 * t * (1 - t)], lower = (t: number): XY => [40 + 126 * t, 198 + 12 * Math.sin(t * 3) - 72 * t * t];
    for (let i = 0; i < 8; i++) {
      const [a, b, m] = [upper(i / 8), upper((i + 1) / 8), upper((i + 0.5) / 8)];
      shape(c, [a, b, [m[0] - 2, m[1] + 27]], '#fbfaf4', DARK, 3);
    }
    for (let i = 0; i < 6; i++) {
      const [a, b, m] = [lower(i / 6), lower((i + 1) / 6), lower((i + 0.5) / 6)];
      shape(c, [a, b, [m[0] + 1, m[1] - 23]], '#fbfaf4', DARK, 3);
    }
    shape(c, [[98, 66], [150, 72], [132, 92], [106, 88]], '#fbfaf4', DARK, 7);
    c.fillStyle = DARK;
    c.beginPath();
    c.arc(121, 80, 7.5, 0, 7);
    c.fill();
    c.lineWidth = 6;
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.moveTo(196 + i * 14, 66 - i);
      c.quadraticCurveTo(184 + i * 14, 84, 194 + i * 13, 108 - i * 7);
      c.stroke();
    }
  } else if (design === 'pixels') {
    const next = seeded(7), tones = [trim, trim, DARK, bright(l.plastic) ? '#ffffff' : '#9aa3ad'];
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const chance = next(), tone = tones[Math.floor(next() * tones.length)]!;
        if (chance > 1.05 - x / 13) continue;
        c.fillStyle = tone;
        c.fillRect(256 - x * 16 - 16, y * 16, 16.5, 16.5);
      }
  } else if (design === 'topo') {
    contours(c, bright(l.plastic) ? 'rgba(16,17,19,0.75)' : 'rgba(255,255,255,0.75)', trim);
  } else if (design === 'camo') {
    camo(c, 256, 256, ['#4d5a34', '#2c3324', '#8a7a52'], 11);
  } else if (design === 'checks') {
    flag(c, 256, 256, 22);
  } else if (design === 'shards') {
    shards(c, 256, 256, l);
  }
  c.restore();
}

/** Lines of equal height round a few hills, every fourth one in the second color. */
function contours(c: Pen, ink: string, strong: string): void {
  const hill = (x: number, y: number) => 0.9 * Math.exp(-(((x - 80) / 62) ** 2) - ((y - 90) / 50) ** 2) + 0.8 * Math.exp(-(((x - 196) / 60) ** 2) - ((y - 60) / 46) ** 2)
    + 0.7 * Math.exp(-(((x - 130) / 70) ** 2) - ((y - 200) / 44) ** 2);
  const step = 6, n = Math.ceil(256 / step);
  for (let k = 1; k < 13; k++) {
    const level = k * 0.075;
    c.strokeStyle = k % 4 === 0 ? strong : ink;
    c.lineWidth = k % 4 === 0 ? 4 : 2;
    c.beginPath();
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const [x, y] = [i * step, j * step], corners: readonly XY[] = [[x, y], [x + step, y], [x + step, y + step], [x, y + step]];
        const cuts: XY[] = [];
        corners.forEach(([ax, ay], m) => {
          const [bx, by] = corners[(m + 1) % 4]!, a = hill(ax, ay) - level, b = hill(bx, by) - level;
          if (a * b < 0) cuts.push([ax + ((bx - ax) * a) / (a - b), ay + ((by - ay) * a) / (a - b)]);
        });
        for (let m = 0; m + 1 < cuts.length; m += 2) {
          c.moveTo(...(cuts[m] as [number, number]));
          c.lineTo(...(cuts[m + 1] as [number, number]));
        }
      }
    c.stroke();
  }
}

/** Angular patches that lie over each other. */
function camo(c: Pen, w: number, h: number, tones: readonly string[], seed: number): void {
  const next = seeded(seed);
  c.fillStyle = tones[0]!;
  c.fillRect(0, 0, w, h);
  const many = Math.round((w * h) / 2100);
  for (let i = 0; i < many; i++) {
    const x = next() * w, y = next() * h, r = 16 + 26 * next(), turn = next() * 6;
    shape(c, Array.from({ length: 7 }, (_, k): XY => {
      const a = turn + (k / 7) * Math.PI * 2, q = r * (0.45 + 0.75 * next());
      return [x + Math.cos(a) * q * 1.5, y + Math.sin(a) * q * 0.75];
    }), tones[1 + (i % (tones.length - 1))]!);
  }
}

/** A checkered flag in the wind, gone at the front and whole at the back. */
function flag(c: Pen, w: number, h: number, cell: number): void {
  for (let i = 0; i < w / cell; i++)
    for (let j = -2; j < h / cell + 2; j++) {
      const at = (a: number, b: number): XY => [a * cell, b * cell + 13 * Math.sin((a * cell) / 38)], k = Math.min(1, (i * cell) / (w * 0.42));
      if (k <= 0.12) continue;
      c.globalAlpha = k;
      shape(c, [at(i, j), at(i + 1.03, j), at(i + 1.03, j + 1.03), at(i, j + 1.03)], (i + j) % 2 === 0 ? DARK : WHITE);
    }
  c.globalAlpha = 1;
}

/** Splinters of the bike's own two colors, lighter and darker, that point forward. */
function shards(c: Pen, w: number, h: number, l: Livery): void {
  const next = seeded(23), tones = [css(l.trim), css(l.trim), DARK, 'rgba(255,255,255,0.55)', 'rgba(0,0,0,0.35)'];
  for (let i = 0; i < 26; i++) {
    const x = w * (0.1 + 1.0 * next()), y = h * next(), long = w * (0.2 + 0.4 * next()), wide = h * (0.04 + 0.1 * next()), up = h * (next() - 0.5) * 0.35;
    shape(c, [[x - long, y + up], [x, y - wide], [x + long * 0.25, y + wide * 0.6]], tones[Math.floor(next() * tones.length)]!);
  }
}

/** The ground of a number plate. */
export function paintPlate(c: Pen, ground: string, weave: boolean, w: number, h: number): void {
  c.fillStyle = ground;
  c.fillRect(0, 0, w, h);
  if (!weave) return;
  // Bundles of fiber, over and under.
  for (let y = 0; y < h / 8; y++)
    for (let x = 0; x < w / 8; x++) {
      const over = (x + y) % 4 < 2;
      c.fillStyle = over ? 'rgba(255,255,255,0.13)' : 'rgba(0,0,0,0.4)';
      c.fillRect(x * 8, y * 8, 8, 8);
      c.fillStyle = 'rgba(255,255,255,0.07)';
      c.fillRect(x * 8, y * 8 + (over ? 1 : 5), 8, 2);
    }
}

/** The race number in another hand than the usual one. `ground` is what is under it. */
export function paintDigits(c: Pen, digits: Digits, t: string, x: number, y: number, size: number, width: number, ink: string, ground: string, accent: string): void {
  const upright = `900 ${size}px "Arial Black", Impact, system-ui, sans-serif`, slanted = `italic ${upright}`;
  c.save();
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = digits === 'block' ? 'miter' : 'round';
  c.miterLimit = 2;
  c.font = digits === 'shadow' ? slanted : upright;
  c.fillStyle = c.strokeStyle = ink;
  if (digits === 'block') {
    // Fat slabs with a line cut round them.
    c.lineWidth = size * 0.2;
    c.strokeText(t, x, y, width * 0.94);
    c.strokeStyle = ground;
    c.lineWidth = size * 0.09;
    c.strokeText(t, x, y, width * 0.94);
    c.fillText(t, x, y, width * 0.94);
  } else if (digits === 'outline') {
    c.shadowColor = accent;
    c.shadowBlur = size * 0.16;
    c.strokeStyle = accent;
    c.lineWidth = size * 0.27;
    c.strokeText(t, x, y, width);
    c.shadowBlur = 0;
    c.strokeStyle = ink;
    c.lineWidth = size * 0.17;
    c.strokeText(t, x, y, width);
    c.fillStyle = ground;
    c.fillText(t, x, y, width);
  } else if (digits === 'stencil') {
    c.fillText(t, x, y, width);
    // The bridges that hold a stencil together.
    const full = Math.min(width, c.measureText(t).width), each = full / t.length;
    c.fillStyle = ground;
    for (let i = 0; i < t.length; i++) c.fillRect(x - full / 2 + (i + 0.5) * each - size * 0.035, y - size * 0.6, size * 0.07, size * 1.2);
  } else {
    c.fillStyle = accent;
    for (let i = 8; i > 0; i--) c.fillText(t, x + i * size * 0.011, y + i * size * 0.011, width);
    c.strokeStyle = ground;
    c.lineWidth = size * 0.05;
    c.strokeText(t, x, y, width);
    c.fillStyle = ink;
    c.fillText(t, x, y, width);
  }
  c.restore();
}

/** One side of the helmet: the brow to the left, the middle of the back to the right. */
export function paintHelmet(c: Pen, s: Style, l: Livery, w: number, h: number): void {
  const mark = css(s.helmetMark ?? l.trim);
  if (s.helmetPrint === 'checks') {
    for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) {
      c.fillStyle = (i + j) % 2 ? DARK : WHITE;
      c.fillRect((i * w) / 16, h * 0.2 + j * h * 0.1, w / 16 + 0.5, h * 0.1 + 0.5);
    }
  } else if (s.helmetPrint === 'stripe') {
    shape(c, [[w * 0.2, h * 0.36], [w, h * 0.16], [w, h * 0.32], [w * 0.3, h * 0.44]], mark);
    shape(c, [[w * 0.34, h * 0.5], [w, h * 0.38], [w, h * 0.45], [w * 0.38, h * 0.55]], DARK);
  }
}

/** Both fenders, seen from above: the tip is up, where it is bolted on is down. */
export function paintFender(c: Pen, s: Style, l: Livery, w: number, h: number): void {
  if (s.stickers === 'camo') camo(c, w, h, ['#4d5a34', '#2c3324', '#8a7a52'], 19);
  else if (s.stickers === 'shards') {
    c.save();
    c.translate(0, h);
    c.rotate(-Math.PI / 2);
    shards(c, h, w, l);
    c.restore();
  } else if (s.stickers === 'checks') {
    for (let i = 0; i < 12; i++) for (let j = 0; j < 3; j++) {
      c.fillStyle = (i + j) % 2 ? DARK : WHITE;
      c.fillRect((i * w) / 12, h * 0.12 + (j * w) / 12, w / 12 + 0.5, w / 12 + 0.5);
    }
  }
  if (s.fender === 'retro') {
    c.fillStyle = css(l.trim);
    for (const x of [-1, 1]) c.fillRect(w / 2 + x * 20 - 9, 0, 18, h);
  }
}

/** Round the number on a side plate, the same on both sides of it. */
export function paintSide(c: Pen, design: StickerDesign, l: Livery): void {
  const trim = css(l.plastic), both = (draw: () => void) => {
    draw();
    c.save();
    c.translate(256, 0);
    c.scale(-1, 1);
    draw();
    c.restore();
  };
  if (design === 'bolts') both(() => shape(c, [[14, 62], [52, 62], [36, 92], [56, 92], [8, 146], [24, 106], [4, 106]], trim));
  else if (design === 'retro') both(() => ['#7a2b1c', '#d9622b', '#f2b441'].forEach((fill, i) => shape(c, [[0, 128 + i * 15], [0, 143 + i * 15], [128, 187 + i * 15], [128, 172 + i * 15]], fill)));
  else if (design === 'flames') both(() => {
    c.save();
    c.translate(0, 124);
    flames(c, 0, 62, 62);
    c.restore();
  });
  else if (design === 'shark') both(() => {
    for (let i = 0; i < 5; i++) shape(c, [[i * 26, 170], [i * 26 + 26, 170], [i * 26 + 13, 146]], '#8f1118');
    c.fillStyle = '#8f1118';
    c.fillRect(0, 169, 130, 60);
  });
  else if (design === 'pixels') {
    const next = seeded(3);
    both(() => {
      for (let y = 0; y < 16; y++) for (let x = 0; x < 5; x++) if (next() > 0.3 + x / 6) {
        c.fillStyle = next() < 0.6 ? trim : DARK;
        c.fillRect(x * 13, y * 13 + 26, 13.4, 13.4);
      }
    });
  } else if (design === 'camo') both(() => {
    c.save();
    c.beginPath();
    c.rect(0, 0, 58, 256);
    c.clip();
    camo(c, 64, 256, ['#4d5a34', '#2c3324', '#8a7a52'], 5);
    c.restore();
  });
  else if (design === 'checks') both(() => {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 18; j++) {
      c.fillStyle = (i + j) % 2 ? DARK : WHITE;
      c.fillRect(i * 14, j * 14, 14.4, 14.4);
    }
  });
  else if (design === 'shards') both(() => {
    for (let i = 0; i < 6; i++) shape(c, [[0, 40 + i * 30], [0, 58 + i * 30], [58 - (i % 3) * 12, 30 + i * 30]], i % 2 ? trim : DARK);
  });
}

/** From above, the front to the right. */
export function paintSeat(c: Pen, s: Style, l: Livery, w: number, h: number): void {
  const mark = css(s.seatMark), mid = h / 2;
  if (s.seat === 'plain') {
    c.fillStyle = css(l.trim);
    for (let i = 0; i < 7; i++) c.fillRect(364 - i * 41.5, mid - 47 - i, 5, 94 + 2 * i);
    return;
  }
  c.fillStyle = css(s.seatColor);
  c.fillRect(0, 0, w, h);
  c.fillStyle = c.strokeStyle = mark;
  if (s.seat === 'panel') {
    // The part that is sat on, in another cloth.
    shape(c, [[40, mid - 44], [330, mid - 40], [392, mid - 18], [392, mid + 18], [330, mid + 40], [40, mid + 44]], mark, mark, 8);
  } else if (s.seat === 'stripe') {
    for (const [y, t] of [[-14, 14], [14, 14], [-46, 4], [46, 4]] as const) c.fillRect(0, mid + y - t / 2, w, t);
  } else if (s.seat === 'pleats') {
    for (let x = 14; x < 390; x += 30) c.fillRect(x, 0, 11, h);
  } else if (s.seat === 'checks') {
    for (let x = 0; x < w / 20; x++) for (let y = 0; y < h / 20; y++) if ((x + y) % 2) c.fillRect(x * 20, y * 20, 20, 20);
  } else if (s.seat === 'camo') {
    camo(c, w, h, [css(s.seatColor), mark, '#23261c'], 31);
  } else if (s.seat === 'splatter') {
    // Drops flung from somewhere: big ones with little ones round them.
    const next = seeded(43), paints = [mark, '#c6f21a', '#ff4f9a', '#18c8ff'];
    for (let i = 0; i < 30; i++) {
      const x = next() * w, y = next() * h, r = 4 + 10 * next();
      c.fillStyle = paints[i % paints.length]!;
      for (let k = 0; k < 9; k++) {
        const a = next() * 7, far = k ? r * (0.8 + 1.8 * next()) : 0;
        c.beginPath();
        c.arc(x + Math.cos(a) * far, y + Math.sin(a) * far, k ? r * (0.12 + 0.25 * next()) : r, 0, 7);
        c.fill();
      }
    }
  } else if (s.seat === 'tiger') {
    const next = seeded(5);
    for (let i = 0; i < 17; i++)
      for (const side of [0, 1]) {
        const x = i * 31 + 12 * next(), wide = 10 + 9 * next(), deep = 52 + 38 * next(), slant = 20 * next() - 4, y = (d: number) => (side ? h - d : d);
        c.beginPath();
        c.moveTo(x, y(0));
        c.quadraticCurveTo(x + slant * 0.2, y(deep * 0.5), x + slant + 14, y(deep));
        c.quadraticCurveTo(x + wide + slant * 0.5, y(deep * 0.55), x + wide, y(0));
        c.fill();
      }
  } else {
    c.lineWidth = 2.6;
    c.setLineDash([8, 6]);
    for (const y of [-38, -30, 30, 38]) {
      c.beginPath();
      c.moveTo(0, mid + y);
      c.lineTo(w, mid + y);
      c.stroke();
    }
    for (let x = 46; x < 420; x += 44) {
      c.beginPath();
      c.moveTo(x, mid - 30);
      c.lineTo(x, mid + 30);
      c.stroke();
    }
    c.setLineDash([]);
  }
}

/** A third of the way round a tire, the tread at the top. */
export function paintWall(c: Pen, s: Style, w: number, h: number): void {
  c.fillStyle = css(s.wallColor);
  if (s.wall === 'line') c.fillRect(0, h * 0.34, w, h * 0.27);
  else if (s.wall === 'gum') {
    c.fillRect(0, h * 0.1, w, h * 0.9);
    c.fillStyle = 'rgba(40,24,10,0.3)';
    c.fillRect(0, h * 0.56, w, h * 0.06);
  } else if (s.wall === 'checks') {
    for (let x = 0; x < 48; x++) c.fillRect((x * w) / 48, h * (x % 2 ? 0.22 : 0.48), w / 48, h * 0.26);
  } else if (s.wall === 'letters') {
    // Drawn narrow: the page is stretched along the tire.
    c.font = '900 44px system-ui, "Arial Black", sans-serif';
    c.scale(0.5, 1);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('MOTO CROSS', w * 0.72, h * 0.52, w * 0.9);
    for (let i = 0; i < 3; i++) c.fillRect(w * 1.42 + i * 60, h * 0.36, 42, h * 0.3);
  }
}

export function paintPad(c: Pen, l: Livery, w: number, h: number): void {
  const ink = bright(l.plastic) ? DARK : '#ffffff';
  c.fillStyle = css(l.plastic);
  c.fillRect(0, 0, w, h);
  c.font = 'italic 900 34px system-ui, "Arial Black", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = ink;
  c.fillText('MOTO', w / 2, h / 2, w * 0.6);
}
