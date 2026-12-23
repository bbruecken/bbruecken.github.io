/** Readouts that set what the controller sent beside what the bike is doing. */
import { el, setText } from '../lab/dom.ts';
import { rotate } from '../sim/math.ts';
import type { RideSession } from './session.ts';

export type Readable = Pick<RideSession, 'spec' | 'telemetry' | 'input'> & { sim: Pick<RideSession['sim'], 'view'> } & {
  /** Given by a replay; a live sim has its own. */
  tyres?: RideSession['sim']['tyres'];
  /** Front and rear wheel rotation, rad/s, where known; else worked out from the angles seen. */
  wheelSpeeds?: [number, number];
};

const deg = (r: number) => `${Math.round((r * 180) / Math.PI)}°`;
const pct = (v: number) => `${String(Math.round(v * 100)).padStart(4)}%`;

type Reading = RideSession['sim']['tyres']['front'];
const TYRE_ROWS: [string, (t: Reading) => string][] = [
  ['load N', (t) => String(Math.round(t.load))],
  ['slip', (t) => `${Math.round(t.slip * 100)}%`],
  ['slip ang', (t) => deg(t.slipAngle)],
  ['grip used', (t) => `${Math.round(t.gripUsed * 100)}%`],
  ['sag mm', (t) => String(Math.round(t.sag * 1000))],
];
const tyreRows = (t: { front: Reading; rear: Reading }) =>
  TYRE_ROWS.map(([name, of]) => `${name.padEnd(9)}${of(t.front).padStart(7)}${of(t.rear).padStart(8)}`);

export function telemetryPanel() {
  const node = el('pre', { class: 'panel telemetry', hidden: '', 'data-test': 'telemetry' });
  let spin: [number, number] = [0, 0];
  let omega: [number, number] = [0, 0];
  let at = 0;
  return {
    node,
    update(session: Readable, now: number) {
      const { sim, spec, telemetry: t, input } = session;
      const v = sim.view;
      // Wheel speed from how far each wheel has turned, a few times a second.
      const angles: [number, number] = [v.front.spin, v.rear.spin];
      const dt = (now - at) / 1000;
      if (dt > 0.1 || dt < 0) {
        omega = [0, 1].map((i) => {
          const speed = omega[i]!;
          // The angle wraps, so take the turn count nearest the last reading.
          let d = angles[i]! - spin[i]!;
          d += Math.round((speed * dt - d) / (2 * Math.PI)) * 2 * Math.PI;
          return dt > 0 ? d / dt : speed;
        }) as [number, number];
        spin = angles;
        at = now;
      }
      if (node.hidden || !t || !input) return;
      const forward = rotate(v.orientation, { x: 0, y: 0, z: 1 });
      const travel = (c: number, max: number, down: boolean) => `${pct(c / max)} ${down ? 'down' : 'air'}`;
      const turning = session.wheelSpeeds ?? omega;
      const ground = (radius: number, w: number) => `${String(Math.round(w * radius * 3.6)).padStart(4)}`;
      setText(node, [
        'from controls     bike',
        `throttle ${pct(input.throttle)}   rear ${ground(spec.rear.wheel.radius, turning[1])} km/h`,
        `frnt brk ${pct(input.frontBrake)}   frnt ${ground(spec.front.wheel.radius, turning[0])} km/h`,
        `rear brk ${pct(input.rearBrake)}   spd  ${String(Math.round(t.speed * 3.6)).padStart(4)} km/h`,
        `clutch   ${pct(input.clutch)}   yaw  ${deg(t.yawRate)}/s`,
        `steer    ${pct(input.steer)}   bars ${deg(v.steerAngle)}`,
        `lean fwd ${pct(input.leanForward)}   nose ${deg(Math.asin(Math.max(-1, Math.min(1, forward.y))))}`,
        `whip     ${pct(input.leanSide)}   lean ${deg(t.roll)} (+right)`,
        `                  slide ${deg(t.yawOffset)}`,
        `fork  ${travel(v.front.compression, spec.front.suspension.travel, v.front.grounded)}`,
        `shock ${travel(v.rear.compression, spec.rear.suspension.travel, v.rear.grounded)}`,
        'tyres      front    rear',
        ...tyreRows(session.tyres ?? (session.sim as RideSession['sim']).tyres),
      ].join('\n'));
    },
  };
}
