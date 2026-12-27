/** Puts out a farm: buildings and machines in one mesh for each part of the map, animals that graze, water, and the crops. */
import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, Quaternion, ShaderMaterial, Vector2, Vector3, type Material, type Object3D,
} from 'three';
import type { Animal, MapDef, Prop } from '../contracts/map.ts';
import { createCrops, type Crops } from './crops.ts';
import { ANIMALS, blades, cattail, farmShape, WHEEL, windwheel, WIRES, type Habits } from './farm-models.ts';
import { Kit, type P3 } from './kit.ts';
import { decorate, type Shared } from './shade.ts';
import type { PlaceUniforms } from './terrain-material.ts';
import type { Look } from './theme.ts';

const PATCH = 130;

export interface FarmView extends Pick<Crops, 'view' | 'tread' | 'dispose'> { meshes: Object3D[] }

const LIT = 'float sunlit = 1.0;';
/** Paint and boards are never one even color. */
const WORN = ['#include <color_fragment>', `$&
  vec2 side_ = vec2( vWorld.x + vWorld.z * 0.73, vWorld.y );
  diffuseColor.rgb *= 0.74 + 0.36 * texture2D( uDetail, side_ * vec2( 0.55, 1.9 ) ).r + 0.18 * texture2D( uDetail, side_ * 0.31 ).b;`] as const;

/** Heads go down to graze and up to look about, tails swing. Whoever is ridden at steps aside. */
function beast(shared: Shared, h: Habits): MeshLambertMaterial {
  const [radius, rate, high] = h.round ?? [0, 0, 0];
  return decorate(new MeshLambertMaterial({ vertexColors: true }), shared, {
    key: 'beast', sunlight: LIT,
    uniforms: { uNeck: { value: new Vector2(...h.neck) }, uTail: { value: new Vector2(...h.tail) }, uGraze: { value: new Vector2(h.graze, h.pace) }, uRound: { value: new Vector3(radius, rate, high) } },
    vertexHead: 'uniform float uTime; uniform vec4 uClear; uniform vec2 uNeck; uniform vec2 uTail; uniform vec2 uGraze; uniform vec3 uRound;',
    vertex: [['#include <begin_vertex>', `$&
      vec3 home = instanceMatrix[3].xyz;
      float own = fract( home.x * 0.37 + home.z * 0.73 ) * 40.0;
      if ( uv.x > 0.5 && uv.x < 1.5 ) {
        // Mostly down; up now and then, and then it looks to one side.
        float down = smoothstep( -0.5, 0.0, sin( uTime * uGraze.y + own ) + 0.35 * sin( uTime * uGraze.y * 2.7 + own * 2.0 ) );
        float nods = uGraze.x * down + 0.05 * sin( uTime * 1.7 + own ), looks = ( 1.0 - down ) * 0.55 * sin( uTime * 0.6 + own * 3.0 );
        vec2 q = transformed.yz - uNeck;
        q = vec2( q.x * cos( nods ) - q.y * sin( nods ), q.x * sin( nods ) + q.y * cos( nods ) );
        transformed.x += q.y * sin( looks );
        transformed.yz = uNeck + vec2( q.x, q.y * cos( looks ) );
      } else if ( uv.x > 1.5 && uv.x < 2.5 ) {
        transformed.x += uv.y * ( uTail.x - 0.1 ) * 0.22 * sin( uTime * 2.2 + own ) * ( 0.5 + 0.5 * sin( uTime * 0.31 + own ) );
      } else if ( uv.x > 2.5 ) transformed.y += abs( position.x ) * 1.1 * sin( uTime * 26.0 + own );
      vec3 shift = vec3( 0.0 );
      if ( uRound.x > 0.0 ) {
        float a = uTime * uRound.y + own, c = cos( a ), s = sin( a );
        transformed.xz = vec2( c * transformed.x + s * transformed.z, c * transformed.z - s * transformed.x );
        shift = vec3( - c, 0.0, s ) * uRound.x * ( 1.0 + 0.3 * sin( a * 0.37 ) );
        shift.y = uRound.z * ( 1.0 + 0.35 * sin( uTime * 2.6 + own ) );
      }
      vec2 off = home.xz + shift.xz - uClear.xz;
      float near_ = max( 0.01, length( off ) );
      shift.xz += off / near_ * 2.2 * ( 1.0 - smoothstep( 0.8, 4.5, near_ ) );
      mat3 turned = mat3( instanceMatrix );
      transformed += transpose( turned ) * shift / dot( turned[0], turned[0] );`]],
  });
}

/** Water that carries the sky and the far bank; clear where it is shallow. Its edge is where the ground comes up through it. */
function pond(map: MapDef, look: Look, shared: Shared): Mesh {
  const { x, z, rx, rz, level } = map.farm!.pond, at: number[] = [], deep: number[] = [], index: number[] = [], n = 44;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const px = x + rx * 1.2 * ((2 * i) / n - 1), pz = z + rz * 1.2 * ((2 * j) / n - 1), k = j * (n + 1) + i;
    at.push(px, level, pz);
    deep.push(level - map.ground.height(px, pz));
    if (i < n && j < n) index.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setAttribute('deep', new BufferAttribute(new Float32Array(deep), 1));
  g.setIndex(index);
  const screen = (hex: number) => ({ value: new Color().setHex(hex, 'srgb-linear') });
  const water = new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      uTime: shared.uTime, uDetail: shared.uDetail, uSun: shared.uSun, uGlow: shared.uGlow, uRider: shared.uClear,
      uHorizon: screen(look.horizon), uZenith: screen(look.zenith), uTrees: screen(0x3d5a34), uHaze: { value: look.haze },
    },
    vertexShader: 'attribute float deep; varying vec3 vAt; varying float vDeep; void main() { vAt = position; vDeep = deep; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `
      varying vec3 vAt; varying float vDeep; uniform float uTime; uniform float uHaze; uniform sampler2D uDetail; uniform vec3 uSun; uniform vec3 uGlow; uniform vec4 uRider;
      uniform vec3 uHorizon; uniform vec3 uZenith; uniform vec3 uTrees;
      void main() {
        if ( vDeep < 0.0 ) discard;
        vec3 seen = vAt - cameraPosition; float far = length( seen ); seen /= far;
        vec2 a = texture2D( uDetail, vAt.xz / 9.0 + uTime * 0.008 ).rb, b = texture2D( uDetail, vAt.zx / 5.0 - uTime * 0.011 ).rb;
        vec2 tilt = ( a - b ) * 0.05;
        // Rings run out from whoever wades in.
        float to = distance( vAt.xz, uRider.xz );
        tilt += ( vAt.xz - uRider.xz ) / max( to, 0.1 ) * 0.16 * sin( to * 5.0 - uTime * 7.0 ) * exp( - to * 0.45 ) * ( 1.0 - smoothstep( 0.4, 1.1, uRider.y - vAt.y ) );
        vec3 up = reflect( seen, normalize( vec3( tilt.x, 1.0, tilt.y ) ) );
        vec3 sky = mix( uHorizon, uZenith, 1.0 - exp( - max( up.y, 0.0 ) * 3.0 ) );
        vec2 cloudAt = up.xz / ( max( up.y, 0.0 ) + 0.12 );
        sky = mix( sky, vec3( 0.97 ), smoothstep( 0.52, 0.72, texture2D( uDetail, cloudAt * 0.06 + uTime * 0.001, 2.0 ).b ) * 0.6 );
        // Corn and oaks upside down along the far side.
        float line = 0.09 + 0.1 * texture2D( uDetail, vec2( atan( up.x, up.z ) * 1.3, 0.3 ), 1.0 ).r;
        sky = mix( uTrees, sky, smoothstep( line - 0.03, line + 0.03, up.y ) );
        float mirror = 0.2 + 0.75 * pow( 1.0 - max( 0.0, - seen.y ), 2.5 );
        vec3 c = mix( vec3( 0.2, 0.24, 0.17 ), sky, mirror ) + uGlow * pow( max( 0.0, dot( up, uSun ) ), 240.0 ) * 0.8;
        gl_FragColor = vec4( mix( c, uHorizon, 1.0 - exp( - pow( far * uHaze, 1.35 ) ) ), smoothstep( 0.0, 0.16, vDeep ) * ( 0.72 + 0.26 * mirror ) );
      }`,
  });
  const m = new Mesh(g, water);
  m.renderOrder = 6;
  return m;
}

export function createFarm(map: MapDef, look: Look, shared: Shared, place: PlaceUniforms, height: (x: number, z: number) => number): FarmView {
  const farm = map.farm!, all = [...map.props, ...farm.far], meshes: Object3D[] = [], trash: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => (trash.push(x), x);
  const add = (m: Mesh, cast = true) => {
    m.castShadow = cast;
    meshes.push(m);
    keep(m.geometry);
    keep(m.material as Material);
  };
  const home = (p: Prop, up = 0) => new Matrix4().compose(new Vector3(p.x, height(p.x, p.z) + up, p.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), p.heading), new Vector3().setScalar(p.scale ?? 1));

  // ---- What stands still ----
  const paint = keep(decorate(new MeshLambertMaterial({ vertexColors: true }), shared, { key: 'farm', sunlight: LIT, fragment: [WORN] }));
  const kits = new Map<string, Kit>(), shapes = new Map<string, BufferGeometry>();
  const kitAt = (x: number, z: number) => {
    // Far off there is little of anything: larger squares.
    const inside = x > map.region.x0 && x < map.region.x1 && z > map.region.z0 && z < map.region.z1, size = inside ? PATCH : 900;
    const key = `${inside}|${Math.floor(x / size)}|${Math.floor(z / size)}`, kit = kits.get(key) ?? new Kit();
    kits.set(key, kit);
    return kit;
  };
  for (const p of all) {
    const key = `${p.kind}|${p.variant ?? 0}`;
    const shape = shapes.get(key) ?? farmShape(p.kind, p.variant ?? 0);
    if (!shape) continue;
    shapes.set(key, shape);
    kitAt(p.x, p.z).add(shape.clone(), home(p));
  }
  for (const s of shapes.values()) s.dispose();
  // Wires hang from pole to pole.
  const poles = map.props.filter((p) => p.kind === 'utility');
  poles.forEach((p, i) => {
    const q = poles[i + 1];
    if (!q || q.heading !== p.heading) return;
    for (const w of WIRES) {
      const [a, b] = [p, q].map((o) => new Vector3(...w).applyMatrix4(home(o))) as [Vector3, Vector3];
      const on = (t: number): P3 => [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - 3.2 * t * (1 - t), a.z + (b.z - a.z) * t];
      for (let k = 0; k < 6; k++) kitAt(p.x, p.z).color(0x2b2c2e).bar(on(k / 6), on((k + 1) / 6), 0.014, 0.014, 3, true);
    }
  });
  for (const [key, kit] of kits) {
    const m = new Mesh(kit.build(), paint);
    m.castShadow = key.startsWith('true');
    keep(m.geometry);
    meshes.push(m);
  }

  // ---- What the wind turns ----
  const spin = keep(decorate(new MeshLambertMaterial({ vertexColors: true }), shared, {
    key: 'spin', sunlight: LIT, vertexHead: 'uniform float uTime; attribute float rate;',
    vertex: [['#include <begin_vertex>', `$&
      float a = uTime * rate + instanceMatrix[3].x;
      transformed.xy = vec2( cos( a ) * transformed.x - sin( a ) * transformed.y, sin( a ) * transformed.x + cos( a ) * transformed.y );`]],
  }));
  for (const [kind, shape, { high, out, rate }] of [['windmill', windwheel, WHEEL.pump], ['turbine', blades, WHEEL.turbine]] as const) {
    const list = all.filter((p) => p.kind === kind);
    if (list.length === 0) continue;
    const g = keep(shape().build());
    g.setAttribute('rate', new BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(rate), 1));
    const m = keep(new InstancedMesh(g, spin, list.length)), push = new Matrix4().makeTranslation(0, high, out);
    list.forEach((p, i) => m.setMatrixAt(i, home(p).multiply(push)));
    m.computeBoundingSphere();
    meshes.push(m);
  }

  // ---- Animals and reeds ----
  for (const [kind, habits] of Object.entries(ANIMALS) as [Animal, Habits][]) {
    const material = keep(beast(shared, habits));
    for (let n = 0; n < habits.looks; n++) {
      const list = map.props.filter((p) => p.kind === kind && (p.variant ?? 0) % habits.looks === n);
      if (list.length === 0) continue;
      const m = keep(new InstancedMesh(keep(habits.build(n)), material, list.length));
      list.forEach((p, i) => m.setMatrixAt(i, home(p, kind === 'duck' ? farm.pond.level - height(p.x, p.z) : 0)));
      m.computeBoundingSphere();
      // They go in rounds, or step aside.
      m.boundingSphere!.radius += 9;
      m.castShadow = !habits.round;
      meshes.push(m);
    }
  }
  const reeds = map.props.filter((p) => p.kind === 'cattail');
  const bed = keep(new InstancedMesh(keep(cattail().build()), keep(decorate(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), shared, { key: 'farm', sunlight: LIT, fragment: [WORN] })), reeds.length));
  reeds.forEach((p, i) => bed.setMatrixAt(i, home(p)));
  bed.computeBoundingSphere();
  bed.castShadow = true;
  meshes.push(bed);

  add(pond(map, look, shared), false);
  const crops = createCrops(map, farm, shared, place, height);
  meshes.push(...crops.meshes);
  return {
    meshes, view: crops.view, tread: crops.tread,
    dispose() {
      crops.dispose();
      for (const t of trash) t.dispose();
    },
  };
}
