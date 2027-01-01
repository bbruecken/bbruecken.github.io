/**
 * Draws what the tyres throw up and the tracks they leave: one cloud of points
 * and one ribbon, both from fixed pools, for every rider in sight. It only
 * reads the ride, and rolls its own dice, so it can have no part in what is
 * ridden or recorded.
 */
import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Group, Mesh, Points, ShaderMaterial, Vector2,
  type PerspectiveCamera, type WebGLRenderer,
} from 'three';
import type { BikeSpec, BikeView, Ground, Quat, Surface, Vec3 } from '../contracts/bike.ts';
import { TICK_HZ } from '../contracts/sim.ts';
import { rotate, wrapAngle } from '../sim/math.ts';
import { TUNING } from '../sim/tuning.ts';
import { createEmitter, createSplash, DROP, shade, type Stream, type Tones, type WheelInput, skid } from './roost.ts';
import type { Fire } from './exhaust.ts';
import { createShared, type Shared } from './shade.ts';
import { LOOKS, tonesOf, type Look } from './theme.ts';
import { createTumbleDust, newTrail, type Trail } from './tumble-dust.ts';
import { under } from './under.ts';
import { wakeOf } from './water.ts';

const POOL = 1100;
const MARKS = 700;
/** Seconds a tyre mark lasts. */
const MARK_LIFE = 40;
/** How dark a rolling tyre's own print is where the ground is soft, before any slip. */
const PRINT: Record<Surface, number> = { hardpack: 0, loam: 0.3, sand: 0.34, mud: 0.42, grass: 0, concrete: 0 };

/** Fine dust a rolling tyre lifts off dry ground at speed, puffs a second: a thin veil that hangs behind, never the thick spray of a slip. */
const WAKE: Record<Surface, number> = { hardpack: 70, loam: 42, sand: 80, mud: 0, grass: 8, concrete: 0 };

/**
 * What a tyre that holds tears out of the ground as it drives, brakes or turns the bike, at a full g: lumps and puffs a
 * second. It flies against the push, so out of a corner to the outside.
 */
const DUG: Record<Surface, readonly [clods: number, dust: number]> = {
  hardpack: [130, 70], loam: [270, 36], sand: [170, 90], mud: [210, 0], grass: [140, 10], concrete: [0, 9],
};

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

/** One bike for one frame, in the few numbers the spray needs. */
export interface SprayBody {
  spec: BikeSpec;
  /** On the ground under the resting bike. */
  origin: Vec3;
  orientation: Quat;
  velocity: Vec3;
  steer: number;
  /** Front then rear: wheel spin, rad/s; load as a share of that at rest; touching the ground. */
  omega: [number, number];
  load: [number, number];
  grounded: [boolean, boolean];
  crashed: boolean;
  /** How far the body hangs out to the left, -1 to 1. */
  hang?: number;
}

/** Dust in the air is the ground's colour, washed out. */
const pale = (hex: number, by: number) => [16, 8, 0].reduce((sum, at) => sum | (Math.round(((hex >> at) & 255) * (1 - by) + 228 * by) << at), 0);

const attribute = (n: number, size: number) => new BufferAttribute(new Float32Array(n * size), size).setUsage(DynamicDrawUsage);

/** A wheel this deep in water throws that up instead of dirt, m. */
const WET = 0.03;

const LIT = `
  uniform vec3 uSunLight; uniform vec3 uSkyLight; uniform vec3 uGroundLight;
`;

export function createRoost(tones: Tones = tonesOf(LOOKS.training), shared: Shared = createShared()) {
  // ---- Debris ----
  const position = attribute(POOL, 3);
  const colour = attribute(POOL, 3);
  /** size, alpha, softness, and a number that sets its shape and turn. */
  const look = attribute(POOL, 4);
  const velocity = new Float32Array(POOL * 3);
  const age = new Float32Array(POOL);
  const life = new Float32Array(POOL);
  const floor = new Float32Array(POOL);
  const gravity = new Float32Array(POOL);
  const drag = new Float32Array(POOL);
  const grow = new Float32Array(POOL);
  const size = new Float32Array(POOL);
  const alpha = new Float32Array(POOL);

  const light = { uSunLight: { value: new Color(2, 1.9, 1.7) }, uSkyLight: { value: new Color(0.5, 0.6, 0.75) }, uGroundLight: { value: new Color(0.3, 0.25, 0.2) } };
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('tint', colour);
  geometry.setAttribute('look', look);
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { scale: { value: 700 }, uNear: { value: 5 }, uSoft: { value: 0 }, uSun: shared.uSun, uDetail: shared.uDetail, ...light },
    vertexShader: `
      attribute vec3 tint; attribute vec4 look; uniform float scale; uniform float uNear; uniform float uSoft;
      varying vec3 vTint; varying float vAlpha; varying float vSoft; varying float vShape;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vTint = tint; vSoft = look.z; vShape = look.w;
        // Thinned out close to the camera, and dust in front of the bike more so:
        // it must never hide the bike or the way ahead.
        vAlpha = look.y * smoothstep(1.6, 4.0, -p.z) * mix(1.0, smoothstep(uNear * 0.45, uNear + 0.2, -p.z) * 0.6 + 0.4, look.z);
        gl_PointSize = min(220.0, look.x * scale / max(0.1, -p.z));
        // A puff that would cover much of the view is mostly air, and one that is not seen at all is not drawn.
        vAlpha *= mix( 1.0, 1.0 - 0.75 * smoothstep( 0.12, 0.4, look.x / max( 0.1, -p.z ) ), look.z );
        gl_Position = projectionMatrix * p;
        if ( vAlpha < 0.012 ) { gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); gl_PointSize = 1.0; return; }
        // A puff is as deep as it is wide: held against the ground at its front, not cut off along its middle.
        float ahead = uSoft * vSoft * min( 0.8, look.x * 0.6 );
        if ( ahead > 0.0 && -p.z > ahead + 0.5 ) { vec4 q = projectionMatrix * ( p + vec4( 0.0, 0.0, ahead, 0.0 ) ); gl_Position.z = q.z / q.w * gl_Position.w; }
      }`,
    fragmentShader: `
      varying vec3 vTint; varying float vAlpha; varying float vSoft; varying float vShape;
      uniform sampler2D uDetail; uniform vec3 uSun; uniform float uSoft;
      ${LIT}
      void main() {
        vec2 q = (gl_PointCoord - 0.5) * 2.0;
        float r = length(q);
        float turn = atan(q.y, q.x) + vShape * 40.0;
        // Lumps have ragged outlines; puffs are torn by the noise.
        float ragged = r * (1.0 + 0.2 * sin(turn * 3.0) + 0.13 * sin(turn * 5.0 + vShape * 9.0));
        float hard = 1.0 - smoothstep(0.7, 0.86, ragged);
        // Drops of water are round and bright in the middle.
        if ( vSoft > 0.25 && vSoft < 0.35 ) hard = 1.0 - smoothstep( 0.15, 1.0, r );
        float torn = texture2D(uDetail, q * 0.11 + vec2(vShape * 7.3, vShape * 3.1)).b;
        float puff = max(0.0, 1.0 - r * r);
        puff *= smoothstep(0.1, 0.75, puff * 0.55 + torn * 0.6);
        float a = vAlpha * mix(hard, puff, vSoft);
        // Thins out towards the ground instead of being cut off by it.
        a *= mix( 1.0, smoothstep( 0.95, 0.4, gl_PointCoord.y ) * 1.35, uSoft * vSoft );
        if (a < 0.01) discard;
        // As round as it looks: lit from the sun's side.
        vec3 n = normalize(vec3(q.x, -q.y, sqrt(max(0.05, 1.0 - r * r))));
        vec3 sun = normalize((viewMatrix * vec4(uSun, 0.0)).xyz);
        float lit = mix(max(0.0, dot(n, sun)), 0.5 + 0.3 * dot(n, sun), vSoft);
        // Dust glows when the sun is behind it.
        lit += vSoft * 0.9 * pow(max(0.0, -sun.z), 4.0);
        vec3 c = vTint * (uSunLight * lit + mix(uGroundLight, uSkyLight, 0.5 + 0.5 * dot(n, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz))) * 0.3183;
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 20;
  const bufferSize = new Vector2();
  points.onBeforeRender = (renderer: WebGLRenderer, _scene, camera) => {
    renderer.getDrawingBufferSize(bufferSize);
    material.uniforms.scale!.value = bufferSize.y * 0.5 * (camera as PerspectiveCamera).projectionMatrix.elements[5]!;
  };

  // ---- Tyre marks: a ring of short quads ----
  const markAt = attribute(MARKS * 4, 3);
  /** When it was laid, how dark, distance along, and side. */
  const markInfo = attribute(MARKS * 4, 4);
  const markTint = attribute(MARKS * 4, 3);
  const marks = new BufferGeometry();
  marks.setAttribute('position', markAt);
  marks.setAttribute('info', markInfo);
  marks.setAttribute('tint', markTint);
  const index: number[] = [];
  for (let i = 0; i < MARKS; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
  marks.setIndex(index);
  const markMaterial = new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { now: { value: 0 }, ...light },
    vertexShader: `
      attribute vec4 info; attribute vec3 tint; uniform float now; varying float vAlpha; varying vec3 vTint; varying vec2 vAt;
      void main() {
        vAlpha = info.y * clamp((1.0 - (now - info.x) / ${MARK_LIFE.toFixed(1)}) * 3.0, 0.0, 1.0);
        vTint = tint; vAt = info.zw;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying float vAlpha; varying vec3 vTint; varying vec2 vAt;
      ${LIT}
      void main() {
        float side = abs(vAt.y);
        // The print of the knobs: rows in the middle, set back at the shoulders.
        float row = fract(vAt.x * 17.0 + step(0.45, side) * 0.5);
        float knob = vAt.x < 0.0 ? 0.5 + 0.28 * sin(vAt.y * 9.0 + 1.3 * sin(vAt.x * 2.1)) + 0.22 * sin(vAt.y * 23.0 + 2.0 * sin(vAt.x * 1.3)) : smoothstep(0.1, 0.25, row) * (1.0 - smoothstep(0.6, 0.75, row));
        knob = mix(knob, 0.6, smoothstep(0.006, 0.03, fwidth(vAt.x)));
        // A scrape is streaks that fade out sideways.
        float edge = 1.0 - smoothstep(vAt.x < 0.0 ? 0.2 : 0.75, 1.0, side);
        float ridge = step(0.0, vAt.x) * smoothstep(0.7, 0.85, side) * (1.0 - smoothstep(0.88, 1.0, side));
        vec3 c = vTint * mix(1.0, 3.0, ridge) * (uSunLight * 0.35 + uSkyLight * 0.7) * 0.3183;
        gl_FragColor = vec4(c, vAlpha * (edge * (0.45 + 0.55 * knob) + ridge * 0.35));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const ribbon = new Mesh(marks, markMaterial);
  ribbon.frustumCulled = false;
  ribbon.renderOrder = 1;

  const group = new Group();
  group.add(ribbon, points);

  // ---- State ----
  let seed = 1;
  const random = () => (seed = (Math.imul(seed, 48271) >>> 0) % 2147483647 || 1) / 2147483647;
  let next = 0;
  let nextMark = 0;
  let marksFrom = -1;
  let now = 0;
  let alive = 0;
  let share = 1;
  const wake = wakeOf(shared);
  /** How high water stands over a spot, or null. */
  let water: (x: number, z: number) => number | null = () => null;
  let colours = tones;
  const paint = new Color();

  function spawn(s: Stream, x: number, y: number, z: number, fx: number, fz: number, dt: number, glow = 1): void {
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
    paint.setHex(c).multiplyScalar((0.8 + 0.4 * random()) * glow);
    colour.setXYZ(i, paint.r, paint.g, paint.b);
    age[i] = 0;
    life[i] = s.life * (0.6 + 0.8 * random());
    floor[i] = y;
    gravity[i] = s.gravity;
    drag[i] = s.drag;
    grow[i] = s.grow;
    // Mostly crumbs with a few real lumps among them.
    size[i] = s.size * (s.soft > 0.5 ? 0.6 + 0.8 * random() : 0.4 + 1.1 * random() ** 2);
    alpha[i] = s.alpha;
    look.setXYZW(i, size[i]!, s.alpha, s.soft, random());
  }

  function move(dt: number): void {
    alive = 0;
    // A light breeze carries dust off to the side.
    const wind = 0.5 + 0.3 * Math.sin(now * 0.3);
    for (let i = 0; i < POOL; i++) {
      if (age[i]! >= life[i]!) continue;
      age[i]! += dt;
      if (age[i]! >= life[i]!) {
        look.setY(i, 0);
        continue;
      }
      alive++;
      const slow = Math.max(0, 1 - drag[i]! * dt);
      const soft = look.getZ(i) > 0.5;
      velocity[i * 3]! *= slow;
      velocity[i * 3 + 2]! *= slow;
      if (soft) velocity[i * 3]! += wind * dt;
      velocity[i * 3 + 1] = velocity[i * 3 + 1]! * slow - gravity[i]! * dt;
      let y = position.getY(i) + velocity[i * 3 + 1]! * dt;
      // Lands and lies there. The ground where it left is near enough over a second.
      const lowest = floor[i]! + (soft ? size[i]! * 0.22 : 0);
      if (y < lowest) {
        y = lowest;
        velocity[i * 3 + 1] = 0;
        if (!soft) velocity[i * 3] = velocity[i * 3 + 2] = 0;
        // A drop is gone once it is back in the water.
        if (Math.abs(look.getZ(i) - DROP) < 0.01) life[i] = Math.min(life[i]!, age[i]! + 0.07);
      }
      position.setXYZ(i, position.getX(i) + velocity[i * 3]! * dt, y, position.getZ(i) + velocity[i * 3 + 2]! * dt);
      size[i]! += grow[i]! * dt;
      look.setX(i, size[i]!);
      const left = 1 - age[i]! / life[i]!;
      look.setY(i, alpha[i]! * (soft ? Math.min(1, age[i]! * 9) * left : Math.min(1, left * 2.5)));
    }
    position.needsUpdate = colour.needsUpdate = look.needsUpdate = true;
  }

  /** One more piece of a track: `x`, `z` is where it has come to. `way` -1 marks a scrape, not a print. */
  function lay(t: Trail, x: number, z: number, ground: Ground, dark: number, tint: number, wide: number, way: number): void {
    if (dark < 0.08) {
      t.on = false;
      return;
    }
    const dx = x - t.x, dz = z - t.z, length = Math.hypot(dx, dz);
    if (t.on && length < 0.3) return;
    if (!t.on || length > 2.5) {
      // The first point only starts the track.
      t.on = true;
      t.x = t.lx = t.rx = x;
      t.z = t.lz = t.rz = z;
      if (way < 0) t.far = -0.01;
      return;
    }
    const wx = (-dz / length) * wide, wz = (dx / length) * wide;
    const first = t.lx === t.rx && t.lz === t.rz;
    const v = nextMark * 4;
    paint.setHex(tint);
    const level = ground.height(x, z);
    const corner = (n: number, px: number, pz: number, far: number, side: number) => {
      // Half a tyre over the edge of a ledge: the track stays up there.
      const h = ground.height(px, pz);
      markAt.setXYZ(v + n, px, (Math.abs(h - level) > 0.25 ? level : h) + 0.012, pz);
      markInfo.setXYZW(v + n, now, dark, far, side);
      markTint.setXYZ(v + n, paint.r, paint.g, paint.b);
    };
    corner(0, first ? t.x + wx : t.lx, first ? t.z + wz : t.lz, t.far, 1);
    corner(1, first ? t.x - wx : t.rx, first ? t.z - wz : t.rz, t.far, -1);
    t.far += length * way;
    corner(2, x + wx, z + wz, t.far, 1);
    corner(3, x - wx, z - wz, t.far, -1);
    t.x = x;
    t.z = z;
    t.lx = x + wx;
    t.lz = z + wz;
    t.rx = x - wx;
    t.rz = z - wz;
    if (marksFrom < 0) marksFrom = nextMark;
    nextMark = (nextMark + 1) % MARKS;
  }

  /** What one bike throws up and leaves behind it. */
  function createSource() {
    const emitters = [createEmitter(colours, 0.55), createEmitter(colours)] as const;
    const wheel = (): WheelInput => ({ omega: 0, radius: 0.33, along: 0, across: 0, load: 1, grounded: false, surface: 'loam' });
    const inputs = [wheel(), wheel()] as const;
    const owed = [[0, 0], [0, 0]];
    const splashes = [createSplash(true), createSplash(false)] as const, splashed = [[0, 0], [0, 0]];
    /** How deep each wheel is in water, m. */
    const deep = [0, 0], behind = wake.trail();
    /** Last point of each track, its two edges, and how far along it is. */
    const trail = [newTrail(), newTrail()];
    /** Where each wheel last pressed into the ground. */
    const rolled = [0, 1].map(() => ({ on: false, x: 0, z: 0 }));
    const shown = [0, 0];
    /** How much each wheel skids on concrete, smoothed. */
    const rubbed = [0, 0];
    let aloft = 0, falling = 0;
    let lifted = 0, lumps = 0, puffs = 0;
    /** Velocity in the last frame, and the push the bike is getting, m/s², smoothed. */
    let vx = 0, vz = 0, px = 0, pz = 0, moving = false;
    const torn: Stream = { rate: 0, back: 0, right: 0, up: 0, spread: 0.45, size: 0.08, grow: 0, life: 0.75, gravity: 9.8, drag: 0.5, alpha: 1, soft: 0, colour: 0, speck: 0 };
    const veil: Stream = { rate: 0, back: 0, right: 0, up: 0.45, spread: 0.7, size: 0.6, grow: 0.8, life: 2.4, gravity: 0.03, drag: 1.5, alpha: 0.6, soft: 1, colour: 0, speck: 0 };
    const puff: Stream = { rate: 0, back: 0, right: 0, up: 0, spread: 0.6, size: 0.4, grow: 1, life: 1, gravity: 0.3, drag: 2.4, alpha: 0.4, soft: 1, colour: 0, speck: 0 };

    const source = {
      shown,
      surfaces: ['loam', 'loam'] as [Surface, Surface],
      grounded: [false, false] as [boolean, boolean],
      /** Strength of a landing this frame, 0 to 1. */
      landing: 0,
      speed: 0,
      /** How right the body is for the turn the bike is in, 0 to 1. */
      poised: 0,
      reset(): void {
        moving = false;
        px = pz = source.poised = 0;
        emitters.forEach((e) => e.reset());
        trail.forEach((t) => (t.on = false));
        rolled.forEach((t) => (t.on = false));
        owed.forEach((o) => o.fill(0));
        shown[0] = shown[1] = rubbed[0] = rubbed[1] = aloft = falling = source.landing = 0;
        deep.fill(0);
        behind.stop();
      },
      retone(): void {
        emitters.forEach((e) => e.retone(colours));
      },
      /** `much` thins the spray of bikes far away; 0 works everything out and draws nothing. */
      step(b: SprayBody, bare: Ground, dt: number, much = 1): void {
        const f = rotate(b.orientation, { x: 0, y: 0, z: 1 });
        const flat = Math.hypot(f.x, f.z) || 1;
        const fx = f.x / flat, fz = f.z / flat;
        const speed = b.velocity.x * fx + b.velocity.z * fz;
        const side = -b.velocity.x * fz + b.velocity.z * fx;
        source.speed = speed;
        source.landing = 0;
        for (const end of [0, 1] as const) {
          const front = end === 0;
          const z = b.spec.wheelbase * ((front ? 1 : 0) - b.spec.comForward);
          const at = rotate(b.orientation, { x: 0, y: 0, z });
          const x = b.origin.x + at.x, cz = b.origin.z + at.z;
          const input = inputs[end];
          const ground = under(bare, b.origin.y + at.y);
          input.omega = b.omega[end];
          input.radius = (front ? b.spec.front : b.spec.rear).wheel.radius;
          input.along = front ? speed * Math.cos(b.steer) : speed;
          input.across = side;
          input.load = b.load[end];
          input.grounded = b.grounded[end] && !b.crashed;
          input.surface = ground.surface(x, cz);
          source.surfaces[end] = input.surface;
          source.grounded[end] = input.grounded;
          const e = emitters[end].update(input, dt);
          shown[end] = e.intensity;
          const last = rolled[end]!, moved = Math.hypot(x - last.x, cz - last.z);
          if (!input.grounded || !last.on || moved > 0.35) {
            // Spinning wheels dig; rolling ones only press.
            if (input.grounded && last.on && moved < 4 && input.surface !== 'concrete') api.onRoll?.(last.x, last.z, x, cz, (front ? 0.07 : 0.11) + 0.2 * Math.min(1, e.intensity));
            last.on = input.grounded;
            last.x = x;
            last.z = cz;
          }
          if (much <= 0) continue;
          const level = water(x, cz);
          deep[end] = level === null ? 0 : level - b.origin.y - at.y;
          if (deep[end]! > WET) {
            const s = splashes[end](input, deep[end]!);
            for (const k of [0, 1] as const) {
              const kind = k ? s.mist : s.drops, aside = kind.right;
              let n = splashed[end]![k]! + kind.rate * dt * much * share;
              for (; n >= 1; n--) {
                kind.right = (random() < 0.5 ? -1 : 1) * aside;
                spawn(kind, x, level!, cz, fx, fz, dt);
              }
              kind.right = aside;
              splashed[end]![k] = n;
            }
            trail[end]!.on = false;
            continue;
          }
          const y = ground.height(x, cz);
          for (let k = 0; k < 2; k++) {
            const s = k ? e.dust : e.clods;
            let n = owed[end]![k]! + s.rate * dt * much * share;
            for (; n >= 1; n--) spawn(s, x, y, cz, fx, fz, dt);
            owed[end]![k] = n;
          }
          const print = PRINT[input.surface] * Math.min(1, 0.4 + Math.abs(speed) / 6) * (Math.abs(speed) > 0.5 ? 1 : 0);
          const hard = input.surface === 'concrete', rub = hard ? skid(input) : 0;
          rubbed[end] = input.grounded ? rubbed[end]! + (rub - rubbed[end]!) * (1 - Math.exp(-dt * 25)) : 0;
          const slid = hard ? (rubbed[end]! > 0.15 ? 0.2 + 0.6 * rubbed[end]! : 0) : e.intensity > 0.05 ? 0.2 + 0.6 * e.intensity : 0;
          lay(trail[end]!, x, cz, ground, input.grounded ? Math.max(print, slid) : 0,
            shade(colours[input.surface], 0.52), end ? 0.068 : 0.052, 1);
        }
        const wet = much > 0 && deep[1]! > WET;
        if (much > 0 && (wet || deep[0]! > WET)) {
          const end = wet ? 1 : 0, at = rotate(b.orientation, { x: 0, y: 0, z: b.spec.wheelbase * ((end ? 0 : 1) - b.spec.comForward) });
          const x = b.origin.x + at.x, z = b.origin.z + at.z, pace = Math.hypot(b.velocity.x, b.velocity.z);
          behind.run(x, z, Math.min(1, 0.3 + pace / 9) * Math.min(1, deep[end]! / 0.15));
        } else behind.stop();
        const fast = Math.min(1, Math.max(0, (Math.abs(speed) - 4) / 12));
        if (much > 0 && !wet && fast > 0 && source.grounded[1]) {
          const surface = source.surfaces[1], at = rotate(b.orientation, { x: 0, y: 0, z: -b.spec.wheelbase * b.spec.comForward });
          const x = b.origin.x + at.x, z = b.origin.z + at.z;
          for (lifted += WAKE[surface] * fast * dt * much * share; lifted >= 1; lifted--) {
            veil.colour = pale(colours[surface], 0.3);
            veil.speck = pale(colours[surface], 0.45);
            veil.size = 0.35 + 0.6 * random();
            veil.back = -speed * 0.12;
            // To either side, so that it opens out and leaves the way ahead clear.
            veil.right = (random() < 0.5 ? -1 : 1) * (0.3 + 2.4 * random());
            spawn(veil, x, under(bare, b.origin.y + at.y).height(x, z), z, fx, fz, dt);
          }
        }
        const ease = 1 - Math.exp(-dt * 12), held = moving && !b.crashed;
        px += ((held && b.grounded[1] ? (b.velocity.x - vx) / dt : 0) - px) * ease;
        pz += ((held && b.grounded[1] ? (b.velocity.z - vz) / dt : 0) - pz) * ease;
        vx = b.velocity.x;
        vz = b.velocity.z;
        moving = true;
        // In g, along the bike and to its left.
        const along = (px * fx + pz * fz) / 9.8, left = (px * fz - pz * fx) / 9.8, push = Math.hypot(along, left);
        // The right side is the riding's own: one side on the flat, the inside in a berm.
        const C = TUNING.corner, lies = bare.normal(b.origin.x, b.origin.z);
        const bank = Math.atan2((lies.x * fz - lies.z * fx) * Math.sign(left), lies.y);
        const berm = Math.min(1, Math.max(0, (bank - C.berm[0]) / (C.berm[1] - C.berm[0])));
        source.poised = Math.min(1, Math.max(0, (b.hang ?? 0) * Math.sign(left) * (C.bodySide + (1 - C.bodySide) * berm) * 1.25)) * Math.min(1, Math.max(0, (Math.abs(left) - 0.2) / 0.35));
        const digs = Math.min(1, Math.max(0, (push - 0.3) / 0.9)) * Math.min(1, Math.max(0, (Math.abs(speed) - 2) / 6)) * (0.75 + 1.5 * source.poised);
        if (much > 0 && !wet && digs > 0.02 && source.grounded[1]) {
          const surface = source.surfaces[1], [clods, dust] = DUG[surface], tone = colours[surface];
          const at = rotate(b.orientation, { x: 0, y: 0, z: -b.spec.wheelbase * b.spec.comForward });
          const x = b.origin.x + at.x, z = b.origin.z + at.z, y = under(bare, b.origin.y + at.y).height(x, z);
          const fly = (2.2 + 2.6 * digs) / Math.max(push, 0.3);
          torn.back = along * fly;
          torn.right = left * fly;
          lumps += clods * digs * dt * much * share;
          puffs += dust * digs * dt * much * share;
          Object.assign(torn, { up: 1.2 + 1.5 * digs, size: surface === 'loam' || surface === 'mud' ? 0.105 : 0.07, grow: 0, life: 0.75, gravity: 9.8, drag: 0.5, alpha: 1, soft: 0, colour: shade(tone, 0.72), speck: shade(tone, 1.2) });
          for (; lumps >= 1; lumps--) spawn(torn, x, y, z, fx, fz, dt);
          Object.assign(torn, { up: 0.8, size: 0.45, grow: 0.9, life: 1.5, gravity: 0.2, drag: 2, alpha: 0.42, soft: 1, colour: pale(tone, 0.22), speck: pale(tone, 0.4) });
          for (; puffs >= 1; puffs--) spawn(torn, x, y, z, fx, fz, dt);
        }
        const down = b.grounded[0] || b.grounded[1];
        if (!down) {
          aloft += dt;
          falling = Math.max(0, -b.velocity.y);
        } else {
          // Touching down after a real flight kicks up a ring, unlike slip, which streams from a tyre.
          if (aloft > 0.25 && !b.crashed) source.landing = Math.min(1, Math.max(0, falling - 1.5) / 7);
          aloft = 0;
          if (source.landing > 0.05 && much > 0) {
            const n = Math.round((10 + 26 * source.landing) * much * share);
            const end = b.grounded[1] ? 1 : 0;
            const z = b.spec.wheelbase * (end ? -b.spec.comForward : 1 - b.spec.comForward);
            const at = rotate(b.orientation, { x: 0, y: 0, z });
            const ground = under(bare, b.origin.y + at.y);
            const x = b.origin.x + at.x, cz = b.origin.z + at.z, y = ground.height(x, cz);
            if (deep[end]! > WET) {
              // Into the water: a crown of it, out and up.
              const s = splashes[end](inputs[end], deep[end]!), hard = source.landing;
              for (let i = 0; i < n * 2; i++) {
                const kind = i % 4 ? s.drops : s.mist, a = random() * Math.PI * 2, out = (1.2 + 2.6 * hard) * (0.6 + 0.6 * random());
                kind.back = -speed * 0.3 + Math.cos(a) * out;
                kind.right = Math.sin(a) * out;
                kind.up = (i % 4 ? 1.6 : 0.8) + 2.8 * hard * random();
                spawn(kind, x, water(x, cz) ?? y, cz, fx, fz, dt);
              }
              return;
            }
            const surface = ground.surface(x, cz), muddy = surface === 'mud';
            const tone = colours[surface];
            for (let i = 0; i < n; i++) {
              const lump = muddy || i % 3 === 0;
              const a = random() * Math.PI * 2, out = (1 + 2.2 * source.landing) * (0.5 + random());
              Object.assign(puff, {
                back: -speed * (lump ? 0.75 : 0.35) + Math.cos(a) * out, right: Math.sin(a) * out * 1.3, up: lump ? 1 + 2.4 * source.landing * random() : 0.5 + 0.5 * random(),
                spread: 0.15, size: lump ? (muddy ? 0.09 : 0.06) : 0.4 + 0.25 * source.landing, grow: lump ? 0 : 0.9, life: lump ? 0.8 : 1.3, gravity: lump ? 9.8 : 0.25,
                drag: lump ? 0.5 : 2.2, alpha: lump ? 1 : 0.34, soft: lump ? 0 : 1, colour: shade(tone, lump ? 0.55 : 1.2), speck: shade(tone, lump ? 1.1 : 1.35),
              });
              spawn(puff, x, y, cz, fx, fz, dt);
            }
          }
        }
      },
    };
    return source;
  }

  const fumes: Stream = { rate: 0, back: 0.05, right: 0.05, up: 0.7, spread: 0.7, size: 0.26, grow: 0.8, life: 1.7, gravity: -0.35, drag: 0.7, alpha: 0.3, soft: 1, colour: 0, speck: 0 };
  let smoking = 0;
  const main = createSource();
  const others = new Set<ReturnType<typeof createSource>>();
  const body: SprayBody = {
    spec: null as unknown as BikeSpec, origin: { x: 0, y: 0, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 }, velocity: { x: 0, y: 0, z: 0 },
    steer: 0, omega: [0, 0], load: [1, 1], grounded: [false, false], crashed: false,
  };

  const api = {
    group,
    main,
    /** Told of every stretch of ground a wheel has rolled over. */
    onRoll: null as ((x0: number, z0: number, x1: number, z1: number, amount: number) => void) | null,
    /** Turned off, nothing is drawn. */
    set on(value: boolean) {
      group.visible = value;
      if (!value) api.clear();
    },
    get on() { return group.visible; },
    /** Where there is water on this map, and how high. */
    set water(at: (x: number, z: number) => number | null) { water = at; },
    /** Share of the full amount. */
    set amount(value: number) { share = value; },
    /** For tests and the console. */
    get state() { return { alive, front: main.shown[0]!, rear: main.shown[1]! }; },
    clear(): void {
      age.fill(0);
      life.fill(0);
      look.array.fill(0);
      markInfo.array.fill(0);
      look.needsUpdate = markInfo.needsUpdate = true;
      markInfo.clearUpdateRanges();
      main.reset();
      for (const o of others) o.reset();
      wake.clear();
      alive = 0;
    },
    /** The rider has jumped elsewhere: stop their own track, leave the dust to settle. */
    lift(): void {
      main.reset();
    },
    /** For another place: its light and its dirt. */
    use(l: Look): void {
      colours = tonesOf(l);
      main.retone();
      for (const o of others) o.retone();
      light.uSunLight.value.setHex(l.sun).multiplyScalar(l.sunPower);
      light.uSkyLight.value.setHex(l.skyLight).multiplyScalar(l.skyPower);
      light.uGroundLight.value.setHex(l.bounce).multiplyScalar(l.skyPower);
      api.clear();
    },
    get tones() { return colours; },
    /** Puffs melt into the ground: for Ultra. */
    set soft(on: boolean) { material.uniforms.uSoft!.value = on ? 1 : 0; },
    /** Distance from the camera to the rider's bike, so that dust in between can thin out. */
    set near(d: number) { material.uniforms.uNear!.value = d; },
    /** Steam from a burst radiator, or the thin grey smoke of a battery; `much` from 0 to 1. */
    smoke(at: Vec3, much: number, electric: boolean, dt: number): void {
      if (!group.visible) return;
      fumes.colour = electric ? 0x55585c : 0xd3d8da;
      fumes.speck = electric ? 0x3a3c40 : 0xe6eaeb;
      fumes.alpha = (electric ? 0.55 : 0.5) * (0.35 + 0.65 * much);
      for (smoking += (8 + 24 * much) * share * dt; smoking >= 1; smoking--) spawn(fumes, at.x, at.y, at.z, 0, 1, dt);
    },
    /** Moves what is in the air and nothing else. */
    drift(dt: number): void { move(dt); },
    /** One lick of flame or a spark from an exhaust, `v` is how it moves. It shines, whatever the light. */
    flame(at: Vec3, v: Vec3, fire: Fire): void {
      if (!group.visible) return;
      const i = next, { sparks } = fire;
      next = (next + 1) % POOL;
      paint.setHex(random() < 0.45 ? fire.speck : fire.colour).multiplyScalar(sparks ? 7 : 2.4);
      const wild = sparks ? 1.3 : 0.35;
      position.setXYZ(i, at.x, at.y, at.z);
      colour.setXYZ(i, paint.r, paint.g, paint.b);
      velocity.set([v.x + (random() - 0.5) * wild, v.y + (random() - 0.4) * wild, v.z + (random() - 0.5) * wild], i * 3);
      age[i] = 0;
      life[i] = sparks ? 0.18 + 0.22 * random() : 0.05 + 0.08 * random();
      floor[i] = at.y - 0.8;
      gravity[i] = sparks ? 6 : -1;
      drag[i] = sparks ? 0.5 : 4;
      grow[i] = sparks ? 0 : 0.7;
      size[i] = sparks ? 0.022 + 0.02 * random() : 0.08 + 0.08 * random();
      alpha[i] = sparks ? 1 : 0.85;
      look.setXYZW(i, size[i]!, alpha[i]!, sparks ? 0 : 0.45, random());
    },
    /** For one who may fall: what body and bike throw up as they strike and slide. */
    faller: () => createTumbleDust({
      random, spawn, tones: () => colours, scrape: (t, x, z, ground, dark, tint, wide) => lay(t, x, z, ground, dark, tint, wide, -1),
    }),
    /** How much of the spray is drawn, 0 to 1. */
    get much() { return group.visible ? share : 0; },
    /** Another rider's spray, sharing the same pools. */
    join() {
      const s = createSource();
      others.add(s);
      return Object.assign(s, { leave: () => void others.delete(s) });
    },
    /** `dt` of 0 (paused) leaves everything where it is. */
    update(src: RoostSource, ground: Ground, dt: number): void {
      if (!(dt > 0)) return;
      now += dt;
      markMaterial.uniforms.now!.value = now;
      if (group.visible) move(dt);
      wake.tend();
      const view = src.sim.view;
      const tyres = src.tyres ?? src.sim.tyres;
      body.spec = src.spec;
      body.origin = src.current.origin;
      body.orientation = view.orientation;
      body.velocity = view.velocity;
      body.steer = view.steerAngle;
      body.omega[0] = src.wheelSpeeds?.[0] ?? wrapAngle(src.current.frontSpin - src.previous.frontSpin) * TICK_HZ;
      body.omega[1] = src.wheelSpeeds?.[1] ?? wrapAngle(src.current.rearSpin - src.previous.rearSpin) * TICK_HZ;
      body.load[0] = tyres?.front.loadShare ?? 1;
      body.load[1] = tyres?.rear.loadShare ?? 1;
      body.grounded[0] = view.front.grounded;
      body.grounded[1] = view.rear.grounded;
      body.crashed = view.crashed;
      body.hang = view.rider ? Math.max(-1, Math.min(1, view.rider.x / TUNING.rider.reachSide)) : 0;
      main.step(body, ground, dt, group.visible ? 1 : 0);
    },
    /** Sends new tracks to the graphics card: call once a frame, after every rider. */
    flush(): void {
      if (marksFrom < 0) return;
      for (const [b, width] of [[markAt, 3], [markInfo, 4], [markTint, 3]] as const) {
        b.clearUpdateRanges();
        // The ring may have wrapped since the last frame.
        if (nextMark > marksFrom) b.addUpdateRange(marksFrom * 4 * width, (nextMark - marksFrom) * 4 * width);
        b.needsUpdate = true;
      }
      marksFrom = -1;
    },
    dispose(): void {
      for (const g of [geometry, marks]) g.dispose();
      material.dispose();
      markMaterial.dispose();
    },
  };
  return api;
}
export type Roost = ReturnType<typeof createRoost>;
export type SpraySource = ReturnType<Roost['join']>;
