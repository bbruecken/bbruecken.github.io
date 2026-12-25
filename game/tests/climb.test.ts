/** In a wheelie, low solid things are a ramp: the bike goes up and over them and keeps most of its speed. */
import { describe, expect, test } from 'vitest';
import type { Solid, Solids } from '../src/contracts/bike.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { getMap } from '../src/maps/index.ts';
import { World } from '../src/sim/breaks.ts';
import { flatGround } from '../src/sim/index.ts';
import { distanceTo } from '../src/sim/obstacles.ts';
import { TUNING } from '../src/sim/tuning.ts';
import { bike, DEG } from './sim-rider.ts';

const ids = [...BIKES.keys()];
interface Ride { id: string; assist?: number; kmh?: number; stick?: number; high: number; deep?: number; angle?: number; aside?: number }

/** Holds a wheelie on flat ground, then has a thing in the way 6 m on. */
function ride({ id, assist = 0.25, kmh = 60, stick = 0.7, high, deep = 1, angle = 0, aside = 0 }: Ride) {
  const thing: Solid = { kind: 'planter', shape: 'box', x: 0, z: 1e6, heading: angle * DEG, radius: 3, half: deep / 2, bottom: 0, top: high };
  const solids: Solids = { all: [thing], near: (x, z) => (Math.hypot(x - thing.x, z - thing.z) < 9 ? [thing] : []) };
  const b = bike(assist, { ...flatGround(), solids }, id);
  const wanted = Math.min(50 * DEG, (TUNING.wheelie.balance * (stick - TUNING.wheelie.slip)) / (1 - TUNING.wheelie.slip)) * 0.85;
  b.start(0, Math.min(kmh * 0.9, 40) / 3.6);
  let i = 0;
  for (; i < 3000 && !(i > 150 && b.pitch > wanted && b.speed > (kmh / 3.6) * 0.97); i++)
    b.step({ throttle: b.speed < kmh / 3.6 ? 1 : 0.3, leanForward: -stick });
  const start = b.sim.view.position;
  thing.z = start.z + 6 + deep / 2;
  thing.x = start.x + aside;
  const from = b.speed, nose = b.pitch, trace: number[] = [];
  let up = 0, rise = 0, slowest = from, gained = 0, turn = 0;
  /** Of bike and rider moving and lifted, J per kg: without the wheels, which the engine spins up. */
  const energy = () => 0.5 * (b.speed ** 2 + b.sim.view.velocity.y ** 2) + 9.81 * b.sim.view.position.y;
  let had = energy();
  for (let t = 0; t < 480; t++) {
    const { telemetry } = b.step({ throttle: 0.6, leanForward: -stick });
    const { position: p, velocity: v } = b.sim.view;
    up = Math.max(up, v.y);
    rise = Math.max(rise, p.y - start.y);
    turn = Math.max(turn, Math.abs(telemetry.pitchRate));
    if (p.z < thing.z + deep / 2 + 3) slowest = Math.min(slowest, b.speed);
    if (telemetry.rearGrounded || telemetry.frontGrounded) had = energy();
    else gained = Math.max(gained, energy() - had);
    trace.push(p.x, p.y, p.z, b.pitch);
  }
  return { held: i < 3000, nose, crash: b.sim.crashReason, past: b.sim.view.position.z > thing.z + deep / 2, up, rise, turn, lost: (from - slowest) * 3.6, gained, trace };
}

describe('low things met in a wheelie', () => {
  test.each(ids)('%s: carried over from 0.15 to 0.9 m high, short or long, straight or at an angle, in every mode', { timeout: 120_000 }, (id) => {
    let rides = 0;
    for (const assist of [0.25, 0.5, 1])
      for (const kmh of [30, 60, 90, 110])
        for (const stick of [0.4, 0.7, 1])
          for (const high of [0.15, 0.4, 0.65, 0.9])
            for (const [deep, angle] of [[0.3, 0], [3, 0], [1, 30]] as const) {
              const what = JSON.stringify({ assist, kmh, stick, high, deep, angle });
              const r = ride({ id, assist, kmh, stick, high, deep, angle });
              if (!r.held) continue;
              rides++;
              expect(r.crash, what).toBeNull();
              expect(r.past, what).toBe(true);
              // A small jump off the top, never thrown.
              expect(r.rise, what).toBeLessThan(high + 1);
              expect(r.up, what).toBeLessThan(9);
              expect(r.turn, what).toBeLessThan(9);
              // Cleared with room to spare it costs little; just clipped with the front wheel, more.
              const cleared = Math.sin(r.nose) * 1.4 + 0.3 > high + 0.1;
              expect(r.lost, what).toBeLessThan(cleared ? 9 + 15 * high : 30);
              expect(r.gained, what).toBeLessThan(1);
            }
    expect(rides).toBeGreaterThan(250);
  });

  test('the taller the thing, the more speed it takes', () => {
    const lost = [0.2, 0.5, 0.9].map((high) => ride({ id: 'bike-gas-250', high, stick: 1 }).lost);
    expect(lost[0]).toBeGreaterThan(1);
    expect(lost[1]).toBeGreaterThan(lost[0]!);
    expect(lost[2]).toBeGreaterThan(lost[1]!);
  });

  test('what the raised wheel does not clear still stops the bike, and a higher wheelie clears more', () => {
    expect(ride({ id: 'bike-gas-250', high: 1.15, stick: 0.4 }).past).toBe(false);
    expect(ride({ id: 'bike-gas-250', high: 1.15, stick: 1 }).past).toBe(true);
    expect(ride({ id: 'bike-gas-250', high: 2.2, stick: 1 }).past).toBe(false);
  });

  test('only part of the bike over it: pushed aside, not snagged', () => {
    for (const aside of [3.25, 3.15, 3.05, 2.9, -3.25, -3.1]) {
      const r = ride({ id: 'bike-gas-250', high: 0.6, deep: 2, aside });
      expect(r.crash, `${aside}`).toBeNull();
      expect(r.past, `${aside}`).toBe(true);
      expect(r.lost, `${aside}`).toBeLessThan(16);
    }
  });

  test('the same ride comes out the same to the last bit', () => {
    const one = ride({ id: 'bike-gas-450', high: 0.7, angle: 30 });
    expect(ride({ id: 'bike-gas-450', high: 0.7, angle: 30 }).trace).toEqual(one.trace);
  });

  test('on two wheels a planter is still a crash', () => {
    const planter: Solid = { kind: 'planter', shape: 'box', x: 0, z: 40, heading: 0, radius: 2, half: 0.7, bottom: 0, top: 0.8 };
    const b = bike(0.5, { ...flatGround(), solids: { all: [planter], near: () => [planter] } }, 'bike-gas-250');
    b.start(0, 20);
    for (let i = 0; i < 720; i++) b.step({ throttle: 0.4 });
    expect(b.sim.crashReason).toBe('hit a planter');
  });

  test('in the city, planters, low walls, pots, benches and crates are ridden over in a wheelie', { timeout: 120_000 }, () => {
    const { ground } = getMap('city');
    for (const kind of ['planter', 'wall', 'pot', 'bench', 'crate'] as const) {
      let over = 0;
      for (const o of ground.solids!.all.filter((s) => s.kind === kind))
        for (let k = 0; k < 4 && over < 4; k++) {
          const a = o.heading + (k * Math.PI) / 2, ahead = { x: Math.sin(a), z: Math.cos(a) };
          const run = (k % 2 ? o.radius : o.half || o.radius) + 24;
          const at = (d: number) => ({ x: o.x + d * ahead.x, z: o.z + d * ahead.z });
          const foot = ground.height(o.x, o.z);
          let free = o.top - foot < 1 && o.bottom - foot < 0.2;
          for (let d = -run; d < 23 - run && free; d += 0.7) {
            const { x, z } = at(d), y = ground.height(x, z);
            free = Math.abs(y - foot) < 0.25 && !ground.solids!.near(x, z).some((s) => s !== o && distanceTo(s, x, y + 0.6, z) < 0.6);
          }
          if (!free) continue;
          const b = bike(0.5, new World(ground).ground, 'bike-gas-250');
          b.start(0, 14);
          const from = at(-run);
          b.sim.reset({ ...from, y: ground.height(from.x, from.z) }, a);
          b.sim.launch({ x: 14 * ahead.x, y: 0, z: 14 * ahead.z });
          let along = -run, nose = 0;
          for (let i = 0; i < 900 && along < run - 24 + 4; i++) {
            b.step({ throttle: along < 24 - run - 1 && b.speed > 14 && b.pitch > 30 * DEG ? 0.35 : 1, leanForward: -0.75 });
            const p = b.sim.view.position;
            along = (p.x - o.x) * ahead.x + (p.z - o.z) * ahead.z;
            if (along < 24 - run - 2.5) nose = b.pitch;
          }
          // Some stand right in front of a house or a gate.
          if (nose < 25 * DEG || b.sim.crashReason === 'hit a building' || b.sim.crashReason === 'hit a gate') continue;
          const what = `${kind} at ${o.x}, ${o.z}`;
          expect(b.sim.crashReason, what).toBeNull();
          expect(b.speed, what).toBeGreaterThan(8);
          over++;
        }
      expect(over, kind).toBeGreaterThan(0);
    }
  });
});
