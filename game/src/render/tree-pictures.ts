/**
 * Pictures of trees for those far off: each kind drawn once from the side, its colour and which way every bit
 * of it faces. A far tree is then two triangles turned to the camera, lit like the real one.
 */
import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera, Scene, ShaderMaterial,
  Vector4, WebGLRenderTarget, type Texture, type WebGLRenderer,
} from 'three';

const CELL_W = 192, CELL_H = 384;

export interface TreePictures {
  colour: Texture;
  facing: Texture;
  /** A flat stand-in for the nth shape. */
  card(n: number): BufferGeometry;
  dispose(): void;
}

export function drawTrees(renderer: WebGLRenderer, shapes: readonly BufferGeometry[], leaves: Texture, alphaTest: number): TreePictures {
  const cards = shapes.map((g) => {
    const p = g.getAttribute('position');
    let wide = 0, high = 0;
    for (let i = 0; i < p.count; i++) {
      wide = Math.max(wide, Math.hypot(p.getX(i), p.getZ(i)));
      high = Math.max(high, p.getY(i));
    }
    return { wide: wide * 1.02, high: high * 1.02 };
  });
  const paint = (what: 'colour' | 'facing'): WebGLRenderTarget => {
    const target = new WebGLRenderTarget(CELL_W * shapes.length, CELL_H, {
      samples: 4, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter,
    });
    const material = new ShaderMaterial({
      side: DoubleSide, toneMapped: false, vertexColors: true, uniforms: { uLeaves: { value: leaves } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vC; void main() { vUv = uv; vN = normal; vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      // The root of the colour, as dark greens would show steps in 8 bits.
      fragmentShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vC; uniform sampler2D uLeaves;
        void main() { vec4 c = texture2D( uLeaves, vUv ); if ( c.a < ${alphaTest.toFixed(2)} ) discard;
        gl_FragColor = vec4( ${what === 'colour' ? 'sqrt( c.rgb * vC )' : 'normalize( vN ) * 0.5 + 0.5'}, 1.0 ); }`,
    });
    const scene = new Scene(), mesh = new Mesh(shapes[0]!, material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    const before = { target: renderer.getRenderTarget(), colour: renderer.getClearColor(new Color()), alpha: renderer.getClearAlpha(), auto: renderer.autoClear };
    renderer.setRenderTarget(target);
    // What shows at the edges of leaves once it is small.
    if (what === 'colour') renderer.setClearColor(new Color(0.3, 0.34, 0.24), 0.004);
    else renderer.setClearColor(new Color(0.5, 0.8, 0.5), 0.004);
    renderer.clear();
    renderer.autoClear = false;
    shapes.forEach((g, i) => {
      const { wide, high } = cards[i]!;
      const camera = new OrthographicCamera(-wide, wide, high, 0, 0, 40);
      camera.position.z = 20;
      camera.updateMatrixWorld();
      target.viewport.set(i * CELL_W + 1, 0, CELL_W - 2, CELL_H);
      renderer.setRenderTarget(target);
      mesh.geometry = g;
      renderer.render(scene, camera);
    });
    renderer.autoClear = before.auto;
    renderer.setRenderTarget(before.target);
    renderer.setClearColor(before.colour, before.alpha);
    material.dispose();
    return target;
  };
  const colour = paint('colour'), facing = paint('facing');
  const made: BufferGeometry[] = [];
  return {
    colour: colour.texture, facing: facing.texture,
    card(n) {
      const { wide, high } = cards[n]!, at = new Vector4((n * CELL_W + 1) / (CELL_W * shapes.length), 0, ((n + 1) * CELL_W - 1) / (CELL_W * shapes.length), 1);
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array([-wide, 0, 0, wide, 0, 0, wide, high, 0, -wide, high, 0]), 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
      g.setAttribute('uv', new BufferAttribute(new Float32Array([at.x, 0, at.z, 0, at.z, 1, at.x, 1]), 2));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      made.push(g);
      return g;
    },
    dispose() {
      colour.dispose();
      facing.dispose();
      for (const g of made) g.dispose();
    },
  };
}
