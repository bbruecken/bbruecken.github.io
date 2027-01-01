/**
 * Clouds and far land, worked out once on the graphics card when a place opens. In every later frame
 * each costs one texture lookup, however much went into it.
 */
import {
  BufferAttribute, BufferGeometry, ClampToEdgeWrapping, LinearFilter, Mesh, NoBlending, OrthographicCamera, RepeatWrapping,
  Scene, ShaderMaterial, WebGLRenderTarget, type Color, type IUniform, type Vector3, type WebGLRenderer,
} from 'three';
import type { Shared } from './shade.ts';
import type { Look } from './theme.ts';

export interface Panorama {
  /** Screen colours, already multiplied by the cover in A. Across: all the way round. Up: the root of the height, 0 to 1. */
  clouds: WebGLRenderTarget | null;
  /** The same, from straight ahead up to `HILLS_TOP`. */
  hills: WebGLRenderTarget | null;
  /** Paints the next piece; true once there is nothing left to do. */
  step(): boolean;
  dispose(): void;
}
/** Tangent of the highest angle the far land reaches. */
export const HILLS_TOP = 0.2;

const HEAD = `
  varying vec2 vAt; uniform sampler2D uDetail; uniform vec3 uSun; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGlow;
  uniform vec3 uCloud; uniform float uCover; uniform float uWisps; uniform vec3 uHills[3]; uniform float uHillHeight; uniform float uHillKind;
  uniform float uSea; uniform vec3 uSeaDir;
  float cloudy( vec2 p ) { return textureLod( uDetail, p, 0.0 ).b; }
  float grain( vec2 p ) { return textureLod( uDetail, p, 0.0 ).r; }
  float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
  vec3 round_( float turn ) { float a = ( turn - 0.5 ) * 6.2831853; return vec3( sin( a ), 0.0, cos( a ) ); }
`;

/** Heaped clouds with flat undersides between 1.3 and 2.9 km up, and ice wisps far above them. */
const CLOUDS = `${HEAD}
  const float LOW = 1.3, HIGH = 2.9;
  float lumps( vec3 p ) {
    float y = p.y * 2.6, i = floor( y ), f = smoothstep( 0.0, 1.0, y - i );
    return mix( cloudy( p.xz * 0.21 + i * vec2( 0.37, 0.61 ) ), cloudy( p.xz * 0.21 + ( i + 1.0 ) * vec2( 0.37, 0.61 ) ), f );
  }
  float density( vec3 p ) {
    float h = ( p.y - LOW ) / ( HIGH - LOW );
    if ( h < 0.0 || h > 1.0 ) return 0.0;
    float heap = cloudy( p.xz * 0.026 + 0.17 ) * 0.66 + cloudy( p.zx * 0.071 + 0.4 ) * 0.34;
    float here = smoothstep( 0.78 - uCover * 0.5, 1.02 - uCover * 0.5, heap );
    // Tall in the middle, thin at the rim, flat below.
    float tall = here * 1.15 - h;
    float d = min( tall * 1.7, smoothstep( 0.0, 0.07, h ) * here * 1.6 );
    if ( d <= 0.0 ) return 0.0;
    d -= ( 1.0 - lumps( p ) ) * 0.62 + ( 1.0 - lumps( p * 3.1 + 7.0 ) ) * 0.2 - 0.12;
    return clamp( d * 4.5, 0.0, 1.0 );
  }
  void main() {
    float y = vAt.y * vAt.y;
    vec3 d = normalize( vec3( 0.0, y, 0.0 ) + round_( vAt.x ) * sqrt( max( 0.0, 1.0 - y * y ) ) );
    float towards = max( 0.0, dot( d, uSun ) );
    // Their shaded sides are lit by the sky: blue above, the color of the haze below.
    vec3 shade = mix( mix( uZenith, uHorizon, 0.68 ), vec3( dot( uHorizon, vec3( 0.333 ) ) ), 0.3 ) * 0.9;
    vec3 warm = min( mix( uCloud, uGlow, 0.35 ), vec3( 1.0 ) );
    vec3 colour = vec3( 0.0 );
    float through = 1.0;
    // The earth falls away, so that the lowest rays reach the clouds before they are lost in haze.
    float rise = max( d.y, 0.0 ) + 0.012;
    float from = LOW / rise, to = min( HIGH / rise, from + 14.0 ), step_ = ( to - from ) / 72.0;
    float t = from + step_ * 0.5, outside = 1.0;
    for ( int i = 0; i < 72; i ++ ) {
      vec3 p = vec3( d.x * t, rise * t, d.z * t );
      float n = density( p );
      if ( n > 0.01 && outside > 0.5 ) {
        // Just gone in: back to where the cloud begins, or its face comes out as grain.
        float clear_ = t - step_, in_ = t;
        for ( int j = 0; j < 5; j ++ ) {
          float m = ( clear_ + in_ ) * 0.5;
          if ( density( vec3( d.x, rise, d.z ) * m ) > 0.01 ) in_ = m; else clear_ = m;
        }
        t = in_ + step_ * 0.35;
        p = vec3( d.x, rise, d.z ) * t;
        n = max( density( p ), 0.0101 );
      }
      outside = n > 0.01 ? 0.0 : 1.0;
      if ( n > 0.01 ) {
        float lit = 0.0;
        for ( int j = 1; j <= 5; j ++ ) lit += density( p + uSun * float( j * j ) * 0.055 ) * ( 0.5 + 0.18 * float( j ) );
        // Light that has bounced about inside gets further than what came straight.
        float sun = 0.72 * exp( - lit * 0.95 ) + 0.28 * exp( - lit * 0.22 );
        // Seen against the sun, the rim shines.
        float h = ( p.y - LOW ) / ( HIGH - LOW );
        vec3 c = mix( shade * ( 0.84 + 0.3 * h ), mix( warm, uCloud, smoothstep( 0.35, 0.85, sun ) ), smoothstep( 0.0, 0.9, sun ) * ( 0.66 + 0.34 * smoothstep( 0.0, 0.35, h ) ) ) + uGlow * 0.28 * pow( towards, 7.0 ) * sun;
        float a = 1.0 - exp( - n * step_ * 9.0 );
        colour += through * a * min( c, vec3( 1.0 ) );
        through *= 1.0 - a;
        if ( through < 0.02 ) break;
      }
      t += step_;
    }
    float cover = 1.0 - through;
    // Lost in the haze far off.
    float near = smoothstep( 0.0, 0.11, d.y );
    colour = mix( mix( uHorizon, uGlow, 0.5 * pow( towards, 6.0 ) ) * cover, colour, 0.25 + 0.75 * near ) ;
    float fade = smoothstep( 0.004, 0.06, d.y );
    colour *= fade; cover *= fade;
    // Wisps: hooked threads, combed one way and torn across.
    vec2 w = d.xz / ( d.y + 0.38 );
    w = vec2( w.x * 0.8 + w.y * 0.6, w.y * 0.8 - w.x * 0.6 );
    w.y += ( cloudy( w * vec2( 0.03, 0.05 ) ) - 0.5 ) * 2.4;
    float threads = grain( vec2( w.x * 0.04, w.y * 0.16 ) ) * 0.5 + grain( vec2( w.x * 0.11, w.y * 0.43 ) ) * 0.3 + cloudy( vec2( w.x * 0.2, w.y * 0.8 ) ) * 0.2;
    float patches = smoothstep( 0.45, 0.8, cloudy( w * vec2( 0.021, 0.055 ) + 0.63 ) );
    float wisp = patches * smoothstep( 0.34, 0.95, threads ) * 0.6;
    wisp *= uWisps * smoothstep( 0.03, 0.2, d.y ) * ( 1.0 - cover );
    gl_FragColor = vec4( colour + mix( uCloud, uGlow, 0.3 * pow( towards, 4.0 ) ) * wisp, cover + wisp );
  }`;

/** Land from about a kilometre out to where the air swallows it. */
const HILLS = `${HEAD}
  float land( vec2 p ) {
    float far = length( p );
    float a = cloudy( p / 21.0 + 0.13 ), b = cloudy( vec2( p.y, - p.x ) / 7.7 + 0.31 ), c = cloudy( p / 2.6 + 0.57 );
    float h;
    if ( uHillKind > 1.5 && uHillKind < 2.5 ) {
      // Tables of rock: flat tops, sheer walls, skirts of rubble.
      float k = a * 0.62 + b * 0.38 + ( c - 0.5 ) * 0.07;
      h = 0.36 * smoothstep( 0.50, 0.56, k ) + 0.42 * smoothstep( 0.565, 0.58, k + ( c - 0.5 ) * 0.03 ) + 0.4 * smoothstep( 0.655, 0.668, k ) + 0.05 * b;
    } else {
      float r = 1.0 - abs( b * 2.0 - 1.0 );
      h = 0.12 + 0.75 * a * a + 0.3 * r * a + 0.13 * c;
    }
    h *= smoothstep( 0.7, 3.4, far );
    vec2 way = p / max( far, 0.01 );
    h *= 1.0 - uSea * smoothstep( 0.0, 0.45, dot( way, uSeaDir.xz ) );
    // Further ones stand higher, or they would never show.
    return h * uHillHeight * ( 1.6 + 0.62 * far );
  }
  float canopy( vec2 p ) {
    // Tree tops: cones on a jittered grid.
    vec2 q = p * 62.0, i = floor( q );
    float top = 0.0;
    for ( int k = 0; k < 4; k ++ ) {
      vec2 o = i + vec2( float( k & 1 ), float( k >> 1 ) ) - 0.5;
      o = floor( o + 0.5 );
      vec2 at = o + 0.2 + 0.6 * vec2( hash( o ), hash( o + 7.0 ) );
      top = max( top, ( 0.45 + 0.55 * hash( o + 3.0 ) ) * ( 1.0 - length( q - at ) * 1.15 ) );
    }
    return top;
  }
  void main() {
    vec3 way = round_( vAt.x );
    float slope = vAt.y * ${HILLS_TOP.toFixed(2)};
    float trees = uHillKind > 0.5 && uHillKind < 1.5 ? 1.0 : 0.0;
    float t = 0.75, last = 0.75;
    float hit = -1.0;
    for ( int i = 0; i < 62; i ++ ) {
      // Nothing out there reaches this high.
      if ( slope * t > uHillHeight * 1.4 * ( 1.6 + 0.62 * t ) + 0.013 ) break;
      float h = land( way.xz * t );
      if ( trees > 0.0 && h + 0.013 > slope * t ) h += 0.013 * canopy( way.xz * t );
      if ( h > slope * t ) { hit = t; break; }
      last = t;
      t *= 1.05;
    }
    if ( hit < 0.0 ) { gl_FragColor = vec4( 0.0 ); return; }
    for ( int i = 0; i < 6; i ++ ) {
      float m = ( last + hit ) * 0.5;
      if ( land( way.xz * m ) + trees * 0.013 * canopy( way.xz * m ) > slope * m ) hit = m; else last = m;
    }
    vec2 p = way.xz * hit;
    float e = 0.02 + 0.012 * hit, h = land( p );
    vec3 n = normalize( vec3( h - land( p + vec2( e, 0.0 ) ), e, h - land( p + vec2( 0.0, e ) ) ) );
    float lit = clamp( dot( n, uSun ), 0.0, 1.0 );
    float shadow = 1.0;
    for ( int j = 1; j <= 5; j ++ ) shadow *= 1.0 - smoothstep( 0.0, 0.04, land( p + uSun.xz * float( j ) * 0.16 ) - h - uSun.y * float( j ) * 0.16 );
    lit *= shadow;
    float woods = smoothstep( 0.42, 0.58, cloudy( p / 3.1 ) * 0.7 + cloudy( p / 0.9 ) * 0.3 );
    vec3 c = uHills[0];
    if ( uHillKind > 1.5 && uHillKind < 2.5 ) {
      float band = cloudy( vec2( h * 3.0, 0.3 ) ) * 0.7 + 0.3 * cloudy( vec2( h * 14.0, p.x * 0.02 ) );
      c *= 0.72 + 0.65 * band;
      c = mix( c, uHills[1] * 1.08, smoothstep( 0.9, 0.98, n.y ) );
      c *= 0.86 + 0.28 * grain( vec2( vAt.x * 60.0, h * 1.7 ) );
    } else {
      c = mix( c, mix( c, uHills[1], 0.55 ) * 1.1, 1.0 - woods );
      c *= 0.8 + 0.4 * grain( p * 1.7 );
      c *= 1.0 - trees * 0.55 * ( 1.0 - clamp( canopy( p ) * 1.6, 0.0, 1.0 ) );
    }
    c *= mix( vec3( 0.62, 0.7, 0.86 ), vec3( 1.22, 1.14, 1.0 ), lit * 1.15 );
    float towards = max( 0.0, dot( normalize( vec3( way.x, slope, way.z ) ), uSun ) );
    vec3 air = mix( uHorizon, uGlow, 0.5 * pow( towards, 6.0 ) );
    vec3 haze = 1.0 - exp( - hit * 0.14 * vec3( 0.8, 1.0, 1.35 ) ) * ( 0.6 + 0.36 * smoothstep( 0.0, 0.05, slope ) );
    float a = 1.0 - smoothstep( 12.5, 14.5, hit );
    gl_FragColor = vec4( mix( c, air, haze ) * a, a );
  }`;

/** Far peaks: the same land, drawn up into ridges, with rock showing through the snow. */
const PEAKS = ([
  [/float a = cloudy\( p \/ 21\.0[^;]*;/, 'float a = cloudy( p / 29.0 + 0.13 ), b = cloudy( vec2( p.y, - p.x ) / 12.5 + 0.31 ), c = cloudy( p / 5.2 + 0.57 ), d = cloudy( p.yx / 1.9 + 0.2 );'],
  [/float r = 1\.0 - abs[^;]*;\s*h = [^;]*;/, 'float r = 1.0 - abs( b * 2.0 - 1.0 ), q = 1.0 - abs( c * 2.0 - 1.0 ); h = max( 0.0, ( 0.38 + 0.7 * a ) * r * r + 0.27 * r * q + 0.07 * r * ( 1.0 - abs( d * 2.0 - 1.0 ) ) - 0.2 ) * 1.3;'],
  [/float woods = [^;]*;/, 'float rock = 1.0 - smoothstep( 0.52, 0.72, n.y + 0.25 * ( cloudy( p / 0.7 ) - 0.5 ) );'],
  [/c = mix\( c, mix\( c, uHills\[1\], 0\.55 \) \* 1\.1, 1\.0 - woods \);/, 'c = mix( uHills[1], uHills[0], rock * 0.85 ); c = mix( uHills[2], c, smoothstep( 0.1, 0.3, h / ( uHillHeight * ( 1.6 + 0.62 * hit ) ) + 0.12 * ( grain( p ) - 0.5 ) ) );'],
  // The valleys between them lie in mist.
  [/float a = 1\.0 - smoothstep\( 12\.5/, 'haze = max( haze, vec3( 1.0 - 0.94 * smoothstep( 0.0, 0.135, slope ) ) );\n    float a = 1.0 - smoothstep( 12.5'],
] as const).reduce<string>((text, [from, to]) => {
  if (!from.test(text)) throw new Error(`no ${String(from)} in the hills`);
  return text.replace(from, () => to);
}, HILLS);

/** A town beyond the town: blocks and towers, three rows deep, before low hills. */
const SKYLINE = `${HEAD}
  void main() {
    vec3 way = round_( vAt.x );
    float slope = vAt.y * ${HILLS_TOP.toFixed(2)};
    float towards = max( 0.0, dot( normalize( vec3( way.x, slope, way.z ) ), uSun ) );
    vec3 air = mix( uHorizon, uGlow, 0.5 * pow( towards, 6.0 ) );
    vec4 c = vec4( 0.0 );
    float ridge = uHillHeight * ( 0.35 + 0.9 * cloudy( way.xz * 0.31 + 0.2 ) + 0.18 * cloudy( way.xz * 1.7 ) );
    float edge = ${(HILLS_TOP / 256).toFixed(5)};
    c = mix( c, vec4( mix( uHills[2], air, 0.45 + 0.3 * ( 1.0 - slope / ridge ) ), 1.0 ), 1.0 - smoothstep( ridge - edge, ridge + edge, slope ) );
    for ( int i = 2; i >= 0; i -- ) {
      float k = float( i ), cells = 150.0 - 30.0 * k;
      for ( int j = 0; j < 2; j ++ ) {
        float u = vAt.x * cells + 0.5 * float( j ), cell = floor( u ), r = hash( vec2( cell, k * 3.0 + float( j ) ) ), r2 = hash( vec2( cell, k * 3.0 + float( j ) + 40.0 ) );
        float core = smoothstep( 0.42, 0.75, cloudy( vec2( cell / cells * 2.0, 0.21 + k * 0.17 ) ) );
        float high = uHillHeight * ( 0.45 + 0.4 * r + 1.5 * core * r2 * r2 ) * ( 0.75 + 0.18 * k );
        float x = u - cell, wide = 0.55 + 0.4 * r2, left = ( 1.0 - wide ) * r;
        float side = step( left, x ) * step( x, left + wide );
        // A set-back top on the tall ones.
        if ( r2 > 0.6 && slope > high * 0.86 ) side *= step( left + wide * 0.2, x ) * step( x, left + wide * 0.75 );
        float in_ = side * ( 1.0 - smoothstep( high - edge, high + edge, slope ) );
        vec3 wall = mix( uHills[0], mix( vec3( 0.6, 0.56, 0.52 ), vec3( 0.52, 0.56, 0.62 ), r ), 0.4 );
        bool sunny = ( x > left + wide * ( 0.3 + 0.3 * r ) ) == ( uSun.x * way.z - uSun.z * way.x > 0.0 );
        wall *= sunny ? 1.05 : 0.88;
        float rows = fract( slope * 700.0 / ( 1.0 + 0.25 * k ) );
        wall *= 1.0 - 0.16 * step( 0.45, rows );
        c = mix( c, vec4( mix( wall, air, 0.24 + 0.2 * k + 0.2 * exp( - slope * 60.0 ) ), 1.0 ), in_ );
      }
    }
    gl_FragColor = vec4( c.rgb * c.a, c.a );
  }`;

/** How many pieces each picture is painted in, one to a frame: a slow graphics card never stands still for long. */
const SLICES = 16;
/** The clouds are finer on a better graphics card, and then take as many more pieces. */
const CLOUD_SLICES = 64;

export function bakePanorama(
  renderer: WebGLRenderer, look: Look, shared: Shared, seaward: Vector3, colours: Record<string, IUniform<Color | Color[]>>, small: boolean,
): Panorama {
  const uniforms = {
    ...colours, uDetail: shared.uDetail, uSun: shared.uSun, uGlow: shared.uGlow, uCover: { value: look.clouds }, uWisps: { value: look.wisps },
    uHillHeight: { value: look.hillHeight }, uHillKind: { value: look.hillKind }, uSea: { value: look.sea ? 1 : 0 }, uSeaDir: { value: seaward },
  };
  const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const camera = new OrthographicCamera();
  const trash: { dispose(): void }[] = [g];
  const jobs: (() => void)[] = [];
  const paint = (fragmentShader: string, width: number, height: number, slices = SLICES): WebGLRenderTarget => {
    const target = new WebGLRenderTarget(Math.min(width >> +small, renderer.capabilities.maxTextureSize), height >> +small, {
      depthBuffer: false, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: ClampToEdgeWrapping,
    });
    const material = new ShaderMaterial({
      uniforms, fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false,
      vertexShader: 'varying vec2 vAt; void main() { vAt = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    });
    const sheet = new Mesh(g, material), scene = new Scene();
    sheet.frustumCulled = false;
    scene.add(sheet);
    trash.push(material, target);
    const wide = target.width / slices;
    for (let i = 0; i < slices; i++) jobs.push(() => {
      target.scissorTest = true;
      target.scissor.set(i * wide, 0, wide, target.height);
      const before = renderer.getRenderTarget(), auto = renderer.autoClear;
      renderer.autoClear = false;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(before);
      renderer.autoClear = auto;
    });
    return target;
  };
  const hills = look.hills.length ? paint(look.hillKind === 3 ? SKYLINE : look.hillKind === 4 ? PEAKS : HILLS, 8192, 256) : null;
  const clouds = look.clouds > 0 || look.wisps > 0 ? small ? paint(CLOUDS, 2048, 512) : paint(CLOUDS, 4096, 768, CLOUD_SLICES) : null;
  let next = 0;
  return {
    clouds, hills,
    step() {
      jobs[next]?.();
      if (next < jobs.length) next++;
      return next === jobs.length;
    },
    dispose() {
      for (const t of trash) t.dispose();
    },
  };
}
