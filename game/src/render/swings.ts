/** Draws what swings over the lane, where `ride/swings.ts` says it is, and the heads that follow whoever rides by. */
import { Group, Mesh, MeshLambertMaterial, Vector2, type BufferGeometry, type Vector3 } from 'three';
import type { Vec3 } from '../contracts/bike.ts';
import type { MapDef, Swing, Watcher } from '../contracts/map.ts';
import { armAt, Swings } from '../ride/swings.ts';
import { Kit } from './kit.ts';
import { PLACES, type DogView } from './places.ts';
import type { Lick } from './rinse.ts';
import { decorate, type Shared } from './shade.ts';

/** Further than this a head stays as it is, m; how far it turns, rad, and how fast, 1/s. */
const LOOKS = { from: 45, most: 1.7, rate: 5 };
/** How far the middle of a tail or a tongue lags behind, as a share of its length. */
const LAG = 0.1;
/** From the middle of a big dog to its neck, m. */
export const DOG_NECK = 9;
/** Drawn this far, m. */
const VIEW = 700;

const STILL = { x: 0, y: 0, z: 0 };

export class SwingView {
  readonly group = new Group();
  private arms: { swing: Swing; mesh: Mesh<BufferGeometry, MeshLambertMaterial>; bend: { value: Vector2 } }[] = [];
  private dogs: { swing: Swing; view: DogView; tail?: Swing }[] = [];
  /** Where nobody else knows where the dogs look, as when a ride is played back. */
  private own = new Swings();
  private heads: { watcher: Watcher; mesh: Mesh<BufferGeometry, MeshLambertMaterial>; turn: number }[] = [];

  constructor(private map: Pick<MapDef, 'swings' | 'watchers' | 'theme' | 'ground'>, shared: Shared) {
    const place = PLACES[map.theme], { ground } = map;
    const count = { tongue: 0, tail: 0, hammer: 0 };
    for (const swing of map.swings ?? []) {
      const build = place?.swinging?.[swing.kind];
      if (!build) continue;
      const kit = new Kit(), bend = { value: new Vector2() }, long = swing.reach.toFixed(2);
      build(kit, swing.reach, swing.thick, count[swing.kind]++);
      const material = decorate(new MeshLambertMaterial({ vertexColors: true }), shared, {
        key: `swing_${swing.kind}_${long}`, uniforms: { uBend: bend }, vertexHead: 'uniform vec2 uBend;',
        vertex: [['#include <begin_vertex>', `$&\n  transformed.xy += uBend * sin( 3.1416 * clamp( position.z / ${long}, 0.0, 1.0 ) );`]],
      });
      const mesh = new Mesh(kit.build(), material);
      mesh.rotation.order = 'YXZ';
      mesh.frustumCulled = false;
      this.arms.push({ swing, mesh, bend });
      this.group.add(mesh);
    }
    for (const swing of map.swings ?? []) {
      if (swing.kind !== 'tongue' || !place?.dog) continue;
      const view = place.dog((patch = { key: 'dog' }) => decorate(new MeshLambertMaterial({ vertexColors: true }), shared, patch));
      const x = swing.x - DOG_NECK * Math.sin(swing.mid), z = swing.z - DOG_NECK * Math.cos(swing.mid);
      view.group.position.set(x, ground.height(x, z), z);
      view.group.rotation.y = swing.mid;
      this.dogs.push({ swing, view, tail: map.swings!.find((s) => s.kind === 'tail') });
      this.group.add(view.group);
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
  update(clock: number, rider: Vec3, eye: Vector3, dt: number, swings?: Swings): void {
    for (const { swing: s, view, tail } of this.dogs) {
      const dog = (swings ?? this.own).dog(s);
      if (!swings) dog.step(clock, [{ position: rider, velocity: STILL }], dt);
      view.group.visible = Math.hypot(s.x - eye.x, s.z - eye.z) < VIEW;
      if (view.group.visible) view.update(dog.pose(clock, tail), clock, dt);
    }
    for (const { swing: s, mesh, bend } of this.arms) {
      mesh.visible = Math.hypot(s.x - eye.x, s.z - eye.z) < VIEW;
      if (!mesh.visible) continue;
      const aim = s.kind === 'tongue' ? (swings ?? this.own).dog(s).aim : null, { from, to } = armAt(s, this.map.ground, clock, aim);
      const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
      const heading = s.kind === 'hammer' ? s.mid : Math.atan2(dx, dz);
      const ahead = dx * Math.sin(heading) + dz * Math.cos(heading), long = Math.hypot(ahead, dy);
      mesh.position.set(from.x, from.y, from.z);
      mesh.rotation.set(-Math.atan2(dy, ahead), heading, 0);
      mesh.scale.set(1, 1, long / s.reach);
      if (s.kind === 'hammer') continue;
      const before = armAt(s, this.map.ground, clock - 0.05, aim);
      const turned = Math.atan2(before.to.x - before.from.x, before.to.z - before.from.z) - heading;
      // How fast it goes round, whichever way it points.
      const lag = (a: number) => LAG * s.reach * Math.max(-1, Math.min(1, Math.atan2(Math.sin(a), Math.cos(a)) * 12));
      const rose = Math.atan2(before.to.y - before.from.y, Math.hypot(before.to.x - before.from.x, before.to.z - before.from.z)) - Math.atan2(dy, ahead);
      bend.value.set(lag(turned), s.kind === 'tail' ? lag(rose * 0.6) : 0);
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

  /** The tongues, where they are now. */
  licks(clock: number, swings?: Swings): Lick[] {
    return (this.map.swings ?? []).filter((s) => s.kind === 'tongue')
      .map((s) => ({ ...armAt(s, this.map.ground, clock, (swings ?? this.own).dog(s).aim), thick: s.thick }));
  }

  dispose(): void {
    for (const { view } of this.dogs) view.dispose();
    for (const { mesh } of [...this.arms, ...this.heads]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.group.removeFromParent();
  }
}
