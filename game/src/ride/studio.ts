/** Shows one bike by itself on a turntable, drawn by the ride's own renderer in place of the map. */
import {
  CanvasTexture, CircleGeometry, Color, DirectionalLight, FogExp2, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera,
  Scene, ShadowMaterial, SRGBColorSpace, Vector3, type WebGLRenderer, type WebGLRenderTarget,
} from 'three';
import type { BikeSpec, Ground } from '../contracts/bike.ts';
import { BikeModel, type BikeParts } from '../render/bike.ts';
import { createContact } from '../render/contact.ts';
import type { Livery } from '../render/decals.ts';
import { environmentFor } from '../render/environment.ts';
import { ModelKit } from '../render/model-kit.ts';
import { createRoost } from '../render/roost-layer.ts';
import type { Shared } from '../render/shade.ts';
import { LOOKS, sunDirection } from '../render/theme.ts';
import { geometryOf } from './pose.ts';

/** From where the bike is seen. */
export interface StageView {
  /** Round the bike from straight ahead of it towards its left, and up, rad. */
  turn: number;
  tilt: number;
  /** m. */
  away: number;
  /** The point looked at, on the bike. */
  at: readonly [x: number, y: number, z: number];
  rider: boolean;
}

const STAND = { x: 0, y: 0, z: 0 };
const BACK = '#aeb9c2', FLOOR = '#dfe4e7', FOV = 34;
const FLAT: Ground = { height: () => 0, normal: () => ({ x: 0, y: 1, z: 0 }), surface: () => 'concrete' };
const STILL: BikeParts = { frontTravel: 0, rearTravel: 0, frontSpin: 0.4, rearSpin: 0.2, steer: 0.16, rider: 'seated', leanSide: 0, leanForward: 0, leanUp: 0 };

function floorMaterial(): MeshBasicMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!, light = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  light.addColorStop(0, FLOOR);
  light.addColorStop(0.3, FLOOR);
  light.addColorStop(1, BACK);
  c.fillStyle = light;
  c.fillRect(0, 0, 256, 256);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return new MeshBasicMaterial({ map, toneMapped: false, fog: false });
}

/** Holds the bike up under its engine. */
function stand(): Mesh {
  const k = new ModelKit();
  k.color(0x2b2e33).loft([{ at: [0, 0, 0.06], w: 0.2, d: 0.2, square: 9 }, { at: [0, 0.27, 0.06], w: 0.125, d: 0.14, square: 9 }], 24);
  k.color(0x6d747c).loft([{ at: [0, 0.27, 0.06], w: 0.13, d: 0.16, square: 9 }, { at: [0, 0.311, 0.06], w: 0.13, d: 0.16, square: 9 }], 24);
  const mesh = new Mesh(k.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 }));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export class Studio {
  private scene = new Scene();
  private camera = new PerspectiveCamera(FOV, 1, 0.1, 60);
  /** Bike and stand turn; light and camera stay, so that the side that is seen is always the lit one. */
  private table = new Group();
  private contact = createContact();
  private stand = stand();
  private floor = new Mesh(new CircleGeometry(7, 48).rotateX(-Math.PI / 2), floorMaterial());
  private shadows = new Mesh(new CircleGeometry(3, 24).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.34, fog: false }));
  private sun: DirectionalLight;
  private environment: WebGLRenderTarget;
  private bike: BikeModel | null = null;
  private key = '';
  private at = new Vector3();
  /** For fire from the exhaust: the bike is revved now and then. */
  private fire;
  private spec: BikeSpec | null = null;
  private last = 0;

  constructor(private renderer: WebGLRenderer, private shared: Shared) {
    this.fire = createRoost(undefined, shared);
    this.table.add(this.fire.group);
    const look = LOOKS.training, { scene } = this;
    scene.background = new Color(BACK);
    // The same kinds of light and air as on the maps, so that the bike's shader there serves here too.
    scene.fog = new FogExp2(0xffffff, 0);
    this.sun = new DirectionalLight(0xfff4e2, 3.3);
    this.sun.position.copy(sunDirection(look)).set(-2.4, 4.2, 4).normalize().multiplyScalar(6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.012;
    Object.assign(this.sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 1, far: 12 });
    this.environment = environmentFor(renderer, look);
    scene.environment = this.environment.texture;
    this.shadows.position.y = 0.002;
    this.shadows.receiveShadow = true;
    this.table.add(this.stand);
    scene.add(new HemisphereLight(0xdce8f6, 0x8d8a84, 1.25), this.sun, this.sun.target, this.floor, this.shadows, this.table, this.contact.mesh);
  }

  dress(spec: BikeSpec, livery: Livery): void {
    const shape = geometryOf(spec), key = JSON.stringify([shape, livery]);
    if (key === this.key) return;
    this.key = key;
    this.spec = spec;
    if (!this.bike || JSON.stringify(this.bike.geometry) !== JSON.stringify(shape)) {
      this.bike?.dispose();
      this.bike = new BikeModel(shape, this.shared);
      this.table.add(this.bike.root);
    }
    this.bike.setLivery(livery);
  }

  /** `beside`: how many pixels of the page are covered on the right, and at the bottom. */
  render(view: StageView, width: number, height: number, beside: { right: number; bottom: number }): void {
    const { bike, camera, renderer } = this;
    if (!bike) return;
    const free = { w: Math.max(1, width - beside.right), h: Math.max(1, height - beside.bottom) };
    camera.aspect = free.w / free.h;
    // On a tall and narrow page the bike would not fit across.
    const away = view.away * Math.max(1, 1.25 / camera.aspect);
    camera.setViewOffset(free.w, free.h, 0, 0, width, height);
    bike.empty = !view.rider;
    bike.animate(STILL, 10);
    this.stand.visible = !view.rider;
    this.table.rotation.y = -view.turn;
    this.table.updateMatrixWorld(true);
    const now = performance.now() / 1000, dt = Math.min(0.05, now - this.last);
    this.last = now;
    if (this.spec && !view.rider) {
      const on = now % 1.8 < 1.2;
      bike.show.step(this.spec, this.spec.powertrain.limitRpm * (on ? 0.95 : 0.7), on ? 1 : 0, STAND, dt, this.fire);
    }
    this.fire.drift(dt);
    const shape = bike.geometry;
    this.contact.place({ position: this.table.position, quaternion: this.table.quaternion }, shape.frontZ, shape.rearZ, FLAT);
    this.at.set(...view.at).applyQuaternion(this.table.quaternion);
    camera.position.set(this.at.x, this.at.y + Math.sin(view.tilt) * away, this.at.z + Math.cos(view.tilt) * away);
    camera.lookAt(this.at);
    camera.updateProjectionMatrix();
    const exposure = renderer.toneMappingExposure;
    renderer.toneMappingExposure = LOOKS.training.exposure;
    renderer.info.reset();
    renderer.render(this.scene, camera);
    renderer.toneMappingExposure = exposure;
  }

  dispose(): void {
    this.bike?.dispose();
    this.fire.dispose();
    this.contact.dispose();
    this.environment.dispose();
    this.sun.dispose();
    this.floor.material.map?.dispose();
    for (const m of [this.floor, this.shadows, this.stand]) {
      m.geometry.dispose();
      (m.material as MeshBasicMaterial).dispose();
    }
  }
}
