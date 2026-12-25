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
  concrete: 0, brickBay: 1, plasterBay: 2, officeBay: 3, shopBay: 4, garageBay: 5, ribs: 6, planks: 7, roof: 8, paint: 9, soil: 10, grooves: 11, shutterBay: 12, names: 13,
} as const;
export type Skin = keyof typeof SKIN;
/** Metres one repeat covers. Bays are fitted to the wall instead. */
export const REPEAT: Record<Skin, number> = {
  concrete: 3, brickBay: 1, plasterBay: 1, officeBay: 1, shopBay: 1, garageBay: 1, ribs: 1.6, planks: 1, roof: 5, paint: 3, soil: 2, grooves: 2, shutterBay: 1, names: 1,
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
    ['BAKERY', 'MOTO PARTS', 'CAFÉ NORD', 'HARDWARE', 'BOOKS & MORE', 'BARBER', 'PIZZERIA', 'CORNER SHOP'].forEach((name, i) => {
      c.font = `${i % 3 === 1 ? 'italic 900' : '700'} 27px system-ui, sans-serif`;
      c.fillText(name, SIZE / 2, i * 32 + 17, SIZE - 12);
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
  concrete: [0.16, 0.12], roof: [0.16, 0.3], soil: [0.5, 0.9], grooves: [0.1, 0.12], paint: [0.14, 0.05], planks: [0.16, 0.1], ribs: [0.2, 0.05], names: [0, 0],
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
        if ( shops && blind < 0.01 ) {
          // Goods on shelves behind the glass, under warm lamps.
          vec2 shelf = vec2( in_.x * 17.0, in_.y * 13.0 ), at_ = floor( shelf );
          float ware = fract( sin( dot( at_ + bay * 31.0, vec2( 41.3, 17.9 ) ) ) * 7351.7 ), calmer = 1.0 - smoothstep( 0.3, 0.8, fwidth( shelf.x ) );
          vec3 goods = mix( vec3( 0.12, 0.05, 0.03 ), vec3( 0.32, 0.28, 0.2 ), ware ) * step( 0.12, fract( shelf.x ) ) * step( fract( shelf.y ), 0.45 + 0.4 * fract( ware * 9.0 ) );
          diffuseColor.rgb += gGlass * ( mix( vec3( 0.06, 0.05, 0.035 ), goods * 0.55 * step( in_.y, 0.52 ), calmer * 0.8 ) + vec3( 0.12, 0.085, 0.045 ) * smoothstep( 0.35, 0.72, in_.y ) );
        }
        // Over each shop a board in its own colour, with something written on it.
        if ( shops && in_.y > 0.758 && in_.y < 0.914 ) {
          float shop = floor( vSkinAt.x / 2.0 ), who = fract( sin( shop * 91.7 + 3.1 ) * 4371.3 );
          vec3 paint_ = who < 0.2 ? vec3( 0.36, 0.05, 0.05 ) : who < 0.4 ? vec3( 0.04, 0.13, 0.28 ) : who < 0.55 ? vec3( 0.04, 0.2, 0.12 ) : who < 0.7 ? vec3( 0.55, 0.36, 0.05 ) : who < 0.85 ? vec3( 0.05 ) : vec3( 0.6, 0.57, 0.5 );
          float along = vSkinAt.x - shop * 2.0, high_ = ( in_.y - 0.758 ) / 0.156;
          float ink = texture( uSkins, vec3( clamp( ( along - 1.0 ) * 0.95 + 0.5, 0.0, 1.0 ), ( floor( fract( who * 23.0 ) * 8.0 ) + 0.06 + 0.88 * high_ ) / 8.0, ${SKIN.names}.0 ) ).r;
          diffuseColor.rgb = mix( paint_, who > 0.55 && who < 0.7 || who > 0.85 ? vec3( 0.04 ) : vec3( 0.85 ), ink );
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
