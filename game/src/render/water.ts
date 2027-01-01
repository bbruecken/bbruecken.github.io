/**
 * Water: seen through where it is shallow, colored where it is deep, with the sky on it, foam along its edge, and a
 * wake behind whoever rides through. How deep it is comes from a small picture of the bed, made once for each map.
 */
import {
  BufferAttribute, BufferGeometry, Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, RedFormat,
  RepeatWrapping, ShaderMaterial, Vector2, Vector4,
} from 'three';
import type { Water } from '../contracts/map.ts';
import type { Shared } from './shade.ts';
import type { Look } from './theme.ts';

// ---- Waves ----

const SIDE = 128;
let waves: DataTexture | null = null;

/** Slopes of small waves in RG (0.5 = flat), their height in B, and patches of foam in A. It repeats without a seam. */
export function waveTexture(): DataTexture {
  if (waves) return waves;
  const all: [kx: number, ky: number, high: number, from: number][] = [];
  for (let i = 0; i < 26; i++) {
    // Most run one way, the small ones wherever they like; whole numbers, so that they meet at the edges.
    const long = 2 + i * 0.62, a = Math.sin(i * 12.9898) * (0.7 + i * 0.05);
    const kx = Math.round(Math.sin(a) * long), ky = Math.round(Math.cos(a) * long);
    if (kx || ky) all.push([kx, ky, 1 / Math.hypot(kx, ky) ** 1.25, i * 2.399]);
  }
  const data = new Uint8Array(SIDE * SIDE * 4), byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    let sx = 0, sy = 0, h = 0, f = 0;
    for (const [kx, ky, high, from] of all) {
      const at = ((kx * x + ky * y) / SIDE) * Math.PI * 2 + from, s = Math.sin(at), c = Math.cos(at);
      h += s * high;
      sx += c * high * kx;
      sy += c * high * ky;
      f += Math.sin(at * 2 + 1.7 * s) * high;
    }
    data.set([byte(0.5 + sx * 0.085), byte(0.5 + sy * 0.085), byte(0.5 + h * 0.2), byte(0.5 + f * 0.24)], (y * SIDE + x) * 4);
  }
  waves = new DataTexture(data, SIDE, SIDE);
  waves.wrapS = waves.wrapT = RepeatWrapping;
  waves.magFilter = LinearFilter;
  waves.minFilter = LinearMipmapLinearFilter;
  waves.generateMipmaps = true;
  waves.anisotropy = 4;
  waves.needsUpdate = true;
  return waves;
}

// ---- The wake behind wheels ----

export const RINGS = 12;
/** Seconds a stretch of wake can be seen. */
const WAKE_LIFE = 1.7;

/** One rider's way through the water. */
export interface WakeTrail {
  /** Is here now, splashing so much, 0 to 1. */
  run(x: number, z: number, strong: number): void;
  /** Is out of the water: the next one starts afresh. */
  stop(): void;
}

/** Stretches of wake, each from where and when to where and when: x, z, time, and how strong, 0 when there is none. */
export interface Wake {
  from: Vector4[];
  to: Vector4[];
  /** How many are to be looked at; 0 and the shader passes them by. */
  count: { value: number };
  trail(): WakeTrail;
  /** Once a frame: forgets what has run out. */
  tend(): void;
  clear(): void;
}

const wakes = new WeakMap<Shared, Wake>();

/** The wakes on all water of a page: who rides draws them out, the water shows them. They share a fixed number of stretches. */
export function wakeOf(shared: Shared): Wake {
  const known = wakes.get(shared);
  if (known) return known;
  const list = () => Array.from({ length: RINGS }, () => new Vector4());
  const from = list(), to = list(), owner: (WakeTrail | null)[] = from.map(() => null), count = { value: 0 };
  let next = 0;
  const made: Wake = {
    from, to, count,
    trail() {
      let at = -1;
      const self: WakeTrail = {
        run(x, z, strong) {
          const now = shared.uTime.value;
          // Another rider may have been given this stretch in the meantime.
          const mine = at >= 0 && owner[at] === self, a = mine ? from[at]! : null, b = mine ? to[at]! : null;
          const long = a ? Math.hypot(x - a.x, z - a.y) : 0, still = b !== null && Math.hypot(x - b.x, z - b.y) < 0.02;
          if (!a || !b || (long > 1 && (long > 3 || now - a.z > 0.16)) || now - a.z > 0.9) {
            const on = b && !still && Math.hypot(x - b.x, z - b.y) < 3 ? b.clone() : new Vector4(x, z, now, strong);
            at = next;
            next = (next + 1) % RINGS;
            owner[at] = self;
            from[at]!.copy(on);
            to[at]!.set(x, z, now, strong);
            count.value = RINGS;
          } else if (!still) b.set(x, z, now, strong);
        },
        stop: () => void (at = -1),
      };
      return self;
    },
    tend() {
      if (!count.value) return;
      let left = false;
      for (const r of to) {
        if (shared.uTime.value - r.z > WAKE_LIFE) r.w = 0;
        left ||= r.w > 0;
      }
      if (!left) count.value = 0;
    },
    clear() {
      for (const r of to) r.w = 0;
      owner.fill(null);
      count.value = 0;
    },
  };
  wakes.set(shared, made);
  return made;
}

// ---- The bed ----

/** Longest side of the picture of the bed, texels. */
const BED = 224;

/** How deep the water is over a rectangle, m; below 0 where the ground stands out of it. */
export function bedOf(level: number, height: (x: number, z: number) => number, x0: number, z0: number, x1: number, z1: number): DataTexture {
  const w = x1 - x0, d = z1 - z0, cell = Math.max(0.35, Math.max(w, d) / BED);
  const nx = Math.max(2, Math.ceil(w / cell)), nz = Math.max(2, Math.ceil(d / cell)), data = new Uint16Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++)
    data[j * nx + i] = DataUtils.toHalfFloat(Math.max(-4, Math.min(12, level - height(x0 + (w * (i + 0.5)) / nx, z0 + (d * (j + 0.5)) / nz))));
  const t = new DataTexture(data, nx, nz, RedFormat, HalfFloatType);
  t.magFilter = t.minFilter = LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

// ---- The sheet ----

export interface Kind {
  /** Colors on screen: over a shallow bed, and where no bed is seen. */
  shoal: number;
  deep: number;
  /** How quickly the bed is lost, 1/m. */
  murk: number;
  /** How much of its color even a film of it has, and how much sky it carries at a flat angle, 0 to 1. */
  tint: number;
  mirror: number;
  /** How steep the waves are, and how long a stretch one picture of them covers, m. */
  rough: number;
  long: number;
  /** Foam along the edge, 0 to 1. */
  foam: number;
  /** Surf rolls in. */
  surf?: boolean;
  /** Runs along its longer side, m/s. */
  flow?: number;
  /** What stands on the far bank and is seen upside down; none for open water. */
  bank?: number;
}

export const WATERS: Record<Exclude<Water['kind'], 'lava'> | 'pond', Kind> = {
  sea: { shoal: 0x40d2cd, deep: 0x0b5f97, murk: 0.6, tint: 0.62, mirror: 0.6, rough: 0.16, long: 9, foam: 1, surf: true },
  lagoon: { shoal: 0x2fbfbd, deep: 0x0f7488, murk: 1.5, tint: 0.8, mirror: 0.6, rough: 0.1, long: 6, foam: 0.45 },
  river: { shoal: 0x5b7a5c, deep: 0x1d4a4b, murk: 1.5, tint: 0.3, mirror: 0.85, rough: 0.15, long: 6, foam: 0.6, flow: 0.9, bank: 0x35492c },
  pond: { shoal: 0x59603f, deep: 0x333d2b, murk: 2.6, tint: 0.1, mirror: 0.9, rough: 0.09, long: 5, foam: 0.25, bank: 0x3d5a34 },
};

export interface WaterSheet { mesh: Mesh<BufferGeometry, ShaderMaterial>; extras(on: boolean): void; dispose(): void }

/** How far the picture of the sea's bed goes past the map, m: there it has fallen away. */
const PAST = 56;

/** `reach`: how far a sea goes on past the map, m. */
export function waterSheet(
  w: Omit<Water, 'kind'>, kind: Kind, look: Look, shared: Shared, height: (x: number, z: number) => number, reach = 0,
): WaterSheet {
  const past = reach > 0 ? PAST : 0, x0 = w.x0 - past, x1 = w.x1 + past, z0 = w.z0 - past, z1 = w.z1 + past;
  const bed = bedOf(w.level, height, x0, z0, x1, z1);
  const more = reach - past;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([
    x0 - more, w.level, z0 - more, x0 - more, w.level, z1 + more, x1 + more, w.level, z0 - more, x1 + more, w.level, z1 + more,
  ]), 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  const screen = (hex: number) => ({ value: new Color().setHex(hex, 'srgb-linear') });
  const wake = wakeOf(shared), extra = { value: 1 }, along = x1 - x0 > z1 - z0;
  const define = (name: string, on: unknown) => (on ? `#define ${name}\n` : '');
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    uniforms: {
      uTime: shared.uTime, uDetail: shared.uDetail, uSun: shared.uSun, uGlow: shared.uGlow,
      uWaves: { value: waveTexture() }, uBed: { value: bed }, uRect: { value: new Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)) },
      uHorizon: screen(look.horizon), uZenith: screen(look.zenith), uHaze: { value: reach ? Math.max(look.haze, 0.001) : look.haze },
      uShoal: screen(kind.shoal), uDeep: screen(kind.deep), uBank: screen(kind.bank ?? 0), uCloud: { value: look.indoors ? 0 : look.clouds },
      uFlow: { value: new Vector2(along ? 1 : 0, along ? 0 : 1).multiplyScalar(kind.flow ?? 0) },
      uFrom: { value: wake.from }, uTo: { value: wake.to }, uRinging: wake.count, uExtra: extra,
    },
    vertexShader: 'varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `${define('SURF', kind.surf)}${define('BANK', kind.bank !== undefined)}
      varying vec3 vAt; uniform float uTime; uniform float uHaze; uniform float uCloud; uniform float uExtra; uniform sampler2D uDetail; uniform sampler2D uWaves; uniform sampler2D uBed;
      uniform vec3 uSun; uniform vec3 uGlow; uniform vec3 uHorizon; uniform vec3 uZenith; uniform vec3 uShoal; uniform vec3 uDeep; uniform vec3 uBank;
      uniform vec4 uRect; uniform vec2 uFlow; uniform vec4 uFrom[${RINGS}]; uniform vec4 uTo[${RINGS}]; uniform int uRinging;
      void main() {
        float deep = texture2D( uBed, ( vAt.xz - uRect.xy ) * uRect.zw ).r;
        if ( deep < -0.12 ) discard;
        vec3 seen = vAt - cameraPosition; float far = length( seen ); seen /= far;
        // Two patterns of waves that pass through each other; carried along where the water runs.
        vec2 at = vAt.xz - uFlow * uTime;
        // One pattern alone would be seen to repeat in rows: bend it.
        if ( uExtra <= 0.0 ) at += 4.5 * sin( at.yx * 0.047 ) + 2.2 * sin( at.yx * 0.131 + 1.7 );
        vec4 a = texture2D( uWaves, at / ${kind.long.toFixed(1)} + uTime * vec2( 0.021, 0.034 ) );
        // The plainer water of Low and Medium reads one pattern, and carries no wake: no dearer than the water before it.
        vec4 b = vec4( 1.0 - a.y, a.x, a.z, a.w );
        if ( uExtra > 0.0 ) b = texture2D( uWaves, mat2( 0.8, 0.6, -0.6, 0.8 ) * at / ${(kind.long * 2.7).toFixed(1)} - uTime * vec2( 0.017, 0.011 ) );
        vec2 tilt = ( a.xy + b.xy - 1.0 ) * ${(kind.rough * 2).toFixed(3)};
        // No waves in a film of water.
        tilt *= smoothstep( -0.05, 0.35, deep );
        float foam = 0.0;
        if ( uRinging > 0 && uExtra > 0.0 ) {
          float churn = 0.0;
          for ( int i = 0; i < ${RINGS}; i++ ) {
            vec4 p = uFrom[i], q = uTo[i];
            if ( q.w <= 0.0 ) continue;
            // The nearest spot of this stretch; waves run out from it since it was passed.
            vec2 way = q.xy - p.xy;
            float t = clamp( dot( vAt.xz - p.xy, way ) / max( dot( way, way ), 1e-4 ), 0.0, 1.0 );
            vec2 off = vAt.xz - p.xy - way * t;
            float age = uTime - mix( p.z, q.z, t ), to = length( off ), edge = to - 0.12 - age * 1.5;
            float show = mix( p.w, q.w, t ) * max( 0.0, 1.0 - age / ${WAKE_LIFE.toFixed(1)} );
            tilt += off / max( to, 0.1 ) * 0.34 * show * sin( edge * 8.0 ) * exp( - edge * edge * 4.0 );
            churn = max( churn, show * ( 0.55 * exp( - edge * edge * 26.0 ) + 0.9 * show * exp( - to * to * 5.0 ) ) );
          }
          if ( churn > 0.0 ) foam += churn * 0.85 * smoothstep( 0.62, 0.36, textureLod( uDetail, vAt.xz * 0.16, 0.0 ).r - churn * 0.16 );
        }
        vec3 n = normalize( vec3( tilt.x, 1.0, tilt.y ) );
        float facing = max( 0.03, - dot( seen, n ) );
        // What is under it: more water to look through at a flat angle.
        float through = max( 0.0, deep ) * mix( 1.0, 1.0 / max( 0.3, - seen.y ), 0.6 );
        float lost = 1.0 - exp( - through * ${kind.murk.toFixed(2)} );
        vec3 body = mix( uShoal, uDeep, lost ) * ( 0.95 + 0.35 * ( a.z + b.z - 1.0 ) ) * mix( uHorizon, vec3( 1.0 ), 0.5 );
        // What is on it: the sky, and the sun.
        vec3 up = reflect( seen, n );
        up.y = abs( up.y );
        vec3 sky = mix( uHorizon, uZenith, 1.0 - exp( - up.y * 3.0 ) );
        if ( uExtra * uCloud > 0.0 ) {
          float cloud = texture2D( uDetail, up.xz / ( up.y + 0.12 ) * 0.06 + uTime * 0.001, 2.0 ).b;
          sky = mix( sky, vec3( 0.97 ), smoothstep( 0.72 - 0.35 * uCloud, 0.9 - 0.3 * uCloud, cloud ) * 0.55 );
        }
        #ifdef BANK
          float round_ = atan( up.x, up.z );
          float line = 0.065 + 0.03 * sin( round_ * 9.0 ) + 0.022 * sin( round_ * 23.0 + 1.0 ) + 0.012 * sin( round_ * 61.0 );
          sky = mix( uBank, sky, smoothstep( line - 0.03, line + 0.03, up.y ) );
        #endif
        float mirror = 0.05 + ${kind.mirror.toFixed(2)} * pow( 1.0 - facing, 4.0 );
        float sun = max( 0.0, dot( up, uSun ) );
        float glint = pow( sun, mix( 420.0, 90.0, smoothstep( 5.0, 120.0, far ) ) ) * 1.1 + pow( sun, 24.0 ) * 0.1;
        // Foam: a soft line that comes and goes along the edge, torn by the waves.
        float torn = a.w * 0.6 + b.w * 0.4;
        float lap = 0.05 + 0.035 * sin( uTime * 1.1 + b.z * 9.0 );
        float line_ = smoothstep( -0.03, 0.01, deep ) * ( 1.0 - smoothstep( lap, lap + 0.11, deep ) );
        foam += line_ * ${kind.foam.toFixed(2)} * smoothstep( 0.42, 0.6, torn + 0.2 * line_ );
        #ifdef SURF
          // Rows of surf run up the beach and break up as they come.
          float row = sin( deep * 4.2 + uTime * 0.9 + b.z * 5.0 );
          foam += smoothstep( 0.72, 0.98, row ) * smoothstep( 0.38, 0.66, torn ) * smoothstep( 0.05, 0.3, deep ) * ( 1.0 - smoothstep( 0.9, 2.4, deep ) );
        #endif
        if ( uFlow.x + uFlow.y > 0.0 ) foam += 0.3 * smoothstep( 0.62, 0.8, torn ) * ( 1.0 - smoothstep( 0.3, 1.3, deep ) );
        foam = min( 1.0, foam * ( 0.55 + 0.6 * torn ) ) * ( 1.0 - 0.6 * smoothstep( 60.0, 250.0, far ) );
        // The bed shows through the body of the water and not through what is mirrored on it.
        float solid = mix( ${kind.tint.toFixed(2)}, 1.0, lost ), cover = 1.0 - ( 1.0 - solid ) * ( 1.0 - mirror );
        vec3 c = ( body * solid * ( 1.0 - mirror ) + sky * mirror ) / cover;
        float shine = min( 1.0, glint );
        c += uGlow * glint;
        cover = max( cover, shine );
        c = mix( c, vec3( 0.96, 0.98, 0.98 ) * mix( uHorizon, vec3( 1.0 ), 0.5 ), foam );
        cover = max( cover, foam * 0.92 );
        // It ends in a wet film, not in a line.
        cover *= smoothstep( -0.05, 0.045, deep );
        gl_FragColor = vec4( mix( c, uHorizon, 1.0 - exp( - pow( far * uHaze, 1.35 ) ) ), cover );
      }`,
  });
  const mesh = new Mesh(g, material);
  mesh.renderOrder = 6;
  return {
    mesh,
    extras: (on) => void (extra.value = on ? 1 : 0),
    dispose() {
      g.dispose();
      material.dispose();
      bed.dispose();
    },
  };
}
