/**
 * How light becomes colour on the screen. A film curve on each channel, as Three's own does, turns every warm
 * thing orange; half of it is worked out on brightness instead, which keeps the hue. Shadows lean blue, lights warm.
 * One small sum more for each pixel than Three's version, the same on every level.
 */
import { CustomToneMapping, ShaderChunk, type ToneMapping } from 'three';

const PLAIN = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
const OURS = `
  vec3 curved( vec3 v ) { return ( v * ( v + 0.0245786 ) - 0.000090537 ) / ( v * ( 0.983729 * v + 0.4329510 ) + 0.238081 ); }
  vec3 CustomToneMapping( vec3 color ) {
    color *= toneMappingExposure / 0.6;
    float bright = max( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-5 );
    vec3 each = curved( ACESInputMat * color );
    each = ACESOutputMat * each;
    vec3 whole = color * ( curved( vec3( bright ) ).x / bright );
    // What is brighter than white pales instead of turning yellow.
    whole = mix( whole, vec3( 1.0 ), smoothstep( 1.4, 4.5, max( whole.r, max( whole.g, whole.b ) ) ) );
    vec3 c = clamp( mix( each, whole, 0.4 ), 0.0, 1.0 );
    float grey = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
    // Dirt and leaves calm down; paint, flags and signs keep their full colour.
    float most = max( c.r, max( c.g, c.b ) ), vivid = ( most - min( c.r, min( c.g, c.b ) ) ) / max( most, 1e-4 );
    c = mix( vec3( grey ), c, 0.9 + 0.16 * smoothstep( 0.55, 0.9, vivid ) * smoothstep( 0.2, 0.5, most ) );
    c += vec3( - 0.002, 0.0, 0.004 ) * ( 1.0 - smoothstep( 0.0, 0.22, grey ) );
    return clamp( c * mix( vec3( 1.0 ), vec3( 1.02, 1.0, 0.965 ), smoothstep( 0.2, 0.8, grey ) ), 0.0, 1.0 );
  }`;

/** Puts it in place of Three's empty one; call before the first material is compiled. */
export function useTone(): ToneMapping {
  const chunk = ShaderChunk.tonemapping_pars_fragment;
  if (chunk.includes(PLAIN)) {
    // The two matrices live inside Three's own function; ours need them outside it.
    const mats = [...chunk.matchAll(/const mat3 (ACES\w+Mat) = mat3\([\s\S]*?\);/g)].map((m) => m[0]);
    if (mats.length < 2) throw new Error('no film matrices in this Three');
    ShaderChunk.tonemapping_pars_fragment = chunk.replace(PLAIN, () => `${mats.join('\n')}\n${OURS}`);
  }
  return CustomToneMapping;
}
