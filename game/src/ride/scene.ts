import {
  BoxGeometry, CanvasTexture, Color, ConeGeometry, DirectionalLight, Fog, HemisphereLight, InstancedMesh,
  Matrix4, Mesh, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, Scene, Sprite, SpriteMaterial,
  SRGBColorSpace, WebGLRenderer,
} from 'three';
import type { BikeView, Ground } from '../contracts/bike.ts';
import { BikeModel } from '../render/bike.ts';
import { ChaseCamera } from '../render/chase.ts';
import { createRoost } from '../render/roost-layer.ts';
import { buildTerrain } from '../render/terrain.ts';
import { TEST_TRACK } from '../sim/ground.ts';
import { rotate } from '../sim/math.ts';
import { geometryOf, mixVec, placeBike } from './pose.ts';
import type { RideSession } from './session.ts';
import { BACK_X, LENGTH, pointAt } from './track.ts';

const SKY = 0xc9d6de;
const REGION = { x0: -40, x1: 88, z0: -48, z1: 400 };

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

  constructor(canvas: HTMLCanvasElement, private ground: Ground) {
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
    this.scene.add(buildTerrain(ground, REGION), this.roost.group);
    this.addMarkers();
  }

  private addMarkers(): void {
    const T = TEST_TRACK;
    const flat = (color: number) => new MeshStandardMaterial({ color, roughness: 1 });
    const instances = (geometry: BoxGeometry | ConeGeometry, color: number, at: [number, number][], lift: number) => {
      const m = new InstancedMesh(geometry, flat(color), at.length);
      at.forEach(([x, z], i) => m.setMatrixAt(i, new Matrix4().setPosition(x, this.ground.height(x, z) + lift, z)));
      this.scene.add(m);
    };

    // Cones down both edges, following the berm round.
    const cones: [number, number][] = [];
    for (let s = -20; s <= LENGTH; s += 10) {
      const p = pointAt(Math.max(0, s));
      const z = s < 0 ? s : p.z;
      for (const side of [-1, 1])
        cones.push([p.x + side * T.halfWidth * Math.cos(p.heading), z - side * T.halfWidth * Math.sin(p.heading)]);
    }
    instances(new ConeGeometry(0.18, 0.5, 8), 0xf2541b, cones, 0.25);

    // A pair of posts where each feature starts and at each lip.
    const posts: [number, number][] = [];
    const at = (z: number) => posts.push([-T.halfWidth + 0.6, z], [T.halfWidth - 0.6, z]);
    at(T.whoops.start);
    at(T.whoops.start + T.whoops.spacing * T.whoops.count);
    for (const m of [T.tabletop, T.doubleTakeoff, T.doubleLanding]) {
      at(m.start);
      at(m.start + m.up);
      at(m.start + m.up + m.top);
    }
    instances(new BoxGeometry(0.16, 1.4, 0.16), 0xffd23f, posts, 0.7);

    // Start and finish lines with a gate over each.
    for (const [x, name] of [[0, 'START'], [BACK_X, 'FINISH']] as const) {
      const line = new Mesh(new BoxGeometry(T.halfWidth * 2, 0.02, 0.5), flat(0xffffff));
      line.position.set(x, 0.01, 0);
      const bar = new Mesh(new BoxGeometry(T.halfWidth * 2, 0.35, 0.2), flat(0x16191d));
      bar.position.set(x, 4.6, 0);
      const label = sign(name);
      label.position.set(x, 5.2, 0);
      this.scene.add(line, bar, label);
      for (const side of [-1, 1]) {
        const leg = new Mesh(new BoxGeometry(0.25, 4.6, 0.25), flat(0x16191d));
        leg.position.set(x + side * T.halfWidth, 2.3, 0);
        this.scene.add(leg);
      }
    }
    for (const [name, z] of [
      ['WHOOPS', T.whoops.start], ['TABLETOP', T.tabletop.start], ['DOUBLE', T.doubleTakeoff.start],
      ['BERM', T.berm.startZ - 20],
    ] as const) {
      const s = sign(name);
      s.position.set(T.halfWidth + 1.5, 2.2, z);
      this.scene.add(s);
    }
    // On the way back the rider's left is towards -x.
    T.surfaces.order.forEach((name, i) => {
      const s = sign(name.toUpperCase());
      s.position.set(BACK_X - T.halfWidth - 1.5, 2.2, T.surfaces.startZ - i * T.surfaces.length);
      this.scene.add(s);
    });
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
