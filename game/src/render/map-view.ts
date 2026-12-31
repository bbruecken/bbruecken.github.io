/** Everything that belongs to one place: built from its MapDef, and thrown away with it. */
import { DirectionalLight, FogExp2, HemisphereLight, type Object3D, Scene, Vector3, type WebGLRenderer } from 'three';
import type { MapDef } from '../contracts/map.ts';
import { SAPLING } from '../maps/solids.ts';
import { createBackdrop } from './backdrop.ts';
import { createFarm, type FarmView } from './farm.ts';
import { createFlora } from './flora.ts';
import { readGround } from './ground-maps.ts';
import type { LooseShade } from './loose-shade.ts';
import { createMotes } from './motes.ts';
import { createPlace, PLACES } from './places.ts';
import { createProps } from './props.ts';
import type { Quality } from './quality.ts';
import { bakeShade } from './shade-bake.ts';
import { applyLook, type Shared } from './shade.ts';
import { createSky } from './sky.ts';
import { disposePlace, placeUniforms, terrainMaterial } from './terrain-material.ts';
import { Terrain } from './terrain.ts';
import { LOOKS, type Look } from './theme.ts';
import { createShafts } from './shafts.ts';
import { Wear } from './wear.ts';
import { createWreckage, type Wreckage } from './wreckage.ts';
import { environmentFor } from './environment.ts';

export interface MapView {
  look: Look;
  scene: Scene;
  /** Its parts, for finding out what each costs. */
  terrain: Object3D;
  backdrop: Object3D;
  props: Object3D;
  flora: Object3D;
  sky: Object3D;
  motes: Object3D;
  sun: DirectionalLight;
  wear: Wear;
  /** Crops, animals and machines, where there are any. */
  farm: FarmView | null;
  /** What is broken, and its pieces. */
  wreckage: Wreckage;
  /** Height of whatever is drawn, on the map or past it. */
  height(x: number, z: number): number;
  /** How much of the sun reaches a spot, 0 to 1. */
  sunAt(x: number, z: number): number;
  update(eye: Vector3, ahead: Vector3, dt: number, quality: Quality): void;
  /** Everything that is painted bit by bit, now. */
  finish(): void;
  dispose(): void;
}

export function createMapView(renderer: WebGLRenderer, map: MapDef, quality: Quality, shared: Shared, under: LooseShade): MapView {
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
  const wear = new Wear(maps, map.route.length);
  const { material, uniforms } = terrainMaterial(look, shared, place, map, wear.uniforms);
  const terrain = new Terrain(map.ground, maps, material);
  const backdrop = createBackdrop(map, look, shared, maps, material);
  const props = createProps(renderer, map, look, shared, backdrop);
  const farm = map.farm ? createFarm(map, look, shared, place, backdrop.height) : null;
  if (farm) props.group.add(...farm.meshes);
  const placeView = PLACES[map.theme] || map.waters?.length || map.props.some((p) => p.kind === 'made')
    ? createPlace(map, look, shared, backdrop.height, undefined, props.standIns)
    : null;
  if (placeView) props.group.add(...placeView.meshes);
  const wreckage = createWreckage(map, look, shared, props.standIns, under);
  const flora = createFlora(look, shared, place);
  const sky = createSky(renderer, look, shared, backdrop.seaward, quality.shade <= 1024);
  const shafts = createShafts(look, shared, map.route, map.props.filter((p) => p.kind === 'tree' && (p.scale ?? 1) > SAPLING), backdrop.height);
  if (shafts) scene.add(shafts.mesh);
  const motes = createMotes(map.theme, shared);
  scene.add(motes.mesh);
  scene.add(terrain.group, backdrop.group, props.group, wreckage.group, flora.group, sky.mesh);

  const extras = backdrop.group.children.filter((o) => o.userData.extra);
  const middle = new Vector3((maps.region.x0 + maps.region.x1) / 2, 0, (maps.region.z0 + maps.region.z1) / 2);
  terrain.view(middle, 100);
  props.view(middle, 100);
  placeView?.view(middle, 100);
  const shade = bakeShade(renderer, shared, maps, terrain.group, props.group, quality.shade);
  const environment = environmentFor(renderer, look);
  scene.environment = environment.texture;
  scene.environmentIntensity = look.indoors ? 0.95 : 1.05;
  renderer.toneMappingExposure = look.exposure;
  return {
    look, scene, sun, wear, farm, wreckage,
    terrain: terrain.group, backdrop: backdrop.group, props: props.group, flora: flora.group, sky: sky.mesh, motes: motes.mesh,
    height: backdrop.height,
    sunAt: (x, z) => 1 - shade.at(x, z),
    update(eye, ahead, dt, q) {
      shared.uTime.value += dt;
      sky.update(dt);
      uniforms.uClose!.value = q.extras ? 1 : 0;
      terrain.view(eye, q.detail);
      props.view(eye, q.detail);
      placeView?.view(eye, q.detail);
      farm?.view(eye, ahead, q);
      flora.update(eye, ahead, q.flora);
      if (shafts) shafts.mesh.visible = q.extras;
      motes.mesh.visible = q.extras;
      for (const o of extras) o.visible = q.extras;
    },
    finish: sky.finish,
    dispose() {
      terrain.dispose();
      material.dispose();
      wear.dispose();
      disposePlace(place);
      backdrop.dispose();
      props.dispose();
      placeView?.dispose();
      farm?.dispose();
      wreckage.dispose();
      flora.dispose();
      shafts?.dispose();
      motes.dispose();
      sky.dispose();
      shade.dispose();
      environment.dispose();
      sun.dispose();
    },
  };
}
