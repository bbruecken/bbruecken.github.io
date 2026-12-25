/** Dust drawn out into lines as it flies past the edges of the view: only at high speed, and never in the middle, where one looks. */
import { BufferAttribute, Color, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3 } from 'three';
import { seeded } from './rand.ts';
import type { Shared } from './shade.ts';

const COUNT = 110, WIDE = 15, HIGH = 6;

export interface Streaks {
  mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  colour: Color;
  /** Before each frame: the camera's velocity, and how strong they are, 0 to 1. */
  update(velocity: { x: number; y: number; z: number }, much: number): void;
  dispose(): void;
}

export function createStreaks(shared: Shared): Streaks {
  const next = seeded(311), g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0]), 3));
  g.setAttribute('spot', new InstancedBufferAttribute(Float32Array.from({ length: COUNT * 3 }, next), 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  g.instanceCount = COUNT;
  const uWay = { value: new Vector3() }, uMuch = { value: 0 }, uColour = { value: new Color(0.8, 0.75, 0.65) };
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, side: 2, toneMapped: false,
    uniforms: { uTime: shared.uTime, uWay, uMuch, uColour },
    vertexShader: `
      attribute vec3 spot; uniform vec3 uWay; uniform float uMuch; varying vec2 vAt; varying float vA;
      void main() {
        vec3 box = vec3( ${WIDE.toFixed(1)}, ${HIGH.toFixed(1)}, ${WIDE.toFixed(1)} );
        vec3 low = cameraPosition - box * vec3( 0.5, 0.42, 0.5 );
        vec3 at = low + mod( spot * box - low, box );
        // As long as the way flown in a blink.
        vec4 a = viewMatrix * vec4( at, 1.0 ), b = viewMatrix * vec4( at + uWay * 0.03, 1.0 );
        vec4 here = projectionMatrix * a;
        float off = length( here.xy / max( here.w, 0.1 ) * vec2( 0.8, 1.0 ) );
        vA = a.z < -0.7 && b.z < -0.7 ? uMuch * smoothstep( 0.5, 0.95, off ) * smoothstep( 0.7, 1.6, -a.z ) * ( 1.0 - smoothstep( 4.5, 7.0, -a.z ) ) : 0.0;
        vec2 way = normalize( b.xy - a.xy + 1e-5 );
        vec4 p = mix( a, b, position.x );
        p.xy += vec2( - way.y, way.x ) * position.y * 0.009;
        vAt = position.xy;
        gl_Position = vA > 0.004 ? projectionMatrix * p : vec4( 0.0, 0.0, 2.0, 1.0 );
      }`,
    fragmentShader: `varying vec2 vAt; varying float vA; uniform vec3 uColour;
      void main() { gl_FragColor = vec4( uColour, vA * ( 1.0 - vAt.y * vAt.y ) * 4.0 * vAt.x * ( 1.0 - vAt.x ) ); }`,
  });
  const mesh = new Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 22;
  return {
    mesh, colour: uColour.value,
    update(velocity, much) {
      mesh.visible = much > 0.01;
      uMuch.value = much;
      uWay.value.set(velocity.x, velocity.y, velocity.z);
    },
    dispose() {
      g.dispose();
      material.dispose();
    },
  };
}
