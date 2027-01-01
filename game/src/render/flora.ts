/**
 * Grass and loose stones round the camera. One draw call each: the plants stand
 * on a square that wraps round with the camera, and the vertex shader looks up
 * the ground under each, so the processor does nothing for them.
 */
import {
  Color, DoubleSide, FrontSide, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute,
  Mesh, MeshLambertMaterial, Vector2, type IUniform, type Vector3,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FLORA_MOST } from './quality.ts';
import { seeded } from './rand.ts';
import { decorate, type Shared } from './shade.ts';
import type { PlaceUniforms } from './terrain-material.ts';
import type { Look } from './theme.ts';

/** Full tufts round the bike, and plainer, wider ones that carry on to where single blades cannot be seen. */
const GRASS = 36, MEADOW = 132;
const STONES = 30;

/** Four random numbers for each plant. Those whose last is over `most` could never grow, whatever the ground, and are left out. */
function seeds(count: number, seed: number, most: number): InstancedBufferAttribute {
  const next = seeded(seed);
  const all = Float32Array.from({ length: count * 4 }, next);
  return new InstancedBufferAttribute(all.filter((_, i) => all[i | 3]! <= most), 4);
}

/** A tuft: blades fanning out from one point, a triangle each and two for the tall ones. */
function tuft(blades: number, plain = false): InstancedBufferGeometry {
  const next = seeded(5);
  const at: number[] = [], index: number[] = [];
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + next() * 0.8;
    const r = next() * 0.17, lean = 0.05 + next() * 0.17, h = 0.55 + next() * 0.45, w = plain ? 0.05 + next() * 0.03 : 0.012 + next() * 0.012;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, side = a + Math.PI / 2 + next();
    const n = at.length / 3;
    const dx = Math.cos(side) * w, dz = Math.sin(side) * w;
    if (plain) {
      at.push(x * 1.6 - dx, 0, z * 1.6 - dz, x * 1.6 + dx, 0, z * 1.6 + dz, x * 1.6 + Math.cos(a) * lean, h, z * 1.6 + Math.sin(a) * lean);
      index.push(n, n + 1, n + 2);
      continue;
    }
    const mx = x + Math.cos(a) * lean * 0.35, mz = z + Math.sin(a) * lean * 0.35;
    at.push(x - dx, 0, z - dz, x + dx, 0, z + dz, mx - dx * 0.8, h * 0.55, mz - dz * 0.8, mx + dx * 0.8, h * 0.55, mz + dz * 0.8,
      x + Math.cos(a) * lean, h, z + Math.sin(a) * lean);
    index.push(n, n + 1, n + 2, n + 2, n + 1, n + 3, n + 2, n + 3, n + 4);
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  // Never read, but without it Three leaves normals out of the shader.
  g.setAttribute('normal', new BufferAttribute(new Float32Array(at.length), 3));
  g.setIndex(index);
  return g;
}

const COMMON = `
  attribute vec4 seed;
  uniform sampler2D uHeights; uniform sampler2D uSurfaces; uniform sampler2D uRoute; uniform sampler2D uDetail;
  uniform vec4 uSurfaceRect; uniform vec4 uRouteRect; uniform vec2 uCentre; uniform float uPatch; uniform float uTime;
  uniform vec3 uA; uniform vec3 uB; uniform float uAmount; uniform float uFlowers; uniform float uHard; uniform float uVerge; uniform vec2 uFrom;
  varying vec3 vTint; varying float vSunlit; uniform vec3 uSun; uniform sampler2D uShade; uniform vec4 uShadeRect;
`;
const PLACE = `
  vec2 spot = uCentre + mod( seed.xy * uPatch - uCentre + uPatch * 0.5, uPatch ) - uPatch * 0.5;
  vec2 on = ( spot - uSurfaceRect.xy ) * uSurfaceRect.zw;
  vec4 four = textureLod( uSurfaces, on, 0.0 );
  float inside = step( 0.0, on.x ) * step( on.x, 1.0 ) * step( 0.0, on.y ) * step( on.y, 1.0 );
  float floor_ = textureLod( uHeights, on, 0.0 ).r;
  vec4 route = textureLod( uRoute, ( spot - uRouteRect.xy ) * uRouteRect.zw, 0.0 );
  float half_ = length( route.zw ) * 16.0;
  float edge = half_ > 1.0 ? abs( route.x ) / half_ : 9.0;
  float reach = 1.0 - smoothstep( 0.36, 0.5, length( spot - uCentre ) / uPatch );
  // One spot of shade for a whole tuft.
  vSunlit = 1.0 - textureLod( uShade, ( spot - uShadeRect.xy ) * uShadeRect.zw, 0.0 ).r;
  float a = seed.z * 6.2831853;
  mat2 turn = mat2( cos( a ), sin( a ), - sin( a ), cos( a ) );
`;

export interface Flora {
  group: Group;
  /** Moves the patches to where the camera looks. `amount` is how much of it to draw: 1 on High, up to `FLORA_MOST`. */
  update(eye: Vector3, ahead: Vector3, amount: number): void;
  dispose(): void;
}

export function createFlora(look: Look, shared: Shared, place: PlaceUniforms): Flora {
  const group = new Group();
  const parts: { mesh: Mesh<InstancedBufferGeometry, MeshLambertMaterial>; centre: Vector2; patch: number; full: number }[] = [];
  const from = new Vector2();
  const add = (
    geometry: InstancedBufferGeometry, count: number, patch: number, key: string, uniforms: Record<string, IUniform>,
    body: string, normal: string, most = 1,
  ) => {
    // The first ones are the same however many more there are.
    const seed = seeds(Math.round(count * FLORA_MOST), key.length * 7, most), full = seed.count / FLORA_MOST;
    geometry.setAttribute('seed', seed);
    geometry.instanceCount = Math.round(full);
    const centre = new Vector2();
    const material = decorate(new MeshLambertMaterial({ side: key === 'stones' ? FrontSide : DoubleSide, flatShading: key === 'stones' }), shared, {
      key,
      uniforms: { ...place, uCentre: { value: centre }, uPatch: { value: patch }, uFrom: { value: from }, ...uniforms },
      vertexHead: COMMON,
      vertex: [
        ['#include <beginnormal_vertex>', `${PLACE}\n${normal}`],
        ['#include <begin_vertex>', body],
      ],
      fragmentHead: 'varying vec3 vTint; varying float vSunlit;',
      sunlight: 'float sunlit = vSunlit;',
      fragment: [
        ['#include <color_fragment>', 'diffuseColor.rgb = vTint;'],
        // Lit like the ground it grows from, whichever way the blade faces.
        ['#include <normal_fragment_begin>', key !== 'stones' ? '$&\nnormal = normalize( vNormal );' : '$&'],
      ],
    });
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    group.add(mesh);
    parts.push({ mesh, centre, patch, full });
  };

  if (look.grassAmount > 0) for (const plain of [false, true])
    add(tuft(plain ? 5 : 6, plain), plain ? 9500 : 6200, plain ? MEADOW : GRASS, plain ? 'meadow' : 'grass', {
      uA: { value: new Color(look.grass[0]) }, uB: { value: new Color(look.grass[1]) }, uAmount: { value: look.grassAmount }, uVerge: { value: place.uPaving?.value || look.snow ? 0 : 1 }, // neither out of paving nor out of snow uFlowers: { value: look.grassAmount > 0.5 ? 1 : 0 },
    }, `
      float cover = max( 0.0, 1.0 - four.r - four.g - four.b - four.a );
      // It creeps out over the dirt along the track, thinner and shorter, so there is no line where it ends.
      float creeps = uVerge * ( four.r + four.g ) * smoothstep( 0.86, 1.06, edge ) * ( 1.0 - smoothstep( 1.25, 1.6, edge ) );
      cover = max( cover, creeps * 0.34 );
      float patchy = textureLod( uDetail, spot / 23.0, 0.0 ).b;
      float grows = inside * reach * step( seed.w, cover * uAmount * ( 0.35 + patchy * 1.1 ) ) * smoothstep( mix( 0.7, 0.12, uVerge ), mix( 0.95, 0.3, uVerge ), cover );
      // Nor right in front of the lens, once the camera has come down to a fallen rider.
      grows *= smoothstep( 0.7, 1.5, distance( vec3( spot.x, floor_ + 0.2, spot.y ), cameraPosition ) );
      float tall = ( 0.13 + 0.2 * fract( seed.w * 37.0 ) + 0.26 * step( 0.93, fract( seed.w * 91.0 ) ) ) * ( 0.55 + 0.8 * patchy ) * ( 0.5 + 0.5 * cover );
      ${plain ? `// Only from where the full tufts thin out.
      float off = distance( spot, uFrom );
      grows *= smoothstep( 13.0, 24.0, off ) * ( 0.75 + 0.012 * off );` : ''}
      // Rank along the edge of the track, where it whips past.
      tall *= 1.0 + 0.75 * smoothstep( 0.95, 1.1, edge ) * ( 1.0 - smoothstep( 1.35, 1.7, edge ) ) * step( 0.45, fract( seed.w * 17.0 ) );
      vec3 transformed = vec3( turn * ( position.xz * ${plain ? '( 1.0 + off * 0.022 )' : '1.25'} ), 0.0 ).xzy;
      transformed.y = position.y * tall;
      float sway = position.y * position.y * ( 0.05 + 0.05 * sin( uTime * 1.9 + spot.x * 0.35 + spot.y * 0.22 ) * ( 0.7 + 0.9 * sin( uTime * 0.6 + spot.x * 0.04 + spot.y * 0.025 ) ) + 0.025 * sin( uTime * 4.3 + a ) );
      transformed.x += sway * tall * 3.0;
      transformed = transformed * grows + vec3( spot.x, floor_ - 0.015, spot.y );
      vTint = mix( uA, uB, position.y * ( 0.45 + 0.55 * fract( seed.w * 53.0 ) ) ) * ( 0.75 + 0.5 * patchy );
      // Some tufts have gone to straw.
      vTint = mix( vTint, vTint * vec3( 1.7, 1.25, 0.95 ), uFlowers * step( 0.72, fract( seed.w * 29.0 ) + 0.35 * patchy - 0.1 ) * position.y );
      // A few in flower, in drifts.
      float flower = step( 0.93, fract( seed.w * 61.0 ) ) * smoothstep( 0.45, 0.6, textureLod( uDetail, spot / 41.0 + 0.3, 0.0 ).b ) * step( 0.9, position.y ) * uFlowers;
      vTint = mix( vTint, mix( vec3( 0.95, 0.75, 0.12 ), vec3( 0.95 ), step( 0.5, fract( seed.z * 7.0 ) ) ), flower );
      transformed.xz += ( position.xz ) * flower * 0.12;
      #ifdef FINE
        // Light comes through the blades towards the sun, and little of any reaches their feet.
        float through_ = pow( max( 0.0, dot( normalize( transformed - cameraPosition ), uSun ) ), 3.0 );
        vTint *= mix( 0.5, 1.12, position.y ) * ( 1.0 + vec3( 1.7, 1.5, 0.5 ) * through_ * vSunlit * position.y );
      #endif
    `, 'vec3 objectNormal = normalize( vec3( ( turn * position.xz ) * 1.6, 1.0 ).xzy );', look.grassAmount * 1.45);

  // Twelve corners instead of sixty: the faces are lit flat from their own slope.
  const stone = mergeVertices(new IcosahedronGeometry(1, 0).deleteAttribute('uv').deleteAttribute('normal'));
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', stone.getAttribute('position'));
  g.setAttribute('normal', stone.getAttribute('position'));
  g.setIndex(stone.getIndex());
  add(g, 3600, STONES, 'stones', {
    uA: { value: new Color(look.soil[look.snow ? 'hardpack' : 'loam'][look.snow ? 1 : 0]) }, uB: { value: new Color(look.soil.hardpack[1]) }, uAmount: { value: look.snow ? 0.3 : 1 }, // of those on loam, as snow covers most
    // Nobody leaves stones lying in the streets.
    uHard: { value: place.uPaving?.value ? 0 : 0.6 },
  }, `
      float dirt = clamp( four.r * uHard + four.g * uAmount + four.b * 0.25 + four.a * 0.5, 0.0, 1.0 );
      // Swept off the line and piled up along the edges.
      float swept = 0.12 + 0.88 * smoothstep( 0.3, 0.95, edge );
      float lies = inside * reach * step( fract( seed.w * 19.0 ), dirt * swept );
      float wide = 0.009 + ( 0.03 + 0.03 * smoothstep( 0.4, 0.8, edge ) ) * pow( fract( seed.w * 71.0 ), 4.0 );
      // Clods of soft earth are bigger than stones, and lie where the ruts pushed them.
      wide *= 1.0 + 1.1 * four.g * step( 0.6, fract( seed.w * 43.0 ) );
      vec3 transformed = position * vec3( 1.0, 0.62, 0.8 ) * wide;
      transformed.xz = turn * transformed.xz;
      transformed = transformed * lies + vec3( spot.x, floor_ + wide * 0.25, spot.y );
      vTint = mix( uA, uB, four.r * 0.7 + 0.3 * fract( seed.w * 13.0 ) ) * ( 0.7 + 0.5 * seed.z );
    `, 'vec3 objectNormal = vec3( ( turn * normal.xz ), normal.y ).xzy;');

  return {
    group,
    update(eye, ahead, amount) {
      from.set(eye.x, eye.z);
      for (const p of parts) {
        // Most of the patch goes in front of the camera, where it is seen.
        p.centre.set(eye.x + ahead.x * p.patch * 0.36, eye.z + ahead.z * p.patch * 0.36);
        p.mesh.geometry.instanceCount = Math.floor(p.full * amount);
        p.mesh.visible = amount > 0;
      }
    },
    dispose() {
      for (const p of parts) {
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
      }
      stone.dispose();
    },
  };
}
