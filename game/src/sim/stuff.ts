/** What breakable things are made of, for the ear and the hand, and what they do to the bike. Reads the sim, never writes to it. */
import type { Break, Quat, Solid, SolidKind, Vec3 } from '../contracts/bike.ts';
import { TICK_HZ } from '../contracts/sim.ts';
import { BREAKS, speedOf, wayOf, type World } from './breaks.ts';
import { clamp, unrotate } from './math.ts';

export type Stuff = 'wood' | 'plastic' | 'metal' | 'straw' | 'rubber' | 'leaves' | 'clay' | 'paper' | 'glass';
export const STUFF: Partial<Record<SolidKind, Stuff>> = {
  cone: 'plastic', post: 'wood', flag: 'plastic', banner: 'wood', sign: 'metal', fence: 'wood', barrier: 'metal', bale: 'straw',
  tyres: 'rubber', bench: 'wood', planter: 'clay', cactus: 'leaves', bush: 'leaves', branch: 'wood', crate: 'wood', pallet: 'wood', bin: 'plastic',
  carton: 'paper', barrel: 'plastic', pot: 'clay', tree: 'leaves', glass: 'glass', roundbale: 'straw',
};
/** Gives before it hurts anything. */
const SOFT: ReadonlySet<Stuff> = new Set<Stuff>(['straw', 'rubber', 'leaves', 'paper']);

export interface Blow { stuff: Stuff; /** 0 to 1. */ strength: number; x: number; z: number; /** It broke, rather than bent or held. */ broke: boolean }

export function blowOf(kind: SolidKind, speed: number, broke: boolean, x: number, z: number): Blow {
  const heavy = BREAKS[kind]?.mass ?? 25;
  return { stuff: STUFF[kind] ?? 'wood', strength: clamp((0.25 + 0.02 * heavy) * (0.35 + speed / 14) * (broke ? 1 : 0.7), 0.08, 1), x, z, broke };
}

/** Tells what has happened in a world since it was last asked. Jumps in a replay are no news. */
export function createEars() {
  let world: World | null = null, epoch = 0, thudded = 0;
  const FRESH = 0.15 * TICK_HZ;
  return (now: World): readonly Blow[] => {
    if (now === world && now.epoch === epoch && now.thudded === thudded) return [];
    const out: Blow[] = [];
    if (now === world) {
      for (let i = now.list.length - 1; i >= 0; i--) {
        const b = now.list[i]!;
        if (now.tick - b.at > FRESH) break;
        if (told.has(b)) continue;
        told.add(b);
        const s = now.partsOf(b.n)[0];
        if (s) out.push(blowOf(s.kind, speedOf(b), b.stage === 2, s.x, s.z));
      }
      const news = now.thudded - thudded;
      if (news > 0) for (const t of now.thuds.slice(-news)) if (now.tick - t.tick < FRESH && STUFF[t.solid.kind]) out.push(blowOf(t.solid.kind, t.speed, false, t.solid.x, t.solid.z));
    }
    world = now;
    ({ epoch, thudded } = now);
    return out;
  };
}
const told = new WeakSet<Break>();

/**
 * How a break hurts the bike that did it: how hard, as a sudden change of speed in m/s
 * for `Damage.strike`, and from which side, in the bike's own axes.
 */
export function harm(b: Break, s: Solid, at: Vec3, q: Quat): { size: number; push: Vec3 } | null {
  const stuff = STUFF[s.kind]!, mass = BREAKS[s.kind]?.mass ?? 0;
  const much = Math.min(0.6, 0.025 * mass) * Math.min(1.6, speedOf(b) / 15) * (SOFT.has(stuff) ? 0.3 : 1) * (b.stage === 2 ? 1 : 0.6);
  if (much < 0.03) return null;
  const way = wayOf(b);
  const from = unrotate(q, { x: -way.x, y: 0, z: -way.z });
  // Where along it the bike met it.
  let { x, z } = s;
  if (s.shape === 'box') {
    const [sin, cos] = [Math.sin(s.heading), Math.cos(s.heading)];
    const along = clamp((at.x - x) * sin + (at.z - z) * cos, -s.half, s.half);
    x += along * sin;
    z += along * cos;
  }
  const to = unrotate(q, { x: x - at.x, y: 0, z: z - at.z });
  const aside = clamp(to.x / 0.35, -1, 1) * Math.min(1, Math.abs(to.x) / 0.12);
  const push = { x: from.x - aside, y: 0, z: from.z };
  const l = Math.hypot(push.x, push.z) || 1;
  return { size: 1.5 + 7 * much, push: { x: push.x / l, y: 0, z: push.z / l } };
}
