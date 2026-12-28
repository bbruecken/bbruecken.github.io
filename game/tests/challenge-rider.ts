/** Scripted riders who do the trick each track asks for, in the game's own session. */
import type { RiderInput } from '../src/contracts/bike.ts';
import { VOLCANO } from '../src/maps/places/ember-peak.ts';
import { getMap } from '../src/maps/index.ts';
import { DT, RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import type { TrickId } from '../src/tricks/catalog.ts';
import { IDLE } from './sim-fixture.ts';
import { clamp } from './sim-rider.ts';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

interface Now {
  /** Seconds in the air, rad turned there and how fast, nose-up angle, m/s, and rad of bend in the next 8 m. */
  air: number; turned: number; rate: number; pitch: number; speed: number; bend: number;
  /** Rad the bike points away from where it goes, and rad to turn to stay on the line. */
  slide: number; error: number;
}
interface Script { spot: string | null; pace: number; /** Off the route: straight on along this x. */ straight?: number; /** The eruptions' clock, kept still. */ clock?: number; act: (now: Now) => Partial<RiderInput> }

function stoppie(): Script['act'] {
  let on = false;
  return ({ speed }) => ((on ||= speed > 17) && speed > 2 ? { frontBrake: 1, leanForward: 1, throttle: 0 } : {});
}
function wheelie(): Script['act'] {
  let up = false;
  return ({ speed, pitch, error, bend }) => {
    up = speed > 4 && Math.abs(bend) < 0.05 && (up || pitch > 0.26);
    if (up) return { throttle: clamp((12 - speed) * 0.4, 0.15, 0.8), leanForward: -0.6, leanSide: clamp(error * 2, -1, 1), steer: 0, rearBrake: 0 };
    return speed > 4 && Math.abs(bend) < 0.05 ? { throttle: 1, leanForward: -1, steer: 0, rearBrake: 0 } : {};
  };
}
function hop(): Script['act'] {
  let t = 0;
  return ({ speed, bend, air }) => {
    t = speed > 8 && Math.abs(bend) < 0.05 && air === 0 ? t + DT : t > 0.5 ? t + DT : 0;
    return t > 0.5 && t < 0.7 ? { leanForward: -1 } : t >= 0.7 && t < 0.9 ? { leanForward: 1 } : {};
  };
}
const SCRIPTS: Record<string, () => Script> = {
  'test-track': () => ({ spot: 'double', pace: 15, act: ({ air }) => (air > 0.1 && air < 0.75 ? { pose: 'no-footer' } : {}) }),
  'pine-ridge': () => ({ spot: null, pace: 10, act: ({ bend, speed, slide }) =>
    (Math.abs(bend) > 0.2 && speed > 6 ? { steer: Math.abs(slide) > 0.6 ? 0 : Math.sign(bend), throttle: 1 } : {}) }),
  'stadium-cross': () => ({ spot: 'triple', pace: 15, act: ({ air }) => (air > 0.02 && air < 0.45 ? { steer: 1, leanSide: 1 } : {}) }),
  'dust-bowl': () => ({ spot: 'leap', pace: 24, act: ({ air, turned, rate }) =>
    (air < 0.03 ? {} : Math.abs(turned) < 3.9 ? { leanForward: -1, throttle: 1 } : { leanForward: Math.sign(rate) * 0.5, rearBrake: rate > 1.5 ? 0.4 : 0 }) }),
  iowa: () => ({ spot: 'finish', pace: 20, act: ({ air }) => (air > 0.08 && air < 0.63 ? { pose: 'superman' } : {}) }),
  city: () => ({ spot: null, pace: 8, act: wheelie() }),
  'palm-island': () => ({ spot: 'boardwalk', pace: 21, act: ({ air }) => (air > 0.03 && air < 0.65 ? { pose: 'no-hander' } : {}) }),
  'copper-pit': () => ({ spot: 'pit-drop', pace: 26, act: () => ({}) }),
  'ember-peak': () => ({ spot: 'volcano-jump', pace: 40, straight: VOLCANO.x, clock: 4, act: () => ({}) }),
  'lost-temple': () => ({ spot: null, pace: 9, act: hop() }),
  'fun-fair': () => ({ spot: 'mega-ramps', pace: 25, act: ({ air, turned, rate }) =>
    (air < 0.03 ? {} : Math.abs(turned) < 3.9 ? { leanForward: -1, throttle: 1 } : { leanForward: Math.sign(rate) * 0.5, rearBrake: rate > 1.5 ? 0.4 : 0 }) }),
  snowline: () => ({ spot: null, pace: 18, act: stoppie() }),
};

/** Rides along the route until `trick` is kept, a crash, or `seconds`: how much of it was kept, or 0. */
export function doTrick(map: string, bike: string, trick: TrickId, least: number, seconds = 40, change: Partial<Script> = {}): number {
  const { route } = getMap(map), s = new RideSession(getMap(map), { ...defaultConfig(), bike }), { spot, pace, act, straight, clock = null } = { ...SCRIPTS[map]!(), ...change };
  s.startAt(spot);
  s.sharedClock = clock;
  let at = route.locate(s.sim.view.position.x, s.sim.view.position.z).s, air = 0, turned = 0, most = 0;
  for (let t = 0; t < seconds && !s.sim.view.crashed; t += DT) {
    const { position: p, velocity: v, orientation: q } = s.sim.view, speed = Math.hypot(v.x, v.z), last = s.telemetry;
    at = route.locate(p.x, p.z, at).s;
    const aim = straight === undefined ? route.at(at + Math.max(6, speed * 0.8)) : { x: straight, z: p.z + 14, heading: 0 };
    const error = wrap(Math.atan2(aim.x - p.x, aim.z - p.z) - (speed > 1 ? Math.atan2(v.x, v.z) : aim.heading));
    const rate = last?.pitchRate ?? 0, flying = last !== null && !last.frontGrounded && !last.rearGrounded;
    [air, turned] = flying ? [air + DT, turned + rate * DT] : [0, 0];
    const plain = flying ? {} : {
      steer: speed < 2 ? 0 : clamp(error * 1.6, -0.8, 0.8), throttle: clamp(0.15 + (pace - speed) * 0.35, 0, speed < 3 ? 0.6 : 1),
      leanForward: speed < 3 ? 0.6 : 0, rearBrake: clamp((speed - pace - 1) * 0.3, 0, 0.7),
    };
    const now: Now = { air, turned, rate, speed, error, pitch: -Math.asin(clamp(2 * (q.w * q.x - q.y * q.z), -1, 1)),
      bend: wrap(route.at(at + 8).heading - route.at(at).heading), slide: last?.yawOffset ?? 0 };
    for (const e of s.tick({ ...IDLE, ...plain, ...act(now) }))
      if (e.type === 'kept') most = Math.max(most, e.tricks.get(trick) ?? 0);
    if (most >= least) break;
  }
  return most;
}
