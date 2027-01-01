/** Theme places: custom `'made'` models with distance culling, sway/spin/glow, and `map.waters` sheets. */
import {
  BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, PlaneGeometry, Quaternion,
  ShaderMaterial, Vector3, type Object3D,
} from 'three';
import type { DogPose, MapDef, Prop, Swing, Theme, Water } from '../contracts/map.ts';
import { BREAKS } from '../sim/breaks.ts';
import { Kit } from './kit.ts';
import { FUNPARK } from './places/funpark.ts';
import { ISLAND } from './places/island.ts';
import { JUNGLE } from './places/jungle.ts';
import { MINE } from './places/mine.ts';
import { MISSOURI } from './places/missouri.ts';
import { RIDGE } from './places/ridge.ts';
import { VOLCANO } from './places/volcano.ts';
import { decorate, type Patch, type Shared } from './shade.ts';
import type { StandIns } from './stand-ins.ts';
import type { Look } from './theme.ts';
import { waterSheet, WATERS, type WaterSheet } from './water.ts';

export interface Turning {
  at: readonly [number, number, number];
  axis: 'x' | 'y' | 'z';
  rate: number;
  build(k: Kit): void;
}

export interface Model {
  build(k: Kit, variant: number): void;
  /** Metres it is drawn to, default 260. */
  view?: number;
  /** Its bright colours shine by themselves. */
  glow?: boolean;
  /** One moving part, radians a second. */
  turns?: Turning;
  /** Bends in the wind, metres at the top. */
  sways?: number;
}

/** Makes a lit material with vertex colors; `patch` adds to its shader. */
export type DogPaint = (patch?: Patch) => MeshLambertMaterial;
export interface DogView {
  readonly group: Object3D;
  /** Once a frame. */
  update(pose: DogPose, clock: number, dt: number): void;
  dispose(): void;
}

export interface Place {
  look: Look;
  models: Record<string, Model>;
  /**
   * What swings over the lane, by kind: hangs on the origin and reaches along +Z, `reach` long and `thick` in half,
   * up is +Y. `n` counts those of its kind. Of a hammer it is the arms with the hammer in both hands.
   */
  swinging?: Partial<Record<Swing['kind'], (k: Kit, reach: number, thick: number, n: number) => void>>;
  /** The big dog the tongue and the tail belong to. Its neck is `DOG_NECK` ahead of its middle, where the tongue's swing hangs. */
  dog?: (material: DogPaint) => DogView;
  /** Head of the animal that looks after riders: its neck is the origin, it looks along +Z. */
  head?: (k: Kit) => void;
  /** Height of the far land past the map's edge, m, where the map has no `beyond`. */
  farHeight?: (x: number, z: number) => number;
}

export const PLACES: Partial<Record<Theme, Place>> = {
  island: ISLAND,
  volcano: VOLCANO,
  jungle: JUNGLE,
  mine: MINE,
  funpark: FUNPARK,
  missouri: MISSOURI,
  ridge: RIDGE,
};

export interface PlaceView {
  meshes: Object3D[];
  view(eye: Vector3, detail: number): void;
  dispose(): void;
}

const PATCH = 130;
const DEFAULT_VIEW = 260;
const SEA_REACH = 1400;
const LIT = 'float sunlit = 1.0;';
const inTests = (): boolean => typeof process !== 'undefined' && Boolean(process.env && process.env.VITEST);
const screen = (hex: number) => ({ value: new Color().setHex(hex, 'srgb-linear') });

const WORN = ['#include <color_fragment>', `$&
  vec2 side_ = vec2( vWorld.x + vWorld.z * 0.73, vWorld.y );
  diffuseColor.rgb *= 0.74 + 0.36 * texture2D( uDetail, side_ * vec2( 0.55, 1.9 ) ).r + 0.18 * texture2D( uDetail, side_ * 0.31 ).b;`] as const;

const WORN_GLOW: readonly (readonly [string, string])[] = [
  ['#include <color_fragment>', `$&
    float bright_ = max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) );
    float lit_ = smoothstep( 0.72, 1.05, bright_ );
    vec3 selfGlow_ = diffuseColor.rgb * lit_ * 1.15;
    vec2 side_ = vec2( vWorld.x + vWorld.z * 0.73, vWorld.y );
    float wear_ = 0.74 + 0.36 * texture2D( uDetail, side_ * vec2( 0.55, 1.9 ) ).r + 0.18 * texture2D( uDetail, side_ * 0.31 ).b;
    diffuseColor.rgb *= mix( wear_, 1.0, lit_ );`],
  ['#include <emissivemap_fragment>', '$&\ntotalEmissiveRadiance += selfGlow_;'],
];

const SWAY_VERTEX = ['#include <begin_vertex>', `$&
  vec3 home_ = ( instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
  float gust_ = 0.65 + 0.35 * sin( uTime * 0.65 + home_.x * 0.04 + home_.z * 0.03 );
  // Nothing sways that lies on the ground.
  gust_ *= max( 0.0, normalize( instanceMatrix[1].xyz ).y );
  float phase_ = uTime * 1.7 + home_.x * 0.13 + home_.z * 0.17;
  transformed.x += aSway * gust_ * ( 0.7 * sin( phase_ ) + 0.3 * sin( phase_ * 2.3 + 1.1 ) );
  transformed.z += aSway * gust_ * 0.6 * cos( phase_ * 0.85 + 0.7 );`] as const;

const TURN_VERTEX: readonly (readonly [string, string])[] = [
  ['#include <beginnormal_vertex>', `$&
    float angle_ = uTime * aSpin.w + fract( instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.73 ) * 6.2831853;
    float c_ = cos( angle_ ), s_ = sin( angle_ );
    vec3 k_ = aSpin.xyz;
    objectNormal = objectNormal * c_ + cross( k_, objectNormal ) * s_ + k_ * dot( k_, objectNormal ) * ( 1.0 - c_ );`],
  ['#include <begin_vertex>', `$&
    transformed = transformed * c_ + cross( k_, transformed ) * s_ + k_ * dot( k_, transformed ) * ( 1.0 - c_ );`],
];

function paintMaterial(shared: Shared, mode: 'plain' | 'sway' | 'turn', glow: boolean): MeshLambertMaterial {
  const patch: Patch = {
    key: `place_${mode}${glow ? '_g' : ''}`,
    sunlight: LIT,
    fragment: glow ? WORN_GLOW : [WORN],
    ...(mode === 'sway' ? { vertexHead: 'uniform float uTime; attribute float aSway;', vertex: [SWAY_VERTEX] } : {}),
    ...(mode === 'turn' ? { vertexHead: 'uniform float uTime; attribute vec4 aSpin;', vertex: TURN_VERTEX } : {}),
  };
  return decorate(new MeshLambertMaterial({ vertexColors: true }), shared, patch);
}

function addSway(g: BufferGeometry, sways: number): void {
  const p = g.getAttribute('position');
  let top = 0.1;
  for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i));
  const out = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const t = Math.max(0, p.getY(i) / top);
    out[i] = t * t * sways;
  }
  g.setAttribute('aSway', new BufferAttribute(out, 1));
}

function addSpin(g: BufferGeometry, t: Turning): void {
  const count = g.getAttribute('position').count;
  const ax = t.axis === 'x' ? 1 : 0, ay = t.axis === 'y' ? 1 : 0, az = t.axis === 'z' ? 1 : 0;
  const out = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    out[i * 4] = ax;
    out[i * 4 + 1] = ay;
    out[i * 4 + 2] = az;
    out[i * 4 + 3] = t.rate;
  }
  g.setAttribute('aSpin', new BufferAttribute(out, 4));
}

const WATER_VERTEX = `
  varying vec3 vAt;
  void main() {
    vec4 w = modelMatrix * vec4( position, 1.0 );
    vAt = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

function lavaMesh(w: Water, look: Look, shared: Shared): Mesh {
  const g = new PlaneGeometry(Math.max(1, Math.abs(w.x1 - w.x0)), Math.max(1, Math.abs(w.z1 - w.z0)));
  g.rotateX(-Math.PI / 2);
  const material = new ShaderMaterial({
    toneMapped: false,
    uniforms: {
      uTime: shared.uTime, uDetail: shared.uDetail, uHorizon: screen(look.horizon), uHaze: { value: look.haze },
    },
    vertexShader: WATER_VERTEX,
    fragmentShader: `
      varying vec3 vAt; uniform float uTime; uniform float uHaze; uniform sampler2D uDetail; uniform vec3 uHorizon;
      void main() {
        float far = length( vAt - cameraPosition );
        vec2 p = vAt.xz * 0.045;
        vec2 drift = vec2( uTime * 0.012, - uTime * 0.009 );
        float a = texture2D( uDetail, p + drift ).b;
        float b = texture2D( uDetail, p * 1.9 - drift * 1.4 + vec2( a * 0.25 ) ).r;
        float c = texture2D( uDetail, p * 0.55 + drift * 0.5 ).b;
        float crust = smoothstep( 0.44, 0.62, a * 0.55 + b * 0.3 + c * 0.15 );
        float pulse = 0.85 + 0.15 * sin( uTime * 2.2 + a * 9.0 );
        vec3 hot = mix( vec3( 0.95, 0.24, 0.02 ), vec3( 1.0, 0.78, 0.22 ), smoothstep( 0.35, 0.05, crust ) ) * pulse;
        vec3 rock = vec3( 0.09, 0.06, 0.06 ) * ( 0.7 + 0.6 * b );
        vec3 col = mix( hot, rock, crust );
        gl_FragColor = vec4( mix( col, uHorizon, 1.0 - exp( - pow( far * uHaze, 1.35 ) ) ), 1.0 );
      }`,
  });

  const m = new Mesh(g, material);
  m.position.set((w.x0 + w.x1) / 2, w.level, (w.z0 + w.z1) / 2);
  m.renderOrder = 6;
  return m;
}

export function createPlace(
  map: MapDef, look: Look, shared: Shared, height: (x: number, z: number) => number, strict = inTests(), standIns?: StandIns,
): PlaceView {
  const place = PLACES[map.theme];
  const meshes: Object3D[] = [];
  const trash: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => (trash.push(x), x);
  const culled: { mesh: InstancedMesh; centre: Vector3; radius: number; view: number }[] = [];

  const materials = new Map<string, MeshLambertMaterial>();
  const mat = (mode: 'plain' | 'sway' | 'turn', glow: boolean): MeshLambertMaterial => {
    const key = `${mode}|${glow ? 1 : 0}`;
    let m = materials.get(key);
    if (!m) materials.set(key, m = keep(paintMaterial(shared, mode, glow)));
    return m;
  };

  const home = (p: Prop) => new Matrix4().compose(
    new Vector3(p.x, height(p.x, p.z), p.z),
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), p.heading),
    new Vector3().setScalar(p.scale ?? 1),
  );

  // ---- Made props: instanced per model, variant and 130 m patch ----
  const groups = new Map<string, { name: string; model: Model; variant: number; list: Prop[] }>();
  const turnGroups = new Map<string, { name: string; model: Model; list: Prop[] }>();
  for (const p of map.props) {
    if (p.kind !== 'made') continue;
    const name = p.make ?? '';
    const model = name ? place?.models[name] : undefined;
    if (!model) {
      if (strict) throw new Error(`unknown model "${name}" in place "${map.theme}"`);
      continue;
    }
    const variant = p.variant ?? 0;
    const px = Math.floor(p.x / PATCH), pz = Math.floor(p.z / PATCH);
    const key = `${name}|${variant}|${px}|${pz}`;
    const entry = groups.get(key);
    if (entry) entry.list.push(p);
    else groups.set(key, { name, model, variant, list: [p] });

    if (model.turns) {
      const tkey = `${name}|${px}|${pz}`;
      const tentry = turnGroups.get(tkey);
      if (tentry) tentry.list.push(p);
      else turnGroups.set(tkey, { name, model, list: [p] });
    }
  }

  const shapes = new Map<string, BufferGeometry>();
  for (const { name, model, variant, list } of groups.values()) {
    const skey = `${name}|${variant}`;
    let g = shapes.get(skey);
    if (!g) {
      const kit = new Kit();
      model.build(kit, variant);
      g = keep(kit.build());
      if (model.sways && g.getAttribute('position').count > 0) addSway(g, model.sways);
      shapes.set(skey, g);
    }
    if (g.getAttribute('position').count === 0) continue;
    const m = keep(new InstancedMesh(g, mat(model.sways ? 'sway' : 'plain', Boolean(model.glow)), list.length));
    list.forEach((p, i) => {
      const at = home(p);
      m.setMatrixAt(i, at);
      if (!standIns || !p.parts?.some((part) => BREAKS[part.kind])) return;
      // What can be ridden over has to fall. What turns, such as gulls about a post, flies on.
      if (!g.boundingBox) g.computeBoundingBox();
      standIns.instance(p, m, i, at);
      standIns.sizes.set(p, g.boundingBox!);
    });
    m.castShadow = true;
    m.computeBoundingSphere();
    const sphere = m.boundingSphere!;
    if (model.sways) sphere.radius += model.sways;
    meshes.push(m);
    culled.push({ mesh: m, centre: sphere.center.clone(), radius: sphere.radius, view: model.view ?? DEFAULT_VIEW });
  }

  const turnShapes = new Map<string, BufferGeometry>();
  for (const { name, model, list } of turnGroups.values()) {
    const t = model.turns!;
    let g = turnShapes.get(name);
    if (!g) {
      const kit = new Kit();
      t.build(kit);
      g = keep(kit.build());
      if (g.getAttribute('position').count > 0) addSpin(g, t);
      turnShapes.set(name, g);
    }
    if (g.getAttribute('position').count === 0) continue;
    const push = new Matrix4().makeTranslation(t.at[0], t.at[1], t.at[2]);
    const m = keep(new InstancedMesh(g, mat('turn', Boolean(model.glow)), list.length));
    list.forEach((p, i) => m.setMatrixAt(i, home(p).multiply(push)));
    m.computeBoundingSphere();
    const sphere = m.boundingSphere!;
    meshes.push(m);
    culled.push({ mesh: m, centre: sphere.center.clone(), radius: sphere.radius, view: model.view ?? DEFAULT_VIEW });
  }

  // ---- Waters ----
  const sheets: WaterSheet[] = [];
  for (const w of map.waters ?? []) {
    if (w.kind === 'lava') {
      const m = lavaMesh(w, look, shared);
      keep(m.geometry);
      keep(m.material as ShaderMaterial);
      meshes.push(m);
      continue;
    }
    const { region: r } = map, sea = w.kind === 'sea';
    const all = sea ? { level: w.level, x0: Math.min(w.x0, r.x0), x1: Math.max(w.x1, r.x1), z0: Math.min(w.z0, r.z0), z1: Math.max(w.z1, r.z1) } : w;
    const sheet = keep(waterSheet(all, WATERS[w.kind], look, shared, height, sea ? SEA_REACH : 0));
    sheets.push(sheet);
    meshes.push(sheet.mesh);
  }

  return {
    meshes,
    view(eye, detail) {
      for (const c of culled) c.mesh.visible = c.centre.distanceTo(eye) - c.radius < c.view * detail;
      // Clouds on the water only from High up, where things are drawn to their full distance.
      for (const s of sheets) s.extras(detail >= 1);
    },
    dispose() {
      for (const t of trash) t.dispose();
    },
  };
}
