/**
 * What every outdoor material has in common: shade baked once from the sun,
 * and haze that glows towards it. Adds to Three's own materials rather than
 * replacing them, so lights, shadows and fog keep working.
 */
import {
  Color, DataTexture, ShaderChunk, Vector3, Vector4, type IUniform, type Material, type Texture,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { dirtTextures } from './textures.ts';
import { sunDirection, type Look } from './theme.ts';

export function solidTexture(r: number, g: number, b: number, a: number): DataTexture {
  const t = new DataTexture(new Uint8Array([r, g, b, a]), 1, 1);
  t.needsUpdate = true;
  return t;
}

export interface Shared {
  uSun: IUniform<Vector3>;
  /** As shown on screen: the haze straight at the sun. */
  uGlow: IUniform<Color>;
  /** R: how much the sun is blocked, seen from above. */
  uShade: IUniform<Texture>;
  /** x0, z0, 1 / width, 1 / depth of what `uShade` covers. */
  uShadeRect: IUniform<Vector4>;
  uTime: IUniform<number>;
  /** How fast the ground rushes by, 0 to a little over 1. */
  uRush: IUniform<number>;
  uDetail: IUniform<Texture>;
  /** Where a fallen rider lies, and from 0 to 1 how far leaves in front open up for the view. */
  uClear: IUniform<Vector4>;
}

const unshaded = solidTexture(0, 0, 0, 0);

/** One set for each page; moving to another place changes what is in it. */
export const createShared = (detail: Texture = unshaded): Shared => ({
  uSun: { value: new Vector3(0, 1, 0) }, uGlow: { value: new Color(1, 1, 1) },
  uShade: { value: unshaded }, uShadeRect: { value: new Vector4(0, 0, 0, 0) },
  uTime: { value: 0 }, uRush: { value: 0 }, uDetail: { value: detail }, uClear: { value: new Vector4(0, 0, 0, 0) },
});

export function applyLook(shared: Shared, look: Look): void {
  shared.uSun.value.copy(sunDirection(look));
  // Fog is mixed in after conversion to screen colours, so this stays as written.
  shared.uGlow.value.setHex(look.glow, 'srgb-linear');
  shared.uShade.value = unshaded;
  shared.uDetail.value = dirtTextures().detail;
}

type Shader = WebGLProgramParametersWithUniforms;
export interface Patch {
  /** Marks materials whose shaders differ, so programs are shared only between equals. */
  key: string;
  uniforms?: Record<string, IUniform>;
  vertexHead?: string;
  fragmentHead?: string;
  /** [text in Three's shader, what to put in its place]; `$&` keeps the text. */
  vertex?: readonly (readonly [string, string])[];
  fragment?: readonly (readonly [string, string])[];
  /** GLSL for how much sun gets through, 0 to 1. Default: look it up in the baked shade. */
  sunlight?: string;
}

const LIGHTS = ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  '$&\n\t\tdirectLight.color *= sunlit;');

const swap = (text: string, from: string, to: string): string => {
  if (!text.includes(from)) throw new Error(`shader has no "${from}"`);
  return text.replace(from, () => to.replaceAll('$&', from));
};

export const BAKED_SHADE = 'float sunlit = 1.0 - texture2D( uShade, ( vWorld.xz - uShadeRect.xy ) * uShadeRect.zw ).r;';

let fine = false;
/** Whether materials made from now on get the dearer versions of their shaders, inside `#ifdef FINE`. Only for Ultra; the others never see that code. */
export const makeFine = (on: boolean): void => void (fine = on);

/** Changes a material in place and returns it. */
export function decorate<T extends Material>(material: T, shared: Shared, patch: Patch = { key: 'plain' }): T {
  const define = fine ? '#define FINE\n' : '', key = patch.key + (fine ? '+' : '');
  material.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, shared, patch.uniforms);
    let { vertexShader: v, fragmentShader: f } = s;
    for (const [from, to] of patch.vertex ?? []) v = swap(v, from, to);
    for (const [from, to] of patch.fragment ?? []) f = swap(f, from, to);
    v = `${define}varying vec3 vWorld;\n${patch.vertexHead ?? ''}\n${swap(v, '#include <project_vertex>', `$&
      vec4 worldAt = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        worldAt = instanceMatrix * worldAt;
      #endif
      vWorld = ( modelMatrix * worldAt ).xyz;`)}`;
    if (f.includes('#include <lights_fragment_begin>'))
      f = swap(f, '#include <lights_fragment_begin>', `${patch.sunlight ?? BAKED_SHADE}\n${LIGHTS}`);
    f = swap(f, '#include <fog_fragment>', `
      #if defined( USE_FOG ) && ! defined( FOG_EXP2 )
        $&
      #elif defined( USE_FOG )
        float hazed = 1.0 - exp( - pow( vFogDepth * fogDensity, 1.35 ) );
        float towards = max( 0.0, dot( normalize( vWorld - cameraPosition ), uSun ) );
        gl_FragColor.rgb = mix( gl_FragColor.rgb, mix( fogColor, uGlow, 0.65 * pow( towards, 6.0 ) ), min( hazed, 0.97 ) );
      #endif`);
    f = `${define}varying vec3 vWorld;
      uniform vec3 uSun; uniform vec3 uGlow; uniform sampler2D uShade; uniform vec4 uShadeRect;
      uniform float uTime; uniform sampler2D uDetail;
      ${patch.fragmentHead ?? ''}\n${f}`;
    s.vertexShader = v;
    s.fragmentShader = f;
  };
  material.customProgramCacheKey = () => key;
  return material;
}
