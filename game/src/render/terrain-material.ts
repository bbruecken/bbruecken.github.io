/** Dirt: five surfaces blended by a map of the place, with ruts along the track. */
import {
  ClampToEdgeWrapping, Color, DataTexture, DataUtils, FloatType, HalfFloatType, LinearFilter, MeshLambertMaterial,
  RedFormat, RGBAFormat, UnsignedByteType, Vector4, type IUniform, type Texture, type TextureDataType,
} from 'three';
import type { Surface } from '../contracts/bike.ts';
import type { Grid, GroundMaps } from './ground-maps.ts';
import { decorate, BAKED_SHADE, type Shared } from './shade.ts';
import { dirtTextures } from './textures.ts';
import type { Look } from './theme.ts';

const SURFACES: readonly Surface[] = ['hardpack', 'loam', 'sand', 'mud', 'grass'];

const rectOf = (g: Grid) => // so that grid points fall on the middles of texels
  new Vector4(g.x0 - g.cell / 2, g.z0 - g.cell / 2, 1 / (g.width * g.cell), 1 / (g.depth * g.cell));

function gridTexture(g: Grid, data: Float32Array | Uint8Array, one: boolean, floatLinear: boolean): DataTexture {
  let type: TextureDataType = UnsignedByteType;
  let values: Float32Array | Uint8Array | Uint16Array = data;
  if (data instanceof Float32Array) {
    type = floatLinear ? FloatType : HalfFloatType;
    if (!floatLinear) values = Uint16Array.from(data, (v) => DataUtils.toHalfFloat(v));
  }
  const t = new DataTexture(values as Uint8Array<ArrayBuffer>, g.width, g.depth, one ? RedFormat : RGBAFormat, type);
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.magFilter = t.minFilter = LinearFilter;
  // One byte or one half to a texel does not come out in fours.
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** The place itself, for every shader that needs to know what is where. */
export interface PlaceUniforms extends Record<string, IUniform> {
  uSurfaces: IUniform<Texture>;
  uSurfaceRect: IUniform<Vector4>;
  uRoute: IUniform<Texture>;
  uRouteRect: IUniform<Vector4>;
  uHeights: IUniform<Texture>;
}

export function placeUniforms(maps: GroundMaps, floatLinear: boolean): PlaceUniforms {
  return {
    uSurfaces: { value: gridTexture(maps.grid, maps.surfaces, false, floatLinear) },
    uSurfaceRect: { value: rectOf(maps.grid) },
    uRoute: { value: gridTexture(maps.routeGrid, maps.route, false, floatLinear) },
    uRouteRect: { value: rectOf(maps.routeGrid) },
    uHeights: { value: gridTexture(maps.grid, maps.heights, true, floatLinear) },
  };
}

export const disposePlace = (p: PlaceUniforms): void => {
  for (const u of [p.uSurfaces, p.uRoute, p.uHeights]) u.value.dispose();
};

const HEAD = `
  uniform sampler2D uNormalTex; uniform sampler2D uRuts; uniform sampler2D uSurfaces; uniform sampler2D uRoute;
  uniform vec4 uSurfaceRect; uniform vec4 uRouteRect; uniform float uLaps;
  uniform vec3 uDark[5]; uniform vec3 uLight[5]; uniform vec3 uSkyLow; uniform vec3 uSkyHigh; uniform vec3 uSunLight;
  varying float vHollow;
  // Worked out with the colour, used again for the slopes and the shine.
  float gWet; vec3 gSlope;
`;

const ALBEDO = `
  vec2 at = vWorld.xz;
  vec3 up = normalize( ( vec4( normalize( vNormal ), 0.0 ) * viewMatrix ).xyz );
  float far = length( vWorld - cameraPosition );
  vec4 fine = texture2D( uDetail, at / 1.9 );
  vec4 mid = texture2D( uDetail, vec2( at.x * 0.8 - at.y * 0.6, at.x * 0.6 + at.y * 0.8 ) / 9.7 );
  vec4 broad = texture2D( uDetail, vec2( at.x * 0.6 + at.y * 0.8, at.y * 0.6 - at.x * 0.8 ) / 71.0 );

  // Where the track runs: metres across it, along it, and which way.
  vec4 route = texture2D( uRoute, ( at - uRouteRect.xy ) * uRouteRect.zw );
  float half_ = length( route.zw ) * 16.0;
  vec2 across = half_ > 0.5 ? route.zw * 16.0 / half_ : vec2( 1.0, 0.0 );
  // Wanders slowly from side to side, never fast enough to bend the ruts into swirls.
  float lateral = route.x + ( texture2D( uDetail, at / 160.0, 5.0 ).b - 0.5 ) * 3.0;
  float onTrack = smoothstep( 1.0, 2.5, half_ ) * ( 1.0 - smoothstep( 0.72, 1.12, abs( lateral ) / max( half_, 0.1 ) ) );
  float worn = smoothstep( 1.0, 2.5, half_ ) * ( 1.0 - smoothstep( 0.12, 0.62, abs( lateral ) / max( half_, 0.1 ) ) );

  // Borders wander instead of following the map's grid.
  vec2 wander = ( vec2( mid.b, broad.r ) - 0.5 ) * 1.7 + ( fine.br - 0.5 ) * 0.35;
  vec4 four = texture2D( uSurfaces, ( at + wander - uSurfaceRect.xy ) * uSurfaceRect.zw );
  float w[5];
  w[0] = four.r; w[1] = four.g; w[2] = four.b; w[3] = four.a;
  w[4] = max( 0.0, 1.0 - four.r - four.g - four.b - four.a );
  // Grass gives way to bare soil on steep faces and in thin patches.
  float bare = w[4] * clamp( smoothstep( 0.13, 0.3, 1.0 - up.y ) + smoothstep( 0.66, 0.8, mid.b * 0.6 + broad.b * 0.4 ) * 0.7, 0.0, 1.0 );
  w[4] -= bare; w[1] += bare;
  // Whichever stands proud wins, so the mix looks like dirt lying on dirt.
  float lump = fine.g * 0.6 + mid.b * 0.4;
  w[0] *= 0.55 + 0.5 * ( 1.0 - lump ); w[1] *= 0.5 + lump; w[2] *= 0.8; w[3] *= 0.6 + 0.6 * ( 1.0 - lump ); w[4] *= 0.5 + 0.9 * fine.r;
  float sum = 0.0;
  for ( int i = 0; i < 5; i ++ ) { w[i] = w[i] * w[i]; sum += w[i]; }
  for ( int i = 0; i < 5; i ++ ) w[i] /= max( sum, 1e-4 );

  // Tyre ruts: thick on the line, and only crumbs of them on rock-hard ground.
  vec4 rut = texture2D( uRuts, vec2( lateral / 8.0 + 0.5, route.y * uLaps ) );
  float soft = w[1] + w[2] * 0.8 + w[3] + w[0] * 0.7;
  float rutted = onTrack * soft;
  float groove = ( rut.r - 0.3 ) * rutted;

  float damp = clamp( vHollow * 1.3 + 0.08, -0.25, 0.55 );
  float tone0 = 0.38 * fine.r + 0.34 * mid.b + 0.28 * broad.b;
  vec3 soil = vec3( 0.0 );
  soil += w[0] * mix( uDark[0], uLight[0], clamp( ( tone0 - 0.5 ) * 1.15 + 0.58 + ( rut.a - 0.5 ) * 0.5 * onTrack - fine.a * 0.45 - mid.a * 0.3, 0.0, 1.0 ) );
  soil += w[1] * mix( uDark[1], uLight[1], clamp( ( tone0 - 0.5 ) * 1.2 + 0.2 + fine.g * 0.55 + mid.g * 0.25, 0.0, 1.0 ) );
  float ripple = sin( ( at.x * 0.8 + at.y * 0.6 + ( mid.b - 0.5 ) * 0.55 + ( broad.r - 0.5 ) * 0.9 ) * 23.0 ) * ( 1.0 - smoothstep( 10.0, 34.0, far ) );
  soil += w[2] * mix( uDark[2], uLight[2], clamp( ( tone0 - 0.5 ) * 0.9 + 0.6 + ripple * 0.09, 0.0, 1.0 ) );
  soil += w[3] * mix( uDark[3], uLight[3], clamp( ( tone0 - 0.5 ) * 1.4 + 0.35 + mid.g * 0.3, 0.0, 1.0 ) );
  soil += w[4] * mix( uDark[4], uLight[4], clamp( ( fine.r - 0.5 ) * 0.9 + ( mid.b - 0.5 ) * 0.9 + ( broad.b - 0.5 ) * 1.2 + 0.5, 0.0, 1.0 ) );
  // The line is packed, smeared and a shade darker; its edges hold the crumbs pushed off it.
  float track = 1.0 - w[4];
  soil *= 1.0 - 0.24 * worn * track - 0.16 * worn * track * rut.a;
  soil *= 1.0 + 0.22 * onTrack * ( rut.a - 0.5 ) * track;
  soil *= 1.0 - clamp( groove, 0.0, 1.0 ) * 0.75 + max( 0.0, - groove ) * 0.9;
  // Bare ground beside the track is rougher and duller than the groomed part.
  float beside = track * ( 1.0 - smoothstep( 0.9, 1.35, 1.6 - abs( route.x ) / max( half_, 0.1 ) + ( mid.b - 0.5 ) * 0.3 ) * smoothstep( 1.0, 2.5, half_ ) );
  soil *= 1.0 - beside * ( 0.26 + 0.16 * broad.b );
  // Crests dry out pale, hollows stay dark: jumps read from far off.
  soil *= 1.0 - 0.42 * max( damp, 0.0 ) + 0.5 * max( - damp, 0.0 );
  gWet = clamp( w[3] * ( 0.55 + 0.9 * smoothstep( 0.62, 0.36, mid.b * 0.6 + broad.b * 0.4 ) + groove ) * 0.95, 0.0, 1.0 );
  soil *= 1.0 - 0.22 * gWet;
  diffuseColor.rgb = soil;

  vec4 bump = texture2D( uNormalTex, at / 1.9 ) - 0.5;
  vec4 bumpMid = texture2D( uNormalTex, vec2( at.x * 0.8 - at.y * 0.6, at.x * 0.6 + at.y * 0.8 ) / 9.7 ) - 0.5;
  // Turned back from the rotated lookup.
  bumpMid = vec4( bumpMid.x * 0.8 + bumpMid.y * 0.6, bumpMid.y * 0.8 - bumpMid.x * 0.6, bumpMid.z * 0.8 + bumpMid.w * 0.6, bumpMid.w * 0.8 - bumpMid.z * 0.6 );
  float loose = w[1] + w[3] * 0.7 + w[4] * 0.8;
  vec2 tilt = ( bump.xy * 1.0 + bumpMid.xy * 1.35 ) * loose + ( bump.zw * 0.8 + bumpMid.zw * 1.1 ) * ( w[0] + w[2] * 0.45 );
  tilt.x += w[2] * cos( ( at.x * 0.8 + at.y * 0.6 + ( mid.b - 0.5 ) * 0.55 + ( broad.r - 0.5 ) * 0.9 ) * 23.0 ) * 0.1 * ( 1.0 - smoothstep( 10.0, 34.0, far ) );
  tilt += across * ( rut.g - 0.5 ) * 2.2 * rutted;
  tilt *= 1.0 - gWet * 0.85;
  gSlope = vec3( tilt.x, 0.0, tilt.y );
`;

const SHINE = `
  vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
  if ( gWet > 0.02 ) {
    vec3 seen = normalize( vWorld - cameraPosition );
    vec3 flat_ = normalize( up + gSlope * 0.6 + vec3( bump.x, 0.0, bump.y ) * 0.5 );
    vec3 bounceDir = reflect( seen, flat_ );
    float edge = pow( 1.0 - max( 0.0, dot( - seen, flat_ ) ), 4.0 );
    vec3 sky = mix( uSkyLow, uSkyHigh, sqrt( clamp( bounceDir.y, 0.0, 1.0 ) ) );
    outgoingLight += gWet * ( mix( vec3( dot( sky, vec3( 0.33 ) ) ), sky, 0.45 ) * ( 0.03 + 0.34 * edge ) + uSunLight * sunlit * pow( max( 0.0, dot( bounceDir, uSun ) ), 140.0 ) * ( 0.12 + 0.5 * fine.r * mid.b ) );
  }
`;

export interface GroundMaterial { material: MeshLambertMaterial; uniforms: Record<string, IUniform> }

export function terrainMaterial(look: Look, shared: Shared, place: PlaceUniforms, routeLength: number): GroundMaterial {
  const { normal, ruts } = dirtTextures();
  const linear = (hex: number) => new Color(hex);
  const uniforms: Record<string, IUniform> = {
    ...place,
    uNormalTex: { value: normal }, uRuts: { value: ruts },
    // A whole number of repeats, so a closed track joins up.
    uLaps: { value: Math.max(1, Math.round(routeLength / 64)) / routeLength },
    uDark: { value: SURFACES.map((s) => linear(look.soil[s][0])) },
    uLight: { value: SURFACES.map((s) => linear(look.soil[s][1])) },
    uSkyLow: { value: linear(look.horizon) }, uSkyHigh: { value: linear(look.zenith) },
    uSunLight: { value: linear(look.sun).multiplyScalar(look.sunPower) },
  };
  const material = decorate(new MeshLambertMaterial(), shared, {
    key: 'terrain',
    uniforms,
    vertexHead: 'attribute float hollow; varying float vHollow;',
    vertex: [['#include <begin_vertex>', '$&\nvHollow = hollow;']],
    fragmentHead: HEAD,
    fragment: [
      ['#include <color_fragment>', ALBEDO],
      ['#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( normalize( up + gSlope ), 0.0 ) ).xyz );'],
      ['vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', SHINE],
    ],
    sunlight: BAKED_SHADE,
  });
  return { material, uniforms };
}
