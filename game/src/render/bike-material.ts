/** One material for a whole bike and rider: paint, printed graphics, and the dirt on top. */
import { Color, MeshStandardMaterial, type IUniform, type Texture } from 'three';
import type { Livery } from './decals.ts';
import type { Mud } from './mud.ts';
import { decorate, solidTexture, type Shared } from './shade.ts';
import { ZONES } from './zones.ts';

export interface BikeUniforms extends Record<string, IUniform> {
  uTints: IUniform<Color[]>;
  uDecals: IUniform<Texture>;
  uCover: IUniform<Float32Array>;
  uWet: IUniform<Float32Array>;
  /** How much sun reaches the bike, 0 to 1. */
  uSunlit: IUniform<number>;
}

const N = ZONES.length;

export function bikeMaterial(mud: Mud, shared: Shared): { material: MeshStandardMaterial; uniforms: BikeUniforms } {
  const uniforms: BikeUniforms = {
    uTints: { value: [new Color(1, 1, 1), new Color(), new Color(), new Color(), new Color()] },
    uDecals: { value: solidTexture(0, 0, 0, 0) },
    uCover: { value: mud.cover }, uWet: { value: mud.wet }, uSunlit: { value: 1 },
  };
  const material = new MeshStandardMaterial({ roughness: 1, metalness: 1 });
  const patch = {
    key: 'bike', uniforms, sunlight: 'float sunlit = uSunlit;',
    vertexHead: `
      attribute vec3 color; attribute vec4 surf; attribute vec2 grime; attribute vec2 decal;
      uniform vec3 uTints[5]; uniform vec4 uCover[${N}]; uniform float uWet[${N}];
      varying vec3 vPaint; varying vec2 vSurf; varying vec2 vDecal; varying vec4 vMud; varying vec2 vGrime; varying vec3 vSpot; varying vec3 vLie; varying float vCloth;`,
    vertex: [['#include <begin_vertex>', `$&
      vPaint = color * uTints[ int( surf.z + 0.5 ) ];
      vSurf = surf.xy; vDecal = decal; vSpot = position; vLie = abs( normal );
      vCloth = step( 2.5, surf.z ) * step( 0.7, surf.x );
      int zone = int( grime.x + 0.5 );
      vMud = uCover[ zone ]; vGrime = vec2( grime.y, uWet[ zone ] );`]] as const,
    fragmentHead: `
      uniform sampler2D uDecals; uniform float uSunlit;
      varying vec3 vPaint; varying vec2 vSurf; varying vec2 vDecal; varying vec4 vMud; varying vec2 vGrime; varying vec3 vSpot; varying vec3 vLie; varying float vCloth;
      float gRough; float gMetal; float gHeap; float gFold = 0.0;`,
    fragment: [
      ['#include <color_fragment>', `
        vec3 paint = vPaint;
        if ( vDecal.x >= 0.0 ) {
          vec4 print_ = texture2D( uDecals, vDecal );
          paint = mix( paint, print_.rgb, print_.a );
        }
        gRough = vSurf.x; gMetal = vSurf.y;
        // Dirt sits in patches fixed to the part it is on.
        vec3 lie = vLie * vLie;
        vec4 spots = texture2D( uDetail, vSpot.zy * 2.3 ) * lie.x + texture2D( uDetail, vSpot.xz * 2.3 ) * lie.y + texture2D( uDetail, vSpot.xy * 2.3 ) * lie.z;
        float patchy = spots.r * 0.35 + spots.g * 0.25 + spots.b * 0.4;
        float level = vMud.a * ( 0.35 + 0.9 * vGrime.x );
        float caked = smoothstep( 1.0 - level * 1.12, 1.18 - level * 1.0, patchy + 0.12 );
        float film = clamp( level * 0.55, 0.0, 0.5 ) * ( 0.5 + spots.b );
        // Stored as seen on screen; squared is near enough to light.
        vec3 dirt = vMud.rgb * vMud.rgb;
        dirt *= mix( 1.25, 0.5, vGrime.y ) * ( 0.75 + 0.5 * spots.r );
        paint = mix( paint, dirt * 1.1, film * ( 1.0 - 0.5 * vGrime.y ) );
        paint = mix( paint, dirt, caked );
        float covered = max( caked, film );
        gRough = mix( gRough, mix( 0.95, 0.32, vGrime.y * vGrime.y ), covered );
        gMetal *= 1.0 - covered;
        // Loose cloth: long soft creases pulled across the body and tight ones at the joints, darker in the folds.
        if ( vCloth > 0.5 ) {
          vec4 crease = texture2D( uDetail, vec2( vSpot.x * 0.5 + vSpot.z * 0.7, vSpot.y * 1.7 + vSpot.x * 0.6 ) );
          float folds = abs( crease.b - 0.5 ) * 2.0;
          gFold = smoothstep( 0.0, 0.55, folds ) * 1.9;
          paint *= 0.76 + 0.3 * smoothstep( 0.0, 0.4, folds );
        }
        gHeap = caked * ( 0.4 + 0.6 * patchy );
        diffuseColor.rgb = paint;`],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;'],
      ['#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;'],
      ['#include <normal_fragment_maps>', `
        {
          // Raised edges where it is caked on.
          vec3 px = dFdx( - vViewPosition ), py = dFdy( - vViewPosition );
          vec3 r1 = cross( py, normal ), r2 = cross( normal, px );
          float det = dot( px, r1 );
          vec2 dh = vec2( dFdx( gHeap + gFold ), dFdy( gHeap + gFold ) ) * 0.006;
          normal = normalize( abs( det ) * normal - sign( det ) * ( dh.x * r1 + dh.y * r2 ) );
        }`],
    ] as const,
  };
  return { material: decorate(material, shared, patch), uniforms };
}

export function paint(u: BikeUniforms, l: Livery): void {
  [l.plastic, l.trim, l.jersey, l.trousers].forEach((hex, i) => u.uTints.value[i + 1]!.setHex(hex));
}
