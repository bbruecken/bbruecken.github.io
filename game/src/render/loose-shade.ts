/**
 * The soft dark under things that lie about loose: pieces, toppled signs, parts off a bike. Without it they float.
 * All of them in one draw, and none at all until something is loose.
 */
import {
  CustomBlending, InstancedMesh, Matrix4, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Quaternion, ShaderMaterial, SrcAlphaFactor, Vector3,
} from 'three';
import type { Ground } from '../contracts/bike.ts';

export const SHADES = 160;
/** How far it reaches out from under a thing, m. */
const EDGE = 0.13;
/** Gone this high above the ground, m. */
const HIGH = 0.5;
const UP = new Vector3(0, 1, 0), NONE = new Matrix4().makeScale(0, 0, 0);
const axis = new Vector3(), n = new Vector3(), at = new Vector3(), size = new Vector3(), lie = new Quaternion(), turn = new Quaternion(), m = new Matrix4();

export class LooseShade {
  readonly mesh: InstancedMesh<PlaneGeometry, ShaderMaterial>;
  private places = new Map<object, number>();
  private free = Array.from({ length: SHADES }, (_, i) => SHADES - 1 - i);

  constructor() {
    this.mesh = new InstancedMesh(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new ShaderMaterial({
      // Blended, but in among the solid things: before the pieces, so that it never lies on top of a thin one.
      blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      // The plane is flat, so what its height is scaled by is free to say how dark it is.
      vertexShader: `varying vec2 vAt; varying vec3 vSize;
        void main() {
          vec4 p = modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
          vSize = vec3( length( instanceMatrix[0].xyz ), length( instanceMatrix[2].xyz ), length( instanceMatrix[1].xyz ) * ( 1.0 - smoothstep( 25.0, 45.0, - p.z ) ) );
          vAt = position.xz * vSize.xy;
          gl_Position = vSize.z > 0.01 ? projectionMatrix * p : vec4( 0.0 );
        }`,
      fragmentShader: `varying vec2 vAt; varying vec3 vSize;
        void main() {
          vec2 d = clamp( ( vSize.xy - abs( vAt ) ) / min( vSize.xy, vec2( ${(2 * EDGE).toFixed(2)} ) ), 0.0, 1.0 );
          d *= d * ( 3.0 - 2.0 * d );
          gl_FragColor = vec4( 0.03, 0.025, 0.02, vSize.z * d.x * d.y );
        }`,
    }), SHADES);
    this.mesh.renderOrder = 1;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  /** Under a box with half the sides `half`, its middle at `middle`, turned as `turned`. `thing` keeps its place until it is taken away. */
  put(thing: object, middle: Vector3, turned: Quaternion, half: Vector3, ground: Ground): void {
    const floor = ground.height(middle.x, middle.z);
    // Half its height as it is turned, and the way it is longest along the ground.
    let tall = 0, most = -1, dx = 1, dz = 0;
    for (let i = 0; i < 3; i++) {
      axis.set(+(i === 0), +(i === 1), +(i === 2)).applyQuaternion(turned);
      const h = half.getComponent(i), flat = Math.hypot(axis.x, axis.z);
      tall += Math.abs(axis.y) * h;
      if (flat * h > most && flat > 1e-3) {
        most = flat * h;
        dx = axis.x / flat;
        dz = axis.z / flat;
      }
    }
    // A board keeps out less light than a barrel, and boards lie across each other.
    const dark = 0.62 * Math.min(1, 0.35 + 5 * tall) * Math.max(0, 1 - Math.max(0, middle.y - tall - floor) / HIGH);
    if (dark < 0.02) return this.remove(thing);
    let long = 0, wide = 0;
    for (let i = 0; i < 3; i++) {
      axis.set(+(i === 0), +(i === 1), +(i === 2)).applyQuaternion(turned);
      long += Math.abs(axis.x * dx + axis.z * dz) * half.getComponent(i);
      wide += Math.abs(axis.x * dz - axis.z * dx) * half.getComponent(i);
    }
    let i = this.places.get(thing);
    if (i === undefined) {
      i = this.free.pop();
      if (i === undefined) return;
      this.places.set(thing, i);
    }
    const up = ground.normal(middle.x, middle.z);
    lie.setFromUnitVectors(UP, n.set(up.x, up.y, up.z)).multiply(turn.setFromAxisAngle(UP, Math.atan2(dx, dz)));
    this.mesh.setMatrixAt(i, m.compose(at.set(middle.x, floor + 0.02, middle.z), lie, size.set(wide + EDGE, dark, long + EDGE)));
    this.mesh.count = Math.max(this.mesh.count, i + 1);
    this.mesh.visible = true;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  remove(thing: object): void {
    const i = this.places.get(thing);
    if (i === undefined) return;
    this.places.delete(thing);
    this.free.push(i);
    this.mesh.setMatrixAt(i, NONE);
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.places.size) return;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  /** How many there are. */
  get lying(): number { return this.places.size; }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
