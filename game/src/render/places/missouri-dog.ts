/** The giant golden retriever of Missouri: fur shells, layered curved fur locks, grounded anatomy and full-body motion. */
import { Group, Matrix4, SkinnedMesh, type MeshLambertMaterial } from 'three';
import type { DogPaint, DogView } from '../places.ts';
import { createFurTexture } from './missouri-dog-fur.ts';
import { buildDogGeometries } from './missouri-dog-mesh.ts';
import { createDogRig } from './missouri-dog-rig.ts';

const FUR_VERT_HEAD = `
attribute float aFur;
attribute vec3 aFlow;
varying vec3 vDogN;
varying vec3 vRest;
varying vec3 vRestN;
varying vec3 vFlow;
varying float vFur;
`;

const SHELL_VERT_HEAD = `
uniform float uShell;
${FUR_VERT_HEAD}`;

const FUR_FRAG_HEAD = `
uniform sampler2D uFurTex;
varying vec3 vDogN;
varying vec3 vRest;
varying vec3 vRestN;
varying vec3 vFlow;
varying float vFur;

vec3 sampleFurTex( vec3 p, vec3 n, vec3 f, vec2 sc ) {
  vec3 fn = normalize( f + vec3( 0.0, -1e-4, 0.0 ) );
  vec3 an = pow( abs( normalize( n + vec3( 0.0, 1e-4, 0.0 ) ) ), vec3( 4.0 ) );
  an /= max( 1e-4, an.x + an.y + an.z );
  float along = dot( p, fn ) * sc.y;
  vec3 cr = cross( p, fn ) * sc.x;
  // Subtle wavy curl modulation so fur shells read as golden retriever waves at 25-80 m.
  float wX = 0.055 * sin( along * 9.0 + cr.x * 2.5 );
  float wY = 0.055 * sin( along * 9.0 + cr.y * 2.5 );
  float wZ = 0.055 * sin( along * 9.0 + cr.z * 2.5 );
  vec3 tx = texture2D( uFurTex, vec2( cr.x + wX, along ) ).rgb;
  vec3 ty = texture2D( uFurTex, vec2( cr.y + wY, along ) ).rgb;
  vec3 tz = texture2D( uFurTex, vec2( cr.z + wZ, along ) ).rgb;
  return tx * an.x + ty * an.y + tz * an.z;
}
`;

const SHELL_FRAG_HEAD = `
uniform float uShell;
uniform float uCut;
${FUR_FRAG_HEAD}`;

const BASE_VERT: readonly (readonly [string, string])[] = [
  ['#include <begin_vertex>', `$&
    vRest = position;
    vRestN = normalize( normal );
    vFlow = aFlow;
    vFur = aFur;`],
  ['#include <defaultnormal_vertex>', '$&\n  vDogN = normalize( mat3( modelMatrix ) * objectNormal );'],
];

const SHELL_VERT: readonly (readonly [string, string])[] = [
  ['#include <begin_vertex>', `$&
    vRest = position;
    vRestN = normalize( normal );
    vFlow = aFlow;
    vFur = aFur;
    float shellH_ = uShell * aFur;
    vec3 fDir_ = normalize( aFlow + vec3( 0.0, -1e-4, 0.0 ) );
    transformed += normalize( normal ) * ( shellH_ * 0.78 ) + fDir_ * ( shellH_ * 0.64 );`],
  ['#include <defaultnormal_vertex>', '$&\n  vDogN = normalize( mat3( modelMatrix ) * objectNormal );'],
];

const COAT_FRAG: readonly (readonly [string, string])[] = [
  ['#include <color_fragment>', `$&
    vec3 fMed_ = sampleFurTex( vRest, vRestN, vFlow, vec2( 0.18, 0.095 ) );
    vec3 fFine_ = sampleFurTex( vRest, vRestN, vFlow, vec2( 0.46, 0.24 ) );
    float under_ = mix( 1.0, 0.68 + 0.22 * fFine_.g + 0.18 * fMed_.b, smoothstep( 0.05, 0.45, vFur ) );
    float detail_ = 0.88 + 0.16 * fFine_.g + 0.08 * fMed_.b;
    diffuseColor.rgb *= mix( detail_, under_, smoothstep( 0.05, 0.35, vFur ) );`],
  ['#include <emissivemap_fragment>', `$&
    vec3 dn_ = normalize( vDogN );
    vec3 dv_ = normalize( cameraPosition - vWorld );
    float rim_ = pow( 1.0 - max( 0.0, dot( dn_, dv_ ) ), 2.6 );
    float sunRim_ = 0.34 + 0.66 * max( 0.0, dot( dn_, uSun ) );
    float bounce_ = max( 0.0, -dn_.y ) * 0.10;
    totalEmissiveRadiance += diffuseColor.rgb * ( rim_ * sunRim_ * 0.18 + bounce_ );`],
];

const SHELL_FRAG: readonly (readonly [string, string])[] = [
  ['#include <color_fragment>', `$&
    if ( vFur < 0.06 ) discard;
    vec3 fMed_ = sampleFurTex( vRest, vRestN, vFlow, vec2( 0.18, 0.095 ) );
    vec3 fFine_ = sampleFurTex( vRest, vRestN, vFlow, vec2( 0.46, 0.24 ) );
    float tuft_ = fMed_.r * 0.66 + fFine_.r * 0.34;
    float cut_ = uCut * ( 1.08 - 0.18 * smoothstep( 0.20, 0.95, vFur ) );
    if ( tuft_ < cut_ ) discard;
    // Stronger darker-root -> lighter-tip lock shading visible from 25 to 80 m!
    float tipLit_ = mix( 0.74, 1.08, uShell );
    float lockShade_ = 0.78 + 0.24 * fFine_.g + 0.22 * fMed_.b;
    diffuseColor.rgb *= tipLit_ * lockShade_;`],
  ['#include <emissivemap_fragment>', `$&
    vec3 dn_ = normalize( vDogN );
    vec3 dv_ = normalize( cameraPosition - vWorld );
    float rim_ = pow( 1.0 - max( 0.0, dot( dn_, dv_ ) ), 2.1 );
    float sunRim_ = 0.36 + 0.64 * max( 0.0, dot( dn_, uSun ) );
    float bounce_ = max( 0.0, -dn_.y ) * 0.08;
    totalEmissiveRadiance += diffuseColor.rgb * ( rim_ * sunRim_ * ( 0.16 + 0.22 * uShell ) + bounce_ );`],
];

const LOCKS_FRAG: readonly (readonly [string, string])[] = [
  ['#include <color_fragment>', `$&
    vec3 fMed_ = sampleFurTex( vRest, vRestN, vFlow, vec2( 0.22, 0.12 ) );
    vec3 fFine_ = sampleFurTex( vRest, vRestN, vFlow, vec2( 0.56, 0.30 ) );
    diffuseColor.rgb *= 0.86 + 0.20 * fFine_.g + 0.10 * fMed_.b;`],
  ['#include <emissivemap_fragment>', `$&
    vec3 dn_ = normalize( vDogN );
    vec3 dv_ = normalize( cameraPosition - vWorld );
    float rim_ = pow( 1.0 - max( 0.0, dot( dn_, dv_ ) ), 2.4 );
    float sunRim_ = 0.35 + 0.65 * max( 0.0, dot( dn_, uSun ) );
    totalEmissiveRadiance += diffuseColor.rgb * rim_ * sunRim_ * 0.20;`],
];

const GLOSS_VERT_HEAD = 'varying vec3 vDogN;';
const GLOSS_VERT: readonly (readonly [string, string])[] = [
  ['#include <defaultnormal_vertex>', '$&\n  vDogN = normalize( mat3( modelMatrix ) * objectNormal );'],
];
const GLOSS_FRAG: readonly (readonly [string, string])[] = [
  ['#include <emissivemap_fragment>', `$&
    vec3 gn_ = normalize( vDogN );
    vec3 gv_ = normalize( cameraPosition - vWorld );
    vec3 gh_ = normalize( gv_ + uSun );
    float spec_ = pow( max( 0.0, dot( gn_, gh_ ) ), 54.0 ) * 0.72;
    float fres_ = pow( 1.0 - max( 0.0, dot( gn_, gv_ ) ), 3.4 ) * 0.14;
    totalEmissiveRadiance += uGlow * spec_ + vec3( 0.82, 0.88, 0.95 ) * fres_;`],
];

/** 4 alpha-tested fur shell heights and tuft thresholds (opaque depth write, zero sorting glitches). */
const SHELL_LAYERS: readonly (readonly [number, number])[] = [
  [0.25, 0.24],
  [0.50, 0.44],
  [0.75, 0.62],
  [1.00, 0.76],
];

export function createDog(paint: DogPaint): DogView {
  const group = new Group();
  const rig = createDogRig();
  const { coat: coatGeo, locks: locksGeo, gloss: glossGeo } = buildDogGeometries();
  const furTex = createFurTexture();
  const uFurTex = { value: furTex };

  const coatMat = paint({
    key: 'dog_coat',
    uniforms: { uFurTex },
    vertexHead: FUR_VERT_HEAD,
    fragmentHead: FUR_FRAG_HEAD,
    vertex: BASE_VERT,
    fragment: COAT_FRAG,
  });

  const locksMat = paint({
    key: 'dog_locks',
    uniforms: { uFurTex },
    vertexHead: FUR_VERT_HEAD,
    fragmentHead: FUR_FRAG_HEAD,
    vertex: BASE_VERT,
    fragment: LOCKS_FRAG,
  });

  const glossMat = paint({
    key: 'dog_gloss',
    vertexHead: GLOSS_VERT_HEAD,
    fragmentHead: GLOSS_VERT_HEAD,
    vertex: GLOSS_VERT,
    fragment: GLOSS_FRAG,
  });

  const bindInv = new Matrix4();
  const coatMesh = new SkinnedMesh(coatGeo, coatMat);
  coatMesh.name = 'dog-coat';
  coatMesh.bind(rig.skeleton, bindInv);
  coatMesh.frustumCulled = false;

  const shellMats: MeshLambertMaterial[] = [];
  const shellMeshes: SkinnedMesh[] = [];
  for (let i = 0; i < SHELL_LAYERS.length; i++) {
    const [layer, cut] = SHELL_LAYERS[i]!;
    const mat = paint({
      key: 'dog_shell',
      uniforms: { uFurTex, uShell: { value: layer }, uCut: { value: cut } },
      vertexHead: SHELL_VERT_HEAD,
      fragmentHead: SHELL_FRAG_HEAD,
      vertex: SHELL_VERT,
      fragment: SHELL_FRAG,
    });
    const mesh = new SkinnedMesh(coatGeo, mat);
    mesh.name = `dog-shell-${i + 1}`;
    mesh.bind(rig.skeleton, bindInv);
    mesh.frustumCulled = false;
    shellMats.push(mat);
    shellMeshes.push(mesh);
  }

  const locksMesh = new SkinnedMesh(locksGeo, locksMat);
  locksMesh.name = 'dog-locks';
  locksMesh.bind(rig.skeleton, bindInv);
  locksMesh.frustumCulled = false;

  const glossMesh = new SkinnedMesh(glossGeo, glossMat);
  glossMesh.name = 'dog-gloss';
  glossMesh.bind(rig.skeleton, bindInv);
  glossMesh.frustumCulled = false;

  group.add(rig.root, coatMesh, ...shellMeshes, locksMesh, glossMesh);

  return {
    group,
    update(pose, clock) {
      rig.update(pose, clock);
    },
    dispose() {
      coatGeo.dispose();
      locksGeo.dispose();
      glossGeo.dispose();
      furTex.dispose();
      coatMat.dispose();
      locksMat.dispose();
      glossMat.dispose();
      for (const m of shellMats) m.dispose();
      rig.skeleton.dispose();
    },
  };
}
