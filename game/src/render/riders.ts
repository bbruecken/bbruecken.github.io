/** The other players: a bike, a name and a spray of dirt each, simpler the further off they are. */
import {
  CanvasTexture, CircleGeometry, Group, Mesh, Quaternion, ShaderMaterial, Sprite, SpriteMaterial, SRGBColorSpace, Vector3,
} from 'three';
import { JOINT, type BikeSpec, type FallenView, type Ground, type Quat, type Vec3 } from '../contracts/bike.ts';
import type { MapDef, RemoteRider, RiderState } from '../contracts/map.ts';
import { POSES, type RiderPose } from '../contracts/sim.ts';
import { readLook } from '../ride/looks.ts';
import { geometryOf } from '../ride/pose.ts';
import { compressionAt } from '../sim/suspension.ts';
import { Fall, separationOf } from '../sim/fall.ts';
import { add, multiply, rotate, scale } from '../sim/math.ts';
import { TICK_HZ } from '../contracts/sim.ts';
import { TUNING } from '../sim/tuning.ts';
import { BikeModel, type BikeParts } from './bike.ts';
import type { Livery } from './decals.ts';
import type { LostParts } from './lost-parts.ts';
import type { Wetting } from './rinse.ts';
import type { Roost, SprayBody, SpraySource } from './roost-layer.ts';
import type { TumbleDust } from './tumble-dust.ts';
import { under } from './under.ts';
import type { Shared } from './shade.ts';

export const MOST_RIDERS = 7;
/** Beyond this a plain shape will do, m. */
const PLAIN = 32;
const SPRAY = 70;

const dim = (hex: number, k: number) =>
  [16, 8, 0].reduce((sum, s) => sum | (Math.round(((hex >> s) & 255) * k) << s), 0);

export function remoteLivery(r: Pick<RemoteRider, 'id' | 'name' | 'colour' | 'look'>): Livery {
  return { plastic: r.colour, trim: 0xf0eee8, jersey: r.colour, trousers: dim(r.colour, 0.28), number: ((Math.abs(r.id) * 37) % 97) + 2, name: r.name || 'Rider', ...readLook(r.look) };
}

/** The player's own colours, the same as the others see. */
export const playerLivery = (who: { name: string; colour: number }): Partial<Livery> =>
  ({ plastic: who.colour, trim: 0xf0eee8, jersey: who.colour, trousers: dim(who.colour, 0.28), name: who.name });

/** What places the model under the centre of mass. */
export type Frame = Pick<BikeSpec, 'mass' | 'riderMass' | 'comHeight'>;

/** From the centre of mass down to the ground under the bike, where the model has its origin; as the ride's own snapshots do. */
export function standingPoint(s: Pick<RiderState, 'position' | 'orientation' | 'rider'>, spec: Frame, out: { x: number; y: number; z: number }): void {
  const share = spec.riderMass / (spec.mass + spec.riderMass);
  const down = rotate(s.orientation, { x: -s.rider.x * share, y: -spec.comHeight - s.rider.y * share, z: -s.rider.z * share });
  out.x = s.position.x + down.x;
  out.y = s.position.y + down.y;
  out.z = s.position.z + down.z;
}

/** How far each wheel is pushed up under the parked bike, m: movement is drawn from there. */
export function sagOf(spec: BikeSpec): { front: number; rear: number } {
  const weight = (spec.mass + spec.riderMass) * TUNING.gravity;
  return {
    front: compressionAt(spec.front.suspension, weight * spec.comForward * Math.cos(TUNING.chassis.rake)),
    rear: compressionAt(spec.rear.suspension, weight * (1 - spec.comForward)),
  };
}

function nameTag(name: string, colour: number): Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 56;
  const c = canvas.getContext('2d')!;
  c.font = '700 30px system-ui, sans-serif';
  const text = name.slice(0, 16) || 'Rider';
  const wide = Math.min(250, c.measureText(text).width + 46);
  const x = 128 - wide / 2;
  c.fillStyle = 'rgba(14,17,21,0.72)';
  c.beginPath();
  c.roundRect(x, 6, wide, 44, 10);
  c.fill();
  c.fillStyle = `#${colour.toString(16).padStart(6, '0')}`;
  c.fillRect(x + 10, 16, 8, 24);
  c.fillStyle = '#ffffff';
  c.textBaseline = 'middle';
  c.fillText(text, x + 28, 29, 210);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const s = new Sprite(new SpriteMaterial({ map, depthWrite: false, toneMapped: false, fog: false }));
  s.renderOrder = 30;
  return s;
}

const blob = () => new Mesh(new CircleGeometry(1, 20).rotateX(-Math.PI / 2), new ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  uniforms: { uDark: { value: 0.5 } },
  vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
  fragmentShader: 'varying vec2 vAt; uniform float uDark; void main() { float r = 1.0 - min( 1.0, length( vAt ) ); gl_FragColor = vec4( 0.02, 0.018, 0.015, uDark * r * r * ( 3.0 - 2.0 * r ) ); }',
}));

interface Other {
  spec: BikeSpec;
  key: string;
  looks: string;
  tagged: string;
  model: BikeModel;
  sag: { front: number; rear: number };
  tag: Sprite;
  shadow: ReturnType<typeof blob>;
  spray: SpraySource;
  respawns: number;
  seen: number;
  tumble: Tumble;
  scrapes: TumbleDust;
}

/** 1/s: how fast a fallen body goes over to where it really is. */
const NEARING = 6;

/**
 * Another player's rider after a crash. How the body tumbles is worked out here, from how they were
 * riding just before; where it does so comes over the network, so that it ends in the same place for everyone.
 */
export class Tumble {
  private fall: Fall | null = null;
  private left = 0;
  private last: Quat | null = null;
  /** The last moment they were still on the bike, and how it was turning. */
  private riding: { s: RiderState; spin: Vec3 } | null = null;
  view: FallenView | null = null;
  /** How far the body worked out here is moved to be where it really is. */
  private off: Vec3 = { x: 0, y: 0, z: 0 };

  /** Goes over to the true place, a little each frame. */
  private correct(s: RiderState, ground: Ground, dt: number): void {
    const view = this.fall!.view, waist = view.joints[JOINT.waist]!;
    if (s.body) {
      const k = 1 - Math.exp(-NEARING * dt), x = s.position.x + s.body.x - waist.x, z = s.position.z + s.body.z - waist.z;
      const off = { x: this.off.x + (x - this.off.x) * k, y: 0, z: this.off.z + (z - this.off.z) * k };
      // It lies as high above the ground there as here, unless they came to lie on something.
      const over = ground.height(waist.x + off.x, waist.z + off.z) - ground.height(waist.x, waist.z), up = s.position.y + s.body.y - waist.y;
      off.y = this.off.y + ((Math.abs(up - over) > 0.45 ? up : over) - this.off.y) * k;
      this.off = off;
    }
    this.view = { ...view, joints: view.joints.map((j) => add(j, this.off)) };
  }

  step(s: RiderState, spec: BikeSpec, ground: Ground, dt: number, jumped: boolean): void {
    const q = s.orientation, l = this.last;
    this.last = q;
    if (!s.crashed || jumped) {
      this.fall = this.view = null;
      if (jumped) this.riding = null;
    }
    let spin = { x: 0, y: 0, z: 0 };
    if (l && dt > 0) {
      // How far it has turned since the last frame, about which line.
      const d = multiply(q, { x: -l.x, y: -l.y, z: -l.z, w: l.w });
      spin = scale({ x: d.x, y: d.y, z: d.z }, (2 * Math.sign(d.w || 1)) / Math.max(dt, 0.004));
      const fast = Math.hypot(spin.x, spin.y, spin.z);
      if (fast > 9) spin = scale(spin, 9 / fast);
    }
    if (!s.crashed) {
      this.riding = { s, spin };
      return;
    }
    const kind = s.fall ?? 'low side';
    const now = separationOf(spec, ground, kind, { position: s.position, velocity: s.velocity, orientation: q, spin, rider: s.rider });
    if (!this.fall) {
      // The fall starts from how they were riding, as it did for them: what is sent after
      // is the bike already on its own, slowed or stopped by what threw them.
      const was = this.riding;
      let from = now;
      if (was) {
        const v = was.s.velocity;
        from = separationOf(spec, ground, kind, { ...was.s, spin: was.spin });
        // Throwing them one way pushes their bike the other: that says which way it was, when upright.
        const across = ((s.velocity.x - v.x) * v.z - (s.velocity.z - v.z) * v.x) / (Math.hypot(v.x, v.z) || 1);
        if (Math.abs(across) > 0.1) from.side = across < 0 ? 1 : -1;
      }
      this.fall = new Fall(from, true);
      this.fall.follow(now);
      this.off = { x: 0, y: 0, z: 0 };
      this.correct(s, ground, dt);
      this.left = 0;
      return;
    }
    this.fall.follow(now);
    this.left += Math.min(0.1, dt);
    while (this.left >= 1 / TICK_HZ) {
      this.left -= 1 / TICK_HZ;
      this.fall.step();
    }
    this.correct(s, ground, dt);
  }
}

const parts: BikeParts = { frontTravel: 0, rearTravel: 0, frontSpin: 0, rearSpin: 0, steer: 0, rider: 'seated', leanSide: 0, leanForward: 0, leanUp: 0 };

/** Puts a model where a rider is and moves its parts; a `dt` of 1 goes there at once. */
export function poseRider(model: BikeModel, s: RiderState, frame: Frame, sag: { front: number; rear: number }, dt: number): void {
  standingPoint(s, frame, model.root.position);
  model.root.quaternion.set(s.orientation.x, s.orientation.y, s.orientation.z, s.orientation.w);
  parts.frontTravel = s.front - sag.front;
  parts.rearTravel = s.rear - sag.rear;
  parts.frontSpin = s.frontAngle;
  parts.rearSpin = s.rearAngle;
  parts.steer = s.steer;
  model.empty = !!s.home;
  parts.rider = ((POSES as readonly string[]).includes(s.pose) ? s.pose : 'seated') as RiderPose;
  parts.leanSide = s.rider.x;
  parts.leanUp = s.rider.y;
  parts.leanForward = s.rider.z;
  model.carry(s.orientation, s.velocity, s.frontGrounded || s.rearGrounded, parts.frontTravel, parts.rearTravel, dt);
  model.animate(parts, dt);
}

export interface RidersView {
  group: Group;
  update(riders: readonly RemoteRider[], map: MapDef, sunAt: (x: number, z: number) => number, eye: Vector3, dt: number, detail: number, by: Wetting): void;
  /** For another place. */
  wash(): void;
  dispose(): void;
}

const hot = new Vector3(), up = new Vector3(0, 1, 0), lie = new Vector3(), turn = new Quaternion(), about = new Quaternion();

export function createRiders(shared: Shared, roost: Roost, lost: LostParts): RidersView {
  const group = new Group();
  const all = new Map<number, Other>();
  const origin = { x: 0, y: 0, z: 0 };
  const body: SprayBody = {
    spec: null as unknown as BikeSpec, origin, orientation: { x: 0, y: 0, z: 0, w: 1 }, velocity: { x: 0, y: 0, z: 0 },
    steer: 0, omega: [0, 0], load: [1, 1], grounded: [false, false], crashed: false,
  };
  let frame = 0;

  const retag = (o: Other, r: RemoteRider) => {
    o.tag.removeFromParent();
    o.tag.material.map?.dispose();
    o.tag.material.dispose();
    group.add((o.tag = nameTag(r.name, r.colour)));
  };
  const remove = (id: number, o: Other) => {
    lost.forget(o.model);
    o.model.dispose();
    o.tag.removeFromParent();
    o.tag.material.map?.dispose();
    o.tag.material.dispose();
    o.shadow.removeFromParent();
    o.shadow.geometry.dispose();
    o.shadow.material.dispose();
    o.spray.leave();
    all.delete(id);
  };
  const make = (r: RemoteRider, key: string): Other => {
    const o: Other = {
      spec: r.spec, key, looks: '', tagged: `${r.name}|${r.colour}`, model: new BikeModel(geometryOf(r.spec), shared), sag: sagOf(r.spec), tag: nameTag(r.name, r.colour),
      shadow: blob(), spray: roost.join(), respawns: r.respawns, seen: frame, tumble: new Tumble(), scrapes: roost.faller(),
    };
    o.model.mud.use(roost.tones);
    group.add(o.model.root, o.tag, o.shadow);
    all.set(r.id, o);
    return o;
  };

  return {
    group,
    update(riders, map, sunAt, eye, dt, detail, by) {
      const ground: Ground = map.ground;
      frame++;
      for (let i = 0; i < riders.length && i < MOST_RIDERS; i++) {
        const r = riders[i]!, s = r.state;
        let o = all.get(r.id);
        if (o && o.spec !== r.spec) {
          // Often only a fresh copy of the same bike.
          const key = JSON.stringify(geometryOf(r.spec));
          if (key !== o.key) {
            remove(r.id, o);
            o = undefined;
          } else {
            o.spec = r.spec;
            o.sag = sagOf(r.spec);
          }
        }
        const fresh = !o;
        o ??= make(r, JSON.stringify(geometryOf(r.spec)));
        o.seen = frame;
        const named = `${r.name}|${r.colour}`, looks = `${named}|${typeof r.look === 'string' ? r.look : ''}`;
        if (named !== o.tagged) {
          retag(o, r);
          o.tagged = named;
        }
        if (looks !== o.looks) {
          o.looks = looks;
          o.model.setLivery(remoteLivery(r));
        }
        const jumped = fresh || o.respawns !== r.respawns;
        o.respawns = r.respawns;
        if (jumped) o.spray.reset();

        const { spec } = r;
        poseRider(o.model, s, spec, o.sag, jumped ? 1 : dt);
        const { root } = o.model;
        origin.x = root.position.x;
        origin.y = root.position.y;
        origin.z = root.position.z;
        const away = root.position.distanceTo(eye);
        o.model.setDetail(away < PLAIN * detail);
        o.tumble.step(s, spec, ground, dt, jumped);
        const { view: fallen } = o.tumble;
        if (fallen) o.model.fall(fallen, fallen, 1);
        o.model.uniforms.uSunlit.value = sunAt(origin.x, origin.z);
        lost.watch(o.model, s.velocity, ground, jumped);

        if (dt > 0) {
          const f = rotate(s.orientation, { x: 0, y: 0, z: 1 }), flat = Math.hypot(f.x, f.z) || 1;
          const speed = (s.velocity.x * f.x + s.velocity.z * f.z) / flat;
          body.spec = spec;
          body.orientation = s.orientation;
          body.velocity = s.velocity;
          body.steer = s.steer;
          body.omega[0] = speed / spec.front.wheel.radius;
          body.omega[1] = (speed + s.rearSpin) / spec.rear.wheel.radius;
          body.grounded[0] = s.frontGrounded;
          body.grounded[1] = s.rearGrounded;
          body.crashed = s.crashed;
          body.hang = Math.max(-1, Math.min(1, s.rider.x / TUNING.rider.reachSide));
          o.spray.step(body, ground, dt, !roost.on || away > SPRAY * detail ? 0 : away < 25 ? 0.5 : 0.25);
          soil(o.model, o.spray, dt, by);
          const near = away < SPRAY * detail;
          o.scrapes.step(fallen ? { joints: fallen.joints, origin, orientation: s.orientation } : null, ground, dt, near ? roost.much * (away < 25 ? 0.7 : 0.35) : 0, o.model.mud);
          const smoke = o.model.damage.get('smoke');
          o.model.show.step(spec, s.rpm, s.throttle, s.velocity, dt, near && !s.crashed ? roost : null);
          if (smoke > 0 && near) roost.smoke(o.model.hot(hot), smoke, spec.powertrain.kind === 'electric', dt);
        }

        o.tag.position.set(s.position.x, s.position.y + 1.2 + 0.022 * Math.min(away, 45), s.position.z);
        // The same size on screen from near to middling far, then smaller.
        const k = 0.04 * Math.min(away, 45);
        o.tag.scale.set(k * 4.57, k, 1);
        o.tag.visible = away > 3 && away < 160;
        o.tag.material.opacity = Math.min(1, (away - 3) / 2, (160 - away) / 40);

        const on = under(ground, origin.y), floor = on.height(origin.x, origin.z), n = on.normal(origin.x, origin.z);
        const height = Math.max(0, origin.y - floor);
        o.shadow.position.set(origin.x, floor + 0.02, origin.z);
        turn.setFromUnitVectors(up, lie.set(n.x, n.y, n.z));
        const heading = Math.atan2(root.quaternion.w * root.quaternion.y + root.quaternion.x * root.quaternion.z, 0.5 - root.quaternion.x ** 2 - root.quaternion.y ** 2);
        o.shadow.quaternion.copy(turn).multiply(about.setFromAxisAngle(up, heading));
        o.shadow.scale.set(0.5 + height * 0.12, 1, 1.15 + height * 0.1);
        o.shadow.material.uniforms.uDark!.value = 0.62 / (1 + height * 0.6);
      }
      for (const [id, o] of all) if (o.seen !== frame) remove(id, o);
    },
    wash() {
      for (const o of all.values()) {
        o.model.mud.use(roost.tones);
        o.model.mud.wash();
        o.spray.reset();
      }
    },
    dispose() {
      for (const [id, o] of all) remove(id, o);
    },
  };
}

const hub = new Vector3();
const wheels = { speed: 0, front: { grounded: false, surface: 'loam', slip: 0 }, rear: { grounded: false, surface: 'loam', slip: 0 }, landing: 0 } as Parameters<BikeModel['mud']['update']>[0];

/** Passes what the tyres are doing on to the dirt on the bike. */
export function soil(model: BikeModel, spray: Pick<SpraySource, 'shown' | 'surfaces' | 'grounded' | 'landing' | 'speed'>, dt: number, by: Wetting): void {
  // Under water nothing sticks.
  const [front, rear] = [model.frontWheel, model.rearWheel].map((w) => {
    w.getWorldPosition(hub);
    return hub.y - 0.22 < (by.water(hub.x, hub.z) ?? -Infinity);
  });
  wheels.speed = spray.speed;
  wheels.landing = rear ? 0 : spray.landing;
  wheels.front.grounded = spray.grounded[0] && !front;
  wheels.front.surface = spray.surfaces[0];
  wheels.front.slip = spray.shown[0]!;
  wheels.rear.grounded = spray.grounded[1] && !rear;
  wheels.rear.surface = spray.surfaces[1];
  wheels.rear.slip = spray.shown[1]!;
  model.mud.update(wheels, dt);
  model.wet(by, dt);
}
