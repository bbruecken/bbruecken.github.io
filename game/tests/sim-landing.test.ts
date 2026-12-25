/** Landings the owner rode and lost, from the recordings. The rule: if it lands, it is not a crash. */
import { afterAll, describe, expect, test } from 'vitest';
import { TICK_HZ } from '../src/contracts/sim.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { getMap } from '../src/maps/index.ts';
import { createTestTrack, DEFAULT_ASSIST, flatGround, TEST_TRACK } from '../src/sim/index.ts';
import { bike, DEG, jump, turnedInAir } from './sim-rider.ts';

const track = createTestTrack();
const { tabletop, doubleTakeoff } = TEST_TRACK;
const DOUBLE = { from: 215, lip: doubleTakeoff.start + doubleTakeoff.up - 0.5 };
const TABLE = { from: 125, lip: tabletop.start + tabletop.up - 0.5 };
const measured: string[] = [];
afterAll(() => console.log(['Landings:', ...measured].join('\n  ')));

type During = NonNullable<NonNullable<Parameters<typeof jump>[5]>['during']>;
/** Input in the air that gives about the recorded attitude at touchdown, or a worse one. */
const RECORDED: [string, typeof DOUBLE, number, During][] = [
  ['double at 78, near level', DOUBLE, 78, () => ({})],
  ['double at 78, leaned', DOUBLE, 78, (t) => ({ leanSide: t > 1.4 ? 0.6 : 0 })],
  ['double at 77, nose high', DOUBLE, 77, () => ({ leanForward: -1, throttle: 0.6 })],
  ['tabletop at 81, nose high', TABLE, 81, () => ({ leanForward: -1, throttle: 0.6 })],
  ['double at 68, nose low', DOUBLE, 68, () => ({ leanForward: 0.8 })],
];

describe('recorded landings', () => {
  test.each([...BIKES.keys()])('%s lands them all and rides on', (id) => {
    for (const [name, at, kmh, during] of RECORDED)
      for (const assist of [DEFAULT_ASSIST, 1]) {
        const r = jump(assist, track, at.from, at.lip, kmh / 3.6, { id, during });
        const what = `${id} ${name}, assist ${assist}`;
        measured.push(`${what}: air ${r.air.toFixed(2)} s, peak ${r.apex.toFixed(1)} m, ${(r.slopeError / DEG).toFixed(0)} deg off, lean ${(r.lean / DEG).toFixed(0)}, bottomOut ${r.bottomOut.toFixed(2)}, bounce ${r.bounce.toFixed(2)} m, lowest ${r.lowest.toFixed(2)} m, gained ${r.gained.toFixed(0)} J, out ${(r.exit * 3.6).toFixed(0)} km/h, sway ${r.sway.toFixed(2)}, ${r.crash ?? 'ok'}`);
        expect(r.crash, what).toBeNull();
        expect(r.landed, what).toBe(true);
        expect(r.air, what).toBeGreaterThan(1.5);
        // The assist brings the bike nearly upright by touchdown.
        if (name.includes('leaned')) expect(r.lean / DEG, what).toBeLessThan(8);
        if (name.includes('nose')) expect(r.slopeError / DEG, what).toBeGreaterThan(19);
        // It costs something, and the bike stays on the ground, above it, and settles.
        expect(r.bottomOut, what).toBeGreaterThan(0.6);
        expect(r.gained, what).toBeLessThan(20);
        expect(r.bounce, what).toBeLessThan(1.8);
        expect(r.lowest, what).toBeGreaterThan(0.2);
        expect(r.sway, what).toBeLessThan(0.2);
      }
  });
});

test('dropped flat from any height on the track and more: no bounce into the sky, nothing through the ground', () => {
  for (const height of [2, 4, 7, 10]) {
    const b = bike(DEFAULT_ASSIST, flatGround());
    b.sim.reset({ x: 0, y: 0.87 + height, z: 0 }, 0);
    b.sim.launch({ x: 0, y: 0, z: 12 });
    let down = false;
    for (let i = 0; i < 4 * TICK_HZ; i++) {
      down = b.step({}).telemetry.rearGrounded || down;
      if (!down) continue;
      expect(b.sim.view.position.y).toBeGreaterThan(0.2);
      expect(b.sim.view.position.y).toBeLessThan(1.5);
    }
    expect(b.sim.crashReason, `${height} m`).toBeNull();
  }
});

test('coming down on its side still crashes, in every mode', () => {
  for (const assist of [0.25, DEFAULT_ASSIST, 1]) {
    const b = turnedInAir(bike(assist), { x: 0, z: 14 }, [0, 0, 30], 2, {});
    expect(b.sim.crashReason, `assist ${assist}`).not.toBeNull();
  }
});

test('leaning right into a turn on landing, body to the outside, is no fall while both wheels are down', () => {
  const { ground, route } = getMap('dust-bowl');
  // Places on the slopes where the bars or the rider brush the ground.
  for (const [id, assist, s, kmh, height, turn] of [
    ['bike-electric-pro', 0.5, 135, 105, 1.5, -1], ['bike-electric-pro', 0.5, 645, 105, 3, -1], ['bike-electric-pro', 0.5, 765, 85, 3, 1],
    ['bike-gas-450', 0.25, 135, 85, 1.5, -1], ['bike-gas-450', 0.25, 225, 105, 1.5, -1],
  ] as const) {
    const { x, z, heading } = route.at(s), v = kmh / 3.6, b = bike(assist, ground, id);
    b.sim.reset({ x, y: ground.height(x, z) + 0.87 + height, z }, heading);
    b.sim.launch({ x: Math.sin(heading) * v, y: 0, z: Math.cos(heading) * v });
    for (let i = 0; i < 2 * TICK_HZ; i++) {
      b.step(i > 0.15 * TICK_HZ ? { steer: turn, leanSide: -turn, throttle: 1 } : { throttle: 1 });
      expect(['bars', 'rider'], `${id} at ${s} m`).not.toContain(b.sim.crashReason);
    }
  }
});
