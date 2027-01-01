/** The baby on the back of a bike: it waves and looks around, and when the bike goes down it floats off under a little parachute, unhurt. */
import { BufferGeometry, DoubleSide, Group, Mesh, MeshLambertMaterial, Quaternion, SphereGeometry, Vector3 } from 'three';
import { Kit } from '../render/kit.ts';
import type { Mud } from '../render/mud.ts';
import type { Wetting } from '../render/rinse.ts';
import { Baby } from './baby.ts';
import { Grubby } from './grubby.ts';

/** Where it sits, in the bike's own space: on the back of the seat. */
const SEAT = new Vector3(0, 0.985, -0.6), SIZE = 0.86;
/** How high it goes up in a fall, m, how long it takes to get there, s, and how fast it comes down again, m/s. */
const UP = { high: 2.6, takes: 0.7, sinks: 0.35, least: 1.2 };

function canopy(): BufferGeometry {
  const k = new Kit(), colors = [0xe8453c, 0xfff6e4, 0x2f86d6, 0xfff6e4];
  for (let i = 0; i < 8; i++)
    k.color(colors[i % 4]!).add(new SphereGeometry(0.62, 3, 5, (i * Math.PI) / 4, Math.PI / 4, 0, Math.PI * 0.42).translate(0, 0.62, 0));
  k.color(0xf0ece0);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    k.bar([0, 0.22, 0], [0.59 * Math.cos(a), 0.78, 0.59 * Math.sin(a)], 0.005, 0.005, 3, true);
  }
  return k.build();
}

const turn = new Quaternion(), at = new Vector3();

export class Passenger {
  readonly group = new Group();
  private baby = new Baby({ helmet: true });
  private grubby = new Grubby(this.baby.skin);
  private chute = new Mesh(canopy(), new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }));
  private time = Math.random() * 9;

  constructor() {
    this.chute.position.y = 0.3;
    this.chute.visible = false;
    this.group.add(this.baby.group, this.chute);
    this.group.scale.setScalar(SIZE);
    this.group.traverse((o) => void (o.castShadow = true));
    this.sit(0);
  }

  /** On the seat. */
  sit(dt: number): void {
    this.time += dt;
    this.chute.visible = false;
    this.group.position.copy(SEAT);
    this.group.quaternion.identity();
    this.baby.pose('ride', this.time, dt);
  }

  /** `t` s after a fall began, over a bike that lies as `root` does. */
  float(t: number, root: { position: Vector3; quaternion: Quaternion }, dt: number): void {
    this.time += dt;
    const rise = Math.min(1, t / UP.takes), up = rise * rise * (3 - 2 * rise);
    const high = Math.max(UP.least, UP.high - UP.sinks * Math.max(0, t - UP.takes));
    turn.copy(root.quaternion).invert();
    at.set(0.25 * Math.sin(this.time * 1.3) * up, high, 0).applyQuaternion(turn);
    this.group.position.copy(SEAT).lerp(at, up);
    this.group.quaternion.identity().slerp(turn, up);
    this.chute.visible = t > 0.25;
    this.baby.pose('happy', this.time, dt);
  }

  /** Gets as dirty as the back of the bike, and is washed where it is touched. */
  soil(mud: Mud): void {
    this.grubby.soil(mud);
  }
  wash(by: Wetting): void {
    this.grubby.wash(by);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.baby.dispose();
    this.chute.geometry.dispose();
    this.chute.material.dispose();
  }
}
