/**
 * Where tyres have been since the map was opened: a picture of the track rolled
 * out flat, metres across by metres along, that each wheel presses into. The
 * ground's shader digs its ruts deeper where it is worn. Lives on the GPU.
 */
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Camera, ClampToEdgeWrapping, Color, DynamicDrawUsage, LinearFilter, Mesh,
  RepeatWrapping, ShaderMaterial, Scene, WebGLRenderTarget, type IUniform, type Texture, type WebGLRenderer,
} from 'three';
import type { GroundMaps } from './ground-maps.ts';

/** Metres of track the picture covers from side to side. */
export const WEAR_WIDTH = 24;
const ACROSS = 512, MOST = 96;
const HALF_TYRE = 0.1;

/** Metres across and along the route at a spot, read the way the ground's shader reads them. False where it is not known. */
export function trackPlace(m: GroundMaps, x: number, z: number, out: { across: number; along: number }): boolean {
  const g = m.routeGrid;
  const u = (x - g.x0) / g.cell, v = (z - g.z0) / g.cell;
  const i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= g.width - 1 || j >= g.depth - 1) return false;
  const a = u - i, b = v - j, r = m.route;
  let across = 0, along = 0, low = Infinity, high = -Infinity;
  for (let q = 0; q < 2; q++)
    for (let p = 0; p < 2; p++) {
      const n = ((j + q) * g.width + i + p) * 4;
      if (r[n + 2] === 0 && r[n + 3] === 0) return false;
      const w = (p ? a : 1 - a) * (q ? b : 1 - b), s = r[n + 1]!;
      across += r[n]! * w;
      along += s * w;
      low = Math.min(low, s);
      high = Math.max(high, s);
    }
  // Two pieces of track meet here, or its end meets its start: nothing sensible in between.
  if (high - low > 6) return false;
  out.across = across;
  out.along = along;
  return true;
}

export class Wear {
  readonly uniforms: { uWear: IUniform<Texture>; uWearLength: IUniform<number>; uWorn: IUniform<number> };
  private target: WebGLRenderTarget;
  private at = new BufferAttribute(new Float32Array(MOST * 4 * 4), 4).setUsage(DynamicDrawUsage);
  private geometry = new BufferGeometry();
  private material = new ShaderMaterial({
    blending: AdditiveBlending, depthTest: false, depthWrite: false, transparent: true,
    vertexShader: 'attribute vec4 at; varying vec2 vAt; void main() { vAt = at.zw; gl_Position = vec4( at.xy, 0.0, 1.0 ); }',
    fragmentShader: 'varying vec2 vAt; void main() { gl_FragColor = vec4( vec3( vAt.y * ( 1.0 - smoothstep( 0.45, 1.0, abs( vAt.x ) ) ) ), 1.0 ); }',
  });
  private scene = new Scene();
  private camera = new Camera();
  private count = 0;
  private wait = 0;
  private from = { across: 0, along: 0 };
  private to = { across: 0, along: 0 };
  private clear = true;
  private before = new Color();

  constructor(private maps: GroundMaps, private length: number) {
    this.target = new WebGLRenderTarget(ACROSS, Math.min(4096, 2 ** Math.ceil(Math.log2(length * 3))), {
      depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: RepeatWrapping,
    });
    this.uniforms = { uWear: { value: this.target.texture }, uWearLength: { value: length }, uWorn: { value: 0 } };
    const index: number[] = [];
    for (let i = 0; i < MOST; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
    this.geometry.setAttribute('at', this.at);
    this.geometry.setIndex(index);
    const mesh = new Mesh(this.geometry, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  /** A tyre has rolled from one spot to another. `amount` 0 to 1 is how much a single pass leaves. */
  press(x0: number, z0: number, x1: number, z1: number, amount: number): void {
    if (this.count >= MOST) return;
    const { from: a, to: b, maps, length } = this;
    if (!trackPlace(maps, x0, z0, a) || !trackPlace(maps, x1, z1, b) || Math.abs(a.along - b.along) > 4) return;
    const dx = b.across - a.across, ds = b.along - a.along, l = Math.hypot(dx, ds);
    if (l < 0.01) return;
    const nx = (ds / l) * HALF_TYRE, ns = (-dx / l) * HALF_TYRE;
    const base = Math.floor(a.along / length) * length;
    for (let k = 0; k < 4; k++) {
      const p = k < 2 ? a : b, side = k % 2 ? -1 : 1;
      this.at.setXYZW(this.count * 4 + k, ((p.across + nx * side) / WEAR_WIDTH) * 2, ((p.along - base + ns * side) / length) * 2 - 1, side, amount);
    }
    this.count++;
  }

  /** Draws what has gathered, a few times a second. */
  flush(renderer: WebGLRenderer): void {
    if (!this.clear && (this.count === 0 || (++this.wait < 5 && this.count < MOST / 2))) return;
    this.wait = 0;
    const target = renderer.getRenderTarget(), { autoClear } = renderer;
    renderer.setRenderTarget(this.target);
    const first = this.clear;
    if (first) {
      renderer.getClearColor(this.before);
      const alpha = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 1);
      renderer.clear(true, false, false);
      renderer.setClearColor(this.before, alpha);
      this.clear = false;
    }
    // The first time even with nothing to press, to have the shader ready.
    if (this.count > 0 || first) {
      if (this.count > 0) this.uniforms.uWorn.value = 1;
      this.geometry.setDrawRange(0, Math.max(1, this.count) * 6);
      this.at.needsUpdate = true;
      renderer.autoClear = false;
      renderer.render(this.scene, this.camera);
      renderer.autoClear = autoClear;
      this.count = 0;
    }
    renderer.setRenderTarget(target);
  }

  dispose(): void {
    this.target.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
