/** Everything beside the track, drawn in as few calls as possible: one instanced mesh per shape and part of the map. */
import {
  BufferAttribute, CanvasTexture, Color, DoubleSide, FrontSide, Group, IcosahedronGeometry, InstancedMesh,
  Matrix4, Mesh, MeshLambertMaterial, PlaneGeometry, Quaternion, ShaderMaterial, SRGBColorSpace, TorusGeometry, Vector3, type BufferGeometry, type Material, type WebGLRenderer,
} from 'three';
import type { MapDef, Prop, Theme } from '../contracts/map.ts';
import { woodenFences } from '../maps/solids.ts';
import { BREAKS } from '../sim/breaks.ts';
import { BARK, foliageTexture } from './foliage-texture.ts';
import { boughShape } from './bough.ts';
import { builtShape, SkinKit } from './built.ts';
import { skinMaterial } from './city-skins.ts';
import { stand, SWAY } from './crowd.ts';
import { Kit, type P3 } from './kit.ts';
import { looseShape, LOOSE_LOOKS } from './loose.ts';
import { hash2, seeded } from './rand.ts';
import { decorate, type Shared } from './shade.ts';
import { StandIns } from './stand-ins.ts';
import { baleShape, strawMaterial } from './straw.ts';
import type { Look } from './theme.ts';
import { drawTrees } from './tree-pictures.ts';
import { bushShape, cactus, treeShape } from './trees.ts';

export const TEAM = [0xe8491d, 0x1763c6, 0xf2b81c, 0x18a05a, 0xd42a55] as const;
const team = (n: number) => TEAM[((n % TEAM.length) + TEAM.length) % TEAM.length]!;
const WHITE = 0xf1efe8, BLACK = 0x17191c, STEEL = 0x9aa1a8;
/** Trees and the like are kept apart in squares this big, so those out of view are skipped. */
const PATCH = 150;
const DETAIL_AT = 70;
/** Trees no further than this past the edge of the map are drawn in full when near. */
const BESIDE = 30;
/** How much of a leaf has to cover a spot for it to count. */
const LEAF_EDGE = 0.38;
const LEAF_LIGHT = 2.9;

// ---- Shapes, at natural size, standing on the origin ----

export const BALES = 3, STACKS = 4, LOOSE_SETS = 3;
/** Which of `variants` looks a prop has: the map's choice, or one from where it stands. Its pieces must ask the same. */
export const lookOf = (p: Prop, variants: number): number =>
  (((p.variant ?? Math.floor(hash2(p.x * 10, p.z * 10) * variants)) % variants) + variants) % variants;

function cone(): BufferGeometry {
  return new Kit().color(0x1d1e20).box([0.36, 0.035, 0.36], [0, 0.018, 0])
    .color(0xf4581a).bar([0, 0.03, 0], [0, 0.2, 0], 0.135, 0.098, 12, true)
    .color(0xf6f3ea).bar([0, 0.2, 0], [0, 0.31, 0], 0.098, 0.072, 12, true)
    .color(0xf4581a).bar([0, 0.31, 0], [0, 0.5, 0], 0.072, 0.026, 12).build();
}

function post(n: number): BufferGeometry {
  const k = new Kit().color(WHITE).box([0.09, 1.5, 0.09], [0, 0.65, 0]);
  return k.color(team(n)).box([0.1, 0.34, 0.1], [0, 1.18, 0]).color(BLACK).box([0.1, 0.05, 0.1], [0, 0.96, 0]).build();
}

/** A tall feather flag. */
function flag(n: number): BufferGeometry {
  const k = new Kit().color(0x2b2e33).bar([0, 0, 0], [0, 2.9, 0], 0.02, 0.012, 6);
  const steps = 7;
  const width = (t: number) => 0.62 * Math.sin(Math.min(1, t * 1.5 + 0.28) * Math.PI * 0.5) * (t > 0.86 ? 1 - ((t - 0.86) / 0.14) ** 2 * 0.75 : 1);
  for (let i = 0; i < steps; i++) {
    const a = i / steps, b = (i + 1) / steps, y0 = 0.55 + a * 2.35, y1 = 0.55 + b * 2.35;
    k.color(i === 2 || i === 4 ? WHITE : team(n));
    k.quad([0.01, y0, 0], [0.01, y0, -width(a)], [0.01, y1, -width(b)], [0.01, y1, 0]);
    k.quad([-0.01, y0, -width(a)], [-0.01, y0, 0], [-0.01, y1, 0], [-0.01, y1, -width(b)]);
  }
  return k.build();
}

function tyres(n: number): BufferGeometry {
  const k = new Kit();
  for (let i = 0; i < 4; i++) {
    const m = new Matrix4().makeRotationX(Math.PI / 2).setPosition(0.03 * Math.sin(i * 2.1 + n), 0.11 + i * 0.205, 0.03 * Math.cos(i * 1.7 + n));
    k.color(tyreColour(i, n), (i + n) % 2 ? 1 : 0.85).add(new TorusGeometry(0.25, 0.115, 7, 16), m);
  }
  return k.build();
}

/** The colour of tyre `i` from below in a stack of look `n`. */
export const tyreColour = (i: number, n: number): number => ((i + n) % 2 ? 0x1c1d1f : n % 2 ? team(n) : 0xe9e6de);

/** One panel 2.5 m long, along the heading. */
function fence(theme: Theme, n: number): BufferGeometry {
  const k = new Kit();
  if (woodenFences(theme)) {
    // Painted white round a farm, though not lately.
    const white = theme === 'farm';
    k.color(white ? 0xcfcbc0 : 0x8a6d4b).box([0.1, 1.25, 0.1], [0, 0.55, -1.25]);
    for (const [y, t] of [[0.42, 0.01], [0.92, -0.012]] as const) k.color(white ? 0xdedad0 : 0xa08562, 0.9 + 0.1 * (n % 2)).box([0.045, 0.13, 2.52], [0.06, y, 0], [t, 0, 0]);
    return k.build();
  }
  // Crowd barrier.
  k.color(STEEL);
  k.bar([0, 1.08, -1.2], [0, 1.08, 1.2], 0.022, 0.022, 6).bar([0, 0.16, -1.2], [0, 0.16, 1.2], 0.022, 0.022, 6);
  for (const z of [-1.2, 1.2]) k.bar([0, 0, z], [0, 1.08, z], 0.022, 0.022, 6).box([0.5, 0.03, 0.05], [0, 0.015, z]);
  for (let i = 1; i < 12; i++) k.bar([0, 0.16, -1.2 + i * 0.2], [0, 1.08, -1.2 + i * 0.2], 0.009, 0.009, 4, true);
  return k.build();
}

function rock(n: number, theme: Theme): BufferGeometry {
  const next = seeded(n * 7 + 2);
  const alpine = theme === 'alpine';
  const g = new IcosahedronGeometry(0.62, alpine ? 1 : 2);
  const p = g.getAttribute('position') as BufferAttribute;
  const cuts = Array.from({ length: 7 }, () => new Vector3(next() - 0.5, next() * 0.8 - 0.2, next() - 0.5).normalize());
  const reach = cuts.map(() => 0.36 + next() * 0.16);
  const a = new Vector3();
  for (let i = 0; i < p.count; i++) {
    a.fromBufferAttribute(p, i);
    // Flat faces, as if split along planes.
    cuts.forEach((c, j) => {
      const over = a.dot(c) - reach[j]!;
      if (over > 0) a.addScaledVector(c, -over);
    });
    a.x *= 1.25;
    p.setXYZ(i, a.x, a.y * 0.85 + 0.16, a.z);
  }
  g.computeVertexNormals();
  const tone = theme === 'desert' ? 0xb07850
    : alpine ? 0x83868c
    : theme === 'volcano' ? 0x2a2628
    : theme === 'mine' ? 0x9c6242
    : theme === 'jungle' ? 0x5c6452
    : theme === 'island' ? 0x9e9a8e
    : theme === 'funpark' ? 0x7e7a80
    : 0x8f8b82;
  const out = new Kit().color(tone).add(g).build();
  if (alpine && n >= 2) {
    // Snow lies on whatever faces up.
    const colour = out.getAttribute('color'), up = out.getAttribute('normal');
    for (let i = 0; i < colour.count; i++) if (up.getY(i) > 0.55) colour.setXYZ(i, 0.86, 0.91, 0.97);
  }
  return out;
}

function mast(): BufferGeometry {
  const k = new Kit().color(0x7f868d);
  const h = 13;
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const)
    k.bar([x * 0.55, 0, z * 0.55], [x * 0.22, h, z * 0.22], 0.045, 0.035, 5, true);
  for (let i = 0; i < 9; i++) {
    const y = (i / 9) * h, r = 0.55 - 0.33 * (i / 9), r2 = 0.55 - 0.33 * ((i + 1) / 9), y2 = ((i + 1) / 9) * h;
    k.bar([-r, y, r], [r2, y2, r2], 0.018, 0.018, 4, true).bar([r, y, -r], [-r2, y2, -r2], 0.018, 0.018, 4, true);
    k.bar([r, y, r], [r2, y2, -r2], 0.018, 0.018, 4, true).bar([-r, y, -r], [-r2, y2, r2], 0.018, 0.018, 4, true);
  }
  k.color(0x3a3e44).box([3.4, 0.12, 0.2], [0, h + 0.2, 0.1]).box([3.4, 0.12, 0.2], [0, h + 1.1, 0.1]);
  for (let i = 0; i < 8; i++) {
    const x = -1.35 + (i % 4) * 0.9, y = h + 0.25 + Math.floor(i / 4) * 0.9;
    k.color(0x2a2d31).box([0.74, 0.6, 0.22], [x, y, 0.2], [0.32, 0, 0]);
    // Brighter than white, so the lamps read as lit.
    k.color(0xfffdf4, 2.4).box([0.64, 0.5, 0.02], [x, y - 0.035, 0.315], [0.32, 0, 0]);
  }
  return k.build();
}

function tent(n: number): BufferGeometry {
  const k = new Kit().color(0xc9ccd0);
  for (const [x, z] of [[-1.45, -1.45], [1.45, -1.45], [1.45, 1.45], [-1.45, 1.45]] as const) k.bar([x, 0, z], [x, 2.15, z], 0.03, 0.03, 6);
  const c = team(n), e = 1.55, top: P3 = [0, 3.05, 0];
  const corner: P3[] = [[-e, 2.15, e], [e, 2.15, e], [e, 2.15, -e], [-e, 2.15, -e]];
  for (let i = 0; i < 4; i++) {
    const a = corner[i]!, b = corner[(i + 1) % 4]!;
    k.color(i % 2 ? c : WHITE).quad(a, b, top, top);
    k.color(c).quad([a[0], 1.85, a[2]], [b[0], 1.85, b[2]], b, a);
    k.color(c, 0.55).quad([b[0], 1.85, b[2]], [a[0], 1.85, a[2]], a, b);
    k.color(c, 0.5).quad(b, a, top, top);
  }
  k.color(0x54585e).box([2.2, 0.75, 0.6], [0, 0.38, -0.9]).color(WHITE).box([2.3, 0.05, 0.7], [0, 0.78, -0.9]);
  return k.color(team(n + 1)).box([0.45, 0.32, 0.4], [-0.6, 0.96, -0.9]).color(BLACK).box([0.5, 0.4, 0.45], [0.5, 1, -0.9]).build();
}

/** Frame of a board `w` by `h` whose bottom is at `y`; it stands across the heading. */
function board(k: Kit, w: number, h: number, y: number): void {
  k.color(0x4a4e54);
  for (const x of [-w * 0.42, w * 0.42]) k.bar([x, -0.1, 0], [x, y + h, 0], 0.035, 0.035, 6);
  k.color(0x24272b).box([w + 0.08, h + 0.08, 0.05], [0, y + h / 2, 0]);
}

// ---- Words: every text on the map in one picture ----

const CELL_W = 256, CELL_H = 64, ACROSS = 4, DOWN = 16;
interface Words { texture: CanvasTexture; uv(text: string, style: number): readonly [number, number, number, number] }

function words(wanted: Iterable<string>): Words {
  const canvas = document.createElement('canvas');
  canvas.width = CELL_W * ACROSS;
  canvas.height = CELL_H * DOWN;
  const c = canvas.getContext('2d')!;
  const cells = new Map<string, number>();
  for (const key of wanted) {
    if (cells.has(key) || cells.size >= ACROSS * DOWN) continue;
    const n = cells.size, x = (n % ACROSS) * CELL_W, y = Math.floor(n / ACROSS) * CELL_H;
    cells.set(key, n);
    const style = Number(key[0]), text = key.slice(1);
    const back = style === 0 ? '#14171b' : `#${team(style - 1).toString(16).padStart(6, '0')}`;
    c.save();
    c.beginPath();
    c.rect(x, y, CELL_W, CELL_H);
    c.clip();
    c.fillStyle = back;
    c.fillRect(x, y, CELL_W, CELL_H);
    if (text === '<' || text === '>') {
      c.fillStyle = '#ffffff';
      const d = text === '<' ? -1 : 1;
      for (let i = 0; i < 4; i++) {
        const px = x + 40 + i * 58;
        c.beginPath();
        for (const [ax, ay] of [[-20, 4], [0, 4], [20, 32], [0, 60], [-20, 60], [0, 32]] as const) c.lineTo(px + ax * d, y + ay);
        c.fill();
      }
    } else {
      // A darker foot, slashes in two tones, and a keyline: printed boards rather than labels.
      const dark = style === 3 ? 'rgba(20,23,27,0.16)' : 'rgba(0,0,0,0.26)';
      c.fillStyle = dark;
      c.fillRect(x, y + 50, CELL_W, 14);
      for (let i = 0; i < 3; i++) {
        c.beginPath();
        c.moveTo(x + 4 + i * 11, y + 64);
        c.lineTo(x + 26 + i * 11, y);
        c.lineTo(x + 32 + i * 11, y);
        c.lineTo(x + 10 + i * 11, y + 64);
        c.fill();
      }
      c.fillStyle = 'rgba(255,255,255,0.16)';
      c.beginPath();
      c.moveTo(x + 176, y + 64);
      c.lineTo(x + 214, y);
      c.lineTo(x + 256, y);
      c.lineTo(x + 256, y + 64);
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.75)';
      c.lineWidth = 2;
      c.strokeRect(x + 4, y + 4, CELL_W - 8, CELL_H - 8);
      c.fillStyle = style === 3 ? '#14171b' : '#ffffff';
      c.font = 'italic 900 44px system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      c.lineWidth = 7;
      c.strokeStyle = style === 3 ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.45)';
      c.strokeText(text, x + CELL_W / 2, y + CELL_H / 2 + 3, CELL_W - 44);
      c.fillText(text, x + CELL_W / 2, y + CELL_H / 2 + 3, CELL_W - 44);
    }
    c.restore();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return {
    texture,
    uv(text, style) {
      const n = cells.get(`${style}${text}`) ?? 0;
      const x = (n % ACROSS) / ACROSS, y = 1 - (Math.floor(n / ACROSS) + 1) / DOWN;
      return [x + 0.002, y + 0.002, x + 1 / ACROSS - 0.002, y + 1 / DOWN - 0.002];
    },
  };
}

const styleOf = (p: Prop) => (p.kind === 'sign' ? 0 : ((p.variant ?? 0) % TEAM.length) + 1);
const DEFAULT_BANNERS = ['MOTO', 'BRAAAP', 'FULL SEND', 'HOLESHOT', 'PINNED'];
function textOf(p: Prop): string | null {
  if (p.kind === 'arrow') return p.text ?? ((p.variant ?? 0) % 2 ? '>' : '<');
  if (p.kind === 'banner') return p.text ?? DEFAULT_BANNERS[(p.variant ?? 0) % DEFAULT_BANNERS.length]!;
  if (p.kind === 'sign' || p.kind === 'gate') return p.text ?? '';
  return null;
}

// ---- Putting them out ----

export interface Props {
  group: Group;
  /** To move or hide one of the map's props. */
  standIns: StandIns;
  view(eye: Vector3, detail: number): void;
  dispose(): void;
}

export interface Scenery { trees: readonly Prop[]; dressing: readonly Prop[]; height(x: number, z: number): number; past(x: number, z: number): number }

export function createProps(renderer: WebGLRenderer, map: MapDef, look: Look, shared: Shared, scenery: Scenery): Props {
  const { theme, ground } = map;
  const group = new Group();
  const standIns = new StandIns();
  const trash: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => (trash.push(x), x);
  const placed = [...map.props, ...scenery.dressing];
  const lit = { key: 'prop', sunlight: 'float sunlit = 1.0;' };
  /** Straw, wood, rubber and paint are none of them one even colour: grain and stains, laid over from the side. */
  const worn = { ...lit, fragment: [['#include <color_fragment>', `$&
    vec2 side_ = vec2( vWorld.x + vWorld.z * 0.73, vWorld.y );
    diffuseColor.rgb *= 0.74 + 0.36 * texture2D( uDetail, side_ * vec2( 0.55, 1.9 ) ).r + 0.18 * texture2D( uDetail, side_ * 0.31 ).b;`]] } as const;
  const solid = keep(decorate(new MeshLambertMaterial({ vertexColors: true }), shared, worn));
  // Its own copy for the one mesh that is not instanced: sharing makes Three look up the program again every frame.
  const single = keep(decorate(new MeshLambertMaterial({ vertexColors: true }), shared, worn));
  const cloth = keep(decorate(new MeshLambertMaterial({ vertexColors: true, side: FrontSide }), shared, {
    ...lit, key: 'cloth', vertexHead: 'uniform float uTime;',
    vertex: [['#include <begin_vertex>', `$&
      float loose = clamp( - position.z * 1.5, 0.0, 1.0 );
      vec3 home = ( instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
      float gust = 0.6 + 0.4 * sin( uTime * 0.7 + home.x * 0.05 + home.z * 0.03 );
      transformed.x += loose * gust * ( 0.17 * sin( uTime * 6.0 + position.z * 6.0 + position.y * 1.6 + home.z ) + 0.05 * sin( uTime * 13.0 + position.y * 5.0 + home.x ) );`]],
  }));
  const WIND = `
      vec3 home = ( instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
      // The whole tree leans with gusts that cross the map; single sprays flutter.
      float gust = 0.55 + 0.45 * sin( uTime * 0.6 + home.x * 0.04 + home.z * 0.025 );
      vec3 blown = vec3( 0.0 );
      blown.xz += gust * 0.016 * position.y * ( sin( uTime * vec2( 1.3, 1.0 ) + home.x + position.y * 0.3 ) + vec2( 0.8, 0.3 ) );`;
  const LEAF = 'uniform vec4 uClear; float towardsSun() { return max( 0.0, dot( normalize( vWorld - cameraPosition ), uSun ) ); }';
  /** Leaves let light through, most of all against the sun. */
  const THROUGH = `$&
        #ifdef FINE
          float glows = 0.6;
        #else
          float glows = 0.34;
        #endif
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3( 1.25, 1.15, 0.45 ) * ( 0.1 + 0.9 * pow( towardsSun(), 3.0 ) ) * glows * sunColour();`;
  const sunColour = `vec3 sunColour() { return vec3( ${new Color(look.sun).multiplyScalar(look.sunPower / Math.PI).toArray().map((v) => v.toFixed(3)).join(', ')} ); }`;
  const leaf = keep(decorate(new MeshLambertMaterial({
    vertexColors: true, map: foliageTexture(), alphaTest: LEAF_EDGE, alphaToCoverage: true, side: DoubleSide,
  }), shared, {
    ...lit, key: `leaf${theme}`, vertexHead: 'uniform float uTime; varying float vNear;',
    vertex: [
      ['#include <project_vertex>', `$&
      // Leaves right by the camera would fill the screen many times over: they thin out, and the nearest are not drawn at all.
      // Trunks share their mesh, and stay.
      float close_ = uv.x > ${(BARK[0] - 0.01).toFixed(3)} ? 99.0 : length( mvPosition.xyz );
      vNear = smoothstep( 1.4, 3.6, close_ );
      // With one corner at the very origin a triangle has no area left.
      if ( close_ < 1.4 ) gl_Position = vec4( 0.0 );`], ['#include <begin_vertex>', `$&${WIND}
      transformed += blown + gust * 0.03 * length( position.xz ) * sin( uTime * vec3( 4.1, 5.3, 4.7 ) + position.zxy * 3.1 + home.z );`]],
    fragment: [
      ['#include <map_fragment>', `if ( vNear < 0.05 ) discard;
      if ( uClear.w > 0.0 ) {
        // A hole in the leaves between the camera and a rider lying behind them.
        vec3 to = uClear.xyz - cameraPosition, from = vWorld - cameraPosition;
        float t = clamp( dot( from, to ) / dot( to, to ), 0.0, 1.0 );
        if ( length( from - to * t ) < uClear.w * ( 1.25 + 0.5 * texture2D( uDetail, vWorld.xy * 0.7 + vWorld.z * 0.4 ).b ) ) discard;
      }
      $&
      // Small versions of the picture are thinner than the leaves were: made up for, or trees go bald with distance.
      vec2 texel = vMapUv * vec2( 1024.0, 512.0 );
      diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + 0.3 * max( 0.0, 0.5 * log2( max( dot( dFdx( texel ), dFdx( texel ) ), dot( dFdy( texel ), dFdy( texel ) ) ) ) ) ) );
      // From their edges inwards.
      diffuseColor.a *= vNear;`],
      // Shaded from the shape of the crown, never from the card's back.
      ['#include <normal_fragment_begin>', '$&\nnormal = normalize( vNormal );'],
      ['#include <lights_fragment_end>', THROUGH],
    ],
    fragmentHead: `varying float vNear;\n${LEAF}\n${sunColour}`,
  }));
  /** Their pictures, for far off. */
  const drawn = new Map<string, BufferGeometry>();
  const shapeOf = (kind: 'tree' | 'bush', variant: number): BufferGeometry => {
    const key = `${kind}${variant}`, known = drawn.get(key);
    if (known) return known;
    const g = keep((kind === 'tree' ? treeShape : bushShape)(theme, variant));
    drawn.set(key, g);
    return g;
  };
  const at = (p: Prop, m = new Matrix4()) => m.compose(
    new Vector3(p.x, scenery.height(p.x, p.z) + (p.kind === 'bale' ? p.lift ?? 0 : 0), p.z),
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), p.heading),
    new Vector3(1, 1, 1).multiplyScalar(p.scale ?? 1));

  const far: Material[] = [];
  const instance = (geometry: BufferGeometry, material: Material, list: readonly Prop[], cast: boolean, tint?: (p: Prop) => Color) => {
    const m = new InstancedMesh(geometry, material, list.length);
    list.forEach((p, i) => {
      const home = at(p);
      m.setMatrixAt(i, home);
      // The picture of a tree always stands upright: gone once the tree does not.
      standIns.instance(p, m, i, home, far.includes(material));
      if (tint) m.setColorAt(i, tint(p));
    });
    m.castShadow = cast;
    // Leaves are full of holes, which cards hide badly: after whatever is solid.
    if (material === leaf || far.includes(material)) m.renderOrder = 5;
    m.computeBoundingSphere();
    group.add(m);
    keep(m);
    return m;
  };

  /** Sorts props of a kind into heaps that share a mesh. */
  const heaps = (kind: Prop['kind'], variants: number, patch = Infinity) => {
    const out = new Map<string, Prop[]>();
    for (const p of placed) {
      if (p.kind !== kind) continue;
      const v = lookOf(p, variants);
      const key = patch === Infinity ? `${v}` : `${v}|${Math.floor(p.x / patch)}|${Math.floor(p.z / patch)}`;
      const list = out.get(key);
      if (list) list.push(p);
      else out.set(key, [p]);
    }
    return [...out].map(([key, list]) => ({ variant: Number(key.split('|')[0]), list }));
  };
  const simple = (kind: Prop['kind'], variants: number, shape: (v: number) => BufferGeometry, material: Material = solid, patch?: number) => {
    const shapes = new Map<number, BufferGeometry>();
    for (const { variant, list } of heaps(kind, variants, patch)) {
      const g = shapes.get(variant) ?? keep(shape(variant));
      shapes.set(variant, g);
      instance(g, material, list, true);
    }
  };
  // On a long way down most bales are out of sight.
  const parted = map.beyond ? PATCH * 1.4 : undefined;

  simple('cone', 1, cone);
  simple('post', TEAM.length, post);
  simple('flag', TEAM.length, flag, cloth);
  const straw = keep(decorate(strawMaterial(), shared, { ...lit, key: 'straw' }));
  simple('bale', BALES, baleShape, straw, parted);
  simple('tyres', STACKS, tyres);
  for (const kind of LOOSE_LOOKS) simple(kind, LOOSE_SETS, (n) => looseShape(kind, n));
  simple('rock', 4, (n) => rock(n, theme));
  simple('light', 1, mast);
  simple('tent', TEAM.length, tent);
  const people = keep(decorate(new MeshLambertMaterial({ vertexColors: true }), shared, {
    ...lit, key: 'people', vertexHead: 'uniform float uTime;', vertex: [['#include <begin_vertex>', `$&${SWAY}`]],
  }));
  simple('stand', 1, () => stand(team(1)), people);
  for (const { variant, list } of heaps('fence', 2, PATCH * 1.5)) instance(keep(fence(theme, variant)), solid, list, true);

  // Trees and bushes: themselves near by, their pictures far off.
  const swaps: { near: InstancedMesh; far: InstancedMesh; centre: Vector3; radius: number }[] = [];
  const leafTint = (p: Prop) => {
    const h = hash2(Math.round(p.x * 13), Math.round(p.z * 13), 4);
    const c = new Color(look.leaves[Math.floor(h * look.leaves.length)]!);
    // Rime on those high up.
    if (look.snow) c.lerp(new Color(0xffffff), 0.45 * Math.min(1, Math.max(0, (scenery.height(p.x, p.z) - 55) / 40)));
    // The picture of the leaves is mid grey-green, so tints are turned up to match.
    return c.multiplyScalar(LEAF_LIGHT * (0.82 + 0.4 * hash2(Math.round(p.x * 7), Math.round(p.z * 7), 9)));
  };
  const groves: { kind: 'tree' | 'bush'; variant: number; list: Prop[]; near: boolean }[] = [];
  const isCactus = (kind: string, variant: number) => theme === 'desert' && kind === 'tree' && variant % 2 === 0;
  for (const kind of ['tree', 'bush'] as const)
    for (const { variant, list } of heaps(kind, kind === 'tree' ? 5 : 3, PATCH)) groves.push({ kind, variant, list, near: true });
  // Beyond the map: those along its edge can be ridden up to, the rest are never more than a picture.
  const beyond = new Map<string, Prop[]>();
  for (const p of scenery.trees) {
    const close = scenery.past(p.x, p.z) < BESIDE, size = close ? PATCH : 200;
    const key = `${(p.variant ?? 0) % 5}|${close ? 1 : 0}|${Math.floor(p.x / size)}|${Math.floor(p.z / size)}`;
    beyond.set(key, [...(beyond.get(key) ?? []), p]);
  }
  for (const [key, list] of beyond) {
    const [variant, close] = key.split('|').map(Number);
    groves.push({ kind: 'tree', variant: theme === 'desert' ? 0 : variant!, list, near: close === 1 });
  }
  const leafy = groves.filter((g) => !isCactus(g.kind, g.variant));
  for (const g of leafy) shapeOf(g.kind, g.variant);
  const keys = [...drawn.keys()];
  if (keys.length > 0) {
    const pictures = keep(drawTrees(renderer, [...drawn.values()], leaf.map!, LEAF_EDGE));
    const flat = keep(decorate(new MeshLambertMaterial({ map: pictures.colour, alphaTest: 0.3, alphaToCoverage: true }), shared, {
      ...lit, key: `far leaf${theme}`, uniforms: { uFacing: { value: pictures.facing } },
      vertexHead: 'uniform float uTime; varying vec3 vRight; varying vec3 vTo;',
      vertex: [['#include <begin_vertex>', `$&${WIND}
        // Upright, turned to the camera. What the instance turns it by is taken off again.
        vTo = normalize( vec3( cameraPosition.x - home.x, 0.0, cameraPosition.z - home.z ) );
        vRight = vec3( vTo.z, 0.0, - vTo.x );
        vec3 stands = vRight * position.x + vec3( 0.0, position.y, 0.0 ) + blown;
        mat3 turned = mat3( instanceMatrix );
        transformed = transpose( turned ) * stands / dot( turned[0], turned[0] );
      `]],
      fragmentHead: `${LEAF}\n${sunColour}\nuniform sampler2D uFacing; varying vec3 vRight; varying vec3 vTo;`,
      fragment: [
        ['#include <map_fragment>', `vec4 seen = texture2D( map, vMapUv );
          vec2 texel = vMapUv * vec2( textureSize( map, 0 ) );
          diffuseColor.a = min( 1.0, seen.a * ( 1.15 + 0.55 * max( 0.0, 0.5 * log2( max( dot( dFdx( texel ), dFdx( texel ) ), dot( dFdy( texel ), dFdy( texel ) ) ) ) ) ) );
          // At its edges the picture is mixed with nothing: taken out again, or every far tree has a dark rim.
          float whole = 1.0 / max( seen.a, 0.03 );
          seen.rgb = min( seen.rgb * whole, 1.0 );
          diffuseColor.rgb *= seen.rgb * seen.rgb * 1.05;`],
        ['#include <normal_fragment_begin>', `vec3 faces = min( texture2D( uFacing, vMapUv ).xyz * whole, 1.0 ) * 2.0 - 1.0;
          vec3 normal = normalize( ( viewMatrix * vec4( vRight * faces.x + vec3( 0.0, faces.y, 0.0 ) + vTo * faces.z, 0.0 ) ).xyz );
          vec3 nonPerturbedNormal = normal;`],
        ['#include <lights_fragment_end>', THROUGH],
      ],
    }));
    far.push(flat);
    const cards = keys.map((_, i) => pictures.card(i));
    for (const { kind, variant, list, near } of leafy) {
      const away = instance(cards[keys.indexOf(`${kind}${variant}`)]!, flat, list, false, leafTint);
      if (!near) continue;
      const close = instance(shapeOf(kind, variant), leaf, list, true, leafTint);
      // The picture's own sphere is that of a flat card.
      const sphere = close.boundingSphere!;
      away.boundingSphere = sphere.clone();
      swaps.push({ near: close, far: away, centre: sphere.center.clone(), radius: sphere.radius });
    }
  }
  for (const { variant, list } of heaps('bough', 3)) instance(keep(boughShape(theme, variant)), leaf, list, false, leafTint);
  const thorny = groves.filter((g) => isCactus(g.kind, g.variant));
  if (thorny.length > 0) {
    const shape = keep(cactus(new Kit()));
    for (const { list, near } of thorny) instance(shape, solid, list, near);
  }

  // Buildings, ledges and the like, merged by neighbourhood.
  const built = map.props.filter((p) => p.size);
  const blocks = new Map<string, { kit: SkinKit; runs: { p: Prop; home: Matrix4; from: number; count: number }[] }>();
  /** Does another of them go on from this end at the same height? */
  const goesOn = (p: Prop, end: 1 | -1) => {
    const reach = (q: Prop, e: number) => ({
      x: q.x + e * (q.size!.long / 2) * Math.sin(q.heading), z: q.z + e * (q.size!.long / 2) * Math.cos(q.heading),
      y: (q.lift ?? 0) + q.size!.high + (e > 0 ? (q.rise ?? 0) : 0),
    });
    const me = reach(p, end);
    return built.some((q) => q !== p && q.kind !== 'building' && [-1, 1].some((e) => {
      const o = reach(q, e);
      return Math.hypot(o.x - me.x, o.z - me.z) < 0.3 && Math.abs(o.y - me.y) < 0.12;
    }));
  };
  for (const p of built) {
    const shape = builtShape(p, theme, [goesOn(p, -1), goesOn(p, 1)]);
    if (!shape) continue;
    const key = `${Math.floor(p.x / 100)}|${Math.floor(p.z / 100)}`;
    let block = blocks.get(key);
    if (!block) blocks.set(key, block = { kit: new SkinKit(), runs: [] });
    const home = at(p), from = block.kit.vertices;
    block.kit.add(shape.build(), home);
    if (p.kind in BREAKS) block.runs.push({ p, home, from, count: block.kit.vertices - from });
  }
  if (blocks.size > 0) {
    const skinned = keep(skinMaterial(shared, look));
    for (const { kit, runs } of blocks.values()) {
      const m = new Mesh(keep(kit.build()), skinned);
      m.castShadow = m.receiveShadow = true;
      // The shade baked from above falls on their tops too.
      m.userData.top = true;
      group.add(m);
      for (const r of runs) standIns.merged(r.p, m.geometry, r.from, r.count, r.home);
    }
  }

  // Boards, gates and banners: one mesh for the frames and one for all the words.
  const boards = map.props.filter((p) => textOf(p) !== null);
  if (boards.length > 0) {
    const text = words(boards.map((p) => `${styleOf(p)}${textOf(p)}`));
    keep(text.texture);
    const frames = new Kit(), faces = new Kit();
    const runs: { p: Prop; home: Matrix4; frame: number; face: number; corners: number; sides: number }[] = [];
    for (const p of boards) {
      const f = new Kit(), t = new Kit();
      const uv = text.uv(textOf(p)!, styleOf(p));
      /** Both sides of a face across the heading. Riders come from -Z, so that is the front. */
      const both = (w: number, h: number, y: number, z: number) => {
        t.quad([w / 2, y, -z], [-w / 2, y, -z], [-w / 2, y + h, -z], [w / 2, y + h, -z], uv);
        const back = p.kind !== 'arrow' ? uv : text.uv(textOf(p)!, styleOf(p));
        t.quad([-w / 2, y, z], [w / 2, y, z], [w / 2, y + h, z], [-w / 2, y + h, z], back);
      };
      if (p.kind === 'sign') {
        board(f, 2.8, 0.7, 1.75);
        both(2.8, 0.7, 1.75, 0.03);
      } else if (p.kind === 'arrow') {
        board(f, 2.2, 0.55, 0.75);
        both(2.2, 0.55, 0.75, 0.03);
      } else if (p.kind === 'banner') {
        // Along the heading, on short legs.
        f.color(0x33373c);
        for (const z of [-1.4, 0, 1.4]) f.box([0.05, 0.95, 0.05], [0, 0.42, z]);
        // In strips, so that the cloth can crumple.
        const [u0, v0, u1, v1] = uv, STRIPS = 10;
        for (let i = 0; i < STRIPS; i++)
          for (const [y0, y1] of [[0, 0.5], [0.5, 1]] as const) {
            const a = i / STRIPS, b = (i + 1) / STRIPS;
            const part = [u0 + (u1 - u0) * a, v0 + (v1 - v0) * y0, u0 + (u1 - u0) * b, v0 + (v1 - v0) * y1] as const;
            for (const x of [1, -1])
              t.quad([0.03 * x, 0.12 + 0.78 * y0, x * (1.5 - 3 * a)], [0.03 * x, 0.12 + 0.78 * y0, x * (1.5 - 3 * b)],
                [0.03 * x, 0.12 + 0.78 * y1, x * (1.5 - 3 * b)], [0.03 * x, 0.12 + 0.78 * y1, x * (1.5 - 3 * a)], part);
          }
      } else {
        const { s } = map.route.locate(p.x, p.z);
        const half = map.route.halfWidth(s) + 0.9, top = 5.6, c = team(p.variant ?? 0);
        for (const side of [-1, 1]) {
          const x = side * half;
          for (const [dx, dz] of [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]] as const)
            f.color(0xb4b9bf).bar([x + dx, -0.3, dz], [x + dx, top, dz], 0.03, 0.03, 5, true);
          for (let i = 0; i < 9; i++)
            f.bar([x - 0.2, i * 0.62, -0.2], [x + 0.2, (i + 1) * 0.62, -0.2], 0.014, 0.014, 4, true).bar([x + 0.2, i * 0.62, 0.2], [x - 0.2, (i + 1) * 0.62, 0.2], 0.014, 0.014, 4, true);
          f.color(c).box([0.6, 1.5, 0.6], [x, 0.75, 0]);
        }
        f.color(0x1b1e22).box([half * 2 + 0.6, 1.15, 0.3], [0, top - 0.55, 0]);
        f.color(c).box([half * 2 + 0.7, 0.12, 0.34], [0, top + 0.08, 0]).box([half * 2 + 0.7, 0.08, 0.34], [0, top - 1.16, 0]);
        both(4.4, 1.05, top - 1.08, 0.16);
        // Bunting along the underside.
        const flags = Math.round(half * 2 / 0.5);
        for (let i = 0; i < flags; i++) {
          const x = -half + 0.25 + i * 0.5, sag = 0.16 * Math.sin(((i % 6) / 5) * Math.PI), y = top - 1.2 - sag;
          f.color(i % 2 ? WHITE : team(i >> 1));
          f.quad([x + 0.2, y, 0], [x - 0.2, y, 0], [x, y - 0.42, 0.03], [x, y - 0.42, 0.03]).quad([x - 0.2, y, 0], [x + 0.2, y, 0], [x, y - 0.42, 0.03], [x, y - 0.42, 0.03]);
        }
        // A chequered line on the ground, laid over whatever shape it has.
        const n = Math.round(half * 2 / 0.45), sin = Math.sin(p.heading), cos = Math.cos(p.heading);
        for (let i = 0; i < n; i++)
          for (let j = 0; j < 2; j++) {
            const x0 = -half + 0.6 + ((half * 2 - 1.2) * i) / n, x1 = x0 + (half * 2 - 1.2) / n, z0 = j * 0.32 - 0.32, z1 = z0 + 0.32;
            const c4 = ([[x0, z1], [x1, z1], [x1, z0], [x0, z0]] as const).map(([x, z]): P3 => {
              const wx = p.x + x * cos + z * sin, wz = p.z - x * sin + z * cos;
              return [wx, ground.height(wx, wz) + 0.012, wz];
            });
            frames.color((i + j) % 2 ? 0xb9b2a4 : 0x25221f).quad(c4[0]!, c4[1]!, c4[2]!, c4[3]!);
          }
      }
      const m = at(p);
      runs.push({ p, home: m, frame: frames.vertices, face: faces.vertices, corners: f.vertices, sides: t.vertices });
      frames.add(f.build(), m);
      faces.add(t.build(), m);
    }
    const printed = keep(decorate(new MeshLambertMaterial({ map: text.texture, vertexColors: true }), shared, { ...lit, key: 'words' }));
    for (const [kit, material] of [[frames, single], [faces, printed]] as const) {
      const m = new Mesh(keep(kit.build()), material);
      m.castShadow = true;
      group.add(m);
      for (const r of runs)
        if (kit === frames) standIns.merged(r.p, m.geometry, r.frame, r.corners, r.home);
        else standIns.merged(r.p, m.geometry, r.face, r.sides, r.home);
    }
  }

  // Soft dark where things meet the ground: the sun's own shade is baked, this is the light of the sky they keep out.
  const ROUND: Partial<Record<Prop['kind'], readonly [wide: number, long: number]>> = {
    tree: [1.5, 1.5], bush: [0.95, 0.95], rock: [1.05, 0.9], bale: [0.62, 0.95], tyres: [0.62, 0.62], cone: [0.3, 0.3], fence: [0.35, 1.45],
    tent: [2.2, 2.2], light: [1.1, 1.1], stand: [6.6, 3.8], crate: [0.5, 0.5], pallet: [0.7, 0.8], bin: [0.42, 0.42], carton: [0.4, 0.48], barrel: [0.45, 0.45], roadsign: [0.16, 0.16], pot: [0.45, 0.45], post: [0.2, 0.2], banner: [0.25, 1.6],
    cow: [0.7, 1.4], horse: [0.65, 1.4], pig: [0.45, 0.8], sheep: [0.5, 0.75], dog: [0.28, 0.5], chicken: [0.22, 0.26], tractor: [1.9, 2.8], wagon: [1.8, 2.7], pickup: [1.5, 3.2], roundbale: [1, 1], utility: [0.4, 0.4], trough: [1.4, 1.4],
  };
  const resting = placed.filter((p) => ROUND[p.kind] && !(p.kind === 'bale' && p.lift));
  if (resting.length > 0) {
    const flat = keep(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
    const dark = keep(new ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      vertexShader: 'varying vec3 vAt; void main() { vec4 p = modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); vAt = vec3( position.xz, - p.z ); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying vec3 vAt; void main() { float r = 1.0 - min( 1.0, length( vAt.xy ) ); gl_FragColor = vec4( 0.03, 0.025, 0.02, 0.62 * r * r * ( 3.0 - 2.0 * r ) * ( 1.0 - smoothstep( 40.0, 90.0, vAt.z ) ) ); }',
    }));
    const m = new InstancedMesh(flat, dark, resting.length);
    const up = new Vector3(0, 1, 0), lie = new Quaternion(), turn = new Quaternion(), size = new Vector3(), spot = new Vector3(), matrix = new Matrix4();
    resting.forEach((p, i) => {
      const n = ground.normal(p.x, p.z), [w, l] = ROUND[p.kind]!, k = p.scale ?? 1;
      lie.setFromUnitVectors(up, spot.set(n.x, n.y, n.z)).multiply(turn.setFromAxisAngle(up, p.heading));
      m.setMatrixAt(i, matrix.compose(spot.set(p.x, ground.height(p.x, p.z) + 0.025, p.z), lie, size.set(w * k, 1, l * k)));
      standIns.instance(p, m, i, matrix.clone(), true);
    });
    m.renderOrder = 1;
    m.computeBoundingSphere();
    group.add(m);
    keep(m);
  }

  return {
    group, standIns,
    view(eye, detail) {
      for (const s of swaps) {
        const close = s.centre.distanceTo(eye) - s.radius < DETAIL_AT * detail;
        s.near.visible = close;
        s.far.visible = !close;
      }
    },
    dispose() {
      for (const t of trash) t.dispose();
    },
  };
}
