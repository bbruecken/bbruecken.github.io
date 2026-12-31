/** Bikes bumping into each other, each on its own computer over an uneven line. */
import { describe, expect, it } from 'vitest';
import '../src/ride/same-math.ts';
import { nowOf } from '../src/net/online.ts';
import { getMap } from '../src/maps/index.ts';
import { Recorder, type Attempt } from '../src/ride/record.ts';
import { rerun, simBuild } from '../src/ride/rerun.ts';
import { RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { DEFAULT_TUNING } from '../src/input/bindings.ts';
import { createBumps, type Other } from '../src/sim/bump.ts';
import { run, type Entry, type Outcome } from './bump-field.ts';
import { IDLE } from './sim-fixture.ts';

const MODES = [1, 0.5, 0.25];
/** A good line at home, and a bad one. */
const LINES = [{ delay: 60, jitter: 40 }, { delay: 180, jitter: 150 }];

/** Nothing flies, nothing explodes, nothing speeds up past what it came with. */
function sane(o: Outcome, fastest: number, highest = 1.6): void {
  expect(o.finite).toBe(true);
  expect(o.highest).toBeLessThan(highest);
  expect(o.fastest).toBeLessThan(fastest + 2);
}
const both = (assist: number, a: Entry, b: Entry): Entry[] => [{ ...a, assist }, { ...b, assist }];

describe('two computers', () => {
  it('side by side, leaning on each other: both are moved, neither falls', () => {
    for (const line of LINES)
      for (const assist of MODES) {
        const o = run(both(assist, { x: 0, z: 0, speed: 12, throttle: 0.3, steer: 0.15 },
          { x: 0.9, z: 0, speed: 12, throttle: 0.3, steer: -0.15 }), 4, line);
        sane(o, 14);
        expect(o.crashed).toEqual([null, null]);
        expect(Math.min(...o.knocks)).toBeGreaterThan(0);
        // Both ends felt much the same.
        expect(Math.abs(o.final[0]!.speed - o.final[1]!.speed)).toBeLessThan(2);
      }
  });

  it('slammed from the side: down on Pro, upright on Weekend rider and Training wheels', () => {
    for (const line of LINES) {
      const slam = (assist: number) => run(both(assist, { x: 0, z: 0, speed: 14, throttle: 0.3 },
        { x: 6, z: 0, heading: -0.4, speed: 15.2, throttle: 0.3 }), 3, line);
      for (const assist of MODES) sane(slam(assist), 15.2);
      expect(slam(0.25).crashed).toContain('hit by another rider');
      expect(slam(1).crashed).toEqual([null, null]);
    }
  });

  it('rear-ended: a touch is a shove for both; a hard one is felt more', () => {
    for (const line of LINES)
      for (const assist of MODES) {
        const soft = run(both(assist, { x: 0, z: 0, speed: 11 }, { x: 0, z: 4, speed: 8 }), 3, line);
        sane(soft, 11);
        expect(soft.crashed).toEqual([null, null]);
        // Behind loses speed, in front gains it.
        const alone = run(both(assist, { x: 0, z: 0, speed: 11 }, { x: 0, z: 4, speed: 8 }), 3, { ...line, bumps: false });
        expect(soft.final[0]!.speed).toBeLessThan(alone.final[0]!.speed - 0.5);
        expect(soft.final[1]!.speed).toBeGreaterThan(alone.final[1]!.speed + 0.5);
        sane(run(both(assist, { x: 0, z: 0, speed: 18 }, { x: 0, z: 10, speed: 8 }), 3, line), 18);
      }
  });

  it('head-on and crossing at speed put both down, the same on both screens', () => {
    for (const line of LINES)
      for (const assist of MODES)
        for (const [a, b] of [
          [{ x: 0, z: 0, speed: 12 }, { x: 0, z: 25, heading: Math.PI, speed: 12 }],
          [{ x: 0, z: 0, speed: 12, throttle: 0.2 }, { x: -12, z: 12, heading: Math.PI / 2, speed: 12, throttle: 0.2 }],
        ] as [Entry, Entry][]) {
          const o = run(both(assist, a, b), 3, line);
          sane(o, 13);
          expect(o.crashed).toEqual(['hit by another rider', 'hit by another rider']);
        }
  });

  it('landing on top of someone does not throw anyone into the air', () => {
    for (const line of LINES)
      for (const assist of MODES) {
        sane(run(both(assist, { x: 0, z: 0 }, { x: 0.1, z: 0, y: 2.5 }), 3, line), 6, 2.6);
        sane(run(both(assist, { x: 0, z: 6 }, { x: 0, z: 0, y: 1.8, speed: 9 }), 3, line), 9, 1.9);
      }
  });

  it('a fallen bike is a soft shove, not a wall', () => {
    for (const assist of MODES) {
      const o = run(both(assist, { x: 0.3, z: 0, speed: 9 }, { x: 0, z: 12, down: true }), 3);
      sane(o, 9);
      expect(o.crashed[0]).toBeNull();
      expect(o.final[0]!.z).toBeGreaterThan(13);
    }
  });
});

describe('four computers', () => {
  it('riders who start inside each other pass through until they are apart', () => {
    const o = run([0, 1, 2, 3].map((i) => ({ x: i * 0.2, z: 0, throttle: 0.3 })), 4);
    expect(o.pushes).toBe(0);
  });

  it('a bunch in a corner stays together and in one piece', () => {
    for (const line of LINES)
      for (const assist of MODES) {
        const o = run([0, 1, 2, 3].map((i) => ({ x: i, z: 0, speed: 10, throttle: 0.3, steer: i < 2 ? 0.1 : -0.1, assist })), 4, line);
        sane(o, 14.5);
        expect(o.pushes).toBeGreaterThan(0);
      }
  });
});

it('carries a near rider forward by their age, and leaves a far one where they were heard', () => {
  const state = {
    position: { x: 0, y: 1, z: 0 }, velocity: { x: 0, y: 0, z: 20 }, orientation: { x: 0, y: 0, z: 0, w: 1 },
    rider: { x: 0, y: 0, z: 0 }, steer: 0, front: 0, rear: 0, frontAngle: 0, rearAngle: 0, frontGrounded: true,
    rearGrounded: true, rearSpin: 0, rpm: 0, throttle: 0, pose: 'seated' as const, crashed: false,
  };
  expect(nowOf(state, 0.15, { x: 1, y: 1, z: 3 }).position.z).toBeCloseTo(3);
  expect(nowOf(state, 0.15, { x: 40, y: 1, z: 3 })).toBe(state);
});

const bumper = (id: number, x: number, z: number): Other => ({
  id, position: { x, y: 0.9, z }, velocity: { x: 0, y: 0, z: 8 }, orientation: { x: 0, y: 0, z: 0, w: 1 },
  rider: { x: 0, y: 0, z: 0 }, crashed: false, respawns: 0, mass: 180,
});

it('costs little with seven others close', () => {
  const bumps = createBumps({ id: () => 1, mass: 180, assist: 0.5 });
  const view = { position: { x: 0, y: 0.9, z: 0 }, velocity: { x: 0, y: 0, z: 8 }, orientation: { x: 0, y: 0, z: 0, w: 1 }, rider: { x: 0, y: 0, z: 0 }, crashed: false };
  bumps.set([2, 3, 4, 5, 6, 7, 8].map((id) => bumper(id, 2, id - 5)));
  bumps.step(view as never, 1 / 240);
  bumps.set([2, 3, 4, 5, 6, 7, 8].map((id) => bumper(id, 0.55, (id - 5) * 0.3)));
  const from = performance.now();
  for (let i = 0; i < 2400; i++) bumps.step(view as never, 1 / 240);
  // Ten seconds of riding; a tick is 4.2 ms long.
  expect((performance.now() - from) / 2400).toBeLessThan(0.4);
});

it('a rider lying on the track can be run into: a nudge, never a fall, and only where they lie', () => {
  const view = { position: { x: 0, y: 0.6, z: 0 }, velocity: { x: 0, y: 0, z: 8 }, orientation: { x: 0, y: 0, z: 0, w: 1 }, rider: { x: 0, y: 0, z: 0 }, crashed: false };
  const over = (x: number) => {
    const bumps = createBumps({ id: () => 1, mass: 180, assist: 0.25 });
    const pushes = [];
    for (let i = 0; i < 240; i++) {
      // Their bike lies twenty meters on; they lie in the way.
      bumps.set([{ ...bumper(2, 20, 20), crashed: true, velocity: { x: 0, y: 0, z: 0 }, lying: { x, y: 0.25, z: 4 } }]);
      const p = bumps.step({ ...view, position: { x: 0, y: 0.6, z: (8 * i) / 240 } } as never, 1 / 240);
      if (p) pushes.push(p);
    }
    return { pushes, knocks: bumps.knocks };
  };
  const hit = over(0.1);
  expect(hit.knocks).toBeGreaterThan(0);
  expect(hit.pushes.length).toBeGreaterThan(0);
  expect(hit.pushes.every((p) => p[6] !== 2)).toBe(true);
  expect(over(3).pushes).toEqual([]);
});

describe('in the game', () => {
  const config = { ...defaultConfig(), assist: 0.25 };
  const input = { ...IDLE, throttle: 0.4 };
  const recorded = (meet: boolean, far = false) => {
    const recorder = new Recorder();
    const map = getMap('test-track');
    const session = new RideSession(map, config, recorder, () => ({ preset: 'body-stick' as const, tuning: structuredClone(DEFAULT_TUNING) }));
    for (let i = 0; i < 1200; i++) {
      // Another rider comes across from the side, then one goes by far off.
      if (meet && i % 4 === 0 && i < 960) {
        const v = session.sim.view;
        const t = i / 240;
        session.meet([{
          ...bumper(2, v.position.x + (i < 480 ? 2.2 - t * 1.6 : 40), v.position.z), position:
            { x: v.position.x + (i < 480 ? Math.max(0.3, 2.2 - t * 1.6) : 40), y: v.position.y, z: v.position.z },
          velocity: { x: v.velocity.x - (i < 480 ? 1.6 : 0), y: 0, z: v.velocity.z },
        }]);
      }
      if (far && i % 4 === 0) session.meet([bumper(2, session.sim.view.position.x + 30, session.sim.view.position.z)]);
      session.tick(input);
    }
    recorder.finalCheck(session.sim);
    const text = recorder.text({ saved: '', browser: '', pad: null, build: { page: '', sim: 'x' }, note: '' });
    return { session, attempt: (JSON.parse(text) as { attempts: Attempt[] }).attempts[0]! };
  };

  it('a ride with knocks replays exactly, and one without is as before', () => {
    const met = recorded(true);
    const alone = recorded(false);
    const { attempt } = met;
    expect(attempt.bumps!.length).toBeGreaterThan(8);
    expect(alone.attempt.bumps).toBeUndefined();
    expect(attempt.checkpoints).not.toEqual(alone.attempt.checkpoints);
    // Replayed as this build, from what was written down alone.
    const check = rerun(attempt, getMap('test-track').ground, () => {}, simBuild());
    expect(check.checked).toBeGreaterThan(10);
    expect(check.mismatch).toBeNull();
    expect(met.session.knocks).toBeGreaterThan(0);
    // Somebody riding further off changes nothing at all, to the last bit.
    expect(recorded(false, true).attempt.checkpoints).toEqual(alone.attempt.checkpoints);
  });
});
