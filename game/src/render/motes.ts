/** Small things in the air round the camera: seeds in a forest, sand on a desert wind, dust under floodlights. They pass by as one rides, and so show the speed. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, NormalBlending, Points, ShaderMaterial, Vector2, type PerspectiveCamera, type WebGLRenderer } from 'three';
import type { Theme } from '../contracts/map.ts';
import { seeded } from './rand.ts';
import type { Shared } from './shade.ts';

interface Kind {
  count: number;
  colour: number;
  alpha: number;
  size: number;
  /** m/s. */
  wind: readonly [number, number];
  /** Metres above the camera and below it. */
  up: number;
  down: number;
  glow: boolean;
}
const KINDS: Record<Theme, Kind> = {
  forest: { count: 420, colour: 0xf4edcf, alpha: 0.55, size: 0.014, wind: [0.5, 0.3], up: 7, down: 3, glow: false },
  training: { count: 260, colour: 0xf4edcf, alpha: 0.4, size: 0.012, wind: [0.6, 0.2], up: 6, down: 3, glow: false },
  coast: { count: 220, colour: 0xf4edcf, alpha: 0.4, size: 0.012, wind: [1, 0.4], up: 6, down: 3, glow: false },
  desert: { count: 700, colour: 0xe9c79a, alpha: 0.5, size: 0.016, wind: [5.5, 2.2], up: 2.5, down: 3.5, glow: false },
  stadium: { count: 520, colour: 0xaeb8cc, alpha: 0.5, size: 0.013, wind: [0.25, 0.1], up: 9, down: 3, glow: true },
  farm: { count: 340, colour: 0xf6ecc4, alpha: 0.5, size: 0.013, wind: [0.7, 0.3], up: 6, down: 3, glow: false },
  // Ice glittering in the cold air.
  alpine: { count: 380, colour: 0xffffff, alpha: 0.6, size: 0.011, wind: [1.4, 0.5], up: 6, down: 3, glow: false },
  city: { count: 160, colour: 0xe8e4d8, alpha: 0.35, size: 0.012, wind: [0.8, 0.3], up: 6, down: 3, glow: false },
  island: { count: 220, colour: 0xfff8e2, alpha: 0.38, size: 0.012, wind: [1.1, 0.4], up: 6, down: 3, glow: false },
  // Glowing embers drifting on hot air.
  volcano: { count: 520, colour: 0xff7830, alpha: 0.65, size: 0.016, wind: [1.8, 0.8], up: 8, down: 3, glow: true },
  jungle: { count: 440, colour: 0xd8f0a8, alpha: 0.5, size: 0.014, wind: [0.35, 0.2], up: 7, down: 3, glow: false },
  mine: { count: 600, colour: 0xdca87c, alpha: 0.48, size: 0.016, wind: [3.2, 1.3], up: 4, down: 3.5, glow: false },
  funpark: { count: 320, colour: 0xffe4a0, alpha: 0.48, size: 0.013, wind: [0.4, 0.2], up: 8, down: 3, glow: true },
  missouri: { count: 380, colour: 0xf8f0c8, alpha: 0.5, size: 0.013, wind: [0.5, 0.3], up: 6, down: 3, glow: false },
  ridge: { count: 600, colour: 0xe3a878, alpha: 0.48, size: 0.016, wind: [4.2, 1.6], up: 3.5, down: 3.5, glow: false },
};
const BOX = 26;

export interface Motes { mesh: Points<BufferGeometry, ShaderMaterial>; dispose(): void }

export function createMotes(theme: Theme, shared: Shared): Motes {
  const k = KINDS[theme];
  const next = seeded(77);
  const g = new BufferGeometry().setAttribute('position', new BufferAttribute(Float32Array.from({ length: k.count * 3 }, next), 3));
  const size = new Vector2();
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: k.glow ? AdditiveBlending : NormalBlending,
    uniforms: { uTime: shared.uTime, uScale: { value: 700 }, uColour: { value: new Color().setHex(k.colour, 'srgb-linear') } },
    vertexShader: `
      uniform float uTime; uniform float uScale; varying float vA;
      void main() {
        // A box of them wraps round with the camera, each going its own way on the wind.
        vec3 box = vec3( ${BOX.toFixed(1)}, ${(k.up + k.down).toFixed(1)}, ${BOX.toFixed(1)} );
        float own = fract( position.x * 91.7 + position.z * 37.3 );
        vec3 drift = vec3( ${k.wind[0].toFixed(2)}, 0.0, ${k.wind[1].toFixed(2)} ) * uTime * ( 0.6 + 0.8 * own );
        drift += 0.35 * sin( uTime * vec3( 0.7, 0.9, 0.6 ) + position.zxy * 40.0 );
        vec3 low = cameraPosition - vec3( box.x * 0.5, ${k.down.toFixed(1)}, box.z * 0.5 );
        vec3 at = low + mod( position * box + drift - low, box );
        vec4 p = viewMatrix * vec4( at, 1.0 );
        float away = - p.z, wide = ${k.size.toFixed(4)} * ( 0.6 + 0.8 * own ) * uScale / max( 0.2, away );
        gl_PointSize = clamp( wide, 1.0, 9.0 );
        // Too near, too far, or thinner than a pixel: gone before it can flicker.
        vA = ${k.alpha.toFixed(2)} * smoothstep( 0.8, 2.2, away ) * ( 1.0 - smoothstep( 8.0, ${(BOX / 2).toFixed(1)}, away ) ) * min( 1.0, wide );
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `varying float vA; uniform vec3 uColour;
      void main() { vec2 q = gl_PointCoord - 0.5; float a = vA * smoothstep( 0.25, 0.05, dot( q, q ) ); gl_FragColor = vec4( uColour${k.glow ? ' * a' : ''}, a ); }`,
  });
  const mesh = new Points(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 21;
  mesh.onBeforeRender = (renderer: WebGLRenderer, _s, camera) => {
    renderer.getDrawingBufferSize(size);
    material.uniforms.uScale!.value = size.y * 0.5 * (camera as PerspectiveCamera).projectionMatrix.elements[5]!;
  };
  return {
    mesh,
    dispose() {
      g.dispose();
      material.dispose();
    },
  };
}
