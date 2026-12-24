import {
  BoxGeometry, CanvasTexture, Color, ConeGeometry, DirectionalLight, Fog, Group, HemisphereLight, InstancedMesh,
  Matrix4, Mesh, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, Quaternion, Scene, Sprite, SpriteMaterial,
  SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import type { BikeView, Ground } from '../contracts/bike.ts';
import type { MapDef } from '../contracts/map.ts';
import { BikeModel } from '../render/bike.ts';
import { ChaseCamera } from '../render/chase.ts';
import { createRoost } from '../render/roost-layer.ts';
import { buildTerrain } from '../render/terrain.ts';
import { rotate } from '../sim/math.ts';
import { geometryOf, mixVec, placeBike } from './pose.ts';
import type { RideSession } from './session.ts';

const SKY = 0xc9d6de;
/** Width, height, depth and colour of the plain shape for each kind of prop. */
const SHAPES: Record<string, readonly [number, number, number, number]> = {
  cone: [0.36, 0.5, 0.36, 0xf2541b], post: [0.16, 1.4, 0.16, 0xffd23f], flag: [0.08, 2.4, 0.5, 0xd8322a],
  banner: [6, 1, 0.1, 0x1d5fc4], bale: [1.2, 0.6, 0.6, 0xd9b34a], tyres: [0.9, 0.9, 0.9, 0x22252a],
  fence: [4, 1, 0.08, 0xdedbd2], tree: [4, 8, 4, 0x2f5a35], bush: [1.4, 0.9, 1.4, 0x55793f], rock: [1.4, 0.9, 1.1, 0x8b8880],
  stand: [10, 4, 5, 0x9aa4ad], light: [0.4, 14, 0.4, 0xd5dade], tent: [4, 2.6, 4, 0xe9e4d8], arrow: [1.6, 1, 0.1, 0xffc21a],
};

function sign(text: string): Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#16191d';
  c.fillRect(0, 0, 256, 64);
  c.fillStyle = '#ffffff';
  c.font = 'bold 36px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, 128, 34);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const s = new Sprite(new SpriteMaterial({ map }));
  s.scale.set(2.8, 0.7, 1);
  return s;
}

/** What can be drawn: the ride, or a replay of one. */
export type Drawable = Pick<RideSession, 'previous' | 'current' | 'spec' | 'respawns'> & { sim: { view: BikeView } };

export class RideScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(62, 1, 0.1, 500);
  private sun = new DirectionalLight(0xfff0d8, 2.2);
  readonly chase = new ChaseCamera();
  bike: BikeModel | null = null;
  private bikeKey = '';
  private respawns = -1;
  readonly roost = createRoost();

  private ground: Ground;

  constructor(canvas: HTMLCanvasElement, private map: MapDef) {
    const { ground } = map;
    this.ground = ground;
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene.background = new Color(SKY);
    this.scene.fog = new Fog(SKY, 60, 260);
    this.scene.add(new HemisphereLight(0xe4f0ff, 0x7a6a58, 1.4));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 40 });
    this.scene.add(this.sun, this.sun.target);
    this.scene.add(buildTerrain(ground, map.region), this.roost.group);
    this.addProps();
  }

  /** Plain shapes standing in for each kind of thing beside the track. */
  private addProps(): void {
    const { props, ground, route } = this.map;
    const flat = (color: number) => new MeshStandardMaterial({ color, roughness: 1 });
    for (const [kind, [w, h, d, color]] of Object.entries(SHAPES)) {
      const all = props.filter((p) => p.kind === kind);
      if (all.length === 0) continue;
      const geometry = kind === 'cone' || kind === 'tree' ? new ConeGeometry(w / 2, h, 8) : new BoxGeometry(w, h, d);
      const m = new InstancedMesh(geometry, flat(color), all.length);
      const turn = new Quaternion();
      const up = new Vector3(0, 1, 0);
      all.forEach((p, i) => {
        const size = p.scale ?? 1;
        m.setMatrixAt(i, new Matrix4().compose(
          new Vector3(p.x, ground.height(p.x, p.z) + (h * size) / 2, p.z), turn.setFromAxisAngle(up, p.heading),
          new Vector3(size, size, size)));
      });
      this.scene.add(m);
    }
    for (const p of props) {
      const y = ground.height(p.x, p.z);
      if (p.kind === 'gate') {
        const half = route.halfWidth(route.locate(p.x, p.z).s);
        const gate = new Group();
        const part = (w: number, h: number, d: number, x: number, up: number, color = 0x16191d) => {
          const m = new Mesh(new BoxGeometry(w, h, d), flat(color));
          m.position.set(x, up, 0);
          gate.add(m);
        };
        part(half * 2, 0.35, 0.2, 0, 4.6);
        part(0.25, 5, 0.25, half, 2.1);
        part(0.25, 5, 0.25, -half, 2.1);
        gate.position.set(p.x, y, p.z);
        gate.rotation.y = p.heading;
        this.scene.add(gate);
      }
      if (p.text) {
        const s = sign(p.text);
        s.position.set(p.x, y + (p.kind === 'gate' ? 5.2 : 2.2), p.z);
        this.scene.add(s);
      }
    }
  }

  /** Frees the graphics memory. The canvas cannot be used again. */
  dispose(): void {
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  /** A different bike has its wheels in different places, so the model is rebuilt. */
  private fit(session: Drawable): BikeModel {
    const g = geometryOf(session.spec);
    const key = JSON.stringify(g);
    if (this.bike && key === this.bikeKey) return this.bike;
    if (this.bike) this.scene.remove(this.bike.root);
    this.bike = new BikeModel(g);
    this.bikeKey = key;
    this.scene.add(this.bike.root);
    return this.bike;
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.renderer.setPixelRatio(Math.min(2, pixelRatio));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  render(session: Drawable, blend: number, dt: number): void {
    const bike = this.fit(session);
    const snap = session.respawns !== this.respawns;
    this.respawns = session.respawns;
    const { previous: a, current: b } = session;
    placeBike(bike, a, b, blend, snap ? 1 : dt);
    bike.setRiderColour(session.sim.view.crashed ? 0xd62f22 : 0x1f6f8b);

    const position = mixVec(a.position, b.position, blend);
    const { velocity, orientation, crashed } = session.sim.view;
    const up = rotate(orientation, { x: 0, y: 1, z: 0 });
    this.chase.update({
      position, velocity, forward: rotate(orientation, { x: 0, y: 0, z: 1 }),
      settled: !crashed && b.rearGrounded && up.y > 0.5,
    }, this.ground, dt, snap);
    const { eye, target } = this.chase;
    this.camera.position.set(eye.x, eye.y, eye.z);
    this.camera.lookAt(target.x, target.y, target.z);
    if (snap) this.roost.clear();
    this.roost.update(session, this.ground, dt);
    this.sun.position.set(position.x - 5, position.y + 14, position.z - 4);
    this.sun.target.position.set(position.x, position.y, position.z);
    this.renderer.render(this.scene, this.camera);
  }

  get info(): { calls: number; triangles: number } {
    const { calls, triangles } = this.renderer.info.render;
    return { calls, triangles };
  }
}
