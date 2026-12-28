/**
 * Works out once, on the graphics card, where the ground lies in the shade of
 * hills, trees and buildings. The result is a picture of the map from above, so
 * the sun's shadows cost one texture lookup in every later frame.
 */
import {
  Color, DirectionalLight, LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, OrthographicCamera, Scene,
  ShadowMaterial, Vector4, WebGLRenderTarget, type Material, type Object3D, type WebGLRenderer,
} from 'three';
import type { GroundMaps } from './ground-maps.ts';
import { settle } from './settle.ts';
import type { Shared } from './shade.ts';

export interface BakedShade {
  /** 0 in the open to 1 in full shade, for things that move. */
  at(x: number, z: number): number;
  dispose(): void;
}

export function bakeShade(
  renderer: WebGLRenderer, shared: Shared, maps: GroundMaps, terrain: Object3D, casters: Object3D, size: number,
): BakedShade {
  const { region } = maps;
  const w = region.x1 - region.x0, d = region.z1 - region.z0;
  let low = Infinity, high = -Infinity;
  for (const h of maps.heights) {
    if (h < low) low = h;
    if (h > high) high = h;
  }
  const middle = [(region.x0 + region.x1) / 2, (low + high) / 2, (region.z0 + region.z1) / 2] as const;
  const reach = Math.hypot(w, d, high - low) / 2 + 12;

  const scene = new Scene();
  const light = new DirectionalLight(0xffffff, 1);
  light.position.set(...middle).addScaledVector(shared.uSun.value, reach + 40);
  light.target.position.set(...middle);
  light.castShadow = true;
  const shadowSize = Math.min(size * 2, renderer.capabilities.maxTextureSize);
  light.shadow.mapSize.setScalar(shadowSize);
  Object.assign(light.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 2 * reach + 80 });
  light.shadow.bias = -0.0006;
  light.shadow.normalBias = Math.max(0.12, reach / shadowSize);
  light.shadow.radius = 2;
  scene.add(light, light.target);

  const cast = new ShadowMaterial({ color: 0xffffff, blending: NoBlending, fog: false, toneMapped: false });
  // The shadow's strength is written to all channels rather than to alpha alone.
  cast.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <tonemapping_fragment>', 'gl_FragColor = vec4( gl_FragColor.a );')
      .replace('#include <colorspace_fragment>', '');
  };
  const ground = terrain.children.filter((c): c is Mesh => c instanceof Mesh && c.visible);
  const real = new Map<Mesh, Material | Material[]>();
  for (const m of ground) {
    real.set(m, m.material);
    m.material = cast;
    m.castShadow = true;
  }
  const homes = [terrain.parent, casters.parent];
  scene.add(terrain, casters);

  const camera = new OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 1, high - low + 400);
  camera.position.set(middle[0], high + 200, middle[2]);
  camera.up.set(0, 0, -1);
  camera.lookAt(middle[0], low, middle[2]);

  const long = Math.max(w, d);
  const target = new WebGLRenderTarget(Math.round((size * w) / long), Math.round((size * d) / long), {
    generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: true,
  });
  const before = { target: renderer.getRenderTarget(), colour: renderer.getClearColor(new Color()), alpha: renderer.getClearAlpha() };
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  // First only the shadow map, by looking away from everything; then only what can be ridden on, by hiding the rest.
  const away = new OrthographicCamera(-1, 1, 1, -1, 1, 2);
  away.position.y = high + 5000;
  away.lookAt(0, high + 9000, 0);
  renderer.render(scene, away);
  light.shadow.autoUpdate = false;
  // Tops of buildings are ground too, for whoever rides up there.
  const hidden = casters.children.filter((o) => !o.userData.top && o.visible);
  for (const o of hidden) o.visible = false;
  for (const o of casters.children)
    if (o.userData.top && o instanceof Mesh) {
      real.set(o, o.material);
      o.material = cast;
    }
  renderer.render(scene, camera);
  for (const o of hidden) o.visible = true;
  const pixels = new Uint8Array(target.width * target.height * 4);
  renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, pixels);
  const picture = settle(renderer, target);
  renderer.setRenderTarget(before.target);
  renderer.setClearColor(before.colour, before.alpha);

  for (const [m, material] of real) {
    m.material = material;
    m.castShadow = false;
  }
  // Theirs is in the picture now; the shadow map of each frame is for bikes alone.
  casters.traverse((o) => (o.castShadow = false));
  homes[0]?.add(terrain);
  homes[1]?.add(casters);
  light.dispose();
  cast.dispose();

  // Seen from above with -Z at the top, so rows run from +Z down: flip by a negative step.
  shared.uShade.value = picture.texture;
  shared.uShadeRect.value = new Vector4(region.x0, region.z1, 1 / w, -1 / d);
  const one = new Uint8Array(target.width * target.height);
  for (let i = 0; i < one.length; i++) one[i] = pixels[i * 4]!;
  return {
    at(x, z) {
      if (x < region.x0 || x > region.x1 || z < region.z0 || z > region.z1) return 0;
      const u = Math.floor(((x - region.x0) / w) * target.width), v = Math.floor(((region.z1 - z) / d) * target.height);
      return one[Math.min(target.height - 1, v) * target.width + Math.min(target.width - 1, u)]! / 255;
    },
    dispose: () => picture.dispose(),
  };
}
