/** What lies past the edge of the map: rolling land, the sea, or the stands of a stadium. */
import {
  AdditiveBlending, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, Mesh, MeshLambertMaterial,
  PlaneGeometry, ShaderMaterial, Sprite, SpriteMaterial, Vector3, type Material,
} from 'three';
import type { MapDef, Prop } from '../contracts/map.ts';
import { pastEdge, type GroundMaps } from './ground-maps.ts';
import { Kit } from './kit.ts';
import { PLACES } from './places.ts';
import { TEAM } from './props.ts';
import { fbm2, seeded } from './rand.ts';
import { decorate, type Shared } from './shade.ts';
import type { Look } from './theme.ts';

const ramp = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface Backdrop {
  group: Group;
  /** Drawn ground everywhere: the map's own inside it, scenery beyond. */
  height(x: number, z: number): number;
  /** How far past the edge of the map a spot lies, m. */
  past(x: number, z: number): number;
  trees: Prop[];
  /** Low plants and flags that dress the map itself; all of them things a bike goes through. */
  dressing: Prop[];
  seaward: Vector3;
  dispose(): void;
}

/** Points round the edge of the map, each with the way out. */
function perimeter(r: GroundMaps['region'], step: number, fan = 5): { x: number; z: number; nx: number; nz: number }[] {
  const out: { x: number; z: number; nx: number; nz: number }[] = [];
  const corners = [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]] as const;
  corners.forEach(([x, z], k) => {
    const [x2, z2] = corners[(k + 1) % 4]!;
    const length = Math.hypot(x2 - x, z2 - z), n = Math.round(length / step);
    const dx = (x2 - x) / length, dz = (z2 - z) / length;
    // Turning into this side from the last, then along it.
    for (let a = 1; a < fan; a++) {
      const t = ((a / fan - 1) * Math.PI) / 2;
      out.push({ x, z, nx: dz * Math.cos(t) + dx * Math.sin(t), nz: -dx * Math.cos(t) + dz * Math.sin(t) });
    }
    for (let i = 0; i <= n; i++) out.push({ x: x + (dx * length * i) / n, z: z + (dz * length * i) / n, nx: dz, nz: -dx });
  });
  return out;
}

export function createBackdrop(map: MapDef, look: Look, shared: Shared, maps: GroundMaps, ground: Material): Backdrop {
  const { region: r } = maps;
  const group = new Group();
  const trash: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => (trash.push(x), x);

  // The average height of each side; the lowest one is where the sea goes.
  const sides = ([[r.x0, r.z0, 0, 1, -1, 0], [r.x1, r.z0, 0, 1, 1, 0], [r.x0, r.z0, 1, 0, 0, -1], [r.x0, r.z1, 1, 0, 0, 1]] as const)
    .map(([x, z, dx, dz, nx, nz]) => {
      let sum = 0, low = Infinity;
      for (let i = 0; i <= 40; i++) {
        const h = map.ground.height(x + (dx * (r.x1 - r.x0) * i) / 40, z + (dz * (r.z1 - r.z0) * i) / 40);
        sum += h / 41;
        low = Math.min(low, h);
      }
      return { mean: sum, low, nx, nz };
    });
  const base = sides.reduce((s, q) => s + q.mean / 4, 0);
  const shore = sides.reduce((a, b) => (b.mean < a.mean ? b : a));
  const seaward = new Vector3(shore.nx, 0, shore.nz);
  const seaLevel = shore.low - 2.2;
  const seaWater = map.waters?.find((w) => w.kind === 'sea');
  const farHeight = PLACES[map.theme]?.farHeight;

  const height = (x: number, z: number): number => {
    const cx = Math.min(r.x1, Math.max(r.x0, x)), cz = Math.min(r.z1, Math.max(r.z0, z));
    const edge = map.ground.height(cx, cz);
    const t = Math.hypot(x - cx, z - cz);
    if (t === 0) return edge;
    if (map.beyond) return map.beyond(x, z) + (edge - map.beyond(cx, cz)) * (1 - ramp(0, 30, t));
    if (seaWater) return edge + (seaWater.level - 6 - edge) * ramp(0, 48, t);
    if (farHeight) return farHeight(x, z) + (edge - farHeight(cx, cz)) * (1 - ramp(0, 30, t));
    const settle = ramp(0, 70, t);
    if (look.indoors) return edge + (base - edge) * ramp(0, 3.5, t);
    const hills = (fbm2(x / 85 + 40, z / 85 + 40, 3, 21) - 0.42) * (look.hillKind === 2 ? 10 : 26) * ramp(8, 150, t);
    let h = edge + (base - edge) * settle + hills + ramp(60, 380, t) * 10;
    if (look.sea) {
      const facing = ((x - cx) * shore.nx + (z - cz) * shore.nz) / t;
      h += (seaLevel - 5 - h) * ramp(0.1, 0.6, facing) * ramp(4, 46, t);
    }
    return h;
  };

  // ---- Land ----
  const out = perimeter(r, 2);
  const reach = look.indoors ? [0, 2, 4] : map.beyond ? [0, 1, 3, 7, 13, 21, 32, 46, 64] : [0, 1, 3, 7, 13, 21, 32, 46, 64, 88, 120, 165, 230, 330];
  const row = out.length;
  const lay = (from: typeof out, rings: readonly number[], sunk: number) => {
    const at: number[] = [], index: number[] = [], n = from.length;
    rings.forEach((t, j) => {
      for (const p of from) {
        const x = p.x + p.nx * t, z = p.z + p.nz * t;
        at.push(x, height(x, z) - (j === 0 ? sunk : 0), z);
      }
    });
    for (let j = 0; j + 1 < rings.length; j++)
      for (let i = 0; i < n; i++) {
        const a = j * n + i, b = j * n + ((i + 1) % n);
        index.push(a, b, a + n, a + n, b, b + n);
      }
    const land = keep(new BufferGeometry());
    land.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
    land.setAttribute('hollow', new BufferAttribute(new Float32Array(at.length / 3), 1));
    land.setIndex(index);
    land.computeVertexNormals();
    const apron = new Mesh(land, ground);
    apron.receiveShadow = true;
    group.add(apron);
  };
  lay(out, reach, 0.03);
  // Whole mountains: coarser, and as far as the eye is drawn. Its near edge hides under what is above.
  if (map.beyond) lay(perimeter(r, 18, 16), [48, 64, 90, 125, ...Array.from({ length: 27 }, (_, i) => 165 + i * 44)], 3);

  // ---- Trees out there ----
  const trees: Prop[] = [];
  const count = {
    forest: 900, training: 760, coast: 200, desert: 70, stadium: 0, city: 60, alpine: 620, farm: 90,
    island: 0, volcano: 60, jungle: 850, mine: 80, funpark: 140, missouri: 700, ridge: 60,
  }[map.theme];
  const next = seeded(91);
  for (let i = 0; i < count * 2 && trees.length < count; i++) {
    const p = out[Math.floor(next() * row)]!;
    const t = (map.theme === 'training' ? 2.5 : 6) + next() ** (map.theme === 'training' ? 2.3 : 1.6) * 190;
    const x = p.x + p.nx * t + (next() - 0.5) * 6, z = p.z + p.nz * t + (next() - 0.5) * 6;
    if (x > r.x0 - 3 && x < r.x1 + 3 && z > r.z0 - 3 && z < r.z1 + 3) continue;
    if (fbm2(x / 40, z / 40, 2, 5) < (map.theme === 'forest' || map.theme === 'jungle' ? 0.3 : 0.47)) continue;
    if (seaWater && height(x, z) < seaWater.level + 1) continue;
    if (look.sea && !seaWater && height(x, z) < seaLevel + 2) continue;
    if (map.farm?.crop(x, z)) continue;
    if (look.snow && height(x, z) > 74 + 14 * next()) continue;
    const kinds = look.snow || map.theme === 'mine' || map.theme === 'ridge' ? 3 : map.farm ? 4
      : map.theme === 'jungle' || map.theme === 'volcano' || map.theme === 'funpark' || map.theme === 'missouri' ? 5 : 2;
    trees.push({ kind: 'tree', x, z, heading: next() * 6.28, scale: 0.75 + next() * 0.6, variant: Math.floor(next() * kinds) + (map.theme === 'training' ? 1 : 0) });
  }

  if (map.farm) trees.push(...map.farm.far.filter((p) => p.kind === 'tree'));

  // ---- On the map: bushes well off the track, and flags at each gate ----
  const dressing: Prop[] = [];
  const bushes = {
    forest: 260, training: 260, coast: 160, desert: 60, stadium: 0, city: 0, alpine: 150, farm: 90,
    island: 90, volcano: 0, jungle: 320, mine: 40, funpark: 80, missouri: 200, ridge: 40,
  }[map.theme];
  for (let i = 0; i < bushes * 8 && dressing.length < bushes; i++) {
    const x = r.x0 + next() * (r.x1 - r.x0), z = r.z0 + next() * (r.z1 - r.z0);
    if (pastEdge(maps, x, z) < 3.5 || map.ground.surface(x, z) !== map.offTrack || fbm2(x / 18, z / 18, 2, 8) < 0.5) continue;
    if (map.waters?.some((w) => x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1 && map.ground.height(x, z) < w.level + 0.2)) continue;
    dressing.push({ kind: 'bush', x, z, heading: next() * 6.28, scale: 0.5 + next() * 0.6, variant: Math.floor(next() * 5) });
  }
  for (const gate of map.props) {
    if (gate.kind !== 'gate') continue;
    const half = map.route.halfWidth(map.route.locate(gate.x, gate.z).s) + 2.1, sin = Math.sin(gate.heading), cos = Math.cos(gate.heading);
    for (const side of [-1, 1])
      for (let i = 0; i < 3; i++) {
        const across = side * (half + 0.25 * i), along = -5 + i * 2.6;
        dressing.push({ kind: 'flag', x: gate.x + across * cos + along * sin, z: gate.z - across * sin + along * cos, heading: gate.heading + 0.5 * side, scale: 1.15, variant: i + (side > 0 ? 1 : 0) });
      }
  }

  // ---- Sea ----
  if (look.sea && !seaWater) {
    const far = 1400;
    const plane = keep(new PlaneGeometry(far * 2, far));
    plane.rotateX(-Math.PI / 2);
    const water = keep(new ShaderMaterial({
      uniforms: {
        uTime: shared.uTime, uDetail: shared.uDetail, uSun: shared.uSun, uGlow: shared.uGlow,
        uDeep: { value: new Color().setHex(0x1d5f86, 'srgb-linear') }, uShoal: { value: new Color().setHex(0x4fa6ae, 'srgb-linear') },
        uHorizon: { value: new Color().setHex(look.horizon, 'srgb-linear') },
        uEdge: { value: new Vector3(shore.nx, shore.nz, shore.nx * (shore.nx > 0 ? r.x1 : r.x0) + shore.nz * (shore.nz > 0 ? r.z1 : r.z0)) },
      },
      vertexShader: 'varying vec3 vAt; void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `
        varying vec3 vAt; uniform float uTime; uniform sampler2D uDetail; uniform vec3 uSun; uniform vec3 uGlow;
        uniform vec3 uDeep; uniform vec3 uShoal; uniform vec3 uHorizon; uniform vec3 uEdge;
        void main() {
          vec3 seen = vAt - cameraPosition; float far = length( seen ); seen /= far;
          vec2 a = texture2D( uDetail, vAt.xz / 31.0 + uTime * 0.006 ).rb, b = texture2D( uDetail, vAt.zx / 13.0 - uTime * 0.011 ).rb;
          vec3 n = normalize( vec3( ( a - b ) * 0.22, 1.0 ) ).xzy;
          vec3 up = reflect( seen, n );
          float out_ = dot( vAt.xz, uEdge.xy ) - uEdge.z;
          vec3 c = mix( uShoal, uDeep, smoothstep( 30.0, 160.0, out_ ) );
          c = mix( c, uHorizon, 0.08 + 0.75 * pow( 1.0 - max( 0.0, - seen.y ), 7.0 ) );
          c += uGlow * pow( max( 0.0, dot( up, uSun ) ), 160.0 ) * 0.9;
          // Lines of surf where it meets the land.
          float surf = smoothstep( 0.62, 0.75, a.y + 0.22 * sin( out_ * 0.45 + uTime * 0.7 + b.y * 4.0 ) ) * ( 1.0 - smoothstep( 26.0, 60.0, out_ ) );
          c = mix( c, vec3( 0.96 ), surf * 0.8 );
          gl_FragColor = vec4( mix( c, uHorizon, 1.0 - exp( - far * 0.0011 ) ), 1.0 );
        }`,
    }));
    const sea = new Mesh(plane, water);
    const mx = shore.nx > 0 ? r.x1 : shore.nx < 0 ? r.x0 : (r.x0 + r.x1) / 2;
    const mz = shore.nz > 0 ? r.z1 : shore.nz < 0 ? r.z0 : (r.z0 + r.z1) / 2;
    sea.position.set(mx + shore.nx * (far / 2 + 2), seaLevel, mz + shore.nz * (far / 2 + 2));
    if (shore.nx !== 0) sea.rotation.y = Math.PI / 2;
    group.add(sea);
  }

  if (look.indoors) addStadium(group, keep, shared, out, base);

  const past = (x: number, z: number) => Math.hypot(x - Math.min(r.x1, Math.max(r.x0, x)), z - Math.min(r.z1, Math.max(r.z0, z)));
  return { group, height, past, trees, dressing, seaward, dispose: () => trash.forEach((t) => t.dispose()) };
}

/** Two tiers of stands round the whole floor, a dark roof, and banks of lamps along its edge. */
function addStadium(
  group: Group, keep: <T extends { dispose(): void }>(x: T) => T, shared: Shared,
  around: ReturnType<typeof perimeter>, base: number,
): void {
  /** Distance out, height, and what is drawn from there to the next: 0 plain, 1 people, 2 lit boards. */
  const profile = [[3.4, 0, 0], [3.4, 0.5, 2], [3.4, 1.9, 0], [6, 1.9, 1], [23, 11.5, 0], [23, 12.4, 2], [23, 13.6, 0], [24, 13.6, 1], [40, 26, 0], [40, 36, 0], [16, 39, 0]] as const;
  const shades = [0x3a3f48, 0x2a2e36, 0x4a4f58, 0x20242c, 0x20242c, 0x20242c, 0x3a3f48, 0x20242c, 0x232834, 0x1b1f29];
  const at: number[] = [], uv: number[] = [], kind: number[] = [], colour: number[] = [], index: number[] = [];
  const c = new Color();
  for (let j = 0; j + 1 < profile.length; j++) {
    const [t0, y0, what] = profile[j]!, [t1, y1] = profile[j + 1]!;
    c.setHex(shades[j]!);
    const first = at.length / 3;
    let along = 0;
    around.forEach((p, i) => {
      const q = around[i - 1];
      if (q) along += Math.hypot(p.x + p.nx * t0 - q.x - q.nx * t0, p.z + p.nz * t0 - q.z - q.nz * t0);
      for (const [t, y, v] of [[t0, y0, 0], [t1, y1, Math.hypot(t1 - t0, y1 - y0)]] as const) {
        at.push(p.x + p.nx * t, base + y, p.z + p.nz * t);
        uv.push(along, v);
        kind.push(what);
        colour.push(c.r, c.g, c.b);
      }
    });
    for (let i = 0; i + 1 < around.length; i++) {
      const a = first + i * 2;
      index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }
  const g = keep(new BufferGeometry());
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('kind', new BufferAttribute(new Float32Array(kind), 1));
  g.setAttribute('color', new BufferAttribute(new Float32Array(colour), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const material = keep(decorate(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), shared, {
    key: 'bowl', sunlight: 'float sunlit = 0.16;',
    uniforms: { uTeam: { value: TEAM.map((h) => new Color(h)) } },
    vertexHead: 'attribute float kind; varying float vKind; varying vec2 vSeat;',
    vertex: [['#include <begin_vertex>', '$&\nvKind = kind; vSeat = uv;']],
    fragmentHead: `varying float vKind; varying vec2 vSeat; uniform vec3 uTeam[5];
      float hash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }`,
    fragment: [
      ['#include <color_fragment>', `$&
        vec3 glowing = vec3( 0.0 );
        if ( vKind > 0.5 && vKind < 1.5 ) {
          vec2 seat = vSeat / vec2( 0.62, 0.95 );
          vec2 id = floor( seat ); vec2 in_ = fract( seat ) - vec2( 0.5, 0.0 );
          float r1 = hash( id ), r2 = hash( id + 71.3 );
          // Too small to make out: the average, so it does not shimmer.
          float tiny = smoothstep( 0.16, 0.42, max( fwidth( seat.x ), fwidth( seat.y ) ) );
          vec3 person = vec3( 0.0 );
          if ( tiny < 1.0 ) {
            float here = step( 0.12, r1 );
            float hop = 0.06 * sin( uTime * ( 3.0 + 4.0 * r2 ) + r1 * 40.0 ) * step( 0.55, r2 );
            vec2 p = in_ - vec2( ( r2 - 0.5 ) * 0.2, hop );
            // Shoulders, a neck, a head with hair or a cap, and now and then a pair of arms in the air.
            float w = 0.3 - 0.05 * r1 - 0.2 * smoothstep( 0.46, 0.62, p.y ) * smoothstep( 0.1, 0.3, abs( p.x ) + 0.1 );
            float body = ( 1.0 - smoothstep( w - 0.03, w + 0.03, abs( p.x ) ) ) * ( 1.0 - smoothstep( 0.56, 0.62, p.y + 0.5 * p.x * p.x ) );
            float cheer = step( 0.8, fract( r1 * 7.0 + floor( uTime * 0.4 + r2 * 5.0 ) * 0.37 ) );
            float arms = cheer * ( 1.0 - smoothstep( 0.04, 0.07, abs( abs( p.x ) - 0.3 ) ) ) * step( 0.4, p.y ) * step( p.y, 0.94 );
            float head = 1.0 - smoothstep( 0.11, 0.14, length( ( p - vec2( 0.0, 0.73 ) ) * vec2( 1.0, 0.85 ) ) );
            float r3 = fract( r1 * 17.0 );
            vec3 shirt = r3 < 0.32 ? mix( uTeam[ int( floor( r2 * 4.99 ) ) ], vec3( 0.2 ), 0.25 ) : r3 < 0.55 ? vec3( 0.5 + 0.2 * r2 ) : r3 < 0.8 ? vec3( 0.045, 0.05, 0.065 ) : mix( vec3( 0.06, 0.1, 0.2 ), vec3( 0.25, 0.2, 0.15 ), r2 );
            vec3 flesh = mix( vec3( 0.3, 0.15, 0.08 ), vec3( 0.68, 0.43, 0.3 ), fract( r2 * 5.0 ) );
            person = mix( vec3( 0.02, 0.028, 0.045 ), shirt * ( 0.55 + 0.75 * p.y ), body * here );
            person = mix( person, flesh, max( arms, head ) * here );
            person = mix( person, r3 < 0.5 ? shirt : vec3( 0.05, 0.035, 0.025 ), head * here * smoothstep( 0.74, 0.78, p.y ) );
          }
          // Smooth, and from a picture with small versions of itself, so it stays calm at any slant.
          vec4 blur = texture2D( uDetail, seat / vec2( 34.0, 26.0 ) );
          vec3 mass = mix( vec3( 0.13, 0.115, 0.125 ), mix( uTeam[0], uTeam[1], smoothstep( 0.35, 0.65, blur.b ) ), 0.12 ) * ( 0.55 + 0.95 * blur.r );
          mass *= 0.86 + 0.28 * smoothstep( 0.2, 0.8, fract( seat.y ) ) * ( 1.0 - smoothstep( 0.4, 0.9, fwidth( seat.y ) ) );
          person *= 0.72;
          diffuseColor.rgb = mix( person, mass, tiny );
          glowing = vec3( 2.5 ) * step( 0.9993, hash( id + floor( uTime * 7.0 + r1 * 9.0 ) ) );
          diffuseColor.rgb *= 0.55 + 0.75 * exp( - vSeat.y * 0.09 );
        } else if ( vKind > 1.5 ) {
          float slot = floor( vSeat.x / 9.0 );
          vec3 c = uTeam[ int( mod( slot + floor( uTime * 0.12 ), 5.0 ) ) ];
          float stripe = smoothstep( 0.42, 0.5, abs( fract( vSeat.x / 1.5 + vSeat.y * 0.7 ) - 0.5 ) ) * step( 0.6, fract( vSeat.x / 9.0 ) );
          diffuseColor.rgb = vec3( 0.0 );
          // Lamps in rows behind the glass: brightest low down, darker towards the seams.
          float along = fract( vSeat.x / 9.0 );
          glowing = c * ( 0.34 + 0.5 * smoothstep( 0.0, 0.25, along ) * smoothstep( 1.0, 0.75, along ) ) + stripe * 0.4;
          glowing *= 0.86 + 0.14 * smoothstep( 0.2, 0.5, abs( fract( vSeat.y * 9.0 ) - 0.5 ) ) * ( 1.0 - smoothstep( 0.2, 0.6, fwidth( vSeat.y * 9.0 ) ) );
        }`],
      ['#include <emissivemap_fragment>', '$&\ntotalEmissiveRadiance += glowing;'],
    ],
  }));
  const bowl = new Mesh(g, material);
  group.add(bowl);

  // Lamps along the roof edge, and a soft halo on each bank.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.12, 'rgba(235,242,255,0.55)');
  glow.addColorStop(0.4, 'rgba(180,205,255,0.12)');
  glow.addColorStop(1, 'rgba(160,190,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  const halo = keep(new SpriteMaterial({ map: keep(new CanvasTexture(canvas)), blending: AdditiveBlending, depthWrite: false, fog: false }));
  const lamps = new Kit();
  const every = Math.max(8, Math.round(around.length / 26));
  for (let i = 0; i < around.length; i += every) {
    const p = around[i]!, x = p.x + p.nx * 16, z = p.z + p.nz * 16, turn = Math.atan2(-p.nx, -p.nz);
    lamps.color(0x2a2d33).box([4.6, 1.5, 0.3], [x, base + 37.6, z], [0.5, turn, 0]);
    lamps.color(0xffffff, 3);
    for (let k = 0; k < 8; k++) {
      const side = (-1.65 + (k % 4) * 1.1), up = k < 4 ? 0.34 : -0.34;
      lamps.box([0.8, 0.5, 0.1], [x + side * Math.cos(turn) - p.nx * 0.2, base + 37.55 + up, z - side * Math.sin(turn) - p.nz * 0.2], [0.5, turn, 0]);
    }
    const s = new Sprite(halo);
    s.position.set(x - p.nx * 0.6, base + 37.5, z - p.nz * 0.6);
    s.scale.setScalar(15);
    group.add(s);
  }
  // Light hangs in the dust under each bank.
  const beams: number[] = [];
  for (let i = 0; i < around.length; i += every) {
    const p = around[i]!;
    beams.push(p.x + p.nx * 15.6, base + 37.2, p.z + p.nz * 15.6, -p.nx, -p.nz);
  }
  const strips = keep(new InstancedBufferGeometry());
  strips.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3));
  const each = new InstancedInterleavedBuffer(new Float32Array(beams), 5);
  strips.setAttribute('lamp', new InterleavedBufferAttribute(each, 3, 0));
  strips.setAttribute('inward', new InterleavedBufferAttribute(each, 2, 3));
  strips.setIndex([0, 1, 2, 2, 1, 3]);
  const haze = new Mesh(strips, keep(new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    vertexShader: `attribute vec3 lamp; attribute vec2 inward; varying vec2 vAt;
      void main() {
        vec3 way = normalize( vec3( inward.x * 0.85, -1.0, inward.y * 0.85 ) );
        vec3 middle = lamp + way * 18.0;
        vec3 side = normalize( cross( way, cameraPosition - middle ) );
        vec3 at = lamp + way * position.y * 34.0 + side * position.x * mix( 1.6, 8.0, position.y );
        vAt = position.xy;
        gl_Position = projectionMatrix * viewMatrix * vec4( at, 1.0 );
      }`,
    fragmentShader: `varying vec2 vAt; void main() { float a = 1.0 - vAt.x * vAt.x; a *= a * ( 1.0 - vAt.y ) * ( 1.0 - vAt.y ); gl_FragColor = vec4( vec3( 0.3, 0.33, 0.4 ) * a * 0.75, 1.0 ); }`,
  })));
  haze.frustumCulled = false;
  haze.renderOrder = 15;
  haze.userData.extra = true;
  group.add(haze);
  // Trusses across the open roof.
  const xs = around.map((p) => p.x + p.nx * 16), zs = around.map((p) => p.z + p.nz * 16);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  lamps.color(0x4a515e);
  for (let z = z0 + 14; z < z1; z += 26) lamps.box([x1 - x0, 0.5, 0.5], [(x0 + x1) / 2, base + 41, z]).box([x1 - x0, 0.25, 0.25], [(x0 + x1) / 2, base + 43, z]);
  const rig = new Mesh(keep(lamps.build()), keep(decorate(new MeshLambertMaterial({ vertexColors: true }), shared, { key: 'prop', sunlight: 'float sunlit = 1.0;' })));
  group.add(rig);
}

