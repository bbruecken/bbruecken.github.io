/** The giant golden retriever of Missouri: one smooth skinned coat, glossy face details, and full-body motion. */
import { Group, Matrix4, SkinnedMesh } from 'three';
import type { DogPaint, DogView } from '../places.ts';
import { buildDogGeometries } from './missouri-dog-mesh.ts';
import { createDogRig } from './missouri-dog-rig.ts';

const DOG_VERT_HEAD = 'varying vec3 vDogN;';
const DOG_VERT: readonly (readonly [string, string])[] = [
  ['#include <defaultnormal_vertex>', '$&\n  vDogN = normalize( mat3( modelMatrix ) * objectNormal );'],
];

const COAT_FRAG: readonly (readonly [string, string])[] = [
  ['#include <color_fragment>', `$&
    vec2 furFlow_ = vec2( ( vWorld.x + vWorld.z * 0.65 ) * 0.62, vWorld.y * 1.45 );
    float locks_ = texture2D( uDetail, furFlow_ * vec2( 0.85, 2.2 ) ).r;
    float strands_ = texture2D( uDetail, furFlow_ * vec2( 2.1, 4.8 ) ).b;
    diffuseColor.rgb *= 0.87 + 0.17 * locks_ + 0.09 * strands_;`],
  ['#include <emissivemap_fragment>', `$&
    vec3 dn_ = normalize( vDogN );
    vec3 dv_ = normalize( cameraPosition - vWorld );
    float rim_ = pow( 1.0 - max( 0.0, dot( dn_, dv_ ) ), 2.4 );
    float sunRim_ = 0.38 + 0.62 * max( 0.0, dot( dn_, uSun ) );
    totalEmissiveRadiance += diffuseColor.rgb * rim_ * sunRim_ * 0.32;`],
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

export function createDog(paint: DogPaint): DogView {
  const group = new Group();
  const rig = createDogRig();
  const { coat: coatGeo, gloss: glossGeo } = buildDogGeometries();

  const coatMat = paint({
    key: 'dog_coat',
    vertexHead: DOG_VERT_HEAD,
    fragmentHead: DOG_VERT_HEAD,
    vertex: DOG_VERT,
    fragment: COAT_FRAG,
  });
  const glossMat = paint({
    key: 'dog_gloss',
    vertexHead: DOG_VERT_HEAD,
    fragmentHead: DOG_VERT_HEAD,
    vertex: DOG_VERT,
    fragment: GLOSS_FRAG,
  });

  const coatMesh = new SkinnedMesh(coatGeo, coatMat);
  coatMesh.name = 'dog-coat';
  coatMesh.bind(rig.skeleton, new Matrix4());
  coatMesh.frustumCulled = false;

  const glossMesh = new SkinnedMesh(glossGeo, glossMat);
  glossMesh.name = 'dog-gloss';
  glossMesh.bind(rig.skeleton, new Matrix4());
  glossMesh.frustumCulled = false;

  group.add(rig.root, coatMesh, glossMesh);

  return {
    group,
    update(pose, clock) {
      rig.update(pose, clock);
    },
    dispose() {
      coatGeo.dispose();
      glossGeo.dispose();
      coatMat.dispose();
      glossMat.dispose();
      rig.skeleton.dispose();
    },
  };
}
