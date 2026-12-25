/** Sky, clouds and the far land: one triangle behind everything, with the costly part painted beforehand. */
import { BufferAttribute, BufferGeometry, Color, Mesh, ShaderMaterial, type Vector3, type WebGLRenderer } from 'three';
import { bakePanorama, HILLS_TOP } from './panorama.ts';
import type { Shared } from './shade.ts';
import type { Look } from './theme.ts';

/** Colours here are the ones on screen, so the horizon meets the haze exactly. */
const screen = (hex: number) => new Color().setHex(hex, 'srgb-linear');

const FRAGMENT = `
  varying vec3 vDir;
  uniform vec3 uSun; uniform float uTime; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGlow;
  uniform sampler2D uDetail; uniform sampler2D uClouds; uniform sampler2D uLand; uniform float uCloudy; uniform float uHilly; uniform float uReady;
  void main() {
    vec3 d = normalize( vDir );
    float high = max( d.y, 0.0 );
    float towards = max( 0.0, dot( d, uSun ) );
    vec3 sky = mix( uHorizon, uZenith, 1.0 - exp( - high * 4.2 ) );
    // Deeper blue away from the sun.
    sky *= 1.0 - 0.13 * ( 1.0 - towards ) * smoothstep( 0.03, 0.5, high );
    sky = mix( sky, uGlow, 0.65 * pow( towards, 6.0 ) * exp( - high * 1.1 ) + 0.28 * pow( towards, 24.0 ) );
    sky += uCloudy * uGlow * ( smoothstep( 0.99965, 0.9999, towards ) + 0.35 * pow( towards, 900.0 ) );
    float turn = atan( d.x, d.z ) / 6.2831853 + 0.5;
    // Both are always larger on screen than in the picture, so no blurred versions of them are needed.
    if ( uCloudy > 0.0 && d.y > 0.003 ) {
      vec2 at = vec2( turn + uTime * 0.00004, sqrt( high ) );
      // Frays the edges finer than the picture can hold.
      vec2 fray = textureLod( uDetail, at * vec2( 34.0, 9.0 ), 0.0 ).br - 0.5;
      vec4 cloud = textureLod( uClouds, at + fray * vec2( 0.0014, 0.006 ), 0.0 ) * uReady;
      sky = sky * ( 1.0 - cloud.a ) + cloud.rgb;
    }
    float slope = d.y / max( length( d.xz ), 0.05 );
    if ( uHilly > 0.0 && slope < ${HILLS_TOP.toFixed(2)} ) {
      vec4 land = textureLod( uLand, vec2( turn, max( slope, 0.0 ) / ${HILLS_TOP.toFixed(2)} ), 0.0 ) * uReady;
      sky = sky * ( 1.0 - land.a ) + land.rgb;
    }
    gl_FragColor = vec4( sky, 1.0 );
  }`;

export interface Sky {
  mesh: Mesh<BufferGeometry, ShaderMaterial>;
  /** Goes on painting the distance, then lets it appear. */
  update(dt: number): void;
  /** Does all that is left at once, for pictures. */
  finish(): void;
  dispose(): void;
}

export function createSky(renderer: WebGLRenderer, look: Look, shared: Shared, seaward: Vector3, small: boolean): Sky {
  const colours = {
    uZenith: { value: screen(look.zenith) }, uHorizon: { value: screen(look.horizon) }, uCloud: { value: screen(look.cloud) },
    uHills: { value: [0, 1, 2].map((i) => screen(look.hills[i] ?? look.horizon)) },
  };
  const far = bakePanorama(renderer, look, shared, seaward, colours, small);
  const uReady = { value: 0 };
  const material = new ShaderMaterial({
    depthWrite: false, fog: false, toneMapped: false,
    uniforms: {
      uSun: shared.uSun, uTime: shared.uTime, uDetail: shared.uDetail, uGlow: shared.uGlow, uZenith: colours.uZenith, uHorizon: colours.uHorizon,
      uClouds: { value: far.clouds?.texture ?? null }, uLand: { value: far.hills?.texture ?? null },
      uCloudy: { value: far.clouds ? 1 : 0 }, uHilly: { value: far.hills ? 1 : 0 }, uReady,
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
    update(dt) {
      if (uReady.value < 1 && far.step()) uReady.value = Math.min(1, uReady.value + dt * 1.6);
    },
    finish() {
      while (!far.step());
      uReady.value = 1;
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
      far.dispose();
    },
  };
}
