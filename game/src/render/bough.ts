/** A low bough on a tree, at the height and reach bikes meet it. */
import { Vector3, type BufferGeometry } from 'three';
import type { Theme } from '../contracts/map.ts';
import { BOUGH } from '../maps/solids.ts';
import { LEAVES, NEEDLES } from './foliage-texture.ts';
import type { P3 } from './kit.ts';
import { seeded } from './rand.ts';
import { Crown } from './trees.ts';

/** From the middle of the trunk out along +Z. */
export function boughShape(theme: Theme, variant: number): BufferGeometry {
  const next = seeded(variant + 70), y = BOUGH.heights[variant % 3]!, long = BOUGH.reach, crown = new Crown();
  const at = (t: number): P3 => [0.06 * Math.sin(t * 5 + variant), y - 0.05 + 0.08 * t + 0.03 * Math.sin(t * 7), t * long];
  for (let i = 0; i < 3; i++) crown.wood.bar(at(i / 3), at((i + 1) / 3), 0.045 - 0.01 * i, 0.035 - 0.01 * i, 5, true);
  const spray = (from: P3, out: Vector3, size: number) => {
    const roll = (next() - 0.5) * 1.1, side = new Vector3(-out.z, 0, out.x).normalize().applyAxisAngle(out, roll).multiplyScalar(size * 0.42);
    const p = (s: number, t: number): P3 => [from[0] + side.x * s + out.x * size * t, from[1] + side.y * s + out.y * size * t, from[2] + side.z * s + out.z * size * t];
    const light = 0.8 + 0.3 * next();
    crown.card(p(-1, 0), p(1, 0), p(1, 1), p(-1, 1), theme === 'forest' || theme === 'alpine' ? NEEDLES : LEAVES,
      new Vector3(out.x * 0.5, 0.85, out.z * 0.5).normalize(), 0.7 * light, light, (next() - 0.5) * 0.12, false);
  };
  for (let i = 0; i < 9; i++) {
    const t = 0.34 + 0.6 * (i / 8), way = i % 2 ? 1 : -1;
    spray(at(t), new Vector3(way * (0.8 - 0.5 * t), 0.15 - 0.45 * next(), 0.6).normalize(), 0.72 - 0.15 * t);
    if (i % 3 === 0) crown.wood.bar(at(t), [at(t)[0] + way * 0.25, at(t)[1] + 0.03, at(t)[2] + 0.2], 0.014, 0.006, 4, true);
  }
  spray(at(0.85), new Vector3(0, 0.05, 1), 0.5);
  return crown.build();
}
