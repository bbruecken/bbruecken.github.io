/** Beams of sun falling between the trees: soft strips turned to the camera, one draw call. */
import {
  AdditiveBlending, BufferAttribute, Color, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial,
} from 'three';
import type { Prop, Route } from '../contracts/map.ts';
import { hash2 } from './rand.ts';
import type { Shared } from './shade.ts';
import type { Look } from './theme.ts';

export interface Shafts { mesh: Mesh; dispose(): void }

/** Null where nothing would cast them. */
export function createShafts(look: Look, shared: Shared, route: Route, trees: readonly Prop[], height: (x: number, z: number) => number): Shafts | null {
  if (!look.shafts) return null;
  const spots: number[] = [];
  // Both sides of the track, a little way into the trees, wherever one stands near enough to have thrown it.
  for (let s = 0; s < route.length; s += 6) {
    const on = route.at(s);
    for (const side of [-1, 1]) {
      const h = hash2(Math.round(s), side, 31), away = side * (route.halfWidth(s) + 4 + 20 * hash2(Math.round(s), side, 32));
      const x = on.x + Math.cos(on.heading) * away, z = on.z - Math.sin(on.heading) * away;
      if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 11)) spots.push(x, height(x, z), z, h);
    }
  }
  if (spots.length === 0) return null;
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3));
  g.setAttribute('spot', new InstancedBufferAttribute(new Float32Array(spots), 4));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  g.instanceCount = spots.length / 4;
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: 2,
    uniforms: { uSun: shared.uSun, uTime: shared.uTime, uDetail: shared.uDetail, uColour: { value: new Color(look.sun).lerp(new Color(0xffffff), 0.45).multiplyScalar(look.shafts) } },
    vertexShader: `
      attribute vec4 spot; uniform vec3 uSun; varying vec2 vAt; varying float vStrength; varying float vSeed;
      void main() {
        vec3 middle = spot.xyz + uSun * 7.0;
        vec3 toEye = cameraPosition - middle;
        vec3 side = normalize( cross( uSun, toEye ) );
        float wide = 1.3 + 2.0 * fract( spot.w * 7.3 );
        vec3 at = spot.xyz + uSun * ( position.y * 20.0 - 0.5 ) + side * position.x * wide;
        float away = length( toEye );
        // Brightest looking towards the sun; gone close by, where it would fill the screen.
        float towards = max( 0.0, dot( normalize( -toEye.xz ), normalize( uSun.xz ) ) );
        vStrength = smoothstep( 7.0, 18.0, away ) * ( 1.0 - smoothstep( 55.0, 95.0, away ) ) * ( 0.16 + 0.84 * towards * towards ) * ( 0.5 + 0.5 * fract( spot.w * 13.7 ) );
        vAt = position.xy; vSeed = spot.w;
        gl_Position = vStrength < 0.025 ? vec4( 0.0, 0.0, 2.0, 1.0 ) : projectionMatrix * viewMatrix * vec4( at, 1.0 );
      }`,
    fragmentShader: `
      varying vec2 vAt; varying float vStrength; varying float vSeed; uniform vec3 uColour; uniform float uTime; uniform sampler2D uDetail;
      void main() {
        float across = 1.0 - vAt.x * vAt.x;
        float streaks = texture2D( uDetail, vec2( vAt.x * 0.16 + vSeed * 5.0, uTime * 0.004 + vAt.y * 0.02 ) ).b;
        float a = across * across * smoothstep( 0.0, 0.4, vAt.y ) * ( 1.0 - smoothstep( 0.3, 1.0, vAt.y ) ) * smoothstep( 0.1, 0.8, streaks );
        gl_FragColor = vec4( uColour * a * vStrength, 1.0 );
      }`,
  });
  const mesh = new Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 15;
  return {
    mesh,
    dispose() {
      g.dispose();
      material.dispose();
    },
  };
}
