/**
 * Grass and loose stones round the camera. One draw call each: the plants stand
 * on a square that wraps round with the camera, and the vertex shader looks up
 * the ground under each, so the processor does nothing for them.
 */
import {
  Color, DoubleSide, FrontSide, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute,
  Mesh, MeshLambertMaterial, Vector2, type IUniform, type Vector3,
} from 'three';
import { seeded } from './rand.ts';
import { decorate, type Shared } from './shade.ts';
import type { PlaceUniforms } from './terrain-material.ts';
import type { Look } from './theme.ts';

const GRASS = 52;
const STONES = 30;

function seeds(count: number, seed: number): InstancedBufferAttribute {
  const next = seeded(seed);
  return new InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, next), 4);
}

/** A tuft: blades fanning out from one point, a triangle each and two for the tall ones. */
function tuft(blades: number): InstancedBufferGeometry {
  const next = seeded(5);
  const at: number[] = [], index: number[] = [];
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + next() * 0.8;
    const r = next() * 0.17, lean = 0.05 + next() * 0.17, h = 0.55 + next() * 0.45, w = 0.012 + next() * 0.012;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, side = a + Math.PI / 2 + next();
    const n = at.length / 3;
    const dx = Math.cos(side) * w, dz = Math.sin(side) * w;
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
  uniform vec3 uA; uniform vec3 uB; uniform float uAmount;
  varying vec3 vTint;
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
  float a = seed.z * 6.2831853;
  mat2 turn = mat2( cos( a ), sin( a ), - sin( a ), cos( a ) );
`;

export interface Flora {
  group: Group;
  /** Moves the patches to where the camera looks. `amount` 0 to 1 is how much of it to draw. */
  update(eye: Vector3, ahead: Vector3, amount: number): void;
  dispose(): void;
}

export function createFlora(look: Look, shared: Shared, place: PlaceUniforms): Flora {
  const group = new Group();
  const parts: { mesh: Mesh<InstancedBufferGeometry, MeshLambertMaterial>; centre: Vector2; patch: number; full: number }[] = [];
  const add = (
    geometry: InstancedBufferGeometry, count: number, patch: number, key: string, uniforms: Record<string, IUniform>,
    body: string, normal: string,
  ) => {
    geometry.setAttribute('seed', seeds(count, key.length * 7));
    geometry.instanceCount = count;
    const centre = new Vector2();
    const material = decorate(new MeshLambertMaterial({ side: key === 'grass' ? DoubleSide : FrontSide }), shared, {
      key,
      uniforms: { ...place, uCentre: { value: centre }, uPatch: { value: patch }, ...uniforms },
      vertexHead: COMMON,
      vertex: [
        ['#include <beginnormal_vertex>', `${PLACE}\n${normal}`],
        ['#include <begin_vertex>', body],
      ],
      fragmentHead: 'varying vec3 vTint;',
      fragment: [
        ['#include <color_fragment>', 'diffuseColor.rgb = vTint;'],
        // Lit like the ground it grows from, whichever way the blade faces.
        ['#include <normal_fragment_begin>', key === 'grass' ? '$&\nnormal = normalize( vNormal );' : '$&'],
      ],
    });
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    group.add(mesh);
    parts.push({ mesh, centre, patch, full: count });
  };

  if (look.grassAmount > 0)
    add(tuft(6), 12500, GRASS, 'grass', {
      uA: { value: new Color(look.grass[0]) }, uB: { value: new Color(look.grass[1]) }, uAmount: { value: look.grassAmount },
    }, `
      float cover = max( 0.0, 1.0 - four.r - four.g - four.b - four.a );
      float patchy = textureLod( uDetail, spot / 23.0, 0.0 ).b;
      float grows = inside * reach * step( seed.w, cover * uAmount * ( 0.35 + patchy * 1.1 ) ) * smoothstep( 0.7, 0.95, cover );
      float tall = ( 0.13 + 0.2 * fract( seed.w * 37.0 ) + 0.26 * step( 0.93, fract( seed.w * 91.0 ) ) ) * ( 0.55 + 0.8 * patchy );
      vec3 transformed = vec3( turn * ( position.xz * 1.25 ), 0.0 ).xzy;
      transformed.y = position.y * tall;
      float sway = position.y * position.y * ( 0.05 + 0.05 * sin( uTime * 1.7 + spot.x * 0.35 + spot.y * 0.22 ) + 0.025 * sin( uTime * 4.3 + a ) );
      transformed.x += sway * tall * 3.0;
      transformed = transformed * grows + vec3( spot.x, floor_ - 0.015, spot.y );
      vTint = mix( uA, uB, position.y * ( 0.45 + 0.55 * fract( seed.w * 53.0 ) ) ) * ( 0.75 + 0.5 * patchy );
    `, 'vec3 objectNormal = normalize( vec3( ( turn * position.xz ) * 1.6, 1.0 ).xzy );');

  const stone = new IcosahedronGeometry(1, 0);
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', stone.getAttribute('position'));
  g.setAttribute('normal', stone.getAttribute('normal'));
  add(g, 2400, STONES, 'stones', {
    uA: { value: new Color(look.soil.loam[0]) }, uB: { value: new Color(look.soil.hardpack[1]) }, uAmount: { value: 1 },
  }, `
      float dirt = clamp( four.r * 0.6 + four.g + four.b * 0.25 + four.a * 0.5, 0.0, 1.0 );
      // Swept off the line and piled up along the edges.
      float swept = 0.12 + 0.88 * smoothstep( 0.3, 0.95, edge );
      float lies = inside * reach * step( fract( seed.w * 19.0 ), dirt * swept );
      float wide = 0.008 + 0.034 * pow( fract( seed.w * 71.0 ), 4.0 );
      vec3 transformed = position * vec3( 1.0, 0.62, 0.8 ) * wide;
      transformed.xz = turn * transformed.xz;
      transformed = transformed * lies + vec3( spot.x, floor_ + wide * 0.25, spot.y );
      vTint = mix( uA, uB, four.r * 0.7 + 0.3 * fract( seed.w * 13.0 ) ) * ( 0.7 + 0.5 * seed.z );
    `, 'vec3 objectNormal = vec3( ( turn * normal.xz ), normal.y ).xzy;');

  return {
    group,
    update(eye, ahead, amount) {
      for (const p of parts) {
        // Most of the patch goes in front of the camera, where it is seen.
        p.centre.set(eye.x + ahead.x * p.patch * 0.36, eye.z + ahead.z * p.patch * 0.36);
        p.mesh.geometry.instanceCount = Math.round(p.full * amount);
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
