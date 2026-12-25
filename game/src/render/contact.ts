/** The dark where a bike meets the ground: tight under each tyre, soft under the rest. Without it a bike in the shade floats. */
import { Mesh, PlaneGeometry, Quaternion, ShaderMaterial, Vector3 } from 'three';
import type { Ground } from '../contracts/bike.ts';
import { under } from './under.ts';

const up = new Vector3(0, 1, 0), lie = new Vector3(), ahead = new Vector3(), about = new Quaternion();
const WIDE = 1.5, LONG = 3;

export interface Contact {
  mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  /** `root` stands on the ground under the bike; the wheels are `front` and `rear` metres ahead of it. */
  place(root: { position: Vector3; quaternion: Quaternion }, front: number, rear: number, ground: Ground): void;
  dispose(): void;
}

export function createContact(): Contact {
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    uniforms: { uWheels: { value: new Vector3() }, uDark: { value: new Vector3() } },
    vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `varying vec2 vAt; uniform vec3 uWheels; uniform vec3 uDark;
      float soft( vec2 d ) { float r = 1.0 - min( 1.0, dot( d, d ) ); return r * r; }
      void main() {
        float a = uDark.z * soft( vAt / vec2( 0.55, 1.3 ) );
        a = max( a, uDark.x * soft( ( vAt - vec2( 0.0, uWheels.x ) ) / vec2( 0.17, 0.34 ) ) );
        a = max( a, uDark.y * soft( ( vAt - vec2( 0.0, uWheels.y ) ) / vec2( 0.19, 0.36 ) ) );
        gl_FragColor = vec4( 0.02, 0.017, 0.014, a );
      }`,
  });
  const mesh = new Mesh(new PlaneGeometry(WIDE, LONG).rotateX(-Math.PI / 2), material);
  mesh.renderOrder = 1;
  return {
    mesh,
    place({ position: p, quaternion: q }, front, rear, ground) {
      ahead.set(0, 0, 1).applyQuaternion(q);
      const flat = Math.hypot(ahead.x, ahead.z) || 1, dx = ahead.x / flat, dz = ahead.z / flat;
      const on = under(ground, p.y), floor = on.height(p.x, p.z), n = on.normal(p.x, p.z);
      mesh.position.set(p.x, floor + 0.015, p.z);
      mesh.quaternion.setFromUnitVectors(up, lie.set(n.x, n.y, n.z)).multiply(about.setFromAxisAngle(up, Math.atan2(dx, dz)));
      // Each fades as its wheel leaves the ground.
      const gap = (z: number) => Math.max(0, p.y + ahead.y * z - on.height(p.x + ahead.x * z, p.z + ahead.z * z));
      material.uniforms.uWheels!.value.set(front, rear, 0);
      const lying = Math.max(0, lie.copy(up).applyQuaternion(q).y);
      material.uniforms.uDark!.value.set(0.72 * lying / (1 + gap(front) * 9), 0.76 * lying / (1 + gap(rear) * 9), 0.42 / (1 + Math.max(0, p.y - floor) * 1.6));
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
