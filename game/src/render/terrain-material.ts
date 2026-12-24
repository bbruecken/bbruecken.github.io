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
import { WEAR_WIDTH, type Wear } from './wear.ts';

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
  uniform sampler2D uWear; uniform float uWearLength; uniform float uWorn; uniform float uClose; uniform vec3 uTrees;
  varying float vHollow;
  // Worked out with the colour, used again for the slopes and the shine.
  float gWet; vec3 gSlope; float gDent; float gPool;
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
  float bare = w[4] * clamp( smoothstep( 0.13, 0.3, 1.0 - up.y ) + smoothstep( 0.68, 0.86, mid.b * 0.45 + broad.b * 0.3 + fine.r * 0.25 ) * 0.62, 0.0, 1.0 );
  w[4] -= bare; w[1] += bare;
  // Whichever stands proud wins, so the mix looks like dirt lying on dirt.
  float lump = fine.g * 0.6 + mid.b * 0.4;
  w[0] *= 0.55 + 0.5 * ( 1.0 - lump ); w[1] *= 0.5 + lump; w[2] *= 0.8; w[3] *= 0.6 + 0.6 * ( 1.0 - lump ); w[4] *= 0.5 + 0.9 * fine.r;
  float sum = 0.0;
  for ( int i = 0; i < 5; i ++ ) { w[i] = w[i] * w[i]; sum += w[i]; }
  for ( int i = 0; i < 5; i ++ ) w[i] /= max( sum, 1e-4 );

  // Tyre ruts: thick on the line, and only crumbs of them on rock-hard ground.
  float soft = w[1] + w[2] * 0.8 + w[3] + w[0] * 0.7;
  float rutted = onTrack * soft;
  float near_ = 1.0 - smoothstep( 14.0, 40.0, far );
  vec2 rutAt = vec2( lateral / 8.0 + 0.5, route.y * uLaps );
  // Everything below that uses them is multiplied by one of these: off the track there is nothing to look up.
  // At the edge of a branch a lookup may pick the wrong level of blur. That is never seen: there each is multiplied by nearly 0.
  vec4 rut = vec4( 0.3, 0.5, 0.0, 0.5 );
  float depth_ = 0.085 * rutted * near_;
  gDent = 0.0;
  if ( onTrack > 0.0 ) rut = texture2D( uRuts, rutAt );
  if ( depth_ > 0.0 ) {
  // Seen at a slant, the far wall of a groove shows and the near one hides: the floor is looked up further on.
  vec3 toEye = ( cameraPosition - vWorld ) / max( far, 0.01 );
  float slant = clamp( dot( toEye.xz, across ) / max( dot( toEye, up ), 0.22 ), -2.5, 2.5 );
  rutAt.x -= slant * ( rut.r - 0.3 ) * depth_ / 8.0;
  rut = texture2D( uRuts, rutAt );
  // The wall on the sun's side throws shade into it.
  float sunSlant = clamp( dot( uSun.xz, across ) / max( uSun.y, 0.2 ), -2.0, 2.0 );
  float wall = texture2D( uRuts, rutAt + vec2( sunSlant * 0.05 / 8.0, 0.0 ) ).r;
  gDent = clamp( ( rut.r - wall ) * 2.6 * abs( sunSlant ), 0.0, 0.8 ) * rutted * near_;
  }
  float groove = ( rut.r - 0.3 ) * rutted;

  // What riders have worn into it since the map was opened.
  float pressed = 0.0, pressedSlope = 0.0;
  if ( uWorn > 0.0 && half_ > 1.0 && far < 60.0 ) {
    vec2 wornAt = vec2( route.x / ${WEAR_WIDTH.toFixed(1)} + 0.5, route.y / uWearLength );
    float left = textureLod( uWear, wornAt + vec2( 0.05 / ${WEAR_WIDTH.toFixed(1)}, 0.0 ), 0.0 ).r;
    float right = textureLod( uWear, wornAt - vec2( 0.05 / ${WEAR_WIDTH.toFixed(1)}, 0.0 ), 0.0 ).r;
    float give = ( 1.0 - smoothstep( 22.0, 60.0, far ) ) * ( 0.45 * w[0] + w[1] + w[2] + w[3] + 0.8 * w[4] );
    pressed = ( left + right ) * 0.5 * give;
    pressedSlope = ( left - right ) * give;
  }

  float damp = clamp( vHollow * 1.3 + 0.08, -0.25, 0.55 );
  float tone0 = 0.38 * fine.r + 0.34 * mid.b + 0.28 * broad.b;
  vec3 soil = vec3( 0.0 );
  soil += w[0] * mix( uDark[0], uLight[0], clamp( ( tone0 - 0.5 ) * 1.15 + 0.58 + ( rut.a - 0.5 ) * 0.5 * onTrack - fine.a * 0.45 - mid.a * 0.3, 0.0, 1.0 ) );
  soil += w[1] * mix( uDark[1], uLight[1], clamp( ( tone0 - 0.5 ) * 1.2 + 0.2 + fine.g * 0.55 + mid.g * 0.25, 0.0, 1.0 ) );
  float ripple = w[2] <= 0.0 ? 0.0 : sin( ( at.x * 0.8 + at.y * 0.6 + ( mid.b - 0.5 ) * 0.55 + ( broad.r - 0.5 ) * 0.9 ) * 23.0 ) * ( 1.0 - smoothstep( 10.0, 34.0, far ) );
  soil += w[2] * mix( uDark[2], uLight[2], clamp( ( tone0 - 0.5 ) * 0.9 + 0.6 + ripple * 0.09, 0.0, 1.0 ) );
  soil += w[3] * mix( uDark[3], uLight[3], clamp( ( tone0 - 0.5 ) * 1.4 + 0.35 + mid.g * 0.3, 0.0, 1.0 ) );
  soil += w[4] * mix( uDark[4], uLight[4], clamp( ( fine.r - 0.5 ) * 0.9 + ( mid.b - 0.5 ) * 0.9 + ( broad.b - 0.5 ) * 1.2 + 0.5, 0.0, 1.0 ) );
  // The line is packed, smeared and a shade darker; its edges hold the crumbs pushed off it.
  float track = 1.0 - w[4];
  soil *= 1.0 - 0.24 * worn * track - 0.16 * worn * track * rut.a;
  soil *= 1.0 + 0.22 * onTrack * ( rut.a - 0.5 ) * track;
  soil *= 1.0 - clamp( groove, 0.0, 1.0 ) * 0.62 + max( 0.0, - groove ) * 1.1;
  // Fresh passes turn up damp dirt, and wear grass down to it.
  soil = mix( soil, uDark[1] * 0.9, w[4] * smoothstep( 0.1, 0.8, pressed ) * 0.75 );
  soil *= 1.0 - 0.42 * pressed;
  // Loose dirt thrown out of the line lies in banks along both sides of it.
  float bank = onTrack * smoothstep( 0.34, 0.6, abs( lateral ) / max( half_, 0.1 ) ) * ( 1.0 - smoothstep( 0.8, 1.05, abs( lateral ) / max( half_, 0.1 ) ) );
  float crumbs = bank * ( w[0] * 0.6 + w[1] + w[2] * 0.4 + w[3] * 0.5 ) * smoothstep( 0.35, 0.65, mid.b * 0.7 + broad.b * 0.3 );
  soil *= 1.0 + crumbs * ( fine.g * 0.75 - 0.18 );
  // Bare ground beside the track is rougher and duller than the groomed part.
  float beside = track * ( 1.0 - smoothstep( 0.9, 1.35, 1.6 - abs( route.x ) / max( half_, 0.1 ) + ( mid.b - 0.5 ) * 0.3 ) * smoothstep( 1.0, 2.5, half_ ) );
  soil *= 1.0 - beside * ( 0.26 + 0.16 * broad.b );
  // Crests dry out pale, hollows stay dark: jumps read from far off.
  soil *= 1.0 - 0.42 * max( damp, 0.0 ) + 0.5 * max( - damp, 0.0 );
  gWet = clamp( w[3] * ( 0.55 + 0.9 * smoothstep( 0.62, 0.36, mid.b * 0.6 + broad.b * 0.4 ) + groove ) * 0.95, 0.0, 1.0 );
  soil *= 1.0 - 0.22 * gWet;
  // The lowest spots of the mud stand full of water.
  gPool = w[3] * smoothstep( 0.465, 0.385, mid.b * 0.5 + broad.b * 0.5 - groove * 0.12 - pressed * 0.08 ) * smoothstep( 0.982, 0.996, up.y );
  soil *= 1.0 - 0.55 * gPool;
  diffuseColor.rgb = soil;

  vec4 bump = texture2D( uNormalTex, at / 1.9 ) - 0.5;
  vec4 bumpMid = texture2D( uNormalTex, vec2( at.x * 0.8 - at.y * 0.6, at.x * 0.6 + at.y * 0.8 ) / 9.7 ) - 0.5;
  // Turned back from the rotated lookup.
  bumpMid = vec4( bumpMid.x * 0.8 + bumpMid.y * 0.6, bumpMid.y * 0.8 - bumpMid.x * 0.6, bumpMid.z * 0.8 + bumpMid.w * 0.6, bumpMid.w * 0.8 - bumpMid.z * 0.6 );
  float loose = w[1] * 0.8 + w[3] * 0.7 + w[4] * 0.8;
  vec2 tilt = ( bump.xy * 1.0 + bumpMid.xy * 1.35 ) * loose + ( bump.zw * 0.8 + bumpMid.zw * 1.1 ) * ( w[0] + w[2] * 0.45 );
  if ( w[2] > 0.0 ) tilt.x += w[2] * cos( ( at.x * 0.8 + at.y * 0.6 + ( mid.b - 0.5 ) * 0.55 + ( broad.r - 0.5 ) * 0.9 ) * 23.0 ) * 0.1 * ( 1.0 - smoothstep( 10.0, 34.0, far ) );
  tilt *= 1.0 + crumbs * 0.9;
  tilt += across * ( rut.g - 0.5 ) * 3.6 * rutted;
  tilt += across * pressedSlope * 1.5;
  // Grains and crumbs right by the camera.
  vec2 grainAt = at / 0.47;
  float grainy = uClose * ( 1.0 - smoothstep( 3.5, 11.0, far ) ) * ( 1.0 - w[4] * 0.6 );
  if ( grainy > 0.01 ) {
    vec4 grain = texture2D( uDetail, grainAt );
    vec4 grainBump = texture2D( uNormalTex, grainAt ) - 0.5;
    tilt += ( grainBump.xy * loose + grainBump.zw * ( w[0] + w[2] * 0.6 ) ) * 0.95 * grainy;
    diffuseColor.rgb *= 1.0 + ( grain.r * 0.55 + grain.g * 0.35 - 0.4 ) * 0.75 * grainy;
  }
  tilt *= ( 1.0 - gWet * 0.8 ) * ( 1.0 - gPool );
  gSlope = vec3( tilt.x, 0.0, tilt.y );
`;

const SHINE = `
  vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
  if ( gWet > 0.02 || gPool > 0.02 ) {
    vec3 seen = normalize( vWorld - cameraPosition );
    vec3 flat_ = normalize( up + ( gSlope * 0.6 + vec3( bump.x, 0.0, bump.y ) * 0.5 ) * ( 1.0 - gPool ) );
    vec3 bounceDir = reflect( seen, flat_ );
    float edge = pow( 1.0 - max( 0.0, dot( - seen, flat_ ) ), 4.0 );
    vec3 sky = mix( uSkyLow, uSkyHigh, sqrt( clamp( bounceDir.y, 0.0, 1.0 ) ) );
    outgoingLight += gWet * ( mix( vec3( dot( sky, vec3( 0.33 ) ) ), sky, 0.45 ) * ( 0.03 + 0.34 * edge ) + uSunLight * sunlit * pow( max( 0.0, dot( bounceDir, uSun ) ), 140.0 ) * ( 0.12 + 0.5 * fine.r * mid.b ) );
    if ( gPool > 0.02 ) {
      // Standing water: the sky with its clouds, and the trees upside down along the far side.
      vec2 cloudAt = bounceDir.xz / ( max( bounceDir.y, 0.0 ) + 0.11 );
      float cloud = texture2D( uDetail, cloudAt * 0.055 + uTime * vec2( 0.0012, 0.0004 ), 2.0 ).b;
      sky = mix( sky, vec3( 1.0 ) * dot( uSkyLow, vec3( 0.4 ) ) + 0.25 * uSkyLow, smoothstep( 0.55, 0.8, cloud ) * 0.6 );
      float line = 0.07 + 0.07 * texture2D( uDetail, vec2( atan( bounceDir.x, bounceDir.z ) * 1.7, 0.3 ), 1.0 ).r;
      sky = mix( uTrees, sky, smoothstep( line - 0.02, line + 0.02, bounceDir.y ) );
      float mirror = 0.14 + 0.8 * pow( 1.0 - max( 0.0, dot( - seen, up ) ), 3.0 );
      vec3 glint = uSunLight * sunlit * pow( max( 0.0, dot( bounceDir, uSun ) ), 900.0 ) * 1.5;
      outgoingLight = mix( outgoingLight, mix( outgoingLight, sky, mirror ) + glint, smoothstep( 0.15, 0.6, gPool ) );
    }
  }
`;

export interface GroundMaterial { material: MeshLambertMaterial; uniforms: Record<string, IUniform> }

export function terrainMaterial(look: Look, shared: Shared, place: PlaceUniforms, routeLength: number, wear: Wear['uniforms']): GroundMaterial {
  const { normal, ruts } = dirtTextures();
  const linear = (hex: number) => new Color(hex);
  const uniforms: Record<string, IUniform> = {
    ...place, ...wear,
    uClose: { value: 1 }, uTrees: { value: linear(look.hills[0] ?? 0x20242c).multiplyScalar(0.45) },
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
    sunlight: `${BAKED_SHADE} sunlit *= 1.0 - gDent;`,
  });
  return { material, uniforms };
}
