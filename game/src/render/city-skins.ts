/** What the built things of a city are made of: one picture for each material, in layers of one texture. */
import {
  DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, MeshLambertMaterial, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType, Color,
} from 'three';
import { fbm2, hash2 } from './rand.ts';
import { decorate, type Shared } from './shade.ts';
import type { Look } from './theme.ts';

const SIZE = 256;

/** Layers. Those marked "bay" hold one window's width and one floor; the rest repeat every so many metres. */
export const SKIN = {
  concrete: 0, brickBay: 1, plasterBay: 2, officeBay: 3, shopBay: 4, garageBay: 5, ribs: 6, planks: 7, roof: 8, paint: 9, soil: 10, grooves: 11, shutterBay: 12, names: 13, wares: 14,
} as const;
export type Skin = keyof typeof SKIN;
/** Metres one repeat covers. Bays are fitted to the wall instead. */
export const REPEAT: Record<Skin, number> = {
  concrete: 3, brickBay: 1, plasterBay: 1, officeBay: 1, shopBay: 1, garageBay: 1, ribs: 1.6, planks: 1, roof: 5, paint: 3, soil: 2, grooves: 2, shutterBay: 1, names: 1, wares: 1,
};

type Rect = readonly [x: number, y: number, w: number, h: number];
interface Sheet { c: CanvasRenderingContext2D; glass: Rect[] }


/** Bricks in courses, light enough to be tinted. */
function bricks({ c }: Sheet): void {
  c.fillStyle = '#b9b0a4';
  c.fillRect(0, 0, SIZE, SIZE);
  const rows = 32, across = 12;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < across; i++) {
      const l = 198 + 44 * hash2(i, j, 5);
      c.fillStyle = `rgb(${l},${l * 0.97},${l * 0.93})`;
      const w = SIZE / across, x = (i + (j % 2) / 2) * w;
      for (const wrap of [0, -SIZE]) c.fillRect(x + wrap + 0.7, j * 8 + 0.8, w - 1.4, 6.4);
    }
}

/** A window with its frame, sill and the shadow of the wall above it. */
function pane(s: Sheet, [x, y, w, h]: Rect, frame: string, bars = 1, sill = true): void {
  const { c } = s;
  c.fillStyle = 'rgba(0,0,0,.35)';
  c.fillRect(x - 5, y - 5, w + 10, h + 8);
  c.fillStyle = frame;
  c.fillRect(x - 3, y - 2, w + 6, h + 5);
  const g = c.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#141b22');
  g.addColorStop(0.35, '#2b3740');
  g.addColorStop(1, '#3a4650');
  c.fillStyle = g;
  c.fillRect(x, y, w, h);
  c.fillStyle = frame;
  for (let i = 1; i <= bars; i++) c.fillRect(x + (w * i) / (bars + 1) - 2, y, 4, h);
  s.glass.push([x, y, w, h]);
  if (sill) {
    c.fillStyle = '#efece4';
    c.fillRect(x - 9, y + h + 3, w + 18, 7);
    c.fillStyle = 'rgba(0,0,0,.28)';
    c.fillRect(x - 9, y + h + 10, w + 18, 4);
  }
}

type Box = (colour: string, ...rects: Rect[]) => void;
/** `n` things in a row, `step` apart. */
const row = (n: number, x: number, y: number, w: number, h: number, step: number): Rect[] => Array.from({ length: n }, (_, i) => [x + i * step, y, w, h] as const);
/** Hanging lamps with their glow. */
function lamps(round: Box, box: Box, ...at: number[]): void {
  for (const x of at) {
    box('#1a1714', [x - 0.5, 0, 1, 9]);
    round('rgba(255,214,140,.22)', [x, 14, 15, 11]);
    round('#1a1714', [x, 10, 5, 2.5]);
    round('#ffe9b8', [x, 12, 3, 1.6]);
  }
}
/** What is on the board of each shop, and what stands behind its window, in a picture 128 wide and 64 high. */
const SHOPS: readonly (readonly [name: string, fill: (box: Box, round: Box) => void])[] = [
  ['BAKERY', (box, round) => {
    box('#5a3d22', [8, 14, 112, 2], [8, 27, 112, 2]);
    round('#c98a45', ...row(8, 17, 11.5, 5.5, 3, 13.4));
    round('#dba864', ...row(10, 15, 24.5, 4, 2.8, 11));
    box('#d9cdb8', [6, 42, 116, 3]);
    box('#7a5a3a', [8, 45, 112, 19]);
    round('#e0b070', ...row(9, 15, 39.5, 5, 2.8, 12.2));
    lamps(round, box, 32, 96);
  }],
  ['MOTO PARTS', (box, round) => {
    box('#6f7478', [6, 16, 48, 2], [6, 30, 48, 2]);
    for (const [i, colour] of ['#b32a22', '#d9d6cf', '#2458a8', '#d98a1c'].entries()) {
      round(colour, [12 + i * 12, 11.5, 4.6, 4.4], [12 + i * 12, 25.5, 4.6, 4.4]);
      box('#15171a', [12 + i * 12, 10, 4.5, 3], [12 + i * 12, 24, 4.5, 3]);
    }
    // A bike on a stand in the window.
    round('#121314', [72, 49, 11, 11], [108, 49, 11, 11]);
    round('#6a6258', [72, 49, 8, 8], [108, 49, 8, 8]);
    box('#b32a22', [78, 32, 26, 6], [100, 29, 16, 3], [68, 36, 9, 2.5]);
    box('#2a2d30', [82, 38, 15, 12], [74, 28, 2.5, 20], [71, 26, 8, 2]);
    box('#3c4044', [6, 46, 46, 18]);
    lamps(round, box, 88);
  }],
  ['CAFÉ NORD', (box, round) => {
    box('#26362f', [64, 6, 56, 22]);
    box('#cfd8cf', ...row(3, 69, 11, 12, 1, 17), ...row(3, 69, 15, 9, 1, 17), ...row(3, 69, 19, 11, 1, 17));
    box('#c9b48c', [58, 38, 66, 3]);
    box('#5c4630', [60, 41, 62, 23]);
    box('#b9bec2', [68, 28, 16, 10]);
    round('#efe9dc', ...row(4, 94, 36, 2, 2, 7));
    round('#c9b48c', [24, 44, 14, 2.2]);
    box('#1f1a16', [23, 45, 2, 19], [6, 34, 2, 30], [6, 48, 9, 2], [41, 34, 2, 30], [34, 48, 9, 2]);
    round('#efe9dc', [20, 42, 2, 1.8], [29, 42, 2, 1.8]);
    lamps(round, box, 24, 92);
  }],
  ['HARDWARE', (box) => {
    // Tools on a board, tins of paint below.
    box('#a58a5e', [6, 5, 74, 32]);
    box('#7c3f22', [14, 13, 2.5, 20], [28, 13, 2.5, 20], [68, 9, 3, 13]);
    box('#33383c', [10, 9, 11, 5], [24, 9, 11, 5], [42, 9, 2.5, 24], [50, 9, 2.5, 20], [58, 9, 2.5, 16], [65, 21, 9, 12]);
    box('#54483a', [6, 41, 116, 2], [6, 57, 116, 2], [86, 22, 36, 2]);
    for (const [i, colour] of ['#c9c4b8', '#b8402c', '#3a6ea5', '#d6a628', '#4d8a52', '#c9c4b8', '#b8402c', '#3a6ea5', '#d6a628'].entries()) box(colour, [10 + i * 12.4, 47, 9, 10]);
    box('#d6a628', [90, 12, 13, 10], [90, 32, 13, 9]);
    box('#3a6ea5', [106, 14, 12, 8], [106, 30, 12, 11]);
  }],
  ['BOOKS & MORE', (box, round) => {
    const spines = ['#8c2f27', '#2f5a80', '#c9b78c', '#3f6b4a', '#caa030', '#5b3d63', '#d8d2c4'];
    box('#4a3320', [4, 3, 120, 41]);
    for (let shelf = 0; shelf < 3; shelf++) {
      box('#241a12', [6, 5 + shelf * 13, 116, 11]);
      for (let i = 0; i < 30; i++) {
        const tall = 7 + 3.4 * hash2(i, shelf, 51);
        if (hash2(i, shelf, 52) > 0.12) box(spines[Math.floor(hash2(i, shelf, 53) * 7)]!, [7 + i * 3.8, 16 + shelf * 13 - tall, 3.2, tall]);
      }
    }
    box('#6b4a2c', [20, 52, 88, 3], [26, 55, 3, 9], [99, 55, 3, 9]);
    for (let i = 0; i < 6; i++) box(spines[i]!, [26 + i * 13.5, 47, 10, 5]);
    lamps(round, box, 64);
  }],
  ['BARBER', (box, round) => {
    for (const x of [30, 90]) {
      box('#d8c9a4', [x - 16, 7, 32, 24]);
      box('#9fb0b8', [x - 14, 9, 28, 20]);
      box('#c4d0d4', [x - 12, 9, 6, 20]);
      box('#e6e0d2', [x - 18, 34, 36, 2.5]);
      box('#7e1f1c', [x - 8, 32, 16, 15], [x - 10, 45, 20, 5]);
      box('#c8ccce', [x - 1.5, 50, 3, 9]);
      round('#c8ccce', [x, 60, 9, 2]);
    }
    lamps(round, box, 60);
  }],
  ['PIZZERIA', (box, round) => {
    round('#7a3b28', [106, 34, 20, 18]);
    box('#7a3b28', [86, 34, 40, 30]);
    round('#1a0f0a', [106, 36, 10, 8]);
    round('#ff9a3c', [106, 41, 7, 3]);
    for (const x of [22, 60]) {
      box('#e9e4d8', [x - 13, 43, 26, 2]);
      box('#b3322a', [x - 13, 45, 26, 7]);
      box('#e9e4d8', ...row(4, x - 11, 45, 3, 7, 6.4));
      box('#1f1a16', [x - 1, 52, 2, 12], [x - 18, 34, 2, 30], [x + 16, 34, 2, 30]);
      box('#3d6b46', [x + 4, 36, 2.5, 7]);
      round('#e0a94e', [x - 5, 42.3, 5, 1.4]);
    }
    lamps(round, box, 22, 60);
  }],
  ['CORNER SHOP', (box, round) => {
    box('#c9ccc8', [6, 4, 46, 60]);
    box('#dfeef2', [8, 6, 20, 56], [30, 6, 20, 56]);
    for (let shelf = 0; shelf < 4; shelf++) {
      box('#3f8a50', ...row(4, 10, 11 + shelf * 13.5, 3, 8, 4.4));
      box('#c43c30', ...row(4, 32, 11 + shelf * 13.5, 3, 8, 4.4));
    }
    box('#6b4a2c', [60, 24, 62, 2], [60, 42, 62, 3], [60, 58, 62, 3]);
    box('#d6a628', ...row(5, 62, 14, 8, 10, 12));
    round('#d8542a', ...row(7, 66, 39.5, 3.6, 3.4, 8.2));
    round('#6fa03a', ...row(7, 66, 55.5, 3.6, 3.4, 8.2));
    lamps(round, box, 90);
  }],
];

const DRAW: Record<Skin, (s: Sheet) => void> = {
  concrete({ c }) {
    c.fillStyle = '#d6d3cb';
    c.fillRect(0, 0, SIZE, SIZE);
    // Holes left by the ties of the formwork, and the seams between its boards.
    for (const x of [64, 192]) for (const y of [64, 192]) {
      c.fillStyle = 'rgba(60,58,54,.55)';
      c.beginPath();
      c.arc(x, y, 3, 0, 7);
      c.fill();
    }
    c.fillStyle = 'rgba(70,68,62,.4)';
    c.fillRect(0, 0, SIZE, 2);
    c.fillRect(0, 0, 2, SIZE);
  },
  brickBay(s) {
    bricks(s);
    const { c } = s;
    c.fillStyle = '#e8e2d6';
    c.fillRect(70, 52, 116, 14);
    pane(s, [76, 66, 104, 122], '#e9e6de');
    c.fillStyle = 'rgba(0,0,0,.18)';
    c.fillRect(0, 246, SIZE, 10);
  },
  plasterBay(s) {
    const { c } = s;
    c.fillStyle = '#e4e1d8';
    c.fillRect(0, 0, SIZE, SIZE);
    pane(s, [58, 58, 140, 116], '#4a4f55', 2);
    c.fillStyle = 'rgba(0,0,0,.2)';
    c.fillRect(0, 0, SIZE, 3);
    // Rain has run down from the ends of the sill.
    for (const x of [52, 200]) {
      const g = c.createLinearGradient(0, 184, 0, 250);
      g.addColorStop(0, 'rgba(50,46,38,.3)');
      g.addColorStop(1, 'rgba(50,46,38,0)');
      c.fillStyle = g;
      c.fillRect(x, 184, 6, 66);
    }
  },
  officeBay(s) {
    const { c } = s;
    c.fillStyle = '#c9cdd0';
    c.fillRect(0, 0, SIZE, SIZE);
    c.fillStyle = 'rgba(0,0,0,.3)';
    c.fillRect(0, 44, SIZE, 5);
    pane(s, [6, 50, 244, 148], '#8a9197', 1, false);
  },
  shopBay(s) {
    const { c } = s;
    c.fillStyle = '#cfcac0';
    c.fillRect(0, 0, SIZE, SIZE);
    // The board for the name, an awning's shadow, a big window and its plinth.
    c.fillStyle = '#55606a';
    c.fillRect(0, 22, SIZE, 40);
    c.fillStyle = 'rgba(0,0,0,.35)';
    c.fillRect(0, 62, SIZE, 8);
    pane(s, [16, 72, 224, 142], '#30353a', 1, false);
    c.fillStyle = '#7d7a74';
    c.fillRect(0, 222, SIZE, 34);
  },
  garageBay({ c }) {
    c.fillStyle = '#d2cfc6';
    c.fillRect(0, 0, SIZE, SIZE);
    const g = c.createLinearGradient(0, 60, 0, 176);
    g.addColorStop(0, '#0d0f11');
    g.addColorStop(1, '#33363a');
    c.fillStyle = g;
    c.fillRect(20, 60, 216, 116);
    c.fillStyle = '#8b9095';
    for (const y of [140, 158]) c.fillRect(20, y, 216, 4);
    c.fillStyle = 'rgba(0,0,0,.3)';
    c.fillRect(0, 176, SIZE, 4);
  },
  shutterBay({ c }) {
    c.fillStyle = '#d0cbc0';
    c.fillRect(0, 0, SIZE, SIZE);
    c.fillStyle = '#3a3e42';
    c.fillRect(30, 50, 196, 206);
    for (let y = 56; y < SIZE; y += 10) {
      c.fillStyle = '#aab0b3';
      c.fillRect(36, y, 184, 6);
      c.fillStyle = '#7b8286';
      c.fillRect(36, y + 6, 184, 4);
    }
  },
  names({ c }) {
    c.fillStyle = '#000';
    c.fillRect(0, 0, SIZE, SIZE);
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    SHOPS.forEach(([name], i) => {
      c.font = `${i % 3 === 1 ? 'italic 900' : '700'} 27px system-ui, sans-serif`;
      c.fillText(name, SIZE / 2, i * 32 + 17, SIZE - 12);
    });
  },
  wares({ c }) {
    // One room for each shop, two across and four down, seen through its window.
    SHOPS.forEach(([, fill], i) => {
      c.save();
      c.translate((i % 2) * 128, Math.floor(i / 2) * 64);
      c.beginPath();
      c.rect(0, 0, 128, 64);
      c.clip();
      const wall = c.createLinearGradient(0, 0, 0, 64);
      wall.addColorStop(0, '#8a7350');
      wall.addColorStop(0.7, '#4d3f2e');
      wall.addColorStop(0.72, '#2a241d');
      wall.addColorStop(1, '#3a3229');
      c.fillStyle = wall;
      c.fillRect(0, 0, 128, 64);
      fill((colour, ...rects) => {
        c.fillStyle = colour;
        for (const [x, y, w, h] of rects) c.fillRect(x, y, w, h);
      }, (colour, ...rounds) => {
        c.fillStyle = colour;
        for (const [x, y, across, down] of rounds) {
          c.beginPath();
          c.ellipse(x, y, across, down, 0, 0, 7);
          c.fill();
        }
      });
      c.restore();
    });
  },
  ribs({ c }) {
    for (let i = 0; i < 6; i++) {
      const w = SIZE / 6, x = i * w;
      const g = c.createLinearGradient(x, 0, x + w, 0);
      for (const [at, l] of [[0, 225], [0.4, 225], [0.5, 120], [0.55, 165], [0.88, 165], [1, 250]] as const) g.addColorStop(at, `rgb(${l},${l},${l})`);
      c.fillStyle = g;
      c.fillRect(x, 0, w + 1, SIZE);
    }
  },
  planks({ c }) {
    // Boards run along v.
    for (let i = 0; i < 4; i++) {
      const l = 200 + 40 * hash2(i, 3, 8);
      c.fillStyle = `rgb(${l},${l * 0.94},${l * 0.85})`;
      c.fillRect(i * 64, 0, 64, SIZE);
      for (let k = 0; k < 9; k++) {
        c.fillStyle = `rgba(90,60,30,${0.12 + 0.2 * hash2(i, k, 4)})`;
        c.fillRect(i * 64 + 4 + 56 * hash2(i, k, 6), 0, 1 + 2 * hash2(i, k, 7), SIZE);
      }
      c.fillStyle = 'rgba(30,20,10,.75)';
      c.fillRect(i * 64, 0, 3, SIZE);
    }
  },
  roof({ c }) {
    c.fillStyle = '#c4c1ba';
    c.fillRect(0, 0, SIZE, SIZE);
    // Sheets of felt with tarred seams.
    c.fillStyle = 'rgba(40,40,42,.4)';
    for (const x of [0, 85, 170]) c.fillRect(x, 0, 3, SIZE);
    c.fillRect(0, 100, 85, 3);
    c.fillRect(85, 210, 85, 3);
    c.fillRect(170, 40, 86, 3);
  },
  paint({ c }) {
    c.fillStyle = '#ececec';
    c.fillRect(0, 0, SIZE, SIZE);
  },
  soil({ c }) {
    c.fillStyle = '#b5b5a5';
    c.fillRect(0, 0, SIZE, SIZE);
  },
  grooves({ c }) {
    c.fillStyle = '#dad7cf';
    c.fillRect(0, 0, SIZE, SIZE);
    // Cut across the way up, for grip.
    for (let y = 0; y < SIZE; y += 32) {
      c.fillStyle = 'rgba(50,48,44,.5)';
      c.fillRect(0, y, SIZE, 3);
      c.fillStyle = 'rgba(255,255,255,.35)';
      c.fillRect(0, y + 3, SIZE, 2);
    }
  },
};
/** How blotchy and how grainy each is. */
const ROUGH: Partial<Record<Skin, readonly [cloud: number, grain: number]>> = {
  concrete: [0.16, 0.12], roof: [0.16, 0.3], soil: [0.5, 0.9], grooves: [0.1, 0.12], paint: [0.14, 0.05], planks: [0.16, 0.1], ribs: [0.2, 0.05], names: [0, 0], wares: [0, 0],
};

let made: DataArrayTexture | null = null;
/** Made on first use and kept for the life of the page. */
function skins(): DataArrayTexture {
  if (made) return made;
  const names = Object.keys(SKIN) as Skin[];
  const data = new Uint8Array(SIZE * SIZE * 4 * names.length);
  // Tests build cities without a page to draw on.
  if (typeof document === 'undefined') data.fill(200);
  else {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const c = canvas.getContext('2d', { willReadFrequently: true })!;
    const cloud = new Float32Array(SIZE * SIZE), grain = new Float32Array(SIZE * SIZE);
    for (let y = 0, i = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++, i++) {
        cloud[i] = (fbm2((x / SIZE) * 4, (y / SIZE) * 4, 4, 17, 4) - 0.5) * 2;
        grain[i] = hash2(x, y, 23) - 0.5;
      }
    for (const name of names) {
      const s: Sheet = { c, glass: [] };
      c.globalAlpha = 1;
      DRAW[name](s);
      const from = c.getImageData(0, 0, SIZE, SIZE).data, [blotch, grit] = ROUGH[name] ?? [0.16, 0.06];
      const base = SKIN[name] * SIZE * SIZE * 4;
      for (let y = 0, i = 0; y < SIZE; y++)
        for (let x = 0; x < SIZE; x++, i++) {
          const pane_ = s.glass.some(([gx, gy, w, h]) => x >= gx && x < gx + w && y >= gy && y < gy + h && from[i * 4 + 2]! < 90);
          const k = pane_ ? 1 : 1 + cloud[i]! * blotch + grain[i]! * grit;
          // Pictures start at the top, textures at the bottom.
          const to = base + ((SIZE - 1 - y) * SIZE + x) * 4;
          for (let n = 0; n < 3; n++) data[to + n] = Math.max(0, Math.min(255, from[i * 4 + n]! * k));
          data[to + 3] = pane_ ? 255 : 0;
        }
    }
  }
  const t = new DataArrayTexture(data, SIZE, SIZE, names.length);
  t.format = RGBAFormat;
  t.type = UnsignedByteType;
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return (made = t);
}

/** For meshes with `skin`: the layer, and the height above the ground. */
export function skinMaterial(shared: Shared, look: Look): MeshLambertMaterial {
  return decorate(new MeshLambertMaterial({ vertexColors: true }), shared, {
    key: 'skin',
    uniforms: {
      uSkins: { value: skins() }, uSkyLow: { value: new Color(look.horizon) }, uSkyHigh: { value: new Color(look.zenith) },
      uSunLight: { value: new Color(look.sun).multiplyScalar(look.sunPower) },
    },
    vertexHead: 'attribute vec2 skin; varying vec2 vSkinAt; varying float vUpFrom; flat varying float vLayer;',
    vertex: [['#include <begin_vertex>', '$&\nvSkinAt = uv; vLayer = skin.x; vUpFrom = skin.y;']],
    fragmentHead: `uniform mediump sampler2DArray uSkins; uniform vec3 uSkyLow; uniform vec3 uSkyHigh; uniform vec3 uSunLight;
      varying vec2 vSkinAt; varying float vUpFrom; flat varying float vLayer; float gGlass; float gLamp;`,
    fragment: [
      ['#include <color_fragment>', `$&
        vec3 up = normalize( ( vec4( normalize( vNormal ), 0.0 ) * viewMatrix ).xyz );
        float flat_ = smoothstep( 0.5, 0.8, up.y );
        vec4 skinned = texture( uSkins, vec3( vSkinAt, vLayer ) );
        gGlass = skinned.a;
        diffuseColor.rgb = skinned.rgb * mix( vColor.rgb, vec3( 1.0 ), gGlass );
        // Some rooms have their blinds down.
        vec2 bay = floor( vSkinAt );
        float room = fract( sin( dot( bay + vLayer, vec2( 12.99, 78.23 ) ) ) * 43758.5 );
        vec2 in_ = vSkinAt - bay;
        bool shops = vLayer > ${SKIN.shopBay}.0 - 0.5 && vLayer < ${SKIN.shopBay}.0 + 0.5;
        float blind = step( shops ? 0.85 : 0.45, room ) * step( 1.0 - 0.75 * fract( room * 7.0 ), in_.y ) * ( 0.86 + 0.14 * step( 0.5, fract( in_.y * 28.0 ) ) );
        // Curtains to the sides, and here and there a light left on.
        float curtain = step( 0.62, fract( room * 13.0 ) ) * step( blind, 0.01 ) * ( shops ? 0.0 : 1.0 ) * smoothstep( 0.13, 0.16, abs( in_.x - 0.5 ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 0.5, 0.47, 0.41 ), vec3( 0.36, 0.33, 0.36 ), fract( room * 31.0 ) ), gGlass * max( blind, curtain ) * 0.75 );
        gLamp = gGlass * step( 0.93, fract( room * 57.0 ) ) * ( 1.0 - blind );
        if ( shops ) {
          // Two bays make a shop. Each shows its own room behind the glass, and over it a board with its name.
          float shop = floor( vSkinAt.x / 2.0 ), who = fract( sin( shop * 91.7 + 3.1 ) * 4371.3 ), along = vSkinAt.x - shop * 2.0;
          float kind = floor( fract( who * 23.0 ) * 8.0 );
          vec2 gx = dFdx( vSkinAt ), gy = dFdy( vSkinAt );
          vec2 inside = clamp( vec2( along * 0.5, ( in_.y - 0.164 ) / 0.555 ), 0.012, 0.988 );
          vec2 cell = vec2( mod( 7.0 - kind, 2.0 ), 3.0 - floor( ( 7.0 - kind ) / 2.0 ) ), part_ = vec2( 0.25, 0.4505 );
          vec3 wares = textureGrad( uSkins, vec3( ( cell + inside ) * vec2( 0.5, 0.25 ), ${SKIN.wares}.0 ), gx * part_, gy * part_ ).rgb;
          diffuseColor.rgb = mix( diffuseColor.rgb, wares * 0.8, gGlass * step( blind, 0.01 ) );
          vec3 paint_ = who < 0.2 ? vec3( 0.36, 0.05, 0.05 ) : who < 0.4 ? vec3( 0.04, 0.13, 0.28 ) : who < 0.55 ? vec3( 0.04, 0.2, 0.12 ) : who < 0.7 ? vec3( 0.55, 0.36, 0.05 ) : who < 0.85 ? vec3( 0.05 ) : vec3( 0.6, 0.57, 0.5 );
          float high_ = ( in_.y - 0.758 ) / 0.156, soft_ = abs( gx.y ) + abs( gy.y );
          vec2 script = vec2( 0.95, 0.88 / 0.156 / 8.0 );
          float ink = textureGrad( uSkins, vec3( clamp( ( along - 1.0 ) * 0.95 + 0.5, 0.0, 1.0 ), ( kind + 0.06 + 0.88 * clamp( high_, 0.0, 1.0 ) ) / 8.0, ${SKIN.names}.0 ), gx * script, gy * script ).r;
          float board = smoothstep( 0.752 - soft_, 0.752 + soft_, in_.y ) * ( 1.0 - smoothstep( 0.92 - soft_, 0.92 + soft_, in_.y ) );
          diffuseColor.rgb = mix( diffuseColor.rgb, mix( paint_, who > 0.55 && who < 0.7 || who > 0.85 ? vec3( 0.04 ) : vec3( 0.85 ), ink ), board );
        }
        // Weather: broad stains, and less light and more dirt low on a wall.
        float stain = texture2D( uDetail, ( vWorld.xz + vWorld.y * vec2( 0.31, 0.17 ) ) / 13.0 ).b;
        diffuseColor.rgb *= ( 0.86 + 0.28 * stain ) * mix( 0.6 + 0.4 * smoothstep( 0.0, 0.9, vUpFrom ), 1.0, flat_ );`],
      ['vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', `$&
        if ( gGlass > 0.02 ) {
          vec3 seen = normalize( vWorld - cameraPosition );
          // No two panes hang quite straight, so each shows another piece of the sky.
          vec3 hung = normalize( up + ( vec3( room, fract( room * 5.0 ), fract( room * 11.0 ) ) - 0.5 ) * 0.045 );
          vec3 back = reflect( seen, hung );
          float edge = pow( 1.0 - max( 0.0, dot( - seen, hung ) ), 3.0 );
          float heap = texture2D( uDetail, back.xz / ( max( back.y, 0.0 ) + 0.16 ) * 0.075, 1.0 ).b;
          vec3 sky = mix( mix( uSkyLow, uSkyHigh, sqrt( clamp( back.y, 0.0, 1.0 ) ) ), vec3( 1.05 ), smoothstep( 0.5, 0.72, heap ) * 0.75 );
          // The houses across the street.
          float turn = atan( back.x, back.z ) * 9.0 + vWorld.x * 0.02 + vWorld.z * 0.02, block = floor( turn );
          float roofs = 0.1 + 0.16 * fract( sin( block * 12.9 ) * 437.5 );
          vec3 house = mix( vec3( 0.1, 0.085, 0.075 ), vec3( 0.2, 0.19, 0.18 ), fract( sin( block * 7.1 ) * 91.3 ) );
          sky = mix( house, sky, smoothstep( roofs - 0.012, roofs + 0.012, back.y ) );
          outgoingLight = mix( outgoingLight, sky, gGlass * ( 0.24 + 0.62 * edge ) );
          outgoingLight += gGlass * uSunLight * sunlit * pow( max( 0.0, dot( back, uSun ) ), 300.0 ) + gLamp * vec3( 0.34, 0.24, 0.12 );
        }`],
    ],
    // The baked shade is that of whatever lies on top. A wall takes it from the ground at its foot, and stands clear of it higher up.
    sunlight: `float sunlit = 1.0 - texture2D( uShade, ( vWorld.xz + up.xz * 0.45 - uShadeRect.xy ) * uShadeRect.zw ).r;
      sunlit = mix( max( sunlit, smoothstep( 3.0, 8.0, vUpFrom ) ), sunlit, flat_ );`,
  });
}
