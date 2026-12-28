/** Lava's fire: the column of the volcano, the streams down its sides and the flames on a rider who burns. Three draw calls at most, all of it moved by the shader. */
import {
  BufferAttribute, BufferGeometry, Group, Mesh, NormalBlending, ShaderMaterial, Vector3, Vector4,
} from 'three';
import type { Vec3 } from '../contracts/bike.ts';
import type { MapDef, Volcano } from '../contracts/map.ts';
import { ERUPTION, sinceEruption, STREAM, streamAt, STREAMS, warning } from '../ride/lava.ts';

const COLUMN = 340, PUFFS = 60, EACH = 34;
/** Most who can be seen burning at once. */
export const MOST_BURNING = 8;

/** Four corners a blob, with its own numbers. */
function blobs(count: number, group: (i: number) => number): BufferGeometry {
  const corner = new Float32Array(count * 12), seed = new Float32Array(count * 16), index: number[] = [];
  const luck = (n: number) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 4; k++) {
      corner.set([k % 2 ? 1 : -1, k > 1 ? 1 : -1, 0], (i * 4 + k) * 3);
      seed.set([luck(i), luck(i + 0.37), luck(i + 0.71), group(i)], (i * 4 + k) * 4);
    }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(corner, 3));
  g.setAttribute('aSeed', new BufferAttribute(seed, 4));
  g.setIndex(index);
  return g;
}

/** Ribbons that lie on the ground, from the rim to the foot. */
function streamShape(v: Volcano, ground: MapDef['ground']): BufferGeometry {
  const at: number[] = [], uv: number[] = [], index: number[] = [], step = 1;
  for (const [side, half] of STREAMS) {
    const first = at.length / 3, rows = Math.floor((STREAM.to - STREAM.from) / step) + 1;
    for (let i = 0; i < rows; i++) {
      const out = STREAM.from + i * step, x = v.x + side * out;
      for (const k of [-1, -0.5, 0, 0.5, 1]) {
        const z = v.z + streamAt(half, out) + (k * STREAM.wide) / 2;
        at.push(x, ground.height(x, z) + 0.16 - 0.08 * Math.abs(k), z);
        uv.push(out, k);
      }
      if (i === 0) continue;
      for (let k = 0; k < 4; k++) {
        const a = first + (i - 1) * 5 + k, b = a + 5;
        index.push(...(side > 0 ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1]));
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(index);
  return g;
}

const FRAGMENT = `
  varying vec2 vAt; varying vec4 vColour;
  void main() {
    float r = length( vAt );
    float a = vColour.a * smoothstep( 1.0, 0.35, r );
    if ( a < 0.01 ) discard;
    gl_FragColor = vec4( vColour.rgb * ( 1.0 + 0.2 * ( 1.0 - r ) ), a );
  }`;
const HEAT = `
  vec3 heat( float t ) {
    vec3 c = mix( vec3( 1.0, 0.6, 0.12 ), vec3( 1.0, 0.42, 0.04 ), smoothstep( 0.0, 0.35, t ) );
    c = mix( c, vec3( 0.78, 0.1, 0.02 ), smoothstep( 0.3, 0.65, t ) );
    return mix( c, vec3( 0.13, 0.1, 0.1 ), smoothstep( 0.6, 0.95, t ) );
  }`;

const paint = (vertexShader: string, uniforms: ShaderMaterial['uniforms']) => new ShaderMaterial({
  transparent: true, depthWrite: false, toneMapped: false, blending: NormalBlending, uniforms, vertexShader, fragmentShader: FRAGMENT,
});

export class Fire {
  readonly group = new Group();
  private column: Mesh<BufferGeometry, ShaderMaterial> | null = null;
  private streams: Mesh<BufferGeometry, ShaderMaterial> | null = null;
  private riders: Mesh<BufferGeometry, ShaderMaterial>;
  private at = Array.from({ length: MOST_BURNING }, () => new Vector4());
  private time = 0;

  constructor(map: Pick<MapDef, 'volcano' | 'ground'>) {
    const v = map.volcano;
    if (v) {
      this.column = new Mesh(blobs(COLUMN + PUFFS, (i) => (i < COLUMN ? 0 : 1)), paint(`
        attribute vec4 aSeed; uniform float uAge; uniform float uWarn; uniform float uTime; uniform float uBurns;
        varying vec2 vAt; varying vec4 vColour; ${HEAT}
        void main() {
          vAt = position.xy;
          float turn = aSeed.y * 6.2832, size, life; vec3 p;
          if ( aSeed.w < 0.5 ) {
            // One throw each, spread over the eruption.
            float t = uAge - aSeed.x * uBurns; life = t / ( 1.3 + 1.1 * aSeed.z );
            float out_ = 1.0 + 12.0 * aSeed.z * aSeed.z, start = 5.0 * aSeed.y;
            p = vec3( cos( turn ) * ( start + out_ * t ), ( 24.0 + 16.0 * fract( aSeed.y * 7.0 ) ) * t - 7.0 * t * t, sin( turn ) * ( start + out_ * t ) );
            size = 2.4 + 5.0 * clamp( life, 0.0, 1.0 );
            vColour = vec4( heat( life ), t > 0.0 && life < 1.0 ? 0.95 * ( 1.0 - life * life ) : 0.0 );
          } else {
            // Smoke at rest, thicker and lit from below before the next one.
            life = fract( uTime * 0.16 + aSeed.x ); float wide = 5.0 + 5.0 * life;
            p = vec3( cos( turn ) * wide * 0.7, life * ( 16.0 + 14.0 * uWarn ), sin( turn ) * wide * 0.7 );
            size = 2.4 + 5.0 * life;
            vColour = vec4( mix( vec3( 0.26, 0.22, 0.22 ), vec3( 1.0, 0.36, 0.06 ), uWarn * ( 1.0 - life ) ), ( 0.16 + 0.6 * uWarn ) * ( 1.0 - life ) );
          }
          if ( vColour.a <= 0.0 ) size = 0.0;
          vec4 seen = modelViewMatrix * vec4( p, 1.0 );
          seen.xy += position.xy * size;
          gl_Position = projectionMatrix * seen;
        }`, { uAge: { value: 99 }, uWarn: { value: 0 }, uTime: { value: 0 }, uBurns: { value: ERUPTION.burns } }));
      this.column.position.set(v.x, v.level, v.z);
      this.streams = new Mesh(streamShape(v, map.ground), new ShaderMaterial({
        toneMapped: false, uniforms: { uTime: { value: 0 } },
        vertexShader: 'varying vec2 vAt; void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
        fragmentShader: `varying vec2 vAt; uniform float uTime;
          void main() {
            float a = sin( vAt.x * 1.7 - uTime * 2.2 + 2.0 * sin( vAt.y * 5.0 ) ) * sin( vAt.x * 0.6 - uTime * 1.1 + vAt.y * 3.0 );
            vec3 c = mix( vec3( 0.95, 0.24, 0.02 ), vec3( 1.0, 0.68, 0.14 ), smoothstep( 0.1, 0.8, a ) );
            gl_FragColor = vec4( mix( c, vec3( 0.16, 0.04, 0.03 ), smoothstep( 0.72, 1.0, abs( vAt.y ) ) ), 1.0 );
          }`,
      }));
      this.group.add(this.column);
    }
    this.riders = new Mesh(blobs(MOST_BURNING * EACH, (i) => Math.floor(i / EACH)), paint(`
      attribute vec4 aSeed; uniform float uTime; uniform vec4 uAt[${MOST_BURNING}];
      varying vec2 vAt; varying vec4 vColour; ${HEAT}
      void main() {
        vAt = position.xy;
        vec4 who = uAt[ int( aSeed.w + 0.5 ) ];
        float life = fract( uTime * ( 0.9 + 0.7 * aSeed.y ) + aSeed.x ), turn = aSeed.z * 6.2832;
        float wide = 0.55 * sqrt( aSeed.y ) * ( 1.0 - 0.5 * life );
        vec3 p = who.xyz + vec3( cos( turn ) * wide, - 0.4 + 2.3 * life, sin( turn ) * wide );
        vColour = vec4( heat( life ), who.w * 0.9 * ( 1.0 - life * life ) );
        vec4 seen = viewMatrix * vec4( p, 1.0 );
        seen.xy += position.xy * ( who.w > 0.0 ? 0.34 * ( 1.15 - 0.5 * life ) : 0.0 );
        gl_Position = projectionMatrix * seen;
      }`, { uTime: { value: 0 }, uAt: { value: this.at } }));
    if (this.streams) this.group.add(this.streams);
    this.riders.visible = false;
    for (const m of [this.column, this.riders]) if (m) {
      m.frustumCulled = false;
      m.renderOrder = 8;
      this.group.add(m);
    }
  }

  /** Once a frame: the eruptions' clock, and where someone is on fire. */
  update(clock: number, burning: readonly Vec3[], eye: Vector3, dt: number): void {
    this.time = (this.time + dt) % 1000;
    const { column, riders } = this;
    if (column) {
      const u = column.material.uniforms;
      u.uAge!.value = sinceEruption(clock);
      u.uWarn!.value = warning(clock);
      u.uTime!.value = this.time;
      this.streams!.material.uniforms.uTime!.value = this.time;
      column.visible = column.position.distanceTo(eye) < 900;
    }
    riders.visible = burning.length > 0;
    if (!riders.visible) return;
    riders.material.uniforms.uTime!.value = this.time;
    this.at.forEach((a, i) => {
      const p = burning[i];
      if (p) a.set(p.x, p.y, p.z, 1);
      else a.w = 0;
    });
  }

  dispose(): void {
    for (const m of [this.column, this.streams, this.riders]) {
      m?.geometry.dispose();
      m?.material.dispose();
    }
    this.group.removeFromParent();
  }
}
