/** Everything that belongs to one place: built from its MapDef, and thrown away with it. */
import { DirectionalLight, FogExp2, HemisphereLight, Scene, Vector3, type WebGLRenderer } from 'three';
import type { MapDef } from '../contracts/map.ts';
import { createBackdrop } from './backdrop.ts';
import { createFlora } from './flora.ts';
import { readGround } from './ground-maps.ts';
import { createProps } from './props.ts';
import type { Quality } from './quality.ts';
import { bakeShade } from './shade-bake.ts';
import { applyLook, type Shared } from './shade.ts';
import { createSky } from './sky.ts';
import { disposePlace, placeUniforms, terrainMaterial } from './terrain-material.ts';
import { Terrain } from './terrain.ts';
import { LOOKS, type Look } from './theme.ts';
import { environmentFor } from './environment.ts';

export interface MapView {
  look: Look;
  scene: Scene;
  sun: DirectionalLight;
  /** Height of whatever is drawn, on the map or past it. */
  height(x: number, z: number): number;
  /** How much of the sun reaches a spot, 0 to 1. */
  sunAt(x: number, z: number): number;
  update(eye: Vector3, ahead: Vector3, dt: number, quality: Quality): void;
  dispose(): void;
}

export function createMapView(renderer: WebGLRenderer, map: MapDef, quality: Quality, shared: Shared): MapView {
  const look = LOOKS[map.theme] ?? LOOKS.training;
  applyLook(shared, look);
  const scene = new Scene();
  scene.fog = new FogExp2(0, look.haze);
  // Mixed in after conversion to screen colours, which Three does to this colour too.
  scene.fog.color.setHex(look.horizon);
  scene.add(new HemisphereLight(look.skyLight, look.bounce, look.skyPower));
  const sun = new DirectionalLight(look.sun, look.sunPower);
  scene.add(sun, sun.target);

  const maps = readGround(map);
  const place = placeUniforms(maps, renderer.extensions.has('OES_texture_float_linear'));
  const { material } = terrainMaterial(look, shared, place, map.route.length);
  const terrain = new Terrain(map.ground, maps, material);
  const backdrop = createBackdrop(map, look, shared, maps, material);
  const props = createProps(map, look, shared, backdrop);
  const flora = createFlora(look, shared, place);
  const sky = createSky(look, shared, backdrop.seaward);
  scene.add(terrain.group, backdrop.group, props.group, flora.group, sky.mesh);

  const middle = new Vector3((maps.region.x0 + maps.region.x1) / 2, 0, (maps.region.z0 + maps.region.z1) / 2);
  terrain.view(middle, 100);
  props.view(middle, 100);
  const shade = bakeShade(renderer, shared, maps, terrain.group, props.group, quality.shade);
  const environment = environmentFor(renderer, look);
  scene.environment = environment.texture;
  scene.environmentIntensity = look.indoors ? 0.8 : 0.9;
  renderer.toneMappingExposure = look.exposure;
  return {
    look, scene, sun,
    height: backdrop.height,
    sunAt: (x, z) => 1 - shade.at(x, z),
    update(eye, ahead, dt, q) {
      shared.uTime.value += dt;
      terrain.view(eye, q.detail);
      props.view(eye, q.detail);
      flora.update(eye, ahead, q.flora);
    },
    dispose() {
      terrain.dispose();
      material.dispose();
      disposePlace(place);
      backdrop.dispose();
      props.dispose();
      flora.dispose();
      sky.dispose();
      shade.dispose();
      environment.dispose();
      sun.dispose();
    },
  };
}
