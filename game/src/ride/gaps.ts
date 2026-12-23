/** Measures the drawn wheels against the ground: the check that they neither float nor sink. */
import { Vector3 } from 'three';
import type { Ground } from '../contracts/bike.ts';
import { TYRE_SECTION, type BikeModel } from '../render/bike.ts';

const SAMPLES = 180;
const p = new Vector3();

/** Smallest clearance of a drawn tyre over the ground, m. Negative = sunk in. */
function gap(model: BikeModel, front: boolean, ground: Ground): number {
  const wheel = front ? model.frontWheel : model.rearWheel;
  const hoop = (front ? model.geometry.frontRadius : model.geometry.rearRadius) - TYRE_SECTION;
  let lowest = Infinity;
  for (let i = 0; i < SAMPLES; i++) {
    const a = (i / SAMPLES) * Math.PI * 2;
    p.set(0, Math.cos(a) * hoop, Math.sin(a) * hoop).applyMatrix4(wheel.matrixWorld);
    lowest = Math.min(lowest, (p.y - ground.height(p.x, p.z)) * ground.normal(p.x, p.z).y - TYRE_SECTION);
  }
  return lowest;
}

export function wheelGaps(model: BikeModel, ground: Ground): { front: number; rear: number } {
  model.root.updateMatrixWorld(true);
  return { front: gap(model, true, ground), rear: gap(model, false, ground) };
}
