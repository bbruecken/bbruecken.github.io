/**
 * What only Ultra does to the finished picture: shade in the corners, a soft glow round what is bright, and a little
 * blur where the view rushes by. The picture itself is drawn just as on High, with the same colours, into a texture.
 */
import {
  BufferAttribute, BufferGeometry, Camera, Color, DepthTexture, HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter, NoBlending, PerspectiveCamera, RGBAFormat,
  Scene, ShaderMaterial, SRGBColorSpace, UnsignedByteType, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget, type IUniform, type WebGLRenderer,
} from 'three';
import type { Shared } from './shade.ts';

/** Steps of the glow, from a quarter of the picture's size, each half the size of the one before. */
const GLOWS = 4;
/** Metres round a spot that can shade it. Most looks go close by, so that both a boot and a stand are grounded. */
const REACH = 1.3;
/** How far the sun's own shade is followed, m: for whatever has none in the map's picture of it. */
const THROW = 1.1;
/** The blur is as long as the way covered in this many seconds, however fast frames come. */
const SHUTTER = 1 / 160;

const FLAT = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const DEPTH = `
  uniform sampler2D uDepth; uniform vec2 uRange; uniform vec2 uLens;
  float away( vec2 at ) { float d = texture2D( uDepth, at ).r; return uRange.x * uRange.y / ( uRange.y - d * ( uRange.y - uRange.x ) ); }
  vec3 spotAt( vec2 at ) { float z = away( at ); return vec3( ( at * 2.0 - 1.0 ) * uLens * z, - z ); }
`;

/** How closed in each spot is, its distance for the smoothing, and how much sun it gets past what stands close by; at half size. */
const CORNERS = `
  varying vec2 vUv; uniform vec2 uStep; uniform vec2 uFull; uniform vec3 uSunWay; uniform mat4 uView; uniform sampler2D uShade; uniform vec4 uShadeRect; uniform vec4 uKeep; ${DEPTH}
  // At half size every spot falls on the border of two pixels. Always the same one of them, or rounding bends whole rows of a flat ground.
  vec3 on( vec2 at ) { return spotAt( ( floor( at * uFull + 0.25 ) + 0.5 ) / uFull ); }
  void main() {
    vec3 p = on( vUv );
    float z = - p.z;
    if ( z > 60.0 ) { gl_FragColor = vec4( 1.0, z, 1.0, 1.0 ); return; }
    // The way the face looks, from whichever neighbours lie on it.
    vec3 l = p - on( vUv - vec2( uStep.x, 0.0 ) ), r = on( vUv + vec2( uStep.x, 0.0 ) ) - p;
    vec3 d = p - on( vUv - vec2( 0.0, uStep.y ) ), u = on( vUv + vec2( 0.0, uStep.y ) ) - p;
    vec3 n = normalize( cross( abs( l.z ) < abs( r.z ) ? l : r, abs( d.z ) < abs( u.z ) ? d : u ) );
    vec2 wide = min( ${REACH.toFixed(2)} / ( uLens * z ) * 0.5, vec2( 0.12 ) );
    // Turned differently in each of four by four pixels, which the smoothing evens out again.
    vec2 cell = mod( floor( gl_FragCoord.xy ), 4.0 );
    float turn = ( cell.x + cell.y * 4.0 ) * 2.399963 + mod( cell.x + cell.y, 2.0 ) * 0.8, shut = 0.0;
    for ( int i = 0; i < 8; i ++ ) {
      float k = ( float( i ) + 0.5 + 0.08 * cell.x ) / 8.0, a = turn + float( i ) * 2.399963;
      vec3 v = on( vUv + vec2( cos( a ), sin( a ) ) * wide * k * k ) - p;
      float far2 = dot( v, v ), off = 1.0 - far2 / ${(REACH * REACH).toFixed(4)};
      // A slope seen at a slant is not a corner.
      if ( off > 0.0 ) shut += off * max( 0.0, dot( v, n ) / sqrt( far2 + 1e-5 ) - 0.1 - 0.002 * z );
    }
    float open = 1.0 - min( 0.82, shut * 0.63 ), sun = 1.0;
    // Towards the sun, step by step: grass, stones, kerbs and posts throw shade on what is next to them.
    float facing = dot( n, uSunWay );
    vec3 world = ( uView * vec4( p, 1.0 ) ).xyz;
    float bright = 1.0 - texture2D( uShade, ( world.xz - uShadeRect.xy ) * uShadeRect.zw ).r;
    // The bike has a proper shadow of its own.
    bright *= smoothstep( 1.0, 2.0, distance( world, uKeep.xyz ) ) * ( 1.0 - smoothstep( 26.0, 40.0, z ) ) * smoothstep( 0.02, 0.2, facing );
    if ( bright > 0.02 ) {
      for ( int i = 0; i < 6; i ++ ) {
        float t = ( float( i ) + 0.3 + mod( cell.x + cell.y * 2.0, 4.0 ) * 0.2 ) / 6.0;
        vec3 q = p + n * ( 0.01 + 0.0015 * z ) + uSunWay * t * t * ${THROW.toFixed(2)};
        vec2 at = ( q.xy / ( uLens * - q.z ) ) * 0.5 + 0.5;
        float behind = - q.z - away( ( floor( at * uFull + 0.25 ) + 0.5 ) / uFull );
        if ( behind > 0.012 + 0.002 * z && behind < 0.12 + 0.5 * t ) { sun = 1.0 - bright * ( 1.0 - 0.6 * t ); break; }
      }
    }
    gl_FragColor = vec4( mix( open, 1.0, smoothstep( 32.0, 58.0, z ) ), z, sun, 1.0 );
  }`;
const SMOOTH = `
  varying vec2 vUv; uniform sampler2D uFrom; uniform vec2 uStep;
  void main() {
    vec3 here = texture2D( uFrom, vUv ).rgb;
    vec2 sum = here.rb;
    float all = 1.0;
    for ( int i = - 2; i <= 2; i ++ ) {
      if ( i == 0 ) continue;
      vec3 there = texture2D( uFrom, vUv + uStep * float( i ) ).rgb;
      float w = max( 0.0, 1.0 - abs( there.g - here.g ) / ( 0.12 + 0.03 * here.g ) );
      sum += there.rb * w; all += w;
    }
    sum /= all;
    gl_FragColor = vec4( sum.x, here.g, sum.y, 1.0 );
  }`;

/** Halves a picture. The first time only what is bright gets through. */
const SHRINK = `
  varying vec2 vUv; uniform sampler2D uFrom; uniform vec2 uStep; uniform float uFirst;
  vec3 take( vec2 o ) {
    vec3 c = texture2D( uFrom, vUv + o * uStep ).rgb;
    if ( uFirst > 0.0 ) { c *= c; c *= smoothstep( 0.5, 0.95, dot( c, vec3( 0.3, 0.55, 0.15 ) ) ); }
    return c;
  }
  void main() {
    vec3 c = take( vec2( 0.0 ) ) * 0.25 + ( take( vec2( - 1.0 ) ) + take( vec2( 1.0 ) ) + take( vec2( 1.0, - 1.0 ) ) + take( vec2( - 1.0, 1.0 ) ) ) * 0.125
      + ( take( vec2( 2.0, 0.0 ) ) + take( vec2( - 2.0, 0.0 ) ) + take( vec2( 0.0, 2.0 ) ) + take( vec2( 0.0, - 2.0 ) ) ) * 0.0625;
    gl_FragColor = vec4( c, 1.0 );
  }`;
/** Doubles it again and lays it over the finer one. */
const SPREAD = `
  varying vec2 vUv; uniform sampler2D uFrom; uniform sampler2D uOver; uniform vec2 uStep;
  void main() {
    vec3 c = texture2D( uFrom, vUv ).rgb * 0.25;
    for ( int i = 0; i < 4; i ++ ) {
      vec2 o = i < 2 ? vec2( float( i ) * 2.0 - 1.0, 0.0 ) : vec2( 0.0, float( i ) * 2.0 - 5.0 );
      c += texture2D( uFrom, vUv + o * uStep ).rgb * 0.125 + texture2D( uFrom, vUv + vec2( o.x + o.y, o.y - o.x ) * uStep ).rgb * 0.0625;
    }
    gl_FragColor = vec4( mix( texture2D( uOver, vUv ).rgb, c, 0.62 ), 1.0 );
  }`;

/** Rays: the open sky round the sun, drawn out away from it. What stands in front of the sky cuts gaps into them. */
const RAYS = `
  varying vec2 vUv; uniform sampler2D uCorners; uniform vec3 uSunAt; uniform float uWide;
  void main() {
    vec2 way = ( uSunAt.xy - vUv ) * 0.75 / 20.0, at = vUv;
    at += way * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
    float sum = 0.0, much = 1.0;
    for ( int i = 0; i < 20; i ++ ) {
      vec2 off = ( at - uSunAt.xy ) * vec2( uWide, 1.0 );
      sum += step( 300.0, texture2D( uCorners, at ).g ) * exp( - dot( off, off ) * 5.0 ) * much;
      much *= 0.94; at += way;
    }
    gl_FragColor = vec4( sum / 12.0 * uSunAt.z );
  }`;

const FINISH = `
  varying vec2 vUv; uniform sampler2D uPicture; uniform sampler2D uCorners; uniform sampler2D uGlowing; uniform vec2 uSmall;
  uniform mat4 uBack; uniform mat4 uView; uniform vec4 uKeep; uniform float uRush; uniform float uGlowMuch; uniform sampler2D uRays; uniform vec3 uRayColour; uniform vec3 uParts; uniform vec4 uAir; uniform vec3 uAirGlow; uniform vec3 uSunWay; uniform vec3 cameraPosition_; ${DEPTH}
  // How much a spot belongs to the rider, who moves with the view and stays sharp.
  float kept( vec3 world ) { return 1.0 - smoothstep( uKeep.w, uKeep.w * 2.2, distance( world, uKeep.xyz ) ); }
  void main() {
    vec3 c = texture2D( uPicture, vUv ).rgb;
    float z = away( vUv );
    if ( uRush > 0.0 ) {
      vec3 seen = vec3( ( vUv * 2.0 - 1.0 ) * uLens * z, - z );
      vec3 world = ( uView * vec4( seen, 1.0 ) ).xyz;
      vec4 was = uBack * vec4( world, 1.0 );
      vec2 way = was.w > 0.0 ? ( vUv - ( was.xy / was.w * 0.5 + 0.5 ) ) * uRush : vec2( 0.0 );
      float long_ = length( way );
      way *= min( 1.0, 0.022 / max( long_, 1e-6 ) ) * ( 1.0 - kept( world ) );
      if ( dot( way, way ) > 1e-7 ) {
        float all = 1.0, dither = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5;
        for ( int i = 0; i < 5; i ++ ) {
          vec2 at = vUv + way * ( ( float( i ) + 0.5 + dither ) / 5.0 - 0.5 );
          float there = away( at );
          vec3 s = ( uView * vec4( ( at * 2.0 - 1.0 ) * uLens * there, - there, 1.0 ) ).xyz;
          // Nothing of the rider is smeared over what lies behind.
          float w = 1.0 - kept( s );
          c += texture2D( uPicture, at ).rgb * w; all += w;
        }
        c /= all;
      }
    }
    // The shade was worked out at half size: of its four nearest spots those at the same distance count.
    vec2 at = vUv / uSmall - 0.5, part = fract( at );
    vec2 base = ( floor( at ) + 0.5 ) * uSmall;
    vec2 shade_ = vec2( 0.0 );
    float all = 1e-4;
    for ( int i = 0; i < 4; i ++ ) {
      vec2 o = vec2( i == 1 || i == 3 ? 1.0 : 0.0, i > 1 ? 1.0 : 0.0 );
      vec3 s = texture2D( uCorners, base + o * uSmall ).rgb;
      float w = ( mix( 1.0 - part.x, part.x, o.x ) * mix( 1.0 - part.y, part.y, o.y ) + 0.01 ) / ( 1.0 + 40.0 * abs( s.g - z ) / z );
      shade_ += s.rb * w; all += w;
    }
    shade_ = mix( vec2( 1.0 ), shade_ / all, uParts.xy );
    // Light finds its way into a corner by way of its walls, and takes on their colour: bright ones never go black.
    vec3 lit = c * 0.75;
    c *= max( vec3( shade_.x ), ( ( lit * 2.0404 - 0.3324 ) * shade_.x - lit * 4.7951 + 0.6417 ) * shade_.x * shade_.x + ( lit * 2.7552 + 0.6903 ) * shade_.x );
    // Out of the sun there is still the sky, a little blue.
    c *= mix( vec3( 0.5, 0.55, 0.64 ), vec3( 1.0 ), shade_.y );
    if ( uAir.w * uParts.z > 0.0 && z < 1200.0 ) {
      // Air: thicker low down and towards the sun, so that near, middle and far come apart.
      vec3 seen = vec3( ( vUv * 2.0 - 1.0 ) * uLens * z, - z ), way = ( uView * vec4( normalize( seen ), 0.0 ) ).xyz;
      float up = cameraPosition_.y + way.y * z - uKeep.y;
      float thick = ( 1.0 - exp( - max( 0.0, z - 12.0 ) * uAir.w ) ) * exp( - max( 0.0, up ) / 14.0 ) * uParts.z;
      float towards = pow( max( 0.0, dot( way, uSunWay ) ), 5.0 );
      c = mix( c, mix( uAir.rgb, uAirGlow, towards * 0.8 ), min( 0.42, thick * ( 1.0 + towards ) ) );
    }
    vec3 glow = sqrt( max( texture2D( uGlowing, vUv ).rgb, 0.0 ) ) * uGlowMuch;
    c = 1.0 - ( 1.0 - c ) * ( 1.0 - min( glow, 0.6 ) );
    c = 1.0 - ( 1.0 - c ) * ( 1.0 - uRayColour * min( 1.0, texture2D( uRays, vUv ).r ) );
    // Less than one step of a screen colour, so that soft falls of light show no bands.
    c += ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy + 7.0, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) / 255.0;
    gl_FragColor = vec4( c, 1.0 );
  }`;

/** Which way the sun stands and the colour of its rays, black for none; the air's colour, that towards the sun, and how thick it is. */
export interface Sun { way: Vector3; rays: Color; air: Color; glow: Color; thick: number }

export interface Post {
  /** 0 to leave one out, to see what it does and costs: corners, shade of small things, air, glow, rays. */
  parts: { corners: number; small: number; air: number; glow: number; rays: number };
  /** Draws the scene. `rider` is what the view follows; `blur` 0 leaves the rush out; `glow` 0 to 1. */
  render(scene: Scene, camera: PerspectiveCamera, rider: Vector3, dt: number, blur: boolean, glow: number, sun: Sun): void;
  /** The view has jumped: nothing rushed by. */
  reset(): void;
  dispose(): void;
}

export function createPost(renderer: WebGLRenderer, shared: Shared): Post {
  const parts = { corners: 1, small: 1, air: 1, glow: 1, rays: 1 }, uKeep = { value: new Vector4(0, 0, 0, 1.25) };
  const size = new Vector2(), small = new Vector2();
  const tiny = { depthBuffer: false, type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter } as const;
  const depth = new DepthTexture(1, 1, UnsignedIntType);
  const picture = new WebGLRenderTarget(1, 1, { samples: 4, type: UnsignedByteType, depthTexture: depth, minFilter: LinearFilter, magFilter: LinearFilter });
  picture.texture.colorSpace = SRGBColorSpace;
  // Stored as they are: nothing is to be converted back on the way out.
  picture.texture.internalFormat = 'RGBA8';
  // Three finishes colours for the screen only on the way to a screen or a headset. This picture has to be
  // finished too: haze, dust and glass are all mixed in screen colours.
  (picture as { isXRRenderTarget?: boolean }).isXRRenderTarget = true;
  const corners = [0, 1].map(() => new WebGLRenderTarget(1, 1, { ...tiny, minFilter: NearestFilter, magFilter: NearestFilter }));
  const downs = Array.from({ length: GLOWS }, () => new WebGLRenderTarget(1, 1, tiny));
  const rays = new WebGLRenderTarget(1, 1, tiny);
  const ups = Array.from({ length: GLOWS - 1 }, () => new WebGLRenderTarget(1, 1, tiny));

  const lens = { uDepth: { value: depth }, uRange: { value: new Vector2() }, uLens: { value: new Vector2() } };
  const pass = (fragmentShader: string, uniforms: Record<string, IUniform>) =>
    new ShaderMaterial({ vertexShader: FLAT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false });
  const shut = pass(CORNERS, { ...lens, uStep: { value: new Vector2() }, uFull: { value: size }, uSunWay: { value: new Vector3() }, uView: { value: new Matrix4() }, uShade: shared.uShade, uShadeRect: shared.uShadeRect, uKeep });
  const smooth = pass(SMOOTH, { uFrom: { value: null }, uStep: { value: new Vector2() } });
  const shrink = pass(SHRINK, { uFrom: { value: null }, uStep: { value: new Vector2() }, uFirst: { value: 0 } });
  const spread = pass(SPREAD, { uFrom: { value: null }, uOver: { value: null }, uStep: { value: new Vector2() } });
  const shine = pass(RAYS, { uCorners: { value: corners[0]!.texture }, uSunAt: { value: new Vector3() }, uWide: { value: 1 } });
  const sunAt = new Vector3();
  const before = new Matrix4(), now = new Matrix4();
  const finish = pass(FINISH, {
    ...lens, uPicture: { value: picture.texture }, uCorners: { value: corners[0]!.texture }, uGlowing: { value: ups[0]!.texture }, uSmall: { value: small },
    uBack: { value: before }, uView: { value: new Matrix4() }, uKeep, uParts: { value: new Vector3() }, uAir: { value: new Vector4() }, uAirGlow: { value: new Color() }, uSunWay: { value: new Vector3() }, cameraPosition_: { value: new Vector3() }, uRush: { value: 0 }, uGlowMuch: { value: 0 },
    uRays: { value: rays.texture }, uRayColour: { value: new Color() },
  });

  const flat = new Scene(), eye = new Camera();
  const sheet = new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), finish);
  sheet.frustumCulled = false;
  flat.add(sheet);
  flat.matrixWorldAutoUpdate = eye.matrixWorldAutoUpdate = false;
  const draw = (material: ShaderMaterial, to: WebGLRenderTarget | null) => {
    sheet.material = material;
    renderer.setRenderTarget(to);
    renderer.render(flat, eye);
  };

  let known = false, shone = false;
  const fit = () => {
    renderer.getDrawingBufferSize(size);
    if (picture.width === size.x && picture.height === size.y) return;
    picture.setSize(size.x, size.y);
    const w = Math.max(1, size.x >> 1), h = Math.max(1, size.y >> 1);
    for (const c of corners) c.setSize(w, h);
    small.set(1 / w, 1 / h);
    rays.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    downs.forEach((t, i) => t.setSize(Math.max(1, w >> i + 1), Math.max(1, h >> i + 1)));
    ups.forEach((t, i) => t.setSize(Math.max(1, w >> i + 1), Math.max(1, h >> i + 1)));
    known = false;
  };

  return {
    parts,
    render(scene, camera, rider, dt, blur, glow, sun) {
      fit();
      renderer.setRenderTarget(picture);
      renderer.render(scene, camera);
      const p = camera.projectionMatrix.elements;
      lens.uRange.value.set(camera.near, camera.far);
      lens.uLens.value.set(1 / p[0]!, 1 / p[5]!);

      uKeep.value.set(rider.x, rider.y, rider.z, 1.25);
      shut.uniforms.uStep!.value.copy(small);
      shut.uniforms.uSunWay!.value.copy(sun.way).transformDirection(camera.matrixWorldInverse);
      shut.uniforms.uView!.value.copy(camera.matrixWorld);
      if (parts.corners + parts.small > 0) draw(shut, corners[0]!);
      for (const i of parts.corners + parts.small > 0 ? [0, 1] : []) {
        smooth.uniforms.uFrom!.value = corners[i]!.texture;
        smooth.uniforms.uStep!.value.set(i ? 0 : small.x, i ? small.y : 0);
        draw(smooth, corners[1 - i]!);
      }

      if (glow * parts.glow > 0) {
        for (let i = 0; i < GLOWS; i++) {
          const from = i ? downs[i - 1]! : picture;
          shrink.uniforms.uFrom!.value = from.texture;
          shrink.uniforms.uStep!.value.set((i ? 1 : 2) / from.width, (i ? 1 : 2) / from.height);
          shrink.uniforms.uFirst!.value = i ? 0 : 1;
          draw(shrink, downs[i]!);
        }
        for (let i = GLOWS - 2; i >= 0; i--) {
          const from = i === GLOWS - 2 ? downs[GLOWS - 1]! : ups[i + 1]!;
          spread.uniforms.uFrom!.value = from.texture;
          spread.uniforms.uOver!.value = downs[i]!.texture;
          spread.uniforms.uStep!.value.set(1 / from.width, 1 / from.height);
          draw(spread, ups[i]!);
        }
      }

      const f = finish.uniforms;
      // Only while the sun is ahead, and gone before it leaves the picture's surroundings.
      sunAt.copy(sun.way).transformDirection(camera.matrixWorldInverse);
      const ahead = -sunAt.z;
      sunAt.set(sunAt.x * p[0]! / Math.max(ahead, 0.05), sunAt.y * p[5]! / Math.max(ahead, 0.05), 0);
      const out = Math.max(Math.abs(sunAt.x), Math.abs(sunAt.y));
      const strength = ahead > 0.05 ? Math.min(1, Math.max(0, (2.2 - out) / 1.1)) : 0;
      f.uRayColour!.value.copy(sun.rays);
      // The first time in any case, to have it ready.
      const first = !shone;
      shone = true;
      if (first || parts.rays * strength * (sun.rays.r + sun.rays.g + sun.rays.b) > 0) {
        shine.uniforms.uSunAt!.value.set(sunAt.x * 0.5 + 0.5, sunAt.y * 0.5 + 0.5, strength);
        shine.uniforms.uWide!.value = size.x / size.y;
        draw(shine, rays);
      } else f.uRayColour!.value.setRGB(0, 0, 0);
      f.uView!.value.copy(camera.matrixWorld);
      f.uParts!.value.set(parts.corners, parts.small, parts.air);
      f.uAir!.value.set(sun.air.r, sun.air.g, sun.air.b, sun.thick);
      f.uAirGlow!.value.copy(sun.glow);
      f.uSunWay!.value.copy(sun.way);
      f.cameraPosition_!.value.copy(camera.position);
      f.uRush!.value = blur && known && dt > 0 ? Math.min(1, SHUTTER / dt) : 0;
      f.uGlowMuch!.value = glow * parts.glow;
      draw(finish, null);
      now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      // Paused, the view stands still and so does what it is measured from.
      if (dt > 0 || !known) before.copy(now);
      known = true;
    },
    reset() {
      known = false;
    },
    dispose() {
      depth.dispose();
      for (const t of [picture, rays, ...corners, ...downs, ...ups]) t.dispose();
      for (const m of [shut, smooth, shine, shrink, spread, finish]) m.dispose();
      sheet.geometry.dispose();
    },
  };
}
