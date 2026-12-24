/** Sky, clouds and the far hills, all in one shader on a box round the camera. */
import { BufferAttribute, BufferGeometry, Color, Mesh, ShaderMaterial, Vector3 } from 'three';
import type { Shared } from './shade.ts';
import type { Look } from './theme.ts';

/** Colours here are the ones on screen, so the horizon meets the haze exactly. */
const screen = (hex: number) => new Color().setHex(hex, 'srgb-linear');

const FRAGMENT = `
  varying vec3 vDir;
  uniform vec3 uSun; uniform float uTime; uniform sampler2D uDetail;
  uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGlow; uniform vec3 uCloud; uniform float uCover;
  uniform vec3 uHills[3]; uniform float uHillHeight; uniform float uHillKind; uniform float uHillCount;
  uniform float uSea; uniform vec3 uSeaDir;

  float ridge( float turn, float layer ) {
    float a = textureLod( uDetail, vec2( turn * ( 2.0 + layer ), 0.13 + layer * 0.31 ), 0.0 ).b;
    float b = textureLod( uDetail, vec2( turn * ( 9.0 + 4.0 * layer ), 0.57 + layer * 0.17 ), 0.0 ).b;
    float h = 0.25 + 0.65 * a + 0.16 * b;
    if ( uHillKind > 1.5 ) {
      // Mesas: long flat tops with steep, broken sides.
      h = 0.16 + 0.75 * smoothstep( 0.47, 0.53, a + ( b - 0.5 ) * 0.1 ) + 0.09 * b + 0.18 * smoothstep( 0.6, 0.64, a );
    }
    return h;
  }

  void main() {
    vec3 d = normalize( vDir );
    float high = max( d.y, 0.0 );
    float towards = max( 0.0, dot( d, uSun ) );
    vec3 sky = mix( uHorizon, uZenith, 1.0 - exp( - high * 3.4 ) );
    sky = mix( sky, uGlow, 0.65 * pow( towards, 6.0 ) * exp( - high * 1.1 ) + 0.28 * pow( towards, 24.0 ) );

    if ( uCover > 0.0 && d.y > 0.015 ) {
      vec2 p = d.xz / ( d.y + 0.11 );
      vec2 drift = vec2( uTime * 0.0012, uTime * 0.0004 );
      float a = texture2D( uDetail, p * 0.055 + drift ).b;
      float b = texture2D( uDetail, p * 0.19 + drift * 1.7 ).b;
      float n = a * 0.68 + b * 0.32;
      float edge = 0.86 - uCover * 0.5;
      float cover = smoothstep( edge, edge + 0.26, n );
      // Thicker towards the sun means its lit side is on this side.
      float lit = texture2D( uDetail, p * 0.055 + drift + uSun.xz * 0.02 ).b;
      float bright = clamp( 0.78 + ( a - lit ) * 1.6 + 0.12 * ( 1.0 - cover ), 0.55, 1.06 );
      vec3 cloud = mix( mix( uZenith, uHorizon, 0.72 ) * 0.92, uCloud, bright ) + uGlow * 0.25 * pow( towards, 8.0 );
      sky = mix( sky, min( cloud, 1.0 ), cover * smoothstep( 0.015, 0.16, d.y ) * 0.92 );
    }
    sky += uGlow * ( smoothstep( 0.99965, 0.9999, towards ) + 0.35 * pow( towards, 900.0 ) ) * step( 0.001, uCover );

    float turn = atan( d.x, d.z ) / 6.2831853 + 0.5;
    float open = uSea * smoothstep( 0.05, 0.45, dot( normalize( d.xz ), uSeaDir.xz ) );
    float soft = max( fwidth( d.y ), 0.0004 ) * 1.2;
    // No hill reaches higher than this.
    if ( d.y < uHillHeight * 1.8 + 0.03 ) for ( int i = 2; i >= 0; i -- ) {
      if ( float( i ) >= uHillCount ) continue;
      float layer = float( i );
      float top = ridge( turn, layer ) * uHillHeight * ( 0.55 + 0.35 * layer ) * ( 1.0 - open );
      if ( uHillKind > 0.5 && uHillKind < 1.5 && i < 2 ) {
        // Tree tops: two sizes of spike along the ridge.
        float t = turn * ( 620.0 - 200.0 * layer );
        float s = turn * ( 1430.0 - 400.0 * layer );
        float tall = textureLod( uDetail, vec2( floor( t ) * 0.137, layer * 0.4 ), 0.0 ).r;
        float tall2 = textureLod( uDetail, vec2( floor( s ) * 0.191, 0.2 + layer * 0.4 ), 0.0 ).r;
        top += ( 1.0 - layer * 0.35 ) * ( 0.011 * tall * ( 1.0 - abs( fract( t ) * 2.0 - 1.0 ) ) + 0.006 * tall2 * ( 1.0 - abs( fract( s ) * 2.0 - 1.0 ) ) );
      }
      vec3 hill = uHills[i];
      float patchy = texture2D( uDetail, vec2( turn * 24.0, d.y * 7.0 + layer * 0.3 ) ).b;
      hill *= 0.86 + 0.28 * patchy;
      // Haze lies in the valleys.
      hill = mix( uHorizon, hill, clamp( 0.42 + d.y / max( top, 0.001 ) * 0.55, 0.3, 1.0 ) );
      hill = mix( hill, uHorizon, open );
      hill = mix( hill, uGlow, 0.3 * pow( towards, 6.0 ) );
      sky = mix( sky, hill, 1.0 - smoothstep( top - soft, top + soft, d.y ) );
    }
    gl_FragColor = vec4( sky, 1.0 );
  }`;

export interface Sky { mesh: Mesh<BufferGeometry, ShaderMaterial>; dispose(): void }

export function createSky(look: Look, shared: Shared, seaward: Vector3): Sky {
  const material = new ShaderMaterial({
    depthWrite: false, fog: false, toneMapped: false,
    uniforms: {
      uSun: shared.uSun, uTime: shared.uTime, uDetail: shared.uDetail, uGlow: shared.uGlow,
      uZenith: { value: screen(look.zenith) }, uHorizon: { value: screen(look.horizon) },
      uCloud: { value: screen(look.cloud) }, uCover: { value: look.clouds },
      uHills: { value: [0, 1, 2].map((i) => screen(look.hills[i] ?? look.horizon)) },
      uHillCount: { value: look.hills.length }, uHillHeight: { value: look.hillHeight }, uHillKind: { value: look.hillKind },
      uSea: { value: look.sea ? 1 : 0 }, uSeaDir: { value: seaward },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        // One triangle over the whole screen; which way each corner looks follows from the camera.
        vDir = vec3( position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], - 1.0 ) * mat3( viewMatrix );
        gl_Position = vec4( position.xy, 0.99999, 1.0 );
      }`,
    fragmentShader: FRAGMENT,
  });
  const corners = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const mesh = new Mesh(corners, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10; // after everything solid, so only open sky is shaded
  return {
    mesh,
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
