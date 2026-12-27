/** One material for a whole bike and rider: paint, printed graphics, and the dirt on top. */
import { Color, MeshStandardMaterial, Vector3, type IUniform, type Texture } from 'three';
import { HURTS } from './damage.ts';
import { onPage, SHEET, type Livery } from './decals.ts';
import type { Mud } from './mud.ts';
import { PART, TINT } from './model-kit.ts';
import { CHAIN } from './bike-mesh.ts';
import { decorate, solidTexture, type Shared } from './shade.ts';
import { STOCK } from './style.ts';
import { ZONES } from './zones.ts';

export interface BikeUniforms extends Record<string, IUniform> {
  uTints: IUniform<Color[]>;
  uDecals: IUniform<Texture>;
  uCover: IUniform<Float32Array>;
  uWet: IUniform<Float32Array>;
  /** How much sun reaches the bike, 0 to 1. */
  uSunlit: IUniform<number>;
  /** `Damage.values`. */
  uHurt: IUniform<Float32Array>;
  uHinges: IUniform<Vector3[]>;
  /** How far the chain has run on, m, within the length of its pattern. */
  uChain: IUniform<number>;
}

const N = ZONES.length, PARTS = Object.keys(PART).length, TINTS = Object.keys(TINT).length;
/** Above this on the sheet is the print on the back of the jersey. */
const BACK = onPage(SHEET.jersey, 0.5, 0.26)[1].toFixed(4);

export function bikeMaterial(mud: Mud, shared: Shared): { material: MeshStandardMaterial; uniforms: BikeUniforms } {
  const uniforms: BikeUniforms = {
    uTints: { value: Array.from({ length: TINTS }, () => new Color(1, 1, 1)) },
    uDecals: { value: solidTexture(0, 0, 0, 0) },
    uCover: { value: mud.cover }, uWet: { value: mud.wet }, uSunlit: { value: 1 },
    uHurt: { value: new Float32Array(HURTS) }, uHinges: { value: Array.from({ length: PARTS }, () => new Vector3()) }, uChain: { value: 0 },
  };
  const material = new MeshStandardMaterial({ roughness: 1, metalness: 1 });
  const patch = {
    key: 'bike', uniforms, sunlight: 'float sunlit = uSunlit;',
    vertexHead: `
      attribute vec3 color; attribute vec4 surf; attribute vec2 grime; attribute vec2 decal;
      uniform vec3 uTints[${TINTS}]; uniform vec4 uCover[${N}]; uniform float uWet[${N}];
      varying vec3 vPaint; varying vec2 vSurf; varying vec2 vDecal; varying vec4 vMud; varying vec2 vGrime; varying vec3 vSpot; varying vec3 vLie; varying float vCloth;
      uniform float uHurt[${HURTS}]; uniform vec3 uHinges[${PARTS}]; uniform float uChain; varying float vHurt; vec3 gBent;
      vec3 turnBy( vec3 v, vec3 w ) {
        float a = length( w );
        if ( a < 1e-4 ) return v;
        vec3 k = w / a;
        return v * cos( a ) + cross( k, v ) * sin( a ) + k * dot( k, v ) * ( 1.0 - cos( a ) );
      }`,
    vertex: [['#include <beginnormal_vertex>', `$&
      // Bent parts turn about where they are bolted on, the more the further out. Numbers as in PART and HURT.
      int part = int( surf.w + 0.5 );
      gBent = position; vHurt = 0.0;
      if ( part > 0 ) {
        vec3 arm = position - uHinges[ part ], w = vec3( 0.0 );
        if ( part < 11 || part > 14 ) vHurt = part < 9 ? uHurt[ part - 1 ] : uHurt[ 5 ];
        if ( part == 1 ) w = vec3( uHurt[ 9 ], uHurt[ 8 ], uHurt[ 8 ] * 0.7 ) * smoothstep( 0.0, 0.35, arm.z );
        else if ( part == 2 ) w = vec3( - uHurt[ 11 ], - uHurt[ 10 ], uHurt[ 10 ] * 0.6 ) * smoothstep( 0.0, 0.35, - arm.z );
        else if ( part == 3 ) w = vec3( uHurt[ 13 ], 0.0, uHurt[ 12 ] );
        else if ( part == 4 || part == 5 ) w.y = ( part == 4 ? - 0.13 : 0.13 ) * smoothstep( 0.45, 1.0, vHurt ) * smoothstep( 0.0, 0.5, - arm.z );
        else if ( part == 8 ) {
          // A dent on the side that was hit.
          vec3 to = ( arm - vec3( 0.0, 0.0, position.x > 0.0 ? 0.03 : - 0.03 ) ) * vec3( 0.0, 14.0, 11.0 );
          arm.x -= sign( position.x ) * 0.034 * smoothstep( 0.25, 0.9, position.x > 0.0 ? uHurt[ 3 ] : uHurt[ 4 ] ) * exp( - dot( to, to ) ) * smoothstep( 0.02, 0.07, abs( position.x ) );
        }
        else if ( part == 9 || part == 10 ) w = ( part == 9 ? vec3( 0.0, -0.5, -0.65 ) * uHurt[ 15 ] : vec3( 0.0, 0.5, 0.65 ) * uHurt[ 16 ] ) * smoothstep( 0.015, 0.12, abs( arm.x ) );
        else if ( part == 11 ) arm.z += uChain;
        else if ( part == 12 ) arm.z -= uChain;
        else if ( part == 13 || part == 14 ) w.x = uChain / ( part == 13 ? CHAIN_REAR : CHAIN_FRONT );
        gBent = uHinges[ part ] + turnBy( arm, w );
        objectNormal = turnBy( objectNormal, w );
        // The whole bar has turned in its clamps.
        if ( part == 6 || part == 9 || part == 10 || part > 14 ) {
          w = uHinges[ 0 ] * uHurt[ 14 ];
          gBent = turnBy( gBent, w );
          objectNormal = turnBy( objectNormal, w );
        }
        // Knocked off: LOOSENS in damage.ts.
        int bit = part == 1 ? 1 : part == 3 ? 2 : part == 9 ? 4 : part == 10 ? 8 : part == 15 ? 16 : part == 16 ? 32 : 0;
        if ( ( int( uHurt[ 18 ] * 64.0 + 0.5 ) & bit ) != 0 ) gBent = uHinges[ part ];
      }`.replace('CHAIN_REAR', CHAIN.rear.toFixed(4)).replace('CHAIN_FRONT', CHAIN.front.toFixed(4))], ['#include <begin_vertex>', `$&
      transformed = gBent;
      vPaint = color * uTints[ int( surf.z + 0.5 ) ];
      vSurf = surf.xy; vDecal = decal; vSpot = position; vLie = abs( normal );
      vCloth = step( 2.5, surf.z ) * step( surf.z, 4.5 ) * step( 0.7, surf.x );
      int zone = int( grime.x + 0.5 );
      vMud = uCover[ zone ]; vGrime = vec2( grime.y, uWet[ zone ] );`]] as const,
    fragmentHead: `
      uniform sampler2D uDecals; uniform float uSunlit;
      varying vec3 vPaint; varying vec2 vSurf; varying vec2 vDecal; varying vec4 vMud; varying vec2 vGrime; varying vec3 vSpot; varying vec3 vLie; varying float vCloth; varying float vHurt;
      float gRough; float gMetal; float gHeap; float gFold = 0.0;`,
    fragment: [
      ['#include <color_fragment>', `
        vec3 paint = vPaint;
        if ( vDecal.x >= 0.0 ) {
          vec4 print_ = texture2D( uDecals, vDecal );
          paint = mix( paint, print_.rgb, print_.a );
        }
        gRough = vSurf.x; gMetal = vSurf.y;
        vec3 lie = vLie * vLie;
        if ( vCloth > 0.5 ) {
          // How the kit is sewn: panels of a darker cloth down the sides and forearms, a seam along each edge, a slash down the leg.
          float x = abs( vSpot.x ), soft = 0.004 + 0.5 * fwidth( vSpot.y ) + 0.5 * fwidth( vSpot.x );
          float panel = 0.0, edge = 9.0;
          if ( vSpot.y > 0.985 && x < 0.2 ) { edge = ( 0.45 - lie.z ) * 0.12 + ( 1.2 - vSpot.y ) * 0.05 - 0.03; }
          else if ( x > 0.17 ) { edge = 1.09 - vSpot.y + 0.35 * vSpot.z; }
          else { edge = ( lie.x - 0.55 ) * 0.1 - 0.12 * abs( fract( vSpot.y * 3.1 + vSpot.z * 1.6 ) - 0.5 ) + 0.02; }
          panel = smoothstep( - soft, soft, edge );
          bool legs = vSpot.y < 0.985 && x < 0.17;
          paint = mix( paint, legs ? mix( paint * 1.6, vec3( 0.42 ), 0.35 ) : paint * 0.3, panel * ( vDecal.x >= 0.0 && vDecal.y > ${BACK} && abs( vSpot.x ) < 0.13 ? 0.0 : 0.85 ) );
          paint *= 1.0 - 0.3 * ( 1.0 - smoothstep( 0.0, 0.004 + soft, abs( edge ) ) );
        }
        // Dirt sits in patches fixed to the part it is on.
        vec4 spots = texture2D( uDetail, vSpot.zy * 2.3 ) * lie.x + texture2D( uDetail, vSpot.xz * 2.3 ) * lie.y + texture2D( uDetail, vSpot.xy * 2.3 ) * lie.z;
        if ( vHurt > 0.01 ) {
          // Scrapes run along the bike; under them plastic has gone pale and metal bright. Then it cracks.
          vec2 along = lie.y > 0.5 ? vSpot.zx : lie.x > 0.5 ? vSpot.zy : vSpot.xy;
          // In patches, where it touched the ground, rather than all over.
          float drawn = texture2D( uDetail, along * vec2( 0.9, 9.0 ) + 0.37 ).r * 0.55 + texture2D( uDetail, along * 0.8 + 0.19 ).b * 0.62;
          float scrape = smoothstep( 0.93 - vHurt * 0.5, 1.05 - vHurt * 0.46, drawn );
          float plain = dot( paint, vec3( 0.333 ) );
          vec3 bare = gMetal > 0.3 ? vec3( 0.62, 0.61, 0.6 ) : paint * 0.45 + 0.12 + 0.25 * plain;
          paint = mix( paint, bare, scrape * ( gMetal > 0.3 ? 0.55 : 0.85 ) );
          gRough = mix( gRough, gMetal > 0.3 ? 0.3 : 0.85, scrape );
          float split = ( 1.0 - step( 0.3, gMetal ) ) * smoothstep( 0.35, 0.8, spots.a ) * smoothstep( 0.4, 0.8, vHurt );
          paint *= 1.0 - 0.9 * split;
        }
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
  const s = { ...STOCK, ...l.style };
  const colors: Record<Exclude<keyof typeof TINT, 'none'>, number> = {
    plastic: l.plastic, trim: l.trim, jersey: l.jersey, trousers: l.trousers, bar: s.bar, grip: s.grip, gripRib: s.gripRib, rim: s.rim, hub: s.hub,
    spokes: s.spokes, seat: s.seatColor, guard: s.guard ?? l.plastic, chain: s.chain, pipe: s.pipe, can: s.can,
  };
  for (const [name, hex] of Object.entries(colors)) u.uTints.value[TINT[name as keyof typeof TINT]]!.setHex(hex);
}
