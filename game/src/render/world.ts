import {
  CanvasTexture, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DodecahedronGeometry, Fog, Group,
  HemisphereLight, Mesh, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry,
  RepeatWrapping, Scene, SRGBColorSpace, Vector3, WebGLRenderer, BoxGeometry, type BufferGeometry,
} from 'three';
import { BikeModel } from './bike.ts';
import { environmentFor } from './environment.ts';
import { LOOKS } from './theme.ts';
import type { BikePose } from './pose.ts';

/** Part of the canvas, in CSS pixels, that the bike should be centred in. */
export interface Frame { x: number; y: number; width: number; height: number }

const HORIZON = 0xdfe8ea;
const TILE = 12;
/** Scenery wraps around inside this length of track. */
const LOOP = 72;

/** A repeatable random run, so the scenery is the same on every load. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a * 16807) % 2147483647;
    return a / 2147483647;
  };
}

function texture(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function groundTexture(base: string, specks: string[], ruts: boolean): CanvasTexture {
  const t = texture(256, 512, (c) => {
    const next = random(7);
    c.fillStyle = base;
    c.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 1400; i++) {
      c.fillStyle = specks[i % specks.length]!;
      const size = 1 + next() * 5;
      c.fillRect(next() * 256, next() * 512, size, size * (1 + next()));
    }
    if (ruts) {
      c.fillStyle = 'rgba(70, 40, 20, 0.22)';
      for (const x of [62, 118, 180]) c.fillRect(x, 0, 14, 512);
      // Cross ripples make the speed readable.
      for (let y = 0; y < 512; y += 128) c.fillRect(0, y, 256, 9);
    }
  });
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

export class World {
  readonly bike = new BikeModel();
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(35, 1, 0.1, 300);
  private scrolling: { map: CanvasTexture; tile: number }[] = [];
  private props: { object: Group | Mesh; z: number }[] = [];
  private rock: Mesh;
  private distance = 0;
  private lift = 0;
  private size = { width: 1, height: 1 };
  private frame: Frame = { x: 0, y: 0, width: 1, height: 1 };

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    this.scene.background = texture(2, 256, (c) => {
      const sky = c.createLinearGradient(0, 0, 0, 256);
      sky.addColorStop(0, '#5f9fd4');
      sky.addColorStop(0.45, '#cfe3ee');
      sky.addColorStop(1, `#${new Color(HORIZON).getHexString()}`);
      c.fillStyle = sky;
      c.fillRect(0, 0, 2, 256);
    });
    this.scene.fog = new Fog(HORIZON, 22, 90);
    // For the metal and paint of the bike to reflect.
    this.scene.environment = environmentFor(this.renderer, LOOKS.training).texture;
    this.scene.environmentIntensity = 0.5;

    this.scene.add(new HemisphereLight(0xdcecff, 0x8a6a48, 1.5));
    const sun = new DirectionalLight(0xfff0d8, 2.4);
    sun.position.set(-4, 12, -3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 });
    this.scene.add(sun);

    this.addGround(400, -0.02, 0, groundTexture('#7f9a4a', ['#728c40', '#8fa955', '#6c8540'], false), 40, TILE);
    this.addGround(4.6, 0, 0, groundTexture('#b07a4b', ['#9c693d', '#c08b5a', '#8a5a34', '#c99a6a'], true), 1, TILE);
    this.addScenery();
    this.rock = new Mesh(new DodecahedronGeometry(0.4), new MeshStandardMaterial({ color: 0x77746f, flatShading: true }));
    this.rock.castShadow = true;
    this.rock.visible = false;
    this.scene.add(this.rock, this.bike.root);
  }

  private addGround(width: number, y: number, x: number, map: CanvasTexture, across: number, tile: number): void {
    const length = 240;
    map.repeat.set(across, length / tile);
    map.anisotropy = 8;
    const m = new Mesh(new PlaneGeometry(width, length), new MeshStandardMaterial({ map, roughness: 1 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, 0);
    m.receiveShadow = true;
    this.scene.add(m);
    this.scrolling.push({ map, tile });
  }

  private addScenery(): void {
    const next = random(11);
    const flat = (color: number) => new MeshStandardMaterial({ color, roughness: 1, flatShading: true });
    const solid = (geometry: BufferGeometry, material: MeshStandardMaterial, x: number, y: number) => {
      const m = new Mesh(geometry, material);
      m.position.set(x, y, 0);
      return m;
    };
    const place = (object: Group | Mesh, z: number) => {
      object.position.z = z;
      this.scene.add(object);
      this.props.push({ object, z });
    };

    const post = new CylinderGeometry(0.04, 0.04, 0.7, 6);
    const flag = new BoxGeometry(0.03, 0.18, 0.28);
    const [white, orange, teal] = [flat(0xf4f1ea), flat(0xf2541b), flat(0x1f6f8b)];
    for (let i = 0; i < 12; i++) {
      for (const x of [-2.55, 2.55]) {
        const g = new Group();
        g.add(solid(post, white, x, 0.35), solid(flag, i % 2 ? orange : teal, x, 0.62));
        place(g, (i / 12) * LOOP);
      }
    }

    const trunk = new CylinderGeometry(0.14, 0.18, 1, 6);
    const crown = new ConeGeometry(1, 2.6, 7);
    const bush = new DodecahedronGeometry(0.45);
    const bark = flat(0x6b4a32);
    const leaves = [flat(0x3f6b45), flat(0x4f7d44), flat(0x356052)];
    for (let i = 0; i < 46; i++) {
      // Tall things stay on the far side (+X) so they never hide the bike.
      const tree = i < 30;
      const g = new Group();
      if (tree) {
        const x = 9 + next() * 24;
        g.add(solid(trunk, bark, x, 0.5), solid(crown, leaves[i % 3]!, x, 2.2));
        g.scale.y = 0.55 + next() * 0.6;
      } else {
        g.add(solid(bush, leaves[i % 3]!, (next() < 0.5 ? -1 : 1) * (3.4 + next() * 2), 0.18));
      }
      place(g, next() * LOOP);
    }

    const hill = new ConeGeometry(1, 1, 9);
    for (let i = 0; i < 11; i++) {
      const m = new Mesh(hill, flat(i % 2 ? 0x7d9a86 : 0x6f8d7c));
      const height = 7 + next() * 9;
      m.scale.set(14 + next() * 12, height, 14 + next() * 10);
      m.position.set(48 + next() * 18, height / 2 - 0.5, -75 + i * 15);
      this.scene.add(m);
    }
  }

  /** Sends a rock past, close to the rider. */
  nearMiss(): void {
    this.rock.visible = true;
    this.rock.position.set(-1.1, 0.25, 14);
  }

  resize(width: number, height: number, pixelRatio: number, frame: Frame): void {
    this.size = { width, height };
    this.frame = frame;
    this.renderer.setPixelRatio(Math.min(2, pixelRatio));
    this.renderer.setSize(width, height, false);
  }

  private aim(): void {
    const { width, height } = this.size;
    const f = this.frame;
    // Pixels per metre that keeps the whole bike inside the frame.
    const scale = Math.max(1, Math.min(f.width / 3.9, f.height / 3.1));
    const offset = new Vector3(-5.4, 1.5, -2.7);
    const target = new Vector3(0, 0.95 + this.lift * 0.9, 0);
    this.camera.position.copy(target).add(offset);
    this.camera.lookAt(target);
    this.camera.aspect = width / height;
    this.camera.fov = (2 * Math.atan(height / (2 * scale * offset.length())) * 180) / Math.PI;
    this.camera.setViewOffset(
      width, height,
      width / 2 - (f.x + f.width / 2), height / 2 - (f.y + f.height / 2),
      width, height,
    );
  }

  /** `travelled` is how far the ground moved since the last call, m. */
  render(pose: BikePose, travelled: number, dt: number): void {
    this.distance += travelled;
    for (const { map, tile } of this.scrolling) map.offset.y = (this.distance / tile) % 1;
    for (const p of this.props) {
      p.object.position.z = ((((p.z - this.distance) % LOOP) + LOOP) % LOOP) - LOOP / 2;
    }
    if (this.rock.visible) {
      this.rock.position.z -= travelled;
      this.rock.visible = this.rock.position.z > -16;
    }
    this.bike.update(pose, dt);
    this.lift += (pose.height - this.lift) * (1 - Math.exp(-dt * 10));
    this.aim();
    this.renderer.render(this.scene, this.camera);
  }
}
