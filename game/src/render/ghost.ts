/**
 * The ghost of the best lap: one pale, see-through bike and rider. It leaves no shadow, dust or
 * tracks and has no name, so nobody takes it for an opponent.
 */
import { Color, Group, ShaderMaterial, SkinnedMesh, type Vector3 } from 'three';
import type { BikeSpec, Ground } from '../contracts/bike.ts';
import type { RiderState } from '../contracts/map.ts';
import { geometryOf } from '../ride/pose.ts';
import { BikeModel } from './bike.ts';
import { Damage } from './damage.ts';
import { poseRider, Tumble, type Frame } from './riders.ts';

export interface GhostRider {
  spec: BikeSpec;
  /** The bike as it was when the lap was ridden, which places the model. */
  body: Frame & { sag: { front: number; rear: number } };
  state: RiderState;
  respawns: number;
  /** 0 to 1. */
  strength: number;
}

const TINT = 0x3fc4ff;
/** How much of it covers what is behind. */
const COVER = 0.72;
/** Gone when this close to the camera or the player, m, and all there from the second on. */
const NEAR = [2, 4.5] as const;
/** After the sky and the haze, before dust. */
const ORDER = 16;

/** How much is seen of a ghost `away` metres off. */
export function ghostFade(away: number): number {
  const t = Math.min(1, Math.max(0, (away - NEAR[0]) / (NEAR[1] - NEAR[0])));
  return t * t * (3 - 2 * t);
}

const look = () => ({
  uniforms: { uTint: { value: new Color(TINT) }, uCover: { value: 0 } },
  vertexShader: `
    #include <common>
    #include <skinning_pars_vertex>
    varying vec3 vNormal; varying vec3 vSeen;
    void main() {
      #include <beginnormal_vertex>
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <defaultnormal_vertex>
      #include <begin_vertex>
      #include <skinning_vertex>
      #include <project_vertex>
      vNormal = transformedNormal; vSeen = - mvPosition.xyz;
    }`,
  // Brighter at its edges, like glass; no lights to look up.
  fragmentShader: `
    uniform vec3 uTint; uniform float uCover;
    varying vec3 vNormal; varying vec3 vSeen;
    void main() {
      vec3 n = normalize( vNormal );
      float edge = 1.0 - abs( dot( n, normalize( vSeen ) ) );
      gl_FragColor = vec4( uTint * ( 0.7 + 0.45 * n.y ) + ( uTint + 0.4 ) * edge * edge, uCover * ( 0.75 + 0.5 * edge ) );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

/** Draws nothing at all while there is no ghost, two plain draws while there is one. */
export class GhostView {
  readonly group = new Group();
  private model: BikeModel | null = null;
  private front: SkinnedMesh | null = null;
  private key = '';
  private fitted: BikeSpec | null = null;
  private tumble = new Tumble();
  private respawns = -1;
  // First only its depth, so that of all its parts just the nearest shows; then its colour.
  private depth = new ShaderMaterial({ ...look(), transparent: true, colorWrite: false });
  private paint = new ShaderMaterial({ ...look(), transparent: true, depthWrite: false });
  /** Shape and shader have been made ready. */
  private warm = false;

  private fit(spec: BikeSpec): BikeModel {
    if (this.model && spec === this.fitted) return this.model;
    this.fitted = spec;
    const key = JSON.stringify(geometryOf(spec));
    if (this.model && key === this.key) return this.model;
    this.clear();
    this.key = key;
    const model = (this.model = new BikeModel(geometryOf(spec)));
    // Never hurt, however it fell.
    model.damage = new Damage();
    // Has the plainer shape made now rather than when it is first that far away.
    model.setDetail(false);
    const { mesh } = model;
    (mesh.material as ShaderMaterial).dispose();
    mesh.material = this.depth;
    mesh.castShadow = mesh.receiveShadow = false;
    mesh.renderOrder = ORDER;
    const front = (this.front = new SkinnedMesh(mesh.geometry, this.paint));
    front.bind(mesh.skeleton, mesh.bindMatrix);
    front.frustumCulled = false;
    front.renderOrder = ORDER + 0.1;
    mesh.parent!.add(front);
    this.group.add(model.root);
    this.respawns = -1;
    return model;
  }

  /** Draws it once unseen before the ride: making it ready must not cost a frame at the finish line. */
  prepare(spec: BikeSpec): void {
    if (this.warm) return;
    this.fit(spec);
    this.group.visible = this.warm = true;
  }

  /** `player` is where the player's bike is, `ahead` where the camera looks. */
  update(ghost: GhostRider | null, player: { x: number; y: number; z: number }, eye: Vector3, ahead: Vector3, ground: Ground, dt: number): void {
    this.group.visible = false;
    if (!ghost) {
      // It will not come back where it left.
      this.respawns = -1;
      return;
    }
    const model = this.fit(ghost.spec), { state: s, body } = ghost, { position: p } = s;
    const jumped = ghost.respawns !== this.respawns;
    this.respawns = ghost.respawns;
    poseRider(model, s, body, body.sag, jumped ? 1 : dt);
    this.tumble.step(s, ghost.spec, ground, dt, jumped);
    const { view: fallen } = this.tumble;
    if (fallen) model.fall(fallen, fallen, 1);

    const x = p.x - eye.x, y = p.y - eye.y, z = p.z - eye.z;
    const away = Math.min(Math.hypot(x, y, z), Math.hypot(p.x - player.x, p.y - player.y, p.z - player.z));
    const cover = COVER * ghost.strength * ghostFade(away);
    this.paint.uniforms.uCover!.value = cover;
    this.group.visible = cover > 0.01 && x * ahead.x + y * ahead.y + z * ahead.z > -2;
    model.setDetail(away < 25);
    this.front!.geometry = model.mesh.geometry;
  }

  private clear(): void {
    this.front?.removeFromParent();
    // The shaders are this view's own and outlive the model.
    this.model?.dispose();
    this.model = this.front = null;
  }

  dispose(): void {
    this.clear();
    this.depth.dispose();
    this.paint.dispose();
  }
}
