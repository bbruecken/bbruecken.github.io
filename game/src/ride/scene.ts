import type { Ears } from '../audio/others.ts';
/** Draws a ride or a replay on a map. It only reads what it is given. */
import { Color, type Material, type Mesh, MeshBasicMaterial, type Object3D, PCFShadowMap, PerspectiveCamera, type SkinnedMesh, Vector3, WebGLRenderer } from 'three';
import { JOINT, type BikeSpec, type BikeView } from '../contracts/bike.ts';
import type { Part } from './check.ts';
import type { MapDef, RemoteRider } from '../contracts/map.ts';
import { BikeModel, bikeModelOf, DEFAULT_LIVERY } from '../render/bike.ts';
import { ChaseCamera } from '../render/chase.ts';
import type { Livery } from '../render/decals.ts';
import { createContact } from '../render/contact.ts';
import { Early } from '../render/early.ts';
import { createFeel, type Rush } from '../render/feel.ts';
import { DoorHeart } from '../family/heart.ts';
import type { FamilyState, Role } from '../family/house.ts';
import { FamilyRoom, fovFor } from '../family/room.ts';
import { roomAt } from '../family/visit.ts';
import { Fire } from '../render/fire.ts';
import { SwingView } from '../render/swings.ts';
import { GhostView, type GhostRider } from '../render/ghost.ts';
import { LooseShade } from '../render/loose-shade.ts';
import { LostParts } from '../render/lost-parts.ts';
import { createMapView, type MapView } from '../render/map-view.ts';
import { fineAtSlants } from '../render/textures.ts';
import { stepsOf, AUTO, Governor, START, type Quality, type QualityName } from '../render/quality.ts';
import { createPost, type Post } from '../render/post.ts';
import { createRiders, soil } from '../render/riders.ts';
import { waterOf, type Wetting } from '../render/rinse.ts';
import { createRoost } from '../render/roost-layer.ts';
import { useTone } from '../render/tone.ts';
import { createShared, makeFine } from '../render/shade.ts';
import { createStreaks } from '../render/streaks.ts';
import { rotate } from '../sim/math.ts';
import type { GraphicsSettings } from './graphics.ts';
import { onFire } from './lava.ts';
import { geometryOf, mixVec, placeBike } from './pose.ts';
import type { RideSession } from './session.ts';
import { Studio, type StageView } from './studio.ts';

/** What can be drawn: the ride, or a replay of one. */
export type Drawable = Pick<RideSession, 'previous' | 'current' | 'spec' | 'respawns' | 'damage' | 'world'> & Partial<Pick<RideSession, 'input' | 'clock' | 'swings'>> & { crashReason?: string | null; reason?: string | null } & { sim: { view: BikeView } };

const FOV = 62;
/** Each bike's own plastics and trim. */
const PLASTICS: Record<string, readonly [plastic: number, trim: number]> = {
  'bike-gas-125': [0xe2450f, 0xf0eee8], 'bike-gas-250': [0x1b57c0, 0xf2f0ea], 'bike-gas-450': [0xc9151e, 0xf0eee8],
  'bike-electric-mx': [0x17a06a, 0x16181b], 'bike-electric-pro': [0xe8b414, 0x17191c],
};

export class RideScene {
  readonly renderer: WebGLRenderer;
  private camera = new PerspectiveCamera(FOV, 1, 0.12, 1600);
  readonly chase = new ChaseCamera();
  bike: BikeModel | null = null;
  private bikeKey = '';
  private fitted: BikeSpec | null = null;
  private respawns = -1;
  private shared = createShared();
  readonly roost = createRoost(undefined, this.shared);
  private scrapes = this.roost.faller();
  readonly under = new LooseShade();
  readonly lost = new LostParts(this.shared, this.under);
  private others = createRiders(this.shared, this.roost, this.lost);
  private remote: readonly RemoteRider[] = [];
  private ghost = new GhostView();
  private racing: GhostRider | null = null;
  private contact = createContact();
  private feel = createFeel();
  private streaks = createStreaks(this.shared);
  private options: { rush: Rush; shake: boolean; blur: boolean } = { rush: 'normal', shake: true, blur: true };
  /** Only there on Ultra. */
  private post: Post | null = null;
  private built: Quality | null = null;
  private steps: readonly Quality[] = AUTO;
  private rider: Partial<Livery> = {};
  private early: Early;
  private view: MapView;
  private fire!: Fire;
  private swings!: SwingView;
  private water: { map: MapDef | null; at: Wetting['water'] } = { map: null, at: () => null };
  private heart: DoorHeart | null = null;
  private indoors: { room: FamilyRoom; eye: Vector3; to: Vector3 } | null = null;
  private quality: Quality = AUTO[START]!;
  private wanted: QualityName = 'auto';
  private governor = new Governor();
  private size = { width: 1, height: 1, ratio: 1 };
  private eye = new Vector3();
  private ahead = new Vector3();
  private hot = new Vector3();
  private middle = new Vector3();
  private rays = new Color();
  private air = new Color();

  /** `opaque`: a canvas that cannot be seen through. Only to find out what that costs. */
  constructor(canvas: HTMLCanvasElement, private map: MapDef, opaque = false) {
    // The soft edges of leaves write how much they cover, and what is behind the canvas shines through there: black adds nothing.
    // An opaque canvas would do too, but some browsers can only imitate one, which may have its price.
    canvas.style.background = '#000';
    const wish = { antialias: true, powerPreference: 'high-performance', depth: true, stencil: false } as const;
    const context = opaque ? canvas.getContext('webgl2', { ...wish, alpha: false }) : null;
    this.renderer = new WebGLRenderer(context ? { canvas, context, ...wish } : { canvas, ...wish });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.toneMapping = useTone();
    // Ultra draws in several passes: they are counted together.
    this.renderer.info.autoReset = false;
    this.early = new Early(this.renderer);
    this.view = this.enter();
  }

  private enter(): MapView {
    this.built = this.quality;
    makeFine(this.quality.post);
    const view = createMapView(this.renderer, this.map, this.quality, this.shared, this.under);
    const { sun, scene, look } = view;
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(this.quality.shadow);
    // Only bikes are drawn into it, so it can be small and sharp: hills and trees have theirs baked.
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.012;
    this.roost.use(look);
    this.roost.water = waterOf(this.map);
    this.air.setHex(look.horizon, 'srgb-linear');
    this.rays.setHex(look.indoors ? 0 : look.sun, 'srgb-linear').multiplyScalar(0.42);
    this.roost.onRoll = (x0, z0, x1, z1, amount) => {
      view.wear.press(x0, z0, x1, z1, amount);
      view.farm?.tread(x0, z0, x1, z1);
    };
    this.others.wash();
    this.lost.forget(null);
    scene.add(this.roost.group, this.others.group, this.ghost.group, this.contact.mesh, this.lost.group, this.under.mesh, this.streaks.mesh);
    this.streaks.colour.setHex(this.roost.tones.hardpack, 'srgb-linear').lerp(new Color(1, 0.97, 0.9), 0.55);
    if (this.bike) {
      scene.add(this.bike.root);
      this.bike.mud.use(this.roost.tones);
    }
    this.fire = new Fire(this.map);
    this.swings = new SwingView(this.map, this.shared);
    scene.add(this.fire.group, this.swings.group);
    this.heart = this.map.door ? new DoorHeart(this.map.door, this.map.ground) : null;
    if (this.heart) scene.add(this.heart.mesh);
    this.wash();
    this.respawns = -1;
    this.early.start();
    return view;
  }

  /** Moves to another place. Everything made for the old one is given back. */
  setMap(map: MapDef): void {
    if (map === this.map) return;
    this.map = map;
    this.rebuild();
  }

  private rebuild(): void {
    this.fire.dispose();
    this.swings.dispose();
    this.heart?.dispose();
    this.view.dispose();
    this.renderer.renderLists.dispose();
    this.view = this.enter();
  }

  /** Where the camera hears from, for the other riders' engines; `going` is the followed bike's velocity. */
  ears(going: { x: number; z: number } = { x: 0, z: 0 }): Ears {
    const { position: p, matrixWorld: { elements: e } } = this.camera;
    return { x: p.x, y: p.y, z: p.z, rightX: e[0]!, rightZ: e[2]!, vx: going.x, vz: going.z };
  }

  /** The other players, as they are now. Call before `render`; those left out are gone. */
  setRemote(riders: readonly RemoteRider[]): void {
    this.remote = riders;
  }

  /** The ghost of the best lap, as it is now; null for none. Call before `render`. */
  setGhost(ghost: GhostRider | null): void {
    this.racing = ghost;
  }

  /** The player's own name, number and colours, where they differ from the bike's. */
  setLivery(rider: Partial<Livery>): void {
    this.rider = rider;
    if (this.bike && this.fitted) this.bike.setLivery(this.liveryOf(this.fitted));
    this.dressGhost();
  }
  /** Gives the ghost the rider's own shapes so fitted parts show on it too. */
  private dressGhost(): void {
    const root = this.ghost.group.children[0];
    const model = root && bikeModelOf(root);
    if (!model) return;
    model.setShapes(this.rider.style);
    for (const child of model.mesh.parent?.children ?? [])
      if ((child as SkinnedMesh).isSkinnedMesh) (child as SkinnedMesh).geometry = model.mesh.geometry;
  }
  private liveryOf(spec: BikeSpec): Livery {
    const [plastic, trim] = PLASTICS[spec.id] ?? [DEFAULT_LIVERY.plastic, DEFAULT_LIVERY.trim];
    return { ...DEFAULT_LIVERY, plastic, trim, ...this.rider };
  }

  private studio: Studio | null = null;
  /** Draws just the player's bike instead of the ride, for this frame. `covered` is what of the page lies under a panel. */
  stage(spec: BikeSpec, view: StageView, covered: { right: number; bottom: number }): void {
    if (this.unseen) return;
    this.studio ??= new Studio(this.renderer, this.shared);
    this.studio.dress(spec, this.liveryOf(spec));
    this.studio.render(view, this.size.width, this.size.height, covered);
  }
  /** Puts it away again. */
  strike(): void {
    this.studio?.dispose();
    this.studio = null;
  }

  /** A clean bike, for a new session. */
  wash(): void {
    this.bike?.mud.wash();
  }

  setGraphics(g: GraphicsSettings): void {
    this.options = g;
    if (g.quality === this.wanted) return;
    this.wanted = g.quality;
    this.steps = stepsOf(g.quality);
    this.governor = g.quality === 'auto' ? new Governor() : new Governor(0, this.steps, true);
    this.use(this.steps[this.governor.step]!);
  }

  private use(q: Quality): void {
    this.quality = q;
    this.roost.amount = q.particles;
    if (q.post) this.post ??= createPost(this.renderer, this.shared);
    else {
      this.post?.dispose();
      this.post = null;
    }
    this.roost.soft = q.post;
    // The map's own shade and its shaders are finer on Ultra. All other levels share theirs.
    if (this.built && q.post !== this.built.post) this.rebuild();
    this.resize(this.size.width, this.size.height, this.size.ratio);
  }

  /** A different bike has its wheels in different places, so the model is rebuilt. */
  private fit(session: Drawable): BikeModel {
    if (this.bike && session.spec === this.fitted && this.bikeKey) return this.bike;
    this.fitted = session.spec;
    const key = `${session.spec.id}${JSON.stringify(geometryOf(session.spec))}`;
    if (this.bike && key === this.bikeKey) return this.bike;
    const old = this.bike;
    const bike = new BikeModel(geometryOf(session.spec), this.shared);
    bike.setLivery(this.liveryOf(session.spec));
    bike.mud.use(this.roost.tones);
    if (old) {
      bike.mud.cover.set(old.mud.cover);
      bike.mud.wet.set(old.mud.wet);
      bike.rinse.copy(old.rinse);
      this.lost.forget(old);
      old.dispose();
    }
    this.bike = bike;
    this.bikeKey = key;
    this.view.scene.add(bike.root);
    return bike;
  }

  resize(width: number, height: number, pixelRatio: number, share = 1): void {
    this.size = { width, height, ratio: pixelRatio };
    this.renderer.setPixelRatio(Math.min(this.quality.pixels, pixelRatio) * share);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  render(session: Drawable, blend: number, dt: number): void {
    const bike = this.fit(session);
    bike.damage = session.damage;
    const snap = session.respawns !== this.respawns;
    this.respawns = session.respawns;
    const { previous: a, current: b } = session;
    const { view } = session.sim;
    bike.carry(view.orientation, view.velocity, b.frontGrounded || b.rearGrounded, b.frontTravel, b.rearTravel, snap ? 1 : dt);
    placeBike(bike, a, b, blend, snap ? 1 : dt);

    const { ground } = session.world;
    this.lost.watch(bike, view.velocity, ground, snap);
    this.lost.update(dt);
    const machine = mixVec(a.position, b.position, blend);
    // Off the bike it is the rider who is followed, without a jump.
    const { fallen } = b;
    const body = fallen && mixVec((a.fallen ?? fallen).joints[JOINT.waist]!, fallen.joints[JOINT.waist]!, blend);
    const position = body ? mixVec(machine, body, Math.min(1, fallen.time / 0.35)) : machine;
    const { orientation, crashed } = session.sim.view;
    const velocity = fallen?.velocity ?? session.sim.view.velocity;
    const up = rotate(orientation, { x: 0, y: 1, z: 0 });
    if (snap) {
      this.roost.lift();
      this.feel.reset();
      this.post?.reset();
    }
    this.view.wreckage.update(session.world, blend);
    this.effects(session, dt);
    const { landing } = this.roost.main;
    const feel = this.feel.update({
      velocity, grounded: !crashed && (b.frontGrounded || b.rearGrounded), landing: dt > 0 ? landing : 0, rough: bike.rough,
    }, dt, this.options);
    this.shared.uRush.value = feel.rush;
    this.streaks.update(velocity, Math.min(0.85, Math.max(0, feel.rush - 0.6) * 1.7));
    this.chase.update({
      position, velocity, forward: rotate(orientation, { x: 0, y: 0, z: 1 }),
      settled: !crashed && b.rearGrounded && up.y > 0.5,
      bike: fallen ? machine : null, back: feel.back, rise: feel.rise,
    }, ground, dt, snap);
    const { eye, target } = this.chase;
    this.shared.uClear.value.set(position.x, position.y + 0.2, position.z, fallen ? Math.min(1, fallen.time / 0.4) : 0);

    this.camera.position.set(eye.x, eye.y + feel.drop, eye.z);
    this.camera.lookAt(target.x, target.y, target.z);
    if (feel.tilt !== 0) this.camera.rotateX(feel.tilt);
    if (Math.abs(this.camera.fov - FOV - feel.widen) > 0.01) {
      this.camera.fov = FOV + feel.widen;
      this.camera.updateProjectionMatrix();
    }

    this.follow(dt);
    // On somebody else's bike, that is where to look.
    const { along } = this, centre = (along && this.remote.find((r) => r.id === along.id)?.state.position) ?? position;
    bike.empty = !!along;
    if (centre !== position) this.shared.uClear.value.set(centre.x, centre.y + 0.2, centre.z, 0);
    this.heart?.update(dt, !this.indoors);
    // The bike stands where the room is drawn.
    bike.root.visible = this.contact.mesh.visible = !this.indoors;
    if (this.indoors) {
      this.camera.position.copy(this.indoors.eye);
      this.camera.lookAt(this.indoors.to);
      const fov = fovFor(this.camera.aspect, this.indoors.room.view.fov);
      if (this.camera.fov !== fov) {
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();
      }
    }

    const shape = geometryOf(session.spec);
    this.contact.place(bike.root, shape.frontZ, shape.rearZ, ground);
    bike.uniforms.uSunlit.value = this.view.sunAt(position.x, position.z);
    this.eye.copy(this.camera.position);
    this.camera.getWorldDirection(this.ahead);
    this.roost.near = Math.hypot(eye.x - position.x, eye.y - position.y, eye.z - position.z);
    this.others.update(this.remote, this.map, this.view.sunAt, this.eye, dt, this.quality.detail, this.wetting(session));
    this.ghost.update(this.racing, position, this.eye, this.ahead, this.map.ground, dt);
    this.ghost.prepare(session.spec);
    this.dressGhost();
    this.roost.flush();
    // Others who fell in lava are seen to burn too; nobody has to tell.
    const burning = this.remote.filter((r) => r.state.crashed && onFire(this.map, r.state.position)).map((r) => r.state.position);
    if (crashed && (session.crashReason ?? session.reason) === 'burned') burning.unshift(machine, ...(body ? [body] : []));
    this.fire.update(session.clock ?? 0, burning, this.eye, dt);
    this.swings.update(session.clock ?? 0, position, this.eye, dt, session.swings);
    this.view.update(this.eye, this.ahead, dt, this.quality);
    const { sun } = this.view;
    // No wider than a bike can fill, or than reaches others close by: ground outside it skips the shadow's lookups.
    const lens = sun.shadow.camera;
    // Those who hover at the edge must not switch it to and fro.
    const near = lens.right > 3 ? 10 : 7;
    let reach = 2.2;
    // Wide enough for a rider and a bike lying apart.
    if (fallen) reach = Math.min(6, 2.2 + Math.ceil(Math.hypot(position.x - machine.x, position.z - machine.z)));
    for (let i = 0; i < this.remote.length; i++) {
      const p = this.remote[i]!.state.position;
      if (Math.hypot(p.x - centre.x, p.z - centre.z) < near) reach = Math.max(reach, 4);
    }
    const map = reach > 3 ? this.quality.shadow : this.quality.shadow / 2;
    if (lens.right !== reach) {
      Object.assign(lens, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 70 });
      lens.updateProjectionMatrix();
    }
    if (map !== sun.shadow.mapSize.x) {
      sun.shadow.mapSize.setScalar(map);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    // The higher the bike is, the softer the edge of its shadow; plain shadows on all other levels.
    sun.shadow.radius = this.post ? 1 + 2.4 * Math.min(3, Math.max(0, position.y - ground.height(position.x, position.z) - 1.1)) : 1;
    sun.target.position.set(centre.x, centre.y, centre.z);
    sun.position.copy(sun.target.position).addScaledVector(this.shared.uSun.value, 30);
    if (this.left !== 'tracks') this.view.wear.flush(this.renderer);
    this.draw(centre, dt, this.options.blur && !this.indoors);
  }

  /** Goes into the house of this map, or comes out with null. What is outside goes on and is seen through the window. */
  visit(on: boolean): void {
    if (on === !!this.indoors || (on && !this.map.door)) return;
    if (!on) {
      this.indoors!.room.group.removeFromParent();
      this.indoors!.room.dispose();
      this.indoors = null;
      return;
    }
    const door = this.map.door!, at = roomAt(door), room = new FamilyRoom();
    room.group.position.set(at.x, this.map.ground.height(door.x, door.z) + 1.5, at.z);
    room.group.rotation.y = at.heading;
    room.group.updateMatrixWorld(true);
    const world = (p: readonly [number, number, number]) => room.group.localToWorld(new Vector3(...p));
    this.indoors = { room, eye: world(room.view.eye), to: world(room.view.look) };
    this.view.scene.add(room.group);
  }
  /** The player whose bike this one sits on as the baby, how far they look round, rad, and the camera for it. */
  private along: { id: number; look: number; turned: number; chase: ChaseCamera; fresh: boolean } | null = null;
  /** Sits on the back of another player's bike: the camera follows that one. Null gets off. */
  sitWith(id: number | null, look = 0): void {
    if (id === null) this.along = null;
    else if (this.along?.id === id) this.along.look = look;
    else this.along = { id, look, turned: 0, chase: new ChaseCamera(), fresh: true };
  }
  private follow(dt: number): void {
    const { along } = this, r = along && this.remote.find((o) => o.id === along.id);
    if (!along || !r) return;
    const { position, velocity, orientation, crashed, rearGrounded } = r.state;
    along.chase.update({ position, velocity, forward: rotate(orientation, { x: 0, y: 0, z: 1 }), settled: !crashed && rearGrounded }, this.map.ground, dt, along.fresh);
    along.fresh = false;
    along.turned += (along.look * 2.6 - along.turned) * (1 - Math.exp(-5 * dt));
    const { eye, target } = along.chase, c = Math.cos(along.turned), s = Math.sin(along.turned), dx = eye.x - target.x, dz = eye.z - target.z;
    const x = target.x + dx * c + dz * s, z = target.z + dz * c - dx * s;
    this.camera.position.set(x, Math.max(eye.y, this.map.ground.height(x, z) + 0.6), z);
    this.camera.lookAt(target.x, target.y, target.z);
  }
  /** Moves the two of them, as `me` may see it. */
  family(state: FamilyState, me: Role, time: number, dt: number): void {
    this.indoors?.room.update(state, me, time, dt);
  }

  /** Nothing is drawn while this is set, everything else goes on. */
  unseen = false;
  private hidden: Object3D[] = [];
  private left: Part | null = null;
  private plain: MeshBasicMaterial | null = null;
  private painted: { mesh: Mesh; material: Mesh['material'] }[] = [];

  /** Leaves one thing out of the picture until told otherwise: to find out what it costs. */
  leave(part: Part | null): void {
    const { view, post } = this, soft = (m: Mesh) => (m.material as Material).alphaToCoverage;
    for (const { mesh, material } of this.painted) mesh.material = material;
    const things = view.props.children as Mesh[], leaves = things.filter((m) => m.isMesh && (soft(m) || m.userData.soft));
    const people = things.filter((m) => m.isMesh && (m.material as Material).customProgramCacheKey().startsWith('people'));
    const edges = (on: boolean) => {
      for (const m of leaves) {
        const material = m.material as Material;
        m.userData.soft = true;
        if (material.alphaToCoverage !== on) Object.assign(material, { alphaToCoverage: on, needsUpdate: true });
      }
    };
    edges(part !== 'edges');
    this.painted = [];
    if (part === 'ground') {
      this.plain ??= new MeshBasicMaterial({ color: 0x6a5238 });
      view.terrain.traverse((o) => void ((o as Mesh).isMesh && this.painted.push({ mesh: o as Mesh, material: (o as Mesh).material })));
      for (const { mesh } of this.painted) mesh.material = this.plain;
    }
    this.hidden = part === 'grass' ? [view.flora] : part === 'leaves' ? leaves : part === 'people' ? people
      : part === 'props' ? things.filter((m) => !leaves.includes(m) && !people.includes(m)) : part === 'far' ? [view.backdrop]
      : part === 'sky' ? [view.sky] : part === 'bike' && this.bike ? [this.bike.root, this.contact.mesh]
      : part === 'dust' ? [this.roost.group, this.streaks.mesh, view.motes] : [];
    if ((part === 'slant') !== (this.left === 'slant')) fineAtSlants(part !== 'slant');
    this.renderer.shadowMap.autoUpdate = part !== 'shadow';
    if (post) Object.assign(post.parts, { corners: part === 'corners' ? 0 : 1, small: part === 'corners' ? 0 : 1, glow: part === 'glow' ? 0 : 1, rays: part === 'rays' ? 0 : 1 });
    const fewer = part === 'pixels';
    if (fewer !== (this.left === 'pixels')) this.resize(this.size.width, this.size.height, this.size.ratio, fewer ? Math.SQRT1_2 : 1);
    this.left = part;
  }

  private draw(rider: { x: number; y: number; z: number }, dt: number, blur: boolean): void {
    if (this.unseen) return;
    const { scene, look } = this.view, { hidden } = this;
    for (const o of hidden) o.traverse((x) => x.layers.disable(0));
    this.renderer.info.reset();
    this.early.before();
    if (this.post && this.left !== 'post') this.post.render(scene, this.camera, this.middle.set(rider.x, rider.y + 0.75, rider.z), dt, blur && this.left !== 'blur', look.indoors ? 0.75 : 0.5, {
        way: this.shared.uSun.value, rays: this.rays, air: this.air, glow: this.shared.uGlow.value, thick: look.haze * 0.9,
      });
    else this.renderer.render(scene, this.camera);
    this.early.after(scene);
    for (const o of hidden) o.traverse((x) => x.layers.enable(0));
  }

  /** What washes: water, and a dog's tongue. */
  private wetting(session: Drawable): Wetting {
    if (this.water.map !== this.map) this.water = { map: this.map, at: waterOf(this.map) };
    return { water: this.water.at, licks: this.swings.licks(session.clock ?? 0, session.swings) };
  }

  /** Spray, tracks and dirt for a frame's worth of riding. Draws nothing. */
  effects(session: Drawable, dt: number): void {
    if (!(dt > 0)) return;
    const { ground } = session.world;
    this.roost.update(session, ground, dt);
    const bike = this.fit(session);
    soil(bike, this.roost.main, dt, this.wetting(session));
    const { fallen, orientation } = session.sim.view;
    this.scrapes.step(fallen ? { joints: fallen.joints, origin: session.current.origin, orientation } : null, ground, dt, this.roost.much, bike.mud);
    const smoke = session.damage.get('smoke');
    const { view } = session.sim;
    bike.show.step(session.spec, view.powertrain.rpm, session.input?.throttle ?? 0, view.velocity, dt, view.crashed ? null : this.roost);
    if (smoke > 0) this.roost.smoke(bike.hot(this.hot), smoke, session.spec.powertrain.kind === 'electric', dt);
  }

  /** The time since the last frame and what the chip took for finished ones, ms: lets Auto turn things down. A level chosen by hand only gives up pixels, and only when far too slow. */
  paced(ms: number, gpu: readonly number[]): void {
    if (this.governor.frame(ms, gpu)) this.use(this.steps[this.governor.step]!);
  }

  /** Whatever a new map still paints bit by bit, all at once: for pictures. */
  finish(): void {
    this.view.finish();
  }

  /** A picture from anywhere, for checks. */
  look(eye: Vector3, target: Vector3): void {
    this.camera.position.copy(eye);
    this.camera.lookAt(target);
    this.camera.getWorldDirection(this.ahead);
    this.view.update(eye, this.ahead, 0, this.quality);
    this.draw(target, 0, false);
  }

  /** Gives everything back; the scene is of no use afterwards. */
  dispose(): void {
    this.fire.dispose();
    this.swings.dispose();
    this.heart?.dispose();
    this.view.dispose();
    this.strike();
    this.post?.dispose();
    this.others.dispose();
    this.ghost.dispose();
    this.streaks.dispose();
    this.contact.dispose();
    this.roost.dispose();
    this.lost.dispose();
    this.under.dispose();
    this.bike?.dispose();
    this.renderer.dispose();
  }

  get info(): { calls: number; triangles: number; geometries: number; textures: number; programs: number; step: number } {
    const { render, memory, programs } = this.renderer.info;
    return {
      calls: render.calls, triangles: render.triangles, geometries: memory.geometries, textures: memory.textures,
      programs: programs?.length ?? 0, step: this.governor.step,
    };
  }
}
