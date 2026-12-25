/** A fall on the rider's own screen, and the same fall as another player sees it, from what is sent. */
import { JOINT, type Ground, type Solid, type Vec3 } from '../src/contracts/bike.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { RemoteTrack } from '../src/net/interp.ts';
import { decodeSample, encodeSample } from '../src/net/protocol.ts';
import { stateOfView } from '../src/net/state.ts';
import { Tumble } from '../src/render/riders.ts';
import { flatGround } from '../src/sim/index.ts';
import { bike, knockDown } from './sim-rider.ts';

const flat = flatGround('hardpack');
const behind = (solid: Partial<Solid>): Ground => {
  const all = [{ x: 0, z: 30, heading: 0, half: 0, bottom: -1, ...solid } as Solid];
  return { ...flat, solids: { all, near: () => all } };
};
export const PLACES: Record<string, Ground> = {
  open: flat,
  wall: behind({ kind: 'wall', shape: 'box', radius: 0.3, half: 6, top: 3, heading: Math.PI / 2 }),
  planter: behind({ kind: 'planter', shape: 'box', radius: 0.7, half: 0.7, bottom: 0, top: 0.6 }),
  pole: behind({ kind: 'pole', shape: 'round', radius: 0.12, top: 6 }),
};

export type How = 'knocked' | 'nose' | 'hit';

export function seen(how: How, ground: Ground, kmh: number, { id = 'bike-gas-250', latency = 40, phase = 0, seconds = 7 } = {}) {
  const spec = BIKES.get(id)!;
  const b = bike(0.25, ground, id);
  const v = kmh / 3.6;
  if (how === 'hit') b.start(30 - 9, v);
  else b.start(0, v);
  if (how === 'nose') {
    b.sim.reset({ x: 0, y: 1.5, z: 0 }, 0);
    b.sim.launch({ x: 0, y: 1, z: v }, { x: 1.4, y: 0, z: 0 });
  }
  const track = new RemoteTrack(), far = new Tumble();
  const mail: { at: number; data: Uint8Array }[] = [];
  const own: (Vec3 | null)[] = [];
  const path: number[] = [];
  let theirs: Vec3 | null = null, down = -1;
  const waist = (j: readonly Vec3[]) => j[JOINT.waist]!;
  for (let tick = 0; tick < seconds * 240; tick++) {
    if (how === 'knocked' && tick === 60) knockDown(b);
    else b.step(how === 'nose' ? { frontBrake: 1, leanForward: 1 } : { throttle: how === 'hit' ? 0.4 : 0.15 });
    const view = b.sim.view;
    own.push(view.fallen ? { ...waist(view.fallen.joints) } : null);
    if (view.crashed && down < 0) down = tick;
    const now = 1000 + (tick * 1000) / 240;
    if ((tick + phase) % 8 === 0)
      mail.push({
        at: now + latency,
        data: encodeSample({ time: now, respawns: 0, lap: 0, distance: 0, state: stateOfView(view, { rearOmega: 0, rearRadius: 0.3, throttle: 0, pose: 'seated' }) }),
      });
    while (mail.length && mail[0]!.at <= now) track.push(decodeSample(mail.shift()!.data)!, now);
    if (tick % 4 !== 0) continue;
    const shown = track.show(now, 1000 / 60);
    if (!shown) continue;
    far.step(shown.state, spec, ground, 1 / 60, false);
    if (!far.view) continue;
    theirs = { ...waist(far.view.joints) };
    const then = own[Math.round(((shown.time - 1000) * 240) / 1000)];
    if (then) path.push(Math.hypot(theirs.x - then.x, theirs.z - then.z));
  }
  const mine = own[own.length - 1];
  if (!mine || !theirs) return null;
  return {
    rest: Math.hypot(theirs.x - mine.x, theirs.y - mine.y, theirs.z - mine.z),
    path: Math.max(0, ...path),
    mine, theirs, kind: b.sim.view.fallen!.kind,
  };
}
