/**
 * Corn and beans. Near the camera and in front of it every plant is there, in rows; further off the rows are cards with a picture of corn. Where a tire has been they lie flat.
 */
import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DataTexture, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, 
  DynamicDrawUsage, Matrix4, Mesh, MeshLambertMaterial, SRGBColorSpace, Vector3, Vector4, type IUniform, type Object3D,
} from 'three';
import type { Farm, MapDef } from '../contracts/map.ts';
import type { Quality } from './quality.ts';
import { hash2, seeded } from './rand.ts';
import { decorate, type Shared } from './shade.ts';
import type { PlaceUniforms } from './terrain-material.ts';

/** From one row to the next, m. */
const ROW = 0.8;
/** How far from the camera single plants reach, m, and the cosine of how far to the side of its view. */
const REACH = 18, ASIDE = 0.4;
/** They are picked anew when the camera went this far, m, or turned this much. */
const WENT = 1.2, TURNED = 0.05;
/** Single plants cost too much below this share of plants. */
const LEAST = 0.4;
/** What is flat is remembered in squares this big, m. */
const TROD = 0.5;
/** Fields go on this far past the edge of the map. */
const PAST = 130;

/** Colored corners, and which way each leaf faces. */
class Plant {
  private at: number[] = [];
  private normal: number[] = [];
  private colour: number[] = [];
  private index: number[] = [];
  private paint = new Color();

  /** A ribbon through points, `wide` across `side` at each; the last point is its tip. */
  ribbon(points: readonly (readonly [x: number, y: number, z: number, wide: number])[], side: readonly [number, number], shades: readonly number[], up: number): void {
    const n = this.at.length / 3;
    points.forEach(([x, y, z, w], i) => {
      this.paint.setHex(shades[Math.min(i, shades.length - 1)]!);
      for (const s of i === points.length - 1 ? [0] : [-1, 1]) {
        this.at.push(x + side[0] * w * s, y, z + side[1] * w * s);
        const l = Math.hypot(side[1], up, side[0]);
        this.normal.push(-side[1] / l, up / l, side[0] / l);
        this.colour.push(this.paint.r, this.paint.g, this.paint.b);
      }
    });
    for (let i = 0; i + 1 < points.length; i++) {
      const a = n + i * 2;
      this.index.push(a, a + 1, a + 2);
      if (i + 2 < points.length) this.index.push(a + 2, a + 1, a + 3);
    }
  }

  build(): InstancedBufferGeometry {
    const g = new InstancedBufferGeometry();
    for (const [name, list] of [['position', this.at], ['normal', this.normal], ['color', this.colour]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(list), 3));
    g.setIndex(this.index);
    return g;
  }
}

const LEAF = [0x2f5216, 0x4f7d26, 0x86a846] as const;
/** Head high and more: a stalk, leaves that arch and hang on both sides, an ear with its silk, a tassel. */
function corn(): InstancedBufferGeometry {
  const p = new Plant(), next = seeded(31);
  for (const side of [[1, 0], [0, 1]] as const) p.ribbon([[0, -0.05, 0, 0.02], [0, 1.3, 0, 0.016], [0, 2.32, 0, 0]], side, [0x4e6a2a, 0x5f8433, 0x8a9a4a], 0.3);
  for (let i = 0; i < 8; i++) {
    const y = 0.35 + i * 0.23, a = i * Math.PI + (next() - 0.5) * 1.3, long = (0.72 - Math.abs(i - 4) * 0.055) * (0.85 + 0.3 * next()), up = 0.34 + 0.1 * next();
    const x = Math.cos(a), z = Math.sin(a), side = [-z, x] as const;
    p.ribbon([[0, y, 0, 0.022], [x * long * 0.4, y + up * 0.85, z * long * 0.4, 0.045], [x * long * 0.8, y + up * 0.6, z * long * 0.8, 0.032], [x * long * 1.05, y + up * 0.02, z * long * 1.05, 0]], side, LEAF, 1.5);
  }
  p.ribbon([[0.02, 1.02, 0, 0.02], [0.1, 1.2, 0.01, 0.036], [0.15, 1.36, 0.01, 0]], [0, 1], [0x7d9a45, 0xa9b65c, 0x7a3f1c], 0.6);
  for (let i = 0; i < 5; i++) {
    const a = i * 2.5, r = i === 0 ? 0 : 0.13;
    p.ribbon([[0, 2.2, 0, 0.012], [Math.cos(a) * r * 1.4, 2.56 + (i === 0 ? 0.12 : 0), Math.sin(a) * r * 1.4, 0]], [-Math.sin(a), Math.cos(a)], [0x9a8a4a, 0xc2a662], 1);
  }
  return p.build();
}

/** Knee-high bushes that close the row. */
function beans(): InstancedBufferGeometry {
  const p = new Plant(), next = seeded(32);
  for (let i = 0; i < 10; i++) {
    const a = i * 2.4, r = 0.1 + 0.28 * Math.sqrt(i / 10), y = 0.78 - 0.62 * (i / 10) + 0.08 * next(), x = Math.cos(a), z = Math.sin(a), l = 0.16 + 0.05 * next();
    p.ribbon([[x * (r - l), y - 0.03, z * (r - l), 0.03], [x * r, y + 0.03, z * r, 0.11], [x * (r + l), y - 0.05, z * (r + l), 0]], [-z, x], [0x315a1a, i % 3 ? 0x4d8428 : 0x679a34, 0x7fae44], 2.2);
  }
  return p.build();
}

/** A stretch of row from the side, 2.4 m of it by 2.7 m, for far off. */
function picture(): CanvasTexture {
  const canvas = document.createElement('canvas'), W = canvas.width = 512, H = canvas.height = 512, c = canvas.getContext('2d')!, next = seeded(33);
  const px = H / 2.7;
  const blade = (x: number, y: number, dir: number, long: number, shade: string) => {
    const tx = x + dir * long * px, my = y - (0.3 + 0.12 * next()) * px;
    c.fillStyle = shade;
    for (const wrap of [-W, 0, W]) {
      c.beginPath();
      c.moveTo(x + wrap, y + 4);
      c.quadraticCurveTo(x + wrap + dir * long * px * 0.45, my - 8, tx + wrap, y + (0.1 * next() - 0.02) * px);
      c.quadraticCurveTo(x + wrap + dir * long * px * 0.4, my + 13, x + wrap, y - 5);
      c.fill();
    }
  };
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 9; i++) {
      const x = ((i + 0.5 * (row % 2) + 0.4 * next()) / 9) * W, tall = 2.2 + 0.25 * next(), dim = 0.5 + 0.25 * row;
      const green = (g: number) => `rgb(${Math.round(0.62 * g * dim)},${Math.round(g * dim)},${Math.round(0.28 * g * dim)})`;
      c.fillStyle = green(120);
      c.fillRect(x - 3, H - tall * px, 6, tall * px);
      for (let k = 0; k < 10; k++) blade(x, H - (0.25 + k * 0.2 + 0.08 * next()) * px, k % 2 ? 1 : -1, 0.3 + 0.26 * next(), green(100 + 9 * k + 26 * next()));
      c.strokeStyle = `rgb(${Math.round(205 * dim)},${Math.round(178 * dim)},${Math.round(104 * dim)})`;
      c.lineWidth = 3.5;
      for (let k = -2; k <= 2; k++) {
        c.beginPath();
        c.moveTo(x, H - (tall - 0.06) * px);
        c.quadraticCurveTo(x + k * 5, H - (tall + 0.16) * px, x + k * 13, H - (tall + 0.25 - 0.03 * k * k) * px);
        c.stroke();
      }
    }
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const FIELD = `
  uniform sampler2D uTrod; uniform vec4 uCropRect; uniform float uNear; uniform float uTime; uniform vec4 uClear;
  vec2 trodAt( vec2 spot ) { return textureLod( uTrod, ( spot - uCropRect.xy ) * uCropRect.zw, 0.0 ).rg; }
  // What stands between the camera and the rider ducks, or nobody could see where they ride.
  float ducks( vec2 spot ) {
    vec2 line = uClear.xz - cameraPosition.xz; float l = max( dot( line, line ), 0.01 );
    return mix( l < 200.0 ? 0.16 : 1.0, 1.0, smoothstep( 0.55, 1.15, distance( spot, cameraPosition.xz + line * clamp( dot( spot - cameraPosition.xz, line ) / l, 0.0, 0.93 ) ) ) );
  }
  // Waves of wind that run over the whole field.
  float windy( vec2 spot ) { return 0.6 * sin( uTime * 1.1 + spot.x * 0.16 + spot.y * 0.1 ) + 0.4 * sin( uTime * 2.7 + spot.x * 0.7 - spot.y * 0.5 ); }
`;

export interface Crops {
  meshes: Object3D[];
  view(eye: Vector3, ahead: Vector3, q: Quality): void;
  /** A wheel rolled from one spot to another: what stands there goes down. */
  tread(x0: number, z0: number, x1: number, z1: number): void;
  dispose(): void;
}

export function createCrops(map: MapDef, farm: Farm, shared: Shared, place: PlaceUniforms, height: (x: number, z: number) => number): Crops {
  const { region: r } = map, wide = r.x1 - r.x0, deep = r.z1 - r.z0;
  const trash: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => (trash.push(x), x);

  // ---- What grows where: a metre to a square, each asked at its middle ----
  const cover = new Uint8Array(wide * deep * 2);
  for (let j = 0; j < deep; j++) for (let i = 0; i < wide; i++) {
    const kind = farm.crop(r.x0 + i + 0.5, r.z0 + j + 0.5);
    if (kind) cover[(j * wide + i) * 2 + kind - 1] = 255;
  }
    const tw = wide / TROD, td = deep / TROD, trod = new Uint8Array(tw * td * 4), trodden = keep(new DataTexture(trod, tw, td));
  trodden.needsUpdate = true;
  const uNear = { value: REACH };
  const uniforms: Record<string, IUniform> = {
    uTrod: { value: trodden }, uCropRect: { value: new Vector4(r.x0, r.z0, 1 / wide, 1 / deep) }, uNear,
  };
  /** Light that comes through the leaves, and less of it the deeper down. */
  const lit = 'float sunlit = smoothstep( 0.1, 0.95, vHigh );';
  const glow = ['#include <color_fragment>', `$&
    diffuseColor.rgb *= ( 0.45 + 0.65 * vHigh ) * ( 1.0 + vec3( 1.1, 0.95, 0.25 ) * vHigh * pow( max( 0.0, dot( normalize( vWorld - cameraPosition ), uSun ) ), 3.0 ) );`] as const;

  // ---- Single plants ----
  const grows = (x: number, z: number, kind: 0 | 1) => {
    const i = Math.floor(x - r.x0), j = Math.floor(z - r.z0);
    return i >= 0 && j >= 0 && i < wide && j < deep && cover[(j * wide + i) * 2 + kind]! > 127;
  };
  const near: { mesh: Mesh<InstancedBufferGeometry, MeshLambertMaterial>; spots: InstancedBufferAttribute; step: number; kind: 0 | 1 }[] = [];
  for (const [kind, shape, step, tall] of [[0, corn(), 0.32, 2.6], [1, beans(), 0.4, 0.8]] as const) {
    const g = keep(shape), spots = new InstancedBufferAttribute(new Float32Array(Math.ceil((3.2 * REACH * REACH) / (ROW * step)) * 2), 2);
    spots.setUsage(DynamicDrawUsage);
    g.setAttribute('spot', spots);
    g.instanceCount = 0;
    const material = keep(decorate(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), shared, {
      key: kind ? 'beans' : 'corn', uniforms: { ...place, ...uniforms },
      vertexHead: `attribute vec2 spot; uniform sampler2D uHeights; uniform vec4 uSurfaceRect; varying float vHigh;\n${FIELD}`,
      vertex: [
        ['#include <beginnormal_vertex>', `
          vec3 luck = fract( sin( vec3( dot( spot, vec2( 12.99, 78.23 ) ), dot( spot, vec2( 39.35, 11.13 ) ), dot( spot, vec2( 73.16, 52.24 ) ) ) ) * 43758.5 );
          vec2 stands = spot + ( luck.xy - 0.5 ) * vec2( 0.16, 0.2 );
          float angle = luck.z * 6.2831853;
          mat2 turn = mat2( cos( angle ), sin( angle ), - sin( angle ), cos( angle ) );
          vec3 objectNormal = vec3( turn * normal.xz, normal.y ).xzy;`],
        ['#include <begin_vertex>', `
          float away = distance( spot, cameraPosition.xz );
          float grows = 1.0 - smoothstep( uNear - 1.5, uNear + 1.0, away );
          // One missing here and there, and none right in front of the lens.
          grows *= step( 0.05, fract( luck.x * 17.0 ) ) * smoothstep( 0.8, 1.7, away );
          float size = 0.84 + 0.28 * luck.y;
          vec3 transformed = vec3( turn * position.xz, position.y * ducks( spot ) ).xzy * size * grows;
          vHigh = clamp( position.y / ${tall.toFixed(1)}, 0.0, 1.0 );
          transformed.xz += windy( spot ) * vHigh * vHigh * ${kind ? '0.03' : '0.11'} * vec2( 1.0, 0.6 ) * grows;
          vec2 flat_ = trodAt( spot );
          if ( flat_.x > 0.3 ) {
            // Bent over along the way the wheel went, a little fanned out.
            float way = flat_.y * 6.2831853 + ( luck.x - 0.5 ) * 1.1;
            transformed.xz += vec2( sin( way ), cos( way ) ) * transformed.y * 0.85;
            transformed.y *= 0.05 + 0.1 * luck.y;
          }
          transformed += vec3( stands.x, textureLod( uHeights, ( stands - uSurfaceRect.xy ) * uSurfaceRect.zw, 0.0 ).r, stands.y );`],
      ],
      fragmentHead: 'varying float vHigh;', sunlight: lit, fragment: [glow, ['#include <normal_fragment_begin>', '$&\nnormal = normalize( vNormal );']],
    }));
    const mesh = new Mesh(g, material);
    mesh.frustumCulled = false;
    near.push({ mesh, spots, step, kind });
  }

  // ---- Rows far off: two crossed cards for every few plants, thinner and wider past the edge of the map ----
  const cards = keep(new BufferGeometry());
  {
    const at: number[] = [], uv: number[] = [], index: number[] = [];
    for (const [x, z] of [[1.2, 0.35], [0.35, -1.2]] as const) {
      const n = at.length / 3;
      at.push(-x, -0.05, -z, x, -0.05, z, x, 2.65, z, -x, 2.65, -z);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      index.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    cards.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
    cards.setAttribute('normal', new BufferAttribute(new Float32Array(at.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
    cards.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    cards.setIndex(index);
  }
  const rows = keep(decorate(new MeshLambertMaterial({ map: keep(picture()), alphaTest: 0.4, alphaToCoverage: true, side: DoubleSide }), shared, {
    key: 'corn rows', uniforms, vertexHead: `varying float vHigh;\n${FIELD}`,
    vertex: [['#include <begin_vertex>', `$&
      vec2 spot = instanceMatrix[3].xz;
      float away = distance( spot, cameraPosition.xz );
      vHigh = uv.y;
      transformed.y *= uNear > 0.0 ? smoothstep( uNear - 3.5, uNear - 1.0, away ) : smoothstep( 1.0, 2.2, away );
      transformed.y *= ducks( spot );
      if ( trodAt( spot ).x > 0.3 ) transformed.y *= 0.12;
      // Beans have no tassels.
      if ( length( instanceMatrix[1] ) < 0.5 ) vMapUv.y *= 0.77;
      transformed.xz += windy( spot ) * uv.y * uv.y * 0.1;`]],
    fragmentHead: 'varying float vHigh;', sunlight: lit,
    fragment: [
      ['#include <map_fragment>', `$&
      // Small versions of the picture are thinner than the leaves were.
      vec2 texel = vMapUv * 512.0;
      diffuseColor.a = min( 1.0, diffuseColor.a * ( 1.0 + 0.35 * max( 0.0, 0.5 * log2( max( dot( dFdx( texel ), dFdx( texel ) ), dot( dFdy( texel ), dFdy( texel ) ) ) ) ) ) );`],
      glow, ['#include <normal_fragment_begin>', '$&\nnormal = normalize( vNormal );'],
    ],
  }));
  const heaps = new Map<string, { x: number; z: number; big: number; tall: number }[]>();
  const sow = (x: number, z: number, big: number, square: number) => {
    const px = x + (hash2(x * 10, z * 10, 1) - 0.5) * 0.7, pz = z + (hash2(x * 10, z * 10, 2) - 0.5) * 0.7, kind = farm.crop(px, pz);
    if (!kind) return;
    const key = `${Math.floor(x / square)}|${Math.floor(z / square)}|${big}`, spot = { x: px, z: pz, big, tall: kind === 1 ? 1 : 0.31 };
    const list = heaps.get(key);
    if (list) list.push(spot);
    else heaps.set(key, [spot]);
  };
  for (let x = r.x0 + 1; x < r.x1; x += 1.9) for (let z = r.z0 + 1; z < r.z1; z += 2.1) sow(x, z, 1, 170);
  for (let x = r.x0 - PAST; x < r.x1 + PAST; x += 4.4) for (let z = r.z0 - PAST; z < r.z1 + PAST; z += 4.4)
    if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) sow(x, z, 2.1, 300);
  const m = new Matrix4(), tint = new Color(), far: Object3D[] = [];
  for (const list of heaps.values()) {
    const mesh = keep(new InstancedMesh(cards, rows, list.length));
    list.forEach(({ x, z, big, tall }, i) => {
      const h = hash2(x * 10, z * 10, 5);
      m.makeRotationY((h - 0.5) * 0.7).scale({ x: big, y: tall * (0.92 + 0.16 * h), z: big } as Vector3).setPosition(x, height(x, z), z);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, tall < 1 ? tint.setRGB(0.72, 0.8, 0.6) : tint.setScalar(0.92 + 0.2 * h));
    });
    mesh.castShadow = list[0]!.big === 1;
    mesh.renderOrder = 4;
    mesh.computeBoundingSphere();
    far.push(mesh);
  }

  const stood = new Vector3(Infinity, 0, 0), faced = new Vector3();
  let thick = -1;
  /** Fills in the plants round `eye` that can be seen. The rows stay where they are, so nothing moves but the edge. */
  const pick = (n: (typeof near)[number], eye: Vector3, ahead: Vector3, share: number) => {
    const list = n.spots.array as Float32Array, l = Math.hypot(ahead.x, ahead.z), ax = ahead.x / l, az = ahead.z / l, all = l < 0.5;
    let count = 0;
    for (let i = Math.floor((eye.x - REACH) / ROW); i * ROW < eye.x + REACH; i++)
      for (let j = Math.floor((eye.z - REACH) / n.step); j * n.step < eye.z + REACH; j++) {
        const x = (i + 0.5) * ROW, z = (j + 0.5) * n.step, dx = x - eye.x, dz = z - eye.z, d = Math.hypot(dx, dz);
        if (d > REACH || (!all && d > 4 && dx * ax + dz * az < ASIDE * d) || !grows(x, z, n.kind) || (share < 1 && hash2(i, j, 9) > share)) continue;
        list[count++] = x;
        list[count++] = z;
      }
    n.spots.clearUpdateRanges();
    n.spots.addUpdateRange(0, count);
    n.spots.needsUpdate = true;
    n.mesh.geometry.instanceCount = count / 2;
    n.mesh.visible = count > 0;
  };
  return {
    meshes: [...near.map((n) => n.mesh), ...far],
    view(eye, ahead, q) {
      const share = q.flora < LEAST ? 0 : Math.min(1, 0.4 + 0.6 * q.flora);
      uNear.value = share && REACH;
      if (share === thick && eye.distanceTo(stood) < WENT && ahead.distanceTo(faced) < TURNED) return;
      stood.copy(eye);
      faced.copy(ahead);
      thick = share;
      for (const n of near) pick(n, eye, ahead, share);
    },
    tread(x0, z0, x1, z1) {
      if (!grows(x1, z1, 0) && !grows(x1, z1, 1)) return;
      const way = ((Math.atan2(x1 - x0, z1 - z0) / (2 * Math.PI) + 1) % 1) * 255;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const i = Math.floor((x1 - r.x0) / TROD) + dx, j = Math.floor((z1 - r.z0) / TROD) + dz, k = (j * tw + i) * 4;
        if (i < 0 || j < 0 || i >= tw || j >= td || trod[k]! > 0 || (dx && dz)) continue;
        trod[k] = 255;
        trod[k + 1] = way;
        trodden.addUpdateRange(k, 4);
        trodden.needsUpdate = true;
      }
    },
    dispose: () => trash.forEach((t) => t.dispose()),
  };
}
