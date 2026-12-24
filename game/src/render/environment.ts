/** What shiny things reflect: a small, simple version of the sky, sun and ground. */
import { BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import { sunDirection, type Look } from './theme.ts';

export function environmentFor(renderer: WebGLRenderer, look: Look): WebGLRenderTarget {
  const linear = (hex: number, k = 1) => new Color(hex).multiplyScalar(k);
  const scene = new Scene();
  const material = new ShaderMaterial({
    side: BackSide, depthWrite: false, toneMapped: false,
    uniforms: {
      uZenith: { value: linear(look.zenith) }, uHorizon: { value: linear(look.horizon) },
      uGround: { value: linear(look.soil.hardpack[0], 0.8) }, uSun: { value: sunDirection(look) },
      uLight: { value: linear(look.sun, look.indoors ? 5 : 9) }, uLamps: { value: look.indoors ? 1 : 0 },
    },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `
      varying vec3 vDir; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGround; uniform vec3 uSun; uniform vec3 uLight; uniform float uLamps;
      void main() {
        vec3 d = normalize( vDir );
        vec3 c = mix( uHorizon, uZenith, sqrt( max( d.y, 0.0 ) ) );
        // A dark line of land under the bright horizon gives metal its edge.
        c = mix( c, uGround * 0.55, smoothstep( 0.03, -0.03, d.y ) );
        c = mix( c, uGround, smoothstep( -0.05, -0.7, d.y ) );
        c += uLight * smoothstep( 0.965, 0.995, dot( d, uSun ) );
        float ring = smoothstep( 0.07, 0.02, abs( d.y - 0.62 ) ) * step( 0.35, abs( fract( atan( d.x, d.z ) * 1.9 ) - 0.5 ) );
        c += uLamps * ( uLight * 0.9 * ring + vec3( 0.03 ) );
        gl_FragColor = vec4( c, 1.0 );
      }`,
  });
  const ball = new Mesh(new SphereGeometry(10, 24, 16), material);
  scene.add(ball);
  const maker = new PMREMGenerator(renderer);
  const target = maker.fromScene(scene, 0.01, 0.1, 50, { size: 128 });
  maker.dispose();
  ball.geometry.dispose();
  material.dispose();
  return target;
}
