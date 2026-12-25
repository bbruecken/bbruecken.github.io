/**
 * Makes everything ready that is not on screen yet, so that no crash has to wait for its shaders.
 * Whatever hangs in the scene with a material that was never drawn is drawn once, a single triangle of it, one thing a
 * frame after a map has opened. For something that only comes later, put a hidden mesh with its material into the scene:
 * that is all it takes. It is drawn for real, so its shadow, its buffers and textures are ready as well.
 */
import type { BufferGeometry, InstancedMesh, Material, Mesh, Object3D, Scene, WebGLRenderer } from 'three';

type Drawn = Mesh<BufferGeometry, Material>;

export class Early {
  private waiting: Drawn[] | null = null;
  private back: (() => void) | null = null;

  constructor(private renderer: WebGLRenderer) {}

  /** Another scene: looks through it once its first picture has been drawn. */
  start(): void {
    this.after();
    this.waiting = null;
  }

  /** Things still to be made ready; -1 before the first picture. */
  get left(): number { return this.waiting ? this.waiting.length : -1; }

  /** Right before a picture is drawn. */
  before(): void {
    const o = this.waiting?.pop();
    if (!o) return;
    const { visible, frustumCulled, geometry } = o, { start, count } = geometry.drawRange, many = o as unknown as InstancedMesh;
    const copies = many.isInstancedMesh ? many.count : 0;
    o.visible = true;
    o.frustumCulled = false;
    geometry.setDrawRange(start, 3);
    if (many.isInstancedMesh) many.count = 1;
    this.back = () => {
      o.visible = visible;
      o.frustumCulled = frustumCulled;
      geometry.setDrawRange(start, count);
      if (many.isInstancedMesh) many.count = copies;
    };
  }

  /** And right after it. */
  after(scene?: Scene): void {
    this.back?.();
    this.back = null;
    if (this.waiting || !scene) return;
    const list: Drawn[] = [], seen = new Set<Material>();
    const look = (o: Object3D) => {
      const m = (o as Drawn).material;
      if ((o as Drawn).isMesh && m && !Array.isArray(m) && !seen.has(m) && !this.ready(m)) {
        seen.add(m);
        list.push(o as Drawn);
      }
      for (const c of o.children) look(c);
    };
    look(scene);
    this.waiting = list;
  }

  private ready(m: Material): boolean {
    return ((this.renderer.properties.get(m) as { programs?: Map<string, unknown> }).programs?.size ?? 0) > 0;
  }
}
