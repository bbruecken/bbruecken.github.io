/** Dirt: five surfaces blended by a map of the place, with ruts along the track. */
import {
  ClampToEdgeWrapping, Color, DataTexture, DataUtils, FloatType, HalfFloatType, LinearFilter, MeshLambertMaterial,
  RedFormat, RGBAFormat, RGFormat, UnsignedByteType, Vector2, Vector4, type IUniform, type Texture, type TextureDataType,
} from 'three';
import type { Surface } from '../contracts/bike.ts';
import type { MapDef } from '../contracts/map.ts';
import { ROADS } from '../maps/iowa.ts';
import { SNOWLINE } from '../maps/mountain.ts';
import { KERB_SPAN, type Grid, type GroundMaps } from './ground-maps.ts';
import { decorate, BAKED_SHADE, type Shared } from './shade.ts';
import { dirtTextures } from './textures.ts';
import type { Look } from './theme.ts';
import { WEAR_WIDTH, type Wear } from './wear.ts';

const SURFACES: readonly Surface[] = ['hardpack', 'loam', 'sand', 'mud', 'grass'];

const rectOf = (g: Grid) => // so that grid points fall on the middles of texels
  new Vector4(g.x0 - g.cell / 2, g.z0 - g.cell / 2, 1 / (g.width * g.cell), 1 / (g.depth * g.cell));

function gridTexture(g: Grid, data: Float32Array | Uint8Array, channels: 1 | 2 | 4, floatLinear: boolean): DataTexture {
  let type: TextureDataType = UnsignedByteType;
  let values: Float32Array | Uint8Array | Uint16Array = data;
  if (data instanceof Float32Array) {
    type = floatLinear ? FloatType : HalfFloatType;
    if (!floatLinear) values = Uint16Array.from(data, (v) => DataUtils.toHalfFloat(v));
  }
  const t = new DataTexture(values as Uint8Array<ArrayBuffer>, g.width, g.depth, { 1: RedFormat, 2: RGFormat, 4: RGBAFormat }[channels] as typeof RGBAFormat, type);
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.magFilter = t.minFilter = LinearFilter;
  // One byte or one half to a texel does not come out in fours.
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** The place itself, for every shader that needs to know what is where. */
export interface PlaceUniforms {
  [name: string]: IUniform;
  uSurfaces: IUniform<Texture>;
  uSurfaceRect: IUniform<Vector4>;
  uRoute: IUniform<Texture>;
  uRouteRect: IUniform<Vector4>;
  uHeights: IUniform<Texture>;
  /** Only in a city. */
  uPaving: IUniform<Texture | null>;
}

export function placeUniforms(maps: GroundMaps, floatLinear: boolean): PlaceUniforms {
  return {
    uSurfaces: { value: gridTexture(maps.grid, maps.surfaces, 4, floatLinear) },
    uSurfaceRect: { value: rectOf(maps.grid) },
    uRoute: { value: gridTexture(maps.routeGrid, maps.route, 4, floatLinear) },
    uRouteRect: { value: rectOf(maps.routeGrid) },
    uHeights: { value: gridTexture(maps.grid, maps.heights, 1, floatLinear) },
    uPaving: { value: maps.paving && gridTexture(maps.grid, maps.paving, 2, floatLinear) },
  };
}

export const disposePlace = (p: PlaceUniforms): void => {
  for (const u of [p.uSurfaces, p.uRoute, p.uHeights, p.uPaving]) u.value?.dispose();
};

const HEAD = `
  uniform sampler2D uNormalTex; uniform sampler2D uRuts; uniform sampler2D uSurfaces; uniform sampler2D uRoute;
  uniform vec4 uSurfaceRect; uniform vec4 uRouteRect; uniform float uLaps;
  uniform vec3 uDark[5]; uniform vec3 uLight[5]; uniform vec3 uSkyLow; uniform vec3 uSkyHigh; uniform vec3 uSunLight;
  uniform sampler2D uWear; uniform float uWearLength; uniform float uWorn; uniform float uClose; uniform vec3 uTrees; uniform vec3 uStraw; uniform float uGusts; uniform float uRock; uniform float uRush;
  varying float vHollow; uniform vec2 uRutSize;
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

  // 1 at the edge of the track, more beyond it; known only as far as the verge.
  float rim = half_ > 1.0 ? abs( route.x ) / half_ : 9.0;
  // Borders wander instead of following the map's grid.
  vec2 wander = ( vec2( mid.b, broad.r ) - 0.5 ) * 1.7 + ( fine.br - 0.5 ) * 0.35;
  vec4 four = texture2D( uSurfaces, ( at + wander - uSurfaceRect.xy ) * uSurfaceRect.zw );
  float w[5];
  w[0] = four.r; w[1] = four.g; w[2] = four.b; w[3] = four.a;
  w[4] = max( 0.0, 1.0 - four.r - four.g - four.b - four.a );
  // Grass gives way to bare soil on steep faces and in thin patches.
  float bare = w[4] * clamp( smoothstep( 0.13, 0.3, 1.0 - up.y ) + smoothstep( 0.68, 0.86, mid.b * 0.45 + broad.b * 0.3 + fine.r * 0.25 ) * 0.62, 0.0, 1.0 );
  // Beside the track it is torn up in clumps by wheels that ran wide, fewer and fewer further out.
  float torn = 1.0 - smoothstep( 0.92, 1.6, rim + ( mid.b - 0.5 ) * 0.6 );
  bare = max( bare, w[4] * smoothstep( 1.06 - torn, 1.3 - torn, fine.g * 0.3 + fine.r * 0.35 + mid.r * 0.35 ) );
  w[4] -= bare; w[1] += bare;
  // Whichever stands proud wins, so the mix looks like dirt lying on dirt.
  float lump = fine.g * 0.6 + mid.b * 0.4;
  w[0] *= 0.55 + 0.5 * ( 1.0 - lump ); w[1] *= 0.5 + lump; w[2] *= 0.8; w[3] *= 0.6 + 0.6 * ( 1.0 - lump ); w[4] *= 0.5 + 0.9 * fine.r;
  float sum = 0.0;
  for ( int i = 0; i < 5; i ++ ) { w[i] = w[i] * w[i]; sum += w[i]; }
  for ( int i = 0; i < 5; i ++ ) w[i] /= max( sum, 1e-4 );

  // Tyre ruts: thick on the line, and only crumbs of them on rock-hard ground.
  float soft = w[1] + w[2] * 0.8 + w[3] + w[0] * 0.7;
  // In places the line is cut up, in others it has been run smooth again; out at the sides few ride.
  float cut = mix( 0.8 - 0.35 * w[0], 1.15, smoothstep( 0.38, 0.58, broad.b * 0.55 + mid.b * 0.45 ) ) * ( 1.0 - 0.55 * smoothstep( 0.5, 0.95, rim ) );
  // Sand keeps every wave.
  float rutted = onTrack * soft * mix( cut, 1.0, 0.8 * w[2] );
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
  #ifdef FINE
  // Looked along until the line of sight meets the ground: near walls hide what lies behind them.
  vec2 gx = dFdx( rutAt ), gy = dFdy( rutAt );
  // On the way one plain lookup each will do: only the last, which is seen, is done with care.
  float level = max( 0.0, 0.5 * log2( min( dot( gx * uRutSize, gx * uRutSize ), dot( gy * uRutSize, gy * uRutSize ) ) ) + 1.0 );
  float sink = slant * depth_ * 2.6 / 8.0, h = 0.0, before = 0.0, last = 0.0;
  vec2 from = rutAt + vec2( sink * 0.3, 0.0 );
  for ( int i = 1; i <= 5; i ++ ) {
    h = float( i ) / 5.0;
    float there = textureLod( uRuts, from - vec2( sink * h, 0.0 ), level ).r;
    if ( there <= h ) { h = mix( h - 1.0 / 5.0, h, clamp( before / max( before + h - there, 1e-4 ), 0.0, 1.0 ) ); break; }
    before = there - h;
  }
  rutAt = from - vec2( sink * h, 0.0 );
  rut = textureGrad( uRuts, rutAt, gx, gy );
  #else
  rutAt.x -= slant * ( rut.r - 0.3 ) * depth_ / 8.0;
  rut = texture2D( uRuts, rutAt );
  #endif
  // The wall on the sun's side throws shade into it.
  float sunSlant = clamp( dot( uSun.xz, across ) / max( uSun.y, 0.2 ), -2.0, 2.0 );
  #ifdef FINE
  float wall = textureLod( uRuts, rutAt + vec2( sunSlant * 0.05 / 8.0, 0.0 ), level ).r;
  for ( int i = 1; i <= 3; i ++ ) {
    float up_ = float( i ) / 3.0;
    last = max( last, rut.r * ( 1.0 - up_ ) - textureLod( uRuts, rutAt + vec2( sunSlant * rut.r * up_ * 0.15 / 8.0, 0.0 ), level ).r );
  }
  gDent = clamp( max( last * 5.0, ( rut.r - wall ) * 3.0 * abs( sunSlant ) ), 0.0, 0.85 ) * rutted * near_;
  #else
  float wall = texture2D( uRuts, rutAt + vec2( sunSlant * 0.05 / 8.0, 0.0 ) ).r;
  gDent = clamp( ( rut.r - wall ) * 2.2 * abs( sunSlant ), 0.0, 0.62 ) * rutted * near_;
  #endif
  }
  // From afar the grooves melt into one worn, darker lane instead of drawing lines on it.
  float groove = ( rut.r - 0.3 ) * rutted * mix( 0.3, 1.0, 1.0 - smoothstep( 8.0, 45.0, far ) );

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
  if ( w[2] > 0.0 && uGusts > 0.0 ) {
    // Sand smoking along the ground on the wind.
    vec2 blown = vec2( at.x * 0.93 + at.y * 0.37, at.y * 0.93 - at.x * 0.37 );
    float streak = texture2D( uDetail, vec2( blown.x / 26.0 - uTime * 0.2, blown.y / 3.1 + 0.12 * sin( blown.x * 0.13 ) ) ).b * texture2D( uDetail, vec2( blown.x / 61.0 - uTime * 0.12, blown.y / 17.0 ) ).b;
    soil += w[2] * uGusts * uLight[2] * smoothstep( 0.3, 0.6, streak ) * 0.34;
  }
  soil += w[3] * mix( uDark[3], uLight[3], clamp( ( tone0 - 0.5 ) * 1.4 + 0.35 + mid.g * 0.3, 0.0, 1.0 ) );
  if ( w[4] > 0.0 ) {
    // A meadow is never one green: dry straw on the rises, clover in drifts, and tufts that catch the light far off.
    float tufts = ( fine.r - 0.5 ) * 0.9 + ( mid.r - 0.5 ) * 0.7 * smoothstep( 6.0, 30.0, far ) + ( mid.b - 0.5 ) * 0.7;
    vec3 sward = mix( uDark[4], uLight[4], clamp( tufts + ( broad.b - 0.5 ) * 0.9 + 0.5, 0.0, 1.0 ) );
    sward = mix( sward, sward * uStraw, smoothstep( 0.45, 0.75, broad.r * 0.55 + broad.b * 0.45 - vHollow ) * 0.75 );
    sward *= 1.0 - vec3( 0.42, 0.24, 0.4 ) * smoothstep( 0.56, 0.72, texture2D( uDetail, at / 37.0 + 0.4 ).b );
    // Right by the camera the floor of the meadow is blades too, not one green mush between the tufts.
    float blades = uClose * ( 1.0 - smoothstep( 9.0, 26.0, far ) );
    if ( blades > 0.0 ) sward *= 1.0 + ( texture2D( uRuts, vec2( at.x * 0.6 - at.y * 0.8, at.x * 0.8 + at.y * 0.6 ) / 1.7 ).b - 0.39 ) * 1.9 * blades;
    // Trodden and dusty beside the track.
    sward = mix( sward, mix( sward * 1.15, uLight[1], 0.45 ) * ( 0.8 + 0.4 * fine.r ), torn * 0.6 );
    soil += w[4] * sward;
  }
  // The line is packed, smeared and a shade darker; its edges hold the crumbs pushed off it.
  float track = 1.0 - w[4];
  soil *= 1.0 - 0.24 * worn * track - 0.16 * worn * track * rut.a;
  soil *= 1.0 + 0.22 * onTrack * ( rut.a - 0.5 ) * track;
  // Damp earth shows in the floor of a rut; its banks are dry crumbs.
  float floor_ = clamp( groove * 1.35, 0.0, 1.0 );
  soil *= 1.0 - floor_ * 0.36 + max( 0.0, - groove ) * 1.5 * ( 0.6 + 0.8 * fine.g );
  soil = mix( soil, uDark[1] * ( 0.7 + 0.5 * fine.r ), floor_ * 0.38 * ( w[0] + w[1] ) );
  // Broad patches where it was watered, or has dried out.
  float moist = smoothstep( 0.42, 0.68, broad.b * 0.75 + mid.b * 0.25 );
  soil *= 1.0 + track * ( 0.22 - 0.4 * moist ) * ( 1.0 - 0.5 * w[2] );
  // Fresh passes turn up damp dirt, and wear grass down to it.
  soil = mix( soil, uDark[1] * 0.9, w[4] * smoothstep( 0.1, 0.8, pressed ) * 0.75 );
  soil *= 1.0 - 0.42 * pressed;
  // Loose dirt thrown out of the line lies in banks along both sides of it.
  float bank = onTrack * smoothstep( 0.34, 0.6, abs( lateral ) / max( half_, 0.1 ) ) * ( 1.0 - smoothstep( 0.95, 1.25, rim ) );
  float crumbs = bank * ( w[0] * 0.6 + w[1] + w[2] * 0.4 + w[3] * 0.5 ) * smoothstep( 0.35, 0.65, mid.b * 0.7 + broad.b * 0.3 );
  // Lumps of every size, dry and pale on top with dark between: the larger ones still show from further off.
  soil *= 1.0 + crumbs * ( fine.g * 0.8 + mid.g * 0.6 + ( mid.r - 0.5 ) * 0.5 - 0.22 );
  // Bare ground beside the track is rougher and duller than the groomed part.
  float beside = track * ( 1.0 - smoothstep( 0.9, 1.35, 1.6 - abs( route.x ) / max( half_, 0.1 ) + ( mid.b - 0.5 ) * 0.3 ) * smoothstep( 1.0, 2.5, half_ ) );
  soil *= 1.0 - beside * ( 0.26 + 0.16 * broad.b );
  // Crests dry out pale, hollows stay dark: jumps read from far off.
  soil *= 1.0 - 0.42 * max( damp, 0.0 ) + 0.5 * max( - damp, 0.0 );
  // Bare rock where it is too steep for soil to lie: layers that lie a little askew, cracked across, with dust on the ledges.
  float stony = uRock * uClose <= 0.0 ? 0.0 : uRock * ( 1.0 - onTrack ) * ( 1.0 - w[3] ) * ( 1.0 - 0.75 * w[2] ) * smoothstep( 0.05, 0.13, 1.0 - up.y + ( mid.b - 0.5 ) * 0.09 + ( broad.r - 0.5 ) * 0.07 );
  if ( stony > 0.0 ) {
    float closer = 1.0 - smoothstep( 60.0, 320.0, far );
    float layer = texture2D( uDetail, vec2( dot( at, vec2( 0.011, 0.008 ) ), ( vWorld.y + at.x * 0.09 ) / 7.0 ) ).b;
    float cracked = texture2D( uDetail, vec2( dot( at, vec2( 0.8, 0.6 ) ) / 7.0, vWorld.y / 2.6 ) ).r;
    vec3 stone = mix( uDark[0] * 0.55, uLight[0] * 1.08, clamp( 0.1 + 0.8 * layer + ( cracked - 0.5 ) * 0.75 * closer + ( fine.r - 0.5 ) * 0.3, 0.0, 1.0 ) );
    soil = mix( soil, mix( stone, soil, 0.7 * smoothstep( 0.55, 0.72, layer * 0.6 + mid.b * 0.4 ) ), stony );
  }
  gWet = clamp( w[3] * ( 0.55 + 0.9 * smoothstep( 0.62, 0.36, mid.b * 0.6 + broad.b * 0.4 ) + groove ) * 0.95, 0.0, 1.0 );
  #ifdef FINE
  // Little sky reaches the floor of a deep rut, and water stays there longest: it shines against the light.
  soil *= 1.0 - 0.34 * floor_ * near_;
  gWet = max( gWet, 0.75 * ( 1.0 - uGusts ) * ( w[0] + w[1] ) * smoothstep( 0.2, 0.7, floor_ ) * smoothstep( 0.4, 0.62, broad.b * 0.75 + mid.b * 0.25 ) * near_ );
  #endif
  soil *= 1.0 - 0.36 * gWet;
  // The lowest spots of the mud stand full of water.
  gPool = w[3] * smoothstep( 0.465, 0.385, mid.b * 0.5 + broad.b * 0.5 - groove * 0.12 - pressed * 0.08 ) * smoothstep( 0.982, 0.996, up.y );
  soil *= 1.0 - 0.55 * gPool;
  diffuseColor.rgb = soil;

  // Far off the bumps average out to a flat face: nothing to look up.
  float bumpy = 1.0 - smoothstep( 40.0, 60.0, far );
  vec4 bump = vec4( 0.0 );
  if ( bumpy > 0.0 ) bump = ( texture2D( uNormalTex, at / 1.9 ) - 0.5 ) * bumpy;
  vec4 bumpMid = texture2D( uNormalTex, vec2( at.x * 0.8 - at.y * 0.6, at.x * 0.6 + at.y * 0.8 ) / 9.7 ) - 0.5;
  // Turned back from the rotated lookup.
  bumpMid = vec4( bumpMid.x * 0.8 + bumpMid.y * 0.6, bumpMid.y * 0.8 - bumpMid.x * 0.6, bumpMid.z * 0.8 + bumpMid.w * 0.6, bumpMid.w * 0.8 - bumpMid.z * 0.6 );
  float loose = w[1] * 0.8 + w[3] * 0.7 + w[4] * 0.8;
  vec2 tilt = ( bump.xy * 1.0 + bumpMid.xy * 1.35 ) * loose + ( bump.zw * 0.8 + bumpMid.zw * 1.1 ) * ( w[0] + w[2] * 0.45 );
  if ( w[2] > 0.0 ) tilt.x += w[2] * cos( ( at.x * 0.8 + at.y * 0.6 + ( mid.b - 0.5 ) * 0.55 + ( broad.r - 0.5 ) * 0.9 ) * 23.0 ) * 0.1 * ( 1.0 - smoothstep( 10.0, 34.0, far ) );
  tilt *= 1.0 + crumbs * 1.5;
  tilt += across * ( rut.g - 0.5 ) * 3.6 * rutted;
  tilt += across * pressedSlope * 1.5;
  // Grains and crumbs right by the camera.
  vec2 grainAt = at / 0.47;
  // Nobody sees single grains at speed.
  float grainy = uClose * max( 0.0, 1.0 - uRush ) * ( 1.0 - smoothstep( 3.5, 11.0, far ) ) * ( 1.0 - w[4] * 0.6 );
  if ( grainy > 0.01 ) {
    vec4 grain = texture2D( uDetail, grainAt );
    vec4 grainBump = texture2D( uNormalTex, grainAt ) - 0.5;
    tilt += ( grainBump.xy * loose + grainBump.zw * ( w[0] + w[2] * 0.6 ) ) * 0.95 * grainy;
    diffuseColor.rgb *= 1.0 + ( grain.r * 0.55 + grain.g * 0.35 - 0.4 ) * 0.75 * grainy;
  }
  // At speed the ground by the wheels draws out into lines. They lie still along the track, and only come out the faster one goes.
  float lines = uRush * onTrack * ( 1.0 - smoothstep( 4.0, 15.0, far ) );
  if ( lines > 0.01 ) {
    float line = texture2D( uDetail, vec2( lateral / 1.1, route.y / 12.0 ), 0.6 ).r - 0.5;
    diffuseColor.rgb *= 1.0 + clamp( line * 1.4, -0.28, 0.36 ) * lines;
  }
  tilt *= ( 1.0 - gWet * 0.8 ) * ( 1.0 - gPool );
  gSlope = vec3( tilt.x, 0.0, tilt.y );
`;

const put = (text: string, from: string, to: string): string => {
  if (!text.includes(from)) throw new Error(`no "${from}" in the ground`);
  return text.replace(from, () => to);
};

/** On the far side of a valley spots a few metres wide show how they repeat: wider ones take over, which do not fit into each other. */
const SPREAD = `  float wide_ = uClose * smoothstep( 60.0, 300.0, far );
  if ( wide_ > 0.0 ) {
    mid = mix( mid, texture2D( uDetail, at.yx / 173.0 ), wide_ * 0.85 );
    broad = mix( broad, texture2D( uDetail, at / 610.0 ), wide_ * 0.6 );
  }
  // Where the track runs:`;
const VAST = `  // Seen from a kilometre off, small patterns would only show how they repeat.
  float vast = smoothstep( 160.0, 600.0, far );
  if ( vast > 0.0 ) {
    vec4 even = textureLod( uDetail, vec2( 0.5 ), 12.0 );
    fine = mix( fine, even, vast ); mid = mix( mid, texture2D( uDetail, at.yx / 233.0 ), vast );
    broad = mix( broad, texture2D( uDetail, at / 760.0 ), vast * 0.8 );
  }
  // Where the track runs:`;
/** Metres past the edge of the map on each side. */
const EDGE = `  vec2 past = max( abs( ( at - uSurfaceRect.xy ) * uSurfaceRect.zw - 0.5 ) - 0.5, 0.0 ) / uSurfaceRect.zw;
`;

/** Open country: past the edge of the map gravel roads on a square grid, with fields between them as `fieldBeyond` in `maps/iowa.ts` has them. */
const farmland = (): string => {
  const at = `vec2( ${ROADS.x.toFixed(1)}, ${ROADS.z.toFixed(1)} )`, every = ROADS.every.toFixed(1);
  let text = put(ALBEDO, '  // Where the track runs:', VAST);
  text = put(text, '  // Grass gives way to bare soil', `${EDGE}  float afar = smoothstep( 0.0, 3.0, max( past.x, past.y ) );
  w[0] *= 1.0 - afar; w[1] *= 1.0 - afar; w[2] *= 1.0 - afar; w[3] *= 1.0 - afar; w[4] = mix( w[4], 1.0, afar );
  // Grass gives way to bare soil`);
  return put(text, '  gWet = clamp( w[3]', `  if ( afar > 0.0 ) {
    vec2 grid = ( at - ${at} ) / ${every}, field = floor( grid * 2.0 );
    vec2 off_ = abs( grid - floor( grid + 0.5 ) ) * ${every};
    float road = min( off_.x, off_.y ), kind = mod( field.x + 2.0 * field.y, 5.0 ), own = fract( sin( dot( field, vec2( 12.99, 78.23 ) ) ) * 43758.5 );
    // Rows, until they are too fine to see.
    float rows = 1.0 + 0.3 * sin( at.x * 7.854 ) * ( 1.0 - smoothstep( 30.0, 110.0, far ) );
    vec3 grown = kind < 0.5 ? mix( vec3( 0.2, 0.23, 0.07 ), vec3( 0.33, 0.3, 0.12 ), broad.b ) : kind > 3.5 ? vec3( 0.09, 0.19, 0.035 ) * rows : vec3( 0.075, 0.125, 0.028 ) * rows;
    grown *= ( 0.8 + 0.35 * own ) * ( 0.72 + 0.56 * ( mid.b * 0.5 + broad.r * 0.5 ) );
    // Waterways are left in grass, and trees stand along the creeks.
    float creek = abs( texture2D( uDetail, at / 1900.0 + 0.37 ).b - 0.5 );
    grown = mix( vec3( 0.035, 0.065, 0.022 ) * ( 0.7 + 0.7 * mid.r ), mix( soil, grown, smoothstep( 0.012, 0.018, creek ) ), smoothstep( 0.006, 0.01, creek ) );
    grown = mix( soil, grown, smoothstep( 7.0, 9.5, road ) );
    grown = mix( mix( uDark[0], uLight[0], 0.45 + 0.5 * mid.b ), grown, smoothstep( ${(ROADS.half - 0.5).toFixed(1)}, ${(ROADS.half + 0.5).toFixed(1)}, road ) );
    soil = mix( soil, grown, afar );
  }
  gWet = clamp( w[3]`);
};

/** A mountain: the same dirt, with snow where that has loam, rock where it is steep, and past the edge of the map whatever grows that high. */
const alpine = (snowline: number): string => {
  let text = put(ALBEDO, '  // Where the track runs:', VAST);
  text = put(text, '  // Grass gives way to bare soil', `  // Past the edge of the map nothing is known but the height.
${EDGE}  float afar = smoothstep( 0.0, 14.0, max( past.x, past.y ) );
  // Snow reaches lower where it is shaded, and lies in tongues down the gullies.
  float high = vWorld.y + ( broad.b - 0.5 ) * 34.0 + ( mid.b - 0.5 ) * 9.0 - up.z * 26.0;
  if ( vast > 0.0 ) high += ( texture2D( uDetail, at / 97.0 ).r - 0.5 ) * 16.0 * vast;
  if ( afar > 0.0 ) {
    float snowy = smoothstep( ${(snowline - 5).toFixed(1)}, ${(snowline + 5).toFixed(1)}, high ), stony = smoothstep( ${(snowline - 28).toFixed(1)}, ${(snowline - 12).toFixed(1)}, high );
    w[0] = mix( w[0], stony * ( 1.0 - snowy ), afar ); w[1] = mix( w[1], snowy, afar ); w[2] *= 1.0 - afar; w[3] *= 1.0 - afar;
    w[4] = mix( w[4], 1.0 - max( stony, snowy ), afar );
  }
  // Grass gives way to bare soil`);
  text = put(text, 'w[4] -= bare; w[1] += bare;', 'w[4] -= bare; w[0] += bare;');
  text = put(text, 'soil = mix( soil, uDark[1] * ( 0.7 + 0.5 * fine.r ), floor_ * 0.38 * ( w[0] + w[1] ) );', 'soil = mix( soil, uDark[0] * ( 0.7 + 0.5 * fine.r ), floor_ * 0.38 * ( w[0] + w[1] ) );');
  text = put(text, 'soil = mix( soil, uDark[1] * 0.9, w[4]', 'soil = mix( soil, uDark[0] * 0.9, w[4]');
  // Snow gives under a wheel and shows no grain.
  text = put(text, 'float loose = w[1] * 0.8', 'float loose = w[1] * 0.34');
  return put(text, '  gWet = clamp( w[3]', `  // Clean snow is one smooth white, blue only where it is hollow; what is ridden goes grey.
  vec3 white = mix( uDark[1], uLight[1], clamp( 0.8 + ( broad.b - 0.5 ) * 0.35 + ( mid.b - 0.5 ) * 0.25 - max( damp, 0.0 ) * 0.5, 0.0, 1.0 ) );
  soil = mix( soil, white * ( 1.0 - 0.1 * onTrack ), w[1] * ( 1.0 - 0.55 * floor_ ) * ( 0.86 - 0.3 * worn ) );
  // Dirt is ridden through the snow along the line.
  soil = mix( soil, mix( uDark[0], uLight[0], 0.35 + 0.4 * fine.r ), w[1] * worn * smoothstep( 0.4, 0.62, mid.b * 0.6 + broad.b * 0.4 ) * 0.4 );
  // Woods on the lower slopes far off, each tree no more than a speck.
  float woods = afar * w[4] * smoothstep( 0.4, 0.52, broad.b * 0.55 + mid.b * 0.45 );
  soil = mix( soil, vec3( 0.03, 0.055, 0.034 ) * ( 0.7 + 0.8 * mid.r ), woods * 0.85 );
  // Nothing holds on where it is steep: rock, in layers that lie a little askew.
  float craggy = smoothstep( 0.115, 0.2, 1.0 - up.y + ( mid.b - 0.5 ) * 0.09 + ( broad.r - 0.5 ) * 0.07 ) * ( 1.0 - onTrack );
  if ( craggy > 0.0 ) {
    float seen_ = smoothstep( 500.0, 60.0, far );
    float layer = texture2D( uDetail, vec2( dot( at, vec2( 0.013, 0.009 ) ), ( vWorld.y + at.x * 0.13 ) / 11.0 ) ).b;
    layer = mix( layer, broad.b, vast );
    float cracks = texture2D( uDetail, vec2( dot( at, vec2( 0.8, 0.6 ) ) / 6.0, vWorld.y / 3.4 ) ).r;
    vec3 stone = mix( vec3( 0.115, 0.118, 0.128 ), vec3( 0.36, 0.355, 0.35 ), clamp( 0.12 + 0.75 * layer + ( cracks - 0.5 ) * 0.8 * seen_ + ( fine.r - 0.5 ) * 0.3, 0.0, 1.0 ) );
    // Ledges keep some of what lies above.
    stone = mix( stone, soil, 0.75 * smoothstep( 0.55, 0.75, layer * 0.6 + mid.b * 0.4 ) );
    soil = mix( soil, stone, craggy );
  }
  gWet = clamp( w[3]`);
};

/** Streets, pavements and bare concrete. Everything else in a city is the dirt above. */
const PAVED_HEAD = `
  uniform sampler2D uPaving; uniform vec4 uCrossings;
  // A line where v is a whole number, as thin as asked for, which fades rather than shimmers once it is thinner than a pixel.
  float seam( float v, float halfWide ) {
    float f = max( fwidth( v ), 1e-5 );
    return ( 1.0 - smoothstep( halfWide, halfWide + f, abs( fract( v + 0.5 ) - 0.5 ) ) ) * min( 1.0, 2.5 * halfWide / f );
  }
  float band( float v, float from, float to ) {
    float f = max( fwidth( v ), 1e-5 );
    return smoothstep( from - f * 0.5, from + f * 0.5, v ) * ( 1.0 - smoothstep( to - f * 0.5, to + f * 0.5, v ) );
  }
`;
const PAVED = `
  vec2 at = vWorld.xz;
  vec3 up = normalize( ( vec4( normalize( vNormal ), 0.0 ) * viewMatrix ).xyz );
  float far = length( vWorld - cameraPosition );
  vec4 fine = texture2D( uDetail, at / 1.9 );
  vec4 mid = texture2D( uDetail, vec2( at.x * 0.8 - at.y * 0.6, at.x * 0.6 + at.y * 0.8 ) / 9.7 );
  vec4 bump = vec4( 0.0 );
  if ( far < 40.0 ) bump = texture2D( uNormalTex, at / 1.3 ) - 0.5;
  vec2 mapAt = ( at - uSurfaceRect.xy ) * uSurfaceRect.zw;
  vec2 paving = texture2D( uPaving, mapAt ).rg;
  // Past the edge of the map lies open country.
  vec2 past = max( abs( mapAt - 0.5 ) - 0.5, 0.0 ) / uSurfaceRect.zw;
  float country = smoothstep( 0.0, 1.5, max( past.x, past.y ) - 0.5 );
  float kerb = ( paving.x - 0.5 ) * ${(2 * KERB_SPAN).toFixed(1)};
  // Lines have to be worked out outside the branches.
  float slope = 1.0 - up.y;
  float alongKerb = band( kerb, 0.3, 0.42 );
  float kerbStone = band( kerb, -0.5, 0.0 );
  float kerbSeams = max( seam( at.x, 0.012 ), seam( at.y, 0.012 ) );
  vec2 slabAt = at / 2.5;
  float slabs = max( seam( slabAt.x, 0.006 ), seam( slabAt.y, 0.006 ) );
  float lifts = seam( vWorld.y / 0.5, 0.02 );
  vec4 route = texture2D( uRoute, ( at - uRouteRect.xy ) * uRouteRect.zw );
  float half_ = length( route.zw ) * 16.0;
  float middle = band( abs( route.x ), -1.0, 0.07 ) * band( abs( fract( route.y / 8.0 + 0.21 ) - 0.5 ), -1.0, 0.19 );
  vec4 toCrossing = abs( route.y - uCrossings );
  float crossing = min( min( toCrossing.x, toCrossing.y ), min( toCrossing.z, toCrossing.w ) );
  // Where the loop closes, its length runs back to nothing within one step of the map: no paint there.
  float joined = step( length( vec2( dFdx( route.y ), dFdy( route.y ) ) ), 4.0 * ( length( dFdx( at ) ) + length( dFdy( at ) ) ) );
  float zebra = joined * band( crossing, -1.0, 1.6 ) * band( abs( fract( route.x ) - 0.5 ), -1.0, 0.25 );
  if ( texture2D( uSurfaces, mapAt ).r * ( 1.0 - country ) > 0.5 ) {
    gWet = 0.0; gDent = 0.0; gPool = 0.0;
    vec4 broad = texture2D( uDetail, vec2( at.x * 0.6 + at.y * 0.8, at.y * 0.6 - at.x * 0.8 ) / 53.0 );
    float stained = ( mid.b - 0.5 ) * 0.5 + ( broad.b - 0.5 ) * 0.7;
    float closeBy = 1.0 - smoothstep( 8.0, 30.0, far );
    float onLane = smoothstep( 1.0, 2.5, half_ ) * ( 1.0 - smoothstep( 0.45, 1.0, abs( route.x ) / max( half_, 0.1 ) ) );
    vec3 stone = uLight[0];
    vec3 paved;
    float paint = 0.0;
    if ( kerb > 0.0 ) {
      // Asphalt, mended here and there.
      paved = vec3( 0.076, 0.074, 0.073 ) * ( 1.0 + stained * 0.7 );
      vec2 cell = at / 7.0;
      vec2 part = fract( cell );
      float pick = fract( sin( dot( floor( cell ), vec2( 12.99, 78.23 ) ) ) * 43758.5 );
      vec2 size = vec2( 0.25 + 0.3 * fract( pick * 7.0 ), 0.25 + 0.4 * fract( pick * 13.0 ) );
      float patch_ = step( 0.72, pick ) * step( 0.15, part.x ) * step( part.x, 0.15 + size.x ) * step( 0.2, part.y ) * step( part.y, 0.2 + size.y );
      paved *= 1.0 - 0.3 * patch_;
      // Stones in the tar.
      if ( closeBy > 0.0 ) {
        vec4 stones = texture2D( uDetail, at / 0.62 );
        paved *= 1.0 + ( ( stones.r - 0.5 ) * 0.5 + stones.g * 0.45 - 0.1 ) * closeBy;
      }
      paved *= 1.0 + ( fine.r - 0.5 ) * 0.16;
      // Cracks run over with tar, lids of the drains, and grit swept against the kerb.
      vec4 old = texture2D( uDetail, vec2( at.y * 0.8 + at.x * 0.6, at.x * 0.8 - at.y * 0.6 ) / 16.0 );
      paved *= 1.0 - 0.5 * old.a * smoothstep( 0.45, 0.6, broad.r );
      vec2 lid = ( fract( at / vec2( 23.0, 19.0 ) ) - 0.5 ) * vec2( 23.0, 19.0 );
      float rim = length( lid );
      if ( rim < 0.5 && kerb > 1.2 && slope < 0.004 ) {
        float bars = step( 0.5, fract( lid.x * 9.0 ) ) * step( 0.5, fract( lid.y * 9.0 ) );
        paved = mix( paved, vec3( 0.075, 0.07, 0.068 ) * ( 0.75 + 0.6 * bars * closeBy ), 1.0 - smoothstep( 0.36, 0.38, rim ) );
        paved *= 1.0 - 0.6 * smoothstep( 0.34, 0.37, rim ) * ( 1.0 - smoothstep( 0.39, 0.44, rim ) );
      }
      paved = mix( paved, vec3( 0.2, 0.17, 0.13 ), 0.5 * ( 1.0 - smoothstep( 0.05, 0.9, kerb ) ) * smoothstep( 0.35, 0.8, mid.b + fine.g * 0.4 ) );
      // Raised in the middle of the road: a ramp to jump, in smooth concrete.
      float raised = smoothstep( 0.006, 0.012, slope );
      paint = max( alongKerb, middle * joined * step( 1.5, kerb ) * step( 2.0, half_ ) );
      paint = max( paint * ( 1.0 - joined * band( crossing, -1.0, 2.2 ) ), zebra * step( 0.6, kerb ) * step( 3.0, half_ ) );
      paved = mix( paved, stone * 0.62 * ( 1.0 + stained * 0.4 ), raised );
      paved *= 1.0 - 0.45 * lifts * raised;
    } else {
      float tone = fract( sin( dot( floor( slabAt ), vec2( 39.35, 11.13 ) ) ) * 24634.6 );
      paved = stone * ( 0.72 + 0.12 * tone + stained * 0.45 + ( fine.r - 0.5 ) * 0.16 * closeBy );
      float steep = smoothstep( 0.004, 0.02, slope );
      paved *= 1.0 - 0.5 * mix( slabs, lifts, steep );
      // Whatever slopes is darker than the slabs about it, so that a bank reads as one from afar.
      paved *= 1.0 - steep * vec3( 0.36, 0.27, 0.22 );
      paved = mix( paved, stone * 1.12 * ( 1.0 + stained * 0.3 ) * ( 1.0 - 0.45 * kerbSeams ), kerbStone );
    }
    // The upper edge of whatever slopes has been worn pale by wheels and boards.
    paved *= 1.0 + 1.0 * smoothstep( 0.03, 0.12, - vHollow ) - 0.45 * smoothstep( 0.03, 0.2, vHollow );
    paved = mix( paved, vec3( 0.78, 0.76, 0.68 ), paint * ( 0.62 + 0.3 * fine.r - 0.25 * mid.b ) );
    // Rubber: long streaks where everyone rides, and what was laid since.
    if ( onLane > 0.0 ) {
      float streaks = texture2D( uDetail, vec2( route.x / 5.0 + 0.004 * sin( route.y / 9.0 ), route.y / 260.0 ), -1.0 ).r;
      float come = texture2D( uDetail, vec2( route.x / 40.0, route.y / 150.0 ) ).b;
      paved *= 1.0 - 0.6 * onLane * smoothstep( 0.5, 0.95, streaks ) * smoothstep( 0.3, 0.7, come );
    }
    if ( uWorn > 0.0 && half_ > 1.0 && far < 60.0 ) {
      float worn = textureLod( uWear, vec2( route.x / ${WEAR_WIDTH.toFixed(1)} + 0.5, route.y / uWearLength ), 0.0 ).r;
      paved *= 1.0 - 0.4 * worn * ( 1.0 - smoothstep( 30.0, 60.0, far ) );
    }
    // At speed the road draws out into lines, along the way everyone rides.
    float lines = uRush * smoothstep( 1.0, 2.5, half_ ) * joined * ( 1.0 - smoothstep( 4.0, 15.0, far ) ) * step( 0.0, kerb );
    if ( lines > 0.01 ) paved *= 1.0 + clamp( ( texture2D( uDetail, vec2( route.x / 1.1, route.y / 13.0 ), 0.8 ).r - 0.5 ) * 1.5, -0.3, 0.4 ) * lines;
    // Oil and old gum.
    paved *= 1.0 - 0.22 * smoothstep( 0.78, 1.0, mid.b * 0.6 + broad.r * 0.5 );
    diffuseColor.rgb = paved;
    gSlope = vec3( bump.z, 0.0, bump.w ) * 0.22 * closeBy;
  } else if ( country > 0.5 ) {
    gWet = 0.0; gDent = 0.0; gPool = 0.0; gSlope = vec3( 0.0 );
    float field = texture2D( uDetail, at / 330.0 ).b;
    diffuseColor.rgb = mix( uDark[4], uLight[4], clamp( 0.3 + ( field - 0.5 ) * 1.1 + ( mid.b - 0.5 ) * 0.2 * ( 1.0 - smoothstep( 60.0, 250.0, far ) ), 0.0, 1.0 ) ) * vec3( 0.86, 0.8, 0.86 );
  } else {
    ${ALBEDO}
  }
  diffuseColor.rgb *= 1.0 - paving.y;
`;

/** Where people cross the road: level, between two pavements, well apart. */
function crossings(map: MapDef): Vector4 {
  const { route, ground, kerb } = map, found: number[] = [];
  for (let s = 20; kerb && s < route.length - 20 && found.length < 4; s += 2) {
    const p = route.at(s), flat = [-9, -4, 0, 4, 9].every((d) => {
      const q = route.at(s + d);
      return Math.abs(q.heading - p.heading) < 0.01 && Math.abs(ground.height(q.x, q.z)) < 0.01 && kerb(q.x, q.z) > 2;
    });
    if (!flat) continue;
    found.push(s);
    s += route.length / 5;
  }
  return new Vector4(...[0, 1, 2, 3].map((i) => found[i] ?? -1e4));
}

const SHINE = `
  vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
  if ( gWet > 0.02 || gPool > 0.02 ) {
    vec3 seen = normalize( vWorld - cameraPosition );
    vec3 flat_ = normalize( up + ( gSlope * 0.9 + vec3( bump.x, 0.0, bump.y ) * 0.8 ) * ( 1.0 - gPool ) );
    // Water lies as a film in the smears between the lumps; the lumps themselves are dull, or wet mud would look like a grey road.
    float film = smoothstep( 0.34, 0.62, mid.b * 0.5 + ( 1.0 - fine.g ) * 0.25 + fine.b * 0.3 - 0.06 );
    vec3 bounceDir = reflect( seen, flat_ );
    float edge = pow( 1.0 - max( 0.0, dot( - seen, flat_ ) ), 4.0 );
    vec3 sky = mix( uSkyLow, uSkyHigh, sqrt( clamp( bounceDir.y, 0.0, 1.0 ) ) );
    outgoingLight += gWet * ( mix( vec3( dot( sky, vec3( 0.33 ) ) ), sky, 0.45 ) * ( 0.03 + 0.4 * edge * ( 0.12 + 0.88 * film ) ) + uSunLight * sunlit * pow( max( 0.0, dot( bounceDir, uSun ) ), 140.0 ) * ( 0.12 + 0.5 * fine.r * mid.b ) );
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

export function terrainMaterial(look: Look, shared: Shared, place: PlaceUniforms, map: MapDef, wear: Wear['uniforms']): GroundMaterial {
  const { normal, ruts } = dirtTextures();
  const routeLength = map.route.length;
  const city = place.uPaving.value !== null;
  const snowy = look.snow;
  const linear = (hex: number) => new Color(hex);
  const uniforms: Record<string, IUniform> = {
    ...place, ...wear, ...(city ? { uCrossings: { value: crossings(map) } } : {}),
    uClose: { value: 1 }, // By the sea there are no trees to mirror, but the bright horizon.
    uTrees: map.waters?.some((w) => w.kind === 'sea') ? { value: linear(look.horizon) } : { value: linear(look.hills[0] ?? 0x20242c).multiplyScalar(0.45) },
    uGusts: { value: map.theme === 'desert' ? 1 : map.theme === 'volcano' || map.theme === 'mine' ? 0.45 : 0 },
    // Country where rock shows through. A mountain has its own.
    uRock: { value: map.theme === 'ridge' || map.theme === 'desert' || map.theme === 'volcano' || map.theme === 'mine' ? 1 : 0 },
    uStraw: { value: look.grassAmount > 0.5 ? new Color(1.75, 1.32, 1.0) : new Color(1, 1, 1) },
    uNormalTex: { value: normal }, uRuts: { value: ruts }, uRutSize: { value: new Vector2(ruts.image.width, ruts.image.height) },
    // A whole number of repeats, so a closed track joins up.
    uLaps: { value: Math.max(1, Math.round(routeLength / 64)) / routeLength },
    uDark: { value: SURFACES.map((s) => linear(look.soil[s][0])) },
    uLight: { value: SURFACES.map((s) => linear(look.soil[s][1])) },
    uSkyLow: { value: linear(look.horizon) }, uSkyHigh: { value: linear(look.zenith) },
    uSunLight: { value: linear(look.sun).multiplyScalar(look.sunPower) },
  };
  const material = decorate(new MeshLambertMaterial(), shared, {
    key: city ? 'streets' : snowy ? 'mountain' : map.farm ? 'fields' : 'terrain',
    uniforms,
    vertexHead: 'attribute float hollow; varying float vHollow;',
    vertex: [['#include <begin_vertex>', '$&\nvHollow = hollow;']],
    fragmentHead: city ? HEAD + PAVED_HEAD : HEAD,
    fragment: [
      ['#include <color_fragment>', city ? PAVED : snowy ? alpine(SNOWLINE) : map.farm ? farmland() : put(ALBEDO, '  // Where the track runs:', SPREAD)],
      ['#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( normalize( up + gSlope ), 0.0 ) ).xyz );'],
      ['vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', SHINE],
    ],
    // Shade is only known on the map; beyond a city, a mountain or a farm it would be smeared out from the edge.
    sunlight: `${BAKED_SHADE} sunlit *= 1.0 - gDent;${city || snowy || map.farm ? ' sunlit = max( sunlit, smoothstep( 0.0, 1.0, max( past.x, past.y ) ) );' : ''}`,
  });
  return { material, uniforms };
}
