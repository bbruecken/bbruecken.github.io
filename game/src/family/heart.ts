/** A heart that bobs before the front door: somebody is home. Seen from the track, so that riders find their way there. */
import { ExtrudeGeometry, Mesh, MeshLambertMaterial, Shape } from 'three';
import type { MapDef } from '../contracts/map.ts';

const HIGH = 2.5, WIDE = 0.9;

export class DoorHeart {
  readonly mesh: Mesh<ExtrudeGeometry, MeshLambertMaterial>;
  private y: number;

  constructor(door: NonNullable<MapDef['door']>, ground: MapDef['ground']) {
    const s = new Shape();
    s.moveTo(0, -0.5);
    s.bezierCurveTo(-0.75, 0.05, -0.55, 0.6, -0.25, 0.6);
    s.bezierCurveTo(-0.08, 0.6, 0, 0.45, 0, 0.36);
    s.bezierCurveTo(0, 0.45, 0.08, 0.6, 0.25, 0.6);
    s.bezierCurveTo(0.55, 0.6, 0.75, 0.05, 0, -0.5);
    const shape = new ExtrudeGeometry(s, { depth: 0.16, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 8 });
    shape.translate(0, 0, -0.08);
    this.mesh = new Mesh(shape, new MeshLambertMaterial({ color: 0xf0506e, emissive: 0x6a1428 }));
    this.mesh.scale.setScalar(WIDE);
    this.y = ground.height(door.x, door.z) + HIGH;
    this.mesh.position.set(door.x, this.y, door.z);
  }

  update(dt: number, shown: boolean): void {
    this.mesh.visible = shown;
    this.mesh.rotation.y += dt * 1.4;
    this.mesh.position.y = this.y + 0.12 * Math.sin(this.mesh.rotation.y * 1.7);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.removeFromParent();
  }
}
