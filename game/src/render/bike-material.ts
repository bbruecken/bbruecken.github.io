/** One material for a whole bike and rider: paint, printed graphics, and the dirt on top. */
import { Color, type Data3DTexture, MeshStandardMaterial, Vector2, Vector3, type IUniform, type Texture } from 'three';
import { HURTS } from './damage.ts';
import { onPage, SHEET, type Livery } from './decals.ts';
import type { Mud } from './mud.ts';
import { PART, TINT } from './model-kit.ts';
import { CELLS } from './rinse.ts';
import { CHAIN } from './bike-mesh.ts';
import { decorate, solidTexture, type Shared } from './shade.ts';
import { CLOTHS, STOCK } from './style.ts';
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
  /** How rough and how metallic the helmet is. */
  uShell: IUniform<Vector2>;
  /** Woven patterns of jersey and pants, as numbered in `CLOTHS`, and their second color. */
  uWeave: IUniform<Vector2>;
  uInk: IUniform<Color[]>;
  /** Dust that never washes off, wax, and old scrapes, 0 to 1 each. */
  uFinish: IUniform<Vector3>;
  /** 1 for a chain in all colors. */
  uOil: IUniform<number>;
  /** Where it is washed clean, in a grid round each bone: see `rinse.ts`. */
  uRinsed: IUniform<Data3DTexture | null>;
  uRinseLow: IUniform<Vector3[]>;
  uRinseSize: IUniform<Vector3[]>;
  /** How brightly the light strip shines, and how hot the header is, 0 to 1. */
  uShine: IUniform<Vector2>;
}

const N = ZONES.length, PARTS = Object.keys(PART).length, TINTS = Object.keys(TINT).length;
/** Above this on the sheet is the print on the back of the jersey. */
const BACK = onPage(SHEET.jersey, 0.5, 0.26)[1].toFixed(4);

export function bikeMaterial(mud: Mud, shared: Shared, bones: number): { material: MeshStandardMaterial; uniforms: BikeUniforms } {
  const uniforms: BikeUniforms = {
    uTints: { value: Array.from({ length: TINTS }, () => new Color(1, 1, 1)) },
    uDecals: { value: solidTexture(0, 0, 0, 0) },
    uCover: { value: mud.cover }, uWet: { value: mud.wet }, uSunlit: { value: 1 },
    uHurt: { value: new Float32Array(HURTS) }, uHinges: { value: Array.from({ length: PARTS }, () => new Vector3()) }, uChain: { value: 0 },
    uShell: { value: new Vector2(0.16, 0) }, uWeave: { value: new Vector2() }, uInk: { value: [new Color(0), new Color(0)] },
    uFinish: { value: new Vector3() }, uOil: { value: 0 }, uShine: { value: new Vector2() },
    uRinsed: { value: null }, uRinseLow: { value: [] }, uRinseSize: { value: [] },
  };
  const material = new MeshStandardMaterial({ roughness: 1, metalness: 1 });
  const patch = {
    key: 'bike', uniforms, sunlight: 'float sunlit = uSunlit;',
    vertexHead: `
      attribute vec3 color; attribute vec4 surf; attribute vec2 grime; attribute vec2 decal;
      uniform vec3 uTints[${TINTS}]; uniform vec4 uCover[${N}]; uniform float uWet[${N}];
      varying vec3 vPaint; varying vec2 vSurf; varying vec2 vDecal; varying vec4 vMud; varying vec2 vGrime; varying vec3 vSpot; varying vec3 vLie; varying float vCloth;
      uniform vec2 uShell; uniform vec2 uWeave; uniform vec3 uFinish; uniform float uOil; uniform vec2 uShine; varying vec4 vGleam;
      uniform float uHurt[${HURTS}]; uniform vec3 uHinges[${PARTS}]; uniform float uChain; varying float vHurt; vec3 gBent;
      uniform highp sampler3D uRinsed; uniform vec3 uRinseLow[${bones}]; uniform vec3 uRinseSize[${bones}];
      float rinsed( int bone, vec3 at ) {
        vec3 cell = ( clamp( ( at - uRinseLow[ bone ] ) / uRinseSize[ bone ], 0.0, 1.0 ) * ${CELLS - 1}.0 + 0.5 ) / ${CELLS}.0;
        return texture( uRinsed, vec3( cell.xy, ( cell.z + float( bone ) ) / ${bones}.0 ) ).r;
      }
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
      int tint = int( surf.z + 0.5 );
      vPaint = color * uTints[ tint == ${TINT.rim} && position.z > 0.0 ? ${TINT.rimTwo} : tint ];
      // Oil on steel: the colors stay where they are while the links run through them.
      if ( uOil > 0.5 && tint == ${TINT.chain} ) vPaint = 0.12 + 0.5 * pow( 0.5 + 0.5 * cos( 6.2832 * ( gBent.z * 3.2 + gBent.y * 2.0 + vec3( 0.0, 0.34, 0.62 ) ) ), vec3( 1.6 ) );
      vGleam = vec4( tint == ${TINT.accent} || tint == ${TINT.edge} ? vPaint * uShine.x : tint == ${TINT.pipe} ? vec3( 2.6, 0.42, 0.04 ) * uShine.y * smoothstep( 0.02, 0.2, position.z ) : vec3( 0.0 ),
        tint == ${TINT.jersey} ? uWeave.x : tint == ${TINT.trousers} && uWeave.y > 0.5 ? uWeave.y + 10.0 : 0.0 );
      if ( tint == ${TINT.plastic} || tint == ${TINT.trim} || tint == ${TINT.frame} || tint == ${TINT.guard} || tint == ${TINT.can} ) vHurt = max( vHurt, uFinish.z );
      vSurf = tint == ${TINT.helmet} ? uShell : surf.xy; vDecal = decal; vSpot = position; vLie = abs( normal );
      vCloth = step( 2.5, surf.z ) * step( surf.z, 4.5 ) * step( 0.7, surf.x );
      int zone = int( grime.x + 0.5 );
      vMud = uCover[ zone ]; vGrime = vec2( grime.y, uWet[ zone ] );
      float washed = 0.0;
      for ( int i = 0; i < 4; i++ ) if ( skinWeight[ i ] > 0.0 ) washed += skinWeight[ i ] * rinsed( int( skinIndex[ i ] + 0.5 ), position );
      vMud.a *= 1.0 - washed;`]] as const,
    fragmentHead: `
      uniform sampler2D uDecals; uniform float uSunlit;
      varying vec3 vPaint; varying vec2 vSurf; varying vec2 vDecal; varying vec4 vMud; varying vec2 vGrime; varying vec3 vSpot; varying vec3 vLie; varying float vCloth; varying float vHurt;
      varying vec4 vGleam; uniform vec3 uInk[2]; uniform vec3 uFinish;
      float gRough; float gMetal; float gHeap; float gFold = 0.0; float gShine;`,
    fragment: [
      ['#include <color_fragment>', `
        vec3 paint = vPaint;
        if ( vGleam.w > 0.5 ) {
          // Woven in, so under whatever is printed; it follows the cloth round sleeves and legs.
          bool leg = vGleam.w > 10.0;
          int cloth = int( vGleam.w - ( leg ? 10.0 : 0.0 ) + 0.5 );
          vec3 ink = leg ? uInk[1] : uInk[0], side = vLie * vLie;
          vec2 at = vec2( side.x > 0.5 ? vSpot.z : vSpot.x, vSpot.y );
          if ( cloth == 1 ) {
            vec2 w = 0.004 + fwidth( at ) * 9.0, band = abs( fract( at * 9.0 ) - 0.5 );
            vec2 check = smoothstep( vec2( 0.25 ) - w, vec2( 0.25 ) + w, band ), line = 1.0 - smoothstep( vec2( 0.02 ), vec2( 0.03 ) + w, band );
            paint = mix( paint, ink, 0.46 * ( check.x + check.y ) );
            paint = mix( paint, vec3( 0.55, 0.5, 0.4 ), 0.3 * max( line.x, line.y ) );
          } else if ( cloth == 2 ) {
            float a = texture2D( uDetail, at * vec2( 0.55, 0.8 ) + 0.13 ).b, b = texture2D( uDetail, at.yx * 0.7 + 0.61 ).b;
            paint = mix( paint, ink, smoothstep( 0.5, 0.52, a ) );
            paint = mix( paint, ink * 0.3, smoothstep( 0.57, 0.59, b ) );
          } else paint = mix( paint, ink, smoothstep( 0.23, 0.27, abs( fract( at.y * 6.5 ) - 0.5 ) ) );
        }
        if ( vDecal.x >= 0.0 ) {
          vec4 print_ = texture2D( uDecals, vDecal );
          paint = mix( paint, print_.rgb, print_.a );
        }
        gRough = vSurf.x; gMetal = vSurf.y;
        if ( vCloth < 0.5 ) gRough *= 1.0 - 0.72 * uFinish.y;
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
          paint = mix( paint, legs ? mix( mix( paint * 1.6, vec3( 0.42 ), 0.35 ), paint * 0.42, smoothstep( 0.3, 0.5, dot( paint, vec3( 0.333 ) ) ) ) : paint * 0.3, panel * ( vDecal.x >= 0.0 && vDecal.y > ${BACK} && abs( vSpot.x ) < 0.13 ? 0.0 : 0.85 ) );
          paint *= 1.0 - 0.3 * ( 1.0 - smoothstep( 0.0, 0.004 + soft, abs( edge ) ) );
        }
        // Dirt sits in patches fixed to the part it is on.
        vec4 spots = texture2D( uDetail, vSpot.zy * 2.3 ) * lie.x + texture2D( uDetail, vSpot.xz * 2.3 ) * lie.y + texture2D( uDetail, vSpot.xy * 2.3 ) * lie.z;
        // Metal is never evenly smooth, and rubber goes gray where it is worn.
        float metal = step( 0.3, gMetal ), worn = step( 0.89, vSurf.x ) * ( 1.0 - vCloth );
        gRough = clamp( gRough + metal * ( ( spots.b - 0.5 ) * 0.14 + ( spots.r - 0.5 ) * 0.1 ), 0.08, 1.0 );
        paint *= 1.0 + metal * ( spots.r - 0.5 ) * 0.07;
        paint += worn * 0.02 * spots.b * spots.r;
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
        float level = max( vMud.a * ( 1.0 - 0.4 * uFinish.y ), uFinish.x ) * ( 0.35 + 0.9 * vGrime.x );
        float caked = smoothstep( 1.0 - level * 1.12, 1.18 - level * 1.0, patchy + 0.12 );
        float film = clamp( level * 0.55, 0.0, 0.5 ) * ( 0.5 + spots.b );
        // Stored as seen on screen; squared is near enough to light.
        vec3 dirt = vMud.rgb * vMud.rgb;
        dirt = mix( dirt, vec3( 0.3, 0.22, 0.14 ), clamp( ( uFinish.x - vMud.a ) * 6.0, 0.0, 1.0 ) );
        dirt *= mix( 1.25, 0.5, vGrime.y ) * ( 0.75 + 0.5 * spots.r );
        paint = mix( paint, dirt * 1.1, film * ( 1.0 - 0.5 * vGrime.y ) );
        paint = mix( paint, dirt, caked );
        float covered = max( caked, film );
        gRough = mix( gRough, mix( 0.95, 0.32, vGrime.y * vGrime.y ), covered );
        gMetal *= 1.0 - covered;
        gShine = 1.0 - covered;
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
      ['#include <emissivemap_fragment>', 'totalEmissiveRadiance += vGleam.rgb;'],
      ['#include <normal_fragment_maps>', `
        {
          // Raised edges where it is caked on.
          vec3 px = dFdx( - vViewPosition ), py = dFdy( - vViewPosition );
          vec3 r1 = cross( py, normal ), r2 = cross( normal, px );
          float det = dot( px, r1 );
          vec2 dh = vec2( dFdx( gHeap + gFold ), dFdy( gHeap + gFold ) ) * 0.006;
          normal = normalize( abs( det ) * normal - sign( det ) * ( dh.x * r1 + dh.y * r2 ) );
          // Cloth has a nap that catches the light along its outline.
          if ( vCloth > 0.5 ) {
            float rim = 1.0 - abs( dot( normal, normalize( vViewPosition ) ) );
            diffuseColor.rgb += ( 0.03 + diffuseColor.rgb * 0.55 ) * rim * rim * rim;
          }
        }`],
      ['#include <lights_fragment_end>', `$&
        #if defined( FINE ) && defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
          // Ultra: a clear coat over smooth plastic and paint, until dirt covers it.
          float coat = ( 1.0 - smoothstep( 0.3, 0.45, vSurf.x ) ) * ( 1.0 - step( 0.5, vSurf.y ) ) * gShine;
          if ( coat > 0.01 ) {
            float facing = saturate( dot( geometryNormal, geometryViewDir ) );
            reflectedLight.indirectSpecular += coat * ( 0.04 + 0.96 * pow( 1.0 - facing, 5.0 ) ) * getIBLRadiance( geometryViewDir, geometryNormal, 0.06 );
          }
        #endif`],
    ] as const,
  };
  return { material: decorate(material, shared, patch), uniforms };
}

/** Of the light strip. */
export const ACCENTS = { none: 0xff6a10, ember: 0xff8a10, pop: 0x18c8ff, blue: 0xa8ff18, plasma: 0x8a3cff } as const;
/** Rough and metal. */
const SHELLS = { gloss: [0.16, 0], matte: [0.62, 0], chrome: [0.14, 0.95] } as const satisfies Record<string, readonly [number, number]>;
/** Colors and finishes. What only the shapes and the printed sheet show is not here. */
export function paint(u: BikeUniforms, l: Livery, electric = false): void {
  const s = { ...STOCK, ...l.style };
  const colors: Record<Exclude<keyof typeof TINT, 'none'>, number> = {
    plastic: l.plastic, trim: l.trim, jersey: l.jersey, trousers: s.pants ?? l.trousers, bar: s.bar, grip: s.grip, gripRib: s.gripRib, rim: s.rim, hub: s.hub,
    spokes: s.spokes, seat: s.seatColor, guard: s.guard ?? l.plastic, chain: s.chain, pipe: s.pipe, can: s.can,
    frame: s.frame, cover: s.cover ?? (electric ? 0x5b5f64 : 0xb9bec4), fork: s.fork ?? 0x101113, shock: s.fork ?? 0xc9983a,
    helmet: s.helmetColor ?? l.jersey, helmetMark: s.helmetMark ?? l.trim, lens: s.lens, boots: s.boots, gloves: s.gloves,
    accent: ACCENTS[s.effect], rimTwo: s.rimTwo ?? s.rim, edge: s.effect === 'none' ? l.plastic : ACCENTS[s.effect],
  };
  const [rough, metal] = SHELLS[s.helmetFinish];
  u.uShell.value.set(rough, metal);
  u.uWeave.value.set(CLOTHS.indexOf(s.cloth), CLOTHS.indexOf(s.pantsCloth));
  u.uInk.value[0]!.setHex(s.clothInk);
  u.uInk.value[1]!.setHex(s.pantsInk);
  u.uFinish.value.set(s.finish === 'dusty' ? 0.3 : 0, s.finish === 'wax' ? 1 : 0, s.finish === 'scarred' ? 0.36 : 0);
  u.uOil.value = s.oil ? 1 : 0;
  u.uShine.value.set(0, 0);
  for (const [name, hex] of Object.entries(colors)) u.uTints.value[TINT[name as keyof typeof TINT]]!.setHex(hex);
}
