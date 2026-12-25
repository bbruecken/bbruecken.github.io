/** Several computers' riders on flat ground, each seeing the others late and unevenly, as over Wi-Fi. */
import type { Ground } from '../src/contracts/bike.ts';
import { RemoteTrack } from '../src/net/interp.ts';
import { nowOf } from '../src/net/online.ts';
import { stateOfView } from '../src/net/state.ts';
import { quantise, Rig } from '../src/ride/rig.ts';
import { buildSpec, defaultConfig } from '../src/ride/setup.ts';
import { createBumps, type Other } from '../src/sim/bump.ts';
import { IDLE } from './sim-fixture.ts';

export const FLAT: Ground = { height: () => 0, normal: () => ({ x: 0, y: 1, z: 0 }), surface: () => 'hardpack' };

export interface Entry {
  x: number; z: number; y?: number; heading?: number; speed?: number; assist?: number;
  throttle?: number; steer?: number; down?: boolean;
}

export interface Outcome {
  crashed: (string | null)[];
  knocks: number[];
  highest: number;
  fastest: number;
  /** Sideways and forward movement from where it would have been alone, m. */
  moved: number[];
  final: { x: number; z: number; speed: number }[];
  finite: boolean;
  pushes: number;
}

export function run(entries: Entry[], seconds: number, { delay = 70, jitter = 60, bumps = true, seed = 3 } = {}): Outcome {
  let s = seed;
  const random = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const riders = entries.map((e, i) => {
    const assist = e.assist ?? 0.5;
    const { spec } = buildSpec({ ...defaultConfig(), assist });
    const heading = e.heading ?? 0;
    const rig = new Rig(spec, FLAT, assist, { x: e.x, y: e.y ?? 0, z: e.z, heading }, null);
    const speed = e.speed ?? 0;
    const launched = { x: Math.sin(heading) * speed, y: 0, z: Math.cos(heading) * speed };
    if (speed) rig.sim.launch(launched);
    const met = createBumps({ id: () => i + 1, mass: spec.mass + spec.riderMass, assist });
    return {
      e, i, rig, spec, met, tracks: new Map<number, RemoteTrack>(), mail: [] as { at: number; from: number; sample: Parameters<RemoteTrack['push']>[0] }[],
      crashed: null as string | null, last: new Map<number, number>(),
    };
  });
  const out: Outcome = { crashed: [], knocks: [], highest: 0, fastest: 0, moved: [], final: [], finite: true, pushes: 0 };
  const DT = 1 / 240;
  for (let tick = 0; tick < seconds * 240; tick++) {
    const now = 1000 + tick * DT * 1000;
    for (const r of riders) {
      const due = r.mail.filter((m) => m.at <= now);
      r.mail = r.mail.filter((m) => m.at > now);
      for (const m of due) {
        let track = r.tracks.get(m.from);
        if (!track) r.tracks.set(m.from, (track = new RemoteTrack()));
        track.push(m.sample, now);
      }
      if (tick % 4 === 0) {
        const others: Other[] = [];
        for (const [from, track] of r.tracks) {
          const shown = track.show(now, 1000 / 60);
          if (!shown) continue;
          const state = nowOf(shown.state, (now - shown.time) / 1000, r.rig.sim.view.position);
          const theirs = riders[from]!.spec;
          others.push({
            id: from + 1, position: state.position, velocity: state.velocity, orientation: state.orientation,
            rider: state.rider, crashed: state.crashed, respawns: shown.respawns, mass: theirs.mass + theirs.riderMass,
          });
        }
        r.met.set(others);
      }
      const push = r.e.down && tick === 0 ? [0, 0, 0, 0, 0, 0, 2] as const : bumps ? r.met.step(r.rig.sim.view, DT) : null;
      if (push) out.pushes++;
      r.rig.step(quantise({ ...IDLE, throttle: r.e.throttle ?? 0, steer: r.e.steer ?? 0 }), push ?? undefined);
      r.crashed ??= r.rig.sim.crashReason;
      const v = r.rig.sim.view;
      const values = [v.position.x, v.position.y, v.position.z, v.velocity.x, v.velocity.y, v.velocity.z];
      if (!values.every(Number.isFinite)) out.finite = false;
      out.highest = Math.max(out.highest, v.position.y);
      out.fastest = Math.max(out.fastest, Math.hypot(v.velocity.x, v.velocity.y, v.velocity.z));
    }
    if (tick % 8 === 0)
      for (const r of riders) {
        const { sim, spec } = r.rig;
        const sample = { time: now, respawns: 0, lap: 1, distance: 0, state: stateOfView(sim.view, { rearOmega: 0, rearRadius: spec.rear.wheel.radius, throttle: 0, pose: 'seated' }) };
        for (const to of riders) {
          if (to === r) continue;
          // In order, as over one connection: a late one holds those behind it.
          const at = Math.max(to.last.get(r.i) ?? 0, now + delay + random() * jitter);
          to.last.set(r.i, at);
          to.mail.push({ at, from: r.i, sample });
        }
      }
  }
  for (const r of riders) {
    const v = r.rig.sim.view;
    out.crashed.push(r.crashed);
    out.knocks.push(r.met.knocks);
    out.final.push({ x: +v.position.x.toFixed(2), z: +v.position.z.toFixed(2), speed: +Math.hypot(v.velocity.x, v.velocity.z).toFixed(1) });
  }
  return out;
}
