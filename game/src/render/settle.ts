/** Keeps a picture painted once, and gives back what was only needed to paint it: samples and depth, several times its own size. */
import { BufferAttribute, BufferGeometry, Camera, LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, ShaderMaterial, WebGLRenderTarget, type WebGLRenderer } from 'three';

/** Returns a plain copy of `from` with smaller versions of itself, and disposes `from`. */
export function settle(renderer: WebGLRenderer, from: WebGLRenderTarget): WebGLRenderTarget {
  const to = new WebGLRenderTarget(from.width, from.height, { depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  const material = new ShaderMaterial({
    uniforms: { uFrom: { value: from.texture } }, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false,
    vertexShader: 'void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: 'uniform sampler2D uFrom; void main() { gl_FragColor = texelFetch( uFrom, ivec2( gl_FragCoord.xy ), 0 ); }',
  });
  const sheet = new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), material);
  sheet.frustumCulled = false;
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(to);
  renderer.render(sheet, new Camera());
  renderer.setRenderTarget(before);
  sheet.geometry.dispose();
  material.dispose();
  from.dispose();
  return to;
}
