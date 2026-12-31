/** Draws what swings over the lane, where `ride/swings.ts` says it is, and the heads that follow whoever rides by. */
import { Group, Mesh, MeshLambertMaterial, Vector3, type BufferGeometry } from 'three';
import type { Vec3 } from '../contracts/bike.ts';
import type { MapDef, Swing, Watcher } from '../contracts/map.ts';
import { armAt } from '../ride/swings.ts';
import { Kit } from './kit.ts';
import { PLACES } from './places.ts';
import { decorate, type Shared } from './shade.ts';

/** Further than this a head stays as it is, m; how far it turns, rad, and how fast, 1/s. */
const LOOKS = { from: 45, most: 1.7, rate: 5 };
/** How far the middle of a tail or a tongue lags behind, as a share of its length. */
const LAG = 0.1;
/** Drawn this far, m. */
const VIEW = 700;

export class SwingView {
  readonly group = new Group();
  private arms: { swing: Swing; mesh: Mesh<BufferGeometry, MeshLambertMaterial>; bend: { value: number } }[] = [];
  private heads: { watcher: Watcher; mesh: Mesh<BufferGeometry, MeshLambertMaterial>; turn: number }[] = [];

  constructor(private map: Pick<MapDef, 'swings' | 'watchers' | 'theme' | 'ground'>, shared: Shared) {
    const place = PLACES[map.theme], { ground } = map;
    const count = { tongue: 0, tail: 0, hammer: 0 };
    for (const swing of map.swings ?? []) {
      const build = place?.swinging?.[swing.kind];
      if (!build) continue;
      const kit = new Kit(), bend = { value: 0 }, long = swing.reach.toFixed(2);
      build(kit, swing.reach, swing.thick, count[swing.kind]++);
      const material = decorate(new MeshLambertMaterial({ vertexColors: true }), shared, {
        key: `swing_${swing.kind}_${long}`, uniforms: { uBend: bend }, vertexHead: 'uniform float uBend;',
        vertex: [['#include <begin_vertex>', `$&\n  transformed.x += uBend * sin( 3.1416 * clamp( position.z / ${long}, 0.0, 1.0 ) );`]],
      });
      const mesh = new Mesh(kit.build(), material);
      mesh.rotation.order = 'YXZ';
      mesh.frustumCulled = false;
      this.arms.push({ swing, mesh, bend });
      this.group.add(mesh);
    }
    for (const watcher of map.watchers ?? []) {
      if (!place?.head) continue;
      const kit = new Kit();
      place.head(kit);
      const mesh = new Mesh(kit.build(), decorate(new MeshLambertMaterial({ vertexColors: true }), shared, { key: 'watcher' }));
      mesh.position.set(watcher.x, ground.height(watcher.x, watcher.z) + watcher.high, watcher.z);
      this.heads.push({ watcher, mesh, turn: 0 });
      this.group.add(mesh);
    }
  }

  /** Once a frame: the clock they go by, where the rider is, and where it is seen from. */
  update(clock: number, rider: Vec3, eye: Vector3, dt: number): void {
    for (const { swing: s, mesh, bend } of this.arms) {
      mesh.visible = Math.hypot(s.x - eye.x, s.z - eye.z) < VIEW;
      if (!mesh.visible) continue;
      const { from, to } = armAt(s, this.map.ground, clock);
      const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
      const heading = s.kind === 'hammer' ? s.mid : Math.atan2(dx, dz);
      const ahead = dx * Math.sin(heading) + dz * Math.cos(heading), long = Math.hypot(ahead, dy);
      mesh.position.set(from.x, from.y, from.z);
      mesh.rotation.set(-Math.atan2(dy, ahead), heading, 0);
      mesh.scale.set(1, 1, long / s.reach);
      if (s.kind === 'hammer') continue;
      const before = armAt(s, this.map.ground, clock - 0.05);
      const turned = Math.atan2(before.to.x - before.from.x, before.to.z - before.from.z) - heading;
      // How fast it goes round, whichever way it points.
      bend.value = LAG * s.reach * Math.max(-1, Math.min(1, Math.atan2(Math.sin(turned), Math.cos(turned)) * 12));
    }
    for (const h of this.heads) {
      const { watcher: w } = h, dx = rider.x - w.x, dz = rider.z - w.z;
      let to = 0;
      if (Math.hypot(dx, dz) < LOOKS.from) {
        const off = Math.atan2(dx, dz) - w.heading;
        to = Math.max(-LOOKS.most, Math.min(LOOKS.most, Math.atan2(Math.sin(off), Math.cos(off))));
      }
      h.turn += (to - h.turn) * (1 - Math.exp(-LOOKS.rate * dt));
      h.mesh.rotation.y = w.heading + h.turn;
    }
  }

  dispose(): void {
    for (const { mesh } of [...this.arms, ...this.heads]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.group.removeFromParent();
  }
}
