/** Fire from a gas bike's exhaust and the light strip of an electric one. Looks only: it reads the ride and changes nothing in it. */
import { Color, Vector3 } from 'three';
import type { BikeSpec, Vec3 } from '../contracts/bike.ts';
import { mouthsOf, type Engine } from './bike-mesh.ts';
import { ACCENTS, type BikeUniforms } from './bike-material.ts';
import { TINT } from './model-kit.ts';
import type { Effect, PipeShape } from './style.ts';

/** Color, second color, and whether it is sparks. */
const FIRE = {
  pop: { colour: 0xff7a1c, speck: 0xffd060, sparks: false },
  blue: { colour: 0x3a7cff, speck: 0xd8ecff, sparks: false },
  plasma: { colour: 0xffc030, speck: 0xfff0b0, sparks: true },
} as const;
export type Fire = (typeof FIRE)[keyof typeof FIRE];
/** What puts the flames in the air. */
export interface Flames { flame(at: Vec3, back: Vec3, fire: Fire): void }

const at = new Vector3(), way = new Vector3(), OTHER = new Color(0x18d8ff), OWN = new Color(ACCENTS.plasma);
/** Seconds a backfire lasts, and flames a second while it burns. */
const BURST = 0.16, RATE = 110;

export class ExhaustShow {
  private effect: Effect = 'none';
  private pipe: PipeShape = 'stock';
  private hot = 0;
  private clock = 0;
  private burst = 0;
  private owed = 0;
  private throttle = 0;
  private revs = 0;

  constructor(private bike: { root: { position: Vector3; quaternion: { x: number; y: number; z: number; w: number } }; uniforms: BikeUniforms; geometry: { engine?: Engine } }) {}

  use({ effect, pipeShape }: { effect: Effect; pipeShape: PipeShape }): void {
    this.effect = effect;
    this.pipe = pipeShape;
    this.light(0);
  }

  private light(work: number): void {
    const { uShine, uTints } = this.bike.uniforms, { effect } = this;
    if (this.bike.geometry.engine !== 'electric') return void uShine.value.set(0, effect === 'ember' ? this.hot : 0);
    if (effect === 'none') return void uShine.value.set(0, 0);
    // It brightens with the power; the louder ones also move.
    const pulse = effect === 'blue' ? 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(this.clock * 7)) : 1;
    uShine.value.set((0.75 + 0.6 * work) * pulse, 0);
    if (effect === 'plasma') for (const t of [TINT.accent, TINT.edge]) uTints.value[t]!.lerpColors(OWN, OTHER, 0.5 + 0.5 * Math.sin(this.clock * 2.2));
  }

  /** Once a frame. `flames` is null where none can be seen. */
  step(spec: BikeSpec, rpm: number, throttle: number, velocity: Vec3, dt: number, flames: Flames | null): void {
    if (this.effect === 'none' || !(dt > 0)) return;
    this.clock = (this.clock + dt) % 1000;
    const revs = Math.min(1, rpm / spec.powertrain.limitRpm), work = throttle * revs;
    this.hot += (Math.min(1, 0.12 + 1.1 * work) - this.hot) * (1 - Math.exp(-dt * (work > this.hot ? 1.1 : 0.5)));
    this.light(work);
    const { effect } = this;
    if (spec.powertrain.kind !== 'electric' && effect !== 'ember') {
      // Off the gas at high revs, or into the next gear.
      const shut = this.throttle > 0.45 && throttle < 0.25 && revs > 0.45, shifted = this.revs - revs > 0.1 && throttle > 0.5 && dt < 0.1;
      if (shut || shifted) this.burst = BURST * (shut ? 1.5 : 1);
      this.burst = Math.max(0, this.burst - dt);
      const steady = effect === 'blue' && throttle > 0.8 && revs > 0.72 ? 0.5 : 0;
      this.owed = Math.min(6, this.owed + RATE * dt * (this.burst > 0 ? 1 : steady));
      if (this.burst <= 0 && steady === 0) this.owed = 0;
      if (flames) this.fire(FIRE[effect as keyof typeof FIRE], velocity, flames);
      else this.owed = 0;
    }
    // Followed slowly, so that a lever let go over a few frames counts too.
    this.throttle = throttle > this.throttle ? throttle : Math.max(throttle, this.throttle - dt * 6);
    this.revs = revs;
  }

  private fire(fire: Fire, velocity: Vec3, flames: Flames): void {
    const { root, geometry } = this.bike, mouths = mouthsOf(geometry.engine ?? 'two-stroke', this.pipe);
    for (; this.owed >= 1; this.owed--) {
      const [x, y, z] = mouths[Math.floor(this.owed) % mouths.length]!;
      at.set(x, y, z - 0.04).applyQuaternion(root.quaternion as never).add(root.position);
      way.set(0, 0.12, -1).applyQuaternion(root.quaternion as never).multiplyScalar(fire.sparks ? 3.4 : 2.4).add(velocity as Vector3);
      flames.flame(at, way, fire);
    }
  }
}
