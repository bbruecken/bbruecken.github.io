/**
 * Draws what the tyres throw up and the marks they leave: one point cloud and
 * one ribbon, both from fixed pools. It only reads the ride, and rolls its own
 * dice, so it can have no part in what is ridden or recorded.
 */
import {
  BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Group, Mesh, Points, ShaderMaterial, Vector2,
  type PerspectiveCamera, type WebGLRenderer,
} from 'three';
import type { BikeSpec, BikeView, Ground, Surface, Vec3 } from '../contracts/bike.ts';
import { TICK_HZ } from '../contracts/sim.ts';
import { rotate, wrapAngle } from '../sim/math.ts';
import { createEmitter, type Stream, type Tones, type WheelInput } from './roost.ts';
import { buildTerrain } from './terrain.ts';

const POOL = 700;
const MARKS = 240;
/** Seconds a tyre mark lasts. */
const MARK_LIFE = 12;

interface Tyre { load: number; loadShare: number; slipAngle: number }

/** What it needs to see of a ride, or of a replay. */
export interface RoostSource {
  spec: BikeSpec;
  previous: { frontSpin: number; rearSpin: number };
  current: { frontSpin: number; rearSpin: number; origin: Vec3 };
  sim: { view: BikeView; tyres?: { front: Tyre; rear: Tyre } };
  tyres?: { front: Tyre; rear: Tyre };
  /** Front and rear, rad/s, where the two states are not one tick apart. */
  wheelSpeeds?: [number, number];
}

/** The terrain's own colours, read off a patch of each surface. */
export function groundTones(): Tones {
  const of = (surface: Surface) => {
    const patch = buildTerrain({ height: () => 0, surface: () => surface, normal: () => ({ x: 0, y: 1, z: 0 }) } as Ground,
      { x0: 0, x1: 8, z0: 0, z1: 8 });
    const mesh = patch.children[0] as Mesh;
    const c = mesh.geometry.getAttribute('color');
    mesh.geometry.dispose();
    // Stored linear; back to the sRGB numbers the shader writes out.
    const part = (v: number) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
    return (part(c.getX(0)) << 16) | (part(c.getY(0)) << 8) | part(c.getZ(0));
  };
  return { hardpack: of('hardpack'), loam: of('loam'), sand: of('sand'), mud: of('mud'), grass: of('grass') };
}

const attribute = (n: number, size: number) => new BufferAttribute(new Float32Array(n * size), size).setUsage(DynamicDrawUsage);

export function createRoost(tones: Tones = groundTones()) {
  // ---- Debris ----
  const position = attribute(POOL, 3);
  const colour = attribute(POOL, 3);
  /** size, alpha, softness. */
  const look = attribute(POOL, 3);
  const velocity = new Float32Array(POOL * 3);
  const age = new Float32Array(POOL);
  const life = new Float32Array(POOL);
  const floor = new Float32Array(POOL);
  const gravity = new Float32Array(POOL);
  const drag = new Float32Array(POOL);
  const grow = new Float32Array(POOL);
  const size = new Float32Array(POOL);
  const alpha = new Float32Array(POOL);

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('tint', colour);
  geometry.setAttribute('look', look);
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { scale: { value: 700 } },
    vertexShader: `
      attribute vec3 tint; attribute vec3 look; uniform float scale;
      varying vec3 vTint; varying float vAlpha; varying float vSoft;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vTint = tint; vSoft = look.z;
        // Thinned out close to the camera, so it never hides the way ahead.
        vAlpha = look.y * smoothstep(1.6, 4.0, -p.z);
        gl_PointSize = min(90.0, look.x * scale / max(0.1, -p.z));
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 vTint; varying float vAlpha; varying float vSoft;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float a = vAlpha * mix(1.0 - smoothstep(0.75, 1.0, r), max(0.0, 1.0 - r * r), vSoft);
        if (a < 0.01) discard;
        gl_FragColor = vec4(vTint, a);
      }`,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  const bufferSize = new Vector2();
  points.onBeforeRender = (renderer: WebGLRenderer, _scene, camera) => {
    renderer.getDrawingBufferSize(bufferSize);
    material.uniforms.scale!.value = bufferSize.y * 0.5 * (camera as PerspectiveCamera).projectionMatrix.elements[5]!;
  };

  // ---- Tyre marks: a ring of short quads ----
  const markAt = attribute(MARKS * 4, 3);
  /** When it was laid, and how dark. */
  const markInfo = attribute(MARKS * 4, 2);
  const marks = new BufferGeometry();
  marks.setAttribute('position', markAt);
  marks.setAttribute('info', markInfo);
  const index: number[] = [];
  for (let i = 0; i < MARKS; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
  marks.setIndex(index);
  const markMaterial = new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2,
    uniforms: { now: { value: 0 } },
    vertexShader: `
      attribute vec2 info; uniform float now; varying float vAlpha;
      void main() {
        vAlpha = info.y * clamp(1.0 - (now - info.x) / ${MARK_LIFE.toFixed(1)}, 0.0, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying float vAlpha;
      void main() { gl_FragColor = vec4(0.08, 0.06, 0.04, vAlpha); }`,
  });
  const ribbon = new Mesh(marks, markMaterial);
  ribbon.frustumCulled = false;

  const group = new Group();
  group.add(ribbon, points);

  // ---- State ----
  let seed = 1;
  const random = () => (seed = (Math.imul(seed, 48271) >>> 0) % 2147483647 || 1) / 2147483647;
  const emitters = [createEmitter(tones, 0.55), createEmitter(tones)] as const;
  const wheel = (): WheelInput => ({ omega: 0, radius: 0.33, along: 0, across: 0, load: 1, grounded: false, surface: 'loam' });
  const inputs = [wheel(), wheel()] as const;
  const owed = [[0, 0], [0, 0]];
  const last: ({ x: number; z: number } | null)[] = [null, null];
  let next = 0;
  let nextMark = 0;
  let now = 0;
  let alive = 0;
  const shown = [0, 0];

  function clear(): void {
    age.fill(0);
    life.fill(0);
    look.array.fill(0);
    markInfo.array.fill(0);
    look.needsUpdate = markInfo.needsUpdate = true;
    emitters.forEach((e) => e.reset());
    last.fill(null);
    alive = shown[0] = shown[1] = 0;
  }

  function spawn(s: Stream, x: number, y: number, z: number, fx: number, fz: number, dt: number): void {
    const i = next;
    next = (next + 1) % POOL;
    const wobble = () => (random() - 0.5) * 2 * s.spread;
    const speed = Math.hypot(s.back, s.right, s.up);
    const back = s.back + wobble() * speed * 0.5;
    // Right of a bike heading (fx, fz) is (-fz, fx), since +X is the rider's left.
    const right = s.right + wobble() * speed * 0.6;
    const ahead = random() * dt;
    velocity[i * 3] = -fx * back - fz * right;
    velocity[i * 3 + 1] = Math.max(0.2, s.up * (1 + wobble()));
    velocity[i * 3 + 2] = -fz * back + fx * right;
    position.setXYZ(i, x + (random() - 0.5) * 0.14 + velocity[i * 3]! * ahead, y + 0.05,
      z + (random() - 0.5) * 0.14 + velocity[i * 3 + 2]! * ahead);
    const c = random() < 0.3 ? s.speck : s.colour;
    colour.setXYZ(i, ((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255);
    age[i] = 0;
    life[i] = s.life * (0.6 + 0.8 * random());
    floor[i] = y;
    gravity[i] = s.gravity;
    drag[i] = s.drag;
    grow[i] = s.grow;
    size[i] = s.size * (0.6 + 0.8 * random());
    alpha[i] = s.alpha;
    look.setXYZ(i, size[i]!, s.alpha, s.soft);
  }

  function move(dt: number): void {
    alive = 0;
    for (let i = 0; i < POOL; i++) {
      if (age[i]! >= life[i]!) continue;
      age[i]! += dt;
      if (age[i]! >= life[i]!) {
        look.setY(i, 0);
        continue;
      }
      alive++;
      const slow = Math.max(0, 1 - drag[i]! * dt);
      velocity[i * 3]! *= slow;
      velocity[i * 3 + 2]! *= slow;
      velocity[i * 3 + 1] = velocity[i * 3 + 1]! * slow - gravity[i]! * dt;
      let y = position.getY(i) + velocity[i * 3 + 1]! * dt;
      // Lands and lies there. The ground where it left is near enough over a second.
      if (y < floor[i]!) {
        y = floor[i]!;
        velocity[i * 3] = velocity[i * 3 + 1] = velocity[i * 3 + 2] = 0;
      }
      position.setXYZ(i, position.getX(i) + velocity[i * 3]! * dt, y, position.getZ(i) + velocity[i * 3 + 2]! * dt);
      size[i]! += grow[i]! * dt;
      look.setX(i, size[i]!);
      look.setY(i, alpha[i]! * Math.min(1, (1 - age[i]! / life[i]!) * 2.5));
    }
    position.needsUpdate = colour.needsUpdate = look.needsUpdate = true;
  }

  function mark(end: number, x: number, z: number, fx: number, fz: number, ground: Ground, dark: number): void {
    const from = last[end];
    if (dark < 0.08) {
      last[end] = null;
      return;
    }
    if (from && Math.hypot(x - from.x, z - from.z) < 0.25) return;
    // Standing still there is no track to join up: leave a short scuff.
    const a = from && Math.hypot(x - from.x, z - from.z) < 2 ? from : { x: x - fx * 0.35, z: z - fz * 0.35 };
    const dx = x - a.x, dz = z - a.z;
    const length = Math.hypot(dx, dz) || 1;
    const wx = (-dz / length) * 0.07, wz = (dx / length) * 0.07;
    const v = nextMark * 4;
    for (const [n, px, pz] of [[0, a.x + wx, a.z + wz], [1, a.x - wx, a.z - wz], [2, x + wx, z + wz], [3, x - wx, z - wz]] as const) {
      markAt.setXYZ(v + n, px, ground.height(px, pz) + 0.015, pz);
      markInfo.setXY(v + n, now, 0.2 + 0.55 * dark);
    }
    nextMark = (nextMark + 1) % MARKS;
    markAt.needsUpdate = markInfo.needsUpdate = true;
    last[end] = { x, z };
  }

  const api = {
    group,
    /** Turned off, nothing is drawn or worked out. */
    set on(value: boolean) {
      group.visible = value;
      if (!value) clear();
    },
    get on() { return group.visible; },
    /** For tests and the console. */
    get state() { return { alive, front: shown[0]!, rear: shown[1]! }; },
    clear,
    /** `dt` of 0 (paused) leaves everything where it is. */
    update(src: RoostSource, ground: Ground, dt: number): void {
      if (!group.visible || !(dt > 0)) return;
      now += dt;
      markMaterial.uniforms.now!.value = now;
      move(dt);
      const view = src.sim.view;
      const f = rotate(view.orientation, { x: 0, y: 0, z: 1 });
      const flat = Math.hypot(f.x, f.z) || 1;
      const fx = f.x / flat, fz = f.z / flat;
      const speed = view.velocity.x * fx + view.velocity.z * fz;
      const side = -view.velocity.x * fz + view.velocity.z * fx;
      const tyres = src.tyres ?? src.sim.tyres;
      for (const end of [0, 1] as const) {
        const front = end === 0;
        const part = front ? src.spec.front : src.spec.rear;
        const z = src.spec.wheelbase * ((front ? 1 : 0) - src.spec.comForward);
        const at = rotate(view.orientation, { x: 0, y: 0, z });
        const x = src.current.origin.x + at.x, cz = src.current.origin.z + at.z;
        const input = inputs[end];
        input.omega = src.wheelSpeeds?.[end] ?? wrapAngle(front
          ? src.current.frontSpin - src.previous.frontSpin : src.current.rearSpin - src.previous.rearSpin) * TICK_HZ;
        input.radius = part.wheel.radius;
        input.along = front ? speed * Math.cos(view.steerAngle) : speed;
        input.across = side;
        input.load = tyres?.[front ? 'front' : 'rear'].loadShare ?? 1;
        input.grounded = (front ? view.front.grounded : view.rear.grounded) && !view.crashed;
        input.surface = ground.surface(x, cz);
        const e = emitters[end].update(input, dt);
        shown[end] = e.intensity;
        const y = ground.height(x, cz);
        for (const [k, s] of [e.clods, e.dust].entries()) {
          let n = owed[end]![k]! + s.rate * dt;
          for (; n >= 1; n--) spawn(s, x, y, cz, fx, fz, dt);
          owed[end]![k] = n;
        }
        mark(end, x, cz, fx, fz, ground, input.grounded ? e.intensity : 0);
      }
    },
  };
  return api;
}
export type Roost = ReturnType<typeof createRoost>;
